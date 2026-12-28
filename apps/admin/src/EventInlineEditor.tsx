import { createPortal } from 'react-dom';
import { useBuiltinFields } from './EventFields.js';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { InlineSaveState } from './InlineSaveState.js';
import { useRecordAutosave } from './useRecordAutosave.js';
import { registerUnsavedChanges } from './unsaved-changes.js';
import { EventTimeField } from './EventTimeField.js';
import { inputDateTime, resolveEventTime } from './event-time.js';
import {
  ContactPicker,
  contactHitLimit,
  contactLine,
  useContactSearch,
  type ContactHit,
} from './ContactPicker.js';
import { ContactDialog } from './ContactDialog.js';
import {
  initialVenueText,
  venueMaxLength,
  venuePayload,
  type VenueChoice,
} from './venue.js';
import type { EventRow } from './EventPanel.js';

type ScheduleAssignment = {
  unitId: string;
  periodSource: 'event' | 'manual';
  baseStart?: string;
  baseEnd?: string;
};
type SchedulePreview = {
  assignments: ScheduleAssignment[];
  units: {
    unitId: string;
    name: string;
    ordinal: number;
    periodSource: string;
    beforeStart: string | null;
    beforeEnd: string | null;
    startsAt: string | null;
    endsAt: string | null;
    beforeDays: number;
    afterDays: number;
    available: boolean;
    reason: string | null;
    conflicts: { state: string; startsAt: string; endsAt: string }[];
  }[];
  alternatives: { unitId: string; name: string; ordinal: number }[];
};

