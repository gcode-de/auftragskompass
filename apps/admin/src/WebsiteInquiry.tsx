import { Fragment, useState } from 'react';
import {
  inquiryReview,
  inquiryFollowUp,
  type InquiryValues,
  type ReviewStand,
} from './inquiry-review.js';
import {
  ContactPicker,
  useContactSearch,
  type ContactHit,
} from './ContactPicker.js';
import type { VenueChoice } from './venue.js';
export type OriginalInquiry = {
  review?: InquiryValues;
  formId: string;
  formVersion: number;
  receivedAt: string;
  fields: { label: string; value: string }[];
  privacyNotice: string;
  privacyUrl: string;
};
export function WebsiteInquiry({
  eventId,
  timeZone,
  reviewContext,
}: {
  eventId: string;
  timeZone?: string | undefined;
  reviewContext?: {
    current: ReviewStand;
    saveState?: 'saving' | 'saved' | 'error' | undefined;
    packages: VenueChoice[];
    canChange: boolean;
    dateLocked: boolean;
    apply: (change: {
      date?: string;
      venue?: string;
      packageId?: string;
      contact?: ContactHit;
    }) => boolean;
  };
}) {
  const [original, setOriginal] = useState<OriginalInquiry | null>(null),
    [loading, setLoading] = useState(false),
    [failed, setFailed] = useState(false);
  async function load() {
    setLoading(true);
    setFailed(false);
    try {
      const response = await fetch(
        '/api/v1/events/' + eventId + '/website-inquiry',
      );
      if (!response.ok) throw new Error();
      setOriginal((await response.json()) as OriginalInquiry);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  return (
    <details
      className="website-inquiry"
      onToggle={(event) => {
        if (event.currentTarget.open && !original && !loading && !failed)
          void load();
      }}
    >
      <summary>Website-Anfrage</summary>
      <p>
        Die Angaben beim Absenden. Spätere Änderungen am Kontakt oder Event
        verändern diese Originalanfrage nicht.
      </p>
      {original ? (
        <>
          {original.review && reviewContext ? (
            <>
              <p>
                Quelle · {original.formId} · Version {original.formVersion}
              </p>
              <InquiryReview values={original.review} context={reviewContext} />
              <details>
                <summary>Vollständiges Original anzeigen</summary>
                <OriginalInquiryContents
                  original={original}
                  timeZone={timeZone}
                />
              </details>
            </>
          ) : (
            <OriginalInquiryContents original={original} timeZone={timeZone} />
          )}
        </>
      ) : failed ? (
        <div role="alert">
          <p>
            Originalanfrage konnte nicht geladen werden. Bitte Anmeldung und
            Verbindung prüfen und erneut versuchen.
          </p>
          {/* DESIGN-75: a retry names the quiet tier like every other
              reload in the admin (H036). */}
          <button className="tertiary-action" onClick={() => void load()}>
            Originalanfrage erneut laden
          </button>
        </div>
      ) : (
        <p role="status">Originalanfrage wird geladen …</p>
      )}
    </details>
  );
}

function InquiryReview({
  values,
  context,
}: {
  values: InquiryValues;
  context: NonNullable<Parameters<typeof WebsiteInquiry>[0]['reviewContext']>;
}) {
  const rows = inquiryReview(values, context.current);
  const search = useContactSearch();
  const [packageId, setPackageId] = useState('');
  const [contact, setContact] = useState<ContactHit | null>(null);
  const [message, setMessage] = useState('');
  const [followUp, setFollowUp] = useState<string | null>(null);
  const labels = {
    date: 'Datum',
    venue: 'Ort',
    package: 'Paket',
    contact: 'Kontakt',
  };
  const display = (key: keyof ReviewStand, value: string) =>
    key === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? value.split('-').reverse().join('.')
      : value;
  function apply(change: Parameters<typeof context.apply>[0]) {
    setMessage(
      context.apply(change)
        ? ''
        : 'Übernahme derzeit nicht möglich. Offene Eingaben oder Speicherstatus im Event prüfen.',
    );
  }
  return (
    <section
      aria-label="Anfrage mit Event vergleichen"
      className="inquiry-review"
    >
      <h5>Anfrage mit Event vergleichen</h5>
      <p>
        Wunsch und gespeicherten Stand prüfen. Übernahmen ändern nur dieses
        Event.
      </p>
      <ul>
        {rows
          .filter((row) => row.state !== 'same')
          .map((row) => (
            <li key={row.key}>
              <strong>{labels[row.key]}</strong>
              <p>
                Wunsch · {display(row.key, row.requested) || 'Nicht angegeben'}
              </p>
              <p>
                Event · {display(row.key, row.current) || 'Nicht zugeordnet'}
              </p>
              {row.state === 'missing' && <p>In der Anfrage offen</p>}
              {row.state === 'different' && row.key === 'date' && (
                <button
                  type="button"
                  disabled={!context.canChange || context.dateLocked}
                  onClick={() => apply({ date: row.requested })}
                >
                  Datum übernehmen
                </button>
              )}
              {row.state === 'different' &&
                row.key === 'date' &&
                context.dateLocked && (
                  <p>Bei hinterlegten Zeiten das Datum im Event prüfen.</p>
                )}
              {row.state === 'different' && row.key === 'venue' && (
                <button
                  type="button"
                  disabled={!context.canChange}
                  onClick={() => apply({ venue: row.requested })}
                >
                  Ort übernehmen
                </button>
              )}
              {row.state === 'different' && row.key === 'package' && (
                <>
                  <label>
                    Vorhandenes Paket auswählen
                    <select
                      value={packageId}
                      disabled={!context.canChange}
                      onChange={(event) => setPackageId(event.target.value)}
                    >
                      <option value="">Paket wählen</option>
                      {context.packages
                        .filter((item) => item.state === 'active')
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    disabled={!context.canChange || !packageId}
                    onClick={() => apply({ packageId })}
                  >
                    Ausgewähltes Paket zuordnen
                  </button>
                </>
              )}
              {row.state === 'different' && row.key === 'contact' && (
                <>
                  <ContactPicker
                    search={search}
                    idPrefix="inquiry-review"
                    label="Vorhandenen Kontakt suchen"
                    value={contact?.id ?? ''}
                    selected={contact}
                    hiddenName="reviewContact"
                    disabled={!context.canChange}
                    onSelect={setContact}
                    onClear={() => setContact(null)}
                  />
                  <button
                    type="button"
                    disabled={!context.canChange || !contact}
                    onClick={() => contact && apply({ contact })}
                  >
                    Ausgewählten Kontakt zuordnen
                  </button>
                </>
              )}
            </li>
          ))}
      </ul>
      {rows.some((row) => row.state === 'same') && (
        <details>
          <summary>Bereits geklärte Angaben anzeigen</summary>
          <ul>
            {rows
              .filter((row) => row.state === 'same')
              .map((row) => (
                <li key={row.key}>
                  <strong>{labels[row.key]}</strong> ·{' '}
                  {display(row.key, row.current || row.requested)}
                </li>
              ))}
          </ul>
        </details>
      )}
      {(message || context.saveState) && (
        <p role="status">
          {message ||
            (context.saveState === 'saving'
              ? 'Übernahme wird gespeichert …'
              : context.saveState === 'saved'
                ? 'Übernahme gespeichert.'
                : 'Übernahme nicht bestätigt. Bitte Speicherstatus im Event prüfen.')}
        </p>
      )}
      <button type="button" onClick={() => setFollowUp(inquiryFollowUp(rows))}>
        Nachfrage vorbereiten
      </button>
      {followUp !== null &&
        (followUp ? (
          <label>
            Nachfrage zum Kopieren
            <textarea
              value={followUp}
              onChange={(event) => setFollowUp(event.target.value)}
            />
          </label>
        ) : (
          <p role="status">Für diese Angaben fehlt nichts in der Anfrage.</p>
        ))}
    </section>
  );
}

export function OriginalInquiryContents({
  original,
  timeZone,
}: {
  original: OriginalInquiry;
  timeZone?: string | undefined;
}) {
  return (
    <>
      <p>
        Formular {original.formId} · Version {original.formVersion} · Eingang:{' '}
        <time dateTime={original.receivedAt}>
          {new Intl.DateTimeFormat('de-DE', {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone,
          }).format(new Date(original.receivedAt))}
        </time>
      </p>
      <dl>
        {original.fields.map((field) => (
          <Fragment key={field.label}>
            <dt>{field.label}</dt>
            <dd>{field.value || 'Nicht angegeben'}</dd>
          </Fragment>
        ))}
      </dl>
      <p>{original.privacyNotice}</p>
      <a href={original.privacyUrl}>Damals verlinkte Datenschutzerklärung</a>
    </>
  );
}
