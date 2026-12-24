import { Fragment, useId } from 'react';

// DESIGN-103: a long address or file name breaks at its own joints, never in
// the middle of a word.
function breakable(text: string) {
  return (text.match(/[^@._-]*[@._-]|[^@._-]+/g) ?? []).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}

export function MailSendSummary({
  to,
  copies = [],
  time = 'Sofort',
  files = [],
  missing = [],
  stale = false,
  onLocate,
}: {
  to: string;
  copies?: string[];
  time?: string;
  files?: string[];
  missing?: string[];
  stale?: boolean;
  onLocate?: (name: string) => void;
}) {
  const id = useId();
  return (
    <section className="mail-send-summary" aria-labelledby={id}>
      <strong id={id}>Versandübersicht</strong>
      <dl>
        <div>
          <dt>Empfänger</dt>
          <dd>{breakable(to.trim() || 'Noch offen')}</dd>
        </div>
        {copies.length > 0 && (
          <div>
            <dt>Kopien</dt>
            <dd>{breakable(copies.join(', '))}</dd>
          </div>
        )}
        <div>
          <dt>Zeit</dt>
          <dd>{time}</dd>
        </div>
        {files.length > 0 && (
          <div>
            <dt>Dateien</dt>
            <dd>{breakable(files.join(', '))}</dd>
          </div>
        )}
      </dl>
      {stale && <p role="status">Vorschau veraltet</p>}
      {missing.length > 0 && (
        <div>
          <p>Platzhalter prüfen</p>
          {missing.map((name) => (
            <button
              key={name}
              type="button"
              className="secondary-action"
              onClick={(event) => {
                if (onLocate) onLocate(name);
                else {
                  const form = event.currentTarget.closest('form');
                  locateMailPlaceholder(
                    name,
                    form?.querySelector('[data-mail-subject]') ?? null,
                    form,
                  );
                }
              }}
            >
              {'{{' + name + '}} bearbeiten'}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

// Select the actual occurrence in the subject or the editable message.
export function locateMailPlaceholder(
  name: string,
  subject: HTMLInputElement | null,
  body: HTMLElement | null,
) {
  const token = '{{' + name + '}}';
  const index = subject?.value.indexOf(token) ?? -1;
  if (subject && index >= 0) {
    subject.focus();
    subject.setSelectionRange(index, index + token.length);
    return;
  }
  const editor = body?.querySelector<HTMLElement>('[contenteditable="true"]');
  if (!editor) return;
  editor.focus();
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) nodes.push(node as Text);
  const indexInText = nodes
    .map((item) => item.data)
    .join('')
    .indexOf(token);
  if (indexInText < 0) return;
  let offset = 0;
  let first: Text | undefined;
  let firstOffset = 0;
  for (const item of nodes) {
    const end = offset + item.length;
    if (!first && indexInText < end) {
      first = item;
      firstOffset = indexInText - offset;
    }
    if (first && indexInText + token.length <= end) {
      const range = document.createRange();
      range.setStart(first, firstOffset);
      range.setEnd(item, indexInText + token.length - offset);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return;
    }
    offset = end;
  }
}

export function mailPlaceholderNames(subject: string, html: string): string[] {
  return [
    ...new Set(
      Array.from(
        (subject + ' ' + html).matchAll(/\{\{([^{}]*)\}\}/g),
        (match) => match[1]!,
      ),
    ),
  ];
}
