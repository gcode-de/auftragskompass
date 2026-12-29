import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { writePendingPayment } from '../../apps/admin/src/payment-pending.js';
beforeEach(() => vi.stubGlobal('crypto', webcrypto));
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  EventDocuments,
  documentMailSubject,
} from '../../apps/admin/src/EventDocuments.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
const draft = {
    id: 'doc-1',
    kind: 'offer',
    templateId: 'tpl-1',
    eventId: 'event-1',
    contactId: 'contact-1',
    number: null,
    state: 'draft' as const,
    issuedAt: '2030-10-26T10:00:00Z',
    finalizedAt: null,
    netMinor: 20925,
    taxMinor: 3975,
    grossMinor: 24900,
    version: 1,
  },
  finalized = {
    ...draft,
    id: 'doc-2',
    number: 'AN-2030-0001',
    state: 'final' as const,
    finalizedAt: '2030-10-26T10:05:00Z',
    version: 2,
  },
  // BKP019.0: the same final offer after the operator marked it as sent.
  sentOffer = {
    ...finalized,
    offerStatus: 'sent' as const,
    validUntil: '2030-11-09',
    offerExpired: false,
    version: 3,
  },
  // BKP019.b: the same offer after the customer accepted it, and the draft
  // confirmation an operator created from it.
  acceptedOffer = {
    ...sentOffer,
    offerStatus: 'accepted' as const,
    version: 4,
  },
  revisionDraft = {
    ...draft,
    id: 'doc-revision',
    predecessorDocumentId: acceptedOffer.id,
    predecessorNumber: acceptedOffer.number,
  },
  otherAcceptedOffer = {
    ...acceptedOffer,
    id: 'doc-accepted-2',
    number: 'AN-2030-0002',
    version: 9,
  },
  // DOC-ACCEPT-FIX-01: the same offer with the acceptance BKP019.a records. The
  // instant is UTC; the form reads it in the tenant zone.
  recordedAcceptance = {
    ...acceptedOffer,
    acceptedAt: '2030-10-26T08:30:00Z',
    acceptanceChannel: 'phone' as const,
    acceptanceNote: 'Zusage am Telefon.',
    acceptanceFileId: 'file-1',
    acceptanceFileName: 'synthetic-signed-offer.pdf',
    acceptanceFileState: 'available' as const,
  },
  confirmationDraft = {
    id: 'doc-ab-1',
    kind: 'order_confirmation',
    templateId: null,
    eventId: 'event-1',
    contactId: 'contact-1',
    number: null,
    state: 'draft' as const,
    issuedAt: '2030-10-26T10:10:00Z',
    finalizedAt: null,
    netMinor: 20925,
    taxMinor: 3975,
    grossMinor: 24900,
    version: 1,
    sourceDocumentId: 'doc-2',
    sourceNumber: 'AN-2030-0001',
  },
  finalizedConfirmation = {
    ...confirmationDraft,
    number: 'AB-2030-0001',
    state: 'final' as const,
    finalizedAt: '2030-10-26T10:15:00Z',
    version: 2,
  },
  // BKP019.c1: the invoice copied from that finalized confirmation.
  invoiceDraft = {
    id: 'doc-re-1',
    kind: 'invoice',
    templateId: null,
    eventId: 'event-1',
    contactId: 'contact-1',
    number: null,
    state: 'draft' as const,
    issuedAt: '2030-10-26T10:20:00Z',
    finalizedAt: null,
    netMinor: 20925,
    taxMinor: 3975,
    grossMinor: 24900,
    version: 1,
    sourceDocumentId: 'doc-ab-1',
    sourceNumber: 'AB-2030-0001',
  },
  invoiceWording = {
    subject: 'Rechnung für {{contact}}',
    introText: 'Vielen Dank für Ihren Auftrag.',
    outroText: 'Freundliche Grüße',
    validityDays: 14,
  },
  // BKP019.c2: the finalized invoice with the derived cancellation state, and the
  // correction draft an operator creates from it.
  invoiceFinal = {
    ...invoiceDraft,
    number: 'RE-2030-0001',
    state: 'final' as const,
    finalizedAt: '2030-10-26T10:25:00Z',
    version: 2,
    correctionDirection: null,
    correctionState: 'none' as const,
    remainingCredit: 24900,
    paymentState: 'none' as const,
    openMinor: 24900,
  },
  correctionDraft = {
    id: 'doc-ko-1',
    kind: 'correction',
    templateId: null,
    eventId: 'event-1',
    contactId: 'contact-1',
    number: null,
    state: 'draft' as const,
    issuedAt: '2030-10-26T10:30:00Z',
    finalizedAt: null,
    netMinor: 20925,
    taxMinor: 3975,
    grossMinor: 24900,
    version: 1,
    sourceDocumentId: 'doc-re-1',
    sourceNumber: 'RE-2030-0001',
    correctionDirection: 'credit' as const,
    correctionState: null,
    remainingCredit: null,
  },
  // BKP019.c3.1: the advance payment copied from the final confirmation, and the
  // same document after it was finalized with its own AZ number.
  depositDraft = {
    id: 'doc-az-1',
    kind: 'deposit_invoice',
    templateId: null,
    eventId: 'event-1',
    contactId: 'contact-1',
    number: null,
    state: 'draft' as const,
    issuedAt: '2030-10-26T10:18:00Z',
    finalizedAt: null,
    netMinor: 20925,
    taxMinor: 3975,
    grossMinor: 24900,
    version: 1,
    sourceDocumentId: 'doc-ab-1',
    sourceNumber: 'AB-2030-0001',
  },
  depositFinal = {
    ...depositDraft,
    number: 'AZ-2030-0001',
    state: 'final' as const,
    finalizedAt: '2030-10-26T10:19:00Z',
    version: 2,
    correctionDirection: null,
    correctionState: null,
    remainingCredit: null,
    paymentState: 'none' as const,
    openMinor: 24900,
  },
  depositPartiallyPaid = {
    ...depositFinal,
    paymentState: 'partial' as const,
    openMinor: 14900,
  },
  depositWording = {
    subject: 'Anzahlungsrechnung für {{contact}}',
    introText: 'Anzahlung auf den Auftrag.',
    outroText: 'Der Rest wird mit der Schlussrechnung abgerechnet.',
    validityDays: 14,
  },
  // BKP019.c3.2: the final invoice copied from the same confirmation. It settles
  // the 100,00 EUR advance, so its claim is 149,00 EUR - the row shows the role,
  // the source and the two settlement amounts, never only the gross.
  finalInvoiceDraft = {
    id: 'doc-re-2',
    kind: 'invoice',
    templateId: null,
    eventId: 'event-1',
    contactId: 'contact-1',
    number: null,
    state: 'draft' as const,
    issuedAt: '2030-10-26T10:26:00Z',
    finalizedAt: null,
    netMinor: 20925,
    taxMinor: 3975,
    grossMinor: 24900,
    version: 1,
    sourceDocumentId: 'doc-ab-1',
    sourceNumber: 'AB-2030-0001',
    invoiceRole: 'final' as const,
    depositAppliedMinor: 10000,
    depositPaidMinor: 4000,
  },
  finalInvoiceFinal = {
    ...finalInvoiceDraft,
    number: 'RE-2030-0002',
    state: 'final' as const,
    finalizedAt: '2030-10-26T10:27:00Z',
    version: 2,
    correctionDirection: null,
    correctionState: 'none' as const,
    remainingCredit: 14900,
    paymentState: 'none' as const,
    openMinor: 14900,
  },
  // BKP019.d: the same invoice after money arrived, and the payments an operator
  // recorded. The status is derived on the server; the row only displays it.
  invoicePartiallyPaid = {
    ...invoiceFinal,
    paymentState: 'partial' as const,
    openMinor: 14900,
  },
  invoicePaid = {
    ...invoiceFinal,
    paymentState: 'paid' as const,
    openMinor: 0,
  },
  paymentRows = [
    {
      id: 'payment-1',
      documentId: 'doc-re-1',
      receivedOn: '2030-10-26',
      amountMinor: 10000,
      method: 'bank_transfer',
      note: 'Erste Rate',
      recordedAt: '2030-10-26T12:00:00Z',
    },
  ],
  // BKP019.b2: the stored draft detail the editor reads, and the wording each
  // kind owns. A confirmation names itself, so no offer wording can leak in.
  storedLine = {
    id: 'line-1',
    position: 0,
    productId: null,
    description: 'Fiktives Fotobox-Paket',
    quantity: 1,
    unit: 'Pauschale',
    unitPriceMinor: 24900,
    taxBasisPoints: 1900,
    discountBasisPoints: 0,
  },
  offerWording = {
    subject: 'Angebot für {{contact}}',
    introText: 'Guten Tag, hier ein Beispiel.',
    outroText: 'Viele Grüße',
    validityDays: 14,
  },
  confirmationWording = {
    subject: 'Auftragsbestätigung für {{contact}}',
    introText: 'Vielen Dank für Ihren Auftrag.',
    outroText: 'Freundliche Grüße',
    validityDays: 14,
  },
  // BKP019.a: the library a signed acceptance may attach; one row is already
  // archived, so it must never be offered as a choice.
  libraryFiles = [
    {
      id: 'file-1',
      displayName: 'synthetic-signed-offer.pdf',
      mediaType: 'application/pdf',
      sizeBytes: 42,
      state: 'available',
      scanState: 'not_scanned',
      uploadedAt: '2030-10-26T09:00:00Z',
      uploadedDate: '2030-10-26',
      archivedAt: null,
    },
    {
      id: 'file-2',
      displayName: 'synthetic-archived-offer.pdf',
      mediaType: 'application/pdf',
      sizeBytes: 42,
      state: 'archived',
      scanState: 'not_scanned',
      uploadedAt: '2030-10-26T09:00:00Z',
      uploadedDate: '2030-10-26',
      archivedAt: '2030-10-26T09:30:00Z',
    },
  ],
  templates = [
    { id: 'tpl-1', kind: 'offer', name: 'Fictional offer', state: 'active' },
    { id: 'tpl-2', kind: 'offer', name: 'Archived offer', state: 'archived' },
    { id: 'tpl-3', kind: 'invoice', name: 'Invoice', state: 'active' },
  ],
  // BKP013.2: the stored row of a create must never be the row the list request
  // already returned, otherwise a test cannot tell which response put it on
  // screen. Same event and contact, own id, own amount.
  created = {
    ...draft,
    id: 'doc-new',
    issuedAt: '2030-10-26T11:30:00Z',
    netMinor: 10925,
    taxMinor: 2075,
    grossMinor: 13000,
  };
const blankInvoiceProps = {
  eventId: '3350080a-d2de-4a58-8b95-dab9426716d3',
  contactId: '19a17bb8-4a7b-4d2a-8afe-47037163d857',
  timeZone: 'Europe/Berlin',
  csrfToken: 'fictional-csrf',
};
const freeInvoice = {
  ...invoiceDraft,
  id: '844552a9-05cc-4c20-9af4-a8a05f4335a6',
  eventId: blankInvoiceProps.eventId,
  contactId: blankInvoiceProps.contactId,
  sourceDocumentId: null,
  grossMinor: 0,
};
function setup(
  options: {
    documents?: unknown[];
    documentsResponse?: () => Response;
    templates?: unknown[];
    finalize?: () => Response;
    create?: (url: string) => Response;
    offerStatus?: () => Response;
    // DOC-ACCEPT-FIX-01: the answer to an explicit acceptance correction.
    acceptanceCorrection?: () => Response;
    revision?: () => Response;
    library?: () => Response;
    eventLibrary?: () => Response;
    orderConfirmation?: () => Response;
    invoice?: () => Response;
    blankInvoice?: () => Response | Promise<Response>;
    // BKP019.c3.2: the answer to a final invoice created from a confirmation.
    finalInvoice?: () => Response;
    // BKP019.c3.1: the answer to a deposit created from a confirmation.
    deposit?: () => Response | Promise<Response>;
    correction?: () => Response;
    // BKP019.d: the payments of a document, and the answer to a recorded one.
    payments?: () => Response | Promise<Response>;
    recordPayment?: () => Response;
    // MAIL-DOC-01: the answer to "Per E-Mail senden".
    mailSend?: (body: unknown) => Response | Promise<Response>;
    // MAIL-EDITOR-01: the answer to the read-only mail preview.
    mailPreview?: (body: unknown) => Response | Promise<Response>;
    compose?: (body: unknown) => Response | Promise<Response>;
    // MAIL-FWD-01: the forwarding switches load their targets.
    accessUsers?: () => Response;
    mailAccounting?: () => Response;
    // MAIL-TPL-01c: the mail templates offered by the composer.
    mailTemplates?: unknown[];
    mailTemplateDetail?: unknown;
    // ATTACH-01a: available library files for the attachment chooser.
    libraryFiles?: unknown[];
    // ATTACH-01b: the answer to a file uploaded from the mail composer.
    libraryUpload?: (body: unknown) => Response | Promise<Response>;
    // MAIL-SIG-01b: the signatures both mail dialogs offer.
    signatures?: unknown[];
  } = {},
) {
  const calls: {
      url: string;
      method: string;
      body?: unknown;
      headers?: Record<string, string>;
    }[] = [],
    state = {
      documents: options.documents ?? [draft],
      templates: options.templates ?? templates,
    },
    // BKP019.b2: the one draft detail the editor reads, keyed by its own id.
    drafts: Record<string, Record<string, unknown>> = {
      'doc-1': { ...draft, ...offerWording, lines: [storedLine] },
      [revisionDraft.id]: {
        ...revisionDraft,
        ...offerWording,
        lines: [storedLine],
      },
      'doc-ab-1': {
        ...confirmationDraft,
        ...confirmationWording,
        lines: [storedLine],
      },
      'doc-re-1': { ...invoiceDraft, ...invoiceWording, lines: [storedLine] },
      // BKP019.c2b: the correction draft owns the texts the server copied, so
      // the shared editor can read and rewrite it like any other draft.
      'doc-ko-1': {
        ...correctionDraft,
        ...invoiceWording,
        subject: 'Rechnungskorrektur für {{contact}}',
        lines: [storedLine],
      },
      // BKP019.c3.1: the deposit draft reads and rewrites its own texts.
      'doc-az-1': {
        ...depositDraft,
        ...depositWording,
        lines: [storedLine],
      },
    },
    fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (url.startsWith('/api/v1/documents?eventId=')) {
        calls.push({ url, method });
        return options.documentsResponse?.() ?? Response.json(state.documents);
      }
      if (/^\/api\/v1\/events\/[^/]+\/library-files$/.test(url))
        return options.eventLibrary?.() ?? Response.json([]);
      if (url === '/api/v1/library-files') {
        // ATTACH-01b: the composer uploads dropped or chosen files through the
        // same library endpoint; the answer names exactly the uploaded file.
        if (method === 'POST') {
          const body = JSON.parse(String(init!.body)) as {
            displayName: string;
            mediaType: string;
          };
          calls.push({
            url,
            method,
            body,
            headers: init!.headers as Record<string, string>,
          });
          if (options.libraryUpload) return await options.libraryUpload(body);
          return Response.json(
            {
              id: 'file-up-' + body.displayName,
              displayName: body.displayName,
              mediaType: body.mediaType,
              sizeBytes: 29,
            },
            { status: 201 },
          );
        }
        calls.push({ url, method });
        if (options.library) return options.library();
        // A test may present its own available files (ATTACH-01a).
        return Response.json(options.libraryFiles ?? libraryFiles);
      }
      if (url === '/api/v1/document-templates') {
        calls.push({ url, method });
        return Response.json(state.templates);
      }
      if (
        url === '/api/v1/documents' ||
        url === '/api/v1/documents/blank-offer'
      ) {
        calls.push({ url, method, body: JSON.parse(String(init!.body)) });
        if (options.create) return options.create(url);
        return Response.json(
          url === '/api/v1/documents/blank-offer'
            ? { ...created, templateId: null }
            : created,
          { status: 201 },
        );
      }
      if (url === '/api/v1/documents/blank-invoice') {
        calls.push({
          url,
          method,
          body: JSON.parse(String(init!.body)),
          headers: init!.headers as Record<string, string>,
        });
        if (options.blankInvoice) return await options.blankInvoice();
        state.documents = [freeInvoice];
        drafts[freeInvoice.id] = {
          ...freeInvoice,
          ...invoiceWording,
          lines: [],
        };
        return Response.json(freeInvoice, { status: 201 });
      }
      if (/\/(offer-status|reactivate)$/.test(url)) {
        calls.push({
          url,
          method,
          body: JSON.parse(String(init!.body)),
          headers: init!.headers as Record<string, string>,
        });
        if (options.offerStatus) return options.offerStatus();
        return Response.json(sentOffer);
      }
      // DOC-ACCEPT-FIX-01: the correction replaces the stored record of exactly
      // one row; the following list read answers the corrected values.
      if (url.endsWith('/acceptance-correction')) {
        const body = JSON.parse(String(init!.body)) as {
          version: number;
          channel: string;
          acceptedAt?: string;
          note?: string;
          attachmentFileId?: string;
        };
        calls.push({
          url,
          method,
          body,
          headers: init!.headers as Record<string, string>,
        });
        if (options.acceptanceCorrection) return options.acceptanceCorrection();
        const id = url.split('/').at(-2)!;
        state.documents = state.documents.map((entry) => {
          const row = entry as typeof recordedAcceptance;
          if (row.id !== id) return entry;
          return {
            ...row,
            version: body.version + 1,
            acceptanceChannel: body.channel,
            ...(body.acceptedAt
              ? { acceptedAt: body.acceptedAt + ':00.000Z' }
              : {}),
            acceptanceNote: body.note ?? null,
            acceptanceFileId: body.attachmentFileId ?? null,
            acceptanceFileName: body.attachmentFileId
              ? 'synthetic-signed-offer.pdf'
              : null,
            acceptanceFileState: body.attachmentFileId ? 'available' : null,
          };
        });
        return Response.json(
          state.documents.find((entry) => (entry as { id: string }).id === id),
        );
      }
      if (url.endsWith('/same-number-revision')) {
        calls.push({ url, method, body: JSON.parse(String(init!.body)) });
        return (
          options.revision?.() ?? Response.json(revisionDraft, { status: 201 })
        );
      }
      if (url.endsWith('/order-confirmation')) {
        calls.push({
          url,
          method,
          body: JSON.parse(String(init!.body)),
          headers: init!.headers as Record<string, string>,
        });
        if (options.orderConfirmation) return options.orderConfirmation();
        // The confirmed row replaces the old list on the following reload.
        const sourceId = url.split('/').at(-2)!,
          source = state.documents.find(
            (entry) => (entry as { id?: string }).id === sourceId,
          ) as typeof acceptedOffer | undefined,
          confirmation = {
            ...confirmationDraft,
            sourceDocumentId: sourceId,
            sourceNumber: source?.number ?? acceptedOffer.number,
          };
        state.documents = [source ?? acceptedOffer, confirmation];
        return Response.json(confirmation, { status: 201 });
      }
      // BKP019.c3.1: the advance payment is created from a finalized
      // confirmation. It is its own endpoint, so no invoice answer is reused.
      if (url.endsWith('/deposit-invoice')) {
        calls.push({
          url,
          method,
          body: JSON.parse(String(init!.body)),
          headers: init!.headers as Record<string, string>,
        });
        if (options.deposit) return await options.deposit();
        state.documents = [finalizedConfirmation, depositDraft];
        return Response.json(depositDraft, { status: 201 });
      }
      // BKP019.c3.2: the final invoice is its own endpoint on the same
      // confirmation; its answer carries the role, because the role is part of
      // the document and not of the route.
      if (url.endsWith('/final-invoice')) {
        calls.push({
          url,
          method,
          body: JSON.parse(String(init!.body)),
          headers: init!.headers as Record<string, string>,
        });
        if (options.finalInvoice) return options.finalInvoice();
        state.documents = [finalizedConfirmation, finalInvoiceDraft];
        return Response.json(finalInvoiceDraft, { status: 201 });
      }
      if (url.endsWith('/invoice')) {
        calls.push({
          url,
          method,
          body: JSON.parse(String(init!.body)),
          headers: init!.headers as Record<string, string>,
        });
        if (options.invoice) return options.invoice();
        const fromOffer = url.endsWith('/' + acceptedOffer.id + '/invoice');
        const created = fromOffer
          ? {
              ...invoiceDraft,
              sourceDocumentId: acceptedOffer.id,
              sourceNumber: acceptedOffer.number,
            }
          : invoiceDraft;
        state.documents = fromOffer
          ? [acceptedOffer, created]
          : [acceptedOffer, finalizedConfirmation, created];
        return Response.json(created, { status: 201 });
      }
      // BKP019.c2: the correction is created from a finalized invoice.
      if (url.endsWith('/correction')) {
        calls.push({
          url,
          method,
          body: JSON.parse(String(init!.body)),
          headers: init!.headers as Record<string, string>,
        });
        if (options.correction) return options.correction();
        state.documents = [invoiceFinal, correctionDraft];
        return Response.json(correctionDraft, { status: 201 });
      }
      // BKP019.d: only a finalized invoice has this endpoint pair; the list and
      // the write are separate calls on purpose.
      if (/\/api\/v1\/documents\/[^/]+\/payments$/.test(url)) {
        calls.push({
          url,
          method,
          ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}),
          headers: init?.headers as Record<string, string>,
        });
        if (method === 'GET') {
          if (options.payments) return await options.payments();
          return Response.json([]);
        }
        if (options.recordPayment) return options.recordPayment();
        const body = JSON.parse(String(init?.body)) as {
          requestId: string;
          receivedOn: string;
          amountMinor: number;
          method: string;
          note?: string;
        };
        return Response.json(
          {
            ...paymentRows[0]!,
            id: body.requestId,
            receivedOn: body.receivedOn,
            amountMinor: body.amountMinor,
            method: body.method,
            note: body.note ?? null,
          },
          { status: 201 },
        );
      }
      if (url === '/api/v1/access') {
        calls.push({ url, method });
        if (options.accessUsers) return options.accessUsers();
        return Response.json([
          {
            id: '11111111-1111-4111-8111-111111111111',
            email: 'synthetic.user@example.invalid',
            active: true,
            claimed: true,
          },
          {
            id: '22222222-2222-4222-8222-222222222222',
            email: 'synthetic.inactive@example.invalid',
            active: false,
            claimed: true,
          },
        ]);
      }
      if (url === '/api/v1/settings/mail-accounting') {
        calls.push({ url, method });
        if (options.mailAccounting) return options.mailAccounting();
        return Response.json({
          accountingRecipient: 'synthetic.accounting@example.invalid',
        });
      }
      if (url === '/api/v1/mail-templates') {
        calls.push({ url, method });
        return Response.json(options.mailTemplates ?? []);
      }
      if (url === '/api/v1/mail-signatures') {
        calls.push({ url, method });
        return Response.json(options.signatures ?? []);
      }
      if (/^\/api\/v1\/mail-templates\/[^/]+$/.test(url)) {
        calls.push({ url, method });
        return Response.json(options.mailTemplateDetail ?? {});
      }
      if (url === '/api/v1/mail/document-send/preview') {
        const body = JSON.parse(String(init!.body));
        calls.push({
          url,
          method,
          body,
          headers: init!.headers as Record<string, string>,
        });
        if (options.mailPreview) return await options.mailPreview(body);
        return Response.json({
          subject: 'Dokument AN-2030-0001',
          bodyHtml: '<p>Vorschau</p>',
          bodyText: 'Vorschau',
          missing: [],
        });
      }
      if (url === '/api/v1/mail/compose') {
        const body = JSON.parse(String(init!.body));
        calls.push({
          url,
          method,
          body,
          headers: init!.headers as Record<string, string>,
        });
        if (options.compose) return await options.compose(body);
        return Response.json(
          {
            id: 'job-compose-1',
            messageId: 'mail-compose-1',
            idempotencyKey: 'mail-compose:fictional',
            state: 'pending',
            attempts: 0,
            nextAttemptAt: '2030-10-26T10:00:00.000Z',
            lastErrorCode: null,
            createdAt: '2030-10-26T10:00:00.000Z',
            sentAt: null,
          },
          { status: 201 },
        );
      }
      if (url === '/api/v1/mail/document-send') {
        const body = JSON.parse(String(init!.body));
        calls.push({
          url,
          method,
          body,
          headers: init!.headers as Record<string, string>,
        });
        if (options.mailSend) return await options.mailSend(body);
        return Response.json(
          {
            messageId: 'mail-document-1',
            job: {
              id: 'job-document-1',
              messageId: 'mail-document-1',
              idempotencyKey: 'document-send:doc-2:fictional',
              state: 'pending',
              attempts: 0,
              nextAttemptAt: '2030-10-26T10:00:00.000Z',
              lastErrorCode: null,
              createdAt: '2030-10-26T10:00:00.000Z',
              sentAt: null,
            },
            attachment: {
              documentId: 'doc-2',
              filename: 'Dokument-AN-2030-0001.pdf',
              mediaType: 'application/pdf',
              sizeBytes: 128,
            },
          },
          { status: 201 },
        );
      }
      if (url.endsWith('/finalize')) {
        calls.push({ url, method });
        if (options.finalize) return options.finalize();
        state.documents = [finalized];
        return Response.json(finalized);
      }
      // BKP019.b2: the shared draft editor reads and writes one document. The
      // answer echoes the submitted texts at the next version, like the server.
      if (method === 'PUT' && url.endsWith('/draft')) {
        const id = url.split('/').slice(-2)[0]!,
          body = JSON.parse(String(init!.body)) as {
            version: number;
            lines: Record<string, unknown>[];
          };
        calls.push({
          url,
          method,
          body,
          headers: init!.headers as Record<string, string>,
        });
        const current = drafts[id];
        if (!current) throw new Error('unexpected ' + url);
        const saved = {
          ...current,
          ...body,
          version: (current.version as number) + 1,
          lines: body.lines.map((line, position) => ({
            ...line,
            id: 'line-saved-' + position,
            position,
          })),
        };
        drafts[id] = saved;
        return Response.json(saved);
      }
      if (method === 'GET' && /^\/api\/v1\/documents\/[^/?]+$/.test(url)) {
        const detail = drafts[url.slice('/api/v1/documents/'.length)];
        if (!detail) throw new Error('unexpected ' + url);
        calls.push({ url, method });
        return Response.json(detail);
      }
      throw new Error('unexpected ' + url);
    });
  vi.stubGlobal('fetch', fetcher);
  return { calls, state };
}
const props = {
  eventId: 'event-1',
  contactId: 'contact-1',
  timeZone: 'Europe/Berlin',
  csrfToken: 'fictional-csrf',
};

async function openOfferCreate() {
  const summary = await screen.findByText('Dokument anlegen', {
    selector: 'button',
  });
  fireEvent.click(summary);
  await screen.findByRole('dialog', { name: 'Angebot anlegen' });
  return summary;
}

// DOC-REV-02: every finalized document except a correction is revised under
// its number; a withdrawn offer and a draft stay without the action.
test('finalized offers and confirmations can open a revision', async () => {
  const withUniqueId = (row: typeof finalized, id: string) => ({ ...row, id });
  setup({
    documents: [
      { ...withUniqueId(finalized, 'doc-final'), number: 'AN-2030-0002' },
      {
        ...withUniqueId(sentOffer, 'doc-sent'),
        offerStatus: 'sent',
        number: 'AN-2030-0003',
      },
      acceptedOffer,
      draft,
      finalizedConfirmation,
      {
        ...withUniqueId(finalized, 'doc-withdrawn'),
        offerStatus: 'withdrawn',
        number: 'AN-2030-0004',
      },
    ],
  });
  render(<EventDocuments {...props} />);
  await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bearbeiten',
  });
  expect(
    screen.getAllByRole('button', {
      name: /Angebot AN-2030-000[1234] bearbeiten$/,
    }),
  ).toHaveLength(3);
  expect(
    screen.getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 bearbeiten',
    }),
  ).toBeTruthy();
});

const revisionCalls = (calls: { url: string }[]) =>
  calls.filter((call) => call.url.endsWith('/same-number-revision'));

test('the finalized offer asks for confirmation and keeps its number', async () => {
  const { calls } = setup({ documents: [acceptedOffer, confirmationDraft] });
  render(<EventDocuments {...props} />);
  const edit = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bearbeiten',
  });
  fireEvent.click(edit);
  const warning = await screen.findByRole('dialog', {
    name: 'Angebot bereits finalisiert',
  });
  expect(within(warning).getByText(/Nummer gleich/)).toBeTruthy();
  fireEvent.click(within(warning).getByRole('button', { name: 'Abbrechen' }));
  expect(document.activeElement).toBe(edit);
  expect(revisionCalls(calls)).toHaveLength(0);

  await confirmOfferRevision(edit);
  await screen.findByRole('region', { name: 'Angebot bearbeiten' });
  const link = await screen.findByRole('link', {
    name: 'Bisherige Fassung AN-2030-0001 als PDF öffnen',
  });
  expect(link.getAttribute('href')).toBe('/api/v1/documents/doc-2/pdf');
  await screen.findByDisplayValue(offerWording.subject);
  expect(
    screen.getByRole('button', { name: 'Überarbeitung finalisieren' }),
  ).toBeTruthy();
  expect(revisionCalls(calls)).toEqual([
    {
      url: '/api/v1/documents/doc-2/same-number-revision',
      method: 'POST',
      body: { version: 4 },
    },
  ]);
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Angebot AN-2030-0001 bearbeiten' }),
    ),
  );
  expect(screen.getByText('Angenommen')).toBeTruthy();
  expect(screen.getByText('Auftragsbestätigungen')).toBeTruthy();
});

async function confirmOfferRevision(trigger: HTMLElement) {
  fireEvent.click(trigger);
  const warning = await screen.findByRole('dialog', {
    name: 'Angebot bereits finalisiert',
  });
  fireEvent.click(
    within(warning).getByRole('button', { name: 'Trotzdem bearbeiten' }),
  );
}

test.each([
  [
    409,
    'conflict',
    'Angebot wurde zwischenzeitlich geändert. Bitte erneut auf „Bearbeiten“ klicken.',
  ],
  [
    409,
    'invalid_state',
    'Dieses Dokument lässt sich nicht mehr überarbeiten. Gibt es bereits eine neuere Fassung?',
  ],
  [
    400,
    'missing_reference',
    'Für dieses Dokument fehlen gespeicherte Angaben, die für eine Überarbeitung nötig sind.',
  ],
  [
    400,
    undefined,
    'Dieses Dokument lässt sich nicht mehr überarbeiten. Gibt es bereits eine neuere Fassung?',
  ],
])(
  'a refused revision (%s %s) refreshes the offer without opening an editor',
  async (status, error, message) => {
    const list = vi
      .fn()
      .mockReturnValueOnce(Response.json([sentOffer]))
      .mockReturnValue(Response.json([acceptedOffer]));
    const { calls } = setup({
      documentsResponse: list,
      revision: () =>
        error
          ? Response.json({ error }, { status })
          : new Response('nicht lesbar', { status }),
    });
    render(<EventDocuments {...props} />);
    await confirmOfferRevision(
      await screen.findByRole('button', {
        name: 'Angebot AN-2030-0001 bearbeiten',
      }),
    );
    await screen.findByText(message);
    await screen.findByText('Angenommen');
    expect(list).toHaveBeenCalledTimes(2);
    expect(revisionCalls(calls)).toHaveLength(1);
    expect(
      screen.queryByRole('region', { name: 'Angebot bearbeiten' }),
    ).toBeNull();
  },
);

test('a revision reply for another document opens no editor', async () => {
  setup({
    documents: [acceptedOffer],
    revision: () =>
      Response.json({ ...revisionDraft, kind: 'invoice' }, { status: 201 }),
  });
  render(<EventDocuments {...props} />);
  await confirmOfferRevision(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 bearbeiten',
    }),
  );
  await screen.findByText(/Die Überarbeitung konnte nicht geöffnet werden/);
  expect(
    screen.queryByRole('region', { name: 'Angebot bearbeiten' }),
  ).toBeNull();
});

test.each(['ancestor', 'descendant'] as const)(
  'an existing confirmation on the %s excludes the whole offer revision chain',
  async (confirmationSource) => {
    const middle = {
        ...acceptedOffer,
        id: 'doc-revision-middle',
        number: 'AN-2030-0003',
        predecessorDocumentId: acceptedOffer.id,
      },
      latest = {
        ...acceptedOffer,
        id: 'doc-revision-latest',
        number: 'AN-2030-0004',
        predecessorDocumentId: middle.id,
      };
    setup({
      documents: [
        latest,
        middle,
        acceptedOffer,
        otherAcceptedOffer,
        {
          ...confirmationDraft,
          sourceDocumentId:
            confirmationSource === 'ancestor' ? acceptedOffer.id : latest.id,
        },
        {
          ...confirmationDraft,
          id: 'doc-ab-foreign',
          eventId: 'different-event',
          sourceDocumentId: otherAcceptedOffer.id,
        },
      ],
    });
    render(<EventDocuments {...props} />);
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0002 bereitstellen',
    });
    const offers = screen.getByRole('region', { name: 'Angebote' });
    expect(
      within(offers).getAllByRole('button', {
        name: /Auftragsbestätigung erstellen$/,
      }),
    ).toEqual([
      within(offers).getByRole('button', {
        name: 'Angebot AN-2030-0002 Auftragsbestätigung erstellen',
      }),
    ]);
    await openOfferCreate();
    fireEvent.change(await screen.findByLabelText('Dokumentenart'), {
      target: { value: 'order_confirmation' },
    });
    const source = (await screen.findByLabelText(
      'Angenommenes Angebot',
    )) as HTMLSelectElement;
    expect(Array.from(source.options).map((option) => option.text)).toEqual([
      'Angebot AN-2030-0002',
    ]);
  },
);

