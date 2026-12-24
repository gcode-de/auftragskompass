import type { Dispatch, RefObject, SetStateAction } from 'react';
import { MailAttachmentPicker } from './MailAttachmentPicker.js';
import {
  menuPanelProps,
  menuRendered,
  menuToggleProps,
} from './popover-menu.js';
import {
  attachmentSize,
  kindName,
  PaperclipIcon,
  FileIcon,
  TrashButton,
  pickerDate,
  pickerFile,
} from './event-documents-support.js';
import type {
  DocumentRow,
  MailTemplateOption,
  MailFileAttachment,
  MailNamedAttachment,
  MailUpload,
} from './event-documents-support.js';

// MAIL-DOC-01: one explicit gesture. The recipient starts as the stored
// contact address - an empty field when the contact has none - and stays
// freely correctable; the server validates the final address again.
// MAIL-TPL-01c: the default subject is the automatic document subject; an
// empty subject at send time keeps exactly this behaviour on the server.
// MAIL-FWD-01: the forwarding switches of both mail dialogs - one shared
// rendering so the two paths can never grow apart.
// MAIL-EVENT-02: template, upload and attachment list are one set of
// controls shared by the document mail and the free event mail. Both
// dialogs are never open together, so they share the attachment state.
type MailAttachmentControlsProps = {
  main: DocumentRow | null;
  documents: DocumentRow[];
  busy: string;
  mailUncertain: boolean;
  uploading: boolean;
  attachMenuOpen: boolean;
  setAttachMenuOpen: (open: boolean) => void;
  mailAttachDocument: boolean;
  setMailAttachDocument: (attach: boolean) => void;
  mailDocs: MailNamedAttachment[];
  setMailDocs: Dispatch<SetStateAction<MailNamedAttachment[]>>;
  mailFiles: MailFileAttachment[];
  setMailFiles: Dispatch<SetStateAction<MailFileAttachment[]>>;
  mailLibraryFiles: {
    id: string;
    label: string;
    mediaType: string;
    sizeBytes: number;
    uploadedDate: string;
    event: boolean;
  }[];
  mailSourceErrors: boolean[];
  mailUploads: MailUpload[];
  setMailUploads: Dispatch<SetStateAction<MailUpload[]>>;
  attachFileInput: RefObject<HTMLInputElement | null>;
  uploadFiles: (files: FileList | File[], retry?: MailUpload) => Promise<void>;
};

