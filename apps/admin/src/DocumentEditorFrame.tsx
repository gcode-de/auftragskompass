import type { ReactNode, RefObject } from 'react';
import { OfferDraftEditor } from './OfferDraftEditor.js';
import { StatusLine } from './StatusLine.js';
import { FinalizeAction } from './DocumentFinalizeAction.js';
import { revisionOrigin } from './DocumentListRows.js';
import type { DocumentRow } from './event-documents-support.js';

// DESIGN-95 (UX-Review Nr. 47): the Entwurfseditor-Rahmen - shown while a
// draft is being edited. The editor state stays with EventDocuments; the
// frame only renders it and wires the editor's callbacks to the parent.
type DocumentEditorFrameProps = {
  editorEntry: DocumentRow;
  editingRevision: { draft: DocumentRow; sourceNumber: string } | null;
  finalizing: boolean;
  message: string;
  reloadWarning: boolean;
  reloadNotice: ReactNode;
  contactId: string | null;
  contactName?: string | null | undefined;
  csrfToken: string;
  busy: string;
  editorBusy: boolean;
  editorDirty: boolean;
  editorId: string;
  editorWorkspace: RefObject<HTMLDivElement | null>;
  finalize: (id: string, version: number) => Promise<void>;
  setEditorDirty: (dirty: boolean) => void;
  setEditorId: (id: string) => void;
  setEditorBusy: (busy: boolean) => void;
  setSameNumberRevision: (
    revision: { draft: DocumentRow; sourceNumber: string } | null,
  ) => void;
  setDocuments: (update: (current: DocumentRow[]) => DocumentRow[]) => void;
  onEditorProtectedChange?: ((protectedEditor: boolean) => void) | undefined;
};

export function DocumentEditorFrame({
  editorEntry,
  editingRevision,
  finalizing,
  message,
  reloadWarning,
  reloadNotice,
  contactId,
  contactName,
  csrfToken,
  busy,
  editorBusy,
  editorDirty,
  editorId,
  editorWorkspace,
  finalize,
  setEditorDirty,
  setEditorId,
  setEditorBusy,
  setSameNumberRevision,
  setDocuments,
  onEditorProtectedChange,
}: DocumentEditorFrameProps) {
  return (
    <div className="event-document-editor" ref={editorWorkspace}>
      {message && <StatusLine message={message} />}
      {reloadWarning && <div className="reload-warning">{reloadNotice}</div>}
      {revisionOrigin(editorEntry)}
      <OfferDraftEditor
        documentId={editorEntry.id}
        {...(contactId
          ? { eventContact: { id: contactId, name: contactName ?? null } }
          : {})}
        csrfToken={csrfToken}
        kind={editorEntry.kind}
        finalizing={finalizing}
        onClose={() => {
          setEditorDirty(false);
          setEditorId('');
          setSameNumberRevision(null);
        }}
        onDirtyChange={setEditorDirty}
        onBusyChange={setEditorBusy}
        onProtectedChange={onEditorProtectedChange}
        onSavedMetadata={(metadata) => {
          if (editingRevision) {
            setSameNumberRevision({
              ...editingRevision,
              draft: { ...editingRevision.draft, ...metadata },
            });
            return;
          }
          setDocuments((current) =>
            current.map((row) =>
              row.id === editorEntry.id ? { ...row, ...metadata } : row,
            ),
          );
        }}
      />
      <div className="document-actions">
        <FinalizeAction
          entry={editorEntry}
          busy={busy}
          editorBusy={editorBusy}
          editorDirty={editorDirty}
          editorId={editorId}
          editingRevision={editingRevision}
          finalize={finalize}
        />
      </div>
    </div>
  );
}