test('the document dialog offers confirmations only from eligible accepted offers', async () => {
  setup({
    documents: [
      acceptedOffer,
      otherAcceptedOffer,
      draft,
      { ...sentOffer, id: 'doc-sent' },
      { ...acceptedOffer, id: 'doc-withdrawn', offerStatus: 'withdrawn' },
      confirmationDraft,
    ],
  });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.change(await screen.findByLabelText('Dokumentenart'), {
    target: { value: 'order_confirmation' },
  });
  const source = (await screen.findByLabelText(
    'Angenommenes Angebot',
  )) as HTMLSelectElement;
  expect(Array.from(source.options).map((option) => option.text)).toEqual([
    'Angebot AN-2030-0002',
  ]);
  expect(
    (
      screen.getByRole('button', {
        name: 'Auftragsbestätigung anlegen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(false);
});

test('confirmation and deposit pickers without eligible sources show empty states and send no post', async () => {
  const { calls } = setup({ documents: [] });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  const dialog = screen.getByRole('dialog', { name: 'Angebot anlegen' }),
    kind = within(dialog).getByLabelText('Dokumentenart') as HTMLSelectElement;

  fireEvent.change(kind, { target: { value: 'order_confirmation' } });
  const confirmationSource = within(dialog).getByLabelText(
    'Angenommenes Angebot',
  ) as HTMLSelectElement;
  expect(
    Array.from(confirmationSource.options).map((option) => option.text),
  ).toEqual(['Kein geeignetes Angebot vorhanden']);
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Auftragsbestätigung anlegen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.submit(confirmationSource.closest('form')!);

  fireEvent.change(kind, { target: { value: 'deposit_invoice' } });
  const depositSource = within(dialog).getByLabelText(
    'Auftragsbestätigung',
  ) as HTMLSelectElement;
  expect(
    Array.from(depositSource.options).map((option) => option.text),
  ).toEqual(['Keine geeignete Auftragsbestätigung vorhanden']);
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Anzahlungsrechnung anlegen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.submit(depositSource.closest('form')!);

  expect(
    calls.filter(
      (call) =>
        call.url.endsWith('/order-confirmation') ||
        call.url.endsWith('/deposit-invoice'),
    ),
  ).toHaveLength(0);
});

test('the document dialog creates one confirmation with the selected source version', async () => {
  const { calls } = setup({ documents: [acceptedOffer, otherAcceptedOffer] });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('AN-2030-0002')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0002 Auftragsbestätigung erstellen',
    }),
  );
  await screen.findByRole('dialog', { name: 'Auftragsbestätigung anlegen' });
  fireEvent.click(
    screen.getByRole('button', { name: 'Auftragsbestätigung anlegen' }),
  );
  expect(
    await screen.findByText('Auftragsbestätigung als Entwurf angelegt.'),
  ).toBeTruthy();
  expect(
    calls.filter((call) => call.url.endsWith('/order-confirmation')),
  ).toHaveLength(1);
  expect(
    calls.find((call) => call.url.endsWith('/order-confirmation')),
  ).toMatchObject({
    url: '/api/v1/documents/doc-accepted-2/order-confirmation',
    method: 'POST',
    body: { version: 9 },
    headers: { 'x-csrf-token': 'fictional-csrf' },
  });
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Dokument anlegen' }),
    ),
  );
});

test('an unclear confirmation result blocks another post until the list is reloaded', async () => {
  const { calls, state } = setup({
    documents: [acceptedOffer],
    orderConfirmation: () => new Response(null, { status: 503 }),
  });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Angenommen')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 Auftragsbestätigung erstellen',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Auftragsbestätigung anlegen',
  });
  const submit = within(dialog).getByRole('button', {
    name: 'Auftragsbestätigung anlegen',
  }) as HTMLButtonElement;
  fireEvent.click(submit);
  expect(
    await within(dialog).findByText(
      /Status der Auftragsbestätigung ist unklar/,
    ),
  ).toBeTruthy();
  expect(
    (
      within(dialog)
        .getByLabelText('Dokumentenart')
        .closest('fieldset') as HTMLFieldSetElement | null
    )?.disabled,
  ).toBe(true);
  expect(
    calls.filter((call) => call.url.endsWith('/order-confirmation')),
  ).toHaveLength(1);

  state.documents = [acceptedOffer, confirmationDraft];
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Dateien aktualisieren' }),
  );
  expect(await within(dialog).findByText(/Liste aktualisiert/)).toBeTruthy();
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Auftragsbestätigung anlegen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(
    calls.filter((call) => call.url.endsWith('/order-confirmation')),
  ).toHaveLength(1);
});

test('lists the offers of the event and only offers active templates', async () => {
  setup();
  render(<EventDocuments {...props} />);
  expect(await screen.findByText(/Angelegt am/)).toBeTruthy();
  expect(
    screen.getByText('Entwurf', { selector: '.document-row span' }),
  ).toBeTruthy();
  expect(screen.getByText(/249,00/)).toBeTruthy();
  await openOfferCreate();
  const select = screen.getByLabelText('Vorlage') as HTMLSelectElement;
  expect(Array.from(select.options).map((option) => option.text)).toEqual([
    'Ohne Vorlage',
    'Fictional offer',
  ]);
  expect(
    screen.getByRole('button', { name: 'Angebot Entwurf finalisieren' }),
  ).toBeTruthy();
});
test('a draft is created for this event and contact and the list reloads', async () => {
  const { calls } = setup();
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  expect(await screen.findByText('Entwurf angelegt.')).toBeTruthy();
  const create = calls.find((call) => call.method === 'POST')!;
  expect(create.url).toBe('/api/v1/documents');
  expect(create.body).toEqual({
    templateId: 'tpl-1',
    eventId: 'event-1',
    contactId: 'contact-1',
  });
  expect(
    calls.filter((call) => call.url.startsWith('/api/v1/documents?eventId=')),
  ).toHaveLength(2);
});
test('finalizing shows the number and offers the pdf', async () => {
  const { calls } = setup();
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf finalisieren',
    }),
  );
  expect(await screen.findByText('Finalisiert als AN-2030-0001.')).toBeTruthy();
  expect(
    calls.some((call) => call.url === '/api/v1/documents/doc-1/finalize'),
  ).toBe(true);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  );
  const delivery = await screen.findByRole('dialog', {
    name: 'Dokument bereitstellen',
  });
  const link = within(delivery).getByRole('link', {
    name: 'In neuem Tab öffnen',
  });
  expect(link.getAttribute('href')).toBe('/api/v1/documents/doc-2/pdf');
  expect(link.getAttribute('target')).toBe('_blank');
});
test('a stale finalize is explained and the list refreshed', async () => {
  setup({
    finalize: () => Response.json({ error: 'invalid_state' }, { status: 409 }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf finalisieren',
    }),
  );
  expect(await screen.findByText(/Bereits finalisiert/)).toBeTruthy();
});
test('no template permits blank creation, while a missing contact disables it', async () => {
  setup({ documents: [acceptedOffer], templates: [] });
  const view = render(<EventDocuments {...props} contactId={null} />);
  expect(await screen.findByText(/Keine aktive Angebotsvorlage/)).toBeTruthy();
  expect(screen.getByText(/zuerst einen Hauptkontakt/)).toBeTruthy();
  await openOfferCreate();
  expect(
    screen.getByRole('button', { name: 'Schließen' }).hasAttribute('disabled'),
  ).toBe(false);
  expect(
    (
      screen.getByRole('button', {
        name: 'Entwurf anlegen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect((screen.getByLabelText('Vorlage') as HTMLSelectElement).disabled).toBe(
    true,
  );
  const kind = screen.getByLabelText('Dokumentenart') as HTMLSelectElement;
  expect(kind.closest('fieldset')!.disabled).toBe(false);
  fireEvent.change(kind, { target: { value: 'order_confirmation' } });
  expect(
    screen.getByLabelText('Angenommenes Angebot').closest('fieldset')!.disabled,
  ).toBe(false);
  expect(
    (
      screen.getByRole('button', {
        name: 'Auftragsbestätigung anlegen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(false);
  view.unmount();
  cleanup();
  setup({ documents: [], templates: [] });
  render(<EventDocuments {...props} />);
  expect(await screen.findByText(/Keine aktive Angebotsvorlage/)).toBeTruthy();
  expect(screen.queryByText(/zuerst einen Hauptkontakt/)).toBeNull();
  await openOfferCreate();
  expect(
    screen.getByRole('button', { name: 'Entwurf anlegen' }).closest('fieldset')!
      .disabled,
  ).toBe(false);
  expect(screen.getByRole('option', { name: 'Ohne Vorlage' })).toBeTruthy();
});
test('a failed load is reported', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('offline');
    }),
  );
  render(<EventDocuments {...props} />);
  expect(
    await screen.findByText('Dateien konnten nicht geladen werden.'),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Dateien erneut laden' }),
  ).toBeTruthy();
  await openOfferCreate();
  const dialog = screen.getByRole('dialog', { name: 'Angebot anlegen' });
  expect(within(dialog).getByRole('alert').textContent).toMatch(
    /Angebote und Vorlagen konnten nicht geladen werden/,
  );
  expect(
    within(dialog).getByRole('button', { name: 'Dateien erneut laden' }),
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Entwurf anlegen' }).closest('fieldset')!
      .disabled,
  ).toBe(true);
});

test('a rejected draft and a failed pdf are explained to the operator', async () => {
  setup({
    create: () => Response.json({ error: 'not_found' }, { status: 404 }),
  });
  const view = render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  expect(
    await screen.findByText(/Entwurf konnte nicht angelegt werden/),
  ).toBeTruthy();
  expect(
    within(screen.getByRole('dialog', { name: 'Angebot anlegen' })).getByRole(
      'alert',
    ),
  ).toBeTruthy();
  view.unmount();
  cleanup();
  setup({
    finalize: () =>
      Response.json({ error: 'artifact_failed' }, { status: 500 }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot Entwurf finalisieren',
    }),
  );
  expect(
    await screen.findByText(/PDF konnte nicht erzeugt werden/),
  ).toBeTruthy();
});
test('the native dialog API opens the offer chooser and Escape returns focus', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    HTMLDialogElement.prototype,
    'showModal',
  );
  const showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: showModal,
  });
  try {
    setup({ documents: [] });
    render(<EventDocuments {...props} />);
    const trigger = await screen.findByRole('button', {
      name: 'Dokument anlegen',
    });
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', {
      name: 'Angebot anlegen',
    });
    expect(showModal).toHaveBeenCalledOnce();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(dialog.isConnected).toBe(false);
  } finally {
    if (descriptor)
      Object.defineProperty(
        HTMLDialogElement.prototype,
        'showModal',
        descriptor,
      );
    else
      delete (HTMLDialogElement.prototype as { showModal?: unknown }).showModal;
  }
});

test('the dialog cancel event is prevented and closes the chooser', async () => {
  setup({ documents: [] });
  render(<EventDocuments {...props} />);
  const trigger = await openOfferCreate();
  const dialog = screen.getByRole('dialog', { name: 'Angebot anlegen' });
  const cancel = new Event('cancel', { cancelable: true });

  fireEvent(dialog, cancel);

  expect(cancel.defaultPrevented).toBe(true);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

test('the close button closes the dialog and returns focus to its trigger', async () => {
  setup({ documents: [] });
  render(<EventDocuments {...props} />);
  const trigger = await openOfferCreate();

  fireEvent.click(screen.getByRole('button', { name: 'Schließen' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

test('Escape and cancel cannot close the offer dialog while its POST is pending', async () => {
  const { control } = reloadHarness();
  let resolveCreate!: (reply: Response) => void;
  control.createReply = () =>
    new Promise<Response>((resolve) => {
      resolveCreate = resolve;
    });
  render(<EventDocuments {...props} />);
  const trigger = await openOfferCreate();
  const dialog = screen.getByRole('dialog', { name: 'Angebot anlegen' });

  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Schließen' })).toHaveProperty(
      'disabled',
      true,
    ),
  );
  fireEvent.keyDown(window, { key: 'Escape' });
  const cancel = new Event('cancel', { cancelable: true });
  fireEvent(dialog, cancel);
  expect(cancel.defaultPrevented).toBe(true);
  expect(screen.getByRole('dialog', { name: 'Angebot anlegen' })).toBeTruthy();

  resolveCreate(Response.json(created, { status: 201 }));
  await screen.findByText('Entwurf angelegt.');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

test('a withdrawn document is listed without actions', async () => {
  setup({ documents: [{ ...draft, state: 'withdrawn' }] });
  render(<EventDocuments {...props} />);
  expect(await screen.findByText('Zurückgezogen')).toBeTruthy();
  expect(screen.queryByRole('link', { name: /PDF öffnen/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /finalisieren/ })).toBeNull();
});

// BKP019.0: the business status is its own line, finalization keeps its own,
// and only a legal next step becomes a button.
test('a finalized offer shows its status, deadline and next steps', async () => {
  const { calls } = setup({ documents: [sentOffer] });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Versendet')).closest(
    'li',
  ) as HTMLElement;
  // The event file asks for the offer projection explicitly.
  expect(calls[0]!.url).toContain('include=offer');
  // DESIGN-102: the badge names what is still to happen, not "Finalisiert".
  expect(
    within(row)
      .getByText('Offen', { selector: '.document-row span' })
      .getAttribute('data-tone'),
  ).toBe('open');
  expect(within(row).queryByText('Finalisiert')).toBeNull();
  expect(within(row).getByText(/Gültig bis/)).toBeTruthy();
  expect(within(row).getByText('09.11.2030')).toBeTruthy();
  expect(within(row).queryByText('Abgelaufen')).toBeNull();
  expect(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  ).toBeTruthy();
  expect(
    within(row).getByRole('button', { name: 'Angebot AN-2030-0001 annehmen' }),
  ).toBeTruthy();
  expect(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 zurückziehen',
    }),
  ).toBeTruthy();
  // No jump back to "sent" and no invented reopening.
  expect(
    within(row).queryByRole('button', { name: /versendet markieren/ }),
  ).toBeNull();
});

test('an expired offer reads as expired without losing its status', async () => {
  setup({ documents: [{ ...sentOffer, offerExpired: true }] });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Versendet')).closest(
    'li',
  ) as HTMLElement;
  expect(within(row).getByText('Abgelaufen')).toBeTruthy();
  // The deadline stays visible, so "expired" is checkable, not a claim.
  expect(within(row).getByText('09.11.2030')).toBeTruthy();
});

test('a final offer without a claim offers only send and withdraw', async () => {
  setup({
    documents: [
      {
        ...finalized,
        offerStatus: null,
        validUntil: '2030-11-09',
        offerExpired: false,
        version: 3,
      },
    ],
  });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Noch nicht versendet')).closest(
    'li',
  ) as HTMLElement;
  expect(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 versendet markieren',
    }),
  ).toBeTruthy();
  expect(within(row).queryByRole('button', { name: /annehmen/ })).toBeNull();
  expect(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 zurückziehen',
    }),
  ).toBeTruthy();
});

test('an accepted offer cannot be accepted or sent again', async () => {
  setup({ documents: [{ ...sentOffer, offerStatus: 'accepted', version: 4 }] });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Angenommen')).closest(
    'li',
  ) as HTMLElement;
  expect(within(row).queryByRole('button', { name: /annehmen/ })).toBeNull();
  expect(
    within(row).queryByRole('button', { name: /versendet markieren/ }),
  ).toBeNull();
  expect(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 zurückziehen',
    }),
  ).toBeTruthy();
});

test('a withdrawn offer keeps its PDF and offers no status action', async () => {
  const { calls } = setup({
    documents: [{ ...sentOffer, offerStatus: 'withdrawn', version: 5 }],
  });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Zurückgezogen')).closest(
    'li',
  ) as HTMLElement;
  // The posted PDF is archive, not content: it stays reachable.
  expect(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  ).toBeTruthy();
  for (const name of [
    /versendet markieren/,
    /annehmen/,
    /zurückziehen/,
    /Rückzug/,
  ])
    expect(within(row).queryByRole('button', { name })).toBeNull();
  // DOC-REACTIVATE-01: the one way on is back.
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 wieder aktivieren',
    }),
  );
  await screen.findByText('Angebot wieder aktiviert.');
  expect(calls.find((call) => call.method === 'POST')).toMatchObject({
    url: '/api/v1/documents/' + sentOffer.id + '/reactivate',
    body: { version: 5 },
  });
});

test('withdrawing asks once and then posts the status with the version', async () => {
  const { calls } = setup({
    documents: [sentOffer],
    offerStatus: () => Response.json({ ...sentOffer, version: 4 }),
  });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Versendet')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 zurückziehen',
    }),
  );
  expect(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 Rückzug bestätigen',
    }),
  ).toBeTruthy();
  // Nothing leaves the browser before the confirmation.
  expect(calls.some((call) => call.url.endsWith('/offer-status'))).toBe(false);
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 Rückzug bestätigen',
    }),
  );
  expect(
    await screen.findByText('Angebotsstatus aktualisiert: Zurückgezogen.'),
  ).toBeTruthy();
  expect(
    calls.find((call) => call.url.endsWith('/offer-status')),
  ).toMatchObject({
    url: '/api/v1/documents/doc-2/offer-status',
    method: 'POST',
    body: { status: 'withdrawn', version: 3 },
    headers: { 'x-csrf-token': 'fictional-csrf' },
  });
  // UNDO-01: the message leads back with the version just stored.
  fireEvent.click(await screen.findByRole('button', { name: 'Rückgängig' }));
  await screen.findByText('Angebot wieder aktiviert.');
  expect(calls.find((call) => call.url.endsWith('/reactivate'))).toMatchObject({
    url: '/api/v1/documents/doc-2/reactivate',
    body: { version: 4 },
  });
});

test('cancelling a withdrawal sends nothing and keeps the actions', async () => {
  const { calls } = setup({ documents: [sentOffer] });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Versendet')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 zurückziehen',
    }),
  );
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 Rückzug abbrechen',
    }),
  );
  expect(within(row).queryByRole('button', { name: /Rückzug/ })).toBeNull();
  expect(calls.some((call) => call.url.endsWith('/offer-status'))).toBe(false);
});

test('marking an offer as sent posts the status with the current version', async () => {
  const { calls } = setup({
    documents: [
      {
        ...finalized,
        offerStatus: null,
        validUntil: '2030-11-09',
        offerExpired: false,
        version: 3,
      },
    ],
  });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Noch nicht versendet')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 versendet markieren',
    }),
  );
  expect(
    await screen.findByText('Angebotsstatus aktualisiert: Versendet.'),
  ).toBeTruthy();
  expect(
    calls.find((call) => call.url.endsWith('/offer-status')),
  ).toMatchObject({
    url: '/api/v1/documents/doc-2/offer-status',
    body: { status: 'sent', version: 3 },
  });
});

test('a broken connection while changing the status is reported', async () => {
  setup({
    documents: [sentOffer],
    offerStatus: () => {
      throw new TypeError('offline');
    },
  });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Versendet')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', { name: 'Angebot AN-2030-0001 annehmen' }),
  );
  fireEvent.change(within(row).getByLabelText('Kanal'), {
    target: { value: 'phone' },
  });
  fireEvent.submit(within(row).getByRole('form', { name: 'Annahme erfassen' }));
  expect(
    await screen.findByText(
      'Verbindung fehlgeschlagen. Bitte erneut versuchen.',
    ),
  ).toBeTruthy();
});

test('a status change that cannot be reloaded warns instead of hiding the row', async () => {
  let listFails = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/v1/document-templates') return Response.json(templates);
      if (url === '/api/v1/library-files') return Response.json(libraryFiles);
      if (url.startsWith('/api/v1/documents?eventId='))
        return listFails
          ? new Response(null, { status: 500 })
          : Response.json([sentOffer]);
      if (url.endsWith('/offer-status')) {
        listFails = true;
        return Response.json({ ...sentOffer, offerStatus: 'accepted' });
      }
      throw new Error('unexpected ' + url);
    }),
  );
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Versendet')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', { name: 'Angebot AN-2030-0001 annehmen' }),
  );
  fireEvent.change(within(row).getByLabelText('Kanal'), {
    target: { value: 'email' },
  });
  fireEvent.submit(within(row).getByRole('form', { name: 'Annahme erfassen' }));
  expect(
    await screen.findByText(/Dateiliste konnte nicht neu geladen werden/),
  ).toBeTruthy();
});

test('a refused transition is explained instead of retried', async () => {
  setup({
    documents: [sentOffer],
    offerStatus: () =>
      Response.json({ error: 'invalid_transition' }, { status: 409 }),
  });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Versendet')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', { name: 'Angebot AN-2030-0001 annehmen' }),
  );
  fireEvent.change(within(row).getByLabelText('Kanal'), {
    target: { value: 'other' },
  });
  fireEvent.submit(within(row).getByRole('form', { name: 'Annahme erfassen' }));
  expect(
    await screen.findByText('Dieser Statuswechsel ist nicht zulässig.'),
  ).toBeTruthy();
});

// BKP019.a: an acceptance is a compact record, not a one-click guess: the
// channel is mandatory, the instant, note and attachment are optional.
test('accepting opens a form instead of writing immediately', async () => {
  const { calls } = setup({ documents: [sentOffer] });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Versendet')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', { name: 'Angebot AN-2030-0001 annehmen' }),
  );
  expect(within(row).getByLabelText('Kanal')).toBeTruthy();
  expect(within(row).getByLabelText('Zeitpunkt (optional)')).toBeTruthy();
  expect(within(row).getByLabelText('Notiz (optional)')).toBeTruthy();
  expect(
    within(row).getByRole('button', { name: 'Annahme speichern' }),
  ).toBeTruthy();
  // Nothing left the browser yet - the status is not set by opening a form.
  expect(calls.some((call) => call.url.endsWith('/offer-status'))).toBe(false);
  // The library is read once, when the form asks for it.
  expect(
    calls.filter((call) => call.url === '/api/v1/library-files'),
  ).toHaveLength(1);
});

test('the acceptance form refuses to send without a channel', async () => {
  const { calls } = setup({ documents: [sentOffer] });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Versendet')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', { name: 'Angebot AN-2030-0001 annehmen' }),
  );
  // DOC-QUICK-01: mail is the usual way and therefore the first answer.
  const channel = within(row).getByLabelText<HTMLSelectElement>(/kanal/i);
  expect(channel.value).toBe('email');
  fireEvent.change(channel, { target: { value: '' } });
  fireEvent.submit(within(row).getByRole('form', { name: 'Annahme erfassen' }));
  expect(
    await screen.findByText('Bitte einen Annahmekanal wählen.'),
  ).toBeTruthy();
  expect(calls.some((call) => call.url.endsWith('/offer-status'))).toBe(false);
});

test('an acceptance sends channel, time, note and attachment and reads them back', async () => {
  const { calls } = setup({ documents: [sentOffer] });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Versendet')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', { name: 'Angebot AN-2030-0001 annehmen' }),
  );
  fireEvent.change(within(row).getByLabelText('Kanal'), {
    target: { value: 'phone' },
  });
  fireEvent.change(within(row).getByLabelText('Zeitpunkt (optional)'), {
    target: { value: '2030-10-26T10:30' },
  });
  fireEvent.change(within(row).getByLabelText('Notiz (optional)'), {
    target: { value: '  Zusage am Telefon.  ' },
  });
  // The picker fills from the library request, so its option must exist first.
  await waitFor(() =>
    expect(
      within(row).getByRole('option', { name: 'synthetic-signed-offer.pdf' }),
    ).toBeTruthy(),
  );
  fireEvent.change(within(row).getByLabelText('Anhang (optional)'), {
    target: { value: 'file-1' },
  });
  fireEvent.submit(within(row).getByRole('form', { name: 'Annahme erfassen' }));
  expect(
    await screen.findByText('Angebotsstatus aktualisiert: Angenommen.'),
  ).toBeTruthy();
  expect(
    calls.find((call) => call.url.endsWith('/offer-status')),
  ).toMatchObject({
    url: '/api/v1/documents/doc-2/offer-status',
    method: 'POST',
    body: {
      status: 'accepted',
      version: 3,
      channel: 'phone',
      acceptedAt: '2030-10-26T10:30',
      note: 'Zusage am Telefon.',
      attachmentFileId: 'file-1',
    },
    headers: { 'x-csrf-token': 'fictional-csrf' },
  });
  // The form closes after a confirmed write; the row shows the reloaded state.
  expect(
    within(row).queryByRole('form', { name: 'Annahme erfassen' }),
  ).toBeNull();
});

test('an accepted offer reads in tenant time with channel, note and file', async () => {
  setup({
    documents: [
      {
        ...sentOffer,
        offerStatus: 'accepted',
        version: 4,
        acceptedAt: '2030-10-26T08:30:00Z',
        acceptanceChannel: 'phone',
        acceptanceNote: 'Kurz notiert.',
        acceptanceFileId: 'file-1',
        acceptanceFileName: 'synthetic-signed-offer.pdf',
        acceptanceFileState: 'available',
      },
    ],
  });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Angenommen')).closest(
    'li',
  ) as HTMLElement;
  // 08:30 UTC is 10:30 in the tenant zone: the record reads in tenant time.
  const when = within(row).getByText(/10:30/);
  expect((when.closest('time') as HTMLTimeElement).dateTime).toBe(
    '2030-10-26T08:30:00Z',
  );
  expect(within(row).getByText(/Telefon/)).toBeTruthy();
  expect(within(row).getByText(/Kurz notiert\./)).toBeTruthy();
  expect(
    within(row)
      .getByRole('link', { name: /synthetic-signed-offer\.pdf/ })
      .getAttribute('href'),
  ).toBe('/api/v1/library-files/file-1/content');
  expect(within(row).queryByText(/nicht mehr verfügbar/)).toBeNull();
});

test('only available library files are offered as an attachment', async () => {
  setup({ documents: [sentOffer] });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Versendet')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', { name: 'Angebot AN-2030-0001 annehmen' }),
  );
  const picker = within(row).getByLabelText('Anhang (optional)');
  await waitFor(() =>
    expect(
      Array.from((picker as HTMLSelectElement).options).map(
        (option) => option.text,
      ),
    ).toContain('synthetic-signed-offer.pdf'),
  );
  expect(
    Array.from((picker as HTMLSelectElement).options).map(
      (option) => option.text,
    ),
  ).not.toContain('synthetic-archived-offer.pdf');
  // The scan fact stays visible: attached bytes are uploaded, not checked.
  expect(within(row).getByText(/unverprüft/)).toBeTruthy();
});

test('a failed library load keeps the acceptance input', async () => {
  setup({
    documents: [sentOffer],
    library: () => new Response(null, { status: 500 }),
  });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Versendet')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', { name: 'Angebot AN-2030-0001 annehmen' }),
  );
  fireEvent.change(within(row).getByLabelText('Kanal'), {
    target: { value: 'pdf' },
  });
  fireEvent.change(within(row).getByLabelText('Notiz (optional)'), {
    target: { value: 'Unterschrift liegt vor.' },
  });
  expect(
    await screen.findByText(/Anhänge konnten nicht geladen werden/),
  ).toBeTruthy();
  expect((within(row).getByLabelText('Kanal') as HTMLSelectElement).value).toBe(
    'pdf',
  );
  expect(
    (within(row).getByLabelText('Notiz (optional)') as HTMLTextAreaElement)
      .value,
  ).toBe('Unterschrift liegt vor.');
});

test('an archived attachment stays readable without a dead link', async () => {
  setup({
    documents: [
      {
        ...sentOffer,
        offerStatus: 'withdrawn',
        version: 6,
        acceptedAt: '2030-10-26T08:30:00Z',
        acceptanceChannel: 'pdf',
        acceptanceNote: 'Unterschriebene Fassung lag vor.',
        acceptanceFileId: 'file-2',
        acceptanceFileName: 'synthetic-archived-offer.pdf',
        acceptanceFileState: 'archived',
      },
    ],
  });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Zurückgezogen')).closest(
    'li',
  ) as HTMLElement;
  // The acceptance survives the withdrawal; only the file is gone.
  expect(within(row).getByText(/Angenommen am/)).toBeTruthy();
  expect(within(row).getByText(/Unterschriebenes PDF/)).toBeTruthy();
  expect(within(row).getByText(/synthetic-archived-offer\.pdf/)).toBeTruthy();
  expect(within(row).getByText(/nicht mehr verfügbar/)).toBeTruthy();
  expect(
    within(row).queryByRole('link', { name: /synthetic-archived-offer\.pdf/ }),
  ).toBeNull();
});

// DOC-ACCEPT-FIX-01: a stored acceptance is corrected by an explicit act next
// to the readable record - never by re-accepting with different details.
test('a stored acceptance offers a quiet correction, an unaccepted offer does not', async () => {
  setup({
    documents: [
      recordedAcceptance,
      { ...sentOffer, id: 'doc-sent', number: 'AN-2030-0002' },
    ],
  });
  render(<EventDocuments {...props} />);
  const action = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 Annahmedaten korrigieren',
  });
  expect(action).toBeTruthy();
  // axe label-content-name-mismatch: the visible label must appear inside the
  // accessible name, or screen readers announce a different action than the
  // one sighted users read (CI-Regression 21.11.2026).
  expect(action.getAttribute('aria-label')).toContain(
    (action.textContent ?? '').trim(),
  );
  const acceptedRow = action.closest('li') as HTMLElement;
  // The readable record stays: the action sits beside it, not instead of it.
  expect(within(acceptedRow).getByText(/Angenommen am/)).toBeTruthy();
  const sentRow = (
    await screen.findByRole('button', { name: 'Angebot AN-2030-0002 annehmen' })
  ).closest('li') as HTMLElement;
  expect(
    within(sentRow).queryByRole('button', { name: /Annahmedaten korrigieren/ }),
  ).toBeNull();
});

test('the correction form is prefilled and replaces the record with its version', async () => {
  const { calls } = setup({ documents: [recordedAcceptance] });
  render(<EventDocuments {...props} />);
  const action = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 Annahmedaten korrigieren',
  });
  fireEvent.click(action);
  const row = action.closest('li') as HTMLElement;
  // 08:30 UTC is 10:30 in the tenant zone: the prefill uses that wall clock.
  expect((within(row).getByLabelText('Kanal') as HTMLSelectElement).value).toBe(
    'phone',
  );
  expect(
    (within(row).getByLabelText('Zeitpunkt (optional)') as HTMLInputElement)
      .value,
  ).toBe('2030-10-26T10:30');
  expect(
    (within(row).getByLabelText('Notiz (optional)') as HTMLTextAreaElement)
      .value,
  ).toBe('Zusage am Telefon.');
  await waitFor(() =>
    expect(
      within(row).getByRole('option', { name: 'synthetic-signed-offer.pdf' }),
    ).toBeTruthy(),
  );
  expect(
    (within(row).getByLabelText('Anhang (optional)') as HTMLSelectElement)
      .value,
  ).toBe('file-1');
  fireEvent.change(within(row).getByLabelText('Notiz (optional)'), {
    target: { value: '  Unterschrift liegt vor.  ' },
  });
  fireEvent.submit(
    within(row).getByRole('form', { name: 'Annahmedaten korrigieren' }),
  );
  expect(await screen.findByText('Annahmedaten korrigiert.')).toBeTruthy();
  expect(
    calls.find((call) => call.url.endsWith('/acceptance-correction')),
  ).toMatchObject({
    url: '/api/v1/documents/doc-2/acceptance-correction',
    method: 'POST',
    body: {
      version: 4,
      channel: 'phone',
      acceptedAt: '2030-10-26T10:30',
      note: 'Unterschrift liegt vor.',
      attachmentFileId: 'file-1',
    },
    headers: { 'x-csrf-token': 'fictional-csrf' },
  });
  // Success closes the form and shows the reloaded record.
  expect(
    within(row).queryByRole('form', { name: 'Annahmedaten korrigieren' }),
  ).toBeNull();
  expect(await within(row).findByText(/Unterschrift liegt vor\./)).toBeTruthy();
});

test('a refused correction keeps the form and never repeats the write', async () => {
  const { calls } = setup({
    documents: [recordedAcceptance],
    acceptanceCorrection: () =>
      Response.json({ error: 'conflict' }, { status: 409 }),
  });
  render(<EventDocuments {...props} />);
  const action = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 Annahmedaten korrigieren',
  });
  fireEvent.click(action);
  const row = action.closest('li') as HTMLElement;
  fireEvent.change(within(row).getByLabelText('Notiz (optional)'), {
    target: { value: 'Neue Notiz.' },
  });
  fireEvent.submit(
    within(row).getByRole('form', { name: 'Annahmedaten korrigieren' }),
  );
  expect(
    await screen.findByText(
      'Der Stand wurde geändert. Bitte Liste aktualisieren, dann erneut wählen.',
    ),
  ).toBeTruthy();
  expect(
    calls.filter((call) => call.url.endsWith('/acceptance-correction')),
  ).toHaveLength(1);
  // The typed correction stays in the open form; nothing is re-sent by itself.
  expect(
    within(row).getByRole('form', { name: 'Annahmedaten korrigieren' }),
  ).toBeTruthy();
  expect(
    (within(row).getByLabelText('Notiz (optional)') as HTMLTextAreaElement)
      .value,
  ).toBe('Neue Notiz.');
});

test('cancelling the correction keeps the record and restores focus', async () => {
  for (const cancel of ['button', 'escape'] as const) {
    const { calls } = setup({ documents: [recordedAcceptance] });
    const view = render(<EventDocuments {...props} />);
    const action = await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 Annahmedaten korrigieren',
    });
    fireEvent.click(action);
    const row = action.closest('li') as HTMLElement;
    const form = within(row).getByRole('form', {
      name: 'Annahmedaten korrigieren',
    });
    if (cancel === 'escape') fireEvent.keyDown(form, { key: 'Escape' });
    else
      fireEvent.click(within(row).getByRole('button', { name: 'Abbrechen' }));
    expect(
      within(row).queryByRole('form', { name: 'Annahmedaten korrigieren' }),
    ).toBeNull();
    expect(document.activeElement).toBe(action);
    expect(within(row).getByText(/Zusage am Telefon\./)).toBeTruthy();
    expect(
      calls.some((call) => call.url.endsWith('/acceptance-correction')),
    ).toBe(false);
    view.unmount();
    cleanup();
  }
});