// DESIGN-103: the template fills subject and text, so it stands before them
// instead of between the text and its attachments.
export function MailTemplateControl({
  onApplyTemplate,
  mailTemplateId,
  setMailTemplateId,
  mailTemplates,
  mailTemplateBusy,
  templateNotice,
  busy,
  mailUncertain,
}: {
  onApplyTemplate: () => void;
  mailTemplateId: string;
  setMailTemplateId: (id: string) => void;
  mailTemplates: MailTemplateOption[];
  mailTemplateBusy: boolean;
  templateNotice: string;
  busy: string;
  mailUncertain: boolean;
}) {
  return (
    <>
      {/* Applying a template replaces the draft once - the
    selection alone changes nothing (BKP015.10 pattern). */}
      <div className="mail-template-row">
        <label>
          Aus Vorlage
          <select
            value={mailTemplateId}
            onChange={(event) => setMailTemplateId(event.target.value)}
          >
            <option value="">Keine Vorlage</option>
            {mailTemplates.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="secondary-action"
          disabled={
            !mailTemplateId || busy !== '' || mailUncertain || mailTemplateBusy
          }
          onClick={onApplyTemplate}
        >
          Übernehmen
        </button>
      </div>
      {templateNotice && <p role="status">{templateNotice}</p>}
    </>
  );
}

export function MailAttachmentControls({
  main,
  documents,
  busy,
  mailUncertain,
  uploading,
  attachMenuOpen,
  setAttachMenuOpen,
  mailAttachDocument,
  setMailAttachDocument,
  mailDocs,
  setMailDocs,
  mailFiles,
  setMailFiles,
  mailLibraryFiles,
  mailSourceErrors,
  mailUploads,
  setMailUploads,
  attachFileInput,
  uploadFiles,
}: MailAttachmentControlsProps) {
  const attachableDocuments = documents.filter(
      (doc) =>
        doc.state === 'final' &&
        doc.id !== main?.id &&
        !mailDocs.some((item) => item.id === doc.id),
    ),
    attachableLibraryFiles = mailLibraryFiles.filter(
      (file) => !mailFiles.some((item) => item.libraryFileId === file.id),
    );
  const closeAttachMenu = () => {
    setAttachMenuOpen(false);
    document.querySelector<HTMLElement>('.mail-attach-toggle')?.focus();
  };
  const addAttachments = (ids: string[]) => {
    const chosenDocs = attachableDocuments.filter((doc) =>
      ids.includes('doc:' + doc.id),
    );
    const chosenFiles = attachableLibraryFiles.filter((file) =>
      ids.includes('file:' + file.id),
    );
    setMailDocs((current) => [
      ...current,
      ...chosenDocs
        .filter((doc) => !current.some((item) => item.id === doc.id))
        .map((doc) => ({
          id: doc.id,
          label: `${kindName(doc)} ${doc.number}`,
        })),
    ]);
    setMailFiles((current) => [
      ...current,
      ...chosenFiles
        .filter(
          (file) => !current.some((item) => item.libraryFileId === file.id),
        )
        .map((file) => ({
          libraryFileId: file.id,
          name: file.label,
          mediaType: file.mediaType,
          sizeBytes: file.sizeBytes,
        })),
    ]);
    closeAttachMenu();
  };
  return (
    <>
      {/* MAIL-ATTACH-02: one compact attachment field - the files as
    small chips, and one menu that adds from the computer, the event's
    documents or the library. Dropping onto the text area still works;
    every upload is named, good or bad, and each removal still asks. */}
      <div className="mail-attachments-field">
        <div className="mail-attachments-head">
          <span id="mail-attachments-label">Anhänge</span>
          <span className="mail-attach-menu">
            <button
              type="button"
              className="secondary-action mail-attach-toggle"
              aria-haspopup="true"
              disabled={busy !== '' || mailUncertain || uploading}
              {...menuToggleProps(
                'mail-attach-menu',
                attachMenuOpen,
                setAttachMenuOpen,
              )}
            >
              <PaperclipIcon />
              Anhang hinzufügen
            </button>
            {menuRendered(attachMenuOpen) && (
              <div
                className="popover-menu mail-attach-panel"
                role="group"
                aria-label="Anhang hinzufügen"
                onKeyDown={(event) => {
                  if (event.key !== 'Escape') return;
                  // Escape closes the menu only, not the mail dialog.
                  event.preventDefault();
                  event.stopPropagation();
                  closeAttachMenu();
                }}
                {...menuPanelProps(
                  'mail-attach-menu',
                  attachMenuOpen,
                  setAttachMenuOpen,
                )}
              >
                {attachMenuOpen && (
                  <>
                    <MailAttachmentPicker
                      groups={[
                        {
                          label: 'Dieses Event',
                          unavailable: mailSourceErrors[1] === true,
                          items: [
                            ...attachableDocuments.map((doc) => ({
                              id: 'doc:' + doc.id,
                              label: `${kindName(doc)} ${doc.number}`,
                              detail: pickerDate(doc.finalizedAt ?? ''),
                            })),
                            ...attachableLibraryFiles
                              .filter((file) => file.event)
                              .map(pickerFile),
                          ],
                        },
                        {
                          label: 'Bibliothek',
                          unavailable: mailSourceErrors[0] === true,
                          items: attachableLibraryFiles
                            .filter((file) => !file.event)
                            .map(pickerFile),
                        },
                      ]}
                      onAdd={addAttachments}
                      onCancel={closeAttachMenu}
                      onUpload={() => {
                        closeAttachMenu();
                        attachFileInput.current?.click();
                      }}
                    />
                  </>
                )}
              </div>
            )}
          </span>
        </div>
        <input
          ref={attachFileInput}
          className="sr-only"
          type="file"
          multiple
          tabIndex={-1}
          aria-label="Datei zum Anhängen wählen"
          disabled={busy !== '' || mailUncertain || uploading}
          onChange={(event) => {
            const files = event.target.files;
            if (files?.length) void uploadFiles(files);
            event.target.value = '';
          }}
        />
        {mailUploads.some((entry) => entry.state !== 'done') && (
          <ul aria-label="Uploadstatus" className="mail-upload-results">
            {mailUploads
              .filter((entry) => entry.state !== 'done')
              .map((entry) => (
                <li key={entry.requestId}>
                  <span role={entry.state === 'failed' ? 'alert' : 'status'}>
                    {entry.state === 'pending'
                      ? entry.file.name + ': Datei wird hochgeladen …'
                      : entry.file.name + ': ' + entry.message}
                  </span>
                  {entry.state === 'failed' && (
                    <>
                      {entry.retry && (
                        <button
                          type="button"
                          className="tertiary-action"
                          disabled={busy !== '' || mailUncertain || uploading}
                          onClick={() => void uploadFiles([], entry)}
                        >
                          Erneut versuchen
                        </button>
                      )}
                      <button
                        type="button"
                        className="tertiary-action"
                        disabled={busy !== '' || mailUncertain || uploading}
                        onClick={() => {
                          if (
                            entry.retry &&
                            !window.confirm(
                              'Upload verwerfen? Die Datei wurde möglicherweise bereits gespeichert.',
                            )
                          )
                            return;
                          setMailUploads((current) =>
                            current.filter(
                              (item) => item.requestId !== entry.requestId,
                            ),
                          );
                        }}
                      >
                        Entfernen
                      </button>
                    </>
                  )}
                </li>
              ))}
          </ul>
        )}
        {(mailFiles.length > 0 ||
          mailDocs.length > 0 ||
          (main && mailAttachDocument)) && (
          <p className="document-hint">
            {mailFiles.some(
              (file) => Number.isFinite(file.sizeBytes) && file.sizeBytes >= 0,
            )
              ? 'Bekannte Anhangsgröße: ' +
                attachmentSize(
                  mailFiles.reduce(
                    (sum, file) =>
                      sum +
                      (Number.isFinite(file.sizeBytes) && file.sizeBytes >= 0
                        ? file.sizeBytes
                        : 0),
                    0,
                  ),
                )
              : 'Anhangsgröße unbekannt'}
            {mailFiles.some(
              (file) => !Number.isFinite(file.sizeBytes) || file.sizeBytes < 0,
            ) && ' · Weitere Dateigrößen unbekannt'}
            {(mailDocs.length > 0 || (main && mailAttachDocument)) &&
              ' · PDF-Größen noch unbekannt'}
          </p>
        )}
        {(main && mailAttachDocument) || mailDocs.length || mailFiles.length ? (
          <ul
            className="mail-file-attachments"
            aria-labelledby="mail-attachments-label"
          >
            {main && mailAttachDocument && (
              <li>
                <FileIcon />
                <span title={`${kindName(main)} ${main.number}`}>
                  {kindName(main)} {main.number}
                </span>
                <TrashButton
                  label={`${kindName(main)} ${main.number} entfernen`}
                  disabled={busy !== '' || mailUncertain}
                  onConfirm={() => setMailAttachDocument(false)}
                />
              </li>
            )}
            {mailDocs.map((doc) => (
              <li key={doc.id}>
                <FileIcon />
                <span title={doc.label}>{doc.label}</span>
                <TrashButton
                  label={`${doc.label} entfernen`}
                  disabled={busy !== '' || mailUncertain}
                  onConfirm={() =>
                    setMailDocs((current) =>
                      current.filter((item) => item.id !== doc.id),
                    )
                  }
                />
              </li>
            ))}
            {mailFiles.map((file) => (
              <li key={file.libraryFileId}>
                <FileIcon />
                <span title={file.name}>{file.name}</span>
                {mailUploads.some(
                  (entry) => entry.attachmentId === file.libraryFileId,
                ) && <small>Ungeprüft</small>}
                <TrashButton
                  label={`${file.name} entfernen`}
                  disabled={busy !== '' || mailUncertain}
                  onConfirm={() => {
                    setMailFiles((current) =>
                      current.filter(
                        (item) => item.libraryFileId !== file.libraryFileId,
                      ),
                    );
                    setMailUploads((current) =>
                      current.filter(
                        (item) => item.attachmentId !== file.libraryFileId,
                      ),
                    );
                  }}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mail-attach-none">Keine Anhänge</p>
        )}
      </div>
    </>
  );
}
