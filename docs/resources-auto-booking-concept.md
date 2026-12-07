# Konzept RES-AUTO-01: Ressourcen aus bestätigten Positionen

Stand: 07.12.2026. Status: **besprochen und umgesetzt** (RES-AUTO-01). Entscheidungen: bei Zusage reservieren, Angebote merken nicht vor, Pakete belegen mehrere Ressourcen – alles in Einstellungen → Ressourcen umstellbar.

## Ziel

Wird ein Auftrag bestätigt, soll die passende Ressource automatisch im Event
reserviert werden. Beispiel: Wenn „Fotobox Easy Print Plus“ im Angebot steht,
bekommt das Event eine freie Fotobox und einen freien Fotodrucker. Niemand muss
das noch einmal von Hand zuweisen.

## Was es schon gibt

- **Produkt ↔ Ressource:** In der Ressourcenakte lassen sich Produkte
  verknüpfen (RES-BKP-04, Karte „Verknüpfte Produkte“).
- **Zeitraum:** Seit RES-DAY-01 reicht das Eventdatum. Die Ressource wird für
  den ganzen Tag reserviert, dazu der Puffer je Ressource (Standard: 1 Tag
  vorher, 1 Tag nachher).
- **Konfliktschutz:** Feste Buchungen dürfen sich nicht überschneiden. Das
  sichert eine Datenbank-Bedingung ab, die Vergabe läuft in einer Transaktion.
- **Bookitup** beschreibt dasselbe als Anbieteraussage: Ein verknüpftes Produkt
  fügt die Ressource beim Bestätigen von Angebot oder Vertrag hinzu. Belegt
  ist das nicht.

## Vorschlag

1. **Auslöser:** Ein Angebot wird angenommen, oder eine Auftragsbestätigung
   bzw. Rechnung wird finalisiert. Optionale Positionen zählen nur, wenn sie
   gewählt sind.
2. **Bedarf:** Positionen mit verknüpftem Produkt ergeben je Ressource eine
   Menge. Die Positionsmenge zählt (2 × Fotobox → 2 Einheiten).
3. **Vergabe:** Je Ressource bekommt das Event die ersten freien Einheiten im
   Eventzeitraum. Bereits zugewiesene Einheiten zählen mit; es wird nichts
   doppelt reserviert.
4. **Zustand:** Ein gebuchtes Event bekommt eine feste Buchung, sonst eine
   Vormerkung. Wie bisher regeln Status-Wechsel des Events den Rest.
5. **Kein stilles Scheitern:** Ist keine Einheit frei oder hat das Event kein
   Datum, wird das Dokument trotzdem angenommen bzw. finalisiert. Das Event
   zeigt dann einen Hinweis („Fotodrucker: keine freie Einheit am 16.10.“) und
   bekommt eine Aufgabe. Ein Angebot scheitert also nie an der Ressource.
6. **Spätere Änderungen:** Fällt die Position in einer Überarbeitung weg oder
   wird das Event annulliert, wird die automatisch vergebene Einheit
   freigegeben. Von Hand gesetzte Zuweisungen bleiben unangetastet. Dafür
   merkt sich jede Reservierung ihre Herkunft („automatisch aus Dokument X“).

## Offene Fragen

- **Auslöser:** Schon bei der Annahme des Angebots, oder erst bei Status
  „Gebucht“?
- **Vormerkung vorher:** Soll ein Angebot vor der Annahme Einheiten vormerken
  (Option)?
- **Pakete:** Soll ein Paketprodukt mehrere Ressourcen zugleich reservieren
  (Box + Drucker), oder verknüpft man jede Ressource einzeln?

## Umfang bei Umsetzung (grob)

- Migration: Herkunftsspalte an `reservations`
- Vergabefunktion im Kern, im Annahme- bzw. Finalisierungspfad aufgerufen
- Hinweis und Aufgabe im Event
- Tests:
  - Integration: Vergabe, Mangel, gleichzeitige Annahmen, Überarbeitung,
    Annullierung
  - Komponente: Hinweis