test('a correction of a record whose attachment is archived names it honestly', async () => {
  setup({
    documents: [
      {
        ...recordedAcceptance,
        acceptanceFileId: 'file-2',
        acceptanceFileName: 'synthetic-archived-offer.pdf',
        acceptanceFileState: 'archived' as const,
      },
    ],
  });
  render(<EventDocuments {...props} />);
  const action = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 Annahmedaten korrigieren',
  });
  fireEvent.click(action);
  const row = action.closest('li') as HTMLElement;
  await waitFor(() =>
    expect(
      within(row).getByRole('option', { name: 'synthetic-signed-offer.pdf' }),
    ).toBeTruthy(),
  );
  // The stored file stays visible as the stored value instead of silently
  // becoming "no attachment"; the server still refuses it if it stays chosen.
  expect(
    (within(row).getByLabelText('Anhang (optional)') as HTMLSelectElement)
      .value,
  ).toBe('file-2');
  expect(
    (within(row).getByLabelText('Anhang (optional)') as HTMLSelectElement)
      .selectedOptions[0]!.text,
  ).toBe('Bisheriger Anhang (nicht auswählbar)');
});

// BKP019.b: an accepted offer can be confirmed without retyping a position. The
// action exists exactly there - a draft, a sent or a withdrawn offer has none.
test('only an accepted offer offers the confirmation action', async () => {
  const { calls } = setup({ documents: [acceptedOffer] });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Angenommen')).closest(
    'li',
  ) as HTMLElement;
  const trigger = within(row).getByRole('button', {
    name: 'Angebot AN-2030-0001 Auftragsbestätigung erstellen',
  });
  expect(trigger).toBeTruthy();
  fireEvent.click(trigger);
  const dialog = await screen.findByRole('dialog', {
    name: 'Auftragsbestätigung anlegen',
  });
  expect(dialog).toBeTruthy();
  expect(
    (within(dialog).getByLabelText('Angenommenes Angebot') as HTMLSelectElement)
      .value,
  ).toBe(acceptedOffer.id);
  // Nothing writes until the dialog's explicit submit.
  expect(calls.some((call) => call.url.endsWith('/order-confirmation'))).toBe(
    false,
  );
  cleanup();
  for (const entry of [
    { ...finalized, offerStatus: null },
    sentOffer,
    { ...acceptedOffer, offerStatus: 'withdrawn' as const },
  ]) {
    setup({ documents: [entry] });
    const other = render(<EventDocuments {...props} />);
    await screen.findByText(/Angelegt am|Vom/);
    expect(
      screen.queryByRole('button', { name: /Auftragsbestätigung erstellen/ }),
    ).toBeNull();
    other.unmount();
    cleanup();
  }
});

test('creating the confirmation asks once and posts the offer version', async () => {
  const { calls } = setup({ documents: [acceptedOffer] });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Angenommen')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 Auftragsbestätigung erstellen',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Auftragsbestätigung anlegen',
  });
  expect(
    within(dialog).getByRole('button', {
      name: 'Auftragsbestätigung anlegen',
    }),
  ).toBeTruthy();
  // Nothing left the browser before the confirmation.
  expect(calls.some((call) => call.url.endsWith('/order-confirmation'))).toBe(
    false,
  );
  fireEvent.click(
    within(dialog).getByRole('button', {
      name: 'Auftragsbestätigung anlegen',
    }),
  );
  expect(
    await screen.findByText('Auftragsbestätigung als Entwurf angelegt.'),
  ).toBeTruthy();
  expect(
    calls.find((call) => call.url.endsWith('/order-confirmation')),
  ).toMatchObject({
    url: '/api/v1/documents/doc-2/order-confirmation',
    method: 'POST',
    body: { version: 4 },
    headers: { 'x-csrf-token': 'fictional-csrf' },
  });
  // The created confirmation is on screen after the confirmed reload, and its
  // row names the source offer.
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const source = within(orders).getByRole('link', {
    name: 'Angebot AN-2030-0001 als PDF öffnen',
  });
  expect(source.getAttribute('href')).toBe('/api/v1/documents/doc-2/pdf');
  expect(source.textContent).toBe('AN-2030-0001');
});

test('cancelling the confirmation sends nothing', async () => {
  const { calls } = setup({ documents: [acceptedOffer] });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Angenommen')).closest(
    'li',
  ) as HTMLElement;
  const trigger = within(row).getByRole('button', {
    name: 'Angebot AN-2030-0001 Auftragsbestätigung erstellen',
  });
  fireEvent.click(trigger);
  await screen.findByRole('dialog', {
    name: 'Auftragsbestätigung anlegen',
  });
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(trigger);
  expect(calls.some((call) => call.url.endsWith('/order-confirmation'))).toBe(
    false,
  );
});

test('an existing confirmation is explained instead of retried', async () => {
  const { calls } = setup({
    documents: [acceptedOffer],
    orderConfirmation: () =>
      Response.json({ error: 'duplicate' }, { status: 409 }),
  });
  render(<EventDocuments {...props} />);
  const row = (await screen.findByText('Angenommen')).closest(
    'li',
  ) as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Angebot AN-2030-0001 Auftragsbestätigung erstellen',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Auftragsbestätigung anlegen',
  });
  fireEvent.click(
    within(dialog).getByRole('button', {
      name: 'Auftragsbestätigung anlegen',
    }),
  );
  expect(
    await screen.findByText(
      'Für dieses Angebot oder eine andere Fassung gibt es bereits eine Auftragsbestätigung.',
    ),
  ).toBeTruthy();
  // Exactly one attempt: a duplicate is never posted a second time.
  expect(
    calls.filter((call) => call.url.endsWith('/order-confirmation')),
  ).toHaveLength(1);
});

test('a confirmation row names its source offer and its own kind', async () => {
  setup({ documents: [acceptedOffer, finalizedConfirmation] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  expect(within(orders).getByText('AB-2030-0001')).toBeTruthy();
  // The confirmation names the offer it was copied from, as a real link.
  const source = within(orders).getByRole('link', {
    name: 'Angebot AN-2030-0001 als PDF öffnen',
  });
  expect(source.getAttribute('href')).toBe('/api/v1/documents/doc-2/pdf');
  expect(within(orders).getByText(/Aus Angebot/)).toBeTruthy();
  // Its own PDF action is labelled as a confirmation, not as an offer.
  expect(
    within(orders).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 bereitstellen',
    }),
  ).toBeTruthy();
  expect(within(orders).queryByText(/Gültig bis/)).toBeNull();
});

// BKP019.c1: the invoice is copied from a finalized confirmation. The step asks
// once, writes nothing before the confirmation and retypes no position.
test('a finalized offer opens the invoice dialog with its own positions as source', async () => {
  const { calls } = setup({ documents: [acceptedOffer] });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 Rechnung erstellen',
    }),
  );
  const dialog = screen.getByRole('dialog', { name: 'Rechnung anlegen' });
  expect(within(dialog).getByLabelText('Quellbeleg')).toHaveProperty(
    'value',
    acceptedOffer.id,
  );
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Rechnung anlegen' }),
  );
  await screen.findByText('Rechnung als Entwurf angelegt.');
  expect(calls.find((call) => call.url.endsWith('/invoice'))).toMatchObject({
    url: '/api/v1/documents/' + acceptedOffer.id + '/invoice',
    body: { version: acceptedOffer.version },
  });
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  expect(
    within(invoices).getByRole('link', {
      name: 'Angebot AN-2030-0001 als PDF öffnen',
    }),
  ).toBeTruthy();
  expect(
    screen.queryByRole('button', {
      name: 'Angebot AN-2030-0001 Rechnung erstellen',
    }),
  ).toBeNull();
});

test('drafts, withdrawn offers and offers with a confirmation hide the direct invoice action', async () => {
  setup({ documents: [finalizedConfirmation] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  expect(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Rechnung erstellen',
    }),
  ).toBeTruthy();
  // Nothing writes before the operator confirms the step.
  expect(row.querySelector('form')).toBeNull();
  cleanup();
  for (const documents of [
    [confirmationDraft],
    [{ ...acceptedOffer, offerStatus: 'withdrawn' as const }],
    [acceptedOffer, confirmationDraft],
  ]) {
    setup({ documents });
    const other = render(<EventDocuments {...props} />);
    await screen.findAllByText(/Angelegt am|Vom/);
    expect(
      screen.queryByRole('button', { name: /Rechnung erstellen/ }),
    ).toBeNull();
    other.unmount();
    cleanup();
  }
});

async function openBlankInvoice() {
  const trigger = await openOfferCreate();
  // RG-BLANK-01: without a source an invoice starts empty.
  fireEvent.change(screen.getByLabelText('Dokumentenart'), {
    target: { value: 'invoice' },
  });
  return {
    trigger,
    dialog: screen.getByRole('dialog', {
      name: 'Rechnung anlegen',
    }),
  };
}

test('a free invoice uses only the event and its main contact and opens the invoice editor', async () => {
  const { calls } = setup({ documents: [], templates: [] });
  render(
    <EventDocuments {...blankInvoiceProps} contactName="Fiktiver Kontakt" />,
  );
  const { dialog } = await openBlankInvoice();
  expect(within(dialog).getByText(/Fiktiver Kontakt/)).toBeTruthy();
  expect(within(dialog).queryByLabelText('Vorlage')).toBeNull();
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Rechnungsentwurf anlegen' }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Rechnung bearbeiten' }),
  ).toBeTruthy();
  expect(calls.filter((call) => call.method === 'POST')).toEqual([
    {
      url: '/api/v1/documents/blank-invoice',
      method: 'POST',
      body: {
        eventId: blankInvoiceProps.eventId,
        contactId: blankInvoiceProps.contactId,
        requestId: expect.stringMatching(/^[a-f0-9-]{36}$/),
      },
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': blankInvoiceProps.csrfToken,
      },
    },
  ]);
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Dokument anlegen' }),
    ),
  );
});

test('an unclear free invoice resumes the frozen request after close and remount', async () => {
  const blankInvoice = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(
      Response.json({ ...freeInvoice, id: 'malformed' }, { status: 201 }),
    )
    .mockResolvedValueOnce(
      Response.json(
        { ...freeInvoice, sourceDocumentId: null, issuedAt: undefined },
        { status: 201 },
      ),
    )
    .mockResolvedValueOnce(
      Response.json(
        { ...freeInvoice, templateId: null, sourceDocumentId: null },
        { status: 201 },
      ),
    );
  const { calls } = setup({ documents: [], templates: [], blankInvoice });
  const view = render(<EventDocuments {...blankInvoiceProps} />);
  const { dialog } = await openBlankInvoice();
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Rechnungsentwurf anlegen' }),
  );
  await within(dialog).findByText(/Ausgang der Anlage ist unklar/);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Schließen' }));
  view.unmount();
  render(<EventDocuments {...blankInvoiceProps} />);
  const retry = await screen.findByRole('button', {
    name: 'Anlage fortsetzen',
  });
  fireEvent.click(retry);
  const resumed = screen.getByRole('dialog', {
    name: 'Rechnung anlegen',
  });
  fireEvent.click(
    within(resumed).getByRole('button', { name: 'Anlage erneut versuchen' }),
  );
  await within(resumed).findByText(/Ausgang der Anlage ist unklar/);
  fireEvent.click(
    within(resumed).getByRole('button', { name: 'Anlage erneut versuchen' }),
  );
  await within(resumed).findByText(/Ausgang der Anlage ist unklar/);
  fireEvent.click(
    within(resumed).getByRole('button', { name: 'Anlage erneut versuchen' }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const posts = calls.filter((call) => call.method === 'POST');
  expect(posts).toHaveLength(4);
  expect(posts).toEqual([posts[0], posts[0], posts[0], posts[0]]);
});

test('a damaged free invoice request requires a list check before it can be discarded', async () => {
  const { calls } = setup({ documents: [freeInvoice], templates: [] });
  sessionStorage.setItem(
    'ak:blank-invoice:' + blankInvoiceProps.eventId,
    JSON.stringify({
      eventId: blankInvoiceProps.eventId,
      contactId: blankInvoiceProps.contactId,
      requestId: 'malformed',
    }),
  );
  render(<EventDocuments {...blankInvoiceProps} />);
  const button = await screen.findByRole('button', {
    name: 'Anlage fortsetzen',
  });
  fireEvent.click(button);
  const dialog = screen.getByRole('dialog', {
    name: 'Rechnung anlegen',
  });
  await within(dialog).findByText(/gespeicherte Auftrag ist beschädigt/);
  expect(
    within(dialog).queryByRole('button', { name: 'Rechnungsentwurf anlegen' }),
  ).toBeNull();
  fireEvent.click(
    within(dialog).getByRole('button', {
      name: 'Dateiliste aktualisieren und prüfen',
    }),
  );
  await screen.findByText(/Dateien aktualisiert/);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('region', { name: 'Rechnungen' })).toBeTruthy();
  fireEvent.click(button);
  expect(
    within(screen.getByRole('dialog')).getByRole('alert').textContent,
  ).toMatch(/kann eine zweite Rechnung entstehen/);
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Dateiliste geprüft, Auftrag verwerfen',
    }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Dokument anlegen' }),
  );
  expect(
    sessionStorage.getItem('ak:blank-invoice:' + blankInvoiceProps.eventId),
  ).toBeNull();
  expect(
    calls.filter((call) => call.url.includes('documents?eventId=')),
  ).toHaveLength(2);
  expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0);
});

test('a damaged contact id and incomplete list cannot clear a frozen request', async () => {
  const documentsResponse = vi
    .fn()
    .mockReturnValueOnce(Response.json([freeInvoice]))
    .mockReturnValueOnce(Response.json({}))
    .mockReturnValueOnce(Response.json([freeInvoice, { id: 'incomplete' }]))
    .mockReturnValueOnce(Response.json([{ ...freeInvoice, issuedAt: 2030 }]))
    .mockReturnValueOnce(Response.json([{ ...freeInvoice, kind: 'unknown' }]));
  const { calls } = setup({ documentsResponse, templates: [] });
  const key = 'ak:blank-invoice:' + blankInvoiceProps.eventId;
  sessionStorage.setItem(
    key,
    JSON.stringify({
      eventId: blankInvoiceProps.eventId,
      contactId: 'malformed',
      requestId: '7d21c43e-d70c-413a-8a63-50af2a4d1b81',
    }),
  );
  render(<EventDocuments {...blankInvoiceProps} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Anlage fortsetzen' }),
  );
  const dialog = screen.getByRole('dialog', {
    name: 'Rechnung anlegen',
  });
  for (let attempt = 2; attempt <= 5; attempt++) {
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Dateiliste aktualisieren und prüfen',
      }),
    );
    await waitFor(() =>
      expect(documentsResponse).toHaveBeenCalledTimes(attempt),
    );
    await within(dialog).findByText(
      /Dateien konnten nicht aktualisiert werden/,
    );
  }
  expect(
    within(dialog).queryByRole('button', { name: /Auftrag verwerfen/ }),
  ).toBeNull();
  expect(sessionStorage.getItem(key)).not.toBeNull();
  expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0);
});

test('a free invoice requires a main contact', async () => {
  const { calls } = setup({ documents: [], templates: [] });
  render(<EventDocuments {...blankInvoiceProps} contactId={null} />);
  const { dialog } = await openBlankInvoice();
  expect(
    within(dialog).getByText(/Für eine Rechnung zuerst einen Hauptkontakt/),
  ).toBeTruthy();
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Rechnungsentwurf anlegen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0);
});

test('changing the main contact while the free invoice is pending keeps the frozen context', async () => {
  let complete!: (response: Response) => void;
  const blankInvoice = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          complete = resolve;
        }),
    )
    .mockResolvedValueOnce(
      Response.json(
        { ...freeInvoice, templateId: null, sourceDocumentId: null },
        { status: 201 },
      ),
    );
  const { calls } = setup({ documents: [], templates: [], blankInvoice });
  const view = render(<EventDocuments {...blankInvoiceProps} />);
  const { dialog } = await openBlankInvoice();
  const submit = within(dialog).getByRole('button', {
    name: 'Rechnungsentwurf anlegen',
  });
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(within(dialog).getByRole('status').textContent).toMatch(
    /wird angelegt/,
  );
  expect(blankInvoice).toHaveBeenCalledTimes(1);
  view.rerender(
    <EventDocuments {...blankInvoiceProps} contactId="fictional-changed" />,
  );
  complete(
    Response.json(
      { ...freeInvoice, templateId: null, sourceDocumentId: null },
      { status: 201 },
    ),
  );
  await within(dialog).findByText(/Hauptkontakt wurde geändert/);
  const retry = within(dialog).getByRole('button', {
    name: 'Anlage erneut versuchen',
  }) as HTMLButtonElement;
  expect(retry.disabled).toBe(true);
  expect(
    screen.queryByRole('heading', { name: 'Rechnung bearbeiten' }),
  ).toBeNull();
  const kind = screen.getByLabelText('Dokumentenart');
  fireEvent.change(kind, { target: { value: 'offer' } });
  expect(within(dialog).getByLabelText('Vorlage')).toBeTruthy();
  fireEvent.change(kind, { target: { value: 'invoice' } });
  view.rerender(<EventDocuments {...blankInvoiceProps} />);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Anlage erneut versuchen' }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const posts = calls.filter((call) => call.method === 'POST');
  expect(posts).toHaveLength(2);
  expect(posts[1]).toEqual(posts[0]);
});

test('a definitive refusal releases the request for a new free invoice attempt', async () => {
  const blankInvoice = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}, { status: 403 }))
    .mockResolvedValueOnce(
      Response.json(
        { ...freeInvoice, templateId: null, sourceDocumentId: null },
        { status: 201 },
      ),
    );
  const { calls } = setup({ documents: [], templates: [], blankInvoice });
  render(<EventDocuments {...blankInvoiceProps} />);
  const { dialog } = await openBlankInvoice();
  const submit = within(dialog).getByRole('button', {
    name: 'Rechnungsentwurf anlegen',
  });
  fireEvent.click(submit);
  await within(dialog).findByText(/Hauptkontakt und Anmeldung prüfen/);
  fireEvent.click(submit);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const posts = calls.filter((call) => call.method === 'POST');
  expect(posts).toHaveLength(2);
  expect(posts[1]?.body).not.toEqual(posts[0]?.body);
});

test('invoice picker offers eligible confirmations and blocks after an unclear response', async () => {
  const { calls } = setup({
    documents: [finalizedConfirmation],
    invoice: () => {
      throw new Error('offline');
    },
  });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.change(screen.getByLabelText('Dokumentenart'), {
    target: { value: 'invoice' },
  });
  const dialog = screen.getByRole('dialog', { name: 'Rechnung anlegen' });
  expect(
    (within(dialog).getByLabelText('Quellbeleg') as HTMLSelectElement).value,
  ).toBe(finalizedConfirmation.id);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Rechnung anlegen' }),
  );
  expect(
    await within(dialog).findByText(/Status der Rechnung ist unklar/),
  ).toBeTruthy();
  expect(
    within(dialog)
      .getByRole('button', { name: 'Rechnung anlegen' })
      .closest('fieldset')?.disabled,
  ).toBe(true);
  expect(calls.filter((call) => call.url.endsWith('/invoice'))).toHaveLength(1);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Schließen' }));
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Dateien aktualisieren' }),
    ),
  );
  expect(
    (
      screen.getByRole('button', {
        name: 'Auftragsbestätigung AB-2030-0001 Schlussrechnung erstellen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(
    (
      screen.getByRole('button', {
        name: 'Auftragsbestätigung AB-2030-0001 Rechnung erstellen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(
    (
      screen.getByRole('button', {
        name: 'Dokument anlegen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(
    (
      screen.getByRole('button', {
        name: 'Auftragsbestätigung AB-2030-0001 Anzahlung erstellen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien aktualisieren' }),
  );
  expect(
    await screen.findByText(
      /Liste aktualisiert. Bitte prüfen Sie vorhandene Rechnungen/,
    ),
  ).toBeTruthy();
  expect(calls.filter((call) => call.url.endsWith('/invoice'))).toHaveLength(1);
});

test('invoice picker excludes invoiced, withdrawn, draft and foreign-event confirmations', async () => {
  const available = {
    ...finalizedConfirmation,
    id: 'available',
    number: 'AB-2',
  };
  setup({
    documents: [
      finalizedConfirmation,
      invoiceDraft,
      { ...finalizedConfirmation, id: 'final-invoiced' },
      {
        ...invoiceDraft,
        id: 'final-invoice',
        sourceDocumentId: 'final-invoiced',
        invoiceRole: 'final',
      },
      available,
      confirmationDraft,
      { ...acceptedOffer, id: 'withdrawn', offerStatus: 'withdrawn' },
      {
        ...finalizedConfirmation,
        id: 'withdrawn-confirmation',
        sourceDocumentId: 'withdrawn',
      },
      { ...finalizedConfirmation, id: 'foreign', eventId: 'event-2' },
    ],
  });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.change(screen.getByLabelText('Dokumentenart'), {
    target: { value: 'invoice' },
  });
  const source = screen.getByLabelText('Quellbeleg') as HTMLSelectElement;
  // RG-BLANK-01: "Keiner" starts an empty invoice; the source leads.
  expect(
    Array.from(source.options).map((option) => [option.value, option.text]),
  ).toEqual([
    ['', 'Keiner – leere Rechnung'],
    ['available', 'Auftragsbestätigung AB-2'],
  ]);
  expect(source.value).toBe('available');
  fireEvent.change(source, { target: { value: '' } });
  expect(
    screen.getByRole('button', { name: 'Rechnungsentwurf anlegen' }),
  ).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Quellbeleg'), {
    target: { value: 'available' },
  });
  expect(screen.getByRole('button', { name: 'Rechnung anlegen' })).toBeTruthy();
});

// DOC-CREATE-02-Rest: the final invoice picker uses the same exclusion rules as
// the standard invoice - exactly one invoice per confirmation, no withdrawn
// order, no draft and no foreign event.
test('the final invoice picker excludes invoiced, withdrawn, draft and foreign-event confirmations', async () => {
  const available = {
    ...finalizedConfirmation,
    id: 'available',
    number: 'AB-2',
    version: 5,
  };
  const { calls } = setup({
    documents: [
      finalizedConfirmation,
      invoiceDraft,
      {
        ...invoiceDraft,
        id: 'final-invoice',
        sourceDocumentId: 'final-invoiced',
        invoiceRole: 'final',
      },
      { ...finalizedConfirmation, id: 'final-invoiced' },
      available,
      confirmationDraft,
      { ...acceptedOffer, id: 'withdrawn', offerStatus: 'withdrawn' },
      {
        ...finalizedConfirmation,
        id: 'withdrawn-confirmation',
        sourceDocumentId: 'withdrawn',
      },
      { ...finalizedConfirmation, id: 'foreign', eventId: 'event-2' },
    ],
  });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.change(screen.getByLabelText('Dokumentenart'), {
    target: { value: 'final_invoice' },
  });
  const dialog = screen.getByRole('dialog', {
    name: 'Schlussrechnung anlegen',
  });
  const source = within(dialog).getByLabelText(
    'Auftragsbestätigung',
  ) as HTMLSelectElement;
  expect(Array.from(source.options).map((option) => option.value)).toEqual([
    'available',
  ]);
  // The chosen version is the listed one, never the version of another row.
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Schlussrechnung anlegen' }),
  );
  expect(
    await screen.findByText('Schlussrechnung als Entwurf angelegt.'),
  ).toBeTruthy();
  expect(
    calls.find((call) => call.url.endsWith('/final-invoice')),
  ).toMatchObject({
    url: '/api/v1/documents/available/final-invoice',
    body: { version: 5 },
  });
});

test('creating the invoice asks once and posts the confirmation version', async () => {
  const { calls } = setup({ documents: [finalizedConfirmation] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Rechnung erstellen',
    }),
  );
  expect(screen.getByRole('button', { name: 'Rechnung anlegen' })).toBeTruthy();
  // Nothing left the browser before the confirmation.
  expect(calls.some((call) => call.url.endsWith('/invoice'))).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Rechnung anlegen' }));
  expect(
    await screen.findByText('Rechnung als Entwurf angelegt.'),
  ).toBeTruthy();
  expect(calls.find((call) => call.url.endsWith('/invoice'))).toMatchObject({
    url: '/api/v1/documents/doc-ab-1/invoice',
    method: 'POST',
    body: { version: 2 },
    headers: { 'x-csrf-token': 'fictional-csrf' },
  });
  // The invoice lands in its own card and names the confirmation it came from.
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const source = within(invoices).getByRole('link', {
    name: 'Auftragsbestätigung AB-2030-0001 als PDF öffnen',
  });
  expect(source.getAttribute('href')).toBe('/api/v1/documents/doc-ab-1/pdf');
  expect(within(invoices).getByText(/Aus Auftragsbestätigung/)).toBeTruthy();
});

test('cancelling the invoice sends nothing', async () => {
  const { calls } = setup({ documents: [finalizedConfirmation] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Rechnung erstellen',
    }),
  );
  fireEvent(
    screen.getByRole('dialog', { name: 'Rechnung anlegen' }),
    new Event('cancel', { bubbles: true, cancelable: true }),
  );
  await waitFor(() =>
    expect(document.activeElement).toBe(
      within(row).getByRole('button', {
        name: 'Auftragsbestätigung AB-2030-0001 Rechnung erstellen',
      }),
    ),
  );
  expect(
    within(row).queryByRole('button', { name: /Rechnung anlegen/ }),
  ).toBeNull();
  expect(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Rechnung erstellen',
    }),
  ).toBeTruthy();
  expect(calls.some((call) => call.url.endsWith('/invoice'))).toBe(false);
});

test('an existing invoice is explained instead of retried', async () => {
  const { calls } = setup({
    documents: [finalizedConfirmation],
    invoice: () => Response.json({ error: 'duplicate' }, { status: 409 }),
  });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Rechnung erstellen',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Rechnung anlegen' }));
  expect(
    await screen.findByText(
      'Für diese Auftragsbestätigung gibt es bereits eine Rechnung.',
    ),
  ).toBeTruthy();
  expect(calls.filter((call) => call.url.endsWith('/invoice'))).toHaveLength(1);
});

test('a withdrawn order cannot be invoiced and says why', async () => {
  const { calls } = setup({
    documents: [finalizedConfirmation],
    invoice: () => Response.json({ error: 'order_withdrawn' }, { status: 409 }),
  });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Rechnung erstellen',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Rechnung anlegen' }));
  expect(
    await screen.findByText(
      'Der Auftrag wurde zurückgezogen. Eine Rechnung ist nicht möglich.',
    ),
  ).toBeTruthy();
  expect(calls.filter((call) => call.url.endsWith('/invoice'))).toHaveLength(1);
});

