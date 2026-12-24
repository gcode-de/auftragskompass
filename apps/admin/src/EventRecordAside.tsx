import {
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { addressFormSuffix } from './contact-links.js';
import {
  menuPanelProps,
  menuRendered,
  menuToggleProps,
} from './popover-menu.js';
import { ContactDialog, type Contact } from './ContactDialog.js';
import { EventLocationDialog } from './EventLocationDialog.js';
import { EventOrderFolder } from './EventOrderFolder.js';
import { EventPortal } from './EventPortal.js';
import { EventPrintLayout } from './EventPrintLayout.js';
import type { FeatureFlags } from './feature-settings.js';
import type { EventPhase } from './event-phase.js';
import type { VenueChoice } from './venue.js';
import type { Detail } from './event-record-types.js';

type EventRecordAsideProps = {
  data: Detail;
  csrfToken: string;
  wideRecord: boolean;
  eventAside: RefObject<HTMLElement | null>;
  place: string;
  phase: EventPhase;
  features: FeatureFlags;
  dispatchRevision: number;
  metaBlocked: boolean;
  loading: boolean;
  locationNotice: string;
  locationTrigger: HTMLButtonElement | null;
  setLocationTrigger: Dispatch<SetStateAction<HTMLButtonElement | null>>;
  closeLocationDialog: () => void;
  locationCreated: (location: VenueChoice) => void;
  load: (ownMutation?: boolean) => Promise<boolean>;
  setContactFieldsTarget: Dispatch<SetStateAction<HTMLDivElement | null>>;
};

// DESIGN-98: on the road calling and writing are the point, so a phone gets two
// real buttons and the plain values below them.
function ContactLinks({
  person,
  wide,
}: {
  person: Detail['contacts'][number];
  wide: boolean;
}) {
  const numbers = [person.phone, person.mobile].filter(Boolean),
    call = (number: string) => 'tel:' + number.replace(/[^+0-9]/g, ''),
    mail = 'mailto:' + encodeURIComponent(person.email);
  if (wide)
    return (
      <>
        {numbers.map((number, index) => (
          <a key={index} href={call(number)}>
            {number}
          </a>
        ))}
        {person.email && <a href={mail}>{person.email}</a>}
      </>
    );
  if (!numbers.length && !person.email) return null;
  return (
    <div className="event-contact-actions">
      {numbers.map((number, index) => (
        <a key={index} href={call(number)}>
          Anrufen
          <small>{number}</small>
        </a>
      ))}
      {person.email && (
        <a href={mail}>
          Mail schreiben
          <small>{person.email}</small>
        </a>
      )}
    </div>
  );
}

// DESIGN-95 (UX-Review Nr. 47): the record's Seitenleiste (aside) - the
// contact and location sections plus the folder, print layout and portal
// cards. The per-contact ⋯ menu and its edit dialog belong to this aside
// alone; the location dialog trigger stays with EventDetails because
// locationCreated there also assigns the new location to the inline editor.
export function EventRecordAside({
  data,
  csrfToken,
  wideRecord,
  eventAside,
  place,
  phase,
  features,
  dispatchRevision,
  metaBlocked,
  loading,
  locationNotice,
  locationTrigger,
  setLocationTrigger,
  closeLocationDialog,
  locationCreated,
  load,
  setContactFieldsTarget,
}: EventRecordAsideProps) {
  // CONTACT-EDIT-01: each event contact has its own ⋯ menu; "Bearbeiten" loads
  // the current contact (with its version) and edits it in the shared dialog.
  const [contactMenu, setContactMenu] = useState(''),
    [editedContact, setEditedContact] = useState<Contact | null>(null),
    [contactNotice, setContactNotice] = useState(''),
    contactTrigger = useRef<HTMLElement | null>(null);
  async function editContact(contactId: string) {
    setContactNotice('');
    try {
      const response = await fetch('/api/v1/contacts/' + contactId);
      if (!response.ok) throw Error('load');
      setEditedContact((await response.json()) as Contact);
    } catch {
      setContactNotice('Kontakt konnte nicht geladen werden.');
      contactTrigger.current?.focus();
    }
  }
  function closeContactDialog() {
    setEditedContact(null);
    contactTrigger.current?.focus();
  }
  return (
    <aside className="event-detail-aside" ref={eventAside}>
      <div className="event-aside">
        {/* DESIGN-88: after the event the folder leads, because
            its photos and the guest gallery are what counts now. */}
        {phase === 'past' && (
          <EventOrderFolder
            key={'folder:' + data.event.id}
            eventId={data.event.id}
            csrfToken={csrfToken}
          />
        )}
        <section className="event-aside-contact">
          <h4>Kontakt</h4>
          {/* A missing link is a normal open state of an option, not an
          error and not a blocking step before the event exists. */}
          {!data.contacts.some((person) => person.role === 'primary') && (
            <p>Kontakt noch offen.</p>
          )}
          <ul>
            {data.contacts.map((person) => (
              <li key={person.id}>
                {/* A single contact needs no role beside its heading. */}
                {(data.contacts.length > 1 || person.role !== 'primary') && (
                  <small>
                    {person.role === 'primary'
                      ? 'Hauptkontakt'
                      : 'Weiterer Kontakt'}
                  </small>
                )}
                {!person.removed && (
                  <span className="row-menu event-contact-menu">
                    <button
                      type="button"
                      className="icon-action tier-quiet-icon row-menu-toggle"
                      title="Weitere Aktionen"
                      aria-label={`Weitere Aktionen: ${person.name}`}
                      aria-haspopup="true"
                      disabled={Boolean(editedContact)}
                      {...menuToggleProps(
                        'event-contact-menu-' + person.id,
                        contactMenu === person.id,
                        (open) => setContactMenu(open ? person.id : ''),
                      )}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        width="18"
                        height="18"
                        fill="currentColor"
                      >
                        <circle cx="5" cy="12" r="1.7" />
                        <circle cx="12" cy="12" r="1.7" />
                        <circle cx="19" cy="12" r="1.7" />
                      </svg>
                    </button>
                    {menuRendered(contactMenu === person.id) && (
                      <span
                        className="popover-menu"
                        role="group"
                        aria-label={`Aktionen für ${person.name}`}
                        onKeyDown={(event) => {
                          if (event.key !== 'Escape') return;
                          event.preventDefault();
                          setContactMenu('');
                          event.currentTarget.parentElement
                            ?.querySelector<HTMLElement>('.row-menu-toggle')
                            ?.focus();
                        }}
                        {...menuPanelProps(
                          'event-contact-menu-' + person.id,
                          contactMenu === person.id,
                          (open) => setContactMenu(open ? person.id : ''),
                        )}
                      >
                        {contactMenu === person.id && (
                          <button
                            type="button"
                            className="tertiary-action"
                            aria-label={`Kontakt bearbeiten: ${person.name}`}
                            onClick={(event) => {
                              contactTrigger.current =
                                event.currentTarget
                                  .closest('.event-contact-menu')
                                  ?.querySelector<HTMLElement>(
                                    '.row-menu-toggle',
                                  ) ?? null;
                              setContactMenu('');
                              void editContact(person.id);
                            }}
                          >
                            Bearbeiten
                          </button>
                        )}
                      </span>
                    )}
                  </span>
                )}
                {person.removed ? (
                  <p>{person.name} · Entfernt</p>
                ) : (
                  <a
                    href={'#contact-' + person.id}
                    aria-label={'Details anzeigen: ' + person.name}
                  >
                    {person.name + addressFormSuffix(person.addressForm)}
                  </a>
                )}
                {person.contactPerson && <p>{person.contactPerson}</p>}
                {person.detailsUnavailable && (
                  <p>Kontaktdaten noch nicht geladen.</p>
                )}
                <ContactLinks person={person} wide={wideRecord} />
              </li>
            ))}
          </ul>
          {contactNotice && <p role="status">{contactNotice}</p>}
          <details className="event-contact-edit">
            <summary>Kontakte bearbeiten</summary>
            <div ref={setContactFieldsTarget} />
          </details>
        </section>
        <section
          className="event-aside-location"
          aria-labelledby="event-location-heading"
        >
          <div className="card-head">
            <h4 id="event-location-heading">Ort</h4>
            <button
              type="button"
              className="icon-action tier-quiet-icon"
              aria-label="Location anlegen"
              title="Location anlegen"
              disabled={metaBlocked || loading}
              onClick={(event) => setLocationTrigger(event.currentTarget)}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </div>
          {locationNotice && <p role="status">{locationNotice}</p>}
          {data.event.venueOverride ? (
            data.event.venue?.trim() ? (
              <p className="event-venue">{data.event.venue}</p>
            ) : (
              <p>Kein Veranstaltungsort hinterlegt.</p>
            )
          ) : data.location ? (
            <>
              <p className="event-location-name">{data.location.name}</p>
              <p className="event-venue">
                {[
                  data.location.street,
                  [data.location.postalCode, data.location.city]
                    .filter(Boolean)
                    .join(' '),
                  data.location.country,
                ]
                  .filter(Boolean)
                  .join('\n')}
              </p>
              {data.location.addressAttribution && (
                <small>{data.location.addressAttribution}</small>
              )}
            </>
          ) : (
            <p>Ort offen.</p>
          )}
          {place && (
            <a
              className="event-navigation"
              href={
                'https://www.google.com/maps/search/?api=1&query=' +
                encodeURIComponent(place)
              }
              target="_blank"
              rel="noopener noreferrer"
            >
              Navigation starten
            </a>
          )}
        </section>
      </div>
      {/* DESIGN-98: contact and place are always in view; on a phone the rest
          stays one tap away. */}
      <details className="event-aside event-aside-rest" open={wideRecord}>
        <summary>Mappe und Portal</summary>
        {/* DESIGN-88: print layout and folder rest in every phase
            and hide themselves while they hold no content, so a
            card with content or an open problem stays visible and
            no function becomes unreachable. DESIGN-89: the print
            layout releases module can be switched off entirely. */}
        {features.printLayoutReleases && (
          <EventPrintLayout
            key={'print:' + data.event.id}
            eventId={data.event.id}
            csrfToken={csrfToken}
            revision={dispatchRevision}
            timeZone={data.event.timeZone}
          />
        )}
        {phase !== 'past' && (
          <EventOrderFolder
            key={'folder:' + data.event.id}
            eventId={data.event.id}
            csrfToken={csrfToken}
          />
        )}
        {/* The portal is a booked-phase card: during planning it
            folds into the remainder instead of disappearing. */}
        {phase === 'plan' ? (
          <details className="event-aside-more">
            <summary>Weitere Bereiche</summary>
            <EventPortal
              key={'portal:' + data.event.id}
              eventId={data.event.id}
              csrfToken={csrfToken}
              timeZone={data.event.timeZone}
            />
          </details>
        ) : (
          <EventPortal
            key={'portal:' + data.event.id}
            eventId={data.event.id}
            csrfToken={csrfToken}
            timeZone={data.event.timeZone}
          />
        )}
      </details>
      {editedContact && (
        <ContactDialog
          csrfToken={csrfToken}
          contact={editedContact}
          idPrefix="event-contact"
          onClose={closeContactDialog}
          onSaved={() => {
            closeContactDialog();
            setContactNotice('Kontakt gespeichert.');
            void load(true).catch(() => {});
          }}
        />
      )}
      {locationTrigger && (
        <EventLocationDialog
          csrfToken={csrfToken}
          onClose={closeLocationDialog}
          onCreated={locationCreated}
        />
      )}
    </aside>
  );
}
