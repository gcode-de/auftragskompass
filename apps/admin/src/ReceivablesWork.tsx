import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { type FileRow, exactMinorUnits, validRows } from './FilesPanel.js';
import { eventTargetHref, navigateWorkspace } from './url-state.js';
import { readPendingPayment } from './payment-pending.js';

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isOpenClaim(row: FileRow) {
  return (
    (row.kind === 'invoice' || row.kind === 'deposit_invoice') &&
    row.state === 'final' &&
    (row.paymentState === 'none' || row.paymentState === 'partial') &&
    row.openMinor !== null &&
    row.openMinor > 0
  );
}

type Message = {
  eventId: string | null;
  direction: 'in' | 'out';
  sendState: string;
  subject: string;
  createdAt: string;
  sentAt: string | null;
  scheduledFor?: string | null;
};

function stamp(value: string | null | undefined, timeZone: string) {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time)
    ? new Date(time).toLocaleString('de-DE', {
        timeZone,
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : null;
}

function validMessage(value: unknown): value is Message {
  if (!value || typeof value !== 'object') return false;
  const m = value as Partial<Message>;
  return (
    (m.eventId === null || typeof m.eventId === 'string') &&
    (m.direction === 'in' || m.direction === 'out') &&
    typeof m.sendState === 'string' &&
    typeof m.subject === 'string' &&
    typeof m.createdAt === 'string' &&
    (m.sentAt === null || typeof m.sentAt === 'string') &&
    (m.scheduledFor == null || typeof m.scheduledFor === 'string')
  );
}

export function actionHref(
  search: string,
  eventId: string,
  documentId: string,
  action: string,
  fromWork = true,
) {
  const url = new URL(
    eventTargetHref(search, eventId, documentId),
    window.location.origin,
  );
  if (action) url.searchParams.set('workAction', action);
  if (fromWork) url.searchParams.set('workReturn', '1');
  return url.pathname + url.search + url.hash;
}

function WorkLink({
  href,
  className,
  children,
}: {
  href: string;
  className: string;
  children: ReactNode;
}) {
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    navigateWorkspace(href);
  }
  return (
    <a className={className} href={href} onClick={follow}>
      {children}
    </a>
  );
}