test('an invoice refused for another reason names it instead of guessing', async () => {
  for (const [error, message] of [
    [
      'invalid_kind',
      'Bitte ein finalisiertes Angebot oder eine finalisierte Auftragsbestätigung wählen.',
    ],
    [
      'conflict',
      'Der Stand wurde geändert. Bitte Liste aktualisieren, dann erneut wählen.',
    ],
  ] as const) {
    setup({
      documents: [finalizedConfirmation],
      invoice: () => Response.json({ error }, { status: 409 }),
    });
    render(<EventDocuments {...props} />);
    const orders = await screen.findByRole('region', {
      name: 'Auftragsbestätigungen',
    });
    const row = within(orders).getByRole('listitem');
    fireEvent.click(
      within(row).getByRole('button', {
        name: 'Auftragsbestätigung AB-2030-0001 Rechnung erstellen',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Rechnung anlegen' }));
    expect(await screen.findByText(message)).toBeTruthy();
    cleanup();
  }
});

test('an invoice response without a valid version remains uncertain', async () => {
  const { calls } = setup({
    documents: [finalizedConfirmation],
    invoice: () =>
      Response.json({ ...invoiceDraft, version: null }, { status: 201 }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Rechnung erstellen',
    }),
  );
  const dialog = screen.getByRole('dialog', { name: 'Rechnung anlegen' });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Rechnung anlegen' }),
  );
  expect(
    await within(dialog).findByText(/Der Status der Rechnung ist unklar/),
  ).toBeTruthy();
  expect(
    within(dialog)
      .getByRole('button', { name: 'Rechnung anlegen' })
      .closest('fieldset')?.disabled,
  ).toBe(true);
  expect(calls.filter((call) => call.url.endsWith('/invoice'))).toHaveLength(1);
});

test('an invoice answer for another event is unclear and never listed', async () => {
  const { calls } = setup({
    documents: [finalizedConfirmation],
    invoice: () =>
      Response.json({ ...invoiceDraft, eventId: 'event-2' }, { status: 201 }),
  });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Rechnung erstellen',
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Rechnung anlegen' }));
  expect(
    await screen.findByText(
      'Der Status der Rechnung ist unklar. Bitte Dateien aktualisieren und vorhandene Rechnungen prüfen, bevor Sie erneut anlegen.',
    ),
  ).toBeTruthy();
  // The row was not shown as if it belonged to this event, and nothing retries.
  expect(screen.queryByRole('region', { name: 'Rechnungen' })).toBeNull();
  expect(calls.filter((call) => call.url.endsWith('/invoice'))).toHaveLength(1);
});

test('an invoice row names its source confirmation, its own kind and the open steps', async () => {
  setup({ documents: [finalizedConfirmation, invoiceDraft] });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const row = within(invoices).getByRole('listitem');
  // The source is the confirmation's own number, linked to its PDF.
  expect(within(row).getByText(/Aus Auftragsbestätigung/)).toBeTruthy();
  const source = within(row).getByRole('link', {
    name: 'Auftragsbestätigung AB-2030-0001 als PDF öffnen',
  });
  expect(source.getAttribute('href')).toBe('/api/v1/documents/doc-ab-1/pdf');
  // Its own actions are named as an invoice, not as an offer.
  expect(
    within(row).getByRole('button', { name: 'Rechnung Entwurf finalisieren' }),
  ).toBeTruthy();
  expect(
    within(row).getByRole('button', { name: 'Rechnung Entwurf bearbeiten' }),
  ).toBeTruthy();
  // An invoice is no offer: no deadline, no offer status.
  expect(within(row).queryByText(/Gültig bis/)).toBeNull();
  // The remaining gap is named instead of implying complete invoicing, and a
  // correction is described as its own document (BKP019.c2).
  // BKP019.c3.2: a final invoice exists now, so the card names the two roles of
  // one invoice and the one-invoice rule instead of a missing feature.
  expect(
    within(invoices).getByText(/als Standardrechnung oder als Schlussrechnung/),
  ).toBeTruthy();
  expect(
    within(invoices).getByText(
      /Auftragsbestätigung entsteht genau eine Rechnung/,
    ),
  ).toBeTruthy();
  expect(
    within(invoices).queryByText(
      /Eine Schlussrechnung ist noch nicht verfügbar/,
    ),
  ).toBeNull();
  expect(
    within(invoices).queryByText(
      /Anzahlungs- und Schlussrechnungen sind noch nicht/,
    ),
  ).toBeNull();
  expect(
    within(invoices).getByText(/sondern nur durch eine Rechnungskorrektur/),
  ).toBeTruthy();
});

// RG-07: the service day and the payment term are invoice fields. They are shown
// only where a value exists, and the due day only on a finalized document - a
// draft names the agreed term and leaves the day to the finalization.
test('the invoice dates are shown per kind and only where they are set', async () => {
  const finalizedInvoice = {
      ...invoiceFinal,
      serviceDate: '2030-10-25',
      paymentTermDays: 14,
      dueDate: '2030-11-10',
    },
    draftInvoice = {
      ...invoiceDraft,
      id: 'doc-re-2',
      serviceDate: null,
      paymentTermDays: 0,
      dueDate: null,
    },
    plainInvoice = { ...invoiceFinal, id: 'doc-re-3', number: 'RE-2030-0003' };
  setup({
    documents: [finalizedInvoice, draftInvoice, plainInvoice, finalized],
  });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const rows = within(invoices).getAllByRole('listitem');
  // The finalized invoice prints both values and the frozen due day.
  expect(within(rows[0]!).getByText(/Leistungsdatum/)).toBeTruthy();
  expect(within(rows[0]!).getByText('25.10.2030')).toBeTruthy();
  expect(
    within(rows[0]!).getByText(/Zahlungsziel 14 Tage, fällig/),
  ).toBeTruthy();
  expect(within(rows[0]!).getByText('10.11.2030')).toBeTruthy();
  // 0 days is "due immediately" and stays a real term, not an empty value.
  expect(within(rows[1]!).getByText(/Zahlungsziel 0 Tage/)).toBeTruthy();
  expect(within(rows[1]!).queryByText(/fällig/)).toBeNull();
  expect(within(rows[1]!).queryByText(/Leistungsdatum/)).toBeNull();
  // An invoice without dates shows no empty placeholder.
  expect(within(rows[2]!).queryByText(/Leistungsdatum/)).toBeNull();
  expect(within(rows[2]!).queryByText(/Zahlungsziel/)).toBeNull();
  // An offer owns none of them, and an invoice still prints no "Gültig bis".
  const offerRow = screen.getByText('AN-2030-0001').closest('li')!;
  expect(
    within(offerRow as HTMLElement).queryByText(/Leistungsdatum/),
  ).toBeNull();
  expect(
    within(offerRow as HTMLElement).queryByText(/Zahlungsziel/),
  ).toBeNull();
  expect(within(rows[0]!).queryByText(/Gültig bis/)).toBeNull();
});

// RG-07: the shared editor offers the two dates only for an invoice family draft,
// and a save carries exactly them; an offer keeps the body it always sent.
test('the shared editor shows the invoice dates only for an invoice and saves them', async () => {
  const { calls } = setup({ documents: [invoiceDraft, draft] });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const invoiceRow = within(invoices).getByRole('listitem');
  fireEvent.click(
    await within(invoiceRow).findByRole('button', {
      name: 'Rechnung Entwurf bearbeiten',
    }),
  );
  const serviceDay = await screen.findByLabelText(/Leistungsdatum/);
  fireEvent.change(serviceDay, { target: { value: '2030-10-25' } });
  fireEvent.change(screen.getByLabelText(/Zahlungsziel in Tagen/), {
    target: { value: '14' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await waitFor(() =>
    expect(calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
      serviceDate: '2030-10-25',
      paymentTermDays: 14,
    }),
  );
  // The same editor on the offer shows neither field - an offer has no invoice
  // day, and the server would refuse one.
  await screen.findByText('Änderungen gespeichert.');
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  const offerRow = screen
    .getByRole('button', { name: 'Angebot Entwurf bearbeiten' })
    .closest('li')!;
  fireEvent.click(
    within(offerRow as HTMLElement).getByRole('button', {
      name: 'Angebot Entwurf bearbeiten',
    }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Angebot bearbeiten' }),
  ).toBeTruthy();
  expect(screen.queryByLabelText(/Leistungsdatum/)).toBeNull();
  expect(screen.queryByLabelText(/Zahlungsziel in Tagen/)).toBeNull();
});

test('the invoice editor leaves bank details to the document layout when saving a legacy draft', async () => {
  const legacy = {
    ...invoiceDraft,
    bankAccount: 'Fiktive Bank\nIBAN DE00 0000',
  };
  const { calls } = setup({ documents: [legacy] });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Rechnung Entwurf bearbeiten' }),
  );
  await screen.findByRole('heading', { name: 'Rechnung bearbeiten' });
  expect(screen.queryByLabelText(/Bankverbindung/)).toBeNull();
  fireEvent.change(await screen.findByLabelText('Betreff'), {
    target: { value: 'Fiktiver Rechnungsbetreff' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  await screen.findByText('Änderungen gespeichert.');
  expect(calls.find((call) => call.method === 'PUT')?.body).not.toHaveProperty(
    'bankAccount',
  );
});

// BKP019.c3.1: the advance payment is a second explicit step on the same
// finalized confirmation. It never appears as a side effect of invoicing, and it
// never borrows the invoice wording.
test('only a finalized confirmation offers the deposit action', async () => {
  setup({ documents: [finalizedConfirmation] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  expect(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Anzahlung erstellen',
    }),
  ).toBeTruthy();
  // The invoice step is still there: the two are independent, not exclusive.
  expect(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Rechnung erstellen',
    }),
  ).toBeTruthy();
  // Nothing writes before the operator confirms the step.
  expect(row.querySelector('form')).toBeNull();
  cleanup();
  for (const entry of [
    confirmationDraft,
    acceptedOffer,
    finalized,
    depositDraft,
    invoiceFinal,
  ]) {
    setup({ documents: [entry] });
    const other = render(<EventDocuments {...props} />);
    await screen.findByText(/Angelegt am|Vom/);
    expect(
      screen.queryByRole('button', { name: /Anzahlung erstellen/ }),
    ).toBeNull();
    other.unmount();
    cleanup();
  }
});

test('the deposit picker includes only final confirmations from this event whose offer is not withdrawn', async () => {
  const secondConfirmation = {
      ...finalizedConfirmation,
      id: 'doc-ab-2',
      number: 'AB-2030-0002',
      sourceDocumentId: otherAcceptedOffer.id,
      version: 7,
    },
    withdrawnConfirmation = {
      ...finalizedConfirmation,
      id: 'doc-ab-withdrawn',
      number: 'AB-2030-0003',
      sourceDocumentId: 'doc-withdrawn',
    },
    otherEventConfirmation = {
      ...finalizedConfirmation,
      id: 'doc-ab-other-event',
      eventId: 'event-2',
      number: 'AB-2030-0004',
    };
  setup({
    documents: [
      acceptedOffer,
      otherAcceptedOffer,
      { ...acceptedOffer, id: 'doc-withdrawn', offerStatus: 'withdrawn' },
      finalizedConfirmation,
      secondConfirmation,
      withdrawnConfirmation,
      otherEventConfirmation,
      confirmationDraft,
    ],
  });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.change(await screen.findByLabelText('Dokumentenart'), {
    target: { value: 'deposit_invoice' },
  });
  const source = (await screen.findByLabelText(
    'Auftragsbestätigung',
  )) as HTMLSelectElement;
  expect(Array.from(source.options).map((option) => option.text)).toEqual([
    'Auftragsbestätigung AB-2030-0001',
    'Auftragsbestätigung AB-2030-0002',
  ]);
  expect(
    screen.queryByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0003 Anzahlung erstellen',
    }),
  ).toBeNull();
});

test('the deposit row action opens the source dialog and posts one selected version', async () => {
  const { calls } = setup({ documents: [finalizedConfirmation] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Anzahlung erstellen',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Anzahlungsrechnung anlegen',
  });
  expect(
    (within(dialog).getByLabelText('Auftragsbestätigung') as HTMLSelectElement)
      .value,
  ).toBe(finalizedConfirmation.id);
  expect(
    within(dialog).getByText(
      /Positionen .* auf den vereinbarten Anzahlungsbetrag/,
    ),
  ).toBeTruthy();
  expect(calls.some((call) => call.url.endsWith('/deposit-invoice'))).toBe(
    false,
  );
  // Several advances per order are legitimate, so the server has no duplicate
  // rule: the saving guard is what keeps a double click from writing two.
  const submit = within(dialog).getByRole('button', {
    name: 'Anzahlungsrechnung anlegen',
  });
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(
    await screen.findByText('Anzahlungsrechnung als Entwurf angelegt.'),
  ).toBeTruthy();
  expect(
    calls.filter((call) => call.url.endsWith('/deposit-invoice')),
  ).toHaveLength(1);
  expect(
    calls.find((call) => call.url.endsWith('/deposit-invoice')),
  ).toMatchObject({
    url: '/api/v1/documents/doc-ab-1/deposit-invoice',
    method: 'POST',
    body: { version: 2 },
    headers: { 'x-csrf-token': 'fictional-csrf' },
  });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Anzahlung erstellen',
    }),
  );
  // The new draft lands in its own card and names the confirmation it came from.
  const deposits = await screen.findByRole('region', {
    name: 'Anzahlungsrechnungen',
  });
  const source = within(deposits).getByRole('link', {
    name: 'Auftragsbestätigung AB-2030-0001 als PDF öffnen',
  });
  expect(source.getAttribute('href')).toBe('/api/v1/documents/doc-ab-1/pdf');
  expect(within(deposits).getByText(/Aus Auftragsbestätigung/)).toBeTruthy();
});

test('Escape closes the deposit source dialog and returns focus without a request', async () => {
  const { calls } = setup({ documents: [finalizedConfirmation] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Anzahlung erstellen',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Anzahlungsrechnung anlegen',
  });
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Anzahlung erstellen',
    }),
  );
  expect(dialog).toBeTruthy();
  expect(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Anzahlung erstellen',
    }),
  ).toBeTruthy();
  expect(calls.some((call) => call.url.endsWith('/deposit-invoice'))).toBe(
    false,
  );
});

test('an unclear deposit result blocks another post until an explicit list reload', async () => {
  const { calls } = setup({
    documents: [finalizedConfirmation],
    deposit: () => new Response(null, { status: 503 }),
  });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Anzahlung erstellen',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Anzahlungsrechnung anlegen',
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Anzahlungsrechnung anlegen' }),
  );
  expect(
    await within(dialog).findByText(/Status der Anzahlungsrechnung ist unklar/),
  ).toBeTruthy();
  expect(
    (
      within(dialog)
        .getByLabelText('Dokumentenart')
        .closest('fieldset') as HTMLFieldSetElement
    ).disabled,
  ).toBe(true);
  expect(
    calls.filter((call) => call.url.endsWith('/deposit-invoice')),
  ).toHaveLength(1);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Dateien aktualisieren' }),
  );
  expect(
    await within(dialog).findByText(/Liste aktualisiert.*Anzahlungen prüfen/),
  ).toBeTruthy();
  expect(
    (
      within(dialog)
        .getByLabelText('Dokumentenart')
        .closest('fieldset') as HTMLFieldSetElement
    ).disabled,
  ).toBe(false);
  expect(
    calls.filter((call) => call.url.endsWith('/deposit-invoice')),
  ).toHaveLength(1);
});

test('a saved deposit with a lost response appears after reload without a second post', async () => {
  const listedDocuments: unknown[] = [finalizedConfirmation],
    savedDeposit = { ...depositDraft, id: 'doc-az-saved-before-network-loss' },
    { calls } = setup({
      documents: listedDocuments,
      deposit: () => {
        listedDocuments.push(savedDeposit);
        return Promise.reject(new TypeError('connection lost'));
      },
    });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  fireEvent.click(
    within(orders).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Anzahlung erstellen',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Anzahlungsrechnung anlegen',
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Anzahlungsrechnung anlegen' }),
  );
  expect(
    await within(dialog).findByText(/Status der Anzahlungsrechnung ist unklar/),
  ).toBeTruthy();
  expect(
    calls.filter((call) => call.url.endsWith('/deposit-invoice')),
  ).toHaveLength(1);

  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Dateien aktualisieren' }),
  );
  expect(
    await within(dialog).findByText(/Liste aktualisiert.*Anzahlungen prüfen/),
  ).toBeTruthy();
  const deposits = await screen.findByRole('region', {
    name: 'Anzahlungsrechnungen',
  });
  expect(within(deposits).getByRole('listitem')).toBeTruthy();
  expect(
    calls.filter((call) => call.url.endsWith('/deposit-invoice')),
  ).toHaveLength(1);
});

test('an incomplete success response is treated as uncertain while the saved draft is reloaded', async () => {
  const listedDocuments: unknown[] = [finalizedConfirmation],
    savedDeposit = { ...depositDraft, id: 'doc-az-incomplete-response' },
    { calls } = setup({
      documents: listedDocuments,
      deposit: () => {
        listedDocuments.push(savedDeposit);
        return Response.json(
          { ...savedDeposit, eventId: 'event-2' },
          { status: 201 },
        );
      },
    });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  fireEvent.click(
    within(orders).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Anzahlung erstellen',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Anzahlungsrechnung anlegen',
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Anzahlungsrechnung anlegen' }),
  );
  expect(
    await within(dialog).findByText(
      /Anzahlungsrechnung angelegt, aber die Antwort war unklar/,
    ),
  ).toBeTruthy();
  const deposits = await screen.findByRole('region', {
    name: 'Anzahlungsrechnungen',
  });
  expect(within(deposits).getByRole('listitem')).toBeTruthy();
  expect(
    (
      within(dialog)
        .getByLabelText('Dokumentenart')
        .closest('fieldset') as HTMLFieldSetElement
    ).disabled,
  ).toBe(true);
  expect(
    calls.filter((call) => call.url.endsWith('/deposit-invoice')),
  ).toHaveLength(1);
});

test('a refused deposit is explained instead of retried', async () => {
  for (const [error, message] of [
    [
      'order_withdrawn',
      'Der Auftrag wurde zurückgezogen. Eine Anzahlungsrechnung ist nicht möglich.',
    ],
    [
      'number_not_configured',
      'Für Anzahlungsrechnungen ist kein Nummernkreis hinterlegt. Bitte in den Einstellungen anlegen.',
    ],
  ] as const) {
    const { calls } = setup({
      documents: [finalizedConfirmation],
      deposit: () => Response.json({ error }, { status: 409 }),
    });
    render(<EventDocuments {...props} />);
    const orders = await screen.findByRole('region', {
      name: 'Auftragsbestätigungen',
    });
    const row = within(orders).getByRole('listitem');
    fireEvent.click(
      within(row).getByRole('button', {
        name: 'Auftragsbestätigung AB-2030-0001 Anzahlung erstellen',
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Anzahlungsrechnung anlegen',
    });
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Anzahlungsrechnung anlegen',
      }),
    );
    expect(await screen.findByText(message)).toBeTruthy();
    expect(
      calls.filter((call) => call.url.endsWith('/deposit-invoice')),
    ).toHaveLength(1);
    cleanup();
  }
});

test('a finalized deposit shows its source, its payment state and the open gap', async () => {
  const { calls } = setup({
    documents: [finalizedConfirmation, depositPartiallyPaid],
  });
  render(<EventDocuments {...props} />);
  const deposits = await screen.findByRole('region', {
    name: 'Anzahlungsrechnungen',
  });
  const row = within(deposits).getByRole('listitem');
  expect(within(row).getByText('AZ-2030-0001')).toBeTruthy();
  // The source is the confirmation, linked to its PDF.
  expect(within(row).getByText(/Aus Auftragsbestätigung/)).toBeTruthy();
  expect(
    within(row)
      .getByRole('link', {
        name: 'Auftragsbestätigung AB-2030-0001 als PDF öffnen',
      })
      .getAttribute('href'),
  ).toBe('/api/v1/documents/doc-ab-1/pdf');
  // Money that arrived is derived, never written: the row only displays it.
  expect(within(row).getByText('Teilweise bezahlt')).toBeTruthy();
  expect(within(row).getByText(/Offener Betrag: 149,00 €/)).toBeTruthy();
  // A finalized deposit is corrected and paid, not edited.
  expect(
    within(row).getByRole('button', {
      name: 'Anzahlungsrechnung AZ-2030-0001 korrigieren',
    }),
  ).toBeTruthy();
  expect(
    within(row).getByRole('button', {
      name: 'Anzahlungsrechnung AZ-2030-0001 Zahlung erfassen',
    }),
  ).toBeTruthy();
  expect(
    within(row).queryByRole('button', { name: /Entwurf bearbeiten/ }),
  ).toBeNull();
  expect(
    within(row).getByRole('button', {
      name: 'Anzahlungsrechnung AZ-2030-0001 bereitstellen',
    }),
  ).toBeTruthy();
  // BKP019.c3.2: the netting exists now. A deposit stays its own claim, and the
  // final invoice takes the billed amount over - named, not implied away.
  expect(
    within(deposits).getByText(/Verrechnung übernimmt die Schlussrechnung/),
  ).toBeTruthy();
  expect(calls.some((call) => call.url.endsWith('/deposit-invoice'))).toBe(
    false,
  );
});

test('a deposit draft opens the shared editor under its own heading', async () => {
  setup({ documents: [finalizedConfirmation, depositDraft] });
  render(<EventDocuments {...props} />);
  const deposits = await screen.findByRole('region', {
    name: 'Anzahlungsrechnungen',
  });
  const row = within(deposits).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Anzahlungsrechnung Entwurf bearbeiten',
    }),
  );
  // The heading names the advance; neither the invoice nor the offer wording
  // may label it.
  expect(
    await screen.findByRole('heading', {
      name: 'Anzahlungsrechnung bearbeiten',
    }),
  ).toBeTruthy();
  expect(
    screen.queryByRole('heading', { name: 'Rechnung bearbeiten' }),
  ).toBeNull();
  expect(
    screen.queryByRole('heading', { name: 'Angebot bearbeiten' }),
  ).toBeNull();
  // The copied order is there, so the operator can cut it down to the advance.
  expect(
    ((await screen.findByLabelText('Einleitung')) as HTMLTextAreaElement).value,
  ).toBe('Anzahlung auf den Auftrag.');
});

// BKP019.c3.2: the final invoice is a third explicit step on the same finalized
// confirmation. DOC-CREATE-02-Rest: the row action opens the shared creation
// dialog, which names the copied positions and the netting that is frozen at
// finalization - nothing is written before the operator confirms it there.
test('only a finalized confirmation without an invoice offers the final invoice step', async () => {
  const { calls } = setup({ documents: [finalizedConfirmation] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  expect(row.querySelector('form')).toBeNull();
  // The standard invoice step is still there: the two are alternatives, not
  // replacements - the database allows exactly one of them per confirmation.
  expect(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Rechnung erstellen',
    }),
  ).toBeTruthy();
  expect(calls.some((call) => call.url.endsWith('/final-invoice'))).toBe(false);
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Schlussrechnung erstellen',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Schlussrechnung anlegen',
  });
  // The row action preselects its own confirmation; the version is the listed
  // row's version and is never typed in the dialog.
  expect(
    (within(dialog).getByLabelText('Auftragsbestätigung') as HTMLSelectElement)
      .value,
  ).toBe(finalizedConfirmation.id);
  expect(
    within(dialog).getByText(/Positionen werden in den Entwurf kopiert/),
  ).toBeTruthy();
  expect(
    within(dialog).getByText(/beim Finalisieren brutto verrechnet/),
  ).toBeTruthy();
  expect(
    within(dialog).getByText(/als Standardrechnung oder als Schlussrechnung/),
  ).toBeTruthy();
  expect(calls.some((call) => call.url.endsWith('/final-invoice'))).toBe(false);
  // One gesture writes once, even when the button is clicked twice.
  const submit = within(dialog).getByRole('button', {
    name: 'Schlussrechnung anlegen',
  });
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(
    await screen.findByText('Schlussrechnung als Entwurf angelegt.'),
  ).toBeTruthy();
  expect(
    calls.filter((call) => call.url.endsWith('/final-invoice')),
  ).toHaveLength(1);
  expect(
    calls.find((call) => call.url.endsWith('/final-invoice')),
  ).toMatchObject({
    url: '/api/v1/documents/doc-ab-1/final-invoice',
    method: 'POST',
    body: { version: finalizedConfirmation.version },
    headers: { 'x-csrf-token': 'fictional-csrf' },
  });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  // The one-invoice rule removes the row action after the write, so focus falls
  // back to the creation surface instead of a button that no longer exists.
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Dokument anlegen' }),
  );
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const created = within(invoices).getByRole('listitem');
  expect(within(created).getByText('Schlussrechnung')).toBeTruthy();
  cleanup();
  for (const entry of [
    confirmationDraft,
    acceptedOffer,
    finalized,
    depositDraft,
  ]) {
    setup({ documents: [entry] });
    const other = render(<EventDocuments {...props} />);
    await screen.findByText(/Angelegt am|Vom/);
    expect(
      screen.queryByRole('button', { name: /Schlussrechnung erstellen$/ }),
    ).toBeNull();
    other.unmount();
    cleanup();
  }
});

// The one-invoice rule is a database fact, so the screen explains it instead of
// offering a step that can only end in a 409.
test('a confirmation that already carries an invoice offers no second one', async () => {
  setup({ documents: [finalizedConfirmation, invoiceDraft] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  expect(
    within(row).queryByRole('button', { name: /Rechnung erstellen$/ }),
  ).toBeNull();
  expect(
    within(row).queryByRole('button', { name: /Schlussrechnung erstellen$/ }),
  ).toBeNull();
  expect(within(row).getByText(/trägt bereits eine Rechnung/)).toBeTruthy();
  // A deposit is independent of that rule and stays offered.
  expect(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Anzahlung erstellen',
    }),
  ).toBeTruthy();
  // DOC-CREATE-02-Rest: the dialog names the missing source instead of offering
  // a submit that can only end in the one-invoice refusal.
  fireEvent.click(screen.getByRole('button', { name: 'Dokument anlegen' }));
  fireEvent.change(await screen.findByLabelText('Dokumentenart'), {
    target: { value: 'final_invoice' },
  });
  const dialog = screen.getByRole('dialog', {
    name: 'Schlussrechnung anlegen',
  });
  expect(
    within(dialog).getByText(
      'Keine geeignete Auftragsbestätigung ohne Rechnung vorhanden',
    ),
  ).toBeTruthy();
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Schlussrechnung anlegen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});

test('the final invoice step warns when the advances exceed the order', async () => {
  // 260,00 EUR billed in advance against a 249,00 EUR order. Finalizing would be
  // refused, so the step says it before the operator clicks - creating the draft
  // stays possible, because only the finalization is guarded.
  const overBilled = {
      ...depositFinal,
      id: 'doc-az-2',
      number: 'AZ-2030-0002',
      grossMinor: 26000,
      openMinor: 26000,
    },
    atLimit = {
      ...depositFinal,
      id: 'doc-az-3',
      number: 'AZ-2030-0003',
      grossMinor: 24900,
    };
  setup({ documents: [finalizedConfirmation, overBilled] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  expect(within(row).getByText(/übersteigen den Auftrag/)).toBeTruthy();
  expect(
    within(row).getByText(
      /Bitte die Anzahlungen vor dem Finalisieren per Korrektur reduzieren/,
    ),
  ).toBeTruthy();
  // The step stays offered: the guard bites at the finalization, not here.
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Schlussrechnung erstellen',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Schlussrechnung anlegen',
  });
  expect(
    within(dialog).getByRole('button', {
      name: 'Schlussrechnung anlegen',
    }),
  ).toBeTruthy();
  expect(within(row).getByText(/übersteigen den Auftrag/)).toBeTruthy();
  cleanup();

  // Exactly at the claim there is nothing to warn about.
  setup({ documents: [finalizedConfirmation, atLimit] });
  render(<EventDocuments {...props} />);
  const fitting = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  expect(
    within(within(fitting).getByRole('listitem')).queryByText(
      /übersteigen den Auftrag/,
    ),
  ).toBeNull();
  cleanup();

  // A second advance tips the same order over that claim again.
  setup({ documents: [finalizedConfirmation, atLimit, overBilled] });
  render(<EventDocuments {...props} />);
  const again = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  expect(
    within(within(again).getByRole('listitem')).getByText(
      /übersteigen den Auftrag/,
    ),
  ).toBeTruthy();
  cleanup();

  // A debit note on the confirmation raises the claim, so the warning goes away
  // without touching a single advance.
  setup({
    documents: [
      finalizedConfirmation,
      overBilled,
      {
        ...correctionDraft,
        id: 'doc-ko-2',
        number: 'KO-2030-0002',
        state: 'final' as const,
        finalizedAt: '2030-10-26T10:28:00Z',
        grossMinor: 1100,
        sourceDocumentId: 'doc-ab-1',
        sourceNumber: 'AB-2030-0001',
        correctionDirection: 'debit' as const,
      },
    ],
  });
  render(<EventDocuments {...props} />);
  const raised = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  expect(
    within(within(raised).getByRole('listitem')).queryByText(
      /übersteigen den Auftrag/,
    ),
  ).toBeNull();
});

// BKP019.c3.2c: the pre-warning must read the same corrected claims the server
// reads - `gross + debits - credits` per advance. Otherwise the hint would name
// a remedy ("per Korrektur reduzieren") that does not move the amount it shows.
test('the advance warning follows the corrected claims of the advances', async () => {
  const overBilled = {
      ...depositFinal,
      id: 'doc-az-2',
      number: 'AZ-2030-0002',
      grossMinor: 26000,
      openMinor: 26000,
    },
    creditOnAdvance = {
      ...correctionDraft,
      id: 'doc-ko-3',
      number: 'KO-2030-0003',
      state: 'final' as const,
      finalizedAt: '2030-10-26T10:29:00Z',
      grossMinor: 1100,
      sourceDocumentId: 'doc-az-2',
      sourceNumber: 'AZ-2030-0002',
      correctionDirection: 'credit' as const,
    };
  const warning = async () => {
    const orders = await screen.findByRole('region', {
      name: 'Auftragsbestätigungen',
    });
    return within(within(orders).getByRole('listitem')).queryByText(
      /übersteigen den Auftrag/,
    );
  };
  // 260,00 EUR advance, 11,00 EUR credited on that advance: 249,00 EUR left, so
  // the order is covered again and the warning disappears.
  setup({ documents: [finalizedConfirmation, overBilled, creditOnAdvance] });
  render(<EventDocuments {...props} />);
  expect(await warning()).toBeNull();
  cleanup();

  // One cent less credited leaves 250,00 EUR and tips the same order over the
  // claim again - the warning reacts to the amount, not to the existence of a
  // correction.
  setup({
    documents: [
      finalizedConfirmation,
      overBilled,
      { ...creditOnAdvance, grossMinor: 1099 },
    ],
  });
  render(<EventDocuments {...props} />);
  expect(await warning()).toBeTruthy();
  cleanup();

  // A draft correction is no claim yet: it moves nothing, exactly like on the
  // server.
  setup({
    documents: [
      finalizedConfirmation,
      overBilled,
      { ...creditOnAdvance, state: 'draft' as const, finalizedAt: null },
    ],
  });
  render(<EventDocuments {...props} />);
  expect(await warning()).toBeTruthy();
});

test('the final invoice row names its role, its source and the settled advances', async () => {
  setup({ documents: [finalizedConfirmation, finalInvoiceFinal] });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const row = within(invoices).getByRole('listitem');
  // The role is visible next to the number, and the source stays linked.
  expect(within(row).getByText('Schlussrechnung')).toBeTruthy();
  expect(within(row).getByText('RE-2030-0002')).toBeTruthy();
  expect(within(row).getByText(/Aus Auftragsbestätigung/)).toBeTruthy();
  expect(
    within(row)
      .getByRole('link', {
        name: 'Auftragsbestätigung AB-2030-0001 als PDF öffnen',
      })
      .getAttribute('href'),
  ).toBe('/api/v1/documents/doc-ab-1/pdf');
  // The three settlement values are named: what was netted, what arrived on it
  // and what is still open. The gross stays the order's own.
  expect(
    within(row).getByText(/Anzahlungen verrechnet: 100,00 €/),
  ).toBeTruthy();
  expect(within(row).getByText(/davon geleistet: 40,00 €/)).toBeTruthy();
  expect(within(row).getByText('Offen')).toBeTruthy();
  expect(within(row).getByText(/Offener Betrag: 149,00 €/)).toBeTruthy();
  // A final invoice is paid, corrected and printed like any other claim - only
  // its wording names the role.
  expect(
    within(row).getByRole('button', {
      name: 'Schlussrechnung RE-2030-0002 Zahlung erfassen',
    }),
  ).toBeTruthy();
  expect(
    within(row).getByRole('button', {
      name: 'Schlussrechnung RE-2030-0002 korrigieren',
    }),
  ).toBeTruthy();
  expect(
    within(row).getByRole('button', {
      name: 'Schlussrechnung RE-2030-0002 bereitstellen',
    }),
  ).toBeTruthy();
});

// BKP019.c3.2: every rejection of the new step has its own wording, an unclear
// answer blocks the next creation until the list is read again, and Escape
// closes the dialog without a write.
test('a rejected, unclear or cancelled final invoice never writes twice', async () => {
  for (const [error, message] of [
    [
      'order_withdrawn',
      'Der Auftrag wurde zurückgezogen. Eine Schlussrechnung ist nicht möglich.',
    ],
    [
      'invalid_kind',
      'Nur eine finalisierte Auftragsbestätigung lässt sich als Schlussrechnung abrechnen.',
    ],
    [
      'conflict',
      'Der Stand wurde geändert. Bitte Liste aktualisieren, dann erneut wählen.',
    ],
  ] as const) {
    setup({
      documents: [finalizedConfirmation],
      finalInvoice: () => Response.json({ error }, { status: 409 }),
    });
    render(<EventDocuments {...props} />);
    const orders = await screen.findByRole('region', {
      name: 'Auftragsbestätigungen',
    });
    const row = within(orders).getByRole('listitem');
    fireEvent.click(
      within(row).getByRole('button', {
        name: 'Auftragsbestätigung AB-2030-0001 Schlussrechnung erstellen',
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Schlussrechnung anlegen',
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Schlussrechnung anlegen' }),
    );
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Rechnungen' })).toBeNull();
    cleanup();
  }
  // An answer that does not describe a draft of this event is unclear. It stays
  // a blocked dialog: a second create is only possible after the list was read.
  const unclear = setup({
    documents: [finalizedConfirmation],
    finalInvoice: () =>
      Response.json(
        { ...finalInvoiceDraft, eventId: 'event-2' },
        { status: 201 },
      ),
  });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Schlussrechnung erstellen',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Schlussrechnung anlegen',
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Schlussrechnung anlegen' }),
  );
  expect(
    await within(dialog).findByText(
      'Schlussrechnung angelegt, aber die Antwort war unklar. Bitte Dateien erneut laden.',
    ),
  ).toBeTruthy();
  const fieldset = within(dialog)
    .getByLabelText('Dokumentenart')
    .closest('fieldset') as HTMLFieldSetElement;
  expect(fieldset.disabled).toBe(true);
  expect(
    unclear.calls.filter((call) => call.url.endsWith('/final-invoice')),
  ).toHaveLength(1);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Dateien aktualisieren' }),
  );
  expect(
    await within(dialog).findByText(
      /Liste aktualisiert. Bitte prüfen Sie vorhandene Rechnungen/,
    ),
  ).toBeTruthy();
  expect(fieldset.disabled).toBe(false);
  expect(screen.queryByRole('region', { name: 'Rechnungen' })).toBeNull();
  cleanup();
  // Escape returns to the plain row and writes nothing.
  const { calls } = setup({ documents: [finalizedConfirmation] });
  render(<EventDocuments {...props} />);
  const ordersAgain = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const rowAgain = within(ordersAgain).getByRole('listitem');
  fireEvent.click(
    within(rowAgain).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Schlussrechnung erstellen',
    }),
  );
  await screen.findByRole('dialog', { name: 'Schlussrechnung anlegen' });
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(
    within(rowAgain).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Schlussrechnung erstellen',
    }),
  );
  expect(calls.some((call) => call.url.endsWith('/final-invoice'))).toBe(false);
});

test('a duplicate final invoice is explained and never listed twice', async () => {
  setup({
    documents: [finalizedConfirmation],
    finalInvoice: () => Response.json({ error: 'duplicate' }, { status: 409 }),
  });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 Schlussrechnung erstellen',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Schlussrechnung anlegen',
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Schlussrechnung anlegen' }),
  );
  expect(
    await screen.findByText(
      'Für diese Auftragsbestätigung gibt es bereits eine Rechnung.',
    ),
  ).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Rechnungen' })).toBeNull();
});

// BKP019.c2: a finalized invoice is corrected by its own follow-up document. The
// row action opens the shared creation dialog, which asks once for the direction
// and never touches the invoice itself. DOC-CREATE-02-Rest: a finalized order
// confirmation is a correctable claim too, through the same dialog.
test('only a finalized claim offers the correction action', async () => {
  setup({ documents: [invoiceFinal] });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const row = within(invoices).getByRole('listitem');
  expect(
    within(row).getByRole('button', {
      name: 'Rechnung RE-2030-0001 korrigieren',
    }),
  ).toBeTruthy();
  // Nothing writes before the operator opens and confirms the step.
  expect(row.querySelector('form')).toBeNull();
  cleanup();
  // A finalized confirmation is corrected the same way, in the same dialog.
  setup({ documents: [finalizedConfirmation] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  expect(
    within(within(orders).getByRole('listitem')).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 korrigieren',
    }),
  ).toBeTruthy();
  cleanup();
  // A draft, a finalized offer and a draft confirmation are no sources at all.
  for (const entry of [invoiceDraft, confirmationDraft, finalized]) {
    setup({ documents: [entry] });
    const other = render(<EventDocuments {...props} />);
    await screen.findByText(/Angelegt am|Vom/);
    expect(screen.queryByRole('button', { name: /korrigieren$/ })).toBeNull();
    other.unmount();
    cleanup();
  }
});

test('the correction dialog asks for a source and a direction', async () => {
  const { calls } = setup({ documents: [invoiceFinal] });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const row = within(invoices).getByRole('listitem');
  // The derived state and the open amount are visible before anything happens.
  expect(within(row).getByText('Nicht storniert')).toBeTruthy();
  expect(within(row).getByText(/Noch kreditierbar: 249,00 €/)).toBeTruthy();
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Rechnung RE-2030-0001 korrigieren',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Rechnungskorrektur anlegen',
  });
  // The row action preselects its own claim; the version comes from the row.
  expect(
    (within(dialog).getByLabelText('Quellbeleg') as HTMLSelectElement).value,
  ).toBe(invoiceFinal.id);
  const direction = within(dialog).getByLabelText(
    'Richtung',
  ) as HTMLSelectElement;
  // The default direction is the credit note; the operator can switch it.
  expect(direction.value).toBe('credit');
  expect(
    within(dialog).getByText('Gutschrift (mindert den Betrag)'),
  ).toBeTruthy();
  expect(
    within(dialog).getByText('Lastschrift (erhöht den Betrag)'),
  ).toBeTruthy();
  expect(calls.some((call) => call.url.endsWith('/correction'))).toBe(false);
  fireEvent.change(direction, { target: { value: 'debit' } });
  const submit = within(dialog).getByRole('button', {
    name: 'Korrektur anlegen',
  });
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(
    await screen.findByText('Rechnungskorrektur als Entwurf angelegt.'),
  ).toBeTruthy();
  // Exactly the two facts the server cannot guess are sent, once.
  expect(calls.filter((call) => call.url.endsWith('/correction'))).toHaveLength(
    1,
  );
  expect(calls.find((call) => call.url.endsWith('/correction'))).toMatchObject({
    url: '/api/v1/documents/doc-re-1/correction',
    method: 'POST',
    body: { version: 2, direction: 'debit' },
    headers: { 'x-csrf-token': 'fictional-csrf' },
  });
  const editor = await screen.findByRole('region', {
    name: 'Rechnungskorrektur bearbeiten',
  });
  // CI-FLAKE-03: the editor region appears before its fetched content; wait
  // for the field instead of racing the load.
  expect(await within(editor).findByLabelText('Betreff')).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(
    screen.getByRole('button', {
      name: 'Rechnung RE-2030-0001 korrigieren',
    }),
  );
  const corrections = await screen.findByRole('region', {
    name: 'Rechnungskorrekturen',
  });
  const correctionRow = within(corrections).getByRole('listitem');
  // The correction names the invoice it corrects, as a real link.
  expect(within(correctionRow).getByText(/Korrektur zu/)).toBeTruthy();
  expect(
    within(correctionRow)
      .getByRole('link', { name: 'Beleg RE-2030-0001 als PDF öffnen' })
      .getAttribute('href'),
  ).toBe('/api/v1/documents/doc-re-1/pdf');
});

