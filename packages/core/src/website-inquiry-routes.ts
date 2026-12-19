import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { and, eq, isNull } from 'drizzle-orm';
import { database } from './database.js';
import { AccessError, requireAdministrator } from './access.js';
import { events, websiteInquiries } from './schema.js';
import { isWebsiteInquiry, type WebsiteInquiry } from './website-inquiries.js';
import { customAnswers } from './inquiry-custom-answers.js';
import { inquiryFormV1 } from './inquiry-form.js';
import {
  registerInquiryFormRoutes,
  type InquiryEmbed,
} from './inquiry-forms.js';

export const websiteInquiryViewSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'formId',
    'formVersion',
    'receivedAt',
    'fields',
    'review',
    'privacyNotice',
    'privacyUrl',
  ],
  properties: {
    formId: { type: 'string' },
    formVersion: { type: 'integer' },
    receivedAt: { type: 'string', format: 'date-time' },
    privacyNotice: { type: 'string' },
    privacyUrl: { type: 'string' },
    review: {
      type: 'object',
      additionalProperties: false,
      required: [
        'eventDate',
        'location',
        'package',
        'firstName',
        'lastName',
        'email',
        'phone',
      ],
      properties: Object.fromEntries(
        [
          'eventDate',
          'location',
          'package',
          'firstName',
          'lastName',
          'email',
          'phone',
        ].map((key) => [key, { type: 'string' }]),
      ),
    },
    fields: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'value'],
        properties: {
          label: { type: 'string' },
          value: { type: 'string' },
        },
      },
    },
  },
};

export function websiteInquiryView(
  input: unknown,
  custom: { label: string; value: string }[] = [],
) {
  if (!isWebsiteInquiry(input)) throw new Error('Invalid stored inquiry');
  const original = input;
  return {
    review: {
      eventDate: original.submission.fields.eventDate,
      location: original.submission.fields.location ?? '',
      package:
        inquiryFormV1.fields
          .find((field) => field.name === 'package')!
          .options.find(
            (option) => option.value === original.submission.fields.package,
          )?.label ?? '',
      firstName: original.submission.fields.firstName,
      lastName: original.submission.fields.lastName,
      email: original.submission.fields.email,
      phone: original.submission.fields.phone ?? '',
    },
    formId: original.submission.formId,
    formVersion: original.submission.formVersion,
    receivedAt: original.receivedAt,
    privacyNotice: original.privacyNotice,
    privacyUrl: original.privacyUrl,
    // SAL-03: the optional Anrede shows only when given.
    fields: inquiryFormV1.fields
      .filter(
        (field) =>
          field.name !== 'salutation' || original.submission.fields.salutation,
      )
      .map((field): { label: string; value: string } => {
        const raw = original.submission.fields[field.name] ?? '';
        return {
          label: field.label,
          value:
            field.type === 'select'
              ? (field.options.find((option) => option.value === raw)?.label ??
                '')
              : field.type === 'date'
                ? raw.split('-').reverse().join('.')
                : raw,
        };
      })
      .concat(custom),
  };
}

export function registerWebsiteInquiryRoutes(
  app: FastifyInstance,
  pool: Pool,
  tenantId: string,
  embed?: InquiryEmbed,
) {
  // FORM-01: the managed contact forms belong to the website inquiries.
  registerInquiryFormRoutes(app, pool, tenantId, embed);
  app.get<{ Params: { id: string } }>(
    '/api/v1/events/:id/website-inquiry',
    {
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['id'],
          properties: { id: { type: 'string', format: 'uuid' } },
        },
        response: {
          200: websiteInquiryViewSchema,
        },
      },
    },
    async (request, reply) => {
      reply
        .header('cache-control', 'no-store')
        .header('referrer-policy', 'no-referrer');
      if (!request.authSession)
        return reply.code(401).send({ error: 'unauthorized' });
      const actorId = request.authSession.userId;
      try {
        const value = await database(pool).transaction(
          async (tx) => {
            await requireAdministrator(tx, tenantId, actorId);
            const [event] = await tx
              .select({ id: events.id })
              .from(events)
              .where(
                and(
                  eq(events.tenantId, tenantId),
                  eq(events.id, request.params.id),
                  isNull(events.deletedAt),
                ),
              );
            if (!event) return null;
            const [row] = await tx
              .select({ payload: websiteInquiries.payload })
              .from(websiteInquiries)
              .where(
                and(
                  eq(websiteInquiries.tenantId, tenantId),
                  eq(websiteInquiries.eventId, request.params.id),
                ),
              );
            if (!row) return null;
            const stored = row.payload as WebsiteInquiry;
            return websiteInquiryView(
              row.payload,
              isWebsiteInquiry(stored)
                ? await customAnswers(tx, tenantId, stored.submission)
                : [],
            );
          },
          { isolationLevel: 'repeatable read', accessMode: 'read only' },
        );
        return value ?? reply.code(404).send({ error: 'not_found' });
      } catch (error) {
        return reply.code(error instanceof AccessError ? 403 : 503).send({
          error: error instanceof AccessError ? 'forbidden' : 'unavailable',
        });
      }
    },
  );
}
