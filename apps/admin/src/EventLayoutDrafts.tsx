import { useEffect, useId, useState } from 'react';
import { readFileBase64 } from './LibraryFiles.js';

// PORTAL-11: the business uploads a draft, the customer approves it in the
// portal or writes what should change. The newest draft stands on top; older
// versions keep their answers below.
export type LayoutDraft = {
  id: string;
  version: number;
  fileName: string;
  width: number;
  height: number;
  note: string;
  createdAt: string;
  decision: 'approved' | 'changes' | null;
  decisionText: string;
  decidedBy: string | null;
  decidedAt: string | null;
  inPortal: boolean;
  deviceCheckedAt: string | null;
};
type Action = 'approve' | 'withdraw' | 'check' | 'uncheck';
const maxFileBytes = 15 * 1024 * 1024;
const uploadErrors: Record<string, string> = {
  portal_unavailable:
    'Das Kundenportal ist nicht eingerichtet: Die Adresse des öffentlichen Gateways fehlt.',
  file_unreadable: 'Das Bild lässt sich nicht lesen. Bitte ein PNG oder JPG.',
  file_too_large: 'Die Datei ist größer als 15 MB.',
};

export function EventLayoutDrafts({
  eventId,
  csrfToken,
  timeZone,
}: {
  eventId: string;
  csrfToken: string;
  timeZone: string;
}) {
  const id = useId(),
    base = '/api/v1/events/' + eventId + '/print-layout-drafts';
  const [drafts, setDrafts] = useState<LayoutDraft[] | null>(null),
    [file, setFile] = useState<File | null>(null),
    [note, setNote] = useState(''),
    [notify, setNotify] = useState(true),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  useEffect(() => {
    let current = true;
    void fetch('/api/v1/events/' + eventId + '/print-layout-drafts')
      .then(async (response) => {
        if (!response.ok) throw new Error('load');
        const result = (await response.json()) as LayoutDraft[];
        if (current && Array.isArray(result)) setDrafts(result);
      })
      .catch(() => current && setMessage('Entwürfe nicht geladen.'));
    return () => {
      current = false;
    };
  }, [eventId]);
  const when = (value: string) =>
    new Intl.DateTimeFormat('de-DE', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    }).format(new Date(value));
  async function send(
    method: 'POST' | 'PUT',
    path: string,
    body: unknown,
    done: string,
  ) {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(base + path, {
        method,
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const answer = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setMessage(
          uploadErrors[answer?.error ?? ''] ??
            'Nicht gespeichert. Bitte erneut versuchen.',
        );
        return false;
      }
      setDrafts((await response.json()) as LayoutDraft[]);
      setMessage(done);
      return true;
    } catch {
      setMessage('Nicht gespeichert. Bitte erneut versuchen.');
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function upload() {
    if (!file) return;
    if (file.size > maxFileBytes) {
      setMessage(uploadErrors.file_too_large!);
      return;
    }
    const sent = await send(
      'POST',
      '',
      {
        fileName: file.name,
        contentBase64: await readFileBase64(file),
        note,
        notify,
      },
      notify
        ? 'Entwurf ist im Kundenportal. Die Mail an den Kunden steht im Postausgang.'
        : 'Entwurf ist im Kundenportal.',
    );
    if (sent) {
      setFile(null);
      setNote('');
    }
  }
  const act = (draft: LayoutDraft, action: Action, done: string) =>
    void send('PUT', '/' + draft.id, { action }, done);
  const state = (draft: LayoutDraft) =>
    draft.decision === 'approved'
      ? `Freigegeben von ${draft.decidedBy} am ${when(draft.decidedAt!)}${draft.inPortal ? ' im Kundenportal' : ', von Hand eingetragen'}`
      : draft.decision === 'changes'
        ? `Änderungswunsch vom ${when(draft.decidedAt!)}`
        : 'Wartet auf die Freigabe des Kunden';
  const entry = (draft: LayoutDraft, newest: boolean) => (
    <article
      key={draft.id}
      className="layout-draft"
      aria-label={'Entwurf ' + draft.version}
    >
      <a href={base + '/' + draft.id + '/file'} download={draft.fileName}>
        <img
          src={base + '/' + draft.id + '/preview'}
          alt={'Entwurf ' + draft.version + ': ' + draft.fileName}
          width={draft.width}
          height={draft.height}
          loading="lazy"
        />
      </a>
      <p>
        <strong>Entwurf {draft.version}</strong> · {when(draft.createdAt)}
      </p>
      {draft.note && <p className="portal-note">{draft.note}</p>}
      <p data-decision={draft.decision ?? 'open'}>{state(draft)}</p>
      {draft.decision === 'changes' && (
        <blockquote>{draft.decisionText}</blockquote>
      )}
      {newest && (
        <p className="print-layout-file-actions">
          {draft.decision !== 'approved' && (
            <button
              type="button"
              className="tertiary-action"
              disabled={busy}
              onClick={() => act(draft, 'approve', 'Freigabe eingetragen.')}
            >
              Freigabe von Hand eintragen
            </button>
          )}
          {draft.decision === 'approved' && (
            <button
              type="button"
              className="tertiary-action"
              disabled={busy}
              onClick={() =>
                draft.deviceCheckedAt
                  ? act(draft, 'uncheck', 'Gerätestand zurückgenommen.')
                  : act(draft, 'check', 'Als aufgespielt eingetragen.')
              }
            >
              {draft.deviceCheckedAt
                ? 'Gerätestand zurücknehmen'
                : 'Ist auf dem Gerät'}
            </button>
          )}
          {!draft.decision && (
            <button
              type="button"
              className="tertiary-action"
              disabled={busy}
              onClick={() => act(draft, 'withdraw', 'Entwurf zurückgezogen.')}
            >
              Zurückziehen
            </button>
          )}
        </p>
      )}
      {draft.deviceCheckedAt && (
        <p>Auf dem Gerät seit {when(draft.deviceCheckedAt)}</p>
      )}
    </article>
  );
  if (!drafts && !message) return null;
  return (
    <section className="layout-drafts" aria-labelledby={id + 'heading'}>
      <h5 id={id + 'heading'}>Entwürfe für den Kunden</h5>
      {drafts?.[0] && entry(drafts[0], true)}
      {drafts && drafts.length > 1 && (
        <details className="print-layout-history">
          <summary>Frühere Entwürfe ({drafts.length - 1})</summary>
          {drafts.slice(1).map((draft) => entry(draft, false))}
        </details>
      )}
      {drafts && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void upload();
          }}
        >
          <fieldset disabled={busy}>
            <label>
              {drafts.length ? 'Neuer Entwurf' : 'Entwurf hochladen'} (PNG oder
              JPG)
              <input
                key={drafts[0]?.id ?? 'first'}
                type="file"
                accept="image/png,image/jpeg"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </label>
            {file && (
              <>
                <label>
                  Hinweis für den Kunden (optional)
                  <textarea
                    maxLength={1000}
                    rows={2}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </label>
                <label className="layout-draft-notify">
                  <input
                    type="checkbox"
                    checked={notify}
                    onChange={(event) => setNotify(event.currentTarget.checked)}
                  />
                  Kunden per E-Mail Bescheid geben
                </label>
                <button className="secondary-action">
                  Zur Freigabe schicken
                </button>
              </>
            )}
          </fieldset>
        </form>
      )}
      <p role="status" className="print-layout-message">
        {message}
      </p>
    </section>
  );
}
