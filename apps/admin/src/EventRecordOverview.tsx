import {
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { InlineSaveState } from './InlineSaveState.js';
import { ModalDialog } from './ModalDialog.js';
import { WebsiteInquiry } from './WebsiteInquiry.js';
import {
  EventInlineEditor,
  canonicalEventRow,
  type ConfirmedContact,
  type EventInlineHandle,
} from './EventInlineEditor.js';
import { EventCustomFields } from './EventFields.js';
import { EventNotes } from './EventNotes.js';
import { legacyPlaceText, type VenueChoice } from './venue.js';
import { activeState, type EventState } from './EventStatesPanel.js';
import type { TaskCreateRequest } from './Tasks.js';
import type { ContactHit } from './ContactPicker.js';
import type { EventRow } from './EventPanel.js';
import type { Area, Detail } from './event-record-types.js';

type StatusChoice = {
  code: string;
  stateId?: string | undefined;
  label: string;
};

type EventRecordOverviewProps = {
  data: Detail;
  id: string;
  busy: boolean;
  loading: boolean;
  statuses: { code: string; label: string }[];
  states: EventState[];
  csrfToken: string;
  hasRecordChanges: () => boolean;
  onEdit: (event: EventRow) => void;
  openOverviewField: (
    resolve: (root: HTMLElement) => HTMLElement | null,
  ) => void;
  detailsPanel: RefObject<HTMLDivElement | null>;
  primaryColumn: RefObject<HTMLDivElement | null>;
  inline: RefObject<EventInlineHandle | null>;
  detailsFormOpen: boolean;
  setDetailsFormOpen: Dispatch<SetStateAction<boolean>>;
  types: VenueChoice[];
  packages: VenueChoice[];
  availableLocations: VenueChoice[];
  contactFieldsTarget: HTMLDivElement | null;
  metaBlocked: boolean;
  legacyBlocked: boolean;
  statusUncertain: boolean;
  dirty: RefObject<boolean>;
  resourcesDirty: RefObject<boolean>;
  metadataDirty: RefObject<boolean>;
  resourceMutation: RefObject<boolean>;
  saving: RefObject<boolean>;
  statusUncertainRef: RefObject<boolean>;
  resourceUncertainRef: RefObject<boolean>;
  chooseStatus: (choice: StatusChoice) => void;
  statusSaveState: 'saving' | 'saved' | 'error' | undefined;
  statusConfirm: StatusChoice | null;
  setStatusConfirm: Dispatch<SetStateAction<StatusChoice | null>>;
  cancelReasonDraft: string;
  setCancelReasonDraft: Dispatch<SetStateAction<string>>;
  saveStatus: (choice: {
    status: string;
    stateId?: string | undefined;
    cancellationReasonId?: string;
  }) => Promise<void>;
  reasons: VenueChoice[];
  statusResourceCorrection: boolean;
  discardStatusDraftAndCorrectResources: () => void;
  metadataChanged: (value: boolean) => void;
  applyConfirmed: (
    row: EventRow,
    contact?: ContactHit,
    details?: ConfirmedContact[],
    known?: ContactHit[],
  ) => void;
  taskRequestFocus: RefObject<boolean>;
  setTaskCreateRequest: Dispatch<SetStateAction<TaskCreateRequest | null>>;
  setTaskFocus: Dispatch<
    SetStateAction<{ id: string; request: number } | null>
  >;
  noteTaskLinks: Record<string, string>;
  setArea: (area: Area) => void;
};

// DESIGN-85 (UX-Review Nr. 37): the overview names the appointment in the
// operator locale and timezone, like the rest of the administration.
function overviewScheduleText(event: Detail['event']) {
  if (!event.startsAt) return event.eventDate || 'Noch offen';
  return new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: event.timeZone,
  }).format(new Date(event.startsAt));
}
function focusFieldByLabel(root: HTMLElement, label: string) {
  for (const field of Array.from(
    root.querySelectorAll('.inline-field'),
  ) as HTMLElement[]) {
    const text = field.querySelector('label')?.textContent ?? '';
    if (text.startsWith(label))
      return field.querySelector(
        'input, select, textarea',
      ) as HTMLElement | null;
  }
  return null;
}

