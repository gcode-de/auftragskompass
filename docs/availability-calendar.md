# Öffentlicher Verfügbarkeitskalender

Der Kalender zeigt auf der Website nur Tage, Anzahl freier Fotoboxen und eine
Anzeigestufe. Namen, Orte und Buchungsdetails verlassen den lokalen Kern nie.

## Auslieferung (AVAIL-01)

Das Admin-Image enthält `/availability-widget/availability-widget.js`. Wie beim
Anfrage-Widget darf jede Website diese eine Datei ohne Zugangsdaten laden.

Der Einbettcode in den Einstellungen braucht zwei öffentliche Adressen im
**API-Container** (`ak-test-api`), beide nur mit `https`:

| Variable | Wert |
| --- | --- |
| `AK_GATEWAY_ORIGIN` | Origin des öffentlichen Gateways, wie beim Worker |
| `AK_AVAILABILITY_WIDGET_URL` | Adresse der Admin-App + `/availability-widget/availability-widget.js` |

Im Podman-Betrieb gehören sie wie `AK_INQUIRY_WIDGET_URL` in ein Drop-in unter
`ak-test-api.container.d/`. Ohne die Werte zeigt der Code-Bereich sichtbare
`example.invalid`-Platzhalter.

## Aktualität (AVAIL-03)

- Der Worker vergleicht alle 30 Sekunden Kern und letzten Push. Eine Änderung
  geht sofort hinaus; ein unveränderter Stand wird alle zwei Minuten bestätigt.
  Das verlängert zugleich die begrenzte Aufbewahrung am Gateway.
- Die öffentliche Antwort nennt mit `ageSeconds`, wie lange der Kern schweigt.
  Es zählt allein die Uhr des Gateways.
- Das Widget markiert den Stand als „möglicherweise veraltet“, wenn es das
  Gateway 60 Sekunden nicht erreicht oder der Kern zehn Minuten schweigt.
  Die Tage und der Weg zur Anfrage bleiben sichtbar.
- Fehlgeschlagene Übertragungen werden nach 15 Sekunden, dann mit wachsendem
  Abstand bis höchstens zwei Minuten wiederholt. In `availability_push_outbox`
  bleiben die letzten 20 abgeschlossenen Einträge; ältere entfallen mit dem
  nächsten Push.
- Nach dem Zurückspielen einer älteren Datenbank kann die laufende Nummer hinter
  der des Gateways liegen. Der Kalender gilt dann als veraltet, bis die
  Aufbewahrung (24 Stunden) abläuft oder die Zeile in
  `ak_gateway_availability` entfernt wird.
