import { useRef, useState } from 'react';
import { ModalDialog } from './ModalDialog.js';
import { plainDateText } from './calendar-range.js';
import {
  menuPanelProps,
  menuRendered,
  menuToggleProps,
} from './popover-menu.js';
import { eventOpenPoints, type OpenPoint } from './event-next-action.js';
import { stateLabel, type EventState } from './EventStatesPanel.js';
import type { EventRow } from './EventPanel.js';
import type { Area, Detail } from './event-record-types.js';

type EventRecordHeadProps = {
  data: Detail;
  schedule: string;
  place: string;
  cancellationReason: string | undefined;
  statuses: { code: string; label: string }[];
  states: EventState[];
  visibleAreas: { value: Area; label: string; icon: string }[];
  area: Area;
  setArea: (area: Area) => void;
  openPoint: (point: OpenPoint) => void;
  onDuplicate: ((event: EventRow) => void) | undefined;
  hasRecordChanges: () => boolean;
  busy: boolean;
  loading: boolean;
  editingDocument: boolean;
  removeEvent: () => Promise<void>;
};

// DESIGN-95 (UX-Review Nr. 47): the record head (Kopf) - date/time, title and
// status, the area navigation, the rare "Mehr" actions and the removal
// confirmation. Its menu state and removal-dialog state belong to this head
// alone; the record's removal itself stays with EventDetails.
export function EventRecordHead({
  data,
  schedule,
  place,
  cancellationReason,
  statuses,
  states,
  visibleAreas,
  area,
  setArea,
  openPoint,
  onDuplicate,
  hasRecordChanges,
  busy,
  loading,
  editingDocument,
  removeEvent,
}: EventRecordHeadProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [priority, setPriority] = useState<string | null>(null);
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
          {data.eventType && (
            <span className="event-record-type">{data.eventType.name}</span>
          )}
          {cancellationReason && (
            <span className="event-record-reason">
              Grund: {cancellationReason}
            </span>
          )}
          <span className="event-record-place">{place || 'Ort offen'}</span>
          {(data.event.source ?? '').startsWith('Website:') && (
            <span className="event-source-quiet">Website</span>
          )}
        </p>
        {(() => {
          const points = eventOpenPoints(data.event, data.openTasks);
          if (!points.length)
            return data.event.resources?.conflict ? (
              <p role="status">
                Ressourcenkonflikt erfasst. Bitte Ressourcen prüfen.
              </p>
            ) : null;
          // Conflicts remain first even when a different point is preferred.
          const preferred = points.find((point) => point.key === priority);
          const first =
            points[0]!.key === 'conflict'
              ? points[0]!
              : (preferred ?? points[0]!);
          return (
            <div className="event-next-action">
              <div className="event-next-primary">
                <button
                  type="button"
                  className="secondary-action"
                  onClick={() => openPoint(first)}
                >
                  {first.label}
                </button>
                <small>{first.reason}</small>
              </div>
              {points.length > 1 && (
                <details>
                  <summary>Offene Punkte ({points.length})</summary>
                  <ul>
                    {points.map((point) => (
                      <li key={point.key}>
                        <button
                          type="button"
                          className="tertiary-action"
                          onClick={() => openPoint(point)}
                        >
                          {point.label}
                        </button>
                        <small>{point.reason}</small>
                        {point.key !== 'conflict' && point.key !== priority && (
                          <button
                            type="button"
                            className="tertiary-action"
                            onClick={() => setPriority(point.key)}
                          >
                            Priorisieren
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          );
        })()}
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
