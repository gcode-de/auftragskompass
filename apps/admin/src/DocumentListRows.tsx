import type { FormEvent } from 'react';
import { ModalDialog } from './ModalDialog.js';
import { InvoiceHistoryDialog } from './InvoiceHistoryDialog.js';
import { FinalizeAction } from './DocumentFinalizeAction.js';
import type { DocumentPaymentFormProps } from './DocumentPaymentForm.js';
import { DocumentPaymentForm } from './DocumentPaymentForm.js';
import type { DocumentMailSendDialogProps } from './DocumentMailDialogs.js';
import { DocumentMailSendDialog } from './DocumentMailDialogs.js';
import { documentStanding } from './document-standing.js';
import { date, plainDate, stamp } from './event-document-format.js';
import { exactMinorUnits } from './FilesPanel.js';
import {
  acceptanceChannelLabels,
  acceptanceChannels,
  correctionStateLabels,
  editableDraftKinds,
  kindName,
  offerStatusLabels,
  paymentStateLabels,
  statusChangeMessage,
} from './event-documents-support.js';
import type {
  AcceptanceChannel,
  CorrectionDirection,
  CreateKind,
  DocumentRow,
  LibraryFileRow,
  OfferStatus,
} from './event-documents-support.js';

// DESIGN-95 (UX-Review Nr. 47): the Liste region - the document cards of
// offers and per-kind documents, the row lifecycle actions, the acceptance
// form and the delivery dialog. All state and the shared handlers stay with
// EventDocuments; the payment form and the document mail dialog are their
// own regions and travel in as prop bundles.
export type DocumentListRowsProps = {
  entries: DocumentRow[];
  documents: DocumentRow[];
  eventId: string;
  timeZone: string;
  openDocumentId: string | null;
  busy: string;
  recordRemoving: boolean;
  createUncertain: boolean;
  initialLoadFailed: boolean;
  reloadWarning: boolean;
  eventOfferIds: Set<string>;
  invoicedConfirmations: Set<string>;
  confirmationSources: DocumentRow[];
  standardInvoiceSources: DocumentRow[];
  depositSources: DocumentRow[];
  invoiceSources: DocumentRow[];
  correctionSources: DocumentRow[];
  editorBusy: boolean;
  editorDirty: boolean;
  editorId: string;
  editorTrigger: { current: string | null };
  setEditorDirty: (dirty: boolean) => void;
  setEditorId: (id: string) => void;
  editingRevision: { draft: DocumentRow; sourceNumber: string } | null;
  finalize: (id: string, version: number) => Promise<void>;
  deliverId: string;
  setDeliverId: (id: string) => void;
  deliverTrigger: { current: HTMLElement | null };
  closeDelivery: () => void;
  openMailSend: (entry: DocumentRow, recipient?: string) => void;
  accountingRecipient: string;
  revisionSourceId: string;
  setRevisionSourceId: (id: string) => void;
  closeRevisionDialog: (sourceId: string) => void;
  reviseDocument: (source: DocumentRow) => Promise<void>;
  invoiceHistoryId: string;
  setInvoiceHistoryId: (id: string) => void;
  setCreateKind: (kind: CreateKind) => void;
  setCorrectionDirection: (direction: CorrectionDirection) => void;
  setCorrectionSourceId: (id: string) => void;
  setConfirmationSourceId: (id: string) => void;
  setDepositSourceId: (id: string) => void;
  createDialogTrigger: { current: HTMLElement | null };
  setCreateDialogOpen: (open: boolean) => void;
  setMessage: (message: string) => void;
  changeStatus: (
    id: string,
    status: OfferStatus | 'reactivate',
    version: number,
  ) => Promise<void>;
  confirmWithdrawId: string;
  setConfirmWithdrawId: (id: string) => void;
  acceptanceId: string;
  acceptanceCorrectionId: string;
  acceptanceCorrectionTrigger: { current: string | null };
  openAcceptance: (id: string) => void;
  openAcceptanceCorrection: (entry: DocumentRow) => void;
  acceptanceChannel: '' | AcceptanceChannel;
  setAcceptanceChannel: (channel: '' | AcceptanceChannel) => void;
  acceptanceTime: string;
  setAcceptanceTime: (time: string) => void;
  acceptanceNoteText: string;
  setAcceptanceNoteText: (note: string) => void;
  acceptanceFileId: string;
  setAcceptanceFileId: (fileId: string) => void;
  libraryFiles: LibraryFileRow[];
  libraryState: 'idle' | 'loading' | 'ready' | 'failed';
  csrfToken: string;
  mutating: { current: boolean };
  load: () => Promise<DocumentRow[]>;
  setBusy: (busy: string) => void;
  setReloadWarning: (warning: boolean) => void;
  setAcceptanceId: (id: string) => void;
  setAcceptanceCorrectionId: (id: string) => void;
  paymentId: string;
  paymentRequest: string;
  openPayments: (entry: DocumentRow) => Promise<void>;
  mailSendId: string;
  paymentForm: Omit<DocumentPaymentFormProps, 'entry'>;
  mailDialog: Omit<DocumentMailSendDialogProps, 'entry'>;
};

