import type { FormEvent, RefObject } from 'react';
import {
  correctionDirectionLabels,
  isTemplateKind,
  kindName,
  kindSingular,
  uncertainCreateMessage,
} from './event-documents-support.js';
import type {
  BlankInvoiceRequest,
  CorrectionDirection,
  CreateKind,
  DocumentRow,
  TemplateRow,
} from './event-documents-support.js';

// DESIGN-95 (UX-Review Nr. 47): the shared creation dialog of the Liste
// region. It serves every source-bound kind and the blank invoice; all its
// state and the create handlers stay with EventDocuments.
type DocumentCreateDialogProps = {
  createDialog: RefObject<HTMLDialogElement | null>;
  createKind: CreateKind;
  setCreateKind: (kind: CreateKind) => void;
  templates: TemplateRow[];
  templateId: string;
  setTemplateId: (id: string) => void;
  contactId: string | null;
  contactName?: string | null | undefined;
  busy: string;
  createUncertain: boolean;
  initialLoadFailed: boolean;
  reloadWarning: boolean;
  recordRemoving: boolean;
  message: string;
  pendingBlankInvoice: BlankInvoiceRequest | 'invalid' | 'reviewed' | null;
  blankInvoiceInvalid: boolean;
  blankInvoiceContextChanged: boolean;
  blankInvoiceKey: string;
  blankInvoiceSubmit: RefObject<HTMLButtonElement | null>;
  editorBusy: boolean;
  editorDirty: boolean;
  confirmationSources: DocumentRow[];
  depositSources: DocumentRow[];
  invoiceSources: DocumentRow[];
  standardInvoiceSources: DocumentRow[];
  correctionSources: DocumentRow[];
  currentSources: DocumentRow[];
  confirmationSourceId: string;
  setConfirmationSourceId: (id: string) => void;
  depositSourceId: string;
  setDepositSourceId: (id: string) => void;
  correctionSourceId: string;
  setCorrectionSourceId: (id: string) => void;
  correctionDirection: CorrectionDirection;
  setCorrectionDirection: (direction: CorrectionDirection) => void;
  createSelected: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  retryLoad: () => void;
  reviewInvalidInvoiceRequest: () => Promise<void>;
  setPendingBlankInvoice: (
    request: BlankInvoiceRequest | 'invalid' | 'reviewed' | null,
  ) => void;
  setCreateDialogOpen: (open: boolean) => void;
  setMessage: (message: string) => void;
};