export function ReceivablesWork({
  initialRows,
  active = true,
  csrfToken,
  search,
  listUrl,
  onClose,
}: {
  initialRows: FileRow[];
  active?: boolean;
  csrfToken: string;
  search: string;
  listUrl: string;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [mailFailed, setMailFailed] = useState(false);
  const [pending, setPending] = useState<
    'loading' | 'clear' | 'other' | 'current' | 'failed'
  >('loading');
  const [retry, setRetry] = useState(0);
  const [timeZone, setTimeZone] = useState('UTC');
  const wasActive = useRef(active);
  const [updated, setUpdated] = useState<FileRow[] | null>(null);
  const [refreshState, setRefreshState] = useState<
    'idle' | 'loading' | 'failed'
  >('idle');
  const row =
    updated?.find((r) => r.id === initialRows[index]!.id) ??
    initialRows[index]!;
  const missing = updated !== null && !updated.some((r) => r.id === row.id);
  const eventId = row.eventId && uuid.test(row.eventId) ? row.eventId : null;

  useEffect(() => {
    let alive = true;
    let request = 0;
    async function refresh() {
      const current = ++request;
      setRefreshState('loading');
      try {
        const response = await fetch(listUrl);
        const data = response.ok ? validRows(await response.json()) : null;
        if (!data) throw Error('list');
        if (alive && current === request) {
          setUpdated(data);
          setRefreshState('idle');
          setRetry((n) => n + 1);
        }
      } catch {
        if (alive && current === request) setRefreshState('failed');
      }
    }
    if (active && !wasActive.current) void refresh();
    wasActive.current = active;
    if (active) window.addEventListener('focus', refresh);
    return () => {
      alive = false;
      window.removeEventListener('focus', refresh);
    };
  }, [listUrl, active]);

  useEffect(() => {
    let cancelled = false;
    setMessages(null);
    setTimeZone('UTC');
    setMailFailed(false);
    setPending('loading');
    if (!eventId) {
      setPending('failed');
      return;
    }
    void fetch('/api/v1/events/' + eventId)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { event?: { timeZone?: string } } | null) => {
        const zone = data?.event?.timeZone;
        if (!zone || cancelled) return;
        try {
          new Intl.DateTimeFormat('de-DE', { timeZone: zone });
          setTimeZone(zone);
        } catch {
          /* UTC remains visible as the fallback. */
        }
      })
      .catch(() => {});
    void (async () => {
      try {
        const all: Message[] = [];
        for (let offset = 0; ; offset += 100) {
          const response = await fetch(
            '/api/v1/mail/messages?eventId=' + eventId + '&offset=' + offset,
          );
          if (!response.ok) throw Error('mail');
          const data: unknown = await response.json();
          if (!Array.isArray(data) || !data.every(validMessage))
            throw Error('mail');
          all.push(...data.filter((m) => m.eventId === eventId));
          if (data.length < 100) break;
          if (cancelled || offset >= 100000) throw Error('mail');
        }
        if (!cancelled) setMessages(all);
      } catch {
        if (!cancelled) setMailFailed(true);
      }
    })();
    void readPendingPayment('ak:pending-payment:' + eventId, csrfToken)
      .then((value) => {
        if (!cancelled)
          setPending(
            value
              ? value.documentId === row.id
                ? 'current'
                : 'other'
              : 'clear',
          );
      })
      .catch(() => {
        if (!cancelled) setPending('failed');
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, row.id, csrfToken, retry]);

  const last = messages
    ?.filter(
      (m) => m.direction === 'in' || (m.sendState === 'sent' && m.sentAt),
    )
    .map((m) => ({
      message: m,
      time: Date.parse(m.direction === 'in' ? m.createdAt : m.sentAt!),
    }))
    .filter((m) => Number.isFinite(m.time))
    .sort((a, b) => b.time - a.time)[0]?.message;
  const planned = messages?.filter(
    (m) =>
      m.direction === 'out' &&
      (m.sendState === 'scheduled' || m.sendState === 'sending'),
  );
  const uncertain = messages?.some(
    (m) => m.direction === 'out' && m.sendState === 'uncertain',
  );

  return (
    <section className="receivables-work" aria-label="Forderung bearbeiten">
      <div className="receivables-work-head">
        <button type="button" className="tertiary-action" onClick={onClose}>
          Zur Dokumentliste
        </button>
        <span aria-live="polite">
          Forderung {index + 1} von {initialRows.length}
        </span>
      </div>
      <h2>{row.number ?? 'Rechnung ohne Nummer'}</h2>
      <p>{row.contactName ?? row.eventName ?? 'Ohne Bezeichnung'}</p>
      <dl>
        {!missing && refreshState === 'idle' && (
          <>
            <div>
              <dt>Offen</dt>
              <dd>{exactMinorUnits(row.openMinor!)} €</dd>
            </div>
            <div>
              <dt>Fälligkeit</dt>
              <dd>
                {row.dueDate
                  ? row.dueDate.split('-').reverse().join('.')
                  : 'Keine Frist'}
                {row.overdue ? ' · Überfällig' : ''}
              </dd>
            </div>
          </>
        )}
        <div>
          <dt>Letzte Nachricht im Event ({timeZone})</dt>
          <dd>
            {mailFailed
              ? 'Nachrichten konnten nicht geladen werden.'
              : !messages
                ? 'Wird geladen …'
                : last
                  ? (last.subject || 'Ohne Betreff') +
                    ' · ' +
                    (stamp(
                      last.direction === 'in' ? last.createdAt : last.sentAt,
                      timeZone,
                    ) ?? 'Zeit unbekannt')
                  : 'Keine nachgewiesene Nachricht'}
          </dd>
        </div>
        <div>
          <dt>Geplante Nachrichten im Event</dt>
          <dd>
            {!messages ? (
              'Stand nicht verfügbar'
            ) : planned?.length ? (
              <ul>
                {planned.map((m, i) => (
                  <li key={i}>
                    {m.subject || 'Ohne Betreff'} ·{' '}
                    {stamp(m.scheduledFor, timeZone) ??
                      'Versand läuft oder wartet'}
                  </li>
                ))}
              </ul>
            ) : (
              'Keine'
            )}
          </dd>
        </div>
      </dl>
      {uncertain && (
        <p role="alert">
          Mailzustellung unklar. Vor einem weiteren Versand im Postfach prüfen.
        </p>
      )}
      {pending === 'current' && (
        <p role="alert">Zahlung ungeklärt. Zahlungsstand im Event prüfen.</p>
      )}
      {pending === 'other' && (
        <p role="alert">
          Eine andere Zahlung im Event ist ungeklärt. Zuerst diese prüfen.
        </p>
      )}
      {pending === 'failed' && (
        <p role="alert">
          Zahlungsprüfung nicht verfügbar. Event und Zahlungsstand prüfen.
        </p>
      )}
      {refreshState === 'failed' && (
        <p role="alert">
          Rechnungsstand konnte nicht aktualisiert werden. Bitte zur Liste
          zurückkehren und erneut laden.
        </p>
      )}
      {missing && (
        <p role="status">
          Die Rechnung ist im aktuellen Listenausschnitt nicht mehr enthalten.
          Stand im Event prüfen.
        </p>
      )}
      {(mailFailed || pending === 'failed') && (
        <button
          type="button"
          className="tertiary-action"
          onClick={() => setRetry((n) => n + 1)}
        >
          Stand erneut laden
        </button>
      )}
      {eventId ? (
        <div className="receivables-work-actions">
          {!missing &&
            refreshState === 'idle' &&
            (pending === 'clear' || pending === 'current') && (
              <WorkLink
                className="primary-action"
                href={actionHref(search, eventId, row.id, 'payment')}
              >
                {pending === 'current' ? 'Zahlung prüfen' : 'Zahlung erfassen'}
              </WorkLink>
            )}
          {!missing && refreshState === 'idle' && pending === 'clear' && (
            <WorkLink
              className="secondary-action"
              href={actionHref(search, eventId, row.id, 'correction')}
            >
              Korrektur vorbereiten
            </WorkLink>
          )}
          {!missing &&
            refreshState === 'idle' &&
            pending === 'clear' &&
            messages &&
            !uncertain &&
            !planned?.length &&
            row.pdfAvailable && (
              <WorkLink
                className="secondary-action"
                href={actionHref(search, eventId, row.id, 'delivery')}
              >
                Dokument per Mail bereitstellen
              </WorkLink>
            )}
          <WorkLink
            className="tertiary-action"
            href={actionHref(search, eventId, row.id, '')}
          >
            Rechnung im Event öffnen
          </WorkLink>
        </div>
      ) : (
        <p className="muted">Kein gültiges Event zugeordnet.</p>
      )}
      <div className="receivables-work-nav">
        <button
          type="button"
          className="secondary-action"
          disabled={index === 0}
          onClick={() => setIndex((i) => i - 1)}
        >
          Vorherige Forderung
        </button>
        <button
          type="button"
          className="secondary-action"
          disabled={index === initialRows.length - 1}
          onClick={() => setIndex((i) => i + 1)}
        >
          Nächste Forderung
        </button>
      </div>
    </section>
  );
}
