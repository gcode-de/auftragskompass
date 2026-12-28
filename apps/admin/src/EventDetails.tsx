import { BackButton } from './BackButton.js';
import { navigateWorkspace } from './url-state.js';
import { TaskBoard, type TaskCreateRequest } from './Tasks.js';
import {
  clearActionSearch,
  completeTaskAction,
  readActionRequest,
  type ActionRequest,
  type DocumentKind,
} from './TaskActions.js';
import { Snackbar } from './Snackbar.js';
import { ResourceAssignments } from './ResourceAssignments.js';
import { EventDocuments } from './EventDocuments.js';
import { EventMails } from './EventMails.js';
import { EventLogistics } from './EventLogistics.js';
import { EventLibraryFiles } from './EventLibraryFiles.js';
import { eventPhase, todayInZone } from './event-phase.js';
import { useFeatureSettings } from './feature-settings.js';
import {
  canonicalEventRow,
  eventInput,
  validEventRow,
  type ChoiceField,
  type EventInlineHandle,
  type InPlaceField,
  type ConfirmedContact,
} from './EventInlineEditor.js';
import type { VenueChoice } from './venue.js';
import type { ContactHit } from './ContactPicker.js';
import { useAutoRefresh } from './auto-refresh.js';
import { registerUnsavedChanges } from './unsaved-changes.js';
import { useEffect, useRef, useState } from 'react';
import { activeState } from './status-names.js';
import type { EventRow, RemovedEvent } from './EventPanel.js';
import type { EventState } from './EventStatesPanel.js';
import type { OpenPoint } from './event-next-action.js';
import { EventAttention } from './EventAttention.js';
import { EventRecordAside } from './EventRecordAside.js';
import { EventRecordHead } from './EventRecordHead.js';
import { EventRecordJournal } from './EventRecordJournal.js';
import { EventRecordOverview } from './EventRecordOverview.js';
import type { Area, Detail } from './event-record-types.js';
export type { Area };
const areas: { value: Area; label: string; icon: string }[] = [
  {
    value: 'details',
    label: 'Details',
    icon: 'M6 3.75h8l4 4V20.25H6zM14 3.75v4h4M9 12h6m-6 3.5h6',
  },
  {
    value: 'resources',
    label: 'Ressourcen',
    icon: 'M12 3.75a2.25 2.25 0 1 0 0 4.5 2.25 2.25 0 0 0 0-4.5ZM5.25 15.75a2.25 2.25 0 1 0 0 4.5 2.25 2.25 0 0 0 0-4.5Zm13.5 0a2.25 2.25 0 1 0 0 4.5 2.25 2.25 0 0 0 0-4.5ZM12 8.25v3m0 0H7.5v4.5m4.5-4.5h4.5v4.5',
  },
  {
    value: 'files',
    label: 'Dateien',
    icon: 'M3.75 7.25h6l1.75 2h8.75v9.5H3.75zM3.75 7.25V5.5h6l1.75 1.75',
  },
  {
    value: 'mails',
    label: 'E-Mails',
    icon: 'M3.75 5.75h16.5v12.5H3.75zM4.25 6.5 12 12.25 19.75 6.5',
  },
  // TASKS-01: the event's own tasks beside its other work areas.
  {
    value: 'tasks',
    label: 'Aufgaben',
    icon: 'M9 6.5h10M9 12h10M9 17.5h10M4.5 6.5l1 1 1.75-2M4.5 12l1 1 1.75-2M4.5 17.5l1 1 1.75-2',
  },
  // DESIGN-59 (Nr. 24): the agreed pickup, delivery and return of the event.
  {
    value: 'logistics',
    label: 'Logistik',
    icon: 'M3 7.5h9v9H3zM12 10.5h3.75l2.25 2.25v3.75H12M7.5 18.4a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.8Zm9 0a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.8Z',
  },
];
// UNDO-01: changes between these move no reservation.
const reversibleStatuses = new Set(['inquiry', 'option']);
const savedMessages: Record<'schedule' | ChoiceField, string> = {
  schedule: 'Termin gespeichert.',
  locationId: 'Ort gespeichert.',
  packageId: 'Paket gespeichert.',
  eventTypeId: 'Eventart gespeichert.',
};
const correctableStatusConflicts = new Set([
  'import_review_required',
  'reservations_need_review',
  'resource_conflict',
  'unit_unavailable',
]);
const resourceStatusConflicts = new Set([
  'reservations_need_review',
  'resource_conflict',
  'unit_unavailable',
]);
// A wide frame keeps contact and place beside the main information; the narrow
// frame offers the same context behind one deliberate disclosure, so the form
// stays the first thing. Without a media query the context stays visible
// instead of disappearing silently.
function useWideRecord() {
  const [wide, setWide] = useState(
    () =>
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(min-width: 64rem)').matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const viewport = window.matchMedia('(min-width: 64rem)');
    const changed = () => setWide(viewport.matches);
    viewport.addEventListener('change', changed);
    return () => viewport.removeEventListener('change', changed);
  }, []);
  return wide;
}
function clockText(instant: string, timeZone: string) {
  return new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(instant));
}
// The head keeps the same stored values as the record body: the genuine
// schedule and the effective place. A date-only booking says so instead of
// inventing a clock time (H037), and a missing place stays open, not an error.
function headSchedule(event: Detail['event']) {
  if (!event.startsAt)
    return event.eventDate ? 'Tagesbuchung, ohne Uhrzeit' : '';
  return event.endsAt
    ? clockText(event.startsAt, event.timeZone) +
        '–' +
        clockText(event.endsAt, event.timeZone) +
        ' Uhr'
    : 'ab ' + clockText(event.startsAt, event.timeZone) + ' Uhr';
}
function effectivePlace(event: Detail['event'], location: Detail['location']) {
  if (event.venueOverride)
    return (event.venue ?? '').trim().replace(/\s*\n\s*/g, ', ');
  if (!location) return '';
  return [
    location.name,
    location.street,
    [location.postalCode, location.city].filter(Boolean).join(' '),
  ]
    .filter((part) => Boolean(part?.trim()))
    .join(', ');
}
export function EventDetails({
  id,
  revision = 0,
  csrfToken,
  statuses,
  states = [],
  onChanged,
  onDuplicate,
  onClose,
  onRemoved,
  types = [],
  packages = [],
  locations = [],
  onLocationCreated,
  onRecordConfirmed,
  onResourceConfirmed,
  onRecordDirtyChange,
  initialArea,
}: {
  id: string;
  revision?: number;
  csrfToken: string;
  statuses: { code: string; label: string }[];
  states?: EventState[];
  onChanged: (message?: string) => Promise<void>;
  onDuplicate?: (event: EventRow) => void;
  onClose: () => void;
  onRemoved?: (message?: string, removed?: RemovedEvent) => void;
  types?: VenueChoice[];
  packages?: VenueChoice[];
  locations?: VenueChoice[];
  onLocationCreated?: (location: VenueChoice) => void;
  onRecordConfirmed?: (row: EventRow) => void;
  onResourceConfirmed?: (row: EventRow) => void;
  onRecordDirtyChange?: (dirty: boolean) => void;
  /** DESIGN-64 (Nr. 29): a one-off open lands the record in this area. */
  initialArea?: Area | undefined;
}) {
  // UI-BKP-10: a link from the document overview names one document; the
  // file then opens in "Dateien" with that document.
  const [openDocumentId] = useState(() => {
    const doc = new URLSearchParams(window.location.search).get('doc');
    return doc &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        doc,
      )
      ? doc
      : null;
  });
  // A notification link "Antwort in der App" (`?mail=new`) opens the record
  // in E-Mails with the composer, once. TASKS-03: a task's action link names
  // an area, a mail template, a document kind or a status the same way.
  const [linkedAction] = useState(() =>
    readActionRequest(new URLSearchParams(window.location.search)),
  );
  const [area, setArea] = useState<Area>(() =>
    openDocumentId ? 'files' : (linkedAction?.area ?? initialArea ?? 'details'),
  );
  // DESIGN-89 (UX-Review Nr. 41): the logistics module can be switched off;
  // its area and panel then disappear from the record. Until the settings
  // load every module stays visible, so a failed load never hides work.
  const { features } = useFeatureSettings();
  const visibleAreas = areas.filter(
    (entry) => entry.value !== 'logistics' || features.logistics,
  );
  const [pointRequest, setPointRequest] = useState<{
    point: OpenPoint;
    request: number;
  } | null>(null);
  const [taskFocus, setTaskFocus] = useState<{
    id: string;
    request: number;
  } | null>(() =>
    linkedAction?.area === 'tasks' && linkedAction.taskId
      ? { id: linkedAction.taskId, request: 0 }
      : null,
  );
  // DESIGN-58 (Nr. 23): a note hands a prefilled task request to the task
  // area; a task created from a note links back from its note.
  const [taskCreateRequest, setTaskCreateRequest] =
    useState<TaskCreateRequest | null>(null);
  const [noteTaskLinks, setNoteTaskLinks] = useState<Record<string, string>>(
    {},
  );
  const sourceFocus = useRef<string | null>(null);
  const taskRequestFocus = useRef(false);
  const taskSourceHandled = useRef(false);
  const taskRefreshSequence = useRef(0);
  const pointSequence = useRef(0);
  const handledPoint = useRef(0);
  const newMailButton = useRef<HTMLButtonElement>(null),
    pendingAction = useRef<ActionRequest | null>(linkedAction),
    statusTask = useRef<{ taskId: string | null; status: string } | null>(null);
  const [createRequest, setCreateRequest] = useState<{
      id: number;
      kind: DocumentKind;
      taskId: string | null;
    } | null>(null),
    [statusRequest, setStatusRequest] = useState<{
      id: number;
      status: string;
    } | null>(null);
  // DESIGN-97: das Statusmenü des Überblicks öffnet sich für eine von einer
  // Aufgabe angeforderte Statuswahl, damit sie Fokus bekommen kann wie das
  // alte Segment.
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  useEffect(() => {
    if (linkedAction) clearActionSearch();
  }, []);
  const [editingDocument, setEditingDocument] = useState(false);
  // MAIL-STATUS-01: raised by every send order so the mail list reloads.
  const [mailRevision, setMailRevision] = useState(0);
  const [dispatchRevision, setDispatchRevision] = useState(0);
  // UI-PARITY-02: "Neue Mail schreiben" in the E-Mails area opens the
  // compose dialog the documents own.
  const [composeRequest, setComposeRequest] = useState<{
    id: number;
    trigger: HTMLElement;
    templateId?: string | null;
    taskId?: string | null;
  } | null>(null);
  // The editors exist once the record is loaded; the action waits for them.
  useEffect(() => {
    const request = pendingAction.current;
    if (!request || !newMailButton.current) return;
    pendingAction.current = null;
    runAction(request);
  });
  function runAction(request: ActionRequest) {
    const id = Date.now();
    setArea(request.area);
    if (request.mail)
      setComposeRequest({
        id,
        trigger: newMailButton.current!,
        templateId: request.mail.templateId,
        taskId: request.taskId,
      });
    if (request.create)
      setCreateRequest({ id, kind: request.create, taskId: request.taskId });
    if (request.status) {
      statusTask.current = { taskId: request.taskId, status: request.status };
      setStatusRequest({ id, status: request.status });
    }
  }
  const wideRecord = useWideRecord();
  const eventAside = useRef<HTMLElement>(null);
  const [locationTrigger, setLocationTrigger] =
    useState<HTMLButtonElement | null>(null);
  const [locationNotice, setLocationNotice] = useState('');
  const createdLocations = useRef<VenueChoice[]>([]);
  const availableLocations = [
    ...locations,
    ...createdLocations.current.filter(
      (created) => !locations.some((place) => place.id === created.id),
    ),
  ];
  function closeLocationDialog() {
    setLocationTrigger(null);
    locationTrigger?.focus();
  }
  function locationCreated(location: VenueChoice) {
    createdLocations.current.push(location);
    onLocationCreated?.(location);
    const assigning = inline.current?.chooseField('locationId', location.id);
    setInPlace(null);
    setLocationNotice(
      assigning
        ? ''
        : 'Location angelegt. Bitte unter „Gespeicherter Ort“ zuordnen.',
    );
    closeLocationDialog();
  }
  const record = useRef<HTMLElement>(null);
  const [contactFieldsTarget, setContactFieldsTarget] =
    useState<HTMLDivElement | null>(null);
  const detailsPanel = useRef<HTMLDivElement>(null),
    resourcesPanel = useRef<HTMLDivElement>(null),
    filesPanel = useRef<HTMLDivElement>(null),
    mailsPanel = useRef<HTMLDivElement>(null),
    tasksPanel = useRef<HTMLDivElement>(null),
    logisticsPanel = useRef<HTMLDivElement>(null),
    focusedArea = useRef<Area>('details'),
    loadSequence = useRef(0),
    saving = useRef(false),
    resourceMutation = useRef(false),
    metadataDirty = useRef(false),
    metadataEditorDirty = useRef(false),
    inline = useRef<EventInlineHandle>(null),
    // A reload replaces the form values. Both refs mark unsaved input so a
    // retry can never discard it silently.
    dirty = useRef(false),
    resourcesDirty = useRef(false),
    loadedVersion = useRef<number | null>(null),
    loadedId = useRef<string | null>(null),
    attemptedRevision = useRef<number | null>(null);
  const [epoch, setEpoch] = useState(0),
    [data, setData] = useState<Detail | null>(null),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [removing, setRemoving] = useState(false),
    [loading, setLoading] = useState(true),
    [loadFailed, setLoadFailed] = useState(false),
    [refreshDeferred, setRefreshDeferred] = useState(false),
    [reloadWarning, setReloadWarning] = useState(false),
    // QW2: the tenant's cancellation reasons and the status the form shows.
    [reasons, setReasons] = useState<VenueChoice[]>([]);
  // DESIGN-86 (UX-Review Nr. 38): the status segment saves on the click;
  // only consequential changes confirm first, and cancelling keeps the old
  // status. The saved state shows at the field (DESIGN-41 pattern).
  const [statusUndo, setStatusUndo] = useState<{
    status: string;
    stateId: string | null;
  } | null>(null);
  const [statusSaveState, setStatusSaveState] = useState<
    'saving' | 'saved' | 'error' | undefined
  >();
  const [statusConfirm, setStatusConfirm] = useState<{
    code: string;
    stateId?: string | undefined;
    label: string;
  } | null>(null);
  const [cancelReasonDraft, setCancelReasonDraft] = useState('');
  // DESIGN-85 (UX-Review Nr. 37): the record opens as an overview; the edit
  // form is a deliberate step and every overview value opens exactly its
  // own field.
  const [detailsFormOpen, setDetailsFormOpen] = useState(false);
  // DESIGN-88 (UX-Review Nr. 40): the aside shows the cards that count for
  // the event's phase; the rest folds into „Weitere Bereiche", never deleted.
  const phase = data
    ? eventPhase(
        data.event.status,
        data.event.eventDate,
        todayInZone(data.event.timeZone),
      )
    : 'plan';
  const overviewFocus = useRef<
    ((root: HTMLElement) => HTMLElement | null) | null
  >(null);
  const primaryColumn = useRef<HTMLDivElement | null>(null);
  // EDIT-PLACE-01: one value at a time opens where it stands.
  const [inPlace, setInPlace] = useState<InPlaceField | null>(null),
    [inPlaceTarget, setInPlaceTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const resolve = overviewFocus.current;
    if (!detailsFormOpen || !resolve || !primaryColumn.current) return;
    overviewFocus.current = null;
    resolve(primaryColumn.current)?.focus();
  }, [detailsFormOpen]);
  function openOverviewField(
    resolve: (root: HTMLElement) => HTMLElement | null,
  ) {
    // With the form already open the field takes focus right away; the
    // effect below only runs on the opening step.
    if (detailsFormOpen && primaryColumn.current) {
      resolve(primaryColumn.current)?.focus();
      return;
    }
    overviewFocus.current = resolve;
    setDetailsFormOpen(true);
  }
  const [metaBlocked, setMetaBlocked] = useState(false),
    [legacyBlocked, setLegacyBlocked] = useState(false),
    [resourceVersion, setResourceVersion] = useState<number | null>(null),
    [statusUncertain, setStatusUncertain] = useState(false),
    [statusResourceCorrection, setStatusResourceCorrection] = useState(false);
  const statusUncertainRef = useRef(false),
    resourceUncertainRef = useRef(false),
    documentEditorProtected = useRef(false);
  function hasRecordChanges() {
    return (
      metadataDirty.current ||
      dirty.current ||
      resourcesDirty.current ||
      saving.current ||
      resourceMutation.current ||
      statusUncertainRef.current ||
      resourceUncertainRef.current ||
      documentEditorProtected.current
    );
  }
  function documentEditorProtectionChanged(value: boolean) {
    documentEditorProtected.current = value;
    onRecordDirtyChange?.(hasRecordChanges());
  }
  function refreshMetadataDirty() {
    const value = metadataEditorDirty.current;
    metadataDirty.current = value;
    setLegacyBlocked(value);
    onRecordDirtyChange?.(hasRecordChanges());
  }
  function metadataChanged(value: boolean) {
    metadataEditorDirty.current = value;
    refreshMetadataDirty();
  }
  function legacyChanged() {
    onRecordDirtyChange?.(hasRecordChanges());
    setMetaBlocked(
      dirty.current ||
        resourcesDirty.current ||
        saving.current ||
        resourceMutation.current ||
        statusUncertainRef.current ||
        resourceUncertainRef.current,
    );
  }
  function applyConfirmed(
    row: EventRow,
    contact?: ContactHit,
    details?: ConfirmedContact[],
    known?: ContactHit[],
  ) {
    const chosenLocation =
      createdLocations.current.find((item) => item.id === row.locationId) ??
      locations.find((item) => item.id === row.locationId);
    ++loadSequence.current;
    loadedVersion.current = row.version;
    loadedId.current = row.id;
    if (!resourceMutation.current && !resourceUncertainRef.current)
      setResourceVersion(row.version);
    setLoading(false);
    setData((current) =>
      current
        ? {
            ...current,
            event: {
              ...row,
              ...(row.resources
                ? { resources: row.resources }
                : current.event.resources
                  ? { resources: current.event.resources }
                  : {}),
            },
            contacts: [row.primaryContactId, ...row.additionalContactIds]
              .filter((id): id is string => id !== null)
              .map((id) => {
                const existing = (details ?? current.contacts).find(
                  (person) => person.id === id,
                );
                const searched = known?.find((person) => person.id === id);
                return {
                  id,
                  name:
                    existing?.name ??
                    ((searched ?? (contact?.id === id ? contact : undefined))
                      ? (searched ?? contact)!.name
                      : 'Zugeordneter Kontakt'),
                  contactPerson:
                    existing?.contactPerson ??
                    searched?.contactPerson ??
                    (contact?.id === id ? (contact.contactPerson ?? '') : ''),
                  email: existing?.email ?? '',
                  phone: existing?.phone ?? '',
                  mobile: existing?.mobile ?? '',
                  ...(existing?.addressForm
                    ? { addressForm: existing.addressForm }
                    : {}),
                  role: id === row.primaryContactId ? 'primary' : 'additional',
                  removed: existing?.removed === true,
                  detailsUnavailable:
                    !existing ||
                    ('detailsUnavailable' in existing &&
                      existing.detailsUnavailable === true),
                };
              }),
            eventType: row.eventTypeId
              ? (types.find((item) => item.id === row.eventTypeId) ??
                (current.eventType?.id === row.eventTypeId
                  ? current.eventType
                  : null))
              : null,
            package: row.packageId
              ? (packages.find((item) => item.id === row.packageId) ??
                (current.package?.id === row.packageId
                  ? current.package
                  : null))
              : null,
            location:
              row.locationId === current.location?.id
                ? current.location
                : chosenLocation
                  ? {
                      id: chosenLocation.id,
                      name: chosenLocation.name,
                      street: chosenLocation.street ?? '',
                      postalCode: chosenLocation.postalCode ?? '',
                      city: chosenLocation.city ?? '',
                      country: chosenLocation.country ?? '',
                      addressAttribution:
                        chosenLocation.addressAttribution ?? null,
                    }
                  : null,
          }
        : current,
    );
    onRecordConfirmed?.(row);
  }
  function adoptExternal(row: EventRow) {
    if (!inline.current?.adoptExternal(row)) throw Error('unconfirmed');
  }
  function mayReplaceDraft() {
    if (metadataDirty.current) return false;
    if (!dirty.current && !resourcesDirty.current) return true;
    if (!window.confirm('Ungespeicherte Eingaben verwerfen und neu laden?'))
      return false;
    dirty.current = false;
    resourcesDirty.current = false;
    legacyChanged();
    if (!statusUncertainRef.current && !resourceUncertainRef.current)
      setEpoch((current) => current + 1);
    return true;
  }
  async function load(ownMutation = false) {
    const current = ++loadSequence.current;
    attemptedRevision.current = revision;
    setLoading(true);
    try {
      const response = await fetch('/api/v1/events/' + id);
      if (!response.ok) throw Error('load');
      const next = (await response.json()) as Detail;
      if (!validEventRow(next.event, id)) throw Error('invalid event');
      const resources = next.event.resources;
      next.event = {
        ...canonicalEventRow(next.event),
        ...(resources ? { resources } : {}),
      };
      // A slower, older request must never overwrite a newer event state.
      if (current !== loadSequence.current) return false;
      // The user started editing while this request was in flight. Keep the
      // form untouched and offer the newer data explicitly instead.
      if (
        dirty.current ||
        resourcesDirty.current ||
        metadataDirty.current ||
        (!ownMutation && (saving.current || resourceMutation.current))
      ) {
        setRefreshDeferred(true);
        return false;
      }
      if (
        loadedVersion.current !== null &&
        loadedId.current === id &&
        next.event.version < loadedVersion.current
      ) {
        setRefreshDeferred(true);
        return false;
      }
      if (
        loadedId.current === id &&
        inline.current &&
        !inline.current.adoptExternal(canonicalEventRow(next.event))
      ) {
        setRefreshDeferred(true);
        return false;
      }
      loadedVersion.current = next.event.version;
      loadedId.current = next.event.id;
      if (!resourceMutation.current && !resourceUncertainRef.current)
        setResourceVersion(next.event.version);
      setData(next);
      setLoadFailed(false);
      setRefreshDeferred(false);
      setReloadWarning(false);
      return true;
    } catch (error) {
      if (current === loadSequence.current) {
        setLoadFailed(true);
        throw error;
      }
      return false;
    } finally {
      if (current === loadSequence.current) setLoading(false);
    }
  }
  function backgroundLoad() {
    if (dirty.current || resourcesDirty.current || metadataDirty.current) {
      setRefreshDeferred(true);
      return;
    }
    void load().catch(() => {});
  }
  useAutoRefresh(backgroundLoad, () => loading || busy || saving.current);
  useEffect(
    () => () => {
      ++loadSequence.current;
      onRecordDirtyChange?.(false);
    },
    [],
  );
  useEffect(
    () =>
      registerUnsavedChanges(
        () =>
          dirty.current ||
          metadataDirty.current ||
          resourcesDirty.current ||
          saving.current ||
          resourceMutation.current ||
          statusUncertainRef.current ||
          resourceUncertainRef.current,
        true,
      ),
    [],
  );
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (!hasRecordChanges()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, []);
  useEffect(() => {
    void load().catch(() => {});
  }, [id]);
  useEffect(() => {
    // Without the list the record still saves; the reason picker offers only
    // "no reason" and keeps a stored one.
    void fetch('/api/v1/master-data/cancellation_reason')
      .then((response) => (response.ok ? response.json() : []))
      .then((rows: unknown) =>
        setReasons(Array.isArray(rows) ? (rows as VenueChoice[]) : []),
      )
      .catch(() => setReasons([]));
  }, []);
  useEffect(() => {
    if (loading || loadFailed) return;
    if (loadedId.current === id && loadedVersion.current === revision) return;
    // A successful response that still carries an older version must not turn
    // the revision check into a request loop.
    if (attemptedRevision.current === revision) return;
    if (dirty.current || resourcesDirty.current || metadataDirty.current) {
      setRefreshDeferred(true);
      return;
    }
    void load().catch(() => {});
  }, [revision, loading, loadFailed]);
  useEffect(() => {
    if (data) {
      record.current?.scrollIntoView?.({ block: 'start' });
      record.current?.focus({ preventScroll: true });
    }
  }, [data?.event.id]);
  // Switching the work area moves the keyboard focus into the chosen area.
  // Nothing is unmounted, so every draft keeps its value.
  useEffect(() => {
    if (focusedArea.current === area) return;
    focusedArea.current = area;
    // DESIGN-58: a task request brings its own focus target into the task
    // area; the panel must not steal it.
    if (taskRequestFocus.current) {
      taskRequestFocus.current = false;
      return;
    }
    const panel = {
      details: detailsPanel,
      resources: resourcesPanel,
      files: filesPanel,
      mails: mailsPanel,
      tasks: tasksPanel,
      logistics: logisticsPanel,
    }[area];
    panel.current?.focus({ preventScroll: true });
  }, [area]);
  // DESIGN-89: a switched-off logistics module must not leave the record on a
  // hidden area; the fall back to Details keeps the record usable.
  useEffect(() => {
    if (!features.logistics && area === 'logistics') setArea('details');
  }, [features.logistics, area]);
  // DESIGN-58: "Zur Quelle" returns to the note inside the record; a source
  // that is gone says so instead of pretending.
  useEffect(() => {
    const noteId = sourceFocus.current;
    if (area !== 'details' || !noteId) return;
    sourceFocus.current = null;
    const element = document.getElementById('note-' + noteId);
    if (element) element.focus();
    else setMessage('Die Quelle ist nicht mehr verfügbar.');
  }, [area]);
  // DESIGN-58 (Nr. 23, zweite Einheit): the mailbox hands an assigned
  // message to the task form. Only a message of this event may become its
  // source; a message that is gone says so instead of pretending.
  useEffect(() => {
    const messageId = linkedAction?.taskSource;
    if (!messageId || !data || taskSourceHandled.current) return;
    taskSourceHandled.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(
          '/api/v1/mail/messages/' + encodeURIComponent(messageId),
        );
        if (!response.ok) throw Error('load');
        const mail = (await response.json()) as {
          eventId?: string | null;
          subject?: string;
          sentAt?: string | null;
          createdAt?: string;
        };
        if (cancelled) return;
        if (mail.eventId !== data.event.id) {
          setMessage('Die Quelle ist nicht mehr verfügbar.');
          return;
        }
        const stamp = mail.sentAt ?? mail.createdAt;
        const when = stamp
          ? new Intl.DateTimeFormat('de-DE', {
              dateStyle: 'medium',
              timeStyle: 'short',
            }).format(new Date(stamp))
          : '';
        const label = when ? 'Nachricht vom ' + when : 'Nachricht';
        taskRequestFocus.current = true;
        setTaskCreateRequest({
          id: Date.now(),
          title: (mail.subject ?? '').trim().slice(0, 200) || label,
          source: { kind: 'mail', id: messageId },
          sourceLabel: label,
        });
        setArea('tasks');
      } catch {
        if (!cancelled) setMessage('Die Quelle ist nicht mehr verfügbar.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [data, linkedAction]);
  useEffect(() => {
    if (
      !pointRequest ||
      handledPoint.current === pointRequest.request ||
      area !== pointRequest.point.area
    )
      return;
    handledPoint.current = pointRequest.request;
    const point = pointRequest.point;
    if (point.key === 'contact' && eventAside.current) {
      const disclosure = eventAside.current.querySelector<HTMLDetailsElement>(
        '.event-contact-edit',
      );
      if (disclosure) {
        disclosure.open = true;
        disclosure.querySelector<HTMLElement>('input[type=search]')?.focus();
      }
    } else if (point.key === 'date') {
      // DESIGN-85 (UX-Review Nr. 37): the date field lives in the edit
      // form, so opening the point opens the form and focuses the field.
      openOverviewField((root) =>
        root.querySelector('input[name="eventDate"]'),
      );
    } else if (point.area !== 'tasks') {
      const panel = resourcesPanel.current;
      panel?.focus();
    }
  }, [pointRequest, area]);
  useEffect(() => {
    const panel = resourcesPanel.current;
    if (
      !panel ||
      area !== 'resources' ||
      pointRequest?.point.area !== 'resources'
    )
      return;
    const focusControl = () => {
      if (document.activeElement !== panel) return false;
      const control = panel.querySelector<HTMLElement>(
        'input[type=checkbox]:not(:disabled)',
      );
      if (!control) return false;
      control.focus();
      return true;
    };
    if (focusControl()) return;
    const observer = new MutationObserver(() => {
      if (focusControl()) observer.disconnect();
    });
    observer.observe(panel, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['disabled'],
    });
    return () => observer.disconnect();
  }, [area, pointRequest]);
  function openPoint(point: OpenPoint) {
    if (hasRecordChanges() || busy || loading) {
      setMessage('Bitte zuerst die offenen Eingaben abschließen.');
      return;
    }
    const request = ++pointSequence.current;
    if (point.taskId) setTaskFocus({ id: point.taskId, request });
    setPointRequest({ point, request });
    setArea(point.area);
  }
  // TASKS-03/DESIGN-86/DESIGN-97: the requested status choice is focused in
  // the overview's status menu; the menu opens so the choice is reachable,
  // and the operator confirms it with one click. Consequential changes
  // confirm in the dialog, so saving is no longer a separate step.
  useEffect(() => {
    if (!statusRequest) return;
    if (!statusMenuOpen) {
      setStatusMenuOpen(true);
      return;
    }
    record.current
      ?.querySelector<HTMLButtonElement>(
        '.event-status-menu [data-status-choice="' +
          statusRequest.status +
          '"]',
      )
      ?.focus();
    setStatusRequest(null);
  });
  // DESIGN-86/DESIGN-97: a click on a choice saves at once; only changes with
  // reservation effect (to or from "booked"/"cancelled") confirm first.
  function chooseStatus(choice: {
    code: string;
    stateId?: string | undefined;
    label: string;
  }) {
    if (!data || busy || loading) return;
    const current = data.event.status;
    if (
      choice.code === current &&
      (!choice.stateId ||
        choice.stateId === activeState(states, current, data.event.stateId)?.id)
    )
      return;
    setStatusSaveState(undefined);
    setStatusResourceCorrection(false);
    if (
      choice.code !== current &&
      (choice.code === 'booked' ||
        choice.code === 'cancelled' ||
        current === 'booked' ||
        current === 'cancelled')
    ) {
      setStatusConfirm(choice);
      setCancelReasonDraft(data.event.cancellationReasonId ?? '');
      return;
    }
    void saveStatus({
      status: choice.code,
      stateId: choice.stateId,
      // Another name for the same status keeps what belongs to that status.
      ...(choice.code === 'cancelled' && data.event.cancellationReasonId
        ? { cancellationReasonId: data.event.cancellationReasonId }
        : {}),
    });
  }
  // DESIGN-86 (UX-Review Nr. 38): the status saves like every other field –
  // the menu choices hand their choice straight to this versioned save.
  async function saveStatus(
    choice: {
      status: string;
      stateId?: string | null | undefined;
      cancellationReasonId?: string;
    },
    undoable = true,
  ) {
    if (
      saving.current ||
      statusUncertainRef.current ||
      resourceUncertainRef.current ||
      resourceMutation.current ||
      resourcesDirty.current ||
      metadataDirty.current
    )
      return;
    saving.current = true;
    ++loadSequence.current;
    setStatusResourceCorrection(false);
    setStatusSaveState('saving');
    legacyChanged();
    setBusy(true);
    setMessage('');
    setStatusUndo(null);
    const before = data!.event;
    try {
      // STATUS-01: a chosen tenant status names its base status too.
      const chosen = choice.stateId
        ? states.find((state) => state.id === choice.stateId)
        : undefined;
      const status = chosen?.baseStatus ?? choice.status;
      const reason = String(choice.cancellationReasonId ?? '');
      const response = await fetch('/api/v1/events/' + id, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          ...eventInput(data!.event),
          version: data!.event.version,
          status,
          ...(chosen
            ? { stateId: chosen.id }
            : choice.stateId === null
              ? { stateId: null }
              : {}),
          ...(status === 'cancelled'
            ? { cancellationReasonId: reason || null }
            : {}),
        }),
      });
      if (!response.ok) {
        setStatusSaveState('error');
        const error = (await response.json()) as { error: string };
        const uncertain =
          response.status >= 500 ||
          (response.status === 409 &&
            !correctableStatusConflicts.has(error.error));
        if (uncertain) {
          statusUncertainRef.current = true;
          setStatusUncertain(true);
          dirty.current = true;
          setMessage(
            response.status >= 500
              ? 'Serverantwort unklar. Vor einem erneuten Versuch den Serverstand abgleichen.'
              : error.error === 'conflict'
                ? 'Inzwischen geändert. Bitte Eingaben prüfen und den aktuellen Stand neu laden.'
                : 'Antwort unklar. Vor einem erneuten Versuch den Serverstand abgleichen.',
          );
          return;
        }
        setStatusResourceCorrection(
          response.status === 409 && resourceStatusConflicts.has(error.error),
        );
        setMessage(
          error.error === 'conflict'
            ? 'Inzwischen geändert. Bitte Eingaben prüfen und den aktuellen Stand neu laden.'
            : error.error === 'import_review_required'
              ? 'Ungeprüfte Bestandszusagen zuerst in der Import-Prüfliste abgleichen.'
              : error.error === 'resource_conflict'
                ? 'Die Ressourcenzuweisung kollidiert mit einer anderen Belegung. Bitte Zuweisungen prüfen.'
                : error.error === 'unit_unavailable'
                  ? 'Eine zugewiesene Ressource ist gesperrt oder nicht verfügbar. Bitte Zuweisungen prüfen.'
                  : error.error === 'reservations_need_review'
                    ? 'Der Termin hat sich geändert. Bitte Zuweisungen und Zeitraum prüfen.'
                    : 'Status konnte nicht gespeichert werden. Eingaben und Anmeldung prüfen.',
        );
        return;
      }
      const row: unknown = await response.json().catch(() => null);
      if (!validEventRow(row, id, data!.event.version + 1))
        throw Error('unconfirmed');
      adoptExternal(canonicalEventRow(row));
      // The PUT is confirmed; report it before reloading so a failing GET is
      // never mistaken for a failed save.
      setStatusSaveState('saved');
      setMessage('Status gespeichert.');
      // UNDO-01: booking and cancelling move reservations, which a second
      // change would not bring back; they ask beforehand instead. A closed
      // task would stay closed as well.
      if (
        undoable &&
        reversibleStatuses.has(before.status) &&
        reversibleStatuses.has(status) &&
        statusTask.current?.status !== status
      )
        setStatusUndo({
          status: before.status,
          stateId: before.stateId ?? null,
        });
      if (statusTask.current?.status === status) {
        void completeTaskAction(statusTask.current.taskId, csrfToken);
        statusTask.current = null;
      }
      dirty.current = false;
      setRefreshDeferred(false);
      try {
        await load(true);
        await onChanged();
      } catch {
        setReloadWarning(true);
      }
    } catch {
      statusUncertainRef.current = true;
      setStatusUncertain(true);
      setStatusResourceCorrection(false);
      setStatusSaveState('error');
      dirty.current = true;
      setMessage(
        'Verbindung fehlgeschlagen. Aktuellen Stand vor einem erneuten Versuch laden.',
      );
    } finally {
      saving.current = false;
      legacyChanged();
      setBusy(false);
    }
  }
  async function removeEvent() {
    if (!data || busy || loading || editingDocument || hasRecordChanges())
      return;
    saving.current = true;
    setBusy(true);
    setRemoving(true);
    setMessage('Event wird entfernt …');
    try {
      const response = await fetch('/api/v1/events/' + id, {
        method: 'DELETE',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ version: data.event.version, confirm: true }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (response.status >= 500) {
          onRemoved?.(
            'Entfernungsstatus unklar. Bitte den Eintrag in aktiver und entfernter Eventliste abgleichen.',
          );
          return;
        }
        setMessage(
          body?.error === 'conflict'
            ? 'Event wurde zwischenzeitlich geändert. Bitte neu laden.'
            : 'Event konnte nicht entfernt werden. Serverstand prüfen.',
        );
        return;
      }
      const result = (await response.json().catch(() => null)) as {
        id?: unknown;
        version?: unknown;
        deletedAt?: unknown;
      } | null;
      if (
        result?.id !== id ||
        result.version !== data.event.version + 1 ||
        typeof result.deletedAt !== 'string'
      ) {
        onRemoved?.(
          'Entfernungsstatus unklar. Bitte den Eintrag in aktiver und entfernter Eventliste abgleichen.',
        );
        return;
      }
      onRemoved?.(undefined, {
        id,
        name: data.event.name,
        status: data.event.status,
        eventDate: data.event.eventDate,
        version: result.version,
        deletedAt: result.deletedAt,
      });
    } catch {
      onRemoved?.(
        'Verbindung unklar. Bitte den Eintrag in aktiver und entfernter Eventliste abgleichen.',
      );
    } finally {
      saving.current = false;
      setBusy(false);
      setRemoving(false);
    }
  }
  function discardStatusDraftAndCorrectResources() {
    if (
      saving.current ||
      metadataDirty.current ||
      resourcesDirty.current ||
      resourceMutation.current ||
      statusUncertainRef.current ||
      resourceUncertainRef.current
    )
      return;
    dirty.current = false;
    setStatusResourceCorrection(false);
    setEpoch((current) => current + 1);
    setArea('resources');
    setMessage(
      'Statusentwurf verworfen. Ressourcenzuweisung korrigieren und den Status erneut setzen.',
    );
    legacyChanged();
  }
  async function reconcileStatus() {
    if (
      saving.current ||
      !window.confirm('Ungespeicherte Eingaben verwerfen und neu laden?')
    )
      return;
    saving.current = true;
    dirty.current = false;
    legacyChanged();
    try {
      if (!(await load(true))) throw Error('reload not adopted');
      statusUncertainRef.current = false;
      setStatusUncertain(false);
      setEpoch((current) => current + 1);
      setMessage('');
      legacyChanged();
    } catch {
      dirty.current = true;
    } finally {
      saving.current = false;
      legacyChanged();
    }
  }
  function retryLoad() {
    if (!mayReplaceDraft()) return;
    setRefreshDeferred(false);
    void load().catch(() => {});
  }
  function retryAfterSave() {
    if (!mayReplaceDraft()) return;
    setReloadWarning(false);
    setRefreshDeferred(false);
    void (async () => {
      try {
        await load();
        await onChanged();
      } catch {
        setReloadWarning(true);
      }
    })();
  }
  function discardDeferred() {
    if (!mayReplaceDraft()) return;
    setReloadWarning(false);
    setRefreshDeferred(false);
    void load().catch(() => {});
  }
  const schedule = data ? headSchedule(data.event) : '',
    place = data ? effectivePlace(data.event, data.location) : '',
    cancellationReason =
      data?.event.status === 'cancelled'
        ? reasons.find(
            (reason) => reason.id === data.event.cancellationReasonId,
          )?.name
        : undefined;
  return (
    <section
      ref={record}
      className="event-record"
      tabIndex={-1}
      aria-label="Event-Details"
      aria-busy={loading}
    >
      <div className="event-record-top-actions">
        {new URLSearchParams(window.location.search).get('workReturn') ===
          '1' && (
          <a
            className="secondary-action"
            href={(() => {
              const url = new URL(window.location.href);
              for (const key of ['doc', 'workAction', 'workReturn'])
                url.searchParams.delete(key);
              return url.pathname + url.search + '#documents';
            })()}
            onClick={(event) => {
              if (
                event.defaultPrevented ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              navigateWorkspace(event.currentTarget.href);
            }}
          >
            Zur Forderungsliste
          </a>
        )}
        <BackButton
          onClick={() => {
            if (
              hasRecordChanges() &&
              !window.confirm(
                'Bereich trotz ungespeicherter Eingaben verlassen? Laufende Speicherungen werden fortgesetzt.',
              )
            )
              return;
            onClose();
          }}
        />
      </div>
      <Snackbar
        message={message}
        action={
          statusUndo && message === 'Status gespeichert.'
            ? {
                label: 'Rückgängig',
                disabled: busy || loading,
                onClick: () => void saveStatus(statusUndo, false),
              }
            : null
        }
      />
      {statusUncertain && (
        <button type="button" onClick={() => void reconcileStatus()}>
          Serverstand prüfen und Eingaben verwerfen
        </button>
      )}
      {refreshDeferred && (
        <div className="reload-warning">
          <p role="status">
            Eine Aktualisierung steht aus. Sie wird zurückgehalten, damit deine
            ungespeicherten Eingaben erhalten bleiben.
          </p>
          <button
            type="button"
            className="secondary-action"
            disabled={busy || loading}
            onClick={discardDeferred}
          >
            Neu laden und Eingaben verwerfen
          </button>
        </div>
      )}
      {loadFailed && !reloadWarning && !refreshDeferred && (
        <div className="reload-warning">
          <p role="alert">
            Event-Details konnte nicht geladen werden.{' '}
            {data
              ? 'Der zuletzt geladene Stand bleibt sichtbar.'
              : 'Bitte erneut versuchen.'}
          </p>
          <button
            type="button"
            className="secondary-action"
            disabled={busy || loading}
            onClick={retryLoad}
          >
            Event-Details erneut laden
          </button>
        </div>
      )}
      {reloadWarning && (
        <div className="reload-warning">
          <p role="alert">
            Gespeichert, aber die Event-Details konnten nicht neu geladen
            werden. Es wurde nichts doppelt angelegt.
          </p>
          <button
            type="button"
            className="secondary-action"
            disabled={busy}
            onClick={retryAfterSave}
          >
            Event-Details erneut laden
          </button>
        </div>
      )}
      {loading && <p>Event-Details werden geladen …</p>}
      {data && (
        <div className="event-record-layout">
          {/* UI-BKP-03: Bookitup's record column - the head, the areas as a
              vertical list and the rare actions as quiet links at its foot. */}
          <EventRecordHead
            data={data}
            schedule={schedule}
            cancellationReason={cancellationReason}
            statuses={statuses}
            states={states}
            visibleAreas={visibleAreas}
            area={area}
            setArea={setArea}
            onDuplicate={onDuplicate}
            hasRecordChanges={hasRecordChanges}
            busy={busy}
            loading={loading}
            editingDocument={editingDocument}
            removeEvent={removeEvent}
            wide={wideRecord}
            place={place}
            // The app's own editor keeps the mail in the event's history.
            writeMail={() => {
              setArea('mails');
              setComposeRequest({
                id: Date.now(),
                trigger: newMailButton.current!,
              });
            }}
          />
          <div className="event-record-body">
            <div
              className="event-record-panel"
              role="region"
              aria-labelledby="event-panel-details"
              tabIndex={-1}
              ref={detailsPanel}
              hidden={area !== 'details'}
            >
              <h3 id="event-panel-details">Details</h3>
              <div className="event-detail-layout">
                <EventRecordOverview
                  data={data}
                  id={id}
                  busy={busy}
                  loading={loading}
                  statuses={statuses}
                  states={states}
                  csrfToken={csrfToken}
                  hasRecordChanges={hasRecordChanges}
                  openOverviewField={openOverviewField}
                  primaryColumn={primaryColumn}
                  inline={inline}
                  detailsFormOpen={detailsFormOpen}
                  setDetailsFormOpen={setDetailsFormOpen}
                  types={types}
                  packages={packages}
                  availableLocations={availableLocations}
                  contactFieldsTarget={contactFieldsTarget}
                  metaBlocked={metaBlocked}
                  legacyBlocked={legacyBlocked}
                  statusUncertain={statusUncertain}
                  dirty={dirty}
                  resourcesDirty={resourcesDirty}
                  metadataDirty={metadataDirty}
                  resourceMutation={resourceMutation}
                  saving={saving}
                  statusUncertainRef={statusUncertainRef}
                  resourceUncertainRef={resourceUncertainRef}
                  chooseStatus={chooseStatus}
                  statusMenuOpen={statusMenuOpen}
                  setStatusMenuOpen={setStatusMenuOpen}
                  statusSaveState={statusSaveState}
                  statusConfirm={statusConfirm}
                  setStatusConfirm={setStatusConfirm}
                  cancelReasonDraft={cancelReasonDraft}
                  setCancelReasonDraft={setCancelReasonDraft}
                  saveStatus={saveStatus}
                  reasons={reasons}
                  statusResourceCorrection={statusResourceCorrection}
                  discardStatusDraftAndCorrectResources={
                    discardStatusDraftAndCorrectResources
                  }
                  metadataChanged={metadataChanged}
                  applyConfirmed={applyConfirmed}
                  wideRecord={wideRecord}
                  inPlace={inPlace}
                  setInPlace={setInPlace}
                  inPlaceTarget={inPlaceTarget}
                  setScheduleTarget={setInPlaceTarget}
                  onSaved={(field) => {
                    setStatusUndo(null);
                    setMessage(savedMessages[field] ?? '');
                  }}
                  attention={
                    <EventAttention
                      data={data}
                      wide={wideRecord}
                      active={area === 'details'}
                      revision={dispatchRevision}
                      openPoint={openPoint}
                      openFiles={() => setArea('files')}
                    />
                  }
                />
                <EventRecordAside
                  data={data}
                  csrfToken={csrfToken}
                  wideRecord={wideRecord}
                  eventAside={eventAside}
                  place={place}
                  phase={phase}
                  features={features}
                  dispatchRevision={dispatchRevision}
                  metaBlocked={metaBlocked}
                  loading={loading}
                  locationNotice={locationNotice}
                  locationTrigger={locationTrigger}
                  setLocationTrigger={setLocationTrigger}
                  closeLocationDialog={closeLocationDialog}
                  locationCreated={locationCreated}
                  load={load}
                  setContactFieldsTarget={setContactFieldsTarget}
                  editingPlace={inPlace === 'place'}
                  onEditPlace={() => {
                    setMessage('');
                    setDetailsFormOpen(false);
                    setInPlace('place');
                  }}
                  places={availableLocations}
                  locationUpdated={(location) => {
                    createdLocations.current = createdLocations.current.map(
                      (item) => (item.id === location.id ? location : item),
                    );
                    onLocationCreated?.(location);
                    setMessage('Anschrift gespeichert.');
                    void load(true).catch(() => {});
                  }}
                  onPlaceClose={() => setInPlace(null)}
                  onPlaceChoose={(id) => {
                    inline.current?.chooseField('locationId', id);
                    setInPlace(null);
                  }}
                />
                <EventRecordJournal
                  data={data}
                  csrfToken={csrfToken}
                  taskRequestFocus={taskRequestFocus}
                  setTaskCreateRequest={setTaskCreateRequest}
                  setTaskFocus={setTaskFocus}
                  noteTaskLinks={noteTaskLinks}
                  setArea={setArea}
                />
              </div>
            </div>
            <div
              className="event-record-panel"
              role="region"
              aria-labelledby="event-panel-resources"
              tabIndex={-1}
              ref={resourcesPanel}
              hidden={area !== 'resources'}
            >
              <h3 id="event-panel-resources">Ressourcen</h3>
              <ResourceAssignments
                key={
                  data.event.id +
                  ':' +
                  (resourceVersion ?? data.event.version) +
                  ':' +
                  epoch
                }
                event={data.event}
                csrfToken={csrfToken}
                onDirtyChange={(value) => {
                  resourcesDirty.current = value;
                  legacyChanged();
                }}
                locked={
                  legacyBlocked ||
                  dirty.current ||
                  saving.current ||
                  statusUncertain
                }
                canMutate={() =>
                  !metadataDirty.current &&
                  !dirty.current &&
                  !saving.current &&
                  !resourceMutation.current &&
                  !statusUncertainRef.current &&
                  !resourceUncertainRef.current
                }
                onUnconfirmedChange={(value) => {
                  resourceUncertainRef.current = value;
                  legacyChanged();
                }}
                onMutationChange={(value) => {
                  resourceMutation.current = value;
                  if (!value && loadedVersion.current !== null)
                    setResourceVersion(loadedVersion.current);
                  legacyChanged();
                }}
                onConfirmed={(row) => {
                  adoptExternal(row);
                  onResourceConfirmed?.(row);
                  setMessage('Ressourcen gespeichert.');
                }}
                onReconcile={async () => {
                  if (!(await load(true))) throw Error('reload not adopted');
                  await onChanged('Serverstand aktualisiert.');
                  setEpoch((current) => current + 1);
                }}
                onChanged={async () => {
                  try {
                    if (!(await load(true))) throw Error('reload not adopted');
                    await onChanged('Ressourcen gespeichert.');
                  } catch (error) {
                    setReloadWarning(true);
                    throw error;
                  }
                }}
              />
            </div>
            <div
              className="event-record-panel"
              role="region"
              aria-labelledby="event-panel-files"
              tabIndex={-1}
              ref={filesPanel}
              hidden={area !== 'files'}
            >
              <h3 id="event-panel-files" hidden={editingDocument}>
                Dateien
              </h3>
              <p className="event-panel-hint" hidden={editingDocument}>
                Dokumente dieses Events, nach ihrer Art getrennt. Was hier
                fehlt, ist noch nicht angelegt.
              </p>
              <EventDocuments
                key={'documents:' + data.event.id}
                filesActive={area === 'files'}
                dispatchRevision={dispatchRevision}
                eventId={data.event.id}
                contactId={data.event.primaryContactId}
                contactName={
                  data.contacts.find(
                    (contact) => contact.id === data.event.primaryContactId,
                  )?.name ?? null
                }
                // MAIL-DOC-01: the same stored contact that names the event also
                // prefills the recipient; without an address the field stays empty.
                contactEmail={
                  data.contacts.find(
                    (contact) => contact.id === data.event.primaryContactId,
                  )?.email ?? null
                }
                timeZone={data.event.timeZone}
                csrfToken={csrfToken}
                onEditingChange={setEditingDocument}
                recordRemoving={removing}
                onEditorProtectedChange={documentEditorProtectionChanged}
                onMailScheduled={() => setMailRevision((value) => value + 1)}
                composeRequest={composeRequest}
                createRequest={createRequest}
                openDocumentId={openDocumentId}

                eventName={data.event.name}
                eventDate={data.event.eventDate}
              />
              <div hidden={editingDocument}>
                <EventLibraryFiles
                  key={'library:' + data.event.id}
                  eventId={data.event.id}
                  csrfToken={csrfToken}
                  active={area === 'files'}
                />
              </div>
            </div>
            <div
              className="event-record-panel"
              role="region"
              aria-labelledby="event-panel-mails"
              tabIndex={-1}
              ref={mailsPanel}
              hidden={area !== 'mails'}
            >
              <h3 id="event-panel-mails">E-Mails</h3>
              <button
                ref={newMailButton}
                type="button"
                className="secondary-action"
                aria-haspopup="dialog"
                disabled={editingDocument || removing}
                onClick={(event) =>
                  setComposeRequest({
                    id: Date.now(),
                    trigger: event.currentTarget,
                  })
                }
              >
                Neue Mail schreiben
              </button>
              <EventMails
                key={'mails:' + data.event.id}
                eventId={data.event.id}
                csrfToken={csrfToken}
                active={area === 'mails' || mailRevision > 0}
                revision={mailRevision}
                onSent={() => setDispatchRevision((value) => value + 1)}
              />
            </div>
            <div
              className="event-record-panel"
              role="region"
              aria-labelledby="event-panel-tasks"
              tabIndex={-1}
              ref={tasksPanel}
              hidden={area !== 'tasks'}
            >
              <h3 id="event-panel-tasks">Aufgaben</h3>
              <TaskBoard
                key={'tasks:' + data.event.id}
                csrfToken={csrfToken}
                eventId={data.event.id}
                active={area === 'tasks'}
                focusTask={taskFocus}
                createFrom={taskCreateRequest}
                onCreated={(item) => {
                  // DESIGN-58: only a task with a note source links back.
                  const source = item.task?.source;
                  if (source?.kind === 'note')
                    setNoteTaskLinks((links) => ({
                      ...links,
                      [source.id]: item.task!.id,
                    }));
                }}
                onOpenSource={(source) => {
                  // DESIGN-58 (Nr. 23): notes open inside the record; an
                  // assigned message opens back in the mailbox, where the
                  // conversation lives.
                  if (source.kind === 'mail') {
                    window.location.hash =
                      '#postfach?tasksource=' + encodeURIComponent(source.id);
                    return;
                  }
                  setArea('details');
                  sourceFocus.current = source.id;
                }}
                onMutation={() => {
                  const sequence = ++taskRefreshSequence.current;
                  void fetch('/api/v1/events/' + id)
                    .then(async (response) => {
                      if (!response.ok) throw Error('load');
                      const fresh = (await response.json()) as Detail;
                      if (sequence === taskRefreshSequence.current)
                        setData((current) =>
                          current
                            ? { ...current, openTasks: fresh.openTasks ?? [] }
                            : current,
                        );
                    })
                    .catch(() =>
                      setMessage(
                        'Offene Aufgaben konnten nicht aktualisiert werden. Bitte Event neu laden.',
                      ),
                    );
                }}
                onAction={runAction}
              />
            </div>
            {features.logistics && (
              <div
                className="event-record-panel"
                role="region"
                aria-labelledby="event-panel-logistics"
                tabIndex={-1}
                ref={logisticsPanel}
                hidden={area !== 'logistics'}
              >
                <h3 id="event-panel-logistics">Logistik</h3>
                <EventLogistics
                  key={'logistics:' + data.event.id}
                  eventId={data.event.id}
                  csrfToken={csrfToken}
                  timeZone={data.event.timeZone}
                  active={area === 'logistics'}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
