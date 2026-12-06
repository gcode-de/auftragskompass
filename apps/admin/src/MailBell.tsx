import { useEffect, useId, useRef, useState } from 'react';
import { useAutoRefresh } from './auto-refresh.js';

// IMAP-04: the bell in the toolbar - how many incoming mails are still open
// ("unerledigt") and the newest of them, each leading to its event or the
// mailbox. It refreshes on load, on navigation, on return to the app and when
// the mailbox changes a mail; it never polls.
type OpenMail = {
  id: string;
  subject: string;
  from: string;
  createdAt: string;
  eventId: string | null;
};
export const mailChangedEvent = 'ak-mail-changed';

function when(value: string) {
  return new Date(value).toLocaleString('de-DE', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function MailBell() {
  const menuId = useId();
  const [open, setOpen] = useState<{ count: number; items: OpenMail[] } | null>(
    null,
  );
  const sequence = useRef(0);
  const menu = useRef<HTMLDivElement>(null);
  async function load() {
    const current = ++sequence.current;
    try {
      const response = await fetch('/api/v1/mail/open-inbound');
      const body = response.ok
        ? ((await response.json()) as { count: number; items: OpenMail[] })
        : null;
      if (current !== sequence.current) return;
      setOpen(
        body && Number.isInteger(body.count) && Array.isArray(body.items)
          ? body
          : null,
      );
    } catch {
      // The bell is a hint; without an answer it simply shows nothing new.
    }
  }
  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener('hashchange', refresh);
    window.addEventListener(mailChangedEvent, refresh);
    return () => {
      window.removeEventListener('hashchange', refresh);
      window.removeEventListener(mailChangedEvent, refresh);
    };
  }, []);
  useAutoRefresh(() => void load());

  const count = open?.count ?? 0;
  const label =
    count === 0
      ? 'Keine unerledigten Mails'
      : count === 1
        ? '1 unerledigte Mail'
        : `${count} unerledigte Mails`;
  const close = () => menu.current?.hidePopover?.();
  return (
    <span className="mail-bell">
      <button
        type="button"
        className="icon-action tier-quiet-icon mail-bell-toggle"
        popoverTarget={menuId}
        aria-label={label}
        title={label}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        </svg>
        {count > 0 && (
          <span className="mail-bell-count" aria-hidden="true">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      <div
        id={menuId}
        ref={menu}
        popover="auto"
        className="popover-menu mail-bell-menu"
      >
        <p className="mail-bell-heading">{label}</p>
        {open?.items.map((item) => (
          <a
            key={item.id}
            href={item.eventId ? '#event-' + item.eventId : '#postfach'}
            onClick={close}
          >
            <strong>{item.subject || '(ohne Betreff)'}</strong>
            <span>
              {item.from} · {when(item.createdAt)}
            </span>
          </a>
        ))}
        <a className="mail-bell-all" href="#postfach" onClick={close}>
          Zum Postfach
        </a>
      </div>
    </span>
  );
}
