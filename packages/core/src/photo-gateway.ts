import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { ZipFile } from 'yazl';
import {
  openPhoto,
  photoKey,
  type PhotoVariant,
  type PortalPhoto,
} from './photo-deliveries.js';
import type { PortalContent } from './portal.js';
import { perLink } from './portal-limits.js';
import type { StorageAdapter } from './storage.js';

// PORTAL-04a: the customer's photos in the portal. The gateway reads the
// sealed copies the worker stored and opens them with the key from the
// token-sealed content; a wrong token never reaches a photo. PhotoSwipe
// (MIT) enhances the plain links into a swipeable gallery.
const distribution = dirname(
  createRequire(import.meta.url).resolve('photoswipe'),
);
const gallery = `import PhotoSwipeLightbox from './photoswipe-lightbox.esm.min.js';
const lightbox = new PhotoSwipeLightbox({
  gallery: '#fotos', children: 'a', pswpModule: () => import('./photoswipe.esm.min.js'),
  bgOpacity: 0.94, showHideAnimationType: 'fade',
  closeTitle: 'Schließen', zoomTitle: 'Vergrößern', arrowPrevTitle: 'Zurück',
  arrowNextTitle: 'Weiter', errorMsg: 'Das Foto konnte nicht geladen werden.',
});
lightbox.on('uiRegister', () => {
  lightbox.pswp.ui.registerElement({
    name: 'download', order: 8, isButton: true, tagName: 'a', title: 'Original herunterladen',
    html: '<svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true" class="pswp__icn"><path d="M20.5 14.3 17.1 18V10h-2.2v7.9l-3.4-3.6L10 16l6 6.1 6-6.1ZM23 23H9v2h14Z"/></svg>',
    onInit: (element, pswp) => {
      element.setAttribute('download', '');
      pswp.on('change', () => { element.href = pswp.currSlide.data.element.dataset.original; });
    },
  });
});
lightbox.init();
// PORTAL-06a: share the guest link, or copy it where sharing is missing.
const share = document.querySelector('[data-share-button]');
const target = document.querySelector('[data-share-link]');
if (share && target && (navigator.share || navigator.clipboard)) {
  share.hidden = false;
  share.addEventListener('click', async () => {
    const url = new URL(target.getAttribute('href'), location.href).href;
    if (navigator.share) {
      await navigator.share({ title: 'Fotos', url }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(url);
    share.textContent = 'Link kopiert';
  });
}
`;
const assets: Record<string, { type: string; body: Buffer }> = {
  'galerie.js': { type: 'text/javascript', body: Buffer.from(gallery) },
  'photoswipe-lightbox.esm.min.js': {
    type: 'text/javascript',
    body: readFileSync(join(distribution, 'photoswipe-lightbox.esm.min.js')),
  },
  'photoswipe.esm.min.js': {
    type: 'text/javascript',
    body: readFileSync(join(distribution, 'photoswipe.esm.min.js')),
  },
  'photoswipe.css': {
    type: 'text/css',
    body: readFileSync(join(distribution, 'photoswipe.css')),
  },
};

export const photoStyle = `
.photos-actions{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1rem;margin-bottom:1rem}
#fotos{display:grid;grid-template-columns:repeat(auto-fill,minmax(6.5rem,1fr));gap:.35rem}
#fotos a{display:block;aspect-ratio:1;overflow:hidden;border-radius:6px;background:var(--canvas)}
#fotos a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
#fotos img{display:block;width:100%;height:100%;object-fit:cover}
.extend{display:grid;gap:.6rem;margin-bottom:1rem}.extend p{margin:0}
.share{display:grid;gap:.6rem;margin-top:1rem;padding-top:1rem;border-top:1px solid var(--border)}.share p{margin:0;text-wrap:pretty}.share h3{font-size:1rem;margin:0}
.share .renew{margin-top:.4rem;gap:.5rem}.share button.quiet{background:transparent;color:var(--accent);border:1px solid var(--border)}
`;

const megabytes = (bytes: number) =>
  bytes >= 1024 ** 3
    ? (bytes / 1024 ** 3).toLocaleString('de-DE', {
        maximumFractionDigits: 1,
      }) + ' GB'
    : Math.max(1, Math.round(bytes / 1024 ** 2)).toLocaleString('de-DE') +
      ' MB';

export function photoHead(content: PortalContent): string {
  return content.photos?.files.length
    ? '<link rel="stylesheet" href="/kundenportal/assets/photoswipe.css"><script type="module" src="/kundenportal/assets/galerie.js"></script>'
    : '';
}

