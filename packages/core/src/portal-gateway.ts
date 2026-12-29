// PORTAL-01: the public half of the customer link. The core publishes each
// link's sealed content and released PDFs; this gateway serves them to
// whoever holds the link and to nobody else. It stores no plaintext: the
// token in the URL is hashed to find the row and derives the key to open it.
import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { sql } from 'drizzle-orm';
import AjvCompiler from '@fastify/ajv-compiler';
import {
  photoHead,
  photoPrefix,
  photoRef,
  photoSection,
  photoStyle,
  registerPhotoGateway,
} from './photo-gateway.js';
import type { PhotoVisibility } from './photo-deliveries.js';
import { perLink } from './portal-limits.js';
import type { StorageAdapter } from './storage.js';
import {
  signGatewayMessage,
  verifyGatewayMessage,
  type GatewayKey,
  type GatewayMessage,
} from './gateway-message.js';
import {
  processGatewayOperation,
  GatewayOperationError,
} from './gateway-operations.js';
import {
  openPortalData,
  portalTokenHash,
  portalTokenPattern,
} from './portal-crypto.js';
import {
  portalEventLimit,
  type PortalContent,
  type PortalDocumentKind,
} from './portal.js';
import {
  galleryOnline,
  pendingPhotoExtension,
  pendingPortalAnswer,
  pendingPortalAnswers,
  pendingPortalConfirmation,
  pendingPortalUploads,
  registerPortalUploadGateway,
  type PendingUpload,
  type PortalUploadError,
  withdrawable,
} from './portal-upload-gateway.js';
import { database, type Connection } from './database.js';
import { summaryDay, summaryPrice } from './portal-booking.js';

type ReviewedSql = {
  execute: (
    query: ReturnType<typeof sql>,
  ) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
};
const run = (connection: Connection, statement: ReturnType<typeof sql>) =>
  (database(connection) as unknown as ReviewedSql).execute(statement);

type Options = {
  pool: Pool;
  tenantId: string;
  keys: readonly GatewayKey[];
  responseKey: GatewayKey;
  now: () => Date;
  checkKeys: (at: Date) => void;
  probe: (kind: GatewayMessage['kind'], issuedAt: number) => GatewayMessage;
  /** PORTAL-04a: the sealed photo copies; without it no photo is served. */
  photoStore?: StorageAdapter | undefined;
};

const compile = AjvCompiler()(
  {},
  {
    customOptions: {
      coerceTypes: false,
      removeAdditional: false,
      useDefaults: false,
    },
  },
);
const uuidPattern =
  '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
const uuid = { type: 'string', pattern: uuidPattern };
const hash = { type: 'string', pattern: '^[0-9a-f]{64}$' };
const sealed = (maxLength: number) => ({
  type: 'object',
  additionalProperties: false,
  required: ['iv', 'tag', 'data'],
  properties: {
    iv: { type: 'string', pattern: '^[A-Za-z0-9+/]{16}$' },
    tag: { type: 'string', pattern: '^[A-Za-z0-9+/]{22}==$' },
    data: { type: 'string', maxLength, pattern: '^[A-Za-z0-9+/]*={0,2}$' },
  },
});
const publishPayload = compile({
  schema: {
    oneOf: [
      {
        type: 'object',
        additionalProperties: false,
        required: ['linkId', 'tokenHash', 'content'],
        properties: {
          linkId: uuid,
          tokenHash: hash,
          content: { type: 'null' },
        },
      },
      {
        type: 'object',
        additionalProperties: false,
        required: [
          'linkId',
          'tokenHash',
          'contentHash',
          'expiresAt',
          'content',
          'files',
        ],
        properties: {
          linkId: uuid,
          tokenHash: hash,
          contentHash: hash,
          expiresAt: { type: 'string', format: 'date-time', maxLength: 40 },
          // PORTAL-04a: up to 3000 photo entries travel in the content.
          content: sealed(900_000),
          files: {
            type: 'array',
            maxItems: 50,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['id', 'hash'],
              properties: { id: uuid, hash },
            },
          },
        },
      },
    ],
  },
});
const filePayload = compile({
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['linkId', 'fileId', 'hash', 'file'],
    properties: {
      linkId: uuid,
      fileId: uuid,
      hash,
      file: sealed(8_000_000),
    },
  },
});

/** "das Angebot", "die Rechnung": the same in nominative and accusative. */
const article = (kind: PortalDocumentKind) =>
  kind === 'offer' ? 'das' : 'die';
const kindLabels: Record<PortalDocumentKind, string> = {
  offer: 'Angebot',
  order_confirmation: 'Auftragsbestätigung',
  deposit_invoice: 'Anzahlungsrechnung',
  invoice: 'Rechnung',
  correction: 'Rechnungskorrektur',
};

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        character
      ]!,
  );
}

