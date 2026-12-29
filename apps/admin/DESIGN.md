---
name: AuftragsKompass
description: Interne Verwaltungsoberfläche für den lokalen Fotobox-Betrieb
colors:
  surface: 'light-dark(#ffffff, #1d2027)'
  canvas: 'light-dark(#f5f6f8, #101216)'
  view-active: 'light-dark(#ffffff, #343d4c)'
  filled-field: 'light-dark(#eef1f5, #2a303b)'
  ink: 'light-dark(#191e28, #f1f3f8)'
  muted: 'light-dark(#565f6f, #adb6c6)'
  accent: 'light-dark(#1d5191, #6ea8ec)'
  border: 'light-dark(#dce1e8, #393f4b)'
  action: 'light-dark(#1d5191, #2a64ab)'
  quiet-ink: 'light-dark(#1d5191, #9cc4f4)'
  action-ink: 'light-dark(#ffffff, #ffffff)'
  action-hover: 'light-dark(#143e76, #235791)'
  hover-surface: 'light-dark(#edf1f6, #292e38)'
  field-surface: 'light-dark(#ffffff, #22242a)'
  field-border: 'light-dark(#808997, #808ba0)'
  focus: 'light-dark(#065cb9, #92c5ff)'
  status-surface: 'light-dark(#f1f1f1, #24252c)'
  alert-surface: 'light-dark(#fff0f0, #3a1d1f)'
  alert-ink: 'light-dark(#c62f2d, #ff9c9a)'
  danger-ink: 'light-dark(#b32931, #ff7a78)'
  table-surface: 'light-dark(#f3f5f8, #181b22)'
  selection: 'light-dark(#dfe7f1, #23324a)'
  selection-ink: 'light-dark(#1a1a1a, #f0f2f8)'
  selected-surface: 'light-dark(#e5effd, #213451)'
  selected-ink: 'light-dark(#1a4983, #9cc4f4)'
  disabled-surface: 'light-dark(#ececec, #1e1f24)'
  disabled-ink: 'light-dark(#5e5e5e, #9a9db0)'
  sidebar: 'light-dark(#ffffff, #141517)'
  sidebar-ink: 'light-dark(#282828, #e8eaf2)'
  sidebar-focus: 'light-dark(#1d5191, #6ea8ec)'
  sidebar-active: 'light-dark(#deebfc, #213958)'
  sidebar-hover: 'light-dark(#eef1f5, #272c35)'
  sidebar-link: 'light-dark(#424e60, #c8d0dd)'
  sidebar-muted: 'light-dark(#6e6e6e, #9a9db0)'
  sidebar-selected-ink: 'light-dark(#1a4983, #9cc4f4)'
  backdrop: 'rgb(40 40 40 / 0.55)'
  scrim: 'light-dark(rgb(40 40 40 / 0.4), rgb(0 0 0 / 0.7))'
  menu-close-border: 'light-dark(#8c8c8c, #6b6e82)'
  calendar-ink: '#111827'
  status-inquiry: 'light-dark(#1d5191, #6ea8ec)'
  status-option: '#fda632'
  status-booked: 'light-dark(#4ebf46, #66e06f)'
  status-hold: '#fda632'
  status-cancelled: '#b7b7b7'
  status-blocked: '#b7b7b7'
  status-unavailable: '#b7b7b7'
  status-conflict: 'light-dark(#d23b39, #ff7a78)'
typography:
  body:
    fontSize: '0.875rem'
    fontFamily: 'Nunito Sans Variable, Nunito Sans, system-ui, -apple-system, Segoe UI, sans-serif'
    lineHeight: 1.5
  headline:
    fontSize: '1.5rem'
    lineHeight: 1.2
    letterSpacing: '-0.025em'
  workspace-title:
    fontSize: '1.5rem'
    fontWeight: 650
    letterSpacing: '-0.025em'
  workspace-heading:
    fontSize: '1.25rem'
    lineHeight: 1.2
    letterSpacing: '-0.025em'
  record-heading:
    fontSize: '1.35rem'
    lineHeight: 1.2
    letterSpacing: '-0.025em'
  event-month-heading:
    fontSize: '1.125rem'
    lineHeight: 1.2
    letterSpacing: '-0.025em'
  event-row-title:
    fontSize: '1rem'
    fontWeight: 700
  event-count:
    fontSize: '0.75rem'
    fontWeight: 400
  label:
    fontSize: '0.8125rem'
    fontWeight: 600
  button:
    fontWeight: 600
rounded:
  control: '9px'
  sidebar-link: '0.5rem'
  fieldset: '0.65rem'
  workspace: '0.75rem'
  login: '1rem'
spacing:
  form-gap: '1rem'
  fieldset-padding: '1.25rem'
  workspace-padding: '1.75rem'
  mobile-workspace-padding: '1rem'
components:
  button-primary:
    backgroundColor: '{colors.action}'
    textColor: '{colors.action-ink}'
    rounded: '{rounded.control}'
    padding: '0.6rem 1rem'
    typography: '{typography.button}'
  button-secondary:
    backgroundColor: 'transparent'
    textColor: '{colors.quiet-ink}'
    border: '1px solid #808997 / #808ba0'
    rounded: '{rounded.control}'
    padding: '0.6rem 1rem'
  button-tertiary:
    backgroundColor: 'transparent'
    textColor: '{colors.quiet-ink}'
    border: 'none'
    rounded: '{rounded.control}'
    padding: '0.6rem 1rem'
  button-disabled:
    backgroundColor: '{colors.disabled-surface}'
    textColor: '{colors.disabled-ink}'
    border: '1px dashed #808997 / #808ba0'
    rounded: '{rounded.control}'
    padding: '0.6rem 1rem'
  button-primary-hover:
    backgroundColor: '{colors.action-hover}'
  button-account:
    backgroundColor: 'transparent'
    textColor: '{colors.sidebar-ink}'
    rounded: '{rounded.control}'
    padding: '0.6rem 1rem'
  theme-toggle:
    backgroundColor: 'transparent'
    textColor: '{colors.quiet-ink}'
    border: '1px solid #808997 / #808ba0'
    rounded: '{rounded.control}'
    padding: '0.6rem 1rem'
  theme-toggle-pressed:
    backgroundColor: '{colors.selected-surface}'
    textColor: '{colors.selected-ink}'
  record-navigation:
    backgroundColor: 'transparent'
    textColor: '{colors.quiet-ink}'
    padding: '0 0 1rem'
  record-navigation-current:
    backgroundColor: '{colors.selected-surface}'
    textColor: '{colors.selected-ink}'
  event-disclosure:
    textColor: '{colors.accent}'
    padding: '0.75rem 0.25rem'
  event-row:
    padding: '1.25rem 0'
  input:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    padding: '0.5rem 0.75rem'
  workspace:
    backgroundColor: '{colors.surface}'
    rounded: '{rounded.workspace}'
    padding: '1.75rem'
  navigation-active:
    backgroundColor: '{colors.sidebar-active}'
    textColor: '{colors.sidebar-selected-ink}'
    rounded: '{rounded.sidebar-link}'
    padding: '0.8rem 0.9rem'
---

# Design System: AuftragsKompass

## Overview

Im Büro stehen Anfragen und Events im Mittelpunkt. Unterwegs zählen Datum, Status und Ort auf den ersten Blick. Die Navigation bleibt in beiden Farbschemata dezent, Blau kennzeichnet Interaktionen.

**Key Characteristics:**

- Getrennte Arbeitsbereiche mit gemeinsamer Navigation.
- Systemschrift, sichtbarer Tastaturfokus und überwiegend mindestens 44px hohe Bedienelemente.
- Native modale Navigation auf schmalen Bildschirmen.
- Eigene Kompass-Marke (BRAND-02, `BrandMark.tsx` und `public/favicon.svg`): Navy-Kachel `#12305c` mit 8px-Radius, offener weißer Ring (Kurs und abgeschlossener Auftrag) und eine Nadel im Koralle-Bernstein-Verlauf der Dialogkante (`#ff6b69` → `#ffba5e`), die aus der Öffnung nach links oben zeigt. Dieselbe Zeichnung in Seitenleiste (22px vor der Wortmarke, eingeklappt 28px allein), mobilem Menü, Anmeldung (32px im H1, `aria-hidden`), Favicon mit 32px-PNG und 180px-Apple-Touch-Icon. Die PNGs werden aus dem SVG in Chromium gerendert, damit sie pixelgleich bleiben. Keine fremden Markenassets.

Dokumentlayout: Die gespeicherte Konfiguration beginnt als Zusammenfassung.
„Logo hinzufügen“ beziehungsweise „Logo ersetzen“ öffnet nur bei Bedarf die
native PNG-/JPEG-Dateiauswahl mit Größenhinweis und ausdrücklicher Uploadaktion.
Auswahl allein speichert nichts. Während dieses Ablaufs bleiben die anderen
Layoutaktionen verborgen; „Auswahl verwerfen“ kehrt zurück. Upload/Abgleich
verwenden die vorhandenen Lade-, Fehler- und Aktionsstufen, keine neue Fläche
oder Akzentfarbe. Der Fokus wechselt zur Dateiauswahl und nach Abschluss/Abbruch
zum Auslöser, sofern der Bereich aktiv ist. Eine unklare Antwort verlangt zuerst
Bestandsabgleich; eine PDF-Vorschau wird nach einem Upload neu erzeugt.

## Colors

Maßgeblich ist der eine `:root`-Block in `src/styles/01-base-forms-brand.css`
(die Blätter liegen geordnet unter `src/styles/`). Die Frontmatter bewahrt die exakten Farbpaare als `light-dark(Hellwert, Dunkelwert)`; die erste Farbe gehört zum Hellmodus, die zweite zum Dunkelmodus. `color-scheme: light dark` übernimmt zunächst die Systempräferenz; `data-theme="light"` beziehungsweise `"dark"` setzt das explizite Farbschema. Native Formelemente folgen diesem Schema.

DESIGN-01 behält die Buchungsfarben bei. Die Kontrasttests in tests/component/action-hierarchy.test.tsx und tests/e2e/shell.spec.ts prüfen beide Farbschemata.

- Die Arbeitsfläche liegt eine Helligkeitsstufe hinter den Karten. Suchfelder erhalten eine eigene Fläche zwischen Karte und Trennlinie.
- Blau verbindet Links, aktive Navigation und primäre Aktionen. Der Fokus hat einen eigenen, kontrastreichen Blauton. Primäre Aktionen reagieren auch im Dunkelmodus auf Hover.
- `field-surface`, `field-border`, `alert-surface` und `alert-ink` erhalten Form- und Rückmeldungskontraste. `alert-ink` bleibt die rote Fehlerfarbe und dient auch als Fehlerrand. `status-surface` ist neutral, damit eine Rückmeldung nicht allein über die Flächenfarbe wirkt. `disabled-surface`/`disabled-ink` tragen den deaktivierten Zustand mit lesbarer Schrift.
- `focus`, `sidebar-focus`, `quiet-ink`, `quiet-action-border`, `field-border` und `menu-close-border` halten Fokusringe und Bediengrenzen bei mindestens 3:1 zur angrenzenden Fläche; `quiet-ink` erreicht auf allen Flächen mindestens 4,5:1.
- Die Seitenleiste folgt dem Farbschema. Gewicht und `aria-current` kennzeichnen zusätzlich den aktiven Bereich.
- `--calendar-ink` (`#111827`) bleibt die feste dunkle Schrift auf den pastellfarbenen Kalender- und Belegungszuständen beider Darstellungen; die Zustände selbst bleiben semantisch getrennt und werden stets zusätzlich benannt.

## Typography

Lokal eingebundene Nunito Sans Variable, Grundschrift 14 px mit 21 px Zeilenhöhe. Feldbeschriftungen verwenden 13 px bei Gewicht 600. Überschriften balancieren mehrzeilige Texte.

## Layout

Desktop: `.app-shell` hat maximal `100rem` Breite und `padding: 0 2.5rem 3rem 18rem`. Die feste linke Navigation ist `15rem` breit und bei geringer Bildschirmhöhe vertikal scrollbar. Ihr Kontobereich sitzt unten mit `margin-top: auto` und `1.5rem 0.75rem 0` Innenabstand. Der Hauptbereich hat keine zusätzliche Kontozeile; der frühere Fußzeilenspruch entfällt. Arbeitsbereiche sind umrandete Flächen in `surface` mit `1.75rem` Innenabstand; breite Inhalte dürfen horizontal scrollen. Formulargruppen verwenden `repeat(auto-fit, minmax(min(100%, 18rem), 1fr))` mit `1rem` Abstand. Ältere Feldgruppen mit expliziten `label[for]` bleiben einspaltig.

Bis einschließlich **900px**: Seitennavigation ausblenden, 44 × 44px großen SVG-Menüknopf einblenden, Werkzeugleiste oben fixierend (`position: sticky; top: 0`, Ebene 5), Seitenabstand `1rem`. Unterer Abstand: `max(2rem, env(safe-area-inset-bottom))`. Arbeitsflächen erhalten `1rem` Innenabstand; die Einstellungsnavigation einen beschrifteten nativen Bereichswähler statt der zwölf Links. Dieser verwendet dieselben Hash-Ziele, die bestehenden Feldfarben und mindestens 44px Höhe; Direktlinks, Browser-Zurück und montierte Entwürfe bleiben erhalten. Oberhalb 900px bleiben die Links sichtbar. Der Wechsel blendet Bereiche nur um und verwirft keine Eingaben. Bis einschließlich **600px** werden globale Suche einspaltig und Feldgruppen mit `0.85rem` gepolstert. Spätere 900px-Regeln haben bei Überschneidungen Vorrang.

Ein eigener Anwendungskopf mit Marken-Hero existiert nicht mehr; die Seitenleiste trägt die Marke. Die Werkzeugleiste enthält den einzigen sichtbaren Seiten-H1 als echten `#events`-Link und die globale Suche. Bereichsflächen wiederholen diesen Titel nicht; nur eigenständige Unterabschnitte wie der Suchbereich führen eigene H2.

**Kalender (DESIGN-11)** nutzt bis 30 rem die volle Breite. Die Periodenüberschrift steht neben der Navigation. Nur die Wochenansicht zeigt zusätzlich den Datumsbereich. Im Monatsraster folgen die Wochen mit gleichmäßigen Abständen. Der allgemeine Buchungshinweis steht vor der Ressourcenbelegung. Warnungen über ungeprüfte Zusagen bleiben vor den Kalenderdaten.

**Ressourcenliste (DESIGN-12)** trennt unter 48 rem die Bezeichnung von der Zeile für Bestand, Kategorie und Zustand. Ein Pfeil kennzeichnet die Zeile als Link zur Akte. Auch in der Tabelle bleibt jede Zeile mindestens 44 px hoch. Der Name ist das einzige Tastaturziel pro Ressource.

**Entwürfe (DESIGN-13)** In Angebot und Rechnung bietet der Kopf bei Änderungen direkt „Speichern“ an. Der Weg zum Formularende entfällt. Kopf und Fuß verwenden dasselbe Formular und dieselben Sperren. Nach dem Speichern ist die Vorschau am selben Ort verfügbar. Die Aktion bleibt mindestens 44 px hoch. Der Titel darf auf 320 px umbrechen, bei 390 px bleibt „Angebot bearbeiten“ einzeilig.

**Dokumentlayout (DESIGN-14)** Absender und Geschäftsfußzeile nutzen je zwei Spalten. Bis 38 rem nehmen Name, Straße und die Textfelder der Fußzeile jeweils eine ganze Zeile ein. Postleitzahl und Ort teilen sich eine Zeile im Verhältnis 35 zu 65. Die Steuernummer hat einen eigenen Abschnitt mit direkt zugeordnetem Hinweis.

**Eventfilter am Schreibtisch (DESIGN-15)** Ab 1024 px stehen Zeiträume und Buchungsstatus in zwei Spalten. Die Beschriftungen beginnen auf einer Linie mit den Sortieroptionen. Ein aktiver Filter bleibt an Markierung und Fettdruck erkennbar. Alle fünf Status bleiben bei 768 px Fensterhöhe und Standardtext ohne Scrollen erreichbar. „Nach Eventart filtern“ benennt die Auswahl auch im mobilen Filter.

**Tastatur in Eventfiltern (DESIGN-16)** Nur die freien Eingaben werden beim Wechsel der URL mit den angewendeten Werten neu befüllt. Status, Schnellfilter, Zeitraum, Sortierung und Aktionen behalten den Fokus. Dadurch bleibt die nächste Auswahl per Tab, Umschalt + Tab oder Pfeiltaste erreichbar.

**Neues Event (DESIGN-17)** Der leere Dialog zeigt auf 320 × 568 px alle Grundfelder und den vollständigen Speicherknopf. Die Suche nennt Beispiele im Eingabefeld und beschreibt die Suchkriterien auch bei gefülltem Feld für Screenreader. Auf schmalen Geräten nutzt Speichern die volle Breite. Bei Treffern, geöffneten Zusatzfeldern oder großer Schrift bleibt der Dialog scrollbar.

**Mailformatierung (DESIGN-18)** Bis 30 rem Fensterbreite bleiben Fett, Kursiv, Unterstreichen und „Weitere Formatierungen“ in einer Zeile. Weitere Werkzeuge lassen sich einblenden. Escape schließt zuerst das Platzhaltermenü, dann die erweiterten Werkzeuge. Der Fokus kehrt zur jeweiligen Schaltfläche zurück. Oberhalb von 30 rem sind alle Werkzeuge direkt sichtbar.

**Eventakte (DESIGN-98)** Jede Angabe steht einmal: Der Überblick nennt Termin, Status, Paket und Eventart, Kontakt und Ort haben eigene Karten. Eine Aktion „Bearbeiten“ öffnet alle Felder an Ort und Stelle. Nächster Schritt und offener Betrag stehen ab 64 rem als zwei flache Kästen über den Angaben, darunter als eine schmale Zeile unter ihnen. Unter 64 rem folgen auf den Überblick Kontakt und Ort (mit „Navigation starten“) ohne Aufklappen; nur Drucklayout, Mappe und Portal liegen hinter „Mappe und Portal“. Diese Regel geht älteren Beschreibungen der Eventdetails in diesem Dokument vor.

**Kopf der Eventakte am Handy (RECORD-MOBILE-01)** Unter 64 rem stehen Datum, Uhrzeit und Status in einer Zeile über dem Namen, das Aktionsmenü rechts daneben. Darunter folgen in jedem Bereich drei gleich große Knöpfe: „Anrufen“ (Hauptkontakt, Mobilnummer zuerst; ohne Nummer der nächste Kontakt), „Navigation“ und „Mail“. „Mail“ öffnet den eigenen Maileditor, damit die Nachricht im Mailverlauf steht. Fehlt eine Angabe, fehlt der Knopf. In der Kontaktkarte stehen Nummern und Adresse als ruhige Zeilen.

**Farbfelder (COLOR-01)** Neben jeder Farbauswahl steht der Hex-Wert zum Eintippen (`HexInput`), mit oder ohne `#`, drei- oder sechsstellig. Eine halbe Eingabe ändert nichts.

**Website-Kalender (WIDGET-02)** Die Vorschau in den Einstellungen ist der echte Kalender mit Beispieldaten, keine Nachzeichnung. Ein gewählter Tag färbt den Antwortblock in seiner Stufe, erst dann wird der Anfrage-Knopf zur vollen Fläche. Texte vermeiden „Sie“ und „du“, damit sie auf jede Website passen.

**Fokusrahmen (FOCUS-01)** Rahmen gehören zur Tastatur. `input-modality.ts` setzt `data-keyboard` am Wurzelelement bei Tab, Pfeiltasten und Aktivierung per Taste und nimmt es beim nächsten Zeigerdruck weg; nur dann zeigen Knöpfe, Links und Häkchen einen Rahmen. Textfelder zeigen ihn immer. Ziele mit `tabindex="-1"` (Bereiche, Überschriften, Zeilen) sind nur Startpunkte für das nächste Tab und bekommen nie einen Rahmen.

**Ausrichtung (ALIGN-01)** Marke, Spaltentitel, Seitentitel und Seitenwerkzeuge stehen am Desktop auf einer Linie. Kästchen stehen vor ihrem Text, nur Schalter dahinter; mit Hinweis darunter sitzt das Kästchen an der ersten Zeile. Knöpfe ohne Rahmen gleichen ihren unsichtbaren Innenabstand mit negativem Außenabstand aus, damit ihr Text bündig zum Inhalt darüber beginnt.

**Stammdaten einmal (COMPANY-01)** Alles, was den Betrieb beschreibt, steht genau einmal unter Einstellungen → Stammdaten. Andere Einstellungsseiten zeigen es nicht noch einmal als Feld, sondern verlinken dorthin. Formulare in den Einstellungen nutzen `.company-form`: Gruppen mit Überschrift, Felder bündig zur Überschrift, ein Knopf am Ende.

**Drucklayout-Entwürfe (PORTAL-11)** In der Karte „Drucklayout“ steht der neueste Entwurf als Bild mit Stand und nächstem Schritt, frühere Versionen unter „Frühere Entwürfe“. Hinweis, Mail-Häkchen und Knopf erscheinen erst, wenn eine Datei gewählt ist.

**Online bestellen (PORTAL-09/10)** Der Versanddialog trägt unter dem Begleittext ein Häkchen mit einem erklärenden Satz (`mail-confirm-online`), nur bei Angebot, Auftragsbestätigung und Rechnung. Einstellungen → Kundenportal gliedert in Kontakt, Online-Buchung, Sofortiger Beginn und Widerruf; die gesonderte Vereinbarung ist eine eigene Gruppe mit Überschrift, Text und PDF.

**Anschriften bei Kontakten (CONTACT-ADDR-01)** Bei Firmen sucht der Name, bei allen Kontakten die Straße; der Name einer Privatperson wird nie an den Adressdienst gesendet. Tippen ändert nie ein anderes Feld. Ein gewählter Firmenvorschlag füllt nur eine leere Anschrift; steht schon eine da, bleibt sie, und eine Zeile unter dem Namen nennt den Vorschlag mit „Anschrift übernehmen“. Nach dem Ausfüllen führt „Nur den Namen übernehmen“ zurück. „Vorschläge ignorieren“ hält sie fern, bis das Feld verlassen ist; Escape schließt sie einmalig. Eine getippte Hausnummer bleibt erhalten, wenn der Dienst nur die Straße kennt.

**Ändern an Ort und Stelle (EDIT-PLACE-01, ergänzt DESIGN-85 und DESIGN-98)** Paket und Eventart öffnen wie der Status eine kurze Auswahl und speichern sofort. Der Termin öffnet seine Felder im Überblick und speichert mit „Übernehmen“; ein Tag genügt, „Genauen Zeitraum angeben“ blendet Beginn und Ende ein, vorbelegt mit 18 bis 23 Uhr. Ein verschobener Beginn nimmt das Ende mit. Die Ort-Karte hat ein einziges Feld: gespeicherte Orte zuerst, dann Adressvorschläge, zuletzt der Text als neuer Ort ohne Anschrift, die „Anschrift ergänzen“ nachträgt. Ein gewählter Ort gilt vor einer individuellen Anschrift, die nur noch im großen Formular steht. Bestätigt der Server nicht, öffnet sich das große Formular mit dem Fokus auf dem Ausweg. Eine leere Adresssuche nennt immer den Grund.

**Ruhige Eventzeile (EVENT-ROW-01, ersetzt die Zeilen aus DESIGN-22 und DESIGN-24)** Links Tag und Wochentag, der Monat steht in der Überschrift. Schmal folgen Name, Uhrzeit mit Kunde, Ort, dann Status mit Eventart; ab 42 rem Linkbreite stehen Status mit Eventart sowie Kunde mit Ressourcen in eigenen Spalten. Volle Stunden stehen ohne Minuten. Fehlendes bleibt weg, statt „offen“ zu heißen. Ein oranger Hinweis mit Warnzeichen erscheint nur, wenn etwas zu tun ist: bei gebuchten Events höchstens 14 Tage vorher für fehlende Ressource, Uhrzeit oder Ort; bei jedem kommenden Event für doppelt belegte oder nicht einsatzbereite Ressourcen, abgelaufene Vormerkungen und überfällige Aufgaben. Die Herkunft „Website“ steht nur in der Akte.

