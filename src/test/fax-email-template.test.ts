// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import type { FaxEmailNotification } from "../server/notifications/fax-email";
import { renderFaxEmail } from "../server/notifications/fax-email-template";

const input: FaxEmailNotification = {
  kind: "inbound_received", faxJobId: "fax-1", attempt: 1,
  destinationEmail: "family@example.com", fromNumber: "+16295550123", toNumber: "+16295550456",
  occurredAt: "2026-09-02T16:26:39Z", pageCount: 3,
  providerName: "signalwire", providerFaxId: "private-provider-id", providerResult: "delivered",
  filename: "received-fax.pdf", mimeType: "application/pdf", bytes: new ArrayBuffer(20),
};
const options = { attached: true, appBaseUrl: "https://fax.example.com" };

describe("fax email templates", () => {
  it("gives both formats the same fax facts, attachment status and authenticated destination", () => {
    const message = renderFaxEmail(input, options);
    const html = new DOMParser().parseFromString(message.html, "text/html");
    for (const fact of ["(629) 555-0123", "(629) 555-0456", "3 pages", "Sep 2, 2026", "UTC", "PDF attached"]) {
      expect(html.body.textContent).toContain(fact);
      expect(message.text).toContain(fact);
    }
    expect(html.querySelector("a")?.href).toBe("https://fax.example.com/activity/fax-1");
    expect(message.text).toContain("https://fax.example.com/activity/fax-1");
    expect(message.html).not.toContain("private-provider-id");
    expect(message.html).not.toContain("SignalWire");
    expect(html.querySelectorAll("img,script")).toHaveLength(0);
    expect(message.html.length).toBeLessThan(20_000);
  });

  it("escapes untrusted text and encodes the job ID without adding markup or links", () => {
    const message = renderFaxEmail({
      ...input, filename: '<img src=x onerror="alert(1)">.pdf',
      fromNumber: '<script>alert("sender")</script>',
      destinationEmail: '<a href="https://evil.example">family</a>',
      faxJobId: 'fax/"?&<>',
    }, options);
    const html = new DOMParser().parseFromString(message.html, "text/html");
    expect(html.querySelectorAll("img,script")).toHaveLength(0);
    expect(html.querySelectorAll("a")).toHaveLength(1);
    expect(html.body.textContent).toContain('<img src=x onerror="alert(1)">.pdf');
    expect(html.querySelector("a")?.getAttribute("href")).toBe(`https://fax.example.com/activity/${encodeURIComponent('fax/"?&<>')}`);
  });

  it("describes the online copy without claiming an attachment when above the size limit", () => {
    const message = renderFaxEmail(input, { ...options, attached: false });
    for (const content of [message.text, message.html]) {
      expect(content).toContain("Your PDF is available online");
      expect(content).not.toContain("PDF attached");
      expect(content).not.toContain("received-fax.pdf");
    }
  });

  it("handles one page, missing page counts, unknown senders and invalid dates", () => {
    expect(renderFaxEmail({ ...input, pageCount: 1 }, options).text).toContain("Document: 1 page\n");
    const message = renderFaxEmail({ ...input, pageCount: null, fromNumber: "Unknown sender", occurredAt: "invalid" }, options);
    expect(message.text).toContain("Document: Not reported");
    expect(message.text).toContain("Received: Time unavailable");
    expect(message.subject).toBe("Fax received from Unknown sender");
  });
});
