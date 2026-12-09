import AjvCompiler from '@fastify/ajv-compiler';
import { Temporal } from '@js-temporal/polyfill';
import { toUSVString } from 'node:util';
import { contactFields } from './contacts.js';

import {
  inquiryFormIdPattern,
  inquiryFormV1,
  type InquirySubmission,
} from './inquiry-form-definition.js';
export {
  inquiryFormIdPattern,
  inquiryFormV1,
  type InquirySubmission,
} from './inquiry-form-definition.js';

const requiredName = {
  type: 'string',
  minLength: 1,
  maxLength: 100,
  pattern: '\\S',
};
export const inquirySubmissionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['formId', 'formVersion', 'fields'],
  properties: {
    formId: { type: 'string', pattern: inquiryFormIdPattern },
    formVersion: { const: inquiryFormV1.version, type: 'integer' },
    fields: {
      type: 'object',
      additionalProperties: false,
      required: inquiryFormV1.fields
        .filter((f) => f.required)
        .map((f) => f.name),
      properties: {
        firstName: requiredName,
        lastName: requiredName,
        email: {
          type: 'string',
          minLength: 1,
          maxLength: 254,
          format: 'email',
        },
        eventDate: {
          type: 'string',
          pattern: '^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$',
        },
        phone: contactFields.phone,
        location: { type: 'string', maxLength: 200 },
        package: {
          type: 'string',
          enum: [
            '',
            ...inquiryFormV1.fields
              .filter((f) => f.name === 'package')
              .flatMap((f) => f.options.map((o) => o.value)),
          ],
        },
        salutation: { type: 'string', enum: ['', 'ms', 'mr'] },
        comment: { type: 'string', maxLength: 5000 },
      },
    },
    // FORM-04: own fields; the core keeps only keys and values of published
    // own fields and drops everything else.
    custom: {
      type: 'object',
      maxProperties: 10,
      propertyNames: { pattern: '^c_[a-z0-9]{8}$' },
      // One multi-type schema: Fastify's type coercion leaves a value that
      // already has one of the types alone (anyOf could turn true into "true").
      additionalProperties: {
        type: ['string', 'boolean', 'array'],
        maxLength: 1000,
        maxItems: 20,
        uniqueItems: true,
        items: { type: 'string', maxLength: 100 },
      },
    },
  },
};
const validate = AjvCompiler()(
  {},
  {
    customOptions: {
      coerceTypes: false,
      removeAdditional: false,
      useDefaults: false,
    },
  },
)({ schema: inquirySubmissionSchema });

export function isInquirySubmission(
  input: unknown,
): input is InquirySubmission {
  if (!validate(input)) return false;
  const { fields, custom = {} } = input as InquirySubmission;
  const texts = [
    ...Object.values(fields),
    ...Object.values(custom).flatMap((value) =>
      typeof value === 'boolean' ? [] : value,
    ),
  ];
  if (
    texts.some(
      (value) =>
        typeof value !== 'string' ||
        value.includes('\0') ||
        toUSVString(value) !== value,
    ) ||
    Array.from(fields.firstName.trim() + ' ' + fields.lastName.trim()).length >
      200
  )
    return false;
  try {
    Temporal.PlainDate.from(fields.eventDate, {
      overflow: 'reject',
    });
    return true;
  } catch {
    return false;
  }
}
