import { addressFormSuffix } from './contact-links.js';
import { EventViewNavigation } from './EventViewNavigation.js';
import { useBuiltinFields } from './EventFields.js';
import { Snackbar } from './Snackbar.js';
import {
  menuPanelProps,
  menuRendered,
  menuToggleProps,
  rowMenuState,
} from './popover-menu.js';
import { EventDetails, type Area } from './EventDetails.js';
import { ModalDialog } from './ModalDialog.js';
import { stateLabel, type EventState } from './EventStatesPanel.js';
import {
  useUrlSearch,
  updateUrlSearch,
  eventQuery,
  emptyEventFilters,
} from './url-state.js';
import { useEffect, useState, useRef, type FormEvent } from 'react';
import { localDateTime, resolveEventTime } from './event-time.js';
import {
  calendarDayNumber,
  calendarMonthShort,
  calendarWeekdayShort,
  eventDateLabel,
} from './calendar-range.js';
import { EventTimeField } from './EventTimeField.js';
import { EventCreateDialog } from './EventCreateDialog.js';
import { ContactDialog } from './ContactDialog.js';
import {
  ContactPicker,
  useContactSearch,
  type ContactHit,
} from './ContactPicker.js';
import {
  initialVenueText,
  legacyPlaceText,
  shownVenue,
  venueMaxLength,
  venuePayload,
  type VenueChoice,
} from './venue.js';
import { useAutoRefresh } from './auto-refresh.js';
import {
  activeDatePreset,
  activeFilterCriteria,
  datePresetRange,
  datePresets,
  emptyFilterCounts,
  monthGroups,
  type FilterCounts,
  type PresetId,
  selectedStatuses,
  statusesParam,
} from './event-filters.js';
type Choice = VenueChoice;
// BKP007.3: the six event filter values exist twice by design. The applied
// copy lives in the URL (the column writes it per choice), the sheet edits a
// local draft of the same shape and commits it once.
type FilterValues = typeof emptyEventFilters;
function appliedFilterValues(search: string): FilterValues {
  const source = new URLSearchParams(search),
    values = { ...emptyEventFilters };
  for (const key of Object.keys(emptyEventFilters) as (keyof FilterValues)[])
    values[key] = source.get(key) ?? '';
  return values;
}
export type EventRow = {
  id: string;
  version: number;
  name: string;
  status: string;
  eventTypeId: string | null;
  packageId: string | null;
  locationId: string | null;
  venue: string | null;
  venueOverride: boolean;
  primaryContactId: string | null;
  additionalContactIds: string[];
  source: string;
  eventDate: string | null;
  startsAt: string | null;
  endsAt: string | null;
  timeZone: string;
  description: string;
  notesHtml: string;
  // QW2: the reason of a cancelled event; absent on an older cached answer.
  cancellationReasonId?: string | null;
  // STATUS-01: the tenant status on top of `status`; NULL = first of the base.
  stateId?: string | null;
  // BKP014.2: additive projection of the units the event holds. Absent on a
  // cached answer from before the field existed, which reads as no assignment.
  resources?: EventResources;
};
export type EventResourceUnit = {
  unitId: string;
  name: string;
  code: string;
  ordinal: number;
  state: 'hold' | 'booked';
  stale: boolean;
  unitEnabled: boolean;
  resourceState: string;
  resourceBlocked: boolean;
  conflict: boolean;
};
export type EventResources = {
  units: EventResourceUnit[];
  assigned: number;
  booked: number;
  hold: number;
  conflict: boolean;
};
type Status = { code: string; label: string };

