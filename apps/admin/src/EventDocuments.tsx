import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { completeTaskAction, type DocumentKind } from './TaskActions.js';
import {
  maxBytes,
  mediaTypeOf,
  readFileBase64,
  uploadError,
} from './LibraryFiles.js';
import { readPendingPayment } from './payment-pending.js';
import { registerUnsavedChanges } from './unsaved-changes.js';
import { useAutoRefresh } from './auto-refresh.js';
import { Snackbar } from './Snackbar.js';
import { StatusLine } from './StatusLine.js';
// DESIGN-95 (UX-Review Nr. 47): the document regions live in their own
// components; this file keeps the shared state, effects and handlers.
import {
  DocumentListRows,
  type DocumentListRowsProps,
} from './DocumentListRows.js';
import { amountInput } from './DocumentQuickActions.js';
import type { DocumentPaymentFormProps } from './DocumentPaymentForm.js';
import {
  DocumentComposeDialog,
  type DocumentMailSendDialogProps,
} from './DocumentMailDialogs.js';
import { DocumentCreateDialog } from './DocumentCreateDialog.js';
import { DocumentEditorFrame } from './DocumentEditorFrame.js';

import type {
  DocumentRow,
  CreateKind,
  BlankInvoiceRequest,
  OfferStatus,
  CorrectionDirection,
  PaymentMethod,
  PaymentRow,
  AcceptanceChannel,
  MailPreview,
  MailTemplateOption,
  MailFileAttachment,
  MailNamedAttachment,
  MailUpload,
  TemplateRow,
  LibraryFileRow,
} from './event-documents-support.js';
import {
  templateKinds,
  isTemplateKind,
  documentUuid,
  readBlankInvoiceRequest,
  offerStatusLabels,
  paymentMethodLabels,
  tenantToday,
  acceptedInputValue,
  statusChangeMessage,
  uncertainCreateMessage,
  reconciledCreateMessage,
  kindOrder,
  kindLabels,
  otherKindLabel,
  knownKinds,
  kindName,
  documentMailSubject,
  editableDraftKinds,
  validDocuments,
} from './event-documents-support.js';
export { documentMailSubject } from './event-documents-support.js';
export function EventDocuments({
  eventId,
  contactId,
  contactName,
  contactEmail = null,
  timeZone,
  csrfToken,
  recordRemoving = false,
  onEditingChange,
  onEditorProtectedChange,
  onMailScheduled,
  filesActive = true,
  dispatchRevision = 0,
  composeRequest = null,
  createRequest = null,
  openDocumentId = null,

  eventName = null,
  eventDate = null,
}: {
  eventId: string;
  contactId: string | null;
  contactName?: string | null;
  // MAIL-DOC-01: the stored address of the event contact, if there is one. The
  // dialog prefills exactly this value and never an invented recipient.
  contactEmail?: string | null;
  timeZone: string;
  csrfToken: string;
  recordRemoving?: boolean;
  onEditingChange?: (editing: boolean) => void;
  onEditorProtectedChange?: (protectedEditor: boolean) => void;
  // MAIL-STATUS-01: a send order exists; the mail list follows its outcome.
  onMailScheduled?: () => void;
  filesActive?: boolean;
  dispatchRevision?: number;
  // UI-PARITY-02: the event's E-Mails area asks for a new free mail; the
  // trigger gets the focus back when the dialog closes.
  // TASKS-03: a task's action may name a template and closes that task once
  // the mail is on its way.
  composeRequest?: {
    id: number;
    trigger: HTMLElement;
    templateId?: string | null;
    taskId?: string | null;
  } | null;
  // TASKS-03: a task asks for a document of one kind.
  createRequest?: {
    id: number;
    kind: DocumentKind;
    taskId: string | null;
  } | null;
  // UI-BKP-10: the document the overview linked to; opened once it loads.
  openDocumentId?: string | null;

  // The event names the default subject of a document mail.
  eventName?: string | null;
  eventDate?: string | null;
}) {
  const [documents, setDocuments] = useState<DocumentRow[]>([]),
    [templates, setTemplates] = useState<TemplateRow[]>([]),
    [templateId, setTemplateId] = useState(''),
    [createKind, setCreateKind] = useState<CreateKind>('offer'),
    [pendingBlankInvoice, setPendingBlankInvoice] = useState<
      BlankInvoiceRequest | 'invalid' | 'reviewed' | null
    >(null),
    [confirmationSourceId, setConfirmationSourceId] = useState(''),
    [depositSourceId, setDepositSourceId] = useState(''),
    [createDialogOpen, setCreateDialogOpen] = useState(false),
    [message, setMessage] = useState(''),
    // UNDO-01: the offer withdrawn last leads back from its own message.
    [withdrawn, setWithdrawn] = useState<{
      id: string;
      version: number;
      message: string;
    } | null>(null),
    [busy, setBusy] = useState(''),
    [editorId, setEditorId] = useState(''),
    [editorDirty, setEditorDirty] = useState(false),
    [editorBusy, setEditorBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [initialLoadFailed, setInitialLoadFailed] = useState(false),
    [reloadWarning, setReloadWarning] = useState(false),
    [createUncertain, setCreateUncertain] = useState(false),
    [confirmWithdrawId, setConfirmWithdrawId] = useState(''),
    [revisionSourceId, setRevisionSourceId] = useState(''),
    [invoiceHistoryId, setInvoiceHistoryId] = useState(''),
    [sameNumberRevision, setSameNumberRevision] = useState<{
      draft: DocumentRow;
      sourceNumber: string;
    } | null>(null),
    // DOC-CREATE-02-Rest: the finalized confirmation whose final invoice is
    // preselected in the shared creation dialog, and the claim a correction is
    // preselected from. Both only carry the selection, never the write.
    [correctionSourceId, setCorrectionSourceId] = useState(''),
    [correctionDirection, setCorrectionDirection] =
      useState<CorrectionDirection>('credit'),
    // BKP019.a: the compact acceptance form of exactly one row.
    [acceptanceId, setAcceptanceId] = useState(''),
    // DOC-ACCEPT-FIX-01: the separate, explicit correction of a stored
    // acceptance. It never shares the capture trigger, so a wrong record can
    // only be replaced on purpose.
    [acceptanceCorrectionId, setAcceptanceCorrectionId] = useState(''),
    [acceptanceChannel, setAcceptanceChannel] = useState<
      '' | AcceptanceChannel
    >(''),
    [acceptanceTime, setAcceptanceTime] = useState(''),
    [acceptanceNoteText, setAcceptanceNoteText] = useState(''),
    [acceptanceFileId, setAcceptanceFileId] = useState(''),
    // BKP019.d: the compact payment form of exactly one finalized invoice, the
    // payments already recorded for it and the state of that read.
    [paymentId, setPaymentId] = useState(''),
    [paymentDate, setPaymentDate] = useState(''),
    [paymentAmount, setPaymentAmount] = useState(''),
    [paymentMethodValue, setPaymentMethodValue] =
      useState<PaymentMethod>('bank_transfer'),
    [paymentNote, setPaymentNote] = useState(''),
    [paymentRequest, setPaymentRequest] = useState(''),
    [paymentUncertain, setPaymentUncertain] = useState(false),
    [paymentReconciled, setPaymentReconciled] = useState(false),
    [payments, setPayments] = useState<PaymentRow[]>([]),
    [paymentListState, setPaymentListState] = useState<
      'idle' | 'loading' | 'ready' | 'failed'
    >('idle'),
    [libraryFiles, setLibraryFiles] = useState<LibraryFileRow[]>([]),
    [libraryState, setLibraryState] = useState<
      'idle' | 'loading' | 'ready' | 'failed'
    >('idle'),
    // MAIL-DOC-01: exactly one chosen finalized document, its recipient, an
    // optional cover text and the request id of this one gesture. The id is
    // generated when the dialog opens, so a repeat can only reach the same
    // order - never a second mail. MAIL-EDITOR-01: the cover text is
    // formatted HTML with placeholders; the preview shows the actual result.
    [mailSendId, setMailSendId] = useState(''),
    [mailTo, setMailTo] = useState(''),
    [mailBody, setMailBody] = useState(''),
    // MAIL-UX-02: bump to let the editor adopt an externally replaced body.
    [mailBodyReplace, setMailBodyReplace] = useState(0),
    // MAIL-EVENT-01: a free mail from the event - no document, one durable
    // order under one request id.
    [composeOpen, setComposeOpen] = useState(false),
    // UI-BKP-07: a mail started in the E-Mails area opens inline in its
    // reading pane like Bookitup; from Dateien it stays a modal dialog.
    [composeInline, setComposeInline] = useState(false),
    [composeTo, setComposeTo] = useState(''),
    [composeSubject, setComposeSubject] = useState(''),
    [composeBody, setComposeBody] = useState(''),
    // MAIL-EVENT-02: an applied template replaces the editor content once.
    [composeReplace, setComposeReplace] = useState(0),
    [composeRequestId, setComposeRequestId] = useState(''),
    [composeUncertain, setComposeUncertain] = useState(false),
    [composeIssueKey, setComposeIssueKey] = useState(''),
    // MAIL-FWD-01: forwarding switches per mail; the addresses are resolved
    // on the server from the setting and the tenant's own users.
    [forwardAccounting, setForwardAccounting] = useState(false),
    [forwardUserIds, setForwardUserIds] = useState<string[]>([]),
    [forwardUsers, setForwardUsers] = useState<
      Array<{ id: string; email: string }>
    >([]),
    [accountingRecipient, setAccountingRecipient] = useState(''),
    // UI-PARITY-03: the one finalized document whose delivery view is open.
    [deliverId, setDeliverId] = useState(''),
    [mailRequestId, setMailRequestId] = useState(''),
    [mailUncertain, setMailUncertain] = useState(false),
    [mailPreview, setMailPreview] = useState<MailPreview | null>(null),
    [mailPreviewState, setMailPreviewState] = useState<
      'idle' | 'loading' | 'ready' | 'error'
    >('idle'),
    [mailPreviewError, setMailPreviewError] = useState(''),
    [previewKey, setPreviewKey] = useState(''),
    [mailIssueKey, setMailIssueKey] = useState(''),
    // MAIL-TPL-01c: an editable subject and the active templates to apply.
    [mailSubject, setMailSubject] = useState(''),
    [mailTemplates, setMailTemplates] = useState<MailTemplateOption[]>([]),
    // MAIL-SIG-01b: the signatures offered by both mail dialogs and the one
    // chosen for this mail ('' = none chosen yet, 'none' = no signature).
    [mailSignatures, setMailSignatures] = useState<
      { id: string; name: string; isDefault: boolean }[]
    >([]),
    [mailSignatureId, setMailSignatureId] = useState(''),
    // QW5: send later - the local date and time, empty sends at once.
    [mailSendAt, setMailSendAt] = useState(''),
    [mailTemplateId, setMailTemplateId] = useState(''),
    [mailTemplateBusy, setMailTemplateBusy] = useState(false),
    [templateNotice, setTemplateNotice] = useState(''),
    [mailFiles, setMailFiles] = useState<MailFileAttachment[]>([]),
    // ATTACH-01a: the chosen document travels on request only, and extra
    // documents or library files can join from the two pickers below.
    [mailAttachDocument, setMailAttachDocument] = useState(true),
    [mailDocs, setMailDocs] = useState<MailNamedAttachment[]>([]),
    [mailLibraryFiles, setMailLibraryFiles] = useState<
      {
        id: string;
        label: string;
        mediaType: string;
        sizeBytes: number;
        uploadedDate: string;
        event: boolean;
      }[]
    >([]),
    [mailSourceErrors, setMailSourceErrors] = useState<boolean[]>([]),
    [attachMenuOpen, setAttachMenuOpen] = useState(false),
    // ATTACH-01b: dropped or chosen files travel through the library upload.
    [uploading, setUploading] = useState(false),
    [mailUploads, setMailUploads] = useState<MailUpload[]>([]),
    uploadLock = useRef(false),
    [dragging, setDragging] = useState(false),
    mutating = useRef(false),
    attachFileInput = useRef<HTMLInputElement>(null),
    createSummary = useRef<HTMLButtonElement>(null),
    uncertainReload = useRef<HTMLButtonElement>(null),
    createDialog = useRef<HTMLDialogElement>(null),
    createDialogTrigger = useRef<HTMLElement | null>(null),
    createDialogWasOpen = useRef(false),
    editorWorkspace = useRef<HTMLDivElement>(null),
    editorTrigger = useRef<string | null>(null),
    blankInvoiceSubmit = useRef<HTMLButtonElement>(null),
    blankInvoiceContext = useRef<object | null>(null),
    // DOC-ACCEPT-FIX-01: the row action that opened the correction, so closing
    // it puts the keyboard user back where they were.
    acceptanceCorrectionTrigger = useRef<string | null>(null),
    // MAIL-DOC-01: the dialog, its trigger and its first field. Closing returns
    // the focus to the row action instead of the top of the page.
    mailDialog = useRef<HTMLDialogElement>(null),
    deliverTrigger = useRef<HTMLElement | null>(null),
    mailTrigger = useRef<HTMLElement | null>(null),
    mailDialogWasOpen = useRef(false),
    mailRecipient = useRef<HTMLInputElement>(null),
    // MAIL-EVENT-01: the compose dialog mirrors the mail dialog mechanics.
    composeDialog = useRef<HTMLDialogElement>(null),
    composeTrigger = useRef<HTMLElement | null>(null),
    composeWasOpen = useRef(false),
    composeToField = useRef<HTMLInputElement>(null);
  const blankInvoiceKey = 'ak:blank-invoice:' + eventId;
  const blankInvoiceInvalid = typeof pendingBlankInvoice === 'string';
  const blankInvoiceContextChanged =
    pendingBlankInvoice !== null &&
    typeof pendingBlankInvoice === 'object' &&
    pendingBlankInvoice.contactId !== contactId;
  useLayoutEffect(() => {
    blankInvoiceContext.current = {};
    return () => {
      blankInvoiceContext.current = null;
    };
  }, [eventId, contactId, csrfToken]);
  useEffect(() => {
    try {
      setPendingBlankInvoice(readBlankInvoiceRequest(blankInvoiceKey, eventId));
    } catch {
      // Saving the request is checked again before dispatch.
      setPendingBlankInvoice(null);
    }
  }, [blankInvoiceKey, eventId]);
  useEffect(() => {
    if (
      createKind === 'blank_invoice' &&
      createDialogOpen &&
      pendingBlankInvoice &&
      busy === '' &&
      !blankInvoiceContextChanged &&
      !blankInvoiceInvalid
    )
      blankInvoiceSubmit.current?.focus();
  }, [
    createKind,
    createDialogOpen,
    pendingBlankInvoice,
    busy,
    blankInvoiceContextChanged,
    blankInvoiceInvalid,
  ]);
  const editingRevision =
    sameNumberRevision?.draft.id === editorId ? sameNumberRevision : null;
  const editorEntry =
    editingRevision?.draft ??
    documents.find(
      (entry) =>
        entry.id === editorId &&
        entry.state === 'draft' &&
        editableDraftKinds.has(entry.kind),
    );
  const editing = editorEntry !== undefined;
  const finalizing = editing && busy === editorId;
  useEffect(() => {
    const changed = () =>
      !!paymentId &&
      (!!paymentAmount ||
        !!paymentNote ||
        !!paymentRequest ||
        paymentMethodValue !== 'bank_transfer' ||
        (!!paymentDate && paymentDate !== tenantToday(timeZone)));
    return registerUnsavedChanges(changed, true);
  }, [
    paymentId,
    paymentAmount,
    paymentNote,
    paymentRequest,
    paymentMethodValue,
    paymentDate,
    timeZone,
  ]);
  useEffect(() => {
    onEditingChange?.(editing);
    return () => onEditingChange?.(false);
  }, [editing, onEditingChange]);
  useEffect(() => {
    if (editing) editorWorkspace.current?.querySelector('button')?.focus();
  }, [editing]);
  useEffect(() => {
    if (editing || busy || editorTrigger.current === null) return;
    const trigger = document.getElementById(editorTrigger.current);
    (trigger ?? createSummary.current)?.focus();
    editorTrigger.current = null;
  }, [editing, busy]);
  // DOC-ACCEPT-FIX-01: closing the correction - by cancel, Escape or a saved
  // write - returns the keyboard to the action that opened it.
  useEffect(() => {
    if (
      acceptanceCorrectionId !== '' ||
      acceptanceCorrectionTrigger.current === null
    )
      return;
    document.getElementById(acceptanceCorrectionTrigger.current)?.focus();
    acceptanceCorrectionTrigger.current = null;
  }, [acceptanceCorrectionId]);
  useEffect(() => {
    if (!createDialogOpen) return;
    const dialog = createDialog.current;
    if (!dialog) return;
    if (typeof dialog.showModal !== 'function') {
      // jsdom has no showModal; browsers use the native modal focus behavior.
      dialog.setAttribute('open', '');
    } else if (!dialog.open) {
      dialog.showModal();
    }
    createDialogWasOpen.current = true;
    createDialog.current?.querySelector<HTMLElement>('select')?.focus();
  }, [createDialogOpen]);
  useEffect(() => {
    if (createDialogOpen || !createDialogWasOpen.current || busy !== '') return;
    if (!editorId) {
      const trigger = createDialogTrigger.current;
      (trigger?.isConnected && !trigger.matches(':disabled')
        ? trigger
        : (uncertainReload.current ?? createSummary.current)
      )?.focus();
    }
    createDialogTrigger.current = null;
    createDialogWasOpen.current = false;
  }, [createDialogOpen, busy, editorId]);
  useEffect(() => {
    if (!createDialogOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && busy === '') setCreateDialogOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [createDialogOpen, busy]);
  // MAIL-DOC-01: the same native dialog mechanics as the creation dialog, for
  // exactly one row. Opening never sends; it only prefills the stored address.
  useEffect(() => {
    if (!mailSendId) return;
    const dialog = mailDialog.current;
    if (!dialog) return;
    if (typeof dialog.showModal !== 'function') {
      // jsdom has no showModal; browsers use the native modal focus behavior.
      dialog.setAttribute('open', '');
    } else if (!dialog.open) {
      dialog.showModal();
    }
    mailDialogWasOpen.current = true;
    mailRecipient.current?.focus();
  }, [mailSendId]);
  useEffect(() => {
    if (mailSendId || !mailDialogWasOpen.current) return;
    const trigger = mailTrigger.current;
    if (trigger?.isConnected && !trigger.matches(':disabled')) trigger.focus();
    mailTrigger.current = null;
    mailDialogWasOpen.current = false;
  }, [mailSendId]);
  // UI-BKP-10: like Bookitup, a document opened from the overview lands in
  // its editor when it is an editable draft, otherwise at its row.
  const openedDocument = useRef('');
  const openedWorkAction = useRef('');
  useEffect(() => {
    if (!openDocumentId || openedDocument.current === openDocumentId) return;
    const entry = documents.find((row) => row.id === openDocumentId);
    if (!entry) return;
    openedDocument.current = openDocumentId;
    if (entry.state === 'draft' && editableDraftKinds.has(entry.kind)) {
      editorTrigger.current = 'edit-document-' + entry.id;
      setEditorDirty(false);
      setEditorId(entry.id);
      return;
    }
    const row = document.getElementById('document-row-' + entry.id);
    row?.scrollIntoView?.({ block: 'center' });
    row?.focus({ preventScroll: true });
  }, [openDocumentId, documents]);
  // A work-list link may open an existing dialog. It never submits an action.
  useEffect(() => {
    if (!openDocumentId || openedWorkAction.current === openDocumentId) return;
    const action = new URLSearchParams(window.location.search).get(
      'workAction',
    );
    if (
      !action ||
      ![
        'payment',
        'correction',
        'delivery',
        'confirmation',
        'invoice',
      ].includes(action)
    )
      return;
    const button = document.getElementById(
      (action === 'correction' ? 'correct' : action) +
        '-document-' +
        openDocumentId,
    );
    if (!(button instanceof HTMLButtonElement) || button.disabled) return;
    openedWorkAction.current = openDocumentId;
    button.click();
  }, [openDocumentId, documents, busy]);
  useEffect(() => {
    if (!composeRequest) return;
    openCompose(composeRequest.trigger, true);
    composeTask.current = composeRequest.taskId ?? null;
    const template = composeRequest.templateId;
    if (template) {
      setMailTemplateId(template);
      void applyMailTemplate(false, applyComposeTemplate, template);
    }
    // Only a new request opens the dialog, never a re-render.
  }, [composeRequest?.id]);
  // TASKS-03: the create dialog opens with the task's kind once the list is
  // known; a new row of that kind afterwards closes the task.
  const createTask = useRef<{
      taskId: string | null;
      kind: string;
      known: Set<string>;
    } | null>(null),
    composeTask = useRef<string | null>(null),
    handledCreate = useRef(0);
  useEffect(() => {
    if (
      !createRequest ||
      handledCreate.current === createRequest.id ||
      loading ||
      busy !== '' ||
      createUncertain ||
      recordRemoving
    )
      return;
    handledCreate.current = createRequest.id;
    const kind = createRequest.kind;
    createTask.current = {
      taskId: createRequest.taskId,
      kind: kind === 'final_invoice' ? 'invoice' : kind,
      known: new Set(documents.map((row) => row.id)),
    };
    setMessage('');
    setCreateKind(kind);
    if (kind === 'order_confirmation')
      setConfirmationSourceId(confirmationSources[0]?.id ?? '');
    else if (kind !== 'offer')
      setDepositSourceId(
        (kind === 'deposit_invoice'
          ? depositSources
          : kind === 'invoice'
            ? standardInvoiceSources
            : invoiceSources)[0]?.id ?? '',
      );
    createDialogTrigger.current = createSummary.current;
    setCreateDialogOpen(true);
  });
  useEffect(() => {
    const pending = createTask.current;
    if (
      pending &&
      documents.some(
        (row) => row.kind === pending.kind && !pending.known.has(row.id),
      )
    ) {
      createTask.current = null;
      void completeTaskAction(pending.taskId, csrfToken);
    }
  }, [documents]);
  // MAIL-EVENT-01: the compose dialog uses the same native dialog mechanics.
  useEffect(() => {
    if (!composeOpen) return;
    const dialog = composeDialog.current;
    if (!dialog) return;
    if (typeof dialog.showModal !== 'function') {
      // jsdom has no showModal; browsers use the native modal focus behavior.
      dialog.setAttribute('open', '');
    } else if (!dialog.open) {
      if (dialog.isConnected && composeInline) dialog.show();
      else dialog.showModal();
    }
    composeWasOpen.current = true;
    composeToField.current?.focus();
  }, [composeOpen]);
  useEffect(() => {
    if (composeOpen || !composeWasOpen.current) return;
    const trigger = composeTrigger.current;
    if (trigger?.isConnected && !trigger.matches(':disabled')) trigger.focus();
    composeTrigger.current = null;
    composeWasOpen.current = false;
  }, [composeOpen]);
  // MAIL-FWD-01: the forwarding switches need the app users and the stored
  // accounting address to name their targets honestly. A failure leaves the
  // switches usable - the server refuses an unfilled forwarding.
  useEffect(() => {
    if (!mailSendId && !composeOpen && !deliverId) return;
    let active = true;
    void fetch('/api/v1/access')
      .then((response) => (response.ok ? response.json() : []))
      .then((rows) => {
        if (!active) return;
        const users = (Array.isArray(rows) ? rows : []) as Array<{
          id: string;
          email: string;
          active: boolean;
        }>;
        setForwardUsers(
          users
            .filter((user) => user.active)
            .map((user) => ({ id: user.id, email: user.email })),
        );
      })
      .catch(() => undefined);
    void fetch('/api/v1/settings/mail-accounting')
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => {
        if (!active || !value) return;
        setAccountingRecipient(
          (
            (value as { accountingRecipient?: string }).accountingRecipient ??
            ''
          ).trim(),
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [mailSendId, composeOpen, deliverId]);
  useEffect(() => {
    if (!mailSendId) return;
    function onKeyDown(event: KeyboardEvent) {
      // While the order is on its way, Escape cannot hide the state.
      if (event.key === 'Escape' && busy === '') {
        setMailSendId('');
        setMailRequestId('');
        setMailUncertain(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mailSendId, busy]);
  const offersWithOrderOrInvoice = new Set(
    documents
      .filter(
        (entry) =>
          (entry.kind === 'order_confirmation' || entry.kind === 'invoice') &&
          entry.eventId === eventId &&
          entry.sourceDocumentId,
      )
      .map((entry) => entry.sourceDocumentId!),
  );
  const eventOfferIds = new Set(
    documents
      .filter((entry) => entry.kind === 'offer' && entry.eventId === eventId)
      .map((entry) => entry.id),
  );
  const predecessorByOffer = new Map<string, string>();
  const successorByOffer = new Map<string, string>();
  for (const { id, predecessorDocumentId } of documents) {
    if (
      predecessorDocumentId &&
      eventOfferIds.has(id) &&
      eventOfferIds.has(predecessorDocumentId)
    ) {
      predecessorByOffer.set(id, predecessorDocumentId);
      successorByOffer.set(predecessorDocumentId, id);
    }
  }
  // The iterator visits IDs added during traversal and the set breaks cycles.
  for (const id of offersWithOrderOrInvoice) {
    const predecessor = predecessorByOffer.get(id);
    const successor = successorByOffer.get(id);
    if (predecessor) offersWithOrderOrInvoice.add(predecessor);
    if (successor) offersWithOrderOrInvoice.add(successor);
  }
  const confirmationSources = documents.filter(
    (entry) =>
      entry.kind === 'offer' &&
      entry.eventId === eventId &&
      entry.state === 'final' &&
      entry.offerStatus === 'accepted' &&
      !offersWithOrderOrInvoice.has(entry.id),
  );
  const depositSources = documents.filter((entry) => {
    if (
      entry.kind !== 'order_confirmation' ||
      entry.eventId !== eventId ||
      entry.state !== 'final'
    )
      return false;
    const sourceOffer = documents.find(
      (source) => source.id === entry.sourceDocumentId,
    );
    return sourceOffer?.offerStatus !== 'withdrawn';
  });
  const invoicedConfirmations = new Set(
    documents
      .filter((entry) => entry.kind === 'invoice' && entry.sourceDocumentId)
      .map((entry) => entry.sourceDocumentId!),
  );
  // BKP019.c3.2: the standard and the final invoice are alternatives of the same
  // confirmation, so both dialogs read the same list - finalized, not withdrawn
  // and not yet invoiced. The database keeps the exactly-one rule.
  const invoiceSources = depositSources.filter(
    (entry) => !invoicedConfirmations.has(entry.id),
  );
  const standardInvoiceSources = [
    ...invoiceSources,
    ...documents.filter(
      (entry) =>
        eventOfferIds.has(entry.id) &&
        entry.state === 'final' &&
        entry.offerStatus !== 'withdrawn' &&
        entry.contactId &&
        !offersWithOrderOrInvoice.has(entry.id),
    ),
  ];
  // DOC-CREATE-02-Rest: only a finalized claim is corrected. A deposit stays in
  // the list because a wrong advance is reduced by a correction - exactly the
  // remedy the finalization hint names - and the endpoint accepts it too. A
  // draft, an offer, a withdrawal and a correction itself are no sources.
  const correctionSources = documents.filter(
    (entry) =>
      entry.eventId === eventId &&
      entry.state === 'final' &&
      (entry.kind === 'invoice' ||
        entry.kind === 'order_confirmation' ||
        entry.kind === 'deposit_invoice'),
  );
  const currentSources =
    createKind === 'invoice'
      ? standardInvoiceSources
      : createKind === 'final_invoice'
        ? invoiceSources
        : depositSources;
  useEffect(() => {
    if (
      createKind === 'order_confirmation' &&
      !confirmationSources.some((entry) => entry.id === confirmationSourceId)
    )
      setConfirmationSourceId(confirmationSources[0]?.id ?? '');
  }, [createKind, confirmationSourceId, confirmationSources]);
  useEffect(() => {
    if (
      (createKind === 'deposit_invoice' ||
        createKind === 'invoice' ||
        createKind === 'final_invoice') &&
      !currentSources.some((entry) => entry.id === depositSourceId)
    )
      setDepositSourceId(currentSources[0]?.id ?? '');
  }, [createKind, depositSourceId, currentSources]);
  useEffect(() => {
    if (
      createKind === 'correction' &&
      !correctionSources.some((entry) => entry.id === correctionSourceId)
    )
      setCorrectionSourceId(correctionSources[0]?.id ?? '');
  }, [createKind, correctionSourceId, correctionSources]);
  async function load({
    requiredDocumentId,
    strict = false,
  }: { requiredDocumentId?: string; strict?: boolean } = {}) {
    const [documentReply, templateReply] = await Promise.all([
      fetch(
        '/api/v1/documents?eventId=' +
          encodeURIComponent(eventId) +
          '&include=offer',
      ),
      fetch('/api/v1/document-templates'),
    ]);
    if (!documentReply.ok || !templateReply.ok) throw new Error('load');
    const usable = ((await templateReply.json()) as TemplateRow[]).filter(
        (entry) =>
          (entry.kind === 'offer' || templateKinds.has(entry.kind)) &&
          entry.state === 'active',
      ),
      offers = usable.filter((entry) => entry.kind === 'offer');
    const rows = await validDocuments(
      documentReply,
      strict ? eventId : undefined,
    );
    if (
      requiredDocumentId &&
      !rows.some((row) => row.id === requiredDocumentId)
    )
      throw new Error('created-document-missing');
    setDocuments(rows);
    setTemplates(usable);
    setTemplateId((current) => current || offers[0]?.id || '');
    setInitialLoadFailed(false);
    return rows;
  }
  useEffect(() => {
    void load()
      .catch(() => setInitialLoadFailed(true))
      .finally(() => setLoading(false));
  }, [eventId]);
  async function refreshDispatch() {
    if (loading || mutating.current || editorDirty || editorBusy) return;
    try {
      const reply = await fetch(
        '/api/v1/documents?eventId=' +
          encodeURIComponent(eventId) +
          '&include=offer',
      );
      if (!reply.ok) return;
      const rows = await validDocuments(reply, eventId);
      if (mutating.current) return;
      const dispatched = new Map(
        rows.filter((row) => row.mailSentAt).map((row) => [row.id, row]),
      );
      if (!dispatched.size) return;
      setDocuments((current) =>
        current.map((entry) => {
          const fresh = dispatched.get(entry.id);
          return fresh && fresh.version >= entry.version ? fresh : entry;
        }),
      );
    } catch {
      // Keep the last confirmed list when the background read is unavailable.
    }
  }
  useEffect(() => {
    if (filesActive) void refreshDispatch();
  }, [filesActive, dispatchRevision]);
  useAutoRefresh(
    () => {
      if (filesActive) void refreshDispatch();
    },
    () => mutating.current || editorDirty || editorBusy,
  );

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!contactId || createUncertain || mutating.current || recordRemoving)
      return;
    // VA-02: the same template create serves Mahnung, Lieferschein, Packliste.
    const expectedKind = isTemplateKind(createKind) ? createKind : 'offer';
    if (expectedKind !== 'offer' && !templateId) return;
    const isBlank = templateId === '',
      expectedTemplateId = templateId || null;
    mutating.current = true;
    setBusy('create');
    setMessage('');
    try {
      const reply = await fetch(
        templateId ? '/api/v1/documents' : '/api/v1/documents/blank-offer',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({
            ...(templateId ? { templateId } : {}),
            eventId,
            contactId,
          }),
        },
      );
      if (!reply.ok) {
        if (reply.status >= 500) throw new Error('uncertain-create');
        setMessage(
          'Entwurf konnte nicht angelegt werden. Vorlage, Kontakt und Anmeldung prüfen.',
        );
        return;
      }
      const created = (await reply.json()) as DocumentRow;
      if (
        typeof created.id !== 'string' ||
        created.id.length === 0 ||
        created.kind !== expectedKind ||
        created.state !== 'draft' ||
        created.eventId !== eventId ||
        created.contactId !== contactId ||
        created.templateId !== expectedTemplateId ||
        !Number.isSafeInteger(created.grossMinor) ||
        created.grossMinor < 0 ||
        !Number.isSafeInteger(created.version) ||
        created.version < 1
      )
        throw new Error('uncertain-create');
      // BKP013.2: a confirmed create is real stored data, so both paths show
      // the row at once instead of waiting for the list. A failed reload can
      // then never hide a draft that already exists, and the reload below
      // replaces this row with the server's version of the same id.
      setDocuments((current) => [
        created,
        ...current.filter((row) => row.id !== created.id),
      ]);
      // Confirmed write: report it before the list reload. A later GET failure
      // must never read as a reason to create the draft again.
      setMessage(
        isBlank ? 'Leerer Angebotsentwurf angelegt.' : 'Entwurf angelegt.',
      );
      if (!isBlank) setCreateDialogOpen(false);
      let editorDraft: DocumentRow | undefined = created;
      try {
        const rows = await load(
          isBlank ? { requiredDocumentId: created.id } : undefined,
        );
        editorDraft = rows.find((row) => row.id === created.id);
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
      if (isBlank) {
        if (
          editorDraft?.state === 'draft' &&
          editableDraftKinds.has(editorDraft.kind)
        ) {
          editorTrigger.current = '';
          setEditorId(editorDraft.id);
        }
        setCreateDialogOpen(false);
      }
    } catch {
      setMessage('');
      setCreateUncertain(true);
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  async function createBlankInvoice() {
    if (
      !contactId ||
      mutating.current ||
      createUncertain ||
      initialLoadFailed ||
      reloadWarning ||
      blankInvoiceInvalid ||
      recordRemoving ||
      editorBusy ||
      editorDirty
    )
      return;

    let request: BlankInvoiceRequest;
    let retry: boolean;
    try {
      const saved = readBlankInvoiceRequest(blankInvoiceKey, eventId);
      if (saved === 'invalid') {
        setPendingBlankInvoice(saved);
        return;
      }
      retry = saved !== null;
      request = saved ?? { eventId, contactId, requestId: crypto.randomUUID() };
      if (request.eventId !== eventId || request.contactId !== contactId) {
        setPendingBlankInvoice(request);
        return;
      }
      sessionStorage.setItem(blankInvoiceKey, JSON.stringify(request));
    } catch {
      setMessage(
        'Der Auftrag konnte im Browser nicht gesichert werden. Bitte Browser-Einstellungen prüfen.',
      );
      return;
    }

    const context = blankInvoiceContext.current;
    mutating.current = true;
    setBusy('blank_invoice');
    setPendingBlankInvoice(request);
    setMessage('');
    try {
      const reply = await fetch('/api/v1/documents/blank-invoice', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify(request),
      });
      if (blankInvoiceContext.current !== context) return;
      if (
        !retry &&
        reply.status >= 400 &&
        reply.status < 500 &&
        ![408, 429].includes(reply.status)
      ) {
        sessionStorage.removeItem(blankInvoiceKey);
        setPendingBlankInvoice(null);
        setMessage(
          'Rechnungsentwurf konnte nicht angelegt werden. Bitte Hauptkontakt und Anmeldung prüfen.',
        );
        return;
      }
      if (!reply.ok) throw new Error('uncertain-blank-invoice');
      const created = (await reply.json()) as DocumentRow;
      if (blankInvoiceContext.current !== context) return;
      if (
        !created?.id ||
        typeof created.id !== 'string' ||
        !documentUuid.test(created.id) ||
        created.kind !== 'invoice' ||
        (created.state !== 'draft' && created.state !== 'final') ||
        created.eventId !== eventId ||
        created.contactId !== contactId ||
        created.templateId !== null ||
        created.sourceDocumentId != null ||
        typeof created.issuedAt !== 'string' ||
        !Number.isFinite(Date.parse(created.issuedAt)) ||
        (created.state === 'draft'
          ? created.finalizedAt !== null || created.number !== null
          : typeof created.finalizedAt !== 'string' ||
            !Number.isFinite(Date.parse(created.finalizedAt)) ||
            typeof created.number !== 'string' ||
            !created.number) ||
        !Number.isSafeInteger(created.grossMinor) ||
        created.grossMinor < 0 ||
        !Number.isSafeInteger(created.version) ||
        created.version < 1
      )
        throw new Error('uncertain-blank-invoice');

      sessionStorage.removeItem(blankInvoiceKey);
      setPendingBlankInvoice(null);
      setDocuments((current) => [
        created,
        ...current.filter((row) => row.id !== created.id),
      ]);
      setMessage(
        created.state === 'draft'
          ? 'Rechnungsentwurf angelegt.'
          : 'Die Rechnung wurde bereits finalisiert.',
      );
      setCreateDialogOpen(false);
      if (created.state === 'draft') {
        editorTrigger.current = '';
        setEditorId(created.id);
      }
    } catch {
      // The request stays pending until the server confirms the document.
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  async function reviewInvalidInvoiceRequest() {
    if (mutating.current) return;
    mutating.current = true;
    setBusy('review_blank_invoice');
    setMessage('');
    try {
      await load({ strict: true });
      setPendingBlankInvoice('reviewed');
      setCreateDialogOpen(false);
      setMessage(
        'Dateien aktualisiert. Bitte prüfen Sie, ob die Rechnung bereits vorhanden ist.',
      );
    } catch {
      setMessage(
        'Dateien konnten nicht aktualisiert werden. Bitte erneut versuchen.',
      );
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  async function createSelected(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (createKind === 'offer' || isTemplateKind(createKind))
      return create(event);
    if (createKind === 'blank_invoice') return createBlankInvoice();
    if (createKind === 'order_confirmation') {
      const source = confirmationSources.find(
        (entry) => entry.id === confirmationSourceId,
      );
      if (source) await createConfirmation(source.id, source.version);
      return;
    }
    if (createKind === 'correction') {
      const source = correctionSources.find(
        (entry) => entry.id === correctionSourceId,
      );
      if (source) await createCorrection(source);
      return;
    }
    const source = currentSources.find((entry) => entry.id === depositSourceId);
    if (source) {
      if (createKind === 'invoice')
        await createInvoice(source.id, source.version);
      else if (createKind === 'final_invoice')
        await createFinalInvoice(source.id, source.version);
      else await createDepositInvoice(source.id, source.version);
    }
  }
  function closeRevisionDialog(sourceId: string) {
    setRevisionSourceId('');
    document.getElementById('revise-document-' + sourceId)?.focus();
  }
  async function finalize(id: string, version: number) {
    if (mutating.current || editorBusy || editorDirty) return;
    mutating.current = true;
    setBusy(id);
    setMessage('');
    try {
      const reply = await fetch('/api/v1/documents/' + id + '/finalize', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ version }),
      });
      if (!reply.ok) {
        const result = (await reply.json()) as { error: string };
        setMessage(
          result.error === 'invalid_state'
            ? 'Bereits finalisiert. Die Liste wird aktualisiert.'
            : result.error === 'conflict'
              ? 'Der Entwurf wurde geändert. Bitte erneut laden und prüfen.'
              : result.error === 'invoice_has_financial_records'
                ? 'Der neue Rechnungsbetrag passt nicht zu den erfassten Zahlungen oder Folgebelegen. Bitte Betrag prüfen oder „Korrigieren“ verwenden.'
                : result.error === 'artifact_failed'
                  ? 'PDF konnte nicht erzeugt werden. Bitte Betreiber informieren.'
                  : result.error === 'credit_exceeds_invoice'
                    ? 'Die Gutschrift übersteigt den Rechnungsbetrag. Bitte Betrag prüfen.'
                    : result.error === 'deposits_exceed_order'
                      ? 'Die Anzahlungen übersteigen den Auftrags- oder Rechnungsbetrag. Bitte Rechnungspositionen prüfen oder die Anzahlungen per Korrektur reduzieren.'
                      : result.error === 'empty_lines'
                        ? 'Zum Finalisieren ist mindestens eine Position erforderlich.'
                        : 'Finalisieren nicht möglich: Nummernkreis und Pflichtangaben prüfen.',
        );
        if (result.error === 'conflict') {
          setEditorId('');
          setSameNumberRevision(null);
        }
        // Refresh a possibly stale row, but keep the explanatory message.
        try {
          await load();
        } catch {
          // The retry affordance for confirmed writes does not apply here.
        }
      } else {
        const result = (await reply.json()) as { number?: string };
        setEditorId('');
        setSameNumberRevision(null);
        setEditorDirty(false);
        setMessage(
          editingRevision
            ? kindName(editingRevision.draft) +
                ' ' +
                editingRevision.sourceNumber +
                ' überarbeitet.'
            : result.number
              ? 'Finalisiert als ' + result.number + '.'
              : 'Angebot finalisiert.',
        );
        try {
          await load();
          setReloadWarning(false);
        } catch {
          setReloadWarning(true);
        }
      }
    } catch {
      setMessage('Verbindung fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  async function reviseDocument(source: DocumentRow) {
    if (
      mutating.current ||
      recordRemoving ||
      editorBusy ||
      editorDirty ||
      !source.number
    )
      return;
    mutating.current = true;
    setBusy(source.id);
    setMessage('');
    try {
      const reply = await fetch(
        '/api/v1/documents/' + source.id + '/same-number-revision',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({ version: source.version }),
        },
      );
      if (reply.status === 409 || reply.status === 400) {
        const { error } = ((await reply.json().catch(() => null)) ?? {}) as {
          error?: string;
        };
        setMessage(
          error === 'conflict'
            ? kindName(source) +
                ' wurde zwischenzeitlich geändert. Bitte erneut auf „Bearbeiten“ klicken.'
            : error === 'missing_reference'
              ? 'Für dieses Dokument fehlen gespeicherte Angaben, die für eine Überarbeitung nötig sind.'
              : 'Dieses Dokument lässt sich nicht mehr überarbeiten. Gibt es bereits eine neuere Fassung?',
        );
        await load().catch(() => setReloadWarning(true));
        return;
      }
      if (!reply.ok) throw new Error('revision');
      const draft = (await reply.json()) as DocumentRow;
      if (
        !draft?.id ||
        draft.id === source.id ||
        draft.kind !== source.kind ||
        draft.state !== 'draft' ||
        draft.eventId !== eventId
      )
        throw new Error('revision');
      setSameNumberRevision({ draft, sourceNumber: source.number });
      editorTrigger.current = 'revise-document-' + source.id;
      setEditorId(draft.id);
    } catch {
      setMessage(
        'Die Überarbeitung konnte nicht geöffnet werden. Bitte erneut auf „Bearbeiten“ klicken.',
      );
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  // BKP019.0: an explicit operator action. The content never changes here, so a
  // status switch can neither rewrite the PDF nor the number.
  async function changeStatus(
    id: string,
    status: OfferStatus | 'reactivate',
    version: number,
  ) {
    if (mutating.current || editorBusy || editorDirty) return;
    mutating.current = true;
    setBusy(id);
    setMessage('');
    setWithdrawn(null);
    setConfirmWithdrawId('');
    try {
      const reply = await fetch(
        '/api/v1/documents/' +
          id +
          (status === 'reactivate' ? '/reactivate' : '/offer-status'),
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify(
            status === 'reactivate' ? { version } : { status, version },
          ),
        },
      );
      if (!reply.ok) {
        const result = (await reply.json()) as { error: string };
        setMessage(statusChangeMessage(result.error));
        if (
          result.error === 'conflict' ||
          result.error === 'invalid_transition'
        )
          try {
            await load();
          } catch {
            // The message above already says what to do.
          }
        return;
      }
      const stored = (await reply.json()) as { version?: unknown };
      const done =
        status === 'reactivate'
          ? 'Angebot wieder aktiviert.'
          : 'Angebotsstatus aktualisiert: ' + offerStatusLabels[status] + '.';
      setMessage(done);
      if (status === 'withdrawn' && typeof stored.version === 'number')
        setWithdrawn({ id, version: stored.version, message: done });
      try {
        await load();
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
    } catch {
      setMessage('Verbindung fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  // BKP019.b: an accepted offer is confirmed as one explicit step. Nothing is
  // retyped: the positions come from the offer, and the confirmation is a draft
  // that is finalised with its own number later.
  async function createConfirmation(id: string, version: number) {
    if (mutating.current || editorBusy || editorDirty) return;
    mutating.current = true;
    setBusy(id);
    setMessage('');
    try {
      const reply = await fetch(
        '/api/v1/documents/' + id + '/order-confirmation',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({ version }),
        },
      );
      if (reply.status >= 500) throw new Error('uncertain-confirmation');
      if (!reply.ok) {
        const result = (await reply.json()) as { error: string };
        setMessage(
          result.error === 'duplicate'
            ? 'Für dieses Angebot oder eine andere Fassung gibt es bereits eine Auftragsbestätigung.'
            : result.error === 'offer_not_accepted'
              ? 'Nur ein angenommenes Angebot lässt sich bestätigen. Bitte Liste aktualisieren.'
              : result.error === 'conflict' || result.error === 'invalid_state'
                ? 'Der Stand wurde geändert. Bitte Liste aktualisieren, dann erneut wählen.'
                : 'Auftragsbestätigung konnte nicht erstellt werden. Bitte Angaben prüfen.',
        );
        try {
          await load();
        } catch {
          // The message above already says what to do.
        }
        return;
      }
      const created = (await reply.json()) as DocumentRow;
      const confirmed =
        typeof created?.id === 'string' &&
        created.id.length > 0 &&
        created.kind === 'order_confirmation' &&
        created.state === 'draft' &&
        created.eventId === eventId;
      if (confirmed) {
        // A confirmed write is real stored data: show it at once, then replace it
        // with the server's row.
        setDocuments((current) => [
          created,
          ...current.filter((row) => row.id !== created.id),
        ]);
        setMessage('Auftragsbestätigung als Entwurf angelegt.');
        setCreateDialogOpen(false);
      } else
        setMessage(
          'Auftragsbestätigung angelegt, aber die Antwort war unklar. Bitte Dateien erneut laden.',
        );
      if (!confirmed) setCreateUncertain(true);
      try {
        await load();
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
    } catch {
      setMessage('');
      setCreateUncertain(true);
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  // The positions come from the finalized source, and the
  // invoice is a draft that is finalised with its own number later.
  async function createInvoice(id: string, version: number) {
    if (
      mutating.current ||
      editorBusy ||
      editorDirty ||
      createUncertain ||
      reloadWarning ||
      initialLoadFailed
    )
      return;
    mutating.current = true;
    setBusy(id);
    setMessage('');
    try {
      const reply = await fetch('/api/v1/documents/' + id + '/invoice', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ version }),
      });
      if (reply.status >= 500) throw new Error('uncertain-invoice');
      if (!reply.ok) {
        const result = (await reply.json()) as { error: string };
        setMessage(
          result.error === 'duplicate'
            ? eventOfferIds.has(id)
              ? 'Für das Angebot gibt es bereits eine Rechnung oder Auftragsbestätigung.'
              : 'Für diese Auftragsbestätigung gibt es bereits eine Rechnung.'
            : result.error === 'order_withdrawn'
              ? 'Der Auftrag wurde zurückgezogen. Eine Rechnung ist nicht möglich.'
              : result.error === 'invalid_kind'
                ? 'Bitte ein finalisiertes Angebot oder eine finalisierte Auftragsbestätigung wählen.'
                : result.error === 'invalid_state' ||
                    result.error === 'conflict'
                  ? 'Der Stand wurde geändert. Bitte Liste aktualisieren, dann erneut wählen.'
                  : result.error === 'number_not_configured'
                    ? 'Für Rechnungen ist kein Nummernkreis hinterlegt. Bitte in den Einstellungen anlegen.'
                    : 'Rechnung konnte nicht erstellt werden. Bitte Angaben prüfen.',
        );
        try {
          await load();
        } catch {
          setReloadWarning(true);
        }
        return;
      }
      const created = (await reply.json()) as DocumentRow;
      const confirmed =
        typeof created?.id === 'string' &&
        created.id.length > 0 &&
        created.kind === 'invoice' &&
        created.state === 'draft' &&
        created.eventId === eventId &&
        Number.isSafeInteger(created.version) &&
        created.version > 0;
      if (confirmed) {
        setDocuments((current) => [
          created,
          ...current.filter((row) => row.id !== created.id),
        ]);
        setMessage('Rechnung als Entwurf angelegt.');
        setCreateDialogOpen(false);
      } else {
        setCreateUncertain(true);
        setMessage(
          'Der Status der Rechnung ist unklar. Bitte Dateien aktualisieren und vorhandene Rechnungen prüfen, bevor Sie erneut anlegen.',
        );
      }
      try {
        await load();
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
    } catch {
      setMessage('');
      setCreateUncertain(true);
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  // BKP019.c3.1: an advance payment is started from the finalized confirmation
  // as one explicit step. Nothing is retyped: the positions come from the
  // confirmation, and the operator reduces them to the agreed deposit in the
  // draft editor before it is finalized with its own AZ number.
  // Several deposits per order are allowed, so there is no "already exists"
  // answer here - the saving guard is what keeps a double click from writing two.
  async function createDepositInvoice(id: string, version: number) {
    if (mutating.current || editorBusy || editorDirty) return;
    mutating.current = true;
    setBusy(id);
    setMessage('');
    try {
      const reply = await fetch(
        '/api/v1/documents/' + id + '/deposit-invoice',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({ version }),
        },
      );
      if (reply.status >= 500) throw new Error('uncertain-deposit');
      if (!reply.ok) {
        const result = (await reply.json()) as { error: string };
        setMessage(
          result.error === 'order_withdrawn'
            ? 'Der Auftrag wurde zurückgezogen. Eine Anzahlungsrechnung ist nicht möglich.'
            : result.error === 'invalid_kind'
              ? 'Nur eine finalisierte Auftragsbestätigung lässt sich anzahlen.'
              : result.error === 'number_not_configured'
                ? 'Für Anzahlungsrechnungen ist kein Nummernkreis hinterlegt. Bitte in den Einstellungen anlegen.'
                : result.error === 'invalid_state' ||
                    result.error === 'conflict'
                  ? 'Der Stand wurde geändert. Bitte Liste aktualisieren, dann erneut wählen.'
                  : 'Anzahlungsrechnung konnte nicht erstellt werden. Bitte Angaben prüfen.',
        );
        try {
          await load();
        } catch {
          // The message above already says what to do.
        }
        return;
      }
      const created = (await reply.json()) as DocumentRow;
      const confirmed =
        typeof created?.id === 'string' &&
        created.id.length > 0 &&
        created.kind === 'deposit_invoice' &&
        created.state === 'draft' &&
        created.eventId === eventId;
      if (confirmed) {
        setDocuments((current) => [
          created,
          ...current.filter((row) => row.id !== created.id),
        ]);
        setMessage('Anzahlungsrechnung als Entwurf angelegt.');
        setCreateDialogOpen(false);
      } else {
        setCreateUncertain(true);
        setMessage(
          'Anzahlungsrechnung angelegt, aber die Antwort war unklar. Bitte Dateien aktualisieren und vorhandene Anzahlungen prüfen.',
        );
      }
      try {
        await load();
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
    } catch {
      setMessage('');
      setCreateUncertain(true);
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  // BKP019.c3.2: the same finalized confirmation can be billed as the final
  // invoice. One explicit step, no retyped amount: the deduction is derived from
  // the advances that are already billed, so the operator decides nothing here
  // except "yes". DOC-CREATE-02-Rest: the step now lives in the shared creation
  // dialog, which the row action opens with its confirmation preselected.
  async function createFinalInvoice(id: string, version: number) {
    if (
      mutating.current ||
      editorBusy ||
      editorDirty ||
      createUncertain ||
      reloadWarning ||
      initialLoadFailed
    )
      return;
    mutating.current = true;
    setBusy(id);
    setMessage('');
    try {
      const reply = await fetch('/api/v1/documents/' + id + '/final-invoice', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ version }),
      });
      // A server error is an unclear answer: the row may or may not exist, so
      // nothing is created again until the list was read.
      if (reply.status >= 500) throw new Error('uncertain-final-invoice');
      if (!reply.ok) {
        const result = (await reply.json()) as { error: string };
        setMessage(
          result.error === 'duplicate'
            ? 'Für diese Auftragsbestätigung gibt es bereits eine Rechnung.'
            : result.error === 'order_withdrawn'
              ? 'Der Auftrag wurde zurückgezogen. Eine Schlussrechnung ist nicht möglich.'
              : result.error === 'invalid_kind'
                ? 'Nur eine finalisierte Auftragsbestätigung lässt sich als Schlussrechnung abrechnen.'
                : result.error === 'invalid_state' ||
                    result.error === 'conflict'
                  ? 'Der Stand wurde geändert. Bitte Liste aktualisieren, dann erneut wählen.'
                  : 'Schlussrechnung konnte nicht erstellt werden. Bitte Angaben prüfen.',
        );
        try {
          await load();
        } catch {
          // The message above already says what to do.
        }
        return;
      }
      const created = (await reply.json()) as DocumentRow;
      const confirmed =
        typeof created?.id === 'string' &&
        created.id.length > 0 &&
        created.kind === 'invoice' &&
        created.state === 'draft' &&
        created.eventId === eventId;
      if (confirmed) {
        // The route answers the plain document row, so the role is attached
        // here - the next list read brings the real row anyway.
        const row: DocumentRow = { ...created, invoiceRole: 'final' };
        setDocuments((current) => [
          row,
          ...current.filter((entry) => entry.id !== row.id),
        ]);
        setMessage('Schlussrechnung als Entwurf angelegt.');
        setCreateDialogOpen(false);
      } else {
        setCreateUncertain(true);
        setMessage(
          'Schlussrechnung angelegt, aber die Antwort war unklar. Bitte Dateien erneut laden.',
        );
      }
      try {
        await load();
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
    } catch {
      setMessage('');
      setCreateUncertain(true);
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  // BKP019.c2: a finalized claim is corrected by its own follow-up document.
  // The direction is the one operator decision; the positions are copied and the
  // source itself keeps its number, its state and its bytes. DOC-CREATE-02-Rest:
  // the write now comes from the shared creation dialog, which carries the
  // preselected claim and the direction.
  async function createCorrection(entry: DocumentRow) {
    if (
      mutating.current ||
      busy !== '' ||
      createUncertain ||
      reloadWarning ||
      initialLoadFailed
    )
      return;
    mutating.current = true;
    setBusy(entry.id);
    setMessage('');
    try {
      const reply = await fetch(
        '/api/v1/documents/' + entry.id + '/correction',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify({
            version: entry.version,
            direction: correctionDirection,
          }),
        },
      );
      if (reply.status >= 500) throw new Error('uncertain-correction');
      if (!reply.ok) {
        const result = (await reply.json()) as { error: string };
        setMessage(
          result.error === 'duplicate'
            ? 'Für diesen Beleg gibt es bereits einen offenen Korrektur-Entwurf.'
            : result.error === 'credit_exceeds_invoice'
              ? 'Die Gutschrift übersteigt den Rechnungsbetrag. Bitte Betrag prüfen.'
              : result.error === 'invalid_kind'
                ? 'Nur eine finalisierte Rechnung oder Auftragsbestätigung lässt sich korrigieren.'
                : result.error === 'invalid_state' ||
                    result.error === 'conflict'
                  ? 'Der Stand wurde geändert. Bitte Liste aktualisieren, dann erneut wählen.'
                  : result.error === 'missing_reference'
                    ? 'Für diesen Beleg fehlen gespeicherte Angaben, die für eine Korrektur nötig sind.'
                    : 'Rechnungskorrektur konnte nicht erstellt werden. Bitte Angaben prüfen.',
        );
        try {
          await load();
        } catch {
          // The message above already says what to do.
        }
        return;
      }
      const created = (await reply.json()) as DocumentRow;
      const confirmed =
        typeof created?.id === 'string' &&
        created.id.length > 0 &&
        created.kind === 'correction' &&
        created.state === 'draft' &&
        created.eventId === eventId;
      if (confirmed) {
        setDocuments((current) => [
          created,
          ...current.filter((row) => row.id !== created.id),
        ]);
        setMessage('Rechnungskorrektur als Entwurf angelegt.');
        setCreateDialogOpen(false);
        const triggerId = createDialogTrigger.current?.id;
        if (triggerId?.startsWith('correct-document-')) {
          editorTrigger.current = triggerId;
          setEditorDirty(false);
          setEditorId(created.id);
        }
      } else {
        setCreateUncertain(true);
        setMessage(
          'Rechnungskorrektur angelegt, aber die Antwort war unklar. Bitte Dateien erneut laden.',
        );
      }
      try {
        await load();
        setReloadWarning(false);
      } catch {
        setReloadWarning(true);
      }
    } catch {
      setMessage('');
      setCreateUncertain(true);
    } finally {
      mutating.current = false;
      setBusy('');
    }
  }
  // BKP019.d: a payment is recorded explicitly and only against a finalized
  // invoice. The form opens with today's tenant-local day, and the list of what
  // was already recorded is read from the server, never reconstructed locally.
  const paymentStorageKey = 'ak:pending-payment:' + eventId;
  const restoredPayment = useRef('');
  const openingPayment = useRef(false);
  useEffect(() => {
    if (loading || restoredPayment.current === eventId) return;
    restoredPayment.current = eventId;
    void readPendingPayment(paymentStorageKey, csrfToken)
      .then((pending) => {
        const entry =
          pending && documents.find((row) => row.id === pending.documentId);
        if (entry) void openPayments(entry);
      })
      .catch(() =>
        setMessage(
          'Offene Zahlungsprüfung konnte nicht geladen werden. Bitte Zahlungsstand prüfen.',
        ),
      );
  }, [loading, eventId, paymentStorageKey, csrfToken, documents]);
  async function openPayments(entry: DocumentRow) {
    if (mutating.current || paymentRequest || openingPayment.current) return;
    openingPayment.current = true;
    try {
      const pending = await readPendingPayment(paymentStorageKey, csrfToken);
      if (mutating.current) return;
      if (pending) {
        if (!documents.some((row) => row.id === pending.documentId)) {
          setMessage(
            'Eine Zahlung ist noch ungeklärt. Bitte die ursprüngliche Rechnung öffnen.',
          );
          return;
        }
        setPaymentId(pending.documentId);
        setPaymentRequest(pending.requestId);
        setPaymentDate(pending.date);
        setPaymentAmount(pending.amount);
        setPaymentMethodValue(pending.method);
        setPaymentNote(pending.note);
        setPaymentUncertain(true);
        setPaymentReconciled(false);
        void loadPayments(pending.documentId);
        return;
      }
      setMessage('');
      setPaymentId(entry.id);
      setPaymentDate(tenantToday(timeZone));
      // DOC-QUICK-01: almost every payment settles the whole open amount.
      setPaymentAmount(entry.openMinor ? amountInput(entry.openMinor) : '');
      setPaymentMethodValue('bank_transfer');
      setPaymentNote('');
      setPayments([]);
      void loadPayments(entry.id);
    } catch {
      setMessage(
        'Offene Zahlungsprüfung konnte nicht geladen werden. Bitte Zahlungsstand prüfen.',
      );
    } finally {
      openingPayment.current = false;
    }
  }
  async function loadPayments(id: string) {
    setPaymentListState('loading');
    try {
      const reply = await fetch('/api/v1/documents/' + id + '/payments');
      if (!reply.ok) throw new Error('payments');
      const rows = (await reply.json()) as PaymentRow[];
      if (
        !Array.isArray(rows) ||
        !rows.every(
          (row) =>
            row &&
            typeof row.id === 'string' &&
            row.documentId === id &&
            /^\d{4}-\d{2}-\d{2}$/.test(row.receivedOn ?? '') &&
            Number.isSafeInteger(row.amountMinor) &&
            row.amountMinor > 0 &&
            paymentMethodLabels[row.method] !== undefined,
        )
      )
        throw new Error('payments');
      setPayments(rows);
      setPaymentListState('ready');
      return rows;
    } catch {
      setPaymentListState('failed');
      return null;
    }
  }
  // BKP019.a: the library the acceptance may reference. Only an own, available
  // row is selectable; the "not scanned" fact stays visible instead of a scan
  // promise we cannot keep.
  async function loadLibraryFiles() {
    setLibraryState('loading');
    try {
      const reply = await fetch('/api/v1/library-files');
      if (!reply.ok) throw new Error('library');
      const rows = (await reply.json()) as LibraryFileRow[];
      setLibraryFiles(
        Array.isArray(rows)
          ? rows.filter(
              (row) => row && typeof row.id === 'string' && !!row.displayName,
            )
          : [],
      );
      setLibraryState('ready');
    } catch {
      // The typed input stays; only the optional picker is unavailable.
      setLibraryState('failed');
    }
  }
  function openAcceptance(id: string) {
    if (mutating.current) return;
    setMessage('');
    setAcceptanceId(id);
    setAcceptanceChannel('email');
    setAcceptanceTime('');
    setAcceptanceNoteText('');
    setAcceptanceFileId('');
    void loadLibraryFiles();
  }
  // DOC-ACCEPT-FIX-01: a correction starts from the stored record. The stored
  // instant is a real point in time; the datetime-local field wants the tenant's
  // wall clock, so the same zone that displays the record fills the field.
  function openAcceptanceCorrection(entry: DocumentRow) {
    if (mutating.current) return;
    setMessage('');
    setAcceptanceId('');
    setAcceptanceCorrectionId(entry.id);
    setAcceptanceChannel(entry.acceptanceChannel ?? '');
    setAcceptanceTime(
      entry.acceptedAt ? acceptedInputValue(entry.acceptedAt, timeZone) : '',
    );
    setAcceptanceNoteText(entry.acceptanceNote ?? '');
    setAcceptanceFileId(entry.acceptanceFileId ?? '');
    void loadLibraryFiles();
  }
  function defaultMailSubject(entry: DocumentRow) {
    return documentMailSubject(entry, eventName, eventDate);
  }
  // The pickers of both mail dialogs: available library files and active
  // templates, read again whenever a dialog opens.
  function loadMailChoices() {
    // The standard signature is preselected; a failed list offers none.
    setMailSignatureId('');
    setMailSendAt('');
    void fetch('/api/v1/mail-signatures')
      .then(async (response) => {
        if (!response.ok) throw Error('load');
        const rows = (await response.json()) as {
          id: string;
          name: string;
          isDefault: boolean;
        }[];
        setMailSignatures(rows);
        setMailSignatureId(rows.find((row) => row.isDefault)?.id ?? 'none');
      })
      .catch(() => {
        setMailSignatures([]);
        setMailSignatureId('none');
      });
    // Offer the general library and this event's existing mail uploads.
    const fileLists = [
      '/api/v1/library-files',
      '/api/v1/events/' + eventId + '/library-files',
    ];
    setMailLibraryFiles([]);
    setMailSourceErrors([]);
    void Promise.all(
      fileLists.map(async (url) => {
        try {
          const response = await fetch(url);
          if (!response.ok) throw Error('load');
          const rows: unknown = await response.json();
          if (!Array.isArray(rows)) throw Error('load');
          return rows as {
            id: string;
            displayName: string;
            state: string;
            mediaType: string;
            sizeBytes: number;
            uploadedDate: string;
          }[];
        } catch {
          return null;
        }
      }),
    ).then((lists) => {
      const choices = new Map<
        string,
        {
          id: string;
          label: string;
          mediaType: string;
          sizeBytes: number;
          uploadedDate: string;
          event: boolean;
        }
      >();
      for (const [index, rows] of lists.entries()) {
        for (const row of rows ?? []) {
          if (row?.state === 'available')
            choices.set(row.id, {
              id: row.id,
              label: row.displayName,
              mediaType: row.mediaType,
              sizeBytes: row.sizeBytes,
              uploadedDate: row.uploadedDate,
              event: index === 1,
            });
        }
      }
      setMailSourceErrors(lists.map((rows) => rows === null));
      setMailLibraryFiles([...choices.values()]);
    });
    // Only active templates are offered; a failed list is a quiet notice.
    void fetch('/api/v1/mail-templates')
      .then(async (response) => {
        if (!response.ok) throw Error('load');
        const rows = (await response.json()) as {
          id: string;
          name: string;
          state: string;
        }[];
        setMailTemplates(rows.filter((row) => row.state === 'active'));
      })
      .catch(() => {
        setMailTemplates([]);
        setTemplateNotice('Die Vorlagen konnten nicht geladen werden.');
      });
  }
  function closeDelivery() {
    const trigger = deliverTrigger.current;
    deliverTrigger.current = null;
    setDeliverId('');
    if (trigger?.isConnected) trigger.focus();
  }
  function openMailSend(
    entry: DocumentRow,
    recipient = contactEmail?.trim() ?? '',
  ) {
    const trigger = deliverTrigger.current;
    if (!trigger) return;
    deliverTrigger.current = null;
    setDeliverId('');
    setMessage('');
    setMailUploads([]);
    setMailSendId(entry.id);
    setMailTo(recipient);
    setMailBody('');
    setMailBodyReplace((count) => count + 1);
    setForwardAccounting(false);
    setForwardUserIds([]);
    setMailSubject(defaultMailSubject(entry));
    setMailTemplateId('');
    setTemplateNotice('');
    setMailFiles([]);
    setMailAttachDocument(true);
    setMailDocs([]);
    setAttachMenuOpen(false);
    setMailUncertain(false);
    setMailPreview(null);
    setMailIssueKey('');
    setMailPreviewState('idle');
    setMailPreviewError('');
    setMailRequestId(crypto.randomUUID());
    mailTrigger.current = trigger;
    loadMailChoices();
  }
  function closeMailSend() {
    if (busy !== '' || uploadLock.current) return;
    setMailUploads([]);
    setMailSendId('');
    setMailRequestId('');
    setMailUncertain(false);
    setMailPreview(null);
    setMailIssueKey('');
    setMailPreviewState('idle');
    setMailPreviewError('');
  }
  // MAIL-EVENT-01: a free mail from the event. One gesture, one order - the
  // request id keeps a retry on the very same order.
  function openCompose(trigger: HTMLElement, inline = false) {
    setMessage('');
    setComposeInline(inline);
    composeTrigger.current = trigger;
    setComposeTo(contactEmail?.trim() ?? '');
    setComposeSubject('');
    setComposeBody('');
    setComposeReplace((count) => count + 1);
    // MAIL-EVENT-02: the shared attachment state starts empty for this mail.
    setMailFiles([]);
    setMailDocs([]);
    setAttachMenuOpen(false);
    setMailTemplateId('');
    setTemplateNotice('');
    setMailUploads([]);
    setMailUncertain(false);
    loadMailChoices();
    setForwardAccounting(false);
    setForwardUserIds([]);
    composeTask.current = null;
    setComposeRequestId(crypto.randomUUID());
    setComposeUncertain(false);
    setComposeIssueKey('');
    setComposeOpen(true);
  }
  function applyComposeTemplate(subject: string, body: string) {
    setComposeSubject(subject);
    setComposeBody(body);
    setComposeReplace((count) => count + 1);
  }
  // MAIL-TPL-01c: applying a template replaces subject and body once; the
  // draft is afterwards fully editable and the template itself never changes.
  async function applyMailTemplate(
    dirty: boolean,
    apply: (subject: string, bodyHtml: string) => void,
    chosen = mailTemplateId,
  ) {
    if (!chosen || mailTemplateBusy) return;
    if (
      dirty &&
      !window.confirm('Ungespeicherte Änderungen durch die Vorlage ersetzen?')
    )
      return;
    setMailTemplateBusy(true);
    setTemplateNotice('');
    try {
      const response = await fetch('/api/v1/mail-templates/' + chosen);
      if (!response.ok) throw Error('load');
      const detail = (await response.json()) as {
        subject: string;
        bodyHtml: string;
        attachments: MailFileAttachment[];
      };
      apply(detail.subject, detail.bodyHtml);
      // The standard attachments are visible from the start and each one can
      // be removed before the send - nothing travels unseen.
      setMailFiles(detail.attachments ?? []);
      setMailUploads((current) =>
        current.filter(
          (entry) =>
            entry.state !== 'done' ||
            detail.attachments?.some(
              (file) => file.libraryFileId === entry.attachmentId,
            ),
        ),
      );
      setTemplateNotice('Vorlage übernommen.');
    } catch {
      setTemplateNotice('Die Vorlage konnte nicht geladen werden.');
    } finally {
      setMailTemplateBusy(false);
    }
  }

  // ATTACH-01b: dropped or chosen files go through the same library upload as
  // the files area; each file is named in the outcome, good or bad.
  async function uploadFiles(files: FileList | File[], retry?: MailUpload) {
    if (uploadLock.current || mutating.current || mailUncertain || busy !== '')
      return;
    const entries: MailUpload[] = retry
      ? [retry]
      : Array.from(files)
          .filter(
            (file, index, all) =>
              ![
                ...mailUploads.map((entry) => entry.file),
                ...all.slice(0, index),
              ].includes(file),
          )
          .map((file) => ({
            file,
            requestId: crypto.randomUUID(),
            state: 'pending',
            message: '',
            retry: false,
          }));
    if (!entries.length) return;
    uploadLock.current = true;
    setUploading(true);
    if (!retry) setMailUploads((current) => [...current, ...entries]);
    const update = (entry: MailUpload, changes: Partial<MailUpload>) =>
      setMailUploads((current) =>
        current.map((item) =>
          item.requestId === entry.requestId ? { ...item, ...changes } : item,
        ),
      );
    try {
      for (const entry of entries) {
        const { file, requestId } = entry;
        update(entry, { state: 'pending', message: '', retry: false });
        const mediaType = mediaTypeOf(file);
        if (!mediaType || file.size === 0 || file.size > maxBytes) {
          update(entry, {
            state: 'failed',
            message: !mediaType
              ? 'Der Dateityp wird nicht unterstützt.'
              : file.size === 0
                ? 'Die Datei ist leer. Bitte eine andere Datei wählen.'
                : 'Die Datei ist größer als 10 MiB.',
          });
          continue;
        }
        try {
          const contentBase64 = await readFileBase64(file);
          const reply = await fetch('/api/v1/library-files', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-csrf-token': csrfToken,
            },
            body: JSON.stringify({
              eventId,
              displayName: file.name,
              mediaType,
              contentBase64,
              requestId,
            }),
          });
          if (reply.status !== 201) {
            const retryable = reply.status >= 500 || reply.status === 429;
            update(entry, {
              state: 'failed',
              message: retryable
                ? 'Der Uploadstand ist unklar. Erneut versuchen gleicht denselben Auftrag ab.'
                : await uploadError(reply),
              retry: retryable,
            });
            continue;
          }
          const row = (await reply.json()) as {
            id: string;
            displayName: string;
            mediaType: string;
            sizeBytes: number;
          };
          setMailFiles((current) =>
            current.some((item) => item.libraryFileId === row.id)
              ? current
              : [
                  ...current,
                  {
                    libraryFileId: row.id,
                    name: row.displayName,
                    mediaType: row.mediaType,
                    sizeBytes: row.sizeBytes,
                  },
                ],
          );
          update(entry, {
            state: 'done',
            attachmentId: row.id,
            message: 'wurde angehängt. Die Datei ist ungeprüft.',
          });
        } catch {
          update(entry, {
            state: 'failed',
            retry: true,
            message:
              'Der Uploadstand ist unklar. Erneut versuchen gleicht denselben Auftrag ab.',
          });
        }
      }
    } finally {
      uploadLock.current = false;
      setUploading(false);
    }
  }
  function retryLoad() {
    if (mutating.current) return;
    mutating.current = true;
    setBusy('reload');
    void load()
      .then(() => {
        setReloadWarning(false);
        setInitialLoadFailed(false);
        if (createUncertain) {
          setCreateUncertain(false);
          setMessage(reconciledCreateMessage(createKind));
        }
        // MAIL-DOC-01: after the list was read again, the unclear gesture may be
        // repeated - with the same request id, so it can only reach one order.
        if (mailUncertain) {
          setMailUncertain(false);
          setMessage(
            'Liste aktualisiert. Eine Wiederholung nutzt denselben Auftrag und kann keine zweite Mail erzeugen.',
          );
        }
      })
      .catch(() => {
        if (!createUncertain && !initialLoadFailed) setReloadWarning(true);
      })
      .finally(() => {
        mutating.current = false;
        setBusy('');
      });
  }

  const reloadNotice = (
    <p role="alert">
      Gespeichert, aber die Dateiliste konnte nicht neu geladen werden. Nichts
      erneut anlegen.
    </p>
  );
  // DESIGN-95 (UX-Review Nr. 47): the prop contracts of the extracted
  // regions. The list rows carry the payment form and the document mail
  // dialog as bundles, because they render inside every row.
  const paymentFormProps: Omit<DocumentPaymentFormProps, 'entry'> = {
    busy,
    paymentRequest,
    paymentDate,
    setPaymentDate,
    paymentAmount,
    setPaymentAmount,
    paymentMethodValue,
    setPaymentMethodValue,
    paymentNote,
    setPaymentNote,
    payments,
    paymentListState,
    paymentUncertain,
    paymentReconciled,
    paymentStorageKey,
    csrfToken,
    timeZone,
    mutating,
    setPaymentId,
    setPaymentRequest,
    setPaymentUncertain,
    setPaymentReconciled,
    load,
    loadPayments,
    setMessage,
    setBusy,
    setReloadWarning,
  };
  const mailDialogProps: Omit<DocumentMailSendDialogProps, 'entry'> = {
    mailDialog,
    closeMailSend,
    message,
    busy,
    mailUncertain,
    mailTo,
    setMailTo,
    mailSubject,
    setMailSubject,
    mailBody,
    setMailBody,
    mailBodyReplace,
    setMailBodyReplace,
    mailIssueKey,
    mailPreview,
    mailPreviewState,
    mailPreviewError,
    previewKey,
    setMailPreview,
    setMailPreviewState,
    setMailPreviewError,
    setMailIssueKey,
    setPreviewKey,
    mailSendAt,
    setMailSendAt,
    mailAttachDocument,
    setMailAttachDocument,
    mailDocs,
    setMailDocs,
    mailFiles,
    setMailFiles,
    mailSignatureId,
    setMailSignatureId,
    mailSignatures,
    forwardAccounting,
    setForwardAccounting,
    accountingRecipient,
    forwardUsers,
    forwardUserIds,
    setForwardUserIds,
    uploading,
    mailUploads,
    setMailUploads,
    retryLoad,
    csrfToken,
    recordRemoving,
    createUncertain,
    mailSendId,
    mailRecipient,
    mailRequestId,
    setMailSendId,
    setMailRequestId,
    setMailUncertain,
    onMailScheduled,
    load,
    setMessage,
    setBusy,
    setReloadWarning,
    applyMailTemplate,
    defaultMailSubject,
    documents,
    mailTemplates,
    mailTemplateId,
    setMailTemplateId,
    mailTemplateBusy,
    templateNotice,
    mailLibraryFiles,
    mailSourceErrors,
    attachMenuOpen,
    setAttachMenuOpen,
    attachFileInput,
    uploadFiles,
    dragging,
    setDragging,
    mutating,
    uploadLock,
  };
  const listRowProps: Omit<DocumentListRowsProps, 'entries'> = {
    documents,
    eventId,
    timeZone,
    openDocumentId,
    busy,
    recordRemoving,
    createUncertain,
    initialLoadFailed,
    reloadWarning,
    eventOfferIds,
    invoicedConfirmations,
    confirmationSources,
    standardInvoiceSources,
    depositSources,
    invoiceSources,
    correctionSources,
    editorBusy,
    editorDirty,
    editorId,
    editorTrigger,
    setEditorDirty,
    setEditorId,
    editingRevision,
    finalize,
    deliverId,
    setDeliverId,
    deliverTrigger,
    closeDelivery,
    openMailSend,
    accountingRecipient,
    revisionSourceId,
    setRevisionSourceId,
    closeRevisionDialog,
    reviseDocument,
    invoiceHistoryId,
    setInvoiceHistoryId,
    setCreateKind,
    setCorrectionDirection,
    setCorrectionSourceId,
    setConfirmationSourceId,
    setDepositSourceId,
    createDialogTrigger,
    setCreateDialogOpen,
    setMessage,
    changeStatus,
    confirmWithdrawId,
    setConfirmWithdrawId,
    acceptanceId,
    acceptanceCorrectionId,
    acceptanceCorrectionTrigger,
    openAcceptance,
    openAcceptanceCorrection,
    acceptanceChannel,
    setAcceptanceChannel,
    acceptanceTime,
    setAcceptanceTime,
    acceptanceNoteText,
    setAcceptanceNoteText,
    acceptanceFileId,
    setAcceptanceFileId,
    libraryFiles,
    libraryState,
    csrfToken,
    mutating,
    load,
    setBusy,
    setReloadWarning,
    setAcceptanceId,
    setAcceptanceCorrectionId,
    paymentId,
    paymentRequest,
    openPayments,
    mailSendId,
    paymentForm: paymentFormProps,
    mailDialog: mailDialogProps,
  };
  if (editorEntry)
    return (
      <DocumentEditorFrame
        editorEntry={editorEntry}
        editingRevision={editingRevision}
        finalizing={finalizing}
        message={message}
        reloadWarning={reloadWarning}
        reloadNotice={reloadNotice}
        contactId={contactId}
        contactName={contactName}
        csrfToken={csrfToken}
        busy={busy}
        editorBusy={editorBusy}
        editorDirty={editorDirty}
        editorId={editorId}
        editorWorkspace={editorWorkspace}
        finalize={finalize}
        setEditorDirty={setEditorDirty}
        setEditorId={setEditorId}
        setEditorBusy={setEditorBusy}
        setSameNumberRevision={setSameNumberRevision}
        setDocuments={setDocuments}
        onEditorProtectedChange={onEditorProtectedChange}
      />
    );
  const offers = documents.filter((entry) => entry.kind === 'offer'),
    otherGroups = kindOrder
      .filter((kind) => kind !== 'offer')
      .map((kind) => ({
        kind,
        label: kindLabels[kind]!,
        rows: documents.filter((entry) => entry.kind === kind),
      }))
      .filter((group) => group.rows.length),
    unknownRows = documents.filter((entry) => !knownKinds.has(entry.kind));
  return (
    <div className="event-documents">
      {/* UI-PARITY-02: a portal outside the loading-dependent cards, so the
            dialog opens at once from the E-Mails area, also while the documents
            still load and the files area is hidden. */}
      {composeOpen && (
        <DocumentComposeDialog
          composeInline={composeInline}
          composeOpen={composeOpen}
          composeDialog={composeDialog}
          composeToField={composeToField}
          contactId={contactId}
          contactName={contactName}
          message={message}
          busy={busy}
          mailUncertain={mailUncertain}
          uploadLock={uploadLock}
          mutating={mutating}
          composeTo={composeTo}
          setComposeTo={setComposeTo}
          composeSubject={composeSubject}
          setComposeSubject={setComposeSubject}
          composeBody={composeBody}
          setComposeBody={setComposeBody}
          composeReplace={composeReplace}
          composeRequestId={composeRequestId}
          composeUncertain={composeUncertain}
          setComposeUncertain={setComposeUncertain}
          setComposeOpen={setComposeOpen}
          composeIssueKey={composeIssueKey}
          setComposeIssueKey={setComposeIssueKey}
          composeTask={composeTask}
          eventId={eventId}
          csrfToken={csrfToken}
          mailSendAt={mailSendAt}
          setMailSendAt={setMailSendAt}
          mailAttachDocument={mailAttachDocument}
          setMailAttachDocument={setMailAttachDocument}
          forwardAccounting={forwardAccounting}
          setForwardAccounting={setForwardAccounting}
          accountingRecipient={accountingRecipient}
          forwardUsers={forwardUsers}
          forwardUserIds={forwardUserIds}
          setForwardUserIds={setForwardUserIds}
          mailDocs={mailDocs}
          setMailDocs={setMailDocs}
          mailFiles={mailFiles}
          setMailFiles={setMailFiles}
          uploading={uploading}
          mailUploads={mailUploads}
          setMailUploads={setMailUploads}
          mailSignatures={mailSignatures}
          mailSignatureId={mailSignatureId}
          setMailSignatureId={setMailSignatureId}
          mailTemplates={mailTemplates}
          mailTemplateId={mailTemplateId}
          setMailTemplateId={setMailTemplateId}
          mailTemplateBusy={mailTemplateBusy}
          templateNotice={templateNotice}
          documents={documents}
          mailLibraryFiles={mailLibraryFiles}
          mailSourceErrors={mailSourceErrors}
          attachMenuOpen={attachMenuOpen}
          setAttachMenuOpen={setAttachMenuOpen}
          attachFileInput={attachFileInput}
          uploadFiles={uploadFiles}
          dragging={dragging}
          setDragging={setDragging}
          applyComposeTemplate={applyComposeTemplate}
          applyMailTemplate={applyMailTemplate}
          onMailScheduled={onMailScheduled}
          setMessage={setMessage}
          setBusy={setBusy}
        />
      )}
      {!createDialogOpen &&
        (withdrawn?.message === message ? (
          <Snackbar
            message={message}
            action={{
              label: 'Rückgängig',
              disabled: busy !== '',
              onClick: () =>
                void changeStatus(
                  withdrawn.id,
                  'reactivate',
                  withdrawn.version,
                ),
            }}
          />
        ) : (
          <StatusLine message={message} />
        ))}
      {reloadWarning && (
        <div className="reload-warning">
          {reloadNotice}
          <button
            type="button"
            className="tertiary-action"
            disabled={busy !== ''}
            onClick={retryLoad}
          >
            Dateien erneut laden
          </button>
        </div>
      )}
      {createUncertain && !createDialogOpen && (
        <div className="reload-warning">
          <p role="alert">{uncertainCreateMessage(createKind)}</p>
          <button
            ref={uncertainReload}
            type="button"
            className="tertiary-action"
            disabled={busy !== ''}
            onClick={retryLoad}
          >
            Dateien aktualisieren
          </button>
        </div>
      )}
      {initialLoadFailed && (
        <div className="reload-warning">
          <p role="alert">Dateien konnten nicht geladen werden.</p>
          <button
            type="button"
            className="tertiary-action"
            disabled={busy !== ''}
            onClick={retryLoad}
          >
            Dateien erneut laden
          </button>
        </div>
      )}
      {loading ? (
        <p>Dateien werden geladen …</p>
      ) : (
        <div className="document-cards">
          <section
            className="document-card"
            aria-labelledby="event-documents-heading"
          >
            <h4 id="event-documents-heading">Angebote</h4>
            {offers.length ? (
              <DocumentListRows entries={offers} {...listRowProps} />
            ) : (
              <p>Noch kein Angebot zu diesem Event.</p>
            )}
            {!templates.some((entry) => entry.kind === 'offer') && (
              <p className="document-hint">
                Keine aktive Angebotsvorlage. Sie können auch ohne Vorlage
                starten oder unter Einstellungen → Dokumentvorlagen eine Vorlage
                anlegen.
              </p>
            )}
            {!contactId && (
              <p className="document-hint">
                Für ein Angebot zuerst einen Hauptkontakt zuordnen.
              </p>
            )}
            <div className="document-actions">
              <button
                ref={createSummary}
                type="button"
                className="secondary-action"
                aria-haspopup="dialog"
                disabled={busy !== '' || createUncertain || recordRemoving}
                onClick={() => {
                  setMessage('');
                  setCreateKind(
                    pendingBlankInvoice ? 'blank_invoice' : 'offer',
                  );
                  setConfirmationSourceId('');
                  createDialogTrigger.current = createSummary.current;
                  setCreateDialogOpen(true);
                }}
              >
                {pendingBlankInvoice ? 'Anlage fortsetzen' : 'Dokument anlegen'}
              </button>
              {/* MAIL-EVENT-01: a free mail from the event - the same dialog
            mechanics as the document mail, without document and placeholders. */}
              <button
                type="button"
                className="secondary-action"
                aria-haspopup="dialog"
                disabled={busy !== ''}
                onClick={(event) => openCompose(event.currentTarget)}
              >
                Neue Mail schreiben
              </button>
            </div>
            {createDialogOpen && (
              <DocumentCreateDialog
                createDialog={createDialog}
                createKind={createKind}
                setCreateKind={setCreateKind}
                templates={templates}
                templateId={templateId}
                setTemplateId={setTemplateId}
                contactId={contactId}
                contactName={contactName}
                busy={busy}
                createUncertain={createUncertain}
                initialLoadFailed={initialLoadFailed}
                reloadWarning={reloadWarning}
                recordRemoving={recordRemoving}
                message={message}
                pendingBlankInvoice={pendingBlankInvoice}
                blankInvoiceInvalid={blankInvoiceInvalid}
                blankInvoiceContextChanged={blankInvoiceContextChanged}
                blankInvoiceKey={blankInvoiceKey}
                blankInvoiceSubmit={blankInvoiceSubmit}
                editorBusy={editorBusy}
                editorDirty={editorDirty}
                confirmationSources={confirmationSources}
                depositSources={depositSources}
                invoiceSources={invoiceSources}
                standardInvoiceSources={standardInvoiceSources}
                correctionSources={correctionSources}
                currentSources={currentSources}
                confirmationSourceId={confirmationSourceId}
                setConfirmationSourceId={setConfirmationSourceId}
                depositSourceId={depositSourceId}
                setDepositSourceId={setDepositSourceId}
                correctionSourceId={correctionSourceId}
                setCorrectionSourceId={setCorrectionSourceId}
                correctionDirection={correctionDirection}
                setCorrectionDirection={setCorrectionDirection}
                createSelected={createSelected}
                retryLoad={retryLoad}
                reviewInvalidInvoiceRequest={reviewInvalidInvoiceRequest}
                setPendingBlankInvoice={setPendingBlankInvoice}
                setCreateDialogOpen={setCreateDialogOpen}
                setMessage={setMessage}
              />
            )}
          </section>
          {otherGroups.map((group) => (
            <section
              key={group.kind}
              className="document-card"
              aria-labelledby={'event-documents-kind-' + group.kind}
            >
              <h4 id={'event-documents-kind-' + group.kind}>{group.label}</h4>
              {/* BKP019.c1: an invoice is a real document, but invoicing is not
                  complete yet. The open paths are named here instead of letting
                  the card imply deposit, final and correction invoices exist.
                  BKP019.c2: corrections and cancellations do exist now - as
                  their own documents, never as an edit of the invoice.
                  BKP019.c3.2: the final invoice exists too, so the card names the
                  two roles of one invoice and the one-invoice rule. Still open
                  is the refund, not the settlement.
                  RG-08: the lateness of a claim is derived and named in the row,
                  so the card no longer denies it. */}
              {group.kind === 'invoice' && (
                <details className="document-card-hint">
                  <summary>Hinweise zu Rechnungen</summary>
                  <p>
                    Eine reguläre Rechnung kann direkt zum Event angelegt
                    werden. Aus einer Auftragsbestätigung entsteht genau eine
                    Rechnung als Standardrechnung oder als Schlussrechnung. Die
                    Schlussrechnung verrechnet die bereits gestellten
                    Anzahlungen; eine finalisierte Rechnung wird nie ersetzt,
                    sondern nur durch eine Rechnungskorrektur ergänzt.
                    Zahlungseingänge werden manuell erfasst; Leistungsdatum und
                    Zahlungsziel lassen sich je Rechnung im Entwurf angeben, und
                    nach Ablauf des Zahlungsziels gilt ein offener Beleg als
                    überfällig.
                  </p>
                </details>
              )}
              {/* BKP019.c3.2: a deposit stays its own claim with its own number.
                  The settlement takes the *billed* amount over, never the paid
                  one, and it is frozen on the final invoice. */}
              {group.kind === 'deposit_invoice' && (
                <details className="document-card-hint">
                  <summary>Hinweise zu Anzahlungen</summary>
                  <p>
                    Eine Anzahlungsrechnung ist ein eigener Beleg mit eigener
                    Nummer. Der Entwurf übernimmt den Auftrag und wird dort auf
                    die vereinbarte Anzahlung gekürzt; Zahlungseingänge werden
                    manuell erfasst. Die Verrechnung übernimmt die
                    Schlussrechnung: sie zieht die gestellten Anzahlungen brutto
                    ab. Bis dahin bleibt jede Anzahlung ein eigener offener
                    Beleg.
                  </p>
                </details>
              )}
              {group.kind === 'correction' && (
                <details className="document-card-hint">
                  <summary>Hinweise zu Korrekturen</summary>
                  <p>
                    Eine Rechnungskorrektur ist ein eigener Beleg mit eigener
                    Nummer: als Gutschrift mindert sie den Rechnungsbetrag, als
                    Nachberechnung erhöht sie ihn. Die korrigierte Rechnung
                    bleibt unverändert.
                  </p>
                </details>
              )}
              <DocumentListRows entries={group.rows} {...listRowProps} />
            </section>
          ))}
          {unknownRows.length > 0 && (
            <section
              className="document-card"
              aria-labelledby="event-documents-kind-other"
            >
              <h4 id="event-documents-kind-other">{otherKindLabel}</h4>
              <DocumentListRows entries={unknownRows} {...listRowProps} />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
