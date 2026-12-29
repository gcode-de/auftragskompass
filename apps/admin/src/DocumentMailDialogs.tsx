import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import type { Dispatch, ReactNode, RefObject, SetStateAction } from 'react';
import { MailBodyEditor } from './MailBodyEditor.js';
import {
  MailAttachmentControls,
  MailTemplateControl,
} from './DocumentMailAttachmentControls.js';
import { MailSendSummary, mailPlaceholderNames } from './MailSendSummary.js';
import { completeTaskAction } from './TaskActions.js';
import {
  kindName,
  plannedMessage,
  queuedMessage,
} from './event-documents-support.js';
import type {
  DocumentRow,
  MailPreview,
  MailTemplateOption,
  MailFileAttachment,
  MailNamedAttachment,
  MailUpload,
} from './event-documents-support.js';

// DESIGN-95 (UX-Review Nr. 47): the Versand region - the document mail
// dialog, the free compose dialog and the controls both share (attachment
// picker, signature, forwarding, send later). All mail/compose state and the
// shared openers stay with EventDocuments; only the send handlers that the
// two dialogs alone use live here.

// The refusal categories of the send route, worded as the operator's next
// step. Nothing here repeats a document or a customer address. MAIL-UX-02:
// every code the server can answer has its own line, and an unknown code is
// quoted verbatim - the cause is never unclear again.
export function documentSendFailureMessage(error: string) {
  switch (error) {
    case 'not_found':
      return 'Das Dokument wurde nicht gefunden.';
    case 'not_final':
      return 'Nur ein finalisiertes Dokument kann per E-Mail gesendet werden.';
    case 'attachment_unavailable':
      return 'Ein Anhang ist derzeit nicht verfügbar. Bitte die Anhänge prüfen; es wurde kein Auftrag angelegt.';
    case 'forward_unavailable':
      return 'Die Weiterleitung ist nicht eingerichtet. Bitte in den Einstellungen eine Buchhaltungs-Mail hinterlegen oder die Auswahl prüfen; es wurde nichts gesendet.';
    case 'portal_unavailable':
      return 'Das Kundenportal ist nicht eingerichtet: Die Adresse des öffentlichen Gateways fehlt. Es wurde nichts gesendet.';
    case 'already_confirmed':
      return 'Der Kunde hat für dieses Event schon online bestellt. Bitte ohne Online-Bestellung senden.';
    case 'not_confirmable':
      return 'Dieses Dokument lässt sich nicht online bestellen. Bitte ohne Online-Bestellung senden.';
    case 'invalid_recipients':
      return 'Bitte eine gültige Empfängeradresse eingeben.';
    case 'invalid_account':
      return 'Es ist kein aktives E-Mail-Konto eingerichtet.';
    case 'invalid_send_at':
      return 'Der Sendezeitpunkt muss in der Zukunft und höchstens ein Jahr entfernt liegen. Die Eingaben bleiben erhalten.';
    case 'missing_placeholder':
      return 'Ein Platzhalter hat für diese Mail keinen Wert. Betrag und Dokumentlink gibt es nur beim Dokumentversand, Kontakt- und Eventwerte nur mit zugeordnetem Kontakt bzw. Event. Bitte den Platzhalter entfernen; die Eingaben bleiben erhalten.';
    case 'invalid_content':
      return 'Unbekannter Platzhalter im Text. Nur die Platzhalter aus der Auswahl verwenden; die Eingaben bleiben erhalten.';
    case 'invalid_body':
      return 'Der Text konnte nicht übernommen werden. Bitte die Eingaben prüfen.';
    case 'invalid_subject':
      return 'Der Betreff ist zu lang oder enthält unerlaubte Zeichen. Bitte den Betreff prüfen; die Eingaben bleiben erhalten.';
    case 'invalid_link':
      return 'Eine Verknüpfung (Kontakt, Event, Weiterleitung oder Signatur) wurde nicht gefunden oder gehört zu einem anderen Mandanten. Bitte die Auswahl prüfen; es wurde nichts gesendet.';
    case 'invalid_sender':
    case 'invalid_security':
    case 'invalid_direction':
    case 'invalid_folder':
    case 'invalid_port':
    case 'secret_required':
      return 'Das E-Mail-Konto ist nicht vollständig eingerichtet. Bitte es in den Einstellungen prüfen; es wurde nichts gesendet.';
    case 'already_exists':
      return 'Der Eintrag besteht bereits. Bitte die Liste prüfen.';
    case 'not_sendable':
      return 'Der Auftrag kann aus diesem Zustand nicht gesendet werden. Bitte die Liste prüfen.';
    case 'not_retryable':
      return 'Der Auftrag kann nicht erneut versucht werden. Bitte die Liste prüfen.';
    case 'idempotency_conflict':
      return 'Dieselbe Anfrage wurde bereits mit anderem Inhalt verarbeitet. Bitte die Eingaben prüfen und nur einmal senden.';
    case 'encryption_unavailable':
      return 'Die Verschlüsselung ist derzeit nicht eingerichtet. Es wurde nichts gesendet.';
    case 'forbidden':
      return 'Ihr Konto hat dafür keine Berechtigung. Es wurde nichts gesendet.';
    case 'internal':
      return 'Interner Fehler. Es wurde nichts gesendet; bitte erneut versuchen und bei Wiederholung melden.';
    case 'unbekannt':
      return 'Die Anfrage konnte nicht beantwortet werden. Bitte die Verbindung prüfen und erneut versuchen.';
    default:
      return `Unbekannter Fehler (Code: ${String(error).slice(0, 60)}). Bitte die Eingaben prüfen und den Code beim Melden angeben.`;
  }
}
// MAIL-UX-02: a refusal body that is not JSON or carries no code is still
// named honestly - by HTTP class, never silently as an input problem.
export async function failureCode(reply: Response): Promise<string> {
  const body = (await reply.json().catch(() => null)) as {
    error?: string;
  } | null;
  return body?.error ?? (reply.status >= 500 ? 'internal' : 'unbekannt');
}
// QW5: empty means send now.
function sendAtPayload(mailSendAt: string) {
  return mailSendAt ? { sendAt: new Date(mailSendAt).toISOString() } : {};
}