**Einstellungen auf schmalen Bildschirmen (SET-LIST-01)** Unter 1100 px gibt es keine Bereichsspalte. Das Menü öffnet deshalb `#settings-overview`: vier Gruppen (Allgemein, Integrationen, Dokumente, Daten) mit einer Zeile je Bereich, mindestens 56 px hoch, Name und darunter ein kurzer Satz zum Inhalt. Auf jeder Seite steht oben links „Alle Einstellungen“, rechts das Suchsymbol. Ab 1100 px führt die Adresse der Liste zu den Stammdaten.

**Telegram-Testnachricht (TG-TEST-01)** Sobald der Bot eingerichtet ist, steht unter dem Status „Testnachricht senden“. Eine Ablehnung nennt das Feld, das zu ändern ist, nicht den Fehlertext von Telegram.

**Rückgängig (UNDO-01)** Wer etwas löscht, archiviert oder umstellt, liest das Ergebnis unten in der Snackbar. „Rückgängig“ steht nur daneben, wenn der Server den Schritt vollständig zurücknimmt: Mail abhaken, zuordnen oder in den Papierkorb legen, Angebot zurückziehen, Produkt archivieren, Ablauf umstellen, Status zwischen Anfrage und Option wechseln. Ein gelöschtes Event bietet „Wiederherstellen“, weil freigegebene Ressourcen frei bleiben. Buchen und Absagen bewegen Reservierungen und fragen deshalb vorher. Endgültiges Löschen fragt ebenfalls vorher und verspricht nichts. In den Einstellungen und bei den Erinnerungen bleiben Fehler stehen, bis die nächste Aktion beginnt.

**Installierte App (APP-INSTALL-01)** `manifest.json` und eigene Symbole machen die Oberfläche installierbar. Es gibt bewusst keinen Service Worker: Die App braucht eine Verbindung und zeigt nie einen alten Stand aus einem Zwischenspeicher. Auf Apple-Geräten öffnet die installierte App Dateien der eigenen API in einer Ansicht mit „Schließen“ und „Teilen oder sichern“, weil ein PDF sonst die ganze App ersetzt. Seiten zeichnet `pdfjs-dist`, erst beim Öffnen geladen. Kommt die App nach mindestens fünf Minuten wieder in den Vordergrund, prüft sie auf eine neue Version und bietet „Neu laden“ an.

**Telefonnummern antippen (PHONE-TAP-01)** Jede Nummer bleibt ein `tel:`-Link. Unter „Funktionen“ wählt jedes Gerät für sich „Anrufen“ (Vorgabe) oder „Nummer kopieren“. Beim Kopieren bestätigt eine Meldung die Nummer; verweigert der Browser die Zwischenablage, nennt die Meldung die Nummer zum Abschreiben. Die Knöpfe heißen dann „Nummer kopieren“, im Kopf der Eventakte kurz „Nummer“.

**Orte öffnen (MAP-LINK-01)** Ein Ort öffnet die Karten-App des Geräts: Apple-Geräte über `maps.apple.com`, Android über `geo:` mit der Auswahl des Systems, andere Rechner die Webkarte. Am Handy entsteht dabei kein leerer Tab.

**Entwurf per Tastatur (DESIGN-20)** In den Formularfeldern speichert Strg+S oder ⌘S gültige Änderungen. Die Speichertasten geben den Kurzbefehl als Titel und über aria-keyshortcuts an. Eine kurze Bestätigung erscheint auch mitten in langen Entwürfen. Wenn die Eingabe während des Speicherns den Fokus verliert, erhält sie ihn ohne Scrollen zurück, sofern der Nutzer kein anderes Element gewählt hat.

**Einstellungsnavigation (DESIGN-21)** Ab 1100 px bleibt die Bereichsliste neben langen Formularen stehen und kann separat gescrollt werden. Der aktive Link bleibt auch nach einer Größenänderung sichtbar. Beim Wechsel erscheint die Überschrift des Arbeitsbereichs. Schmalere Fenster verwenden weiterhin die native Bereichsauswahl.

**Breite Eventkarten (DESIGN-22)** Ab 42 rem verfügbarer Linkbreite stehen Zeit, Kontakt und zugewiesene Ressourcen in einer eigenen Spalte rechts von Status, Titel und Ort. Die ganze Zusammenfassung bleibt ein Link. In schmalen Karten bleibt die bisherige Lesereihenfolge erhalten.

**Preisbasis im Entwurf (DESIGN-23)** Die Leiste „Positionen“ nutzt im Dunkelmodus denselben dunklen Hintergrund wie die Auswahl der Preisbasis. Auf breiten Bildschirmen sind Überschrift und Auswahl vertikal zentriert. Die beiden Beschriftungen bleiben mindestens 44 px hoch.

**Monatsagenda (DESIGN-24, ersetzt die Anordnung aus DESIGN-02 und DESIGN-22)** Ein Monat bildet eine durchgehende Liste mit Trennlinien. Datum und echte Uhrzeit stehen links zusammen. Tagesbuchungen behalten den ausgeschriebenen Hinweis. Die mittlere Spalte enthält Status, Anlass und Ort, rechts folgen auf breiten Zeilen Kontakt und Belegung. Das Aktionsmenü bleibt außerhalb des Links. Die Agenda umfasst nur die Übersicht, die offene Akte hat ihren eigenen Rahmen.

**Mobile Ansichten (DESIGN-25)** Unter 1024 px stehen „Anfragen“ und „Ab heute“ direkt neben „Filter“. Jeder Schalter ändert nur die eigene Filterdimension, „Ab heute“ ersetzt auch die Auswahl ohne Datum. Der Pfeil setzt alle Filter zurück. Die Seite verwendet weiterhin die URL für angewandte Kriterien. Der Filterdialog bearbeitet seinen eigenen Entwurf.

**Buchungsbereich (DESIGN-26)** Ab 76 rem stehen Status und Speichern zusammen über den Stammdaten. Beginn und Ende sowie die übrigen kurzen Felder stehen paarweise nebeneinander. Kontakt, Ort, Notizen und Logbuch teilen sich die rechte Spalte. Unter 76 rem bleibt die bestehende Reihenfolge erhalten.

**Mobile Buchungsleiste (DESIGN-27)** Unter 64 rem liegen Statuswahl, Speichern und der Stift gemeinsam vor dem Termin. Die Überschriften bleiben für assistive Technik verfügbar. Website-Anfragen und Hinweise zur Ressourcenkorrektur erhalten die volle Breite.

**Originalanfragen im Postfach (DESIGN-28)** Ab 901 px bleibt die Liste beim Öffnen einer Anfrage stehen. Der Lesebereich rechts folgt der Auswahl. Schmalere Fenster zeigen das Original unter dem gewählten Eintrag. Der direkte Eventlink funktioniert unabhängig von der Auswahl. Beim Seitenwechsel werden nicht mehr enthaltene Anfragen geschlossen.

**Nachrichtenwechsel (DESIGN-29)** Die Pfeile und die Positionsangabe beziehen sich auf die sichtbaren Nachrichten der aktuellen Seite. Eingeklappte Gruppen zählen einmal. Die Pfeile verwenden dieselbe Reihenfolge wie J und K. In der Entwurfsansicht und bei einer einzelnen Nachricht entfallen sie. Zurück führt zur zuletzt geöffneten Zeile.

**Lesereihenfolge im Postfach (DESIGN-30)** Nach der Navigation folgen Betreff, Absender oder Empfänger, Datum und ein bestehender Eventbezug. Text und Anhänge stehen vor der Bearbeitung. Unter der Nachricht folgen unter anderem Antworten, Erledigt, Zuordnen und die Neuanlage.

**Aktive Filter (DESIGN-31)** Die Agenda zeigt Suchtext, Datum, Status und Eventart als einzeln entfernbare Kriterien. Ein Zeitraum ist ein Kriterium, ebenso eine Gruppe gewählter Status. Mobil vertreten aktive Schnellschalter die entsprechenden Kriterien. Nach dem Entfernen bleibt die Tastatur beim nächsten Filter oder kehrt zur Filtersteuerung zurück.

**Mailentwurf im Postfach (DESIGN-32)** – Beim Schreiben, Antworten und Bearbeiten weichen Mailordner und Liste einer gemeinsamen Schreibfläche. Empfänger und Betreff stehen über dem Text. „Versand planen“ führt direkt zum Datum. Ohne Termin bleibt der geplante Versand gesperrt. „Planung entfernen“ behält den Text und legt den Fokus zurück auf die Planung.

**Dokumentpositionen (DESIGN-33)** – Die Beschreibung erhält die volle Kartenbreite. Wo sechs Spalten Platz haben, liegen Betrag, Steuer und Rabatt auf einer Linie. Auf schmalen Flächen bleibt die Preisgruppe aufklappbar. Beschreibung und Hinweis wachsen in unterstützten Browsern bis 12 rem mit, längere Texte bleiben scrollbar.

**Kontaktverzeichnis (DESIGN-34)** – Festnetz und Mobilnummer sind direkt aus der Liste erreichbar. Gleiche Wahlziele erscheinen nur einmal. Die Trefferzahl und der CSV-Export teilen sich eine Zeile. Nach dem Zurücksetzen der Suche steht der Fokus wieder im Suchfeld. Ungesicherte Änderungen sind geschützt.

**Einstellungen finden (DESIGN-35)** – Die Lupe neben der Bereichsauswahl öffnet eine lokale Suche über alle 17 Ziele. „Logo“ findet das Dokument-Layout, „SMTP“ und „Signatur“ die E-Mail-Einstellungen. Eingabe öffnet einen eindeutigen Treffer. Escape schließt die Suche und stellt den Tastaturfokus wieder her.

**Event- und Dokumentmail (DESIGN-36)** – Die Nachricht folgt in Lese- und Tastaturreihenfolge direkt auf den Betreff. Vorlagen und Anhänge schließen sich an. Die Schreibfläche ist auch im 320 Pixel breiten Dialog sichtbar, mit 14 rem Mindesthöhe auf dem Handy und 18 rem auf größeren Bildschirmen.

**Mobile Kontaktakte (DESIGN-10)** zeigt bis 40 rem die lesbaren Daten mit mindestens 44 px hohen Telefon- und Mail-Links. Die Suche und der Export stehen in der über „Kontakte“ erreichbaren Liste. Der Stift öffnet den Dialog. „Kontaktdaten bearbeiten“ öffnet die Direktbearbeitung in der Akte. Solange Änderungen offen sind oder eine Prüfung erfordern, bleibt sie sichtbar. Am Schreibtisch stehen die Felder direkt bereit.

**Website-Anfragen (DESIGN-09)** zeigen im Postfach die ersten beiden Formularwerte auf höchstens zwei Zeilen sowie die Eingangszeit. „Zum Event“ ist unabhängig von der aufklappbaren Originalanfrage und bleibt beim Öffnen an derselben Stelle. Bei fehlender Verknüpfung nutzt die Vorschau die volle Breite.

**Mobile Mailordner (DESIGN-08)** stehen bis 540 px als native Auswahl rechts neben „Neue Mail“. Zahlen in Klammern zeigen offene Einträge im jeweiligen Ordner an. Die Auswahl nutzt denselben Ordnerwechsel mit Entwurfsschutz wie die Seitenleiste. Kontofehler bleiben direkt darunter sichtbar. Der Lesebereich folgt ohne zusätzliche Navigationszeilen.

**Mobile Kopfzeile (DESIGN-07)** hält die vier Funktionen in einer Zeile. Auf kleinen Geräten verringert sich der Abstand, jedes Symbol behält mindestens 44 × 44 px. Lange Überschriften wie „Einstellungen“ dürfen sich auf zwei Zeilen verteilen. Nur die geöffnete Suche beansprucht eine eigene Zeile.

**Aufgaben (DESIGN-06)** zeigen bis 40 rem im Hauptbereich zuerst die Suche, den Filterknopf und „Aufgabe hinzufügen“. Die Zahl am Filterknopf zählt alle Abweichungen von der Standardauswahl einschließlich Sortierung. Die sichtbare Suchanfrage zählt dabei nicht mit. Oberhalb von 40 rem sind die fünf Auswahlfelder direkt erreichbar. Der Aufgabenbereich im Event behält seine eigenen Steuerelemente.

**Dokumentübersicht (DESIGN-05)** richtet sich nach dem Platz neben den Filtern und der Navigation. Ab 59 rem bleiben alle Spalten sichtbar und Geldbeträge stehen rechtsbündig. Darunter ordnet sich dieselbe Tabellenzeile um. Unter 37 rem steht der Dokumentname neben dem Aktionsmenü, darunter folgen Datum und Betrag, Kunde, Event sowie Status, Frist und Zahlung. Die Spaltenüberschriften bleiben für Screenreader erhalten. Nummern und Währungsangaben werden zusammen gelesen.

**Globale Suche (DESIGN-03)** ist in der Werkzeugleiste aller Arbeitsbereiche erreichbar. Ab 901 px trägt die Lupe den Text „Suche“ und den Tastaturhinweis ⌘ K beziehungsweise Strg K. Bis 900 px bleibt der Knopf 44 × 44 px groß. Das Kürzel öffnet oder fokussiert das Suchfeld, sofern gerade kein Text bearbeitet wird und kein Dialog oder Popover offen ist. Escape schließt das Feld und setzt den Fokus zurück auf den Auslöser. Erst das Absenden wechselt die Ansicht.

Die Anmeldung ist eine eigene, maximal `30rem` breite Karte mit dem einzigen H1 „Anmelden bei AuftragsKompass“; der Anwendungsrahmen wird dafür maximal `65rem` breit und erhält `1.5rem` Innenabstand. Der sichtbare Arbeitsbereich folgt dem URL-Hash. Die globale Suche zeigt Events und Kontakte gemeinsam; Einstellungen haben eigene Unterbereiche.

Eventlisten gruppieren Einträge nach Monat und Jahr oder unter „Ohne Datum“. Die Monatsüberschrift und die Anzahl stehen auf einer Grundlinie mit 0,5 rem Abstand. Auf der Eventseite ist die Monatsüberschrift eine h2, in der Suche eine h3.

Die geöffneten Event-Details bilden einen eigenen Arbeitskontext: Listensteuerung, Monatsüberschriften und andere Eventzeilen werden ausgeblendet. Der Ereigniskopf (`.event-record-head`) steht als erster Block der Akte: eine Zeile mit Datum (`0.95rem`, Gewicht 650) und Zeitfenster (`0.9rem`) in `muted` und `tabular-nums`, darunter der h2-Titel (`1.35rem`, `overflow-wrap: anywhere`), darunter Statusmarke mit geschriebenem Statusnamen, Eventart (Großbuchstaben, `0.75rem`) und wirksamer Ort; ein unterer `border` trennt ihn von den Bereichen. Der Detailbereich verwendet eine Definitionsliste mit `minmax(7rem, 0.35fr) minmax(0, 1fr)`, Abstand `0.75rem 1rem` und `1.5rem` Blockrand; seine Abschnitte tragen h4-Überschriften (`0.9rem`, Gewicht 650). Ab **64rem** steht der Kontakt-/Ort-Kontext als rechte Spalte (`minmax(0, 1.6fr) minmax(17rem, 0.9fr)`, linker `border`, `1.5rem` Innenabstand) neben der Hauptspalte, darunter hinter einem Disclosure. Bis einschließlich **600px** steht die Definitionsliste einspaltig mit `0.25rem` Abstand; Werte erhalten `0.75rem` unteren Außenabstand.

Seltene Eventaktionen liegen im zunächst geschlossenen nativen Bereich „Weitere Eventaktionen“ im Eventkopf. Das Entfernen bleibt in jedem Aktenbereich erreichbar, nutzt die bestehende Bestätigung und ist bei offenen oder unklaren Änderungen gesperrt. Der Bereich verwendet die ruhige Aktionsfarbe und die gemeinsame Tastaturfokussierung; er fügt keine Animation hinzu. Davor steht „Event duplizieren“ (QW1, gleiche Kopierlogik wie die Listenzeile, bei offenen Änderungen gesperrt); beide Knöpfe stehen als umbrechende Zeile unter der Zusammenfassung. Kontakte in „Kontakt und Ort“ führen mit „Details anzeigen“ in ihre Kontaktakte.

Bis 600 px liegt die Aktennavigation am unteren Bildschirmrand. Die fünf beschrifteten Symbole führen zu Details, Ressourcen, Dateien, E-Mails und Aufgaben. Ressourcen und Aufgaben bekommen mehr Platz für ihre längeren Namen. Die aktive Auswahl hat eine getönte Fläche, kräftigere Schrift und einen stärkeren Symbolstrich. Oberhalb der Gestenfläche bleiben 5 px zusätzlich frei. Beim Wechsel per Tab oder Umschalt+Tab reserviert die Seite 5 rem oben und 6 rem plus Gestenbereich unten für den Fokus.

## Elevation & Depth

Karten erhalten einen kurzen Kontaktschatten und einen weichen zweiten Schatten. Seitenflächen verwenden `shadow-aside`, modale Dialoge `shadow-dialog` und `scrim`.

## Shapes

Gemeinsame Eingabefelder und Knöpfe verwenden 9 px Radius, Karten 10 px. Bis 600 px verwenden die gemeinsamen Textfelder 1 rem Schriftgröße. Reguläre Aktionen und die Labels von Checkboxen haben mindestens 44 px Höhe.

## Components

- **Stammdatenkataloge (BKP-MASTER-01):** Eventarten, Paketwerte und
  Absagegründe zeigen zunächst ihre vorhandenen Einträge. Ein nativer
  Aufklappbereich öffnet den Editor; Bearbeiten öffnet und fokussiert ihn.
  Einklappen erhält den Entwurf und kennzeichnet ungespeicherte Eingaben.
  Ein Wechsel zu einem anderen Eintrag fragt vor dem Verwerfen nach. Listen
  und Bedienelemente behalten die 44px-Ziele und umbrechen bei wenig Platz.
  Ist Speichern bestätigt, aber der Listenabruf fehlgeschlagen, bleibt die
  Bearbeitung bis zur erfolgreichen Aktualisierung gesperrt und die Meldung
  unterscheidet den bestätigten Schreibvorgang vom fehlenden Abgleich.

- **Produktliste (BKP010.4):** Produktname und Preis-/Steuer-/Zustandsangaben
  stehen in einer ruhigen Zeile untereinander; Bearbeiten und weitere Aktionen
  bleiben daneben und können mobil umbrechen. Aufgeklappte Aktionen stehen
  darunter. Die Anlageaktion trägt ihre Beschriftung „Produkt anlegen“ als
  gefüllter Primärknopf in der Werkzeugleiste, weil der Leerzustand auf sie
  verweist (DESIGN-92, UX-Review Nr. 44); ein manuelles Listen-Aktualisieren
  erscheint nur im Fehlerzustand, das Speichern lädt die Liste selbst neu.
  Die bestehenden Fokus-, Archiv- und Speicherregeln bleiben erhalten.

- **Ressourcenliste (BKP009.3):** Jede vorhandene Ressource erscheint als
  ruhige Zeile mit hervorgehobenem Namen, darunter Bestand, Kategorie und
  Status; die Bearbeiten-Aktion ist am Zeilenende ausgerichtet und bleibt
  mindestens 44px hoch. Auf schmalen Flächen dürfen Name und Aktion umbrechen.
  Die Anlageaktion heißt „Ressource anlegen“ und ist als beschrifteter
  gefüllter Primärknopf ausgeführt, weil der Leerzustand auf sie verweist
  (DESIGN-92, UX-Review Nr. 44); ein manuelles Listen-Aktualisieren erscheint
  nur im Fehlerzustand. Suche, Filter und die getrennte Sperrverwaltung
  bleiben unverändert.

- **Kontaktliste (BKP011.2):** Die Listenansicht verwendet ruhige Flächen
  `field-surface` ohne Aufzählungspunkte. Der vollständige Kontaktname steht
  hervorgehoben in einer eigenen Zeile; Ansprechpartner, Archivstatus und
  Kontaktwege folgen darunter und dürfen umbrechen. Kontaktname und
  Kontaktlinks bleiben mindestens 44px hoch. Die geöffnete Kontaktakte bleibt
  davon getrennt und behält ihre bisherigen Fokus- und Speicherregeln.

