import {
  useId,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from 'react';
import { plainDateText } from './calendar-range.js';
import { InlineSaveState } from './InlineSaveState.js';
import { ModalDialog } from './ModalDialog.js';
import {
  menuPanelProps,
  menuRendered,
  menuToggleProps,
} from './popover-menu.js';
import { WebsiteInquiry } from './WebsiteInquiry.js';
import {
  EventInlineEditor,
  canonicalEventRow,
  type ConfirmedContact,
  type ChoiceField,
  type EventInlineHandle,
  type InPlaceField,
} from './EventInlineEditor.js';
import { EventCustomFields, useBuiltinFields } from './EventFields.js';
import { legacyPlaceText, type VenueChoice } from './venue.js';
import { activeState, type EventState } from './EventStatesPanel.js';
import type { ContactHit } from './ContactPicker.js';
import type { EventRow } from './EventPanel.js';
import type { Detail } from './event-record-types.js';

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
  openOverviewField: (
    resolve: (root: HTMLElement) => HTMLElement | null,
  ) => void;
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
  statusMenuOpen: boolean;
  setStatusMenuOpen: Dispatch<SetStateAction<boolean>>;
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
  /** DESIGN-98: next step and open amount, placed by the frame. */
  attention: ReactNode;
  /** EDIT-PLACE-01: the value that is open for editing where it stands. */
  inPlace: InPlaceField | null;
  setInPlace: (field: InPlaceField | null) => void;
  inPlaceTarget: HTMLElement | null;
  setScheduleTarget: (target: HTMLElement | null) => void;
  onSaved: (field: 'schedule' | ChoiceField) => void;
  wideRecord: boolean;
  applyConfirmed: (
    row: EventRow,
    contact?: ContactHit,
    details?: ConfirmedContact[],
    known?: ContactHit[],
  ) => void;
};

