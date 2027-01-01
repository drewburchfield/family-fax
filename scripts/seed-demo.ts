import type { BootstrapResponse } from "../src/client/api/client";
import { pendingHouseholdLine, selectHouseholdLine } from "../src/client/lib/household-line";
import type { TemporaryNumber } from "../src/shared/contracts";

const baseUrl = (process.argv[2] ?? "http://127.0.0.1:5173").replace(/\/$/, "");
const mutationHeaders = {
  Origin: baseUrl,
  "Content-Type": "application/json",
  "X-Family-Fax-Request": "1",
};

const bootstrap = await json<BootstrapResponse>("/api/bootstrap");

if (!bootstrap.config.isDemo || bootstrap.config.provider !== "demo") {
  throw new Error("The seed command runs only in demo mode so it cannot create a provider charge.");
}

const existing = selectHouseholdLine(bootstrap.activeNumbers, "demo", bootstrap.config.householdLineId);
const pending = pendingHouseholdLine(bootstrap.activeNumbers, "demo");
const active = existing ?? await (pending ? pollForNumber(pending.id) : openLine());
await json("/api/demo/incoming", {
  method: "POST",
  headers: mutationHeaders,
  body: JSON.stringify({ toNumber: active.e164, fromNumber: "+12025550123" }),
});
console.log(`Received a sample fax on ${active.e164}. Open Receive to view it, or Fax line to release the number.`);

async function openLine() {
  const fax = await json<{ id: string }>("/api/faxes", {
    method: "POST",
    headers: mutationHeaders,
    body: JSON.stringify({
      mode: "receive-only",
      toNumber: null,
      requestedTtlDays: null,
      requestedRentalMonths: bootstrap.config.defaultRentalMonths,
      coverData: null,
    }),
  });
  await json(`/api/faxes/${fax.id}/prepare`, {
    method: "POST",
    headers: mutationHeaders,
    body: JSON.stringify({ finalDocumentId: null, pageCount: null }),
  });
  const search = await json<{ candidates: Array<Record<string, unknown>> }>("/api/numbers/search", {
    method: "POST",
    headers: mutationHeaders,
    body: JSON.stringify({ areaCodes: bootstrap.config.preferredAreaCodes }),
  });
  if (!search.candidates[0]) throw new Error("Demo number inventory is empty.");
  const started = await json<{ number: TemporaryNumber }>(`/api/faxes/${fax.id}/start`, {
    method: "POST",
    headers: mutationHeaders,
    body: JSON.stringify({
      candidate: search.candidates[0],
      forwardingEmail: bootstrap.config.defaultForwardEmail,
      confirmed: true,
    }),
  });

  return pollForNumber(started.number.id);
}

async function pollForNumber(id: string): Promise<TemporaryNumber> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const latest = await json<{ activeNumbers: TemporaryNumber[] }>("/api/bootstrap");
    const number = latest.activeNumbers.find((item) => item.id === id);
    if (number?.state === "active" && number.e164) return number;
    if (number && ["provision_failed", "released"].includes(number.state)) {
      throw new Error(`Demo number entered ${number.state}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Timed out waiting for the demo number workflow.");
}

async function json<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, init);
  if (!response.ok) {
    throw new Error(`${init?.method ?? "GET"} ${path} failed with HTTP ${response.status}: ${await response.text()}`);
  }
  return await response.json() as T;
}
