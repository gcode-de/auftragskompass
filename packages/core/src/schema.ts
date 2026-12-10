import type { EventInput } from './events.js';
import {
  date,
  jsonb,
  boolean,
  bigint,
  integer,
  foreignKey,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
  timestamp,
} from 'drizzle-orm/pg-core';
export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  timezone: text('timezone').notNull(),
});
export const users = pgTable(
  'users',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    id: uuid('id').notNull(),
    googleSubject: text('google_subject'),
    email: text('email').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique().on(t.tenantId, t.googleSubject),
    unique().on(t.tenantId, t.email),
  ],
);
export const memberships = pgTable(
  'memberships',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    userId: uuid('user_id').notNull(),
    role: text('role').notNull().default('administrator'),
    active: boolean('active').notNull().default(true),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.userId] }),
    foreignKey({
      columns: [t.tenantId, t.userId],
      foreignColumns: [users.tenantId, users.id],
    }),
  ],
);

export const passwordCredentials = pgTable('password_credentials', {
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  username: text('username').notNull(),
  passwordHash: text('password_hash').notNull(),
  failures: integer('failures').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
});
export const passwordBootstrap = pgTable('password_bootstrap', {
  tenantId: uuid('tenant_id').primaryKey(),
});
export const loginAttempts = pgTable('login_attempts', {
  tenantId: uuid('tenant_id').notNull(),
  stateHash: text('state_hash').notNull(),
  bindingHash: text('binding_hash').notNull(),
  verifier: text('verifier').notNull(),
  nonce: text('nonce').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});
export const sessions = pgTable('sessions', {
  tenantId: uuid('tenant_id').notNull(),
  tokenHash: text('token_hash').notNull(),
  userId: uuid('user_id').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});
export const allowedAccounts = pgTable('allowed_accounts', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  email: text('email').notNull(),
  active: boolean('active').notNull().default(true),
  userId: uuid('user_id'),
});
export const accessBootstrap = pgTable('access_bootstrap', {
  tenantId: uuid('tenant_id').primaryKey(),
});
export const accessAudit = pgTable('access_audit', {
  tenantId: uuid('tenant_id').notNull(),
  actorId: uuid('actor_id'),
  targetId: uuid('target_id').notNull(),
  action: text('action').notNull(),
});
export const auditEvents = pgTable('audit_events', {
  recordId: uuid('record_id'),
  id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
  tenantId: uuid('tenant_id').notNull(),
  actorId: uuid('actor_id'),
  action: text('action').notNull(),
  occurredAt: timestamp('occurred_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const masterData = pgTable('master_data', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  kind: text('kind').notNull(),
  name: text('name').notNull(),
  position: integer('position').notNull(),
  state: text('state').notNull(),
  version: integer('version').notNull().default(1),
});
export const resources = pgTable('resources', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  name: text('name').notNull(),
  code: text('code').notNull(),
  category: text('category').notNull(),
  kind: text('kind').notNull().default('item'),
  description: text('description').notNull(),
  quantity: integer('quantity').notNull(),
  beforeDays: integer('before_days').notNull(),
  afterDays: integer('after_days').notNull(),
  blocked: boolean('blocked').notNull(),
  state: text('state').notNull(),
  position: integer('position').notNull(),
  version: integer('version').notNull().default(1),
});
export const products = pgTable('products', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  unit: text('unit').notNull(),
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  priceBasis: text('price_basis').notNull(),
  taxBasisPoints: integer('tax_basis_points').notNull(),
  state: text('state').notNull(),
  position: integer('position').notNull(),
  // PRINT-01: the product includes an individual print layout.
  printLayout: boolean('print_layout').notNull().default(false),
  version: integer('version').notNull().default(1),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const contacts = pgTable('contacts', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  kind: text('kind').notNull(),
  name: text('name').notNull(),
  firstName: text('first_name').notNull().default(''),
  salutation: text('salutation').notNull().default(''),
  addressForm: text('address_form').notNull().default('formal'),
  greeting: text('greeting').notNull().default(''),
  contactPerson: text('contact_person').notNull(),
  street: text('street').notNull(),
  postalCode: text('postal_code').notNull(),
  city: text('city').notNull(),
  country: text('country').notNull(),
  addressAttribution: text('address_attribution'),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  mobile: text('mobile').notNull(),
  phoneKey: text('phone_key').notNull(),
  mobileKey: text('mobile_key').notNull(),
  state: text('state').notNull(),
  version: integer('version').notNull().default(1),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const locations = pgTable('locations', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  name: text('name').notNull(),
  street: text('street').notNull(),
  postalCode: text('postal_code').notNull(),
  city: text('city').notNull(),
  country: text('country').notNull(),
  addressAttribution: text('address_attribution'),
  state: text('state').notNull(),
  version: integer('version').notNull().default(1),
});

export const events = pgTable('events', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  name: text('name').notNull(),
  status: text('status').notNull(),
  eventTypeId: uuid('event_type_id'),
  packageId: uuid('package_id'),
  locationId: uuid('location_id'),
  venue: text('venue'),
  venueOverride: boolean('venue_override').notNull().default(false),
  source: text('source').notNull(),
  eventDate: date('event_date', { mode: 'string' }),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  timeZone: text('time_zone').notNull(),
  description: text('description').notNull(),
  notesHtml: text('notes_html').notNull(),
  cancellationReasonId: uuid('cancellation_reason_id'),
  stateId: uuid('state_id'),
  version: integer('version').notNull().default(1),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  deletedBy: uuid('deleted_by'),
});
// STATUS-01: tenant event statuses on top of the five base statuses.
export const eventStates = pgTable('event_states', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  baseStatus: text('base_status').notNull(),
  name: text('name').notNull(),
  emoji: text('emoji').notNull(),
  position: integer('position').notNull(),
  version: integer('version').notNull().default(1),
});
export const eventNotes = pgTable('event_notes', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  eventId: uuid('event_id').notNull(),
  bodyHtml: text('body_html').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  createdBy: uuid('created_by'),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  deletedBy: uuid('deleted_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }),
  updatedBy: uuid('updated_by'),
});
export const eventContacts = pgTable('event_contacts', {
  tenantId: uuid('tenant_id').notNull(),
  eventId: uuid('event_id').notNull(),
  contactId: uuid('contact_id').notNull(),
  role: text('role').notNull(),
});

