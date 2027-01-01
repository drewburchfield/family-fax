/** Shared, image-free layout for product emails. See docs/EMAIL_DESIGN.md. */
export interface TransactionalEmail {
  subject: string;
  preview: string;
  status: string;
  title: string;
  summary: string;
  facts: { label: string; value: string }[];
  document: { title: string; description: string; filename?: string };
  action: { label: string; url: string };
  destinationEmail: string;
}

export function renderTransactionalEmail(input: TransactionalEmail): {
  subject: string;
  html: string;
  text: string;
} {
  const actionUrl = new URL(input.action.url);
  if (!["https:", "http:"].includes(actionUrl.protocol)) {
    throw new Error("Email actions require an HTTP or HTTPS URL.");
  }
  const escape = escapeHtml;
  const facts = input.facts.map(({ label, value }) => `
    <tr><th scope="row" align="left" valign="top" style="width:100px;padding:12px 12px 12px 0;border-bottom:1px solid #e4e7eb;color:#526170;font-size:14px;font-weight:400;line-height:22px;">${escape(label)}</th>
    <td valign="top" style="padding:12px 0;border-bottom:1px solid #e4e7eb;color:#142437;font-size:14px;font-weight:600;line-height:22px;overflow-wrap:anywhere;word-break:break-word;">${escape(value)}</td></tr>`).join("");
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${escape(input.subject)}</title>
<style>@media only screen and (max-width:600px){.outer{padding:16px 8px!important}.content{padding:28px 24px!important}.heading{font-size:30px!important;line-height:36px!important}.brand{padding:24px!important}}</style></head>
<body style="margin:0;padding:0;background-color:#f2eee5;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;">
<div style="display:none;font-size:1px;line-height:1px;color:#f2eee5;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escape(input.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f2eee5;"><tr><td class="outer" align="center" style="padding:40px 16px;">
<!--[if mso]><table role="presentation" width="560" align="center"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#ffffff;border:1px solid #d4ccbd;border-radius:8px;">
<tr><td class="brand" style="padding:28px 36px;background-color:#142437;border-radius:7px 7px 0 0;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td aria-hidden="true" style="padding-right:12px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="bottom" style="padding-right:3px;"><div style="width:5px;height:8px;background-color:#d45d2b;font-size:0;">&nbsp;</div></td><td valign="bottom" style="padding-right:3px;"><div style="width:5px;height:15px;background-color:#d45d2b;font-size:0;">&nbsp;</div></td><td valign="bottom"><div style="width:5px;height:22px;background-color:#d45d2b;font-size:0;">&nbsp;</div></td></tr></table></td><td style="color:#ffffff;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:30px;">Family Fax</td></tr></table>
</td></tr>
<tr><td class="content" style="padding:36px;">
<p style="margin:0 0 20px;color:#2d6d58;font-size:13px;font-weight:700;line-height:20px;">${escape(input.status)}</p>
<h1 class="heading" style="margin:0 0 14px;color:#142437;font-family:Georgia,'Times New Roman',serif;font-size:36px;font-weight:400;line-height:42px;letter-spacing:-1px;">${escape(input.title)}</h1>
<p style="margin:0 0 24px;color:#526170;font-size:16px;line-height:25px;">${escape(input.summary)}</p>
<table aria-label="Fax details" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #e4e7eb;border-collapse:collapse;">${facts}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;background-color:#f7f8fa;border:1px solid #e4e7eb;border-radius:4px;"><tr><td style="padding:18px 20px;">
<p style="margin:0 0 5px;color:#142437;font-size:14px;line-height:21px;font-weight:700;">${escape(input.document.title)}</p>
<p style="margin:0;color:#526170;font-size:13px;line-height:21px;">${escape(input.document.description)}</p>
${input.document.filename ? `<p style="margin:8px 0 0;color:#526170;font-size:12px;line-height:18px;overflow-wrap:anywhere;word-break:break-all;">${escape(input.document.filename)}</p>` : ""}
</td></tr></table>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;"><tr><td align="center" bgcolor="#24567d" style="border-radius:4px;mso-padding-alt:14px 24px;"><a href="${escape(actionUrl.href)}" style="display:inline-block;padding:14px 24px;border:1px solid #24567d;border-radius:4px;color:#ffffff;font-size:14px;font-weight:700;line-height:20px;text-decoration:none;mso-padding-alt:0;">${escape(input.action.label)}</a></td></tr></table>
<p style="margin:14px 0 0;color:#526170;font-size:12px;line-height:19px;">Your archived copy and delivery details are available in Family Fax.</p>
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;"><tr><td align="center" style="padding:22px 16px;color:#526170;font-size:12px;line-height:19px;overflow-wrap:anywhere;word-break:break-word;">Sent to ${escape(input.destinationEmail)} for your Family Fax line.<br>This is an automatic notification. Replies are not monitored.</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  return {
    subject: input.subject,
    html,
    text: [
      "Family Fax", "", input.title, input.summary, "",
      ...input.facts.map(({ label, value }) => `${label}: ${value}`), "",
      input.document.title, input.document.description,
      ...(input.document.filename ? [input.document.filename] : []), "",
      `${input.action.label}: ${actionUrl.href}`, "",
      `Sent to ${input.destinationEmail} for your Family Fax line.`,
      "This is an automatic notification. Replies are not monitored.",
    ].join("\n"),
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}