// DESIGN-95 (UX-Review Nr. 47): the record's Überblick (overview column) -
// the "Allgemein" card, the overview values, the status segments and the
// logbook. The inquiry-save state and the note-task sequence counter are used
// here only and moved with the region; the status save handlers and the
// editor refs stay with EventDetails and arrive as props.
export function EventRecordOverview({
  data,
  id,
  busy,
  loading,
  statuses,
  states,
  csrfToken,
  hasRecordChanges,
  onEdit,
  openOverviewField,
  detailsPanel,
  primaryColumn,
  inline,
  detailsFormOpen,
  setDetailsFormOpen,
  types,
  packages,
  availableLocations,
  contactFieldsTarget,
  metaBlocked,
  legacyBlocked,
  statusUncertain,
  dirty,
  resourcesDirty,
  metadataDirty,
  resourceMutation,
  saving,
  statusUncertainRef,
  resourceUncertainRef,
  chooseStatus,
  statusSaveState,
  statusConfirm,
  setStatusConfirm,
  cancelReasonDraft,
  setCancelReasonDraft,
  saveStatus,
  reasons,
  statusResourceCorrection,
  discardStatusDraftAndCorrectResources,
  metadataChanged,
  applyConfirmed,
  taskRequestFocus,
  setTaskCreateRequest,
  setTaskFocus,
  noteTaskLinks,
  setArea,
}: EventRecordOverviewProps) {
  const [inquirySave, setInquirySave] = useState<
    'saving' | 'saved' | 'error' | undefined
  >();
  const sourceSequence = useRef(0);
  const activityPanel = useRef<HTMLDivElement>(null);
  function time(value: string | null) {
    return value
      ? new Intl.DateTimeFormat('de-DE', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: data.event.timeZone,
        }).format(new Date(value))
      : 'Noch offen';
  }
  return (
    <div className="event-detail-main">
      <div className="event-detail-overview">
        <div className="card-head">
          <h4>Allgemein</h4>
          <button
            type="button"
            className="icon-action tier-quiet-icon"
            aria-label={`Stammdaten bearbeiten: ${data.event.name}`}
            title="Event bearbeiten"
            disabled={busy || loading}
            onClick={() => {
              if (
                hasRecordChanges() &&
                !window.confirm(
                  'Bereich trotz ungespeicherter Eingaben verlassen? Laufende Speicherungen werden fortgesetzt.',
                )
              )
                return;
              onEdit(data.event);
            }}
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
              <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
          </button>
        </div>
        {/* DESIGN-85 (UX-Review Nr. 37): der Überblick zeigt die
           wesentlichen Werte; jeder Wert öffnet sein eigenes Feld. */}
        <section className="event-overview" aria-label="Überblick">
          <dl>
            <div>
              <dt>Termin</dt>
              <dd>
                <button
                  type="button"
                  className="tertiary-action overview-value"
                  onClick={() =>
                    openOverviewField(
                      (root) =>
                        root.querySelector('input[name="startsAt"]') ??
                        root.querySelector('input[name="eventDate"]'),
                    )
                  }
                >
                  {overviewScheduleText(data.event)}
                </button>
              </dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                {statuses.find((status) => status.code === data.event.status)
                  ?.label ?? data.event.status}
              </dd>
            </div>
            <div>
              <dt>Kunde</dt>
              <dd>
                {(() => {
                  const contact = data.contacts.find(
                    (item) => item.id === data.event.primaryContactId,
                  );
                  if (!contact) return 'Noch offen';
                  const phone = contact.mobile || contact.phone;
                  return (
                    <>
                      <button
                        type="button"
                        className="tertiary-action overview-value"
                        onClick={() =>
                          // The contact fields live in the aside
                          // portal, always in reach; the click
                          // focuses the primary contact search.
                          (
                            detailsPanel.current?.querySelector(
                              'fieldset[aria-label="Hauptkontakt"] input',
                            ) as HTMLElement | null
                          )?.focus()
                        }
                      >
                        {contact.name}
                      </button>
                      {phone && (
                        <a href={`tel:${phone.replaceAll(/\s/g, '')}`}>
                          {phone}
                        </a>
                      )}
                      {contact.email && (
                        <a href={`mailto:${contact.email}`}>{contact.email}</a>
                      )}
                    </>
                  );
                })()}
              </dd>
            </div>
            <div>
              <dt>Ort</dt>
              <dd>
                {(() => {
                  // BKP013.1: the overview names the effective
                  // place; a stored name behind an override never
                  // surfaces here.
                  const place = data.event.venueOverride
                    ? (data.event.venue ?? '').trim()
                    : (data.location?.name ?? '');
                  if (!place) return 'Noch offen';
                  return (
                    <>
                      <button
                        type="button"
                        className="tertiary-action overview-value"
                        onClick={() =>
                          openOverviewField((root) =>
                            focusFieldByLabel(root, 'Gespeicherter Ort'),
                          )
                        }
                      >
                        {place}
                      </button>
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                          place,
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Navigation
                      </a>
                    </>
                  );
                })()}
              </dd>
            </div>
            <div>
              <dt>Paket</dt>
              <dd>
                <button
                  type="button"
                  className="tertiary-action overview-value"
                  onClick={() =>
                    openOverviewField((root) =>
                      focusFieldByLabel(root, 'Fotobox-Paket'),
                    )
                  }
                >
                  {data.package?.name ?? 'Noch offen'}
                </button>
              </dd>
            </div>
          </dl>
          <button
            type="button"
            className="secondary-action"
            aria-expanded={detailsFormOpen}
            onClick={() => setDetailsFormOpen((open) => !open)}
          >
            {detailsFormOpen
              ? 'Alle Angaben schließen'
              : 'Alle Angaben bearbeiten'}
          </button>
        </section>
        {data.websiteInquiryAvailable && (
          <WebsiteInquiry
            key={id}
            eventId={id}
            timeZone={data.event.timeZone}
            reviewContext={{
              current: {
                date: data.event.eventDate ?? '',
                venue: data.event.venueOverride
                  ? (data.event.venue ?? '')
                  : legacyPlaceText(
                      data.location
                        ? { ...data.location, state: 'active' }
                        : null,
                    ),
                package: data.package?.name ?? '',
                contact: (() => {
                  const contact = data.contacts.find(
                    (item) => item.id === data.event.primaryContactId,
                  );
                  return contact
                    ? {
                        name: contact.name,
                        email: contact.email,
                        phone: contact.phone || contact.mobile,
                      }
                    : null;
                })(),
              },
              packages,
              saveState: inquirySave,
              canChange:
                !metaBlocked &&
                !loading &&
                !hasRecordChanges() &&
                !legacyBlocked,
              dateLocked: !!(data.event.startsAt || data.event.endsAt),
              apply: (change) => {
                if (hasRecordChanges() || metaBlocked || loading) return false;
                const applied = inline.current?.applyInquiry(change) ?? false;
                if (applied) setInquirySave('saving');
                return applied;
              },
            }}
          />
        )}
        {/* DESIGN-86 (UX-Review Nr. 38): das Statussegment
            speichert per Klick wie die übrigen Felder; nur
            Wechsel mit Reservierungswirkung bestätigen vorher.
            Das Form ist rein strukturelle Hülle für die
            Grid-Platzierung und den Fieldset-Zustand; einen
            Submit-Knopf gibt es nicht mehr – die Segmente
            speichern per Klick. */}
        <form>
          <fieldset
            disabled={
              busy ||
              loading ||
              statusUncertain ||
              resourceUncertainRef.current ||
              legacyBlocked ||
              resourcesDirty.current
            }
          >
            <legend>Status ändern</legend>
            {/* UI-BKP-03: Bookitup's status choice with its
              coloured dot, following the current choice. */}
            <div className="event-status-field" data-status={data.event.status}>
              <span className="event-status-label">Status des Events</span>
              <span
                className="event-status-segments"
                role="group"
                aria-label="Status des Events"
              >
                {(states.length
                  ? states.map((state) => ({
                      code: state.baseStatus,
                      stateId: state.id,
                      label:
                        (state.emoji ? state.emoji + ' ' : '') + state.name,
                    }))
                  : statuses.map((status) => ({
                      code: status.code,
                      stateId: undefined,
                      label: status.label,
                    }))
                ).map((choice) => (
                  <button
                    key={choice.stateId ?? choice.code}
                    type="button"
                    className="tertiary-action status-segment"
                    data-status={choice.code}
                    data-status-choice={choice.code}
                    aria-pressed={
                      choice.stateId
                        ? choice.stateId ===
                          // STATUS-01: without its own state an
                          // event rests on the first state of its
                          // base, like the label and the old select.
                          activeState(
                            states,
                            data.event.status,
                            data.event.stateId,
                          )?.id
                        : choice.code === data.event.status
                    }
                    onClick={() => chooseStatus(choice)}
                  >
                    <span className="event-status-dot" aria-hidden="true" />
                    {choice.label}
                  </button>
                ))}
              </span>
              <InlineSaveState state={statusSaveState} />
            </div>
          </fieldset>
        </form>
        {statusConfirm && data && (
          <ModalDialog
            className="form-dialog event-status-dialog"
            aria-labelledby="event-status-dialog-title"
            busy={busy}
            onDismiss={() => setStatusConfirm(null)}
          >
            <header className="form-dialog-header">
              <h2 id="event-status-dialog-title">Statuswechsel bestätigen</h2>
            </header>
            <p>
              {statusConfirm.code === 'cancelled'
                ? 'Das Event wird abgesagt. Aktive Ressourcenreservierungen werden freigegeben.'
                : statusConfirm.code === 'booked'
                  ? 'Das Event wird als gebucht bestätigt. Zugewiesene Ressourcen werden für den Termin reserviert.'
                  : 'Der Wechsel verlässt den Status mit Reservierungswirkung. Bitte die Ressourcenzuweisungen prüfen.'}
            </p>
            {statusConfirm.code === 'cancelled' && (
              <label>
                Absagegrund
                <select
                  value={cancelReasonDraft}
                  onChange={(event) =>
                    setCancelReasonDraft(event.currentTarget.value)
                  }
                >
                  <option value="">Kein Grund angegeben</option>
                  {reasons
                    .filter(
                      (reason) =>
                        reason.state === 'active' ||
                        reason.id === data.event.cancellationReasonId,
                    )
                    .map((reason) => (
                      <option key={reason.id} value={reason.id}>
                        {reason.name}
                        {reason.state !== 'active' && ' (archiviert)'}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <div className="form-dialog-footer">
              <button
                type="button"
                className="secondary-action"
                onClick={() => setStatusConfirm(null)}
              >
                Abbrechen
              </button>
              <button
                type="button"
                className="primary-action"
                onClick={() => {
                  const confirmed = statusConfirm;
                  setStatusConfirm(null);
                  void saveStatus({
                    status: confirmed.code,
                    stateId: confirmed.stateId,
                    cancellationReasonId: cancelReasonDraft,
                  });
                }}
              >
                Status bestätigen
              </button>
            </div>
          </ModalDialog>
        )}
        {statusResourceCorrection && (
          <button
            type="button"
            className="secondary-action"
            disabled={
              busy ||
              loading ||
              metadataDirty.current ||
              resourcesDirty.current ||
              resourceMutation.current ||
              statusUncertainRef.current ||
              resourceUncertainRef.current
            }
            onClick={discardStatusDraftAndCorrectResources}
          >
            Statusentwurf verwerfen und Ressourcen korrigieren
          </button>
        )}
      </div>
      <div
        className="event-detail-primary"
        ref={primaryColumn}
        hidden={!detailsFormOpen}
      >
        <EventInlineEditor
          ref={inline}
          key={'inline:' + data.event.id}
          event={canonicalEventRow(data.event)}
          csrfToken={csrfToken}
          types={types}
          packages={packages}
          locations={availableLocations}
          contacts={data.contacts}
          contactFieldsTarget={contactFieldsTarget}
          locked={metaBlocked || loading}
          canEdit={() =>
            !dirty.current &&
            !resourcesDirty.current &&
            !saving.current &&
            !resourceMutation.current &&
            !statusUncertainRef.current &&
            !resourceUncertainRef.current
          }
          onDirtyChange={metadataChanged}
          onInquiryState={setInquirySave}
          onConfirmed={applyConfirmed}
        />
        <EventCustomFields eventId={data.event.id} csrfToken={csrfToken} />
      </div>
      <div className="event-detail-stack">
        {/* UI-PARITY-02/04, QW3: dated notes and the logbook belong to
    the details main column, like Bookitup's Notizen and Logbuch. */}
        <EventNotes
          eventId={data.event.id}
          csrfToken={csrfToken}
          onCreateTask={(request) => {
            // DESIGN-58: the prefilled form lives in the task area.
            taskRequestFocus.current = true;
            setTaskCreateRequest({ id: Date.now(), ...request });
            setArea('tasks');
          }}
          taskLinks={noteTaskLinks}
          onOpenTask={(taskId) => {
            taskRequestFocus.current = true;
            setArea('tasks');
            setTaskFocus({
              id: taskId,
              request: ++sourceSequence.current,
            });
          }}
        />
        <div
          className="event-detail-section"
          role="region"
          aria-labelledby="event-panel-activity"
          tabIndex={-1}
          ref={activityPanel}
        >
          <h4 id="event-panel-activity">Logbuch</h4>
          {!data.activities.length && <p>Noch keine Aktivitäten.</p>}
          {/* UI-PARITY-05: a timeline like Bookitup's logbook - the
          newest entry first, what happened above when it did. */}
          <ol className="event-logbook">
            {[...data.activities].reverse().map((activity) => (
              <li
                key={activity.id}
                data-kind={activity.kind}
                data-status={activity.nextStatus ?? undefined}
              >
                <span>
                  {activity.description}
                  {activity.eventVersion === null
                    ? ' (Historischer Eintrag; frühere Details unbekannt)'
                    : ''}
                </span>
                <time dateTime={activity.occurredAt}>
                  {time(activity.occurredAt)}
                </time>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
