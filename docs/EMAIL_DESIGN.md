# Transactional emails

Family Fax sends an email when a fax arrives or reaches its destination. Each message includes HTML and plain text, plus a link to the archived fax. Large files stay in the archive when they exceed the attachment limit.

## Design reference

The layout takes inspiration from [React Email's Vercel notification template](https://github.com/resend/react-email/blob/canary/apps/demo/emails/Community/notifications/vercel-invite-user.tsx), listed in [Resend's React Email template gallery](https://react.email/templates): a compact container, clear heading, concise context, one action and a quiet transactional footer. The implementation is original HTML, using the existing Cloudflare Email binding. It adds no email rendering service or dependency.

The existing product palette carries through: navy `#142437`, blue `#24567d`, paper `#f2eee5`, orange signal bars `#d45d2b`, and green status text `#2d6d58`. Georgia headings echo the application; Arial body text works without downloading fonts. Tables, inline styles, an Outlook width wrapper and mobile padding keep the content usable across email clients. The wordmark works with images disabled.

## Content contract

- Sender display name: Family Fax.
- Subject identifies the event and formatted phone number.
- Hidden preview text identifies whether a PDF is attached.
- Facts show the sending line, receiving line, date with explicit UTC timezone, and page count.
- One action opens the existing authenticated activity page. No public document token is placed in email.
- The attachment notice describes the actual attachment decision. Original bytes and filenames remain intact.
- Provider IDs and technical results are available on the activity page. They stay out of the email body.
- Patient names and document contents are never read into the template.
- All variable HTML content is escaped. Plain text carries the same facts and action URL.

## Preview and extend

Run `npm run preview:emails`, then open `.tmp/email-previews/index.html`. The previews use synthetic data and send no emails. Each variant also has a standalone HTML and text file. Browser previews verify layout; they are not a substitute for real Gmail, Outlook and Apple Mail delivery checks.

`transactional-email.ts` owns the shared shell. `fax-email-template.ts` maps fax events to customer-facing copy. Future transactional events should reuse the shell, supplying their own status, facts and action. Templates do not add new notification triggers.
