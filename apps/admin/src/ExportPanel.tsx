import { useEffect, useState } from 'react';

type Counts = { contacts?: number; events?: number; products?: number };

// DESIGN-68 (Nr. 33): the count line only appears when the inventory answers;
// an unknown size never invents a number.
function countLabel(value: number, one: string, many: string) {
  return 'Der Export enthält ' + `${value} ${value === 1 ? one : many}` + '.';
}

export function ExportPanel() {
  const [counts, setCounts] = useState<Counts>({});
  useEffect(() => {
    let active = true;
    async function load(url: string, key: keyof Counts) {
      try {
        const response = await fetch(url);
        if (!response.ok) return;
        const body: unknown = await response.json();
        // The list endpoints answer with the full inventory: a plain array,
        // or the events wrapper with its `events` array.
        const rows = Array.isArray(body)
          ? body
          : body &&
              typeof body === 'object' &&
              Array.isArray((body as { events?: unknown }).events)
            ? (body as { events: unknown[] }).events
            : null;
        if (active && rows)
          setCounts((current) => ({ ...current, [key]: rows.length }));
      } catch {
        // The scope text stays honest without a count.
      }
    }
    void load('/api/v1/contacts', 'contacts');
    void load('/api/v1/events', 'events');
    void load('/api/v1/products', 'products');
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="export-panel" aria-label="Datenexport">
      <h2>Daten exportieren</h2>
      <p>
        Die Downloads enthalten jeweils den gesamten eigenen Bestand, unabhängig
        von gesetzten Filtern. Inaktive, archivierte und annullierte Einträge
        bleiben enthalten.
      </p>
      <ul className="export-list">
        <li>
          <a href="/api/v1/contacts/export.csv">
            Kontakte als CSV herunterladen
          </a>
          <p>Kontaktangaben einschließlich archivierter Kontakte.</p>
          {counts.contacts !== undefined && (
            <p>{countLabel(counts.contacts, 'Kontakt', 'Kontakte')}</p>
          )}
        </li>
        <li>
          <a href="/api/v1/events/export.csv">
            Alle Events als CSV herunterladen
          </a>
          <p>Termine, Status, Referenz-IDs, Beschreibung und Notizen.</p>
          {counts.events !== undefined && (
            <p>{countLabel(counts.events, 'Event', 'Events')}</p>
          )}
        </li>
        <li>
          <a href="/api/v1/products/export.csv">
            Produktkatalog als CSV herunterladen
          </a>
          <p>
            Preise in Cent, Netto-/Bruttobasis und Steuer in
            Hundertstel-Prozent.
          </p>
          {counts.products !== undefined && (
            <p>{countLabel(counts.products, 'Produkt', 'Produkte')}</p>
          )}
        </li>
      </ul>
      <p>
        CSV-Dateien sind keine vollständige Datensicherung. Reservierungen,
        Logbuch und weitere Verknüpfungen bleiben in der verschlüsselten
        Datenbanksicherung. Exportdateien enthalten persönliche Daten; bitte
        privat und zugriffsgeschützt aufbewahren.
      </p>
    </section>
  );
}