- **Event-Details (BKP013.1, zusammenhängende Eventakte):** stabiler Ereigniskopf „Event: Name“ (`1.35rem`, `scroll-margin-top: 5rem`, `tabIndex=-1`, Fokus beim Öffnen) mit Datum, Zeitfenster beziehungsweise „Tagesbuchung, ohne Uhrzeit“, Statusmarke samt geschriebenem Statusnamen, Eventart und wirksamem Ort; ein fehlender Kontakt oder Ort ist ein normaler Zustand („Kontakt noch offen.“, „Ort offen“), keine Fehlerfläche. Fünf Bereiche in einer beschrifteten Navigation aus gewöhnlichen Knöpfen: Details, Ressourcen, Dateien, Notizen, Logbuch — `aria-current="location"` kennzeichnet den Bereich; es gibt kein ARIA-Tabmuster und keinen Mail-Bereich, solange kein Mailmodul existiert. Details gruppiert Termin, Allgemein (Eventart, Paket, Anfragequelle, Beschreibung), die Statusänderung und die Stammdaten-Aktion; Kontakt und Ort stehen ab **64rem** als eigene Spalte daneben, darunter hinter einem nativen `<details>` mit `44px` hoher Summary „Kontakt und Ort“ (ohne `matchMedia` bleibt der Kontext sichtbar). Ressourcen bleibt die bestehende Zuweisungsfläche mit einer atomaren Speicherung. Dateien enthält die Dokumentliste, nach tatsächlicher Art in getrennten Karten („Angebote“ mit der vorhandenen Anlage, weitere Arten wie „Rechnungen“ nur mit echten Zeilen, unbekannte Arten unter „Weitere Dateien“). Unterbereiche verwenden h3, ihre Unterblöcke h4 (`0.9rem`, Gewicht 650). Inaktive Bereiche bleiben mit `hidden` eingehängt, damit Status- und Ressourcenentwürfe beim Bereichswechsel und bei Hintergrundaktualisierungen erhalten bleiben; beim Wechsel erhält der gewählte Bereich selbst den Tastaturfokus (`tabIndex=-1`, sichtbarer Fokusring). Der ausgewählte Bereich und die geladenen Daten bleiben bei Versionsaktualisierungen erhalten (`revision`, stabile Eventidentität). Schließen führt zur auslösenden Eventzeile zurück; Bearbeiten öffnet das zentrale Eventformular und fokussiert das Namensfeld. Inaktive Knöpfe sind transparent mit `muted`-Schrift; aktive und überfahrene Knöpfe nutzen `selected-surface` und `selected-ink`.
- **Eventfilter und Editor:** native `<details>`/`<summary>` mit oberen und unteren `border`-Trennern und `1rem` Außenabstand. Summary ist mindestens `48px` hoch, mit Akzentschrift, Gewicht 600 und `0.75rem 0.25rem` Innenabstand. Filter sind bei vorhandenen Eventfiltern in der URL anfänglich geöffnet und tragen „Filter · aktiv“. Der Editor beginnt geschlossen. Bearbeiten oder Duplizieren öffnet ihn, scrollt zum Formular und fokussiert den Namen. Erfolgreiches Speichern oder ausdrückliches Abbrechen schließt ihn und fokussiert die Summary. Bloßes Einklappen erhält den Formularentwurf; Fehler lassen die Eingaben bestehen. Der Abbrechen-Knopf erscheint bei einem geladenen Bearbeitungs- oder Duplikatentwurf.
- **Eventzeilen (DESIGN-02)** zeigen die Tageszahl über Wochentag und Monat. Die Datumsspalte misst 6 rem, bis 600 px noch 3,75 rem. Die Mitte gehört dem Namen, Ort und den Auftragsdetails. Die rechte Spalte hält das 44 × 44 px große Aktionsmenü erreichbar. Die Statusbezeichnung ergänzt den farbigen Balken. Liste und Kalender sind als zusammengehörige Links gestaltet. Auf kleinen Bildschirmen steht die Aktion zum Anlegen neben dem Ansichtswechsel, solange die Schriftgröße genug Platz lässt.
- **Aktionen (H036):** jede Fläche hat genau eine gefüllte `.primary-action`; `.secondary-action` bleibt transparent mit Rand und Gewicht 600, `.tertiary-action` ist randlos mit Gewicht 500 und Unterstreichung erst bei Hover; die Bereichsnavigation der Detailansicht ist `.nav-action`, ihr aktiver Eintrag zusätzlich fett mit Rand. Icon-Aktionen bleiben 44-px-Ziele und markieren mit `.tier-primary-icon` das einzige anlegende Icon eines Bereichs, mit `.tier-quiet-icon` Filter, Suche, Navigation und Zeilenaktionen. Keine Stufe unterscheidet sich nur in der Farbe: Füllung, Rand und Schriftgewicht tragen den Unterschied; deaktivierte Aktionen erhalten eine neutrale Füllung (`disabled-surface`), die lesbare Schrift `disabled-ink` (mindestens 4,5:1), Deckkraft 1 **und** einen gestrichelten Rand mit `not-allowed`. Die frühere Deckkraft 0.65/0.6 gilt nur noch für generische Eingaben und für Knöpfe ohne Stufe. Die Abmeldung im Navigationsfuß ist transparent mit `sidebar-ink`-Schrift und `menu-close-border`-Rand; beim Überfahren verwendet sie `sidebar-hover`. Allgemeiner Fokus: `3px solid var(--focus)`, Abstand `3px`.
- **Darstellungsumschalter:** „Dunkelmodus“ ist vor der Anmeldung in der Anmeldekarte und nach der Anmeldung in der Werkzeugleiste verfügbar, mit dekorativem Mond-SVG und `aria-pressed` für den Dunkelzustand. Gespeichert wird ausschließlich `light` oder `dark` unter `localStorage["ak-theme"]`; ungültige oder nicht lesbare Werte fallen auf die Systempräferenz zurück. Ohne explizite Wahl werden Systemänderungen übernommen. Ein Klick setzt eine explizite Wahl; Änderungen anderer Tabs sowie gelöschte Präferenzen werden über das `storage`-Ereignis übernommen. Bei gesperrtem Speicher funktioniert die Wahl für die laufende Sitzung. Das aktuelle Schema wird per Layout-Effekt als `data-theme` am Dokumentwurzelelement gesetzt; Farben wechseln ohne Übergangsanimation. Der Umschalter bietet keine eigene Funktion zum Zurücksetzen auf die Systempräferenz.
- **Angebotsentwurf (BKP016.1):** „Bearbeiten“ öffnet genau einen Inline-Editor innerhalb der Dokumentzeile in Event → Dateien. Beim ersten erfolgreichen Laden erhält Betreff den Fokus und wird mit `scroll-margin-top: 6rem` unter die Werkzeugleiste gescrollt; Speichern stiehlt keinen Fokus, Schließen führt zur auslösenden Zeilenaktion zurück. Betreff, Einleitung, Schlusstext und Gültigkeit nutzen die vorhandenen Feldstile und ein responsives Raster mit mindestens `18rem` Feldbreite, bei schmalem Platz eine Spalte. Überschrift `1rem`, Positionsüberschrift `0.95rem`; nur neutrale `border`-Trenner, keine neue Kartenfarbe. Positionen und exakter Bruttobetrag bleiben lesend sichtbar. Bearbeiten und Finalisieren sind sekundär, „Änderungen speichern“ ist die einzige primäre Editoraktion; die gespeicherte Vorschau öffnet als beschrifteter Downloadlink in einem neuen Tab. Ungespeicherte oder alte noch nicht ausdrücklich übernommene Inhalte sperren Vorschau/Finalisierung. Konflikt- und unklare Speicherantworten bewahren Eingaben und bieten Neuabruf; die ausdrückliche Verwerfrückfrage schützt Änderungen. Lade-, Fehler- und Altentwurfszustände sind Text im selben Arbeitsbereich, keine neuen Overlays.
- **Angebotspositionen (BKP016.3, geändert EDITOR-LAYOUT-01):** Bestehende Positionen und neue freie Positionen stehen im Inline-Editor als beschriftete Feldgruppen, ohne zusätzliche Kartenebene. Jede Gruppe hat eine nummerierte Legend und Beschreibung, Menge, Einheit, Einzelpreis in Euro, Steuer und EIN Rabattfeld („Rabattart“ Prozent/Euro, siehe „Positionsfelder“). Die Preisbasis steht seit EDITOR-VISUAL-01 als kompakter Brutto/Netto-Schalter in der Positionskopfzeile und nicht mehr als Select neben dem Preis (siehe „Positionsaktionen“). Das Preisfeld nennt die gespeicherte Grundlage („Einzelpreis (Brutto) in Euro“ beziehungsweise „(Netto)“); ein Grundlagenwechsel benennt nur das Feld, der Betrag bleibt unverändert und die Rechnung übernimmt der Kern. Das Raster folgt der Breite der Positionsliste gemäß DOC-PRODUCT-01.1/EDITOR-LAYOUT-01. Der Editor gliedert sich in benannte Fieldsets (Kopfdaten und Einleitung, Positionen, Gesamtrabatt, Summen und Hinweise) mit neutralen Trennlinien; Labels bleiben vollständig sichtbar und Felder brichten bei Platzmangel um statt zu quetschen. Die Feldgruppen nutzen `0.65rem` Rasterabstand und `0.45rem 0.5rem 0.65rem` Innenabstand. Native deaktivierte Fieldsets sperren alle Felder während Laden/Speichern. Neue freie Positionen erhalten den Fokus in Beschreibung, Entfernen fokussiert die benachbarte Gruppe; stabile lokale Schlüssel erhalten den Fokus beim Speichern. Euro-/Prozentwerte verwenden dieselben exakten Dezimalhelfer wie Vorlagen. Die Summe heißt „Gespeicherter Gesamtbetrag“ und wird nur aus bestätigten Serverantworten übernommen; mit gespeichertem Gesamtrabatt folgen „Gesamtrabatt (netto)“ und als Abschluss „Zu zahlender Betrag“ (DOC-DISCOUNT-NET-01); nebenstehender Text erklärt die Neuberechnung beim Speichern. Unsichere Speicherzustände sperren Vorschau und Finalisierung auch nach Zurücksetzen lokaler Eingaben bis zum ausdrücklichen Neuabruf. Keine Produktwahl an bestehenden Positionen oder dekorative Bewegung.
- **Blankoangebot (BKP017.1):** Die vorhandene Vorlagenauswahl erhält „Ohne Vorlage“, ohne zusätzlichen Anlageassistenten. Nach bestätigter Blankoanlage öffnet derselbe Inline-Editor; ein neutraler Leerhinweis führt zu freier Position oder Katalogwahl. Ein leerer Bestand allein löst keine Verwerfrückfrage aus, Vorschau/Finalisierung bleiben bis zu gültigen Positionen gesperrt. Eine unklare Anlageantwort zeigt eine Bestandsprüfung statt einer blinden Wiederholungsaufforderung. Bestehende Vorlagenanlage, Feldraster, Farben, Fokus- und Touchregeln bleiben erhalten.
- **Produktwahl im Angebotseditor (BKP016.4, geändert EDITOR-PICKER-01):** „Produkt hinzufügen“ öffnet ein Modal „Produkt auswählen“ (role=dialog, aria-modal) mit Suchleiste (filtert Name/Beschreibung clientseitig), Mehrfachauswahl über zugängliche Checkboxen (Zeilen min. 44 px, Name, Preis mit Basis und Steuer, Beschreibung klein) und zwei Aktionen: „Hinzufügen“ unten mittig (primär; fübt alle gewählten Produkte in EINEM Schub als Positionen in Katalogreihenfolge an, deaktiviert bei leerer Auswahl, danach Fokus auf die erste neue Beschreibung) und „Schließen“ (X oben rechts). Escape und Klick auf den Backdrop schließen OHNE Anlage und verwerfen die Auswahl; der Fokus kehrt zum Auslöser zurück. Der frühere Einzelweg (Select + „Als Position hinzufügen“) ist im Dokumenteditor ersetzt; im Vorlageneditor bleibt das Positions-Select „Produkt“ als bestehender Einzelweg je Position erhalten, das Sammel-Modal ist zusätzlich über „Produkt hinzufügen“ erreichbar. Lade-/Leerzustand und wiederholbarer Fehler erscheinen im Modal; sie verdrängen keine Speicher-/Konfliktmeldung. Hintergrund ist bei offenem Modal nur visuell blockiert (wie die vorhandenen Formulardialoge).
- **Produktübernahme in Dokumentvorlagen (BKP015.1, geändert DOC-PRODUCT-01.3):** Das vorhandene Produktfeld übernimmt den Katalogpreis mit seiner Preisbasis unverändert; es wird nicht mehr umgerechnet. Das sichtbare Preislabel nennt die übernommene Grundlage (Brutto beziehungsweise Netto), die Position trägt ein „Preisbasis“-Select. Die Übernahme kann rechnerisch nicht mehr scheitern; eine neue, kopierte oder andere Vorlage beginnt ohne alte Übernahmefehlermeldung. Vorhandene Feldraster, Farben und Touchziele bleiben erhalten; keine neue Einstellung oder Animation.
- **Vorlagenarchivierung (BKP015.2):** Fortschritt und bestätigter Erfolg verwenden Statusmeldungen, Ablehnungen und unklare Ausgänge eine Alertmeldung. Der ausdrückliche Bestandsabgleich ist eine tertiäre GET-Aktion. Bis zum Abgleich sind weitere Änderungen gesperrt, getippte Eingaben bleiben erhalten. Nach deaktiviertem Auslöser führt der Tastaturfokus zum Bestandsabgleich und danach zur wieder verfügbaren Zeilenaktion (nach bestätigter Archivierung „Bearbeiten“). Fehlt die Zeile, dient die Überschrift als Rückkehrziel. Bewusst anderweitig bewegter Fokus und inaktive Arbeitsbereiche werden nicht übersteuert. Keine neue Farbe, zusätzliche Karte oder Animation.
- **Vorlageneditor auf Aufruf (BKP015.4):** Zunächst Liste und eine primäre Anlegen-Aktion. Erst Anlegen/Bearbeiten/Duplizieren zeigt den vorhandenen Inline-Editor samt Platzhalterhilfe; dort ist Speichern die primäre Aktion, Abbrechen tertiär. Liste und ruhige Zeilenaktionen bleiben erreichbar. Fokus beginnt in Bezeichnung, Rückkehr zum Auslöser nur bei verfügbarem Ziel und ohne inzwischen anderweitig gesetzten Fokus. Rückfrage vor Verwerfen geänderter Texte oder Positionen; bestätigtes erneutes Öffnen derselben Vorlage setzt auch unkontrollierte Textfelder zurück. Bestehende Farben, Feldraster, Touchziele und native Rückfragemuster bleiben erhalten; keine neue Karte oder Bewegung.
- **Vorlagen speichern und abgleichen (BKP015.5b):** Eine bestätigte Speicherantwort schließt den Editor und hält die gespeicherte Zeile sichtbar, auch bei fehlgeschlagenem oder älterem Listenabruf. Die tertiäre Aktion „Vorlagen neu laden“ liest nur den Bestand. Ein unklarer Anlageauftrag erhält einen eigenen, ausdrücklich beschrifteten Wiederholungsknopf; nur derselbe eingefrorene Auftrag mit derselben Vorgangs-ID wird gesendet. Andere Änderungen bleiben bis zur Klärung gesperrt. Bei unklarer Änderung bleibt der Entwurf erhalten; ein Bestandsabgleich ändert seine Version nicht still. Fokus führt nur bei weiterhin lokalem Fokus zur Wiederherstellungsaktion und übersteuert keinen bewussten Wechsel. Status und Fehler erklären Erfolg, Unklarheit und nächsten Schritt getrennt. Bestehende Farben, Feldraster und Touchziele bleiben erhalten; keine zusätzlichen Karten, Dialoge oder Bewegung.
- **Gruppierte Vorlagenliste (BKP015.6):** Nur befüllte Dokumentarten erhalten einen benannten Bereich mit Überschrift und semantischer Liste; unbekannte Arten bleiben unter „Weitere Dokumentarten“ sichtbar. Ein leerer Gesamtbestand bekommt einen ruhigen Hinweis. Zeilen haben links die bestehende Zusammenfassung und rechts eine bündige, umbrechende Aktionsgruppe; bis38rem stehen die Aktionen darunter links. Listenpunkte entfallen, Trennlinien nutzen `border`, Abstände und Schrift folgen dem vorhandenen System. Keine neuen Filter, Menüs, Farben oder Bewegungen. Beim Wechsel der Dokumentart führt die Fokus-Rückkehr weiterhin zur Bearbeiten-Aktion der umgruppierten Zeile.
- **Seltene Vorlagenaktionen (BKP015.7):** Bearbeiten bleibt sichtbar; der ruhige benannte Schalter „Aktionen“ öffnet Duplizieren und Archivieren nur für eine Zeile. Native Buttons in einer benannten Gruppe, keine ARIA-Menürolle mit unvollständigem Tastaturmodell. Die Gruppe bleibt im normalen Layoutfluss und bricht mobil um; kein abgeschnittenes Overlay. Escape schließt und fokussiert den Schalter, ein Wechsel nach außen schließt ohne Fokusübernahme. Duplizieren/Archivieren verwenden den sichtbaren Schalter als Rückkehrziel. Archivierte Vorlagen behalten die deaktivierte Archivaktion. Bestehende Touchziele, Fokusrahmen und Aktionsstufen bleiben erhalten; keine neue Farbe, Animation oder Einstellung.
- **Fiktive Vorlagenvorschau (BKP015.8):** Im offenen Editor eine sekundäre Inhaltsvorschauaktion, Speichern bleibt primär. Der Hinweis grenzt Beispieldaten und neutrales Briefpapier von echten Geschäftsdaten ab. Fortschritt/Erfolg in genau einer Statusmeldung, Fehler als verständlicher Hinweis mit erhaltenen Eingaben. Erst eine geprüfte PDF-Antwort bietet den bewussten Download über den vorhandenen mindestens44px hohen `document-download`-Link. Nach Entwurfsänderungen verschwindet die veraltete Vorschau mit Hinweis zum erneuten Erstellen. Kein Popup, kein zusätzlicher Dialog, keine neue Farbe oder Bewegung; vorhandene responsive Formulargruppen und Fokusrahmen bleiben maßgeblich.
- **Freier Rechnungsentwurf (DOC-BLANK-INVOICE-02):** „Dokument anlegen“ öffnet die bekannte Dokumentauswahl. „Rechnung ohne Auftragsbestätigung“ zeigt den Eventkontakt und eine primäre Anlageaktion. Ein unklarer Auftrag lässt sich aus demselben Dialog mit seiner gespeicherten Vorgangs-ID samt Event und Kontakt wiederholen. Der Dialog zeigt die Sperre bei verändertem Hauptkontakt an. Eine beschädigte Vorgangs-ID kann erst nach Listenabgleich und ausdrücklichem Verwerfen mit Dublettenhinweis freigegeben werden. Der bestätigte Entwurf öffnet im bestehenden Rechnungseditor; Schließen gibt den Fokus an den Auslöser zurück. Feldraster, Dialoggröße, Farben und Tastaturverhalten folgen der vorhandenen Gestaltung.
- **Aufgaben (TASKS-01):** Hauptmenüpunkt „Aufgaben“ und Reiter „Aufgaben“ in der Eventakte nutzen dieselbe Liste. Filter (Suche, Status, Fällig, Herkunft, Eventart, Sortieren) stehen als beschriftete native Felder in einem umbrechenden Raster (`minmax(9.5rem, 1fr)`), im Event nur der Schalter „Erledigte und verworfene zeigen“. Nach Fälligkeit sortiert gruppiert die offene Liste in Überfällig, Heute, Nächste 7 Tage und Später; die Gruppenüberschrift ist h2 auf der Seite und h4 im Event (`0.95rem`), die Anzahl steht in `muted` daneben. Überfällig ist in Wort und `alert-ink` benannt, nie nur farbig. Zeilen sind Trennlinien-Zeilen ohne Karte: native Checkbox „Erledigt: Titel“, Titel (Gewicht 600), bei offenen Aufgaben selbst der Auslöser für Bearbeiten (Nr. 45), Beschreibung und Meta-Zeile (`0.875rem`, `muted`) mit Fälligkeit, Eventlink (ohne Event steht nichts) und den umrandeten Hinweisen „Erinnerung“ beziehungsweise „Ablauf: Name“ und „Datum fest“; rechts steht die Aufgabe-Aktion, danach das ⋯-Zeilenmenü „Weitere Aktionen: Titel“ mit Verwerfen beziehungsweise Wieder öffnen und bei gesourcer Aufgaben „Zur Quelle“ (innerhalb der Eventakte fokussiert die Quelle, in der Gesamtliste öffnet sie die Eventakte), unter `40rem` darunter. Anlegen und Bearbeiten öffnen ein Inline-Formular in derselben Fläche, Fokus auf den Titel und danach zurück zum Auslöser. Erledigen und Verwerfen melden sich in einer Statuszeile mit „Rückgängig“. Die mobile Leiste der Eventbereiche verteilt beliebig viele Bereiche auf eine Zeile (`grid-auto-flow: column`) und trennt lange Wörter mit `hyphens: auto`.
- **Aktionen (TASKS-03):** Die Aktion einer Aufgabe steht als erste ruhige Aktion rechts in der Zeile, ein echter Link im Kleid von `secondary-action` (Rand `quiet-action-border`, `0.4rem` Radius, 44px), mit Aufgabentitel im zugänglichen Namen („Mail schreiben: Titel“, „Rechnung erstellen: …“, „Status „Gebucht“ setzen: …“, „Anrufen: …“, „Link öffnen: … (neues Fenster)“). Ohne Telefonnummer steht gedämpft „Keine Telefonnummer“. Eine Checkliste ist eine schlichte Liste nativer Checkboxen im Zeilenkörper (44px Zeilen), der Stand „n von m abgehakt“ in der Meta-Zeile. Im Formular und im Ablauf-Schritt bilden „Aktion“ und ihre Felder eine eigene Rasterzeile (`minmax(12rem, 1fr)`), Checkliste und Adresse über die ganze Breite, darunter der Schalter „Erledigt, sobald …“ in Worten der Aktion. Die Ablaufliste nennt die Aktion gedämpft nach der Regel.
- **Regeln (TASKS-04):** Unter Aktion jedes Ablauf-Schritts ein natives `<details>` „Regeln“, dessen Zusammenfassung die Regeln als Satz nennt („Regeln: nur bei Gebucht · entfällt bei „Rechnung bezahlt“ · alle 7 Tage, höchstens 3-mal“, Gewicht 600, 44px). Darin „Nur bei Status (leer: immer)“ als umbrechende Reihe nativer Checkboxen ohne Rahmen, „Entfällt, sobald eintritt“ als Auswahl und der Schalter „Nach dem Erledigen wiederholen“, der „Abstand in Tagen“ und „Höchstens, insgesamt“ zeigt. Die Ablaufliste nennt dieselbe Regelzeile gedämpft. Aufgabenzeilen zeigen in der Meta-Zeile „Runde n von m“ und statt „Verworfen“ „Entfallen“.
- **Tägliche Zusammenfassung (TASKS-05):** Eigener Abschnitt unter den Abläufen (h2, gedämpfte Einleitung). Ein schlichtes einspaltiges Formular (`max-width: 36rem`) ohne Karte: Schalter „Zusammenfassung senden“, „Kanal“ und „Wochentage“ als umbrechende Reihen nativer Checkboxen ohne Rahmen (Wochentage sichtbar „Mo … So“, zugänglich ausgeschrieben), Zieladressen nur bei E-Mail, natives Zeitfeld, Schalter „Nur senden, wenn etwas fällig ist“ und `secondary-action` „Zusammenfassung speichern“. Fehlendes wird vor dem Speichern in einer `alert`-Zeile benannt.
- **Event-Status (STATUS-01, 10.12.2026):** In den Stammdaten ersetzt die Karte „Event-Status“ die feste Liste. Je Grundstatus eine h3 (`1rem`) mit gedämpftem Zweck („Ressourcen werden fest reserviert“), darunter die Status als `master-data-list`-Zeilen: Emoji, Name, gedämpft „· n Events“, Bearbeiten (sekundär) und Löschen (tertiär). Der letzte Status eines Grundstatus hat ein deaktiviertes Löschen mit `title` „nur umbenennen möglich“. Löschen öffnet in der Zeile eine Gruppe „„Name“ löschen“ mit der Wahl, welchen Status die Events bekommen (nur derselbe Grundstatus), „Endgültig löschen“ und „Abbrechen“. Der Editor ist das native `<details>` der Stammdaten (Name, Emoji optional, Grundstatus nur beim Anlegen, Sortierung). Eventakte und Eventliste zeigen den Status als „Emoji Name“; die Auswahl in der Eventakte listet alle Status.
- **Eigene Felder (FIELDS-01, 10.12.2026):** Karte „Eigene Felder“ in den Stammdaten unter „Event-Status“, gleiches Muster: Zeile mit Feldname, gedämpft „· Art[: Optionen] · n Events“, Bearbeiten und Löschen. Löschen öffnet in der Zeile die Wahl „verwerfen“ oder „übernehmen in „Feld““ (nur gleiche Art); ohne Werte steht dort „Kein Event hat hier einen Wert.“ Im Editor ist die Art nach dem Anlegen gesperrt, Optionen stehen eine pro Zeile. In der Eventakte folgt unter den Stammdaten der Bereich „Weitere Angaben“ (h4) als Raster `minmax(min(100%, 14rem), 1fr)`; mehrzeilige Felder laufen über die volle Breite, Ja/Nein ist ein Kontrollkästchen mit `44px` Zeilenhöhe. Zahlen nehmen ein Komma an (`inputMode="decimal"`). Gespeichert wird beim Verlassen eines Feldes, Auswahl und Ja/Nein sofort; das Ergebnis steht in einer Statuszeile, ein Fehler markiert das Feld mit `aria-invalid` und lässt die Eingabe stehen. Ohne Felder erscheint der Bereich nicht. Fotobox-Paket und Anfragequelle (FIELDS-02) stehen oben in derselben Liste mit gedämpftem „· eingebaut[ · ausgeblendet]“ und den Aktionen Umbenennen (Inline-Formular in der Zeile) und Ausblenden/Einblenden; ein ausgeblendetes Feld bleibt mit `hidden` im Formular, damit sein Wert erhalten bleibt.
- **Abläufe (TASKS-02):** Einstellungsseite „Abläufe“ als eigener Eintrag unter Stammdaten: h2, gedämpfte Einleitung (`max-width: 70ch`), Aktionen „Ablauf anlegen“ und nur ohne Abläufe „Mit Standardablauf beginnen“. Abläufe sind Trennlinien-Zeilen ohne Karte: Name als h3 (`1rem`), daneben der umrandete Zustand in Worten (Aktiv mit `accent`-Rand und Gewicht 600, Inaktiv, Archiviert), darunter Auslöser und Filter (`0.875rem`, `muted`), die Schritte als nummerierte Liste „Titel · Regel“ und ruhige Textaktionen (Bearbeiten, Duplizieren, Aktivieren/Deaktivieren, Archivieren; archiviert Duplizieren und Wiederherstellen). Archivierte stehen in einem nativen `<details>` „Archiviert (n)“. Der Editor nutzt die Aufgaben-Formfläche; der Schalter „Aktiv“ ist die bestehende `switch-row`. Schritte sind Gruppen mit Legende „Schritt n“ und nur einer oberen Trennlinie (keine verschachtelte Karte), Felder in `minmax(7rem, 1fr)`, die Beschreibung als Ausnahme `4.5rem` hoch, die Regel „Fällig: …“ als gedämpfter Satz, Nach oben/Nach unten/Entfernen als Textaktionen mit Schrittnamen im Namen; der Fokus folgt dem verschobenen Schritt. Im Event-Reiter steht „Ablauf“ mit „Ablauf anwenden“ neben „Aufgabe hinzufügen“, darunter „Angewendet: …“ gedämpft.
- **Formulare:** sichtbare Labels, Felder mit `surface`-Hintergrund und `field-border`-Rand; Textflächen und Mehrfachauswahl mindestens `7rem` hoch. Checkboxen/Radios verwenden die Akzentfarbe.
- **Weitere Eventkontakte (EDIT-02.3):** Die direkte Eventbearbeitung zeigt bestehende weitere Kontakte als Liste mit ruhiger Entfernen-Aktion und eine beschriftete Suche im selben Feldbereich. Auswahl und Entfernen setzen den Fokus zurück auf die Suche; gespeichert wird beim Verlassen der Gruppe. Escape verwirft nur den aktuellen Entwurf. Bereits zugeordnete und als Hauptkontakt gewählte Treffer entfallen aus der Auswahl; leere Suche, Suchfehler und die Grenze von 50 weiteren Kontakten werden verständlich benannt. Bestehende Feld-, Fokus- und Touchstile bleiben erhalten; keine neuen Farben oder Animationen.
- **Kontobereich:** Kontoidentität, Abmeldung und Anmeldestatus liegen im Navigationsfuß: auf dem Desktop in der Seitenleiste, mobil nur im geöffneten Dialog. Das einspaltige Kontogrid hat `0.6rem` Abstand. Sichtbare Rückmeldungen verwenden `sidebar-hover` und `sidebar-ink`, einschließlich fehlgeschlagener Abmeldung; ihre Statusrolle bleibt innerhalb des modalen Kontexts erreichbar. Im abgemeldeten Zustand steht die Statusmeldung ausschließlich direkt in der Anmeldung.
- **Datenexport:** Unter Einstellungen → Datenexport (`#settings-export`) stehen drei native Downloadlinks für Kontakte, alle Events und den Produktkatalog in einer semantischen Liste (`ul`/`li`). Links sind als `inline-flex` ausgerichtet, mindestens 44px hoch und mit Gewicht 600 gesetzt; bestehende Link- und Fokusfarben gelten. Erläuterungen verwenden `muted` und `margin: 0 0 0.75rem`; sämtliche Absätze im Exportbereich bleiben auf `70ch` begrenzt. Der Text erklärt den vollständigen Bestand unabhängig von Filtern, die enthaltenen archivierten beziehungsweise annullierten Einträge und die Abgrenzung zur vollständigen Datensicherung.
- **Kalender am Handy (CAL-MOBILE-02):** Unter 30rem stehen „Tag / Woche / Monat“ neben „Liste“ und „Kalender“, Datumsfeld und „Legende“ teilen sich eine Zeile; die Legende ist dort zugeklappt. Sie erklärt Eventmarken und Ressourcenfarben in getrennten Zeilen. Eventmarken und Eventkarten verwenden die Statusfarben der Eventliste, die Karten mit normaler Schrift auf leicht getöntem Grund. Diese Regel geht der festen dunklen Schrift für Eventartikel im nächsten Punkt vor.
- **Kalenderzustände:** Die Kalenderlegende ist eine mit „Kalenderlegende“ benannte Gruppe (`role="group"`) aus einer kompakten Zeile kleiner Farbfelder mit Text, nicht aus großen farbigen Blöcken. Pastellfarbene Eventartikel und Ressourcenzellen (`calendar-state`) behalten in beiden Darstellungen die feste dunkle Schrift `--calendar-ink` (`#111827`) und benennen ihren Zustand zusätzlich als Text. Links erben diese Farbe statt des allgemeinen Akzents; ihr Fokusrahmen verwendet ebenfalls `--calendar-ink`.
- **Mobiler Monatskalender (BKP008):** Das Raster bleibt ein echtes Mo–So-Raster; jede Zelle ist ein nativer Tagesknopf mit einzeiliger Tageszahl (`1`…`31`, nicht „Do., 01.10.“), mindestens `44px` hoch und über die volle Spaltenbreite klickbar (bei 320px rund `33 × 44px`, weil sieben Spalten nicht mehr zulassen). Der zugängliche Name des Knopfes nennt den vollen Tag, „heute“ und die Anzahl samt Statusnamen (`aria-label`), `aria-pressed` markiert die Auswahl, `aria-current="date"` den heutigen Tag. Heute trägt eine gestrichelte Kontur und das Wort „Heute“, die Auswahl eine durchgezogene Kontur mit `selected-surface` und Innenring — keine große grüne Fläche, keine Unterscheidung allein über Farbe. Bei mehreren Events zeigt eine kleine Zahl die Anzahl, gezeichnete Statusmarken (`0.55rem`) ordnen die Zustände (gefüllt = gebucht, Ring = Option/Anfrage, Quadrat = Vormerkung, Strich = Sperre, Kreuz = Konflikt). Unterhalb von `60rem` entfallen die Eventtitel in der Zelle; darunter steht die Tagesagenda mit vollständigem, umbrechendem Titel, Zeit beziehungsweise „Tagesbuchung, ohne Uhrzeit“, Status, Ort, Kontakt, Ressourcen und einem mindestens `44px` hohen Eventlink. Ein Tag ohne Events sagt „Keine Events an diesem Tag.“ ausdrücklich. Der Tageswechsel holt keine Daten neu; die Tabelle hat genau einen Tabulatorschritt, und die Pfeiltasten bewegen die Auswahl (rechts/links ±1 Tag, oben/unten ±7 Tage), ohne den Fokus zu verlieren.
- **Navigation:** aktive Links tragen `aria-current="page"`; dekorative SVGs sind `aria-hidden`. Die Ressourcenverwaltung ist neben dem Einstellungsunterpunkt auch direkt über die Hauptnavigation erreichbar; bei beiden Ressourcen-URLs ist dort ausschließlich „Ressourcen“ aktiv. Einstellungen gruppieren Stammdaten, Ressourcen, Produkte, Kalender-Abos, Telegram, E-Mail-Versand, Datenimport, Datenexport und Konto/Zugriff. Marke und Einklapp-Schalter stehen in einer gemeinsamen kompakten Markenzeile (`sidebar-brand-row`, randlos über beide Innenabstände der Leiste, also etwa `224px` breit und `44px` hoch: Marke mit rund `176px`, Lücke `0.25rem`, Schalter mit `44 × 44px` am rechten Rand). Die Wortmarke trägt in der Leiste die dokumentierte Größe `0.9375rem` hinter der 22px-Marke mit `0.4rem` Abstand (der Markenname `AuftragsKompass` bleibt dadurch auch mit breiten Systemschriften ungekürzt; der mobile Drawer behält `1.15rem`). Eingeklappt stapelt dieselbe Zeile die 28px-Marke über dem Ausklapp-Schalter, beide `44 × 44px` und zentriert; der Schalter behält seine logische Position und bleibt dasselbe DOM-Ziel für den Tastaturfokus. Zugänglicher Name, `title` und `aria-expanded` wechseln mit dem Zustand, die neue Präferenz liegt in `localStorage["ak-sidebar-icon-rail"]` samt `storage`-Übernahme. Ohne neue Präferenz beginnt die Leiste schmal; eine frühere Breitansicht wird nicht übernommen. Die Version steht klein am Fuß der Leiste; eingeklappt trennt sie deutsch nach Silben (`hyphens: auto`). Die Werkzeugleiste trägt keine obere Linie, weil nichts über ihr steht. Das mobile Menü bietet weiterhin ausschließlich Öffnen und Schließen, keinen Desktop-Einklapp-Schalter.
- **Telegram-Einstellungen:** Unter Einstellungen → Telegram (`#settings-telegram`) stehen Status, Bot-Token und Chat-ID. Das Passwortfeld wird nie vorausgefüllt; erfolgreiche Speicherung leert es, und das Token wird nicht aus der API gelesen oder angezeigt. Ein eingerichteter Bot kann aktualisiert oder deaktiviert werden. Lade-, Fehler- und Erfolgsrückmeldungen verwenden die vorhandenen Statusrollen.
- **E-Mail-Versand (MAIL-ACCOUNT-01):** Unter Einstellungen → E-Mail-Versand (`#settings-mail`) steht die Kontoliste der Versandkonten (ruhige `master-data-list`-Zeilen mit Name, Absenderadresse, Aktiv/Inaktiv und „Passwort gesetzt“) und darunter ein gemeinsames Formular für Anlage und Bearbeitung in einem beschrifteten Fieldset: Kontoname, Absendername, Absenderadresse, SMTP-Server, SMTP-Port, Transportverschlüsselung (Select „STARTTLS“/„SSL/TLS (SMTPS)“/„Ohne (nur lokales Relay)“), Benutzername, Passwort und die Checkbox „Konto aktiv“. Ohne vorhandenes Konto erscheint das Formular sofort; „Versandkonto anlegen“ öffnet es, „Bearbeiten“ je Zeile lädt die Werte und fokussiert den Formularbeginn. Das Passwortfeld wird nie vorausgefüllt und nach dem Speichern geleert; ein Hinweis nennt bei gesetztem Passwort „Leer lassen, um es unverändert beizubehalten.“, sonst die Verschlüsselung. Genau eine primäre Aktion („Speichern“/„Änderungen speichern“), „Abbrechen“ sekundär; Felder, `18rem`-Formularraster, 44px-Ziele, Status-/Alertrollen und neutrale Fehlerkopien folgen dem Telegram-Muster. Der Hinweistext sagt ausdrücklich, dass Speichern keine E-Mail versendet. Lade-, Fehler- und Erfolgszustände bleiben im selben Arbeitsbereich, „Einstellungen neu laden“ ist die tertiäre Abgleichaktion.
- **Posteingang einrichten (IMAP-01):** Unter den Mailordnern ein Block je Postfach (`mailbox-accounts`, Trennlinie `border` oben): Adresse als h3 (`0.875rem`, umbrechend), optional die Beschreibung und der Zustand als `field-hint`, dann `secondary-action` „Posteingang einrichten“ bzw. „Postfach bearbeiten“ mit der Adresse im zugänglichen Namen. Der Knopf öffnet den nativen Formulardialog „Posteingang einrichten“ (`form-dialog mailbox-setup-dialog`, bis `34rem`): E-Mail-Adresse und Absendername, dann die Abschnitte SMTP, IMAP, Authentifizierung und Andere als Fieldsets mit kleiner Versal-Legende wie „Haupt-Ansprechpartner“ und Trennlinie oben. StartTLS und SSL-verschlüsselt sind zwei sich ausschließende native Checkboxen in einer umbrechenden Reihe (44px). Der IMAP-Abschnitt nennt den vorausgefüllten Server als `field-hint`. Abbrechen sekundär, Speichern primär; Fehler als `field-error` mit `alert` im Dialog, Erfolg als Snackbar „Postfach gespeichert.“. Seit MAIL-SET-01 steht der Block nicht mehr unter den Mailordnern, sondern auf Einstellungen → E-Mail (siehe dort).
- **Mailzeilen (MAIL-UI-01, 07.12.2026):** Im Postfach ist jede Zeile ein Knopf mit drei Zeilen: oben Kontaktname bzw. Adresse (`0.875rem`, einzeilig mit Ellipse; gesendete mit „An “) und rechts das kurze Datum (`0.8rem`, `muted`, `tabular-nums`, vollständiges Datum als `title`), darunter der Betreff (umbrechend) mit `0.9rem`-Büroklammer in `muted`, darunter das Event mit Datum (`0.8rem`, `muted`, einzeilig). Unerledigte eingehende Mails tragen einen `0.5rem`-Punkt in `action` vor dem Namen und einen Betreff mit Gewicht 600; „Unerledigt:“ und „(mit Anhang)“ stehen als `sr-only`-Text im Namen des Knopfs.
- **Werkzeugleisten (MAIL-UI-02, 07.12.2026):** Über der Mailliste eine umbrechende Zeile (`mail-list-toolbar`, `gap 0.4rem`): Ordnername als h2 (wächst), `tertiary-action` „Alle erledigt“ nur bei offenen eingehenden Mails, dann das Aktualisieren-Symbol als `icon-action tier-quiet-icon` mit Namen „Mails aktualisieren“. Im Lesebereich steht oben eine umbrechende Aktionszeile (`mail-reader-actions`, `gap 0.5rem`): links „Zurück“ (schiebt die übrigen mit `margin-inline-end: auto` nach rechts), dann Erledigt (primär), Event zuweisen (sekundär), Papierkorb (tertiär) bzw. Entwurfs- und Planungsaktionen. Unter dem Kopf das Event als Link „Event: Name · TT.MM.JJJJ“ oder bei eingehenden Mails ohne Event „Event daraus erstellen“ (sekundär) und „Kontakt anlegen“ (tertiär).
- **Jetzt abrufen (IMAP-06, 07.12.2026):** Mit Posteingang trägt das Abrufsymbol der Listenleiste Name und Titel „Jetzt abrufen“; während des Abrufs `aria-busy` und eine ruhige Drehung des Symbols (1 s linear, bei `prefers-reduced-motion` ohne Bewegung). Darunter eine `status`-Zeile (`0.8rem`, `muted`): „Mails werden abgerufen …“ bzw. „Zuletzt abgerufen: “ mit dem kurzen Listendatum.
- **Website-Anfragen im Postfach (MAIL-UI-03, 07.12.2026; seit MAIL-UI-04 ein Ordner):** Die Anfragen stehen im eigenen Ordner „Anfragen“ (nach „Ohne Eventbezug“) statt als Block über den Mails: offen als eingeklappte `website-inquiry`-Zeilen mit „Zum Event“, bei mehr als 25 „Neuere/Ältere Anfragen“ (tertiär); ohne Anfragen „Keine Website-Anfragen.“. Ein Ladefehler ist eine kurze `alert`-Zeile. Mailzeilen haben `0.25rem` Abstand je Listeneintrag.
- **Online-Buchung (PORTAL-03, 11.12.2026):** Kundenseite: Karte „Buchung bestätigen“ direkt unter der Überschrift, Einleitung, Dokument als Link, zwei Pflicht-Checkboxen (20 px, `accent-color`) mit den vollständigen Texten, Name als Textfeld, Primärbutton „Verbindlich buchen“; danach dieselbe Karte als „Buchung bestätigt“. Verwaltung: Block „Online-Buchung“ in der Kundenportal-Karte – natives Select mit Sekundärbutton, Wartezustand mit Tertiärbutton „Zurückziehen“, Ergebnis als Satz, „bitte prüfen“ in `--danger-ink` fett, Hash gekürzt als `code` mit vollem Wert im `title`. Einstellungen → Vorlagen: Panel „Online-Buchung im Kundenportal“ mit Warnzeile in `--danger-ink`.
- **Fotoübergabe (PORTAL-04a, 11.12.2026):** Verwaltung: Block „Fotos für den Kunden“ unten in der Karte „Auftragsordner“, durch Haarlinie (`--border`) abgesetzt, `h5`, Statussatz als `role=status` (Anzahl, Größe, Problem in ganzen Sätzen), Sekundärbutton „Fotos freigeben“ bzw. „Fotos neu einlesen“, gesperrt während des Einlesens. Kundenseite: Abschnitt „Fotos“ mit Primärbutton „Alle Fotos herunterladen (ZIP)“ und Metazeile, darunter ein quadratisches Raster (`auto-fill`, min. 6,5 rem, 6 px Radius, `object-fit: cover`); PhotoSwipe öffnet die Galerie mit deutschen Titeln und einem Download-Knopf fürs Original; ohne JavaScript führen die Kacheln zum großen Bild.
- **Foto-Mail und Logo (PORTAL-04b, 11.12.2026):** Einstellungen → Vorlagen: Panel „Fotos verfügbar“ im Muster der Online-Buchung – Einleitung, zwei native Selects „Vorlage für Sie/Du“ mit „Keine Mail senden“, Sekundärbutton „Vorlagen speichern“. Die Foto-Karte hängt den Mail-Stand als ganzen Satz an den Statussatz. Kundenseite: Logo über der Überschrift, max. 12 × 3,5 rem, auf weißer Fläche mit 8 px Radius, damit dunkle Logos im Dunkelmodus lesbar bleiben; Alternativtext ist der Absendername.
- **Löschfrist (PORTAL-05a, 11.12.2026):** Panel „Fotos verfügbar“ erhält ein Zahlenfeld „Fotos im Portal (Tage ab Freigabe)“ und vier Selects für Lösch-Warnung und letzte Warnung (Sie/Du) mit einem erklärenden Absatz. Die Foto-Karte hängt Termin, Verlängerung, Warnungen und einen Halt als ganze Sätze an den Statussatz und zeigt darunter ein kleines Formular: Label in `muted` 0.9rem auf eigener Zeile, Zahlenfeld 5,5 rem, Tertiärbutton „Frist speichern“, erst nach einer Änderung aktiv. Kundenseite: „verfügbar bis …“ in der Metazeile.
- **Verlängerung (PORTAL-05b, 11.12.2026):** Kundenseite: im Abschnitt „Fotos“ über dem Download ein schlichtes Formular – ein Satz und der Primärbutton „Um 30 Tage verlängern“ (44 px); nach dem Klick an seiner Stelle eine `notice` mit `role=status` „Verlängerung angefragt …“, bis der Kern sie übernommen hat und das neue Datum in der Metazeile steht.
- **Kunden-Uploads (PORTAL-02, 11.12.2026):** Kundenseite: je Bereich eine Karte mit nativem Formular (Textarea „Ihre Wünsche“ nur beim Drucklayout, Dateifeld `multiple`, Hinweis in `muted` 0.875rem, Primärbutton 44 px), Meldungen als Karte mit `role=status`/`alert` über den Inhalten, Liste „Bereits gesendet“ mit Name und Metazeile. Verwaltung: in der Karte „Kundenportal“ der Block „Vom Kunden gesendet“ als ruhige Liste – Dateiname als Akzent-Link mit `download`, Metazeile `muted` tabellarisch, Notizen mit `pre-wrap`.
- **Drucklayout (PRINT-01, 10.12.2026):** In der Event-Seitenspalte vor „Kundenportal“ eine Karte „Drucklayout“ (`event-aside-print`, Kartenstil wie Ort/Adresse). Oben ein Satz mit Antwort und Herkunft („Ja, laut Auftragsbestätigung AB-…: Produkt.“, „Nein, von Hand festgelegt.“, „Noch offen: …“), darunter ein natives Select „Festlegung“ mit Automatisch aus Dokumenten / Ja / Nein; Meldungen als `status` in `muted` 0.875rem. Im Produktdialog vor „Produktzustand“ eine Checkbox „Enthält individuelles Drucklayout“.
- **Kundenportal (PORTAL-01, 10.12.2026):** In der Event-Seitenspalte unter „Ort / Adresse“ eine Karte wie die übrigen (`event-aside-portal`, Titel 18px/700). Ohne Link ein Satz und `secondary-action` „Kundenlink erstellen“. Mit Link ein schreibgeschütztes Feld „Kundenlink“ (markiert beim Fokus), darunter `secondary-action` „Link kopieren“ und der Textlink „Öffnen“ (neuer Tab, `noopener noreferrer`), dann in `muted` 0.875rem „Online“ bzw. „Wird übertragen …“ · gültig bis. Festgeschriebene Dokumente stehen als Checkboxen unter „Im Portal sichtbar“ (Art und Nummer, darunter der Betrag in `muted` `tabular-nums`). Erneuern und Sperren liegen in einem ruhigen `details` „Link erneuern oder sperren“; Sperren ist `tertiary-action danger-link`. Meldungen als `status`. Die Kundenseite selbst (Gateway) ist eine skriptfreie, mobile Einzelspalte bis `36rem` mit Karten für Veranstaltung und Dokumente, Download-Knöpfe mind. 44px, helles/dunkles Farbschema über `light-dark()`.
- **Verläufe im Postfach (MAIL-THREAD-01, 10.12.2026):** Mails desselben Events, sonst desselben Verlaufs (In-Reply-To/References), bilden in jedem Ordner eine Gruppe; die neueste Mail ist die Kopfzeile. Der Kopf trägt Punkt und fetten Betreff, solange irgendeine Mail der Gruppe unerledigt ist. Darunter steht ein ruhiger Textknopf „▸ n Mails[ · k unerledigt]“ (`0.8rem`, `muted`, mind. `32px` hoch, `aria-expanded`, `aria-controls`); aufgeklappt folgen die älteren Mails eingerückt (`0.85rem`) mit einer `2px`-Linie in `border`. J/K laufen nur über sichtbare Zeilen. Gruppiert wird innerhalb der geladenen Seite.
- **Kundenpost, Zahlen und Tastatur (MAIL-SORT-01, MAIL-UI-04, 10.12.2026):** Ordner Posteingang · Unerledigt · Ohne Eventbezug · Anfragen · Sonstige · Gesendet · Entwürfe · Geplant · Fehlgeschlagen · Papierkorb. „Sonstige“ hält eingehende Mails ohne Kontakt, Event, Vorschlag oder Bezug auf eine eigene Mail. Ordnerknöpfe sind Flex-Zeilen; eine offene Zahl größer null steht am Ende (`mail-folder-count`, `0.8rem`/600, `muted`, `tabular-nums`, im aktiven Ordner in dessen Schrift) und gehört zum zugänglichen Namen („Unerledigt 2“). Die Mailliste ist mindestens `16rem` breit. Ohne gewählte Mail zeigt der Lesebereich ab `900px` mittig in `muted` „Wähle links eine Mail aus.“ und den Hinweis mit `kbd`-Tasten (Rand `border`, unten 2px, Radius `--radius-field`, `0.8rem`/600): J nächste, K vorige Mail, E erledigt. Die Tasten wirken nicht mit Modifikator, in Feldern, Dialogen, Popovern oder Entwürfen; „Erledigt“ trägt `aria-keyshortcuts="E"`.
- **Eine Seite E-Mail (MAIL-SET-01, 07.12.2026):** Ein einzelner Einstellungspunkt „E-Mail“ (`#settings-mail`; die alten Adressen `#settings-mail-templates` und `#settings-mail-signatures` führen dorthin) zeigt untereinander die Abschnitte Postfächer, Buchhaltungs-Mail, E-Mail-Signaturen und E-Mail-Vorlagen, je mit h2. Postfächer als `master-data-list`: Adresse (bei pausiertem Postfach „(pausiert)“), darunter als `field-hint` Beschreibung und Abrufstatus bzw. „Nur Versand, kein Posteingang verbunden“, rechts `secondary-action` „Postfach bearbeiten“/„Posteingang einrichten“ mit Adresse im zugänglichen Namen. Ohne Postfach ist „Posteingang einrichten“ die primäre Aktion, sonst sekundär „Postfach hinzufügen“. Ladefehler als `alert` mit tertiärem „Erneut laden“. Unter den Mailordnern bleibt nur bei gescheitertem Abruf der `mailbox-accounts`-Block als `alert` mit Adresse, Fehlertext und Textlink „Postfach in den Einstellungen prüfen“.
- **Event zuweisen (IMAP-03a):** Im Mailordner „Ohne Eventbezug“ (zweiter Ordner) zeigt eine eingehende Mail mit Vorschlag die Zeile „Vorschlag: **Eventname**“ mit `secondary-action` „Vorschlag übernehmen“. Unter jeder eingehenden Mail steht `secondary-action` „Event zuweisen“ (zugeordnet: „Anderes Event zuweisen“). Der native Dialog (`form-dialog event-assign-dialog`, bis `32rem`, Backdrop schließt) hat ein Suchfeld „Event suchen“ mit `field-hint` und eine scrollende Trefferliste wie die Produktwahl: ganze Zeilen als Knöpfe (44px, Radius `control`, Hover `hover-surface`), Name 600 umbrechend, darunter Datum · Status in `0.8rem` `muted`. Höchstens 20 Treffer, sonst Hinweis zum Eingrenzen; leere Treffer und Suchfehler als ruhiger Text bzw. `alert`. Zugeordnet erscheint `tertiary-action` „Zuordnung lösen“. Erfolg als Snackbar „Mail dem Event zugewiesen.“ IMAP-03b: Vor „Event zuweisen“ stehen bei einer Mail ohne Event `secondary-action` „Event daraus erstellen“ (öffnet danach die Eventakte) und, ohne bekannten Kontakt, `tertiary-action` „Kontakt anlegen“; beide nutzen den bestehenden Kontaktdialog mit vorbelegter Absenderadresse.
- **Glocke und Erledigt (IMAP-04):** In der Kopfleiste steht vor dem Themenschalter eine ruhige Glocke (`icon-action tier-quiet-icon`, gezeichnetes SVG, 44px); bei unerledigten eingehenden Mails trägt sie oben rechts eine kleine Zahl (`action`/`action-ink`, 0.8rem/700, Radius `card`, ab 100 „99+“), ihr zugänglicher Name nennt die Zahl („3 unerledigte Mails“). Sie öffnet ein natives Popover wie die ⋯-Menüs (`popover-menu mail-bell-menu`, bis `22rem`, scrollend): oben die Zahl in `muted` 0.8rem, dann die acht neuesten Mails als 44px-Links (Betreff 600 umbrechend, darunter Absender · Zeit in `muted` 0.8rem) zum Event oder ins Postfach, unten mit Trennlinie „Zum Postfach“ in `selected-ink`. Im Postfach steht der Ordner „Unerledigt“ unter „Posteingang“; eine eingehende Mail hat als erste Aktion `primary-action` „Erledigt“ bzw. „Als unerledigt markieren“. Im Logbuch erscheint „E-Mail eingegangen: Betreff.“
- **Anhänge eingehender Mails (IMAP-05):** Unter dem Mailtext ein Abschnitt „Anhänge“ (h3 1.05rem) mit einer Liste aus 44px-Zeilen und Trennlinie `border`: übernommene Dateien als Download-Link mit dem Namen (umbrechend), daneben die Größe in `muted` 0.8rem; zurückgehaltene Dateien als Text mit Größe und Grund („nicht übernommen, nur PDF, PNG und JPEG“, „… größer als 10 MB“, „nicht gespeichert“).
- **Anhänge im Mail-Dialog (MAIL-ATTACH-02, 07.12.2026):** Eine Kopfzeile „Anhänge“ mit rechts dem sekundären Knopf „Anhang hinzufügen“ (18px-Büroklammer). Er öffnet ein natives `popover-menu` (Anker am Knopf, höchstens `min(24rem, 60vh)` hoch, scrollbar): oben „Vom Computer hochladen“, darunter die Gruppen „Event-Dokumente“ und „Bibliothek“ mit `0.8rem`-Überschrift in `muted`. Was schon anhängt, fehlt; eine leere Gruppe nennt „Keine weiteren …“. Auswahl schließt das Menü und fokussiert den Knopf; Escape schließt nur das Menü, nie den Dialog. Die Anhänge sind eine benannte Liste aus Chips: `2.25rem` hoch, Rand `border`, Radius `--radius-field`, 16px-Dateisymbol in `muted`, Name einzeilig mit Ellipse bis `18rem` (voller Name als `title`), Löschen als 32px-Symbolknopf mit Rückfrage. Ohne Anhänge steht „Keine Anhänge“ in `0.8rem` `muted`.
- **Mobiles Menü:** natives `<dialog>` über `showModal()`, beschriftet mit „Menü“. Der Auslöser zeigt ein dekoratives 22 × 22px Hamburger-SVG auf transparenter Fläche; sein zugänglicher Name bleibt „Menü öffnen“. Breite `min(21rem, calc(100% - 2rem))`, Höhe `100dvh`. Der Schließen-Knopf behält helle Seitennavigationsschrift; sein Hoverhintergrund ist in beiden Darstellungen `sidebar-hover` (`#2a2825`). Schließen über Knopf, Navigation oder native Escape-Behandlung; explizites Schließen setzt Fokus auf den Auslöser zurück. Der Browser übernimmt modalen Fokus und Hintergrundinertheit. Klicks außerhalb des Dialogrechtecks schließen das Menü ebenfalls. Beim Wechsel auf Desktopbreite (`min-width: 901px`) schließt ein `matchMedia`-Listener den geöffneten nativen Dialog und setzt `aria-expanded` zurück. Der Fokus wechselt auf den aktuellen Link der Desktop-Seitenleiste; fehlt dieser, etwa in der Suche, auf den Suchlink der Werkzeugleiste. Beim Unmount wird der Listener entfernt.
- **Formulardialoge (UI-NATIVE-01):** Event anlegen, Kontakt, Produkt, Ressource, Produktwahl und Position entfernen sind native `<dialog>`-Elemente über `showModal()` (gemeinsame Hülle `ModalDialog`). Der Browser übernimmt Top Layer, Fokusfalle und Hintergrundinertheit; `aria-modal` entfällt an nativen Dialogen. Escape und – wo vorgesehen – ein Klick außerhalb des Dialogrechtecks schließen, solange nichts gespeichert wird. Die Abdunklung kommt aus `::backdrop` mit `scrim`. Ein auf einer verborgenen Arbeitsseite offener Dialog verlässt den Top Layer und kehrt beim Zurückwechseln zurück. Fokus, den der Aufrufer beim Schließen setzt, wird nach dem Entfernen des Dialogs nachgeholt.
- **Platzhalter-Menü (PLACEHOLDER-MENU-01):** #-Knopf als ruhiges Symbol (gezeichnetes SVG, 44px, Name und Tooltip „Platzhalter einfügen“) im Mail-Editor in der Werkzeugleiste, in Dokumentvorlagen unter dem Feld. Er öffnet ein natives Popover wie die ⋯-Menüs, `width: min(20rem, …)`, höchstens `min(22rem, 60vh)` hoch und darin scrollend (`overscroll-behavior: contain`). Einträge 44px, Name in `ink`, Bedeutung darunter `0.8125rem` `muted`; Fokus und Hover `hover-surface`. Erscheinen 140ms ease-out aus `scale(0.97)` vom Auslöser, ohne Bewegung bei reduzierter Bewegung. Klick fügt ein und schließt, der Fokus kehrt ins Feld zurück.
- **Kontaktdialog (CONTACT-EDIT-01):** Oben der Umschalter Privat/Firma als Segmentfläche wie der Dateistatus (`filled-field`, Innenabstand 0.25rem, gewählte Seite `surface` mit `shadow-card` und 700). Technisch eine native Radiogruppe mit unsichtbarem Eingabefeld über dem ganzen Segment, Fokusring `focus` am Segment und Legende nur für Screenreader. Firma: Firmenname, Anschrift, dann eine Gruppe mit der Legende „HAUPT-ANSPRECHPARTNER“ (0.75rem, Versalien, `muted`) mit Vor- und Nachname. Privat: Vorname, Nachname, Anschrift. In der Eventakte sitzt das ⋯-Menü oben rechts an jedem Kontakt.
- **Feinschliff (UI-POLISH-02):** In der Mailspalte des Events ist die gewählte Mail eine ganze markierte Zeile (`status-inquiry-surface` am Listeneintrag, Betreff, Empfänger und Versandstatus gemeinsam). Einspaltige Einstellungsformulare (`fieldset` mit `label[for]`) lassen ihren Speichern-Knopf ab `48rem` in eigener Breite (mindestens `10rem`) statt über die volle Formularbreite; schmal bleibt er vollbreit. Der Titel der Stammdatenkarte in der Eventakte hat dieselbe Kartentitelgröße `1.125rem`/700 wie Allgemein, Notizen und Kontakt.
- **⋯-Menüs (UI-NATIVE-02):** Zeilenmenüs (Eventkarte, Produkt, Dokumentvorlage, Dokumentposition, Dateien) sind native Popover (`popover="auto"`) im Top Layer, per `anchor-name`/`position-anchor` unter dem Auslöser, `position-area: bottom span-left`, an der Unterkante gespiegelt. Fläche `surface`, Rahmen `border`, Schatten `shadow-dialog`, Einträge 44px hoch, linksbündig, Hover `hover-surface`, gesperrt `disabled-ink`. Klick daneben und Escape schließen über den Browser; Fokus kehrt zum Auslöser zurück.
- **Kontaktliste (UI-BKP-12):** Kontextspalte `.contacts-context` wie die Eventspalte (ab 1024 px `position: fixed`, 17,125rem, `surface`, Linie rechts; Titel 22/600 rein visuell, Plus, gefülltes Suchfeld `filled-field` ohne sichtbares Label, CSV-Export als Link). Nur auf der Kontaktseite (`data-column`); in der globalen Suche und unter 1024 px eine Werkzeugleiste. Tabelle `.contacts-results` in einer Karte: Kopfzeile Name/E-Mail/Telefonnummer (600, 14px), Zeilen 44px mit `table-surface` auf jeder zweiten, Name 600, Adresse und Nummer als ruhige Links in `ink`, ⋯-Popover mit „Bearbeiten“. Schmal: Name und Menü oben, Mail und Nummer darunter.
- **Kontaktakte (UI-BKP-13):** Brotkrume `.contact-record-crumbs` (14px; „Kontakte“ als ruhiger Rückweg, aktueller Name in `accent`, 600). Karten `surface` mit Rahmen, `radius-card`, `shadow-card`: Kontaktkarte (Art/Zustand, h2, Angaben, Anschrift; Stift 44px oben rechts), „Kontaktdaten bearbeiten“ und „Events“. Reiter „Chronologisch“/„Ohne Datum“ als Knöpfe mit `aria-pressed`, aktiver mit 2px `accent`-Unterstrich; Eventzeilen auf `table-surface`. Bei offener Akte entfallen Tabellenkopf und übrige Zeilen (bleiben gemountet).
- **Ressourcenseite (UI-BKP-14):** eigene `.workspace-page` außerhalb des Einstellungsrahmens. Ab 1024 px `.resource-filter-column` fest neben der Leiste (17,125rem, `surface`, Linie rechts; h2 22/600, Plus, Filter mit gefülltem Suchfeld). Tabelle ab 48rem: Kopf Name/Bestand/Kategorie/Zustand (600, 14px), Zeilen 44px, jede zweite `table-surface`, „Gesperrt“ in `danger-ink`; schmal Name und eine gedämpfte Zeile „1 Stück · Kategorie · Zustand“.