export const eventActivities = pgTable('event_activities', {
  source: text('source'),
  id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
  tenantId: uuid('tenant_id').notNull(),
  eventId: uuid('event_id').notNull(),
  actorId: uuid('actor_id'),
  eventVersion: integer('event_version'),
  kind: text('kind', {
    enum: [
      'created',
      'updated',
      'status_changed',
      'resources_changed',
      'website_received',
      'mail_received',
    ],
  }).notNull(),
  previousStatus: text('previous_status'),
  nextStatus: text('next_status'),
  occurredAt: timestamp('occurred_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const resourceUnits = pgTable('resource_units', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  resourceId: uuid('resource_id').notNull(),
  ordinal: integer('ordinal').notNull(),
  enabled: boolean('enabled').notNull(),
});
export const reservations = pgTable('reservations', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  requestId: uuid('request_id').notNull(),
  requestHash: text('request_hash').notNull(),
  blockReason: text('block_reason').notNull().default(''),
  eventId: uuid('event_id'),
  unitId: uuid('unit_id').notNull(),
  state: text('state', {
    enum: ['hold', 'booked', 'blocked', 'released', 'expired'],
  }).notNull(),
  periodSource: text('period_source').notNull(),
  baseStart: timestamp('base_start', { withTimezone: true }).notNull(),
  baseEnd: timestamp('base_end', { withTimezone: true }).notNull(),
  timeZone: text('time_zone').notNull(),
  beforeDays: integer('before_days').notNull(),
  afterDays: integer('after_days').notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  sourceDocumentId: uuid('source_document_id'),
});

export const importPromises = pgTable('import_promises', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  data: jsonb('data').$type<EventInput>().notNull(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewedBy: uuid('reviewed_by'),
  reviewHash: text('review_hash'),
  reviewAction: text('review_action'),
  reviewedEventId: uuid('reviewed_event_id'),
  timeZone: text('time_zone').notNull(),
  version: integer('version').notNull().default(1),
});
export const importRecords = pgTable('import_records', {
  tenantId: uuid('tenant_id').notNull(),
  source: text('source').notNull().default('bookitup'),
  section: text('section').notNull(),
  externalId: text('external_id').notNull(),
  contentHash: text('content_hash').notNull(),
  targetVersion: integer('target_version').notNull(),
  sourceStatus: text('source_status').notNull().default(''),
  contactId: uuid('contact_id'),
  locationId: uuid('location_id'),
  masterId: uuid('master_id'),
  eventId: uuid('event_id'),
  promiseId: uuid('promise_id'),
});

export const calendarFeeds = pgTable('calendar_feeds', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  ownerId: uuid('owner_id').notNull(),
  tokenHash: text('token_hash').notNull(),
  resourceId: uuid('resource_id'),
  description: boolean('description').notNull(),
  eventType: boolean('event_type').notNull(),
  internalLink: boolean('internal_link').notNull(),
  statuses: text('statuses').array().notNull(),
  eventTypeIds: uuid('event_type_ids').array().notNull(),
  contact: boolean('contact').notNull(),
  notes: boolean('notes').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  // Feeds no longer expire; the column keeps legacy rows readable.
  expiresAt: timestamp('expires_at', { withTimezone: true }),
});