// MAIL-SIG-01b: the standard signature is preselected and can be replaced
// by another one or by none; without any signature the choice is hidden.
type SignatureControlProps = {
  mailSignatures: { id: string; name: string; isDefault: boolean }[];
  mailSignatureId: string;
  setMailSignatureId: (id: string) => void;
};

export function SignatureControl({
  mailSignatures,
  mailSignatureId,
  setMailSignatureId,
}: SignatureControlProps) {
  if (!mailSignatures.length) return null;
  return (
    <label>
      Signatur
      <select
        value={mailSignatureId}
        onChange={(event) => setMailSignatureId(event.target.value)}
      >
        {mailSignatures.map((row) => (
          <option key={row.id} value={row.id}>
            {row.name}
            {row.isDefault ? ' (Standard)' : ''}
          </option>
        ))}
        <option value="none">Keine Signatur</option>
      </select>
    </label>
  );
}

// DESIGN-103: what most mails do not need. A set forwarding or time never hides:
// the group cannot be folded while one of them is active.
export function MailOptions({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(active);
  // Clearing the last choice keeps the group open under the operator's hands.
  useEffect(() => {
    if (active) setOpen(true);
  }, [active]);
  return (
    <details
      className="mail-options"
      open={active || open}
      onToggle={(event) => {
        if (active) event.currentTarget.open = true;
        else setOpen(event.currentTarget.open);
      }}
    >
      <summary>Weitere Optionen</summary>
      {children}
    </details>
  );
}

// QW5: one optional time for both mail dialogs; empty means send now.
type SendLaterControlProps = {
  mailSendAt: string;
  setMailSendAt: (value: string) => void;
};

export function SendLaterControl({
  mailSendAt,
  setMailSendAt,
}: SendLaterControlProps) {
  return (
    <label>
      Senden am (optional)
      <input
        type="datetime-local"
        value={mailSendAt}
        onChange={(event) => setMailSendAt(event.target.value)}
      />
    </label>
  );
}

// MAIL-FWD-01: forwarding switches per mail; the addresses are resolved
// on the server from the setting and the tenant's own users.
type ForwardingControlsProps = {
  forwardAccounting: boolean;
  setForwardAccounting: (forward: boolean) => void;
  accountingRecipient: string;
  forwardUsers: Array<{ id: string; email: string }>;
  forwardUserIds: string[];
  setForwardUserIds: Dispatch<SetStateAction<string[]>>;
};

export function ForwardingControls({
  forwardAccounting,
  setForwardAccounting,
  accountingRecipient,
  forwardUsers,
  forwardUserIds,
  setForwardUserIds,
}: ForwardingControlsProps) {
  return (
    <fieldset className="mail-forwarding">
      <legend>Weiterleitung</legend>
      <label>
        <input
          type="checkbox"
          checked={forwardAccounting}
          onChange={(event) =>
            setForwardAccounting(event.currentTarget.checked)
          }
        />
        Kopie an Buchhaltung
        {accountingRecipient ? ` – ${accountingRecipient}` : ''}
      </label>
      {forwardUsers.length > 0 && (
        <div role="group" aria-label="Kopie an App-User">
          {forwardUsers.map((user) => (
            <label key={user.id}>
              <input
                type="checkbox"
                checked={forwardUserIds.includes(user.id)}
                onChange={(event) => {
                  // The updater runs later: capture the flag first.
                  const { checked } = event.currentTarget;
                  setForwardUserIds((current) =>
                    checked
                      ? [...current, user.id]
                      : current.filter((id) => id !== user.id),
                  );
                }}
              />
              Kopie an {user.email}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

// ATTACH-01b: the editor surface accepts dropped files. Capture phase: the
// editor below swallows drop events on its own surface, and the browser
// default for a dropped file would be navigation. Internal text drops carry
// no files and stay untouched.
type MailDropZoneProps = {
  dragging: boolean;
  setDragging: (dragging: boolean) => void;
  uploadFiles: (files: FileList | File[], retry?: MailUpload) => Promise<void>;
};

function dropZoneProps({
  dragging,
  setDragging,
  uploadFiles,
}: MailDropZoneProps) {
  return {
    'data-dragging': dragging ? 'true' : 'false',
    onDragOverCapture: (event: React.DragEvent) => {
      event.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDropCapture: (event: React.DragEvent) => {
      event.preventDefault();
      setDragging(false);
      if (event.dataTransfer.files.length) {
        event.stopPropagation();
        void uploadFiles(event.dataTransfer.files);
      }
    },
  };
}

export type DocumentMailSendDialogProps = {
  entry: DocumentRow;
  mailDialog: RefObject<HTMLDialogElement | null>;
  closeMailSend: () => void;
  message: string;
  busy: string;
  mailUncertain: boolean;
  mailTo: string;
  setMailTo: (to: string) => void;
  mailSubject: string;
  setMailSubject: (subject: string) => void;
  mailBody: string;
  setMailBody: (body: string) => void;
  mailBodyReplace: number;
  setMailBodyReplace: Dispatch<SetStateAction<number>>;
  mailIssueKey: string;
  mailPreview: MailPreview | null;
  mailPreviewState: 'idle' | 'loading' | 'ready' | 'error';
  mailPreviewError: string;
  previewKey: string;
  setMailPreview: (preview: MailPreview | null) => void;
  setMailPreviewState: (state: 'idle' | 'loading' | 'ready' | 'error') => void;
  setMailPreviewError: (error: string) => void;
  setMailIssueKey: (key: string) => void;
  setPreviewKey: (key: string) => void;
  mailSendAt: string;
  setMailSendAt: (value: string) => void;
  mailAttachDocument: boolean;
  setMailAttachDocument: (attach: boolean) => void;
  mailDocs: MailNamedAttachment[];
  setMailDocs: Dispatch<SetStateAction<MailNamedAttachment[]>>;
  mailFiles: MailFileAttachment[];
  setMailFiles: Dispatch<SetStateAction<MailFileAttachment[]>>;
  mailSignatureId: string;
  setMailSignatureId: (id: string) => void;
  mailSignatures: { id: string; name: string; isDefault: boolean }[];
  forwardAccounting: boolean;
  setForwardAccounting: (forward: boolean) => void;
  accountingRecipient: string;
  forwardUsers: Array<{ id: string; email: string }>;
  forwardUserIds: string[];
  setForwardUserIds: Dispatch<SetStateAction<string[]>>;
  uploading: boolean;
  mailUploads: MailUpload[];
  setMailUploads: Dispatch<SetStateAction<MailUpload[]>>;
  retryLoad: () => void;
  csrfToken: string;
  recordRemoving: boolean;
  createUncertain: boolean;
  mailSendId: string;
  mailRecipient: RefObject<HTMLInputElement | null>;
  mailRequestId: string;
  setMailSendId: (id: string) => void;
  setMailRequestId: (id: string) => void;
  setMailUncertain: (uncertain: boolean) => void;
  onMailScheduled?: (() => void) | undefined;
  load: () => Promise<DocumentRow[]>;
  setMessage: (message: string) => void;
  setBusy: (busy: string) => void;
  setReloadWarning: (warning: boolean) => void;
  applyMailTemplate: (
    dirty: boolean,
    apply: (subject: string, bodyHtml: string) => void,
    chosen?: string,
  ) => Promise<void>;
  defaultMailSubject: (entry: DocumentRow) => string;
  documents: DocumentRow[];
  mailTemplates: MailTemplateOption[];
  mailTemplateId: string;
  setMailTemplateId: (id: string) => void;
  mailTemplateBusy: boolean;
  templateNotice: string;
  mailLibraryFiles: {
    id: string;
    label: string;
    mediaType: string;
    sizeBytes: number;
    uploadedDate: string;
    event: boolean;
  }[];
  mailSourceErrors: boolean[];
  attachMenuOpen: boolean;
  setAttachMenuOpen: (open: boolean) => void;
  attachFileInput: RefObject<HTMLInputElement | null>;
  uploadFiles: (files: FileList | File[], retry?: MailUpload) => Promise<void>;
  dragging: boolean;
  setDragging: (dragging: boolean) => void;
  mutating: { current: boolean };
  uploadLock: { current: boolean };
};

export function DocumentMailSendDialog({
  entry,
  mailDialog,
  closeMailSend,
  message,
  busy,
  mailUncertain,
  mailTo,
  setMailTo,
  mailSubject,
  setMailSubject,
  mailBody,
  setMailBody,
  mailBodyReplace,
  setMailBodyReplace,
  mailIssueKey,
  mailPreview,
  mailPreviewState,
  mailPreviewError,
  previewKey,
  setMailPreview,
  setMailPreviewState,
  setMailPreviewError,
  setMailIssueKey,
  setPreviewKey,
  mailSendAt,
  setMailSendAt,
  mailAttachDocument,
  setMailAttachDocument,
  mailDocs,
  setMailDocs,
  mailFiles,
  setMailFiles,
  mailSignatureId,
  setMailSignatureId,
  mailSignatures,
  forwardAccounting,
  setForwardAccounting,
  accountingRecipient,
  forwardUsers,
  forwardUserIds,
  setForwardUserIds,
  uploading,
  mailUploads,
  setMailUploads,
  retryLoad,
  csrfToken,
  recordRemoving,
  createUncertain,
  mailSendId,
  mailRecipient,
  mailRequestId,
  setMailSendId,
  setMailRequestId,
  setMailUncertain,
  onMailScheduled,
  load,
  setMessage,
  setBusy,
  setReloadWarning,
  applyMailTemplate,
  defaultMailSubject,
  documents,
  mailTemplates,
  mailTemplateId,
  setMailTemplateId,
  mailTemplateBusy,
  templateNotice,
  mailLibraryFiles,
  mailSourceErrors,
  attachMenuOpen,
  setAttachMenuOpen,
  attachFileInput,
  uploadFiles,
  dragging,
  setDragging,
  mutating,
  uploadLock,
}: DocumentMailSendDialogProps) {
  // PORTAL-09: only what the customer can order online offers the switch.
  const confirmable = ['offer', 'order_confirmation', 'invoice'].includes(
      entry.kind,
    ),
    [confirmOnline, setConfirmOnline] = useState(false);
  // MAIL-EDITOR-01: the preview runs the same server assembly as the send and
  // stores nothing. It is a pure read with an honest loading and error state.
  const currentPreviewKey = JSON.stringify([
    mailSendId,
    mailSubject,
    mailBody,
    mailSignatureId,
    confirmOnline,
  ]);
  async function loadMailPreview() {
    if (!mailSendId || mailPreviewState === 'loading') return;
    setMailPreviewState('loading');
    setMailPreview(null);
    setMailPreviewError('');
    try {
      const reply = await fetch('/api/v1/mail/document-send/preview', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          documentId: mailSendId,
          subject: mailSubject,
          ...(mailBody.trim() ? { bodyHtml: mailBody } : {}),
          ...(mailSignatureId && mailSignatureId !== 'none'
            ? { signatureId: mailSignatureId }
            : {}),
          ...(confirmOnline ? { confirmOnline } : {}),
        }),
      });
      if (!reply.ok) {
        const code = await failureCode(reply);
        if (code === 'missing_placeholder' || code === 'invalid_content')
          setMailIssueKey(currentPreviewKey);
        setMailPreviewError(documentSendFailureMessage(code));
        setMailPreviewState('error');
        return;
      }
      setMailIssueKey('');
      setMailPreview((await reply.json()) as MailPreview);
      setPreviewKey(currentPreviewKey);
      setMailPreviewState('ready');
    } catch {
      setMailPreviewError(
        'Die Vorschau konnte nicht geladen werden. Bitte erneut versuchen.',
      );
      setMailPreviewState('error');
    }
  }
  async function sendDocument(saveAsDraft = false) {
    if (
      !mailSendId ||
      !mailRequestId ||
      mutating.current ||
      uploadLock.current ||
      mailUploads.some((entry) => entry.state === 'failed') ||
      busy !== '' ||
      mailUncertain ||
      recordRemoving ||
      createUncertain
    )
      return;
    const to = mailTo.trim();
    if (!to && !saveAsDraft) {
      setMessage('Bitte eine Empfängeradresse eingeben.');
      return;
    }
    mutating.current = true;
    setBusy('mail');
    setMessage('');
    try {
      const reply = await fetch('/api/v1/mail/document-send', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          documentId: mailSendId,
          requestId: mailRequestId,
          to,
          subject: mailSubject,
          ...(mailBody.trim() ? { bodyHtml: mailBody } : {}),
          attachDocument: mailAttachDocument,
          ...(confirmOnline ? { confirmOnline } : {}),
          ...(mailDocs.length
            ? { documentIds: mailDocs.map((doc) => doc.id) }
            : {}),
          ...(mailFiles.length
            ? { fileIds: mailFiles.map((file) => file.libraryFileId) }
            : {}),
          ...(mailSignatureId && mailSignatureId !== 'none'
            ? { signatureId: mailSignatureId }
            : {}),
          forwardAccounting,
          ...(forwardUserIds.length ? { forwardUserIds } : {}),
          ...(saveAsDraft ? { saveAsDraft } : sendAtPayload(mailSendAt)),
        }),
      });
      if (!reply.ok) {
        if (reply.status >= 500) throw Error('uncertain');
        const code = await failureCode(reply);
        if (code === 'missing_placeholder' || code === 'invalid_content')
          setMailIssueKey(currentPreviewKey);
        setMessage(documentSendFailureMessage(code));
        return;
      }
      await reply.json();
      setMailUploads([]);
      setMailSendId('');
      setMailRequestId('');
      setMessage(
        saveAsDraft
          ? 'Entwurf gespeichert.'
          : mailSendAt
            ? plannedMessage
            : queuedMessage,
      );
      onMailScheduled?.();
      try {
        await load();
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
    } catch {
      // The order may exist. Only the same request id may repeat it, so the
      // gesture stays locked until the list was read again and the operator
      // repeats it deliberately - with that very id.
      setMailUncertain(true);
      setMessage(
        'Der Ausgang ist unklar. Bitte die Liste prüfen; eine Wiederholung nutzt denselben Auftrag und kann keine zweite Mail erzeugen.',
      );
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  return (
    <dialog
      ref={mailDialog}
      className="form-dialog mail-send-dialog"
      aria-labelledby={'mail-send-heading-' + entry.id}
      onCancel={(event) => {
        event.preventDefault();
        closeMailSend();
      }}
    >
      <h4 id={'mail-send-heading-' + entry.id}>Dokument per E-Mail senden</h4>
      <p className="document-hint">
        {'Angehängt wird das finalisierte PDF ' +
          (entry.number ?? '') +
          ' – unverändert und nicht neu erzeugt.'}
      </p>
      {message && !mailUncertain && <p role="alert">{message}</p>}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void sendDocument();
        }}
      >
        <fieldset disabled={busy !== '' || mailUncertain}>
          <label>
            Empfänger
            <input
              ref={mailRecipient}
              type="text"
              inputMode="email"
              maxLength={254}
              autoComplete="off"
              value={mailTo}
              onChange={(event) => setMailTo(event.target.value)}
            />
          </label>
          {/* MAIL-TPL-01c: the subject is plain text with the
                    documented placeholders; empty keeps the automatic
                    document subject. */}
          <label>
            Betreff
            <input
              data-mail-subject
              type="text"
              maxLength={998}
              value={mailSubject}
              onChange={(event) => setMailSubject(event.target.value)}
            />
          </label>
          <MailTemplateControl
            onApplyTemplate={() =>
              void applyMailTemplate(
                mailBody.trim() !== '' ||
                  mailSubject !== defaultMailSubject(entry),
                (subject, body) => {
                  setMailSubject(subject);
                  setMailBody(body);
                  setMailBodyReplace((count) => count + 1);
                },
              )
            }
            mailTemplateId={mailTemplateId}
            setMailTemplateId={setMailTemplateId}
            mailTemplates={mailTemplates}
            mailTemplateBusy={mailTemplateBusy}
            templateNotice={templateNotice}
            busy={busy}
            mailUncertain={mailUncertain}
          />
          {/* MAIL-EDITOR-01: the formatted cover text with the
                    documented placeholders; an empty body keeps the server's
                    default text. */}
          <div
            className="mail-editor-field"
            {...dropZoneProps({
              dragging,
              setDragging,
              uploadFiles,
            })}
          >
            <span className="mail-editor-label">Begleittext (optional)</span>
            <MailBodyEditor
              value={mailBody}
              onChange={setMailBody}
              replaceKey={mailBodyReplace}
              disabled={busy !== '' || mailUncertain}
              label="Begleittext (optional)"
            />
          </div>
          {confirmable && (
            <label className="mail-confirm-online">
              <input
                type="checkbox"
                checked={confirmOnline}
                onChange={(event) =>
                  setConfirmOnline(event.currentTarget.checked)
                }
              />
              <span>
                Online bestellen lassen
                <small>
                  Die Mail enthält den Link zum Kundenportal. Dort bestellt der
                  Kunde verbindlich, und das Event wird gebucht. Der Link steht
                  vor der Grußformel oder dort, wo du{' '}
                  <code>{'{{portalLink}}'}</code> einsetzt.
                </small>
              </span>
            </label>
          )}
          <MailAttachmentControls
            main={entry}
            documents={documents}
            busy={busy}
            mailUncertain={mailUncertain}
            uploading={uploading}
            attachMenuOpen={attachMenuOpen}
            setAttachMenuOpen={setAttachMenuOpen}
            mailAttachDocument={mailAttachDocument}
            setMailAttachDocument={setMailAttachDocument}
            mailDocs={mailDocs}
            setMailDocs={setMailDocs}
            mailFiles={mailFiles}
            setMailFiles={setMailFiles}
            mailLibraryFiles={mailLibraryFiles}
            mailSourceErrors={mailSourceErrors}
            mailUploads={mailUploads}
            setMailUploads={setMailUploads}
            attachFileInput={attachFileInput}
            uploadFiles={uploadFiles}
          />
        </fieldset>
        <div className="document-actions">
          <button
            type="button"
            className="secondary-action"
            disabled={busy !== '' || mailUncertain}
            onClick={() => void loadMailPreview()}
          >
            Vorschau anzeigen
          </button>
        </div>
        {mailPreviewState === 'loading' && (
          <p role="status">Vorschau wird geladen …</p>
        )}
        {mailPreviewState === 'error' && <p role="alert">{mailPreviewError}</p>}
        {mailPreview && (
          <div className="mail-preview">
            <p className="document-hint">{'Betreff: ' + mailPreview.subject}</p>
            {/* Formatted preview when there is HTML; a plain-text
                      body shows its text alternative instead of a blank
                      box. */}
            <div className="mail-preview-body">
              {mailPreview.bodyHtml ? (
                <div
                  dangerouslySetInnerHTML={{
                    __html: mailPreview.bodyHtml,
                  }}
                />
              ) : (
                <p className="mail-preview-text">{mailPreview.bodyText}</p>
              )}
            </div>
            {previewKey === currentPreviewKey &&
              mailPreview.missing.length > 0 && (
                <p role="status">
                  {'Ohne Wert bleiben sichtbar: ' +
                    mailPreview.missing
                      .map((name) => `{{${name}}}`)
                      .join(', ') +
                    '. Diese Stellen vor dem Versand entfernen oder ergänzen.'}
                </p>
              )}
          </div>
        )}
        {mailUncertain && (
          <p role="alert">
            Der Ausgang ist unklar. Nichts erneut senden, bevor die Liste
            geprüft wurde; eine Wiederholung nutzt denselben Auftrag.
          </p>
        )}
        <MailOptions
          active={
            forwardAccounting || forwardUserIds.length > 0 || mailSendAt !== ''
          }
        >
          <SignatureControl
            mailSignatures={mailSignatures}
            mailSignatureId={mailSignatureId}
            setMailSignatureId={setMailSignatureId}
          />
          <ForwardingControls
            forwardAccounting={forwardAccounting}
            setForwardAccounting={setForwardAccounting}
            accountingRecipient={accountingRecipient}
            forwardUsers={forwardUsers}
            forwardUserIds={forwardUserIds}
            setForwardUserIds={setForwardUserIds}
          />
          <SendLaterControl
            mailSendAt={mailSendAt}
            setMailSendAt={setMailSendAt}
          />
        </MailOptions>
        <MailSendSummary
          to={mailTo}
          copies={[
            ...(forwardAccounting
              ? [accountingRecipient || 'Buchhaltung']
              : []),
            ...forwardUsers
              .filter((user) => forwardUserIds.includes(user.id))
              .map((user) => user.email),
          ]}
          time={
            mailSendAt ? new Date(mailSendAt).toLocaleString('de-DE') : 'Sofort'
          }
          files={[
            ...(mailAttachDocument
              ? [kindName(entry) + ' ' + (entry.number ?? '') + '.pdf']
              : []),
            ...mailDocs.map((doc) => doc.label),
            ...mailFiles.map((file) => file.name),
          ]}
          missing={
            mailIssueKey === currentPreviewKey
              ? mailPlaceholderNames(mailSubject, mailBody)
              : mailPreview && previewKey === currentPreviewKey
                ? mailPreview.missing
                : []
          }
          stale={!!mailPreview && previewKey !== currentPreviewKey}
        />
        <div className="document-actions">
          <button
            className="primary-action"
            disabled={
              busy !== '' ||
              mailUncertain ||
              uploading ||
              mailUploads.some((entry) => entry.state === 'failed')
            }
          >
            {mailSendAt ? 'Senden planen' : 'Senden'}
          </button>
          <button
            type="button"
            className="secondary-action"
            disabled={
              busy !== '' ||
              mailUncertain ||
              uploading ||
              mailUploads.some((entry) => entry.state === 'failed')
            }
            onClick={() => void sendDocument(true)}
          >
            Als Entwurf speichern
          </button>
          <button
            type="button"
            className="tertiary-action"
            disabled={busy !== '' || uploading}
            onClick={closeMailSend}
          >
            Abbrechen
          </button>
          {mailUncertain && (
            <button
              type="button"
              className="tertiary-action"
              disabled={busy !== ''}
              onClick={retryLoad}
            >
              Dateien erneut laden
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}

// MAIL-EVENT-01: a free mail from the event. One gesture, one order - the
// request id keeps a retry on the very same order. The dialog portals into
// the E-Mails reading pane when it is available, so it opens inline there.
type DocumentComposeDialogProps = {
  composeInline: boolean;
  composeOpen: boolean;
  composeDialog: RefObject<HTMLDialogElement | null>;
  composeToField: RefObject<HTMLInputElement | null>;
  contactId: string | null;
  contactName?: string | null | undefined;
  message: string;
  busy: string;
  mailUncertain: boolean;
  uploadLock: { current: boolean };
  mutating: { current: boolean };
  composeTo: string;
  setComposeTo: (to: string) => void;
  composeSubject: string;
  setComposeSubject: (subject: string) => void;
  composeBody: string;
  setComposeBody: (body: string) => void;
  composeReplace: number;
  composeRequestId: string;
  composeUncertain: boolean;
  setComposeUncertain: (uncertain: boolean) => void;
  setComposeOpen: (open: boolean) => void;
  composeIssueKey: string;
  setComposeIssueKey: (key: string) => void;
  composeTask: { current: string | null };
  eventId: string;
  csrfToken: string;
  mailSendAt: string;
  setMailSendAt: (value: string) => void;
  mailAttachDocument: boolean;
  setMailAttachDocument: (attach: boolean) => void;
  forwardAccounting: boolean;
  setForwardAccounting: (forward: boolean) => void;
  accountingRecipient: string;
  forwardUsers: Array<{ id: string; email: string }>;
  forwardUserIds: string[];
  setForwardUserIds: Dispatch<SetStateAction<string[]>>;
  mailDocs: MailNamedAttachment[];
  setMailDocs: Dispatch<SetStateAction<MailNamedAttachment[]>>;
  mailFiles: MailFileAttachment[];
  setMailFiles: Dispatch<SetStateAction<MailFileAttachment[]>>;
  uploading: boolean;
  mailUploads: MailUpload[];
  setMailUploads: Dispatch<SetStateAction<MailUpload[]>>;
  mailSignatures: { id: string; name: string; isDefault: boolean }[];
  mailSignatureId: string;
  setMailSignatureId: (id: string) => void;
  mailTemplates: MailTemplateOption[];
  mailTemplateId: string;
  setMailTemplateId: (id: string) => void;
  mailTemplateBusy: boolean;
  templateNotice: string;
  documents: DocumentRow[];
  mailLibraryFiles: {
    id: string;
    label: string;
    mediaType: string;
    sizeBytes: number;
    uploadedDate: string;
    event: boolean;
  }[];
  mailSourceErrors: boolean[];
  attachMenuOpen: boolean;
  setAttachMenuOpen: (open: boolean) => void;
  attachFileInput: RefObject<HTMLInputElement | null>;
  uploadFiles: (files: FileList | File[], retry?: MailUpload) => Promise<void>;
  dragging: boolean;
  setDragging: (dragging: boolean) => void;
  applyComposeTemplate: (subject: string, body: string) => void;
  applyMailTemplate: (
    dirty: boolean,
    apply: (subject: string, bodyHtml: string) => void,
    chosen?: string,
  ) => Promise<void>;
  onMailScheduled?: (() => void) | undefined;
  setMessage: (message: string) => void;
  setBusy: (busy: string) => void;
};

export function DocumentComposeDialog({
  composeInline,
  composeOpen,
  composeDialog,
  composeToField,
  contactId,
  contactName,
  message,
  busy,
  mailUncertain,
  uploadLock,
  mutating,
  composeTo,
  setComposeTo,
  composeSubject,
  setComposeSubject,
  composeBody,
  setComposeBody,
  composeReplace,
  composeRequestId,
  composeUncertain,
  setComposeUncertain,
  setComposeOpen,
  composeIssueKey,
  setComposeIssueKey,
  composeTask,
  eventId,
  csrfToken,
  mailSendAt,
  setMailSendAt,
  mailAttachDocument,
  setMailAttachDocument,
  forwardAccounting,
  setForwardAccounting,
  accountingRecipient,
  forwardUsers,
  forwardUserIds,
  setForwardUserIds,
  mailDocs,
  setMailDocs,
  mailFiles,
  setMailFiles,
  uploading,
  mailUploads,
  setMailUploads,
  mailSignatures,
  mailSignatureId,
  setMailSignatureId,
  mailTemplates,
  mailTemplateId,
  setMailTemplateId,
  mailTemplateBusy,
  templateNotice,
  documents,
  mailLibraryFiles,
  mailSourceErrors,
  attachMenuOpen,
  setAttachMenuOpen,
  attachFileInput,
  uploadFiles,
  dragging,
  setDragging,
  applyComposeTemplate,
  applyMailTemplate,
  onMailScheduled,
  setMessage,
  setBusy,
}: DocumentComposeDialogProps) {
  // The reading pane offers its slot; without it the dialog stays modal.
  const composeSlot = composeInline
    ? document.getElementById('event-mail-compose-slot')
    : null;
  async function sendCompose(saveAsDraft = false) {
    if (
      !composeOpen ||
      composeUncertain ||
      busy !== '' ||
      uploadLock.current ||
      mailUploads.some((entry) => entry.state === 'failed') ||
      mutating.current
    )
      return;
    mutating.current = true;
    setBusy('compose');
    setMessage('');
    try {
      const reply = await fetch('/api/v1/mail/compose', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          requestId: composeRequestId,
          to: composeTo,
          subject: composeSubject,
          ...(composeBody.trim() ? { bodyHtml: composeBody } : {}),
          ...(contactId ? { contactId } : {}),
          ...(eventId ? { eventId } : {}),
          forwardAccounting,
          ...(forwardUserIds.length ? { forwardUserIds } : {}),
          ...(mailDocs.length
            ? { documentIds: mailDocs.map((doc) => doc.id) }
            : {}),
          ...(mailFiles.length
            ? { fileIds: mailFiles.map((file) => file.libraryFileId) }
            : {}),
          ...(mailSignatureId && mailSignatureId !== 'none'
            ? { signatureId: mailSignatureId }
            : {}),
          ...(saveAsDraft ? { saveAsDraft } : sendAtPayload(mailSendAt)),
        }),
      });
      if (!reply.ok) {
        if (reply.status >= 500) throw Error('uncertain');
        const code = await failureCode(reply);
        if (code === 'missing_placeholder' || code === 'invalid_content')
          setComposeIssueKey(JSON.stringify([composeSubject, composeBody]));
        setMessage(documentSendFailureMessage(code));
        return;
      }
      await reply.json();
      setMailUploads([]);
      setComposeOpen(false);
      if (!saveAsDraft) void completeTaskAction(composeTask.current, csrfToken);
      composeTask.current = null;
      setMessage(
        saveAsDraft
          ? 'Entwurf gespeichert.'
          : mailSendAt
            ? plannedMessage
            : queuedMessage,
      );
      onMailScheduled?.();
    } catch {
      setComposeUncertain(true);
      // The order may already exist; do not issue another send.
      setMessage(
        'Der Ausgang ist unklar. Bitte zuerst den Postausgang prüfen. Es wird kein weiterer Versand ausgelöst.',
      );
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  return createPortal(
    <dialog
      ref={composeDialog}
      aria-modal={composeSlot ? false : undefined}
      className={
        'form-dialog mail-compose-dialog' +
        (composeSlot ? ' mail-compose-inline' : '')
      }
      aria-labelledby="mail-compose-heading"
      onCancel={(event) => {
        event.preventDefault();
        if (busy === '' && !uploadLock.current) {
          setMailUploads([]);
          setComposeOpen(false);
        }
      }}
      // A non-modal dialog gets no cancel event; Escape closes it here.
      onKeyDown={(event) => {
        if (
          composeSlot &&
          event.key === 'Escape' &&
          busy === '' &&
          !uploadLock.current
        ) {
          setMailUploads([]);
          event.preventDefault();
          setComposeOpen(false);
        }
      }}
    >
      <h4 id="mail-compose-heading">Neue Mail schreiben</h4>
      <p>
        Eventkontakt:{' '}
        {contactId
          ? contactName?.trim() || 'Zugeordneter Kontakt'
          : 'Kein Hauptkontakt zugeordnet'}
      </p>
      {message && <p role="alert">{message}</p>}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void sendCompose();
        }}
      >
        <label>
          An
          <input
            ref={composeToField}
            value={composeTo}
            onChange={(event) => setComposeTo(event.currentTarget.value)}
          />
        </label>
        <label>
          Betreff
          <input
            data-mail-subject
            value={composeSubject}
            onChange={(event) => setComposeSubject(event.currentTarget.value)}
          />
        </label>
        <MailTemplateControl
          onApplyTemplate={() =>
            void applyMailTemplate(
              composeBody.trim() !== '' || composeSubject.trim() !== '',
              applyComposeTemplate,
            )
          }
          mailTemplateId={mailTemplateId}
          setMailTemplateId={setMailTemplateId}
          mailTemplates={mailTemplates}
          mailTemplateBusy={mailTemplateBusy}
          templateNotice={templateNotice}
          busy={busy}
          mailUncertain={mailUncertain}
        />
        <div
          className="mail-editor-field"
          {...dropZoneProps({ dragging, setDragging, uploadFiles })}
        >
          <span className="mail-editor-label">Text (optional)</span>
          <MailBodyEditor
            value={composeBody}
            onChange={setComposeBody}
            replaceKey={composeReplace}
            disabled={busy !== ''}
            label="Text (optional)"
            withPlaceholderPicker={false}
          />
        </div>
        <MailAttachmentControls
          main={null}
          documents={documents}
          busy={busy}
          mailUncertain={mailUncertain}
          uploading={uploading}
          attachMenuOpen={attachMenuOpen}
          setAttachMenuOpen={setAttachMenuOpen}
          mailAttachDocument={mailAttachDocument}
          setMailAttachDocument={setMailAttachDocument}
          mailDocs={mailDocs}
          setMailDocs={setMailDocs}
          mailFiles={mailFiles}
          setMailFiles={setMailFiles}
          mailLibraryFiles={mailLibraryFiles}
          mailSourceErrors={mailSourceErrors}
          mailUploads={mailUploads}
          setMailUploads={setMailUploads}
          attachFileInput={attachFileInput}
          uploadFiles={uploadFiles}
        />
        <MailOptions
          active={
            forwardAccounting || forwardUserIds.length > 0 || mailSendAt !== ''
          }
        >
          <SignatureControl
            mailSignatures={mailSignatures}
            mailSignatureId={mailSignatureId}
            setMailSignatureId={setMailSignatureId}
          />
          <ForwardingControls
            forwardAccounting={forwardAccounting}
            setForwardAccounting={setForwardAccounting}
            accountingRecipient={accountingRecipient}
            forwardUsers={forwardUsers}
            forwardUserIds={forwardUserIds}
            setForwardUserIds={setForwardUserIds}
          />
          <SendLaterControl
            mailSendAt={mailSendAt}
            setMailSendAt={setMailSendAt}
          />
        </MailOptions>
        <MailSendSummary
          to={composeTo}
          copies={[
            ...(forwardAccounting
              ? [accountingRecipient || 'Buchhaltung']
              : []),
            ...forwardUsers
              .filter((user) => forwardUserIds.includes(user.id))
              .map((user) => user.email),
          ]}
          time={
            mailSendAt ? new Date(mailSendAt).toLocaleString('de-DE') : 'Sofort'
          }
          files={[
            ...mailDocs.map((doc) => doc.label),
            ...mailFiles.map((file) => file.name),
          ]}
          missing={
            composeIssueKey === JSON.stringify([composeSubject, composeBody])
              ? mailPlaceholderNames(composeSubject, composeBody)
              : []
          }
        />
        <div className="document-actions">
          <button
            className="primary-action"
            disabled={
              busy !== '' ||
              composeUncertain ||
              uploading ||
              mailUploads.some((entry) => entry.state === 'failed') ||
              composeTo.trim() === ''
            }
          >
            {mailSendAt ? 'Senden planen' : 'Senden'}
          </button>
          <button
            type="button"
            className="secondary-action"
            disabled={
              busy !== '' ||
              composeUncertain ||
              uploading ||
              mailUploads.some((entry) => entry.state === 'failed')
            }
            onClick={() => void sendCompose(true)}
          >
            Als Entwurf speichern
          </button>
          <button
            type="button"
            className="tertiary-action"
            disabled={busy !== '' || uploading}
            onClick={() => {
              setMailUploads([]);
              setComposeOpen(false);
            }}
          >
            Abbrechen
          </button>
        </div>
      </form>
    </dialog>,
    composeSlot ?? document.body,
  );
}
