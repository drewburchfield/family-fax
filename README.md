# Family Fax

Family Fax lets a household send and receive faxes from a browser. Combine PDFs and photos, preview the pages, and follow delivery. Everyone in the household can use the same number and private archive.

![Family Fax in demo mode with a household line open and actions to send or receive a fax](docs/family-fax-demo.jpg)

## Try it locally

The demo simulates fax delivery, email, and billing on your machine. You can try both directions with the built-in sample document. You need Git and Node.js 22.19 or newer. Run these commands in a terminal. If you already have the repository, open its directory and start with `npm ci`.

```sh
git clone https://github.com/drewburchfield/family-fax.git
cd family-fax
npm ci
npm run db:migrate:local
npm run dev
```

Open the local URL printed by the development server, usually <http://localhost:5173>. Leave the server running.

1. Select **Send a fax**, then **Use a sample PDF and number**. The sample number belongs to the simulated recipient. Edit the cover sheet and select **Prepare and preview**.
2. If your household needs a line, search the suggested area codes, choose a number, and confirm the simulated rental. You can reuse this number for replies.
3. Review the pages and destination. Select **Send fax**, then **Follow transmission** to see the result.
4. Return home and select **Receive a fax**, then **Receive a sample fax**. Open the latest reply and download the PDF.
5. In **Archive**, search for `(202) 555-0123` to find the sample reply. In **Fax line**, change the forwarding address or release the number.

You can also run `npm run demo:seed` in a second terminal to add a sample reply. It opens a demo line if needed. For another port, pass the server URL, for example `npm run demo:seed -- http://localhost:5174`.

Run `npm run preview:emails` to view the receipt designs in `.tmp/email-previews/index.html`. The [email guide](docs/EMAIL_DESIGN.md) describes the HTML, plain text, and attachment options.

## Self-hosting

Use [SignalWire](docs/SIGNALWIRE_SETUP.md) for a live fax line. Family Fax also supports existing Sinch installations. The [self-hosting guide](docs/SELF_HOSTING.md) covers private deployment on Cloudflare and access for household members.

## Features

- Mobile-first send, receive, archive, activity, and fax-line controls
- Cover sheets, photo conversion, PDF merging, and page previews in your browser
- Near-real-time email confirmations for received and successfully delivered faxes
- Private storage for fax records in Cloudflare D1, a SQL database, and for documents in Cloudflare R2, a file store
- Durable number and fax workflows with hourly recovery
- Correlated event timelines, raw provider artifacts, health checks, and deployment metadata
- Cloudflare Access authentication and narrowly routed provider webhooks
- Explicit price confirmation before paid provider actions
- No automatic replay after an ambiguous fax submission

## Verify the project

```sh
npm run verify
npx playwright install chromium
npm run test:e2e
```

Stop the local server before running the browser tests. The browser suite uses an isolated demo configuration for Wrangler, Cloudflare’s command-line tool. A preflight aborts the suite unless the running app reports the demo provider. See [Verification](docs/VERIFICATION.md) for the full test matrix and live provider checks.

## Architecture

```mermaid
flowchart LR
  B["Household browser"] --> A["Cloudflare Access"]
  A --> W["Worker and React app"]
  W --> D["D1 metadata"]
  W --> R["Private R2 documents"]
  W --> F["SignalWire Fax and Numbers APIs"]
  F --> H["Basic-authenticated webhooks"]
  H --> W
  W --> E["Cloudflare Email Service"]
  W --> Q["Workflows and hourly recovery"]
```

Production uses Cloudflare Workers, static assets, Access, D1, R2, Workflows, Cron, and Email Service. SignalWire handles fax-capable numbers and fax delivery.

Start with [Self-hosting](docs/SELF_HOSTING.md), then follow [SignalWire setup](docs/SIGNALWIRE_SETUP.md). [Operations](docs/OPERATIONS.md) covers monitoring and recovery. [Privacy and compliance](docs/PRIVACY_AND_COMPLIANCE.md) explains the sensitive-data boundary.

## Configuration

Committed defaults use `FAX_PROVIDER=demo` and `AUTH_MODE=dev`. Copy the templates for a private deployment:

```sh
cp .env.production.example .env.production
cp .wrangler.production.example.jsonc .wrangler.production.jsonc
```

The ignored copies hold all account, hostname, email, pricing, and provider values. Important controls include:

| Variable | Purpose |
| --- | --- |
| `DEFAULT_PHONE_COUNTRY` | Country selector default, `US` by default |
| `PREFERRED_AREA_CODES` | Ordered local-number search preference |
| `DEFAULT_RENTAL_MONTHS` | Initial scheduled line term |
| `SIGNALWIRE_LOCAL_NUMBER_MONTHLY_PRICE` | Operator-confirmed price estimate shown before purchase |
| `SIGNALWIRE_MINIMUM_NUMBER_HOLD_DAYS` | Provider release hold for the current account |
| `MAX_EMAIL_ATTACHMENT_BYTES` | Largest fax PDF attached to a confirmation email |
| `DEFAULT_RETENTION` | `forever`, the supported release policy |

See [.env.production.example](.env.production.example) for the complete list.

## Billing boundary

SignalWire number rental and fax usage create provider charges. Family Fax displays the configured monthly number estimate and asks for confirmation before purchase. SignalWire owns billing and release eligibility. Family Fax schedules its own release requests and verifies provider state.

Cloudflare has separate account limits and terms for Workers, D1, R2, Workflows, and Email Service. Review the current provider pages before deployment:

- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- [R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- [Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/)
- [Cloudflare Email Service](https://developers.cloudflare.com/email-service/)
- [SignalWire Fax pricing](https://signalwire.com/pricing/fax)
- [SignalWire phone-number API](https://signalwire.com/docs/apis/rest/phone-numbers)

## Safety defaults

- Development authentication accepts localhost requests only.
- Production deployments require Cloudflare Access.
- Paid actions require an explicit confirmation of the displayed quote.
- A number rental records the selected candidate before the provider mutation and never rents a replacement automatically.
- An uncertain fax submission becomes `status_unknown` and is never replayed automatically.
- The selected household line is reused without changing its release schedule.
- The Fax line page owns number search, purchase, renewal, release, and provider diagnostics.
- R2 remains private. Authenticated app downloads and expiring single-document provider tokens are the only document reads.
- Fax metadata and provider payloads are retained in full. The audit boundary removes credential-bearing fields.

Never deploy real documents with `AUTH_MODE=dev`.

## Project layout

```text
src/client        React interface and browser PDF preparation
src/domain        Configuration, validation, and state machines
src/providers     Demo, SignalWire, and optional Sinch adapters
src/server        API, auth, repositories, storage, and services
src/worker        Cloudflare entry point, Workflows, and recovery sweep
migrations        D1 schema
e2e               Desktop and mobile household journeys
docs              Deployment, operations, privacy, and verification
```

## Provider testing boundary

The SignalWire adapter has request, response, callback, credential-scope, and lifecycle contract tests. SignalWire does not provide shared fake fax credentials or a fax sandbox. The first production operator must complete a controlled live smoke test with synthetic documents and their own account. The procedure is in [SignalWire setup](docs/SIGNALWIRE_SETUP.md).

## Contributing and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Use [GitHub private vulnerability reporting](https://github.com/drewburchfield/family-fax/security/advisories/new) for security issues. Never include real fax content, medical information, credentials, account identifiers, phone numbers, email addresses, or deployment domains in public reports.

## License

MIT. See [LICENSE](LICENSE).