function offerDecided(entry: DocumentRow) {
  return entry.offerStatus === 'accepted' || entry.offerStatus === 'withdrawn';
}
export function DocumentListRows({
  entries,
  documents,
  eventId,
  timeZone,
  openDocumentId,
  busy,
  recordRemoving,
  createUncertain,
  initialLoadFailed,
  reloadWarning,
  eventOfferIds,
  invoicedConfirmations,
  confirmationSources,
  standardInvoiceSources,
  depositSources,
  invoiceSources,
  correctionSources,
  editorBusy,
  editorDirty,
  editorId,
  editorTrigger,
  setEditorDirty,
  setEditorId,
  editingRevision,
  finalize,
  deliverId,
  setDeliverId,
  deliverTrigger,
  closeDelivery,
  openMailSend,
  accountingRecipient,
  revisionSourceId,
  setRevisionSourceId,
  closeRevisionDialog,
  reviseDocument,
  invoiceHistoryId,
  setInvoiceHistoryId,
  setCreateKind,
  setCorrectionDirection,
  setCorrectionSourceId,
  setConfirmationSourceId,
  setDepositSourceId,
  createDialogTrigger,
  setCreateDialogOpen,
  setMessage,
  changeStatus,
  confirmWithdrawId,
  setConfirmWithdrawId,
  acceptanceId,
  acceptanceCorrectionId,
  acceptanceCorrectionTrigger,
  openAcceptance,
  openAcceptanceCorrection,
  acceptanceChannel,
  setAcceptanceChannel,
  acceptanceTime,
  setAcceptanceTime,
  acceptanceNoteText,
  setAcceptanceNoteText,
  acceptanceFileId,
  setAcceptanceFileId,
  libraryFiles,
  libraryState,
  csrfToken,
  mutating,
  load,
  setBusy,
  setReloadWarning,
  setAcceptanceId,
  setAcceptanceCorrectionId,
  paymentId,
  paymentRequest,
  openPayments,
  mailSendId,
  paymentForm,
  mailDialog,
}: DocumentListRowsProps) {
  const mailUnavailable =
    busy !== '' ||
    recordRemoving ||
    createUncertain ||
    initialLoadFailed ||
    reloadWarning;
  // DOC-ACCEPT-FIX-01: exactly one acceptance form can be open, and the
  // correction owns the same fields as the capture - this names its row.
  function correctingAcceptance(entry: DocumentRow) {
    return acceptanceCorrectionId === entry.id;
  }
  function closeAcceptance() {
    setAcceptanceId('');
  }
  // Cancelling is data-free: the stored record stays readable and the form only
  // closes. The focus return is the effect above.
  function closeAcceptanceCorrection() {
    if (mutating.current) return;
    setAcceptanceCorrectionId('');
  }
  // The acceptance is a record of the customer's yes: the channel is required,
  // the instant defaults to the server clock, note and file are optional.
  async function accept(
    event: FormEvent<HTMLFormElement>,
    id: string,
    version: number,
  ) {
    event.preventDefault();
    if (mutating.current || busy !== '') return;
    if (!acceptanceChannel) {
      setMessage('Bitte einen Annahmekanal wählen.');
      return;
    }
    mutating.current = true;
    setBusy(id);
    setMessage('');
    try {
      const reply = await fetch('/api/v1/documents/' + id + '/offer-status', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          status: 'accepted',
          version,
          channel: acceptanceChannel,
          // A datetime-local value is a wall-clock time; the server reads it in
          // the tenant zone, so the browser's own zone never decides.
          ...(acceptanceTime ? { acceptedAt: acceptanceTime } : {}),
          ...(acceptanceNoteText.trim()
            ? { note: acceptanceNoteText.trim() }
            : {}),
          ...(acceptanceFileId ? { attachmentFileId: acceptanceFileId } : {}),
        }),
      });
      if (!reply.ok) {
        const result = (await reply.json()) as { error: string };
        setMessage(statusChangeMessage(result.error));
        if (
          result.error === 'conflict' ||
          result.error === 'invalid_transition' ||
          result.error === 'not_found'
        )
          try {
            await load();
          } catch {
            // The message above already says what to do.
          }
        return;
      }
      await reply.json();
      setAcceptanceId('');
      setMessage('Angebotsstatus aktualisiert: Angenommen.');
      try {
        await load();
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
    } catch {
      setMessage('Verbindung fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  // DOC-ACCEPT-FIX-01: an explicit correction replaces the stored record as one
  // decision. Only the chosen act writes; a 409 is shown and never repeated, and
  // the form stays open so the typed values are not lost.
  async function correctAcceptance(
    event: FormEvent<HTMLFormElement>,
    id: string,
    version: number,
  ) {
    event.preventDefault();
    if (mutating.current || busy !== '') return;
    if (!acceptanceChannel) {
      setMessage('Bitte einen Annahmekanal wählen.');
      return;
    }
    mutating.current = true;
    setBusy(id);
    setMessage('');
    try {
      const reply = await fetch(
        '/api/v1/documents/' + id + '/acceptance-correction',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          // The whole record is replaced: an emptied note or picker clears the
          // stored value, and the stored instant was prefilled above.
          body: JSON.stringify({
            version,
            channel: acceptanceChannel,
            ...(acceptanceTime ? { acceptedAt: acceptanceTime } : {}),
            ...(acceptanceNoteText.trim()
              ? { note: acceptanceNoteText.trim() }
              : {}),
            ...(acceptanceFileId ? { attachmentFileId: acceptanceFileId } : {}),
          }),
        },
      );
      if (!reply.ok) {
        const result = (await reply.json()) as { error: string };
        setMessage(statusChangeMessage(result.error));
        if (
          result.error === 'conflict' ||
          result.error === 'acceptance_conflict' ||
          result.error === 'offer_not_accepted' ||
          result.error === 'not_found'
        )
          try {
            await load();
          } catch {
            // The message above already says what to do.
          }
        return;
      }
      await reply.json();
      setAcceptanceCorrectionId('');
      setMessage('Annahmedaten korrigiert.');
      try {
        await load();
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
    } catch {
      setMessage('Verbindung fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  // BKP019.c3.2b: the guard of the finalization, shown before the click. The
  // bound is the claim of the confirmation - `gross + debits - credits`, exactly
  // what the server reads - against the corrected claims of its finalized
  // advances. Both sums come from the list this screen already has, so the hint
  // costs no extra request and can never show an amount the server did not
  // derive.
  // BKP019.c3.2c: an advance is netted by its own corrections, so the hint and
  // the remedy it names ("per Korrektur reduzieren") finally move together: a
  // credit note on an advance lowers the figure the hint shows.
  function finalizedCorrectionsOf(sourceId: string) {
    return documents.filter(
      (entry) =>
        entry.kind === 'correction' &&
        entry.state === 'final' &&
        entry.sourceDocumentId === sourceId,
    );
  }
  function signedCorrectionMinor(entry: DocumentRow) {
    return entry.correctionDirection === 'credit'
      ? -entry.grossMinor
      : entry.correctionDirection === 'debit'
        ? entry.grossMinor
        : 0;
  }
  function settledDepositsMinor(confirmationId: string) {
    return documents
      .filter(
        (entry) =>
          entry.kind === 'deposit_invoice' &&
          entry.state === 'final' &&
          entry.sourceDocumentId === confirmationId,
      )
      .reduce(
        (sum, entry) =>
          sum +
          finalizedCorrectionsOf(entry.id).reduce(
            (claim, correction) => claim + signedCorrectionMinor(correction),
            entry.grossMinor,
          ),
        0,
      );
  }
  function claimOfConfirmation(confirmation: DocumentRow) {
    return finalizedCorrectionsOf(confirmation.id).reduce(
      (sum, entry) => sum + signedCorrectionMinor(entry),
      confirmation.grossMinor,
    );
  }
  // The overshoot itself, or 0 while the advances still fit: the hint is a
  // warning, never a second state the operator has to maintain.
  function depositOvershootMinor(confirmation: DocumentRow) {
    const settled = settledDepositsMinor(confirmation.id);
    return settled > claimOfConfirmation(confirmation) ? settled : 0;
  }
  // The warning itself, in the wording of the refusal the server gives later: it
  // names both amounts, tells the operator what to do first, and says honestly
  // that the draft may still be created - only the finalization is guarded.
  function depositExceededHint(confirmation: DocumentRow) {
    return (
      <p className="document-hint">
        <strong>Anzahlungen übersteigen den Auftrag.</strong>{' '}
        {(exactMinorUnits(settledDepositsMinor(confirmation.id)) ?? '—') +
          ' € gestellte Anzahlungen stehen ' +
          (exactMinorUnits(claimOfConfirmation(confirmation)) ?? '—') +
          ' € Auftragssumme gegenüber. Bitte die Anzahlungen vor dem Finalisieren per Korrektur reduzieren – der Entwurf lässt sich trotzdem anlegen.'}
      </p>
    );
  }
  function revisionAction(entry: DocumentRow) {
    return (
      <>
        <button
          id={'revise-document-' + entry.id}
          type="button"
          className="secondary-action"
          disabled={busy !== '' || recordRemoving}
          aria-label={
            kindName(entry) + ' ' + (entry.number ?? '') + ' bearbeiten'
          }
          aria-haspopup="dialog"
          onClick={() => setRevisionSourceId(entry.id)}
        >
          Bearbeiten
        </button>
        {revisionSourceId === entry.id && (
          <ModalDialog
            className="form-dialog"
            aria-labelledby={'revise-heading-' + entry.id}
            aria-describedby={'revise-description-' + entry.id}
            onDismiss={() => closeRevisionDialog(entry.id)}
          >
            <h4 id={'revise-heading-' + entry.id}>
              {kindName(entry) + ' bereits finalisiert'}
            </h4>
            <p id={'revise-description-' + entry.id}>
              {kindName(entry) +
                ' ' +
                entry.number +
                ' wurde bereits finalisiert und möglicherweise verschickt. Beim erneuten Finalisieren bleibt die Nummer gleich. Die bisherige PDF-Fassung wird archiviert.'}
            </p>
            <button
              type="button"
              className="tertiary-action"
              onClick={() => {
                setRevisionSourceId('');
                setInvoiceHistoryId(entry.id);
              }}
            >
              Frühere Fassungen
            </button>
            <div className="form-dialog-footer">
              <button
                className="secondary-action"
                type="button"
                onClick={() => closeRevisionDialog(entry.id)}
              >
                Abbrechen
              </button>
              <button
                className="primary-action"
                type="button"
                onClick={() => {
                  closeRevisionDialog(entry.id);
                  void reviseDocument(entry);
                }}
              >
                Trotzdem bearbeiten
              </button>
            </div>
          </ModalDialog>
        )}
        {invoiceHistoryId === entry.id && entry.number && (
          <InvoiceHistoryDialog
            invoiceId={entry.id}
            label={kindName(entry) + ' ' + entry.number}
            timeZone={timeZone}
            onDismiss={() => {
              setInvoiceHistoryId('');
              closeRevisionDialog(entry.id);
            }}
          />
        )}
      </>
    );
  }
  function followUps(source: DocumentRow) {
    if (source.eventId !== eventId) return [];
    return documents.filter(
      (entry) =>
        entry.eventId === eventId &&
        entry.sourceDocumentId === source.id &&
        ((source.kind === 'offer' &&
          (entry.kind === 'order_confirmation' || entry.kind === 'invoice')) ||
          (source.kind === 'order_confirmation' &&
            (entry.kind === 'deposit_invoice' ||
              entry.kind === 'invoice' ||
              entry.kind === 'correction')) ||
          ((source.kind === 'invoice' || source.kind === 'deposit_invoice') &&
            entry.kind === 'correction')),
    );
  }

  function followUpLinks(entry: DocumentRow) {
    const links = followUps(entry);
    const hasInvoice =
      entry.kind === 'order_confirmation' &&
      entry.state === 'final' &&
      invoicedConfirmations.has(entry.id);
    if (!links.length && !hasInvoice) return null;
    const invoice = hasInvoice
      ? links.find((link) => link.kind === 'invoice')
      : null;
    const otherLinks = invoice
      ? links.filter((link) => link.id !== invoice.id)
      : [];
    function renderLink(followUp: DocumentRow) {
      return (
        <a
          key={followUp.id}
          className="secondary-action document-follow-up-link"
          href={'#document-row-' + followUp.id}
          aria-label={
            kindName(followUp) +
            ' ' +
            (followUp.number ?? 'Entwurf') +
            ' öffnen'
          }
          onClick={(event) => {
            event.preventDefault();
            const row = document.getElementById('document-row-' + followUp.id);
            row?.focus();
            row?.scrollIntoView?.({ block: 'nearest' });
          }}
        >
          {kindName(followUp)} {followUp.number ?? 'Entwurf'} öffnen
        </a>
      );
    }
    return (
      <div className="document-follow-ups">
        {hasInvoice ? (
          <p>Diese Auftragsbestätigung trägt bereits eine Rechnung.</p>
        ) : (
          <p>Folgebelege</p>
        )}
        <div className="document-follow-up-links">
          {(invoice ? [invoice] : links).map(renderLink)}
        </div>
        {otherLinks.length > 0 && (
          <details className="document-card-hint">
            <summary>Weitere Folgebelege</summary>
            <div className="document-follow-up-links">
              {otherLinks.map(renderLink)}
            </div>
          </details>
        )}
        {hasInvoice && (
          <details className="document-card-hint">
            <summary>Warum keine weitere Rechnung?</summary>
            <p>
              Je Bestätigung ist genau eine Rechnung möglich, als
              Standardrechnung oder als Schlussrechnung.
            </p>
          </details>
        )}
      </div>
    );
  }
  return (
    <ul className="document-list">
      {entries.map((entry) => {
        const standing = documentStanding(entry);
        return (
          <li
            key={entry.id}
            id={'document-row-' + entry.id}
            tabIndex={-1}
            data-opened={entry.id === openDocumentId ? 'true' : undefined}
          >
            <div className="document-row">
              <strong>{entry.number ?? 'Entwurf'}</strong>
              {/* DESIGN-102: the state to act on, not "Finalisiert". */}
              {standing && (
                <span className="document-state" data-tone={standing.tone}>
                  {standing.label}
                </span>
              )}
            </div>
            <p className="document-meta">
              {entry.state === 'final' && entry.finalizedAt
                ? 'Vom '
                : 'Angelegt am '}
              <time
                dateTime={(entry.finalizedAt ?? entry.issuedAt).split('T')[0]}
              >
                {date(entry.finalizedAt ?? entry.issuedAt, timeZone)}
              </time>
              {' · '}
              {exactMinorUnits(entry.grossMinor) ?? '—'} €
            </p>
            {/* BKP019.b: a confirmation names the offer it was copied from.
                BKP019.c1: an invoice names the confirmation in the same way.
                BKP019.c3.1: a deposit names the same confirmation, because that
                is what the advance was agreed on.
                BKP019.c2: a correction names the document it corrects, whose kind
                the projection deliberately does not carry - the wording stays
                neutral ("Korrektur zu"). The link opens that source PDF. */}
            {(entry.kind === 'order_confirmation' ||
              entry.kind === 'deposit_invoice' ||
              entry.kind === 'invoice' ||
              entry.kind === 'correction') &&
              entry.sourceNumber && (
                <p className="document-meta">
                  <span>
                    {(entry.kind === 'invoice' &&
                      !eventOfferIds.has(entry.sourceDocumentId ?? '')) ||
                    entry.kind === 'deposit_invoice'
                      ? 'Aus Auftragsbestätigung '
                      : entry.kind === 'correction'
                        ? 'Korrektur zu '
                        : 'Aus Angebot '}
                  </span>
                  {entry.sourceDocumentId ? (
                    <a
                      href={
                        '/api/v1/documents/' + entry.sourceDocumentId + '/pdf'
                      }
                      target="_blank"
                      rel="noreferrer"
                      aria-label={
                        ((entry.kind === 'invoice' &&
                          !eventOfferIds.has(entry.sourceDocumentId ?? '')) ||
                        entry.kind === 'deposit_invoice'
                          ? 'Auftragsbestätigung '
                          : entry.kind === 'correction'
                            ? 'Beleg '
                            : 'Angebot ') +
                        entry.sourceNumber +
                        ' als PDF öffnen'
                      }
                    >
                      {entry.sourceNumber}
                    </a>
                  ) : (
                    <span>{entry.sourceNumber}</span>
                  )}
                </p>
              )}
            {revisionOrigin(entry)}
            {followUpLinks(entry)}

            {/* RG-07: the two dates of an invoice family document. The due day
                only exists once it is final - a draft names the agreed term and
                leaves the day to the finalization. Both are shown only when
                they are set, never as an empty placeholder. */}
            {(entry.kind === 'invoice' ||
              entry.kind === 'deposit_invoice' ||
              entry.kind === 'correction') &&
              (entry.serviceDate ||
                typeof entry.paymentTermDays === 'number') && (
                <p className="document-meta document-invoice-dates">
                  {entry.serviceDate && (
                    <span>
                      {'Leistungsdatum '}
                      <time dateTime={entry.serviceDate}>
                        {plainDate(entry.serviceDate)}
                      </time>
                    </span>
                  )}
                  {typeof entry.paymentTermDays === 'number' && (
                    <span>
                      {entry.serviceDate ? ' · ' : ''}
                      {'Zahlungsziel ' + entry.paymentTermDays + ' Tage'}
                      {entry.dueDate ? ', fällig ' : ''}
                      {entry.dueDate && (
                        <time dateTime={entry.dueDate}>
                          {plainDate(entry.dueDate)}
                        </time>
                      )}
                    </span>
                  )}
                </p>
              )}
            {/* BKP019.c3.2: the role of this invoice and what it settles. A
                draft is not frozen yet, so it names the rule instead of an
                amount; a finalized one shows the frozen deduction and the money
                that arrived on the settled advances (a display value). The claim
                itself is the "Offener Betrag" below. */}
            {entry.kind === 'invoice' && entry.invoiceRole === 'final' && (
              <p className="document-meta document-invoice-role">
                <strong>Schlussrechnung</strong>
                {entry.state === 'final' ? (
                  <>
                    <span>
                      {' · Anzahlungen verrechnet: ' +
                        (exactMinorUnits(entry.depositAppliedMinor ?? 0) ??
                          '—') +
                        ' €'}
                    </span>
                    <span>
                      {' · davon geleistet: ' +
                        (exactMinorUnits(entry.depositPaidMinor ?? 0) ?? '—') +
                        ' €'}
                    </span>
                  </>
                ) : (
                  <span>
                    {
                      ' · Die bereits gestellten Anzahlungen werden beim Finalisieren brutto verrechnet.'
                    }
                  </span>
                )}
              </p>
            )}
            {/* BKP019.c2: the cancellation state is derived, not stored - the
                invoice keeps its number, its state and its bytes. */}
            {entry.kind === 'invoice' &&
              entry.state === 'final' &&
              entry.correctionState && (
                <p className="document-meta document-correction-state">
                  <span>{correctionStateLabels[entry.correctionState]}</span>
                  {typeof entry.remainingCredit === 'number' &&
                    Number.isSafeInteger(entry.remainingCredit) && (
                      <span>
                        {' · Noch kreditierbar: ' +
                          (exactMinorUnits(entry.remainingCredit) ?? '—') +
                          ' €'}
                      </span>
                    )}
                </p>
              )}
            {/* BKP019.d: what arrived and what is still open on this invoice.
                Both are derived from the recorded payments - the invoice keeps
                its number, its state and its bytes.
                BKP019.c3.1: a finalized deposit is a claim of its own and shows
                the same two derived values.
                The lateness is the state badge above (DESIGN-102). */}
            {(entry.kind === 'invoice' || entry.kind === 'deposit_invoice') &&
              entry.state === 'final' &&
              entry.paymentState && (
                <p className="document-meta document-payment-state">
                  {entry.paymentState === 'partial' && (
                    <>
                      <span>{paymentStateLabels.partial}</span>
                      {' · '}
                    </>
                  )}
                  <span>
                    {'Offener Betrag: ' +
                      (exactMinorUnits(entry.openMinor ?? 0) ?? '—') +
                      ' €'}
                  </span>
                </p>
              )}
            {entry.mailSentAt && entry.offerStatus !== 'sent' && (
              <p className="document-meta">
                Versendet am{' '}
                <time dateTime={entry.mailSentAt}>
                  {stamp(entry.mailSentAt, timeZone)}
                </time>
              </p>
            )}
            {/* Accepted, withdrawn and lapsed are the state badge above; this line
                adds only what it does not say. */}
            {entry.kind === 'offer' &&
              entry.state === 'final' &&
              (!offerDecided(entry) || entry.validUntil) && (
                <p className="document-offer-status">
                  {!offerDecided(entry) && (
                    <span
                      title={
                        entry.offerStatus === 'sent' && entry.mailSentAt
                          ? stamp(entry.mailSentAt, timeZone)
                          : undefined
                      }
                    >
                      {offerStatusLabels[entry.offerStatus ?? 'unset']}
                    </span>
                  )}
                  {entry.validUntil && (
                    <>
                      {(offerDecided(entry) ? '' : ' · ') + 'Gültig bis '}
                      <time dateTime={entry.validUntil}>
                        {plainDate(entry.validUntil)}
                      </time>
                    </>
                  )}
                </p>
              )}
            {/* BKP019.a: the recorded acceptance stays readable, also after a
                withdrawal - only the archived attachment loses its link. */}
            {entry.kind === 'offer' && entry.acceptedAt && (
              <p className="document-meta">
                <span>Angenommen am </span>
                <time dateTime={entry.acceptedAt}>
                  {stamp(entry.acceptedAt, timeZone)}
                </time>
                {entry.acceptanceChannel && (
                  <span>
                    {' · '}
                    {acceptanceChannelLabels[entry.acceptanceChannel]}
                  </span>
                )}
                {entry.acceptanceNote && (
                  <span>{' · ' + entry.acceptanceNote}</span>
                )}
                {entry.acceptanceFileId && (
                  <>
                    {' · Anhang: '}
                    {entry.acceptanceFileState === 'available' ? (
                      <a
                        href={
                          '/api/v1/library-files/' +
                          entry.acceptanceFileId +
                          '/content'
                        }
                        target="_blank"
                        rel="noreferrer"
                        aria-label={
                          'Anhang ' +
                          (entry.acceptanceFileName ?? 'Datei') +
                          ' öffnen'
                        }
                      >
                        {entry.acceptanceFileName ?? 'Datei'}
                      </a>
                    ) : (
                      <span>
                        {(entry.acceptanceFileName ?? 'Datei') +
                          ' (nicht mehr verfügbar)'}
                      </span>
                    )}
                  </>
                )}
              </p>
            )}
            {/* DOC-ACCEPT-FIX-01: the record above is corrected only by this
                explicit act - a repeat of the acceptance stays a 409. */}
            {entry.kind === 'offer' && entry.acceptedAt && (
              <div className="document-actions">
                <button
                  id={'correct-acceptance-' + entry.id}
                  type="button"
                  className="secondary-action"
                  disabled={busy !== '' || recordRemoving}
                  aria-label={
                    kindName(entry) +
                    ' ' +
                    (entry.number ?? '') +
                    ' Annahmedaten korrigieren'
                  }
                  aria-expanded={correctingAcceptance(entry)}
                  onClick={(event) => {
                    acceptanceCorrectionTrigger.current =
                      event.currentTarget.id;
                    openAcceptanceCorrection(entry);
                  }}
                >
                  Annahmedaten korrigieren
                </button>
              </div>
            )}
            <div className="document-actions">
              {entry.state === 'draft' && (
                <>
                  {editableDraftKinds.has(entry.kind) && (
                    <button
                      id={'edit-document-' + entry.id}
                      type="button"
                      className="secondary-action"
                      disabled={
                        busy !== '' ||
                        editorBusy ||
                        editorId !== '' ||
                        recordRemoving
                      }
                      aria-label={
                        kindName(entry) +
                        ' ' +
                        (entry.number ?? 'Entwurf') +
                        ' bearbeiten'
                      }
                      onClick={(event) => {
                        if (recordRemoving) return;
                        editorTrigger.current = event.currentTarget.id;
                        setEditorDirty(false);
                        setEditorId(entry.id);
                      }}
                    >
                      Bearbeiten
                    </button>
                  )}
                  <FinalizeAction
                    entry={entry}
                    busy={busy}
                    editorBusy={editorBusy}
                    editorDirty={editorDirty}
                    editorId={editorId}
                    editingRevision={editingRevision}
                    finalize={finalize}
                  />
                </>
              )}
              {/* UI-PARITY-03: Bookitup's "Dokument bereitstellen" - the
                  preview beside every way to hand the final document out. */}
              {entry.state === 'final' && (
                <button
                  id={'delivery-document-' + entry.id}
                  type="button"
                  className="secondary-action"
                  disabled={busy !== '' || recordRemoving}
                  aria-haspopup="dialog"
                  aria-label={
                    kindName(entry) +
                    ' ' +
                    (entry.number ?? '') +
                    ' bereitstellen'
                  }
                  onClick={(event) => {
                    setMessage('');
                    deliverTrigger.current = event.currentTarget;
                    setDeliverId(entry.id);
                  }}
                >
                  Bereitstellen
                </button>
              )}
              {/* DOC-REV-02: every finalized document except a correction is
                  revised under its number; a withdrawn offer stays closed. */}
              {entry.state === 'final' &&
                entry.number &&
                entry.kind !== 'correction' &&
                entry.offerStatus !== 'withdrawn' &&
                revisionAction(entry)}
              {/* BKP019.c2: only a finalized claim is corrected, and only as an
                  explicit step - the correction starts as a draft with its own
                  number. DOC-CREATE-02-Rest: the row action opens the same
                  creation dialog as every other source-bound kind, with this
                  claim and the direction preselected. */}
              {correctionSources.some((source) => source.id === entry.id) && (
                <button
                  id={'correct-document-' + entry.id}
                  type="button"
                  className="secondary-action"
                  disabled={
                    busy !== '' ||
                    createUncertain ||
                    reloadWarning ||
                    initialLoadFailed
                  }
                  aria-haspopup="dialog"
                  aria-label={
                    kindName(entry) +
                    ' ' +
                    (entry.number ?? '') +
                    ' korrigieren'
                  }
                  onClick={(event) => {
                    setMessage('');
                    setCreateKind('correction');
                    // The credit note stays the default direction; a fully
                    // credited source warns instead of hiding its one refusal.
                    setCorrectionDirection('credit');
                    setCorrectionSourceId(entry.id);
                    createDialogTrigger.current = event.currentTarget;
                    setCreateDialogOpen(true);
                  }}
                >
                  Korrigieren
                </button>
              )}
              {/* BKP019.d: a finalized invoice accepts incoming money as an
                  explicit record. Manual only - no bank, card or PSP connection.
                  BKP019.c3.1: an advance payment is paid the same way. */}
              {entry.state === 'final' &&
                (entry.kind === 'invoice' ||
                  entry.kind === 'deposit_invoice') && (
                  <button
                    id={'payment-document-' + entry.id}
                    type="button"
                    className="secondary-action"
                    disabled={busy !== '' || !!paymentRequest}
                    aria-label={
                      kindName(entry) +
                      ' ' +
                      (entry.number ?? '') +
                      ' Zahlung erfassen'
                    }
                    aria-expanded={paymentId === entry.id}
                    onClick={() => openPayments(entry)}
                  >
                    Zahlung erfassen
                  </button>
                )}
              {/* DOC-REACTIVATE-01: back to where the offer stood before. */}
              {entry.state === 'final' &&
                entry.kind === 'offer' &&
                entry.offerStatus === 'withdrawn' && (
                  <button
                    type="button"
                    className="secondary-action"
                    disabled={busy !== ''}
                    aria-label={
                      kindName(entry) +
                      ' ' +
                      (entry.number ?? '') +
                      ' wieder aktivieren'
                    }
                    onClick={() =>
                      void changeStatus(entry.id, 'reactivate', entry.version)
                    }
                  >
                    Wieder aktivieren
                  </button>
                )}
              {/* Only a legal next step is offered: no button invents a jump
                  such as final → accepted. */}
              {entry.state === 'final' &&
                entry.kind === 'offer' &&
                entry.offerStatus !== 'withdrawn' && (
                  <>
                    {(entry.offerStatus ?? null) === null && (
                      <button
                        type="button"
                        className="secondary-action"
                        disabled={busy !== ''}
                        aria-label={
                          kindName(entry) +
                          ' ' +
                          (entry.number ?? '') +
                          ' versendet markieren'
                        }
                        onClick={() =>
                          void changeStatus(entry.id, 'sent', entry.version)
                        }
                      >
                        Versendet markieren
                      </button>
                    )}
                    {entry.offerStatus === 'sent' && (
                      <button
                        type="button"
                        className="secondary-action"
                        disabled={busy !== ''}
                        aria-label={
                          kindName(entry) +
                          ' ' +
                          (entry.number ?? '') +
                          ' annehmen'
                        }
                        aria-expanded={acceptanceId === entry.id}
                        onClick={() => openAcceptance(entry.id)}
                      >
                        Angenommen
                      </button>
                    )}
                    {confirmWithdrawId === entry.id ? (
                      <>
                        <button
                          type="button"
                          className="secondary-action"
                          disabled={busy !== ''}
                          aria-label={
                            kindName(entry) +
                            ' ' +
                            (entry.number ?? '') +
                            ' Rückzug bestätigen'
                          }
                          onClick={() =>
                            void changeStatus(
                              entry.id,
                              'withdrawn',
                              entry.version,
                            )
                          }
                        >
                          Ja, zurückziehen
                        </button>
                        <button
                          type="button"
                          className="tertiary-action"
                          disabled={busy !== ''}
                          aria-label={
                            kindName(entry) +
                            ' ' +
                            (entry.number ?? '') +
                            ' Rückzug abbrechen'
                          }
                          onClick={() => setConfirmWithdrawId('')}
                        >
                          Abbrechen
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="secondary-action"
                        disabled={busy !== ''}
                        aria-label={
                          kindName(entry) +
                          ' ' +
                          (entry.number ?? '') +
                          ' zurückziehen'
                        }
                        onClick={() => setConfirmWithdrawId(entry.id)}
                      >
                        Zurückziehen
                      </button>
                    )}
                  </>
                )}
              {/* BKP019.b: only an accepted offer can be confirmed, and only as
                  an explicit step - the confirmation starts as a draft. */}
              {entry.kind === 'offer' &&
                confirmationSources.some(
                  (source) => source.id === entry.id,
                ) && (
                  <button
                    id={'confirmation-document-' + entry.id}
                    type="button"
                    className="secondary-action"
                    disabled={busy !== '' || createUncertain}
                    aria-haspopup="dialog"
                    aria-label={
                      kindName(entry) +
                      ' ' +
                      (entry.number ?? '') +
                      ' Auftragsbestätigung erstellen'
                    }
                    onClick={(event) => {
                      setMessage('');
                      setCreateKind('order_confirmation');
                      setConfirmationSourceId(entry.id);
                      createDialogTrigger.current = event.currentTarget;
                      setCreateDialogOpen(true);
                    }}
                  >
                    Auftragsbestätigung erstellen
                  </button>
                )}
              {standardInvoiceSources.some(
                (source) => source.id === entry.id,
              ) && (
                <button
                  id={'invoice-document-' + entry.id}
                  type="button"
                  className="secondary-action"
                  disabled={
                    busy !== '' ||
                    createUncertain ||
                    reloadWarning ||
                    initialLoadFailed
                  }
                  aria-haspopup="dialog"
                  aria-label={
                    kindName(entry) +
                    ' ' +
                    (entry.number ?? '') +
                    ' Rechnung erstellen'
                  }
                  onClick={(event) => {
                    setMessage('');
                    setCreateKind('invoice');
                    setDepositSourceId(entry.id);
                    createDialogTrigger.current = event.currentTarget;
                    setCreateDialogOpen(true);
                  }}
                >
                  Rechnung erstellen
                </button>
              )}
              {/* Multiple advances per order are valid; this action always opens
                  the shared picker and never suggests an existing one is deduped. */}
              {depositSources.some((source) => source.id === entry.id) && (
                <button
                  type="button"
                  className="secondary-action"
                  disabled={
                    busy !== '' ||
                    createUncertain ||
                    reloadWarning ||
                    initialLoadFailed
                  }
                  aria-haspopup="dialog"
                  aria-label={
                    kindName(entry) +
                    ' ' +
                    (entry.number ?? '') +
                    ' Anzahlung erstellen'
                  }
                  onClick={(event) => {
                    setMessage('');
                    setCreateKind('deposit_invoice');
                    setDepositSourceId(entry.id);
                    createDialogTrigger.current = event.currentTarget;
                    setCreateDialogOpen(true);
                  }}
                >
                  Anzahlung erstellen
                </button>
              )}
              {/* BKP019.c3.2: the same finalized confirmation can be billed as
                  the final invoice, which settles the advances already billed on
                  it. A third explicit step, offered only while the confirmation
                  carries no invoice at all - the two invoice roles are
                  alternatives, not a sequence. DOC-CREATE-02-Rest: the row action
                  opens the shared creation dialog with this confirmation
                  preselected, exactly like the standard invoice. */}
              {invoiceSources.some((source) => source.id === entry.id) && (
                <button
                  type="button"
                  className="secondary-action"
                  disabled={
                    busy !== '' ||
                    createUncertain ||
                    reloadWarning ||
                    initialLoadFailed
                  }
                  aria-haspopup="dialog"
                  aria-label={
                    kindName(entry) +
                    ' ' +
                    (entry.number ?? '') +
                    ' Schlussrechnung erstellen'
                  }
                  onClick={(event) => {
                    setMessage('');
                    setCreateKind('final_invoice');
                    setDepositSourceId(entry.id);
                    createDialogTrigger.current = event.currentTarget;
                    setCreateDialogOpen(true);
                  }}
                >
                  Schlussrechnung erstellen
                </button>
              )}
            </div>
            {/* BKP019.c3.2b: the same honesty one step earlier. The advances can
                already exceed the order before the final invoice exists; the
                finalization would be refused, so the row says it before the
                operator clicks - and never hides the step itself. */}
            {entry.state === 'final' &&
              entry.kind === 'order_confirmation' &&
              !invoicedConfirmations.has(entry.id) &&
              depositOvershootMinor(entry) > 0 &&
              depositExceededHint(entry)}
            {(entry.kind === 'invoice' || entry.kind === 'deposit_invoice') &&
              entry.state === 'final' &&
              paymentId === entry.id && (
                <DocumentPaymentForm entry={entry} {...paymentForm} />
              )}
            {entry.kind === 'offer' &&
              entry.state === 'final' &&
              ((entry.offerStatus === 'sent' && acceptanceId === entry.id) ||
                correctingAcceptance(entry)) && (
                <form
                  className="offer-draft-editor"
                  aria-label={
                    correctingAcceptance(entry)
                      ? 'Annahmedaten korrigieren'
                      : 'Annahme erfassen'
                  }
                  onKeyDown={(event) => {
                    // Escape closes without a write; the stored record stays.
                    if (event.key !== 'Escape') return;
                    event.preventDefault();
                    closeAcceptanceCorrection();
                  }}
                  onSubmit={(event) =>
                    correctingAcceptance(entry)
                      ? void correctAcceptance(event, entry.id, entry.version)
                      : void accept(event, entry.id, entry.version)
                  }
                >
                  <fieldset disabled={busy !== ''}>
                    <legend>
                      {correctingAcceptance(entry)
                        ? 'Annahmedaten korrigieren'
                        : 'Annahme erfassen'}
                    </legend>
                    <p className="document-hint">
                      {correctingAcceptance(entry)
                        ? 'Ersetzt die gespeicherten Annahmedaten. Dokument, Nummer und PDF bleiben unverändert.'
                        : 'Wie hat der Kunde zugesagt? Pflicht ist nur der Kanal; Zeitpunkt, Notiz und Anhang sind freiwillig.'}
                    </p>
                    <div className="offer-draft-fields">
                      <label>
                        Kanal
                        <select
                          value={acceptanceChannel}
                          onChange={(event) =>
                            setAcceptanceChannel(
                              event.target.value as '' | AcceptanceChannel,
                            )
                          }
                        >
                          <option value="">Bitte wählen</option>
                          {acceptanceChannels.map((channel) => (
                            <option key={channel} value={channel}>
                              {acceptanceChannelLabels[channel]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Zeitpunkt (optional)
                        <input
                          type="datetime-local"
                          value={acceptanceTime}
                          onChange={(event) =>
                            setAcceptanceTime(event.target.value)
                          }
                        />
                      </label>
                      <label>
                        Notiz (optional)
                        <textarea
                          rows={2}
                          maxLength={2000}
                          value={acceptanceNoteText}
                          onChange={(event) =>
                            setAcceptanceNoteText(event.target.value)
                          }
                        />
                      </label>
                      <label>
                        Anhang (optional)
                        <select
                          value={acceptanceFileId}
                          onChange={(event) =>
                            setAcceptanceFileId(event.target.value)
                          }
                        >
                          <option value="">Kein Anhang</option>
                          {correctingAcceptance(entry) &&
                            acceptanceFileId &&
                            !libraryFiles.some(
                              (file) =>
                                file.id === acceptanceFileId &&
                                file.state === 'available',
                            ) && (
                              <option value={acceptanceFileId}>
                                Bisheriger Anhang (nicht auswählbar)
                              </option>
                            )}
                          {libraryFiles
                            .filter((file) => file.state === 'available')
                            .map((file) => (
                              <option key={file.id} value={file.id}>
                                {file.displayName}
                              </option>
                            ))}
                        </select>
                      </label>
                    </div>
                    {libraryState === 'loading' && (
                      <p role="status">Anhänge werden geladen …</p>
                    )}
                    {libraryState === 'failed' && (
                      <p role="alert">
                        Anhänge konnten nicht geladen werden. Die Annahme ist
                        auch ohne Anhang möglich; Eingaben bleiben erhalten.
                      </p>
                    )}
                    <p className="document-hint">
                      Bibliotheksdateien sind hochgeladen und unverprüft: es
                      findet keine Prüfung auf Schadsoftware statt.
                    </p>
                    <div className="document-actions">
                      <button className="primary-action" disabled={busy !== ''}>
                        {correctingAcceptance(entry)
                          ? 'Korrektur speichern'
                          : 'Annahme speichern'}
                      </button>
                      <button
                        type="button"
                        className="tertiary-action"
                        disabled={busy !== ''}
                        onClick={
                          correctingAcceptance(entry)
                            ? closeAcceptanceCorrection
                            : closeAcceptance
                        }
                      >
                        Abbrechen
                      </button>
                    </div>
                  </fieldset>
                </form>
              )}
            {deliverId === entry.id && (
              <ModalDialog
                className="form-dialog document-deliver-dialog"
                aria-labelledby={'deliver-heading-' + entry.id}
                dismissOnBackdrop
                onDismiss={closeDelivery}
              >
                <h4 id={'deliver-heading-' + entry.id}>
                  Dokument bereitstellen
                </h4>
                <p>
                  {kindName(entry)} {entry.number}
                </p>
                {/* nginx lets the admin frame only this PDF route, so the
                    frozen document shows beside its actions. The new tab
                    stays for printing and for browsers without a viewer. */}
                <div className="document-deliver-layout">
                  <iframe
                    className="document-deliver-preview"
                    title={'Vorschau ' + kindName(entry) + ' ' + entry.number}
                    src={'/api/v1/documents/' + entry.id + '/pdf'}
                  />
                  <ul className="document-deliver-actions">
                    <li>
                      <a
                        className="secondary-action"
                        href={'/api/v1/documents/' + entry.id + '/pdf'}
                        target="_blank"
                        rel="noreferrer"
                      >
                        In neuem Tab öffnen
                      </a>
                      <span className="document-card-hint">
                        Dort lässt sich das PDF auch drucken.
                      </span>
                    </li>
                    <li>
                      <button
                        type="button"
                        className="secondary-action"
                        disabled={mailUnavailable || !accountingRecipient}
                        onClick={() => openMailSend(entry, accountingRecipient)}
                      >
                        An Buchhaltung senden
                      </button>
                      {!accountingRecipient && (
                        <span className="document-card-hint">
                          Unter Einstellungen → E-Mail eine Buchhaltungs-Mail
                          hinterlegen.
                        </span>
                      )}
                    </li>
                    <li>
                      <button
                        type="button"
                        className="secondary-action"
                        disabled={mailUnavailable}
                        onClick={() => openMailSend(entry)}
                      >
                        E-Mail an Kunden
                      </button>
                    </li>
                    <li>
                      <a
                        className="secondary-action"
                        href={'/api/v1/documents/' + entry.id + '/pdf'}
                        download
                      >
                        Herunterladen
                      </a>
                    </li>
                    <li>
                      <span className="document-card-hint">
                        Online freigeben gibt es noch nicht: das Kundenportal
                        ist bewusst zurückgestellt.
                      </span>
                    </li>
                  </ul>
                </div>
                <div className="document-actions">
                  <button
                    type="button"
                    className="tertiary-action"
                    onClick={closeDelivery}
                  >
                    Schließen
                  </button>
                </div>
              </ModalDialog>
            )}
            {/* MAIL-DOC-01: the compact dialog of exactly one finalized document.
                It carries a recipient, an optional cover text and the frozen PDF
                it names - no attachment picker and no second order per click. */}
            {mailSendId === entry.id && (
              <DocumentMailSendDialog entry={entry} {...mailDialog} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

// The revision origin line, shared with the draft-editor frame.
export function revisionOrigin(entry: DocumentRow) {
  if (!entry.predecessorDocumentId || !entry.predecessorNumber) return null;
  return (
    <p className="document-meta">
      Überarbeitung von {kindName(entry)}{' '}
      <a
        href={'/api/v1/documents/' + entry.predecessorDocumentId + '/pdf'}
        target="_blank"
        rel="noreferrer"
        aria-label={
          'Bisherige Fassung ' + entry.predecessorNumber + ' als PDF öffnen'
        }
      >
        {entry.predecessorNumber}
      </a>
    </p>
  );
}