test('a correction created from the general picker remains in the document list', async () => {
  setup({ documents: [invoiceFinal] });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Dokument anlegen' }),
  );
  fireEvent.change(screen.getByLabelText('Dokumentenart'), {
    target: { value: 'correction' },
  });
  const dialog = await screen.findByRole('dialog', {
    name: 'Rechnungskorrektur anlegen',
  });
  fireEvent.change(within(dialog).getByLabelText('Quellbeleg'), {
    target: { value: invoiceFinal.id },
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Korrektur anlegen' }),
  );
  const corrections = await screen.findByRole('region', {
    name: 'Rechnungskorrekturen',
  });
  expect(
    within(corrections).getByRole('button', {
      name: 'Rechnungskorrektur Entwurf bearbeiten',
    }),
  ).toBeTruthy();
  expect(
    screen.queryByRole('region', { name: 'Rechnungskorrektur bearbeiten' }),
  ).toBeNull();
});

// DOC-CREATE-02-Rest: a finalized order confirmation is a correction source of
// its own. The dialog offers exactly that claim, never the offer behind it, and
// posts its listed version with the chosen direction.
test('a finalized confirmation is a correction source of its own', async () => {
  const { calls } = setup({ documents: [finalizedConfirmation] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  fireEvent.click(
    within(orders).getByRole('button', {
      name: 'Auftragsbestätigung AB-2030-0001 korrigieren',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Rechnungskorrektur anlegen',
  });
  const source = within(dialog).getByLabelText(
    'Quellbeleg',
  ) as HTMLSelectElement;
  expect(source.value).toBe(finalizedConfirmation.id);
  expect(Array.from(source.options).map((option) => option.value)).toEqual([
    finalizedConfirmation.id,
  ]);
  expect(
    within(dialog).getByText(/als Lastschrift erhöht sie ihn/),
  ).toBeTruthy();
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Korrektur anlegen' }),
  );
  expect(
    await screen.findByText('Rechnungskorrektur als Entwurf angelegt.'),
  ).toBeTruthy();
  expect(calls.filter((call) => call.url.endsWith('/correction'))).toHaveLength(
    1,
  );
  expect(calls.find((call) => call.url.endsWith('/correction'))).toMatchObject({
    url: '/api/v1/documents/doc-ab-1/correction',
    method: 'POST',
    body: { version: finalizedConfirmation.version, direction: 'credit' },
  });
});

test('the correction picker offers only finalized claims of this event', async () => {
  setup({
    documents: [
      finalizedConfirmation,
      invoiceFinal,
      depositFinal,
      invoiceDraft,
      confirmationDraft,
      finalized,
      { ...invoiceFinal, id: 'foreign', eventId: 'event-2' },
    ],
  });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.change(screen.getByLabelText('Dokumentenart'), {
    target: { value: 'correction' },
  });
  const dialog = screen.getByRole('dialog', {
    name: 'Rechnungskorrektur anlegen',
  });
  const source = within(dialog).getByLabelText(
    'Quellbeleg',
  ) as HTMLSelectElement;
  // The three finalized claims of this event, in list order. A draft, an offer
  // and a foreign event are never correctable sources.
  expect(Array.from(source.options).map((option) => option.text)).toEqual([
    'Auftragsbestätigung AB-2030-0001',
    'Rechnung RE-2030-0001',
    'Anzahlungsrechnung AZ-2030-0001',
  ]);
  expect(
    within(dialog).getByText(
      /Gutschrift mindert sie den Betrag, als Lastschrift erhöht sie ihn/,
    ),
  ).toBeTruthy();
});

test('an unclear correction result blocks another post until the list is read again', async () => {
  const { calls } = setup({
    documents: [invoiceFinal],
    correction: () =>
      Response.json(
        { ...correctionDraft, eventId: 'event-2' },
        { status: 201 },
      ),
  });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  fireEvent.click(
    within(invoices).getByRole('button', {
      name: 'Rechnung RE-2030-0001 korrigieren',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Rechnungskorrektur anlegen',
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Korrektur anlegen' }),
  );
  expect(
    await within(dialog).findByText(
      'Rechnungskorrektur angelegt, aber die Antwort war unklar. Bitte Dateien erneut laden.',
    ),
  ).toBeTruthy();
  const fieldset = within(dialog)
    .getByLabelText('Dokumentenart')
    .closest('fieldset') as HTMLFieldSetElement;
  expect(fieldset.disabled).toBe(true);
  expect(calls.filter((call) => call.url.endsWith('/correction'))).toHaveLength(
    1,
  );
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Dateien aktualisieren' }),
  );
  expect(
    await within(dialog).findByText(
      /Liste aktualisiert. Bitte prüfen Sie vorhandene Korrekturen/,
    ),
  ).toBeTruthy();
  expect(fieldset.disabled).toBe(false);
  expect(calls.filter((call) => call.url.endsWith('/correction'))).toHaveLength(
    1,
  );
});

test('Escape closes the correction dialog and returns focus without a request', async () => {
  const { calls } = setup({ documents: [invoiceFinal] });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const row = within(invoices).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Rechnung RE-2030-0001 korrigieren',
    }),
  );
  await screen.findByRole('dialog', { name: 'Rechnungskorrektur anlegen' });
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(
    within(row).getByRole('button', {
      name: 'Rechnung RE-2030-0001 korrigieren',
    }),
  );
  expect(calls.some((call) => call.url.endsWith('/correction'))).toBe(false);
});

test('a fully credited invoice warns before a second credit', async () => {
  setup({
    documents: [
      { ...invoiceFinal, correctionState: 'full' as const, remainingCredit: 0 },
    ],
  });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const row = within(invoices).getByRole('listitem');
  // RG-08 reads "storniert" from the derived state, not from a rewritten row.
  expect(within(row).getByText('Storniert')).toBeTruthy();
  expect(within(row).getByText(/Noch kreditierbar: 0,00 €/)).toBeTruthy();
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Rechnung RE-2030-0001 korrigieren',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Rechnungskorrektur anlegen',
  });
  // The guard is the server's; the dialog says so before the round trip.
  expect(within(dialog).getByRole('alert').textContent).toContain(
    'bereits vollständig gutgeschrieben',
  );
});

test('a refused settlement explains what can be checked in the draft', async () => {
  const { calls } = setup({
    documents: [finalizedConfirmation, finalInvoiceDraft],
    finalize: () =>
      Response.json({ error: 'deposits_exceed_order' }, { status: 409 }),
  });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  fireEvent.click(
    within(invoices).getByRole('button', { name: /Entwurf finalisieren/ }),
  );
  expect(
    await screen.findByText(
      'Die Anzahlungen übersteigen den Auftrags- oder Rechnungsbetrag. Bitte Rechnungspositionen prüfen oder die Anzahlungen per Korrektur reduzieren.',
    ),
  ).toBeTruthy();
  expect(calls.filter((call) => call.url.endsWith('/finalize'))).toHaveLength(
    1,
  );
});

test('a refused credit is explained instead of retried', async () => {
  const { calls } = setup({
    documents: [invoiceFinal],
    correction: () =>
      Response.json({ error: 'credit_exceeds_invoice' }, { status: 409 }),
  });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const row = within(invoices).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Rechnung RE-2030-0001 korrigieren',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Rechnungskorrektur anlegen',
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Korrektur anlegen' }),
  );
  expect(
    await screen.findByText(
      'Die Gutschrift übersteigt den Rechnungsbetrag. Bitte Betrag prüfen.',
    ),
  ).toBeTruthy();
  // One request, no silent retry, and no invented correction row.
  expect(calls.filter((call) => call.url.endsWith('/correction'))).toHaveLength(
    1,
  );
  expect(
    screen.queryByRole('region', { name: 'Rechnungskorrekturen' }),
  ).toBeNull();
});

test('a partially credited invoice derives its state and its open amount', async () => {
  setup({
    documents: [
      {
        ...invoiceFinal,
        correctionState: 'partial' as const,
        remainingCredit: 10000,
      },
      correctionDraft,
    ],
  });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  expect(within(invoices).getByText('Teilweise storniert')).toBeTruthy();
  expect(
    within(invoices).getByText(/Noch kreditierbar: 100,00 €/),
  ).toBeTruthy();
  // The correction stays its own draft: finalizing it gets its own number.
  const corrections = await screen.findByRole('region', {
    name: 'Rechnungskorrekturen',
  });
  expect(
    within(corrections).getByRole('button', {
      name: 'Rechnungskorrektur Entwurf finalisieren',
    }),
  ).toBeTruthy();
  expect(
    within(corrections).getByText(/als Gutschrift mindert sie/),
  ).toBeTruthy();
});

test('an invoice draft opens the shared editor with its own texts', async () => {
  setup({ documents: [invoiceDraft] });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const row = within(invoices).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', { name: 'Rechnung Entwurf bearbeiten' }),
  );
  // The invoice keeps exactly the heading it had before the correction became
  // editable - the new kind must not relabel it.
  expect(
    await screen.findByRole('heading', { name: 'Rechnung bearbeiten' }),
  ).toBeTruthy();
  expect(
    screen.queryByRole('heading', {
      name: 'Rechnungskorrektur bearbeiten',
    }),
  ).toBeNull();
  const editor = await screen.findByLabelText('Einleitung');
  expect((editor as HTMLTextAreaElement).value).toBe(
    'Vielen Dank für Ihren Auftrag.',
  );
});

// BKP019.c2b: a correction draft is correctable in the same editor, under its
// own heading. The position text - the part the correction actually exists for -
// is what the write carries; the amount stays a positive magnitude.
test('a correction draft opens the shared editor under its own heading and saves its position text', async () => {
  const confirm = vi.fn(() => false);
  vi.stubGlobal('confirm', confirm);
  const { calls } = setup({ documents: [invoiceFinal, correctionDraft] });
  render(<EventDocuments {...props} />);
  const corrections = await screen.findByRole('region', {
    name: 'Rechnungskorrekturen',
  });
  const row = within(corrections).getByRole('listitem');
  // Nothing opens on its own: the editor appears only when asked for.
  expect(within(row).queryByRole('heading')).toBeNull();
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Rechnungskorrektur Entwurf bearbeiten',
    }),
  );
  expect(
    await screen.findByRole('heading', {
      name: 'Rechnungskorrektur bearbeiten',
    }),
  ).toBeTruthy();
  // No other kind's heading labels the correction.
  expect(
    screen.queryByRole('heading', { name: 'Rechnung bearbeiten' }),
  ).toBeNull();
  expect(
    screen.queryByRole('heading', { name: 'Angebot bearbeiten' }),
  ).toBeNull();
  const description = (await screen.findByLabelText(
    'Beschreibung',
  )) as HTMLInputElement;
  expect(description.value).toBe('Fiktives Fotobox-Paket');
  fireEvent.change(description, {
    target: {
      value: 'Fiktive Korrekturposition nach Rücksprache mit dem Kunden',
    },
  });
  // Leaving a changed correction asks with the correction's own wording.
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  expect(confirm).toHaveBeenCalledWith(
    'Ungespeicherte Änderungen an der Rechnungskorrektur verwerfen?',
  );
  expect(
    screen.getByRole('heading', {
      name: 'Rechnungskorrektur bearbeiten',
    }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  expect(await screen.findByText('Änderungen gespeichert.')).toBeTruthy();
  const writes = calls.filter((call) => call.method === 'PUT');
  // Exactly the correction is written; the invoice it corrects is not.
  expect(writes).toHaveLength(1);
  expect(writes[0]!.url).toBe('/api/v1/documents/doc-ko-1/draft');
  expect(writes[0]!.headers).toMatchObject({
    'content-type': 'application/json',
    'x-csrf-token': 'fictional-csrf',
  });
  expect(writes[0]!.body).toMatchObject({
    version: 1,
    subject: 'Rechnungskorrektur für {{contact}}',
    introText: 'Vielen Dank für Ihren Auftrag.',
    outroText: 'Freundliche Grüße',
    validityDays: 14,
  });
  const lines = (
    writes[0]!.body as {
      lines: {
        description: string;
        unitPriceMinor: number;
        quantity: number;
      }[];
    }
  ).lines;
  expect(lines).toHaveLength(1);
  expect(lines[0]!.description).toBe(
    'Fiktive Korrekturposition nach Rücksprache mit dem Kunden',
  );
  // A credit is a direction, never a negative price.
  expect(lines[0]!.unitPriceMinor).toBe(24900);
  expect(lines[0]!.quantity).toBe(1);
  expect(
    calls.some(
      (call) => call.method === 'PUT' && call.url.includes('doc-re-1'),
    ),
  ).toBe(false);
  // Closing an unchanged correction returns to the row without a question.
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(
    screen.queryByRole('heading', {
      name: 'Rechnungskorrektur bearbeiten',
    }),
  ).toBeNull();
  expect(
    screen.getByRole('button', {
      name: 'Rechnungskorrektur Entwurf bearbeiten',
    }),
  ).toBeTruthy();
});

// BKP019.b2: a confirmation draft is correctable in the same editor an offer
// draft uses. Its heading names it, and the saved texts are its own.
test('a confirmation draft opens the shared editor under its own heading and saves its texts', async () => {
  const { calls } = setup({ documents: [confirmationDraft] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  // Nothing opens on its own: the editor appears only when asked for.
  expect(within(row).queryByRole('heading')).toBeNull();
  fireEvent.click(
    within(row).getByRole('button', {
      name: 'Auftragsbestätigung Entwurf bearbeiten',
    }),
  );
  expect(
    await screen.findByRole('heading', {
      name: 'Auftragsbestätigung bearbeiten',
    }),
  ).toBeTruthy();
  // The offer heading of the shared editor is never shown for a confirmation.
  expect(
    screen.queryByRole('heading', { name: 'Angebot bearbeiten' }),
  ).toBeNull();
  const intro = (await screen.findByLabelText(
    'Einleitung',
  )) as HTMLTextAreaElement;
  expect(intro.value).toBe('Vielen Dank für Ihren Auftrag.');
  expect((screen.getByLabelText('Betreff') as HTMLInputElement).value).toBe(
    'Auftragsbestätigung für {{contact}}',
  );
  fireEvent.change(intro, {
    target: { value: 'Guten Tag, wir bestätigen Ihren Auftrag verbindlich.' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
  expect(await screen.findByText('Änderungen gespeichert.')).toBeTruthy();
  const writes = calls.filter((call) => call.method === 'PUT');
  // Exactly the confirmation is written; the offer draft of the event is not.
  expect(writes).toHaveLength(1);
  expect(writes[0]!.url).toBe('/api/v1/documents/doc-ab-1/draft');
  expect(writes[0]!.headers).toMatchObject({
    'content-type': 'application/json',
    'x-csrf-token': 'fictional-csrf',
  });
  expect(writes[0]!.body).toMatchObject({
    version: 1,
    subject: 'Auftragsbestätigung für {{contact}}',
    introText: 'Guten Tag, wir bestätigen Ihren Auftrag verbindlich.',
    outroText: 'Freundliche Grüße',
    validityDays: 14,
  });
  expect((writes[0]!.body as { lines: unknown[] }).lines).toHaveLength(1);
  expect(
    calls.some((call) => call.url === '/api/v1/documents/doc-1/draft'),
  ).toBe(false);
  // Closing returns to the row exactly like the offer editor does.
  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  expect(
    screen.queryByRole('heading', {
      name: 'Auftragsbestätigung bearbeiten',
    }),
  ).toBeNull();
  expect(
    screen.getByRole('button', {
      name: 'Auftragsbestätigung Entwurf bearbeiten',
    }),
  ).toBeTruthy();
});

// BKP019.b2: the offer draft keeps its own wording and its own heading.
test('an offer draft keeps the offer heading and wording', async () => {
  setup();
  render(<EventDocuments {...props} />);
  const offers = await screen.findByRole('region', { name: 'Angebote' });
  const row = within(offers).getByRole('listitem');
  fireEvent.click(
    within(row).getByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Angebot bearbeiten' }),
  ).toBeTruthy();
  expect(
    screen.queryByRole('heading', {
      name: 'Auftragsbestätigung bearbeiten',
    }),
  ).toBeNull();
  expect((screen.getByLabelText('Betreff') as HTMLInputElement).value).toBe(
    'Angebot für {{contact}}',
  );
});

test('opening an offer draft replaces the document list and closing restores focus', async () => {
  const { calls } = setup({ documents: [draft, invoiceFinal] });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Angebot Entwurf bearbeiten' }),
  );

  await screen.findByRole('heading', { name: 'Angebot bearbeiten' });
  expect(screen.queryByRole('region', { name: 'Angebote' })).toBeNull();
  expect(screen.queryByRole('region', { name: 'Rechnungen' })).toBeNull();

  fireEvent.click(
    screen.getByRole('button', { name: 'Dateien – Bearbeitung schließen' }),
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot Entwurf bearbeiten',
  });
  expect(document.activeElement).toBe(trigger);
  expect(screen.getByRole('region', { name: 'Rechnungen' })).toBeTruthy();
  expect(
    screen.queryByRole('heading', { name: 'Angebot bearbeiten' }),
  ).toBeNull();
  expect(calls.every((call) => call.method === 'GET')).toBe(true);
});

test('a refused or unanswered confirmation is explained and never invented', async () => {
  // One confirmation attempt against a controlled answer, then teardown.
  const attempt = async (answer: () => Response) => {
    setup({ documents: [acceptedOffer], orderConfirmation: answer });
    const view = render(<EventDocuments {...props} />);
    const row = (await screen.findByText('Angenommen')).closest(
      'li',
    ) as HTMLElement;
    fireEvent.click(
      within(row).getByRole('button', {
        name: 'Angebot AN-2030-0001 Auftragsbestätigung erstellen',
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Auftragsbestätigung anlegen',
    });
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Auftragsbestätigung anlegen',
      }),
    );
    return view;
  };
  let view = await attempt(() =>
    Response.json({ error: 'offer_not_accepted' }, { status: 409 }),
  );
  expect(
    await screen.findByText(
      'Nur ein angenommenes Angebot lässt sich bestätigen. Bitte Liste aktualisieren.',
    ),
  ).toBeTruthy();
  view.unmount();
  cleanup();

  view = await attempt(() =>
    Response.json({ error: 'conflict' }, { status: 409 }),
  );
  expect(
    await screen.findByText(
      'Der Stand wurde geändert. Bitte Liste aktualisieren, dann erneut wählen.',
    ),
  ).toBeTruthy();
  view.unmount();
  cleanup();

  // A further rejection keeps one honest wording instead of a guess.
  view = await attempt(() =>
    Response.json({ error: 'missing_reference' }, { status: 400 }),
  );
  expect(
    await screen.findByText(
      'Auftragsbestätigung konnte nicht erstellt werden. Bitte Angaben prüfen.',
    ),
  ).toBeTruthy();
  view.unmount();
  cleanup();

  // An answer that is not a draft confirmation is never listed as one.
  view = await attempt(() =>
    Response.json({ ...confirmationDraft, kind: 'invoice' }, { status: 201 }),
  );
  expect(
    await screen.findByText(
      'Auftragsbestätigung angelegt, aber die Antwort war unklar. Bitte Dateien erneut laden.',
    ),
  ).toBeTruthy();
  expect(screen.queryByText('AB-2030-0001')).toBeNull();
  view.unmount();
  cleanup();

  view = await attempt(() => {
    throw new TypeError('offline');
  });
  expect(
    await screen.findByText(/Der Status der Auftragsbestätigung ist unklar/),
  ).toBeTruthy();
  view.unmount();
});

// BKP013.2: one controllable harness for the create/reload pair. The list
// request and the confirmed create answer with different rows, so every
// assertion below proves where a row on screen came from.
function reloadHarness(
  options: { stored?: unknown[]; templates?: unknown[] } = {},
) {
  const lists: string[] = [],
    posts: { url: string; body: Record<string, unknown> }[] = [],
    finals: { body: Record<string, unknown> }[] = [],
    control = {
      listReply: (): Response | Promise<Response> =>
        Response.json(options.stored ?? []),
      createReply: (): Response | Promise<Response> =>
        Response.json(created, { status: 201 }),
    };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/v1/document-templates')
        return Response.json(options.templates ?? templates);
      if (url.startsWith('/api/v1/documents?eventId=')) {
        lists.push(url);
        return control.listReply();
      }
      if (
        url === '/api/v1/documents' ||
        url === '/api/v1/documents/blank-offer'
      ) {
        posts.push({ url, body: JSON.parse(String(init!.body)) });
        return control.createReply();
      }
      if (url.endsWith('/finalize')) {
        finals.push({ body: JSON.parse(String(init!.body)) });
        return Response.json({
          ...created,
          number: 'AN-2030-0009',
          state: 'final',
          version: 3,
        });
      }
      if (url.startsWith('/api/v1/documents/'))
        return new Response(null, { status: 500 });
      throw new Error('unexpected ' + url);
    }),
  );
  return { lists, posts, finals, control };
}

test('a draft created from a template stays visible when the list reload fails', async () => {
  const { lists, posts, control } = reloadHarness();
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  expect(
    ((await screen.findByLabelText('Vorlage')) as HTMLSelectElement).value,
  ).toBe('tpl-1');
  control.listReply = () => new Response(null, { status: 500 });
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  expect(await screen.findByText('Entwurf angelegt.')).toBeTruthy();
  expect(
    await screen.findByText(/Dateiliste konnte nicht neu geladen werden/),
  ).toBeTruthy();
  // The row carries the amount and the reachable edit control of the create
  // answer, which the failing list request never returned.
  const offers = screen.getByRole('region', { name: 'Angebote' });
  expect(within(offers).getByText(/130,00/)).toBeTruthy();
  expect(
    within(offers).getByText('Entwurf', { selector: '.document-row span' }),
  ).toBeTruthy();
  const edit = within(offers).getByRole('button', {
    name: 'Angebot Entwurf bearbeiten',
  }) as HTMLButtonElement;
  expect(edit.disabled).toBe(false);
  expect(posts.map((post) => post.url)).toEqual(['/api/v1/documents']);
  expect(lists).toHaveLength(2);
});

test('a template create returns focus after its delayed list reload completes', async () => {
  const { lists, control } = reloadHarness();
  let resolveList!: (reply: Response) => void;
  const delayedList = new Promise<Response>((resolve) => {
    resolveList = resolve;
  });
  render(<EventDocuments {...props} />);
  const trigger = await openOfferCreate();
  control.listReply = () => delayedList;

  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  await waitFor(() => expect(lists).toHaveLength(2));
  expect(document.activeElement).not.toBe(trigger);

  resolveList(Response.json([created]));
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

test.each([500, 200])(
  'a blank draft waits for list refresh and keeps the confirmed row when the list returns %s without it',
  async (status) => {
    const { lists, posts, control } = reloadHarness();
    let resolveList!: (reply: Response) => void;
    const delayedList = new Promise<Response>((resolve) => {
      resolveList = resolve;
    });
    render(<EventDocuments {...props} />);
    await openOfferCreate();
    fireEvent.change(await screen.findByLabelText('Vorlage'), {
      target: { value: '' },
    });
    control.createReply = () =>
      Response.json({ ...created, templateId: null }, { status: 201 });
    control.listReply = () => delayedList;
    fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
    await waitFor(() => expect(lists).toHaveLength(2));
    expect(
      screen.queryByRole('heading', { name: 'Angebot bearbeiten' }),
    ).toBeNull();
    expect(
      screen.getByRole('dialog', { name: 'Angebot anlegen' }),
    ).toBeTruthy();
    resolveList(Response.json([], { status }));
    expect(
      await screen.findByText('Leerer Angebotsentwurf angelegt.'),
    ).toBeTruthy();
    expect(
      await screen.findByText(/Dateiliste konnte nicht neu geladen werden/),
    ).toBeTruthy();
    await screen.findByRole('heading', { name: 'Angebot bearbeiten' });
    const close = screen.getByRole('button', {
      name: 'Dateien – Bearbeitung schließen',
    });
    expect(document.activeElement).toBe(close);
    fireEvent.click(close);
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Dokument anlegen' }),
    );
    const offers = screen.getByRole('region', { name: 'Angebote' });
    expect(within(offers).getByText(/130,00/)).toBeTruthy();
    expect(
      within(offers).getByRole('button', {
        name: 'Angebot Entwurf bearbeiten',
      }),
    ).toBeTruthy();
    expect(posts).toHaveLength(1);
    expect(posts[0]!.url).toBe('/api/v1/documents/blank-offer');
    expect(posts[0]!.body).toEqual({
      eventId: 'event-1',
      contactId: 'contact-1',
    });
  },
);

test('a blank offer finalized in another tab does not lock the draft list', async () => {
  const other = { ...created, id: 'other-draft', templateId: null };
  const { control } = reloadHarness({ stored: [other] });
  render(<EventDocuments {...props} />);
  const trigger = await openOfferCreate();
  fireEvent.change(await screen.findByLabelText('Vorlage'), {
    target: { value: '' },
  });
  control.createReply = () =>
    Response.json({ ...created, templateId: null }, { status: 201 });
  control.listReply = () =>
    Response.json([
      { ...created, state: 'final', number: 'AN-2030-0009', templateId: null },
      other,
    ]);
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));

  await screen.findByRole('button', {
    name: 'Angebot AN-2030-0009 bereitstellen',
  });
  expect(
    screen.queryByRole('heading', { name: 'Angebot bearbeiten' }),
  ).toBeNull();
  // The focus returns in an effect after the list renders; a busy runner
  // may need a moment longer than the link to appear.
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  const edit = screen.getByRole('button', {
    name: 'Angebot Entwurf bearbeiten',
  });
  expect(edit).toHaveProperty('disabled', false);
  fireEvent.click(edit);
  await screen.findByRole('heading', { name: 'Angebot bearbeiten' });
});

test('retrying the failed list reload only reads and never posts again', async () => {
  const { lists, posts, control } = reloadHarness();
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  control.listReply = () => new Response(null, { status: 503 });
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  await screen.findByText(/Dateiliste konnte nicht neu geladen werden/);
  fireEvent.click(screen.getByRole('button', { name: 'Dateien erneut laden' }));
  await waitFor(() => expect(lists).toHaveLength(3));
  expect(posts).toHaveLength(1);
  expect(screen.getByText('Entwurf angelegt.')).toBeTruthy();
  expect(
    screen.getByText(/Dateiliste konnte nicht neu geladen werden/),
  ).toBeTruthy();
  // A failed retry is still a read problem: the created row stays reachable.
  expect(screen.getByText(/130,00/)).toBeTruthy();
});

test('a successful retry replaces the local row with the stored version', async () => {
  const { posts, finals, control } = reloadHarness();
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  control.listReply = () => new Response(null, { status: 503 });
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  await screen.findByText(/Dateiliste konnte nicht neu geladen werden/);
  // The local row is on screen before the retry; the retry must replace it.
  expect(screen.getByText(/130,00/)).toBeTruthy();
  // The server answers the retry with the same id at a later version and its
  // own amount: the list must show that row once, not beside the local copy.
  control.listReply = () =>
    Response.json([{ ...created, version: 2, grossMinor: 14900 }]);
  fireEvent.click(screen.getByRole('button', { name: 'Dateien erneut laden' }));
  await waitFor(() =>
    expect(
      screen.queryByText(/Dateiliste konnte nicht neu geladen werden/),
    ).toBeNull(),
  );
  expect(screen.queryByText(/130,00/)).toBeNull();
  expect(screen.getAllByText(/149,00/)).toHaveLength(1);
  const offers = screen.getByRole('region', { name: 'Angebote' });
  expect(within(offers).getAllByRole('listitem')).toHaveLength(1);
  expect(posts).toHaveLength(1);
  // The visible row is the server's version, and the next write proves it.
  fireEvent.click(
    within(offers).getByRole('button', {
      name: 'Angebot Entwurf finalisieren',
    }),
  );
  await waitFor(() => expect(finals).toHaveLength(1));
  expect(finals[0]!.body).toEqual({ version: 2 });
});

test('an unanswered create leaves the list exactly as it was', async () => {
  const { posts, control } = reloadHarness({ stored: [] });
  control.createReply = () => new Response(null, { status: 500 });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  expect(await screen.findByText(/Der Angebotsstatus ist unklar/)).toBeTruthy();
  const offers = screen.getByRole('region', { name: 'Angebote' });
  expect(
    within(offers).getByText('Noch kein Angebot zu diesem Event.'),
  ).toBeTruthy();
  expect(
    within(offers).queryByRole('button', { name: /bearbeiten/i }),
  ).toBeNull();
  expect(screen.queryByText('Entwurf angelegt.')).toBeNull();
  expect(
    screen.queryByText(/Dateiliste konnte nicht neu geladen werden/),
  ).toBeNull();
  expect(posts).toHaveLength(1);
});

test('a create answer for another event is unclear and never listed', async () => {
  const { control } = reloadHarness({ stored: [] });
  control.createReply = () =>
    Response.json({ ...created, eventId: 'event-2' }, { status: 201 });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  expect(await screen.findByText(/Der Angebotsstatus ist unklar/)).toBeTruthy();
  const offers = screen.getByRole('region', { name: 'Angebote' });
  expect(
    within(offers).getByText('Noch kein Angebot zu diesem Event.'),
  ).toBeTruthy();
  expect(screen.queryByText(/130,00/)).toBeNull();
});

test('the new draft joins the offers without disturbing the other cards', async () => {
  const invoice = { ...finalized, kind: 'invoice', number: 'RE-2030-0002' };
  const { control } = reloadHarness({ stored: [draft, invoice] });
  render(<EventDocuments {...props} />);
  expect(await screen.findByText('RE-2030-0002')).toBeTruthy();
  await openOfferCreate();
  control.listReply = () => new Response(null, { status: 500 });
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  await screen.findByText(/Dateiliste konnte nicht neu geladen werden/);
  const offers = screen.getByRole('region', { name: 'Angebote' });
  const invoices = screen.getByRole('region', { name: 'Rechnungen' });
  expect(within(invoices).getByText('RE-2030-0002')).toBeTruthy();
  expect(within(offers).getByText(/249,00/)).toBeTruthy();
  expect(within(offers).getByText(/130,00/)).toBeTruthy();
  expect(within(offers).getAllByRole('listitem')).toHaveLength(2);
});

test('the success message and the reload warning stay truthful', async () => {
  const { control } = reloadHarness();
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  control.listReply = () => new Response(null, { status: 500 });
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toBe('Entwurf angelegt.'),
  );
  const warning = screen.getByText(
    /Gespeichert, aber die Dateiliste konnte nicht neu geladen werden/,
  );
  expect(warning.closest('[role="alert"]')).toBeTruthy();
  // A stale list is never announced as current.
  expect(screen.queryByText(/Liste aktualisiert/)).toBeNull();
  // The new draft is operable, not just painted: the control takes focus.
  const edit = within(
    screen.getByRole('region', { name: 'Angebote' }),
  ).getByRole('button', { name: 'Angebot Entwurf bearbeiten' });
  edit.focus();
  expect(document.activeElement).toBe(edit);
  // While the list is stale, a second create is impossible.
  fireEvent.click(
    within(screen.getByRole('region', { name: 'Angebote' })).getByRole(
      'button',
      { name: 'Dokument anlegen' },
    ),
  );
  expect(
    screen.getByRole('button', { name: 'Entwurf anlegen' }).closest('fieldset')!
      .disabled,
  ).toBe(true);
});

test('documents are grouped and labelled by their actual kind', async () => {
  setup({
    documents: [
      draft,
      { ...finalized, kind: 'invoice', number: 'RE-2030-0002' },
      {
        ...finalized,
        id: 'doc-3',
        kind: 'order_confirmation',
        number: 'AB-2030-0003',
      },
      {
        ...finalized,
        id: 'doc-4',
        kind: 'unmapped_kind',
        number: 'XX-2030-0004',
      },
    ],
  });
  render(<EventDocuments {...props} />);
  expect(await screen.findByText('AB-2030-0003')).toBeTruthy();
  const offers = screen.getByRole('region', { name: 'Angebote' });
  const invoices = screen.getByRole('region', { name: 'Rechnungen' });
  const orders = screen.getByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const other = screen.getByRole('region', { name: 'Weitere Dateien' });
  expect(
    within(offers).getByText('Entwurf', { selector: '.document-row span' }),
  ).toBeTruthy();
  expect(within(invoices).getByText('RE-2030-0002')).toBeTruthy();
  expect(within(orders).getByText('AB-2030-0003')).toBeTruthy();
  expect(within(other).getByText('XX-2030-0004')).toBeTruthy();
  // Every row stays in exactly one card; the offer form belongs to the offers.
  expect(within(invoices).queryAllByText('Entwurf')).toEqual([]);
  expect(
    within(offers).getByRole('button', { name: 'Dokument anlegen' }),
  ).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(
    within(offers).queryByRole('heading', { name: 'Rechnungen' }),
  ).toBeNull();
});

