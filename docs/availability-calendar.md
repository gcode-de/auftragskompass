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