/** PORTAL-06a: the customer portal and the shareable gallery link. */
export const photoPrefix = (content: PortalContent) =>
  content.gallery ? '/galerie' : '/kundenportal';

export function photoSection(
  token: string,
  content: PortalContent,
  extensionPending = false,
  galleryOnline = false,
): string {
  const files = content.photos?.files ?? [];
  if (!files.length) return '';
  const base = `${photoPrefix(content)}/${token}/fotos`,
    bytes = files.reduce((sum, file) => sum + file.sizeBytes, 0),
    // PORTAL-05a: the planned deletion date of the portal copies.
    deletes = content.photos?.deletesAt
      ? new Intl.DateTimeFormat('de-DE', {
          dateStyle: 'long',
          timeZone: content.event.timeZone,
        }).format(new Date(content.photos.deletesAt))
      : '';
  const items = files
    .map(
      (file, index) =>
        `<a href="${base}/${file.id}/gross" data-pswp-width="${file.width}" data-pswp-height="${file.height}" data-original="${base}/${file.id}/original"><img src="${base}/${file.id}/klein" alt="Foto ${index + 1} von ${files.length}" loading="lazy" decoding="async"></a>`,
    )
    .join('');
  // PORTAL-05b: after the first warning one click keeps them 30 days longer.
  const extend = content.gallery
    ? ''
    : extensionPending
      ? '<p class="notice" role="status">Verlängerung angefragt: Die Fotos bleiben 30 Tage länger verfügbar.</p>'
      : content.photos?.extendable
        ? `<form class="extend" method="post" action="${base}/verlaengern" enctype="multipart/form-data"><p>${content.informal ? 'Brauchst du mehr Zeit? Du kannst' : 'Brauchen Sie mehr Zeit? Sie können'} die Fotos einmalig 30 Tage länger behalten.</p><button type="submit">Um 30 Tage verlängern</button></form>`
        : '';
  // PORTAL-06a: the customer passes the photos on without the portal.
  // PORTAL-06b: and blocks the guest link when it reached the wrong people.
  const gallery = content.gallery ? undefined : content.galleryToken;
  const share = !gallery
    ? ''
    : galleryOnline
      ? `<div class="share"><h3>Mit Gästen teilen</h3><p>Über diesen Link sehen ${content.informal ? 'deine Gäste nur die Fotos, keine Dokumente und keine Angaben zu deiner' : 'Ihre Gäste nur die Fotos, keine Dokumente und keine Angaben zu Ihrer'} Buchung.</p><p><a href="/galerie/${gallery}" data-share-link>Galerie für Gäste öffnen</a></p><button type="button" data-share-button hidden>Link teilen</button><form class="renew" method="post" action="/kundenportal/${token}/galerie/erneuern" enctype="multipart/form-data"><p class="hint">Ist der Link bei den falschen Personen gelandet? ${content.informal ? 'Dann sperre ihn. Du bekommst hier einen neuen Link.' : 'Dann sperren Sie ihn. Sie erhalten hier einen neuen Link.'}</p><button type="submit" class="quiet">Gast-Link sperren und neu erzeugen</button></form></div>`
      : `<div class="share"><h3>Mit Gästen teilen</h3><p role="status">Der Gast-Link wird gerade erstellt. ${content.informal ? 'Bitte lade' : 'Bitte laden Sie'} die Seite in einigen Minuten neu.</p></div>`;
  return `<section id="fotos-bereich" aria-labelledby="photos-heading"><h2 id="photos-heading">${content.gallery ? 'Alle Fotos' : 'Fotos'}</h2>${extend}
<div class="photos-actions"><a class="download" href="${base}.zip" download>Alle Fotos herunterladen (ZIP)</a><span class="meta">${files.length} ${files.length === 1 ? 'Foto' : 'Fotos'} · ${megabytes(bytes)}${deletes ? ` · verfügbar bis ${deletes}` : ''}</span></div>
<div id="fotos">${items}</div>${share}</section>`;
}

const variants: Record<string, PhotoVariant> = {
  klein: 'thumb',
  gross: 'view',
  original: 'original',
};
const zipName = (name: string) =>
  // eslint-disable-next-line no-control-regex
  name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');

type Opened = { content: PortalContent } | null;