- **Location in der Eventakte (LOC-BKP-01):** In der Karte „Ort / Adresse“
  steht ein ruhiges Plus im gemeinsamen Kartenkopf. Es öffnet einen nativen
  Formulardialog mit Fokus auf „Name“, einer einspaltigen Anschrift und
  „Anlegen und zuordnen“ als Primäraktion. Auf schmalen Fenstern ist der
  Einstieg unter „Kontakt und Ort“ erreichbar. Escape und „Abbrechen“ geben
  den Fokus ans Plus zurück. Bei Fehlern bleiben die Eingaben im Dialog.
- **Arbeitsbereich und Eventakte (WORKSPACE-UX-01):** Kalender und Liste sind
  zwei Ansichten unter Events. Die Versionskennung steht im Fuß der Navigation.
  Die Eventliste öffnet die Akte oben in Details, spezifische Dokument- und
  Mail-Links behalten ihre Zielansicht. Der Statuspunkt hat eine eigene Spalte
  neben dem Auswahlfeld. Der Termin steht im Kopf und ist im Formular bis zur
  Minute editierbar. Kontaktzuordnungen öffnet man bei den Kontaktdaten rechts.
  Neue Notizen beginnen mit einer Zeile und wachsen bei Fokus oder Entwurf.
  Kurze Rückmeldungen erscheinen am unteren Rand über der mobilen Aktenleiste.