// BKP019.d: money that arrived is a record against the finalized invoice, and
// the row shows the derived state. Nothing here is written by printing.
test('a finalized invoice shows its payment state and the open amount', async () => {
  setup({ documents: [invoicePartiallyPaid, invoicePaid] });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const rows = within(invoices).getAllByRole('listitem');
  expect(within(rows[0]!).getByText('Teilweise bezahlt')).toBeTruthy();
  expect(within(rows[0]!).getByText(/Offener Betrag: 149,00 €/)).toBeTruthy();
  expect(within(rows[1]!).getByText('Bezahlt')).toBeTruthy();
  expect(within(rows[1]!).getByText(/Offener Betrag: 0,00 €/)).toBeTruthy();
  // The payment axis never replaces the cancellation state of the invoice.
  expect(within(rows[0]!).getByText('Nicht storniert')).toBeTruthy();
});

// DESIGN-102: the lateness leads as the state badge; "teilweise bezahlt" stays
// readable beside the open amount.
test('an overdue invoice shows the badge beside its payment state', async () => {
  setup({ documents: [{ ...invoicePartiallyPaid, overdue: true }] });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const row = within(invoices).getAllByRole('listitem')[0]!;
  expect(within(row).getByText('Teilweise bezahlt')).toBeTruthy();
  expect(within(row).getByText(/Offener Betrag: 149,00 €/)).toBeTruthy();
  const badge = within(row).getByText('Überfällig');
  expect(badge.getAttribute('data-tone')).toBe('late');
});

// A settled or unknown claim shows no badge: only the derived `true` does.
test('a settled invoice shows no overdue badge', async () => {
  setup({ documents: [{ ...invoicePaid, overdue: false }, invoiceFinal] });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const rows = within(invoices).getAllByRole('listitem');
  expect(within(rows[0]!).getByText('Bezahlt')).toBeTruthy();
  expect(within(rows[0]!).queryByText('Überfällig')).toBeNull();
  // A row without the key at all (older answer) stays silent too.
  expect(within(rows[1]!).queryByText('Überfällig')).toBeNull();
});

test('only a finalized invoice offers the payment action', async () => {
  setup({
    documents: [invoiceDraft, finalizedConfirmation, invoiceFinal],
  });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const orders = screen.getByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  // Per row: the draft invoice can still move, so it takes no money yet; the
  // finalized one gets exactly this one payment action.
  const invoiceRows = within(invoices).getAllByRole('listitem');
  expect(invoiceRows).toHaveLength(2);
  const draftRow = invoiceRows.find((row) =>
      row.textContent?.includes('Entwurf'),
    )!,
    finalRow = invoiceRows.find((row) =>
      row.textContent?.includes('RE-2030-0001'),
    )!;
  expect(
    within(draftRow).queryByRole('button', { name: /Zahlung erfassen/ }),
  ).toBeNull();
  expect(
    within(draftRow).getByRole('button', {
      name: 'Rechnung Entwurf finalisieren',
    }),
  ).toBeTruthy();
  expect(
    within(finalRow).getAllByRole('button', { name: /Zahlung erfassen/ }),
  ).toHaveLength(1);
  // A confirmation is no claim of its own, so it never takes a payment either.
  expect(
    within(orders).queryByRole('button', { name: /Zahlung erfassen/ }),
  ).toBeNull();
});

test('the payment form defaults to today and posts the typed values', async () => {
  const { calls } = setup({ documents: [invoiceFinal] });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  const open = await within(invoices).findByRole('button', {
    name: 'Rechnung RE-2030-0001 Zahlung erfassen',
  });
  fireEvent.click(open);
  const form = await within(invoices).findByRole('form', {
    name: 'Zahlung erfassen',
  });
  // The immutability and "no print makes it paid" facts are stated, not implied.
  expect(within(form).getByText(/Eine falsche Zahlung/)).toBeTruthy();
  expect(within(form).getByText(/Hinweise zur Zahlung/)).toBeTruthy();
  const date = within(form).getByLabelText('Zahlungsdatum') as HTMLInputElement;
  expect(date.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const method = within(form).getByLabelText('Zahlweg') as HTMLSelectElement;
  expect(Array.from(method.options).map((option) => option.text)).toEqual([
    'Überweisung',
    'Bar',
    'Karte',
    'Sonstiges',
  ]);
  // The recorded payments are read from the server, not reconstructed locally.
  expect(
    await within(form).findByText('Noch keine Zahlung erfasst.'),
  ).toBeTruthy();
  fireEvent.change(within(form).getByLabelText('Betrag in €'), {
    target: { value: '100,00' },
  });
  fireEvent.change(method, { target: { value: 'cash' } });
  fireEvent.change(within(form).getByLabelText('Notiz (optional)'), {
    target: { value: '  Erste Rate  ' },
  });
  fireEvent.click(
    within(form).getByRole('button', { name: 'Zahlung speichern' }),
  );
  await waitFor(() =>
    expect(
      calls.filter(
        (call) => call.method === 'POST' && call.url.endsWith('/payments'),
      ),
    ).toHaveLength(1),
  );
  const post = calls.find(
    (call) => call.method === 'POST' && call.url.endsWith('/payments'),
  )!;
  expect(post.url).toBe('/api/v1/documents/doc-re-1/payments');
  expect(post.body).toEqual({
    requestId: expect.any(String),
    receivedOn: date.value,
    amountMinor: 10000,
    method: 'cash',
    note: 'Erste Rate',
  });
  expect(await screen.findByText('Zahlung erfasst.')).toBeTruthy();
});

test('an unusable amount never leaves the browser', async () => {
  const { calls } = setup({ documents: [invoiceFinal] });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  fireEvent.click(
    await within(invoices).findByRole('button', {
      name: 'Rechnung RE-2030-0001 Zahlung erfassen',
    }),
  );
  const form = await within(invoices).findByRole('form', {
    name: 'Zahlung erfassen',
  });
  fireEvent.change(within(form).getByLabelText('Betrag in €'), {
    target: { value: '0,00' },
  });
  fireEvent.click(
    within(form).getByRole('button', { name: 'Zahlung speichern' }),
  );
  expect(
    await screen.findByText('Bitte einen Betrag größer als 0 eingeben.'),
  ).toBeTruthy();
  // A negative amount is not a decimal value this field accepts.
  fireEvent.change(within(form).getByLabelText('Betrag in €'), {
    target: { value: '-100' },
  });
  fireEvent.click(
    within(form).getByRole('button', { name: 'Zahlung speichern' }),
  );
  expect(
    await screen.findByText('Bitte einen Betrag größer als 0 eingeben.'),
  ).toBeTruthy();
  expect(
    calls.filter(
      (call) => call.method === 'POST' && call.url.endsWith('/payments'),
    ),
  ).toHaveLength(0);
});

test('the recorded payments are listed oldest first with method and note', async () => {
  setup({
    documents: [invoicePartiallyPaid],
    payments: () => Response.json(paymentRows),
  });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  fireEvent.click(
    await within(invoices).findByRole('button', {
      name: 'Rechnung RE-2030-0001 Zahlung erfassen',
    }),
  );
  const list = await within(invoices).findByRole('list', {
    name: 'Erfasste Zahlungen',
  });
  expect(within(list).getByText('26.10.2030')).toBeTruthy();
  expect(within(list).getByText(/100,00 €/)).toBeTruthy();
  expect(within(list).getByText(/Überweisung/)).toBeTruthy();
  expect(within(list).getByText(/Erste Rate/)).toBeTruthy();
});

test('one line of the payment list is cancelled and stays struck through', async () => {
  let rows: object[] = paymentRows;
  const { calls } = setup({
    documents: [invoicePartiallyPaid],
    payments: () => Response.json(rows),
  });
  const plain = fetch;
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (!url.endsWith('/cancel')) return plain(url, init);
    rows = paymentRows.map((row, index) =>
      index
        ? row
        : {
            ...row,
            cancelledAt: '2030-10-27T08:00:00.000Z',
            cancelNote: 'Vertippt',
          },
    );
    return Promise.resolve(Response.json(rows[0]));
  });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  fireEvent.click(
    await within(invoices).findByRole('button', {
      name: 'Rechnung RE-2030-0001 Zahlung erfassen',
    }),
  );
  const cancel = await within(invoices).findByRole('button', {
    name: 'Zahlung über 100,00 € stornieren',
  });
  fireEvent.click(cancel);
  fireEvent.click(
    within(
      await screen.findByRole('dialog', { name: 'Zahlung stornieren' }),
    ).getByRole('button', { name: 'Abbrechen' }),
  );
  fireEvent.click(cancel);
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Zahlung stornieren' }),
  );
  await dialog.findByText(/100,00 € vom 26.10.2030/);
  const before = calls.length;
  fireEvent.click(dialog.getByRole('button', { name: 'Zahlung stornieren' }));
  expect(
    await screen.findByText('Zahlung storniert: RE-2030-0001 · 100,00 €'),
  ).toBeTruthy();
  expect(await screen.findByText('Storniert: Vertippt')).toBeTruthy();
  expect(cancel.isConnected).toBe(false);
  expect(calls.length).toBeGreaterThan(before);
});

test('a loading and a failing payment list are named, never invented', async () => {
  let release: (() => void) | undefined;
  setup({
    documents: [invoiceFinal],
    payments: () =>
      new Promise<Response>((resolve) => {
        release = () => resolve(Response.json(paymentRows));
      }),
  });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  fireEvent.click(
    await within(invoices).findByRole('button', {
      name: 'Rechnung RE-2030-0001 Zahlung erfassen',
    }),
  );
  // Loading is an explicit state, not an empty list.
  expect(
    await within(invoices).findByText('Zahlungen werden geladen …'),
  ).toBeTruthy();
  release!();
  expect(await within(invoices).findByText('26.10.2030')).toBeTruthy();

  cleanup();
  setup({
    documents: [invoiceFinal],
    payments: () => new Response(null, { status: 500 }),
  });
  render(<EventDocuments {...props} />);
  const secondInvoices = await screen.findByRole('region', {
    name: 'Rechnungen',
  });
  fireEvent.click(
    await within(secondInvoices).findByRole('button', {
      name: 'Rechnung RE-2030-0001 Zahlung erfassen',
    }),
  );
  const alert = await within(secondInvoices).findByRole('alert');
  expect(alert.textContent).toContain('Zahlungen konnten nicht geladen werden');
  // The form stays usable: only the list is unavailable.
  expect(
    within(secondInvoices).getByRole('form', { name: 'Zahlung erfassen' }),
  ).toBeTruthy();
});

test('a refused overpayment is explained and never retried', async () => {
  const { calls } = setup({
    documents: [invoicePartiallyPaid],
    recordPayment: () => Response.json({ error: 'overpaid' }, { status: 409 }),
  });
  render(<EventDocuments {...props} />);
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  fireEvent.click(
    await within(invoices).findByRole('button', {
      name: 'Rechnung RE-2030-0001 Zahlung erfassen',
    }),
  );
  const form = await within(invoices).findByRole('form', {
    name: 'Zahlung erfassen',
  });
  fireEvent.change(within(form).getByLabelText('Betrag in €'), {
    target: { value: '200' },
  });
  fireEvent.click(
    within(form).getByRole('button', { name: 'Zahlung speichern' }),
  );
  expect(
    await screen.findByText(
      'Der Betrag übersteigt den offenen Restbetrag. Bitte Betrag prüfen.',
    ),
  ).toBeTruthy();
  // A 409 is a decision of the server, so the amount stays and no second write
  // happens behind the operator's back.
  expect(
    (within(form).getByLabelText('Betrag in €') as HTMLInputElement).value,
  ).toBe('200');
  expect(
    calls.filter(
      (call) => call.method === 'POST' && call.url.endsWith('/payments'),
    ),
  ).toHaveLength(1);
  expect(screen.queryByText('Zahlung erfasst.')).toBeNull();
});

// MAIL-DOC-01: exactly one deliberately chosen, finalized document can be sent
// as an attachment. The dialog carries a recipient, an optional cover text and
// nothing else - no attachment picker, no library file, no second order.
async function openMailSend(trigger: HTMLElement) {
  fireEvent.click(trigger);
  const delivery = await screen.findByRole('dialog', {
    name: 'Dokument bereitstellen',
  });
  fireEvent.click(
    within(delivery).getByRole('button', { name: 'E-Mail an Kunden' }),
  );
  return screen.findByRole('dialog', { name: 'Dokument per E-Mail senden' });
}

// MAIL-ATTACH-02: one menu adds an event document or a library file.
function addAttachment(dialog: HTMLElement, name: string) {
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Anhang hinzufügen' }),
  );
  const menu = within(dialog).getByRole('group', { name: 'Anhang hinzufügen' });
  fireEvent.click(
    within(menu).getByRole('button', { name: name + ' direkt anhängen' }),
  );
  // Direct adding closes the menu and hands focus back to its toggle.
  expect(
    within(dialog).queryByRole('group', { name: 'Anhang hinzufügen' }),
  ).toBeNull();
}

// ATTACH-01b: jsdom has no elementFromPoint, so ProseMirror's own drop handler -
// which runs before React's bubbling one - would throw on the way to the drop
// zone. The stub only lives for the synchronous dispatch.
function dropFiles(target: HTMLElement, files: File[]) {
  Object.defineProperty(document, 'elementFromPoint', {
    configurable: true,
    value: () => null,
  });
  try {
    fireEvent.drop(target, {
      dataTransfer: { files },
      clientX: -5,
      clientY: -5,
    });
  } finally {
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
  }
}

test('only a finalized document can open the delivery dialog', async () => {
  setup({
    documents: [
      draft,
      finalized,
      { ...draft, id: 'doc-withdrawn', state: 'withdrawn' as const },
    ],
  });
  render(<EventDocuments {...props} />);
  expect(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  ).toBeTruthy();
  expect(
    screen.getAllByRole('button', { name: /bereitstellen$/ }),
  ).toHaveLength(1);
});

test('the mail dialog prefills the contact address and keeps it correctable', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  const recipient = within(dialog).getByLabelText(
    /Empfänger/,
  ) as HTMLInputElement;
  expect(recipient.value).toBe('synthetic.contact@example.invalid');
  // A free correction is allowed; the server validates it again.
  fireEvent.change(recipient, {
    target: { value: 'synthetic.other@example.invalid' },
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Platzhalter einfügen' }),
  );
  fireEvent.click(
    within(dialog).getByRole('menuitem', {
      name: 'Kunde Name des Hauptkontakts',
    }),
  );
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  const requests = calls.filter(
    (call) => call.url === '/api/v1/mail/document-send',
  );
  expect(requests).toHaveLength(1);
  expect(requests[0]!.body).toMatchObject({
    documentId: finalized.id,
    to: 'synthetic.other@example.invalid',
    bodyHtml: '<p>{{contact}}</p>',
  });
  expect(typeof (requests[0]!.body as { requestId: string }).requestId).toBe(
    'string',
  );
});

test('a contact without an e-mail leaves the field empty instead of inventing one', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(<EventDocuments {...props} contactEmail={null} />);
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  const recipient = within(dialog).getByLabelText(
    /Empfänger/,
  ) as HTMLInputElement;
  expect(recipient.value).toBe('');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await waitFor(() =>
    expect(
      within(dialog).getByText('Bitte eine Empfängeradresse eingeben.'),
    ).toBeTruthy(),
  );
  expect(
    calls.filter((call) => call.url === '/api/v1/mail/document-send'),
  ).toHaveLength(0);
});

test('Escape and Abbrechen close the mail dialog without an order and return focus', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  await openMailSend(trigger);
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  await openMailSend(trigger);
  fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  expect(
    calls.filter((call) => call.url === '/api/v1/mail/document-send'),
  ).toHaveLength(0);
});

