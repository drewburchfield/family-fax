import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { FaxEmailNotification } from "../src/server/notifications/fax-email";
import { renderFaxEmail } from "../src/server/notifications/fax-email-template";

const output = resolve(".tmp/email-previews");
mkdirSync(output, { recursive: true });
const sample: FaxEmailNotification = {
  kind: "inbound_received", faxJobId: "preview-fax", attempt: 1,
  destinationEmail: "family@example.com", fromNumber: "+16295550123", toNumber: "+16295550456",
  occurredAt: "2026-09-15T14:26:00Z", pageCount: 3,
  providerName: "signalwire", providerFaxId: "preview", providerResult: "delivered",
  filename: "received-fax.pdf", mimeType: "application/pdf", bytes: new ArrayBuffer(20),
};
const variants = [
  { name: "incoming", label: "Incoming fax", kind: "inbound_received", attached: true },
  { name: "delivered", label: "Delivery receipt", kind: "outbound_delivered", attached: true },
  { name: "online-copy", label: "Large document", kind: "inbound_received", attached: false },
] as const;
for (const variant of variants) {
  const message = renderFaxEmail({ ...sample, kind: variant.kind }, { attached: variant.attached, appBaseUrl: "https://fax.example.com" });
  writeFileSync(resolve(output, `${variant.name}.html`), message.html);
  writeFileSync(resolve(output, `${variant.name}.txt`), message.text);
}
writeFileSync(resolve(output, "index.html"), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Family Fax email previews</title><style>body{margin:0;background:#f2eee5;color:#142437;font:16px Arial,sans-serif}header{padding:28px 32px;background:#142437;color:white}h1{margin:0 0 8px;font:32px Georgia,serif}p{margin:0;font-size:14px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,390px),1fr));gap:24px;padding:24px}h2{font-size:16px}iframe{width:100%;height:1000px;border:1px solid #d4ccbd;background:white}a{color:#24567d}</style><header><h1>Family Fax</h1><p>Transactional email previews · Synthetic example data</p></header><main>${variants.map(v => `<section><h2>${v.label}</h2><p><a href="${v.name}.html">Open email</a> · <a href="${v.name}.txt">Plain text</a></p><iframe title="${v.label}" src="${v.name}.html"></iframe></section>`).join("")}</main></html>`);
console.log(`Email previews: ${resolve(output, "index.html")}`);
