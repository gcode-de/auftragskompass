# Öffentlicher Verfügbarkeitskalender

Der Kalender zeigt auf der Website nur Tage und eine Anzeigestufe: keine, eine
oder mehrere Fotoboxen frei. Die öffentliche Antwort nennt höchstens „2“. Namen, Orte und Buchungsdetails verlassen den lokalen Kern nie.

## Auslieferung (AVAIL-01)

Das Admin-Image enthält `/availability-widget/availability-widget.js`. Wie beim
Anfrage-Widget darf jede Website diese eine Datei ohne Zugangsdaten laden.

Der Einbettcode in den Einstellungen braucht zwei öffentliche Adressen im
**API-Container** (`ak-test-api`), beide nur mit `https`:

| Variable                     | Wert                                                                  |
| ---------------------------- | --------------------------------------------------------------------- |
| `AK_GATEWAY_ORIGIN`          | Origin des öffentlichen Gateways, wie beim Worker                     |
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

## Einstellungen und Übertragung (AVAIL-02)

Jeder Push `availability.push` enthält neben `sequence` und `snapshot` das
Dokument `widget` mit `settings`, der gültigen `embedKey` (oder `null`) und
`allowedDomains`. Das Gateway prüft es erneut gegen das Schema. Öffentlich
antwortet `GET /public/v1/availability` nur mit `widget.settings`-Inhalt im
Feld `widget`; Kennung und Domains bleiben am Gateway.

Damit wirkt eine gespeicherte Änderung ohne neuen Einbettcode. Ein
`data-settings`-Attribut kann eine einzelne Einbindung weiterhin überschreiben.
Pushes ohne `widget` aus einer älteren Kernversion nimmt das Gateway an.

## Was als belegt zählt (AVAIL-04)

- Aktive Reservierungen der eingestellten Fotobox-Kategorien, samt Puffer und
  nach den Statusregeln. Zubehör entscheidet nie über die Fotoboxen.
- Ein gebuchtes Event ohne aktive Reservierung belegt eine Fotobox. Welche es
  wird, ist offen; deshalb gilt der größte Puffer der Kategorie.
- Anfragen und Optionen ohne jede Reservierung zählen ebenso, sofern ihr Status
  mindert. Eine abgelaufene oder freigegebene Option gibt ihre Box zurück.
- „Nicht verfügbar“ und „Annulliert“ geben ihre Reservierungen frei (RE-10) und
  belegen ohne Reservierung nichts.
- Inaktive und archivierte Fotoboxen gehören nicht zum Bestand.

## Kennung und Domains (AVAIL-05)

Die Route liegt wie die Formulare unter `/public/v1/`. Nur diesen Pfad leitet
der öffentliche Proxy an das Gateway weiter; jede andere Adresse landet bei der
Admin-App und antwortet mit 401.

`GET /public/v1/availability?key=…` prüft am Gateway:

| Fall                                               | Antwort                 |
| -------------------------------------------------- | ----------------------- |
| gültige Kennung, Domain erlaubt oder Liste leer    | 200                     |
| Kennung fehlt, falsch, widerrufen oder nie erzeugt | 403                     |
| Website nicht in der Domainliste                   | 403, ohne CORS-Freigabe |
| noch kein oder ein abgelaufener Stand              | 404                     |

Verglichen wird der genaue Hostname; `www` ist ein eigener Eintrag. Die
Domainliste begrenzt Einbindungen im Browser. Geheim sind weder Kennung noch
Verfügbarkeit: Direkte Abrufe ohne `Origin` brauchen nur die Kennung.
Ein Widerruf wirkt mit dem nächsten Push, in der Regel nach 30 Sekunden.

## Vom Tag zur Anfrage (AVAIL-06, AVAIL-08)

Ein gewählter Tag nennt Datum mit Wochentag, Stufe und den nächsten Schritt.
Der Anfrage-Knopf daneben sucht sein Ziel in dieser Reihenfolge:

1. **Formular auf derselben Seite.** Jedes Anfrageformular der App markiert sein
   Element beim Einbinden mit `data-ak-inquiry-form`. Der Kalender springt
   dorthin und trägt den Tag ein, unabhängig von der Adresse der Seite. Stehen
   mehrere Formulare auf der Seite, gewinnt das nächste unterhalb des Kalenders.
   Ein Einbettcode genügt daher für alle Unterseiten.
2. **Anfrageseite aus den Einstellungen** (optional, nur `https`), für Seiten
   ohne Formular. Der Link hängt `eventDate=JJJJ-MM-TT` an; ein Anker wie
   `#kontakt` bleibt erhalten. Das Formular dort füllt damit sein Datumsfeld.

Ein `inquiry-url`-Attribut an einer einzelnen Einbindung geht beidem vor. Ohne
Ziel zeigt der Tag nur die Auskunft. Auch ausgebuchte Tage bieten eine Rückfrage
an.

## Führung zur Anfrage (WIDGET-02)

- **Mehrere Monate:** Je nach Breite stehen ein bis drei ganze Monate
  nebeneinander. Vergangene Tage bleiben als ruhige Zahlen stehen. Auf einer
  Spalte dient der Monatsname als Auswahl, und ein Monat mit weniger als sieben
  verbleibenden Tagen wird beim Öffnen übersprungen.
- **Tooltip:** Maus und Tastatur zeigen Datum und Stufe vor dem Klick. Am Handy
  steht die Antwort direkt unter dem Kalender.
- **Legende:** nur Stufen, die in den sichtbaren Monaten vorkommen.
- **Belegte Tage** bieten eine Anfrage für eine Sonderlösung an. Andere freie
  Termine nennt der Kalender nicht: Der Tag eines Events steht meist fest.
- **Fotobox konfigurieren:** Ziel aus den Einstellungen, Vorgabe `#konfigurator`.
  Ein Anker zählt nur, wenn es ihn auf der Seite gibt. Eine Adresse wie
  `https://website.example.invalid/#konfigurator` springt auf Seiten mit diesem
  Anker direkt dorthin und führt sonst zur Adresse. Der gewählte Tag steht dann
  schon im Formular derselben Seite.
- **Messung:** Der Kalender meldet `verfuegbarkeit_tag_gewaehlt`,
  `verfuegbarkeit_anfrage` und `verfuegbarkeit_konfigurator` an
  `window.dataLayer`, mit der Stufe in `verfuegbarkeit` und dem Seitenpfad. Der
  Tag selbst geht nicht hinaus.

## Aussehen (DESIGN-104)

Der Farbmodus steht auf „Immer hell“; „Immer dunkel“ und „Wie das Gerät des
Besuchers“ sind wählbar. Ein `theme`-Attribut geht vor. Unter „Knöpfe“
stehen Farbe, optionaler Verlauf (200°), Farbe des Konfigurator-Knopfs und die
Rundung; die Schrift darauf wird passend hell oder dunkel. Der Rahmen um den
Kalender ist abschaltbar. Farben lassen sich wählen oder als Hex-Wert eintippen.

Die Tage gibt es als Kacheln mit Rahmen, als farbige Flächen oder schlicht mit
Farbpunkt. Die Pfeile zum Blättern sind immer da; wählbar sind Form (Winkel,
Pfeil, Dreieck) und Hintergrund (ohne, Kästchen, Kreis). Gespeicherte Werte der
früheren Felder Größe und Navigation werden ignoriert.

## Zeitraum (AVAIL-07)

Ohne gespeicherte Regeln reicht der Kalender 365 Tage weit. Ein bereits
gespeicherter Wert bleibt, bis er in den Einstellungen geändert wird.