// One stylesheet, allowed by its hash. Element rules stay inside `main`: the
// photo viewer is built from section and button elements outside of it.
const style = `
:root{color-scheme:light dark;--ink:light-dark(#282828,#d5d7e0);--muted:light-dark(#5f5f5f,#9a9db0);--canvas:light-dark(#f6f6f4,#0e0f12);--surface:light-dark(#fff,#1b1d21);--border:light-dark(#e2e2e2,#363944);--accent:light-dark(#1d5191,#6ea8ec);--accent-ink:light-dark(#fff,#0e0f12);font-family:system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.5;color:var(--ink);background:var(--canvas)}
*{box-sizing:border-box}body{margin:0}
main{max-width:36rem;margin:0 auto;padding:2rem 1rem 3rem}
header p{margin:0;color:var(--muted);font-size:.9rem}
h1{font-size:1.6rem;line-height:1.25;margin:.25rem 0 1.5rem;text-wrap:balance}
h2{font-size:1rem;margin:0 0 .75rem}
main section{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:1rem 1.1rem;margin-bottom:1rem}
dl{display:grid;grid-template-columns:auto 1fr;gap:.35rem 1rem;margin:0}dt{color:var(--muted)}dd{margin:0}
main ul{list-style:none;margin:0;padding:0}main li{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem 1rem;padding:.75rem 0;border-top:1px solid var(--border)}main li:first-child{border-top:0;padding-top:0}main li:last-child{padding-bottom:0}
.meta{display:block;color:var(--muted);font-size:.9rem;font-variant-numeric:tabular-nums}
a.download{display:inline-flex;align-items:center;min-height:44px;padding:0 1rem;border-radius:8px;background:var(--accent);color:var(--accent-ink);font-weight:600;text-decoration:none}
a.download:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.contact{display:flex;flex-wrap:wrap;gap:0 1.5rem}.contact a{display:inline-flex;align-items:center;min-height:44px}
.empty,footer{color:var(--muted);font-size:.9rem}footer{margin-top:1.5rem;text-wrap:pretty}
main section>p{margin:0 0 .75rem;text-wrap:pretty}
h3{font-size:1rem;margin:0 0 .5rem}
.draft{display:block;margin-bottom:.75rem}.draft img{display:block;width:100%;height:auto;max-height:70vh;object-fit:contain;border-radius:8px;background:var(--canvas)}
blockquote{margin:0;padding:.7rem;border-radius:8px;background:var(--canvas);overflow-wrap:anywhere}
details form{padding-top:.5rem}
.order{border-top:1px solid var(--border);padding-top:.9rem}.order dd{overflow-wrap:anywhere}
.agreement{display:grid;gap:.75rem;border:1px solid var(--border);border-radius:8px;padding:.9rem}.agreement h3,.agreement p{margin:0}
.agreement-text{display:grid;gap:.6rem;max-height:16rem;overflow:auto;padding:.7rem;border-radius:8px;background:var(--canvas);font-size:.95rem}
.agreement-text:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
form{display:grid;gap:.75rem}label{display:grid;gap:.3rem;font-weight:600}
label.check{display:flex;align-items:flex-start;gap:.6rem;font-weight:400}label.check input{width:1.25rem;height:1.25rem;margin:.15rem 0 0;flex:none;accent-color:var(--accent)}
main section a:not(.download){color:var(--accent)}
main textarea,main input[type=file],input[type=text],input[type=email]{font:inherit;color:inherit;width:100%;border:1px solid var(--border);border-radius:8px;background:var(--canvas);padding:.6rem}
summary{cursor:pointer;min-height:44px;display:flex;align-items:center;color:var(--accent);font-weight:600}summary:focus-visible{outline:3px solid var(--accent);outline-offset:2px;border-radius:4px}
textarea{min-height:6rem;resize:vertical}
main button{justify-self:start;font:inherit;font-weight:600;min-height:44px;padding:0 1.1rem;border:0;border-radius:8px;background:var(--accent);color:var(--accent-ink);cursor:pointer}
main button:focus-visible,textarea:focus-visible,input:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.hint{margin:0;color:var(--muted);font-size:.875rem;font-weight:400}
.notice{border-radius:12px;padding:.8rem 1rem;margin-bottom:1rem;border:1px solid var(--border);background:var(--surface)}.notice.error{border-color:light-dark(#b3261e,#f2b8b5)}
main li.upload{display:block}
details.card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:.35rem 1.1rem;margin-bottom:1rem}details.card[open]{padding-bottom:1rem}details.card>summary{font-weight:600}details.card>p{margin:.25rem 0 .75rem}
.steps ol{margin:0;padding:0;list-style:none}.steps li{display:block;padding:0;border:0}.steps a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
.open{color:light-dark(#8a4b00,#f0b35e);font-weight:600}
.bank{border-top:1px solid var(--border);margin-top:1rem;padding-top:1rem}.bank p{margin:0 0 .5rem}.bank address{font-style:normal;white-space:pre-line;overflow-wrap:anywhere}
.brand{display:block;max-width:12rem;max-height:3.5rem;width:auto;height:auto;margin-bottom:.75rem;padding:.4rem .6rem;border-radius:8px;background:#fff}
${photoStyle}`;
const styleHash =
  'sha256-' + createHash('sha256').update(style).digest('base64');
// PORTAL-04a: the gallery loads its own images, script and stylesheet.
const securityPolicy = `default-src 'none'; style-src '${styleHash}' 'self'; img-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;

function page(title: string, body: string, head = ''): string {
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${escapeHtml(title)}</title><style>${style}</style>${head}</head>
<body><main>${body}</main></body></html>`;
}

function unavailablePage(): string {
  return page(
    'Link nicht verfügbar',
    `<h1>Dieser Link ist nicht (mehr) gültig</h1><p class="empty">Vielleicht wurde er durch einen neuen ersetzt oder ist abgelaufen. Antworten Sie einfach auf unsere letzte E-Mail, dann erhalten Sie einen neuen Link.</p>`,
  );
}

const money = (minor: number) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(
    minor / 100,
  );

/** PORTAL-09: the page speaks to the customer like the business's mails. */
const say = (content: { informal?: true }, formal: string, informal: string) =>
  content.informal ? informal : formal;

const uploadMessages: Record<
  PortalUploadError,
  readonly [formal: string, informal: string]
> = {
  'zu-gross': [
    'Eine Datei ist größer als 50 MB. Bitte verkleinern Sie sie oder senden Sie sie getrennt.',
    'Eine Datei ist größer als 50 MB. Bitte verkleinere sie oder sende sie getrennt.',
  ],
  voll: [
    'Der Speicherplatz von 1 GB für Ihre Veranstaltung ist belegt. Bitte melden Sie sich bei uns.',
    'Der Speicherplatz von 1 GB für deine Veranstaltung ist belegt. Bitte melde dich bei uns.',
  ],
  leer: [
    'Bitte wählen Sie mindestens eine Datei aus.',
    'Bitte wähle mindestens eine Datei aus.',
  ],
  fehler: [
    'Die Übertragung hat nicht geklappt. Es wurde nichts gespeichert. Bitte versuchen Sie es erneut.',
    'Die Übertragung hat nicht geklappt. Es wurde nichts gespeichert. Bitte versuche es erneut.',
  ],
  angaben: [
    'Bitte setzen Sie alle nötigen Häkchen und geben Sie Ihren vollständigen Namen ein.',
    'Bitte setze alle nötigen Häkchen und gib deinen vollständigen Namen ein.',
  ],
  drucklayout: [
    'Bitte geben Sie Ihren Namen an oder beschreiben Sie, was anders werden soll.',
    'Bitte gib deinen Namen an oder beschreibe, was anders werden soll.',
  ],
  widerruf: [
    'Bitte geben Sie Ihren vollständigen Namen und eine gültige E-Mail-Adresse an.',
    'Bitte gib deinen vollständigen Namen und eine gültige E-Mail-Adresse an.',
  ],
};
const uploadFailures = new Set<PortalUploadError>([
  'fehler',
  'zu-gross',
  'voll',
  'leer',
]);
export const portalUploadErrors = Object.keys(
  uploadMessages,
) as PortalUploadError[];

