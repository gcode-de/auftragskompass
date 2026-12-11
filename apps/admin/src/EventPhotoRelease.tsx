import { useCallback, useEffect, useState } from 'react';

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
};
const mails: Record<NonNullable<Delivery['mail']>, string> = {
  queued: 'Die Info-Mail an den Kunden ist unterwegs.',
  no_address: 'Keine Info-Mail: Der Hauptkontakt hat keine E-Mail-Adresse.',
  no_link: 'Keine Info-Mail: Es gibt keinen gültigen Kundenportal-Link.',
  no_template:
    'Keine Info-Mail: Unter Einstellungen → Vorlagen ist keine Vorlage „Fotos verfügbar“ gewählt.',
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
  return [shown, delivery.mail ? mails[delivery.mail] : '']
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
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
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
        {delivery?.releasedAt ? 'Fotos neu einlesen' : 'Fotos freigeben'}
      </button>
    </div>
  );
}