// DESIGN-85 (UX-Review Nr. 37): the overview names the appointment in the
// operator locale and timezone, like the rest of the administration.
function overviewScheduleText(event: Detail['event']) {
  if (!event.startsAt)
    return event.eventDate ? plainDateText(event.eventDate) : 'Noch offen';
  const text = (instant: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('de-DE', {
      ...options,
      timeZone: event.timeZone,
    }).format(new Date(instant));
  const full = { dateStyle: 'medium', timeStyle: 'short' } as const;
  if (!event.endsAt) return text(event.startsAt, full);
  // A party past midnight keeps the short form; only a longer booking names
  // its last day.
  const short =
    Date.parse(event.endsAt) - Date.parse(event.startsAt) < 86_400_000;
  return (
    text(event.startsAt, full) +
    // The times stay together; a narrow column breaks after the date.
    '\u2060–\u2060' +
    text(event.endsAt, short ? { timeStyle: 'short' } : full) +
    '\u00a0Uhr'
  );
}
// EDIT-PLACE-01: a value with a short list of answers opens them where it
// stands, like the status does; the choice is saved at once.
function OverviewChoice({
  label,
  name,
  selected,
  options,
  disabled,
  onChoose,
}: {
  label: string;
  name: string | undefined;
  selected: string | null;
  options: VenueChoice[];
  disabled: boolean;
  onChoose: (value: string | null) => void;
}) {
  const [open, setOpen] = useState(false),
    toggle = useRef<HTMLButtonElement>(null),
    menu = 'overview-choice-' + useId();
  const close = () => {
    setOpen(false);
    toggle.current?.focus();
  };
  return (
    <span className="row-menu event-status-menu">
      <button
        type="button"
        className="event-status-toggle"
        disabled={disabled}
        aria-label={label + ' ändern: ' + (name ?? 'Noch offen')}
        aria-haspopup="true"
        ref={toggle}
        {...menuToggleProps(menu, open, setOpen)}
      >
        {name ?? <span className="overview-open">Noch offen</span>}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {menuRendered(open) && (
        <span
          className="popover-menu event-status-menu-panel overview-choices"
          role="group"
          aria-label={label}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            close();
          }}
          {...menuPanelProps(menu, open, setOpen)}
        >
          {[
            ...options.filter(
              (option) => option.state === 'active' || option.id === selected,
            ),
            { id: null, name: 'Noch offen' },
          ].map((option) => (
            <button
              key={option.id ?? 'open'}
              type="button"
              className="tertiary-action"
              aria-current={option.id === selected ? 'true' : undefined}
              onClick={() => {
                close();
                onChoose(option.id);
              }}
            >
              {option.name}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

// DESIGN-95 (UX-Review Nr. 47): the record's Überblick (overview column) -
// the overview values, the status menu and the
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
  openOverviewField,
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
  statusMenuOpen,
  setStatusMenuOpen,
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
  attention,
  inPlace,
  setInPlace,
  inPlaceTarget,
  setScheduleTarget,
  onSaved,
  wideRecord,
}: EventRecordOverviewProps) {
  const builtinFields = useBuiltinFields();
  const [choiceSaving, setChoiceSaving] = useState<ChoiceField | null>(null);
  const [inquirySave, setInquirySave] = useState<
    'saving' | 'saved' | 'error' | undefined
  >();
  // DESIGN-97: the overview's status menu - one quiet value opens every
  // choice; the toggle keeps focus when the menu closes on Escape.
  const statusToggleRef = useRef<HTMLButtonElement>(null);
  const statusBlocked =
    busy ||
    loading ||
    statusUncertain ||
    resourceUncertainRef.current ||
    legacyBlocked ||
    resourcesDirty.current;
  const statusChoices: StatusChoice[] = states.length
    ? states.map((state) => ({
        code: state.baseStatus,
        stateId: state.id,
        label: (state.emoji ? state.emoji + ' ' : '') + state.name,
      }))
    : statuses.map((status) => ({
        code: status.code,
        stateId: undefined,
        label: status.label,
      }));
  const activeStateId = activeState(
    states,
    data.event.status,
    data.event.stateId,
  )?.id;
  const isCurrentChoice = (choice: StatusChoice) =>
    choice.stateId
      ? choice.stateId === activeStateId
      : choice.code === data.event.status;
  const currentStatusLabel =
    statusChoices.find(isCurrentChoice)?.label ?? data.event.status;
  return (
    <div className="event-detail-main">
      <div className="event-detail-overview">
        <div className="card-head">
          <h4>Überblick</h4>
          {/* DESIGN-98: one edit action; it opens every field at once. */}
          <button
            type="button"
            className="secondary-action"
            aria-label={
              detailsFormOpen
                ? 'Alle Angaben schließen'
                : 'Alle Angaben bearbeiten'
            }
            aria-expanded={detailsFormOpen}
            onClick={() => {
              setInPlace(null);
              setDetailsFormOpen((open) => !open);
            }}
          >
            {detailsFormOpen ? 'Schließen' : 'Bearbeiten'}
          </button>
        </div>
        {/* DESIGN-85 (UX-Review Nr. 37): der Überblick zeigt die
           wesentlichen Werte; jeder Wert öffnet sein eigenes Feld. */}
        <section className="event-overview" aria-label="Überblick">
          {wideRecord && attention}
          <dl>
            <div>
              <dt>Termin</dt>
              <dd>
                <button
                  type="button"
                  className="tertiary-action overview-value"
                  aria-expanded={inPlace === 'schedule'}
                  aria-label={
                    'Termin ändern: ' + overviewScheduleText(data.event)
                  }
                  onClick={() => {
                    // The open form already holds the fields.
                    if (detailsFormOpen)
                      openOverviewField(
                        (root) =>
                          root.querySelector('input[name="startsAt"]') ??
                          root.querySelector('input[name="eventDate"]'),
                      );
                    else setInPlace(inPlace === 'schedule' ? null : 'schedule');
                  }}
                >
                  {overviewScheduleText(data.event)}
                </button>
              </dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                {/* DESIGN-97 (Nutzerwunsch 21.12.2026): der Status ist ein
                    kompakes Menü - ein ruhiger Wert mit farbigem Punkt öffnet
                    alle Choices; die Segmentreihe entfällt. Ein Choice-Klick
                    speichert wie die alten Segmente. */}
                <span className="row-menu event-status-menu">
                  <button
                    type="button"
                    className="event-status-toggle"
                    data-status={data.event.status}
                    disabled={statusBlocked}
                    aria-label={`Status des Events: ${currentStatusLabel}`}
                    aria-haspopup="true"
                    ref={statusToggleRef}
                    {...menuToggleProps(
                      'event-status-menu',
                      statusMenuOpen,
                      setStatusMenuOpen,
                    )}
                  >
                    <span
                      className="event-status-dot"
                      data-status={data.event.status}
                      aria-hidden="true"
                    />
                    {currentStatusLabel}
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                  {menuRendered(statusMenuOpen) && (
                    <span
                      className="popover-menu event-status-menu-panel"
                      role="group"
                      aria-label="Status des Events"
                      onKeyDown={(event) => {
                        if (event.key !== 'Escape') return;
                        event.preventDefault();
                        setStatusMenuOpen(false);
                        statusToggleRef.current?.focus();
                      }}
                      {...menuPanelProps(
                        'event-status-menu',
                        statusMenuOpen,
                        setStatusMenuOpen,
                      )}
                    >
                      {statusChoices.map((choice) => (
                        <button
                          key={choice.stateId ?? choice.code}
                          type="button"
                          className="tertiary-action"
                          data-status={choice.code}
                          data-status-choice={choice.code}
                          disabled={statusBlocked}
                          aria-current={
                            isCurrentChoice(choice) ? 'true' : undefined
                          }
                          onClick={() => {
                            setStatusMenuOpen(false);
                            chooseStatus(choice);
                          }}
                        >
                          <span
                            className="event-status-dot"
                            data-status={choice.code}
                            aria-hidden="true"
                          />
                          {choice.label}
                        </button>
                      ))}
                    </span>
                  )}
                </span>
                <InlineSaveState state={statusSaveState} />
              </dd>
            </div>
            {(
              [
                [
                  'packageId',
                  builtinFields.package.label === 'Fotobox-Paket'
                    ? 'Paket'
                    : builtinFields.package.label,
                  packages,
                  data.package?.name,
                ],
                ['eventTypeId', 'Eventart', types, data.eventType?.name],
              ] as const
            ).map(([key, label, options, name]) => (
              <div
                key={key}
                hidden={key === 'packageId' && builtinFields.package.hidden}
              >
                <dt>{label}</dt>
                <dd>
                  <OverviewChoice
                    label={label}
                    name={name}
                    selected={data.event[key]}
                    options={options}
                    disabled={metaBlocked || loading || detailsFormOpen}
                    onChoose={(value) => {
                      if (inline.current?.chooseField(key, value))
                        setChoiceSaving(key);
                    }}
                  />
                  {choiceSaving === key && <InlineSaveState state="saving" />}
                </dd>
              </div>
            ))}
          </dl>
          {inPlace === 'schedule' && <div ref={setScheduleTarget} />}
          {!wideRecord && attention}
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
          inPlace={inPlace === 'schedule' ? inPlaceTarget : null}
          onInPlaceClose={(saved) => {
            setInPlace(null);
            if (saved) onSaved('schedule');
          }}
          onChoiceState={(key, state) => {
            setChoiceSaving(null);
            if (state === 'saved') onSaved(key);
          }}
          onTrouble={() => {
            setInPlace(null);
            // Bring the message with its way out into view.
            openOverviewField((root) =>
              root.querySelector('[role="alert"] button'),
            );
          }}
          onConfirmed={applyConfirmed}
        />
        <EventCustomFields eventId={data.event.id} csrfToken={csrfToken} />
      </div>
    </div>
  );
}