- **Adressvorschläge (LOC-BKP-02):** Beim Anlegen von Firmenkontakten oder
  Locations stehen Vorschläge direkt unter dem Namensfeld als Liste benannter
  Knöpfe mit Quellenangabe. Pfeil nach unten fokussiert den ersten Treffer,
  Escape oder Antippen außerhalb schließt die Liste. Beim Antippen eines
  Treffers bleibt die Liste bis zur Auswahl verfügbar. Die Auswahl füllt die
  bearbeitbaren Adressfelder. Bei Suchausfall bleibt die manuelle Anlage möglich.
- **Location-Zuordnung (LOC-BKP-01):** Die Karte zeigt die bestätigte
  Zuordnung. Bei Versionskonflikten bleibt der angelegte Ort in der Auswahl
  „Gespeicherter Ort“ verfügbar, und der Eventeditor zeigt die Konfliktlösung.
- **Ressourcen in der Akte (UI-BKP-15):** Fieldsets von `.resource-assign` als Karten (`surface`, Rahmen, `radius-card`, `shadow-card`, Abstand 0,75rem), Legende 16/700; Checkboxzeile 44px; Pufferzeile 14px `muted`; Verfügbarkeit `.resource-assign-state` als Pille (`data-state`: free `status-booked-surface`, hold `status-option-surface`, blocked `alert-surface`/`alert-ink`, stale `status-surface`).
- **Zeitraum der Ressourcen (RES-DAY-01, 07.12.2026):** Im Ressourcenbereich des Events steht über den Einheiten eine ruhige Zeile `.resource-assign-period` „Zeitraum aus dem Event: Mi., 16.10.2030, ganzer Tag, dazu der Puffer je Ressource.“ (mit Uhrzeiten: Beginn – Ende); ohne Datum sagt sie, dass ein Eventdatum genügt. Keine zweiten Datums- und Zeitfelder; die Pufferzeile nennt „1 Tag vorher, 1 Tag nachher. Belegt: … – …“.
- **Ressourcenliste (RES-REC-01, 08.12.2026):** Die ganze Zeile ist die Klickfläche zur Akte: der Name bleibt der eine Link, sein `::after` deckt die Zeile ab (Hover `hover-surface`, Fokusrahmen 2px `focus` innen um die Zeile). Kein Stift mehr in der Zeile. „Ressource anlegen“ fragt nur Bezeichnung, Typ, Kategorie.
- **Automatisch reservieren (RES-AUTO-01, 07.12.2026):** In Einstellungen → Ressourcen steht vor den Kategorien eine `settings-subcard` „Automatisch reservieren“ (h3, Erklärsatz in `muted`). Ein `fieldset` „Reservieren“ hält drei `.radio-row` (mind. 44px, Label fett, Hinweis 0.8rem `muted`): „Bei Zusage“, „Erst bei „Gebucht““, „Aus“. Darunter der Schalter „Schon beim Angebot vormerken“ im Muster der Navigationszeile, gesperrt bei „Aus“. Jede Wahl speichert sofort, meldet sich im Status und springt bei Fehler zurück.
- **Ressourcen-Einstellungen (RES-BKP-01):** Einstellungsseite mit h2, gedämpfter Einleitung, Schalterzeile (Titel 600, Hinweis 14px `muted`, natives `input[role=switch]` 44 × 24px, an `accent`, Bewegung 150ms, bei reduzierter Bewegung ohne) und Innenkarte „Kategorien“ (`.settings-subcard`, Rahmen, `radius-card`; Kopf h3 mit Plus). Kategorien als gefüllte Zeilen `table-surface`, 44px, Unterkategorien eingerückt (1,25rem je Ebene), Nutzung „· n Ressourcen“ gedämpft, ⋯-Popover Bearbeiten/Löschen (rot). Dialog mit Name und „Innerhalb Kategorie“.
- **Ressourcenliste (RES-BKP-02):** Kontextspalte mit Listen „Typ“ (Set, Case, Item) und „Kategorie“ (Kopf 14px/600, Stift-Link zu den Einstellungen): Einträge 40px, eingerückt, gewählter 600 mit 3px-Balken links (`aria-pressed`); Checkbox „Archivierte anzeigen“. Tabelle ab 48rem: Typ · Name · Bestand · Kategorie · Zustand; schmal steht der Typ als kleines Versal-Label über dem Namen. Dialog: Typ-Auswahl mit Erklärung (`.field-hint`, 13px `muted`), Kategorie mit Vorschlagsliste und Hinweis.
- **Ressourcenakte (RES-BKP-03):** Kontextspalte „Ressource“ (14px `muted`) über dem Namen (22/600), darunter Details/Bestand/Planung als 44px-Einträge (aktiv `selected-surface`). Inhalt: Brotkrume wie die Kontaktakte, Karten `.record-card` (Rahmen, `radius-card`, `shadow-card`, h3 18/700). Stammdaten seit RES-REC-01 als Felder `.record-fields` (Raster ab 14rem, Beschreibung über volle Breite, Hinweis „Änderungen werden beim Verlassen …“ 13px `muted`), speichern beim Verlassen wie die Event-Details; Bestand ebenso als Feld. Einheiten als gefüllte Zeilen, Planung als Tabelle mit Statusring (Vormerkung `status-option`, bestätigt `accent` mit Haken) und Event-Chip mit Statuspunkt.
- **Akten-Verknüpfungen (RES-BKP-04):** ab 1200px rechte Spalte `.record-side` (16–22rem) neben `.record-main`, schmal darunter; je Karte h3 und ruhiges Plus, leere Karten „Noch nichts hinzugefügt.“ kursiv `muted`, Einträge als Links mit „· Typ · Kategorie“. Auswahl-Dialog bis 48rem: gefüllte Suche/Typ/Kategorie in einer Zeile, Liste mit Häkchen (44px-Zeilen, Typ · Name · Kategorie), Speichern erst nach Änderung.
- **Bewegung:** Knöpfe skalieren bei Aktivierung auf `0.98` mit `150ms cubic-bezier(0.23, 1, 0.32, 1)`. Nur die Transformation wird animiert; Farben wechseln sofort, damit beim Darstellungswechsel keine gemischten Farbzustände entstehen. Bei `prefers-reduced-motion: reduce` entfallen Transition und Skalierung. Das Menü erhält nur bei Zeigeraufruf und `no-preference` eine Eintrittsbewegung über `220ms`, Ausgangsposition `translateX(-1rem)` und Deckkraft 0 via `@starting-style`. Tastaturaufruf und reduzierte Bewegung haben keine Menübewegung; keine eigene Austrittsanimation.
- **Rückmeldungen:** `role="status"` für Status, `role="alert"` für Fehler. Leere Statusfelder verschwinden; „Angemeldet“ bleibt visuell verborgen für assistive Technik erhalten.

### Ressourcenfilter (BKP030.4)

Die Ressourcenverwaltung gruppiert Suche, Kategorie und Zustand als beschriftete
Filter. Ab 960px stehen sie links neben der Ergebnisliste; darunter öffnet ein
Filterknopf die Felder über der Liste und nennt die Zahl aktiver Kriterien.
Auswahl und Fokus bleiben beim Schließen und beim Breitenwechsel erhalten.
Die Anlegeaktion steht im Bereichskopf. Fehlermeldungen,
leere Treffer und Aktualisieren bleiben bei den Ergebnissen; bestehende Farben,
Fokuszustände und Ressourcensperren bleiben erhalten.
Die Bearbeitung erscheint als beschrifteter Stiftknopf mit 44px Bedienfläche;
auch lange Namen brechen neben dem Knopf um.
Produktzeilen verwenden denselben Stift sowie eine ruhige, beschriftete
Dreipunktaktion für seltene Vorgänge; lange Namen brechen neben ihnen um.

„Dokumente“ in der Hauptnavigation öffnet die vorhandene Geschäftsdokumentliste
mit denselben Filtern; die Dateibibliothek wird dort ausgeblendet. Der bisherige
Dateienbereich bleibt über sein bestehendes Ziel und seine Deep Links erreichbar.
Ein kurzer Hinweis mit Rückweg zu Events erklärt die aktuell vorhandene Angebotserstellung.

Die Kopfzeile zentriert Suche und Farbschema vertikal auf derselben Höhe.
Ab 1100px steht die Einstellungsnavigation als vertikale Spalte neben dem Inhalt; darunter (nicht mehr erst ab 900px) ersetzt sie der beschriftete Bereichswähler.

**Gruppierte Einstellungen (UI-PARITY-01, 25.11.2026):** Reihenfolge und Gruppen folgen der beobachteten Bookitup-Einstellungsnavigation (Screenshots vom 24.11.2026, Browserbeobachtung, kein REA-Beleg): Stammdaten · Integrationen (Kalender-Abos, Telegram, Website-Formular, Website-Eingänge) · Ressourcen · E-Mail (seit MAIL-SET-01 ein einzelner Punkt statt Vorlagen, Ein- & Ausgangsserver, Signatur) · Dokumente (Dokument-Vorlagen, Produkte, Dokument-Layout, Nummernkreise) · Daten (Datenimport, Datenexport) · Passwort & Account. Behutsam vereinfacht: Bookitups Gruppen klappen ein, hier sind sie dauerhaft offen (`role="group"` mit `aria-label`), damit kein Bereich einen Extraklick kostet. Gruppenüberschrift `0.8rem`/600 in `ink`, links bündig mit den Einzelbereichen (`0.85rem` Innenabstand); Unterpunkte `1.6rem` eingerückt. Der Bereichswähler zeigt dieselben Gruppen als `<optgroup>`. Die Signatur hatte eine eigene Seite, seit MAIL-SET-01 ist sie Teil der Seite E-Mail. Bookitup-Punkte ohne Gegenstück (Profil, Team, Paket & Abrechnung, Dienstleister-Netzwerk, Workflow, Aufgabenvorlagen, Fragebogen-/Vertragsvorlagen, Mehrwertsteuer, Datenschutz) werden nicht als tote Einträge nachgebildet.

## Do's and Don'ts

**Do:**

- Vorhandene CSS-Variablen und semantische HTML-Elemente weiterverwenden.
- Aktive Navigation mit aria-current kennzeichnen und ausgeblendete Arbeitsbereiche mit hidden verbergen.
- Tastaturbedienung und reduzierte Bewegung berücksichtigen.

**Don’t:**

- Keine zusätzliche Markenwelt oder unbelegte Produktfunktionen aus dieser Dokumentation ableiten.
- Keine Bewegungsanimation für den Tastaturaufruf des mobilen Menüs ergänzen.
- Keine Daten aus einem ausgeblendeten Arbeitsbereich als sichtbar behandeln.

### Dokumentlayout (BKP018.1, 24.10.2026)

Die Einstellungsnavigation führt „Dokumentlayout“ unter
`#settings-document-layout`. Standard ist eine kompakte Absender-/Darstellungs-
zusammenfassung; erst „Dokumentlayout bearbeiten“ öffnet das Formular. Ohne
Konfiguration beginnt der Ablauf ausdrücklich mit „Dokumentlayout einrichten“.
Absenderfelder bilden ein responsives Grid, ab 15rem Mindestfeldbreite; auf
kleinen Flächen werden sie einspaltig. Zusätzliche Druckoptionen bleiben in der
nativen Disclosure „Darstellung“. Neutraler bestehender Feldhintergrund,
Feldrand und Ink, 44px Mindesthöhe, Kontrollradius 0.4rem; kein neuer Farb- oder
Typografiestil. Die bearbeiteten PDF-Farben sind Dokumentinhalte und ändern
nicht das Administrationstheme.

Die Geschäftsfußzeile nutzt eine eigene Disclosure mit drei beschrifteten
Mehrzeilenfeldern im selben Grid. Die Spaltenreihenfolge bleibt bei schmaler
Ansicht von oben nach unten lesbar. Die Vorschau berücksichtigt die aktuelle
Eingabe bereits vor dem Speichern.

Ein Speichern-Primärknopf, eine sekundäre Vorschauaktion; die Vorschau benötigt
kein vorheriges Speichern und erhält deutlich bezeichnete Öffnen-/Downloadlinks.
Kein iframe oder zusätzliches Modal. Konflikt/unklarer Ausgang erhält Eingaben
und fordert ausdrücklich Bestandsabgleich an. Die neuen Zustände verwenden
bestehende Status-/Alertrollen; ein veraltetes PDF wird nach Änderungen nicht
weiter als aktuelle Vorschau angeboten. Bestehender globaler Dirty-Check bleibt
angebunden. Der finale Detector zeigt keine Befunde in geändertem Code; seine
61 Hinweise in älteren Teilen der gemeinsamen CSS-Datei wurden nicht pauschal
als Teil dieses Slices umgebaut. Mobil-/Desktop-/Theme-Abnahme gehört zum
konkreten Browserbeleg, nicht allein zu diesem Designeintrag.

### Direkte Terminbearbeitung (EDIT-02.4, 29.10.2026)

In der Eventakte bildet „Termin“ eine beschriftete Feldgruppe mit Datum,
Beginn und Ende. Ein kurzer Hinweis im bestehenden `event-panel-hint`-Stil
erläutert Tagesbuchung und Startdatum; zusätzliche Karten, Farben oder
Animationen entfallen. Auf schmalen Displays stehen die nativen Felder
untereinander. Ein ungültiger oder noch nicht bestätigter Entwurf bleibt
sichtbar; Konflikt und Abgleich verwenden die bestehenden Meldungen und
Aktionen. Escape stellt den Fokus auf das aktuelle Feld beziehungsweise auf das
Zeitfeld zurück, wenn eine Auswahl nicht mehr angezeigt wird.

