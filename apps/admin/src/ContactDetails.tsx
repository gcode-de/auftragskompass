import { useStatusNames } from './status-names.js';
import { Fragment, useEffect, useRef, useState } from 'react';
import { addressLines, mailtoHref, telHref } from './contact-links.js';
import { useCopiesPhone } from './phone-tap.js';
import { emptyEventFilters, updateUrlSearch } from './url-state.js';
import { ContactInlineEditor } from './ContactInlineEditor.js';
import type { Contact } from './ContactDialog.js';
import { ContactIcon, contactInitials } from './ContactMark.js';
import { localDay } from './Tasks.js';

/** The stored contact as the list delivers it (`GET /api/v1/contacts`). */
export type ContactRecord = {
  id: string;
  kind: string;
  name: string;
  firstName: string;
  /** SAL-01; an older answer may lack them. */
  salutation?: string;
  addressForm?: string;
  greeting?: string;
  contactPerson: string;
  street: string;
  postalCode: string;
  city: string;
  country: string;
  addressAttribution?: string | null;
  email: string;
  phone: string;
  mobile: string;
  state: string;
};

type LinkedEvent = {
  id: string;
  name: string;
  eventDate: string | null;
  status: string;
  stateId?: string | null;
};

const kinds: Record<string, string> = {
  company: 'Firma',
  private: 'Privatperson',
};
function dateText(value: string): string {
  const [year, month, day] = value.split('-');
  return day && month && year ? [day, month, year].join('.') : value;
}

/** BKP011.1: the reading contact file. It lives inside its list row, shows the
 * stored values without a second dialog and fetches only the related events.
 * Notes, files and mail folders are deliberately absent (BKP020/BKP022). */