export const websiteInquiries = pgTable('website_inquiries', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  contactId: uuid('contact_id'),
  eventId: uuid('event_id').notNull(),
  payload: jsonb('payload').notNull(),
  payloadHash: text('payload_hash').notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  importedAt: timestamp('imported_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const websiteInquiryDeliveries = pgTable('website_inquiry_deliveries', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  payload: jsonb('payload').notNull(),
  payloadHash: text('payload_hash').notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  stagedAt: timestamp('staged_at', { withTimezone: true }).notNull(),
  stagedBy: uuid('staged_by').notNull(),
});

export const websiteInquiryAckOperations = pgTable(
  'website_inquiry_ack_operations',
  {
    tenantId: uuid('tenant_id').notNull(),
    id: uuid('id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
);
export const websiteInquiryAckItems = pgTable('website_inquiry_ack_items', {
  tenantId: uuid('tenant_id').notNull(),
  operationId: uuid('operation_id').notNull(),
  inquiryId: uuid('inquiry_id').notNull(),
});
export const websiteInquiryAckAttempts = pgTable(
  'website_inquiry_ack_attempts',
  {
    tenantId: uuid('tenant_id').notNull(),
    messageId: uuid('message_id').notNull(),
    operationId: uuid('operation_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
);
export const documentTemplates = pgTable('document_templates', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  kind: text('kind').notNull(),
  name: text('name').notNull(),
  subject: text('subject').notNull(),
  introText: text('intro_text').notNull(),
  outroText: text('outro_text').notNull(),
  validityDays: integer('validity_days').notNull().default(14),
  state: text('state').notNull(),
  version: integer('version').notNull().default(1),
});
export const documentTemplatePositions = pgTable(
  'document_template_positions',
  {
    tenantId: uuid('tenant_id').notNull(),
    templateId: uuid('template_id').notNull(),
    id: uuid('id').notNull(),
    position: integer('position').notNull(),
    productId: uuid('product_id'),
    description: text('description').notNull(),
    quantity: integer('quantity').notNull(),
    unit: text('unit').notNull(),
    unitPriceMinor: bigint('unit_price_minor', { mode: 'number' }).notNull(),
    taxBasisPoints: integer('tax_basis_points').notNull(),
    discountBasisPoints: integer('discount_basis_points').notNull().default(0),
    // DOC-PRODUCT-01.4: NULL keeps the percentage meaning above; a value is a
    // fixed discount in minor units on the stored basis.
    discountAmountMinor: bigint('discount_amount_minor', { mode: 'number' }),
    priceBasis: text('price_basis').notNull().default('gross'),
  },
);
export type DocumentTemplateCreateResponse = {
  tenantId: string;
  id: string;
  kind: string;
  name: string;
  subject: string;
  introText: string;
  outroText: string;
  validityDays: number;
  state: string;
  version: number;
  positions: {
    id: string;
    productId: string | null;
    description: string;
    quantity: number;
    unit: string;
    unitPriceMinor: number;
    taxBasisPoints: number;
    discountBasisPoints: number;
    /** Absent in receipts written before DOC-PRODUCT-01.4: percentage mode. */
    discountAmountMinor?: number | null;
    priceBasis: string;
  }[];
};
export const documentTemplateCreateOperations = pgTable(
  'document_template_create_operations',
  {
    tenantId: uuid('tenant_id').notNull(),
    requestId: uuid('request_id').notNull(),
    templateId: uuid('template_id').notNull(),
    requestHash: text('request_hash').notNull(),
    response: jsonb('response')
      .$type<DocumentTemplateCreateResponse>()
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.requestId] }),
    foreignKey({
      columns: [t.tenantId, t.templateId],
      foreignColumns: [documentTemplates.tenantId, documentTemplates.id],
    }),
  ],
);
export const documentNumberSequences = pgTable('document_number_sequences', {
  tenantId: uuid('tenant_id').notNull(),
  kind: text('kind').notNull(),
  pattern: text('pattern').notNull(),
  minLength: integer('min_length').notNull().default(4),
  nextValue: integer('next_value').notNull().default(1),
  version: integer('version').notNull().default(1),
});
export const documents = pgTable('documents', {
  tenantId: uuid('tenant_id').notNull(),
  id: uuid('id').notNull(),
  kind: text('kind').notNull(),
  templateId: uuid('template_id'),
  blankInvoiceRequestId: uuid('blank_invoice_request_id'),
  predecessorDocumentId: uuid('predecessor_document_id'),
  eventId: uuid('event_id'),
  contactId: uuid('contact_id'),
  number: text('number'),
  state: text('state').notNull().default('draft'),
  issuedAt: timestamp('issued_at', { withTimezone: true }).notNull(),
  finalizedAt: timestamp('finalized_at', { withTimezone: true }),
  mailSentAt: timestamp('mail_sent_at', { withTimezone: true }),
  subject: text('subject'),
  introText: text('intro_text'),
  outroText: text('outro_text'),
  validityDays: integer('validity_days'),
  snapshotHash: text('snapshot_hash'),
  pdfHash: text('pdf_hash'),
  netMinor: bigint('net_minor', { mode: 'number' }).notNull().default(0),
  taxMinor: bigint('tax_minor', { mode: 'number' }).notNull().default(0),
  grossMinor: bigint('gross_minor', { mode: 'number' }).notNull().default(0),
  // DOC-PRODUCT-01.5: one discount for the whole document, never a position.
  // NULL/NULL keeps the old meaning of every older row and no stored sum moves;
  // the note is trimmed, bounded and free of control characters except `\n`.
  totalDiscountKind: text('total_discount_kind'),
  totalDiscountValue: bigint('total_discount_value', { mode: 'number' }),
  totalDiscountNote: text('total_discount_note'),
  version: integer('version').notNull().default(1),
});
export const invoiceAmendments = pgTable('invoice_amendments', {
  tenantId: uuid('tenant_id').notNull(),
  documentId: uuid('document_id').notNull(),
  revision: integer('revision').notNull(),
  requestId: uuid('request_id').notNull(),
  actorId: uuid('actor_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  changes: jsonb('changes').$type<Record<string, unknown>>().notNull(),
  fullInvoice: boolean('full_invoice').notNull().default(false),
  pdfHash: text('pdf_hash').notNull(),
});
export const documentLines = pgTable('document_lines', {
  tenantId: uuid('tenant_id').notNull(),
  documentId: uuid('document_id').notNull(),
  id: uuid('id').notNull(),
  position: integer('position').notNull(),
  isInformation: boolean('is_information').notNull().default(false),
  isOptional: boolean('is_optional').notNull().default(false),
  productId: uuid('product_id'),
  description: text('description').notNull(),
  infoText: text('info_text'),
  quantity: integer('quantity'),
  unit: text('unit'),
  unitPriceMinor: bigint('unit_price_minor', { mode: 'number' }),
  taxBasisPoints: integer('tax_basis_points'),
  discountBasisPoints: integer('discount_basis_points').default(0),
  // DOC-PRODUCT-01.4: see `documentTemplatePositions`.
  discountAmountMinor: bigint('discount_amount_minor', { mode: 'number' }),
  priceBasis: text('price_basis').notNull().default('gross'),
});
// FR-01: Bookitup's central "Fristen". No row means 14 days, no payment term.
export const documentDeadlines = pgTable('document_deadlines', {
  tenantId: uuid('tenant_id').primaryKey(),
  offerValidityDays: integer('offer_validity_days').notNull().default(14),
  invoicePaymentTermDays: integer('invoice_payment_term_days'),
  version: integer('version').notNull().default(1),
});
export const documentLayouts = pgTable('document_layouts', {
  tenantId: uuid('tenant_id').primaryKey(),
  senderName: text('sender_name').notNull(),
  senderStreet: text('sender_street').notNull(),
  senderPostalCode: text('sender_postal_code').notNull(),
  senderCity: text('sender_city').notNull(),
  primaryColor: text('primary_color').notNull(),
  textColor: text('text_color').notNull(),
  fontFamily: text('font_family').notNull(),
  showPageNumbers: boolean('show_page_numbers').notNull().default(true),
  showPositionNumbers: boolean('show_position_numbers').notNull().default(true),
  footerLeft: text('footer_left').notNull().default(''),
  footerCenter: text('footer_center').notNull().default(''),
  footerRight: text('footer_right').notNull().default(''),
  bankAccount: text('bank_account').notNull().default(''),
  // DOC-RG04-01: the tax number or VAT ID an invoice must name. Optional: NULL
  // keeps every layout printed exactly as before this slice.
  taxNumber: text('tax_number'),
  // KU-01: § 19 UStG. Off by default; the note is printed only while it is on.
  smallBusiness: boolean('small_business').notNull().default(false),
  smallBusinessNote: text('small_business_note')
    .notNull()
    .default(
      'Aufgrund des Kleinunternehmerstatus gem. § 19 UStG erheben wir keine Umsatzsteuer und weisen diese daher auch nicht aus.',
    ),
  // KU-03: the general rate new positions start with (Bookitup "MwSt.-Satz").
  vatBasisPoints: integer('vat_basis_points').notNull().default(1900),
  logoKey: text('logo_key'),
  logoMediaType: text('logo_media_type'),
  version: integer('version').notNull().default(1),
});