### Notizen (QW3, 25.11.2026; ersetzt EDIT-02.5)

Die Notizen sind datierte Einträge wie in Bookitup. Oben steht der gemeinsame
Texteditor aus den Mail-Dialogen (`MailBodyEditor`, ohne Platzhalter-Menü) mit
„Notiz hinzufügen“ als sekundärer Aktion. Darunter folgt die Liste, die neueste
zuerst: Zeitpunkt und Verfasser gedämpft (`0.85rem`, `muted`, tabellarische
Ziffern), darunter der Text. Neutrale `border`-Trenner, keine Kartenfarbe,
keine Animation. Bei 320px bricht die Metazeile um. Die Formatierknöpfe sind
Umschalter einer Werkzeugleiste und tragen keine Aktionsstufe.

Quellen (DESIGN-58, Nr. 23): Unter jeder Notiz stehen die zeilenbezogenen
ruhigen Aktionen in einer zentrierten, umbrechenden Zeile: „Als Aufgabe“
(öffnet das Aufgabenformular des Events mit Titel und Quellenhinweis, die
Fälligkeit bleibt leer), „Zur Aufgabe“ (nur wenn die Notiz eine Aufgabe hat)
und „Event-Notiz löschen“. Der Eintrag trägt `id="note-<id>"` und
`tabIndex=-1`, damit „Zur Quelle“ aus der Aufgabe heraus die Notiz fokussieren
kann (`scroll-margin-top: 7rem`); eine gelöschte Quelle meldet offen, dass sie
nicht mehr verfügbar ist. Der Notiztext wird nie in die Aufgabenliste kopiert.
Das Aufgabenformular nennt unter dem Titel „Quelle: Notiz vom <Zeitpunkt>“ und
lässt das Fälligkeitsdatum leer, bis es bewusst gewählt ist.

Die zweite Einheit führt dieselbe Quelle ins Postfach: Der Mailleser einer
zugeordneten Eingangsnachricht trägt unter den Aktionen einen ruhigen Link
„Als Aufgabe“ (`?ta_taskmail=<id>#event-<id>`), der die Eventakte mit
vorgefülltem Aufgabenformular öffnet – Titel aus dem Betreff, „Quelle:
Nachricht vom <Zeitpunkt>“, leere Fälligkeit. Ohne zugeordnetes Event fehlt
der Link; die Eventzuordnung steht direkt daneben im Leser. „Zur Quelle“
einer Nachrichtenaufgabe öffnet das Postfach mit der Nachricht
(`#postfach?tasksource=<id>`); eine gelöschte Nachricht meldet dieselbe
offene Hinweiszeile wie bei Notizen.

Die Eventfilter zeigen keine technische Zeitzonenzeile; Zeiträume verwenden weiterhin die konfigurierte Geschäftszeitzone.

Bei der Ressourcenzuweisung stehen Belegungsprüfung und die unverbindliche Vormerkung im Vordergrund; technische Zeitzonendetails bleiben der Oberfläche fern.

Die Angebotsanlage in Event-Dateien ist ein natives, zunächst geschlossenes Disclosure; die Vorlagenwahl und das Anlegen erscheinen nach bewusstem Öffnen. Nach dem Schließen eines neu angelegten Blankoentwurfs kehrt der Fokus zum Disclosure zurück.

Geschäftsdokumente stehen im Dateienbereich des Events vor der Dateibibliothek; beide bleiben erreichbar.

### Globale Dokumentliste (UI-01.2)

Die Dokumentroute liegt direkt auf `canvas`. Ab 1280 px stehen die Filter
links neben der Tabelle und beginnen auf Höhe ihres Kopfes. Nur die
Eingabefelder erhalten ihre eigene Feldfläche. Der Tabellenkopf nutzt
`table-surface`, Zeilen laufen mit einem unteren `border` über die Breite.
Unterhalb des Breakpoints öffnet der Filterknopf den vorhandenen Dialog.
Breite Tabellen scrollen innerhalb ihres Listenbereichs. Die Dokumenttabelle
ist als Region benannt und mit sichtbarem Fokus per Tab erreichbar. Die
Pfeiltasten scrollen den Bereich horizontal. Auf Mobilbreite
erhält die Dokumentspalte mindestens 8rem für Titel und Belegnummer.

### Kopf im Dokumenteditor (DOC-UX-04.1)

Der Dokumentkopf hält den Titel links und „Schließen“ rechts in einer
Rasterzeile. Lange Titel können umbrechen. Eine dünne Trennlinie verwendet
den Rahmenfarbwert des aktiven Themes. Die Schaltfläche ist mindestens 44 px
hoch und trägt den zugänglichen Namen „Bearbeitung schließen“.

### Positionsfelder im Dokumenteditor (DOC-PRODUCT-01.1, geändert EDITOR-LAYOUT-01)

Die Feldgruppe nutzt die verfügbare Breite der Positionsliste und bricht um,
statt Felder zu quetschen: Beschreibung, Preis und Rabattblock spannen zwei
Spalten, die übrigen Felder füllen ein `auto-fit`-Raster mit mindestens
9rem Feldbreite; ab 44rem Positionslistenbreite stehen die Aktionen rechts.
Beschriftungen bleiben vollständig sichtbar (keine Ellipse an Labels), Werte
dürfen umbrechen. Jeder Rabatt ist EIN Zahlenfeld mit kompaktem
Prozent-/Euro-Select daneben („Rabattart“); der gespeicherte Wert der jeweils
anderen Einheit bleibt erhalten und wird vom Wechsel nicht verfälscht.
Darunter stapeln sich die Felder. Eingaben behalten mindestens 44px Höhe und
die Tab-Reihenfolge folgt dem Formular. Die Zeilenaktionen der Position stehen
seit EDITOR-VISUAL-02 als EIN Menü am rechten Ende der Kopfzeile (siehe
„Positionsaktionen“); unter den Eingaben bleibt nur der Infotext.

### Dokument am Handy bearbeiten (EDITOR-MOBILE-02)

Im Dokumenteditor ist unter 44rem jede Position eine Zeile: Name, Menge,
Einzelpreis, Steuersatz, ein vorhandener Rabatt und „Optional“. Ein Tipp öffnet
alle Felder auf einmal; die Feldknoten bleiben beim Zuklappen bestehen. Eine
Position mit einem Fehler lässt sich nicht zuklappen, und eine Korrektur klappt
sie nie von selbst zu. Neue Positionen öffnen sich. Gerechnet wird in der Zeile
nichts.

Summe, „Vorschau“ und „Speichern“ stehen in einer Leiste am unteren Bildrand.
Solange die neue Summe noch berechnet wird, heißt die alte „Gespeichert“.
Erfolg und Fehler des Speicherns erscheinen in dieser Leiste. Sie ersetzt
während der Bearbeitung die feste Bereichsnavigation des Events; zurück führt
„Dateien“ im Kopf. Ab 44rem ist der Editor unverändert.

### Mobiles Akkordion der Preisfelder (EDITOR-MOBILE-01)

Gilt seit EDITOR-MOBILE-02 nur noch im Vorlageneditor. Unterhalb von 44rem
Viewportbreite – derselbe Schwellwert, an dem das Feldraster
zuletzt umbricht – fasst je Position ein natives `<details>` die fünf
Werteingaben zusammen: Menge, Einheit, Einzelpreis, Steuer, Rabattart und
Rabatt. Die Positionsüberschrift mit ihrer Icon-Gruppe und die Beschreibung
bleiben sofort sichtbar; der Brutto/Netto-Schalter der Kopfzeile bleibt
außerhalb der Gruppe und damit immer sichtbar; Produkt und Beschreibung stehen
im Vorlageneditor ebenfalls außerhalb der Gruppe. Die Summary heißt „Preis und
Rabatt“ und zeigt die getippten Werte als knappe Vorschau
(„1 Tag · 100,00 € · 19 %“), damit die Position auch zugeklappt lesbar bleibt.
Sie ist mindestens 48px hoch, per Enter/Leertaste bedienbar und die Felder
folgen ihr in natürlicher Reihenfolge. Die Gruppe startet zugeklappt; ein Feld
mit `aria-invalid` hält sie offen, und nach dem Aufklappen bleibt sie bis zur
bewussten Bedienung der Summary offen – kein Zuklappen bei Blur, kein Remount
und kein Wertverlust. Ab 44rem ist die Summary `display: none`, die Gruppe ist
immer offen; das DOM bleibt in beiden Breiten identisch. Gleiches Muster im
Vorlageneditor.

### Positionsaktionen (EDITOR-ACTIONS-01, geändert EDITOR-VISUAL-02)

Die Aktionen jeder Dokumentposition liegen in EINEM Menü am rechten Ende der
Positions-Kopfzeile (Bookitup-Parität, B37-Abweichung 1). Sichtbar ist nur der
ruhige Menüknopf „Aktionen für Position N“ (`tier-quiet-icon`, Dreipunkt-Symbol,
mindestens 44px, mit `aria-expanded` und `aria-controls`). Er öffnet die Gruppe
„Aktionen für Position N“ (`role="group"`, anfangs `hidden`) mit vier
beschrifteten Einträgen in dieser Reihenfolge: „Nach oben schieben“, „Nach unten
schieben“, „Als Produkt speichern“, „Position entfernen“. Die zugänglichen Namen
nennen die Zeile und enthalten den sichtbaren Text (axe-Regel
label-content-name-mismatch): „Position N nach oben schieben“, „Position N nach
unten schieben“, „Position N als Produkt speichern“ und „Position N: Position
entfernen“. An den Listenenden bleibt der jeweilige Eintrag `aria-disabled`;
während Laden und Speichern ist die ganze Gruppe deaktiviert wie zuvor.

Nach jeder Aktion schließt die Gruppe und der Fokus kehrt zum Menüknopf zurück
(Haus-Muster der Vorlagenzeilen). Escape schließt nur das Menü, nicht den Editor.
Die Gruppe öffnet im Fluss der Kopfzeile unter dem Knopf und nie als Overlay
über einem Feld; der Menüknopf steht in der Tab-Reihenfolge vor den Feldern,
bleibt im mobilen Akkordion außerhalb sichtbar und behält seine mindestens
44px große Trefferfläche. Drag & Drop der Position ist unverändert.

Der Eintrag „Position entfernen“ fragt vorher bewusst nach („Position N
entfernen?“, Abbrechen/Entfernen); Abbruch behält die Position und stellt den
Fokus auf den Menüknopf der Zeile zurück. Diese Löschform ist eigene Auslegung
(GOAL 21.11.2026): Beobachtet ist nur, dass die Referenz je Position ein Menü
führt (B37-Abweichung 1, manuelle Beobachtung 20.11.2026, kein REA-Beleg); ein
Löschmenüeintrag wurde nicht gesehen. Die Statuszeile der Produktanlage bleibt
als eigenes Feld im Zeilenkopf sichtbar, außerhalb des zugeklappten Menüs. Die
Feldreihe darunter folgt unverändert EDITOR-LAYOUT-01.

Zwischen „Position N“ und diesem Menüknopf steht seit EDITOR-VISUAL-01 der
Preisbasis-Schalter (Bookitup-Parität, B37-Abweichung 2): eine als „Preisbasis“
benannte Gruppe (`role="radiogroup"`) aus zwei nativen Radios „Brutto“ und
„Netto“ in derselben Zeile, nur an Preispositionen. Er ersetzt das frühere
„Preisbasis“-Select neben dem Einzelpreis; gespeicherter Wert, Umschaltlogik und
Berechnung bleiben unverändert, und der Wechsel verfälscht keinen bewegten
Betrag. Der Fokusrahmen folgt der allgemeinen Regel, die Ziele bleiben mindestens
32 px hoch.

### Position als Produkt (DOC-PRODUCT-01.6)

Jede Preisposition trägt in ihrem Zeilenmenü den ruhigen tertiären Eintrag „Als
Produkt speichern“ (zugänglicher Name „Position N als Produkt speichern“,
EDITOR-VISUAL-02). Er legt über den vorhandenen Produkt-POST einen Stammsatz an
(Name aus der Beschreibung, Beschreibung aus dem Infotext, Einheit, Preis mit
Preisgrundlage, Steuer; Menge und Rabatt sind bewusst keine Produktstammdaten).
Genau ein Auftrag je Geste; während der Laufzeit ist der Eintrag gesperrt. Unter
der Kopfzeile und außerhalb des zugeklappten Menüs steht die Statuszeile:
bestätigter Erfolg, bekannte Ablehnung als `alert` oder unklarer Ausgang mit der
eigenen Aktion „Bestand prüfen“ (nur lesender Abgleich; erst nach „nichts
gefunden“ ist ein neuer bewusster Klick möglich). Wertänderungen setzen
Erfolg/Fehler zurück, ein ungeklärter Auftrag bleibt gesperrt. Der
zugängliche Status bleibt damit auch bei geschlossenem Menü sichtbar. Keine neue
Farbe, kein Dialog, kein Remount. Der Vorlageneditor behält die Icon-Form
desselben Bausteins; beide teilen einen Zustand und senden nie zwei Anfragen.

### Bankverbindung im Dokumentlayout

Die Geschäftsfußzeile nutzt dieselben mehrzeiligen Felder für Textspalten und
Bankverbindung. Im PDF sitzen die linksbündigen Blöcke in drei oder vier gleich
breiten Spalten. Der PDF-Druck reserviert bei vier Spalten zusätzlichen Platz
für den Zeilenumbruch.

### Dokumentanlage-Dialog (DOC-UX-03, DOC-CREATE-02)

„Rechnung erstellen“ öffnet bei einem finalen Angebot denselben Dialog wie
bei einer Auftragsbestätigung. Der Quellbeleg ist vorausgewählt. Die neue
Rechnung zeigt das Angebot als verlinkten Ursprung.

Alle Erstellungswege eines Dokuments laufen über genau einen Auswahldialog in
der Event-Dokumentansicht: Angebot (Vorlage/Blanko), Auftragsbestätigung,
Anzahlungsrechnung, Rechnung, Schlussrechnung und Rechnungskorrektur
(Richtung Gutschrift/Lastschrift) sowie die Blankorechnung. Jeder Weg zeigt
nur zulässige, finalisierte Quellen dieses Events; ausgeschlossene Zwecke
(„bereits vorhanden“, „zurückgezogen“) werden knapp benannt statt versteckt.
Die Zeilenaktion öffnet vorausgewählten Dialog; Abbruch/Escape löst keinen
Request aus und gibt den Fokus zurück. Genau ein Auftrag je Geste; eine
unklare Antwort sperrt jede weitere Anlage bis zum ausdrücklichen
Listenabgleich. Die früheren Inline-Wege (Inline-Bestätigung, Inline-
Korrekturformular) sind im Dialog aufgegangen. Keine erfundene
Dubletten-Heuristik – die Server-Guards werden erklärend übernommen.

### Infotext im Dokumenteditor (DOC-TEXT-02)

Jede Position hat unter den Preis- und Mengenfeldern das beschriftete
Mehrzeilenfeld „Infotext (optional)“. Bei Katalogprodukten übernimmt es
die Produktbeschreibung. Das Feld belegt die verfügbare Positionsbreite
und folgt in der Tab-Reihenfolge auf „Position entfernen“. Beim Löschen
der Position entfällt ihr Infotext mit ihr. Ältere eigenständige
Infotextzeilen behalten ihr Feld „Text“ und ihre vorhandene Position im
Beleg. Die Finalisierung erfordert mindestens eine Leistungsposition.

### Positionsreihenfolge im Dokumenteditor (DOC-ORDER-01)

Der Griff an der Feldgruppenüberschrift verschiebt die ganze Zeile per
Maus. Die zulässige Zielzeile erhält den vorhandenen Fokusfarbwert.
Zwei beschriftete Pfeilaktionen mit je 44px Trefferfläche erlauben die
gleiche Sortierung per Tastatur und auf Touchgeräten. Der Fokus bleibt
beim gewählten Pfeil der verschobenen Zeile, auch an einer Listenbegrenzung.
Der Editor meldet die neue Zeilenstelle für assistive Technik. Zugehöriger
Infotext wandert mit der Position. Eigenständige Textzeilen sind ebenfalls
verschiebbar. Speichern übernimmt die Reihenfolge.

Optionale Positionen (DOC-OPTION-01): Positionsgruppen zeigen unter den Preisfeldern die native Checkbox „Optionale Position“ mit mindestens 44 px Trefferfläche. Ihr Zustand wird zusammen mit der Position gespeichert und verschoben. Die Summe zeigt den gespeicherten Serverwert.

### Bereiche der Eventakte (UI-PARITY-02, 25.11.2026)

Die Eventakte folgt Bookitups Aktengliederung (Screenshots vom 31.10. und 24.11.2026, Bildbeobachtung, kein REA-Beleg): **Details · Ressourcen · Dateien · E-Mails**. Notizen und Logbuch stehen unter Details, wie bei Bookitup: seit UI-PARITY-04 als Karten (`.event-detail-section`, gleiches Kartenkleid wie Termin/Allgemein, eigene Region, h4) in der Hauptspalte, Kontakt und Ort bleiben daneben. Ab 90rem: Termin Spalte 1, Allgemein Spalte 2, die Abschnitte darunter über beide, Seitenleiste Spalte 3 über die volle Höhe. „E-Mails“ beginnt mit der sekundären Aktion „Neue Mail schreiben“, darunter die Karte „Mailverlauf“ (MAIL-THREAD-02: gesendete und empfangene Mails; „Geplant“ und „Fehlgeschlagen“ nur, wenn es solche gibt) mit einer Ordnergruppe (`role="group"`, `aria-label="Ordner"`, `nav-action`-Knöpfe mit `aria-pressed`, aktiver Ordner fett) samt Anzahl je Ordner. Mobil bleibt die feste Bereichsleiste, jetzt mit vier gleich breiten Spalten.

Bis 600 px bleibt der Hintergrund der Bereichsleiste am Bildschirmrand. Die
44 px hohen Tippflächen sitzen 5 px über dem normalen Innenabstand bzw. dem
unteren Sicherheitsabstand des Geräts. Kurzmeldungen stehen darüber.

Der eingebettete Mail-Editor scrollt mit der Eventakte. Ein modaler Dialog
darüber sperrt das Scrollen im Hintergrund, bis er geschlossen wird.

### Fokus beim Öffnen eines Events

Beim Öffnen der Eventakte übernimmt die Eventregion den Fokus ohne Rahmen.
Der nächste Tab führt zu „Zurück“. Über „Event bearbeiten“ in der Liste übernimmt
das Formular den Fokus ohne Rahmen. Der nächste Tab führt zum Eventnamen.
In Eventakte und Mailansicht stehen Pfeil und Beschriftung mittig in derselben
Zeile. Schaltflächen, Formularfelder, Rich-Text-Felder und Eventlinks markieren
den Fokus innen. Aktionsgruppen lassen ihre Bedienelemente mit Abstand umbrechen.

### Finalisierte Dokumente bearbeiten

Bei abweichendem Event-Hauptkontakt zeigt der Rechnungseditor unter
„Kopfdaten und Einleitung“ eine Auswahl zur Übernahme des benannten Kontakts.
Die Auswahl wird zusammen mit den anderen Entwurfsänderungen gespeichert.

Bei jedem fertigen Dokument außer einer Korrektur und einem zurückgezogenen
Angebot warnt „Bearbeiten“ im Dialog „<Art> bereits finalisiert“ vor möglichem
vorherigem Versand (DOC-REV-02). „Trotzdem bearbeiten“ öffnet den regulären
Editor mit allen bisherigen Inhalten; darüber steht „Überarbeitung von <Art>
<Nummer>“ mit dem Link auf die bisherige Fassung. „Überarbeitung finalisieren“
stellt die neue Fassung unter derselben Nummer bereit. „Frühere Fassungen“ im
Bestätigungsdialog enthält die archivierten PDFs. „Abbrechen“ und Escape geben
den Fokus an die Zeile zurück. Bei Rechnungen, Anzahlungsrechnungen und
Auftragsbestätigungen führt „Korrigieren“ über die Richtungsauswahl zum Editor
des Korrekturentwurfs.

### Filterspalte der Dokumentübersicht

Ab 1280 px reserviert die aktive Dokumentroute den Platz für den festen
Filter direkt am Arbeitsbereich, neben der Navigation. Ein gemeinsamer Breitenwert steuert Filter und
Inhaltsabstand, auch beim Ein- oder Ausklappen der Navigation.

### Dokument bereitstellen (UI-PARITY-03, 25.11.2026)

Nach Bookitups Bereitstellen-Spalte (Screenshots vom 31.10./02.11.2026, Bildbeobachtung): die Zeilenaktion „Bereitstellen“ eines finalen Dokuments öffnet einen Formulardialog mit einer Aktionsspalte: Vorschau öffnen · An Buchhaltung senden · E-Mail an Kunden · Herunterladen, alle `secondary-action` mit 44px, Links im gleichen Knopfkleid. Hinweise (Vorschau im neuen Tab inklusive Drucken, fehlende Buchhaltungsadresse, Online-Freigabe nicht verfügbar) stehen in `muted` direkt an der Aktion. Seit UI-PARITY-06 steht das eingefrorene PDF als beschriftetes `iframe` („Vorschau <Art> <Nummer>“, Rahmen `--border`, Höhe `min(70dvh, 48rem)`, mobil `60dvh`) links, die Aktionsspalte ab `48rem` mit `15rem` rechts daneben, darunter einspaltig; der Dialog wächst dafür auf `min(100%, 64rem)`. „In neuem Tab öffnen“ bleibt als erste Aktion für Drucken und Browser ohne PDF-Anzeige. Nur diese PDF-Route darf vom eigenen Ursprung gerahmt werden.

Die Zeile in der Eventakte bietet „Bereitstellen“ für PDF und Versand. Der
Dialog schließt per Außenklick, Escape oder „Schließen“ und gibt den Fokus an
die Zeile zurück. Belegreferenzen in anderen Dokumenten öffnen weiterhin das
zugehörige PDF.

### Logbuch als Zeitleiste (UI-PARITY-05, 25.11.2026)

Nach Bookitups Logbuch: neuester Eintrag zuerst, je Eintrag der Text und darunter das Datum in `muted` (`0.85rem`, `tabular-nums`). Links eine neutrale Kreismarke (`0.65rem`, 2px `quiet-ink`, Fläche `surface`) auf einer 2px-Linie in `border`, die beim letzten Eintrag endet. Keine Statusfarben in der Zeitleiste.

### Logistik (DESIGN-59, Nr. 24)

Die Eventakte führt Abholung, Lieferung und Rückgabe als eigenen Bereich
hinter den Aufgaben. Je vereinbarter Art steht eine aufklappbare Zeile mit
Art, Zeitfenster, Ort und dem Textstatus „Offen"/„Erledigt" (`accent`); im
Aufgeklappten stehen Ansprechpartner, Reservierungskonflikte in `alert-ink`
und die Zubehör-Checkliste als ruhige Checkboxen. „Erledigt" folgt der
Checkliste; eine leere Checkliste behält das manuelle Flag. Fehlende Angaben
nennt der Zeilentext („Zeitfenster fehlt", „Ort fehlt"). Arten ohne Zeile
bieten „… vereinbaren"; das Formular nennt Zeitfenster, Ort, Kontakt und
Checkliste und bittet bei einem einseitigen Zeitfenster erneut. Alle Zeiten
rechnet die Oberfläche in die Mandantenzeitzone. Das Speichern einer
Vereinbarung verändert keine Reservierung. Bei 320 px bleibt das Formular
einspaltig und die Bereichsleiste ohne Quetschung bedienbar.

### Drucklayout-Freigaben (DESIGN-60, Nr. 25)

Die Sidebar führt neben der PRINT-01-Festlegung die Freigabe des
Drucklayouts: Die neueste Datei ist die aktive, mit Dateiname, Version,
Freigabezeile („Freigegeben von <E-Mail> am <Zeitpunkt>“ oder „Freigabe
ausstehend“) und Gerätestand („Auf Gerät geprüft am <Zeitpunkt>“ /
„Nicht auf Gerät geprüft“) sowie den ruhigen Aktionen „Freigeben“,
„Auf Gerät prüfen“ und „Gerätestand zurücknehmen“. Ältere Versionen stehen
zugeklappt unter „Verlauf (n)“, jede mit denselben Angaben und Aktionen.
Zeiten rechnet die Oberfläche in die Mandantenzeitzone; nur die
Fehlermeldung trägt `alert-ink`. Eine Freigabe wird nie geerbt: Eine neue
Datei zeigt „Freigabe ausstehend“, auch wenn eine ältere Version
freigegeben ist.