export function registerPhotoGateway(
  app: FastifyInstance,
  options: {
    /** Opens a customer link; never a gallery link. */
    open: (token: string) => Promise<Opened>;
    /** PORTAL-06a: opens a gallery link; never a customer link. */
    openGallery: (token: string) => Promise<Opened>;
    store: StorageAdapter | undefined;
  },
) {
  const { store } = options;
  app.get<{ Params: { name: string } }>(
    '/kundenportal/assets/:name',
    {
      // Script and style of every visitor together.
      config: { rateLimit: { max: 6000, timeWindow: '1 minute' } },
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['name'],
          properties: { name: { type: 'string', enum: Object.keys(assets) } },
        },
      },
    },
    async (request, reply) => {
      const asset = assets[request.params.name]!;
      return reply
        .header('cache-control', 'public, max-age=86400')
        .type(asset.type)
        .send(asset.body);
    },
  );
  for (const [prefix, open] of [
    ['/kundenportal', options.open],
    ['/galerie', options.openGallery],
  ] as const)
    registerPhotoRoutes(app, prefix, open, store);
}

function registerPhotoRoutes(
  app: FastifyInstance,
  prefix: string,
  open: (token: string) => Promise<Opened>,
  store: StorageAdapter | undefined,
) {
  const photos = async (token: string) => {
    const portal = await open(token);
    const delivery = portal?.content.photos;
    return store && delivery?.files.length
      ? { key: Buffer.from(delivery.key, 'base64'), files: delivery.files }
      : null;
  };
  const read = async (key: Buffer, file: PortalPhoto, variant: PhotoVariant) =>
    openPhoto(
      key,
      file.id,
      variant,
      await store!.read(photoKey(file.id, variant)),
    );
  const missing = { error: 'not_found' };

  // PORTAL-04b: the business logo from the sealed content.
  app.get<{ Params: { token: string } }>(
    `${prefix}/:token/logo`,
    {
      config: { rateLimit: perLink(1200) },
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['token'],
          properties: { token: { type: 'string', maxLength: 64 } },
        },
      },
    },
    async (request, reply) => {
      const logo = (await open(request.params.token))?.content.logo;
      if (!logo) return reply.code(404).send(missing);
      return reply
        .header('cache-control', 'private, max-age=3600')
        .header('content-security-policy', "default-src 'none'; sandbox")
        .type('image/png')
        .send(Buffer.from(logo, 'base64'));
    },
  );

  app.get<{ Params: { token: string; fileId: string; variant: string } }>(
    `${prefix}/:token/fotos/:fileId/:variant`,
    {
      // A gallery loads many thumbnails at once, for every guest.
      config: { rateLimit: perLink(30_000) },
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['token', 'fileId', 'variant'],
          properties: {
            token: { type: 'string', maxLength: 64 },
            fileId: { type: 'string', maxLength: 36 },
            variant: { type: 'string', enum: Object.keys(variants) },
          },
        },
      },
    },
    async (request, reply) => {
      const delivery = await photos(request.params.token);
      const file = delivery?.files.find(
        (entry) => entry.id === request.params.fileId,
      );
      if (!delivery || !file) return reply.code(404).send(missing);
      const variant = variants[request.params.variant]!;
      const bytes = await read(delivery.key, file, variant).catch(() => null);
      if (!bytes) return reply.code(404).send(missing);
      reply
        .header('cache-control', 'private, max-age=3600')
        .header('content-security-policy', "default-src 'none'; sandbox")
        .type(variant === 'original' ? file.mediaType : 'image/jpeg');
      if (variant === 'original')
        reply.header(
          'content-disposition',
          `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        );
      return reply.send(bytes);
    },
  );

  app.get<{ Params: { token: string } }>(
    `${prefix}/:token/fotos.zip`,
    {
      config: { rateLimit: perLink(60) },
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['token'],
          properties: { token: { type: 'string', maxLength: 64 } },
        },
      },
    },
    async (request, reply) => {
      const delivery = await photos(request.params.token);
      if (!delivery) return reply.code(404).send(missing);
      // Stored, not compressed: photos do not shrink, and the size is known
      // up front, so the browser shows real progress. Each photo is read and
      // opened only when the archive reaches it.
      const zip = new ZipFile();
      for (const file of delivery.files)
        zip.addReadStream(
          Readable.from(
            (async function* () {
              const bytes = await read(delivery.key, file, 'original');
              if (!bytes) throw new Error('photo_unavailable');
              yield bytes;
            })(),
          ),
          zipName(file.name),
          { compress: false, size: file.sizeBytes },
        );
      // yazl reports the final size once every entry size is known; its
      // typings omit the argument.
      const total = await new Promise<number>((resolve) =>
        zip.end(undefined, ((size: number) => resolve(size)) as () => void),
      );
      if (total > 0) reply.header('content-length', total);
      return reply
        .type('application/zip')
        .header('content-disposition', 'attachment; filename="Fotos.zip"')
        .send(zip.outputStream);
    },
  );
}
