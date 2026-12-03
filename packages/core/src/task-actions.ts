import { eventStatuses } from './master-data.js';

// TASKS-03: the action a task offers. It opens a prefilled editor, an event
// area, a dialler or a link; nothing is sent or saved on the operator's
// behalf. `completes` closes the task once the action was carried out.
export const taskActionKinds = [
  'mail',
  'document',
  'area',
  'status',
  'call',
  'checklist',
  'link',
] as const;
export const taskDocumentKinds = [
  'offer',
  'order_confirmation',
  'deposit_invoice',
  'invoice',
  'final_invoice',
] as const;
export const taskEventAreas = [
  'details',
  'resources',
  'files',
  'mails',
  'tasks',
] as const;
export type TaskAction = {
  kind: (typeof taskActionKinds)[number];
  completes: boolean;
  mailTemplateId?: string | null;
  documentKind?: (typeof taskDocumentKinds)[number];
  area?: (typeof taskEventAreas)[number];
  status?: string;
  items?: { text: string; done: boolean }[];
  url?: string;
};
export class TaskActionError extends Error {}

const statusCodes: string[] = eventStatuses.map((status) => status.code);
// One flat schema: Fastify's ajv drops unknown keys, and alternatives with
// `additionalProperties: false` would strip each other's fields. The
// per-kind rules follow in `normalizeTaskAction`.
export const taskActionSchema = {
  type: ['object', 'null'],
  additionalProperties: false,
  required: ['kind', 'completes'],
  properties: {
    kind: { type: 'string', enum: [...taskActionKinds] },
    completes: { type: 'boolean' },
    mailTemplateId: { type: ['string', 'null'], format: 'uuid' },
    documentKind: { type: 'string', enum: [...taskDocumentKinds] },
    area: { type: 'string', enum: [...taskEventAreas] },
    status: { type: 'string', enum: statusCodes },
    items: {
      type: 'array',
      minItems: 1,
      maxItems: 30,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text', 'done'],
        properties: {
          text: {
            type: 'string',
            minLength: 1,
            maxLength: 200,
            pattern: '\\S',
          },
          done: { type: 'boolean' },
        },
      },
    },
    url: { type: 'string', maxLength: 2000 },
  },
};

/** Keeps only the fields of the chosen kind and rejects a missing one. A
 * workflow step stores its checklist unticked. */
export function normalizeTaskAction(
  action: TaskAction | null | undefined,
  options: { hasEvent: boolean; template?: boolean },
): TaskAction | null {
  if (!action) return null;
  const { kind, completes } = action;
  if (!options.hasEvent && kind !== 'checklist' && kind !== 'link')
    throw new TaskActionError('action_needs_event');
  switch (kind) {
    case 'mail':
      return { kind, completes, mailTemplateId: action.mailTemplateId ?? null };
    case 'document':
      if (!action.documentKind) break;
      return { kind, completes, documentKind: action.documentKind };
    case 'area':
      if (!action.area) break;
      return { kind, completes, area: action.area };
    case 'status':
      if (!action.status) break;
      return { kind, completes, status: action.status };
    case 'call':
      return { kind, completes };
    case 'checklist':
      if (!action.items?.length) break;
      return {
        kind,
        completes,
        items: action.items.map((item) => ({
          text: item.text.trim(),
          done: options.template ? false : item.done,
        })),
      };
    case 'link': {
      const url = action.url?.trim() ?? '';
      // Only web addresses: no script, data or file links reach an anchor.
      if (!/^https?:\/\/\S+$/i.test(url) || !URL.canParse(url)) break;
      return { kind, completes, url };
    }
  }
  throw new TaskActionError('invalid_action');
}