function formatPreviewTime(value: string | null, timeZone: string) {
  return value
    ? new Intl.DateTimeFormat('de-DE', {
        timeZone,
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date(value))
    : '–';
}

type Input = Pick<
  EventRow,
  | 'name'
  | 'status'
  | 'eventTypeId'
  | 'packageId'
  | 'locationId'
  | 'venue'
  | 'venueOverride'
  | 'primaryContactId'
  | 'additionalContactIds'
  | 'source'
  | 'eventDate'
  | 'startsAt'
  | 'endsAt'
  | 'description'
  | 'notesHtml'
>;
const inputKeys: (keyof Input)[] = [
  'name',
  'status',
  'eventTypeId',
  'packageId',
  'locationId',
  'venue',
  'venueOverride',
  'primaryContactId',
  'additionalContactIds',
  'source',
  'eventDate',
  'startsAt',
  'endsAt',
  'description',
  'notesHtml',
];
const editableLabels = {
  name: 'Eventname',
  eventDate: 'Eventdatum',
  startsAt: 'Eventbeginn',
  endsAt: 'Eventende',
  eventTypeId: 'Eventart',
  packageId: 'Fotobox-Paket',
  locationId: 'Gespeicherter Ort',
  venue: 'Individuelle Anschrift',
  venueOverride: 'Ortauswahl',
  source: 'Anfragequelle',
  description: 'Beschreibung',
  primaryContactId: 'Hauptkontakt',
  additionalContactIds: 'Weitere Kontakte',
} as const;
export function eventInput(row: EventRow): Input {
  return Object.fromEntries(inputKeys.map((key) => [key, row[key]])) as Input;
}
export function canonicalEventRow(row: EventRow): EventRow {
  return {
    ...eventInput(row),
    id: row.id,
    version: row.version,
    timeZone: row.timeZone,
    cancellationReasonId: row.cancellationReasonId ?? null,
    stateId: row.stateId ?? null,
  };
}
export function validEventRow(
  value: unknown,
  id: string,
  version?: number,
): value is EventRow {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<EventRow>,
    nullable = (item: unknown) => item === null || typeof item === 'string';
  return (
    row.id === id &&
    Number.isSafeInteger(row.version) &&
    (row.version ?? 0) >= 1 &&
    (version === undefined || row.version === version) &&
    typeof row.name === 'string' &&
    !!row.name.trim() &&
    row.name.length <= 200 &&
    ['inquiry', 'option', 'booked', 'unavailable', 'cancelled'].includes(
      row.status ?? '',
    ) &&
    [
      row.eventTypeId,
      row.packageId,
      row.locationId,
      row.venue,
      row.primaryContactId,
      row.eventDate,
      row.startsAt,
      row.endsAt,
    ].every(nullable) &&
    typeof row.venueOverride === 'boolean' &&
    Array.isArray(row.additionalContactIds) &&
    row.additionalContactIds.every((item) => typeof item === 'string') &&
    typeof row.source === 'string' &&
    typeof row.description === 'string' &&
    typeof row.notesHtml === 'string' &&
    typeof row.timeZone === 'string'
  );
}
export type ConfirmedContact = {
  id: string;
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  mobile: string;
  addressForm?: string;
  role: string;
  removed?: boolean;
};
/** EDIT-PLACE-01: one group of fields shown where its value stands. */
export type InPlaceField = 'schedule' | 'place';
export type ChoiceField = 'eventTypeId' | 'packageId' | 'locationId';
export type EventInlineHandle = {
  chooseField: (key: ChoiceField, value: string | null) => boolean;
  adoptExternal: (row: EventRow) => boolean;
  applyInquiry: (change: {
    date?: string;
    venue?: string;
    packageId?: string;
    contact?: ContactHit;
  }) => boolean;
  reconcile: () => void;
  useRemote: () => void;
  reapply: () => void;
};
export const EventInlineEditor = forwardRef<
  EventInlineHandle,
  {
    event: EventRow;
    csrfToken: string;
    types: VenueChoice[];
    packages: VenueChoice[];
    locations: VenueChoice[];
    contacts?: { id: string; name: string }[];
    contactFieldsTarget?: HTMLElement | null;
    locked: boolean;
    canEdit: () => boolean;
    onDirtyChange: (dirty: boolean) => void;
    onInquiryState?: (state: 'saving' | 'saved' | 'error') => void;
    inPlace?: HTMLElement | null;
    onInPlaceClose?: (saved: boolean) => void;
    onChoiceState?: (key: ChoiceField, state: 'saved' | 'error') => void;
    /** The server's answer needs a decision only the whole form can show. */
    onTrouble?: () => void;
    onConfirmed: (
      row: EventRow,
      contact?: ContactHit,
      details?: ConfirmedContact[],
      known?: ContactHit[],
    ) => void;
  }
>(function EventInlineEditor(
  {
    event,
    csrfToken,
    types,
    packages,
    locations,
    contacts = [],
    contactFieldsTarget,
    locked,
    canEdit,
    onDirtyChange,
    onInquiryState,
    inPlace,
    onInPlaceClose,
    onChoiceState,
    onTrouble,
    onConfirmed,
  },
  ref,
) {
  const builtinFields = useBuiltinFields();
  const suppressed = useRef(false),
    dirtyCallback = useRef(onDirtyChange);
  dirtyCallback.current = onDirtyChange;
  const [invalid, setInvalid] = useState<string>('');
  const [schedule, setSchedule] = useState(() => ({
    eventDate: event.eventDate ?? '',
    startsAt: inputDateTime(event.startsAt, event.timeZone),
    endsAt: inputDateTime(event.endsAt, event.timeZone),
  }));
  const [scheduleKey, setScheduleKey] = useState(0);
  const [scheduleError, setScheduleError] = useState('');
  const scheduleDirty = useRef(false);
  const scheduleGroup = useRef<HTMLFieldSetElement>(null);
  const restoreScheduleFocus = useRef<string | null>(null);
  const scheduleRevision = useRef(0);
  const scheduleAssignments = useRef<{
    schedule: string;
    assignments: ScheduleAssignment[];
  } | null>(null);
  const previewRequest = useRef(0);
  const previewVersion = useRef<number | null>(null);
  const [previewValid, setPreviewValid] = useState(false);
  const [preview, setPreview] = useState<SchedulePreview | null>(null);
  const [followUnits, setFollowUnits] = useState<string[]>([]);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [proposedSchedule, setProposedSchedule] = useState<{
    eventDate: string | null;
    startsAt: string | null;
    endsAt: string | null;
  } | null>(null);
  const scheduleSubmission = useRef<{
    eventDate: string | null;
    startsAt: string | null;
    endsAt: string | null;
    revision: number;
  } | null>(null);
  const contactSearch = useContactSearch();
  const additionalSearch = useContactSearch();
  const additionalInput = useRef<HTMLInputElement>(null);
  const [knownContacts, setKnownContacts] = useState<ContactHit[]>([]);
  const latestRow = useRef(event);
  const remoteDetails = useRef<{
    version: number;
    contacts: ConfirmedContact[];
  } | null>(null);
  const removedContact = useRef<{ id: string; index: number } | null>(null);
  async function read(): Promise<EventRow> {
    const response = await fetch('/api/v1/events/' + event.id);
    if (!response.ok) throw Error('Event konnte nicht geladen werden.');
    const detail = (await response.json()) as {
      event?: unknown;
      contacts?: unknown;
    };
    if (!validEventRow(detail.event, event.id))
      throw Error('Event konnte nicht gelesen werden.');
    const contacts = detail.contacts;
    if (
      Array.isArray(contacts) &&
      contacts.every(
        (item) =>
          item &&
          [
            item.id,
            item.name,
            item.contactPerson,
            item.email,
            item.phone,
            item.mobile,
            item.role,
          ].every((value) => typeof value === 'string'),
      )
    )
      remoteDetails.current = { version: detail.event.version, contacts };
    else remoteDetails.current = null;
    latestRow.current = canonicalEventRow(detail.event);
    return latestRow.current;
  }
  async function write(input: Input, version: number): Promise<EventRow> {
    let response: Response;
    try {
      response = await fetch('/api/v1/events/' + event.id, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          ...input,
          ...(scheduleAssignments.current?.schedule ===
          JSON.stringify([input.eventDate, input.startsAt, input.endsAt])
            ? {
                assignments: scheduleAssignments.current.assignments,
                scheduleReviewed: true,
              }
            : {}),
          additionalContactIds: input.additionalContactIds.filter(
            (id) => id !== input.primaryContactId,
          ),
          version,
        }),
      });
    } catch {
      scheduleAssignments.current = null;
      throw Error(
        'Speichern nicht bestätigt. Bitte Serverstand prüfen, bevor du erneut speicherst.',
      );
    }
    if (!response.ok) {
      scheduleAssignments.current = null;
      const failure: unknown = await response.json().catch(() => null);
      if (
        response.status === 409 &&
        failure &&
        typeof failure === 'object' &&
        'error' in failure &&
        failure.error === 'reservations_need_review'
      )
        throw Error(
          'Termin kann wegen bestehender Buchungen nicht verschoben werden. Bitte zuerst die Ressourcenzuweisung prüfen; es wurde nichts automatisch geändert.',
        );
      throw Error(
        response.status === 409
          ? 'Event wurde inzwischen geändert. Bitte Serverstand prüfen.'
          : 'Speichern nicht bestätigt. Bitte Serverstand prüfen, bevor du erneut speicherst.',
      );
    }
    scheduleAssignments.current = null;
    const row: unknown = await response.json().catch(() => null);
    if (!validEventRow(row, event.id, version + 1))
      throw Error(
        'Speichern nicht bestätigt. Bitte Serverstand prüfen, bevor du erneut speicherst.',
      );
    latestRow.current = canonicalEventRow(row);
    return latestRow.current;
  }
  const save = useRecordAutosave<Input, EventRow>({
    initial: event,
    toInput: eventInput,
    write,
    read,
    rebasePatch: (patch, previous, current) => {
      if (!patch.additionalContactIds) return patch;
      const removed = new Set(
        previous.additionalContactIds.filter(
          (id) => !patch.additionalContactIds!.includes(id),
        ),
      );
      const added = patch.additionalContactIds.filter(
        (id) => !previous.additionalContactIds.includes(id),
      );
      return {
        ...patch,
        additionalContactIds: [
          ...current.additionalContactIds.filter((id) => !removed.has(id)),
          ...added.filter((id) => !current.additionalContactIds.includes(id)),
        ],
      };
    },
    onConfirmed: (row) => {
      const currentSchedule = scheduleSubmission.current;
      if (
        currentSchedule &&
        currentSchedule.eventDate === row.eventDate &&
        currentSchedule.startsAt === row.startsAt &&
        currentSchedule.endsAt === row.endsAt &&
        currentSchedule.revision === scheduleRevision.current
      ) {
        scheduleDirty.current = false;
        scheduleSubmission.current = null;
      }
      if (
        !scheduleDirty.current &&
        (schedule.eventDate !== (row.eventDate ?? '') ||
          schedule.startsAt !== inputDateTime(row.startsAt, row.timeZone) ||
          schedule.endsAt !== inputDateTime(row.endsAt, row.timeZone))
      ) {
        setSchedule({
          eventDate: row.eventDate ?? '',
          startsAt: inputDateTime(row.startsAt, row.timeZone),
          endsAt: inputDateTime(row.endsAt, row.timeZone),
        });
        setScheduleKey((value) => value + 1);
        setScheduleError('');
      }
      latestRow.current = row;
      const contact = knownContacts.find(
        (item) => item.id === row.primaryContactId,
      );
      const details =
        remoteDetails.current?.version === row.version
          ? remoteDetails.current.contacts
          : undefined;
      if (knownContacts.length)
        onConfirmed(row, contact, details, knownContacts);
      else if (details) onConfirmed(row, contact, details);
      else if (contact) onConfirmed(row, contact);
      else onConfirmed(row);
    },
  });
  function useRemote() {
    const row = save.remote;
    if (!row) return;
    scheduleSubmission.current = null;
    scheduleDirty.current = false;
    save.useRemote();
    setSchedule({
      eventDate: row.eventDate ?? '',
      startsAt: inputDateTime(row.startsAt, row.timeZone),
      endsAt: inputDateTime(row.endsAt, row.timeZone),
    });
    setScheduleKey((value) => value + 1);
    setScheduleError('');
    scheduleRevision.current += 1;
  }
  // EDIT-PLACE-01: what waits for the server before it reports back.
  const choicePending = useRef<ChoiceField | null>(null),
    placePending = useRef(false);
  const settled =
    save.status === 'idle' &&
    !save.dirty &&
    !scheduleDirty.current &&
    !preview &&
    !previewBusy;
  useEffect(() => {
    const troubled = save.status === 'paused' || save.status === 'review';
    if (!troubled && !settled) return;
    const choice = choicePending.current,
      place = placePending.current;
    choicePending.current = null;
    placePending.current = false;
    if (choice) onChoiceState?.(choice, troubled ? 'error' : 'saved');
    if (place) onInPlaceClose?.(!troubled);
    if (troubled && (choice || place)) onTrouble?.();
  });
  useEffect(() => {
    inPlace
      ?.querySelector<HTMLElement>(
        'label:not([hidden]) > :is(input, select, textarea)',
      )
      ?.focus();
  }, [inPlace]);
  const inquiryPending = useRef(false);
  useEffect(() => {
    if (!inquiryPending.current) return;
    if (save.status === 'paused' || save.status === 'review') {
      inquiryPending.current = false;
      onInquiryState?.('error');
    } else if (save.status === 'idle' && !save.dirty) {
      inquiryPending.current = false;
      onInquiryState?.('saved');
    }
  }, [save.status, save.dirty, onInquiryState]);
  useImperativeHandle(ref, () => ({
    adoptExternal: (row) => {
      if (scheduleDirty.current) return false;
      scheduleSubmission.current = null;
      return save.adoptExternal(row);
    },
    applyInquiry: (change) => {
      if (!canEdit() || save.dirty || scheduleDirty.current || locked)
        return false;
      if (change.date) {
        if (
          save.values.startsAt ||
          save.values.endsAt ||
          save.values.eventDate === change.date
        )
          return false;
        save.setField('eventDate', change.date);
        setSchedule((current) => ({ ...current, eventDate: change.date! }));
        save.commitFields(['eventDate']);
      } else if (change.venue) {
        if (save.values.venueOverride && save.values.venue === change.venue)
          return false;
        save.setField('venue', change.venue);
        save.setField('venueOverride', true);
        save.commitFields(['venue', 'venueOverride']);
      } else if (change.packageId) {
        if (save.values.packageId === change.packageId) return false;
        if (
          !packages.some(
            (item) => item.id === change.packageId && item.state === 'active',
          )
        )
          return false;
        save.setField('packageId', change.packageId);
        save.commitFields(['packageId']);
      } else if (change.contact) {
        if (
          change.contact.state !== 'active' ||
          save.values.primaryContactId === change.contact.id
        )
          return false;
        chooseContact(change.contact);
        save.commitFields(['primaryContactId', 'additionalContactIds']);
      } else return false;
      inquiryPending.current = true;
      return true;
    },
    chooseField: (key, value) => {
      const place = key === 'locationId',
        busy = save.dirty || scheduleDirty.current;
      // A new place is taken over even beside an open edit elsewhere.
      if (!canEdit() || (!place && (busy || locked))) return false;
      if (save.values[key] === value && !(place && save.values.venueOverride))
        return false;
      if (!busy) choicePending.current = key;
      onDirtyChange(true);
      // The chosen place wins over an address typed for this event alone.
      if (place) changeLocation(value);
      else save.setField(key, value);
      save.commitFields(place ? ['locationId', 'venueOverride'] : [key]);
      return true;
    },
    reconcile: () => void save.reconcile(),
    useRemote,
    reapply: save.reapply,
  }));
  useEffect(() => {
    onDirtyChange(save.dirty || scheduleDirty.current);
  });
  useEffect(() => {
    const name = restoreScheduleFocus.current;
    if (!name) return;
    restoreScheduleFocus.current = null;
    const target =
      scheduleGroup.current?.querySelector<HTMLElement>(`[name="${name}"]`) ??
      (name.endsWith('Choice')
        ? scheduleGroup.current?.querySelector<HTMLElement>(
            `[name="${name.slice(0, -'Choice'.length)}"]`,
          )
        : null) ??
      scheduleGroup.current?.querySelector<HTMLElement>('[name="eventDate"]');
    target?.focus();
  }, [scheduleKey]);
  useEffect(
    () =>
      registerUnsavedChanges(() => save.dirty || scheduleDirty.current, true),
    [save.dirty],
  );
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (!scheduleDirty.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, []);
  useEffect(() => () => dirtyCallback.current(false), []);
  type Field = keyof Input;
  function resetSchedule() {
    previewRequest.current += 1;
    setPreview(null);
    setPreviewBusy(false);
    setProposedSchedule(null);
    setFollowUnits([]);
    const current = save.values;
    setSchedule({
      eventDate: current.eventDate ?? '',
      startsAt: inputDateTime(current.startsAt, event.timeZone),
      endsAt: inputDateTime(current.endsAt, event.timeZone),
    });
    lastTimes.current = { start: '', end: '' };
    setEndKey(0);
    setExact(Boolean(current.startsAt || current.endsAt));
    setScheduleKey((value) => value + 1);
    setScheduleError('');
    scheduleDirty.current = false;
    scheduleRevision.current += 1;
    dirtyCallback.current(save.dirty);
  }
  function submitSchedule(
    proposal: {
      eventDate: string | null;
      startsAt: string | null;
      endsAt: string | null;
    },
    assignments: ScheduleAssignment[],
  ) {
    scheduleAssignments.current = assignments.length
      ? {
          schedule: JSON.stringify([
            proposal.eventDate,
            proposal.startsAt,
            proposal.endsAt,
          ]),
          assignments,
        }
      : null;
    scheduleSubmission.current = {
      ...proposal,
      revision: scheduleRevision.current,
    };
    save.setField('eventDate', proposal.eventDate);
    save.setField('startsAt', proposal.startsAt);
    save.setField('endsAt', proposal.endsAt);
    save.commitFields(['eventDate', 'startsAt', 'endsAt']);
    setPreview(null);
    setProposedSchedule(null);
    setScheduleError('');
  }
  async function loadPreview(
    proposal: {
      eventDate: string | null;
      startsAt: string | null;
      endsAt: string | null;
    },
    follow: string[],
  ) {
    const request = ++previewRequest.current;
    const revision = scheduleRevision.current;
    const version = latestRow.current.version;
    setPreviewValid(false);
    setPreviewBusy(true);
    setScheduleError('');
    try {
      const response = await fetch(
        '/api/v1/events/' + event.id + '/schedule-preview',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({
            ...proposal,
            version: latestRow.current.version,
            followUnitIds: follow,
          }),
        },
      );
      if (!response.ok) throw Error();
      const data = (await response.json()) as SchedulePreview;
      if (
        !Array.isArray(data.units) ||
        !Array.isArray(data.assignments) ||
        !Array.isArray(data.alternatives)
      )
        throw Error();
      if (
        request !== previewRequest.current ||
        revision !== scheduleRevision.current
      )
        return;
      if (version !== latestRow.current.version)
        throw Error('Event inzwischen geändert');
      previewVersion.current = version;
      setPreviewValid(true);
      if (!data.units.length) {
        submitSchedule(proposal, data.assignments);
        return;
      }
      setPreview(data);
      setProposedSchedule(proposal);
      setFollowUnits(follow);
    } catch {
      if (request === previewRequest.current)
        setScheduleError(
          'Terminprüfung fehlgeschlagen. Deine Eingabe bleibt erhalten. Bitte erneut prüfen.',
        );
    } finally {
      if (request === previewRequest.current) setPreviewBusy(false);
    }
  }
  // Moving the start moves the whole booking; the end keeps its distance.
  const lastTimes = useRef({ start: '', end: '' });
  const [endKey, setEndKey] = useState(0);
  // SCHEDULE-DAY-01: a day is enough; times are the exception.
  const [exact, setExact] = useState(Boolean(event.startsAt || event.endsAt));
  function chooseExact(value: boolean) {
    setExact(value);
    restoreScheduleFocus.current = value ? 'startsAt' : 'eventDate';
    // In place the evening is a start to correct; nothing is saved before
    // "Übernehmen". The large form saves on leaving and stays empty.
    const evening = value && inPlace ? schedule.eventDate : '';
    const times = {
      startsAt: evening && evening + 'T18:00',
      endsAt: evening && evening + 'T23:00',
    };
    lastTimes.current = { start: times.startsAt, end: times.endsAt };
    setEndKey(evening ? 1 : 0);
    setScheduleKey((current) => current + 1);
    setSchedule((current) => ({ ...current, ...times }));
    previewRequest.current += 1;
    scheduleAssignments.current = null;
    setPreview(null);
    setPreviewBusy(false);
    setProposedSchedule(null);
    setScheduleError('');
    scheduleRevision.current += 1;
    if (value && !evening) return;
    scheduleDirty.current = true;
    dirtyCallback.current(true);
  }
  function startChanged(value: string) {
    const clock = (local: string) => Date.parse(local + 'Z'),
      { start, end } = lastTimes.current,
      from = clock(start || schedule.startsAt),
      until = clock(end || schedule.endsAt),
      to = clock(value),
      moved =
        Number.isFinite(from) && Number.isFinite(until) && Number.isFinite(to)
          ? new Date(until + to - from).toISOString().slice(0, 16)
          : null;
    if (moved) {
      lastTimes.current = { start: value, end: moved };
      setEndKey((current) => current + 1);
    }
    setSchedule((current) => ({
      ...current,
      startsAt: value,
      eventDate: value.slice(0, 10),
      ...(moved ? { endsAt: moved } : {}),
    }));
    scheduleDirty.current = true;
    dirtyCallback.current(true);
  }
  function commitSchedule(group: HTMLFieldSetElement) {
    if (!canEdit()) return;
    const startInput = group.querySelector<HTMLInputElement>(
        'input[name="startsAt"]',
      ),
      endInput = group.querySelector<HTMLInputElement>('input[name="endsAt"]'),
      startChoice = group.querySelector<HTMLSelectElement>(
        'select[name="startsAtChoice"]',
      ),
      endChoice = group.querySelector<HTMLSelectElement>(
        'select[name="endsAtChoice"]',
      ),
      startLocal = startInput?.value ?? '',
      endLocal = endInput?.value ?? '';
    if (Boolean(startLocal) !== Boolean(endLocal)) {
      scheduleSubmission.current = null;
      setScheduleError('Beginn und Ende müssen gemeinsam angegeben werden.');
      return;
    }
    const start = resolveEventTime(startLocal, event.timeZone, {
        minutePrecision: true,
        originalInstant: save.values.startsAt,
        choice: (startChoice?.value ?? '') as 'earlier' | 'later' | '',
      }),
      end = resolveEventTime(endLocal, event.timeZone, {
        minutePrecision: true,
        originalInstant: save.values.endsAt,
        choice: (endChoice?.value ?? '') as 'earlier' | 'later' | '',
      });
    if (
      (start.kind !== 'unique' && start.kind !== 'empty') ||
      (end.kind !== 'unique' && end.kind !== 'empty')
    ) {
      scheduleSubmission.current = null;
      setScheduleError(
        'Bitte gültige Uhrzeiten wählen; doppelte Herbstzeiten brauchen eine bewusste Auswahl.',
      );
      return;
    }
    const startsAt = start.kind === 'unique' ? start.instant : null,
      endsAt = end.kind === 'unique' ? end.instant : null;
    if (startsAt && endsAt && Date.parse(startsAt) >= Date.parse(endsAt)) {
      scheduleSubmission.current = null;
      setScheduleError('Das Ende muss nach dem Beginn liegen.');
      return;
    }
    const eventDate = startLocal
      ? startLocal.slice(0, 10)
      : group.querySelector<HTMLInputElement>('input[name="eventDate"]')
          ?.value || null;
    if (
      eventDate === save.values.eventDate &&
      startsAt === save.values.startsAt &&
      endsAt === save.values.endsAt
    ) {
      scheduleDirty.current = false;
      scheduleSubmission.current = null;
      setScheduleError('');
      dirtyCallback.current(save.dirty);
      return;
    }
    if (preview || previewBusy) return;
    void loadPreview({ eventDate, startsAt, endsAt }, []);
  }
  function changeLocation(id: string | null) {
    onDirtyChange(true);
    save.setField('locationId', id);
    save.setField('venueOverride', false);
  }
  function field(keys: Field[], key: Field) {
    return {
      onChange: (
        e: React.ChangeEvent<
          HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
        >,
      ) => {
        if (!canEdit()) return;
        setInvalid('');
        if (key === 'locationId') {
          changeLocation(e.currentTarget.value || null);
          return;
        }
        onDirtyChange(true);
        if (key === 'venue') {
          const venue = venuePayload(e.currentTarget.value, true);
          save.setField('venue', venue.venue ?? '');
          save.setField('venueOverride', true);
        } else
          save.setField(
            key,
            (e.currentTarget.value ||
              (key === 'eventTypeId' || key === 'packageId'
                ? null
                : '')) as never,
          );
      },
      onBlur: (
        e: React.FocusEvent<
          HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
        >,
      ) => {
        if (suppressed.current) {
          suppressed.current = false;
          return;
        }
        if (!canEdit()) return;
        if (
          !e.currentTarget.checkValidity() ||
          (key === 'name' && !e.currentTarget.value.trim())
        ) {
          setInvalid(String(key));
          return;
        }
        setInvalid('');
        save.commitFields(keys);
      },
      onKeyDown: (
        e: React.KeyboardEvent<
          HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
        >,
      ) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.stopPropagation();
        suppressed.current = true;
        setInvalid('');
        save.cancelFields(keys);
        e.currentTarget.blur();
      },
    };
  }
  const choices = (rows: VenueChoice[], selected: string | null) =>
    rows
      .filter((row) => row.state === 'active' || row.id === selected)
      .map((row) => (
        <option key={row.id} value={row.id}>
          {row.name}
        </option>
      ));
  function chooseContact(hit: ContactHit | null) {
    if (!canEdit()) return;
    // DESIGN-72: the creation notice describes the assignment; a new choice
    // makes it untrue, so it leaves the screen with the change.
    setCreatedNotice('');
    onDirtyChange(true);
    const additional = [...save.values.additionalContactIds];
    if (removedContact.current) {
      additional.splice(
        removedContact.current.index,
        0,
        removedContact.current.id,
      );
      removedContact.current = null;
    }
    const index = hit ? additional.indexOf(hit.id) : -1;
    if (hit && index >= 0) {
      additional.splice(index, 1);
      removedContact.current = { id: hit.id, index };
    }
    save.setField('primaryContactId', hit?.id ?? null);
    save.setField('additionalContactIds', additional);
    if (hit)
      setKnownContacts((current) => [
        ...current.filter((item) => item.id !== hit.id),
        hit,
      ]);
  }
  const selectedContact =
    knownContacts.find((item) => item.id === save.values.primaryContactId) ??
    (contacts.find((item) => item.id === save.values.primaryContactId)
      ? {
          ...contacts.find((item) => item.id === save.values.primaryContactId)!,
          state: 'unknown',
        }
      : null);
  // DESIGN-71 (Nutzerwunsch): the record creates its primary contact through
  // the one shared contact form and assigns the stored row directly.
  const [creatingContact, setCreatingContact] = useState(false);
  const [createdNotice, setCreatedNotice] = useState('');
  function assignCreatedContact(row: {
    id: string;
    name: string;
    state: string;
  }) {
    setCreatingContact(false);
    onDirtyChange(true);
    save.setField('primaryContactId', row.id);
    save.setField(
      'additionalContactIds',
      save.values.additionalContactIds.filter((id) => id !== row.id),
    );
    void save.commitFields(['primaryContactId', 'additionalContactIds']);
    setKnownContacts((current) => [
      ...current.filter((item) => item.id !== row.id),
      { id: row.id, name: row.name, state: row.state },
    ]);
    setCreatedNotice('Kontakt angelegt und als Hauptkontakt zugeordnet.');
  }
  const availableAdditional = additionalSearch.hits.filter(
    (hit) =>
      hit.id !== save.values.primaryContactId &&
      !save.values.additionalContactIds.includes(hit.id),
  );
  // Focus and errors stay with the one group; only its place on screen moves.
  function placed(content: ReactNode) {
    return inPlace
      ? createPortal(
          <fieldset
            disabled={locked}
            className="event-inline-fields event-in-place"
          >
            <legend className="sr-only">Termin ändern</legend>
            {content}
          </fieldset>,
          inPlace,
        )
      : content;
  }
  const inPlaceActions = (apply: () => void, cancel: () => void) => (
    <div className="event-in-place-actions">
      <button type="button" className="secondary-action" onClick={cancel}>
        Abbrechen
      </button>
      <button
        type="button"
        className="primary-action"
        disabled={previewBusy || save.status === 'saving'}
        onClick={apply}
      >
        Übernehmen
      </button>
    </div>
  );
  const place = locations.find((row) => row.id === save.values.locationId);
  const venue = initialVenueText(save.values, place);
  function displayValue(
    key: keyof typeof editableLabels,
    value: Input[keyof Input],
  ) {
    if (key === 'venueOverride')
      return value ? 'Individuelle Anschrift' : 'Gespeicherter Ort';
    const choices =
      key === 'eventTypeId'
        ? types
        : key === 'packageId'
          ? packages
          : key === 'locationId'
            ? locations
            : [];
    if (typeof value === 'string' && choices.length)
      return choices.find((choice) => choice.id === value)?.name ?? value;
    return value === null || value === '' ? 'Leer' : String(value);
  }
  const contactFields = (
    <>
      <fieldset disabled={locked} className="event-contact-fields">
        <legend className="sr-only">Kontakte zuordnen</legend>
        <fieldset
          aria-label="Hauptkontakt"
          onBlur={(event) => {
            if (
              event.currentTarget.contains(event.relatedTarget as Node | null)
            )
              return;
            if (!canEdit()) return;
            removedContact.current = null;
            save.commitFields(['primaryContactId', 'additionalContactIds']);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            removedContact.current = null;
            save.cancelFields(['primaryContactId', 'additionalContactIds']);
            contactSearch.reset();
          }}
        >
          <legend>Hauptkontakt</legend>
          <ContactPicker
            search={contactSearch}
            idPrefix="event-inline"
            label="Hauptkontakt suchen"
            value={save.values.primaryContactId ?? ''}
            selected={selectedContact}
            hiddenName="primaryContactId"
            onSelect={chooseContact}
            onClear={() => chooseContact(null)}
            onCreate={() => {
              if (!canEdit()) return;
              setCreatedNotice('');
              setCreatingContact(true);
            }}
          />
          <InlineSaveState state={save.fieldStatus(['primaryContactId'])} />
          {createdNotice && <p role="status">{createdNotice}</p>}
        </fieldset>
        <fieldset
          aria-label="Weitere Kontakte"
          onBlur={(event) => {
            if (
              event.currentTarget.contains(
                event.relatedTarget as Node | null,
              ) ||
              !canEdit()
            )
              return;
            save.commitFields(['additionalContactIds']);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            save.cancelFields(['additionalContactIds']);
            additionalSearch.reset();
          }}
        >
          <legend>Weitere Kontakte</legend>
          <InlineSaveState state={save.fieldStatus(['additionalContactIds'])} />
          {save.values.additionalContactIds.length === 0 ? (
            <p>Keine weiteren Kontakte zugeordnet.</p>
          ) : (
            <ul>
              {save.values.additionalContactIds.map((id) => {
                const name =
                  knownContacts.find((item) => item.id === id)?.name ??
                  contacts.find((item) => item.id === id)?.name ??
                  'Zugeordneter Kontakt';
                return (
                  <li key={id}>
                    {name}{' '}
                    <button
                      type="button"
                      className="tertiary-action"
                      aria-label={`${name} entfernen`}
                      onClick={() => {
                        if (!canEdit()) return;
                        additionalInput.current?.focus();
                        onDirtyChange(true);
                        save.setField(
                          'additionalContactIds',
                          save.values.additionalContactIds.filter(
                            (item) => item !== id,
                          ),
                        );
                      }}
                    >
                      Entfernen
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <label>
            Weitere Kontakte suchen
            <input
              ref={additionalInput}
              type="search"
              maxLength={200}
              autoComplete="off"
              value={additionalSearch.query}
              onChange={(event) =>
                additionalSearch.search(event.currentTarget.value)
              }
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.preventDefault();
              }}
            />
          </label>
          {additionalSearch.state === 'loading' && (
            <p role="status">Kontakte werden gesucht …</p>
          )}
          {additionalSearch.state === 'failed' && (
            <p role="status">
              Kontakte konnten nicht gesucht werden. Die bisherige Auswahl
              bleibt bestehen.
            </p>
          )}
          {additionalSearch.state === 'ready' &&
            availableAdditional.length === 0 && (
              <p role="status">Keine weiteren Kontakte gefunden.</p>
            )}
          {save.values.additionalContactIds.length >= 50 && (
            <p role="status">Maximal 50 weitere Kontakte möglich.</p>
          )}
          <ul
            className="contact-picker-hits"
            aria-label="Weitere Kontakte gefunden"
          >
            {availableAdditional.slice(0, contactHitLimit).map((hit) => (
              <li key={hit.id}>
                <button
                  type="button"
                  className="contact-picker-hit"
                  disabled={
                    hit.state !== 'active' ||
                    save.values.additionalContactIds.length >= 50
                  }
                  onClick={() => {
                    if (!canEdit()) return;
                    additionalInput.current?.focus();
                    onDirtyChange(true);
                    setKnownContacts((current) => [
                      ...current.filter((item) => item.id !== hit.id),
                      hit,
                    ]);
                    save.setField('additionalContactIds', [
                      ...save.values.additionalContactIds,
                      hit.id,
                    ]);
                  }}
                >
                  <span className="contact-picker-name">{hit.name}</span>
                  <span className="contact-picker-detail">
                    {contactLine(hit)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </fieldset>
      </fieldset>
      {creatingContact && (
        <ContactDialog
          csrfToken={csrfToken}
          idPrefix="event-inline-create"
          onUseExisting={assignCreatedContact}
          onClose={() => setCreatingContact(false)}
          onSaved={assignCreatedContact}
        />
      )}
    </>
  );
  return (
    <section aria-label="Eventstammdaten direkt bearbeiten">
      <h4>Eventstammdaten bearbeiten</h4>
      {contactFieldsTarget && createPortal(contactFields, contactFieldsTarget)}
      <p>
        Änderungen werden beim Verlassen eines Feldes gespeichert. Escape
        verwirft die aktuelle Eingabe.
      </p>
      <fieldset disabled={locked} className="event-inline-fields">
        <legend className="sr-only">Eventstammdaten</legend>
        {placed(
          <fieldset
            key={'schedule:' + scheduleKey}
            ref={scheduleGroup}
            aria-label="Termin"
            onChange={(event) => {
              const target = event.target;
              if (
                target instanceof HTMLInputElement ||
                target instanceof HTMLSelectElement
              ) {
                previewRequest.current += 1;
                scheduleAssignments.current = null;
                setPreviewValid(false);
                setPreview(null);
                setPreviewBusy(false);
                setProposedSchedule(null);
                setFollowUnits([]);
              }
              if (
                !(target instanceof HTMLInputElement) &&
                !(target instanceof HTMLSelectElement)
              )
                return;
              if (
                target instanceof HTMLSelectElement &&
                target.name.endsWith('Choice')
              ) {
                scheduleDirty.current = true;
                setSchedule((current) => ({ ...current }));
                scheduleRevision.current += 1;
                dirtyCallback.current(true);
                return;
              }
              if (target.name === 'eventDate') {
                setSchedule((current) => ({
                  ...current,
                  eventDate: target.value,
                }));
              } else if (target.name === 'startsAt') {
                setSchedule((current) => ({
                  ...current,
                  startsAt: target.value,
                  eventDate: target.value.slice(0, 10),
                }));
              } else if (target.name === 'endsAt') {
                setSchedule((current) => ({
                  ...current,
                  endsAt: target.value,
                }));
              }
              scheduleDirty.current = true;
              scheduleRevision.current += 1;
              dirtyCallback.current(true);
            }}
            onBlur={(event) => {
              if (
                event.currentTarget.contains(event.relatedTarget as Node | null)
              )
                return;
              // In place „Übernehmen“ decides, not the next tap elsewhere.
              if (inPlace) return;
              if (scheduleDirty.current) commitSchedule(event.currentTarget);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || event.nativeEvent.isComposing)
                return;
              event.preventDefault();
              event.stopPropagation();
              restoreScheduleFocus.current =
                event.target instanceof HTMLElement
                  ? event.target.getAttribute('name')
                  : null;
              save.cancelFields(['eventDate', 'startsAt', 'endsAt']);
              resetSchedule();
              if (inPlace) onInPlaceClose?.(false);
            }}
          >
            <legend>
              Termin
              <InlineSaveState
                state={
                  scheduleDirty.current
                    ? 'pending'
                    : save.fieldStatus(['eventDate', 'startsAt', 'endsAt'])
                }
              />
            </legend>
            <label hidden={Boolean(schedule.startsAt)}>
              Eventdatum
              <input
                name="eventDate"
                type="date"
                value={schedule.eventDate}
                readOnly={Boolean(schedule.startsAt)}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setSchedule((current) => ({
                    ...current,
                    eventDate: value,
                  }));
                }}
              />
            </label>
            {exact && (
              <>
                <EventTimeField
                  minutePrecision
                  key={'start:' + scheduleKey}
                  start={endKey ? schedule.startsAt : undefined}
                  name="startsAt"
                  label="Terminbeginn"
                  timeZone={event.timeZone}
                  instant={save.values.startsAt}
                  idPrefix="event-inline-schedule"
                  onChange={startChanged}
                />
                <EventTimeField
                  minutePrecision
                  key={'end:' + scheduleKey + ':' + endKey}
                  start={endKey ? schedule.endsAt : undefined}
                  name="endsAt"
                  label="Terminende"
                  timeZone={event.timeZone}
                  instant={save.values.endsAt}
                  idPrefix="event-inline-schedule"
                  onChange={(value) => {
                    lastTimes.current = {
                      start: schedule.startsAt,
                      end: value,
                    };
                    setSchedule((current) => ({ ...current, endsAt: value }));
                    scheduleDirty.current = true;
                    dirtyCallback.current(true);
                  }}
                />
              </>
            )}
            {!preview && (
              <button
                type="button"
                className="tertiary-action event-schedule-mode"
                onClick={() => chooseExact(!exact)}
              >
                {exact ? 'Nur Datum angeben' : 'Genauen Zeitraum angeben'}
              </button>
            )}
            {/* DESIGN-99: a hint appears where it applies, not permanently. */}
            {exact && !schedule.startsAt && !schedule.endsAt && (
              <p className="event-panel-hint">
                Ohne Beginn und Ende gilt der ganze Tag.
              </p>
            )}
            {previewBusy && <p role="status">Ressourcen werden geprüft …</p>}
            {preview && proposedSchedule && (
              <section
                aria-label="Terminänderung prüfen"
                className="schedule-preview"
              >
                <h5>Terminänderung prüfen</h5>
                <p>
                  Die bisherigen Reservierungen bleiben bis zur Übernahme
                  bestehen.
                </p>
                <ul>
                  {preview.units.map((unit) => (
                    <li key={unit.unitId}>
                      <strong>
                        {unit.name} · Einheit {unit.ordinal}
                      </strong>
                      {unit.periodSource === 'manual' &&
                      unit.beforeStart === unit.startsAt &&
                      unit.beforeEnd === unit.endsAt ? (
                        <p>
                          Eigene Zeiten bleiben{' '}
                          {formatPreviewTime(unit.startsAt, event.timeZone)} –{' '}
                          {formatPreviewTime(unit.endsAt, event.timeZone)}
                        </p>
                      ) : (
                        <>
                          <p>
                            Vorher{' '}
                            {formatPreviewTime(
                              unit.beforeStart,
                              event.timeZone,
                            )}{' '}
                            –{' '}
                            {formatPreviewTime(unit.beforeEnd, event.timeZone)}
                          </p>
                          <p>
                            Nachher{' '}
                            {formatPreviewTime(unit.startsAt, event.timeZone)} –{' '}
                            {formatPreviewTime(unit.endsAt, event.timeZone)}
                          </p>
                        </>
                      )}
                      <p>
                        Puffer {unit.beforeDays}{' '}
                        {unit.beforeDays === 1 ? 'Tag' : 'Tage'} vorher,{' '}
                        {unit.afterDays} {unit.afterDays === 1 ? 'Tag' : 'Tage'}{' '}
                        nachher
                      </p>
                      {unit.periodSource === 'manual' && (
                        <label>
                          <input
                            type="checkbox"
                            checked={followUnits.includes(unit.unitId)}
                            disabled={previewBusy}
                            onChange={(e) => {
                              e.stopPropagation();
                              const next = e.target.checked
                                ? [...followUnits, unit.unitId]
                                : followUnits.filter(
                                    (id) => id !== unit.unitId,
                                  );
                              void loadPreview(proposedSchedule, next);
                            }}
                          />
                          Neue Eventzeiten statt eigener Zeiten verwenden
                        </label>
                      )}
                      {!unit.available && (
                        <p role="alert">
                          Einheit nicht verfügbar
                          {unit.reason
                            ? ' · ' +
                              ({
                                invalid_period: 'Zeitfenster ungültig',
                                unit_unavailable:
                                  'Einheit gesperrt oder inaktiv',
                                import_review_required:
                                  'Importprüfung steht aus',
                              }[unit.reason] ??
                                'Bitte Ressourcenzuweisung prüfen')
                            : ''}
                          .
                        </p>
                      )}
                      {unit.conflicts.map((conflict, index) => (
                        <p key={index}>
                          {conflict.state === 'hold'
                            ? 'Unverbindliche Überschneidung'
                            : 'Überschneidung'}{' '}
                          {formatPreviewTime(conflict.startsAt, event.timeZone)}{' '}
                          – {formatPreviewTime(conflict.endsAt, event.timeZone)}
                        </p>
                      ))}
                    </li>
                  ))}
                </ul>
                {preview.alternatives.length > 0 && (
                  <p>
                    Mögliche Alternativen{' '}
                    {preview.alternatives
                      .map((unit) => unit.name + ' · Einheit ' + unit.ordinal)
                      .join(', ')}
                    . Änderungen erfolgen in der Ressourcenzuweisung.
                  </p>
                )}
                <div className="schedule-preview-actions">
                  <button
                    type="button"
                    disabled={
                      previewBusy ||
                      !previewValid ||
                      preview.units.some((unit) => !unit.available)
                    }
                    onClick={() => {
                      if (
                        previewVersion.current !== latestRow.current.version
                      ) {
                        void loadPreview(proposedSchedule, followUnits);
                        return;
                      }
                      submitSchedule(proposedSchedule, preview.assignments);
                    }}
                  >
                    Termin übernehmen
                  </button>
                  {!previewValid && !previewBusy && (
                    <button
                      className="secondary-action"
                      type="button"
                      onClick={() =>
                        void loadPreview(proposedSchedule, followUnits)
                      }
                    >
                      Prüfung wiederholen
                    </button>
                  )}
                  <button
                    className="secondary-action"
                    type="button"
                    onClick={() => {
                      previewRequest.current += 1;
                      setPreview(null);
                      setPreviewBusy(false);
                      setProposedSchedule(null);
                    }}
                  >
                    Zurück zur Eingabe
                  </button>
                </div>
              </section>
            )}
            {scheduleError && !preview && !inPlace && (
              /* DESIGN-77: a retry names the quiet tier like every other
               retry in the admin (H036). */
              <button
                type="button"
                className="tertiary-action"
                onClick={() => commitSchedule(scheduleGroup.current!)}
              >
                Erneut prüfen
              </button>
            )}
            {scheduleError && <p role="alert">{scheduleError}</p>}
            {inPlace &&
              !preview &&
              inPlaceActions(
                () => {
                  placePending.current = true;
                  commitSchedule(scheduleGroup.current!);
                  if (!scheduleDirty.current) {
                    placePending.current = false;
                    onInPlaceClose?.(false);
                  }
                },
                () => {
                  placePending.current = false;
                  resetSchedule();
                  onInPlaceClose?.(false);
                },
              )}
          </fieldset>,
        )}
        <div className="inline-field">
          <label>
            Eventname
            <input
              value={save.values.name}
              required
              maxLength={200}
              aria-invalid={invalid === 'name'}
              {...field(['name'], 'name')}
            />
          </label>
          <InlineSaveState state={save.fieldStatus(['name'])} />
        </div>
        {contactFieldsTarget === undefined && contactFields}
        <div className="inline-field">
          <label>
            Eventart
            <select
              value={save.values.eventTypeId ?? ''}
              {...field(['eventTypeId'], 'eventTypeId')}
            >
              <option value="">Noch offen</option>
              {choices(types, save.values.eventTypeId)}
            </select>
          </label>
          <InlineSaveState state={save.fieldStatus(['eventTypeId'])} />
        </div>
        <div className="inline-field" hidden={builtinFields.package.hidden}>
          <label>
            {builtinFields.package.label}
            <select
              value={save.values.packageId ?? ''}
              {...field(['packageId'], 'packageId')}
            >
              <option value="">Noch offen</option>
              {choices(packages, save.values.packageId)}
            </select>
          </label>
          <InlineSaveState state={save.fieldStatus(['packageId'])} />
        </div>
        <div className="inline-field" hidden={builtinFields.source.hidden}>
          <label>
            {builtinFields.source.label}
            <input
              value={save.values.source}
              maxLength={200}
              {...field(['source'], 'source')}
            />
          </label>
          <InlineSaveState state={save.fieldStatus(['source'])} />
        </div>
        <div className="inline-field">
          <label>
            Gespeicherter Ort
            <select
              value={save.values.locationId ?? ''}
              {...field(['locationId', 'venueOverride'], 'locationId')}
            >
              <option value="">Kein gespeicherter Ort</option>
              {choices(locations, save.values.locationId)}
            </select>
          </label>
          <InlineSaveState
            state={save.fieldStatus(['locationId', 'venueOverride'])}
          />
        </div>
        {save.values.locationId && save.values.venueOverride && (
          <button
            type="button"
            className="secondary-action"
            onClick={() => {
              if (!canEdit()) return;
              onDirtyChange(true);
              save.setField('venueOverride', false);
              save.commitFields(['venueOverride']);
            }}
          >
            Gespeicherten Ort verwenden
          </button>
        )}
        <div className="inline-field">
          <label>
            Individuelle Anschrift
            <textarea
              value={venue}
              maxLength={venueMaxLength}
              {...field(['venue', 'venueOverride'], 'venue')}
            />
          </label>
          <InlineSaveState
            state={save.fieldStatus(['venue', 'venueOverride'])}
          />
          {save.values.locationId && !save.values.venueOverride && (
            <p className="event-panel-hint">
              Folgt dem gespeicherten Ort, bis du sie änderst.
            </p>
          )}
        </div>
        <div className="inline-field">
          <label>
            Beschreibung
            <textarea
              value={save.values.description}
              maxLength={4000}
              {...field(['description'], 'description')}
            />
          </label>
          <InlineSaveState state={save.fieldStatus(['description'])} />
        </div>
      </fieldset>
      {invalid && <p role="alert">Bitte das markierte Feld prüfen.</p>}
      <p role="status">
        {save.status === 'saving'
          ? 'Wird gespeichert …'
          : save.status === 'checking'
            ? 'Aktueller Stand wird geladen …'
            : save.status === 'idle'
              ? save.dirty
                ? 'Eingaben noch nicht gespeichert.'
                : 'Alle Änderungen gespeichert.'
              : ''}
      </p>
      {save.status === 'paused' && (
        <div role="alert">
          <p>{save.error}</p>
          <button
            type="button"
            className="secondary-action"
            onClick={() => void save.reconcile()}
          >
            Aktuellen Stand laden
          </button>
        </div>
      )}
      {save.status === 'review' && save.remote && (
        <div>
          <p>
            Der aktuelle Stand unterscheidet sich von deiner Eingabe. Bitte
            auswählen:
          </p>
          <dl>
            {(Object.keys(editableLabels) as (keyof typeof editableLabels)[])
              .filter(
                (key) =>
                  JSON.stringify(save.values[key]) !==
                  JSON.stringify(save.remote![key]),
              )
              .map((key) => (
                <div key={key}>
                  <dt>{editableLabels[key]}</dt>
                  <dd>
                    Deine Eingabe: {displayValue(key, save.values[key])};
                    Serverstand: {displayValue(key, save.remote![key])}
                  </dd>
                </div>
              ))}
          </dl>
          <button
            type="button"
            className="secondary-action"
            onClick={() => {
              if (window.confirm('Deine ungespeicherten Änderungen verwerfen?'))
                useRemote();
            }}
          >
            Serverstand übernehmen
          </button>
          <button
            type="button"
            className="secondary-action"
            onClick={save.reapply}
          >
            Meine abgeschlossenen Änderungen anwenden
          </button>
        </div>
      )}
    </section>
  );
});