// BKP007: the filter panel is one form with one URL writer; only its frame
// changes — a fixed context column on wide screens, a modal sheet below. The
// query mirrors the stylesheet breakpoint; an environment without matchMedia
// keeps the column.
function useWideFilterLayout() {
  const [wide, setWide] = useState(
    () =>
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(min-width: 1024px)').matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const viewport = window.matchMedia('(min-width: 1024px)');
    const changed = () => setWide(viewport.matches);
    viewport.addEventListener('change', changed);
    return () => viewport.removeEventListener('change', changed);
  }, []);
  return wide;
}
// BKP014.1: the overview row uses the date, written status and effective place
// already present in the event projection; nothing is inferred here.
export function eventCardTime(
  event: {
    eventDate: string | null;
    startsAt: string | null;
    endsAt: string | null;
  },
  localTime: (instant: string) => string,
) {
  if (!event.eventDate) return '';
  if (event.startsAt && event.endsAt)
    return localTime(event.startsAt) + '–' + localTime(event.endsAt) + ' Uhr';
  if (event.startsAt) return 'ab ' + localTime(event.startsAt) + ' Uhr';
  // The stored schedule decides; a date-only booking keeps its honest label.
  return eventDateLabel(event) ?? '';
}
// BKP014.2: the card names the stored units in the wording of the assignment
// view. Three rules keep it honest: an unanswered assignment says so, a lapsed
// hold and a retired unit are marked instead of reading current, and an overlap
// is only named when the server found two stored reservations intersecting.
// Nothing here claims availability.
function validResources(value: unknown): value is EventResources {
  if (!value || typeof value !== 'object') return false;
  const data = value as EventResources;
  return (
    Array.isArray(data.units) &&
    ['assigned', 'booked', 'hold'].every(
      (key) =>
        Number.isSafeInteger(data[key as 'assigned' | 'booked' | 'hold']) &&
        data[key as 'assigned' | 'booked' | 'hold'] >= 0,
    ) &&
    typeof data.conflict === 'boolean' &&
    data.units.every(
      (unit) =>
        unit &&
        typeof unit.unitId === 'string' &&
        typeof unit.name === 'string' &&
        typeof unit.code === 'string' &&
        Number.isSafeInteger(unit.ordinal) &&
        (unit.state === 'hold' || unit.state === 'booked') &&
        typeof unit.stale === 'boolean' &&
        typeof unit.unitEnabled === 'boolean' &&
        typeof unit.resourceState === 'string' &&
        typeof unit.resourceBlocked === 'boolean' &&
        typeof unit.conflict === 'boolean',
    )
  );
}
export function eventResourcesText(resources?: EventResources): string {
  if (!resources?.units.length) return 'Noch keine Ressource';
  const units = resources.units.map((unit) => {
    const marks: string[] = [];
    if (unit.stale) marks.push('(abgelaufen)');
    if (unit.resourceState === 'archived') marks.push('(archiviert)');
    else if (unit.resourceState !== 'active' || !unit.unitEnabled)
      marks.push('(inaktiv)');
    if (unit.resourceBlocked) marks.push('(gesperrt)');
    const stated =
      unit.name +
      ' · Einheit ' +
      unit.ordinal +
      ' · ' +
      (unit.state === 'booked' ? 'Gebucht' : 'Vormerkung');
    // The marks qualify the stated fact; they never replace it.
    return marks.length ? stated + ' ' + marks.join(' ') : stated;
  });
  const text = units.join(', ');
  return resources.conflict ? text + ' · Überschneidung offen' : text;
}
export function EventPanel({
  csrfToken,
  revision = 0,
  showHeading = true,
  showViewNavigation = true,
}: {
  csrfToken: string;
  revision?: number;
  showHeading?: boolean;
  showViewNavigation?: boolean;
}) {
  const builtinFields = useBuiltinFields();
  const [now, setNow] = useState(() => new Date().toISOString());
  const wide = useWideFilterLayout();
  const urlSearch = useUrlSearch(),
    filters = new URLSearchParams(urlSearch),
    currentSearch = useRef(urlSearch),
    sequence = useRef(0),
    saving = useRef(false),
    removedMutation = useRef(false),
    editor = useRef<HTMLDetailsElement>(null),
    editForm = useRef<HTMLFormElement>(null),
    createTrigger = useRef<HTMLButtonElement>(null),
    createReturnFocus = useRef<HTMLElement | null>(null),
    editReturnFocus = useRef<HTMLElement | null>(null),
    filterDrawer = useRef<HTMLDialogElement>(null),
    filterTrigger = useRef<HTMLButtonElement>(null),
    filterSearch = useRef<HTMLInputElement>(null),
    eventResults = useRef<HTMLDivElement>(null),
    rangeDetails = useRef<HTMLDetailsElement>(null);
  currentSearch.current = urlSearch;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  // BKP007.3: the sheet's own filter copy. `null` means "no sheet open"; it is
  // taken from the applied URL on open and thrown away on close.
  const [filterDraft, setFilterDraft] = useState<FilterValues | null>(null);
  const [rows, setRows] = useState<EventRow[]>([]),
    [removedRows, setRemovedRows] = useState<
      {
        id: string;
        name: string;
        status: string;
        eventDate: string | null;
        version: number;
        deletedAt: string;
      }[]
    >([]),
    [viewingRemoved, setViewingRemoved] = useState(false),
    [removedBusy, setRemovedBusy] = useState(false),
    // BKP007.2: the two filter counters are the server's tenant-wide aggregate of
    // this answer, not a count of the loaded rows.
    [counts, setCounts] = useState<FilterCounts>(emptyFilterCounts),
    [draft, setDraft] = useState<EventRow | null>(null),
    [editing, setEditing] = useState(false),
    [detailId, setDetailId] = useState<string | null>(null),
    [timeZone, setTimeZone] = useState(''),
    [types, setTypes] = useState<Choice[]>([]),
    [packages, setPackages] = useState<Choice[]>([]),
    [locations, setLocations] = useState<Choice[]>([]),
    [venue, setVenue] = useState(''),
    [venueEdited, setVenueEdited] = useState(false),
    [contacts, setContacts] = useState<Choice[]>([]),
    [statuses, setStatuses] = useState<Status[]>([]),
    // STATUS-01: optional; without it every label falls back to the base.
    [states, setStates] = useState<EventState[]>([]),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [loadFailed, setLoadFailed] = useState(false),
    [reloadWarning, setReloadWarning] = useState(false),
    [creating, setCreating] = useState(false),
    [createInitial, setCreateInitial] = useState<EventRow | null>(null),
    [dateDerived, setDateDerived] = useState(false),
    [eventStatus, setEventStatus] = useState('inquiry'),
    [eventDate, setEventDate] = useState(''),
    [primaryContactId, setPrimaryContactId] = useState(''),
    [additionalContactIds, setAdditionalContactIds] = useState<string[]>([]),
    [scheduleErrors, setScheduleErrors] = useState<{
      startsAt?: string;
      endsAt?: string;
      eventDate?: string;
    }>({});
  // DESIGN-64 (Nr. 29): the restore confirmation is a dialog of its own that
  // names the affected event; after a confirmed restore, "Ressourcen prüfen"
  // opens the record in its resources area.
  const [restoreTarget, setRestoreTarget] = useState<{
    row: (typeof removedRows)[number];
    trigger: HTMLElement;
  } | null>(null);
  const [restoreCheck, setRestoreCheck] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [openArea, setOpenArea] = useState<Area | null>(null);
  // BKP012.2: the main contact is chosen through the same search the create
  // dialog uses; the contact form is a view inside the editor, never a second
  // dialog level.
  const contactSearch = useContactSearch();
  const detailIdRef = useRef<string | null>(null);
  // UX-Prüfung Nr. 35 (DESIGN-70): the browser back must hand the keyboard
  // focus back to the hit that opened the record, like the panel's own
  // "Zurück" action already does.
  const detailReturnFocus = useRef<HTMLElement | null>(null);
  const openGroup = useRef<{ id: string; eventDate: string | null } | null>(
    null,
  );
  detailIdRef.current = detailId;
  const resourceProjectionSequence = useRef(0);
  const resourceProjectionActive = useRef<number | null>(null);
  const [resourceProjections, setResourceProjections] = useState<
    Record<string, { version: number; resources?: EventResources }>
  >({});
  const recordDirty = useRef(false);
  const deferredList = useRef(false);
  const [view, setView] = useState<'event' | 'contact'>('event'),
    [pickedContact, setPickedContact] = useState<ContactHit | null>(null),
    [pickerFocus, setPickerFocus] = useState(0),
    // Rows the operator created here are not in the panel's list yet.
    [createdContacts, setCreatedContacts] = useState<ContactHit[]>([]);
  async function refresh() {
    const current = ++sequence.current;
    const projectionRevision = resourceProjectionSequence.current;
    const projectionWasActive = resourceProjectionActive.current !== null;
    setLoading(true);
    setLoadFailed(false);
    try {
      const responses = await Promise.all(
        [
          '/events',
          '/statuses',
          '/master-data/event_type',
          '/master-data/package',
          '/locations',
          '/contacts',
        ].map((path) =>
          fetch(
            '/api/v1' +
              path +
              (path === '/events' ? eventQuery(currentSearch.current) : ''),
          ),
        ),
      );
      if (responses.some((response) => !response.ok)) throw Error('load');
      const [events, statuses, types, packages, locations, contacts] =
        (await Promise.all(responses.map((response) => response.json()))) as [
          { timeZone: string; events: EventRow[]; filterCounts?: FilterCounts },
          Status[],
          Choice[],
          Choice[],
          Choice[],
          Choice[],
        ];
      if (current !== sequence.current) return;
      if (recordDirty.current) {
        deferRecordList();
        return;
      }
      if (
        !projectionWasActive &&
        resourceProjectionActive.current === null &&
        projectionRevision === resourceProjectionSequence.current
      ) {
        setResourceProjections((current) => {
          const next = { ...current };
          for (const row of events.events) {
            if (
              next[row.id] &&
              validResources(row.resources) &&
              row.version >= next[row.id]!.version
            )
              delete next[row.id];
          }
          return next;
        });
      }
      setRows((currentRows) => {
        const openId = detailIdRef.current;
        const openRow = currentRows.find((row) => row.id === openId);
        if (!openId || !openRow) return events.events;
        const latest = events.events.find((row) => row.id === openId);
        if (!latest) return [...events.events, openRow];
        if (
          !Number.isSafeInteger(latest.version) ||
          latest.version < openRow.version
        )
          return events.events.map((row) =>
            row.id === openId ? openRow : row,
          );
        return events.events;
      });
      // The admin is served by the API that sends the counters with the list; a
      // payload without them (a cached older bundle) shows the empty answer
      // instead of inventing a number from the loaded rows.
      setCounts(events.filterCounts ?? emptyFilterCounts);
      setTimeZone(events.timeZone);
      setStatuses(statuses);
      void fetch('/api/v1/event-states')
        .then(async (response) => {
          const loaded: unknown = response.ok ? await response.json() : null;
          if (Array.isArray(loaded)) setStates(loaded as EventState[]);
        })
        .catch(() => undefined);
      setTypes(types);
      setPackages(packages);
      setLocations(locations);
      setContacts(contacts);
      setReloadWarning(false);
    } catch (error) {
      if (current === sequence.current) {
        setLoadFailed(true);
        throw error;
      }
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }
  async function loadRemoved(): Promise<boolean> {
    setRemovedBusy(true);
    try {
      const response = await fetch('/api/v1/events/removed');
      if (!response.ok) throw Error('load removed');
      setRemovedRows(await response.json());
      return true;
    } catch {
      setMessage('Entfernte Events konnten nicht geladen werden.');
      return false;
    } finally {
      setRemovedBusy(false);
    }
  }
  // DESIGN-64 (Nr. 29): the row button only opens the dialog; confirming it
  // runs the versioned restore below.
  function openRestoreDialog(
    row: (typeof removedRows)[number],
    trigger: HTMLElement,
  ) {
    if (removedMutation.current || removedBusy) return;
    setRestoreTarget({ row, trigger });
  }
  function closeRestoreDialog() {
    const target = restoreTarget;
    setRestoreTarget(null);
    target?.trigger.focus();
  }
  async function restoreRemoved(row: (typeof removedRows)[number]) {
    if (removedMutation.current) return;
    removedMutation.current = true;
    setRemovedBusy(true);
    setMessage('Event wird wiederhergestellt …');
    let confirmed = false;
    try {
      const response = await fetch('/api/v1/events/' + row.id + '/restore', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ version: row.version }),
      });
      if (!response.ok) throw Error('restore');
      confirmed = true;
      const restored = (await response.json()) as EventRow;
      // DESIGN-64 (Nr. 29): the confirmed restore offers its concrete next
      // step in the removed list.
      setRestoreCheck({ id: row.id, name: row.name });
      const summary =
        restored.status === 'option' && row.status === 'booked'
          ? 'Event wiederhergestellt. Der frühere Buchungsstatus wurde auf Option gesetzt; Ressourcen bitte neu zuweisen.'
          : 'Event wiederhergestellt. Frühere Ressourcenbuchungen bleiben freigegeben.';
      const [activeLoaded, removedLoaded] = await Promise.all([
        refresh()
          .then(() => true)
          .catch(() => false),
        loadRemoved(),
      ]);
      setMessage(
        activeLoaded && removedLoaded
          ? summary
          : summary +
              ' Die Listenaktualisierung ist fehlgeschlagen; bitte neu laden.',
      );
    } catch {
      await Promise.all([loadRemoved(), refresh().catch(() => {})]);
      setMessage(
        confirmed
          ? 'Wiederherstellung wurde bestätigt; die Listenaktualisierung ist fehlgeschlagen. Bitte neu laden.'
          : 'Wiederherstellung unklar oder abgelehnt. Entfernte Events neu laden und Status prüfen.',
      );
    } finally {
      removedMutation.current = false;
      setRemovedBusy(false);
    }
  }
  async function refreshResourceProjection(confirmed: EventRow) {
    const request = ++resourceProjectionSequence.current;
    resourceProjectionActive.current = request;
    setResourceProjections((current) => ({
      ...current,
      [confirmed.id]: { version: confirmed.version },
    }));
    const query = new URLSearchParams({ q: confirmed.name });
    if (confirmed.eventDate) {
      query.set('from', confirmed.eventDate);
      query.set('to', confirmed.eventDate);
    } else query.set('undated', 'true');
    try {
      const response = await fetch('/api/v1/events?' + query);
      if (!response.ok) return;
      const listing = (await response.json()) as { events: EventRow[] };
      const row = listing.events.find((item) => item.id === confirmed.id);
      if (
        request !== resourceProjectionSequence.current ||
        detailIdRef.current !== confirmed.id ||
        !validResources(row?.resources) ||
        !Number.isSafeInteger(row.version) ||
        row.version < confirmed.version
      )
        return;
      const resources = row.resources;
      ++resourceProjectionSequence.current;
      setResourceProjections((current) => ({
        ...current,
        [confirmed.id]: { version: row.version, resources },
      }));
    } catch {
      // Keep the explicit stale marker until a later successful refresh.
    } finally {
      if (resourceProjectionActive.current === request)
        resourceProjectionActive.current = null;
    }
  }
  function deferRecordList() {
    deferredList.current = true;
  }
  function flushRecordList() {
    if (!deferredList.current) return;
    deferredList.current = false;
    setTimeout(() => {
      void refresh().catch(() => setReloadWarning(true));
    }, 0);
  }
  useEffect(() => {
    if (!draft || venueEdited) return;
    const next = initialVenueText(
      draft,
      locations.find((choice) => choice.id === draft.locationId),
    );
    setVenue((current) => (current === next ? current : next));
  }, [draft, locations, venueEdited]);
  function refreshOnReturn() {
    void refresh().catch(() => {});
  }
  useAutoRefresh(refreshOnReturn, () => loading || busy || saving.current);
  useEffect(() => {
    void refresh().catch(() => {});
  }, [urlSearch, revision]);
  // H041: presets are calendar ranges, so a stale clock would make a range
  // look wrong after midnight. A slow tick keeps them honest without polling
  // data.
  useEffect(() => {
    const tick = setInterval(() => setNow(new Date().toISOString()), 60_000);
    return () => clearInterval(tick);
  }, []);
  useEffect(
    () => () => {
      ++sequence.current;
    },
    [],
  );
  // UI-BKP-02: one row menu at a time; as native popovers the browser closes
  // them on Escape or a press elsewhere.
  const [openMenu, setOpenMenu] = useState('');
  // UI-BKP-02: a chosen row-menu action closes its menu again.
  function closeRowMenu(target: HTMLElement) {
    const toggle = target
      .closest('.row-menu')
      ?.querySelector<HTMLElement>('.row-menu-toggle');
    setOpenMenu('');
    return toggle ?? target;
  }
  // The list row and the open record copy an event the same way: archived
  // choices are dropped, a retired place survives as text.
  const duplicateEvent = (row: EventRow) => {
    const active = (choices: Choice[], id: string | null) =>
      choices.some((choice) => choice.id === id && choice.state === 'active')
        ? id
        : null;
    const duplicatePrimary = active(contacts, row.primaryContactId),
      legacyPlace = locations.find((choice) => choice.id === row.locationId),
      copyLegacy = legacyPlace?.state === 'active' ? row.locationId : null;
    openCreate({
      ...row,
      name: row.name.slice(0, 192) + ' (Kopie)',
      status: 'inquiry',
      timeZone,
      eventDate: row.startsAt
        ? localDateTime(row.startsAt, timeZone).slice(0, 10)
        : row.eventDate,
      eventTypeId: active(types, row.eventTypeId),
      packageId: active(packages, row.packageId),
      locationId: copyLegacy,
      // An archived legacy place cannot be referenced by
      // a new booking; keep what the operator sees as text.
      venue: row.venueOverride
        ? row.venue
        : !copyLegacy && legacyPlace
          ? legacyPlaceText(legacyPlace)
          : null,
      venueOverride: row.venueOverride || Boolean(!copyLegacy && legacyPlace),
      primaryContactId: duplicatePrimary,
      additionalContactIds: row.additionalContactIds.filter(
        (id) => id !== duplicatePrimary && active(contacts, id),
      ),
    });
  };
  const missedRecord = useRef<string | null>(null);
  useEffect(() => {
    const changed = () => {
      const id = window.location.hash.slice(1);
      if (detailIdRef.current && id !== 'event-' + detailIdRef.current) {
        openGroup.current = null;
        detailIdRef.current = id.startsWith('event-') ? id.slice(6) : null;
        flushRecordList();
      }
      if (!id.startsWith('event-')) {
        setDetailId(null);
        // DESIGN-70: the list route returns the focus to the opened hit.
        const target = detailReturnFocus.current;
        detailReturnFocus.current = null;
        if (target)
          requestAnimationFrame(() => {
            if (target.isConnected) target.focus({ preventScroll: true });
          });
        return;
      }
      if (
        id.startsWith('event-') &&
        rows.some((row) => 'event-' + row.id === id)
      ) {
        const selected = rows.find((row) => 'event-' + row.id === id)!;
        if (openGroup.current?.id !== selected.id)
          openGroup.current = {
            id: selected.id,
            eventDate: selected.eventDate,
          };
        missedRecord.current = null;
        setOpenArea(null);
        // DESIGN-70: remember the hit link so the browser back can return
        // the focus to it once the row is shown again.
        detailReturnFocus.current =
          document
            .getElementById('event-row-' + id.slice(6))
            ?.querySelector('.event-summary') ?? null;
        setDetailId(id.slice(6));
      } else {
        setDetailId(null);
        // TASKS-01: a link from a task or reminder may name an event created
        // after this list loaded; read the list once more, never in a loop.
        if (!loading && missedRecord.current !== id) {
          missedRecord.current = id;
          void refresh().catch(() => {});
        }
      }
    };
    changed();
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, [rows]);
  useEffect(() => {
    setEventStatus(draft?.status ?? 'inquiry');
    setEventDate(draft?.eventDate ?? '');
    setPrimaryContactId(draft?.primaryContactId ?? '');
    const primary = draft?.primaryContactId ?? '';
    setAdditionalContactIds(
      (draft?.additionalContactIds ?? []).filter((id) => id !== primary),
    );
    setDateDerived(Boolean(draft?.startsAt));
    setScheduleErrors({});
    // A new draft starts in the event view with an empty contact search.
    setView('event');
    setPickedContact(null);
    contactSearch.reset();
  }, [draft]);
  // A stored assignment stays readable even when the loaded list no longer
  // offers it; a freshly stored contact is merged locally until the panel
  // reloads its contact list with the events.
  const contactChoices: ContactHit[] = [
    ...contacts,
    ...createdContacts.filter(
      (row) => !contacts.some((choice) => choice.id === row.id),
    ),
  ];
  const chosen: ContactHit | null = primaryContactId
    ? ((pickedContact?.id === primaryContactId
        ? pickedContact
        : contactChoices.find((choice) => choice.id === primaryContactId)) ??
      null)
    : null;
  function chooseContact(row: ContactHit) {
    setPrimaryContactId(row.id);
    setPickedContact(row);
    setAdditionalContactIds((current) => current.filter((id) => id !== row.id));
  }
  function clearContact() {
    setPrimaryContactId('');
    setPickedContact(null);
  }
  function backToPicker() {
    setView('event');
    setPickerFocus((value) => value + 1);
  }
  function contactSaved(row: ContactHit) {
    // The stored row is the truth: the selection never depends on a list load.
    setCreatedContacts((current) => [
      ...current.filter((entry) => entry.id !== row.id),
      row,
    ]);
    setPrimaryContactId(row.id);
    setPickedContact(row);
    setAdditionalContactIds((current) => current.filter((id) => id !== row.id));
    backToPicker();
    if (contactSearch.query.trim()) contactSearch.search(contactSearch.query);
  }
  function clearScheduleError(field: 'startsAt' | 'endsAt' | 'eventDate') {
    setScheduleErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }
  useEffect(() => {
    if (draft) {
      editor.current!.open = true;
      editForm.current?.scrollIntoView?.();
      editForm.current?.focus({ preventScroll: true });
    }
  }, [draft]);
  function openCreate(initial: EventRow | null = null) {
    if (editing || draft) return;
    createReturnFocus.current =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : createTrigger.current;
    setMessage('');
    setCreateInitial(initial);
    setCreating(true);
  }
  function restoreEditorFocus() {
    const target = editReturnFocus.current;
    editReturnFocus.current = null;
    if (target?.isConnected) target.focus({ preventScroll: true });
    else
      setTimeout(
        () => createTrigger.current?.focus({ preventScroll: true }),
        0,
      );
  }
  function closeCreate() {
    setCreating(false);
    setCreateInitial(null);
    // UI-BKP-08: a resize can move the plus between the column and the top,
    // so a replaced trigger falls back to the current one.
    const stored = createReturnFocus.current,
      target = stored?.isConnected ? stored : createTrigger.current;
    target?.focus({ preventScroll: true });
  }
  async function created() {
    setCreating(false);
    setCreateInitial(null);
    setMessage('Event gespeichert.');
    createTrigger.current?.focus({ preventScroll: true });
    try {
      await refresh();
      setReloadWarning(false);
    } catch {
      setReloadWarning(true);
    }
  }
  async function save(form: HTMLFormElement) {
    if (saving.current) return;
    setMessage('');
    const data = new FormData(form),
      value = (key: string) => String(data.get(key) ?? ''),
      zone = draft?.timeZone ?? timeZone;
    const choice = (key: string) =>
      value(key) === 'later'
        ? ('later' as const)
        : value(key) === 'earlier'
          ? ('earlier' as const)
          : '';
    const [startTime, endTime] = [
      resolveEventTime(value('startsAt'), zone, {
        minutePrecision: true,
        originalInstant: draft?.startsAt ?? null,
        choice: choice('startsAtChoice'),
      }),
      resolveEventTime(value('endsAt'), zone, {
        minutePrecision: true,
        originalInstant: draft?.endsAt ?? null,
        choice: choice('endsAtChoice'),
      }),
    ];
    const times = [startTime, endTime];
    if (
      times.some(
        (time) => time.kind === 'nonexistent' || time.kind === 'invalid',
      )
    ) {
      setMessage(
        'Termin prüfen: Uhrzeit existiert am gewählten Tag nicht. Bitte Beginn und Ende anpassen.',
      );
      form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    if (times.some((time) => time.kind === 'ambiguous')) {
      setMessage(
        'Termin prüfen: Die Uhrzeit kommt an diesem Tag zweimal vor. Bitte für Beginn und Ende Sommerzeit oder Normalzeit wählen.',
      );
      form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    const rawStart = value('startsAt'),
      rawEnd = value('endsAt');
    const errors: {
      startsAt?: string;
      endsAt?: string;
      eventDate?: string;
    } = {};
    if (rawStart && !rawEnd) errors.endsAt = 'Bitte auch das Ende angeben.';
    if (!rawStart && rawEnd) errors.startsAt = 'Bitte auch den Beginn angeben.';
    if (
      startTime.kind === 'unique' &&
      endTime.kind === 'unique' &&
      Date.parse(startTime.instant) >= Date.parse(endTime.instant)
    )
      errors.endsAt = 'Das Ende muss nach dem Beginn liegen.';
    if (Object.keys(errors).length) {
      setScheduleErrors(errors);
      const field = errors.startsAt
        ? 'startsAt'
        : errors.endsAt
          ? 'endsAt'
          : 'eventDate';
      form.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
      return;
    }
    setScheduleErrors({});
    const businessDate = rawStart
      ? rawStart.slice(0, 10)
      : value('eventDate') || null;
    saving.current = true;
    setBusy(true);
    let saved = false;
    try {
      const input = {
        name: value('name'),
        status: value('status'),
        eventTypeId: value('eventTypeId') || null,
        packageId: value('packageId') || null,
        locationId: draft?.locationId ?? null,
        ...venuePayload(venue, venueEdited),
        primaryContactId: value('primaryContactId') || null,
        additionalContactIds: data.getAll('additionalContactIds').map(String),
        source: value('source'),
        eventDate: businessDate,
        startsAt: startTime.kind === 'unique' ? startTime.instant : null,
        endsAt: endTime.kind === 'unique' ? endTime.instant : null,
        description: value('description'),
        notesHtml: value('notesHtml'),
        ...(editing ? { version: draft!.version } : {}),
      };
      const response = await fetch(
        editing ? '/api/v1/events/' + draft!.id : '/api/v1/events',
        {
          method: editing ? 'PUT' : 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify(input),
        },
      );
      if (!response.ok) {
        const error = (await response.json()) as { error: string };
        setMessage(
          error.error === 'conflict'
            ? 'Inzwischen geändert. Bitte Eingaben prüfen und den aktuellen Stand neu laden.'
            : error.error === 'import_review_required'
              ? 'Ungeprüfte Bestandszusagen zuerst in der Import-Prüfliste abgleichen.'
              : error.error === 'reservations_need_review'
                ? 'Für diesen Termin gibt es Reservierungen. Änderungen müssen gemeinsam geprüft werden.'
                : error.error === 'resource_conflict'
                  ? 'Die Ressourcenzuweisung kollidiert mit einer anderen Belegung. Bitte Zuweisungen prüfen.'
                  : error.error === 'unit_unavailable'
                    ? 'Eine zugewiesene Ressource ist gesperrt oder nicht verfügbar. Bitte Zuweisungen prüfen.'
                    : 'Speichern fehlgeschlagen. Termin, Zuordnungen und Anmeldung prüfen.',
        );
        return;
      }
      // The write is confirmed. Close the editor and report the save even if
      // the follow-up list request fails; never invite a second submission.
      setDraft(null);
      setEditing(false);
      // A create starts empty again; editing ends with the empty editor too.
      setEventStatus('inquiry');
      setEventDate('');
      setDateDerived(false);
      setPrimaryContactId('');
      setAdditionalContactIds([]);
      setVenue('');
      setVenueEdited(false);
      form.reset();
      saved = true;
      setMessage('Event gespeichert.');
      try {
        await refresh();
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
    } catch (error) {
      setMessage(
        error instanceof RangeError
          ? 'Termin prüfen: Bitte gültige Uhrzeiten für Beginn und Ende angeben.'
          : 'Verbindung fehlgeschlagen. Deine Eingabe bleibt erhalten.',
      );
    } finally {
      saving.current = false;
      setBusy(false);
      if (saved) setTimeout(restoreEditorFocus, 0);
    }
  }
  function options(choices: Choice[], current: string | string[] | null) {
    return choices.map((choice) => (
      <option
        key={choice.id}
        value={choice.id}
        disabled={
          choice.state !== 'active' &&
          !(Array.isArray(current)
            ? current.includes(choice.id)
            : current === choice.id)
        }
      >
        {choice.name}
        {choice.state === 'active' ? '' : ' (Archiviert/Inaktiv)'}
      </option>
    ));
  }
  const zone = draft?.timeZone ?? timeZone;
  function localTime(value: string) {
    return new Intl.DateTimeFormat('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: zone,
    }).format(new Date(value));
  }
  // BKP014.1: the card fields, each from the data the server sent.
  function cardStatus(row: EventRow) {
    return (
      stateLabel(states, row.status, row.stateId) ??
      statuses.find((status) => status.code === row.status)?.label ??
      row.status
    );
  }
  function cardType(row: EventRow) {
    return (
      types.find((type) => type.id === row.eventTypeId)?.name ?? 'Art offen'
    );
  }
  function cardPlace(row: EventRow) {
    return (
      shownVenue(
        row,
        locations.find((location) => location.id === row.locationId),
      ) || 'Ort offen'
    );
  }
  function cardTime(row: EventRow) {
    return eventCardTime(row, localTime);
  }
  // The form of address follows the name, so the right tone is clear
  // before writing: "Alex Beispiel (Du)".
  function cardContact(row: EventRow) {
    const contact = contacts.find(
      (choice) => choice.id === row.primaryContactId,
    ) as (Choice & { addressForm?: string }) | undefined;
    if (!contact) return undefined;
    return contact.name + addressFormSuffix(contact.addressForm);
  }
  const MonthHeading = showHeading ? 'h3' : 'h2';
  const showingDetail = rows.some((row) => row.id === detailId);
  const listSearch = new URLSearchParams(urlSearch);
  const hasAreaShortcut = listSearch.has('doc') || listSearch.has('mail');
  listSearch.delete('doc');
  listSearch.delete('mail');
  // The undated sort is a view of the loaded list; dates and the other filters
  // already went to the server.
  const undatedOnly = filters.get('undated') === 'true',
    // UI-BKP-02: the status multi-select is a view of the loaded list.
    statusView = selectedStatuses(
      urlSearch,
      statuses.map((entry) => entry.code),
    ),
    shown = rows.filter(
      (row) =>
        row.id === detailId ||
        ((!undatedOnly || !row.eventDate) &&
          (!statuses.length || statusView.has(row.status))),
    ),
    activeCriteria = activeFilterCriteria(urlSearch),
    groups = monthGroups(
      shown.map((row) => ({
        row,
        eventDate:
          openGroup.current?.id === row.id
            ? openGroup.current.eventDate
            : row.eventDate,
      })),
    ).map((group) => ({
      ...group,
      entries: group.entries.map((entry) => entry.row),
    }));
  const visibleGroups = viewingRemoved ? [] : groups;
  const inquiryOnly = statusView.size === 1 && statusView.has('inquiry');
  const agendaDatePreset = activeDatePreset(urlSearch, now, timeZone);
  const upcomingRange = datePresetRange('upcoming', now, timeZone);
  const activeEventFilters: { label: string; clear: Partial<FilterValues> }[] =
    [];
  const {
    q,
    from,
    to,
    status,
    statuses: codes,
    eventTypeId,
  } = appliedFilterValues(urlSearch);
  if (q.trim())
    activeEventFilters.push({ label: 'Suche: ' + q.trim(), clear: { q: '' } });
  if (
    (wide || agendaDatePreset !== 'upcoming') &&
    (from || to || undatedOnly)
  ) {
    const date = (value: string) =>
      value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3.$2.$1');
    const label = undatedOnly
      ? 'Ohne Datum'
      : from && to
        ? date(from) + ' – ' + date(to)
        : from
          ? 'Ab ' + date(from)
          : 'Bis ' + date(to);
    activeEventFilters.push({
      label,
      clear: { from: '', to: '', undated: '' },
    });
  }
  if ((status || codes) && (wide || !inquiryOnly) && statuses.length) {
    const labels = statuses
      .filter((entry) => statusView.has(entry.code))
      .map((entry) => entry.label);
    activeEventFilters.push({
      label: 'Status: ' + (labels.join(', ') || 'Keiner'),
      clear: { status: '', statuses: '' },
    });
  }
  if (eventTypeId)
    activeEventFilters.push({
      label:
        'Eventart: ' +
        (types.find((type) => type.id === eventTypeId)?.name ??
          'Nicht verfügbar'),
      clear: { eventTypeId: '' },
    });
  const moreFilters = filterDraft ?? appliedFilterValues(urlSearch),
    moreFiltersActive =
      moreFilters.undated === 'true' || Boolean(moreFilters.eventTypeId);
  useEffect(() => {
    if (moreFiltersActive) setMoreFiltersOpen(true);
  }, [moreFiltersActive]);
  function removeActiveFilter(index: number, clear: Partial<FilterValues>) {
    updateUrlSearch(clear);
    requestAnimationFrame(() => {
      const buttons = eventResults.current?.querySelectorAll<HTMLButtonElement>(
        '.event-active-filters button',
      );
      const target = buttons?.length
        ? buttons[Math.min(index, buttons.length - 1)]
        : (filterTrigger.current ?? filterSearch.current);
      target?.focus();
    });
  }
  function toggleAgendaInquiries() {
    updateUrlSearch({ status: '', statuses: inquiryOnly ? '' : 'inquiry' });
  }
  function toggleAgendaUpcoming() {
    if (agendaDatePreset === 'upcoming')
      updateUrlSearch({ from: '', to: '', undated: '' });
    else if (upcomingRange) updateUrlSearch({ ...upcomingRange, undated: '' });
  }
  // A modal sheet makes the list behind it inert, so it is opened only in the
  // narrow frame and closes again when the column returns.
  useEffect(() => {
    if (!filtersOpen || wide) return;
    const drawer = filterDrawer.current;
    if (!drawer) return;
    if (!drawer.open) drawer.showModal();
    // An applied custom range is shown expanded, exactly like the column. The
    // attribute is set once on open, so the operator can fold it again freely.
    const applied = appliedFilterValues(window.location.search);
    if (
      rangeDetails.current &&
      Boolean(applied.from || applied.to) &&
      !rangeDetails.current.open
    )
      rangeDetails.current.open = true;
    filterSearch.current?.focus({ preventScroll: true });
  }, [filtersOpen, wide]);
  useEffect(() => {
    if (wide) {
      setFiltersOpen(false);
      // The draft belongs to the sheet; without a sheet it must not survive.
      setFilterDraft(null);
    }
  }, [wide]);
  function closeFilters() {
    filterDrawer.current?.close();
    setFiltersOpen(false);
    // Cancel is a real cancel: the sheet's copy dies with the sheet.
    setFilterDraft(null);
    filterTrigger.current?.focus({ preventScroll: true });
  }
  function openFilters() {
    // The sheet starts from what is applied, never from an abandoned draft.
    setFilterDraft(appliedFilterValues(urlSearch));
    setFiltersOpen(true);
  }
  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // BKP007.3: the sheet commits its whole draft in one write — one history
    // entry, one result fetch, then the same close path as every cancel.
    if (!wide && filterDraft) {
      updateUrlSearch(filterDraft);
      closeFilters();
      return;
    }
    const data = new FormData(event.currentTarget);
    // The sort choice is its own control, so a submitted custom range is
    // always chronological.
    const values: Record<string, string> = { undated: '' };
    for (const key of ['q', 'eventTypeId', 'from', 'to'])
      values[key] = [data.get(key)].filter(Boolean).join('');
    updateUrlSearch(values);
    if (filterDrawer.current?.open) closeFilters();
  }
  // The same form in both frames, with opposite writing rules: the column
  // applies every choice immediately (the URL is its state), the sheet keeps
  // one draft until „Ergebnisse anzeigen“.
  function filterPanel(mobile: boolean) {
    const drafting = mobile && filterDraft !== null,
      values = (drafting && filterDraft) || appliedFilterValues(urlSearch),
      appliedControlsKey = mobile
        ? 'event-filter-draft'
        : urlSearch + ':' + timeZone;
    const choose = (patch: Partial<FilterValues>) => {
      if (drafting) setFilterDraft({ ...values, ...patch });
      else updateUrlSearch({ ...values, ...patch });
    };
    const undatedChoice = values.undated === 'true',
      // A draft preset is only named by the draft's own bounds.
      viewPreset = activeDatePreset(
        '?' + new URLSearchParams(values).toString(),
        now,
        timeZone,
      );
    function chooseSort(undated: boolean) {
      // „Ohne Datum“ is a view of the list without dates, so the date bounds no
      // longer apply to it; chronological keeps whatever bounds exist.
      choose(undated ? { from: '', to: '', undated: 'true' } : { undated: '' });
    }
    function choosePreset(id: PresetId) {
      const range = datePresetRange(id, now, timeZone);
      if (!range) return;
      choose({ from: range.from, to: range.to, undated: '' });
    }
    function chooseBound(key: 'from' | 'to', value: string) {
      // A typed bound is a chronological filter; the undated sort and a date
      // limit exclude each other here exactly as they do in the buttons.
      choose(
        key === 'from'
          ? { from: value, undated: '' }
          : { to: value, undated: '' },
      );
    }
    return (
      <form
        className="event-filter-form"
        onSubmit={applyFilters}
        onKeyDown={(event) => {
          // DESIGN-91 (UX-Review Nr. 43): the column has no submit button and
          // the form holds a search and two date fields, so the browser blocks
          // implicit submission; Enter in a field submits the form itself. The
          // sheet keeps its „Ergebnisse anzeigen" button — preventDefault keeps
          // it from submitting a second time on top of this one.
          if (event.key !== 'Enter' || event.repeat) return;
          if (!(event.target instanceof HTMLInputElement)) return;
          event.preventDefault();
          event.currentTarget.requestSubmit();
        }}
      >
        <fieldset disabled={busy || !timeZone}>
          <legend>Eventfilter</legend>
          <label>
            Events suchen
            <input
              key={'event-filter-search:' + appliedControlsKey}
              ref={filterSearch}
              placeholder="Events durchsuchen"
              name="q"
              maxLength={200}
              value={drafting ? values.q : undefined}
              defaultValue={drafting ? undefined : values.q}
              onChange={
                drafting
                  ? (event) => choose({ q: event.currentTarget.value })
                  : undefined
              }
            />
          </label>
          <div className="date-presets" role="group" aria-label="Zeitraum">
            {(datePresets as { id: PresetId; label: string }[]).map(
              (choice) => {
                const selected = viewPreset === choice.id;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    className={
                      selected
                        ? 'secondary-action date-preset date-preset-active'
                        : 'secondary-action date-preset'
                    }
                    aria-pressed={selected}
                    onClick={() => choosePreset(choice.id)}
                  >
                    {choice.label}
                  </button>
                );
              },
            )}
          </div>
          {/* H041: the presets cover the common cases; the exact bounds stay
              available inside „Eigener Zeitraum“. The sheet opens the group
              imperatively so a re-render never folds it back. */}
          <details
            key={'event-filter-range:' + appliedControlsKey}
            className="custom-range"
            ref={mobile ? rangeDetails : undefined}
            open={
              mobile
                ? undefined
                : !viewPreset && Boolean(values.from || values.to)
            }
          >
            <summary>Eigener Zeitraum</summary>
            <label>
              Filter von
              <input
                name="from"
                type="date"
                value={drafting ? values.from : undefined}
                defaultValue={drafting ? undefined : values.from}
                onChange={
                  drafting
                    ? (event) => chooseBound('from', event.currentTarget.value)
                    : undefined
                }
              />
            </label>
            <label>
              Filter bis
              <input
                name="to"
                type="date"
                value={drafting ? values.to : undefined}
                defaultValue={drafting ? undefined : values.to}
                onChange={
                  drafting
                    ? (event) => chooseBound('to', event.currentTarget.value)
                    : undefined
                }
              />
            </label>
          </details>
          {/* UI-BKP-02: Bookitup's booking status - every status a toggle
              with its colour marker; cancelled and unavailable start off. */}
          {(() => {
            const codes = statuses.map((entry) => entry.code),
              current = selectedStatuses(
                '?' + new URLSearchParams(values).toString(),
                codes,
              );
            return (
              <div
                className="status-choices"
                role="group"
                aria-label="Buchungsstatus"
              >
                <p className="filter-heading">Buchungsstatus</p>
                {statuses.map((entry) => {
                  const on = current.has(entry.code);
                  return (
                    <button
                      key={entry.code}
                      type="button"
                      className="tertiary-action status-choice"
                      data-status={entry.code}
                      aria-pressed={on}
                      onClick={() => {
                        const next = new Set(current);
                        if (on) next.delete(entry.code);
                        else next.add(entry.code);
                        choose({
                          status: '',
                          statuses: statusesParam(next, codes),
                        });
                      }}
                    >
                      {entry.label}
                    </button>
                  );
                })}
              </div>
            );
          })()}
          {/* DESIGN-101: search, period and status answer most questions; the
              rest folds away and opens by itself while it filters. */}
          <details
            className="custom-range more-filters"
            open={moreFiltersOpen}
            onToggle={(event) => setMoreFiltersOpen(event.currentTarget.open)}
          >
            <summary>Mehr Filter</summary>
            <fieldset className="event-sorting">
              <legend>Sortieren</legend>
              {[
                { undated: false, label: 'Chronologisch', count: null },
                { undated: true, label: 'Ohne Datum', count: counts.undated },
              ].map((choice) => {
                const selected = choice.undated === undatedChoice;
                return (
                  <label
                    key={choice.label}
                    className={
                      selected
                        ? 'sort-choice sort-choice-active'
                        : 'sort-choice'
                    }
                  >
                    <input
                      type="radio"
                      name="sort"
                      checked={selected}
                      onChange={() => chooseSort(choice.undated)}
                    />
                    {choice.label}
                    {choice.count === null ? null : (
                      <span className="event-count" data-testid="undated-count">
                        {choice.count}
                      </span>
                    )}
                  </label>
                );
              })}
            </fieldset>
            {/* „Anfragen“ is the existing status filter, not a sort: it only
              sets `status` and keeps date range, search and event type. It
              belongs beside the sort choice but stays outside that group. */}
            {(() => {
              const codes = statuses.map((entry) => entry.code),
                current = selectedStatuses(
                  '?' + new URLSearchParams(values).toString(),
                  codes,
                ),
                selected = current.size === 1 && current.has('inquiry');
              return (
                <div
                  className="event-quick-filters"
                  role="group"
                  aria-label="Schnellfilter"
                >
                  <button
                    type="button"
                    className={
                      selected
                        ? 'secondary-action quick-filter quick-filter-active'
                        : 'secondary-action quick-filter'
                    }
                    aria-pressed={selected}
                    onClick={() =>
                      choose({
                        status: '',
                        statuses: selected ? '' : 'inquiry',
                      })
                    }
                  >
                    Anfragen
                    <span className="event-count" data-testid="inquiry-count">
                      {counts.inquiries}
                    </span>
                  </button>
                </div>
              );
            })()}
            <label>
              Nach Eventart filtern
              {/* DESIGN-91 (UX-Review Nr. 43): the type filters immediately like
                the status chips - in the column it writes the URL, in the
                sheet it joins the one draft. A stable key keeps the choice
                from remounting and dropping the keyboard focus. */}
              <select
                key="event-filter-type"
                name="eventTypeId"
                value={values.eventTypeId}
                onChange={(event) =>
                  choose({ eventTypeId: event.currentTarget.value })
                }
              >
                <option value="">Alle Eventarten</option>
                {types.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
            </label>
          </details>
          <div className="event-filter-actions">
            {/* DESIGN-91 (UX-Review Nr. 43): the column has no submit button -
                its choices act immediately. Only the sheet still commits its
                draft with one write. The reset stays available in both frames;
                the mobile access shows its own "Zurücksetzen" only while a
                filter is active. */}
            {mobile && (
              <button className="secondary-action">Ergebnisse anzeigen</button>
            )}
            {Object.values(values).some(Boolean) && (
              <button
                type="button"
                className="tertiary-action"
                onClick={() => {
                  if (mobile) setFilterDraft({ ...emptyEventFilters });
                  else updateUrlSearch(emptyEventFilters);
                  // The button leaves with the last filter; keep the keyboard
                  // in the form.
                  requestAnimationFrame(() => filterSearch.current?.focus());
                }}
              >
                Eventfilter zurücksetzen
              </button>
            )}
          </div>
        </fieldset>
      </form>
    );
  }
  // UI-BKP-08: on wide screens the page head (title, removed events, plus)
  // tops the light context column like Bookitup; narrow screens keep it
  // above the list.
  const otherList = viewingRemoved ? 'Aktive Events' : 'Entfernte Events';
  const heading = (
    <div className="section-heading" hidden={showingDetail}>
      {showHeading && <h2>Events</h2>}
      {/* The column shows the page name; the h1 names it for assistive
          technology, so this copy stays out of the heading outline. */}
      {wide && !showHeading && (
        <p className="context-title" aria-hidden="true">
          Events
        </p>
      )}
      <div className="section-actions">
        <button
          type="button"
          className="tertiary-action"
          aria-label={otherList + ' anzeigen'}
          disabled={busy || removedBusy}
          onClick={() => {
            if (viewingRemoved) {
              setViewingRemoved(false);
              void refresh().catch(() => {});
            } else {
              setViewingRemoved(true);
              void loadRemoved();
            }
          }}
        >
          {otherList}
        </button>
        <button
          ref={createTrigger}
          className="icon-action tier-primary-icon"
          aria-label="Event anlegen"
          title="Event anlegen"
          disabled={busy || editing || Boolean(draft)}
          onClick={() => openCreate()}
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
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>
    </div>
  );
  return (
    <section id="events" aria-label="Events" aria-busy={loading}>
      {!showingDetail && showViewNavigation && (
        <EventViewNavigation view="events" />
      )}
      {!wide && heading}
      <div className="event-layout">
        {wide ? (
          <aside
            className="event-context event-filters"
            aria-label="Eventfilter"
            hidden={showingDetail}
          >
            {heading}
            {filterPanel(false)}
          </aside>
        ) : (
          <>
            <div className="event-filter-access" hidden={showingDetail}>
              <button
                ref={filterTrigger}
                type="button"
                className="secondary-action event-filter-trigger"
                aria-haspopup="dialog"
                aria-expanded={filtersOpen}
                aria-controls="event-filter-panel"
                aria-label={
                  // DESIGN-91 (UX-Review Nr. 43): the counter only shows while
                  // a filter is active, so the name carries its number then
                  // alone (WCAG 2.5.3 keeps visible words and name in step).
                  activeCriteria > 0
                    ? `Filter, ${activeCriteria} aktive Kriterien`
                    : 'Filter'
                }
                onClick={() => openFilters()}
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
                  <path d="M4 5h16l-6 7v6l-4 2v-8Z" />
                </svg>
                {/* DESIGN-91 (UX-Review Nr. 43): "Filter" stands alone until a
                    filter is active; the counter appears only then (WCAG 2.5.3
                    keeps the visible words in step with the name). The inline
                    flex gap separates them visually, but axe compares the raw
                    text, so the literal space stays: without it the words run
                    together as „Filter3", which the name does not contain. */}
                Filter{' '}
                {activeCriteria > 0 && (
                  <span
                    className="event-count"
                    data-testid="active-filter-count"
                  >
                    {activeCriteria}
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-pressed={inquiryOnly}
                disabled={busy || !timeZone}
                onClick={toggleAgendaInquiries}
              >
                Anfragen
              </button>
              <button
                type="button"
                aria-pressed={agendaDatePreset === 'upcoming'}
                disabled={busy || !timeZone}
                onClick={toggleAgendaUpcoming}
              >
                Ab heute
              </button>
              {activeCriteria > 0 && (
                <button
                  type="button"
                  className="agenda-reset"
                  aria-label="Zurücksetzen"
                  title="Zurücksetzen"
                  onClick={() => updateUrlSearch(emptyEventFilters)}
                >
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 4v6h6M3.3 10a9 9 0 1 1 2.2 8.3" />
                  </svg>
                </button>
              )}
            </div>
            <dialog
              id="event-filter-panel"
              className="event-filter-drawer"
              aria-label="Eventfilter"
              ref={filterDrawer}
              onCancel={(event) => {
                event.preventDefault();
                closeFilters();
              }}
              onClose={() => {
                setFiltersOpen(false);
                setFilterDraft(null);
                filterTrigger.current?.focus({ preventScroll: true });
              }}
            >
              {filtersOpen && (
                <>
                  <div className="event-filter-drawer-head">
                    <h2>Filter</h2>
                    <button
                      type="button"
                      className="icon-action tier-quiet-icon"
                      aria-label="Filter schließen"
                      title="Filter schließen"
                      onClick={closeFilters}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <path d="M6 6l12 12M18 6 6 18" />
                      </svg>
                    </button>
                  </div>
                  {filterPanel(true)}
                </>
              )}
            </dialog>
          </>
        )}
        <div className="event-results" ref={eventResults}>
          {!showingDetail &&
            !viewingRemoved &&
            activeEventFilters.length > 0 && (
              <div
                className="event-active-filters"
                role="group"
                aria-label="Aktive Eventfilter"
              >
                {activeEventFilters.map((filter, index) => (
                  <button
                    key={filter.label}
                    type="button"
                    aria-label={`${filter.label} entfernen`}
                    onClick={() => removeActiveFilter(index, filter.clear)}
                  >
                    <span>{filter.label}</span>
                    <svg
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    >
                      <path d="m7 7 10 10M17 7 7 17" />
                    </svg>
                  </button>
                ))}
              </div>
            )}
          {editing && draft && (
            <details className="event-editor" ref={editor}>
              <summary>Event bearbeiten</summary>
              <form
                id="event-editor"
                ref={editForm}
                tabIndex={-1}
                key={`${draft?.id ?? 'new'}:${draft?.version ?? 0}:${editing}`}
                // The draft stays mounted while the contact form is shown.
                hidden={view === 'contact'}
                onSubmit={(event) => {
                  event.preventDefault();
                  void save(event.currentTarget);
                }}
              >
                <fieldset disabled={busy || !timeZone}>
                  <legend>
                    {editing ? 'Event bearbeiten' : 'Neues Event'}
                  </legend>
                  <label>
                    Eventname
                    <input
                      name="name"
                      required
                      maxLength={200}
                      defaultValue={draft?.name ?? ''}
                    />
                  </label>
                  <label>
                    Eventstatus
                    <select
                      name="status"
                      value={eventStatus}
                      onChange={(event) =>
                        setEventStatus(event.currentTarget.value)
                      }
                    >
                      {statuses.map((option) => (
                        <option key={option.code} value={option.code}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>Ressourcen können jederzeit zugewiesen werden.</p>
                  <fieldset>
                    <legend>Hauptkontakt</legend>
                    <ContactPicker
                      idPrefix="event-editor"
                      search={contactSearch}
                      value={primaryContactId}
                      selected={chosen}
                      hiddenName="primaryContactId"
                      disabled={busy}
                      focusRequest={pickerFocus}
                      onSelect={chooseContact}
                      onClear={clearContact}
                      onCreate={() => setView('contact')}
                    />
                  </fieldset>
                  <fieldset>
                    <legend>Termin</legend>
                    <label>
                      Eventdatum
                      <input
                        name="eventDate"
                        type="date"
                        value={eventDate}
                        readOnly={dateDerived}
                        aria-invalid={Boolean(scheduleErrors.eventDate)}
                        aria-describedby={
                          scheduleErrors.eventDate
                            ? 'event-date-help event-eventDate-error'
                            : 'event-date-help'
                        }
                        onChange={(event) => {
                          setEventDate(event.currentTarget.value);
                          clearScheduleError('eventDate');
                        }}
                      />
                    </label>
                    <p id="event-date-help">
                      {dateDerived
                        ? 'Wird aus dem Beginn übernommen. Um das Datum zu ändern, den Beginn ändern.'
                        : 'Ohne Uhrzeiten bleibt ein Datum oder ein undatiertes Event möglich. Mit Beginn wird das Datum aus dessen lokalem Starttag übernommen.'}
                    </p>
                    {scheduleErrors.eventDate && (
                      <p
                        className="field-error"
                        id="event-eventDate-error"
                        role="alert"
                      >
                        {scheduleErrors.eventDate}
                      </p>
                    )}
                    <EventTimeField
                      minutePrecision
                      name="startsAt"
                      label="Eventbeginn"
                      timeZone={zone}
                      instant={draft?.startsAt ?? null}
                      error={scheduleErrors.startsAt}
                      onChange={(next) => {
                        setDateDerived(Boolean(next));
                        if (next) {
                          setEventDate(next.slice(0, 10));
                          clearScheduleError('eventDate');
                        }
                        clearScheduleError('startsAt');
                      }}
                    />
                    <EventTimeField
                      minutePrecision
                      name="endsAt"
                      label="Eventende"
                      timeZone={zone}
                      instant={draft?.endsAt ?? null}
                      error={scheduleErrors.endsAt}
                      onChange={() => clearScheduleError('endsAt')}
                    />
                    <p>
                      Beginn und Ende gemeinsam oder gar nicht. Das Ende muss
                      nach dem Beginn liegen.
                    </p>
                  </fieldset>
                  <details className="event-advanced">
                    <summary>Weitere Angaben</summary>
                    <div className="event-advanced-fields">
                      <label>
                        Eventart
                        <select
                          name="eventTypeId"
                          defaultValue={draft?.eventTypeId ?? ''}
                        >
                          <option value="">Noch offen</option>
                          {options(types, draft?.eventTypeId ?? null)}
                        </select>
                      </label>
                      <label hidden={builtinFields.package.hidden}>
                        {builtinFields.package.label}
                        <select
                          name="packageId"
                          defaultValue={draft?.packageId ?? ''}
                        >
                          <option value="">Noch offen</option>
                          {options(packages, draft?.packageId ?? null)}
                        </select>
                      </label>
                      <label>
                        Ort / Adresse
                        <textarea
                          name="venue"
                          maxLength={venueMaxLength}
                          value={venue}
                          aria-describedby="event-venue-help"
                          onChange={(event) => {
                            setVenue(event.currentTarget.value);
                            setVenueEdited(true);
                          }}
                        />
                      </label>
                      <p id="event-venue-help">
                        Optional und frei eintragbar. Ein vorhandener
                        Bestandsort bleibt erhalten, solange das Feld
                        unverändert bleibt.
                      </p>
                      <label hidden={builtinFields.source.hidden}>
                        {builtinFields.source.label}
                        <input
                          name="source"
                          maxLength={200}
                          defaultValue={draft?.source ?? ''}
                        />
                      </label>
                      <label>
                        Weitere Kontakte
                        <select
                          name="additionalContactIds"
                          multiple
                          value={additionalContactIds}
                          onChange={(event) =>
                            setAdditionalContactIds(
                              Array.from(
                                event.currentTarget.selectedOptions,
                                (option) => option.value,
                              ),
                            )
                          }
                        >
                          {options(
                            contactChoices.filter(
                              (choice) => choice.id !== primaryContactId,
                            ),
                            additionalContactIds,
                          )}
                        </select>
                      </label>
                      <label>
                        Eventbeschreibung
                        <textarea
                          name="description"
                          maxLength={4000}
                          defaultValue={draft?.description ?? ''}
                        />
                      </label>
                      <label>
                        Neue Notiz
                        <textarea
                          name="notesHtml"
                          maxLength={20000}
                          defaultValue={draft?.notesHtml ?? ''}
                          aria-describedby="event-notes-help"
                        />
                      </label>
                      <p id="event-notes-help">
                        Einfache HTML-Formatierung:
                        &lt;strong&gt;fett&lt;/strong&gt;,
                        &lt;em&gt;kursiv&lt;/em&gt; und &lt;a
                        href="https://…"&gt;Link&lt;/a&gt;. Wird beim Speichern
                        als datierte Notiz am Event abgelegt.
                      </p>
                    </div>
                  </details>
                  <button className="primary-action">Event speichern</button>
                  {editing && draft?.id && (
                    <a className="secondary-action" href={'#event-' + draft.id}>
                      Ressourcen zuweisen
                    </a>
                  )}
                  {draft && (
                    <button
                      type="button"
                      className="tertiary-action"
                      onClick={() => {
                        setDraft(null);
                        setEditing(false);
                        setVenue('');
                        setVenueEdited(false);
                        restoreEditorFocus();
                      }}
                    >
                      Abbrechen
                    </button>
                  )}
                </fieldset>
              </form>
              {/* The contact form is a view inside the editor: no backdrop, no
                  second dialog role, and the draft above stays mounted. */}
              {view === 'contact' && (
                <ContactDialog
                  inline
                  csrfToken={csrfToken}
                  idPrefix="event-editor"
                  discardMessage="Ungespeicherte Eingaben verwerfen und zur Eventbearbeitung zurückkehren?"
                  onClose={backToPicker}
                  onSaved={contactSaved}
                />
              )}
            </details>
          )}
          <Snackbar message={showingDetail ? '' : message} />
          {reloadWarning && (
            <div className="reload-warning">
              <p role="alert">
                Gespeichert, aber die Liste konnte nicht neu geladen werden. Die
                Eingabe wurde nicht verloren.
              </p>
              <button
                type="button"
                className="tertiary-action"
                disabled={busy}
                onClick={() => {
                  setReloadWarning(false);
                  void refresh().catch(() => setReloadWarning(true));
                }}
              >
                Events erneut laden
              </button>
            </div>
          )}
          {loadFailed && !reloadWarning && (
            <div className="reload-warning">
              <p role="alert">
                Events konnten nicht geladen werden.{' '}
                {rows.length
                  ? 'Der zuletzt geladene Stand bleibt sichtbar.'
                  : 'Bitte erneut versuchen.'}
              </p>
              <button
                type="button"
                className="tertiary-action"
                disabled={busy || loading}
                onClick={() => void refresh().catch(() => {})}
              >
                Events erneut laden
              </button>
            </div>
          )}
          {loading && <p role="status">Events werden geladen …</p>}
          {viewingRemoved && (
            <section aria-label="Entfernte Events" className="removed-events">
              <h3>Entfernte Events</h3>
              {removedBusy && (
                <p role="status">Entfernte Events werden geladen …</p>
              )}
              {!removedBusy && removedRows.length === 0 && (
                <p>Keine entfernten Events.</p>
              )}
              <ul className="event-list">
                {removedRows.map((entry) => (
                  <li key={entry.id}>
                    <p>
                      <strong>{entry.name}</strong> ·{' '}
                      {statuses.find((status) => status.code === entry.status)
                        ?.label ?? entry.status}{' '}
                      · entfernt{' '}
                      {new Date(entry.deletedAt).toLocaleDateString('de-DE')}
                    </p>
                    <button
                      type="button"
                      className="secondary-action"
                      disabled={removedBusy}
                      onClick={(event) =>
                        openRestoreDialog(entry, event.currentTarget)
                      }
                    >
                      Event wiederherstellen
                    </button>
                  </li>
                ))}
              </ul>
              {restoreCheck && (
                <p>
                  Event „{restoreCheck.name}“ wurde wiederhergestellt.{' '}
                  <button
                    type="button"
                    className="secondary-action"
                    onClick={() => {
                      // DESIGN-64 (Nr. 29): the offered follow-up step opens
                      // the record right in its resources area.
                      setViewingRemoved(false);
                      setOpenArea('resources');
                      setDetailId(restoreCheck.id);
                      setRestoreCheck(null);
                    }}
                  >
                    Ressourcen prüfen
                  </button>
                </p>
              )}
            </section>
          )}
          {restoreTarget && (
            <ModalDialog
              className="form-dialog event-restore-dialog"
              aria-labelledby="event-restore-dialog-title"
              busy={removedBusy}
              onDismiss={closeRestoreDialog}
            >
              <header className="form-dialog-header">
                <h2 id="event-restore-dialog-title">Event wiederherstellen</h2>
              </header>
              <p>
                Event „{restoreTarget.row.name}“ · Status:{' '}
                {statuses.find(
                  (status) => status.code === restoreTarget.row.status,
                )?.label ?? restoreTarget.row.status}{' '}
                · entfernt am{' '}
                {new Date(restoreTarget.row.deletedAt).toLocaleDateString(
                  'de-DE',
                )}
              </p>
              <p>
                Frühere Ressourcenbuchungen bleiben freigegeben und werden nicht
                automatisch neu gebucht.
              </p>
              {restoreTarget.row.status === 'booked' && (
                <p>
                  Der Eventstatus wird auf Option gesetzt; Ressourcen müssen neu
                  zugewiesen werden.
                </p>
              )}
              <div className="form-dialog-footer">
                <button
                  type="button"
                  className="secondary-action"
                  onClick={closeRestoreDialog}
                >
                  Abbrechen
                </button>
                <button
                  type="button"
                  className="primary-action"
                  onClick={() => {
                    const row = restoreTarget.row;
                    setRestoreTarget(null);
                    void restoreRemoved(row);
                  }}
                >
                  Wiederherstellen
                </button>
              </div>
            </ModalDialog>
          )}
          {!viewingRemoved && !loading && !loadFailed && !shown.length && (
            <p>Keine Events gefunden.</p>
          )}
          {visibleGroups.map(({ month, entries }) => {
            const label = month
              ? new Intl.DateTimeFormat('de-DE', {
                  month: 'long',
                  year: 'numeric',
                  timeZone: 'UTC',
                }).format(new Date(month + '-01T12:00:00Z'))
              : 'Ohne Datum';
            return (
              <section
                className="event-month"
                key={month}
                aria-label={label}
                hidden={
                  showingDetail && !entries.some((row) => row.id === detailId)
                }
              >
                <MonthHeading hidden={showingDetail}>
                  {label}{' '}
                  <span className="event-month-count">
                    {'\u00b7 '}
                    {entries.length} {entries.length === 1 ? 'Event' : 'Events'}
                  </span>
                </MonthHeading>
                <ul className="event-list">
                  {entries.map((row) => (
                    <li
                      key={row.id}
                      id={'event-row-' + row.id}
                      className="event-card"
                      data-status={row.status}
                      hidden={showingDetail && row.id !== detailId}
                    >
                      <div className="event-row" hidden={showingDetail}>
                        <a
                          className="event-summary"
                          href={
                            (hasAreaShortcut
                              ? window.location.pathname +
                                (listSearch.size
                                  ? '?' + listSearch.toString()
                                  : '')
                              : '') +
                            '#event-' +
                            row.id
                          }
                          onClick={(event) => {
                            if (
                              event.button !== 0 ||
                              event.metaKey ||
                              event.ctrlKey ||
                              event.shiftKey ||
                              event.altKey
                            )
                              return;
                            if (window.getSelection?.()?.toString()) {
                              event.preventDefault();
                              return;
                            }
                            if (hasAreaShortcut) {
                              event.preventDefault();
                              updateUrlSearch(
                                { doc: '', mail: '' },
                                'event-' + row.id,
                              );
                            }
                            setOpenArea(null);
                            setDetailId(row.id);
                          }}
                        >
                          {/* The one open action of the row names itself; the
                          visible card keeps its own reading order. */}
                          <span className="sr-only">Öffnen: </span>
                          <span className="event-date">
                            {row.eventDate ? (
                              <>
                                <span className="event-date-day">
                                  {calendarDayNumber(row.eventDate)}
                                </span>
                                <span className="event-date-label">
                                  {calendarWeekdayShort(row.eventDate) +
                                    ' / ' +
                                    calendarMonthShort(row.eventDate)}
                                </span>
                                {row.startsAt && cardTime(row) && (
                                  <span className="event-time">
                                    {cardTime(row)}
                                  </span>
                                )}
                              </>
                            ) : (
                              <>
                                <span
                                  className="event-date-day"
                                  aria-hidden="true"
                                >
                                  –
                                </span>
                                <span className="event-date-label">
                                  ohne Datum
                                </span>
                              </>
                            )}
                          </span>
                          <span className="event-body">
                            <span className="event-status">
                              <span
                                className="event-status-mark"
                                aria-hidden="true"
                              />
                              {cardStatus(row)}
                            </span>
                            <span
                              className="event-type"
                              data-empty={
                                types.some(
                                  (type) => type.id === row.eventTypeId,
                                )
                                  ? undefined
                                  : 'true'
                              }
                            >
                              {cardType(row)}
                            </span>
                            <span className="event-title">{row.name}</span>
                            <span className="event-place">
                              {cardPlace(row)}
                            </span>
                            <span className="event-meta">
                              {/* H037: a date-only booking keeps its date
                              without an invented clock time. */}
                              {!row.startsAt && cardTime(row) && (
                                <span className="event-day-label">
                                  {cardTime(row)}
                                </span>
                              )}
                              {cardContact(row) && (
                                <span className="event-contact">
                                  {cardContact(row)}
                                </span>
                              )}
                              {/* BKP014.2: the assigned units stay plain
                              text within the single event link. */}
                              <span className="event-resources">
                                {resourceProjections[row.id] &&
                                (!resourceProjections[row.id]!.resources ||
                                  row.version >
                                    resourceProjections[row.id]!.version)
                                  ? 'Ressourcenstand nicht aktualisiert'
                                  : row.resources &&
                                      !validResources(row.resources) &&
                                      !resourceProjections[row.id]?.resources
                                    ? 'Ressourcenstand nicht aktualisiert'
                                    : eventResourcesText(
                                        resourceProjections[row.id]
                                          ?.resources ?? row.resources,
                                      )}
                              </span>
                              {/* A quiet origin label, not a status: the automatic
                              website option stays an ordinary event card. */}
                              {row.source.startsWith('Website:') && (
                                <span className="event-source-quiet">
                                  Website
                                </span>
                              )}
                            </span>
                          </span>
                        </a>
                        {/* UI-BKP-02: like Bookitup, the card itself is the
                            open action; the rarer actions sit behind one
                            quiet row menu instead of icons on every card. */}
                        <div className="event-actions">
                          <div
                            className="row-menu"
                            onKeyDown={(event) => {
                              if (event.key !== 'Escape' || openMenu !== row.id)
                                return;
                              event.preventDefault();
                              closeRowMenu(event.target as HTMLElement).focus();
                            }}
                          >
                            <button
                              type="button"
                              className="icon-action tier-quiet-icon row-menu-toggle"
                              aria-label={`Weitere Aktionen: ${row.name}`}
                              title="Weitere Aktionen"
                              aria-haspopup="true"
                              {...menuToggleProps(
                                'event-row-menu-' + row.id,
                                openMenu === row.id,
                                (open) =>
                                  setOpenMenu(rowMenuState(row.id, open, '')),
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
                            {/* A popover instead of a native disclosure:
                                500 cards with <details> broke the load budget;
                                a closed popover costs no layout. */}
                            {menuRendered(openMenu === row.id) && (
                              <div
                                className="row-menu-panel popover-menu"
                                {...menuPanelProps(
                                  'event-row-menu-' + row.id,
                                  openMenu === row.id,
                                  (open) =>
                                    setOpenMenu(rowMenuState(row.id, open, '')),
                                )}
                              >
                                {/* Only the open menu renders its actions:
                                  long lists stay light (500-card budget). */}
                                {openMenu === row.id && (
                                  <>
                                    <button
                                      type="button"
                                      className="tertiary-action"
                                      disabled={busy || editing}
                                      aria-label={`Event duplizieren: ${row.name}`}
                                      onClick={(event) => {
                                        closeRowMenu(event.currentTarget);
                                        duplicateEvent(row);
                                      }}
                                    >
                                      Event duplizieren
                                    </button>
                                    <button
                                      type="button"
                                      className="tertiary-action"
                                      disabled={busy}
                                      aria-label={`Event bearbeiten: ${row.name}`}
                                      onClick={(event) => {
                                        // Focus returns to the menu button, which
                                        // stays visible while the menu is closed.
                                        editReturnFocus.current = closeRowMenu(
                                          event.currentTarget,
                                        );
                                        setCreating(false);
                                        setCreateInitial(null);
                                        // A new editing context always starts on the event.
                                        setView('event');
                                        setVenue(
                                          initialVenueText(
                                            row,
                                            locations.find(
                                              (choice) =>
                                                choice.id === row.locationId,
                                            ),
                                          ),
                                        );
                                        setVenueEdited(false);
                                        setDraft(row);
                                        setEditing(true);
                                      }}
                                    >
                                      Event bearbeiten
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                      {detailId === row.id && (
                        <>
                          <EventDetails
                            key={row.id}
                            revision={row.version}
                            id={row.id}
                            csrfToken={csrfToken}
                            initialArea={openArea ?? undefined}
                            statuses={statuses}
                            states={states}
                            types={types}
                            packages={packages}
                            locations={locations}
                            onLocationCreated={(location) => {
                              setLocations((current) => [...current, location]);
                            }}
                            onRecordConfirmed={(confirmed) => {
                              ++resourceProjectionSequence.current;
                              ++sequence.current;
                              setLoading(false);
                              setRows((current) =>
                                current.map((entry) =>
                                  entry.id === confirmed.id &&
                                  confirmed.version >= entry.version
                                    ? {
                                        ...confirmed,
                                        ...(entry.resources
                                          ? { resources: entry.resources }
                                          : {}),
                                      }
                                    : entry,
                                ),
                              );
                              deferRecordList();
                              if (detailIdRef.current !== confirmed.id)
                                flushRecordList();
                            }}
                            onResourceConfirmed={(confirmed) => {
                              void refreshResourceProjection(confirmed);
                            }}
                            onRecordDirtyChange={(dirty) => {
                              recordDirty.current = dirty;
                            }}
                            onChanged={async (
                              message = 'Eventstatus gespeichert.',
                            ) => {
                              setMessage(message);
                              deferRecordList();
                            }}
                            onDuplicate={duplicateEvent}
                            onEdit={(event) => {
                              setCreating(false);
                              setCreateInitial(null);
                              // A new editing context always starts on the event.
                              setView('event');
                              setVenue(
                                initialVenueText(
                                  event,
                                  locations.find(
                                    (choice) => choice.id === event.locationId,
                                  ),
                                ),
                              );
                              setVenueEdited(false);
                              setDraft(event);
                              setEditing(true);
                              detailIdRef.current = null;
                              openGroup.current = null;
                              setDetailId(null);
                              window.history.replaceState(null, '', '#events');
                              flushRecordList();
                            }}
                            onClose={() => {
                              detailIdRef.current = null;
                              openGroup.current = null;
                              setDetailId(null);
                              window.location.hash = 'events';
                              flushRecordList();
                              requestAnimationFrame(() =>
                                document
                                  .getElementById('event-row-' + row.id)
                                  ?.querySelector<HTMLAnchorElement>(
                                    '.event-summary',
                                  )
                                  ?.focus(),
                              );
                            }}
                            onRemoved={(
                              removalMessage = 'Event entfernt. Finale Dokumente und Historie bleiben erhalten.',
                            ) => {
                              recordDirty.current = false;
                              detailIdRef.current = null;
                              openGroup.current = null;
                              setDetailId(null);
                              window.history.replaceState(null, '', '#events');
                              setMessage(removalMessage);
                              void Promise.all([
                                refresh()
                                  .then(() => true)
                                  .catch(() => false),
                                loadRemoved(),
                              ]).then(([activeLoaded, removedLoaded]) => {
                                if (!activeLoaded || !removedLoaded) {
                                  setReloadWarning(true);
                                  setMessage(
                                    removalMessage +
                                      ' Listenaktualisierung fehlgeschlagen; bitte neu laden.',
                                  );
                                }
                              });
                            }}
                          />
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
      {creating && (
        <EventCreateDialog
          key={
            createInitial
              ? `copy:${createInitial.id}:${createInitial.version}`
              : 'new'
          }
          csrfToken={csrfToken}
          timeZone={timeZone}
          statuses={statuses}
          types={types}
          packages={packages}
          locations={locations}
          contacts={contacts}
          initial={createInitial}
          onClose={closeCreate}
          onCreated={created}
        />
      )}
    </section>
  );
}