### Portal und Gästegalerie (DESIGN-61, Nr. 26)

Kundenportal und Gästegalerie bleiben klar getrennt: Jede Zeile nennt das
Publikum zuerst („Für Auftraggeber · Eckdaten, freigegebene Dokumente und
Online-Buchung“ in der Sidebar, „Für Gäste · nur die Fotos aus dem
Auftragsordner“ in der Fotokarte) und den Freigabestand mit Ablaufdatum.
Die Vorschau („Öffnen“ im neuen Tab, `rel="noopener noreferrer"`) steht vor
dem Teilen; „Link kopieren“ erscheint erst bei gültigem Zugriff
(`published`), ein gesperrter oder abgelaufener Link ist keine Kopieroption.
Erneuern und Sperren benennen ihre Folge im Bestätigungstext bzw. in der
Statuszeile. Die Gästegalerie zeigt nie Dokumente, Verträge oder Rechnungen.

### Auftragsordner (DESIGN-62, Nr. 27)

Die Karte „Auftragsordner" zeigt genau eine Zustandszeile zum aktuellen
Stand: den kopierbaren NAS-Pfad mit „Pfad kopieren" (bei verweigerter
Clipboard-Nutzung wird der Pfad markiert), „Wird vorbereitet" für eine
berechtigte Buchung ohne Ordner oder „Status unbekannt" mit „Erneut prüfen"
bei Ladefehler. Der Hinweis nennt die NAS-Arbeitskopie als getrennt von
Bibliothek und Kundenfreigabe; ohne Ordner und ohne bestätigten Grund
bleibt die Karte verborgen.

### Kalender und Sperrzeiten (DESIGN-63, Nr. 28)

Die Ressourcen-Zeitleiste bietet am gewählten Tag je aktiver Einheit
„Sperrzeit vorbereiten": Einheit und Tageszeitraum gehen als einmalige
Übergabe an die vorhandene Sperrverwaltung, die sich dabei selbst öffnet und
den Zeitraum editierbar übernimmt – ohne erneute Eingabe von Einheit und
Datum. Das Formular führt die Überschneidungen am Zeitraum, bevor
„Zeitraum sperren" schreibt: harte Überschneidungen (Gebucht, Sperre) nennt
Titel und Zeitraum und bleibt eine Ablehnung durch den Speicherversuch,
weiche Überschneidungen mit Vormerkungen erklären die sichtbare
Konfliktnachricht. Der Kalender behält Datum und Ansicht über den
Round-Trip; Randzeiten folgen dem halboffenen Constraint.

### Event löschen und wiederherstellen (DESIGN-64, Nr. 29)

„Event löschen“ in der Akte und „Event wiederherstellen“ in den
entfernten Events sind keine Sofortaktionen mehr: Der Knopf öffnet je
einen Bestätigungsdialog (`ModalDialog` mit `form-dialog`-Klasse), der
den betroffenen Eintrag mit Status nennt (beim Wiederherstellen auch
das Entferndatum), die konkreten Folgen auflistet – bei der Löschung:
aktive Ressourcen werden freigegeben, finale Dokumente und Historie
bleiben erhalten, frühere Buchungen werden nicht reaktiviert – und
den Folgeschritt zeigt (Wiederherstellung über „Entfernte Events
anzeigen“). „Abbrechen“ verwirft ohne Wirkung, der Bestätigungsknopf
heißt wie die Aktion. Nach einer bestätigten Wiederherstellung bietet
die Liste „Ressourcen prüfen“ an: der Knopf öffnet die Akte direkt im
Bereich „Ressourcen“. `window.confirm` ist aus beiden Pfaden
entfernt; ungespeicherte Entwürfe sperren den Löschknopf weiterhin.

Der Löschdialog im Produktkatalog und der Dialog „Position entfernen“ im
Entwurfs-Editor trennen die beiden Entfernungsorte klar: Ein Produkt aus
dem Katalog zu löschen, entfernt es ohne UI-Weg zurückholbar, bestehende
Dokument- und Vorlagenpositionen behalten aber ihre Referenz und ihre
gespeicherten Werte; eine Position aus dem Event-Entwurf zu entfernen
lässt den Produktkatalog unberührt – Produkte werden dort archiviert oder
gelöscht, nicht hier. Da `b266526` genutzte Produkte regulär entfernt, ist
der tote `product_in_use`-Zweig im `ProductPanel` entfallen.

Die Datei-Archivierung folgt demselben Muster: Der Zeilenknopf öffnet den
Dialog „Datei archivieren“, der die betroffene Datei nennt und ihre Folgen
sagt – als archiviert markiert, über die Oberfläche nicht wiederherstellbar,
für die Bibliothek danach nicht mehr downloadbar; bestehende
Eventzuordnungen bleiben bestehen, neue sind nicht möglich. Irreversible
Aktionen (Datei-Archiv, Produkt-Löschung) bieten kein „Rückgängig“ an;
Rückgängig gibt es nur bei tatsächlich reversiblen Aktionen (Liste unter
UNDO-01) – beidseitige Tests fixen die Regel.

## Bookitup-Angleichung (UI-BKP, 25.11.2026)

Gemessene Werte und Abweichungen stehen im
[Laufzeitabgleich](../../docs/bookitup-parity/ui-runtime-2026-11-25.md). Seit
UI-BKP-01 gilt die Bookitup-Palette statt der früheren grünen Akzentfarbe
(Betreiberentscheidung 25.11.2026); BKP005 ist damit abgelöst. Bewusst
abweichend: Tippflächen 44 px statt 36 px, Grautöne für Text und
Bedienelementgrenzen auf WCAG AA abgedunkelt, Statustext auf getönten
Filterzeilen in dunklerer Statusfarbe. Eventliste (UI-BKP-02): Karten ohne
Aktionssymbole, Aktionen im ⋯-Zeilenmenü (`.row-menu`, ein Knopf mit per
CSS verborgenem Panel, damit 500 Karten schnell bleiben), Status als
Mehrfachauswahl mit Markierungsbalken und getönter Zeile. Dokumentübersicht
(UI-BKP-05): Dokumentart als Listenzeilen, Status als Segmentschalter
(`.files-segments`), Fristetikett `.files-due[data-tone]` (open/ok/late; „late“
vollflächig rot mit Flächenfarbe als Schrift für AA in beiden Modi),
Event-Pille `.files-event-pill[data-status]`, Zeilenmenü als natives Popover
(`popover="auto"`, Anker über `--menu-anchor`), damit die scrollende Tabelle
es nicht abschneidet; Licht-Ausblenden und Escape liefert der Browser. Eventakte
(UI-BKP-03): `.event-record-layout` mit Aktenspalte `.event-record-side`
(13,5rem, ab 64rem, klebt oben) und `.event-record-body`; seltene Aktionen
`.event-record-actions` als Textlinks am Fuß der Spalte, unter 64rem per
`order` unter dem Arbeitsbereich. Kartenraster ab 90rem: Felder links über
zwei Zeilen, Allgemein und `.event-detail-stack` (Notizen, Logbuch) in der
Mitte, `.event-detail-aside` rechts; Mitte weiß mit 1-px-Linie, rechts ohne
Linie mit `--shadow-aside`; Kartentitel 18/700. „Dateien“ der Akte: `.document-card` weiß
mit Linie, `.document-state[data-state]` als Etikett (final grün getönt),
Aktionen in `.document-list .document-actions` als ruhige Textknöpfe.
⋯-Knöpfe nutzen das gezeichnete Drei-Punkte-SVG, nie ein Textzeichen. Dokumenteditor (UI-BKP-06a): `.offer-draft-position` als graue Karte
(`--status-surface`), „Positionen“-Überschrift als dunkler Balken (`--ink`
auf `--surface`), `.offer-draft-totals` rechtsbündig mit Gesamtbetrag 18/700
über einer Linie. Gesamtrahmen (UI-BKP-08): `--rail-width` 3,75rem (eingeklappt) bzw. 15rem;
die Kontextspalten `.event-context` (ab 1024 px) und `.files-context` (ab
1280 px) stehen `position: fixed` mit 17,125rem Breite neben der Leiste, nur
wenn ihre `.workspace-page` sichtbar ist; Spaltentitel `.context-title` ist
rein visuell (`aria-hidden`), die h1 bleibt die einzige Seitenüberschrift.

### Reservierungssimulation im Entwurf (DESIGN-65, Nr. 30)

Jede Produktposition im Angebot-Entwurf nennt „Reserviert bei: …“ direkt in
der Zeile: die verknüpften Ressourcennamen, kommagetrennt, plus „je
<Menge> <Einheit>“ aus den Angaben der Position; optionale Positionen tragen
„– bleibt optional“ dahinter. Die Verknüpfungen kommen aus `resources` je
Produkt der Katalogliste; der Katalog lädt proaktiv, sobald der Entwurf
Produktpositionen trägt, sonst bleibt der Picker bedarfsgesteuert. Der Knopf
„Beispiel prüfen“ im Kopf der Positionen öffnet den Lese-Dialog
(`ModalDialog`): Er fragt `GET /api/v1/documents/:id/reservation-simulation`
für den **gespeicherten** Entwurf und benennt je Ressource „X nötig, Y frei –
Z fehlt“ bzw. „ gedeckt“, optionale Positionen und Produktpositionen ohne
Ressource als offene Entscheidung. Bei fehlendem Eventdatum oder inaktivem
Event erklärt der Dialog den Grund; reserviert, taskt und auditiert nichts.
Ungespeicherte Änderungen sperren den Knopf mit dem Hinweis
„Änderungen zuerst speichern“.

### Veröffentlichungsprüfung der Kontaktformulare (DESIGN-66, Nr. 31)

„Veröffentlichen“ in der Hinweisleiste der Kontaktformulare öffnet nicht mehr
direkt, sondern den Dialog „Änderungen vor der Veröffentlichung“. Er lädt
leseend `GET /api/v1/inquiry-forms/:id/changes` und listet je Layout-Element
„Neu/Geändert/Entfernt: <Bezeichnung> – <geänderte Angaben>“ (Pflicht,
Bedingung, Bezeichnung, Platzhalter, Optionen, Breite, Typ, Text); ohne
Veröffentlichung vergleicht er gegen das Standardformular. Kein Eintrag heißt
„Keine Feldänderungen.“; ein scheiternder Vergleich nennt den Fehler im Dialog
und lässt die bewusste Bestätigung trotzdem zu. Aufklappbar folgt das fiktive
Beispiel „Weg bis zur Eventübernahme“ mit dem Zielfeld jeder Beispielantwort
(Kontakt, Eventdatum, Ort, Paketwunsch, Beschreibung) oder „Nur im Original
(vollständige Anfrage)“ für zu lange Antworten; es sendet, reserviert und
speichert nichts. „Abbrechen“ und der Hintergrund verwerfen; die
Veröffentlichung bleibt die eigene, explizite Aktion im Dialog.

### Einstellungssuche mit Zielen (DESIGN-67, Nr. 32)

Die Einstellungssuche kennt neben Flächen auch konkrete Ziele: Mailkonten und
Signaturen (E-Mail), Absenderlogo (Dokument-Layout), Fristen
(Dokument-Vorlagen) und Steuersatz (Mehrwertsteuer), jeweils mit Synonymen wie
Signatur, Absendermail oder USt. Jeder Zieltreffer zeigt „Ziel“ mit seinem
Bereich als Zweitzeile und ersetzt den nackten Flächentreffer derselben Seite;
die leere Anfrage bleibt die schlichte Flächenliste. Gesucht wird nur in diesen
bekannten Begriffen. Die Auswahl steuert die Zielstelle an: Der Treffer führt
auf `#<Bereich>?ziel=<Anker>`, die Zielsektive wird sichtbar gescrollt und
fokussiert (`tabindex="-1"` auf den Anker); dieselbe Adresse funktioniert direkt
im Adressfeld, der Zurück-Schritt trifft die vorige Zielstelle wieder, und
ungespeicherte Änderungen fragt der vorhandene Navigations-Guard vor dem
Weiterwechsel ab.

### Importbericht nach Ursache (DESIGN-68, Nr. 33)

Der Importbericht gruppiert Fehler und Hinweise im Probelauf je Ursache: die
Gruppenüberschrift nennt den Grund (bestehende Meldungstexte wie „Termin
fehlt“) mit Anzahl, darunter-listen die betroffenen Zeilen mit Abschnitt,
Zeilennummer und Feldbezeichnung. Unter „Fehler“ nennt ein Korrekturhinweis den
Weg (Zeilen in der Quelldatei berichtigen, Vorschau erneut prüfen). Die
Mengen-Tabelle und die Statuszuordnung der Events bleiben unverändert; der
Bericht listet weiterhin keine Eingangsinhalte. Nach einer erfolgreichen
Übernahme nimmt die Ressourcen-Prüfliste („Importbestand und
Ressourcen-Prüfliste“) sichtbaren Platz ein und erhält den Fokus, damit die
offenen Bestandszusagen sofort ins Auge fallen; eine zweite Übernahme bleibt
eine eigene, ausdrücklich bestätigte Aktion.

Der Datenexport nennt den tatsächlichen Umfang: Jeder Download-Link zeigt die
Bestandszahl („Der Export enthält 3 Kontakte.“), sobald der entsprechende
Listen-Endpunkt den gesamten Bestand bestätigt; ohne belastbare Antwort bleibt
die Zahl weg und der Hinweistext „unabhängig von gesetzten Filtern“ trägt den
Umfang allein.

### Sperren bestätigt (DESIGN-69, Nr. 34)

„Sperren“ neben einem freigegebenen Konto öffnet denselben Bestätigungsdialog
wie eine Positionslöschung: Die Überschrift nennt das Zielkonto, der Text die
Wirkung (alle Sitzungen enden sofort) und den Folgeschritt (Freigabe jederzeit
wieder erteilbar). „Abbrechen“ trägt den Erstfokus und verändert nichts; erst
die Bestätigung sendet den Sperraufrag mit CSRF. „Freigeben“ bleibt direkt,
weil es keine Sitzung beendet.

### Kalender-Abos: Widerruf und Erneuerung bestätigt (DESIGN-69, Nr. 34)

„Abo widerrufen“ und „Link erneuern“ öffnen denselben Bestätigungsdialog:
Überschrift und Text nennen die Wirkung (Link sofort ungültig; bereits
heruntergeladene Kalendereinträge können verbleiben) und den Folgeschritt
(neuen Link im Kalenderclient ersetzen). Abbrechen verändert nichts. Der neue
Kalenderlink bekommt eine Kopier-Aktion („Link kopieren“, mit ehrlichem
Hinweis, wenn die Zwischenablage nicht verfügbar ist); die Meldung nach der
Erneuerung nennt den abgelösten Link ausdrücklich als ungültig.

### Hauptkontakt aus dem Event anlegen (DESIGN-71, Nutzerwunsch 18.12.2026)

