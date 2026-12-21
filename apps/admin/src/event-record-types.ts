import type { EventRow } from './EventPanel.js';
import type { OpenTask } from './event-next-action.js';

// DESIGN-95 (UX-Review Nr. 47): the record's shared shapes live in their own
// module so the record's regions import them without a runtime cycle back
// into EventDetails.
export type Detail = {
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
export type Area =
  'details' | 'resources' | 'files' | 'mails' | 'tasks' | 'logistics';
