import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { InquirySubmission } from './inquiry-form-definition.js';
import {
  inquiryConditionMet,
  type CustomInquiryField,
  type InquiryFormSettings,
} from './inquiry-form-settings.js';

/**
 * FORM-04: the answers to own fields as label and text. Labels, types and
 * options come from the form's published revisions (newest first), never
 * from the visitor; unknown keys, wrong types and unlisted options are
 * dropped, empty answers left out.
 * FORM-05c: an answer to a field whose condition is not met is dropped too.
 */
export async function customAnswers(
  tx: Pick<NodePgDatabase, 'execute'>,
  tenantId: string,
  submission: InquirySubmission,
): Promise<{ label: string; value: string }[]> {
  const custom = submission.custom ?? {};
  if (!Object.keys(custom).length) return [];
  const { rows } = await tx.execute<{ settings: InquiryFormSettings }>(sql`
    SELECT p.settings
      FROM inquiry_form_publications p
      JOIN inquiry_forms f ON f.tenant_id = p.tenant_id AND f.id = p.form_id
     WHERE f.tenant_id = ${tenantId} AND f.public_id = ${submission.formId}
     ORDER BY p.revision DESC`);
  const known = new Map<string, CustomInquiryField>();
  for (const { settings } of rows)
    for (const item of settings.layout ?? [])
      if (item.kind === 'custom' && !known.has(item.key))
        known.set(item.key, item);
  const fields = [...known.values()];
  return fields.flatMap((field) => {
    if (!inquiryConditionMet(fields, field, custom)) return [];
    const value = answer(field, custom[field.key]);
    return value ? [{ label: field.label, value }] : [];
  });
}

function answer(field: CustomInquiryField, raw: unknown) {
  switch (field.type) {
    case 'text':
      return typeof raw === 'string' ? raw.trim() : '';
    case 'select':
      return typeof raw === 'string' && field.options.includes(raw) ? raw : '';
    case 'checkbox':
      return typeof raw === 'boolean' ? (raw ? 'Ja' : 'Nein') : '';
    case 'multiselect':
      return Array.isArray(raw)
        ? field.options.filter((option) => raw.includes(option)).join(', ')
        : '';
  }
}
