import { useCallback, useEffect, useState } from 'react';
import { EventGuestGallery } from './EventGuestGallery.js';
import { useFeatureSettings } from './feature-settings.js';

// PORTAL-04a: the photos in the order folder's "Fotos" go to the customer
// portal on request. The worker reads the folder, so the state is polled
// while it works.
type Delivery = {
  state: 'scanning' | 'released' | 'failed';
  problem: 'no_folder' | 'no_photos' | 'too_large' | 'unavailable' | null;
  files: number;
  bytes: number;
  releasedAt: string | null;
  mail:
    | 'queued'
    | 'no_address'
    | 'no_link'
    | 'no_template'
    | 'no_account'
    | 'incomplete'
    | null;
  // PORTAL-05a: how long the portal copies stay.
  retentionDays?: number;
  deletesAt?: string | null;
  warnedAt?: string | null;
  finalWarnedAt?: string | null;
  extendedAt?: string | null;
  deletedAt?: string | null;
  retentionMail?: Delivery['mail'];
};
const date = (value: string) =>
  new Date(value).toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
const holds: Record<NonNullable<Delivery['mail']>, string> = {
  queued: '',
  no_address: 'der Hauptkontakt hat keine E-Mail-Adresse',
  no_link: 'es gibt keinen gültigen Kundenportal-Link',
  no_template: 'unter Einstellungen → Kundenportal fehlt die Vorlage',
  no_account: 'es ist kein Mail-Konto eingerichtet',
  incomplete: 'der Vorlage fehlen Werte für Platzhalter',
};
function retention(delivery: Delivery): string {
  if (delivery.deletedAt)
    return `Am ${date(delivery.deletedAt)} aus dem Kundenportal gelöscht; der NAS-Ordner bleibt.`;
  if (!delivery.deletesAt) return '';
  const steps = [
    `Im Portal bis ${date(delivery.deletesAt)}.`,
    delivery.extendedAt
      ? `Vom Kunden am ${date(delivery.extendedAt)} verlängert.`
      : '',
    delivery.finalWarnedAt
      ? `Letzte Warnung am ${date(delivery.finalWarnedAt)} gesendet.`
      : delivery.warnedAt
        ? `Lösch-Warnung am ${date(delivery.warnedAt)} gesendet.`
        : '',
    delivery.retentionMail && delivery.retentionMail !== 'queued'
      ? `Die Warnung wartet und es wird nicht gelöscht: ${holds[delivery.retentionMail]}.`
      : '',
  ];
  return steps.filter(Boolean).join(' ');
}
const mails: Record<NonNullable<Delivery['mail']>, string> = {
  queued: 'Die Info-Mail an den Kunden ist unterwegs.',
  no_address: 'Keine Info-Mail: Der Hauptkontakt hat keine E-Mail-Adresse.',
  no_link: 'Keine Info-Mail: Es gibt keinen gültigen Kundenportal-Link.',
  no_template:
    'Keine Info-Mail: Unter Einstellungen → Kundenportal ist keine Vorlage „Fotos verfügbar“ gewählt.',
  no_account: 'Keine Info-Mail: Es ist kein Mail-Konto eingerichtet.',
  incomplete: 'Keine Info-Mail: Der Vorlage fehlen Werte für Platzhalter.',
};

const problems: Record<NonNullable<Delivery['problem']>, string> = {
  no_folder: 'Der Auftragsordner fehlt noch.',
  no_photos: 'Im Ordner „Fotos“ liegen keine JPG- oder PNG-Dateien.',
  too_large: 'Mehr als 10 GB oder 3.000 Fotos. Bitte den Ordner verkleinern.',
  unavailable: 'Der Ordner „Fotos“ ist gerade nicht erreichbar.',
};

const amount = (bytes: number) =>
  bytes >= 1024 ** 3
    ? (bytes / 1024 ** 3).toLocaleString('de-DE', {
        maximumFractionDigits: 1,
      }) + ' GB'
    : Math.max(1, Math.round(bytes / 1024 ** 2)).toLocaleString('de-DE') +
      ' MB';

function summary(delivery: Delivery | null): string {
  if (!delivery)
    return 'Lege die fertigen Fotos in den Ordner „Fotos“ und gib sie dann für das Kundenportal frei.';
  if (delivery.state === 'scanning') return 'Fotos werden eingelesen …';
  const shown = delivery.files
    ? `${delivery.files.toLocaleString('de-DE')} ${delivery.files === 1 ? 'Foto' : 'Fotos'} (${amount(delivery.bytes)}) im Kundenportal.`
    : '';
  if (delivery.state === 'failed')
    return [problems[delivery.problem ?? 'unavailable'], shown]
      .filter(Boolean)
      .join(' ');
  if (delivery.deletedAt) return retention(delivery);
  return [shown, delivery.mail ? mails[delivery.mail] : '', retention(delivery)]
    .filter(Boolean)
    .join(' ');
}

export function EventPhotoRelease({
  eventId,
  csrfToken,
}: {
  eventId: string;
  csrfToken: string;
}) {
  // DESIGN-89 (UX-Review Nr. 41): the gallery-link module can be switched
  // off; the shareable photo link then disappears from the order folder.
  const { features } = useFeatureSettings();
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [days, setDays] = useState('');
  const url = '/api/v1/events/' + eventId + '/photos';
  const load = useCallback(async () => {
    const response = await fetch(url).catch(() => null);
    if (!response?.ok) return;
    const result = (await response.json()) as { delivery?: Delivery | null };
    setDelivery(result.delivery ?? null);
  }, [url]);
  useEffect(() => {
    void load();
  }, [load]);
  const scanning = delivery?.state === 'scanning';
  useEffect(() => {
    if (!scanning) return;
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [scanning, load]);
  async function release() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'x-csrf-token': csrfToken },
      });
      if (!response.ok) {
        setError('Die Freigabe ist fehlgeschlagen.');
        return;
      }
      setDelivery(((await response.json()) as { delivery: Delivery }).delivery);
    } catch {
      setError('Die Freigabe ist fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }
  async function saveDays() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(url + '/retention', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ retentionDays: Number(days) }),
      });
      if (!response.ok) throw new Error('save');
      setDelivery(((await response.json()) as { delivery: Delivery }).delivery);
      setDays('');
    } catch {
      setError('Die Frist konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  }
  const live = Boolean(delivery?.releasedAt && !delivery.deletedAt);
  return (
    <div className="event-folder-photos">
      <h5>Fotos für den Kunden</h5>
      <p role="status">{summary(delivery)}</p>
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        className="secondary-action"
        disabled={busy || scanning}
        onClick={() => void release()}
      >
        {live ? 'Fotos neu einlesen' : 'Fotos freigeben'}
      </button>
      {live && delivery?.retentionDays && (
        <form
          className="event-folder-retention"
          onSubmit={(event) => {
            event.preventDefault();
            void saveDays();
          }}
        >
          <label htmlFor={eventId + '-photo-days'}>
            Frist (Tage ab Freigabe)
          </label>
          <input
            id={eventId + '-photo-days'}
            type="number"
            inputMode="numeric"
            min={1}
            max={365}
            required
            value={days || String(delivery.retentionDays)}
            onChange={(event) => setDays(event.target.value)}
          />
          <button className="tertiary-action" disabled={busy || !days}>
            Frist speichern
          </button>
        </form>
      )}
      {live && features.galleryLink && (
        <EventGuestGallery eventId={eventId} csrfToken={csrfToken} />
      )}
    </div>
  );
}
