import { useRef, useState } from 'react';
import { ModalDialog } from './ModalDialog.js';
import { plainDateText } from './calendar-range.js';
import {
  menuPanelProps,
  menuRendered,
  menuToggleProps,
} from './popover-menu.js';
import { stateLabel, type EventState } from './EventStatesPanel.js';
import type { EventRow } from './EventPanel.js';
import { telHref } from './contact-links.js';
import type { Area, Detail } from './event-record-types.js';

type EventRecordHeadProps = {
  data: Detail;
  schedule: string;
  cancellationReason: string | undefined;
  statuses: { code: string; label: string }[];
  states: EventState[];
  visibleAreas: { value: Area; label: string; icon: string }[];
  area: Area;
  setArea: (area: Area) => void;
  onDuplicate: ((event: EventRow) => void) | undefined;
  hasRecordChanges: () => boolean;
  busy: boolean;
  loading: boolean;
  editingDocument: boolean;
  removeEvent: () => Promise<void>;
  wide: boolean;
  place: string;
  writeMail: () => void;
};

/** Google Maps finds a plain address and starts from where the phone is. */
export const navigationHref = (place: string) =>
  'https://www.google.com/maps/search/?api=1&query=' +
  encodeURIComponent(place);

// RECORD-MOBILE-01: on the road calling, driving and writing are the point. The
// head carries them in every area; what is not stored has no dead button.
function QuickActions({
  data,
  place,
  disabled,
  writeMail,
}: {
  data: Detail;
  place: string;
  disabled: boolean;
  writeMail: () => void;
}) {
  const people = data.contacts
      .filter((person) => !person.removed)
      // The main contact first; another one only when that has no number.
      .sort(
        (a, b) => Number(b.role === 'primary') - Number(a.role === 'primary'),
      ),
    caller = people.find((person) => telHref(person.mobile || person.phone)),
    writer = people[0]?.email.trim() ? people[0] : undefined;
  if (!caller && !place && !writer) return null;
  const icon = (path: string) => (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
  return (
    <div
      className="event-quick-actions"
      role="group"
      aria-label="Schnell erledigen"
    >
      {caller && (
        <a
          href={telHref(caller.mobile || caller.phone)}
          aria-label={'Anrufen: ' + caller.name}
        >
          {icon(
            'M6.5 3.75h3l1.5 4-2 1.5a11 11 0 0 0 5.75 5.75l1.5-2 4 1.5v3a1.75 1.75 0 0 1-1.9 1.75A16 16 0 0 1 4.75 5.65 1.75 1.75 0 0 1 6.5 3.75Z',
          )}
          Anrufen
        </a>
      )}
      {place && (
        <a
          href={navigationHref(place)}
          target="_blank"
          rel="noopener noreferrer"
        >
          {icon(
            'M12 21s7-6.2 7-11.25a7 7 0 1 0-14 0C5 14.8 12 21 12 21Zm0-8.75a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
          )}
          Navigation
        </a>
      )}
      {writer && (
        <button
          type="button"
          aria-label={'Mail schreiben: ' + writer.name}
          disabled={disabled}
          onClick={writeMail}
        >
          {icon('M3.75 5.75h16.5v12.5H3.75zM4.25 6.5 12 12.25 19.75 6.5')}
          Mail
        </button>
      )}
    </div>
  );
}

// DESIGN-95 (UX-Review Nr. 47): the record head (Kopf) - date/time, title and
// status, the area navigation, the rare "Mehr" actions and the removal
// confirmation. Its menu state and removal-dialog state belong to this head
// alone; the record's removal itself stays with EventDetails.
export function EventRecordHead({
  data,
  schedule,
  cancellationReason,
  statuses,
  states,
  visibleAreas,
  area,
  setArea,
  onDuplicate,
  hasRecordChanges,
  busy,
  loading,
  editingDocument,
  removeEvent,
  wide,
  place,
  writeMail,
}: EventRecordHeadProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  // DESIGN-64 (Nr. 29): the removal confirmation is a dialog of its own that
  // names the affected event before anything is deleted.
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  const removeTrigger = useRef<HTMLButtonElement | null>(null);
  // DESIGN-90 (UX-Review Nr. 42): the rare record actions live in one "Mehr"
  // menu instead of as free links, so delete no longer sits beside ordinary
  // actions. The toggle keeps focus when the removal dialog closes.
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  // DESIGN-64 (Nr. 29): the trigger only opens the dialog; confirming it runs
  // the versioned removal below.
  function openRemoveDialog() {
    if (!data || busy || loading || editingDocument || hasRecordChanges())
      return;
    setRemoveDialogOpen(true);
  }
  function closeRemoveDialog() {
    setRemoveDialogOpen(false);
    removeTrigger.current?.focus();
  }
  return (
    <div className="event-record-side">
      <header className="event-record-head" data-status={data.event.status}>
        <p className="event-record-when">
          <span className="event-record-date">
            {data.event.eventDate
              ? plainDateText(data.event.eventDate)
              : 'Ohne Datum'}
          </span>
          {schedule && <span className="event-record-time">{schedule}</span>}
        </p>
        {/* DESIGN-90 (UX-Review Nr. 42): the head names the event only;
            the "Event:" prefix repeated what the record already is, and
            an empty event type stays hidden instead of showing a
            placeholder in caps. */}
        <h2 ref={heading}>{data.event.name}</h2>
        <p className="event-record-facts">
          <span className="event-status">
            <span className="event-status-mark" aria-hidden="true" />
            {stateLabel(states, data.event.status, data.event.stateId) ??
              statuses.find((status) => status.code === data.event.status)
                ?.label ??
              data.event.status}
          </span>
          {cancellationReason && (
            <span className="event-record-reason">
              Grund: {cancellationReason}
            </span>
          )}
          {(data.event.source ?? '').startsWith('Website:') && (
            <span className="event-source-quiet">Website</span>
          )}
        </p>
        {!wide && (
          <QuickActions
            data={data}
            place={place}
            disabled={editingDocument}
            writeMail={writeMail}
          />
        )}
      </header>
      <nav className="record-navigation" aria-label="Bereiche des Events">
        {visibleAreas.map((entry) => (
          <button
            key={entry.value}
            type="button"
            className="nav-action"
            aria-current={area === entry.value ? 'location' : undefined}
            onClick={() => {
              setArea(entry.value);
              heading.current?.scrollIntoView?.();
            }}
          >
            <svg
              aria-hidden="true"
              focusable="false"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={entry.icon} />
            </svg>
            {entry.label}
          </button>
        ))}
      </nav>
      {/* DESIGN-90 (UX-Review Nr. 42): the rare record actions share one
          "Mehr" menu instead of sitting as free links, so delete is no
          longer placed beside ordinary actions. A copy still starts from
          the stored record, so unsaved edits block it inside the menu. */}
      <span className="row-menu event-record-menu">
        <button
          type="button"
          className="icon-action tier-quiet-icon row-menu-toggle"
          title="Weitere Aktionen"
          aria-label="Weitere Aktionen"
          aria-haspopup="true"
          ref={removeTrigger}
          {...menuToggleProps('event-record-menu', moreMenuOpen, (open) =>
            setMoreMenuOpen(open),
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
        {menuRendered(moreMenuOpen) && (
          <span
            className="popover-menu"
            role="group"
            aria-label="Event-Aktionen"
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              setMoreMenuOpen(false);
              event.currentTarget.parentElement
                ?.querySelector<HTMLElement>('.row-menu-toggle')
                ?.focus();
            }}
            {...menuPanelProps('event-record-menu', moreMenuOpen, (open) =>
              setMoreMenuOpen(open),
            )}
          >
            {moreMenuOpen && onDuplicate && (
              <button
                type="button"
                className="tertiary-action"
                disabled={busy || loading || hasRecordChanges()}
                onClick={() => {
                  setMoreMenuOpen(false);
                  onDuplicate(data.event);
                }}
              >
                Event duplizieren
              </button>
            )}
            {moreMenuOpen && (
              <button
                type="button"
                className="tertiary-action danger-link"
                disabled={
                  busy || loading || editingDocument || hasRecordChanges()
                }
                onClick={() => {
                  setMoreMenuOpen(false);
                  openRemoveDialog();
                }}
              >
                Event löschen
              </button>
            )}
          </span>
        )}
      </span>
      {removeDialogOpen && data && (
        <ModalDialog
          className="form-dialog event-remove-dialog"
          aria-labelledby="event-remove-dialog-title"
          busy={busy}
          onDismiss={closeRemoveDialog}
        >
          <header className="form-dialog-header">
            <h2 id="event-remove-dialog-title">Event löschen</h2>
          </header>
          <p>
            Event „{data.event.name}“ · Status:{' '}
            {statuses.find((status) => status.code === data.event.status)
              ?.label ?? data.event.status}
          </p>
          <ul>
            <li>Aktive Ressourcen werden freigegeben.</li>
            <li>Finale Dokumente und Historie bleiben erhalten.</li>
            <li>Frühere Buchungen werden nicht reaktiviert.</li>
          </ul>
          <p>
            Das Event kann später über „Entfernte Events anzeigen“
            wiederhergestellt werden.
          </p>
          <div className="form-dialog-footer">
            <button
              type="button"
              className="secondary-action"
              onClick={closeRemoveDialog}
            >
              Abbrechen
            </button>
            <button
              type="button"
              className="primary-action"
              onClick={() => {
                setRemoveDialogOpen(false);
                void removeEvent();
              }}
            >
              Event löschen
            </button>
          </div>
        </ModalDialog>
      )}
    </div>
  );
}
