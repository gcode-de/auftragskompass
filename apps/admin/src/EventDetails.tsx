import { addressFormSuffix } from './contact-links.js';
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
import { InlineSaveState } from './InlineSaveState.js';
import { ModalDialog } from './ModalDialog.js';
import { WebsiteInquiry } from './WebsiteInquiry.js';
import { ResourceAssignments } from './ResourceAssignments.js';
import { EventDocuments } from './EventDocuments.js';
import { EventMails } from './EventMails.js';
import { EventLogistics } from './EventLogistics.js';
import { EventLibraryFiles } from './EventLibraryFiles.js';
import { EventNotes } from './EventNotes.js';
import { eventPhase, todayInZone } from './event-phase.js';
import { useFeatureSettings } from './feature-settings.js';
import { EventLocationDialog } from './EventLocationDialog.js';
import { ContactDialog, type Contact } from './ContactDialog.js';
import {
  menuPanelProps,
  menuRendered,
  menuToggleProps,
} from './popover-menu.js';
import {
  EventInlineEditor,
  canonicalEventRow,
  eventInput,
  validEventRow,
  type EventInlineHandle,
  type ConfirmedContact,
} from './EventInlineEditor.js';
import { legacyPlaceText, type VenueChoice } from './venue.js';
import type { ContactHit } from './ContactPicker.js';
import { useAutoRefresh } from './auto-refresh.js';
import { registerUnsavedChanges } from './unsaved-changes.js';
import { plainDateText } from './calendar-range.js';
import { useEffect, useRef, useState } from 'react';
import type { EventRow } from './EventPanel.js';
import {
  activeState,
  stateLabel,
  type EventState,
} from './EventStatesPanel.js';
import { EventCustomFields } from './EventFields.js';
import { EventPortal } from './EventPortal.js';
import { EventOrderFolder } from './EventOrderFolder.js';
import { EventPrintLayout } from './EventPrintLayout.js';
import {
  eventOpenPoints,
  type OpenPoint,
  type OpenTask,
} from './event-next-action.js';
type Detail = {
  event: EventRow;
  openTasks?: OpenTask[];
  websiteInquiryAvailable?: boolean;
  contacts: {
    id: string;
    name: string;
    contactPerson: string;
    email: string;
    phone: string;
    mobile: string;
    addressForm?: string;
    role: string;
    detailsUnavailable?: boolean;
    removed?: boolean;
  }[];
  location: {
    id: string;
    name: string;
    street: string;
    postalCode: string;
    city: string;
    country: string;
    addressAttribution?: string | null;
  } | null;
  eventType: { id: string; name: string } | null;
  package: { id: string; name: string } | null;
  activities: {
    id: string;
    kind: string;
    // UI-BKP-03: the target status colours a status change in the logbook.
    nextStatus?: string | null;
    eventVersion: number | null;
    occurredAt: string;
    description: string;
  }[];
};
// BKP013.1, UI-PARITY-02: the event file is one record with a stable head and
// the work areas of Bookitup's event record (observed 31.10./24.11.2026):
// Details also holds the notes and the logbook, Ressourcen keeps the atomic
// assignment surface, Dateien owns the documents and E-Mails the event's mail.
type Area = 'details' | 'resources' | 'files' | 'mails' | 'tasks' | 'logistics';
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
export function EventDetails({
  id,
  revision = 0,
  csrfToken,
  statuses,
  states = [],
  onChanged,
  onEdit,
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
  onEdit: (event: EventRow) => void;
  onDuplicate?: (event: EventRow) => void;
  onClose: () => void;
  onRemoved?: (message?: string) => void;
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
  const [priority, setPriority] = useState<string | null>(null);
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
  const sourceSequence = useRef(0);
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
  useEffect(() => {
    if (linkedAction) clearActionSearch();
  }, []);
  const [editingDocument, setEditingDocument] = useState(false);
  // DESIGN-64 (Nr. 29): the removal confirmation is a dialog of its own that
  // names the affected event before anything is deleted.
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  const removeTrigger = useRef<HTMLButtonElement | null>(null);
  // DESIGN-90 (UX-Review Nr. 42): the rare record actions live in one "Mehr"
  // menu instead of as free links, so delete no longer sits beside ordinary
  // actions. The toggle keeps focus when the removal dialog closes.
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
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
  const eventAside = useRef<HTMLDetailsElement>(null);
  const [locationTrigger, setLocationTrigger] =
    useState<HTMLButtonElement | null>(null);
  const [locationNotice, setLocationNotice] = useState('');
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
    const assigning = inline.current?.assignLocation(location.id);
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
  const heading = useRef<HTMLHeadingElement>(null),
    detailsPanel = useRef<HTMLDivElement>(null),
    resourcesPanel = useRef<HTMLDivElement>(null),
    filesPanel = useRef<HTMLDivElement>(null),
    activityPanel = useRef<HTMLDivElement>(null),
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
  const [inquirySave, setInquirySave] = useState<
    'saving' | 'saved' | 'error' | undefined
  >();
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
      eventAside.current.open = true;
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
  // TASKS-03/DESIGN-86: the requested status choice is focused on the
  // segments; the operator confirms it with one click. Consequential changes
  // confirm in the dialog, so saving is no longer a separate step.
  useEffect(() => {
    if (!statusRequest) return;
    record.current
      ?.querySelector<HTMLButtonElement>(
        '.event-status-segments [data-status-choice="' +
          statusRequest.status +
          '"]',
      )
      ?.focus();
    setStatusRequest(null);
  });
  // DESIGN-86: a click on a segment saves at once; only changes with
  // reservation effect (to or from "booked"/"cancelled") confirm first.
  function chooseStatus(choice: {
    code: string;
    stateId?: string | undefined;
    label: string;
  }) {
    if (!data || busy || loading) return;
    const current = data.event.status;
    if (choice.code === current) return;
    setStatusSaveState(undefined);
    setStatusResourceCorrection(false);
    if (
      choice.code === 'booked' ||
      choice.code === 'cancelled' ||
      current === 'booked' ||
      current === 'cancelled'
    ) {
      setStatusConfirm(choice);
      setCancelReasonDraft(data.event.cancellationReasonId ?? '');
      return;
    }
    void saveStatus({ status: choice.code, stateId: choice.stateId });
  }
  // DESIGN-86 (UX-Review Nr. 38): the status saves like every other field –
  // the segments hand their choice straight to this versioned save.
  async function saveStatus(choice: {
    status: string;
    stateId?: string | undefined;
    cancellationReasonId?: string;
  }) {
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
          ...(chosen ? { stateId: chosen.id } : {}),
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
      onRemoved?.();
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
  function time(value: string | null) {
    return value
      ? new Intl.DateTimeFormat('de-DE', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: data!.event.timeZone,
        }).format(new Date(value))
      : 'Noch offen';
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
        {data && area === 'details' && !wideRecord && (
          <button
            type="button"
            className="tertiary-action event-contact-reveal"
            aria-label="Kontakt und Ort anzeigen"
            onClick={() => {
              const aside = eventAside.current,
                summary = aside?.querySelector('summary');
              if (!aside || !summary) return;
              aside.open = true;
              summary.focus({ preventScroll: true });
              summary.scrollIntoView?.({ block: 'start' });
            }}
          >
            <span>Kontakt und Ort</span>
            <svg
              aria-hidden="true"
              focusable="false"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        )}
      </div>
      <Snackbar message={message} />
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
          <div className="event-record-side">
            <header
              className="event-record-head"
              data-status={data.event.status}
            >
              <p className="event-record-when">
                <span className="event-record-date">
                  {data.event.eventDate
                    ? plainDateText(data.event.eventDate)
                    : 'Ohne Datum'}
                </span>
                {schedule && (
                  <span className="event-record-time">{schedule}</span>
                )}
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
                  <span className="event-record-type">
                    {data.eventType.name}
                  </span>
                )}
                {cancellationReason && (
                  <span className="event-record-reason">
                    Grund: {cancellationReason}
                  </span>
                )}
                <span className="event-record-place">
                  {place || 'Ort offen'}
                </span>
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
                const preferred = points.find(
                  (point) => point.key === priority,
                );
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
                              {point.key !== 'conflict' &&
                                point.key !== priority && (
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
                  {...menuPanelProps(
                    'event-record-menu',
                    moreMenuOpen,
                    (open) => setMoreMenuOpen(open),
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
                                    root.querySelector(
                                      'input[name="startsAt"]',
                                    ) ??
                                    root.querySelector(
                                      'input[name="eventDate"]',
                                    ),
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
                            {statuses.find(
                              (status) => status.code === data.event.status,
                            )?.label ?? data.event.status}
                          </dd>
                        </div>
                        <div>
                          <dt>Kunde</dt>
                          <dd>
                            {(() => {
                              const contact = data.contacts.find(
                                (item) =>
                                  item.id === data.event.primaryContactId,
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
                                    <a
                                      href={`tel:${phone.replaceAll(/\s/g, '')}`}
                                    >
                                      {phone}
                                    </a>
                                  )}
                                  {contact.email && (
                                    <a href={`mailto:${contact.email}`}>
                                      {contact.email}
                                    </a>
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
                                        focusFieldByLabel(
                                          root,
                                          'Gespeicherter Ort',
                                        ),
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
                                (item) =>
                                  item.id === data.event.primaryContactId,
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
                          dateLocked: !!(
                            data.event.startsAt || data.event.endsAt
                          ),
                          apply: (change) => {
                            if (hasRecordChanges() || metaBlocked || loading)
                              return false;
                            const applied =
                              inline.current?.applyInquiry(change) ?? false;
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
                        <div
                          className="event-status-field"
                          data-status={data.event.status}
                        >
                          <span className="event-status-label">
                            Status des Events
                          </span>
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
                                    (state.emoji ? state.emoji + ' ' : '') +
                                    state.name,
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
                                <span
                                  className="event-status-dot"
                                  aria-hidden="true"
                                />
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
                          <h2 id="event-status-dialog-title">
                            Statuswechsel bestätigen
                          </h2>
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
                                    reason.id ===
                                      data.event.cancellationReasonId,
                                )
                                .map((reason) => (
                                  <option key={reason.id} value={reason.id}>
                                    {reason.name}
                                    {reason.state !== 'active' &&
                                      ' (archiviert)'}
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
                    <EventCustomFields
                      eventId={data.event.id}
                      csrfToken={csrfToken}
                    />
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
                      {!data.activities.length && (
                        <p>Noch keine Aktivitäten.</p>
                      )}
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
                <aside className="event-detail-aside">
                  <details
                    className="event-aside"
                    open={wideRecord}
                    ref={eventAside}
                  >
                    <summary>Kontakt und Ort</summary>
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
                      {!data.contacts.some(
                        (person) => person.role === 'primary',
                      ) && <p>Kontakt noch offen.</p>}
                      <ul>
                        {data.contacts.map((person) => (
                          <li key={person.id}>
                            <small>
                              {person.role === 'primary'
                                ? 'Hauptkontakt'
                                : 'Weiterer Kontakt'}
                            </small>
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
                                    (open) =>
                                      setContactMenu(open ? person.id : ''),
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
                                        ?.querySelector<HTMLElement>(
                                          '.row-menu-toggle',
                                        )
                                        ?.focus();
                                    }}
                                    {...menuPanelProps(
                                      'event-contact-menu-' + person.id,
                                      contactMenu === person.id,
                                      (open) =>
                                        setContactMenu(open ? person.id : ''),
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
                                {person.name +
                                  addressFormSuffix(person.addressForm)}
                              </a>
                            )}
                            {person.contactPerson && (
                              <p>{person.contactPerson}</p>
                            )}
                            {person.detailsUnavailable && (
                              <p>Kontaktdaten noch nicht geladen.</p>
                            )}
                            {person.email && (
                              <a
                                href={
                                  'mailto:' + encodeURIComponent(person.email)
                                }
                              >
                                {person.email}
                              </a>
                            )}{' '}
                            {[person.phone, person.mobile]
                              .filter(Boolean)
                              .map((number, index) => (
                                <a
                                  key={index}
                                  href={'tel:' + number.replace(/[^+0-9]/g, '')}
                                >
                                  {number}{' '}
                                </a>
                              ))}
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
                        <h4 id="event-location-heading">Ort / Adresse</h4>
                        <button
                          type="button"
                          className="icon-action tier-quiet-icon"
                          aria-label="Location anlegen"
                          title="Location anlegen"
                          disabled={metaBlocked || loading}
                          onClick={(event) =>
                            setLocationTrigger(event.currentTarget)
                          }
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
                          <p>{data.location.name}</p>
                          <p>
                            {[
                              data.location.street,
                              data.location.postalCode,
                              data.location.city,
                              data.location.country,
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </p>
                          {data.location.addressAttribution && (
                            <small>{data.location.addressAttribution}</small>
                          )}
                        </>
                      ) : (
                        <p>Ort offen.</p>
                      )}
                    </section>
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
