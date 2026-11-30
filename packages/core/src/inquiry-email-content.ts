import { drizzle } from 'drizzle-orm/node-postgres';
import type { PoolClient } from 'pg';
import {
  inquiryNoticeExtras,
  type InquiryNoticeExtras,
} from './inquiry-notice.js';
import { escapeMailHtmlText } from './mail-content.js';
import { renderWebsiteInquiryTelegramMessage } from './telegram-message.js';
import { isWebsiteInquiry } from './website-inquiries.js';

export const inquiryEmailSubject = 'Neue Website-Anfrage';
export const inquiryEmailKeyPrefix = 'inquiry-notification:';

export function inquiryEmailKey(inquiryId: string): string {
  return inquiryEmailKeyPrefix + inquiryId;
}

export function renderWebsiteInquiryEmail(
  input: unknown,
  extras?: InquiryNoticeExtras | null,
) {
  const summary = renderWebsiteInquiryTelegramMessage(input, extras);
  const text = isWebsiteInquiry(input)
    ? summary + '\nAnfrage-ID: ' + input.id
    : summary;
  const links = new Set([
    extras?.eventLink?.href,
    extras?.replyLink,
    extras?.replyInAppLink,
  ]);
  const htmlLines = text.split('\n').map((line) => {
    const link = /^([^:]+): ((?:https?:\/\/|mailto:).+)$/.exec(line);
    if (!link || !links.has(link[2])) return escapeMailHtmlText(line);
    return `<a href="${escapeMailHtmlText(link[2]!)}">${escapeMailHtmlText(link[1]!)}</a>`;
  });
  return {
    subject: inquiryEmailSubject,
    text,
    html: '<p>' + htmlLines.join('<br>') + '</p>',
  };
}

export async function renderQueuedInquiryEmail(
  client: PoolClient,
  tenantId: string,
  key: string,
  origin: string,
) {
  const inquiryId = key.slice(inquiryEmailKeyPrefix.length);
  const { rows } = await client.query<{ payload: unknown }>(
    'SELECT payload FROM website_inquiry_deliveries WHERE tenant_id=$1 AND id=$2',
    [tenantId, inquiryId],
  );
  const input = rows[0]?.payload;
  if (!isWebsiteInquiry(input)) return null;
  const { eventDate, email } = input.submission.fields;
  const extras = await inquiryNoticeExtras(
    drizzle(client),
    tenantId,
    { origin },
    {
      id: input.id,
      eventDate,
      email,
    },
  );
  return renderWebsiteInquiryEmail(input, extras);
}
