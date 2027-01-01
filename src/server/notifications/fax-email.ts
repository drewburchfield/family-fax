/// <reference types="@cloudflare/workers-types" />

import type { FaxNotificationKind } from "../../shared/contracts";
import { renderFaxEmail } from "./fax-email-template";

export interface FaxEmailNotification {
  kind: FaxNotificationKind;
  faxJobId: string;
  attempt: number;
  destinationEmail: string;
  fromNumber: string;
  toNumber: string;
  occurredAt: string;
  pageCount: number | null;
  providerName: string;
  providerFaxId: string | null;
  providerResult: string;
  filename: string;
  mimeType: string;
  bytes: ArrayBuffer;
}

export interface FaxEmailNotificationResult {
  messageId: string;
  attached: boolean;
}

export interface FaxEmailNotifier {
  send(input: FaxEmailNotification): Promise<FaxEmailNotificationResult>;
}

export class DemoFaxEmailNotifier implements FaxEmailNotifier {
  async send(input: FaxEmailNotification): Promise<FaxEmailNotificationResult> {
    if (input.toNumber.endsWith("0002") && input.attempt === 1) {
      throw new Error("Demo email delivery failed on the first attempt.");
    }
    return {
      messageId: `demo-${input.kind}-${input.faxJobId}`,
      attached: true,
    };
  }
}

interface EmailSender {
  send(message: EmailMessageBuilder): Promise<EmailSendResult>;
}

export class CloudflareFaxEmailNotifier implements FaxEmailNotifier {
  constructor(
    private readonly email: EmailSender,
    private readonly config: {
      fromAddress: string;
      appBaseUrl: string;
      maxAttachmentBytes: number;
    },
  ) {}

  async send(input: FaxEmailNotification): Promise<FaxEmailNotificationResult> {
    const attached = input.bytes.byteLength <= this.config.maxAttachmentBytes;
    const content = renderFaxEmail(input, { attached, appBaseUrl: this.config.appBaseUrl });

    const result = await this.email.send({
      from: { name: "Family Fax", email: this.config.fromAddress },
      to: input.destinationEmail,
      ...content,
      attachments: attached
        ? [
            {
              disposition: "attachment",
              filename: input.filename,
              type: input.mimeType,
              content: input.bytes,
            },
          ]
        : [],
    });
    return { messageId: result.messageId, attached };
  }
}
