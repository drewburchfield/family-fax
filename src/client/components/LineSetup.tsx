import { useEffect, useRef, useState } from "react";

import type { TemporaryNumber } from "../../shared/contracts";
import { api, type NumberCandidate } from "../api/client";
import { useTemporaryNumberPoll } from "../hooks/useTemporaryNumberPoll";
import { ErrorNotice } from "../routes/SendPage";
import { useFamilyFax } from "./AppShell";
import { ConfirmCost, formatMoney } from "./ConfirmCost";
import { formatPhone, NumberCard } from "./NumberCard";

export function LineSetup({
  purpose,
  onStarted,
  initialNumber = null,
  disabled = false,
  onOpeningChange,
}: {
  purpose: "household-line" | "resume-send";
  onStarted(number: TemporaryNumber, faxJobId: string): void;
  initialNumber?: TemporaryNumber | null;
  disabled?: boolean;
  onOpeningChange?(opening: boolean): void;
}) {
  const { bootstrap } = useFamilyFax();
  const [email, setEmail] = useState(bootstrap.config.defaultForwardEmail);
  const [rentalTerm, setRentalTerm] = useState<number | "manual">(
    bootstrap.config.defaultRentalMonths,
  );
  const terms = new Set(bootstrap.config.rentalMonthPresets);
  if (rentalTerm !== "manual") terms.add(rentalTerm);
  const [faxJobId, setFaxJobId] = useState<string | null>(initialNumber?.faxJobId ?? null);
  const [candidates, setCandidates] = useState<NumberCandidate[]>([]);
  const [selected, setSelected] = useState<NumberCandidate | null>(null);
  const [number, setNumber] = useState<TemporaryNumber | null>(initialNumber);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const completedNumberId = useRef<string | null>(null);

  useEffect(() => {
    if (!selected || !dialog.current) return;
    if (dialog.current.showModal) dialog.current.showModal();
    else dialog.current.open = true;
  }, [selected]);

  useTemporaryNumberPoll(number, setNumber, setError);

  const opening = Boolean(busy || (number && ["requested", "provisioning", "activating", "cleaning"].includes(number.state)));
  useEffect(() => {
    onOpeningChange?.(opening);
    return () => onOpeningChange?.(false);
  }, [onOpeningChange, opening]);

  useEffect(() => {
    if (
      number?.state !== "active" ||
      !faxJobId ||
      completedNumberId.current === number.id
    ) return;
    completedNumberId.current = number.id;
    onStarted(number, faxJobId);
  }, [faxJobId, number, onStarted]);

  const search = async () => {
    if (!emailInput.current?.reportValidity()) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.searchNumbers(bootstrap.config.preferredAreaCodes);
      if (!result.candidates.length) {
        throw new Error("No fax-capable numbers are available in the preferred area codes right now.");
      }
      setCandidates(result.candidates);
    } catch (caught) {
      setError(caught instanceof Error ? caught : new Error("Number search failed."));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!selected || busy || disabled || !emailInput.current?.validity.valid) return;
    setBusy(true);
    setError(null);
    let createdJobId: string | null = null;
    try {
      const job = await api.createFax({
        mode: "receive-only",
        toNumber: null,
        requestedTtlDays: null,
        requestedRentalMonths: rentalTerm === "manual" ? null : rentalTerm,
        coverData: null,
      });
      createdJobId = job.id;
      await api.prepareFax(job.id, null, null);
      const started = await api.startFax(job.id, selected, email);
      setFaxJobId(job.id);
      setNumber(started.number);
      setSelected(null);
    } catch (caught) {
      setSelected(null);
      setCandidates([]);
      const original = caught instanceof Error ? caught : new Error("The fax line could not be opened.");
      if (createdJobId) {
        try {
          await api.cancelFax(createdJobId, original.message);
        } catch (cancelError) {
          const message = cancelError instanceof Error
            ? cancelError.message
            : "Unknown cancellation error.";
          setError(new Error(
            `${original.message} The incomplete line request could not be canceled automatically: ${message}`,
          ));
          return;
        }
      }
      setError(original);
    } finally {
      setBusy(false);
    }
  };

  if (number) {
    return (
      <section className="line-setup-result" aria-live="polite">
        <div className="section-heading-row">
          <div>
            <p className="section-kicker">Line setup</p>
            <h2>{number.state === "active" ? "Fax line ready" : number.state === "provision_failed" ? "Line setup failed" : "Opening the fax line"}</h2>
          </div>
        </div>
        {error ? <ErrorNotice error={error} /> : null}
        <NumberCard number={number} busy={busy} />
        {number.state === "provision_failed" ? (
          <button type="button" className="button button-secondary" onClick={() => {
            setNumber(null);
            setFaxJobId(null);
            setCandidates([]);
            setError(null);
          }}>Try again</button>
        ) : null}
      </section>
    );
  }

  return (
    <section className="line-setup" aria-labelledby="line-setup-heading">
      <div className="section-heading-row">
        <div>
          <p className="section-kicker">{purpose === "resume-send" ? "Sending line" : "Household line"}</p>
          <h2 id="line-setup-heading">
            {purpose === "resume-send" ? "Open a line, then send" : "Open the household fax line"}
          </h2>
        </div>
      </div>
      <p className="quiet-note">
        Choose how long to keep the number and where incoming faxes should be forwarded.
      </p>
      {error ? <ErrorNotice error={error} /> : null}
      <div className="two-column-fields">
        <label>
          Keep the number for
          <select
            aria-label="Keep the number for"
            value={rentalTerm}
            disabled={busy}
            onChange={(event) => setRentalTerm(
              event.currentTarget.value === "manual" ? "manual" : Number(event.currentTarget.value),
            )}
          >
            {Array.from(terms).sort((a, b) => a - b).map((months) => (
              <option key={months} value={months}>{months} {months === 1 ? "month" : "months"}</option>
            ))}
            <option value="manual">Until I release it</option>
          </select>
          <small>Number rentals are billed monthly.</small>
        </label>
        <label>
          Forward incoming faxes to
          <input
            type="email"
            required
            ref={emailInput}
            value={email}
            disabled={busy}
            onChange={(event) => setEmail(event.currentTarget.value)}
          />
        </label>
      </div>
      {!candidates.length ? (
        <button
          type="button"
          className="button button-primary"
          disabled={busy || disabled || !email}
          onClick={() => void search()}
        >
          {busy ? "Searching…" : "Search preferred area codes"}
        </button>
      ) : (
        <div className="line-candidate-list">
          <p className="section-kicker">Available now</p>
          <div className="candidate-grid">
            {candidates.map((candidate) => (
              <button
                type="button"
                className="candidate-card"
                key={candidate.e164}
                disabled={disabled || busy}
                onClick={() => {
                  if (emailInput.current?.reportValidity()) setSelected(candidate);
                }}
              >
                <strong>{formatPhone(candidate.e164)}</strong>
                <span>{formatMoney(candidate.monthlyPrice) ?? "Price unavailable"}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {selected ? (
        <dialog ref={dialog} className="cost-dialog" aria-labelledby="cost-heading" onCancel={(event) => {
          if (busy) event.preventDefault();
          else setSelected(null);
        }}>
          <p>{rentalTerm === "manual" ? "Keep until released" : `Keep for ${rentalTerm} ${rentalTerm === 1 ? "month" : "months"}`}. Forward faxes to {email}.</p>
          <ConfirmCost
            number={formatPhone(selected.e164)}
            setupPrice={selected.setupPrice}
            monthlyPrice={selected.monthlyPrice}
            minimumNumberHoldDays={bootstrap.config.minimumNumberHoldDays}
            busy={busy || disabled}
            confirmLabel="Confirm and open line"
            onCancel={() => setSelected(null)}
            onConfirm={() => void confirm()}
          />
        </dialog>
      ) : null}
    </section>
  );
}