export function DocumentCreateDialog({
  createDialog,
  createKind,
  setCreateKind,
  templates,
  templateId,
  setTemplateId,
  contactId,
  contactName,
  busy,
  createUncertain,
  initialLoadFailed,
  reloadWarning,
  recordRemoving,
  message,
  pendingBlankInvoice,
  blankInvoiceInvalid,
  blankInvoiceContextChanged,
  blankInvoiceKey,
  blankInvoiceSubmit,
  editorBusy,
  editorDirty,
  confirmationSources,
  depositSources,
  invoiceSources,
  standardInvoiceSources,
  correctionSources,
  currentSources,
  confirmationSourceId,
  setConfirmationSourceId,
  depositSourceId,
  setDepositSourceId,
  correctionSourceId,
  setCorrectionSourceId,
  correctionDirection,
  setCorrectionDirection,
  createSelected,
  retryLoad,
  reviewInvalidInvoiceRequest,
  setPendingBlankInvoice,
  setCreateDialogOpen,
  setMessage,
}: DocumentCreateDialogProps) {
  // RG-BLANK-01: an invoice takes its positions from a source, or starts
  // empty ("Keiner") - the only choice when the event has no source yet.
  const invoiceSourceField = (
    <label>
      Quellbeleg
      <select
        value={createKind === 'blank_invoice' ? '' : depositSourceId}
        onChange={(event) => {
          const id = event.target.value;
          if (!id) return setCreateKind('blank_invoice');
          setDepositSourceId(id);
          setCreateKind('invoice');
        }}
      >
        <option value="">Keiner – leere Rechnung</option>
        {standardInvoiceSources.map((entry) => (
          <option key={entry.id} value={entry.id}>
            {kindName(entry) + ' ' + (entry.number ?? 'Entwurf')}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <dialog
      ref={createDialog}
      className="form-dialog offer-create-dialog"
      aria-labelledby="offer-create-heading"
      onCancel={(event) => {
        event.preventDefault();
        if (busy === '') setCreateDialogOpen(false);
      }}
    >
      <h4 id="offer-create-heading">
        {createKind === 'offer'
          ? 'Angebot anlegen'
          : createKind === 'order_confirmation'
            ? 'Auftragsbestätigung anlegen'
            : createKind === 'invoice'
              ? 'Rechnung anlegen'
              : createKind === 'final_invoice'
                ? 'Schlussrechnung anlegen'
                : createKind === 'correction'
                  ? 'Rechnungskorrektur anlegen'
                  : createKind === 'blank_invoice'
                    ? 'Rechnung anlegen'
                    : isTemplateKind(createKind)
                      ? kindSingular[createKind] + ' anlegen'
                      : 'Anzahlungsrechnung anlegen'}
      </h4>
      {(createKind === 'offer' || createKind === 'blank_invoice') && (
        <p>
          Eventkontakt:{' '}
          {contactId
            ? contactName?.trim() || 'Zugeordneter Kontakt'
            : 'Kein Hauptkontakt zugeordnet'}
        </p>
      )}
      {(createUncertain || initialLoadFailed || reloadWarning) && !message && (
        <p role="alert">
          {createUncertain
            ? uncertainCreateMessage(createKind)
            : initialLoadFailed
              ? 'Angebote und Vorlagen konnten nicht geladen werden. Bitte erneut laden, bevor Sie einen Entwurf anlegen.'
              : 'Die Dateiliste konnte nach dem letzten Speichern nicht aktualisiert werden. Bitte erneut laden, bevor Sie einen weiteren Entwurf anlegen.'}
        </p>
      )}
      {(createUncertain || initialLoadFailed || reloadWarning) && (
        <button
          type="button"
          className="tertiary-action"
          disabled={busy !== ''}
          onClick={retryLoad}
        >
          {createUncertain
            ? createKind === 'offer'
              ? 'Angebote aktualisieren'
              : 'Dateien aktualisieren'
            : 'Dateien erneut laden'}
        </button>
      )}
      {message && <p role="alert">{message}</p>}
      {createKind === 'blank_invoice' && (
        <>
          {busy === 'blank_invoice' && (
            <p role="status">Rechnungsentwurf wird angelegt …</p>
          )}
          {pendingBlankInvoice && busy === '' && (
            <p role="alert">
              {blankInvoiceInvalid
                ? pendingBlankInvoice === 'reviewed'
                  ? 'Die ursprüngliche Rechnung kann bereits bestehen. Wenn Sie den gespeicherten Auftrag verwerfen und später erneut eine Rechnung anlegen, kann eine zweite Rechnung entstehen.'
                  : 'Der gespeicherte Auftrag ist beschädigt. Prüfen Sie die Dateiliste auf eine bereits angelegte Rechnung.'
                : blankInvoiceContextChanged
                  ? 'Der Hauptkontakt wurde geändert. Ordnen Sie für die Wiederholung den ursprünglichen Hauptkontakt zu.'
                  : 'Der Ausgang der Anlage ist unklar. Sie können denselben Auftrag erneut versuchen.'}
            </p>
          )}
        </>
      )}
      <form onSubmit={(event) => void createSelected(event)}>
        <fieldset
          disabled={
            busy !== '' ||
            createUncertain ||
            initialLoadFailed ||
            reloadWarning ||
            recordRemoving
          }
        >
          <label>
            Dokumentenart
            {/* RG-BLANK-01: an empty invoice is an invoice without
                          source, not a kind of its own. */}
            <select
              value={createKind === 'blank_invoice' ? 'invoice' : createKind}
              onChange={(event) => {
                const kind = event.target.value as CreateKind;
                // Without a source an invoice starts empty.
                setCreateKind(
                  kind === 'invoice' && !standardInvoiceSources.length
                    ? 'blank_invoice'
                    : kind,
                );
                if (kind === 'offer' || isTemplateKind(kind))
                  setTemplateId(
                    templates.find((entry) => entry.kind === kind)?.id ?? '',
                  );
                if (kind === 'order_confirmation')
                  setConfirmationSourceId(confirmationSources[0]?.id ?? '');
                if (
                  kind === 'deposit_invoice' ||
                  kind === 'invoice' ||
                  kind === 'final_invoice'
                )
                  setDepositSourceId(
                    (kind === 'deposit_invoice'
                      ? depositSources
                      : kind === 'invoice'
                        ? standardInvoiceSources
                        : invoiceSources)[0]?.id ?? '',
                  );
                if (kind === 'correction') {
                  setCorrectionDirection('credit');
                  setCorrectionSourceId(correctionSources[0]?.id ?? '');
                }
              }}
            >
              <option value="offer">Angebot</option>
              <option
                value="order_confirmation"
                disabled={!confirmationSources.length}
              >
                Auftragsbestätigung
                {!confirmationSources.length &&
                  ' – angenommenes Angebot erforderlich'}
              </option>
              <option value="deposit_invoice" disabled={!depositSources.length}>
                Anzahlungsrechnung
                {!depositSources.length &&
                  ' – finalisierte Auftragsbestätigung erforderlich'}
              </option>
              <option value="invoice">Rechnung</option>
              <option value="final_invoice" disabled={!invoiceSources.length}>
                Schlussrechnung
                {!invoiceSources.length &&
                  ' – nicht abgerechnete Auftragsbestätigung erforderlich'}
              </option>
              <option value="correction" disabled={!correctionSources.length}>
                Rechnungskorrektur
                {!correctionSources.length &&
                  ' – finalisierter Abrechnungsbeleg erforderlich'}
              </option>
              <option value="reminder">Mahnung</option>
              <option value="delivery_note">Lieferschein</option>
              <option value="packing_list">Packliste</option>
            </select>
          </label>
          {isTemplateKind(createKind) ? (
            templates.some((entry) => entry.kind === createKind) ? (
              <>
                <label>
                  Vorlage
                  <select
                    disabled={!contactId}
                    value={templateId}
                    onChange={(event) => setTemplateId(event.target.value)}
                  >
                    {templates
                      .filter((entry) => entry.kind === createKind)
                      .map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.name}
                        </option>
                      ))}
                  </select>
                </label>
                {!contactId && (
                  <p className="document-hint">
                    Zuerst einen Hauptkontakt zuordnen.
                  </p>
                )}
                <button
                  className="primary-action"
                  disabled={!contactId || !templateId}
                >
                  Entwurf anlegen
                </button>
              </>
            ) : (
              <p className="document-hint">
                Keine aktive Vorlage für {kindSingular[createKind]}. Lege sie
                unter{' '}
                <a href="#settings-templates">
                  Einstellungen → Dokumentvorlagen
                </a>{' '}
                an.
              </p>
            )
          ) : createKind === 'offer' ? (
            <>
              <label>
                Vorlage
                <select
                  disabled={!contactId}
                  value={templateId}
                  onChange={(event) => setTemplateId(event.target.value)}
                >
                  <option value="">Ohne Vorlage</option>
                  {templates
                    .filter((entry) => entry.kind === 'offer')
                    .map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))}
                </select>
              </label>
              <button className="primary-action" disabled={!contactId}>
                Entwurf anlegen
              </button>
            </>
          ) : createKind === 'blank_invoice' ? (
            <>
              {invoiceSourceField}
              {!contactId && (
                <p className="document-hint">
                  Für eine Rechnung zuerst einen Hauptkontakt zuordnen.
                </p>
              )}
              {blankInvoiceInvalid ? (
                pendingBlankInvoice === 'reviewed' ? (
                  <button
                    type="button"
                    className="primary-action"
                    onClick={() => {
                      try {
                        sessionStorage.removeItem(blankInvoiceKey);
                        setPendingBlankInvoice(null);
                        setCreateDialogOpen(false);
                        setMessage('Gespeicherter Auftrag verworfen.');
                      } catch {
                        setMessage(
                          'Der gespeicherte Auftrag lässt sich im Browser nicht entfernen.',
                        );
                      }
                    }}
                  >
                    Dateiliste geprüft, Auftrag verwerfen
                  </button>
                ) : (
                  <button
                    type="button"
                    className="primary-action"
                    onClick={() => void reviewInvalidInvoiceRequest()}
                  >
                    Dateiliste aktualisieren und prüfen
                  </button>
                )
              ) : (
                <button
                  ref={blankInvoiceSubmit}
                  className="primary-action"
                  disabled={
                    !contactId ||
                    blankInvoiceContextChanged ||
                    editorBusy ||
                    editorDirty
                  }
                >
                  {pendingBlankInvoice
                    ? 'Anlage erneut versuchen'
                    : 'Rechnungsentwurf anlegen'}
                </button>
              )}
            </>
          ) : createKind === 'order_confirmation' ? (
            <>
              <label>
                Angenommenes Angebot
                <select
                  value={confirmationSourceId}
                  required
                  onChange={(event) =>
                    setConfirmationSourceId(event.target.value)
                  }
                >
                  {confirmationSources.length ? (
                    confirmationSources.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {'Angebot ' + (entry.number ?? 'Entwurf')}
                      </option>
                    ))
                  ) : (
                    <option value="">Kein geeignetes Angebot vorhanden</option>
                  )}
                </select>
              </label>
              <p className="document-hint">
                Die Auftragsbestätigung übernimmt die Positionen des
                angenommenen Angebots.
              </p>
              <button
                className="primary-action"
                disabled={
                  !confirmationSources.some(
                    (entry) => entry.id === confirmationSourceId,
                  )
                }
              >
                Auftragsbestätigung anlegen
              </button>
            </>
          ) : createKind === 'final_invoice' ? (
            <>
              <label>
                Auftragsbestätigung
                <select
                  value={depositSourceId}
                  required
                  onChange={(event) => setDepositSourceId(event.target.value)}
                >
                  {invoiceSources.length ? (
                    invoiceSources.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {'Auftragsbestätigung ' + (entry.number ?? 'Entwurf')}
                      </option>
                    ))
                  ) : (
                    <option value="">
                      Keine geeignete Auftragsbestätigung ohne Rechnung
                      vorhanden
                    </option>
                  )}
                </select>
              </label>
              <p className="document-hint">
                Die Positionen werden in den Entwurf kopiert und bleiben dort
                bearbeitbar. Die bereits gestellten Anzahlungen werden erst beim
                Finalisieren brutto verrechnet und dann eingefroren. Je
                Auftragsbestätigung ist genau eine Rechnung möglich – als
                Standardrechnung oder als Schlussrechnung.
              </p>
              <button
                className="primary-action"
                disabled={
                  !invoiceSources.some((entry) => entry.id === depositSourceId)
                }
              >
                Schlussrechnung anlegen
              </button>
            </>
          ) : createKind === 'correction' ? (
            <>
              <label>
                Quellbeleg
                <select
                  value={correctionSourceId}
                  required
                  onChange={(event) =>
                    setCorrectionSourceId(event.target.value)
                  }
                >
                  {correctionSources.length ? (
                    correctionSources.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {kindName(entry) + ' ' + (entry.number ?? 'Entwurf')}
                      </option>
                    ))
                  ) : (
                    <option value="">
                      Keine geeignete Rechnung oder Auftragsbestätigung
                      vorhanden
                    </option>
                  )}
                </select>
              </label>
              <label>
                Richtung
                <select
                  value={correctionDirection}
                  onChange={(event) =>
                    setCorrectionDirection(
                      event.target.value as CorrectionDirection,
                    )
                  }
                >
                  {(
                    Object.keys(
                      correctionDirectionLabels,
                    ) as CorrectionDirection[]
                  ).map((direction) => (
                    <option key={direction} value={direction}>
                      {correctionDirectionLabels[direction]}
                    </option>
                  ))}
                </select>
              </label>
              <p className="document-hint">
                Eine Korrektur ist ein eigener Beleg mit eigener Nummer und
                lässt den Quellbeleg unverändert. Die Positionen werden zunächst
                übernommen. Als Gutschrift mindert sie den Betrag, als
                Lastschrift erhöht sie ihn.
              </p>
              {correctionDirection === 'credit' &&
                correctionSources.find(
                  (entry) => entry.id === correctionSourceId,
                )?.remainingCredit === 0 && (
                  <p role="alert">
                    Dieser Beleg ist bereits vollständig gutgeschrieben. Eine
                    weitere Gutschrift wird beim Finalisieren abgelehnt.
                  </p>
                )}
              <button
                className="primary-action"
                disabled={
                  !correctionSources.some(
                    (entry) => entry.id === correctionSourceId,
                  )
                }
              >
                Korrektur anlegen
              </button>
            </>
          ) : (
            <>
              {createKind === 'invoice' ? (
                invoiceSourceField
              ) : (
                <label>
                  Auftragsbestätigung
                  <select
                    value={depositSourceId}
                    required
                    onChange={(event) => setDepositSourceId(event.target.value)}
                  >
                    {currentSources.length ? (
                      currentSources.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {kindName(entry) + ' ' + (entry.number ?? 'Entwurf')}
                        </option>
                      ))
                    ) : (
                      <option value="">
                        Keine geeignete Auftragsbestätigung vorhanden
                      </option>
                    )}
                  </select>
                </label>
              )}
              {createKind === 'invoice' && (
                <p className="document-hint">
                  Die Positionen werden in einen bearbeitbaren Rechnungsentwurf
                  übernommen.
                </p>
              )}
              {createKind === 'deposit_invoice' && (
                <p className="document-hint">
                  Die Positionen werden in den Entwurf kopiert. Kürzen Sie sie
                  dort auf den vereinbarten Anzahlungsbetrag.
                </p>
              )}
              <button
                className="primary-action"
                disabled={
                  !currentSources.some((entry) => entry.id === depositSourceId)
                }
              >
                {createKind === 'invoice'
                  ? 'Rechnung anlegen'
                  : 'Anzahlungsrechnung anlegen'}
              </button>
            </>
          )}
        </fieldset>
      </form>
      <button
        type="button"
        className="tertiary-action"
        disabled={busy !== ''}
        onClick={() => setCreateDialogOpen(false)}
      >
        Schließen
      </button>
    </dialog>
  );
}
