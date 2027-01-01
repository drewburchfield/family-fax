import { describe, expect, it, vi } from "vitest";

import {
  CloudflareFaxEmailNotifier,
  DemoFaxEmailNotifier,
  type FaxEmailNotification,
} from "./fax-email";

describe("CloudflareFaxEmailNotifier", () => {
  it("sends a branded HTML receipt with a plain-text fallback and the exact packet", async () => {
    const email = { send: vi.fn().mockResolvedValue({ messageId: "message-1" }) };
    const notifier = createNotifier(email);

    await notifier.send(notification({ kind: "outbound_delivered" }));

    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: { name: "Family Fax", email: "fax@example.com" },
        subject: "Fax delivered to (615) 555-0123",
        html: expect.stringContaining("Your fax was delivered."),
        text: expect.stringMatching(/From: \(615\) 555-0199[\s\S]*Document: 2 pages/),
        attachments: [expect.objectContaining({ filename: "fax-packet.pdf", content: new ArrayBuffer(20) })],
      }),
    );
  });

  it("renders inbound facts and attaches the received PDF", async () => {
    const email = { send: vi.fn().mockResolvedValue({ messageId: "message-2" }) };
    const notifier = createNotifier(email);

    await notifier.send(
      notification({
        kind: "inbound_received",
        fromNumber: "+12025550123",
        filename: "fax-from-+12025550123.pdf",
      }),
    );

    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "Fax received from (202) 555-0123",
        html: expect.stringContaining("A new fax has arrived."),
        attachments: [expect.objectContaining({ filename: "fax-from-+12025550123.pdf" })],
      }),
    );
  });

  it("uses the private activity link when the attachment is too large", async () => {
    const email = { send: vi.fn().mockResolvedValue({ messageId: "message-3" }) };
    const notifier = new CloudflareFaxEmailNotifier(email, {
      fromAddress: "fax@example.com",
      appBaseUrl: "https://fax.example.com",
      maxAttachmentBytes: 1,
    });

    const result = await notifier.send(notification());

    expect(result).toEqual({ messageId: "message-3", attached: false });
    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("https://fax.example.com/activity/fax-1"),
        html: expect.stringContaining("Your PDF is available online"),
        attachments: [],
      }),
    );
  });
});

describe("DemoFaxEmailNotifier", () => {
  it("fails the first 0002 delivery attempt and accepts the explicit retry", async () => {
    const notifier = new DemoFaxEmailNotifier();
    const simulatedFailure = notification({ toNumber: "+16155550002" });

    await expect(notifier.send(simulatedFailure)).rejects.toThrow(/first attempt/i);
    await expect(notifier.send({ ...simulatedFailure, attempt: 2 })).resolves.toMatchObject({
      attached: true,
    });
  });
});

function createNotifier(email: {
  send(message: EmailMessageBuilder): Promise<EmailSendResult>;
}) {
  return new CloudflareFaxEmailNotifier(email, {
    fromAddress: "fax@example.com",
    appBaseUrl: "https://fax.example.com",
    maxAttachmentBytes: 18_000_000,
  });
}

function notification(overrides: Partial<FaxEmailNotification> = {}): FaxEmailNotification {
  return {
    kind: "outbound_delivered",
    faxJobId: "fax-1",
    attempt: 1,
    destinationEmail: "family@example.com",
    fromNumber: "+16155550199",
    toNumber: "+16155550123",
    occurredAt: "2026-08-18T03:47:05.000Z",
    pageCount: 2,
    providerName: "signalwire",
    providerFaxId: "provider-fax-1",
    providerResult: "delivered",
    filename: "fax-packet.pdf",
    mimeType: "application/pdf",
    bytes: new ArrayBuffer(20),
    ...overrides,
  };
}
