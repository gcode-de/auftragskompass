import { kindName } from './event-documents-support.js';
import type { DocumentRow } from './event-documents-support.js';

// DESIGN-95 (UX-Review Nr. 47): the finalize action shared by the document
// list and the draft-editor frame. Its state stays with EventDocuments; the
// action only reads the shared guards and calls the parent's finalize.
type FinalizeActionProps = {
  entry: DocumentRow;
  busy: string;
  editorBusy: boolean;
  editorDirty: boolean;
  editorId: string;
  editingRevision: { draft: DocumentRow; sourceNumber: string } | null;
  finalize: (id: string, version: number) => Promise<void>;
};

export function FinalizeAction({
  entry,
  busy,
  editorBusy,
  editorDirty,
  editorId,
  editingRevision,
  finalize,
}: FinalizeActionProps) {
  const revising = editingRevision?.draft.id === entry.id;
  return (
    <button
      type="button"
      className="secondary-action"
      disabled={
        busy !== '' ||
        editorBusy ||
        editorDirty ||
        (entry.id === editorId && entry.hasPricedLines === false)
      }
      aria-label={
        revising
          ? 'Überarbeitung finalisieren'
          : kindName(entry) +
            ' ' +
            (entry.number ?? 'Entwurf') +
            ' finalisieren'
      }
      onClick={() => void finalize(entry.id, entry.version)}
    >
      {revising ? 'Überarbeitung finalisieren' : 'Finalisieren'}
    </button>
  );
}