test('a double click sends one order, and an unclear outcome blocks until the list is read again', async () => {
  let fail = true;
  const { calls } = setup({
    documents: [finalized],
    mailSend: () => {
      if (fail) throw new Error('Fiktive Antwort verloren');
      return Response.json({ messageId: 'mail-document-1' }, { status: 200 });
    },
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  const send = within(dialog).getByRole('button', { name: 'Senden' });
  fireEvent.click(send);
  fireEvent.click(send);
  // The page-level status and the dialog alert both carry the wording, so the
  // assertion is scoped to the open dialog.
  await waitFor(() =>
    expect(within(dialog).getByText(/Ausgang ist unklar/)).toBeTruthy(),
  );
  const requests = calls.filter(
    (call) => call.url === '/api/v1/mail/document-send',
  );
  expect(requests).toHaveLength(1);
  const requestId = (requests[0]!.body as { requestId: string }).requestId;
  // The unclear answer locks the gesture: no second POST until the list is read.
  expect(send).toHaveProperty('disabled', true);
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Dateien erneut laden' }));
  await waitFor(() => expect(send).toHaveProperty('disabled', false));
  fireEvent.click(send);
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  const repeated = calls.filter(
    (call) => call.url === '/api/v1/mail/document-send',
  );
  expect(repeated).toHaveLength(2);
  // The same request id: a repetition can only ever reach the same order.
  expect((repeated[1]!.body as { requestId: string }).requestId).toBe(
    requestId,
  );
});

// MAIL-EDITOR-01: the formatted body editor of the document mail.
test('the mail editor exposes accessible formatting and a described placeholder picker', async () => {
  setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  const editor = within(dialog).getByRole('textbox', {
    name: 'Begleittext (optional)',
  });
  expect(editor.getAttribute('aria-multiline')).toBe('true');
  // Toolbar buttons name their action and expose their state.
  const bold = within(dialog).getByRole('button', { name: 'Fett' });
  expect(bold.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(bold);
  expect(bold.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(bold);
  expect(bold.getAttribute('aria-pressed')).toBe('false');
  for (const name of [
    'Kursiv',
    'Unterstrichen',
    'Aufzählung',
    'Nummerierung',
    'Link',
  ])
    expect(within(dialog).getByRole('button', { name })).toBeTruthy();
  // PLACEHOLDER-MENU-01: the # tool opens a list; one click inserts the
  // token at the cursor and closes the list (Bookitup).
  const pickerToggle = within(dialog).getByRole('button', {
    name: 'Platzhalter einfügen',
  });
  expect(
    pickerToggle.closest('[role="group"]')?.getAttribute('aria-label'),
  ).toBe('Text formatieren');
  fireEvent.click(pickerToggle);
  const menu = within(dialog).getByRole('menu', {
    name: 'Platzhalter für den Begleittext',
  });
  fireEvent.click(
    within(menu).getByRole('menuitem', {
      name: 'Kontakt-Vorname Vorname des Hauptkontakts',
    }),
  );
  expect(editor.textContent).toContain('{{contactFirstName}}');
  expect(
    within(dialog).getByText('{{contactFirstName}} eingefügt.'),
  ).toBeTruthy();
  expect(
    within(dialog).queryByRole('menu', {
      name: 'Platzhalter für den Begleittext',
    }),
  ).toBeNull();
  // The focus stays in the body so the user keeps writing.
  await waitFor(() => expect(editor).toBe(document.activeElement));
  // Escape closes the list and returns the keyboard to its toggle.
  fireEvent.click(pickerToggle);
  fireEvent.keyDown(
    within(dialog).getByRole('menu', {
      name: 'Platzhalter für den Begleittext',
    }),
    { key: 'Escape' },
  );
  await waitFor(() =>
    expect(
      within(dialog).queryByRole('menu', {
        name: 'Platzhalter für den Begleittext',
      }),
    ).toBeNull(),
  );
  expect(pickerToggle).toBe(document.activeElement);
});

test('Escape closes the extra mail tools first unless the toolbar is wide', async () => {
  setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  const more = within(dialog).getByRole('button', {
    name: 'Weitere Formatierungen',
  });
  expect(more.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(more);
  expect(more.getAttribute('aria-expanded')).toBe('true');
  const strike = within(dialog).getByRole('button', {
    name: 'Durchgestrichen',
  });
  fireEvent.keyDown(strike, { key: 'Tab' });
  expect(more.getAttribute('aria-expanded')).toBe('true');
  fireEvent.keyDown(strike, { key: 'Escape' });
  expect(document.activeElement).toBe(more);
  expect(more.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(more);
  // After resizing to desktop Escape belongs to the dialog again.
  more.style.display = 'none';
  fireEvent.keyDown(strike, { key: 'Escape' });
  expect(dialog.isConnected).toBe(false);
});

test('the mail editor toolbar is an icon toolbar with the expanded tool set', async () => {
  setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  // Every tool is an icon button: an accessible name plus a hidden stroke
  // icon, never a text label standing in for a glyph.
  for (const name of [
    'Fett',
    'Kursiv',
    'Unterstrichen',
    'Durchgestrichen',
    'Überschrift 2',
    'Überschrift 3',
    'Zitat',
    'Aufzählung',
    'Nummerierung',
    'Link',
    'Rückgängig',
    'Wiederholen',
  ]) {
    const button = within(dialog).getByRole('button', { name });
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(button.textContent).toBe('');
  }
  // The new block toggles announce and flip their state like the marks.
  for (const name of [
    'Durchgestrichen',
    'Überschrift 2',
    'Überschrift 3',
    'Zitat',
  ]) {
    const button = within(dialog).getByRole('button', { name });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('false');
  }
});

test('the mail preview shows the resolved content and honest missing values without ordering', async () => {
  const { calls } = setup({
    documents: [finalized],
    mailPreview: () =>
      Response.json({
        subject: 'Dokument AN-2030-0001',
        bodyHtml: '<p>Hallo {{package}}</p>',
        bodyText: 'Hallo {{package}}',
        missing: ['package'],
      }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Platzhalter einfügen' }),
  );
  fireEvent.click(
    within(dialog).getByRole('menuitem', {
      name: 'Kunde Name des Hauptkontakts',
    }),
  );
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Vorschau anzeigen' }),
  );
  await screen.findByText('Betreff: Dokument AN-2030-0001');
  expect(within(dialog).getByText('Hallo {{package}}')).toBeTruthy();
  expect(
    within(dialog).getByText(/Ohne Wert bleiben sichtbar: \{\{package\}\}/),
  ).toBeTruthy();
  const previews = calls.filter(
    (call) => call.url === '/api/v1/mail/document-send/preview',
  );
  expect(previews).toHaveLength(1);
  expect(previews[0]!.method).toBe('POST');
  // The composed body travels with the preview request.
  expect(previews[0]!.body).toMatchObject({
    documentId: finalized.id,
    bodyHtml: '<p>{{contact}}</p>',
  });
  // The preview never orders anything.
  expect(
    calls.filter((call) => call.url === '/api/v1/mail/document-send'),
  ).toHaveLength(0);
});

// PORTAL-09: one tick in the mail replaces creating a link, releasing the
// document, offering it and copying the link into a mail.
test('a document goes out with the link to order it online', async () => {
  const { calls } = setup({
    documents: [finalized],
    mailPreview: () =>
      Response.json({
        subject: 'Dokument AN-2030-0001',
        bodyHtml: '<p>Hallo</p>',
        bodyText: 'Hallo',
        missing: [],
      }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const dialog = await openMailSend(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  );
  fireEvent.click(
    within(dialog).getByRole('checkbox', { name: /Online bestellen lassen/ }),
  );
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Vorschau anzeigen' }),
  );
  await screen.findByText('Betreff: Dokument AN-2030-0001');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await waitFor(() =>
    expect(
      calls.filter((call) => call.url === '/api/v1/mail/document-send'),
    ).toHaveLength(1),
  );
  for (const url of [
    '/api/v1/mail/document-send/preview',
    '/api/v1/mail/document-send',
  ])
    expect(calls.find((call) => call.url === url)!.body).toMatchObject({
      confirmOnline: true,
    });
});

test('a refused preview keeps the dialog usable and names the problem', async () => {
  setup({
    documents: [finalized],
    mailPreview: () =>
      Response.json({ error: 'invalid_content' }, { status: 400 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Vorschau anzeigen' }),
  );
  await screen.findByText(/Unbekannter Platzhalter im Text/);
  // The dialog stays open and sending remains available.
  expect(within(dialog).getByRole('button', { name: 'Senden' })).toBeTruthy();
});

// MAIL-UX-02: every refusal names its cause; an unknown code is quoted
// verbatim and never dressed up as an input problem.
test('an unknown refusal code is quoted and claims no order', async () => {
  setup({
    documents: [finalized],
    mailSend: () => Response.json({ error: 'daemon_hickup' }, { status: 400 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  // The wording lives in the page status and the dialog alert; the
  // assertion is scoped to the open dialog.
  await waitFor(() =>
    expect(
      within(dialog).getByText(/Unbekannter Fehler \(Code: daemon_hickup\)/),
    ).toBeTruthy(),
  );
  expect(screen.queryByText(/Der Auftrag wurde nicht angelegt/)).toBeNull();
});

// MAIL-UX-02: a server-side crash answers with the stable internal code and
// is named as such - both for the preview and the send.
test('an unexpected failure is named as an internal error in preview and send', async () => {
  setup({
    documents: [finalized],
    mailPreview: () => new Response('', { status: 500 }),
    mailSend: () => Response.json({ error: 'internal' }, { status: 500 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Vorschau anzeigen' }),
  );
  await screen.findByText(/Interner Fehler/);
  expect(screen.queryByText(/Der Auftrag wurde nicht angelegt/)).toBeNull();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await waitFor(() =>
    expect(within(dialog).getByText(/Interner Fehler/)).toBeTruthy(),
  );
});

test('a refused subject names the subject as the next step', async () => {
  setup({
    documents: [finalized],
    mailSend: () =>
      Response.json({ error: 'invalid_subject' }, { status: 400 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await waitFor(() =>
    expect(
      within(dialog).getByText(
        /Der Betreff ist zu lang oder enthält unerlaubte Zeichen/,
      ),
    ).toBeTruthy(),
  );
});

test('a missing permission is named as such, not as an input problem', async () => {
  setup({
    documents: [finalized],
    mailPreview: () => Response.json({ error: 'forbidden' }, { status: 403 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Vorschau anzeigen' }),
  );
  await screen.findByText(/keine Berechtigung/);
  expect(screen.queryByText(/Der Auftrag wurde nicht angelegt/)).toBeNull();
});

test('the mail editor toolbar toggles every format and the link row edits a target', async () => {
  setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  // Every format button names its action and exposes its state.
  for (const name of [
    'Kursiv',
    'Unterstrichen',
    'Aufzählung',
    'Nummerierung',
  ]) {
    const button = within(dialog).getByRole('button', { name });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('false');
  }
  // The link row is a described group: nothing happens without a target,
  // Escape closes it, and set/remove run against the body.
  const linkToggle = within(dialog).getByRole('button', { name: 'Link' });
  expect(linkToggle.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(linkToggle);
  expect(linkToggle.getAttribute('aria-expanded')).toBe('true');
  const linkRow = within(dialog).getByRole('group', {
    name: 'Link bearbeiten',
  });
  const setLink = within(linkRow).getByRole('button', { name: 'Link setzen' });
  const removeLink = within(linkRow).getByRole('button', {
    name: 'Link entfernen',
  });
  expect(setLink.hasAttribute('disabled')).toBe(true);
  fireEvent.keyDown(linkRow, { key: 'a' });
  expect(
    within(dialog).queryByRole('group', { name: 'Link bearbeiten' }),
  ).toBeTruthy();
  fireEvent.change(within(linkRow).getByLabelText('Linkziel'), {
    target: { value: 'https://example.invalid/ziel' },
  });
  expect(setLink.hasAttribute('disabled')).toBe(false);
  fireEvent.click(setLink);
  // The set mark makes removal available; clicking it really runs.
  await waitFor(() => expect(removeLink.hasAttribute('disabled')).toBe(false));
  fireEvent.click(removeLink);
  fireEvent.keyDown(linkRow, { key: 'Escape' });
  expect(
    within(dialog).queryByRole('group', { name: 'Link bearbeiten' }),
  ).toBeNull();
  // The toggle closes the row again.
  fireEvent.click(linkToggle);
  fireEvent.click(linkToggle);
  expect(linkToggle.getAttribute('aria-expanded')).toBe('false');
});

test('a failed or value-less preview is reported honestly without losing the dialog', async () => {
  const preview = vi
    .fn()
    .mockImplementationOnce(() =>
      Response.json({
        subject: 'Dokument AN-2030-0001',
        bodyHtml: null,
        bodyText: 'Anbei das fiktive Dokument.',
        missing: [],
      }),
    )
    .mockImplementationOnce(() => {
      throw new Error('fiktive Netzwerkstörung');
    });
  const { calls } = setup({
    documents: [finalized],
    mailPreview: preview,
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Vorschau anzeigen' }),
  );
  // Without HTML the preview shows the text alternative, never a blank box.
  await screen.findByText('Anbei das fiktive Dokument.');
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Vorschau anzeigen' }),
  );
  await screen.findByText(/Die Vorschau konnte nicht geladen werden/);
  expect(within(dialog).getByRole('button', { name: 'Senden' })).toBeTruthy();
  expect(
    calls.filter((call) => call.url === '/api/v1/mail/document-send/preview'),
  ).toHaveLength(2);
});

test('an invalid body refusal names the content problem and keeps the draft', async () => {
  setup({
    documents: [finalized],
    mailPreview: () =>
      Response.json({ error: 'invalid_body' }, { status: 400 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Vorschau anzeigen' }),
  );
  await screen.findByText(/Der Text konnte nicht übernommen werden/);
});

// MAIL-TPL-01c: applying a template to the document mail draft.
const mailTemplate = {
  id: '44444444-0000-4000-8000-000000000002',
  name: 'Erinnerung',
  subject: 'Erinnerung für {{contact}}',
  state: 'active',
  version: 1,
};

test('applying a template fills subject and body and guards dirty drafts', async () => {
  const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const { calls } = setup({
    documents: [finalized],
    mailTemplates: [
      mailTemplate,
      {
        ...mailTemplate,
        id: 'archived-1',
        name: 'Archiviert',
        state: 'archived',
      },
    ],
    mailTemplateDetail: {
      ...mailTemplate,
      bodyHtml: '<p>Geplant für {{event}}</p>',
      attachments: [
        {
          libraryFileId: '44444444-0000-4000-8000-000000000003',
          name: 'Fictional Datei',
          mediaType: 'application/pdf',
          sizeBytes: 29,
        },
      ],
    },
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  const subject = within(dialog).getByLabelText('Betreff') as HTMLInputElement;
  // Without an event the subject names the kind and the number.
  expect(subject.value).toBe('Angebot AN-2030-0001');
  // Only active templates are offered.
  const templateSelect = within(dialog).getByLabelText('Aus Vorlage');
  expect(
    within(templateSelect as HTMLElement)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(expect.arrayContaining(['Erinnerung']));
  expect((templateSelect as HTMLElement).textContent).not.toContain(
    'Archiviert',
  );
  // Selecting alone changes nothing.
  fireEvent.change(templateSelect, { target: { value: mailTemplate.id } });
  expect(subject.value).toBe('Angebot AN-2030-0001');
  // Applying adopts subject and body into the editable draft.
  fireEvent.click(within(dialog).getByRole('button', { name: 'Übernehmen' }));
  await waitFor(() => expect(subject.value).toBe('Erinnerung für {{contact}}'));
  const editor = within(dialog).getByRole('textbox', {
    name: 'Begleittext (optional)',
  });
  await waitFor(() => expect(editor.textContent).toContain('{{event}}'));
  // A dirty draft asks before it is replaced - and keeps everything on "no".
  fireEvent.change(subject, { target: { value: 'Selbst geschrieben' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Übernehmen' }));
  expect(confirmSpy).toHaveBeenCalled();
  expect(subject.value).toBe('Selbst geschrieben');
  expect(editor.textContent).toContain('{{event}}');
  // On "yes" the template replaces the draft.
  confirmSpy.mockReturnValue(true);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Übernehmen' }));
  await waitFor(() => expect(subject.value).toBe('Erinnerung für {{contact}}'));
  // MAIL-TPL-01d: the standard attachment is named before the send and
  // travels with it.
  expect(within(dialog).getByText('Fictional Datei')).toBeTruthy();
  // The send carries the subject; the template itself is never modified.
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  const requests = calls.filter(
    (call) => call.url === '/api/v1/mail/document-send',
  );
  expect(requests).toHaveLength(1);
  expect(requests[0]!.body).toMatchObject({
    subject: 'Erinnerung für {{contact}}',
  });
  expect(requests[0]!.body).toMatchObject({
    fileIds: ['44444444-0000-4000-8000-000000000003'],
  });
  expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(0);
});

test('a removed standard attachment does not travel and the rest stays', async () => {
  const { calls } = setup({
    documents: [finalized],
    mailTemplates: [mailTemplate],
    mailTemplateDetail: {
      ...mailTemplate,
      bodyHtml: '<p>Geplant für {{event}}</p>',
      attachments: [
        {
          libraryFileId: '44444444-0000-4000-8000-000000000003',
          name: 'Fictional Datei',
          mediaType: 'application/pdf',
          sizeBytes: 29,
        },
        {
          libraryFileId: '44444444-0000-4000-8000-000000000004',
          name: 'Zweite Datei',
          mediaType: 'application/pdf',
          sizeBytes: 29,
        },
      ],
    },
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  fireEvent.change(within(dialog).getByLabelText('Aus Vorlage'), {
    target: { value: mailTemplate.id },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Übernehmen' }));
  await screen.findByText('Fictional Datei');
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Fictional Datei entfernen' }),
  );
  expect(within(dialog).queryByText('Fictional Datei')).toBeNull();
  expect(within(dialog).getByText('Zweite Datei')).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  const requests = calls.filter(
    (call) => call.url === '/api/v1/mail/document-send',
  );
  expect(requests[0]!.body).toMatchObject({
    fileIds: ['44444444-0000-4000-8000-000000000004'],
  });
});

// ATTACH-01a: one named attachment list, every removal behind a confirmation.
test('the attachment list names every source and each removal asks first', async () => {
  const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const { calls } = setup({
    documents: [
      finalized,
      { ...finalized, id: 'doc-extra', number: 'AN-2030-0042' },
    ],
    libraryFiles: [
      {
        id: '44444444-0000-4000-8000-000000000011',
        displayName: 'Fictional Datei',
        mediaType: 'application/pdf',
        sizeBytes: 29,
        state: 'available',
      },
    ],
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  // The document itself is named from the start; declining the confirmation
  // keeps it.
  expect(within(dialog).getAllByText('Angebot AN-2030-0001')[0]).toBeTruthy();
  fireEvent.click(
    within(dialog).getByRole('button', {
      name: 'Angebot AN-2030-0001 entfernen',
    }),
  );
  expect(confirmSpy).toHaveBeenCalled();
  expect(within(dialog).getAllByText('Angebot AN-2030-0001')[0]).toBeTruthy();
  // Confirming removes it for this one mail.
  confirmSpy.mockReturnValue(true);
  fireEvent.click(
    within(dialog).getByRole('button', {
      name: 'Angebot AN-2030-0001 entfernen',
    }),
  );
  expect(within(dialog).queryByText('Angebot AN-2030-0001')).toBeNull();
  // A second event document and a library file can be added.
  addAttachment(dialog, 'Angebot AN-2030-0042');
  expect(within(dialog).getAllByText('Angebot AN-2030-0042')[0]).toBeTruthy();
  addAttachment(dialog, 'Fictional Datei');
  expect(within(dialog).getByText('Fictional Datei')).toBeTruthy();
  const toggle = () =>
    within(dialog).getByRole('button', { name: 'Anhang hinzufügen' });
  const menu = () =>
    within(dialog).getByRole('group', { name: 'Anhang hinzufügen' });
  expect(document.activeElement).toBe(toggle());
  // What is attached is no longer offered; an empty section says so.
  fireEvent.click(toggle());
  expect(
    within(
      within(menu()).getByRole('group', { name: 'Dieses Event' }),
    ).getByText('Keine weiteren Dateien'),
  ).toBeTruthy();
  expect(
    within(within(menu()).getByRole('group', { name: 'Bibliothek' })).getByText(
      'Keine weiteren Dateien',
    ),
  ).toBeTruthy();
  fireEvent.keyDown(menu(), { key: 'Escape' });
  expect(
    within(dialog).queryByRole('group', { name: 'Anhang hinzufügen' }),
  ).toBeNull();
  expect(document.activeElement).toBe(toggle());
  // Escape closed the menu only; the mail dialog stays open.
  expect(dialog.isConnected).toBe(true);
  // The chips form one named list.
  expect(
    within(within(dialog).getByRole('list', { name: 'Anhänge' })).getAllByRole(
      'listitem',
    ),
  ).toHaveLength(2);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  const requests = calls.filter(
    (call) => call.url === '/api/v1/mail/document-send',
  );
  expect(requests[0]!.body).toMatchObject({
    attachDocument: false,
    documentIds: ['doc-extra'],
    fileIds: ['44444444-0000-4000-8000-000000000011'],
  });
});

// ATTACH-01b: files dropped onto the cover text area are uploaded through the
// library endpoint and appear in the one named attachment list.
test('dropping files on the text area uploads them into the attachment list', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  const editor = within(dialog).getByRole('textbox', {
    name: 'Begleittext (optional)',
  });
  dropFiles(editor, [
    new File(['pdf-bytes'], 'Rechnung.pdf', {
      type: 'application/pdf',
    }),
  ]);
  await screen.findByText('Rechnung.pdf');
  expect(within(dialog).getByText('Rechnung.pdf')).toBeTruthy();
  const uploads = calls.filter(
    (call) => call.url === '/api/v1/library-files' && call.method === 'POST',
  );
  expect(uploads).toHaveLength(1);
  expect(uploads[0]!.body).toMatchObject({
    eventId: props.eventId,
    displayName: 'Rechnung.pdf',
    mediaType: 'application/pdf',
  });
  expect(typeof (uploads[0]!.body as { requestId: string }).requestId).toBe(
    'string',
  );
  // The upload travels with the session's CSRF token.
  expect(uploads[0]!.headers).toMatchObject({
    'x-csrf-token': props.csrfToken,
  });
});

test('several dropped files are uploaded one after another', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  const editor = within(dialog).getByRole('textbox', {
    name: 'Begleittext (optional)',
  });
  dropFiles(editor, [
    new File(['pdf-bytes'], 'Rechnung.pdf', {
      type: 'application/pdf',
    }),
    new File(['png-bytes'], 'Foto.png', { type: 'image/png' }),
  ]);
  await screen.findByText('Foto.png');
  expect(within(dialog).getByText('Rechnung.pdf')).toBeTruthy();
  expect(within(dialog).getByText('Foto.png')).toBeTruthy();
  const uploads = calls.filter(
    (call) => call.url === '/api/v1/library-files' && call.method === 'POST',
  );
  expect(uploads).toHaveLength(2);
  expect(
    uploads.map((call) => (call.body as { displayName: string }).displayName),
  ).toEqual(['Rechnung.pdf', 'Foto.png']);
});

test('an unsupported file type is refused with its name and never uploaded', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  const editor = within(dialog).getByRole('textbox', {
    name: 'Begleittext (optional)',
  });
  dropFiles(editor, [
    new File(['x'], 'virus.exe', { type: 'application/x-msdownload' }),
  ]);
  await screen.findByText('virus.exe: Der Dateityp wird nicht unterstützt.');
  expect(
    calls.filter(
      (call) => call.url === '/api/v1/library-files' && call.method === 'POST',
    ),
  ).toHaveLength(0);
});

test('an oversized file is refused with its name and never uploaded', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  const editor = within(dialog).getByRole('textbox', {
    name: 'Begleittext (optional)',
  });
  const file = new File(['pdf-bytes'], 'big.pdf', {
    type: 'application/pdf',
  });
  Object.defineProperty(file, 'size', { value: 20 * 1024 * 1024 });
  dropFiles(editor, [file]);
  await screen.findByText('big.pdf: Die Datei ist größer als 10 MiB.');
  expect(
    calls.filter(
      (call) => call.url === '/api/v1/library-files' && call.method === 'POST',
    ),
  ).toHaveLength(0);
});

test('a failed upload reports the unclear state by name', async () => {
  const { calls } = setup({
    documents: [finalized],
    libraryUpload: () => {
      throw new Error('fiktive Netzwerkstörung');
    },
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  const editor = within(dialog).getByRole('textbox', {
    name: 'Begleittext (optional)',
  });
  dropFiles(editor, [
    new File(['pdf-bytes'], 'Rechnung.pdf', {
      type: 'application/pdf',
    }),
  ]);
  await screen.findByText(
    'Rechnung.pdf: Der Uploadstand ist unklar. Erneut versuchen gleicht denselben Auftrag ab.',
  );
  expect(
    calls.filter(
      (call) => call.url === '/api/v1/library-files' && call.method === 'POST',
    ),
  ).toHaveLength(1);
});

test('the file input uploads chosen files like a drop', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  const input = within(dialog).getByLabelText('Datei zum Anhängen wählen');
  fireEvent.change(input, {
    target: {
      files: [
        new File(['pdf-bytes'], 'Rechnung.pdf', {
          type: 'application/pdf',
        }),
      ],
      value: '',
    },
  });
  await screen.findByText('Rechnung.pdf');
  expect(within(dialog).getByText('Rechnung.pdf')).toBeTruthy();
  const uploads = calls.filter(
    (call) => call.url === '/api/v1/library-files' && call.method === 'POST',
  );
  expect(uploads).toHaveLength(1);
  expect(uploads[0]!.body).toMatchObject({
    displayName: 'Rechnung.pdf',
    mediaType: 'application/pdf',
  });
});

// MAIL-EVENT-01: a free mail from the event - prefilled recipient, one
// durable order, and every refusal names its cause like the document mail.
test('the event composes a free mail with a prefilled recipient', async () => {
  const { calls } = setup({ documents: [finalized] });
  const onMailScheduled = vi.fn();
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
      onMailScheduled={onMailScheduled}
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  // The recipient comes from the event contact; the editor has no
  // placeholder picker - a free mail resolves nothing.
  expect(within(dialog).getByLabelText('An')).toHaveProperty(
    'value',
    'synthetic.contact@example.invalid',
  );
  expect(
    within(dialog).queryByRole('button', { name: 'Platzhalter einfügen' }),
  ).toBeNull();
  fireEvent.change(within(dialog).getByLabelText('Betreff'), {
    target: { value: 'Fiktiver Freie-Mail-Betreff' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  // MAIL-STATUS-01: the mail list is told that a new order exists.
  expect(onMailScheduled).toHaveBeenCalledTimes(1);
  const composeCalls = calls.filter(
    (call) => call.url === '/api/v1/mail/compose',
  );
  expect(composeCalls).toHaveLength(1);
  expect(composeCalls[0]!.body).toMatchObject({
    to: 'synthetic.contact@example.invalid',
    subject: 'Fiktiver Freie-Mail-Betreff',
  });
  expect(
    (composeCalls[0]!.body as { requestId: string }).requestId,
  ).toBeTruthy();
});

// QW5: send later - the chosen local time travels as an instant, the button
// and the confirmation say that the mail is planned.
test('a free mail can be planned for later', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  // DESIGN-103: template before text, the rare choices folded behind it.
  const position = (element: Element, other: Element) =>
    element.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING;
  expect(
    position(
      within(dialog).getByLabelText('Aus Vorlage'),
      dialog.querySelector('.mail-editor-field')!,
    ),
  ).toBeTruthy();
  const options = within(dialog)
    .getByText('Weitere Optionen')
    .closest('details')!;
  expect(options.open).toBe(false);
  fireEvent.change(within(dialog).getByLabelText('Senden am (optional)'), {
    target: { value: '2031-01-15T09:30' },
  });
  // A set time stays visible.
  expect(options.open).toBe(true);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Senden planen' }),
  );
  await screen.findByText(/^Mail geplant\./);
  const [compose] = calls.filter((call) => call.url === '/api/v1/mail/compose');
  expect((compose!.body as { sendAt: string }).sendAt).toBe(
    new Date('2031-01-15T09:30').toISOString(),
  );
});

test('a refused planned time is named and keeps the dialog open', async () => {
  setup({
    documents: [finalized],
    compose: () => Response.json({ error: 'invalid_send_at' }, { status: 400 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  fireEvent.change(within(dialog).getByLabelText('Senden am (optional)'), {
    target: { value: '2020-01-15T09:30' },
  });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Senden planen' }),
  );
  expect(
    (await screen.findAllByText(/Der Sendezeitpunkt muss in der Zukunft/))[0],
  ).toBeTruthy();
  expect(
    screen.getByRole('dialog', { name: 'Neue Mail schreiben' }),
  ).toBeTruthy();
});

test('a refused free mail names its cause and keeps the dialog open', async () => {
  setup({
    documents: [finalized],
    compose: () => Response.json({ error: 'invalid_subject' }, { status: 400 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await waitFor(() =>
    expect(
      within(dialog).getByText(
        /Der Betreff ist zu lang oder enthält unerlaubte Zeichen/,
      ),
    ).toBeTruthy(),
  );
  expect(within(dialog).getByRole('button', { name: 'Senden' })).toBeTruthy();
});

// MAIL-EVENT-01: the composed body travels when there is one, and an
// unclear outcome is named as such - the request id makes a retry safe.
test('a composed body travels as html and an unclear outcome keeps the dialog', async () => {
  const { calls } = setup({
    documents: [finalized],
    compose: () => {
      throw new Error('Fiktive Antwort verloren');
    },
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await waitFor(() =>
    expect(within(dialog).getByText(/Der Ausgang ist unklar/)).toBeTruthy(),
  );
  // An uncertain response must never initiate another send.
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Senden',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(
    calls.filter((call) => call.url === '/api/v1/mail/compose'),
  ).toHaveLength(1);
});

test('a free mail without body sends no bodyHtml and the dialog cancels cleanly', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  // The native cancel gesture (Escape in browsers) closes without an order.
  fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: 'Neue Mail schreiben' }),
    ).toBeNull(),
  );
  expect(
    calls.filter((call) => call.url === '/api/v1/mail/compose'),
  ).toHaveLength(0);
  // An empty body sends no bodyHtml at all - the server derives nothing
  // from a body that does not exist.
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const reopened = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  fireEvent.click(within(reopened).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  const composeCalls = calls.filter(
    (call) => call.url === '/api/v1/mail/compose',
  );
  expect(composeCalls).toHaveLength(1);
  expect(composeCalls[0]!.body).not.toHaveProperty('bodyHtml');
});

// MAIL-EVENT-01: the dialog works without any contact data, a double click
// orders once, and the payload carries no absent links.
test('the compose dialog works without contact data and locks during the order', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(<EventDocuments {...props} contactId={null} eventId="" />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  // No contact: the dialog names that honestly and the field stays empty.
  expect(within(dialog).getByText(/Kein Hauptkontakt zugeordnet/)).toBeTruthy();
  expect(within(dialog).getByLabelText('An')).toHaveProperty('value', '');
  // Without a recipient nothing can be sent; the operator types one.
  fireEvent.change(within(dialog).getByLabelText('An'), {
    target: { value: 'synthetic.other@example.invalid' },
  });
  // A double click orders once - the second click lands while busy.
  const send = within(dialog).getByRole('button', { name: 'Senden' });
  fireEvent.click(send);
  fireEvent.click(send);
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  const composeCalls = calls.filter(
    (call) => call.url === '/api/v1/mail/compose',
  );
  expect(composeCalls).toHaveLength(1);
  // Absent links are absent in the payload - never sent as unknown ids.
  expect(composeCalls[0]!.body).not.toHaveProperty('contactId');
  expect(composeCalls[0]!.body).not.toHaveProperty('eventId');
});

// MAIL-FWD-01: the forwarding switches name their targets and travel as
// switches only - the addresses are resolved on the server.
test('the mail dialog forwards to accounting and app users under its switches', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  // The switches name their targets honestly.
  await waitFor(() =>
    expect(within(dialog).getByText(/Kopie an Buchhaltung/)).toBeTruthy(),
  );
  expect(
    within(dialog).getByText(/synthetic\.accounting@example\.invalid/),
  ).toBeTruthy();
  // Only active app users appear as choices.
  expect(
    within(dialog).getByText(/Kopie an synthetic\.user@example\.invalid/),
  ).toBeTruthy();
  expect(
    within(dialog).queryByText(/synthetic\.inactive@example\.invalid/),
  ).toBeNull();
  fireEvent.click(within(dialog).getByText(/Kopie an Buchhaltung/));
  fireEvent.click(
    within(dialog).getByText(/Kopie an synthetic\.user@example\.invalid/),
  );
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  const sent = calls.filter(
    (call) => call.url === '/api/v1/mail/document-send',
  );
  expect(sent).toHaveLength(1);
  // Switches only - never an address the client could invent.
  expect(sent[0]!.body).toMatchObject({
    forwardAccounting: true,
    forwardUserIds: ['11111111-1111-4111-8111-111111111111'],
  });
});

test('an unfilled forwarding names its cause like every other refusal', async () => {
  setup({
    documents: [finalized],
    compose: () =>
      Response.json({ error: 'forward_unavailable' }, { status: 409 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await waitFor(() =>
    expect(
      within(dialog).getByText(/Die Weiterleitung ist nicht eingerichtet/),
    ).toBeTruthy(),
  );
});

// MAIL-FWD-01: broken forwarding lists never block the dialog - the
// switches stay and the server refuses an unfilled forwarding.
test('a failed forwarding list load leaves both dialogs usable', async () => {
  const { calls } = setup({
    documents: [finalized],
    accessUsers: () => new Response(null, { status: 500 }),
    mailAccounting: () => new Response(null, { status: 500 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  // The switch exists without a named address; no user list appears.
  await waitFor(() =>
    expect(within(dialog).getByText(/Kopie an Buchhaltung/)).toBeTruthy(),
  );
  expect(
    within(dialog).queryByRole('group', { name: 'Kopie an App-User' }),
  ).toBeNull();
  // Toggling the switch off keeps the payload free of forwarding.
  fireEvent.click(within(dialog).getByText(/Kopie an Buchhaltung/));
  fireEvent.click(within(dialog).getByText(/Kopie an Buchhaltung/));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  const sent = calls.filter(
    (call) => call.url === '/api/v1/mail/document-send',
  );
  expect(sent).toHaveLength(1);
  // Toggled off: the switch travels as false and no user ids at all.
  expect(sent[0]!.body).toMatchObject({ forwardAccounting: false });
  expect(sent[0]!.body).not.toHaveProperty('forwardUserIds');
});

// MAIL-FWD-01: odd forwarding answers degrade honestly - no invented
// users, no invented address - and a toggled-off user travels not at all.
test('odd forwarding answers invent nothing and a toggled user is omitted', async () => {
  const { calls } = setup({
    documents: [finalized],
    accessUsers: () => Response.json({ unexpected: true }),
    mailAccounting: () => Response.json({}),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  await waitFor(() =>
    expect(within(dialog).getByText(/Kopie an Buchhaltung/)).toBeTruthy(),
  );
  // No invented user choices and no invented address text.
  expect(
    within(dialog).queryByRole('group', { name: 'Kopie an App-User' }),
  ).toBeNull();
  expect(within(dialog).queryByText(/Kopie an .*@example\.invalid/)).toBeNull();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  const sent = calls.filter((call) => call.url === '/api/v1/mail/compose');
  expect(sent[0]!.body).toMatchObject({ forwardAccounting: false });
  expect(sent[0]!.body).not.toHaveProperty('forwardUserIds');
});

test('a toggled-off app user is omitted from the forwarding', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  const userSwitch = await within(dialog).findByText(
    /Kopie an synthetic\.user@example\.invalid/,
  );
  fireEvent.click(userSwitch);
  fireEvent.click(userSwitch);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  const sent = calls.filter((call) => call.url === '/api/v1/mail/compose');
  expect(sent[0]!.body).not.toHaveProperty('forwardUserIds');
});

// MAIL-UX-02: a broken link names the things to check - contact, event or
// forwarding - and never pretends an account problem.
test('a refused link names contact, event or forwarding as the cause', async () => {
  setup({
    documents: [finalized],
    compose: () => Response.json({ error: 'invalid_link' }, { status: 400 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await waitFor(() =>
    expect(
      within(dialog).getByText(/Kontakt, Event, Weiterleitung oder Signatur/),
    ).toBeTruthy(),
  );
  expect(
    screen.queryByText(/E-Mail-Konto ist nicht vollständig eingerichtet/),
  ).toBeNull();
});

// MAIL-EVENT-02: the free event mail offers the template and every
// attachment source of the document mail - with no document of its own.
test('the free event mail applies a template and carries chosen attachments', async () => {
  const { calls } = setup({
    documents: [finalized],
    mailTemplates: [mailTemplate],
    mailTemplateDetail: {
      ...mailTemplate,
      bodyHtml: '<p>Geplant für {{event}}</p>',
      attachments: [
        {
          libraryFileId: '44444444-0000-4000-8000-000000000003',
          name: 'Standard Datei',
          mediaType: 'application/pdf',
          sizeBytes: 29,
        },
      ],
    },
    libraryFiles: [
      {
        id: '44444444-0000-4000-8000-000000000011',
        displayName: 'Fictional Datei',
        mediaType: 'application/pdf',
        sizeBytes: 29,
        state: 'available',
      },
    ],
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  // No document belongs to a free mail, so none is listed up front.
  expect(within(dialog).queryAllByRole('listitem')).toHaveLength(0);
  await within(dialog).findByRole('option', { name: 'Erinnerung' });
  fireEvent.change(within(dialog).getByLabelText('Aus Vorlage'), {
    target: { value: mailTemplate.id },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Übernehmen' }));
  await within(dialog).findAllByText('Standard Datei');
  expect(within(dialog).getByLabelText('Betreff')).toHaveProperty(
    'value',
    'Erinnerung für {{contact}}',
  );
  addAttachment(dialog, 'Angebot AN-2030-0001');
  expect(within(dialog).getAllByText('Angebot AN-2030-0001')[0]).toBeTruthy();
  addAttachment(dialog, 'Fictional Datei');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  const request = calls.find((call) => call.url === '/api/v1/mail/compose')!;
  expect(request.body).toMatchObject({
    subject: 'Erinnerung für {{contact}}',
    bodyHtml: '<p>Geplant für {{event}}</p>',
    documentIds: [finalized.id],
    fileIds: [
      '44444444-0000-4000-8000-000000000003',
      '44444444-0000-4000-8000-000000000011',
    ],
  });
});

test('a free mail upload attaches the file and a placeholder without value is named', async () => {
  const { calls } = setup({
    documents: [finalized],
    compose: () =>
      Response.json({ error: 'missing_placeholder' }, { status: 400 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  fireEvent.change(within(dialog).getByLabelText('Datei zum Anhängen wählen'), {
    target: {
      files: [new File(['%PDF-1.4'], 'Plan.pdf', { type: 'application/pdf' })],
    },
  });
  await within(dialog).findAllByText('Plan.pdf');
  fireEvent.change(within(dialog).getByLabelText('Betreff'), {
    target: { value: 'Summe {{total}}' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  expect((await within(dialog).findByRole('alert')).textContent).toContain(
    'Ein Platzhalter hat für diese Mail keinen Wert',
  );
  // The dialog stays open with the input intact.
  expect(within(dialog).getByLabelText('Betreff')).toHaveProperty(
    'value',
    'Summe {{total}}',
  );
  const request = calls.find((call) => call.url === '/api/v1/mail/compose')!;
  expect((request.body as { fileIds: string[] }).fileIds).toHaveLength(1);
});

// MAIL-SIG-01b: the standard signature is preselected in both dialogs and
// can be replaced by another one or by none.
const signatures = [
  {
    id: '55555555-0000-4000-8000-000000000001',
    name: 'Standard',
    isDefault: true,
  },
  {
    id: '55555555-0000-4000-8000-000000000002',
    name: 'Kurz',
    isDefault: false,
  },
];

test('the document mail preselects the standard signature and can send none', async () => {
  const { calls } = setup({ documents: [finalized], signatures });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const dialog = await openMailSend(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  );
  const choice = await within(dialog).findByLabelText('Signatur');
  await waitFor(() =>
    expect(choice).toHaveProperty('value', signatures[0]!.id),
  );
  expect(
    within(choice)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(['Standard (Standard)', 'Kurz', 'Keine Signatur']);
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Vorschau anzeigen' }),
  );
  await waitFor(() =>
    expect(
      calls.find((call) => call.url === '/api/v1/mail/document-send/preview')
        ?.body,
    ).toMatchObject({ signatureId: signatures[0]!.id }),
  );
  fireEvent.change(choice, { target: { value: 'none' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  const send = calls.find((call) => call.url === '/api/v1/mail/document-send')!;
  expect(send.body).not.toHaveProperty('signatureId');
});

test('the free mail sends the signature chosen instead of the standard', async () => {
  const { calls } = setup({ documents: [finalized], signatures });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  const choice = await within(dialog).findByLabelText('Signatur');
  await waitFor(() =>
    expect(choice).toHaveProperty('value', signatures[0]!.id),
  );
  fireEvent.change(choice, { target: { value: signatures[1]!.id } });
  fireEvent.change(within(dialog).getByLabelText('Betreff'), {
    target: { value: 'Fiktiv' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  expect(
    calls.find((call) => call.url === '/api/v1/mail/compose')!.body,
  ).toMatchObject({ signatureId: signatures[1]!.id });
});

test('without any signature the dialog offers no choice and sends none', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  await waitFor(() =>
    expect(calls.some((call) => call.url === '/api/v1/mail-signatures')).toBe(
      true,
    ),
  );
  expect(within(dialog).queryByLabelText('Signatur')).toBeNull();
  fireEvent.change(within(dialog).getByLabelText('Betreff'), {
    target: { value: 'Fiktiv' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  await screen.findByText(
    'Mail in der Warteschlange. Den Versandstatus zeigt der Bereich „E-Mails“.',
  );
  expect(
    calls.find((call) => call.url === '/api/v1/mail/compose')!.body,
  ).not.toHaveProperty('signatureId');
});

// UI-PARITY-03: Bookitup's "Dokument bereitstellen" - preview and every
// delivery way of a finalized document in one view.
test('a final document is delivered from one view with preview and actions', async () => {
  setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  expect(
    screen.queryByRole('link', {
      name: 'Angebot AN-2030-0001 als PDF öffnen',
    }),
  ).toBeNull();
  expect(
    screen.queryByRole('button', {
      name: 'Angebot AN-2030-0001 per E-Mail senden',
    }),
  ).toBeNull();
  fireEvent.click(trigger);
  const view = await screen.findByRole('dialog', {
    name: 'Dokument bereitstellen',
  });
  // nginx lets the admin frame only this PDF route: the preview is embedded,
  // and the new tab stays for printing.
  expect(
    within(view)
      .getByTitle('Vorschau Angebot AN-2030-0001')
      .getAttribute('src'),
  ).toBe('/api/v1/documents/' + finalized.id + '/pdf');
  const preview = within(view).getByRole('link', {
    name: 'In neuem Tab öffnen',
  });
  expect(preview.getAttribute('href')).toBe(
    '/api/v1/documents/' + finalized.id + '/pdf',
  );
  expect(preview.getAttribute('target')).toBe('_blank');
  expect(
    within(view)
      .getByRole('link', { name: 'Herunterladen' })
      .hasAttribute('download'),
  ).toBe(true);
  expect(
    within(view).getByText(/Online freigeben gibt es noch nicht/),
  ).toBeTruthy();
  // The stored accounting address enables the accounting send.
  const accounting = within(view).getByRole('button', {
    name: 'An Buchhaltung senden',
  });
  await waitFor(() => expect(accounting).toHaveProperty('disabled', false));
  fireEvent.click(accounting);
  const mail = await screen.findByRole('dialog', {
    name: 'Dokument per E-Mail senden',
  });
  expect(within(mail).getByLabelText('Empfänger')).toHaveProperty(
    'value',
    'synthetic.accounting@example.invalid',
  );
  expect(
    screen.queryByRole('dialog', { name: 'Dokument bereitstellen' }),
  ).toBeNull();
});

test('the customer mail and closing return to the document row', async () => {
  // A real browser's modal path: showModal exists and opens the dialog.
  // jsdom has none, so it is defined for this test and removed again.
  const showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: showModal,
  });
  setup({
    documents: [finalized],
    mailAccounting: () => Response.json({ accountingRecipient: '' }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  fireEvent.click(trigger);
  let view = await screen.findByRole('dialog', {
    name: 'Dokument bereitstellen',
  });
  // Without an accounting address the action says where to set one.
  expect(
    within(view).getByRole('button', { name: 'An Buchhaltung senden' }),
  ).toHaveProperty('disabled', true);
  expect(within(view).getByText(/Buchhaltungs-Mail hinterlegen/)).toBeTruthy();
  fireEvent.mouseDown(view, { clientX: -1, clientY: -1 });
  expect(
    screen.queryByRole('dialog', { name: 'Dokument bereitstellen' }),
  ).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  fireEvent.click(trigger);
  view = await screen.findByRole('dialog', { name: 'Dokument bereitstellen' });
  fireEvent.click(
    within(view).getByRole('button', { name: 'E-Mail an Kunden' }),
  );
  const mail = await screen.findByRole('dialog', {
    name: 'Dokument per E-Mail senden',
  });
  expect(within(mail).getByLabelText('Empfänger')).toHaveProperty(
    'value',
    'synthetic.contact@example.invalid',
  );
  expect(showModal).toHaveBeenCalled();
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
});

// UI-PARITY-02: the E-Mails area asks for a new mail; the dialog must open at
// once, also while the documents are still loading.
test('a requested free mail opens while the documents still load', async () => {
  setup({ documents: [finalized] });
  const loaded = globalThis.fetch;
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
    url.startsWith('/api/v1/documents')
      ? new Promise<Response>(() => {})
      : loaded(url, init),
  );
  const trigger = document.createElement('button');
  document.body.append(trigger);
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
      composeRequest={{ id: 1, trigger }}
    />,
  );
  expect(screen.getByText('Dateien werden geladen …')).toBeTruthy();
  expect(
    await screen.findByRole('dialog', { name: 'Neue Mail schreiben' }),
  ).toBeTruthy();
  trigger.remove();
});

// UI-BKP-07: from the E-Mails area the new mail opens inline in the reading
// pane's slot, without a modal; Escape closes it and returns the focus.
test('a requested free mail opens inline in the reading pane slot', async () => {
  setup({ documents: [finalized] });
  const show = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  const showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  const native = Object.getOwnPropertyDescriptors(HTMLDialogElement.prototype);
  Object.assign(HTMLDialogElement.prototype, { show, showModal });
  const slot = document.createElement('div');
  slot.id = 'event-mail-compose-slot';
  const trigger = document.createElement('button');
  document.body.append(slot, trigger);
  render(<EventDocuments {...props} composeRequest={{ id: 1, trigger }} />);
  const compose = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  expect(slot.contains(compose)).toBe(true);
  expect(compose.getAttribute('aria-modal')).toBe('false');
  expect(compose.className).toContain('mail-compose-inline');
  expect(show).toHaveBeenCalled();
  expect(showModal).not.toHaveBeenCalled();
  fireEvent.keyDown(compose, { key: 'Enter' });
  expect(screen.getByRole('dialog', { name: 'Neue Mail schreiben' })).toBe(
    compose,
  );
  fireEvent.keyDown(compose, { key: 'Escape' });
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: 'Neue Mail schreiben' }),
    ).toBeNull(),
  );
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  for (const name of ['show', 'showModal'] as const)
    if (native[name])
      Object.defineProperty(HTMLDialogElement.prototype, name, native[name]);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  slot.remove();
  trigger.remove();
});

// The default subject of a document mail names what it is for.
test('document mail subjects name the kind, the event, its date and the number', () => {
  const offer = { kind: 'offer', number: 'AN-2031-0001' };
  expect(documentMailSubject(offer, 'Fiktives Sommerfest', '2031-07-12')).toBe(
    'Angebot für Fiktives Sommerfest am 12.07.2031 – AN-2031-0001',
  );
  expect(documentMailSubject(offer, 'Fiktives Sommerfest', null)).toBe(
    'Angebot für Fiktives Sommerfest – AN-2031-0001',
  );
  expect(
    documentMailSubject(
      { kind: 'invoice', invoiceRole: 'final', number: null },
      ' Fiktive Feier ',
      'kein-datum',
    ),
  ).toBe('Schlussrechnung für Fiktive Feier');
  expect(documentMailSubject(offer, '  ', '2031-07-12')).toBe(
    'Angebot AN-2031-0001',
  );
  expect(documentMailSubject({ kind: 'offer', number: null }, null, null)).toBe(
    'Angebot',
  );
});

// UI-BKP-10: a document linked from the overview opens once it has loaded -
// an editable draft in its editor, a finished document at its marked row.
test('a linked draft opens in its editor and a linked final document is focused', async () => {
  setup({ documents: [draft, finalized] });
  const view = render(<EventDocuments {...props} openDocumentId={draft.id} />);
  expect(
    await screen.findByRole('region', { name: 'Angebot bearbeiten' }),
  ).toBeTruthy();
  view.unmount();
  setup({ documents: [draft, finalized] });
  render(<EventDocuments {...props} openDocumentId={finalized.id} />);
  await waitFor(() =>
    expect(document.activeElement?.id).toBe('document-row-' + finalized.id),
  );
  expect(
    document.getElementById('document-row-' + finalized.id)!.dataset.opened,
  ).toBe('true');
  expect(
    screen.queryByRole('region', { name: 'Angebot bearbeiten' }),
  ).toBeNull();
});

test('an unknown linked document changes nothing', async () => {
  setup({ documents: [draft] });
  render(
    <EventDocuments
      {...props}
      openDocumentId="99999999-9999-4999-8999-999999999999"
    />,
  );
  await screen.findByText(/Angelegt am/);
  expect(
    screen.queryByRole('region', { name: 'Angebot bearbeiten' }),
  ).toBeNull();
  expect(document.activeElement).toBe(document.body);
});

test.each(['compose', 'document-send'])(
  'the %s form saves a draft without scheduling delivery',
  async (form) => {
    const { calls } = setup({ documents: [finalized] });
    render(<EventDocuments {...props} contactEmail="" />);
    let dialog: HTMLElement;
    if (form === 'compose') {
      fireEvent.click(
        await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
      );
      dialog = await screen.findByRole('dialog', {
        name: 'Neue Mail schreiben',
      });
    } else {
      dialog = await openMailSend(
        await screen.findByRole('button', {
          name: 'Angebot AN-2030-0001 bereitstellen',
        }),
      );
    }
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Als Entwurf speichern' }),
    );
    await screen.findByText('Entwurf gespeichert.');
    expect(
      calls.find((call) => call.url === '/api/v1/mail/' + form)?.body,
    ).toMatchObject({ saveAsDraft: true });
  },
);

test('the document list refreshes when the worker confirms a dispatch', async () => {
  const invoice = {
    ...invoiceFinal,
    id: '71000000-1111-4111-8111-111111111111',
  };
  const offer = {
    ...acceptedOffer,
    id: '72000000-1111-4111-8111-111111111111',
  };
  const { state } = setup({ documents: [invoice, offer] });
  const { rerender } = render(
    <EventDocuments {...props} dispatchRevision={0} />,
  );
  const invoices = await screen.findByRole('region', { name: 'Rechnungen' });
  expect(within(invoices).queryByText(/Versendet/)).toBeNull();
  const mailSentAt = '2030-01-01T10:15:00.000Z';
  const sentOffer = {
    ...offer,
    offerStatus: 'sent' as const,
    mailSentAt,
  };
  const sentInvoice = { ...invoice, mailSentAt };
  state.documents = [sentInvoice, sentOffer];
  rerender(<EventDocuments {...props} dispatchRevision={1} />);
  await within(invoices).findByText(/Versendet am/);
  const offers = screen.getByRole('region', { name: 'Angebote' });
  expect(within(offers).getAllByText(/^Versendet$/)).toHaveLength(1);
});

test('a final invoice opens the regular editor only after confirming', async () => {
  setup({ documents: [invoiceFinal] });
  const requests: unknown[] = [];
  const revision = {
    ...invoiceDraft,
    id: 'doc-re-revision',
    ...invoiceWording,
    lines: [storedLine],
  };
  const baseFetch = globalThis.fetch;
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url.endsWith('/same-number-revision')) {
      requests.push(JSON.parse(String(init?.body)));
      return Promise.resolve(Response.json(revision, { status: 201 }));
    }
    if (url.endsWith('/doc-re-revision'))
      return Promise.resolve(Response.json(revision));
    return baseFetch(url, init);
  });
  render(<EventDocuments {...props} />);
  const edit = await screen.findByRole('button', {
    name: 'Rechnung RE-2030-0001 bearbeiten',
  });
  fireEvent.click(edit);
  const dialog = screen.getByRole('dialog', {
    name: 'Rechnung bereits finalisiert',
  });
  expect(within(dialog).getByText(/Nummer gleich/)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
  expect(requests).toEqual([]);
  expect(document.activeElement).toBe(edit);
  fireEvent.click(edit);
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Trotzdem bearbeiten',
    }),
  );
  const editor = await screen.findByRole('region', {
    name: 'Rechnung bearbeiten',
  });
  await within(editor).findByLabelText('Betreff');
  expect(within(editor).getByLabelText('Menge')).toBeTruthy();
  expect(within(editor).getByLabelText('Art des Gesamtrabatts')).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Überarbeitung finalisieren' }),
  ).toBeTruthy();
  expect(requests).toEqual([{ version: 2 }]);
  fireEvent.click(
    within(editor).getByRole('button', { name: /Bearbeitung schließen/ }),
  );
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Rechnung RE-2030-0001 bearbeiten' }),
    ),
  );
});

test('invoice history distinguishes archived invoices and legacy amendments', async () => {
  setup({ documents: [invoiceFinal] });
  const baseFetch = globalThis.fetch;
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (!url.endsWith('/amendments')) return baseFetch(url, init);
    return Promise.resolve(
      Response.json([
        { revision: 2, createdAt: '2030-11-01T09:00:00Z', fullInvoice: true },
        { revision: 1, createdAt: '2030-10-30T09:00:00Z' },
      ]),
    );
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Rechnung RE-2030-0001 bearbeiten',
    }),
  );
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Frühere Fassungen',
    }),
  );
  const history = screen.getByRole('dialog', { name: 'Frühere Fassungen' });
  const archived = await within(history).findByRole('link', {
    name: 'Archivierte Fassung 2 öffnen',
  });
  expect(archived.getAttribute('href')).toBe(
    '/api/v1/documents/doc-re-1/amendments/2/pdf',
  );
  expect(
    within(history).getByRole('link', { name: 'Berichtigungs-PDF 1 öffnen' }),
  ).toBeTruthy();
});

test('invoice revision failures keep the invoice accessible and can be retried', async () => {
  setup({ documents: [invoiceFinal] });
  const baseFetch = globalThis.fetch;
  const replies = [
    Response.json({ error: 'conflict' }, { status: 409 }),
    Response.json({}, { status: 503 }),
    Response.json({}, { status: 201 }),
  ];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url.endsWith('/same-number-revision'))
      return Promise.resolve(replies.shift());
    return baseFetch(url, init);
  });
  render(<EventDocuments {...props} />);
  const name = 'Rechnung RE-2030-0001 bearbeiten';
  for (const message of [
    /zwischenzeitlich geändert/,
    /konnte nicht geöffnet werden/,
    /konnte nicht geöffnet werden/,
  ]) {
    fireEvent.click(await screen.findByRole('button', { name }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Trotzdem bearbeiten',
      }),
    );
    await screen.findByText(message);
    expect(
      screen.queryByRole('region', { name: 'Rechnung bearbeiten' }),
    ).toBeNull();
  }
  expect(replies).toHaveLength(0);
});

test('invoice history reports an empty archive and a failed load', async () => {
  setup({ documents: [invoiceFinal] });
  const baseFetch = globalThis.fetch;
  const replies = [Response.json([]), Response.json({}, { status: 503 })];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url.endsWith('/amendments')) return Promise.resolve(replies.shift());
    return baseFetch(url, init);
  });
  render(<EventDocuments {...props} />);
  const edit = await screen.findByRole('button', {
    name: 'Rechnung RE-2030-0001 bearbeiten',
  });
  for (const message of [
    /noch keine frühere Fassung/,
    /konnten nicht geladen werden/,
  ]) {
    fireEvent.click(edit);
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Frühere Fassungen',
      }),
    );
    const history = screen.getByRole('dialog', { name: 'Frühere Fassungen' });
    await within(history).findByText(message);
    fireEvent.click(within(history).getByRole('button', { name: 'Schließen' }));
    expect(document.activeElement).toBe(edit);
  }
});

// VA-02: Mahnung, Lieferschein and Packliste start from one of their templates.
test('a delivery note is created from its own template for this event', async () => {
  const deliveryNote = {
    ...created,
    id: 'doc-ls-1',
    kind: 'delivery_note',
    templateId: 'tpl-ls',
    netMinor: 0,
    taxMinor: 0,
    grossMinor: 0,
  };
  const { calls } = setup({
    templates: [
      ...templates,
      {
        id: 'tpl-ls',
        kind: 'delivery_note',
        name: 'Fictional delivery note',
        state: 'active',
      },
      {
        id: 'tpl-ls-old',
        kind: 'delivery_note',
        name: 'Archived delivery note',
        state: 'archived',
      },
    ],
    create: () => Response.json(deliveryNote, { status: 201 }),
  });
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  // The offer chooser never lists templates of the other kinds.
  expect(
    Array.from(
      (screen.getByLabelText('Vorlage') as HTMLSelectElement).options,
    ).map((option) => option.text),
  ).toEqual(['Ohne Vorlage', 'Fictional offer']);
  fireEvent.change(screen.getByLabelText('Dokumentenart'), {
    target: { value: 'delivery_note' },
  });
  await screen.findByRole('dialog', { name: 'Lieferschein anlegen' });
  const select = screen.getByLabelText('Vorlage') as HTMLSelectElement;
  expect(Array.from(select.options).map((option) => option.text)).toEqual([
    'Fictional delivery note',
  ]);
  expect(select.value).toBe('tpl-ls');
  fireEvent.click(screen.getByRole('button', { name: 'Entwurf anlegen' }));
  expect(await screen.findByText('Entwurf angelegt.')).toBeTruthy();
  expect(calls.find((call) => call.method === 'POST')).toMatchObject({
    url: '/api/v1/documents',
    body: { templateId: 'tpl-ls', eventId: 'event-1', contactId: 'contact-1' },
  });
});

test('a kind without an active template points to the template settings', async () => {
  const { calls } = setup();
  render(<EventDocuments {...props} />);
  await openOfferCreate();
  fireEvent.change(screen.getByLabelText('Dokumentenart'), {
    target: { value: 'packing_list' },
  });
  await screen.findByRole('dialog', { name: 'Packliste anlegen' });
  expect(
    screen.getByText(/Keine aktive Vorlage für Packliste/).textContent,
  ).toContain('Einstellungen → Dokumentvorlagen');
  expect(screen.queryByRole('button', { name: 'Entwurf anlegen' })).toBeNull();
  expect(calls.some((call) => call.method === 'POST')).toBe(false);
});

test('mail picker displays real sizes and tolerates missing file and document metadata', async () => {
  setup({
    documents: [
      finalized,
      {
        ...finalized,
        id: 'doc-undated',
        number: 'AN-2030-0043',
        finalizedAt: null,
      },
    ],
    libraryFiles: [
      {
        id: 'small',
        displayName: 'Fiktiv klein',
        state: 'available',
        sizeBytes: 12,
        uploadedDate: '2030-10-26',
      },
      {
        id: 'medium',
        displayName: 'Fiktiv mittel',
        state: 'available',
        sizeBytes: 2048,
        uploadedDate: '2030-10-26',
      },
      {
        id: 'large',
        displayName: 'Fiktiv groß',
        state: 'available',
        sizeBytes: 1572864,
        uploadedDate: '2030-10-26',
      },
      {
        id: 'unknown',
        displayName: 'Fiktiv unbekannt',
        state: 'available',
        uploadedDate: '',
      },
    ],
  });
  render(
    <EventDocuments {...props} contactEmail="synthetic@example.invalid" />,
  );
  const dialog = await openMailSend(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  );
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Anhang hinzufügen' }),
  );
  const menu = within(dialog).getByRole('group', { name: 'Anhang hinzufügen' });
  await within(menu).findByText('Fiktiv groß');
  expect(within(menu).getByText('26.10.2030 · 12 B')).toBeTruthy();
  expect(within(menu).getByText('26.10.2030 · 2 KiB')).toBeTruthy();
  expect(within(menu).getByText('26.10.2030 · 1,5 MiB')).toBeTruthy();
  expect(within(menu).getByText('Fiktiv unbekannt')).toBeTruthy();
  expect(
    within(menu).getByRole('checkbox', { name: 'Angebot AN-2030-0043' }),
  ).toBeTruthy();
});

test('mail picker distinguishes failed and malformed file sources from empty lists', async () => {
  setup({
    documents: [finalized],
    library: () => new Response(null, { status: 503 }),
    eventLibrary: () => Response.json({ unexpected: true }),
  });
  render(
    <EventDocuments {...props} contactEmail="synthetic@example.invalid" />,
  );
  const dialog = await openMailSend(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  );
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Anhang hinzufügen' }),
  );
  const menu = within(dialog).getByRole('group', { name: 'Anhang hinzufügen' });
  expect(
    await within(menu).findAllByText(
      'Diese Dateien konnten nicht geladen werden.',
    ),
  ).toHaveLength(2);
});

test('each invalid mail upload remains visible until explicitly removed', async () => {
  setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  dropFiles(
    within(dialog).getByRole('textbox', { name: 'Begleittext (optional)' }),
    [
      new File(['x'], 'Erstes.exe', { type: 'application/x-msdownload' }),
      new File(['x'], 'Zweites.exe', { type: 'application/x-msdownload' }),
    ],
  );
  await within(dialog).findByText(
    'Zweites.exe: Der Dateityp wird nicht unterstützt.',
  );
  expect(
    within(dialog).getByText(
      'Erstes.exe: Der Dateityp wird nicht unterstützt.',
    ),
  ).toBeTruthy();
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Senden',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});

test('retry reconciles only the failed upload with its original request id', async () => {
  let attempt = 0;
  const { calls } = setup({
    documents: [finalized],
    libraryUpload: (body) => {
      const file = body as { displayName: string; mediaType: string };
      if (file.displayName === 'Zwei.pdf' && attempt++ === 0)
        throw new Error('Netzwerk');
      return Response.json(
        {
          id: file.displayName,
          displayName: file.displayName,
          mediaType: file.mediaType,
          sizeBytes: 1024,
        },
        { status: 201 },
      );
    },
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const dialog = await openMailSend(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  );
  dropFiles(
    within(dialog).getByRole('textbox', { name: 'Begleittext (optional)' }),
    [
      new File(['a'], 'Eins.pdf', { type: 'application/pdf' }),
      new File(['b'], 'Zwei.pdf', { type: 'application/pdf' }),
    ],
  );
  const retry = await within(dialog).findByRole('button', {
    name: 'Erneut versuchen',
  });
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Senden',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.click(retry);
  await within(dialog).findByText('Zwei.pdf');
  const uploads = calls
    .filter(
      (call) => call.url === '/api/v1/library-files' && call.method === 'POST',
    )
    .map((call) => call.body as { displayName: string; requestId: string });
  expect(uploads.map((file) => file.displayName)).toEqual([
    'Eins.pdf',
    'Zwei.pdf',
    'Zwei.pdf',
  ]);
  expect(uploads[1]!.requestId).toBe(uploads[2]!.requestId);
  expect(within(dialog).getByText(/Bekannte Anhangsgröße: 2 KiB/)).toBeTruthy();
  expect(within(dialog).getByText(/PDF-Größen noch unbekannt/)).toBeTruthy();
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Senden',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(false);
});

test('invalid uploads can be dismissed independently and duplicate selections are ignored', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const dialog = await openMailSend(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  );
  const editor = within(dialog).getByRole('textbox', {
    name: 'Begleittext (optional)',
  });
  const file = new File(['a'], 'Eins.pdf', { type: 'application/pdf' });
  dropFiles(editor, [file, file, new File(['x'], 'Falsch.exe')]);
  await within(dialog).findByText('Eins.pdf');
  dropFiles(editor, [file]);
  expect(
    calls.filter(
      (call) => call.url === '/api/v1/library-files' && call.method === 'POST',
    ),
  ).toHaveLength(1);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Entfernen' }));
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Senden',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(false);
});

test('server rejection is explained and cannot be retried as an uncertain upload', async () => {
  setup({
    documents: [finalized],
    libraryUpload: () => new Response(null, { status: 415 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const dialog = await openMailSend(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  );
  dropFiles(
    within(dialog).getByRole('textbox', { name: 'Begleittext (optional)' }),
    [new File(['a'], 'Falsch.pdf', { type: 'application/pdf' })],
  );
  await within(dialog).findByText(/Der Dateiinhalt passt nicht zum Dateityp/);
  expect(
    within(dialog).queryByRole('button', { name: 'Erneut versuchen' }),
  ).toBeNull();
});

test('sending and closing are blocked while an upload is in progress', async () => {
  let finish!: (response: Response) => void;
  const { calls } = setup({
    documents: [finalized],
    libraryUpload: () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const dialog = await openMailSend(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  );
  dropFiles(
    within(dialog).getByRole('textbox', { name: 'Begleittext (optional)' }),
    [new File(['a'], 'Warten.pdf', { type: 'application/pdf' })],
  );
  await waitFor(() => expect(typeof finish).toBe('function'));
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Senden',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(
    (
      within(dialog).getByRole('button', {
        name: 'Abbrechen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(dialog.isConnected).toBe(true);
  finish(
    Response.json(
      {
        id: 'wait-file',
        displayName: 'Warten.pdf',
        mediaType: 'application/pdf',
        sizeBytes: 1024,
      },
      { status: 201 },
    ),
  );
  await within(dialog).findByText('Warten.pdf');
  expect(
    calls.filter((call) => call.url.includes('document-send')),
  ).toHaveLength(0);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
  expect(dialog.isConnected).toBe(false);
});

test('empty files are rejected and equal metadata does not discard different files', async () => {
  const { calls } = setup({ documents: [finalized] });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const dialog = await openMailSend(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  );
  const files = ['a', 'b'].map(
    (content) =>
      new File([content], 'Gleich.pdf', {
        type: 'application/pdf',
        lastModified: 1,
      }),
  );
  dropFiles(
    within(dialog).getByRole('textbox', { name: 'Begleittext (optional)' }),
    [...files, new File([], 'Leer.pdf', { type: 'application/pdf' })],
  );
  await within(dialog).findByText(
    'Leer.pdf: Die Datei ist leer. Bitte eine andere Datei wählen.',
  );
  expect(
    calls.filter(
      (call) => call.url === '/api/v1/library-files' && call.method === 'POST',
    ),
  ).toHaveLength(2);
});

test('uncertain uploads require confirmation to discard', async () => {
  const confirm = vi
    .spyOn(window, 'confirm')
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  setup({
    documents: [finalized],
    libraryUpload: () => new Response(null, { status: 500 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const dialog = await openMailSend(
    await screen.findByRole('button', {
      name: 'Angebot AN-2030-0001 bereitstellen',
    }),
  );
  dropFiles(
    within(dialog).getByRole('textbox', { name: 'Begleittext (optional)' }),
    [new File(['a'], 'Unklar.pdf', { type: 'application/pdf' })],
  );
  const remove = await within(dialog).findByRole('button', {
    name: 'Entfernen',
  });
  fireEvent.click(remove);
  expect(
    within(dialog).getByText(/Unklar.pdf: Der Uploadstand ist unklar/),
  ).toBeTruthy();
  fireEvent.click(remove);
  expect(
    within(dialog).queryByText(/Unklar.pdf: Der Uploadstand ist unklar/),
  ).toBeNull();
  confirm.mockRestore();
});

test('opens the existing invoice from its confirmation without creating another', async () => {
  const invoice = {
    ...invoiceFinal,
    sourceDocumentId: finalizedConfirmation.id,
    sourceNumber: finalizedConfirmation.number,
  };
  setup({ documents: [acceptedOffer, finalizedConfirmation, invoice] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  const link = within(row).getByRole('link', {
    name: /Rechnung RE-2030-0001 öffnen/,
  });
  expect(
    within(row).queryByRole('button', { name: /Rechnung erstellen/ }),
  ).toBeNull();
  fireEvent.click(link);
  expect(document.activeElement?.id).toBe('document-row-' + invoice.id);
});

test('shows only linked follow-ups and preserves explicit creation choices', async () => {
  const unrelated = { ...invoiceFinal, sourceDocumentId: 'another-source' };
  const correction = { ...correctionDraft, sourceDocumentId: invoiceFinal.id };
  setup({
    documents: [acceptedOffer, finalizedConfirmation, unrelated, correction],
  });
  render(<EventDocuments {...props} />);
  const offers = await screen.findByRole('region', { name: 'Angebote' });
  const offer = within(offers).getByRole('listitem');
  expect(
    within(offer).getByRole('link', {
      name: /Auftragsbestätigung AB-2030-0001 öffnen/,
    }),
  ).toBeTruthy();
  expect(
    within(offer).queryByRole('link', { name: /Rechnung .* öffnen/ }),
  ).toBeNull();
  const orders = screen.getByRole('region', { name: 'Auftragsbestätigungen' });
  const order = within(orders).getByRole('listitem');
  expect(
    within(order).getByRole('button', { name: /Rechnung erstellen/ }),
  ).toBeTruthy();
  expect(
    within(order).getByRole('button', { name: /Schlussrechnung erstellen/ }),
  ).toBeTruthy();
  const invoices = screen.getByRole('region', { name: 'Rechnungen' });
  expect(
    within(invoices).getByRole('link', {
      name: /Rechnungskorrektur Entwurf öffnen/,
    }),
  ).toBeTruthy();
});

test('withdrawn offers and drafts do not gain creation actions', async () => {
  setup({
    documents: [
      { ...acceptedOffer, offerStatus: 'withdrawn' as const },
      confirmationDraft,
    ],
  });
  render(<EventDocuments {...props} />);
  const offers = await screen.findByRole('region', { name: 'Angebote' });
  const row = within(offers).getByRole('listitem');
  expect(within(row).queryByRole('button', { name: /erstellen/ })).toBeNull();
  expect(
    within(row).getByRole('link', {
      name: /Auftragsbestätigung Entwurf öffnen/,
    }),
  ).toBeTruthy();
  const orders = screen.getByRole('region', { name: 'Auftragsbestätigungen' });
  expect(
    within(orders).queryByRole('button', { name: /Rechnung erstellen/ }),
  ).toBeNull();
});

test('keeps the existing invoice first and folds other linked documents', async () => {
  const invoice = {
    ...invoiceFinal,
    sourceDocumentId: finalizedConfirmation.id,
  };
  const deposit = {
    ...depositDraft,
    sourceDocumentId: finalizedConfirmation.id,
  };
  setup({ documents: [finalizedConfirmation, deposit, invoice] });
  render(<EventDocuments {...props} />);
  const orders = await screen.findByRole('region', {
    name: 'Auftragsbestätigungen',
  });
  const row = within(orders).getByRole('listitem');
  const invoiceLink = within(row).getByRole('link', {
    name: /Rechnung RE-2030-0001 öffnen/,
  });
  const otherLinks = within(row)
    .getByText('Weitere Folgebelege')
    .closest('details');
  expect(otherLinks?.querySelector('a')?.textContent).toMatch(
    /Anzahlungsrechnung/,
  );
  expect(otherLinks?.contains(invoiceLink)).toBe(false);
  expect(
    within(row).queryByRole('button', { name: /Rechnung erstellen/ }),
  ).toBeNull();
});

test('disables document kinds without prerequisites and enables eligible ones', async () => {
  for (const available of [false, true]) {
    setup({
      documents: available ? [otherAcceptedOffer, finalizedConfirmation] : [],
    });
    const view = render(<EventDocuments {...props} />);
    await openOfferCreate();
    const select = screen.getByLabelText('Dokumentenart');
    for (const kind of [
      'order_confirmation',
      'deposit_invoice',
      'final_invoice',
      'correction',
    ]) {
      const option = select.querySelector(
        'option[value="' + kind + '"]',
      ) as HTMLOptionElement;
      expect(option.disabled).toBe(!available);
      if (!available) expect(option.textContent).toMatch(/erforderlich/);
    }
    expect(
      (select.querySelector('option[value="invoice"]') as HTMLOptionElement)
        .disabled,
    ).toBe(false);
    view.unmount();
    cleanup();
  }
});

test('payment preview shows invoice, open amount, entry and remainder before saving', async () => {
  setup({
    documents: [invoicePartiallyPaid],
    payments: () => Response.json(paymentRows),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Rechnung RE-2030-0001 Zahlung erfassen',
    }),
  );
  const form = await screen.findByRole('form', { name: 'Zahlung erfassen' });
  await within(form).findByRole('list', { name: 'Erfasste Zahlungen' });
  fireEvent.change(within(form).getByLabelText('Betrag in €'), {
    target: { value: '100,00' },
  });
  expect(
    within(form).getByLabelText('Zahlungsübersicht').textContent,
  ).toContain('RE-2030-0001');
  expect(
    within(form).getByLabelText('Zahlungsübersicht').textContent,
  ).toContain('Rest 49,00 €');
  fireEvent.change(within(form).getByLabelText('Zahlungsdatum'), {
    target: { value: '2030-10-26' },
  });
  expect(within(form).getByText(/Mögliche doppelte Zahlung/)).toBeTruthy();
});

test('uncertain payment must reload before retry with the same request', async () => {
  const { calls } = setup({
    documents: [invoiceFinal],
    recordPayment: () => {
      throw new Error('offline');
    },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Rechnung RE-2030-0001 Zahlung erfassen',
    }),
  );
  const form = await screen.findByRole('form', { name: 'Zahlung erfassen' });
  await within(form).findByText('Noch keine Zahlung erfasst.');
  fireEvent.change(within(form).getByLabelText('Betrag in €'), {
    target: { value: '12,34' },
  });
  fireEvent.click(
    within(form).getByRole('button', { name: 'Zahlung speichern' }),
  );
  await within(form).findByText(/Antwort unklar/);
  expect(
    (
      within(form).getByRole('button', {
        name: 'Zahlung speichern',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.click(
    within(form).getByRole('button', { name: 'Zahlungsstand neu laden' }),
  );
  const retry = await within(form).findByRole('button', {
    name: 'Zahlung erneut speichern',
  });
  fireEvent.click(retry);
  await within(form).findByText(/Antwort unklar/);
  const posts = calls.filter(
    (call) => call.method === 'POST' && call.url.endsWith('/payments'),
  );
  expect(posts).toHaveLength(2);
  expect(posts[1]!.body).toEqual(posts[0]!.body);
  sessionStorage.removeItem('ak:pending-payment:' + props.eventId);
});

test('a payment found on reconciliation clears the pending request without another write', async () => {
  const id = '33333333-3333-4333-8333-333333333333';
  const requestId = '44444444-4444-4444-8444-444444444444';
  const key = 'ak:pending-payment:' + props.eventId;
  await writePendingPayment(key, props.csrfToken, {
    documentId: id,
    requestId,
    date: '2030-10-26',
    amount: '100,00',
    method: 'bank_transfer',
    note: '',
  });
  const { calls } = setup({
    documents: [{ ...invoicePartiallyPaid, id }],
    payments: () =>
      Response.json([{ ...paymentRows[0], id: requestId, documentId: id }]),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Rechnung RE-2030-0001 Zahlung erfassen',
    }),
  );
  const form = await screen.findByRole('form', { name: 'Zahlung erfassen' });
  await within(form).findByText(/Antwort unklar/);
  fireEvent.click(
    within(form).getByRole('button', { name: 'Zahlungsstand neu laden' }),
  );
  await screen.findByText('Zahlung im neu geladenen Stand gefunden.');
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(
    calls.filter(
      (call) => call.method === 'POST' && call.url.endsWith('/payments'),
    ),
  ).toHaveLength(0);
});

test('excess payment is warned about before saving', async () => {
  setup({ documents: [invoicePartiallyPaid] });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Rechnung RE-2030-0001 Zahlung erfassen',
    }),
  );
  const form = await screen.findByRole('form', { name: 'Zahlung erfassen' });
  fireEvent.change(within(form).getByLabelText('Betrag in €'), {
    target: { value: '150,00' },
  });
  expect(within(form).getByText(/übersteigt den offenen Betrag/)).toBeTruthy();
  expect(
    within(form).getByLabelText('Zahlungsübersicht').textContent,
  ).toContain('Rest −1,00 €');
});

test('payment is not sent when browser storage is unavailable', async () => {
  const { calls } = setup({ documents: [invoiceFinal] });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Rechnung RE-2030-0001 Zahlung erfassen',
    }),
  );
  const form = await screen.findByRole('form', { name: 'Zahlung erfassen' });
  fireEvent.change(within(form).getByLabelText('Betrag in €'), {
    target: { value: '10' },
  });
  const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  try {
    fireEvent.click(
      within(form).getByRole('button', { name: 'Zahlung speichern' }),
    );
    await screen.findByText(/Zahlung wurde nicht gesendet/);
    expect(
      calls.filter(
        (call) => call.method === 'POST' && call.url.endsWith('/payments'),
      ),
    ).toHaveLength(0);
  } finally {
    spy.mockRestore();
  }
});

test('an invalid success response remains pending until reconciliation', async () => {
  const { calls } = setup({
    documents: [invoiceFinal],
    recordPayment: () => Response.json({}, { status: 201 }),
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Rechnung RE-2030-0001 Zahlung erfassen',
    }),
  );
  const form = await screen.findByRole('form', { name: 'Zahlung erfassen' });
  fireEvent.change(within(form).getByLabelText('Betrag in €'), {
    target: { value: '10' },
  });
  fireEvent.click(
    within(form).getByRole('button', { name: 'Zahlung speichern' }),
  );
  await within(form).findByText(/Antwort unklar/);
  expect(
    sessionStorage.getItem('ak:pending-payment:' + props.eventId),
  ).not.toBeNull();
  expect(
    calls.filter(
      (call) => call.method === 'POST' && call.url.endsWith('/payments'),
    ),
  ).toHaveLength(1);
});

test('a different login cannot restore another session payment note', async () => {
  const id = '33333333-3333-4333-8333-333333333333';
  const key = 'ak:pending-payment:' + props.eventId;
  await writePendingPayment(key, 'another-session', {
    documentId: id,
    requestId: '44444444-4444-4444-8444-444444444444',
    date: '2030-10-26',
    amount: '10',
    method: 'cash',
    note: 'Fiktive Notiz',
  });
  setup({ documents: [{ ...invoiceFinal, id }] });
  render(<EventDocuments {...props} />);
  const button = await screen.findByRole('button', {
    name: 'Rechnung RE-2030-0001 Zahlung erfassen',
  });
  fireEvent.click(button);
  const form = await screen.findByRole('form', { name: 'Zahlung erfassen' });
  expect(
    (within(form).getByLabelText('Notiz (optional)') as HTMLTextAreaElement)
      .value,
  ).toBe('');
  expect(sessionStorage.getItem(key)).toBeNull();
});

test('a reconciled retry rejected by the server can be corrected', async () => {
  let attempts = 0;
  setup({
    documents: [invoiceFinal],
    recordPayment: () => {
      if (++attempts === 1) throw new Error('offline');
      return Response.json({ error: 'overpaid' }, { status: 409 });
    },
  });
  render(<EventDocuments {...props} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Rechnung RE-2030-0001 Zahlung erfassen',
    }),
  );
  const form = await screen.findByRole('form', { name: 'Zahlung erfassen' });
  fireEvent.change(within(form).getByLabelText('Betrag in €'), {
    target: { value: '10' },
  });
  fireEvent.click(
    within(form).getByRole('button', { name: 'Zahlung speichern' }),
  );
  await within(form).findByText(/Antwort unklar/);
  fireEvent.click(
    within(form).getByRole('button', { name: 'Zahlungsstand neu laden' }),
  );
  fireEvent.click(
    await within(form).findByRole('button', {
      name: 'Zahlung erneut speichern',
    }),
  );
  await screen.findByText(/Der Betrag übersteigt den offenen Restbetrag/);
  expect(
    (within(form).getByLabelText('Betrag in €') as HTMLInputElement).disabled,
  ).toBe(false);
  expect(
    sessionStorage.getItem('ak:pending-payment:' + props.eventId),
  ).toBeNull();
});

test('closing a reconciled payment keeps it pending for later review', async () => {
  const id = '33333333-3333-4333-8333-333333333333';
  const key = 'ak:pending-payment:' + props.eventId;
  await writePendingPayment(key, props.csrfToken, {
    documentId: id,
    requestId: '44444444-4444-4444-8444-444444444444',
    date: '2030-10-26',
    amount: '10',
    method: 'cash',
    note: '',
  });
  setup({ documents: [{ ...invoicePaid, id }] });
  render(<EventDocuments {...props} />);
  const form = await screen.findByRole('form', { name: 'Zahlung erfassen' });
  fireEvent.click(
    within(form).getByRole('button', { name: 'Zahlungsstand neu laden' }),
  );
  await within(form).findByRole('button', {
    name: 'Zahlung erneut speichern',
  });
  fireEvent.click(
    within(form).getByRole('button', { name: 'Prüfung später fortsetzen' }),
  );
  expect(screen.queryByRole('form', { name: 'Zahlung erfassen' })).toBeNull();
  expect(sessionStorage.getItem(key)).not.toBeNull();
});

test('pending payment storage contains no session secret or note', async () => {
  const key = 'ak:pending-payment:synthetic';
  await writePendingPayment(key, 'synthetic-session-secret', {
    documentId: '33333333-3333-4333-8333-333333333333',
    requestId: '44444444-4444-4444-8444-444444444444',
    date: '2030-10-26',
    amount: '10',
    method: 'cash',
    note: 'Fiktive vertrauliche Notiz',
  });
  const stored = sessionStorage.getItem(key)!;
  expect(stored).not.toContain('synthetic-session-secret');
  expect(stored).not.toContain('Fiktive vertrauliche Notiz');
  expect(stored).not.toContain('33333333-3333-4333-8333-333333333333');
});

test.each([
  ['payment', 'form', 'Zahlung erfassen'],
  ['correction', 'dialog', 'Rechnungskorrektur anlegen'],
  ['delivery', 'dialog', 'Dokument bereitstellen'],
] as const)(
  'opens the existing %s dialog from the receivables work list',
  async (action, role, name) => {
    window.history.replaceState(null, '', '/?workAction=' + action);
    setup({ documents: [invoiceFinal] });
    try {
      render(<EventDocuments {...props} openDocumentId={invoiceFinal.id} />);
      expect(await screen.findByRole(role, { name })).toBeTruthy();
    } finally {
      window.history.replaceState(null, '', '/');
    }
  },
);

test.each([
  ['confirmation', 'Auftragsbestätigung anlegen'],
  ['invoice', 'Rechnung anlegen'],
] as const)(
  'opens the %s dialog for the accepted offer of the overview',
  async (action, name) => {
    window.history.replaceState(null, '', '/?workAction=' + action);
    const accepted = {
      ...sentOffer,
      offerStatus: 'accepted',
      contactId: '99999999-9999-4999-8999-999999999999',
    };
    setup({ documents: [accepted as typeof sentOffer] });
    try {
      render(<EventDocuments {...props} openDocumentId={accepted.id} />);
      expect(await screen.findByRole('dialog', { name })).toBeTruthy();
    } finally {
      window.history.replaceState(null, '', '/');
    }
  },
);

test('a refused document mail links to the offending subject and preserves it', async () => {
  setup({
    documents: [finalized],
    mailSend: () =>
      Response.json({ error: 'missing_placeholder' }, { status: 400 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  const trigger = await screen.findByRole('button', {
    name: 'Angebot AN-2030-0001 bereitstellen',
  });
  const dialog = await openMailSend(trigger);
  fireEvent.change(within(dialog).getByLabelText('Betreff'), {
    target: { value: 'Hallo {{location}}' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  const locate = await within(dialog).findByRole('button', {
    name: '{{location}} bearbeiten',
  });
  fireEvent.click(locate);
  const subject = within(dialog).getByLabelText('Betreff') as HTMLInputElement;
  expect(document.activeElement).toBe(subject);
  expect(subject.value).toBe('Hallo {{location}}');
  expect(subject.selectionStart).toBe(6);
});

test('a refused free mail points to its subject without discarding the draft', async () => {
  setup({
    documents: [finalized],
    compose: () => Response.json({ error: 'invalid_content' }, { status: 400 }),
  });
  render(
    <EventDocuments
      {...props}
      contactEmail="synthetic.contact@example.invalid"
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Neue Mail schreiben' }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Neue Mail schreiben',
  });
  fireEvent.change(within(dialog).getByLabelText('Betreff'), {
    target: { value: 'Hallo {{bad_name}}' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Senden' }));
  fireEvent.click(
    await within(dialog).findByRole('button', {
      name: '{{bad_name}} bearbeiten',
    }),
  );
  const subject = within(dialog).getByLabelText('Betreff') as HTMLInputElement;
  expect(document.activeElement).toBe(subject);
  expect(subject.value).toBe('Hallo {{bad_name}}');
});
