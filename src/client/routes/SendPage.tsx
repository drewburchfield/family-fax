import { useEffect, useState } from "react";
import type { CountryCode } from "libphonenumber-js";
import { Link } from "react-router-dom";

import type { CoverSheetData, TemporaryNumber } from "../../shared/contracts";
import { api, ApiError } from "../api/client";
import { PageIntro, useFamilyFax } from "../components/AppShell";
import { CoverSheetEditor } from "../components/CoverSheetEditor";
import { DocumentQueue, type QueuedDocument } from "../components/DocumentQueue";
import { LineSetup } from "../components/LineSetup";
import { formatPhone } from "../components/NumberCard";
import {
  normalizeFaxNumber,
  PhoneNumberField,
} from "../components/PhoneNumberField";
import { PdfPreview } from "../components/PdfPreview";
import {
  eligibleHouseholdLines,
  pendingHouseholdLine,
  selectHouseholdLine,
} from "../lib/household-line";

export function SendPage() {
  const { bootstrap, refresh } = useFamilyFax();
  const [country, setCountry] = useState<CountryCode>(bootstrap.config.defaultPhoneCountry);
  const [destination, setDestination] = useState("");
  const [cover, setCover] = useState<CoverSheetData>(() => defaultCover(bootstrap));
  const [documents, setDocuments] = useState<QueuedDocument[]>([]);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [faxJobId, setFaxJobId] = useState<string | null>(null);
  const householdLines = eligibleHouseholdLines(
    bootstrap.activeNumbers,
    bootstrap.config.provider,
  );
  const initialLine = selectHouseholdLine(
    householdLines,
    bootstrap.config.provider,
    bootstrap.config.householdLineId,
  );
  const [selectedLineId, setSelectedLineId] = useState<string | null>(initialLine?.id ?? null);
  const [sendingLine, setSendingLine] = useState<TemporaryNumber | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | Error | null>(null);

  useEffect(() => {
    const url = previewBlob && URL.createObjectURL(previewBlob);
    setPreviewUrl(url);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [previewBlob]);

  useEffect(() => {
    if (!faxJobId || sendingLine) return;
    const refreshLines = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener("focus", refreshLines);
    document.addEventListener("visibilitychange", refreshLines);
    return () => {
      window.removeEventListener("focus", refreshLines);
      document.removeEventListener("visibilitychange", refreshLines);
    };
  }, [faxJobId, sendingLine, refresh]);

  const selectedLine = householdLines.find((line) => line.id === selectedLineId)
    ?? initialLine;
  const canPrepare = destination.trim().length > 0 && documents.length > 0 && !busy;
  const packetLocked = busy || Boolean(faxJobId);

  useEffect(() => {
    if (error) document.querySelector(".error-notice")?.scrollIntoView?.({ block: "center" });
    else if (previewUrl && !sendingLine) document.querySelector(".flow-preview")?.scrollIntoView?.({ block: "nearest" });
  }, [previewUrl, error, sendingLine]);

  const useSample = async () => {
    setBusy(true);
    setError(null);
    try {
      const { demoFaxPdf } = await import("../../shared/demo-pdf");
      const file = new File([new Uint8Array(await demoFaxPdf())], "sample.pdf", { type: "application/pdf" });
      setCountry("US");
      setDestination("6155550123");
      setDocuments([{ id: crypto.randomUUID(), name: file.name, type: file.type, size: file.size, source: file, warnings: [] }]);
    } catch (caught) {
      setError(asError(caught));
    } finally {
      setBusy(false);
    }
  };

  const prepare = async () => {
    setBusy(true);
    setError(null);
    let createdJobId: string | null = null;
    try {
      const normalizedDestination = normalizeFaxNumber(destination, country);
      const { prepareFaxPacket } = await import("../lib/pdf");
      const packet = await prepareFaxPacket(
        documents.map((document) => document.source),
        cover,
        { limits: bootstrap.config.limits },
      );
      const job = await api.createFax({
        mode: "send-only",
        toNumber: normalizedDestination,
        requestedTtlDays: null,
        requestedRentalMonths: null,
        coverData: cover,
      });
      createdJobId = job.id;
      for (const [index, document] of documents.entries()) {
        const bytes = await document.source.arrayBuffer();
        const metadata = packet.documents[index]!;
        await api.uploadDocument(
          job.id,
          `original-${index + 1}-${crypto.randomUUID()}`,
          new Blob([bytes], { type: document.type }),
          {
            kind: "original",
            sha256: metadata.sha256,
            displayName: document.name,
            pageCount: metadata.pageCount,
          },
        );
      }
      const finalDocumentId = `packet-${crypto.randomUUID()}`;
      const packetBlob = new Blob([copyBytes(packet.bytes)], { type: "application/pdf" });
      await api.uploadDocument(job.id, finalDocumentId, packetBlob, {
        kind: "final-packet",
        sha256: packet.sha256,
        displayName: "fax-packet.pdf",
        pageCount: packet.pageCount,
      });
      await api.prepareFax(job.id, finalDocumentId, packet.pageCount);
      setPreviewBlob(packetBlob);
      setPageCount(packet.pageCount);
      setWarnings(packet.warnings);
      setFaxJobId(job.id);
    } catch (caught) {
      const original = asError(caught);
      if (createdJobId) {
        try {
          await api.cancelFax(createdJobId, original.message);
        } catch (cancelError) {
          setError(new Error(
            `${original.message} The incomplete fax could not be canceled automatically: ${asError(cancelError).message}`,
          ));
          return;
        }
      }
      setError(original);
    } finally {
      setBusy(false);
    }
  };

  const editPacket = async () => {
    if (!faxJobId) return;
    setBusy(true);
    setError(null);
    try {
      await api.cancelFax(faxJobId, "Reopened for editing before sending.");
      setFaxJobId(null);
      setPreviewBlob(null);
      setPageCount(null);
      setWarnings([]);
    } catch (caught) {
      setError(asError(caught));
    } finally {
      setBusy(false);
    }
  };

  const sendFrom = async (line: TemporaryNumber) => {
    if (!faxJobId || !line.e164) return;
    setBusy(true);
    setError(null);
    try {
      await api.startFaxWithExistingNumber(faxJobId, line.id);
      setSendingLine(line);
      setNotice(`The fax is sending from ${formatPhone(line.e164)}.`);
      await refresh();
    } catch (caught) {
      setError(asError(caught));
      // A different tab may have released the line. Never retry a send here.
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  if (sendingLine) {
    return (
      <>
        <PageIntro eyebrow="Transmission started" title="The fax is on its way.">
          <p>{bootstrap.config.isDemo
            ? "Follow the simulated transmission to see its delivery receipt."
            : "Follow the transmission for updates. We’ll email you when the fax arrives."}</p>
        </PageIntro>
        {notice ? <p className="success-notice" role="status">{notice}</p> : null}
        {error ? <ErrorNotice error={error} /> : null}
        <section className="form-card">
          <p className="section-kicker">Sending line</p>
          <h2>{formatPhone(sendingLine.e164!)}</h2>
          <p className="quiet-note">The line remains open for replies under its existing release schedule.</p>
        </section>
        <div className="completion-actions">
          <Link className="button button-primary" to={`/activity/${faxJobId}`}>Follow transmission</Link>
          <Link className="button button-secondary" to="/">Back home</Link>
        </div>
      </>
    );
  }

  return (
    <>
      <PageIntro eyebrow="Household fax" title="Send a fax">
        <p>Preview the documents and confirm the destination before you send.</p>
        {bootstrap.config.isDemo && !documents.length && !destination && (
          <button className="button button-secondary" type="button" disabled={busy} onClick={useSample}>
            Use a sample PDF and number
          </button>
        )}
      </PageIntro>
      {error ? <ErrorNotice error={error} /> : null}
      <div className="flow-layout">
        <div className="flow-main">
          <section className="form-card">
            <div className="step-heading"><span>1</span><div><p className="section-kicker">Destination</p><h2>Where is this going?</h2></div></div>
            <PhoneNumberField
              country={country}
              value={destination}
              onCountryChange={setCountry}
              onChange={setDestination}
              disabled={packetLocked}
            />
          </section>
          <section className="form-card">
            <div className="step-heading"><span>2</span><div><p className="section-kicker">Packet</p><h2>Build what they will receive</h2></div></div>
            <CoverSheetEditor value={cover} onChange={setCover} disabled={packetLocked} />
            <DocumentQueue documents={documents} onChange={setDocuments} disabled={packetLocked} />
            {faxJobId ? <button type="button" className="button button-secondary" disabled={busy} onClick={editPacket}>Edit packet</button> : null}
            {!faxJobId ? (
              <button type="button" className="button button-primary button-wide" disabled={!canPrepare} onClick={() => void prepare()}>
                {busy ? "Preparing…" : "Prepare and preview"}
              </button>
            ) : null}
          </section>
          {faxJobId ? (
            <section className="form-card send-confirmation">
              <div className="step-heading"><span>3</span><div><p className="section-kicker">Confirmation</p><h2>Send from the household line</h2></div></div>
              {selectedLine ? (
                <>
                  {householdLines.length > 1 ? (
                    <label>
                      Sending line
                      <select value={selectedLine.id} onChange={(event) => setSelectedLineId(event.currentTarget.value)} disabled={busy}>
                        {householdLines.map((line) => (
                          <option key={line.id} value={line.id}>{formatPhone(line.e164!)}</option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  <div className="send-line-confirmation">
                    <div><span>Send from</span><strong>{formatPhone(selectedLine.e164!)}</strong></div>
                    <div><span>Send to</span><strong>{formatPhone(normalizeFaxNumber(destination, country))}</strong></div>
                  </div>
                  <button type="button" className="button button-primary button-wide" disabled={busy} onClick={() => void sendFrom(selectedLine)}>
                    {busy ? "Starting…" : "Send fax"}
                  </button>
                  <Link className="quiet-link" to="/fax-line" target="_blank" rel="noopener">Manage the household fax line in a new tab</Link>
                </>
              ) : (
                <LineSetup purpose="resume-send" initialNumber={pendingHouseholdLine(bootstrap.activeNumbers, bootstrap.config.provider)} onStarted={(line) => {
                  setSelectedLineId(line.id);
                  void refresh();
                }} />
              )}
            </section>
          ) : null}
        </div>
        <aside className="flow-preview">
          <PdfPreview url={previewUrl} pageCount={pageCount} />
          {warnings.length ? <div className="warning-list"><strong>Check before sending</strong>{warnings.map((warning) => <p key={warning}>{warning}</p>)}</div> : null}
        </aside>
      </div>
    </>
  );
}

export function ErrorNotice({ error }: { error: Error }) {
  return (
    <div className="error-notice" role="alert">
      <strong>That did not work yet.</strong>
      <p>{error.message}</p>
      {error instanceof ApiError && error.correlationId ? <small>Reference: {error.correlationId}</small> : null}
    </div>
  );
}

function defaultCover(bootstrap: ReturnType<typeof useFamilyFax>["bootstrap"]): CoverSheetData {
  const template = bootstrap.templates.find((item) => item.isDefault);
  return template?.data ?? {
    recipient: "",
    sender: "",
    subject: "",
    callbackNumber: "",
    note: "Please see the attached documents.",
    enabled: true,
  };
}

function asError(value: unknown): ApiError | Error {
  return value instanceof Error ? value : new Error("The operation could not be completed.");
}

function copyBytes(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}