Im Event-Record („Kontakte bearbeiten") bietet die Hauptkontakt-Auswahl dieselbe
Anlage wie die Eventanlage: „Neuen Kunden anlegen" öffnet das einzige
Kontaktformular (`ContactDialog`) im Anlegen-Modus. Gespeicherte Kontakte –
auch ein vorhandener Dubletten-Treffer („Bestehenden Kontakt verwenden") –
werden sofort als Hauptkontakt zugeordnet und über den bestehenden
Inline-Speicherweg gesichert; eine Statusmeldung nennt den Ausgang. Keine
zweite Validierung, kein zweiter Dialog-Stapel. Die Statusmeldung beschreibt
den Zustand der Zuordnung: Sobald danach ein anderer Hauptkontakt gewählt
oder entfernt wird, verschwindet sie (DESIGN-72, NN/g: Sichtbarkeit des
Systemzustands).

Jeder Eintrag der Ressourcen-Prüfliste nennt seine Aktionsstufe: der
„Ressourcen prüfen"-Button ist `secondary-action` wie der Nachbar-Download,
damit mehrere Zusagen keine Primary-Wand bilden (DESIGN-73, H036).

Der einmal sichtbare Kalenderlink markiert sich beim Fokus vollständig, damit
Kopieren ohne manuelles Markieren funktioniert; der Kopier-Button bleibt der
Schnellweg (DESIGN-74).

Erneut-laden-Buttons sind ausnahmslos `tertiary-action` – auch die
Vorschau- und Originalanfrage-Retries nennen damit ihre ruhige Stufe wie der
Rest der Verwaltung (DESIGN-75, H036). Der Ordnerstatus folgt derselben
Trennung: „Pfad kopieren" ist `secondary-action` wie die Kalender-Kopier-
Aktion, „Erneut prüfen" ist `tertiary-action` wie jeder Retry (DESIGN-76).

Auch der Termin-Retry „Erneut prüfen" im Inline-Editor nennt damit seine
Stufe (DESIGN-77). Ausnahme, bewusst nicht leise: der Recovery-Button
„Serverstand prüfen und Eingaben verwerfen" ist im Fehlerzustand die
einzige sichtbare Aktion und muss bewusst ausgelöst werden.

Destruktive Aktionen bestätigen im Dialog: Nach dem UX-Audit am 19.12.2026
nutzt auch die Telegram-Deaktivierung das `PositionRemoveDialog`-Muster
(Ziel, Wirkung, Folgeschritt; „Abbrechen" ist die sichere Wahl) – wie Sperren
und Kalenderlink-Erneuerung (DESIGN-78).

### Statuszeile und Inhaltsfarben (DESIGN-79)

Jedes Panel meldet seinen Zustand über `StatusLine`: ein normaler Durchlauf
ist ein politischer `status`, ein Fehl- oder Unsicherheitszustand ein `alert`.
Die 33 Stellen der Verwaltung nutzen damit einen ARIA-Vertrag statt
eigener Wiederholung.

Bewusste Ausnahme für den Farbdetektor: Die Hex-Werte in
`InquiryFormsPanel` sind die kundenseitigen Formularthemen der
Vorschau (Inhalt), die `fontFamily`-Werte in `DocumentLayoutPanel` sind
Dokumentlayout-Einstellungen – beides ist kein Verwaltungs-Chrome und
gehört daher nicht in die Design-System-Palette.

Die Einstellungsfläche ist im Browser-Test sichtbar geprüft: der
Look-Spec `settings-look.spec.ts` hält Theme, Breite, Axe-Konformität und
den Dialog-Weg (Escape lässt die Konfiguration unverändert) fest
(DESIGN-80).

Große Flächen lassen sich in abnehmbare Einheiten zerlegen: die
reinen Dokumenthilfen von `EventDocuments.tsx` (Zeilen-/Zahlungs-Typen,
Meldungstexte, Icons, `PaymentPreview`) liegen in
`event-documents-support.tsx`; die Panel-Logik bleibt in der
Hauptdatei und behält ihre Exportverträge (DESIGN-81). Dasselbe Muster
trägt `offer-draft-support.tsx` für Entwurfs-Typen, Wertsumpfung,
Prüftexte und Positionszeilen-Aktionen (DESIGN-82) sowie
`document-templates-support.tsx` für Vorlagen-Typen, Labels,
Filter-Matching und den Platzhalter-Picker (DESIGN-83).

Der Browser der Look-Tests läuft mit `locale: 'de-DE'` und
`timezoneId: 'Europe/Berlin'`: Screenshots zeigen Datums- und
Zeitfelder im Format des Betreibers (`12.07.2031, 18:00`), der
Contract-Test `browser-locale.spec.ts` hält dies fest (DESIGN-94).

### Eventakte als Überblick (DESIGN-85, UX-Review Nr. 37)

Die Eventakte öffnet sich als Überblick: Termin, Status, Kunde (mit
Anruf- und Mail-Verbindung), wirksamer Ort mit Navigation und Paket
stehen als kompakte Definitionsliste zuerst. Jeder Wert ist eine ruhige
Aktion (`tertiary-action`-Stufe, linkhafte Darstellung über
`.overview-value`) und öffnet genau sein eigenes Feld. Das Formular
„Eventstammdaten direkt bearbeiten“ bleibt bis zu „Alle Angaben
bearbeiten“ geschlossen – bewusster Schritt statt immer offenes
Formular. Der Ort-Wert
zeigt wie BKP013.1 den wirksamen Ort; ein gespeicherter Name hinter
einem Override tritt nirgends im Überblick zutage. Mockup vom Betreiber
am 19.12.2026 freigegeben.

### Status ohne eigenen Speichern-Knopf (DESIGN-86, UX-Review Nr. 38)

Der Status steht als Segmentreihe (`role="group"`, je Status eine
`tertiary-action`-Stufe mit farbigem Punkt) und speichert per Klick wie
die übrigen Felder – ein Speichermodell in der Eventakte. Der gedrückte
Zustand folgt dem eigenen State des Events, sonst dem ersten State seiner
Basis (`activeState`) – dieselbe Ableitung wie das Kopf-Label und die
frühere Select-Vorauswahl. Nur Wechsel
mit Reservierungswirkung (Ziel oder Quelle „Gebucht"/„Abgesagt") öffnen
vorher den Folgen-Dialog „Statuswechsel bestätigen"; Abbrechen lässt den
alten Status stehen, der Dialog fragt bei „Abgesagt" den Absagegrund ab.
Der Gespeichert-Zustand erscheint am Feld (`InlineSaveState`,
DESIGN-41-Muster). Damit löst sich die frühere Statusauswahl mit
eigenem „Status speichern"-Knopf auf; der TASKS-03-Fokus springt weiter
auf das gewünschte Segment und der Betreiber bestätigt es mit einem Klick.

### Ein Hinweis je Abschnitt (DESIGN-87, UX-Review Nr. 39)

Ein Abschnitt zeigt im Ruhezustand höchstens einen dauerhaft sichtbaren
Hinweis. Hinweise zu Folgen – Reservierung, Versand, Löschen,
Unveränderlichkeit, Datenschutz – bleiben sichtbar. Hinweise, die nur die
Sonderwerte eines einzelnen Feldes erklären (etwa „0 = ohne Gültigkeit"),
tragen die Klasse `hint-focus` und erscheinen erst, während ihr Feld Fokus
hat: `label:focus-within + .hint-focus` macht sie sichtbar, ohne den Text
aus dem Markup oder für Screenreader zu verlieren. Versteckt wird per
`visibility`, nicht per `display`: Der reservierte Platz hält das Layout
stabil, damit ein Klick auf eine Schaltfläche unter dem Feld (etwa
„Fristen speichern") den Knopf nicht mitten im Klick wegspringt. Füllsätze
ohne Folge- und Semantikwert entfallen ganz.

### Karten der Eventakte nach Phase (DESIGN-88, UX-Review Nr. 40)

Die Seitenleiste der Eventakte zeigt nur, was in der Phase des Events zählt:
Anfrage/Option ruhend Kontakt und Ort; gebucht zusätzlich Kundenportal,
Drucklayout und Auftragsordner; nach dem Event führt der Auftragsordner,
weil seine Fotos und die Gästegalerie jetzt zählen. Das Kundenportal der
Planungsphase klappt unter „Weitere Bereiche" auf und bleibt erreichbar –
nie verschwindet eine Funktion. Drucklayout und Auftragsordner verstecken sich
selbst, solange sie keine Inhalte oder offenen Probleme tragen, eine Karte
mit Inhalt bleibt also immer sichtbar. Die Phase leitet sich aus Basisstatus
und Eventdatum ab (`event-phase.ts`); Logistik bleibt Navigationsbereich
und ist in jeder Phase erreichbar.

### Arbeitskontext zurück zum Treffer (DESIGN-70, Nr. 35)

Suche → Event und Suche → Kontakt kehren per Browser-Zurück und Tastatur an
denselben Treffer zurück: Der URL-State trägt den Filter (`?q=`) und die
Scrollposition überleben das Öffnen der Details bereits. Die Fokus-Rückkehr
holt das Panel nach: Beim Öffnen merkt sich `EventPanel` und `ContactPanel`
den Treffer-Link und setzt den Fokus dorthin zurück, sobald die Details den
Hash verlassen – derselbe Weg wie die eigene „Zurück"-Aktion. Bleibt der
Treffer weg (gelöschter Eintrag), bleibt die nutzbare Liste stehen.

### Postfach

Die Ordnernavigation steht auf breiten Bildschirmen links neben Liste und
Lesebereich. Auf kleinen Bildschirmen öffnet die gewählte Nachricht einen
eigenen Lesebereich. Über „Zurück“ gelangt der Tastaturfokus zum ausgelösten
Listeneintrag. Die Ansicht nutzt die bestehenden Formular-, Fokus- und
Snackbarmuster in beiden Farbschemata.

### Kontaktformulare (FORM-01, 04.12.2026)

Wie Bookitup: Liste, dann Brotkrume und horizontale Bereichsreiter
(Einstellungen, Formular, Webseitenansicht) mit Unterstrich in Akzentfarbe.
Die Einstellungen sind eine Spalte; jede Stilgruppe (Formular, Feld,
Absendebutton) zeigt rechts eine mitlaufende Vorschau, unter 48rem darunter.
Farben sind native Farbwähler mit „Keine“ (Schachbrettfeld). Vorschauen
(`.inquiry-site`) tragen die Farben der Website über `--site-*`-Variablen und
bleiben in hellem und dunklem Admin-Theme gleich.
FORM-02 ersetzt den Hinweistext unter den Reitern durch eine Hinweisleiste
(`.inquiry-publish`): ruhig (`--status-surface`) für den zugestellten Stand,
hervorgehoben (`--selected-surface`) mit „Veröffentlichen“, solange nichts
veröffentlicht ist oder Änderungen vorliegen. Bei ungespeicherten Änderungen
ist der Button gesperrt und nennt den Grund.
FORM-03 macht den Bereich Formular zum Baukasten (`.inquiry-builder`): oben
zwei Werkzeuge (Element hinzufügen, Vorgefertigtes Layout) je mit Auswahl und
Button, darunter eine Liste flacher Zeilen mit Griff (nur bei feinem Zeiger),
Titel, grauer Zusammenfassung und festen Aktionsplätzen (↑, ↓, Bearbeiten,
Entfernen). Nicht nutzbare Pfeile bleiben als Platz unsichtbar, damit die
Spalten bündig sind; geschützte Felder haben kein Entfernen. Bearbeiten klappt
das Element innerhalb seiner Zeile auf.

DESIGN-37 führt die Ressourcenauswahl der Eventakte als flache Liste.
Buchungsstatus und Eventzeitraum stehen vor der Auswahl. Jede Einheit zeigt
ihren Zustand, abweichende Puffer und einen gewählten eigenen Zeitraum.
Zeitraum & Details öffnet die einzelnen Zeitfelder und die Verfügbarkeitsprüfung.
Die Speicherleiste bleibt oberhalb der mobilen Navigation erreichbar.
Auswahl und Statuswechsel erhalten die Prüfung. Zeitänderungen markieren die
betroffene Einheit, Änderungen am importierten Eventtermin alle Einheiten.

DESIGN-38 stellt die Ablage in der Eventakte direkt über der Dateiliste bereit.
Die Fläche unterstützt Ablegen und eine native Mehrfachauswahl. Jede Datei
zeigt ihren eigenen Status. Wiederholungen verwenden dieselbe Übertragungskennung.
Die Bibliothekszuordnung bleibt als aufklappbare Nebenaktion erreichbar.
Eventdateien bleiben als ungeprüft gekennzeichnet.

- **DESIGN-39 · Auswahl von Mail-Anhängen:** Die Büroklammer öffnet eine
  durchsuchbare Auswahl. „Dieses Event“ steht vor „Bibliothek“. Datum und
  Dateigröße unterscheiden gleichnamige Dateien. Einzelne Dateien lassen sich
  direkt anhängen, mehrere werden markiert und gemeinsam übernommen. Während
  einer Auswahl sind Direktwahl und Computer-Upload nicht verfügbar. Abbrechen
  verwirft die Markierung. Das Dokument-PDF bleibt in der Anhangsliste sichtbar.
  Auf schmalen Bildschirmen sitzt die Auswahl am unteren Rand mit erreichbarer
  Abschlussleiste. Die Fläche scrollt gemeinsam. Fehler beim Laden einer
  Quelle werden separat angezeigt.

- **DESIGN-40 · Uploads in der Eventmail:** Jede lokale Datei zeigt ihren
  eigenen Status. Fehler lassen sich einzeln entfernen, unklare oder vorübergehend
  fehlgeschlagene Uploads mit derselben Auftragskennung wiederholen. Versand
  und Entwurf bleiben bis zur Klärung gesperrt. Die Summe umfasst bekannte
  Dateigrößen, die Größen erzeugter PDFs bleiben als unbekannt gekennzeichnet.
  Status und Aktionen umbrechen auf schmalen Bildschirmen.

- **DESIGN-41 · Direkte Änderungen:** Neben Kontakt- und Eventfeldern stehen
  offene, laufende, bestätigte und prüfbedürftige Eingaben. Ein neuer Entwurf
  bleibt offen, auch wenn eine frühere Speicherung bestätigt wird. Escape
  verwirft die aktuelle Eingabe. Bei unklarer Speicherung bleibt sie zum
  Kopieren erhalten; der Serverstand wird ausdrücklich geprüft. Notizen
  verwenden „Änderungen speichern“ und „Abbrechen“.

- **DESIGN-42 · Belegvorschau:** Bei gültigen Änderungen bieten Kopf und
  Fuß „Speichern und Vorschau“. Der Gesamtbetrag kennzeichnet offene Eingaben
  und ausgeschlossene Optionen. Die Vorschau öffnet erst nach bestätigtem
  Speichern und Versionsprüfung. Bei einem Konflikt bleiben Eingaben erhalten.
  Ein Vorschaufehler lässt sich ohne erneutes Speichern wiederholen. Die
  Bearbeitungsposition bleibt beim Zurückkehren erhalten. Es wird kein Beleg
  finalisiert.

- **DESIGN-43 · Abläufe:** Die Schrittübersicht zeigt Titel und Frist. Ein
  Schalter öffnet jeweils einen Editor und gibt seinen Zustand an assistive
  Technik weiter. Ungültige Schritte öffnen beim Speichern automatisch.
  „Auswirkungen prüfen“ berechnet die Änderungen bestehender offener Aufgaben
  und zeigt bis zu fünf Beispiele. Die Oberfläche nutzt dafür
  `POST /api/v1/workflows/:id/preview` mit der Entwurfsversion und den
  Bearbeitungsdaten. Manuell gesetzte Fristen bleiben beim
  Verschieben erhalten. Entfernte Schritte lassen ihre Aufgaben stehen.
  Nach jeder Bearbeitung verschwindet die Vorschau. Bei Fehlern erscheint
  eine erneute Prüfmöglichkeit. Die Vorschau gilt für den Zeitpunkt der
  Prüfung und speichert keine Änderungen.

- **DESIGN-44 · Disposition:** „Passendes Set vorschlagen“ öffnet eine
  lesende Vorschau. Die Quelle und die konkreten Einheiten erscheinen vor
  der Auswahl. Ein Website-Paketwunsch wird als unbestätigt angezeigt und
  erzeugt keine Zuordnung. Verknüpfte Produktpositionen aus einem eindeutigen
  aktuellen Dokument liefern die Mengen. Bei mehreren Dokumenten kann ein
  verknüpftes Produkt bewusst gewählt werden. Ohne Datum, bei fehlendem
  Bestand oder Konflikten bleibt die Auswahl manuell möglich. Vormerkungen
  verhindern den Vorschlag. Bewusst geänderte oder abgewählte Einheiten
  bleiben geschützt. „Vorschlag auswählen“ ändert nur den Entwurf.
  „Zuweisung speichern“ prüft die Belegung erneut und schreibt sie.

- **DESIGN-45 · Anfrageprüfung:** Website-Anfragen zeigen Quelle und vier
  Angaben neben dem gespeicherten Eventstand. Datum und freier Ort lassen sich
  ausdrücklich übernehmen. Bei vorhandenen Zeiten wird das Datum im
  Terminbereich geprüft. Paket und Kontakt werden aus bestehenden Einträgen
  bewusst ausgewählt. Offene Eingaben schützen die Bearbeitung. Das Original
  bleibt aufklappbar. Eine vorbereitete Nachfrage enthält nur fehlende Angaben
  und wird nicht automatisch versendet.

- **DESIGN-46 · Nächster Schritt:** Unter dem Eventtitel steht höchstens eine
  begründete Empfehlung aus gespeicherten Angaben. Weitere offene Punkte lassen
  sich aufklappen und für die aktuelle Ansicht priorisieren. Erfasste Konflikte
  bleiben vorn. Abgesagte und nicht verfügbare Events erhalten keine Empfehlung.
  Datum, Kontakt und Ressourcen führen zu den jeweiligen Eingaben, Aufgaben zu
  ihrer Bearbeitung. Die Aufgabenübersicht verlinkt direkt zur Aufgabe.
  Die Empfehlung speichert nichts. Offene Eingaben schützen den Wechsel.
  Die Detail-API liefert offene Aufgaben mandantengefiltert lesend mit.
  Die Priorität gilt nur für die geöffnete Ansicht.

- **DESIGN-47 · Kontakte bei der Eventanlage:** Weitere Kontakte werden über
  die gemeinsame Suche einzeln hinzugefügt und entfernt. Name und Ort helfen
  bei der Unterscheidung gleichnamiger Kontakte. Der Hauptkontakt bleibt
  ausgeschlossen. Vor einer Neuanlage werden mögliche Treffer anhand von
  Kontaktdaten und gleichem Namen angeboten. Nur aktive Kontakte lassen sich
  übernehmen. Eine bewusste Neuanlage bleibt möglich. Abbruch und Fehler
  erhalten den Evententwurf.

- **DESIGN-48 · Terminänderung:** Beim Verlassen der Termineingabe prüft die
  Verwaltung betroffene Einheiten lesend. Bei bestehenden Reservierungen
  zeigt sie bisherige und neue Zeitfenster samt Puffern, Überschneidungen und
  passenden möglichen Alternativen. Eigene Dispositionszeiten bleiben
  erhalten, bis sie für eine Einheit ausdrücklich durch Eventzeiten ersetzt
  werden. Die Übernahme prüft den aktuellen Stand erneut. Bei Konflikten bleibt
  die Eingabe erhalten und die bisherige Buchung bestehen. Ohne zugewiesene
  Einheiten bleibt das Speichern beim Verlassen des Feldes möglich.

- **DESIGN-49 · Wiedervorlage bei Vormerkung:** Bei ausgewählten Ressourcen
  und Buchungsstatus „Option“ erscheint die vorhandene Ablaufzeit je Einheitengruppe
  in der Eventzeitzone. Ohne Frist steht „Kein automatischer Ablauf“.
  Freiwillig lässt sich eine Wiedervorlage mit
  Datum und Kontaktweg anlegen. Beide Angaben bleiben zunächst leer. Die
  Aufgabe erscheint in der Eventakte unter Aufgaben. Ihre Bearbeitung verändert
  die Belegung und deren Ablaufzeit nicht. Wiederholte Speicherung erzeugt
  keine zweite offene Aufgabe mit gleichem Datum und Kontaktweg.

- **DESIGN-50 · Folgebelege:** Die Eventakte zeigt vorhandene Folgebelege am
  Ausgangsbeleg als direkte Links zur jeweiligen Zeile. Die vorhandenen
  Erstellungsaktionen bleiben an ihre bisherigen Zustandsprüfungen gebunden.
  Eine vorhandene Rechnung steht zuerst als direkt erreichbarer Link.
  Weitere Folgebelege und ausführliche Hinweise sind bei Bedarf aufklappbar.
  Die Anlage-Dialoge erklären die jeweils angebotene Übernahme.

- **DESIGN-51 · Zahlung erfassen:** Rechnungsnummer, offener Betrag, Eingabe
  und berechneter Rest stehen gemeinsam vor der Speicherung. Gleiche Daten
  wie bei einer erfassten Zahlung und Beträge über dem offenen Saldo werden
  angezeigt. Die Dublettenwarnung erlaubt bewusst wiederholte Teilzahlungen.
  Nach unklarer Antwort wird der Stand neu geladen. Ein erneuter Versuch
  verwendet dieselbe Kennung. Offene Prüfungen bleiben im aktuellen
  Anmeldedurchlauf im Browser-Tab erhalten.

- **DESIGN-52 · Forderungen bearbeiten:** Aus der offenen oder überfälligen
  Dokumentliste öffnet sich die geordnete Arbeitsansicht für den aktuellen
  Listenausschnitt. Vorherige und nächste Forderung sowie die Rückkehr zur
  Liste behalten Filter und Reihenfolge. Die Eventakte öffnet vorhandene
  Zahlungs-, Korrektur- und Bereitstellungsdialoge im selben Tab. Die
  Navigationswache schützt ungespeicherte Eingaben. Bei Rückkehr wird der
  Listenausschnitt neu geladen. Fehlende Treffer erhalten keine Aktionen.
  Nachrichten stehen auf Eventebene mit Eventzeitzone, ersatzweise UTC.
  Geplante und unklare Sendungen bleiben sichtbar. Die Ansicht sendet keine
  Nachrichten und erfasst keine Zahlungen automatisch.

- **DESIGN-53 · Aufgaben verschieben:** Das Fälligkeitsdatum einer offenen
  manuellen Aufgabe öffnet direkt die Datumsauswahl. Morgen und der nächste
  Werktag berücksichtigen den Mandantentag. Werktage sind Montag bis Freitag.
  Vor der Übernahme erscheint das vollständige Datum. Rücknahme nutzt die
  gespeicherte Aufgabenversion und erhält die übrigen Angaben. Automatische
  Erinnerungen und Aufgaben aus Abläufen oder Wiederholungen bleiben in ihrer
  bisherigen Bearbeitung. Nach dem Sortieren kehrt der Fokus zum Datum zurück.

- **DESIGN-54 · Anhänge im Postfach:** Neue Mails, Antworten und bearbeitete
  Entwürfe nutzen dieselbe Auswahl wie die Eventmail. Antworten bleiben nach
  dem Einplanen im geöffneten Gespräch. Gewählte Dateien stehen einzeln mit
  einer Entfernen-Aktion unter der Nachricht. Eingehende Anhänge werden nie
  automatisch übernommen. Bei Eventbezug stehen dessen finale Dokumente und
  zulässige Bibliotheksdateien zur Auswahl. Ohne Event erscheinen allgemeine
  Bibliotheksdateien. Beim Speichern und Einplanen prüft der Server Zugehörigkeit,
  Verfügbarkeit und die Grenzen von 10 MiB je Datei. Bestehende Anhänge behalten
  ihre gespeicherten Dateireferenzen. Ein direkter Upload aus dem Postfach
  bleibt bis zur Unterstützung einer Dateiüberprüfung deaktiviert.

- **DESIGN-55 · Nachrichten senden:** Direkt vor der Versandaktion stehen
  Empfänger, gewählter Zeitpunkt und vorhandene Kopien und Dateien. Leere
  Kopien und Dateilisten bleiben ausgeblendet. Eine geänderte Dokumentmail
  kennzeichnet ihre Vorschau als veraltet. Platzhalter-Aktionen führen zum
  Betreff oder markieren die Textstelle im Editor. Bei einem allgemeinen
  Platzhalterfehler werden die vorhandenen Stellen zur Prüfung angeboten.
  Eingaben bleiben bei Fehlern erhalten. Unklare Versandantworten sperren
  weitere Versandaktionen im geöffneten Entwurf. Der Postausgang ist vor
  einem neuen Auftrag zu prüfen. Dokumentversand verwendet beim Abgleich
  weiterhin dieselbe Auftragskennung. Gewöhnlicher Versand erfolgt ohne
  zusätzliche Bestätigung.

- **DESIGN-56 · Nachrichten zuweisen:** Im Lesebereich stehen bis zu zwei
  Eventvorschläge mit Datum, Status, Ort und Kontakt zur bewussten Auswahl.
  Die Suche im Dialog bleibt für weitere Events erreichbar. Fehlende Angaben
  werden benannt. Nach der Zuordnung bleiben Nachricht und Antwortaktion
  geöffnet. Beim Verlassen wird die vorübergehende Listenposition freigegeben.
  Neue Nachrichten werden allein anhand der Absenderadresse keinem Event
  zugeordnet. Eindeutige Antwortreferenzen und vorhandene Zuordnungen bleiben
  erhalten.

- **DESIGN-57 · Zustellung prüfen:** Fehlgeschlagene Mails führen zur
  Bearbeitung mit sichtbarem Fehlergrund. Bei abgelehnter Adresse oder
  unlesbarem Anhang benennt die Aktion die Korrektur. Der Editor übernimmt
  Empfänger, Betreff, Inhalt und Anhänge. Bei unklarer Zustellung führt
  „In Gesendet prüfen“ zum Gesendet-Ordner. Empfänger, Betreff und Zeitpunkt
  sind im Mailprogramm abzugleichen. Die Prüfung löst keinen Versand aus.

- **DESIGN-58 · Widget-Einstellungen (C032.1):** Unter `#settings-availability`
  folgen die Widget-Einstellungen den Verfügbarkeitsregeln als eigener
  Abschnitt mit Live-Vorschau. Das Formular bleibt einspaltig; ab 60 rem steht
  die Vorschau daneben. Die Vorschau spiegelt bewusst die Token des
  Widget-Bundles - eigene Hell-/Dunkel-Paare, die 13%-Farbmischung je
  Anzeigestufe, 4px-Swatch-Radius und 0.9375rem-Grundschrift -, weil sie den
  Kalender auf der Website zeigt und nicht in der Verwaltung; diese Werte sind
  eine dokumentierte Ausnahme und keine drift. Die Widget-Kennung ist
  öffentlich und widerrufbar; die „Keine“-Schalter heben eine Konfigurationsfarbe
  wieder auf die Theme-Farben zurück. Jede Anzeigestufe braucht einen Text,
  erst dann steht Speichern zur Verfügung.

### Gemeinsamer Rahmen der Arbeitsbereiche (DESIGN-107 bis 111, 25.12.2026)

Aufgaben, Mails, Kontakte, Dokumente und Ressourcen folgen dem Aufbau der
Eventübersicht. Die Stile stehen in `styles/10-workspaces.css`.

- `.frame-*` ist die Spalte: Titel, eine Hauptaktion als Plus, Suche,
  Ansichten (`.frame-view`, eine Auswahl, mit Zahl). Unter 1024 px wird sie
  zum Kopf über der Liste, die Ansichten zu einer wischbaren Zeile.
- `.list-group` ist eine Karte je Gruppe mit Überschrift und Anzahl; Zeilen
  trennt nur eine Linie.
- Eine Zahl steht nur an einer Ansicht, wenn dort etwas liegt.

**Aufgaben (DESIGN-107).** Status und Fälligkeit sind eine Wahl. Die Zeile
liest sich von links: abhaken, Titel, Event, Fälligkeit. Bearbeitet wird in
der Zeile selbst; Titel und Tag genügen, der Rest liegt hinter
„Beschreibung, Uhrzeit und Aktion“. Benannte Tage verschieben sofort,
„Rückgängig“ steht in der Meldung.

**Kontakte (DESIGN-108).** Ein Verzeichnis mit Buchstabenbändern, Archiv am
Ende. Die Zeile nennt, was man sucht: wer, wo, wann das nächste Event ist
(`nextEvent` der Liste), und wie man die Person erreicht. Schmal sind Anruf
und Mail zwei Symbole, eine zweite Nummer steht im Menü. Die Akte zeigt
Events und Kontaktdaten nebeneinander; gelesen oder bearbeitet, nie beides.

**Dokumente (DESIGN-109).** Monate gliedern die Liste, der Tag führt die
Zeile, Zustand und Betrag schließen sie. Offene und überfällige Summen sind
zugleich Filter. Zeiträume haben Namen; eigene Grenzen liegen dahinter.

**Aktuell oder alle (DOC-CURRENT-01).** Die Übersicht beginnt mit den
Dokumenten, die noch auf einen Schritt warten. Der Schalter „Aktuell / Alle“
steht in jeder Breite über den Beträgen und gilt zusätzlich zu Suche und
Filtern; er zählt nicht als Filter, und „Zurücksetzen“ lässt ihn stehen. „Alle“
steht als `df_scope=all` in der Adresse. In „Aktuell“ nennt die Zeile den
fehlenden Schritt („Bestätigung fehlt“, „Rechnung fehlt“). Findet eine Suche
dort nichts, führt „In allen Dokumenten suchen“ mit einem Druck weiter.

**Heute (TODAY-01).** Eine Adresse ohne Bereich öffnet „Heute“; alte Adressen
mit Eventfiltern führen weiter in die Eventliste. Die Seite sammelt aus
vorhandenen Abfragen nur, was jetzt eine Hand braucht: die fünf nächsten
gebuchten oder optionierten Events (heute hinterlegt, Fehlendes benannt),
fällige Aufgaben, offene Anfragen (am längsten unbeantwortete zuerst),
unerledigte Mails und überfällige Rechnungen. Ein Bereich ohne Arbeit bekommt
keine Karte, sondern steht in einer ruhigen Zeile. Ein Bereich, der nicht
antwortet, wird benannt und nie als erledigt gezeigt.

**Zahlungserinnerung (PAY-REMIND-01).** Nur eine überfällige Rechnung mit PDF
bietet „Zahlungserinnerung senden“. Der Dialog zeigt die ganze Mail: Empfänger
aus dem Kontakt, Anrede und Du/Sie aus dessen Angaben, offener Betrag, alte
Fälligkeit und eine neue Frist von sieben Tagen. Alles bleibt änderbar; die
Standardsignatur folgt, und ihre Grußformel steht nicht doppelt. Eine verlorene
Antwort wird mit derselben Auftragsnummer wiederholt, nie doppelt gesendet.

**Dokumente in der Suche (SEARCH-DOC-01).** Die globale Suche zeigt zwischen
Events und Kontakten bis zu fünf Dokumente mit Art, Nummer, Kunde, Event, Stand
und Betrag. Ein Treffer öffnet das Dokument in seinem Event; weitere Treffer
stehen unter „Dokumente“ mit derselben Suche und ohne den Filter „Aktuell“.

**Schnellschritte (DOC-QUICK-01).** Das Zeilenmenü beginnt mit dem, was dem
Dokument noch fehlt: bezahlt, angenommen, versendet, Folgedokument. Der Dialog
ist mit der üblichen Antwort vorbelegt und der Speichern-Knopf hat den Fokus;
eine Zahlung bleibt ein eigener Schritt. Fehler nimmt dasselbe Menü zurück:
„Zahlung stornieren“ (die Zeile bleibt durchgestrichen sichtbar) und „Wieder
aktivieren“ für zurückgezogene Angebote.

**Ressourcen (DESIGN-110).** Eine Karte je Kategorie; die Zeile nennt den
nächsten Einsatz (`nextUse` der Liste). Die Akte ist eine Seite ohne Reiter:
Einsätze, Stammdaten, Seltenes und Vergangenes eingeklappt.

**Mails (DESIGN-111).** Ordner stehen in drei Gruppen: was kam, was geht, was
weg ist. Ab 1280 px teilen Liste und Mail ein Blatt in Fensterhöhe und rollen
getrennt; darunter hat die geöffnete Mail den Platz für sich. Der Kreis hakt
wie bei den Aufgaben ab und lässt sich zurücknehmen. „Antworten“ und
„Erledigt“ bleiben unten stehen; alles zum Event steht gesammelt am Mailende.

**Wischen (DESIGN-112).** Nach rechts wischen führt zum zuletzt besuchten Ort,
vom linken Rand (56 px) öffnet es das Menü, nach links schließt es sich.
Ansichten ohne eigene Adresse tragen `data-back="view"` und schließen zuerst.
Eine Dialogbox mit begonnener Eingabe, Eingabefelder und seitlich rollende
Leisten reagieren nicht. Jede Geste wiederholt nur einen sichtbaren Knopf.
Den äußersten Rand behalten Android und iOS für ihre eigene Zurück-Geste.