/** The public address; only a local test runs without HTTPS. */
const pageOrigin = (host = '') =>
  (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http://' : 'https://') + host;

const size = (bytes: number) => {
  const megabytes = bytes / 1024 / 1024,
    number = (value: number) =>
      new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(
        value,
      );
  if (megabytes < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return megabytes < 1000
    ? `${number(megabytes)} MB`
    : `${number(megabytes / 1024)} GB`;
};

/** PORTAL-13: a booked print layout needs the customer's material first. */
const wantsMaterial = (content: PortalContent, pending: PendingUpload[]) =>
  content.printLayout &&
  !content.layoutDraft &&
  content.booking?.state !== 'open' &&
  ![...content.uploads, ...pending].some((upload) => upload.area === 'layout');

// PORTAL-02: one form per area; plain HTML, no script. The note field only
// exists for the print layout.
function uploadSections(
  token: string,
  content: PortalContent,
  pending: PendingUpload[],
  /** Something went wrong or arrived just now: the forms stay open. */
  busy = false,
): string {
  const used =
    content.uploadedBytes +
    pending.reduce((sum, upload) => sum + upload.sizeBytes, 0);
  const free = Math.max(0, portalEventLimit - used);
  const form = (area: 'layout' | 'other', extra: string, button: string) =>
    `<form method="post" action="/kundenportal/${token}/uploads" enctype="multipart/form-data">
<input type="hidden" name="area" value="${area}">${extra}
<label>Dateien<input type="file" name="files" multiple></label>
<p class="hint">Jede Datei bis 50 MB, insgesamt bis 1 GB (noch frei: ${escapeHtml(size(free))}). Große Mengen bitte in mehreren Sendungen. ${say(content, 'Lassen Sie die Seite während der Übertragung geöffnet.', 'Lass die Seite während der Übertragung geöffnet.')}</p>
<button type="submit">${button}</button></form>`;
  const layout = content.printLayout
    ? `<details class="card"${busy || wantsMaterial(content, pending) ? ' open' : ''}><summary>Material für ${say(content, 'Ihr', 'dein')} Drucklayout</summary>
<p>${say(content, 'Senden Sie uns Logos, Fotos oder Schriften und beschreiben Sie Ihre Wünsche zu Text, Farben und Stil.', 'Sende uns Logos, Fotos oder Schriften und beschreibe deine Wünsche zu Text, Farben und Stil.')}</p>${form(
        'layout',
        `
<label>${say(content, 'Ihre', 'Deine')} Wünsche (optional)<textarea name="note" maxlength="2000"></textarea></label>`,
        'Senden',
      )}</details>`
    : '';
  const sent = [
    ...pending,
    ...content.uploads.map((upload) => ({ ...upload })),
  ];
  const list = sent.length
    ? `<section aria-labelledby="sent-heading"><h2 id="sent-heading">Bereits gesendet</h2><ul>${sent
        .map(
          (upload) =>
            `<li class="upload"><strong>${escapeHtml(upload.name ?? 'Nachricht zum Drucklayout')}</strong><span class="meta">${
              upload.area === 'layout' ? 'Drucklayout · ' : ''
            }${upload.name ? escapeHtml(size(upload.sizeBytes)) + ' · ' : ''}${new Intl.DateTimeFormat(
              'de-DE',
              {
                dateStyle: 'medium',
                timeStyle: 'short',
                timeZone: content.event.timeZone,
              },
            ).format(new Date(upload.receivedAt))}</span></li>`,
        )
        .join('')}</ul></section>`
    : '';
  return `<div id="dateien">${layout}<details class="card"${busy ? ' open' : ''}><summary>${
    content.printLayout ? 'Weitere Dateien senden' : 'Dateien senden'
  }</summary>
<p>Unterlagen für ${say(content, 'Ihre', 'deine')} Veranstaltung, zum Beispiel einen Ablaufplan.</p>${form('other', '', 'Hochladen')}</details>${list}</div>`;
}

// PORTAL-10: "Vertrag widerrufen" opens the declaration, "Widerruf
// bestätigen" sends it (§ 356a BGB); the wording of both is prescribed.
function withdrawalSection(
  token: string,
  content: PortalContent,
  confirmation: { name: string } | null,
  pending: { declaredAt: string } | null,
): string {
  const booking = content.booking,
    declared =
      pending?.declaredAt ??
      (booking?.state === 'confirmed' && typeof booking.withdrawal === 'object'
        ? booking.withdrawal.declaredAt
        : null);
  if (declared)
    return `<section id="widerruf" aria-labelledby="withdrawal-heading"><h2 id="withdrawal-heading">Widerruf eingegangen</h2>
<p>Der Widerruf ist am ${new Intl.DateTimeFormat('de-DE', {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: content.event.timeZone,
    }).format(
      new Date(declared),
    )} Uhr eingegangen. ${say(content, 'Sie erhalten eine Bestätigung per E-Mail.', 'Du bekommst eine Bestätigung per E-Mail.')}</p></section>`;
  const contract = withdrawable(content, confirmation);
  if (!contract) return '';
  const name =
    booking?.state === 'confirmed' ? booking.name : (confirmation?.name ?? '');
  return `<section id="widerruf"><details><summary>Vertrag widerrufen</summary>
<form method="post" action="/kundenportal/${token}/widerruf" enctype="multipart/form-data">
<p>Hiermit widerrufe ich den Vertrag ${escapeHtml(contract)}.</p>
<label>Name<input type="text" name="name" required minlength="3" maxlength="120" autocomplete="name" value="${escapeHtml(name)}"></label>
<label>E-Mail für die Eingangsbestätigung<input type="email" name="email" required maxlength="254" autocomplete="email"></label>
<button type="submit">Widerruf bestätigen</button></form></details></section>`;
}

// PORTAL-11: the newest print layout draft. The customer approves it with
// their name or writes what should change; both answers stay with the version.
type LayoutAnswer = {
  draftId: string;
  decision: 'approved' | 'changes';
  name: string;
  text: string;
  at: string;
};
function layoutSection(
  token: string,
  content: PortalContent,
  pending: LayoutAnswer | null,
): string {
  const draft = content.layoutDraft;
  if (!draft) return '';
  const answer =
    pending?.draftId === draft.id
      ? {
          state: pending.decision,
          by: pending.name,
          at: pending.at,
          text: pending.text,
        }
      : draft;
  const when = (value: string) =>
    new Intl.DateTimeFormat('de-DE', {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: content.event.timeZone,
    }).format(new Date(value));
  const picture = `<a class="draft" href="/kundenportal/${token}/entwurf/${draft.id}"><img src="/kundenportal/${token}/entwurf/${draft.id}" width="${draft.width}" height="${draft.height}" alt="Entwurf ${draft.version} für das Drucklayout"></a>`;
  const note = draft.note
    ? `<p>${escapeHtml(draft.note).replace(/\n/g, '<br>')}</p>`
    : '';
  const form = (decision: string, fields: string) =>
    `<form method="post" action="/kundenportal/${token}/drucklayout" enctype="multipart/form-data"><input type="hidden" name="draft" value="${draft.id}"><input type="hidden" name="decision" value="${decision}">${fields}</form>`;
  const signer =
    content.booking?.state === 'confirmed' ? content.booking.name : '';
  const rest =
    answer.state === 'approved'
      ? `<p role="status">Freigegeben${answer.by ? ` von ${escapeHtml(answer.by)}` : ''}${answer.at ? ` am ${when(answer.at)} Uhr` : ''}. Genau so wird gedruckt.</p>`
      : answer.state === 'changes'
        ? `<p role="status">${say(content, 'Ihr', 'Dein')} Änderungswunsch ist angekommen. ${say(content, 'Sie sehen hier den nächsten Entwurf, sobald er fertig ist.', 'Du siehst hier den nächsten Entwurf, sobald er fertig ist.')}</p>${answer.text ? `<blockquote>${escapeHtml(answer.text).replace(/\n/g, '<br>')}</blockquote>` : ''}`
        : `<p>${say(content, 'Bitte prüfen Sie Namen, Datum und Schreibweise. Mit der Freigabe wird genau so gedruckt.', 'Bitte prüfe Namen, Datum und Schreibweise. Mit der Freigabe wird genau so gedruckt.')}</p>${form(
            'approved',
            `<label>${say(content, 'Ihr', 'Dein')} Name<input type="text" name="name" required minlength="3" maxlength="120" autocomplete="name" value="${escapeHtml(signer)}"></label><button type="submit">Drucklayout freigeben</button>`,
          )}<details><summary>Änderung wünschen</summary>${form(
            'changes',
            `<label>Was soll anders werden?<textarea name="text" required maxlength="2000"></textarea></label><button type="submit">Änderungswunsch senden</button>`,
          )}</details>`;
  return `<section id="drucklayout" aria-labelledby="draft-heading"><h2 id="draft-heading">${answer.state === 'open' ? 'Drucklayout freigeben' : 'Drucklayout'}</h2><p class="meta">Entwurf ${draft.version}</p>${picture}${note}${rest}</section>`;
}

// PORTAL-03: the booking confirmation. Plain HTML: checkboxes with the exact
// texts the proof records, a typed name and one button. PORTAL-09: what is
// ordered and its price stand directly above the button (§ 312j BGB), and the
// agreement on starting at once is its own block.
function bookingSection(
  token: string,
  content: PortalContent,
  pending: { name: string; confirmedAt: string } | null,
): string {
  const booking = content.booking;
  if (!booking) return '';
  const document = `${escapeHtml(kindLabels[booking.kind])} ${escapeHtml(booking.number)}`;
  const done =
    booking.state === 'confirmed'
      ? { name: booking.name, confirmedAt: booking.confirmedAt }
      : pending;
  if (done)
    return `<section id="buchung" aria-labelledby="booking-heading"><h2 id="booking-heading">Buchung bestätigt</h2>
<p>${escapeHtml(done.name)} hat ${article(booking.kind)} ${document} am ${new Intl.DateTimeFormat(
      'de-DE',
      {
        dateStyle: 'long',
        timeStyle: 'short',
        timeZone: content.event.timeZone,
      },
    ).format(
      new Date(done.confirmedAt),
    )} Uhr verbindlich bestätigt. ${say(content, 'Den Nachweis erhalten Sie per E-Mail.', 'Den Nachweis bekommst du per E-Mail.')}</p></section>`;
  if (booking.state !== 'open') return '';
  const link = (url: string, text: string) =>
    url
      ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${text}</a>`
      : text;
  const released = content.documents.some(
    (entry) => entry.id === booking.documentId,
  );
  return `<section id="buchung" aria-labelledby="booking-heading"><h2 id="booking-heading">Buchung bestätigen</h2>
${booking.introText ? `<p>${escapeHtml(booking.introText)}</p>` : ''}
<p>Grundlage ist ${
    released
      ? `<a href="/kundenportal/${token}/files/${booking.documentId}" download>${document}</a>`
      : document
  }.</p>
<form method="post" action="/kundenportal/${token}/booking" enctype="multipart/form-data">
<input type="hidden" name="documentId" value="${escapeHtml(booking.documentId)}">
<label class="check"><input type="checkbox" name="terms" value="ja" required><span>${escapeHtml(booking.termsLabel)}${
    booking.termsUrl
      ? ` ${link(booking.termsUrl, 'Allgemeine Geschäftsbedingungen öffnen')}`
      : ''
  }</span></label>
${consentBlock(token, booking)}
${booking.withdrawalUrl ? `<p class="hint">${link(booking.withdrawalUrl, 'Widerrufsbelehrung lesen')}</p>` : ''}
<label>${say(content, 'Ihr', 'Dein')} vollständiger Name<input type="text" name="name" required minlength="3" maxlength="120" autocomplete="name"></label>
${booking.summary ? orderSummary(booking.summary) : ''}
<button type="submit">Zahlungspflichtig bestellen</button></form></section>`;
}

type OpenBooking = Extract<PortalContent['booking'], { state: 'open' }>;

const orderSummary = (summary: NonNullable<OpenBooking['summary']>) =>
  `<div class="order"><h3>Bestellung</h3><dl>${[
    ['Leistung', summary.items.map(escapeHtml).join('<br>')],
    ['Termin', summary.date ? escapeHtml(summaryDay(summary.date)) : ''],
    ['Ort', escapeHtml(summary.place ?? '')],
    ['Gesamtpreis', `<strong>${escapeHtml(summaryPrice(summary))}</strong>`],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`)
    .join('')}</dl></div>`;

/** The consent to start at once, with the separate agreement if there is
 * one. In the voluntary mode the order also goes through without it. */
function consentBlock(token: string, booking: OpenBooking): string {
  const mode = booking.consentMode ?? 'required';
  if (mode === 'off') return '';
  const agreement = booking.agreement ?? null;
  const check = `<label class="check"><input type="checkbox" name="consent" value="ja"${mode === 'required' ? ' required' : ''}><span>${escapeHtml(booking.consentText)}${mode === 'optional' ? ' <em>(freiwillig)</em>' : ''}</span></label>`;
  if (!agreement) return check;
  return `<div class="agreement"><h3>${escapeHtml(agreement.title)}</h3>${
    agreement.body
      ? `<div class="agreement-text" tabindex="0" role="region" aria-label="${escapeHtml(agreement.title)}">${agreement.body
          .split(/\n{2,}/)
          .map(
            (paragraph) =>
              `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`,
          )
          .join('')}</div>`
      : ''
  }${
    agreement.file
      ? `<p><a href="/kundenportal/${token}/files/${agreement.file.id}" download>${escapeHtml(agreement.file.name)} (PDF)</a></p>`
      : ''
  }${check}</div>`;
}

// PORTAL-07: every portal page names a way to reach the business.
function contactSection(content: PortalContent): string {
  const email = content.contact?.email ?? '',
    phone = content.contact?.phone ?? '';
  if (!email && !phone) return '';
  const ways = [
    phone
      ? `<a href="tel:${escapeHtml(phone.replace(/[^+0-9]/g, ''))}">${escapeHtml(phone)}</a>`
      : '',
    email
      ? `<a href="mailto:${escapeHtml(encodeURIComponent(email).replace('%40', '@'))}">${escapeHtml(email)}</a>`
      : '',
  ].filter(Boolean);
  return `<section aria-labelledby="contact-heading"><h2 id="contact-heading">Fragen?</h2>
<p>${say(content, 'So erreichen Sie', 'So erreichst du')} ${content.business ? escapeHtml(content.business) : 'uns'}:</p><p class="contact">${ways.join('')}</p></section>`;
}

const brand = (token: string, content: PortalContent) =>
  content.logo
    ? `<img class="brand" src="${photoPrefix(content)}/${token}/logo" alt="${escapeHtml(content.business)}">`
    : content.business
      ? `<p>${escapeHtml(content.business)}</p>`
      : '';

export function renderPortalPage(
  token: string,
  content: PortalContent,
  expiresAt: Date,
  extras: {
    pending?: PendingUpload[];
    sent?: number;
    error?: PortalUploadError;
    confirmation?: { name: string; confirmedAt: string } | null;
    withdrawal?: { declaredAt: string } | null;
    layout?: LayoutAnswer | null;
    extensionPending?: boolean;
    galleryOnline?: boolean;
    /** The host the page was opened on; names the guest link's address. */
    origin?: string;
  } = {},
): string {
  const { event } = content;
  const day = event.date
    ? new Intl.DateTimeFormat('de-DE', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(event.date + 'T12:00:00Z'))
    : null;
  const time = (value: string) =>
    new Intl.DateTimeFormat('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: event.timeZone,
    }).format(new Date(value));
  const hours = event.startsAt
    ? time(event.startsAt) +
      (event.endsAt ? '–' + time(event.endsAt) : '') +
      ' Uhr'
    : null;
  const rows = [
    ['Datum', day],
    ['Uhrzeit', hours],
    ['Ort', event.place],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  const dayOf = (date: string) =>
    new Intl.DateTimeFormat('de-DE', {
      dateStyle: 'medium',
      timeZone: 'UTC',
    }).format(new Date(date + 'T12:00:00Z'));
  const owed = content.documents.filter(
    (document) => document.payment && !document.payment.paid,
  );
  const payment = (document: PortalContent['documents'][number]) =>
    !document.payment
      ? ''
      : document.payment.paid
        ? '<span class="meta">Bezahlt</span>'
        : `<span class="open">Offen: ${escapeHtml(money(document.payment.openMinor))}${document.payment.dueDate ? `, fällig am ${dayOf(document.payment.dueDate)}` : ''}</span>`;
  const documents = content.documents
    .map(
      (
        document,
      ) => `<li><span><strong>${escapeHtml(kindLabels[document.kind])} ${escapeHtml(document.number)}</strong>
<span class="meta">vom ${new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: event.timeZone }).format(new Date(document.issuedAt))} · ${escapeHtml(money(document.grossMinor))}</span>${payment(document)}</span>
<a class="download" href="/kundenportal/${token}/files/${document.id}" download>PDF herunterladen</a></li>`,
    )
    .join('');
  const title = day
    ? `Veranstaltung am ${day}`
    : say(content, 'Ihre Veranstaltung', 'Deine Veranstaltung');
  const notice = extras.error
    ? `<p class="notice error" role="alert">${uploadMessages[extras.error][content.informal ? 1 : 0]}</p>`
    : extras.sent
      ? `<p class="notice" role="status">Vielen Dank, ${say(content, 'Ihre', 'deine')} Sendung ist angekommen.</p>`
      : '';
  const confirmation = extras.confirmation ?? null,
    pending = extras.pending ?? [],
    booking = bookingSection(token, content, confirmation),
    layout = layoutSection(token, content, extras.layout ?? null),
    // PORTAL-13: what the customer has to do stands on top, what is settled
    // moves down. A list of steps only appears when there is more than one.
    toBook = content.booking?.state === 'open' && !confirmation,
    toApprove =
      content.layoutDraft?.state === 'open' &&
      extras.layout?.draftId !== content.layoutDraft.id,
    steps = [
      toBook ? ['buchung', 'Buchung bestätigen'] : null,
      toApprove ? ['drucklayout', 'Drucklayout freigeben'] : null,
      owed.length
        ? [
            'dokumente',
            owed.length === 1 ? 'Rechnung bezahlen' : 'Rechnungen bezahlen',
          ]
        : null,
      wantsMaterial(content, pending)
        ? ['dateien', 'Material für das Drucklayout senden']
        : null,
    ].filter((step) => step !== null);
  const documentSection = `<section id="dokumente" aria-labelledby="documents-heading"><h2 id="documents-heading">Dokumente</h2>${
    documents
      ? `<ul>${documents}</ul>`
      : '<p class="empty">Noch keine Dokumente freigegeben.</p>'
  }${
    owed.length && content.bank
      ? `<div class="bank"><p><strong>Bankverbindung</strong></p><address>${escapeHtml(content.bank)}</address><p class="meta">Verwendungszweck: ${owed.map((document) => escapeHtml(document.number)).join(', ')}</p><p class="hint">Schon überwiesen? Es kann einige Tage dauern, bis die Zahlung hier erscheint.</p></div>`
      : ''
  }</section>`;
  const eventSection = `<section aria-labelledby="event-heading"><h2 id="event-heading">Veranstaltung</h2>${
    rows.length
      ? `<dl>${rows.map(([label, value]) => `<dt>${label}</dt><dd>${escapeHtml(value)}</dd>`).join('')}</dl>`
      : '<p class="empty">Die Details werden noch abgestimmt.</p>'
  }</section>`;
  const photos = photoSection(
    token,
    content,
    extras.extensionPending ?? false,
    extras.galleryOnline ?? false,
    extras.origin,
  );
  const sections = [
    steps.length > 1
      ? `<nav class="steps" aria-labelledby="steps-heading"><section><h2 id="steps-heading">Das steht an</h2><ol>${steps.map(([target, label]) => `<li><a href="#${target}">${label}</a></li>`).join('')}</ol></section></nav>`
      : '',
    toBook ? booking : '',
    toApprove ? layout : '',
    owed.length ? documentSection : '',
    photos,
    eventSection,
    owed.length ? '' : documentSection,
    toBook ? '' : booking,
    toApprove ? '' : layout,
    uploadSections(
      token,
      content,
      pending,
      Boolean(extras.sent) ||
        (extras.error !== undefined && uploadFailures.has(extras.error)),
    ),
    withdrawalSection(token, content, confirmation, extras.withdrawal ?? null),
    contactSection(content),
  ].filter(Boolean);
  return page(
    title,
    `<header>${brand(token, content)}<h1>${say(content, 'Ihre', 'Deine')} Veranstaltung</h1></header>${notice}
${sections.join('\n')}
<footer>Dieser Link ist persönlich und gültig bis ${new Intl.DateTimeFormat('de-DE', { dateStyle: 'long', timeZone: event.timeZone }).format(expiresAt)}.</footer>`,
    photoHead(content),
  );
}

// PORTAL-06a: the page behind the shareable photo link. It shows the logo,
// the date and the photos; the sealed content holds nothing else.
export function renderGalleryPage(token: string, content: PortalContent) {
  const day = content.event.date
    ? new Intl.DateTimeFormat('de-DE', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(content.event.date + 'T12:00:00Z'))
    : null;
  const title = day ? `Fotos vom ${day}` : 'Fotos';
  return page(
    title,
    `<header>${brand(token, content)}<h1>${escapeHtml(title)}</h1></header>
${
  content.photos?.files.length
    ? photoSection(token, content)
    : '<section><p class="empty">Die Fotos sind nicht mehr verfügbar.</p></section>'
}
<footer>Bitte diesen Link nur an Gäste der Veranstaltung weitergeben.</footer>`,
    photoHead(content),
  );
}

const fileName = (kind: PortalDocumentKind, number: string) =>
  pdfName(kindLabels[kind] + ' ' + number);
function pdfName(name: string): string {
  const safe = name
    .replace(/\.pdf$/i, '')
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9 ._-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
  return (safe || 'Dokument') + '.pdf';
}

// Content published before PORTAL-02 lacks the upload fields until the
// core publishes it again.
const withUploadDefaults = (content: PortalContent): PortalContent => ({
  ...content,
  printLayout: content.printLayout ?? false,
  uploads: content.uploads ?? [],
  uploadedBytes: content.uploadedBytes ?? 0,
});

export function registerPortalGateway(app: FastifyInstance, options: Options) {
  const { pool, tenantId, keys, responseKey, now, checkKeys, probe } = options;
  const packet = {
    type: 'object',
    additionalProperties: false,
    required: ['keyId', 'body', 'signature'],
    properties: {
      keyId: { type: 'string' },
      body: { type: 'string' },
      signature: { type: 'string' },
    },
  };
  const receipt = (
    message: GatewayMessage,
    at: number,
    payload: Record<string, unknown>,
  ) =>
    signGatewayMessage(
      {
        ...probe('portal.receipt', at),
        payload: { requestId: message.messageId, ...payload },
      },
      responseKey,
    );
  for (const kind of ['portal.publish', 'portal.file'] as const) {
    app.post(
      kind === 'portal.publish'
        ? '/sync/v1/portal/publish'
        : '/sync/v1/portal/file',
      {
        bodyLimit: kind === 'portal.file' ? 8_500_000 : 1_048_576,
        config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
        schema: {
          response: {
            200: packet,
            '4xx': {
              type: 'object',
              additionalProperties: false,
              required: ['error'],
              properties: { error: { type: 'string' } },
            },
          },
        },
      },
      async (request, reply) => {
        const at = now();
        checkKeys(at);
        const context = {
          tenantId,
          direction: 'core-to-gateway' as const,
          kind,
          keys,
          now: Math.floor(at.getTime() / 1000),
        };
        const message = verifyGatewayMessage(request.body, context);
        if (!message) throw new GatewayOperationError('unauthorized');
        const payload = message.payload;
        if (
          kind === 'portal.publish'
            ? !publishPayload(payload)
            : !filePayload(payload)
        )
          return reply.code(400).send({ error: 'invalid_request' });
        let missing: string[] = [];
        await processGatewayOperation(
          pool,
          request.body,
          context,
          async (tx) => {
            const linkId = payload.linkId as string;
            // Expired links are dropped on every write; reads ignore them anyway.
            await run(
              tx,
              sql`DELETE FROM ak_gateway_portals WHERE tenant_id = ${tenantId} AND expires_at <= ${at}`,
            );
            const bytes = (value: string) => Buffer.from(value, 'base64');
            if (kind === 'portal.file') {
              const file = payload.file as {
                iv: string;
                tag: string;
                data: string;
              };
              const stored = await run(
                tx,
                sql`INSERT INTO ak_gateway_portal_files
                    (tenant_id, link_id, file_id, content_hash, iv, tag, data)
                  SELECT ${tenantId}, ${linkId}, ${payload.fileId as string},
                         ${payload.hash as string}, ${bytes(file.iv)},
                         ${bytes(file.tag)}, ${bytes(file.data)}
                   WHERE EXISTS (SELECT 1 FROM ak_gateway_portals
                                  WHERE tenant_id = ${tenantId} AND link_id = ${linkId})
                  ON CONFLICT (tenant_id, link_id, file_id) DO UPDATE
                    SET content_hash = EXCLUDED.content_hash, iv = EXCLUDED.iv,
                        tag = EXCLUDED.tag, data = EXCLUDED.data`,
              );
              return stored.rowCount ?? 0;
            }
            if (payload.content === null) {
              const removed = await run(
                tx,
                sql`DELETE FROM ak_gateway_portals WHERE tenant_id = ${tenantId} AND link_id = ${linkId}`,
              );
              return removed.rowCount ?? 0;
            }
            const content = payload.content as {
              iv: string;
              tag: string;
              data: string;
            };
            const files = payload.files as { id: string; hash: string }[];
            await run(
              tx,
              sql`INSERT INTO ak_gateway_portals
                  (tenant_id, link_id, token_hash, content_hash, expires_at, iv, tag, data, updated_at)
                VALUES (${tenantId}, ${linkId}, ${payload.tokenHash as string},
                        ${payload.contentHash as string}, ${new Date(payload.expiresAt as string)},
                        ${bytes(content.iv)}, ${bytes(content.tag)}, ${bytes(content.data)}, ${at})
                ON CONFLICT (tenant_id, link_id) DO UPDATE
                  SET token_hash = EXCLUDED.token_hash, content_hash = EXCLUDED.content_hash,
                      expires_at = EXCLUDED.expires_at, iv = EXCLUDED.iv,
                      tag = EXCLUDED.tag, data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
            );
            const listed = JSON.stringify(files.map((file) => file.id));
            await run(
              tx,
              sql`DELETE FROM ak_gateway_portal_files
                 WHERE tenant_id = ${tenantId} AND link_id = ${linkId}
                   AND file_id::text NOT IN (SELECT jsonb_array_elements_text(${listed}::jsonb))`,
            );
            const present = await run(
              tx,
              sql`SELECT file_id, content_hash FROM ak_gateway_portal_files
                 WHERE tenant_id = ${tenantId} AND link_id = ${linkId}`,
            );
            missing = files
              .filter(
                (file) =>
                  !present.rows.some(
                    (row) =>
                      row.file_id === file.id && row.content_hash === file.hash,
                  ),
              )
              .map((file) => file.id);
            return 1;
          },
        );
        return receipt(message, context.now, {
          linkId: payload.linkId,
          ...(kind === 'portal.publish'
            ? { missing }
            : { fileId: payload.fileId }),
        });
      },
    );
  }

  async function open(token: string) {
    if (!portalTokenPattern.test(token)) return null;
    const { rows } = await pool.query<{
      link_id: string;
      expires_at: Date;
      iv: Buffer;
      tag: Buffer;
      data: Buffer;
    }>(
      `SELECT link_id, expires_at, iv, tag, data FROM ak_gateway_portals
        WHERE tenant_id = $1 AND token_hash = $2 AND expires_at > $3`,
      [tenantId, portalTokenHash(token), now()],
    );
    const row = rows[0];
    if (!row) return null;
    const plain = openPortalData(token, row.link_id, row);
    if (!plain) return null;
    try {
      return {
        linkId: row.link_id,
        expiresAt: new Date(row.expires_at),
        content: withUploadDefaults(
          JSON.parse(plain.toString('utf8')) as PortalContent,
        ),
      };
    } catch {
      return null;
    }
  }
  // PORTAL-06a: a gallery token opens only the gallery, a customer token
  // only the portal; neither reaches the other's pages or actions.
  const openPortal = async (token: string) => {
    const opened = await open(token);
    return opened && !opened.content.gallery ? opened : null;
  };
  const openGallery = async (token: string) => {
    const opened = await open(token);
    return opened?.content.gallery ? opened : null;
  };
  const html = (
    reply: import('fastify').FastifyReply,
    status: number,
    body: string,
  ) =>
    reply
      .code(status)
      .header('content-security-policy', securityPolicy)
      .header('x-robots-tag', 'noindex, nofollow')
      .header('x-frame-options', 'DENY')
      .type('text/html; charset=utf-8')
      .send(body);
  const tokenParams = {
    type: 'object',
    additionalProperties: false,
    required: ['token'],
    properties: { token: { type: 'string', maxLength: 64 } },
  };
  app.get<{
    Params: { token: string };
    Querystring: { gesendet?: string; fehler?: string };
  }>(
    '/kundenportal/:token',
    {
      config: { rateLimit: perLink(300) },
      schema: {
        params: tokenParams,
        querystring: {
          type: 'object',
          properties: {
            gesendet: { type: 'string', maxLength: 3 },
            fehler: { type: 'string', maxLength: 20 },
          },
        },
      },
    },
    async (request, reply) => {
      const portal = await openPortal(request.params.token);
      if (!portal) return html(reply, 404, unavailablePage());
      // PORTAL-12: choices the core has not fetched yet already show.
      if (portal.content.photos)
        for (const choice of await pendingPortalAnswers<PhotoVisibility>(
          pool,
          tenantId,
          request.params.token,
          portal.linkId,
          'photos',
        ))
          for (const file of portal.content.photos.files)
            if (choice.photos.includes(photoRef(file))) {
              if (choice.hidden) file.hidden = true;
              else delete file.hidden;
            }
      const error = portalUploadErrors.find(
        (code) => code === request.query.fehler,
      );
      return html(
        reply,
        200,
        renderPortalPage(
          request.params.token,
          portal.content,
          portal.expiresAt,
          {
            pending: await pendingPortalUploads(
              pool,
              tenantId,
              request.params.token,
              portal.linkId,
            ),
            confirmation: await pendingPortalConfirmation(
              pool,
              tenantId,
              request.params.token,
              portal.linkId,
            ),
            withdrawal: await pendingPortalAnswer<{ declaredAt: string }>(
              pool,
              tenantId,
              request.params.token,
              portal.linkId,
              'withdrawal',
            ),
            layout: await pendingPortalAnswer<LayoutAnswer>(
              pool,
              tenantId,
              request.params.token,
              portal.linkId,
              'layout',
            ),
            extensionPending: await pendingPhotoExtension(
              pool,
              tenantId,
              portal.linkId,
            ),
            galleryOnline: await galleryOnline(
              pool,
              tenantId,
              portal.content.galleryToken,
              now(),
            ),
            origin: pageOrigin(request.headers.host),
            sent: Number(request.query.gesendet) || 0,
            ...(error ? { error } : {}),
          },
        ),
      );
    },
  );
  registerPortalUploadGateway(app, {
    pool,
    tenantId,
    keys,
    responseKey,
    now,
    checkKeys,
    probe,
    open: openPortal,
  });
  app.get<{ Params: { token: string } }>(
    '/galerie/:token',
    {
      config: { rateLimit: perLink(300) },
      schema: { params: tokenParams },
    },
    async (request, reply) => {
      const gallery = await openGallery(request.params.token);
      if (!gallery) return html(reply, 404, unavailablePage());
      return html(
        reply,
        200,
        renderGalleryPage(request.params.token, gallery.content),
      );
    },
  );
  registerPhotoGateway(app, {
    open: openPortal,
    openGallery,
    store: options.photoStore,
  });
  const readFile = async (
    token: string,
    linkId: string,
    file: { id: string; hash: string },
  ) => {
    const { rows } = await pool.query<{
      iv: Buffer;
      tag: Buffer;
      data: Buffer;
    }>(
      `SELECT iv, tag, data FROM ak_gateway_portal_files
        WHERE tenant_id = $1 AND link_id = $2 AND file_id = $3 AND content_hash = $4`,
      [tenantId, linkId, file.id, file.hash],
    );
    return rows[0] ? openPortalData(token, linkId, rows[0]) : null;
  };
  // PORTAL-11: the draft's picture; the core made this JPEG itself.
  app.get<{ Params: { token: string; draftId: string } }>(
    '/kundenportal/:token/entwurf/:draftId',
    {
      config: { rateLimit: perLink(300) },
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['token', 'draftId'],
          properties: {
            token: { type: 'string', maxLength: 64 },
            draftId: { type: 'string', maxLength: 36 },
          },
        },
      },
    },
    async (request, reply) => {
      const portal = await openPortal(request.params.token),
        draft = portal?.content.layoutDraft;
      const bytes =
        portal && draft && draft.id === request.params.draftId
          ? await readFile(request.params.token, portal.linkId, {
              id: draft.id,
              hash: draft.preview,
            })
          : null;
      if (!bytes) return html(reply, 404, unavailablePage());
      return reply
        .code(200)
        .type('image/jpeg')
        .header('content-security-policy', "default-src 'none'; sandbox")
        .header('content-disposition', 'inline; filename="Drucklayout.jpg"')
        .send(bytes);
    },
  );
  app.get<{ Params: { token: string; fileId: string } }>(
    '/kundenportal/:token/files/:fileId',
    {
      config: { rateLimit: perLink(300) },
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['token', 'fileId'],
          properties: {
            token: { type: 'string', maxLength: 64 },
            fileId: { type: 'string', maxLength: 36 },
          },
        },
      },
    },
    async (request, reply) => {
      const portal = await openPortal(request.params.token);
      const document = portal?.content.documents.find(
        (entry) => entry.id === request.params.fileId,
      );
      // PORTAL-09: the agreement's PDF, while the booking waits for it.
      const booking = portal?.content.booking,
        agreement = booking?.state === 'open' ? booking.agreement?.file : null;
      const file = document
        ? {
            id: document.id,
            hash: document.pdfHash,
            name: fileName(document.kind, document.number),
          }
        : agreement?.id === request.params.fileId
          ? {
              id: agreement.id,
              hash: agreement.sha256,
              name: pdfName(agreement.name),
            }
          : null;
      if (!portal || !file) return html(reply, 404, unavailablePage());
      const bytes = await readFile(request.params.token, portal.linkId, file);
      if (!bytes) return html(reply, 404, unavailablePage());
      return reply
        .code(200)
        .type('application/pdf')
        .header('content-security-policy', "default-src 'none'; sandbox")
        .header('content-disposition', `attachment; filename="${file.name}"`)
        .send(bytes);
    },
  );
}
