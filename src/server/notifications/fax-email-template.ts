import { parsePhoneNumberFromString } from "libphonenumber-js";

import type { FaxEmailNotification } from "./fax-email";
import { renderTransactionalEmail } from "./transactional-email";

export function renderFaxEmail(
  input: FaxEmailNotification,
  options: { attached: boolean; appBaseUrl: string },
) {
  const incoming = input.kind === "inbound_received";
  const from = formatPhone(input.fromNumber);
  const to = formatPhone(input.toNumber);
  const pages = input.pageCount === null ? "Not reported" : `${input.pageCount} ${input.pageCount === 1 ? "page" : "pages"}`;
  return renderTransactionalEmail({
    subject: incoming ? `Fax received from ${from}` : `Fax delivered to ${to}`,
    preview: `${incoming ? "A new fax is ready to view." : "Your fax was delivered successfully."} ${options.attached ? "PDF attached." : "Open Family Fax to view the PDF."}`,
    status: incoming ? "Received successfully" : "Delivery confirmed",
    title: incoming ? "A new fax has arrived." : "Your fax was delivered.",
    summary: incoming
      ? "Your incoming fax is ready. Open the document to see what was sent."
      : "The receiving fax machine accepted your document. Your delivery receipt is below.",
    facts: [
      { label: "From", value: from },
      { label: "To", value: to },
      { label: incoming ? "Received" : "Delivered", value: formatDate(input.occurredAt) },
      { label: "Document", value: pages },
    ],
    document: options.attached ? {
      title: "PDF attached",
      description: incoming ? "The received document is attached to this email." : "A copy of the exact fax packet you sent is attached.",
      filename: input.filename,
    } : {
      title: "Your PDF is available online",
      description: "This document exceeds the email attachment limit. Use the button below to open your archived copy.",
    },
    action: {
      label: incoming ? "View received fax" : "View delivery receipt",
      url: new URL(`/activity/${encodeURIComponent(input.faxJobId)}`, options.appBaseUrl).href,
    },
    destinationEmail: input.destinationEmail,
  });
}

function formatPhone(value: string): string {
  const phone = parsePhoneNumberFromString(value);
  if (!phone) return value;
  return phone.country === "US" ? phone.formatNational() : phone.formatInternational();
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time unavailable";
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
    timeZone: "UTC", timeZoneName: "short",
  }).format(date);
}