export function ContactDetails({
  contact,
  onEdit,
  onRemove,
  onClose,
  csrfToken,
  onConfirmed,
  editorEpoch,
  inlineVisible,
  onDirtyChange,
}: {
  contact: Contact;
  onEdit: () => void;
  onRemove?: ((trigger: HTMLElement) => void) | undefined;
  onClose: () => void;
  csrfToken: string;
  onConfirmed: (row: Contact) => void;
  editorEpoch: number;
  inlineVisible: boolean;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const callLabel = useCopiesPhone() ? 'Nummer kopieren' : 'Anrufen';
  const statusName = useStatusNames();
  const heading = useRef<HTMLHeadingElement>(null);
  const [events, setEvents] = useState<LinkedEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Opening the record moves the focus off the now hidden name link; closing
  // hands it back. The list itself stays mounted, so search text, scroll
  // position and the anchor contract survive.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [contact.id]);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    void (async () => {
      try {
        const response = await fetch(
          '/api/v1/contacts/' + contact.id + '/events',
        );
        if (!response.ok) throw Error('load');
        const rows = (await response.json()) as LinkedEvent[];
        if (!cancelled) setEvents(rows);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    // A stale answer for a previously opened contact can never fill this one.
    return () => {
      cancelled = true;
    };
  }, [contact.id, attempt]);

  const kind = kinds[contact.kind] ?? contact.kind,
    // A private contact has no meaningful contact person; an empty field never
    // shows up as an empty row.
    showPerson = contact.kind === 'company' || contact.contactPerson !== '',
    email = mailtoHref(contact.email),
    address = addressLines(contact);
  const phones: [string, string][] = [];
  if (contact.phone.trim()) phones.push(['Telefon', contact.phone]);
  if (contact.mobile.trim()) phones.push(['Mobil', contact.mobile]);
  // DESIGN-108: what is still ahead leads; the past follows newest first.
  const today = localDay(new Date()),
    byDate = (a: LinkedEvent, b: LinkedEvent) =>
      a.eventDate!.localeCompare(b.eventDate!),
    dated = events.filter((event) => event.eventDate),
    eventGroups = [
      [
        'Kommend',
        dated.filter((event) => event.eventDate! >= today).sort(byDate),
      ],
      [
        'Vergangen',
        dated
          .filter((event) => event.eventDate! < today)
          .sort(byDate)
          .reverse(),
      ],
      ['Ohne Datum', events.filter((event) => !event.eventDate)],
    ] as const;
  const facts = (
    <>
      <dl>
        {/* MAIL-EDITOR-01a: the stored first name only; an empty one is an
        omitted optional row, never a name guessed from the full name. */}
        {!!contact.firstName && (
          <Fragment>
            <dt>Vorname</dt>
            <dd>{contact.firstName}</dd>
          </Fragment>
        )}
        {showPerson && (
          <Fragment>
            <dt>Ansprechpartner</dt>
            <dd>{contact.contactPerson || 'Nicht angegeben'}</dd>
          </Fragment>
        )}
        <dt>E-Mail</dt>
        <dd>
          {email ? <a href={email}>{contact.email}</a> : 'Nicht angegeben'}
        </dd>
        {phones.length ? (
          phones.map(([label, value]) => (
            <Fragment key={label}>
              <dt>{label}</dt>
              <dd>
                <a href={telHref(value)}>{value}</a>
              </dd>
            </Fragment>
          ))
        ) : (
          <Fragment>
            <dt>Telefon</dt>
            <dd>Nicht angegeben</dd>
          </Fragment>
        )}
      </dl>
      <section className="contact-record-address" aria-label="Anschrift">
        <h3>Anschrift</h3>
        {address.length ? (
          <address>
            {address.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </address>
        ) : (
          <p>Keine Anschrift hinterlegt.</p>
        )}
        {contact.addressAttribution && (
          <small>{contact.addressAttribution}</small>
        )}
      </section>
    </>
  );
  return (
    <section
      className="contact-record"
      aria-label="Kontakt-Details"
      aria-busy={loading}
    >
      {/* UI-BKP-13: like Bookitup the record opens with its breadcrumb back
          to the list; it is the record's close action. */}
      <nav className="contact-record-crumbs" aria-label="Brotkrume">
        <button
          type="button"
          className="tertiary-action"
          data-back="record"
          aria-label="Kontakte – Kontakt-Details schließen"
          onClick={onClose}
        >
          Kontakte
        </button>
        <span aria-hidden="true">/</span>
        <span className="contact-record-crumb-current">{contact.name}</span>
      </nav>
      <div className="contact-record-card">
        <header className="contact-record-head" data-state={contact.state}>
          <span
            className="contact-avatar"
            data-kind={contact.kind}
            aria-hidden="true"
          >
            {contactInitials(contact)}
          </span>
          <p className="contact-record-kind">
            <span>{kind}</span>
            {contact.state === 'archived' && (
              <span className="contact-record-state">Archiviert</span>
            )}
          </p>
          {/* BKP011.1c: the record is a second-level heading like the event
        record (EventDetails.tsx), because the contacts route carries only the
        page h1. The sections below follow one level up, so the outline never
        skips a level on either route. */}
          <h2 ref={heading} tabIndex={-1}>
            {contact.name}
          </h2>
          <div className="contact-record-reach">
            {phones.length > 0 && (
              <a
                className="secondary-action"
                href={telHref(phones.at(-1)![1])}
                aria-label={callLabel + ': ' + phones.at(-1)![1]}
              >
                <ContactIcon kind="phone" />
                {callLabel}
              </a>
            )}
            {email && (
              <a
                className="secondary-action"
                href={email}
                aria-label={'Mail schreiben: ' + contact.email}
              >
                <ContactIcon kind="mail" />
                Mail schreiben
              </a>
            )}
          </div>
        </header>
      </div>
      <div className="contact-record-columns">
        <section className="contact-record-events" aria-label="Events">
          <h3>Events</h3>
          {loading && <p>Zugeordnete Events werden geladen …</p>}
          {!loading && failed && (
            <div className="reload-warning">
              <p role="alert">
                Zugeordnete Events konnten nicht geladen werden.
              </p>
              <button
                type="button"
                className="tertiary-action"
                onClick={() => setAttempt((value) => value + 1)}
              >
                Zugeordnete Events erneut laden
              </button>
            </div>
          )}
          {!loading && !failed && !events.length && (
            <p className="muted">Keine zugeordneten Events.</p>
          )}
          {!failed &&
            eventGroups.map(
              ([label, members]) =>
                members.length > 0 && (
                  <section key={label} aria-label={label}>
                    <h4>{label}</h4>
                    <ul className="contact-event-list">
                      {members.map((event) => (
                        <li key={event.id}>
                          {event.eventDate && (
                            <span className="contact-event-date">
                              {dateText(event.eventDate)}
                            </span>
                          )}
                          <a
                            href={'#event-' + event.id}
                            onClick={() => updateUrlSearch(emptyEventFilters)}
                          >
                            {event.name}
                          </a>
                          <span
                            className="contact-event-status"
                            data-status={event.status}
                          >
                            {statusName(event.status, event.stateId)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ),
            )}
        </section>
        {inlineVisible ? (
          <ContactInlineEditor
            key={contact.id + ':' + editorEpoch}
            contact={contact}
            csrfToken={csrfToken}
            onConfirmed={onConfirmed}
            onDirtyChange={onDirtyChange}
            onDialog={onEdit}
          >
            {facts}
          </ContactInlineEditor>
        ) : (
          <section aria-label="Kontaktdaten">{facts}</section>
        )}
      </div>
      {onRemove && (
        <button
          type="button"
          className="tertiary-action danger-link"
          onClick={(event) => onRemove(event.currentTarget)}
        >
          Kontakt löschen
        </button>
      )}
    </section>
  );
}
