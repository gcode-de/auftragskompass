# AuftragsKompass – commitgenauer Implementierungsplan

**Status (23.12.2026):** AuftragsKompass ist seit etwa 20.11.2026 produktiv im Einsatz; Bookitup wird nicht mehr genutzt, das Kontaktformular (FORM-02 bis FORM-05) läuft auf der Website. Das formale Release (C085) ist mit dem Tag `v1.0.0` auf `main` (`8340a56`, PR #274; der UX-Review Nr. 36–48 liegt als DESIGN-84 bis 97 vollständig auf `main`) erledigt. Die jüngsten Abschnitte stehen direkt unten; die alte Commitfolge C027–C085 ist überholt und bleibt nur als Referenz. **Offen** (Lastenheft-MUSS): IMAP-Posteingang (C040–C042), Online-Verträge und Fragebögen (M5), öffentlicher Verfügbarkeitskalender (C029–C033, C036 – umgesetzt auf dem Auslieferungszweig); dazu TASKS-06 und die vom Betreiber ausgeklammerten Aufgaben-Einträge (C067–C070, C072). Das Steuer-Follow-up zu DOC-PRODUCT-01.5 ist geschlossen (Steuerberater-Bestätigung 23.12.2026). Die CI prüft jeden Push.
**Produktgrundlage:** `Lastenheft_Fotobox-Verwaltung_MVP.md`
**Arbeitsweise:** Jeder nummerierte Eintrag ist ein eigenständiger, grüner Commit mit Tests und wird unmittelbar nach Fertigstellung gepusht.

**Neue Session:** Zuerst die [Projektübergabe mit Funktionsstand und Skill-Vorgaben](docs/handoff.md) lesen und den tatsächlichen Repository-/Betriebsstand verifizieren.

## Nutzertrag 26.12.2026 (Dokumente und Wischen)

- [x] **COLOR-01 — `feat: match the calendar's buttons to the website and type colours`** Hex-Werte neben jeder Farbauswahl; Verlauf, Rundung und zweiter Knopf im Website-Kalender, Rahmen abschaltbar.
- [x] **WIDGET-02 — `feat: lead calendar visitors to the inquiry`** Bis zu drei Monate nebeneinander, Tooltips, „keine, eine, mehrere“ statt Zahl, Anfrage als Hauptknopf, Konfigurator, Farbmodus. Migration 0153.
- [x] **ALIGN-01 — `fix: line up titles, boxes and quiet actions`** Seitentitel, Marke und Werkzeuge auf einer Linie; Häkchen vor dem Text und an der ersten Zeile; ruhige Knöpfe bündig zum Text darüber.
- [x] **FOCUS-01 — `fix: draw focus rings for the keyboard only`** Nach Maus oder Finger umrandet die App keine Bereiche, Überschriften oder Knöpfe mehr; Textfelder und Tastaturbedienung behalten den Rahmen.
- [x] **COMPANY-01 — `feat: enter the business once and give the portal its own settings`** Name, Anschrift, Telefon, E-Mail, Webseite, Google-Bewertung, Steuernummer und Bankverbindung stehen nur noch in den Stammdaten; Events und Kundenportal sind eigene Einstellungsbereiche. Migration 0152.
- [x] **PORTAL-13 — `feat: put the customer's next step on top of the portal`** Offene Aufgaben zuerst, Erledigtes unten, Hochladen zugeklappt; Rechnungen zeigen bezahlt oder offen, dazu Bankverbindung und Verwendungszweck.
- [x] **PORTAL-12 — `feat: choose, share and hide photos in the gallery`** Einzelne oder mehrere Fotos sichern, teilen oder als ZIP laden, Gast-Link mit QR-Code über den Fotos, Fotos vor Gästen ausblenden, Bitte um Bewertung und Hinweis auf den Betrieb. Migration 0151.
- [x] **PORTAL-11 — `feat: let customers approve the print layout in the portal`** Entwurf hochladen, der Kunde gibt ihn im Portal frei oder beschreibt Änderungen; jede Version behält ihre Antwort. Migration 0150. Dabei behoben: Der Webserver ließ Uploads über 1 MB nicht zur API durch.
- [x] **PORTAL-10 — `feat: let customers withdraw a contract in the portal`** Abschaltbar, ab Werk aus: „Vertrag widerrufen“ nach einer Online-Buchung, Eingangsbestätigung per Mail, Meldung an den Betrieb. Migration 0149, Gateway-Migration 0012 (allgemeiner Weg für Antworten aus dem Portal).
- [x] **PORTAL-09 — `feat: order from the offer mail in one step`** „Online bestellen lassen“ beim Dokumentversand ersetzt Link anlegen, freigeben, anbieten und verschicken. Bestellübersicht direkt über „Zahlungspflichtig bestellen“, Du/Sie je Kontakt, gesonderte Vereinbarung zum sofortigen Beginn als Text oder PDF, Pflicht, freiwillig oder aus. Migration 0148.
- [x] **PORTAL-08 — `feat: tell the operator what customers do in the portal`** Bestätigte Buchungen (auch solche, die geprüft werden müssen), neue Dateien und Foto-Verlängerungen kommen über Telegram und stehen auf „Heute“ unter „Aus dem Kundenportal“, bis sie abgehakt sind. Dateien einer Sendung werden zu einer Meldung. Migration 0147, API `GET /api/v1/portal-notices`, `PUT /api/v1/portal-notices/:id`.
- [x] **PORTAL-07 — `fix: make the customer portal hold up for many guests`** Geöffnete Fotos stehen wieder auf Schwarz (Elementregeln nur noch innerhalb der Seite), Abrufgrenzen zählen je Link statt je Adresse (hinter dem Tunnel haben alle dieselbe), „das Angebot“/„die Rechnung“, Kontaktdaten auf jeder Portalseite (Migration 0146, Einstellungen → Kundenportal).
- [x] **CONTACT-ADDR-01 — `feat: find addresses in every contact form`** Firmen finden ihre Anschrift über den Namen, alle Kontakte über die Straße, beim Anlegen und beim Bearbeiten. Eine vorhandene Anschrift ersetzt erst „Anschrift übernehmen“; „Vorschläge ignorieren“ und „Nur den Namen übernehmen“ lassen sie stehen. Namen von Privatpersonen gehen nicht an den Dienst.
- [x] **EDIT-PLACE-01 — `feat: edit date, place, package and type where they stand`** Die Eventakte öffnet für Termin, Ort, Paket und Eventart nur noch das eine Feld. Für den Termin genügt das Datum. Ein Feld für den Ort findet gespeicherte Orte und Adressvorschläge oder nimmt einen bloßen Namen; die Suche fragt gezielt nach Orten mit Namen rund um die eigene Anschrift und nennt den Grund, wenn nichts kommt.
- [x] **EVENT-ROW-01 — `feat: calm the event list`** Jede Zeile nennt Tag, Name, Uhrzeit, Kunde, Ort, Status und Eventart; Hinweise erscheinen nur, wenn etwas zu tun ist (gebucht und höchstens 14 Tage entfernt, Ressourcenproblem oder überfällige Aufgabe).
- [x] **SET-LIST-01 — `feat: start the settings with a list on narrow screens`** Auf schmalen Bildschirmen öffnet „Einstellungen“ eine gruppierte Liste aller Bereiche mit kurzer Erklärung; jede Seite führt mit „Alle Einstellungen“ dorthin zurück. Das Auswahlfeld entfällt.
- [x] **TG-TEST-01 — `feat: send a Telegram test message`** Einstellungen → Telegram schickt auf Wunsch eine feste Testnachricht über die gespeicherten Angaben und nennt bei einer Ablehnung das Feld, das zu ändern ist.
- [x] **UNDO-01 — `feat: lead back from every reversible change`** Papierkorb, Erledigt und Zuordnung von Mails, Angebotsrückzug, Produktarchiv, Abläufe, einfache Statuswechsel und Event-Löschung bieten den Rückweg in ihrer Meldung an; Bestätigungen stehen überall an derselben Stelle.
- [x] **START-MIGRATE-01 — `fix: let a start wait for the schema update`** Das Zeitlimit für Anfragen gilt nicht mehr für das Schema-Update beim Start; API und Worker warten aufeinander, statt abzubrechen und neu zu starten.
- [x] **APP-INSTALL-01 — `feat: install the app on the home screen`** Manifest und Symbole machen die Oberfläche installierbar; die installierte App zeigt PDFs mit Rückweg, meldet neue Versionen und erklärt die Installation unter Einstellungen → Funktionen.
- [x] **PHONE-TAP-01 — `feat: copy telephone numbers on request`** Unter Einstellungen → Funktionen wählt jedes Gerät, ob ein Tipp auf eine Telefonnummer anruft oder die Nummer in die Zwischenablage legt.
- [x] **CAL-MOBILE-02 — `feat: show the month first on the phone`** Der Kalender am Handy beginnt im oberen Drittel; Ansicht und Datum sind kompakt, die Legende klappt auf, Punkte und Eventkarten tragen die Statusfarben der Liste.
- [x] **MAP-LINK-01 — `feat: open places in the map app of the device`** Orte öffnen auf Apple-Geräten in Apple Karten, auf Android in der gewählten Karten-App, sonst in der Webkarte.
- [x] **RECORD-MOBILE-01 — `feat: call, navigate and write from the event head`** Der Kopf der Eventakte am Handy ist flacher und trägt in jedem Bereich „Anrufen“, „Navigation“ und „Mail“; das Aktionsmenü steht oben rechts.
- [x] **EDITOR-MOBILE-02 — `feat: edit a document on the phone without scrolling`** Unter 44rem klappt jede Position zu einer Zeile zusammen; Summe, Vorschau und Speichern stehen in einer Leiste, die im Bild bleibt.
- [x] **TODAY-01 — `feat: start with what matters today`** Startseite „Heute“ mit nächsten Events, fälligen Aufgaben, offenen Anfragen, unerledigten Mails und überfälligen Rechnungen; Aufgaben abhaken und Zahlungen erinnern geht direkt dort.
- [x] **PAY-REMIND-01 — `feat: remind of an overdue invoice from the overview`** Überfällige Rechnungen bieten im Zeilenmenü eine fertige Erinnerungsmail mit offenem Betrag, neuer Frist und PDF; gesendet wird erst nach Durchsicht.
- [x] **MAIL-THREAD-02 — `feat: show received mails in the event`** Der Reiter „E-Mails“ zeigt gesendete und empfangene Mails als einen Verlauf; Mails eines bekannten Absenders ohne sicheres Event lassen sich dort zuordnen.
- [x] **SEARCH-DOC-01 — `feat: find documents in the global search`** Die Suche in der Kopfzeile findet neben Events und Kontakten auch Dokumente nach Nummer, Betreff oder Kunde und führt direkt zum Dokument im Event.
- [x] **DOC-CURRENT-01 — `feat: open the documents with what still waits`** Die Dokumentenübersicht startet mit „Aktuell“: Entwürfe, offene Angebote, Aufträge ohne Bestätigung oder Rechnung, unbezahlte Rechnungen; „Alle“ zeigt den ganzen Bestand.
- [x] **DOC-QUICK-01 — `feat: settle documents from the overview`** Zahlung und Annahme direkt aus dem Zeilenmenü der Dokumente, mit offenem Betrag, heutigem Tag und üblichem Weg vorbelegt; Folgedokument und Mail als Sprung ins Event.
- [x] **PAY-CANCEL-01 — `feat: take back payments and withdrawn offers`** Zahlungen stornieren statt löschen, aus Übersicht und Event (Migration 0145).
- [x] **DOC-REACTIVATE-01 — `feat: take back payments and withdrawn offers`** Zurückgezogene Angebote kehren an ihre vorige Stelle zurück.
- [x] **CALL-APP-01** Wählbare Anruf-App je Gerät: auf Wunsch des Betreibers wieder entfernt, da sie auf dem Handy nicht zuverlässig öffnete. Nummern sind einfache `tel:`-Links.
- [x] **DESIGN-112 — `feat: swipe back and open the menu from the edge`** Nach rechts wischen führt zurück, vom linken Rand öffnet es das Menü.

## Nutzertrag 25.12.2026 (Aufgaben, Mails, Ressourcen, Dokumente, Kontakte)

Betreiberwunsch: die übrigen Arbeitsbereiche auf das Niveau der
Eventübersicht bringen, Umbauten ausdrücklich erlaubt, Ansicht auf der
Stage. Gemeinsamer Rahmen: ruhige Spalte mit Titel, Hauptaktion, Suche und
Ansichten; daneben gruppierte Karten. Beträge, Steuern, Reservierungsregeln
und Versand bleiben unverändert. Ein Bereich ist ein Slice.

- [x] **DESIGN-107 — `feat: turn the tasks into a day plan`**
- [x] **DESIGN-108 — `feat: find contacts by letter and reach them at once`**
- [x] **DESIGN-109 — `feat: read documents by month and claim`**
- [x] **DESIGN-110 — `feat: show resources by category with their next use`**
- [x] **DESIGN-111 — `feat: give the mailbox its own reading frame`**

## Nutzertrag 23.12.2026 (Kalender reparieren, vereinfachen, E-Rechnung)

Verbindlicher Umfang, Befunde und Abnahmen je Ticket:
[Arbeitsauftrag vom 23.12.2026](docs/auftrag-2026-12-23.md). Reihenfolge wie
dort; ein Ticket ist ein Slice.

- [x] **OPS-UPD-01 — `main` in den Auslieferungszweig zusammenführen**
- [x] **OPS-UPD-02 — `feat: check image space before an update`**
- [x] **AVAIL-01 — `fix: ship the availability widget script`**
- [x] **AVAIL-02 — `feat: serve the widget settings through the gateway`**
- [x] **AVAIL-03 — `fix: mark availability as stale when the core is silent`**
- [x] **AVAIL-04 — `fix: count booked events without a photo box`**
- [x] **AVAIL-05 — `feat: enforce the embed key and the allowed domains`**
- [x] **AVAIL-06 — `feat: lead from a calendar day to the inquiry`**
- [x] **AVAIL-07 — `feat: show a full year of availability by default`**
- [x] **AVAIL-08 — `feat: jump from a chosen day to the form on the page`**
- [x] **AVAIL-09 — `fix: serve the calendar on the public gateway path`**
- [x] **DESIGN-106 — `fix: keep the view switch below the top bar`**
- [x] **DESIGN-105 — `fix: return to the opened hit at its old place`**
- [x] **DESIGN-104 — `feat: offer real calendar designs and arrow styles`**
- [x] **DESIGN-98 — `feat: show every event fact once`** (Mockup freigegeben 24.12.2026)
- [x] **DESIGN-99 — `feat: show reload actions and hints only when they help`**
- [x] **DESIGN-100 — `feat: group the calendar settings`**
- [x] **DESIGN-101 — `feat: reduce the event filters`**
- [x] **DESIGN-102 — `feat: list documents by what they need`**
- [x] **DESIGN-103 — `feat: calm the mail composer`**
- [ ] **ERE-01 bis ERE-07 — ZUGFeRD und XRechnung** (Freigaben laut Auftrag)

## Nutzertrag 22.12.2026 (Öffentlicher Verfügbarkeitskalender: C029–C033, C036)

Betreiberwunsch 22.12.2026: den öffentlichen Verfügbarkeitskalender
(Lastenheft 6.21, WK-01 bis WK-18) umsetzen, inklusive
Einstellungsmöglichkeiten und Implementierungs-Code-Anzeige in den
App-Settings. Grundlagen: der signierte Gateway-Vertrag
(`docs/gateway-protocol.md`), die Anfrage-Gateway-Doku
(`docs/inquiry-gateway.md`), das Publish- und Code-Bereich-Muster aus
FORM-02/FORM-05 und das Einstellungsbereich-Muster der Kalender-Abos.
Nur anonymisierte Daten gehen ausgehend nach außen (WK-15); der lokale
Kern bleibt für Reservierungen maßgeblich (WK-18); eine neue Anfrage-
Strecke entsteht nicht – das bestehende Anfrage-Widget (WK-07 bis
WK-11) wird verlinkt, nicht dupliziert. Jedes Ticket ist ein Slice mit
RED-Test, vollen Gates, Changed-Code-Coverage ≥ 80 %, Conventional
Commit, sofortigem Push und CI-Verifikation.

- [x] **C029.1 — `feat: project anonymized availability snapshots`** (C029, lokal; umgesetzt `97da2ad`, CI `51037316071`):
      Abgeleitete, anonymisierte Verfügbarkeitsprojektion je Tag und Box aus
      Ressourcen (FB1/FB2-Einheiten), Reservierungen, Vormerkungen und den
      konfigurierten Vor-/Nachlaufzeiten; konfigurierbare Statusregeln, welche
      Eventstatus (Anfrage, Option, Gebucht, Blockierung, Annullierung) die
      öffentliche Verfügbarkeit mindern (WK-03, WK-04). Anzeigestufen mindestens
      „verfügbar“, „nur noch eine Fotobox verfügbar“, „auf Anfrage“ und
      „ausgebucht“ (WK-05). Keine Kundennamen, Orte, Auftragsarten, internen
      Notizen oder Buchungsdetails (WK-06). Eigener Einstellungsbereich
      „Verfügbarkeit“ mit Regeln und Pufferzeiten; Änderungen auditiert.
      **Abnahme:** Unit (Tagesgrenzen, Puffer, Statusregeln, Ausstufung),
      Integration (Migration, Version, Mandant, Rechte), Datenschutztest, dass
      die Projektion keine personenbezogenen Daten enthält; Komponenten-
      tests für den Einstellungsbereich (Zählvertrag anpassen).
- [x] **C029.2 — `feat: pick photo-box categories from existing resources`**
      (C029, lokal; Betreiberwunsch 22.12.2026): Die Fotoboxen-Kategorien in
      den Verfügbarkeits-Einstellungen (C029.1 `boxCategories`, bislang
      Freitext) werden über Umschalt-Chips mit Vorschlägen aus den bereits
      geführten Ressourcen-Kategorien (`/api/v1/resource-categories`,
      `resource_categories` je Mandant) gepflegt: per Klick als Chip zur
      Auswahl hinzufügen und wieder entfernen; gespeicherte, aber nicht mehr
      geführte Namen bleiben als entfernbarer Chip sichtbar. Neue Kategorien
      legt man in den Ressourcen an; die Comma-Freitexteingabe entfällt.
      **Abnahme:** Komponenten (Chip hinzufügen/entfernen per Klick,
      Vorschläge aus der verwalteten Liste, leerer Zustand, accessibility),
      Wiederverwendung des bestehenden `/api/v1/resource-categories` (keine
      neue Migration).
- [x] **C030.1 — `feat: synchronize availability through the outbox`** (C030):
      Signierte Übertragung der Projektion vom Kern zum Gateway über Outbox-
      Jobs (neuer Zweck, z. B. `availability.push`), idempotent mit stabiler
      operationId, Quittierung, Wiederholung mit Backoff, Crash-Recovery und
      sichtbaren endgültigen Fehlern; das Gateway speichert Snapshots
      zeitlich begrenzt (WK-17) und stellt sie über eine öffentliche,
      schreibgeschützte Route für das Widget bereit. Kein ungeschützter
      eingehender Zugriff auf das lokale Verwaltungsnetz (WK-15).
      **Abnahme:** Vertragstests (Signatur, falscher Zweck, Replay,
      Mandant), Integration (Netzfehler, Wiederholung, Duplikat, Reihen-
      folge, Quittierung, begrenzte Aufbewahrung), Outbox-Idempotenz.
- [x] **C031.1 — `feat: render the embeddable availability widget`** (C031;
      Betreiberwunsch 22.12.2026): Eigenständige, minimale und
      leichtgewichtige JavaScript-Datei als Web Component (WK-01), die über
      ein HTML-Snippet in die bestehende Website eingebunden wird und mit der
      Verfügbarkeits-API kommuniziert; responsiver Monatskalender (WK-13:
      Monatsansicht plus kompakte Datumsprüfung als zwei Darstellungs-
      varianten), Anzeigestufen nach WK-05, Tastaturbedienung, Mobilansicht
      ohne Seitenneuladen (WK-14), Theme- und Browser-Isolation; Verknüpfung
      zur bestehenden Anfrage ohne neuen Anfrage-Weg. Leichtgewichtig heißt:
      eigener, minimaler Bundle ohne schwere Abhängigkeiten.
      **Abnahme:** Komponenten- und Browser-Tests mit axe bei 320/390/1280 in
      beiden Themes, visuelle Snapshots, kein personenbezogener Inhalt im
      Markup.
- [x] **C032.1 — `feat: configure widget branding and labels`** (C032; WK-02, WK-05, WK-12, WK-13):
      Farben, Schrift, Abstände, Rundungen, Legende und Texte ohne
      Programmänderung konfigurierbar, mit Live-Vorschau (Muster FORM-01);
      zusätzlich konfigurierbar: Darstellungsart (Monatsansicht und kompakte
      Datumsprüfung als zwei Varianten, WK-13), Kalendergröße, Navigations-
      Optionen im Kalender und die Labels/Texte je Anzeigestufe (verfügbar /
      nur noch eine / auf Anfrage / ausgebucht, WK-05) samt Legenden-Design;
      erlaubte Einbettungsdomains und widerrufbare Widget-Kennungen ohne
      Geheimnisse; unsichere CSS-/HTML-Werte werden abgewehrt; die Konfiguration
      wirkt ohne Neubuild.
      **Abnahme:** Integration (Version, Mandant, Rechte, Domain-Prüfung),
      Komponenten (Vorschau, Validierung, Widerruf, Stufen-Labels/Legende), axe.
- [x] **C033.1 — `feat: add wordpress shortcode integration`** (C033; WK-01):
      Minimales WordPress-Plugin (Shortcode und Script-Laden) und die
      Implementierungs-Code-Anzeige in den App-Settings: Code-Bereich mit
      Einbettcode für Shortcode/HTML-Script-Block und konfigurierbaren
      Adressen (Muster FORM-05a); Mehrfacheinbindung und Cache-Versionierung.
      **Abnahme:** WordPress-Integrationsfixture, Widget-Tests, Komponenten-
      tests für den Code-Bereich.
- [x] **C036.1 — `feat: degrade safely when availability is stale`** (C036; WK-16, NF-19):
      Der öffentliche Stand wird als möglicherweise veraltet gekennzeichnet,
      wenn die Synchronisation stockt; keine feste Zusage bei Störung,
      verständliche Alternativen; Snapshot-Versionen verhindern Rücksprünge;
      Aktualisierung binnen 60 Sekunden im Normalbetrieb.
      **Abnahme:** E2E (Gateway offline, verspätete Snapshots, Race-Condition),
      Aktualitätsanzeige im Widget, Test für die 60-Sekunden-Frist.

## Responsive Administration (12.12.2026, eigener Stage-Branch)

- [x] DESIGN-97 (Status kompakt im Überblick) – Nutzerwunsch 21.12.2026:
      Das Feld „Status ändern" mit der Buttonreihe aller Status entfällt;
      der Überblick trägt den Status als ruhigen Wert mit farbigem Punkt,
      der ein Popover-Menü (bewährtes Mehr-Menü-Muster) mit allen Choices
      öffnet. Klick-Speichern und die Bestätigung bei Reservierungswirkung
      bleiben; `aria-current` markiert den aktiven Choice.
- [x] DESIGN-96 (Übergabe als Stand) – UX-Review Nr. 48: `docs/handoff.md`
      auf den aktuellen Stand kürzen (~150 Zeilen: Betrieb, offene
      Entscheidungen, nächste Schritte); ältere Abschnitte nach
      `docs/changelog.md`. Reine Klassen-/Textkorrekturen künftig als
      ein Ticket je Fläche bündeln.
- [x] DESIGN-95 (Große Komponenten teilen) – UX-Review Nr. 47: Folge von
      DESIGN-81–83; `EventDocuments.tsx` in Liste, Entwurfseditor-Rahmen,
      Versand und Zahlungen; `EventDetails.tsx` in Kopf, Überblick und
      Seitenleiste; `styles.css` nach Bereichen. Je Teilung ein reiner
      Verschiebe-Commit ohne Teständerung; keine Datei über ~1500 Zeilen.
- [x] DESIGN-94 (Look-Tests mit deutscher Locale) – UX-Review Nr. 46:
      `tests/playwright.config.ts` mit `locale: 'de-DE'` und
      `timezoneId: 'Europe/Berlin'`; Look-Screenshots zeigen
      `12.07.2031, 18:00` statt US-Format; keine E2E-Regression.
- [x] DESIGN-93 (Aufgabenliste mobil ruhiger) – UX-Review Nr. 45:
      Zeilen-Tip öffnet Bearbeiten, „Verwerfen" ins Zeilenmenü,
      „Ohne Event" entfällt; sichtbare Erledigt-Aktion plus Menü bleibt.
- [x] DESIGN-92 (Leere Zustände und Aktionen) – UX-Review Nr. 44:
      Leerzustands-Verweis trägt die Knopf-Beschriftung; manuelle
      „… aktualisieren"-Links nur im Fehlerzustand.
- [x] DESIGN-91 (Eventfilter ohne Absende-Knopf) – UX-Review Nr. 43:
      Eventart filtert sofort wie die Status-Chips; „Events filtern"
      entfällt, „Zurücksetzen" nur bei aktivem Filter; Mobil-Zähler nur
      bei aktiven Filtern.
- [x] DESIGN-90 (Kopf der Eventakte entschlacken) – UX-Review Nr. 42:
      Titel ohne „Event:", „ART OFFEN" normal/weglassen, Duplizieren
      und Löschen ins „Mehr"-Menü; Kopf bei 390 px in drei Zeilen.
- [x] DESIGN-89 (Module abschaltbar) – UX-Review Nr. 41: Einstellungen →
      „Funktionen" mit Schaltern für Logistik, Drucklayout-Freigaben,
      Galerie-Link, Website-Anfragen. Betreiber-Entscheidung 19.12.2026:
      Logistik zunächst aus, übrige drei an. Aus ist nirgends sichtbar,
      Daten bleiben erhalten.
- [x] DESIGN-88 (Karten nach Phase) – UX-Review Nr. 40: Seitenleiste der
      Eventakte zeigt nur Phasen-relevante Karten; Übriges unter
      „Weitere Bereiche" aufklappbar; Karte mit Inhalt/Problem bleibt.
- [x] DESIGN-87 (Hilfetexte beschränken) – UX-Review Nr. 39: statische
      Hinweissätze inventarisieren; streichen/kürzen/bei Fokus zeigen;
      Regel in DESIGN.md: höchstens ein Hinweis je Abschnitt.
- [x] DESIGN-86 (Status ohne Speichern-Knopf) – `feat: save the event status
with a click on its segment`. UX-Review Nr. 38: Status als Segment,
      das sofort speichert; nur folgenrelevante Wechsel öffnen den
      Folgen-Dialog; DESIGN-41-Muster am Feld.
- [x] DESIGN-85 (Eventakte öffnet als Überblick) – `feat: open the event record as an overview`.
      UX-Review Nr. 37 (19.12.2026): Überblicksblock (Termin, Status,
      Kunde mit Anruf-/Mail-Verbindung, wirksamer Ort mit Navigation,
      Paket) als Definitionsliste; jeder Wert öffnet sein eigenes Feld;
      „Alle Angaben bearbeiten“ öffnet das Stammdatenformular. Mockup
      vom Betreiber freigegeben; Contract `event-overview.test.tsx`.
- [x] DESIGN-84 (Branch in Etappen nach main) – UX-Review Nr. 36: vier
      PRs gegen main gemerged (#269 `bc93ec2`, #270/#271 bis `7f21aaf`,
      #272 `0297e7a`), `main` = `e5b6781`, alle CI grün
      (19.12.2026).

- [x] DESIGN-83 (Dokumentvorlagen-Hilfen ausgelagert) – `refactor: move the template helpers out of the panel file`.
      UX-Schritt 3 (19.12.2026): Aus `DocumentTemplatesPanel.tsx` (2482
      Zeilen) liegt die geschlossene Hilfe-Gruppe – Vorlagen- und
      Positions-Typen, Arten-/Zustands-Labels, Filter-Matching,
      Entwurfs-Defaults und der Platzhalter-Picker – in
      `document-templates-support.tsx` (450 Zeilen). `templatePlaceholderOffers`
      bleibt über Re-Export für den Bestandstest stabil (1638/1638).

- [x] DESIGN-82 (Angebotsentwurf-Hilfen ausgelagert) – `refactor: move the offer draft helpers out of the editor file`.
      UX-Schritt 3 (19.12.2026): Aus `OfferDraftEditor.tsx` (2957 Zeilen)
      liegt die geschlossene Hilfe-Gruppe – Entwurfs-Typen, Wertsumpfung
      (`valuesOf`, `lineValuesOf`), Prüftexte (`*Invalid`), der
      Kompaktfelder-Hook und `PositionRowActions` – in
      `offer-draft-support.tsx` (785 Zeilen). Die Editor-Logik bleibt in
      der Hauptdatei; die Bestandstests laufen unverändert (1638/1638).

- [x] DESIGN-81 (Dokumenthilfen ausgelagert) – `refactor: move the document helpers out of the panel file`.
      UX-Schritt 3 (19.12.2026): Aus `EventDocuments.tsx` (6283 Zeilen)
      liegt die geschlossene Hilfe-Gruppe – Zeilen-/Zahlungs-Typen,
      Meldungstexte, Icons, `TrashButton`, `validDocuments` und
      `PaymentPreview` – in `event-documents-support.tsx` (628 Zeilen).
      Die Hauptdatei bleibt die Panel-Logik; `documentMailSubject` wird
      weiter aus der Hauptdatei exportiert, die Bestandstests laufen
      unverändert (1638/1638).

- [x] DESIGN-80 (Einstellungsfläche im Look-Spec) – `test: cover the settings area and its dialogs in the browser`.
      UX-Schritt 4 (19.12.2026): Der Look-Spec-Stack deckte die
      Einstellungsfläche nicht ab. `tests/e2e/settings-look.spec.ts` prüft
      Telegram-Einstellungen und den Bestätigungsdialog (DESIGN-78) in
      beiden Themes bei 390/1280 Breite: Axe nach WCAG, 44px-Zielhöhen,
      Escape lässt die Konfiguration unverändert. Alle Daten sind fiktiv.

- [x] DESIGN-79 (Statuszeile vereinheitlicht) – `refactor: route panel status through one shared line`.
      UX-Schritt 1 (19.12.2026): Die 33 Statusmeldungs-Stellen der
      Verwaltung wiederholten jeweils denselben ARIA-Vertrag
      (`role="status"` bzw. `role={error ? 'alert' : 'status'}`). Sie
      laufen jetzt über `StatusLine` – ein Vertragstest sichert die Rollen,
      die Migration ist DOM-identisch. Die Inhaltsfarben der
      Formularthemen-Vorschau und die Dokument-Layout-Schriften sind als
      bewusst außerhaltbare Farbwerte in DESIGN.md begründet.

- [x] DESIGN-78 (Telegram-Deaktivierung bestätigen) – `fix: confirm disabling the telegram bot`.
      UX-Audit 19.12.2026 (Bedienung/UX-Schritt 2): Die Deaktivierung des
      Telegram-Bots war die einzige destruktive Aktion der Verwaltung ohne
      Bestätigung – ein Klick beendete die Benachrichtigungen sofort. Sie
      folgt jetzt dem etablierten `PositionRemoveDialog`-Muster (Ziel,
      Wirkung, Folgeschritt; Abbrechen ist die sichere Wahl), wie Sperren
      (DESIGN-69a) und Kalenderlink-Erneuerung (DESIGN-69b).

- [x] DESIGN-77 (Termin-Retry benennt seine Stufe) – `fix: name the quiet tier on the schedule retry`.
      Review-Befund 18.12.2026: der Retry „Erneut prüfen" in der
      Terminprüfung des Inline-Editors ist der letzte Retry der Verwaltung
      ohne Tier-Klasse und erscheint in Basis-Primärform. Er wird
      `tertiary-action` wie jeder andere Retry (DESIGN-75/76, H036). Der
      recovery-Button „Serverstand prüfen und Eingaben verwerfen" in
      `EventDetails` bleibt bewusst dominant: im Fehlerzustand ist er die
      einzige sichtbare Aktion und der Nutzer muss sie bewusst ausführen.

- [x] DESIGN-76 (Ordneraktionen benennen ihre Stufe) – `fix: name the action tiers in the event order folder`.
      Review-Befund 18.12.2026: „Pfad kopieren" und „Erneut prüfen" im
      Event-Ordnerstatus tragen keine Tier-Klasse und erscheinen in
      Basis-Primärform. Konvention: Kopier-Aktionen sind `secondary-action`
      (wie „Link kopieren" im Kalender-Panel), Erneut-Prüfen-Retries sind
      `tertiary-action` (wie der Rest der Verwaltung, DESIGN-75/H036).

- [x] DESIGN-75 (Retry-Buttons bleiben leise) – `fix: name the quiet tier on the inquiry retry buttons`.
      Review-Befund 18.12.2026: die Retry-Buttons „Erneut laden"
      (`InquiryPreview`) und „Originalanfrage erneut laden"
      (`WebsiteInquiry`) tragen keine Tier-Klasse und erscheinen damit in
      voll besetzter Primärform – obwohl jeder andere Erneut-laden-Button der
      Verwaltung (`tertiary-action` laut Konvention und H036-Testreihe) eine
      ruhige Stufe nennt. Beide Buttons werden `tertiary-action`; die
      bestehenden Retry-Tests führen die Stufen-Assertion.

- [x] DESIGN-74 (Kalenderlink mitnehmen) – `feat: select the new calendar link when it receives focus`.
      Review-Befund 18.12.2026: der einmal sichtbare Kalenderlink muss zum
      Kopieren manuell markiert werden. Beim Fokus (Klick oder Tab) markiert
      sich der vollständige Link automatisch, damit Zwischenablage-Kopieren
      ohne Suchen funktioniert (NN/g: Fehlervermeidung, geringere
      Anstrengung). Die Kopier-Aktion bleibt unverändert.

- [x] DESIGN-73 (Prüfliste ohne Primary-Wand) – `fix: quiet the import checklist review button`.
      Review-Befund 18.12.2026: jeder Eintrag der Ressourcen-Prüfliste
      (`ImportOverview`) rendert einen Button ohne Tier-Klasse und damit in
      Basis-Primärform – bei mehreren Zusagen eine Primary-Wand, die die
      eigene Aktions-Hierarchie-Regel H036 („eine dominante Primary-Aktion
      pro Abschnitt") bricht. Der Eintrags-Button „Ressourcen prüfen: …"
      wird `secondary-action`; die bestehende H036-Prüfung bekommt einen
      Szenario-Beleg mit einer echten Zusage.

- [x] DESIGN-72 (Statusmeldung aktuell halten) – `fix: drop the created-contact notice when the choice changes`.
      Review-Befund zum Nutzerwunsch 18.12.2026: die Meldung „Kontakt angelegt
      und als Hauptkontakt zugeordnet." bleibt stehen, auch wenn danach ein
      anderer Hauptkontakt gewählt oder entfernt wird (NN/g: Sichtbarkeit des
      Systemzustands). Die Meldung verschwindet bei jeder neuen
      Hauptkontakt-Wahl; der Bestätigungs-Dialog selbst bleibt unverändert.

- [x] DESIGN-71 (Hauptkontakt aus dem Event) – `feat: create the primary contact from the event`.
      Nutzerwunsch 18.12.2026: Aus dem Event heraus einen Hauptkontakt anlegen.
      Im Event-Record („Kontakte bearbeiten") bekommt die Hauptkontakt-Auswahl
      dieselbe Anlage wie die Eventanlage: „Neuen Kunden anlegen" öffnet das
      einzige Kontaktformular (`ContactDialog`) im Anlegen-Modus; ein
      gespeicherter Kontakt (auch ein vorhandener Dubletten-Treffer) wird
      sofort als Hauptkontakt zugeordnet und über den bestehenden
      Inline-Speicherweg gesichert. Keine zweite Validierung, kein zweiter
      Dialog-Stapel, keine echten Daten.

- [x] DESIGN-70 (Arbeitskontext) – `feat: return the work context focus to the search hit`.
      UX-Prüfung Nr. 35 verifikationsgetrieben: die Regressionstests
      (`tests/e2e/work-context-return.spec.ts`) belegen für den Weg
      Suche → Event bzw. Suche → Kontakt, dass Filter (`?q=`) und
      Scrollposition den Browser-Zurück bereits überleben; die konkret
      belegte Lücke war der fehlende Fokus auf den Ausgangstreffer.
      `EventPanel.tsx` und `ContactPanel.tsx` merken den Öffnungs-Treffer und
      geben den Fokus beim Verlassen der Details per `requestAnimationFrame`
      zurück (wie schon die eigene „Zurück"-Aktion). Ein geloeschter Treffer
      bleibt in der nutzbaren Liste. Kein Umbau der Navigation.

- [x] DESIGN-69 (Zugriff/Abos) – `feat: confirm access and feed changes with their effect`.
      UX-Prüfung Nr. 34: Vor „Sperren“, „Abo widerrufen“ und „Link erneuern“
      Ziel, Wirkung und nächste nötige Handlung benennen; nach dem Erneuern
      den neuen Link gezielt kopieren und den abgelösten Link als ungültig
      markieren. Keine Tokens in Logs, Screenshots oder Berichten; keine
      automatische Weitergabe. Erste Einheit (34a): Bestätigungsdialog für
      „Sperren“ in `AccessPanel.tsx`. Zweite Einheit (34b): Widerrufs- und
      Erneuerungs-Dialoge in `CalendarFeedsPanel.tsx` plus Kopier-Aktion für
      den neuen Link. Die Passwortänderung bleibt formbasiert (mehrstufig,
      Wirkung steht im Hinweis).

- [x] DESIGN-68 (Import/Export) – `feat: clarify import scope and group import problems`.
      UX-Prüfung Nr. 33: Vor dem Export den tatsächlichen Umfang nennen und
      Importfehler nach Ursache gruppieren; nach Übernahme die
      Ressourcenprüfliste öffnen lassen. Kein stiller zweiter Import, Filter
      erzeugen keinen falschen Export-Eindruck, Protokolle bleiben frei
      personenbezogener Daten. Erste Einheit (33a): Fehler- und Hinweisliste
      im Importbericht nach Ursache gruppieren mit Anzahl, betroffenen Zeilen
      und Korrekturhinweis. Zweite Einheit (33b): Umfang je Export direkt am
      Link nennen, soweit sicher bekannt. Dritte Einheit (33c): Nach
      erfolgreicher Übernahme die Ressourcenprüfliste für Events mit
      Bestandszusage öffnen.

- [x] DESIGN-67 (Einstellungen) – `feat: guide the settings search to concrete goals`.
      UX-Prüfung Nr. 32: Die vorhandene Einstellungssuche erhält Synonyme und
      konkrete Ziele wie Absenderlogo, Mailkonten, Signaturen, Fristen,
      Nummernkreise oder Steuersatz; jeder Treffer zeigt Ziel und Bereich, die
      Auswahl steuert die Zielüberschrift an und fokussiert sie. Nur bekannte
      Einstellungsbegriffe werden durchsucht; ungespeicherte Änderungen und
      bestehende URLs bleiben respektiert. Erste Einheit (32a): Synonyme und
      Zieltreffer mit „Ziel – Bereich“-Anzeige in `Navigation.tsx`. Zweite
      Einheit (32b): Zielüberschriften per Hash-Ziel ansteuern und fokussieren,
      inklusive direkter URL, Rücksprung und Tastaturauswahl.

- [x] DESIGN-66 (Formulare) – `feat: compare inquiry form changes before publishing`.
      UX-Prüfung Nr. 31: Vor der Veröffentlichung eine Änderungsliste
      geänderter Pflichtfelder, Bedingungen und eigener Felder zeigen und den
      Weg bis zur Eventübernahme mit einem fiktiven Beispiel nachzeichnen;
      jede Beispielantwort bekommt ihr Zielfeld oder „Nur im Original“.
      Veröffentlichung bleibt eine eigene, explizite Entscheidung. Erste
      Einheit (31a): leseender Diff-Endpoint
      `GET /api/v1/inquiry-forms/:id/changes` (Entwurf gegen letzten
      Stand, ohne Stand gegen Standardformular) mit Unit- und
      Integrationstests. Zweite Einheit (31b): Änderungsliste im
      Veröffentlichungs-Dialog. Dritte Einheit (31c): fiktives Beispiel mit
      Zielfeld-Zuordnung; Testdaten lösen keine echte Anfrage, Mail oder
      Reservierung aus.

- [x] DESIGN-65 (Produkte/Reservierungen) – `feat: simulate what an offer would reserve`.
      UX-Prüfung Nr. 30: „Beispiel prüfen“ simuliert, welche Ressource der
      Angebot-Entwurf für sein Event mit welcher Menge reservieren würde,
      ohne zu buchen. Vor dem Angebot ist klar, welche Position welche Box
      reservieren würde und welche optional bleibt; das Ergebnis gliedert
      sich nach benötigter Menge, möglichen Einheiten und offenen
      Entscheidungen und nutzt dieselbe Fachlogik wie die echte Belegung.
      Die Simulation ist leseend: keine Reservierung, keine Aufgabe. Erste
      Einheit (30a): leseender Simulations-Endpoint mit Integrations tests
      für Menge 2 bei nur einer freien Einheit, deaktivierte Einheiten,
      gesperrte Ressource, fehlendes Datum, inaktives Event, Tenant-
      Isolierung sowie 401/404. Zweite Einheit (30b): „Reserviert bei …“
      je Produktposition im Entwurf. Dritte Einheit (30c): Dialog „Beispiel
      prüfen“ mit dem gegliederten Ergebnis und fiktivem Beispiel.

- [x] DESIGN-64 (Events/Produkte) – `feat: explain event removal and restore in dialogs`.
      UX-Prüfung Nr. 29: Folgen von Archivieren, Löschen und Wiederherstellen
      zeigen. Pro Aktion nennen, was erhalten bleibt, was entfällt und welcher
      Folgeschritt nötig ist; der Dialog nennt den betroffenen Eintrag, die
      konkreten Folgen und eine sichere Abbruchaktion. Erste
      Einheit (29a): Dialog für Event-Löschen und Wiederherstellen nennt den
      betroffenen Eintrag samt Status und konkrete Folgen; nach der
      Wiederherstellung bietet „Ressourcen prüfen“ die Akte im
      Ressourcenbereich an. Zweite Einheit (29b): Lösch-Dialog im Katalog
      nennt die Folgen klar (entfernt aus dem Katalog, ohne UI-Weg
      zurückholbar, Belege behalten Referenz und gespeicherte Werte);
      der Position-Entfernen-Dialog im Entwurf trennt Event vom Katalog
      („Produktkatalog bleibt unberührt“). Der alte product_in_use-Zweig
      entfällt, da b266526 genutzte Produkte regulär entfernt; die drei
      Fälle (vom Event lösen, global archivieren, Event wiederherstellen)
      sind getrennt getestet. Dritte Einheit (29c): Datei-Archivierung im
      Dialog-Muster (nennt Datei und Folgen: nicht wiederherstellbar,
      Download entfällt, Eventzuordnungen bleiben); Rückgängig nur bei
      tatsächlich reversiblen Aktionen, beidseitig fixiert durch Tests.

- [x] DESIGN-63 (Ressourcen) – `feat: prepare a block time from the calendar`.
      UX-Prüfung Nr. 28: Kalender und Sperrzeiten verbinden. Aus einer
      Einheit am gewählten Tag „Sperrzeit vorbereiten" mit übernommenem
      Zeitraum, Grund und Vorschau auf Konflikte öffnen; Rückkehr zu Datum
      und Ansicht. Erste Einheit (28a): Die Kalender-API nennt je Einheit
      ihr `resourceId` für den Deep-Link, plus Integrationstest. Zweite
      Einheit (28b): Die Zell-Aktion „Sperrzeit vorbereiten" (Tastatur und
      Touch) öffnet den vorhandenen Sperrzeitdialog mit Einheit und
      Zeitraum. Dritte Einheit (28c): Konflikte werden vor dem Speichern
      am Zeitraum erklärt; parallele Buchung zwischen Vorschau und
      Speichern bleibt durch den Ausschlussconstraint ausgeschlossen.

- [x] DESIGN-62 (Ressourcen) – `feat: show the order folder's state and path`.
      UX-Prüfung Nr. 27: Auftragsordner auffindbar machen. Für berechtigte
      Buchungen genau eine passende Zustandszeile: kopierbarer Pfad,
      „Wird vorbereitet" (gebucht, Ordner noch ausstehend) oder „Status
      unbekannt" mit „Erneut prüfen" bei Netzfehler. NAS-Arbeitskopie,
      Bibliothek und Kundenfreigabe unterscheiden; „Noch nicht erstellt" nur
      bei bestätigtem Zustand. Erste Einheit (27a): Die Route
      `GET /order-folder` nennt neben dem Pfad den Zustand `ready`,
      `pending` (berechtigt, noch ausstehend) oder `none` nach derselben
      Regel wie der Worker, plus Integrationstests. Zweite Einheit (27b):
      Zustände und „Pfad kopieren"/„Erneut prüfen" in
      `EventOrderFolder.tsx` plus Komponenten-Tests.

- [x] DESIGN-61 (Ressourcen) – `feat: tell the portal and guest audiences apart`.
      UX-Prüfung Nr. 26: Kundenportal und Gästegalerie klar trennen. Zwei
      getrennte Zeilen mit Publikum zuerst („Für Auftraggeber“/„Für Gäste“),
      je mit Inhaltsarten, Freigabestand und Ablaufdatum; „Vorschau“ vor dem
      Teilen, „Link kopieren“ nur bei gültigem Zugriff. Sperren/Erneuern
      konkret benennen, Gästegalerie nie mit Verträgen oder Rechnungen.
      Erste Einheit (26a) in `7c5a0aa`: Sichtbare Trennung und Inhaltsangaben
      in `EventPortal.tsx`/`EventGuestGallery.tsx` plus Komponenten-Tests.
      Zweite Einheit (26b): „Vorschau“ vor dem Teilen, „Link kopieren“ erst
      bei gültigem Zugriff (`published`), Integrationstest für den
      abgelaufenen Kundenportal-Link (Kern und Gateway altern zusammen).

- [x] DESIGN-60 (Ressourcen) – `feat: track print layout releases per version`.
      UX-Prüfung Nr. 25: Drucklayout bis zur Freigabe verfolgen. Aktiver
      Dateiname mit Version, Freigabe und Gerätestand; ältere Versionen unter
      „Verlauf“. Nach neuer Datei steht „Freigabe ausstehend“, und keine
      Datei erbt die Freigabe einer anderen. Erste Einheit (Datenmodell
      `print_layout_reviews`, Migration 0138, API mit Integrationstests) in
      `dc73bfa`; Zweite Einheit (Freigabe-Anzeige in der Eventakte mit
      Komponenten- und E2E-Tests) folgt in diesem Eintrag.

- [x] DESIGN-59 (Ressourcen) – `feat: track agreed pickup, delivery and return`.
      UX-Prüfung Nr. 24: Abholung, Lieferung und Rückgabe getrennt führen.
      Je Event eine Zeile je Art mit vereinbartem Zeitfenster, Ort,
      Ansprechpartner und Zubehör-Checkliste; „erledigt“ folgt der Checkliste
      (leere Checkliste: manuell), fehlende Angaben und Konflikte zur
      Ressourcenbelegung in Textform. Erste Einheit (Datenmodell
      `event_logistics`, Migration 0137, Kern und API mit
      Integrationstests) in `67360e2`; Zweite Einheit (Logistikbereich in der
      Eventakte mit Komponenten- und E2E-Tests) folgt in diesem Eintrag. Ein
      logistischer Termin verändert keine bestätigte Reservierung.

- [x] DESIGN-58 (Aufgaben) – `feat: create tasks from event notes and messages`.
      UX-Prüfung Nr. 23: Telefonabsprachen in eine Aufgabe überführen. Aus
      einer Event-Notiz oder zugeordneten Nachricht „Als Aufgabe" öffnen;
      Event, kurzer Titel und Quellenverweis (`tasks.source`, Migration 0136) sind vorbelegt, die Fälligkeit bleibt leer und wird bewusst
      gewählt. Erst „Aufgabe anlegen" speichert; danach zeigt die Notiz
      „Zur Aufgabe" und die Aufgabe „Zur Quelle". Der Quellentext wird nie
      in die Aufgabenliste kopiert. Erste Einheit (Datenmodell, Notizen,
      Rückverfolgung) in `d82c882`; Zweite Einheit (zugeordnete Nachrichten
      im Postfach, `?ta_taskmail` in die Eventakte, „Zur Quelle" öffnet das
      Postfach) folgt in diesem Eintrag. Ohne zugeordnetes Event fehlt der
      Auftrag-link gezielt; die Zuordnung steht direkt im Mailleser daneben.

- [x] DESIGN-57 (Kommunikation) – `feat: simplify delivery recovery`.
      Fehlgeschlagene Mails gezielt im Editor korrigieren, unklare Zustellung
      im Gesendet-Ordner prüfen. Abnahme sind erhaltene Inhalte und kein
      automatischer Neuversand.

- [x] DESIGN-56 (Kommunikation) – `feat: simplify message assignment`.
      Eventvorschläge mit Datum, Ort und Kontakt unterscheiden. Adresstreffer
      nur manuell zuweisen und die Nachricht nach Zuordnung geöffnet halten.

- [x] DESIGN-55 (Kommunikation) – `feat: simplify message sending`.
      Empfänger, Kopien, Zeit und Anhänge vor dem Versand zusammenfassen.
      Veraltete Vorschauen kennzeichnen und Platzhalter direkt erreichbar machen.
      Unklare Versandaufträge gegen doppelte Ausführung schützen.

- [x] DESIGN-54 (Kommunikation) – `feat: simplify mailbox attachments`.
      Gemeinsame Anhangsauswahl für neue Mail, Antwort und Entwurf.
      Abnahme sind erhaltene Anhänge beim Wiederöffnen und isolierte Eventdateien.

- [x] DESIGN-53 (Aufgaben) – `feat: simplify task rescheduling`.
      Einzelne offene manuelle Aufgaben direkt am Datum verschieben. Morgen,
      nächsten Werktag (Mo–Fr) oder Datum wählen, Datum bestätigen und geschützt
      zurücknehmen. Automatische und wiederkehrende Aufgaben bleiben getrennt.

- [x] DESIGN-52 (Dokumente) – `feat: simplify receivables work queue`.
      Offene oder überfällige Rechnungen aus der gefilterten Liste bearbeiten.
      Reihenfolge, Fristen, Nachrichten und ungeklärte Zahlungen sichtbar halten.

- [x] DESIGN-51 (Dokumente) – `feat: simplify payment entry`.
      Rechnungsnummer, offenen Betrag, Eingabe und Rest vor dem Speichern
      gemeinsam zeigen. Verdächtige Beträge und mögliche Dopplungen markieren.
      Nach unklarer Antwort den Zahlungsstand neu laden und prüfen lassen.

- [x] DESIGN-50 (Dokumente) – `feat: simplify document follow-ups`.
      Folgebelege am Ausgangsbeleg öffnen und erlaubte Folgeaktionen mit
      Begründung anbieten. Abnahme sind vorhandene Rechnungen ohne Neuanlage
      sowie gesperrte Wege ohne Umgehung bestehender Prüfungen.

- [x] DESIGN-49 (Disposition) – `feat: plan callbacks with resource holds`.
      Beim Vormerken optional eine datierte Wiedervorlage mit Kanal anlegen.
      Abnahme sind getrennte Fristen und keine doppelten Aufgaben bei Wiederholung.

- [x] DESIGN-48 (Eventakte) – `feat: preview event schedule changes`.
      Betroffene Ressourcen vor Terminänderung mit Puffern und manuellen Zeiten
      prüfen. Übernahme ausdrücklich bestätigen, Konflikte und Entwurf erhalten.

- [x] DESIGN-47 (Eventanlage) – `feat: simplify event contact selection`.
      Weitere Kontakte einzeln suchen, hinzufügen und entfernen. Hauptkontakt
      schützen und mögliche Dubletten vor dem Anlegen zur Auswahl anbieten.
      Abnahme sind Auswahl ohne Zusatztaste und Erhalt des Evententwurfs.

- [x] DESIGN-46 (Eventakte) – `feat: suggest the next event action`.
      Einen begründeten nächsten Schritt und aufklappbare offene Punkte aus
      gespeicherten Zuständen zeigen. Aufgaben aus der Agenda gezielt öffnen,
      Konflikte sichtbar halten und manuelle Priorisierung ermöglichen.
      Abnahme sind gezielte Navigation und unveränderte Daten beim Öffnen.

- [x] DESIGN-45 (Eventakte) – `feat: review website inquiries in event records`.
      Original und aktuellen Stand für Datum, Ort, Paket und Kontakt gemeinsam
      prüfen. Eindeutige Werte ausdrücklich übernehmen, offene Angaben für
      eine freiwillige Nachfrage zusammenstellen. Bestehende Events verwenden.
      Abnahme sind Vergleich, geschützte Übernahme und unveränderte Originale.

- [x] DESIGN-44 (Disposition) – `feat: suggest available event resources`.
      Verknüpfte Produktpositionen als unverbindliche Auswahl vorschlagen.
      Abnahme sind eindeutige Verfügbarkeit, erhaltene manuelle Auswahl und
      ausdrückliches Speichern ohne Reservierung beim Öffnen.

- [x] DESIGN-43 (Abläufe / NF-09) – `feat: simplify workflow steps and preview impact`.
      Schritte kompakt bearbeiten und Auswirkungen auf bestehende offene
      Aufgaben vor dem Speichern mandantensicher anzeigen. Entfernte Schritte
      und fehlgeschlagene Vorschauen ausdrücklich erklären.

- [x] DESIGN-42 (Dokumente / NF-09) – `feat: save drafts before opening preview`.
      Geänderte gültige Entwürfe mit einer Aktion speichern und die bestätigte
      Version anzeigen. Optionen und offene Summen kennzeichnen, Konflikte
      erhalten und Vorschaufehler ohne erneutes Speichern wiederholen.

- [x] DESIGN-41 (Eventakte / NF-09) – `feat: show inline save state near edits`.
      Kontakt- und Eventfelder lokal als offen, speichernd oder gespeichert
      kennzeichnen. Fehler erhalten Eingaben, Escape verwirft nur offene
      Eingaben. Notizen bleiben ausdrücklich speicherbar. Komponenten und
      Chromium auf kleinen und großen Bildschirmen prüfen.

- [x] DESIGN-40 (BKP023 / NF-09) – `feat: show individual mail upload results`.
      Lokale Anhänge je Datei prüfen, sicher wiederholen oder entfernen.
      Bekannte Gesamtgröße und unbekannte PDF-Größen anzeigen. Versand und
      Entwurf während offener Uploads oder Fehler verhindern.

- [x] DESIGN-39 (BKP023 / NF-09) – `feat: simplify selecting multiple mail attachments`.
      Vorhandene Eventdateien, Dokumente und Bibliotheksdateien suchen, mehrere
      markieren und gemeinsam anhängen. Pflicht-PDF und Direktwahl erhalten,
      Abschluss auf kleinen Bildschirmen erreichbar halten.

- [x] DESIGN-38 (BKP-Dateien / NF-09) – `feat: upload multiple files directly to an event`.
      Dateien direkt in der Eventakte ablegen oder auswählen. Status je Datei
      anzeigen, fehlgeschlagene Übertragungen sicher wiederholen und bestehende
      Zuordnungen weiter anbieten.

- [x] DESIGN-37 (UI-BKP-15 / RE-04–07 / NF-09) – `feat: simplify resource selection in the event record`.
      Kompakte Auswahl mit Terminübersicht, sichtbarer Verfügbarkeit und
      einzelnen Dispositionsdetails. Auswahl erhält geprüfte Zustände;
      Zeitraumänderungen invalidieren nur betroffene Einheiten. Komponenten-
      und Chromium-Prüfung mit vier Einheiten bei 320/390/1280 px.

- [x] DESIGN-36 (BKP023 / BKP016 / NF-09) – `feat: put writing first in event and document mail dialogs`.
      Nachricht direkt nach dem Betreff in beiden Maildialogen. Auf 320 px
      mindestens 150 px Schreibfläche im ersten Dialogausschnitt. Vorlagen,
      Anhänge und die Bestätigung vor dem Überschreiben bleiben erreichbar.

- [x] DESIGN-35 (BKP006.4 / SYS-02 / NF-09) – `feat: find settings by task from desktop and mobile`.
      Alle 17 Bereiche über Bezeichnungen und vertraute Begriffe direkt finden.
      Tastatur, Schließen ohne Wechsel und Auswahl auf kleinen wie großen
      Bildschirmen abnehmen. Bestehende Navigation und URLs bleiben erhalten.

- [x] DESIGN-34 (BKP011 / KO-01 / KO-06 / NF-09) – `feat: make contact search and direct calling easier`.
      Kontaktverzeichnis mit klaren Suchergebnissen, Rückkehr zur Gesamtliste
      und getrennten direkten Anrufzielen für Festnetz und Mobil. Bei 320,
      390 und 1280 px prüfen, ungesicherte Änderungen schützen.

- [x] DESIGN-33 (BKP016 / AG-02 / NF-09) – `feat: streamline document line editing across screen sizes`.
      Beschreibung über die verfügbare Breite, zusammenhängende Preiszeile auf
      breiten Flächen und kompakter Infotext. Mobile Preisgruppe, lange Texte und
      44-Pixel-Ziele bleiben in beiden Farbschemata benutzbar.

- [x] DESIGN-32 (BKP023 / NF-09) – `feat: give mailbox drafts a focused writing surface`.
      Im Postfach stehen Empfänger, Betreff, Schreibfläche und Versand im Vordergrund.
      Versandzeit bei Bedarf öffnen, prüfen und entfernen. Bei 320, 390 und
      1280 px ohne Seitenüberlauf mit Tastatur und Entwurf testen.

- [x] DESIGN-31 (BKP007.3 / EV-04 / NF-09) – `feat: show and remove applied event filters from the agenda`.
      Die Agenda zeigt angewandte Such-, Status-, Datums- und Artfilter
      in Klartext. Ein Klick entfernt nur das gewählte Kriterium.
      Schnellansichten werden mobil nicht doppelt gezeigt. Abnahme per
      Tastatur, Zurück, langer Suche, Einzelstatus und Zeitraum.

- [x] DESIGN-30 (BKP022 / MAIL-UI-04 / NF-09) – `feat: put message content before mailbox administration`.
      Die gelesene Mail beginnt mit Navigation, Betreff, Absender und Text.
      Antworten und Bearbeiten folgen direkt unter der Nachricht.
      Eventzuordnung und Kontaktanlage bleiben erreichbar. Abnahme
      mit und ohne Eventbezug in schmaler und breiter Lesespalte.

- [x] DESIGN-29 (BKP022 / MAIL-UI-04 / NF-09) – `feat: navigate consecutive messages inside the mail reader`.
      Pfeile und Positionsanzeige erschließen die sichtbaren Nachrichten
      einer Postfachseite direkt im Lesebereich. Die Grenzen respektieren
      Gruppierung und Entwürfe. Abnahme per Touch und Tastatur, mit
      Rückkehr zur richtigen Zeile und ohne Änderung des Bearbeitungsstands.

- [x] DESIGN-28 (BKP022 / MAIL-UI-04 / NF-09) – `feat: read website inquiries alongside the inbox list`.
      Am Schreibtisch öffnet die Auswahl die Originalanfrage in einem
      Lesebereich neben der Liste. Beim Wechsel bleiben die Zeilen stabil.
      Schmal erscheint der Inhalt unter seiner Zeile. Abnahme per Tastatur,
      Größenwechsel, Direktlink, lange Inhalte und unveränderte Originaldaten.

- [x] DESIGN-27 (BKP013 / EV-04 / NF-09) – `feat: bring event status and schedule into the mobile opening view`.
      Die mobile Eventakte bündelt Status, Speichern und Bearbeiten.
      Bei 390 × 844 ist der Terminbeginn über der festen Navigation
      sichtbar. Abnahme bei 320 und 390 px ohne verkleinerte Aktionen.

- [x] DESIGN-26 (BKP013 / EV-04 / NF-09) – `feat: organize event details around a booking action bar`.
      Status und Speichern stehen am Schreibtisch direkt über den
      zusammengehörigen Stammdaten. Beginn und Ende stehen nebeneinander,
      Kontakt und Ort bleiben in der Kontextspalte. Abnahme bei 1440 px,
      mit schmaler Rückfallansicht, Hell- und Dunkelmodus.

- [x] DESIGN-25 (BKP007.3 / EV-04 / NF-09) – `feat: filter mobile events by inquiry and upcoming dates in one tap`.
      Auf dem Telefon schalten „Anfragen“ und „Ab heute“ direkt
      in der Agenda den jeweiligen Filter ein und aus. Beide Filter lassen
      sich kombinieren. Suche, andere Kriterien, Abbrechen im Filterdialog
      und der Zurück-Weg bleiben erhalten. Abnahme ab 320 px und per Tastatur.

- [x] DESIGN-24 (BKP014 / EV-04 / NF-09) – `feat: group events into a responsive monthly agenda`.
      Eine zusammenhängende Monatsagenda löst die einzelnen Schattenkarten ab.
      Datum, Zeit, Anlass, Ort, Status und Belegung bilden am Schreibtisch
      feste Lesespalten. Auf dem Telefon stehen Datum und Zeit zusammen.
      Abnahme mit langen Werten, Tagesbuchungen, Aktionsmenü und beiden
      Farbschemata bei 320 bis 1440 px.

- [x] DESIGN-23 (BKP016 / AG-02 / NF-09) – `fix: keep draft pricing controls readable and easy to tap in both themes`.
      Die Leiste „Positionen“ bleibt auch im Dunkelmodus dunkel.
      Brutto und Netto bieten jeweils mindestens 44 px hohe Ziele.
      Abnahme im leeren Angebot bei 320 und 1280 px in beiden Farbschemata.

- [x] DESIGN-22 (BKP014 / EV-04 / NF-09) – `style: align schedule and resource details in wide event cards`.
      Auf breiten Eventkarten lassen sich Zeiten, Kontakt und zugewiesene
      Ressourcen an einer einheitlichen Position vergleichen. Schmale
      Karten stapeln die Daten weiterhin. Abnahme mit Uhrzeit, Tagesbuchung,
      langen Werten, Tastatur und beiden Farbschemata.

- [x] DESIGN-21 (BKP018.1b / UI-PARITY-01 / NF-09) – `fix: keep settings navigation reachable in long desktop forms`.
      Auf dem Desktop bleibt die Bereichsauswahl beim Scrollen in langen
      Einstellungen erreichbar. Alle 17 Links bleiben per Tastatur zugänglich.
      Ein Wechsel zeigt den Anfang des Zielbereichs, ohne Eingaben zu verwerfen.
      Die mobile Auswahl und Browser-Zurück bleiben funktionsfähig.

- [x] DESIGN-20 (BKP016 / AG-02 / NF-09) – `feat: save document drafts from the keyboard without losing focus`.
      Strg+S oder ⌘S speichert gültige Änderungen innerhalb des Entwurfs
      über das vorhandene Formular. Kein zweiter Auftrag durch Tastenwiederholung.
      Der Fokus kehrt zur Eingabe zurück, wenn er nicht bewusst gewechselt
      wurde. Prüfung mit Tastatur, ungültigen Werten und beiden Modifikatortasten.

- [x] DESIGN-19 (BKP013 / EA-01 / NF-09) – `feat: jump to contact and location from mobile event details`.
      In den mobilen Eventdetails führt eine Aktion im Kopf direkt zu Kontakt
      und Ort. Die vorhandene Gruppe öffnet sich, der Tastaturfokus folgt.
      Kein neuer Verlaufseintrag, keine Doppelung der Daten oder Formulare.
      Abnahme mit Tastatur und in beiden Farbschemata.

- [x] DESIGN-18 (BKP023 / ET-04 / NF-09) – `feat: fold extra formatting tools in narrow mail editors`.
      Bei wenig Platz steht vor dem Mailtext eine Zeile mit Grundformaten
      und einer Schaltfläche für weitere Werkzeuge. Alle Formatierungen
      bleiben per Tastatur erreichbar. Breite Editoren zeigen die Werkzeuge
      direkt. Abnahme per Chromium in beiden Farbschemata.

- [x] DESIGN-17 (BKP012 / EA-02 / NF-09) – `style: bring new event actions into reach on small screens`.
      Beim Anlegen sind Datum, Kundensuche, Eventart und Speichern auf
      kleinen Bildschirmen ohne unnötiges Scrollen erreichbar. Zusätzliche
      Angaben und Kontaktanlage bleiben tastaturbedienbar. Prüfung bei
      320, 390 und 1280 px in beiden Farbschemata.

- [x] DESIGN-16 (BKP007 / UI-BKP-02 / NF-09) – `fix: retain keyboard focus when combining event filters`.
      Die Tastatur bleibt nach Auswahl in der Filterspalte beim ausgelösten
      Status, Zeitraum oder Sortierfeld. URL, Zurück-Navigation, Übernahme
      freier Eingaben und mobile Filterentwürfe bleiben funktionsfähig.

- [x] DESIGN-15 (BKP007 / UI-BKP-02 / NF-09) – `style: keep booking filters in view on laptop screens`.
      Bei einer Fensterhöhe von 768 px bleiben alle fünf Buchungsstatus
      ohne Scrollen erreichbar. Zeitraum und Status sind klar gruppiert.
      44-px-Ziele, Auswahlmarkierung, Tastatur und mobiler Filter bleiben erhalten.

- [x] DESIGN-14 (BKP018 / DV-04 / NF-09) – `fix: group document layout settings by available width`.
      In den Einstellungen passen Absender und Geschäftsfußzeile auf breiten
      Flächen in jeweils zwei Zeilen. Auf dem Handy stehen Postleitzahl und Ort
      nebeneinander, längere Eingaben behalten die volle Breite. Abnahme per
      Chromium mit beiden Farbschemata, Tastaturreihenfolge und Überlaufprüfung.

- [x] DESIGN-13 (BKP016 / AG-02 / NF-09) – `feat: save document drafts from the editor header`.
      In geänderten Entwürfen tritt „Speichern“ oben an die Stelle der
      gesperrten Vorschau. Beide Speicherwege verwenden dasselbe Formular
      und dieselben Prüfungen. Nach erfolgreicher Speicherung ist die
      Vorschau wieder verfügbar. Abnahme per Tastatur, mobil und am Desktop.

- [x] DESIGN-12 (BKP009 / RE-02 / NF-09) – `fix: separate resource names from stock in responsive lists`.
      Ressourcennamen und Bestand bleiben optisch getrennt. Auch lange Werte,
      Kategorie, Zustand und eine Sperre sind vollständig erkennbar. Jede
      Zeile öffnet die Akte mit einem Tastaturziel und mindestens 44 px Höhe.
      Abnahme bei 320, 390, 768 und 1280 px in beiden Themes.

- [x] DESIGN-11 (BKP008 / NF-09) – `style: bring the mobile month and its controls into view`.
      Kalenderzeitraum und Navigation stehen auf schmalen Geräten zusammen.
      Mehr Tage sind ohne Scrollen zu sehen. Kalenderdatum, Ansicht, Legende,
      Buchungshinweis und Bestandswarnungen bleiben zugänglich. Abnahme per
      Tastatur und in beiden Themes bei 320, 390, 720, 768, 1280 und 1440 px.

- [x] DESIGN-10 (BKP011 / KO-01 / NF-09) – `feat: bring related events and contact actions into mobile reach`.
      Die mobile Kontaktakte zeigt zuerst die gespeicherten Angaben und
      verknüpften Events. Die Direktbearbeitung öffnet auf Wunsch, bleibt bei
      ungespeicherten Änderungen sichtbar und ist am Desktop immer verfügbar.
      Abnahme bei 320, 390 und 1280 px mit Tastatur, Kontaktlinks und Escape.

- [x] DESIGN-09 (BKP022 / MAIL-UI-04 / NF-09) – `feat: open events directly from incoming website inquiries`.
      Im Mailordner „Anfragen“ zeigen geschlossene Zeilen Formularwerte
      und Eingangszeit. Verknüpfte Events sind ohne Aufklappen erreichbar.
      Die vollständige Originalanfrage bleibt per Tastatur zugänglich.
      Abnahme mit und ohne Verknüpfung, langen Werten, 320, 390 und 1440 px.

- [x] DESIGN-08 (BKP022 / MAIL-UI-04 / NF-09) – `feat: show mail content first on phones`.
      Bis 540 px wechseln Nutzer den Mailordner über eine kompakte Auswahl
      neben „Neue Mail“. Zähler, Fehlermeldungen, Entwurfsschutz und Rückkehr
      zur Nachricht bleiben erhalten. Abnahme bei 320 und 390 px sowie im
      dreispaltigen Postfach mit Tastatur, Ordnerwechsel und axe.

- [x] DESIGN-07 (SYS-02 / NF-09, Hauptnavigation) – `fix: keep mobile workspace tools on one row`.
      Bei 320 bis 390 px stehen Menü, Seitentitel, Suche, Posteingang und
      Farbschema zusammen. Die vier Ziele bleiben mindestens 44 px groß.
      Lange Titel dürfen umbrechen. Die geöffnete Suche hat eine eigene Zeile.
      Abnahme in Aufgaben, Dokumenten und Einstellungen mit Suche und Escape.

- [x] DESIGN-06 (BKP026.b / TASKS-01 / NF-09) – `feat: bring urgent tasks into view on phones`.
      In der globalen Aufgabenliste bleiben Suche und Anlegen sofort verfügbar.
      Auf schmalen Bildschirmen lassen sich die fünf Auswahlfelder gemeinsam
      einblenden. Änderungen bleiben beim Zuklappen sichtbar gezählt und
      wirksam. Abnahme mit Tastatur, 320, 390 und 1280 px und im Event-Reiter.

- [x] DESIGN-05 (UI-BKP-05 / BKP019.e / NF-09) – `style: keep document amounts and actions readable across screen sizes`.
      In der Dokumentübersicht bleiben Betrag mit Währung, Datum, Nummer und
      Zahlungsstand lesbar. Auf schmalen Flächen sind alle Angaben und das
      Aktionsmenü ohne seitliches Scrollen erreichbar. Abnahme mit fiktiven
      Angeboten und Rechnungen von 320 bis 1440 px, Tastatur und beiden Themes.

- [x] DESIGN-04 (BKP013 / NF-09) – `fix: keep mobile event controls clear of fixed navigation`.
      In der mobilen Eventakte bleiben fokussierte Felder zwischen Werkzeugleiste
      und Bereichsnavigation sichtbar. Fünf beschriftete Bereiche mit passenden
      Symbolen, eindeutiger Auswahl und mindestens 44 px großen Zielen prüfen.
      Abnahme bei 320 und 390 px, mit Tastatur, Gestenbereich und beiden Themes.

- [x] DESIGN-03 (SYS-02 / NF-09, Hauptnavigation) – `feat: make global search accessible from every workspace`.
      Die Suche nach Events und Kontakten erhält auf breiten Bildschirmen eine
      lesbare Beschriftung mit Tastenkürzel. Strg+K und ⌘K fokussieren die Suche
      auch nach einem Bereichswechsel. Eingabefelder, Editoren, offene Dialoge
      und ungespeicherte Eingaben bleiben geschützt. Escape bringt den Fokus
      zurück. Mobil bleibt der kompakte Suchknopf erhalten.

- [x] DESIGN-02 (BKP007 / UI-BKP-02) – `style: bring event details and actions into view`.
      Eventliste und Ansichtswechsel für Büro und Smartphone. Die erste Karte
      beginnt auf 390 px Breite vor 275 px, das Zeilenmenü sitzt neben dem
      Event und bleibt bei 320 px mindestens 44 px groß. Datum, Status, Ort,
      Filter, Kalender und Tastaturbedienung bleiben erhalten. Helle und dunkle
      Darstellung in Chromium prüfen.

- [x] DESIGN-01 (Weiterentwicklung von BKP005) – `style: refine shared admin surfaces and controls`.
      Gemeinsame Flächen, Schriftbild, Fokus, Aktionen und Eingabefelder in beiden
      Farbschemata. Abnahme an synthetischen Listen, Formularen und Dialogen
      von 320 bis 1440 px, mit Kontrastprüfung, Tastatur und Touch-Zielgrößen.
      Statussemantik, Routen und gespeicherte Präferenzen bleiben erhalten.

## Auftragsordner und Fotoübergabe (Nutzauftrag 11.12.2026)

Entscheidungen: Auftragsordner auf dem Synology-NAS unter
`/volume1/Backup/Aufträge`; Fotos legt der Betreiber dort ab und gibt sie
per Knopf frei; Kunde lädt als ZIP oder sieht eine kleine Galerie;
Löschfrist am Event (Vorgabe 30 Tage in den Einstellungen), Warnmail mit
einmaliger Verlängerung durch den Kunden, letzte Warnung, Löschen 7 Tage
danach; alle Mails als Du- und Sie-Vorlage. Siehe
[Auftragsordner](docs/order-folders.md).

- [x] **NAS-01 — Auftragsordner auf dem NAS.** Für jedes gebuchte Event
      mit Datum legt der Worker `<Jahr>/FB <Datum> <Kunde>` mit „Uploads“,
      „Drucklayout“, „Dokumente“ und „Fotos“ an und kopiert festgeschriebene
      PDFs und Kunden-Uploads einmal hinein (nie überschreiben, „ (2)“).
      Ohne Markierungsdatei in der Wurzel schreibt er nichts; die Schleife
      zählt nicht zur Bereitschaft. Migration 0130, API
      `GET /api/v1/events/:id/order-folder`, Karte „Auftragsordner“ in der
      Akte. Abnahme: Integration (Markierung, Statusfilter, Mandant,
      Doppelname, Kopien, kein Überschreiben, kein Neuanlegen, Umbenennen,
      Ausfall), Unit (Worker-Anbindung), Komponente (Karte). Commit
      `feat: keep a NAS folder for every booked event`.
- [x] **PORTAL-04a — Fotos freigeben, Galerie und ZIP.** Knopf „Fotos
      freigeben“ in der Karte „Auftragsordner“; der Worker liest JPG/PNG
      aus „Fotos“, rendert Galerie- und Vorschaubild (sharp) und legt alle
      drei verschlüsselt mit einem Schlüssel je Event im Fotospeicher ab;
      der Schlüssel reist nur im versiegelten Portalinhalt. Das Gateway
      zeigt eine PhotoSwipe-Galerie, Einzel-Downloads und ein gestreamtes
      ZIP. Grenzen 10 GB, 3.000 Fotos, 200 MB je Foto. Migration 0131,
      API `GET/POST /api/v1/events/:id/photos`. Abnahme: Integration
      (Freigabe, Ordner, leere/zu große Ordner, Versiegelung, neu
      einlesen, Galerie, ZIP, fremder Token, Schleife), Unit
      (Worker-Anbindung), Komponente (Karte). Commit
      `feat: release event photos to the customer portal`.
- [x] **PORTAL-04b — Info-Mail und Logo.** Einstellungen → Vorlagen →
      „Fotos verfügbar“ wählt je eine Mail-Vorlage für Sie und Du; nach dem
      ersten erfolgreichen Einlesen geht sie einmal über den Postausgang an
      den Hauptkontakt, mit neuem Platzhalter `{{portalLink}}`. Fehlt
      Adresse, Link, Vorlage, Konto oder ein Platzhalterwert, nennt die
      Karte den Grund und das nächste Einlesen versucht es erneut. Das
      Portal zeigt das Dokumentlogo (verkleinert, im versiegelten Inhalt).
      Migration 0132, API `GET/PUT /api/v1/settings/photos`. Abnahme:
      Integration (Einstellungen, einmalige Mail mit Link, Gründe, Logo),
      Komponente (Einstellungen, Kartenstatus). Commit
      `feat: tell customers when their photos are ready`.
- [x] **PORTAL-05a — Löschfrist der Fotos.** Frist in Tagen ab Freigabe
      am Event (Karte), Vorgabe 30 in Einstellungen → Kundenportal → „Foto-
      verfügbar“. Nach Ablauf geht die Lösch-Warnung, 7 Tage später die
      letzte Warnung (bei Verlängerung 30 Tage nach Fristende), weitere 7
      Tage später löscht der Worker die Portal-Kopien; der NAS-Ordner bleibt.
      Je Warnung eine Vorlage für Sie und Du, neuer Platzhalter
      `{{photoDeadline}}`. Ohne zustellbare Warnung wird nicht gelöscht; die
      Karte nennt Termin, Warnungen und den Grund. Das Portal zeigt
      „verfügbar bis“. Migration 0133, API
      `PUT /api/v1/events/:id/photos/retention`. Abnahme: Integration
      (Ablauf mit Zeitpunkten, Halt ohne Vorlage, Löschung, neue Freigabe,
      Frist am Event), Komponente (Einstellungen, Kartenstatus, Frist).
      Commit `feat: delete portal photos after their period`.
- [x] **PORTAL-05b — Verlängerung im Portal.** Nach der Lösch-Warnung
      zeigt das Portal „Um 30 Tage verlängern“; der Klick wartet im Gateway
      (nur Link und Zeitpunkt, Gateway-Migration 0008) und kommt mit der
      Upload-Abholung in den Kern. Einmal je Freigabe, auch nach der letzten
      Warnung; die letzte Warnung kommt dann 30 Tage nach Fristende erneut.
      Migration 0134 (Audit `photo.extended`). Abnahme: Integration (Portal
      bis Kern, fremder Ursprung, doppelter Klick, zweite Verlängerung,
      neue letzte Warnung). Commit
      `feat: let customers keep their photos longer`.
- [x] **PORTAL-06a — Galerie-Link für Gäste.** Nutzauftrag 12.12.2026:
      Mit der Fotofreigabe bekommt das Event einen zweiten Link
      `/galerie/<Token>` (Zeile in `portal_links`, `scope = 'gallery'`,
      Migration 0135). Sein versiegelter Inhalt hat nur Datum, Logo und
      Fotos; keine Dokumente, Uploads, Ort, Uhrzeiten, Buchung oder
      Verlängerung. Galerie-Token öffnen nur die Galerie, Portal-Token nur
      das Portal. Das Portal zeigt „Mit Gästen teilen“ mit Teilen/Kopieren;
      Fotomails kennen `{{galleryLink}}`. Freigaben vor PORTAL-06a bekommen
      den Link bei der nächsten Veröffentlichung. Caddy leitet `/galerie/*`
      an das Gateway. Abnahme: Integration (Galerie, ZIP, getrennte Token,
      Inhalt ohne Kundendaten, ein aktiver Link, Ersatz, Mail mit beiden
      Links). Commit `feat: share photos through a guest gallery link`.
- [x] **PORTAL-06b — Galerie-Link verwalten.** Die Fotokarte der
      Event-Akte zeigt den Galerie-Link mit Kopieren, Öffnen, „Neu
      erzeugen“ und „Sperren“ (mit Rückfrage), API
      `GET/POST/DELETE /api/v1/events/:id/gallery`. Ein gesperrter Link wird
      nicht automatisch ersetzt, nur ein abgelaufener. Im Portal sperrt der
      Kunde den Gast-Link selbst: Der Gateway nimmt die alte Galerie sofort
      offline, die Anfrage wartet (Gateway-Migration 0009) und kommt mit der
      Upload-Abholung in den Kern, der einen neuen Link ausstellt. Abnahme:
      Integration (Anzeigen, Erneuern, Sperren bleibt gesperrt, fremder
      Ursprung, Galerie-Token, Kundensperre bis neuer Link), Komponente
      (Kopieren, Rückfrage, Fehler, Karte). Commit
      `feat: manage and renew the guest gallery link`.

## Ressourcen einfacher zuweisen (Nutzauftrag 07.12.2026)

Vergleich mit Bookitup (`docs/bookitup-parity/resources-2026-11-01.md`): dort
schlägt die Planungsgruppe den Ereignistag ganztägig vor. Bei uns brauchte eine
Zuweisung Beginn und Ende des Events und fragte Datum und Zeiten im
Ressourcenbereich ein zweites Mal ab.

- [x] **RES-DAY-01 — Ressourcen aus dem Eventdatum, ein Tag Puffer.** Ein
      Event mit Datum, aber ohne Uhrzeiten leiht seinen Ressourcen den ganzen
      lokalen Tag (00:00 bis 24:00, Zeitzone des Events); mit Beginn und Ende
      bleibt es bei diesen Zeiten. Server (`eventBasePeriod`, auch beim Halten)
      und Oberfläche rechnen gleich. Im Ressourcenbereich des Events stehen
      Datum und Zeiten nicht mehr als Felder, sondern als Zeile „Zeitraum aus
      dem Event: …“; geändert werden sie im Event selbst. Die Import-Prüfung
      behält ihre Terminfelder. Der eigene Zeitraum je Einheit bleibt unter
      „Erweitert“. Neue Ressourcen haben 1 Tag Puffer vorher und nachher
      (bisher 2). Ohne Migration. Abnahme: Unit (Zeiten, ganzer Tag inkl.
      Zeitumstellung, ohne Datum), Integration (nur Datum bucht Tag plus
      Puffer, Nachbartag im Puffer abgelehnt, ohne Datum `invalid_period`),
      Komponente (Zeitraumzeile, Standardpuffer), Chromium. Commit
      `feat: reserve resources for the event day without times`.
- [x] **RES-AUTO-01 — Ressourcen aus bestätigten Positionen.** Nach dem
      besprochenen Konzept (`docs/resources-auto-booking-concept.md`):
      Positionen mit einem Produkt, das in der Ressourcenakte verknüpft ist,
      reservieren je Menge die ersten freien Einheiten für den Eventzeitraum
      (Tag oder Zeiten plus Puffer); optionale Positionen zählen nicht.
      Auslöser in Einstellungen → Ressourcen → „Automatisch reservieren“:
      „Bei Zusage“ (Standard: Angebot angenommen, Auftragsbestätigung oder
      Rechnung finalisiert), „Erst bei Gebucht“ oder „Aus“; dazu der Schalter
      „Schon beim Angebot vormerken“ (Standard aus). Gebuchtes Event ⇒ feste
      Buchung, sonst Vormerkung. Bereits reservierte Einheiten zählen mit,
      nichts doppelt. Kein Dokument scheitert: Mangel oder fehlendes Datum
      ergibt eine offene Aufgabe am Event (keine zweite gleiche). Jede
      Reservierung merkt sich ihr Dokument (`source_document_id`): eine
      Überarbeitung gibt Überzähliges frei (höchste Einheit zuerst) und
      ergänzt Neues, ein zurückgezogenes Angebot gibt alles frei; Zuweisungen
      von Hand bleiben unberührt. Migration 0117 (Einstellungen, Herkunft).
      Abnahme: Integration (Annahme, Optional, keine Dopplung, Mangel und
      Aufgabe, Zurückziehen, Überarbeitung, Aus, Vormerken, Gebucht,
      Bestätigung, ohne Datum; Route, Teil-Speichern, 400), Komponente
      (Einstellungen, Fehler), Chromium. Commit
      `feat: reserve resources from confirmed positions`.
- [x] **RES-REC-01 — Ressourcenakte bearbeitet direkt.** Nutzauftrag
      08.12.2026: Name und Stift führten fast zum selben Ziel. Wie Bookitup
      öffnet die ganze Listenzeile die Akte (Stift entfällt), die Stammdaten
      (Name, Typ, Beschreibung, Kategorie, Code, Puffer, Zustand, Sortierung,
      Gesperrt) und der Bestand sind Felder der Akte, die beim Verlassen
      speichern; Escape verwirft, Fehler halten die Eingabe und bieten den
      aktuellen Stand. „Ressource anlegen“ fragt nur Bezeichnung, Typ und
      Kategorie und öffnet die neue Akte; der Server leitet den Code aus dem
      Namen ab (POST ohne `code`). Ohne Migration. Abnahme: Integration
      (abgeleiteter und nummerierter Code, PUT verlangt Code), Komponente
      (Felder, Speichern, Escape, Fehler, Anlegen), Chromium (Zeile als
      Ganzes, Journey). Commit `feat: edit resources directly in their record`.
- [x] **RG-BLANK-01 — Rechnung ohne Quellbeleg im normalen Weg.** Nutzauftrag
      08.12.2026: „Rechnung“ verlangte einen Quellbeleg; die leere Rechnung
      stand versteckt als eigene Art „Rechnung ohne Auftragsbestätigung“.
      Jetzt bietet „Quellbeleg“ unter „Rechnung“ zuerst „Keiner – leere
      Rechnung“; ohne Quellbeleg ist das vorgewählt, mit Quellbeleg führt
      dieser. Die eigene Art entfällt im Menü; Anlage, Wiederholung und
      Schutz vor Doppelanlage bleiben die der freien Rechnung. Ohne
      Server-Änderung. Abnahme: Komponente (Auswahl, Wechsel, freie Rechnung),
      Chromium (verlorene Antwort, eine Rechnung). Commit
      `feat: create an invoice without a source document`.
- [x] **DOC-LIVE-TOTALS-01 — Summen ohne Speichern.** Nutzauftrag
      08.12.2026: Netto, Umsatzsteuer, Gesamtbetrag, Gesamtrabatt und
      Zahlbetrag folgen im Editor jeder Änderung an Preisen, Mengen,
      Produkten und Rabatten nach einer kurzen Tipppause. Der Server rechnet
      mit derselben Arithmetik wie beim Speichern
      (`POST /api/v1/documents/totals`, liest und schreibt nichts); der
      Browser hält keine zweite Summe. Ungültige Eingaben oder eine
      abgelehnte Berechnung zeigen die gespeicherten Summen mit Hinweis.
      Ohne Migration. Abnahme: Integration (Summen, Info und Optional,
      Rabatt, 400, 401), Komponente (Tipppause, Rabatt, ungültig, Ablehnung,
      Verbindung), Chromium. Commit
      `feat: show document totals before saving`.
- [x] **DOC-NET-BOLD-01 — Nettosumme fett bei Netto-Dokumenten.**
      Nutzauftrag 08.12.2026: Sind alle Leistungspositionen netto bepreist,
      druckt das PDF die Netto-Zeile der Summen fett. Brutto- und gemischte
      Dokumente behalten ihr HTML unverändert. Ohne Migration. Abnahme:
      Unit (Netto fett, gemischt und Brutto unverändert). Commit
      `feat: print the net sum bold on net documents`.

- [x] **STATUS-01 — Eigene Event-Status.** Nutzauftrag 10.12.2026
      (Bookitup-Abgleich): Tabelle `event_states` (Migration 0122) mit den
      fünf bisherigen Status als bearbeitbaren Zeilen; jeder eigene Status
      ruht auf einem Grundstatus, der weiter Reservierungen, Fristen und
      Filter steuert. Umbenennen mit Emoji für alle; Löschen verschiebt die
      Events auf einen gewählten Status desselben Grundstatus, der letzte
      eines Grundstatus bleibt. `events.state_id` (NULL = erster Status des
      Grundstatus), per Fremdschlüssel an den eigenen Grundstatus gebunden.
      `/api/v1/statuses` nennt je Grundstatus den Namen des ersten Status.
      Abnahme: Integration (Anlage, Namen, Basisbindung, Fallback, Löschen
      mit Ersatz, letzter bleibt, Mandanten, HTTP), Komponente (Liste,
      Umbenennen, Anlegen, Löschen, Eventakte). Commit
      `feat: let tenants name their own event statuses`.
- [x] **CI-FLAKE-02 — Browsertests ohne Netzwerkwechsel.** Nutzauftrag
      11.12.2026: Der lange Anmeldeablauf scheiterte zufällig. Ursache laut
      CI-Trace: 82 Anfragen an 127.0.0.1 mit `net::ERR_NETWORK_CHANGED`,
      ausgelöst durch die Datenbank-Container, die acht Browsertest-Dateien
      parallel starteten (jeder Start ändert die Netzwerkschnittstellen des
      Runners). Jetzt startet ein Playwright-`globalSetup` einen Server vor
      allen Browsern; jeder Test bekommt weiter eine eigene frische Datenbank
      (`tests/e2e/test-database.ts`). Die 2-s-Ladeprüfung zählt die schnellere
      von höchstens zwei Ladungen (Grenze unverändert), und das Gesamtbudget
      des langen Ablaufs steigt von 6 auf 8 Minuten. Grüne Läufe brauchten
      schon 5 Minuten, und jeder Schritt behält sein 15-s-Limit. Abnahme:
      komplette Browser-Suite lokal und in CI grün. Commit
      `test: share one database server across browser tests`.
- [x] **CONTACT-FORM-01 — Anrede in der Eventübersicht.** Nutzauftrag
      11.12.2026: Die Eventkarte zeigt hinter dem Kontaktnamen die Anrede
      „(Du)“ bzw. „(Sie)“; ohne gespeicherte Anrede nur den Namen. Nur
      Verwaltung, Daten kommen aus der bestehenden Kontaktliste. Abnahme:
      Komponente (Du, Sie, ohne). Commit
      `feat: show the form of address beside the event contact`.
- [x] **CONTACT-FORM-02 — Anrede auch in der Eventakte.** Nutzauftrag
      11.12.2026: Im Kasten „Kontakt“ des geöffneten Events fehlte „(Du)“/
      „(Sie)“, weil die Eventakte die Anrede nicht mitlieferte. Die Akte
      liefert sie jetzt je Kontakt; Liste und Akte nutzen dieselbe Hilfe.
      Abnahme: Integration (Anrede je Kontakt), Komponente (Du, Sie, ohne).
      Commit `fix: show the form of address in the event file`.
- [x] **STATUS-02 — Statusnamen überall.** Kalender, Kalender-Abo,
      Logbuch, Abläufe (Status-Regeln und Anker), Ressourcen-Planung und
      -Zuordnung, Kontakte, Event-Zuordnung im Postfach und der Hinweis zu
      Website-Anfragen sprechen die eigenen Namen samt Emoji: ein Event mit
      eigenem Status diesen, sonst den ersten Status seines Grundstatus.
      Der Server liefert dafür `statusLabel` (Kalender, Abo) bzw.
      `eventStatusLabel` (Planung); die Verwaltung lädt die Liste einmal nach
      der Anmeldung und frischt sie nach Änderungen in den Einstellungen auf.
      Ohne Liste bleiben die festen Namen. Keine Migration. Abnahme:
      Integration (Kalender, Logbuch, Planung), Unit (Abo), Komponente
      (Namensquelle, Kalender, Abläufe, Event-Zuordnung). Commit
      `feat: show tenant status names everywhere`.
- [x] **FIELDS-01 — Eigene Eventfelder.** Nutzauftrag 10.12.2026: Tabelle
      `event_fields` (Migration 0123) mit Feldname, Art (Text, mehrzeilig,
      Zahl, Datum, Auswahl, Ja/Nein), Optionen und Sortierung; Werte in
      `events.custom_fields` (jsonb, Schlüssel = Feld-ID). Ein Wert wird
      einzeln beim Verlassen gespeichert (`PATCH /api/v1/events/:id/fields`),
      unabhängig von der Eventversion; die Art prüft den Wert serverseitig,
      ohne Typumwandlung. Die Art ist nach dem Anlegen fest. Löschen verwirft
      die Werte oder übernimmt sie in ein Feld derselben Art, ohne dort
      vorhandene Werte zu überschreiben. Eine entfernte Auswahloption bleibt
      am Event lesbar. Abnahme: Integration (Werteprüfung je Art, Anlegen,
      Umbenennen, Konflikt, Löschen mit und ohne Übernahme, Mandanten,
      Rechte, Audit, HTTP), Komponente (Einstellungen, Eventakte). Commit
      `feat: let tenants add their own event fields`.
- [x] **FIELDS-02 — Fotobox-Paket und Anfragequelle als bearbeitbare
      Felder.** Tabelle `event_builtin_fields` (Migration 0124): je Mandant
      Name und „ausgeblendet“ für `package` und `source`; ohne Zeile gelten
      Standardname und sichtbar. Ausblenden statt Löschen, weil Dokumente,
      Filter und Import beide Werte nutzen: die Werte bleiben gespeichert, das
      Feld bleibt im Formular und wird nur nicht angezeigt. Die Liste „Eigene
      Felder“ zeigt beide als „eingebaut“ mit Umbenennen und Aus-/Einblenden;
      Anlege-, Schnell- und Eventformular folgen. Abnahme: Integration
      (Standard, Umbenennen, Ausblenden, Konflikt, Rechte, Mandanten, HTTP),
      Komponente (Einstellungen, Formular). Commit
      `feat: let tenants rename or hide package and source`.
- [x] **DOC-DATE-01 — Dokumentdatum im Editor wählbar.** Nutzauftrag
      10.12.2026: optionales Feld „Dokumentdatum“ für jede Dokumentart; leer
      gilt der Tag des Finalisierens. Der Tag datiert PDF, Vorschau, „Gültig
      bis“ und Fälligkeit, nicht die Nummer. Migration 0121
      (`documents.document_date`). Abnahme: Integration (Druck, Fälligkeit,
      Gültigkeit, Leeren, ungültige Tage, Berichtigung lehnt ab), Komponente
      (nur geändert gesendet, Leeren). Commit
      `feat: let drafts choose their document date`.

## Mail-Workflow (Nutzauftrag 10.12.2026)

Im Mailprogramm archivierte Mails standen weiter unerledigt im Posteingang.
Abgleich mit dem laufenden Bookitup (zwei Bereiche: Kundenablage mit
„Unerledigt“ = ungelesen, daneben Live-Ansicht aller IMAP-Ordner; auch dort
kein Archiv-Abgleich). Der Betreiber wählte alle drei Pakete.

- [x] **MAIL-SYNC-01 — Im Mailprogramm archiviert = erledigt.** Jeder Abruf
      liest die UIDs, die noch im IMAP-Posteingang liegen; eine bekannte
      Mail, die dort fehlt, wird einmal erledigt (Audit ohne Akteur) und
      zeigt den Grund. Wiedereröffnen bleibt bestehen. Eine gesendete
      Antwort erledigt die beantwortete Mail. Gelesen im Mailprogramm
      erledigt nichts. Migration 0120. Abnahme: Vertrag (GreenMail),
      Integration (Abruf, Wiedereröffnen, UIDVALIDITY, Antwort, Entwurf),
      Komponente (Hinweis). Commit
      `feat: finish mails archived in the mail program`.
- [x] **MAIL-SORT-01 — Kundenpost und „Sonstige“.** Posteingang,
      Unerledigt, Ohne Eventbezug und Glocke zeigen nur Kundenpost (bekannter
      Kontakt, Event, Eventvorschlag oder Antwort auf eine eigene Mail); alle
      anderen eingehenden Mails liegen im neuen Ordner „Sonstige“ und zählen
      nicht in der Glocke. „Kontakt anlegen“ oder „Event daraus erstellen“
      holt eine Mail von dort in den Posteingang. Ohne Migration. Abnahme:
      Integration (Filter, Glocke, Antwort auf eigene Mail), Komponente
      (Ordner und Abfragen). Commit
      `feat: keep customer mail apart from other mail`.
- [x] **MAIL-UI-04 — Ordnerzähler, Anfragen-Ordner, Layout, Tastatur.**
      Offene Zahlen an Unerledigt, Ohne Eventbezug, Sonstige, Geplant und
      Fehlgeschlagen (`GET /api/v1/mail/folder-counts`); die Website-Anfragen
      sind ein eigener Ordner „Anfragen“ statt eines Blocks im Posteingang;
      breitere Mailliste und ein leerer Lesebereich mit Tastaturhinweis;
      J/K nächste/vorige Mail, E erledigt (nicht in Feldern, Dialogen und
      Entwürfen). Ohne Migration. Abnahme: Integration (Zahlen = Listen,
      401), Komponente (Zahlen, Anfragen-Ordner, Tastatur, Felder,
      Modifikatoren). Commit `feat: count mail folders and walk them by key`.

## Anrede und Grußformel (Nutzauftrag 08.12.2026)

Platzhalter für die Anrede in E-Mail-Vorlagen, passend zu Sie oder Du, ohne
KI. Reihenfolge laut Einschätzung vom 08.12.2026; die Geschlechtsschätzung
nutzt nach Nutzerentscheidung genderize.io mit dem Vornamen.

- [x] **MAIL-THREAD-01 — Verläufe im Postfach zusammenfassen.** Nutzauftrag
      10.12.2026: Jede Mail trägt `thread_key` (Migration 0125, Trigger beim
      Einfügen, Nachtrag für vorhandene Mails): eine Antwort auf eine bekannte
      Mail (In-Reply-To, dann References von der neuesten) übernimmt deren
      Schlüssel, sonst gilt die eigene Message-ID bzw. die Zeilen-ID. Die
      Liste fasst Mails desselben Events, sonst desselben Verlaufs zu einer
      aufklappbaren Gruppe mit der neuesten Mail vorn zusammen. Abnahme:
      Integration (Antwortkette, References, Entwurf ohne ID, fremder Mandant,
      Nachtragsfunktion), Komponente (Gruppenbildung, Kopf mit offenem
      Stand, Aufklappen, J/K). Commit
      `feat: group mails of one event or conversation in the mailbox`.
- [x] **PORTAL-01 — Kundenlink pro Event.** Nutzauftrag 10.12.2026 (Konzept
      mit Entscheidungen des Nutzers): ein persönlicher Link ohne Login pro
      Event (Migration 0126, Gateway-Migration 0005). Die Verwaltung erstellt,
      erneuert und sperrt ihn und gibt festgeschriebene Dokumente einzeln frei.
      Der Worker veröffentlicht den Inhalt über den signierten Gateway-Kanal
      (`portal.publish`, `portal.file`, `portal.receipt`); das Gateway hält nur
      den Hash des Tokens und mit einem aus dem Token abgeleiteten Schlüssel
      versiegelte Daten (AES-256-GCM), dient unter `/kundenportal/<token>`
      (Gateway-Adresse, künftig app.fotobox-bw.de) eine Seite ohne Skript
      (CSP per Hash) und die PDFs als Download. Gültig
      bis 90 Tage nach dem Event, mindestens 30 Tage. Abnahme: Integration
      (Anlegen/Erneuern/Sperren, Freigabe nur finaler Dokumente des Events,
      fremder Mandant, Veröffentlichung, Seite und PDF, falsche Tokens,
      Rücknahme, Sperre löscht am Gateway, keine Klartexte am Gateway),
      Unit (Größenlimit je Nachrichtenart), Komponente (Erstellen, Kopieren,
      Status, Freigabe, Sperren, Fehler). Commit
      `feat: share event documents through a customer link`.
- [x] **PRINT-01 — Drucklayout erkennen.** Nutzauftrag 10.12.2026: Produkt-
      merkmal `print_layout` (laut Nutzer nur „Fotobox Easy Print Plus“ und
      „Individuelles Drucklayout“) und Schalter am Event Automatisch/Ja/Nein
      (Migration 0127). Automatisch entscheidet das neueste festgeschriebene
      Angebot, die AB oder die Rechnung; optionale Positionen zählen nicht.
      Die Eventseite nennt Antwort und Herkunft. API
      `GET/PUT /api/v1/events/:id/print-layout`; Produkte führen `printLayout`
      (in Anfragen optional). Abnahme: Integration (Merkmal, neuestes Dokument
      entscheidet, Entwurf/optionale Position zählen nicht, Ja/Nein, fremder
      Mandant), Komponente (Begründung, Schalter, Fehler, Produktdialog).
      Commit `feat: tell whether an event includes a print layout`.
- [x] **PORTAL-02 — Uploads im Kundenportal.** Bereiche „Material für das
      Drucklayout“ (nur mit Drucklayout, mit Wunschtext) und „Weitere
      Dateien“. Jeder Dateityp, 50 MB je Datei, 1 GB je Event. Bewusst ohne
      Virenscan (Entscheidung des Nutzers 10.12.2026, Prüfung lokal am Mac;
      Abweichung von AGENTS.md „scan uploads“): nur Download als
      `application/octet-stream` mit `nosniff`, nie inline, keine Vorschau.
      Das Gateway nimmt ein schlichtes HTML-Formular (multipart, ohne Script)
      nur von der eigenen Domain an, versiegelt Name, Notiz und Bytes in
      4-MiB-Stücken mit dem Link-Token und schreibt eine Sendung in einer
      Transaktion. Der Worker holt Uploads vor dem Veröffentlichen ab
      (`portal.uploads.pull`/`portal.upload.chunk`/`portal.uploads.ack`),
      prüft SHA-256 und Größe, speichert die Stücke als
      `portal-upload-<id>-<n>` und bestätigt erst dann die Löschung am
      Gateway. Hinter Cloudflare gilt je Sendung höchstens 100 MB; die Seite
      bittet um mehrere Sendungen. Migrationen 0128 und gateway-0006. API
      `GET /api/v1/events/:id/portal` (mit `uploads`),
      `GET /api/v1/events/:id/portal/uploads/:uploadId/file`. Abnahme:
      Integration (Upload, Versiegelung, Abholung, Download, Drucklayout mit
      Notiz, leer/zu groß/voll, Manipulation, gesperrter Link), Komponente
      (Liste in der Eventkarte). Commit
      `feat: let customers send files through the portal`.
- [x] **PORTAL-03 — Online-Buchungsbestätigung.** Bestätigt wird ein frei
      gewähltes festgeschriebenes Dokument (Angebot, AB oder Rechnung), das
      die Verwaltung in der Kundenportal-Karte anbietet (damit freigegeben).
      Häkchen AGB und ausdrückliches Verlangen des vorzeitigen
      Leistungsbeginns (verbindliche Terminreservierung) mit Kenntnis von
      Wertersatz und Erlöschen des Widerrufsrechts; Widerrufsbelehrung
      verlinkt; Texte unter Einstellungen → Vorlagen als Entwürfe „rechtlich
      prüfen lassen“. Getippter Name; die optionale Unterschrift entfällt
      vorerst. Der Worker holt die versiegelte Bestätigung mit den Uploads ab
      und schreibt einen unveränderlichen Nachweis (`portal_confirmations`,
      Trigger gegen Änderung) mit SHA-256 über genau das Gezeigte, bucht das
      Event in derselben Transaktion wie „Gebucht“ (gleiche Ressourcen- und
      Importprüfung) oder markiert es „bitte prüfen“, und legt den Nachweis
      als Mail an den Hauptkontakt in den Postausgang (Text mit Hash, kein
      PDF). Migrationen 0129 und gateway-0007. API
      `PUT/DELETE /api/v1/events/:id/portal/booking`,
      `GET/PUT /api/v1/settings/portal`. Abnahme: Integration (Entwürfe und
      Versionen, Bestätigung, Pflichtangaben, Doppelklick, Nachweis-Hash,
      Unveränderlichkeit, Buchung, Mail, bereits gebucht, zurückgezogenes
      Angebot), Komponente (Anbieten/Zurückziehen, Ergebnis, Einstellungen).
      Commit `feat: let customers confirm their booking online`.

- [x] **SAL-01 — Anrede, Ansprache und Grußformel.** Kontakt: Anrede
      (Frau/Herr/keine), Ansprache (Sie/Du), eigene Grußzeile. Einstellungen
      → E-Mail: Begrüßung und Schlussformel je Sie/Du (Schrägstrichform
      „Liebe/r“). Platzhalter `{{greeting}}`, `{{closing}}`,
      `{{contactSalutation}}`. Migration 0118. Abnahme: Unit (Grußzeilen,
      Schrägstrich, Schluss), Integration (Route, Versionen, Kontaktfelder,
      Mail mit Platzhaltern), Komponente (Kontaktdialog, Einstellungen).
      Commit `feat: address contacts by salutation and address form`.
- [x] **SAL-02 — Anrede-Vorschlag per genderize.io.** Aus dem Vornamen,
      nur ab hoher Wahrscheinlichkeit, mit Ein-Klick-Übernahme, abschaltbar,
      Ergebnisse zwischengespeichert. Migration 0119, optionaler Schlüssel
      `AK_GENDERIZE_API_KEY`. Abnahme: Unit (Name, Abfrage, Fehler),
      Integration (Schwelle, Cache, Ablauf, Ausfall, Schalter, 401),
      Komponente (Vorschlag übernehmen, Schalter). Commit
      `feat: suggest the salutation from the first name`.
- [x] **SAL-03 — Anrede im Anfrageformular.** Optionales Feld, übernimmt
      Frau/Herr in den Kontakt. Additiv im Vertrag v1, nur in Layouts, die es
      platzieren; leer wird es nicht gesendet. Ohne Migration. Abnahme: Unit
      (Vertrag, Telegram), Integration (Anfrage → Kontakt), Komponente
      (Widget, Formular-Editor, Vorschau). Commit
      `feat: take the salutation from the inquiry form`.
- [x] **SAL-04 — Du/Sie-Vorschläge aus gesendeten Mails.** Grußzeile und
      Anredepronomen bisheriger Mails, als prüfbare Vorschlagsliste unter
      Einstellungen → E-Mail; Übernehmen je Kontakt mit Version. Ohne
      Migration. Abnahme: Unit (Grußzeile, Pronomen, Zitate, Mehrheit),
      Integration (Liste, Entwürfe/Archiv, Übernehmen, 401/404/409),
      Komponente (Suche, Übernehmen, Konflikt, Fehler). Commit
      `feat: suggest du or sie from sent mails`.

## Kleinunternehmerregelung wie Bookitup (Nutzauftrag 06.12.2026)

RG-06 aus der Bookitup-Inventur. Laufzeitbefund aus der stillgelegten
Bookitup-Instanz: [Kleinunternehmer-Abgleich](docs/bookitup-parity/small-business-2026-12-06.md).

- [x] **KU-01 — Kleinunternehmerregelung in Layout, Umstellung und PDF.**
      Unter „Dokumentlayout“ ein Schalter „Kleinunternehmerregelung (§ 19 UStG)“
      mit bearbeitbarer Zusatzerklärung (Bookitup-Standardtext). Einschalten
      fragt nach und setzt in einer Transaktion die Steuersätze aller Produkte,
      Vorlagenpositionen und offenen Entwürfe (außer Rechnungskorrekturen) auf
      0 % und rechnet deren Summen neu; fertige Belege bleiben unverändert.
      Das PDF zeigt dann nur „Gesamtbetrag“ statt Netto/Umsatzsteuer/Brutto,
      keine Steuerzeilen nach Rabatt, und die Zusatzerklärung direkt unter den
      Summen. Ein Beleg mit einer besteuerten Position druckt weiter normal und
      ohne Erklärung, damit keine berechnete Steuer verschwiegen wird.
      Ausschalten setzt keine Sätze zurück (wie Bookitup; mit KU-03 geändert). Abnahme: Unit
      (Render mit/ohne Regelung, besteuerte Position, Rabatt), Integration
      (Umstellung, Mandantengrenze, fertige Belege unverändert, Validierung),
      Komponente (Schalter, Rückfrage, Erklärung), Chromium (Rückfrage,
      Vorschau, Speichern; hell/dunkel bei 320 und 1280, axe). Migration
      `0105_document_layout_small_business.sql`. Commit
      `feat: add the small business VAT rule to the document layout`.
- [x] **KU-02 — Editoren bei Kleinunternehmerregelung ohne Steuerfeld.**
      Produkt-, Vorlagen- und Dokumenteditor blenden Steuersatz und
      Brutto/Netto aus und legen neue Positionen mit 0 % an, solange die
      Regelung aktiv ist; die Summen zeigen nur den Gesamtbetrag. Eine
      Position, die noch einen Satz trägt, zeigt ihre Felder weiter; ein nicht
      lesbares Layout gilt als „aus“. Abnahme: Komponente (Produkt, Vorlage,
      Dokumenteditor, Ladefehler, Übernahme nach dem Speichern im Layout).
      Commit `feat: hide VAT fields in editors under the small business rule`.
- [x] **KU-03 — Mehrwertsteuer-Einstellungen wie Bookitup.** Eigene Seite
      Einstellungen → Dokumente → Mehrwertsteuer mit allgemeinem MwSt.-Satz
      (Änderung zieht Produkte und Vorlagenpositionen mit dem alten Satz mit;
      neue Positionen starten damit) und dem Kleinunternehmer-Kästchen, das
      nach Rückfrage sofort wirkt; Ausschalten gibt 0 %-Produkten und
      -Vorlagenpositionen den Satz zurück. Der Schalter verlässt das
      Layoutformular; die Layoutvorschau druckt die gespeicherte Regel.
      `GET`/`PUT /api/v1/vat-settings`, Migration
      `0106_document_layout_vat_rate.sql`. Abnahme: Integration (Satz,
      Mandant, Konflikt, Ein/Aus, Validierung, DB-Check, Vorschau),
      Komponente (Seite, Rückfrage, Fehlerfälle, Editoren mit Satz),
      Chromium (hell/dunkel 320/1280, axe). Commit
      `feat: add Bookitup-like VAT settings`.

## Posteingang per IMAP wie Bookitup (Nutzauftrag 06.12.2026)

Ersetzt C040–C042 für den laufenden Betrieb. Entscheidungen des Betreibers
vor Beginn: Zuordnung nur über Mail-Header wie Bookitup (keine sichtbare
Kennung), Bookitups Dialog „Posteingang einrichten“ nachbauen, einmalig die
letzten 30 Tage abrufen, dazu Zuordnungsvorschlag, „Kontakt anlegen“,
Gelesen-Abgleich zum IMAP-Server und Eingang im Event-Logbuch mit Glocke.
Laufzeitbefund und Abweichungen:
[Posteingang](docs/bookitup-parity/imap-inbox-2026-12-06.md).

- [x] **IMAP-01 — Dialog „Posteingang einrichten“.** Unter den Mailordnern
      steht je Postfach die Adresse mit „Posteingang einrichten“ bzw.
      „Postfach bearbeiten“. Der Dialog fragt wie Bookitup E-Mail-Adresse,
      SMTP (Host, Port, StartTLS/SSL), IMAP-Host (aus SMTP-Host oder Domain
      vorausgefüllt, Port 993), Benutzername/Passwort und „Andere“ (BCC,
      Antwortadresse, Beschreibung) ab. BCC und Antwortadresse wirken beim
      Versand. Die Einstellungsseite „E-Mail-Versand“ behält nur die
      Buchhaltungs-Mail und verweist auf das Postfach. Migration
      `0110_mail_account_inbox.sql`. Abnahme: Integration (Felder, Prüfung,
      Leeren, Worker-Umschlag, Reply-To-Header), Komponente (Dialog, Vorschlag,
      Fehler, Seitenleiste, Einstellungen), Chromium (Anlegen, Ändern ohne
      Passwort, axe, 320/1280). Commit
      `feat: add the Bookitup-like mailbox setup dialog`.
- [x] **IMAP-02 — Abruf.** Worker ruft jede Minute jeden aktiven
      Posteingang mit IMAP-Host ab (nur lesend, setzt kein `\Seen`): beim
      ersten Lauf die letzten 30 Tage, danach neue Nachrichten über
      UIDVALIDITY und UID-Cursor, höchstens 50 je Lauf. Dubletten über
      UIDVALIDITY/UID (eindeutiger Index) und Message-ID (eigene BCC-Kopien),
      HTML über die Mail-Allowlist bereinigt, unlesbare Nachrichten bleiben mit
      ehrlichem Betreff erhalten. Fehler als geschlossene Codes je Postfach,
      in der Seitenleiste mit nächstem Schritt. Migration
      `0111_mailbox_sync.sql`. Abnahme: Unit (Parser, Fehlerklassen),
      Integration (Fenster, Cursor, Seitenlimit, UIDVALIDITY-Wechsel,
      parallele Läufe, Fehlercodes, Statusroute), Vertrag gegen GreenMail
      (IMAPS, kein `\Seen`, Anmelde-/TLS-/Verbindungsfehler), Komponente
      (Statuszeile). Commit `feat: read the mailbox inbox through imap`.
- [x] **MAIL-SET-01 — Alle Mail-Einstellungen auf einer Seite.** Auf
      Wunsch des Betreibers (07.12.2026, bewusste Abweichung von Bookitup)
      ersetzt der eine Menüpunkt Einstellungen → „E-Mail“ (`#settings-mail`)
      die drei Seiten Vorlagen, Ein- & Ausgangsserver und Signatur: Postfächer
      mit Abrufstatus, „Postfach bearbeiten“ und „Postfach hinzufügen“ (Dialog
      „Posteingang einrichten“), Buchhaltungs-Mail, Signaturen und Vorlagen
      untereinander. Alte Adressen führen auf die Seite. Im Postfach steht
      unter den Ordnern nur noch ein Hinweis, wenn ein Abruf scheitert, mit
      Link zur Einstellung. Ohne Backend-Änderung. Abnahme: Komponente
      (Navigation, Seite, Dialog, Fehlerhinweis), Chromium (Einrichten über
      die Einstellungen, axe). Commit
      `feat: gather all mail settings on one settings page`.
- [x] **MAIL-UI-01 — Listenzeilen wie Bookitup.** Jede Mailzeile im
      Postfach zeigt den Kontaktnamen (sonst die Adresse, bei gesendeten Mails
      „An …“), ein kurzes Datum (Uhrzeit heute, „gestern“, Tag, sonst mit
      Jahr), den Betreff mit Büroklammer bei Anhängen und das Event mit Datum.
      Ein Punkt und fetter Betreff markieren unerledigte eingehende Mails,
      für Screenreader als Wort. Die Listen-API liefert dafür `contactName`,
      `eventName`, `eventDate` und `hasAttachments`, ohne Migration. Abnahme:
      Integration (Felder), Komponente (Datum, Zeile), Chromium (Screenshot).
      Commit `feat: show contact, event and attachments in mail list rows`.
- [x] **MAIL-UI-02 — Werkzeugleisten.** Über der Liste stehen Ordnername,
      „Alle erledigt“ (nur bei offenen eingehenden Mails, markiert die Seite
      einzeln und hält beim ersten Fehler ehrlich an) und das
      Aktualisieren-Symbol in einer Zeile. Im Lesebereich stehen Zurück und
      die Aktionen (Erledigt, Event zuweisen, Papierkorb, Entwurf/Planung)
      oben über der Mail; darunter das Event als Link „Event: Name · Datum“
      oder „Event daraus erstellen“/„Kontakt anlegen“. Ohne Backend-Änderung.
      Abnahme: Komponente (alle erledigt, Fehler, Reihenfolge, Eventlink),
      Chromium. Commit `feat: put the mail actions into toolbars`.
- [x] **MAIL-REPLY-01 — Antworten.** Im Lesebereich einer eingehenden Mail
      öffnet „Antworten“ einen Entwurf an den Absender mit „AW: “-Betreff und
      zitiertem Text; „Abbrechen“ führt zur Mail zurück. `compose` nimmt
      `replyToMessageId`, übernimmt Konto, Kontakt und Event der Mail und setzt
      beim Versand `In-Reply-To` und `References`, damit die Kundenantwort
      wieder beim Event landet. Ohne Migration (Spalten aus 0111). Abnahme:
      Integration (Kopfzeilen, Übernahme, ausdrücklich ohne Event, fremde oder
      ausgehende Mail 400), SMTP-Vertrag (Kopfzeilen auf der Leitung),
      Komponente (Entwurf, Abbrechen, Versand, Escaping). Commit
      `feat: reply to incoming mail with threading headers`.
- [x] **MAIL-UI-03 — Website-Anfragen im Posteingang.** Ohne Anfragen
      erscheint nichts; sonst steht über den Mails eine zugeklappte Zeile
      „Website-Anfragen (N)“ mit den Anfragen und ihrem Eventlink, bei mehr
      als 25 mit Blättern. Ein Ladefehler steht als kurze Meldung dort. Der
      eigene Aktualisieren-Knopf entfällt; das Abrufsymbol der Liste lädt den
      Block mit. Die Mailzeilen rücken enger zusammen. Ohne Backend-Änderung.
      Abnahme: Komponente (versteckt ohne Anfragen, zugeklappt mit Zahl,
      Eventlink, Fehler, Neuladen), Chromium. Commit
      `feat: fold the website inquiries into one line in the inbox`.
- [x] **IMAP-06 — Jetzt abrufen.** Mit Posteingang heißt das
      Aktualisieren-Symbol „Jetzt abrufen“: `POST /api/v1/mail/fetch-now`
      signalisiert per `pg_notify`, der Worker hört per `LISTEN` und startet
      sofort einen Lauf (gebündelt, Wiederverbindung im Takt). Die Liste
      wartet auf den neueren Abruf, lädt neu und zeigt „Zuletzt abgerufen: …“;
      ohne Posteingang lädt das Symbol nur die Liste. Ohne Migration.
      Abnahme: Integration (Signal startet Lauf, Bündelung, nach Stopp kein
      Lauf, Route 401/202), Komponente (Warten und Neuladen, ohne Postfach).
      Commit `feat: fetch the inbox now on request`.
- [x] **DOC-REV-02 — Alle fertigen Dokumente unter derselben Nummer überarbeiten.**
      „Bearbeiten“ wirkt bei Angeboten, Auftragsbestätigungen, Mahnungen,
      Lieferscheinen und Packlisten wie bei Rechnungen: verknüpfter Entwurf im
      Editor, „Überarbeitung finalisieren“ ersetzt die Fassung unter derselben
      Nummer, die frühere PDF liegt unter „Frühere Fassungen“. Korrekturen und
      zurückgezogene Angebote bleiben ausgenommen; Angebotsstatus und Annahme
      bleiben erhalten; Anzahlungen begrenzen den neuen Auftragsbetrag. Der
      bisherige Weg mit neuer Angebotsnummer entfällt, alte Nachfolger bleiben.
      Migration 0115. Abnahme: Integration (gleiche Nummer, Archiv, Gültigkeit,
      Anzahlungsgrenze, Korrektur/zurückgezogen/Altnachfolger abgelehnt,
      Constraints), Komponente (Aktion je Art, Dialog, Fehlerfälle), Chromium.
      Commit `feat: revise every finalized document under the same number`.
- [x] **MAIL-ATTACH-02 — Anhänge mit einem Menü.** Im Mail-Dialog steht
      neben „Anhänge“ ein Knopf „Anhang hinzufügen“ (Büroklammer); sein
      Popover-Menü bietet „Vom Computer hochladen“, die fertigen Dokumente des
      Events und die Dateien der Bibliothek. Bereits angehängtes fehlt dort,
      eine leere Gruppe sagt das. Auswahl hängt an, schließt das Menü und gibt
      den Fokus an den Knopf zurück; Escape schließt nur das Menü. Die Anhänge
      stehen als kompakte Chips (36px, Name mit Ellipse, Löschen mit
      Rückfrage). Abweichung: das Löschziel misst 32px statt 44px (über dem
      24px-Minimum), damit die Chips klein bleiben. Ohne Backend-Änderung.
      Abnahme: Komponente (Menü, leere Gruppen, Escape, Liste, Versand),
      Chromium (Menü, Escape, Bibliotheksdatei, axe bei 320px). Commit
      `feat: add mail attachments from one compact menu`.
- [x] **DOC-DISCOUNT-NET-01 — Euro-Gesamtrabatt auf Nettopreise netto abziehen.**
      Gemeldet: 400 € netto, optionale Position, 50 € Rabatt ergab die falsche
      Summe, weil der Kern den Betrag vom Brutto abzog. Bei reinen
      Nettopreisen sendet der Editor `net_amount`; Kern, Zahlbetrags-SQL und
      PDF ziehen netto ab (Brutto-Anteil = Betrag × Brutto/Netto). Editor zeigt
      Rabatt und Zahlbetrag, `{{total}}` den Zahlbetrag. Migration 0116.
      Abnahme: Unit (Formel, Grenze), Integration (gemeldeter Fall bis zur
      Rechnung, Forderung, PDF, Constraint), Komponente (Feld, Versand,
      Summen). Commit `fix: take a euro discount off the net sum of net prices`.
- [x] **IMAP-05 — Anhänge.** Echte Anhänge eingehender Mails (nicht die
      Inline-Teile des HTML, höchstens 50) werden an ihren Bytes erkannt: PDF,
      PNG und JPEG bis 10 MB liegen inhaltsadressiert (`mailin-<sha256>`) im
      Dokumentenspeicher und sind als Download mit `nosniff`, `no-store`,
      Sandbox-CSP und Hashprüfung erreichbar. Alles andere (auch ZIP, Word,
      Excel) bleibt in Quarantäne beim Anbieter: Name, angegebener Typ und
      Größe stehen an der Mail, die Bytes werden nie gespeichert. Migration
      `0114_mail_inbound_attachments.sql`. Abnahme: Unit (Teile, Inline,
      Typ/Größe/Speicherfehler), Integration (Abruf, Detail, Download 200/401/
      404/400, manipulierte Datei 409, keine Dubletten), Komponente (Liste mit
      Gründen). Commit `feat: keep allowed attachments of incoming mail`.
- [x] **IMAP-03a — Zuordnung und „Event zuweisen“.** Gesendete Mails
      erhalten vor dem ersten Versuch eine feste Message-ID
      (`<Mail-ID@Absenderdomain>`). Beim Abruf folgt eine Antwort über
      In-Reply-To, dann References (neueste zuerst) dem Event der beantworteten
      Mail. Sonst ordnet ein einziger aktiver Kontakt mit der Absenderadresse
      und genau einem offenen Event (Anfrage/Option/Gebucht, nicht vergangen,
      nicht gelöscht) zu; mehrere offene Events ergeben nur einen Vorschlag
      (das nächste). Ordner „Ohne Eventbezug“, „Vorschlag übernehmen“, Dialog
      „Event zuweisen“ mit Suche (Absender vorbelegt) und „Zuordnung lösen“;
      eingehende Mails können in den Papierkorb. Migration
      `0112_mail_assignment.sql`. Abnahme: Integration (Kopfzeilen,
      Kontakt/Event-Regeln, mehrdeutige Adresse, Vorschlag, Zuweisen/Lösen mit
      401/400/404, Audit, Papierkorb, Message-ID beim Versand), Komponente
      (Ordner, Vorschlag, Dialog-Suche und Grenzfälle), Chromium (Zuweisen,
      axe, 320/1280). Commit `feat: assign incoming mail to events`.
- [x] **IMAP-03b — „Event daraus erstellen“ und „Kontakt anlegen“.** An einer
      eingehenden Mail ohne Event legt „Event daraus erstellen“ in einer
      Transaktion eine Anfrage (Name des Kontakts, Quelle „E-Mail“,
      Beschreibung mit Betreff) mit dem Absender als Hauptkontakt an, hängt die
      Mail daran und öffnet die Eventakte. Ohne Kontakt öffnet sich zuerst der
      Kontaktdialog mit vorbelegter Adresse; „Kontakt anlegen“ allein ordnet
      den neuen Kontakt dieser und allen weiteren Mails derselben Adresse ohne
      Kontakt zu. Keine Migration. Abnahme: Integration (`contact_required`,
      400/404, Verknüpfung, Event mit Kontakt, kein zweites Event), Komponente
      (bekannter/unbekannter Absender, nur Kontakt). Commit
      `feat: create events and contacts from incoming mail`.
- [x] **IMAP-04 — Erledigt-Abgleich, Logbuch und Glocke.** „Erledigt“ an
      einer Mail (und „Als unerledigt markieren“) setzt bzw. entfernt beim
      nächsten Abruf `\Seen` auf dem Server, nur unter derselben UIDVALIDITY;
      `imap_seen` merkt sich den geschriebenen Stand, ein fehlgeschlagener
      Schreibversuch bleibt offen. Ordner „Unerledigt“. Eine Mail, die einem
      Event zugeordnet wird (automatisch, von Hand oder durch „Event daraus
      erstellen“), steht als „E-Mail eingegangen: Betreff.“ zum
      Empfangszeitpunkt im Logbuch. Die Glocke in der Kopfleiste zählt
      unerledigte eingehende Mails und zeigt die acht neuesten mit Link zum
      Event bzw. Postfach; sie lädt beim Start, bei Navigation, Rückkehr und
      Mailänderungen, ohne Polling. Migration `0113_mail_seen.sql`. Abnahme:
      Integration (Logbuch aus Abruf/Zuweisen/Erstellen, `done` 400/404/204,
      Unerledigt, Glocke 401/Zählung, `\Seen`-Auftrag, Wiederholung,
      Rücknahme, Audit), Vertrag gegen GreenMail (`\Seen` setzen/entfernen,
      fremde UIDVALIDITY), Komponente (Erledigt/Unerledigt, Glocke mit
      Grenzfällen), Chromium (Glocke, axe, 320/1280). Commit
      `feat: mirror done mail to imap and show it in logbook and bell`.

## Fristen und Vorlagenarten wie Bookitup (Nutzauftrag 06.12.2026)

Abweichungen 6 und 7 aus dem
[Kleinunternehmer-Abgleich](docs/bookitup-parity/small-business-2026-12-06.md);
Laufzeitbefund: [Fristen und Vorlagenarten](docs/bookitup-parity/deadlines-template-kinds-2026-12-06.md).

- [x] **FR-01 — Zentrale Fristen.** Unter den Dokumentvorlagen ein Bereich
      „Fristen“ mit „Gültigkeit eines Angebots (in Tagen)“ (0–365, Vorgabe 14)
      und „Fälligkeit einer Rechnung (in Tagen)“ (leer oder 0–365). Neue
      Angebote (aus Vorlage oder leer) übernehmen die Gültigkeit, neue
      Rechnungen und Anzahlungsrechnungen das Zahlungsziel; bestehende Belege,
      Revisionen und der Entwurfseditor bleiben eigenständig. Das Feld
      „Angebotsgültigkeit“ verlässt den Vorlageneditor. Ohne gespeicherte Zeile
      gilt das bisherige Verhalten (14 Tage, kein Zahlungsziel).
      `GET`/`PUT /api/v1/document-deadlines`, Migration
      `0107_document_deadlines.sql`. Abnahme: Integration (Vorgaben, Version,
      Konflikt, Validierung, Mandant, neue Angebote/Rechnungen, DB-Check,
      Routen inkl. 401/403), Komponente (Formular, Fehlerfälle), Chromium
      (Speichern, hell/dunkel 390/1280, axe). Commit
      `feat: add central document deadlines`.
- [x] **VA-01 — Vorlagenarten Mahnung, Lieferschein und Packliste.**
      Vorlagen und Nummernkreise kennen die Arten `reminder`,
      `delivery_note` und `packing_list` (Vorgaben MA-, LS-, PL-). Die
      Mahnung hat Positionen mit Preisen wie eine Rechnung. Lieferschein und
      Packliste führen nur Menge und Einheit: Der Editor blendet Preis,
      Steuer, Brutto/Netto und Rabatt aus, und der Server speichert dafür 0.
      Das PDF druckt eine Tabelle Pos./Beschreibung/Menge ohne Summen und
      ohne Steuerhinweis. Aus diesen Vorlagen entsteht noch kein Beleg
      (`invalid_kind`), bis VA-02 kommt. Migration `0108_template_kinds.sql`.
      Abnahme: Unit (Titel, preislose Tabelle), Integration (Speichern,
      Preise entfernt, Nummernkreise, DB-Check, kein Entwurf), Komponente
      (Arten, Felder, Nutzlast), Chromium (Editor hell/dunkel 390/1280, axe).
      Commit `feat: add reminder, delivery note and packing list templates`.
- [x] **VA-02 — Mahnungen, Lieferscheine und Packlisten in der Eventakte.**
      Belege dieser Arten aus einer Vorlage anlegen, bearbeiten, finalisieren
      (eigener Nummernkreis) und als PDF bereitstellen, wie bei Bookitup
      über „Dokumentenart → Vorlage → Kunde“. Der Dialog „Dokument anlegen“
      bietet die drei Arten mit ihren aktiven Vorlagen an, ohne Vorlage einen
      Hinweis auf die Einstellungen. Lieferschein und Packliste speichern
      Positionen ohne Preis und lehnen einen Gesamtrabatt ab; der Editor
      blendet Preise, Rabatt und Summen aus. Migration
      `0109_kind_documents.sql` erweitert `documents_kind_check`.
      Abnahme: Integration (Anlegen, Preise entfernt, Rabatt und Zahlungsziel
      abgelehnt, Nummer, PDF), Komponente (Anlegen, fehlende Vorlage,
      Editorfelder). Commit
      `feat: add reminder, delivery note and packing list documents`.

## Aufgaben und Abläufe (Nutzauftrag 02.12.2026)

Ein Aufgabensystem für TD-01 bis TD-13 und ER-04, das die Erinnerungen
(ER-01 bis ER-03) aufnimmt. Entscheidungen des Betreibers: möglichst viele
Bezugspunkte; je Aufgabe ein vordefiniertes Aktionsfeld (zum Beispiel Mail mit
Vorlage senden); ein geändertes Eventdatum verschiebt die Fälligkeiten
automatisch, von Hand festgelegte Fälligkeiten bleiben stehen; Aktionen öffnen
den Editor vorausgefüllt und senden nicht selbst; Benachrichtigung über die
Einstellungen mit Kanal und Uhrzeit, Standard E-Mail um 9 Uhr; Darstellung als
Menüpunkt „Aufgaben“ mit Sortierung und Filtern sowie als Reiter im Event.
Apple Erinnerungen bleibt zurückgestellt (bräuchte einen eigenen
CalDAV-Server); stattdessen erscheinen Aufgaben im Kalender-Abo.

- [x] **TASKS-01 — Aufgaben mit Liste und Event-Reiter.** Aufgaben mit
      Titel, Beschreibung, Fälligkeitsdatum, optionaler Uhrzeit, Status offen,
      erledigt oder verworfen und optionalem Event (TD-01 bis TD-03, TD-11,
      TD-13). Menüpunkt „Aufgaben“ mit Suche, Filtern nach Status,
      Fälligkeit, Herkunft und Eventart sowie Sortierung nach Fälligkeit,
      Eventdatum oder Titel; Reiter „Aufgaben“ im Event. Fällige Erinnerungen
      erscheinen dort als automatische Aufgaben. Migration `0097_tasks.sql`.
      Commit `feat: add tasks with a list and an event tab`. Abnahme mit
      Integration (Reihenfolge, Event oder allein, Mandanten, gelöschte
      Events, Version, Abschluss und Wiederöffnen, Datenbankregeln, Routen),
      Component (Gruppen, Suche, Filter, Sortierung, Anlegen, Bearbeiten,
      Konflikt, Erledigen, Verwerfen, Rückgängig, Event-Reiter) und Chromium
      (Liste und Event-Reiter bei 1280 und 390, axe). Eine Eventliste, die ein
      verlinktes Event noch nicht kennt, lädt einmal neu.
      [Aufgaben](docs/tasks.md)
- [x] **TASKS-02 — Ablauf-Vorlagen mit relativen Fälligkeiten.** Vorlagen mit
      Schritten „X Stunden, Tage, Wochen oder Monate vor oder nach einem
      Bezugspunkt“: Anfrage-Eingang, erste Antwort, Status Option, Gebucht und
      Annulliert, Angebot gesendet oder angenommen, Auftragsbestätigung
      gesendet, Anzahlungsrechnung gesendet oder bezahlt, Rechnung gesendet
      oder bezahlt, letzte Mail, Event-Beginn, Event-Ende und Erstellung.
      Anwenden automatisch bei Anfrage oder Buchung oder von Hand, gefiltert
      nach Eventart und Paket; anlegen, bearbeiten, duplizieren, aktivieren
      und archivieren; Mitwandern bei Datumsänderung (TD-04 bis TD-10).
      Migration `0098_workflows.sql`, Commit `feat: add workflow templates
with relative due dates`. Abnahme mit Integration (Vorlagen mit
      Version, Duplikat, Archiv, Rechte, Mandanten; alle Einheiten und
      Bezugspunkte inklusive Angebot, Versand und vollständiger Zahlung;
      Verschieben mit Eventdatum, feste Daten, erledigte und entfernte
      Schritte; automatische Anwendung nur nach Aktivierung, nach Eventart;
      Routen), Component (Regeltext, Liste, Anlegen mit Validierung und
      Schritt-Reihenfolge, Standardablauf, Konflikt, Aktivieren, Archivieren,
      Wiederherstellen, Anwenden im Event, Herkunftsfilter) und Chromium
      (Editor, Liste und Event-Reiter bei 1280 und 390, axe). TD-08: auf
      Wunsch des Betreibers ohne Vorschau; kein Zubehörfilter (TD-05).
      [Abläufe](docs/workflows.md)
- [x] **TASKS-03 — Aktionsfeld.** Mail mit Vorlage senden, Dokument
      erstellen, Event-Bereich öffnen, Status setzen, Kontakt anrufen,
      Checkliste und Link öffnen; optional erledigt, sobald die Aktion
      ausgeführt ist. Aktionen öffnen den Editor vorausgefüllt und senden
      oder speichern nie selbst. Migration `0099_task_actions.sql`, Commit
      `feat: give tasks and workflow steps an action`. Abnahme mit
      Integration (alle Arten mit nur ihren Feldern, fehlende Felder,
      `javascript:`-Link, Arten nur mit Event, Datenbankregeln, Abschluss
      einmalig und nur auf Wunsch, Mandanten, Checkliste abhaken,
      Schritt-Aktionen unabgehakt in die Aufgabe, Routen), Component
      (Zeilenaktionen als Links, Anruf und Link schließen auf Wunsch,
      Übergabe im Event, Checkliste, Arten je Bereich, Prüfung, Vorlagen;
      Eventakte öffnet Mail mit Vorlage, Dokument-Dialog, Status und Bereich
      und schließt die Aufgabe nach Senden, Anlegen oder Speichern;
      Ablauf-Editor mit Beispielen, Verschieben und Prüfung) und Chromium
      (Checkliste und Mail-Aktion im Event-Reiter, axe).
      [Aufgaben](docs/tasks.md)
- [x] **TASKS-04 — Regeln.** Wiederholung („alle 7 Tage, höchstens 3-mal“),
      „nur wenn gebucht“, „entfällt, wenn bezahlt“ und Ende bei
      Kundenreaktion; die Erinnerungsregeln ER-01 und ER-02 werden Schritte
      des Standardablaufs. Je Schritt: nur bei bestimmten Status, entfällt
      bei einem Bezugspunkt oder einer eingehenden Kundenmail (ab dem
      eigenen Bezugspunkt), Wiederholung nach dem Erledigen. Entfallene
      Aufgaben schließt das System als „Entfallen“. Der Standardablauf
      startet bei jeder Anfrage mit „Auf Anfrage antworten“ (ER-01) und
      „Angebot nachfassen“ (ER-02); die Vorbereitung wartet auf „Gebucht“.
      Migration `0100_task_rules.sql`, Commit `feat: add rules to workflow
steps`. Abnahme mit Integration (Status, Ende durch Antwort und
      Kundenmail vor und nach dem Bezugspunkt, drei Runden, Wiederöffnen,
      Datenbankregeln, ungültige Regeln und Routen), Component
      (Regelzeile, Aufklappbereich, Grenzen der Zahlen, Speichern und
      Abschalten, Runde und „Entfallen“) und Chromium. Die bisherigen
      Erinnerungen ER-01/ER-02 bleiben vorerst zusätzlich bestehen.
- [x] **TASKS-05 — Benachrichtigung.** Einstellungen für Kanal (E-Mail,
      Telegram), Uhrzeit (Standard 9 Uhr), Wochentage und „nur wenn etwas
      fällig ist“; tägliche Zusammenfassung über die bestehende Warteschlange
      (ER-04, TD-12). Offene Aufgaben bis heute und fällige Erinnerungen,
      einmal je Ortstag; E-Mail über die Mail-Warteschlange, Telegram über
      `telegram_digest_jobs` mit Wiederholung. Speichern nach der Uhrzeit
      sendet erst am nächsten Tag. Migration
      `0101_task_notifications.sql`, Commit
      `feat: send a daily task summary`. Abnahme mit Unit (Gruppen, nichts
      fällig, Kürzung), Integration
      (Standardwerte, Prüfung, Version, Rechte, Datenbankregeln, Uhrzeit und
      Ortszeit, einmal je Tag, Wochentage, leere Tage, ohne Konto, späte
      Speicherung, Erinnerungen, Telegram mit Wiederholung, Routen),
      Component (Speichern, Prüfung, Fehler) und Chromium (Formular bei 1280
      und 390, axe). [Aufgaben](docs/tasks.md)
- [ ] **TASKS-06 — Aufgaben im Kalender-Abo** als ganztägige Einträge.
      Auf Wunsch des Betreibers (03.12.2026) zurückgestellt; erst auf
      ausdrückliche Anforderung umsetzen.

## Bookitup-Bedienung nachgezogen (Nutzauftrag 03.12.2026)

Nach Bookitup-Screenshots des Betreibers (echte Daten, nicht im Repository):
Platzhalter über ein schwebendes Menü und Kontakte direkt aus dem Event
bearbeiten.

- [x] **PLACEHOLDER-MENU-01 — Platzhalter als #-Menü.** Ein #-Knopf (im
      Mail-Editor in der Werkzeugleiste, in Dokumentvorlagen unter Betreff,
      Einleitungs- und Schlusstext) öffnet eine schwebende, scrollbare Liste
      (natives Popover); ein Klick fügt den Platzhalter an der
      Cursorposition ein und schließt die Liste. Pfeile, Pos1/Ende, Escape
      und Tab; ersetzt Auswahlfeld plus „Einfügen“. Commit
      `feat: insert placeholders from a floating menu`. Abnahme mit
      Component (Einfügen an der Cursorposition, Vorschau, volles Feld,
      Tastatur, Signatur nur mit Logo) und Chromium (Vorlage, Mail-Editor,
      Mail-Vorlagen; Scrollen in der Liste, Schließen durch Klick daneben).
- [x] **CONTACT-EDIT-01 — Kontakt aus dem Event bearbeiten.** ⋯-Menü am
      Kontakt im Event mit „Bearbeiten“; Dialog „Kontakt bearbeiten“ mit
      Umschalter Privat/Firma, Feld „Firmenname“ nur bei Firma und
      Haupt-Ansprechpartner mit Vor- und Nachname, der beim Wechsel auf
      Privat zur Hauptperson wird. Ohne Migration: `name`, `contactPerson`
      und `firstName` werden aus Vor- und Nachname gebildet. Commit
      `feat: edit event contacts like Bookitup`. Abnahme mit Component
      (Wechsel in beide Richtungen, unveränderte Schreibweise, Pflichtname,
      Eventmenü mit Neuladen und Ladefehler) und Chromium (Eventakte,
      Pfeiltasten im Umschalter, Axe in beiden Themes).
- [x] **UI-POLISH-02 — UI-Durchsicht, Feinschliff und neue Marke.**
      Durchsicht aller Bereiche mit den Chromium-Aufnahmen der Tests
      (fiktive Daten) gegen die Bookitup-Screenshots des Betreibers
      (Bild- und Browserbeobachtung; REA gelesen, REA-MCP in der Sitzung
      nicht verfügbar, daher keine REA-Evidence). Behoben: Haarlinie über der Werkzeugleiste (POLISH-01), gewählte Mail
      im Event als eine markierte Zeile mit Status (POLISH-02), schmale
      Speichern-Knöpfe statt Vollbreite in einspaltigen
      Einstellungsformularen ab 48rem (POLISH-03), einheitliche
      Kartentitel in der Eventakte (POLISH-04), Silbentrennung der
      Versionsanzeige in der schmalen Leiste. Neue Marke (BRAND-02): offener
      Ring mit Nadel im Koralle-Bernstein-Verlauf der Dialogkante auf Navy,
      in Leiste, Menü, Anmeldung, Favicon (SVG, 32px-PNG) und
      Apple-Touch-Icon. Commit
      `style: polish the admin and draw a new compass mark`.

## Quick Wins (Nutzauftrag 02.12.2026)

- [x] **CANCEL-REPORT-01 — Auswertung der Absagen (AB-06 bis AB-09, C072).**
      Anzahl und Anteil verlorener Events je Grund für einen Zeitraum von
      Eventdaten, „Nicht verfügbar“ getrennt von Kundenabsagen, Filter nach
      Eventart und Paket, CSV-Export. Neue Leseroute
      `GET /api/v1/reports/cancellations`, keine Migration. Abnahme mit
      Integration (Gruppierung, archivierte Gründe, Zeitraumgrenzen, Filter,
      gelöschte Events, Mandantentrennung, Sitzung und Validierung) und
      Component (Tabelle, Filter, Zeitraumprüfung, Fehler, späte Antworten,
      CSV mit Formelschutz). Commit `feat: report cancellations by reason`.
- [x] **REMINDERS-01 — Erinnerungen für unbeantwortete Anfragen und Angebote (ER-01 bis ER-03).**
      Fällige Erinnerungen über der Eventliste mit Link zum Event, „Erledigt“,
      „Verwerfen“ und „Rückgängig“; Fristen in den Stammdaten. Abgeleitet beim
      Lesen, gespeichert werden nur Entscheidungen und Fristen (Migration 0096).
      Abnahme mit Integration (Fälligkeit, Website-Eingang, gesendete und
      geplante Mails, Status, gelöschte Events, Mandanten, Angebotsstatus,
      Überarbeitung, verlorenes Event, Entscheidungen, Fristen mit Version,
      Routen), Component und Chromium. Commit `feat: remind of unanswered
inquiries and offers`. [Erinnerungen](docs/reminders.md)

## Priorisierter Slice 27.11.2026

- [x] **LOC-BKP-01 — Wiederverwendbare Location aus der Eventakte anlegen.**
      Plus in der Location-Karte öffnet einen Dialog für Name und Adresse.
      Abnahme: Erfolgreiche Anlage übernimmt den Ort über die versionierte
      Eventspeicherung, aktualisiert Karte und Auswahl, und lässt den Ort bei
      einem Zuordnungskonflikt für die spätere Auswahl verfügbar. Fehler bei
      der Anlage halten die Eingaben im Dialog. Bestehende Orte und individuelle
      Anschriften bleiben nutzbar. Anlage über `POST /api/v1/locations`,
      Zuordnung über das versionierte `PUT /api/v1/events/:id`.
      Commit `fix: restore location creation from event records`.

- [x] **LOC-BKP-02 — Adressvorschläge für Neuanlagen und vollständige Kalenderorte.**
      Firmen- und Location-Neuanlage übernehmen gewählte Geoapify-Vorschläge in
      bearbeitbare Felder. Manuelle Eingabe bleibt möglich. Der ICS-Feed liefert
      bei einer gespeicherten Location die Adresse als Ort und eine abweichende
      manuelle Ortsangabe als Lieferhinweis. Abnahme mit API-, Komponenten- und
      Kalendertests sowie Chromium. Commit `feat: suggest addresses and export delivery notes`.

  `POST /api/v1/address-suggestions` (Sitzung und CSRF) nimmt
  ausschließlich den eingegebenen Namen als Suchtext und liefert maximal sechs
  Vorschläge (seit EDIT-PLACE-01; für die Nähe geht zusätzlich PLZ und Ort des
  Dokumentabsenders an den Dienst). Ohne Schlüssel antwortet die Route mit 503. `AK_GEOAPIFY_API_KEY` ist optional und gehört in die private
  API-Umgebung (Compose oder Podman-API-Drop-in). Ohne Schlüssel bleibt die
  manuelle Eingabe verfügbar. Migration 0088 speichert die Quellenangaben
  ausgewählter Adressen. Kalenderabos benötigen den Suchdienst nicht.

- [x] **LOC-BKP-03 — Adressvorschläge per Fingertipp übernehmen.**
      Ein Fokusverlust beim Antippen darf den Treffer vor der Auswahl nicht
      entfernen. Abnahme in Firmen- und Location-Formular, einschließlich
      Tastaturauswahl und Schließen der Vorschläge außerhalb des Feldes,
      in Chromium und WebKit mit emulierter Touch-Eingabe geprüft.
      Commit `fix: accept address suggestions on touch`.

## Bedienung, Datenpflege und Mail-Zentrale (27.11.2026)

- [x] **WORKSPACE-UX-01 — Kleine Korrekturen an Eventakte und Arbeitsbereich.**
      Fokusabstände, dezenter Dunkelkontrast, Snackbar für Rückmeldungen,
      Statusmarke, kompakte Notiz, minutengenaue Zeitfelder und einfacher
      Terminblock. Kontaktpflege rechts, Einstieg oben auf Details,
      Zurück/Abbrechen, Filter-Reset, Build-Version im Fuß der Navigation und
      Kalender als Events-Ansicht. Abnahme mit Komponenten- und Browsertests.
      Commit `fix: streamline event workspace interactions`.
- [x] **MAIL-FILE-SCOPE-01 — Hochgeladene Mailanhänge dem Event zuordnen.**
      Neue Anhänge aus Event-Mails atomar im Event speichern, in der allgemeinen
      Dateibibliothek ausblenden, Zugriff und Versand auf die Event-Grenze prüfen.
      Abnahme mit Upload-Wiederholung, falschem Event, Vorlagen und unverändertem Bibliothekszugriff.
      Commit `fix: scope mail uploads to their event`.
- [x] **MASTER-DELETE-01 — Verwendete Kontakte und Produkte entfernen.**
      Deaktivierte Stammdaten aus Auswahl und normalen Listen nehmen, historische
      Referenzen und unveränderliche Belege konsistent erhalten.
      Abnahme mit referenzierten Datensätzen, Konflikten, Mandantengrenze und Neuverwendung.
      Commit `feat: remove used contacts and products from master data`.
- [x] **MAIL-WORKSPACE-01 — Mail-Zentrale im Hauptmenü.**
      Eingang mit Website-Anfragen, Gesendet, Entwürfe, Geplant, Fehlgeschlagen
      und Papierkorb mit passenden Entwurfs-, Versand- und Wiederherstellungsaktionen.
      Abnahme mit Website-Import, Versionsabgleich für Entwürfe,
      versandsicherer Wiederholung und mobiler Ordnernavigation.
      Commit `feat: add the mail workspace and draft lifecycle`.

## Rechnung aus Angebot und Dokumentversand (29.11.2026)

- [x] **OFFER-INVOICE-01 — Rechnung aus einem Angebot erstellen (BKP019.c).**
      Finale Angebote in einen verknüpften Rechnungsentwurf kopieren.
      Die Angebotsserie kann direkt oder über eine Auftragsbestätigung abgerechnet werden.
      Commit `feat: create invoice drafts from offers`.

- [x] **DOCUMENT-MAIL-SENT-01 — Dokumentversand aus dem bestätigten Mailauftrag.**
      Versendete PDF-Anhänge und Angebotsstatus nach der SMTP-Annahme markieren.
      Belege ohne Anhang, fehlgeschlagene und unklare Aufträge prüfen.
      Commit `feat: mark mailed documents as sent after delivery acceptance`.

## Geschäftsfußzeile für Belege

- [x] **DOCUMENT-BANK-FOOTER-01 — Zentrale Bankverbindung in der PDF-Fußzeile (BKP018).**
      Bankverbindung im Dokumentlayout pflegen und aus dem Belegeditor entfernen.
      Drei oder vier gleich breite PDF-Spalten zwischen den Seitenrändern.
      Abnahme mit privaten Bookitup-Originalen und fiktiven Mehrseiten-PDFs.
      Commit `feat: configure bank details in the document footer`.

## Bedienung finalisierter Dokumente

- [x] **INVOICE-RECIPIENT-01 — Event-Hauptkontakt für eine Rechnung übernehmen (BKP019).**
      Rechnungsentwürfe und Überarbeitungen können den aktuellen Hauptkontakt
      ausdrücklich übernehmen. Neue Anschrift im PDF und ursprüngliche Fassung
      im Archiv prüfen.

- [x] **DOCUMENT-FILTER-LAYOUT-01 — Dokumentfilter und Tabelle auf dem Desktop ausrichten (UI-BKP-08).**
      Die Filterspalte steht neben der Navigation. Die Tabelle beginnt rechts
      davon bei direktem Einstieg und bei Bereichs- oder Navigationswechsel.
      Abnahme im Browser mit kompakter und ausgeklappter Navigation sowie bei
      Bereichswechseln zwischen Dokumenten, Mails und Kontakten.

- [x] **DOCUMENT-DELIVERY-DIALOG-01 — PDF und Versand im Bereitstellen-Dialog bündeln (UI-PARITY-03).**
      PDF und E-Mail aus der Aktionszeile der Event-Dokumente entfernen.
      Der Bereitstellen-Dialog schließt per Außenklick und gibt den Fokus zurück.
      Abnahme mit PDF-Öffnen und Kundenmail im Dialog sowie Außenklick im Browser.

- [x] **DOCUMENT-FINAL-EDIT-01 — Finalisierte Dokumente mit Bestätigung bearbeiten (BKP019).**
      Bookitup-Warnung vor dem Überarbeitungsentwurf eines fertigen Angebots.
      Bestätigte Rechnungskorrekturen aus der jeweiligen Belegzeile im Editor
      öffnen. Abnahme mit Abbruch ohne Schreibzugriff, unverändertem Original
      und einem bearbeitbaren Nachfolgeentwurf.

- [x] **WORKSPACE-FOCUS-POLISH-01 — Zurück-Aktionen, Fokus und Abstände nachziehen (BKP005/BKP013).**
      Pfeil und Text in Event und Postfach ausrichten. Beim Einsteigen Fokus
      auf die Eventregion ohne Rahmen setzen. Fokusmarkierung in Bedienelementen
      halten und kompakte Aktionsgruppen mit Abstand gestalten. Abnahme mit
      Tastatur, Formularfeldern und mobiler Eventakte.

- [x] **INVOICE-AMENDMENT-01 — Rechnungsangaben nach Finalisierung berichtigen (BKP019/RG-11).**
      In der Eventakte nach Bestätigung eine nummerierte Berichtigungsfassung
      zu einer fertigen Rechnung erzeugen. Empfänger, Leistungsdatum,
      Bankverbindung und Rechnungstext sind direkt eingebbar. Original-PDF,
      Nummer und Betragsbuchungen bleiben nachvollziehbar. Abnahme mit PDF,
      Mandantenschutz, Wiederholung und parallelen Speicherungen.

- [x] **EVENT-LIST-DATE-FORMAT-01 — Datumsformatierer für die Eventliste wiederverwenden (E005.17).**
      Kurze Tages- und Monatsnamen mit denselben UTC-Formatierern für alle
      Eventkarten bilden. Abnahme mit dem unveränderten Chromium-Test für 500
      Einträge und einem Test zur Wiederverwendung der Formatierer.

- [x] **EVENT-NAV-SAFE-AREA-01 — Mobiler Eventnavigation mehr Abstand zum Gestenbereich geben (BKP013).**
      Die Tippflächen der festen Bereichsleiste um fünf Pixel anheben.
      Abnahme mit und ohne unteren Sicherheitsabstand und mit echtem Antippen.

- [x] **INVOICE-REVISION-01 — Finalisierte Rechnungen vollständig überarbeiten (BKP019).**
      Nach Bestätigung den regulären Dokumenteneditor öffnen. Erneutes
      Finalisieren übernimmt Positionen, Rabatte, Summen und Texte unter
      derselben Nummer. Die vorherige Fassung bleibt abrufbar. Abnahme mit
      Versionskonflikt, Zahlungsbezug, altem PDF und neuer Druckfassung.

- [x] **DOC-PDF-HEADING-01 — Belegnummer und Eventdaten im PDF-Kopf anzeigen (BKP018).**
      Belegart und Nummer als Titel, direkt darunter Eventdatum, Titel und Ort.
      Abnahme in Vorschau und finalen PDFs mit fiktiven Eventdaten.

- [x] **DOC-PDF-REVISION-NOTICE-01 — Datumszusatz aus überarbeiteten Rechnungs-PDFs entfernen (BKP019).**
      Überarbeitete Rechnungen mit dem normalen PDF-Text erzeugen. Abnahme
      mit unveränderter Rechnungsnummer, Archiv und aktualisiertem Einleitungstext.

- [x] **EVENT-FOCUS-CLEARANCE-01 — Fokus beim Öffnen und Bearbeiten eines Events korrigieren (BKP013).**
      Eventname in beiden Einstiegen ohne automatischen Fokus. Zurück-Pfeil und
      Beschriftung auf einer Zeile ausrichten. Fokus sichtbar im jeweiligen
      Bedienelement halten. Abnahme in Chromium und mobilem WebKit.

- [x] **EVENT-MAIL-SCROLL-01 — Beim Schreiben einer Event-Mail weiterscrollen (BKP021).**
      Die Seite lässt sich bei geöffnetem Editor bis zu den Aktionen scrollen.
      Abnahme mit kleinem Viewport und fokussiertem Nachrichtenfeld.

- [x] **INQUIRY-EMAIL-DETAILS-01 — Anfrage-Mail beim Versand mit Telegram-Angaben ergänzen (BKP021).**
      Verfügbarkeit, andere Events, bekannte Kontakte und Antwortlinks mit denselben
      Daten wie Telegram. Nach erfolgter Zuordnung direkt zur Eventakte und zum
      App-Editor verlinken. Abnahme mit synthetischem SMTP und Telegram.

- [x] **MAIL-LAST-NAME-01 — Kontakt-Nachname als Mail-Platzhalter (BKP024).**
      Auswahl, Vorschau und Versand akzeptieren den Nachnamen. Mehrteilige
      Nachnamen werden aus der eindeutigen Kombination der Kontaktdaten
      übernommen. Bei fehlender Zuordnung bleibt der Platzhalter sichtbar.

- [x] **PDF-WS-PATCH-01 — Sicherheitsupdate der PDF-Abhängigkeit.**
      Die WebSocket-Abhängigkeit von Puppeteer auf die korrigierte Patchversion
      anheben. Produktionsaudit und PDF-Erzeugung prüfen.

## Priorisierte Dokumentarbeiten (Nutzauftrag 20.11.2026, verbindliche Reihenfolge)

**Nachsteuerung 21.11.2026 (hat Vorrang, Nutzer-Feature-Wünsche):** zuerst
EDITOR-ACTIONS-01, dann PRODUCTS-DELETE-01, dann EDITOR-MOBILE-01, dann
EDITOR-PICKER-01 (unten),
danach wie folgt: die fünf Positions-/Preis-Slices (1–5), danach Dokumentfunktionalität
vervollständigen (6, inkl. des zwingenden Schlussrechnungs-/Anzahlungs-
Grenzfalls), danach E-Mail-Versand/Anfragebenachrichtigung (7), erst danach
weitere Bookitup-Parität und Designsystem (8). Genau ein Slice aktiv; jeder
Slice wird geprüft, gepusht und nach grüner CI ausgeliefert, bevor der nächste
beginnt.

**GOAL 21.11.2026 (Nutzauftrag, Nachmittagssitzung):** sichtbare Bookitup-
Angleichung des Dokumenteditors, aufbauend auf EDITOR-VISUAL-01; zuerst die
offene visuelle Abnahme des Vorslices nachholen (erledigt, siehe EDITOR-VISUAL-01),
dann genau ein nummerierter Darstellungsslice ohne fachliche Logik/Berechnung.
**EDITOR-VISUAL-02 (unten) ist abgeschlossen (21.11.2026).**

**GOAL 21.11.2026 (Nutzauftrag, Abendsitzung): E-Mail-Einrichtung sicher und
benutzbar machen.** AuftragsKompass erhält (A) eine benutzbare, sichere
E-Mail-Einrichtung in den Einstellungen (Versandkonto: Absendername/-adresse,
SMTP-Host/-Port, Transportverschlüsselung, Benutzername/Passwort, aktivieren
und sicher ändern; vorhandene APIs/Secret-Verschlüsselung/Worker wiederverwenden,
minimal ergänzen), (B) danach einen komfortablen formatierten Editor mit
Platzhaltern für den Dokumentversand (bestehende React-Editorbibliothek statt
Eigenbau, HTML serverseitig strikt sanitizen, Textalternative, kein automatischer
Kundenversand) und (C) danach verwaltbare E-Mail-Vorlagen mit Standardanhängen
(Betreff + formatierter Inhalt, Platzhalter, Vorschau mit synthetischen Daten,
Anhänge aus sicher vorhandenen Dateien, beim Versand sichtbar/änderbar). Kleine
nummerierte Slices, einzeln abschließen und ausliefern; keine unfertige große
Paralleländerung. Bookitup-ähnliche Bedienung anstreben; OpenCode-Abo sparsam
nutzen (MiMo V2.6 Pro koordiniert/reviewt, DeepSeek V4.1 Flash nur für klar
abgegrenzte Teilaufgaben, keine parallelen Änderungen derselben Dateien). Vor
jedem Slice Plan + Abnahmekriterien unten festhalten; nach jedem Slice Plan und
Übergabe aktualisieren. Keine echten Kundennachrichten/ohne konkrete
Nutzeranweisung; Gesamtrabatt weiterhin steuerlich nicht freigegeben.
Reihenfolge: MAIL-ACCOUNT-01 (A, aktiv), dann MAIL-EDITOR-01 (B), dann
MAIL-TPL-01+ (C); details below.

- [x] **EDITOR-VISUAL-02 — Positionsaktionen als Zeilenmenü (B37-Abweichung 1)** _(GOAL 21.11.2026; **abgeschlossen 21.11.2026**, `feat: move position actions into a row menu`; PARITY-REST-Teil)_: Die vier Einzelaktionen der Positionskopfzeile im Dokumenteditor (aufwärts, abwärts, entfernen, „Als Produkt“) werden in **EIN** kompaktes Menü am Zeilenende zusammengefasst – Menüknopf „Aktionen für Position N“ (≥44 px, tier-quiet-icon) mit den Einträgen „Nach oben schieben“, „Nach unten schieben“, „Als Produkt speichern“, „Position entfernen“. **Belegte Referenzdetails (vor Implementierung dokumentiert):** Bookitup führt je Position ein Menü mit mindestens „als Produkt speichern“ und „nach unten schieben“ (manuelle Nutzerbeobachtung 20.11.2026, B37-Abweichung 1); die heutige Dateibild-Sichtprüfung der eigenen 320-px-Screenshots (B39) belegt die Mängel der heutigen Form: vier unbeschriftete Kleinsymbole, dort schwer einzuordnen; B15 zeigt Zeilenenden der Referenz mit Stift/Papierkorb – die Löschform im Dokumenteditor-Menü ist daher eigene GOAL-Auslegung (nicht beobachtet), die beobachteten Menüeinträge bleiben wörtlich. **Erhalten (Verträge):** Entfernen-Bestätigung (Abbruch behält Position + Fokus), Sortieransagen (DOC-ORDER-02), Drag & Drop und Tastaturwege (DOC-ORDER-01), „Als Produkt“-Schutz (genau ein POST je Geste, In-flight-Sperre, nur lesender Bestandsabgleich; zugänglicher Name „<Position> als Produkt speichern“), Tab-Reihenfolge Aktionen vor Feldern (jetzt ein Knopf), Brutto/Netto-Schalter (EDITOR-VISUAL-01) unverändert außerhalb des Menüs, mobiles Akkordion (EDITOR-MOBILE-01) unverändert, Menüknopf bleibt außerhalb sichtbar. **Keine** fachliche Logik, keine Berechnung, keine API/Migration; Vorlageneditor bleibt unverändert (kein konkurrierender Weg). **Abnahmekriterien:** RED zuerst (Component-Verträge Menü/Bestätigung/Fokus-Rückgabe/Sortieransage/Produkt-Schutz), component/unit grün ohne Abschwächung bestehender Assertions, typecheck/lint/format/docs/build; gezielte E2E (offer-draft) inkl. Tastaturbedienung des Menüs bei 320/1440 und axe; echte Vorher-/Nachher-Bilder (Desktop/Mobil, Hell/Dunkel) mit Dateibild-Vision angesehen und gegen B15/B17/B25 gehalten (Nachweis in B39); Tastatur, Barrierefreiheit und bestehende Bedienung erhalten; bei Konflikt Verständlichkeit/Zugänglichkeit vor pixelgenau. Implementierung als begrenzte Delegation an DeepSeek V4.1 Flash, Koordination/Review MiMo V2.6 Pro, keine parallelen Änderungen derselben Dateien. **Bewusst nicht in diesem Slice:** Positions-Gesamt-Zeile (Bookitup-Spalte „Gesamt“, B15/B17 + Nutzerbeobachtung 20.11. – guter nächster Kandidat, erfordert aber eine Entscheidung über den Client-Rechenweg, s. B39), Kopf-/Breiten-/Typografie-/Abstandsangleichung ohne belegte Referenz, Vorlageneditor. **Abgenommen (21.11.2026):** Implementierung als begrenzte Delegation an DeepSeek V4.1 Flash (`hermes -z -m deepseek-v4.1-flash --provider opencode-go`, Marker-Probe bestätigt; Koordination/Review MiMo V2.6 Pro, kein paralleles Ändern derselben Dateien); RED beobachtet (12 Component-Fehler fehlender Menü-Toggle/Gruppe) → grün: offer-draft-editor.test.tsx 70/70 (1 neu: Doppelauslöser = genau ein POST), component 1034/1034, unit 360/360, typecheck/lint/format/docs/workspace/build grün (MiMo selbst verifiziert); E2E volle Suite 52/52 lokal in echtem Chromium/PostgreSQL – erster Lauf 51 grün + 1 Testcontainers-Infra-Flake („Port not bound“), die gezielte Wiederholung deckte einen echten Test-Locator-Fehler der Delegation auf (Fokus-Assertion nach dem Verschieben griff auf die umnummerierte falsche Zeile – MiMo-Review-Fix in offer-draft.spec.ts, begründeter Locator), danach volle Suite 52/52 grün. Impeccable-Detektor über die geänderten UI-Ziele: kein neuer echter Befund (Warnung `side-tab` styles.css:1956 = vorbestehender Datei-Drift an unberührter Zeile; Advisory-Werte Altbestand). **Visuelle Abnahme (Dateibild-Vision ohne Bildschirmaufnahme):** 8 Vorher/Nachher-Paare der Positionskopfzeile (320/390/768/1440 + 22rem-Container, hell/dunkel) gegen den Main-Stand angesehen: überall genau die beabsichtigte Änderung (vier Einzel-Icons → ein Dreipunkt-Menüknopf), keine abgeschnittenen Beschriftungen, kein Überlauf, keine Überlappung; der Offen-Zustand des Menüs ist in den Suite-Bildern nicht sichtbar (geschlossener Zustand) und nur über Component-/E2E-/axe-Verträge abgenommen – ehrlich offen vermerkt. **Ehrliche Grenzen:** die zugänglichen Namen der Schiebe-/Entfernen-Einträge heißen jetzt „<Position> nach oben schieben“/„<Position>: Position entfernen“ (sichtbarer Text muss im Namen stecken – axe-Vorfall 21.11.); Fokus nach Abbruch/Entfernen-Bestätigung liegt auf dem Menüknopf statt auf dem alten Entfernen-Icon; Informationszeilen zeigen drei Menüeinträge ohne Produkt (wie bisher ohne Produkt-Icon); „Position entfernen“ im Menü ist eigene Auslegung; das Menü öffnet in der Zeile (kein Overlay).

- [x] **CI-MAILFLAKE-01 — `test: wait out event record loads and pin the mail contract`** _(Hotfix 21.11.2026)_: Der Main-Lauf zu `f231677` (EDITOR-VISUAL-02) war in `quality` rot, derselbe Stand in beiden PR-Läufen grün – zwei latente Test-Races: (1) der Vertrag „keine Mailfläche“ der Eventakte (`event-record-contexts.test.tsx`) traf mit `/\bE-Mails?\b/i` den Gesamttext der Akte und stolperte je nach Lauf über die seit MAIL-DOC-01 (PR #68) legitime Zeilenaktion „Per E-Mail senden“ (Dokumentzeilen rendern asynchron nach `open()`; lokal 3 von 5 Läufen rot reproduziert) – Vertrag wahrheitsgemäß präzisiert statt Text-Regex: die Bereichs-Navigation bleibt ohne Mailfläche, jeder mail-benannte Knopf ist exakt die dokumentierte Senden-Aktion (aria-Label „… per E-Mail senden“), keine mail-benannten Links/Regionen; (2) drei `getByRole`-Stellen in `events.test.tsx` griffen in die noch ladende Record-Shell (im Voll-Lauf beobachtet) – `findByRole` statt Rennen, Assertions unverändert. Nur zwei Testdateien, keine Produktänderung, keine abgeschwächte Assertion; nachher 6/6 Einzelläufe der betroffenen Datei sowie 3× volle Component-Suite 1034/1034 grün, format/lint/typecheck grün; PR #73 (`856277e`) nach grüner CI gemergt; Main-CI zu `eecd278` inkl. Images grün. **Nebenbefund:** MAIL-DOC-01 wurde bereits über PR #68 (`a7db577`) auf main gemergt; der Plan-Eintrag MAIL-DOC-01 ist noch offen und von der Mail-Sitzung ehrlich zu dokumentieren (Abnahmestand dort nicht geprüft).

**Referenz (manuelle Beobachtung des Nutzers, 20.11.2026, KEIN REA-Beleg):**
Bookitup-Produktzeile mit zugehörigem Infotext und Optional-Checkbox; oben
Brutto/Netto; je Position Prozent-/Euro-Rabatt und Menü mit „als Produkt
speichern“/„nach unten schieben“; unter den Positionen Gesamtrabatt
Prozent/Euro und Anmerkung. Zuvor belegt (B15/B36): Positionen mit Menge,
Einheit, Einzelpreis, Steuer, Rabatt % oder €, Gesamt, Beschreibung.
Zugriffslücke: die Hermes-Browsersitzung sieht die angemeldeten Chrome-Tabs
des Nutzers nicht; keine gespeicherten Logins automatisch ausprobieren oder
umgehen – vorhandene Beobachtungen/Sicherungen verwenden, bei Bedarf nach
Freigabe fragen. Keine echten Kundenaktionen.

- [x] **EDITOR-VISUAL-01 — Dokumenteditor-Erscheinungsbild an Bookitup angleichen** _(abgeschlossen 21.11.2026, `style: align the position header with the bookitup editor look`; kleiner abgeschlossener Darstellungsslice, PARITY-REST-Teil)_: Basierend auf den belegten visuellen Beobachtungen (B37-Vergleichsprotokoll, B15/B17/B25, manuelle Nutzerbeobachtung 20.11.2026) genau die wichtigsten dokumentierten sichtbaren Unterschiede angleichen, ohne Funktionalität oder Berechnungen umzubauen: **(1)** Brutto/Netto wie beobachtet als Schalter oben an der Positionszeile (statt „Preisbasis“-Select neben dem Preis; gleiche Semantik, andere Stelle/Form – B37-Abweichung 2) – als `role="radiogroup"` „Preisbasis“ mit nativen Radios „Brutto“/„Netto“ zwischen Positionstitel und Aktionsgruppe, nur an Preispositionen; Speichermodell, `priceLabel()`, `valueFieldsInvalid()` und alle Beträge unverändert; das mobile Akkordion (EDITOR-MOBILE-01) hält fünf Felder, der Schalter bleibt außerhalb sichtbar. **(2)** Produkt-Icon der Positionsaktionen nicht mehr als Zahnrad lesbar (offener Feinschliff-Befund EDITOR-ACTIONS-01): Lucide-`package-plus`-Geometrie, zugänglicher Name unverändert. **Bewusst nicht in diesem Slice:** Positions-Menü-Form (B37-Abweichung 1 – eigenständige Interaktionsänderung), Vorlageneditor (behält sein „Preisbasis“-Select), Kopf-/Breiten-/Typografie-/Abstandsangleichung ohne belegte Referenz. **Abgenommen (21.11.2026):** Implementierung als klar begrenzte Delegation an DeepSeek V4.1 Flash (`hermes -z -m deepseek-v4.1-flash --provider opencode-go`, Koordination/Review MiMo V2.6 Pro, kein paralleles Ändern derselben Dateien); RED beobachtet (8 Component-Fehler inkl. fehlender radiogroup) → grün: component 1033/1033 (69 in offer-draft-editor.test.tsx, 1 neu), unit 360/360, typecheck/lint/format/docs/build grün; E2E volle Suite 52/52 lokal in echtem Chromium/PostgreSQL (vier Locator-Stellen in offer-draft.spec.ts begründet auf Radio-Assertions umgestellt, Werte-Assertions inhaltsgleich, template-product-price.spec.ts unberührt); Impeccable-Detektor: nur bekannter Advisory `0.85rem` in der neuen CSS-Zeile (Bestandsmuster), kein neuer echter Befund. **Visuelle Abnahme nachgeholt (21.11.2026, GOAL-Folgesitzung):** alle archivierten Vorher-/Nachher-Paare mit einem Dateibild-Vision-Werkzeug tatsächlich angesehen (lokales Qwen-VL via llama.cpp, ohne Bildschirmaufnahme; im Archiv fanden sich 35 gleichnamige Paare der offer-draft-Suite – die Planung nannte 25; alle 35 angesehen): Brutto/Netto-Schalter im Positionskopf und `package-plus`-Icon in allen betroffenen Breiten/Themes (320/390/768/1280, hell/dunkel, 22rem) bestätigt, „Preisbasis“-Select durchgehend verschwunden, unbetroffene Ansichten (Rechnungskopf, Blanko-Dialoge, Angebotserstellung) pixelidentisch; gemeldete „Beschnitte“ („Beschreibung“/„Infotext“) gezielt nachgeprüft und als Bildausschnitt-Artefakte enttarnt (keine UI-Mängel), 1440 px ohne Clipping/Überlappung. Auch B15/B17/B25 tatsächlich angesehen (Layout-Details B39). Grenzen ehrlich: lokales Vision-Modell, keine REA-Evidence; Bookitup-Gleichheit weiterhin nicht behauptet für Kopf/Breiten/Typografie/Abstände.

- [x] **DOC-RG04-01 — Pflichtangaben: Steuernummer/USt-IdNr auf Rechnungen** _(abgeschlossen 21.11.2026, `feat: print the tax number on documents`)_: Rechnungen müssen die in Deutschland erforderlichen Pflichtangaben abbilden KÖNNEN. Geprüfter Ist-Stand: Empfängername/-anschrift und Absendername/-anschrift werden gedruckt, Nummernkreis/Datum/Positionen/Steuerzeilen bestehen (RG-05/06/07 erfüllt); **es fehlt die Steuernummer oder USt-IdNr des leistenden Unternehmers** (§ 14 Abs. 4 Nr. 2). Umsetzung: optionales Feld „Steuernummer / USt-IdNr“ im Dokumentlayout (additive Migration, nur Daten), in Einstellungen → Dokumentlayout pflegbar, im Belegkopf/Fußbereich druckbar (wie Bankverbindungsmuster: nur wenn gesetzt, sonst bytegleich – Goldwächter!). Abnahme: Integration (Speichern/Laden, Druck nur wenn gesetzt, bytegleich ohne Wert, Umbrüche/escaping wie Bankverbindung), Component (Einstellungsfeld), Vorschau/PDF; **keine Rechts-/Steuerabnahme – „abbilden können“**. Vorhandene Layout-/Versionsschutzverträge erhalten. **Abgenommen (21.11.2026):** RED beobachtet (unit 2, component 2, integration 3, LSP-Typfehler), danach grün: unit 341/341, component 1020/1020, Integration layouts+dates+documents+identity 217/217 (Goldhashes unverändert), geldbezogene Integration 54/54, typecheck/lint/format grün; PR #56 (`3ff4c93`) nach grüner CI. Ehrliche Grenzen: Freitext ohne Formatprüfung (bewusst, wie Bankverbindung); Druck auf allen Belegarten (Layout-Ebene); keine Rechts-/Steuerabnahme – „abbilden können“.

- [x] **EDITOR-ACTIONS-01 — Positionsaktionen als Icon-Gruppe** _(abgeschlossen 21.11.2026, `feat: group position actions in the position header`)_: Vier benannte Icon-Knöpfe (aufwärts/abwärts/entfernen/„Als Produkt“) in der Positions-Kopfzeile neben „Position N“ (44 px, tier-quiet-icon), Textknöpfe entfallen; **Entfernen fragt bewusst nach** (Abbruch behält Position + Fokus). Bestehende Sortier-/Produkt-/Fokusverträge erhalten; begründete Locatoren-Anpassungen (interne Gruppe „Aktionen dieser Zeile“, Vorlagen-Knopf „Position N entfernen“), Tab-Reihenfolge Aktionen vor Feldern. **Abgenommen (21.11.2026):** RED beobachtet (10 Component-Fehler), danach grün: component 996/996, unit 338/338, E2E volle Suite 50/50 (inkl. Rückfrage und Tastaturwalks), typecheck/lint/format/build grün; PR #47 (`fff7c49`) nach grüner CI. Sichtprüfung per Vision: Icon-Gruppe bei 1440 px eindeutig bestätigt (beide Themes); bei 320 belegen E2E-Assertions die Gruppe (Artefakt zeigt nur Feldbereich – ehrlich vermerkt). Visueller Feinschliff notiert: Produkt-Icon liest sich als Zahnrad (klareres Symbol bevorzugt). DESIGN.md ergänzt.

- [x] **PRODUCTS-DELETE-01 — Produkt löschen mit Bestätigung** _(abgeschlossen 21.11.2026, `feat: delete a product with confirmation`)_: DELETE /api/v1/products/:id (Admin/CSRF/Mandant/Version) löscht nur ungenutzte Produkte; bei Referenzen (document_lines inkl. finaler Belege, Vorlagenpositionen) 409 `product_in_use` mit Archivierungshinweis – keine Null-Setzungen; FK-Verletzung wird als derselbe 409 übersetzt (zweite Verteidigungsebene, getestet). UI: Zeilenaktion „Löschen“ mit Bestätigungsdialog (Name, Abbrechen/Escape behält alles), unklarer Ausgang ohne Blind-Wiederholung; Archivweg unverändert. Audit ehrlich: Migration 0064 additiv (0052-Muster) um `product.deleted` erweitert. **Abgenommen (21.11.2026):** RED beobachtet (Component 6, Integration 3), danach grün: component 1004/1004, unit 338/338, Integration products 6/6 + documents/templates 185/185, typecheck/lint/format/build grün; PR #49 (`b19466f`) nach grüner CI. Ehrlich notiert: archivierte unreferenzierte Produkte sind löschbar (Referenz ist die Schutzregel); keine Sperre gegen gleichzeitige Dokumentanlage (schließt der getestete FK); E2E nicht nötig (additive Aktion).

- [x] **EDITOR-MOBILE-01 — mobiles Akkordion für die Preisfelder** _(Nutzerwunsch 21.11.2026; implementiert via PR #51 (`2a5719f`), **visuelle Abnahme 02.12.2026 nachgeholt**)_: Unterhalb 44rem fasst ein natives `<details>` je Position Menge, Einheit, Einzelpreis (inkl. Preisbasis), Steuer, Rabattart und Rabatt zusammen; Summary „Preis und Rabatt“ mit Wertvorschau, Start zu, `aria-invalid` erzwingt offen, kein Remount (Node-Identität getestet), breite Ansichten unverändert (nur Summary ausgeblendet). **Funktional abgenommen:** RED 2 Component-Fehler → component 1012/1012 (8 neu), E2E offer-draft 1/1 + template-product-price 15/15 (1 neu), volle Suite des Koordinators 51/51, typecheck/lint/format/docs grün; begründete E2E-Locatoren-Anpassungen; DESIGN.md ergänzt. Ehrliche Grenzen: viewportbasiertes Schwellwert (22rem-Editor im breiten Viewport faltet nicht – dort unverändertes Verhalten); Vorlageneditor nutzt die Speicher-Validierung für das erzwungene Offen. **Visuelle Abnahme offen:** Bildschirm während der Abnahme gesperrt (kein Umgehen); nach Entsperren Screenshots beider Themes ansehen und diesen Eintrag abschließen. **Visuelle Abnahme (02.12.2026, Quick Win 4):** Die `document-position-*`-Bilder der offer-draft-Suite (320/390/768/1440 und 22rem-Container, hell und dunkel, Stand `b3fda6f`) wurden tatsächlich angesehen. Unter 44rem erscheint die Summary „Preis und Rabatt“ mit der Wertvorschau „1 Tag · 100.00 € · 19.00 %“. Geöffnet zeigt sie Menge/Einheit nebeneinander und Einzelpreis, Steuer, Rabattart und Rabatt vollständig beschriftet, ohne Überlauf. Bei 1440 fehlt die Summary, und die Felder stehen in zwei Reihen. Grenzen: Das 320-Bild schneidet den Positionskopf unter dem klebenden App-Kopf ab (Bildausschnitt, kein UI-Mangel). Der Brutto/Netto-Schalter aus EDITOR-VISUAL-01 steht inzwischen dokumentweit oben, nicht mehr im Positionskopf (spätere bewusste Änderung, Hinweistext im Editor).

- [x] **EDITOR-PICKER-01 — Produkt-Mehrfachauswahl im Modal** _(Nutzerwunsch 21.11.2026, Bookitup-Vorbild; implementiert via PR #53 (`c637923`), **visuelle Abnahme 02.12.2026 nachgeholt**)_: „Produkt hinzufügen“ öffnet das gemeinsame Modal „Produkt auswählen“ mit Suchleiste (Name/Beschreibung), Mehrfachauswahl (Checkboxen, ≥ 44 px) und den beobachteten Aktionen: „Hinzufügen“ unten mittig (ein Schub für alle gewählten, in Katalogreihenfolge, deaktiviert bei leerer Auswahl), „Schließen“ X oben rechts; Escape/Backdrop schließen ohne Anlage und verwerfen die Auswahl, Fokus zurück zum Auslöser, danach Fokus auf die erste neue Beschreibung. Einzelweg im Dokumenteditor ersetzt; im Vorlageneditor bleibt das Positions-Select erhalten (kein konkurrierender Weg). **Funktional abgenommen:** RED 12 Component-Fehler → component 1018/1018, unit 338/338, E2E template 16/16 (neu: Modal bei 320/390/768/1440 ohne Overflow, axe) + offer-draft 1/1, volle Suite des Koordinators 52/52, typecheck/lint/format grün; DESIGN.md (BKP016.4) aktualisiert. Ehrliche Grenzen: Positions-Obergrenze als Guard implementiert aber ungetestet; kein inert im Hintergrund (wie vorhandene Dialoge); Reihenfolge = Katalogliste. **Visuelle Abnahme offen:** Bildschirm gesperrt (kein Umgehen); nach Entsperren Modalscreenshots ansehen, Bookitup-Abgleich dokumentieren, dann diesen Eintrag abschließen. **Visuelle Abnahme (02.12.2026, Quick Win 4):** Die E2E „template catalog dialog“ speichert jetzt `product-picker-{390,1440}-{light,dark}.png` des geöffneten Dialogs. Alle vier Bilder wurden angesehen: Titel „Produkt auswählen“ mit X oben rechts, Suchfeld, drei Zeilen mit Checkbox, Name sowie Preis/Basis/Steuer (auch der überlange Testpreis bricht nicht aus). „Hinzufügen“ steht unten mittig und ist bei leerer Auswahl sichtbar deaktiviert. Beide Themes sind lesbar, ohne Überlauf. Der Abgleich mit Bookitup folgt der dokumentierten Nutzerbeobachtung (Suchleiste, Mehrfachauswahl, „Hinzufügen“ unten mittig, X oben rechts). Er ist strukturell deckungsgleich; Pixelgleichheit wird nicht behauptet, und es gibt keine REA-Evidence.

- [x] **EDITOR-LAYOUT-01 — ruhiges responsives Dokumenteditor-Formular** _(VORRANG, Nutzauftrag 20.11.2026; **abgeschlossen 21.11.2026**, `feat: group the document editor into a responsive form` + `fix: keep position descriptions fully visible`)_: Der Dokumenteditor ist zu eng (nebeneinander gequetschte Felder, abgeschnittene Beschriftungen). Formular in sinnvolle Gruppen gliedern (Kopfdaten, Positionen, Gesamtrabatt, Summen/Hinweise); Labels und Werte vollständig sichtbar; bei Platzmangel umbrechen bzw. untereinander anordnen statt quetschen. Für den Positions- und Gesamtrabatt jeweils EIN Zahlenfeld mit kompaktem Prozent-/Euro-Umschalter statt zwei Zahlenfeldern; vorhandene Werte und exakte Berechnung müssen erhalten bleiben (Wechsel darf keine Werte verfälschen). Abnahme: Maus, Tastatur und Touch; 320/390/768/1440 px; beide Themes; **echte Chromium-Screenshots mit synthetischen Daten, die mit einem Bild-/Vision-Tool tatsächlich angesehen werden – DOM- und axe-Prüfungen allein sind keine visuelle Abnahme**; Vergleich mit den vorhandenen Bookitup-Screenshots/PDFs (nur privat, nichts davon ins Repo), Abweichungen dokumentieren. Keine echten Dokumente ändern; bestehende Verträge, Speicher-/Konfliktlogik und Goldwächter erhalten. **Stand:** funktional abgenommen (RED 5 Component-Fehler → component 967/967, unit 334/334, E2E 15/15 bei 320/390/768/1440 × light/dark, typecheck/lint/format grün; neues DiscountField speichert beide Werte unverfälscht; DESIGN.md angeglichen; einmaliger nicht reproduzierbarer Component-Fehlschlag in einem Vorlauf, danach 4× grün – ehrlich notiert). **Visuelle Abnahme (21.11.2026, nach Freigabe der Bildschirmaufnahme) bestanden:** echte Chromium-Screenshots (320/390/768/1440, 22rem-Container, beide Themes, Gesamtrabatt-Block) mit dem Vision-Werkzeug tatsächlich angesehen – vollständige Labels, ein Rabattfeld mit Prozent-/Euro-Umschalter, umbruchende Gruppen; ein Befund „Beschreibungswert bei 320 px abgeschnitten“ wurde behoben (zweizeiliges Feld) und nachgeprüft. Bookitup-Abgleich siehe Beobachtung B37 in docs/bookitup-parity/observations.md (strukturell deckungsgleich, drei dokumentierte Abweichungen; direkte Gegenansicht B15/B25 nach Rechnerentsperrung als Rest notiert).

- [x] **DOC-PRODUCT-01.3 — Brutto/Netto-Preisgrundlage pro Position** _(abgeschlossen 20.11.2026, `feat: support gross and net position prices` + `feat: choose the price basis per document position`)_: Jede Dokumentposition trägt eine ausdrückliche Preisgrundlage Brutto oder Netto (additive Migration 0061; vorhandene Zeilen bleiben bedeutungsgleich Brutto). Exakte Minor-Unit-Arithmetik: Netto-Basis rechnet Rabatt auf Netto und Steuer darauf (Brutto = Netto + Steuer), Brutto-Basis behält die heutige Formel (Rabatt auf Brutto, Steuer extrahiert). Produktübernahme übernimmt die Produkt-Preisgrundlage ohne Umrechnung (Umrechnungshelfer samt Fehlerpfad entfernt); Vorlagen- und Folgebelege tragen die Grundlage mit; Produktstamm und finale Dokumente/PDFs bleiben unverändert (Goldwächter unangetastet). Menge multipliziert korrekt; optionale Positionen bleiben sichtbar markiert und aus Netto/Steuer/Brutto ausgeschlossen. Abnahme: Unit-/Integrationstests beide Grundlagen inkl. 0/19 % Steuer, Rundungsgrenzen und Rabattwechselwirkung; Editor mit wählbarer Grundlage (Select „Preisbasis“) und korrekten Summen (Desktop/Mobil, Hell/Dunkel); Speichern/Neuladen/Folgebelege; Mandanten-/Versionsschutz; bestehende finale PDFs unverändert. **Abgenommen (20.11.2026):** RED beobachtet (Kern: Unit 8 + Integration 14 rot gegen Altstand per git stash; UI: Component 5+5 rot; E2E: 3 rot), danach grün: unit 305/305, component 955/955, documents-Integration 166/166, layouts/dates/templates 44/44, Coverage-Lauf 1792/1792 (global 96,51 % Zeilen, geändert 19/19 Zeilen, 28/28 Zweige), E2E template-product-price + offer-draft 15/15 in echtem Chromium/PostgreSQL inkl. Theme-/Breiten-/Axe-Matrix, auth.spec.ts 3/3. PR #27 (Kern) und #28 (UI) nach grüner CI (Quality+Browser; ein Runner-`ERR_NETWORK_CHANGED`-Flake via gezieltem Re-Run verifiziert) nach main gemergt (`151ef23`, `b90e8cf`); Main-CI zu `151ef23` inkl. Images grün. Live-Auslieferung von hier nicht verifizierbar (Host unerreichbar). Ehrlich notiert: Request-Hash der Vorlagen-Idempotenz enthält künftig priceBasis (alte In-Flight-Wiederholungen über den Deployzeitpunkt hinweg würden als abweichender Auftrag behandelt); Maximalpreis-Nettoposition wird unverändert übernommen und erst bei der Speicherarithmetik abgelehnt (bewusst); Preisbasis-Select ist nicht Teil der 6-Feld-Geometriemessung (Axe/Overflow decken es ab).

- [x] **DOC-PRODUCT-01.4 — Positionsrabatt in Euro oder Prozent** _(abgeschlossen 20.11.2026, `feat: discount a position by a fixed amount or a rate` + `feat: choose percent or euro for a position discount`)_: Je Position Festbetrag (Minor Units) oder Prozent wählbar; exakte Berechnung (Festbetrag zieht exakt von der Positionsgrundlage Menge × Einzelpreis in der gespeicherten Preisbasis ab und ersetzt den Prozentsatz, Prozent wie heute), Betrag über der Zeilensumme wird abgelehnt (kein Clamping), revisionssichere Speicherung (Migration 0062, NULL = Prozentmodus) und Übertragung in Folgebelege/Vorlagen. Druck „Rabatt <Betrag> €“ statt Prozentzeile; Dokumente ohne Betragsrabatt bytegleich. Zusätzlich geschlossen: die DOC-PRODUCT-01.3-Lücke des Vorlagen-Preview-Endpunkts (lehnte priceBasis ab) samt Regressionstest. **Abgenommen (20.11.2026):** RED beobachtet (Kern Unit 10 + Integration 5 rot per git stash; UI Component 8 rot; E2E 3 rot gegen zurückgenommene App-Dateien), danach grün: unit 319/319, component 960/960 (+5), documents 170/170 + layouts 13/13 (inkl. Preview-Regression 400→200), dates/templates/payments 49/49, Changed-Code 24/26 Zeilen / 19/20 Zweige, E2E offer-draft + template-product-price + auth 18/18 in echtem Chromium/PostgreSQL (Save-Payload null vs. 450, DB-Spalte, PDF „Rabatt 10 %“/„Rabatt 4,50 €“, Theme-/Breiten-/Axe-Matrix). PR #30 (`d660a16`) und #31 (`435fe93`) nach grüner CI (Quality+Browser, beide Läufe) nach main gemergt. Ehrlich notiert: Euro-Betrag 0,00 € wird gespeichert/gedruckt (0 ≠ null; „kein Rabatt“ = Prozentmodus – bewusst keine zweite Client-Semantik); Vorlagenpanel-PUT hat bislang discountAmountMinor verworfen (Datenverlust, in #31 behoben); Request-Hash der Vorlagen-Idempotenz enthält discountAmountMinor (Deploy-Fenster-Nebenwirkung wie bei 01.3); deaktiviertes Zweitfeld ist nicht focusierbar (E2E-Tastaturwalk filtert auf aktivierte Controls).

- [x] **DOC-PRODUCT-01.5 — kommentierter Gesamtrabatt** _(technisch implementiert über PR #33 `68376ee` (Kern) und PR #34 (UI); STEUER-BLOCKER am 25.11.2026 durch QW7 aufgelöst: anteilige Entgeltminderung je Steuersatz nach Betreiberentscheidung; Steuerberater-Bestätigung 23.12.2026, Sperre aufgehoben)_: Unter den Positionen ein Gesamtrabatt in Prozent oder Euro mit freier Anmerkung; wirkt mit exakter Minor-Unit-Arithmetik auf die Dokumentsumme, Steuerausweis dokumentiert (keine erfundene Steuerlogik); in Vorschau/PDF sichtbar, in Folgebelege übertragen, revisionssicher gespeichert. Abnahme: Berechnungs- und Rundungstests, Anmerkung leer/lang/escaped, Kombination mit Positions-Rabatten und optionalen Positionen, Mobilansicht, Mandanten-/Versionsschutz. **Technisch abgenommen:** RED beobachtet (Integration 15/16 rot, UI Component 8 rot, E2E rot), grün: document-total-discount 16/16, Integration gesamt 550/550, unit 334/334, component 965/965, Coverage 1844/1844, Changed 69/70 Zeilen/107/114 Zweige, E2E offer-draft grün (Zahlbetrags-/Forderungsregel via eine SQL-Formel inkl. c3.2-Verrechnung und Überzahlungsguard belegt). **STEUER-BLOCKER (Prüfung 20.11.2026 gegen amtliche Texte):** Die gewählte Semantik „Gesamtrabatt mindert nur den Zahlbetrag, Netto-/Steuergruppen bleiben unverändert“ ist für einen echten Preisnachlass zweifelhaft: § 14 Abs. 4 Satz 1 Nr. 7/8 UStG verlangt das nach Steuersätzen aufgeschlüsselte Entgelt (§ 10) samt vereinbarter Entgeltminderung und den auf das Entgelt entfallenden Steuerbetrag; § 17 Abs. 1 UStG ordnet bei geänderter Bemessungsgrundlage eine Steuerberichtigung an. Die Zurechnung eines dokumentweiten Rabatts auf gemischte Steuersätze ist gesetzlich nicht eindeutig gelöst; eine BMF-Klärung/Beratung ist einzuholen. **Bis zur Klärung: keine echten Rechnungen mit Gesamtrabatt erstellen oder versenden, keine Produktionsreife behaupten; die Funktion bleibt technisch/geprüft, aber nicht freigegeben.** Ergebnis der Beratung in diesem Eintrag nachtragen; ggf. Semantik auf steuerkonforme Verteilung umstellen oder die Funktion bis dahin nicht anbieten. **Bestätigung und Freigabe (23.12.2026):** Die Steuerberatung hat die umgesetzte QW7-Semantik bestätigt — anteilige Entgeltminderung je Steuersatz nach Bruttoanteil inklusive der Netto-Variante (DOC-DISCOUNT-NET-01) und den PDF-Ausweis „Netto nach Rabatt" und „Umsatzsteuer x % nach Rabatt" je Satz (Betreiber-Auskunft 23.12.2026). Die Sperre „keine echten Rechnungen mit Gesamtrabatt erstellen oder versenden" ist aufgehoben; die Funktion ist freigegeben und für echte Belege mit Gesamtrabatt nutzbar.

- [x] **DOC-PRODUCT-01.6 — Position als Produkt speichern** _(abgeschlossen 21.11.2026, `feat: save a document position as a product`)_: Positions-Aktionszeile (wie beobachtet) mit „Als Produkt speichern“ legt aus der Position einen Produktstammsatz an (Name, Einheit, Preis/Grundlage, Steuer; Beschreibung aus dem Infotext; Menge/Rabatt bewusst keine Stammmdaten). Sicherer Umgang mit Mehrfachklick und unklarer Netzwerkantwort: genau eine Anlage je Geste (In-flight-Sperre), kein blindes Wiederholen, nur lesender Bestandsabgleich („Bestand prüfen“) vor erneuter Anlage, nach Fund gesperrt; bestehender Produkt-POST inkl. CSRF/Validierung, keine neue API/Migration. **Abgenommen (21.11.2026):** RED beobachtet (fehlende Aktion), danach grün: component 988/988 (18+2+1 neu; neue Komponente 99,02 % Zeilen), unit 334/334, E2E offer-draft + template-product-price 15/15 (echter Produktstamm, Doppelklick = genau ein POST, unklarer Ausgang → Bestandsprüfung → Wiederanlage, Produktliste korrekt), typecheck/lint/format grün, DESIGN.md ergänzt. Ehrlich notiert: keine DB-Unique-Garantie gegen Doppelanlage über Gesten hinweg (bewusst ohne Migration); Maximalpreis lehnt der Server ab; Vorlagen-E2E nutzt API-Stubs (Komponententest deckt ab); ein Parallel-Lauf-Flake, seriell grün.

- [x] **DOC-EVENTINFO-01 — Eventbezeichnung, Ort und Datum im Dokument** _(abgeschlossen 21.11.2026, `feat: print the event on a document`)_: Dokumente enthalten bekannte Eventbezeichnung, Ort und Datum passend zur beobachteten Bookitup-Vorlage (Zeile „für das Event … am … in …“ unter der Überschrift; beobachtet ist nur die Datumsform „für das Event am TT.MM.JJJJ“, Name/Ort sind begründete GOAL-Auslegung); fehlende Angaben bleiben ausgelassen statt erfunden, ohne jeden Eventwert entfällt die Zeile bytegleich. Bestehende Platzhalter und Drucklayout erhalten; gespeicherte Snapshots/Final-PDFs unverändert. **Abgenommen (21.11.2026):** RED beobachtet (3 Unit-Fehler), danach grün: unit 338/338, integration 552/552, typecheck/lint/format grün; PR #41 (`658d58c`) nach grüner CI gemergt. Goldwächter: documents.test.ts:298–308 unberührt; drei Hash-Pins in document-dates.test.ts notwendig/aussagenerhalten angepasst (Eventzeile bei Eventverknüpfung), Beleg: unterdrückte Einfügung reproduziert exakt die alten Hashes.

- [x] **DOC-CREATE-02-Rest — Schlussrechnung und Korrektur im Dialog** _(abgeschlossen 21.11.2026, `feat: offer final invoices and corrections in the document dialog`)_: Für Schlussrechnung und Korrektur sind zulässige Quellbelege und Versionen im Event-Dokumentdialog auswählbar (Schlussrechnung nur aus finaler Bestätigung ohne vorhandene Rechnung; Korrektur aus finalisierten Belegen inkl. Anzahlungsrechnung, Richtung Gutschrift/Lastschrift); bestehende Status-, Mandanten-, CSRF-, Nummern- und Unveränderlichkeitsschutzregeln erhalten, unklare Antwort sperrt bis Listenabgleich, keine erfundene Dubletten-Heuristik. Die früheren Inline-Wege sind im einheitlichen Dialog aufgegangen (5 Alt-Tests aussagenerhalten auf Dialogbedienung umgestellt). **Abgenommen (21.11.2026):** RED beobachtet (14 Component-Fehler), danach grün: component 993/993, unit 338/338, E2E volle Suite 50/50 (drei auth-Flüsse auf Dialog umgestellt), typecheck/lint/format grün; PR #45 (`f5ebf49`) nach grüner CI; DESIGN.md (Dialogvertrag) ergänzt.

- [x] **DOC-DEPOSIT-FIX-01 — Schlussrechnungs-/Anzahlungs-Grenzfall** _(abgeschlossen 21.11.2026, `fix: never settle a final invoice above its own payable`)_: Eine Schlussrechnung ohne optionale Positionen konnte nach Auftragskorrektur trotz zu hoher Anzahlungen einen negativen Zahlbetrag ergeben. **Gemessener Mechanismus:** Der Guard `deposits_exceed_order` prüfte „Abzug > eigener Zahlbetrag der Rechnung“ nur im Zweig mit optionalen Positionen; Lastschriften auf die Bestätigung erhöhten den Auftragsanspruch und kaschierten die Überverrechnung (Reproduktion: 1.690,00 €-Auftrag, Anzahlungen 1.800,00 €, Lastschrift +310,00 € → „Zu zahlender Betrag −110,00 €“; zweiter Weg ohne Korrektur: handgekürzter Entwurf). **Korrektur (rückwärtsverträglich, ohne Migration):** der Zahlbetrag der Rechnung ist eine unbedingte zweite Obergrenze des Verrechnungsbetrags; zu hohe Anzahlungen werden weiterhin mit 409 abgelehnt, kein Clamping/keine Umbuchung; bereits finalisierte Belege unverändert. Fachliche Folge bewusst: eine Lastschrift allein legitimiert keine Überverrechnung mehr (Rechnung des korrigierten Betrags oder Gutschrift auf die Anzahlung). **Abgenommen (21.11.2026):** RED beobachtet (2 Reproduktionstests), danach grün: documents+payments 194/194, geldbezogene Integration 264/264, Integration gesamt 556/556, unit 338/338, typecheck/lint/format grün; PR #43 nach grüner CI. Bewusst geänderte Alt-Erwartung („Lastschrift heilt 1-Cent-Überverrechnung“, kodierte den Fehler; alte `toContain`-Assertion deckte das Minus nicht ab) – im PR zur Abnahme gestellt und angenommen; Grenztests exakt/1 Cent, Kombinationsfälle und bestehende Korrekturpfade durch Regressionen geschützt. docs/documents.md korrigiert. Ehrliche Grenze: die Vorschau eines nicht finalisierten Entwurfs kann negativ zeigen (nicht mehr finalisierbar); ausgestellte Belege sind garantiert nie negativ.

- [x] **MAIL-021-A — Dauerhafter Mailkern (Datenmodell und Outbox)** _(abgeschlossen 21.11.2026, `feat: add the durable mail core and outbox`)_ _(GOAL-Priorität 3, erster E-Mail-Slice; Bestandscheck 21.11.2026: keinerlei Mail-Infrastruktur vorhanden – nur generische Worker-/Job-Muster sind wiederverwendbar)_: tenant-/accountgebundene Nachrichten-/Thread-/Outbox-Daten (BKP021.a/c), Migration(en) additiv, Repository-Verträge, sichere Providerkonfiguration nach vorhandenem Telegram-Muster (KEIN Passwort in API-GET/Logs/UI-Fehlern, Secrets außerhalb Git), Worker-Grundlage mit idempotenten Jobs und Audit. **Ausschließlich synthetische Tests/Mocks; kein echter Versand, keine echten Zugangsdaten, keine echten Nachrichten.** **Abgenommen (21.11.2026):** Migration 0067 (mail_accounts/mail_messages/mail_outbox; Audit mail.* additiv), idempotente Outbox (gleicher Key = derselbe Auftrag auch parallel, partieller Unique „höchstens ein offener Auftrag je Nachricht“, Forward-only-Zustände, uncertain terminal), Worker-Claim mit Lease (FOR UPDATE SKIP LOCKED, Doppelclaim/Neustart getestet), Secrets im vorhandenen AES-GCM-Telegram-Muster (fail-closed), ohne Adapter ehrlich failed/provider_missing (nie „gesendet“). RED beobachtet → unit 345/345 (mail 4/4), mail-Integration 10/10, identity+telegram 6/6, typecheck/lint/format grün, mail.ts 96,1 %/84,1 %; PR #60 (`0bb4424`) nach grüner CI. Ehrliche Grenzen: kein schema-Spiegel (reviewed SQL wie document_payments), keine SMTP-/IMAP-/UI-/Anhangs-/Sanitizing-Teile (Folgeslices); periodische provider_missing-Warnung ohne Adapter; Konto-Anlage bisher nur per Repository.
- [x] **MAIL-021-B — SMTP-Outbox-Versand** _(abgeschlossen 21.11.2026, `feat: send outbox mail through smtp`)_: MailSender-Adapter (sent/uncertain/definitiv fehlgeschlagen mit geschlossenem redigiertem Kodesatz, Migration 0068 erweitert die Vokabulare additiv), Worker-Versuch genau einmal an `sending` gebunden, Retry-Route nur aus `uncertain` (sonst 409), nodemailer 10.6.1 begründet + smtp-server nur devDependency für echten Mock-SMTP-Abnahme. **Abgenommen (21.11.2026):** RED beobachtet → unit 354/354, Integration mail+mail-smtp+identity 27/27, volle Integration 592/592, typecheck/lint/format/build grün; PR #62 (`f5cc42c`) nach grüner CI. Fälle inkl. Abbruch vor/nach DATA, Zertifikatsablehnung ohne Bypass, Doppelclaim (5 Pässe = 1 Sendung), Lease-Neustart, Redaktion. Ehrliche Offenheiten: Konto-Anlage/Key-Datei im Betrieb; TLS-Test am abgelaufenen Mock-Zertifikat (bewusst laut fehlend). **Härtung siehe MAIL-021-B2.**
- [x] **MAIL-021-B2 — TLS-Pflicht bei Anmeldung (Härtung)** _(abgeschlossen 21.11.2026, `fix: require tls whenever mail credentials are configured`)_: `requireTLS` bei konfigurierten Zugangsdaten erzwingen (Passwort nie im Klartext auf der Leine; ohne Zugangsdaten bleibt ein lokales Relay ohne TLS möglich). Voraussetzung: echtes TLS-Fixture in den Tests (selbstsigniertes Testzertifikat + CA-Weg, Zertifikatsprüfung NICHT abschwächen) – die authentifizierten Erfolgstests müssen über echtes TLS laufen; ein Test belegt: Server ohne STARTTLS + Zugangsdaten → kein Versand, kein AUTH auf der Leine. Danach die übrigen Klartext-Mock-Tests ohne Zugangsdaten lassen oder TLS-fähig machen. **Abgenommen (21.11.2026):** requireTLS bei Zugangsdaten (Port 465 bleibt secure); neuer geschlossener Code `provider_tls_required` (Migration 0069 additiv) mit eigener Betriebsbotschaft; echtes TLS-Fixture (openssl-Wegwerfzertifikat pro Lauf, Test-CA ausschließlich testseitig injiziert, Zertifikatsprüfung nirgends abgeschwächt). Leak-Beweis: vor der Regel nahm der Klartext-Mock Passwort+Nachricht an (authAttempts 1), nachher 0/0 und provider_tls_required. Danach grün: unit 356/356, mail-smtp 10/10 (authentifizierte Fälle über echtes STARTTLS), mail+identity 28/28, typecheck/lint/format/build grün; PR #64 (`e8d0e1f`) nach grüner CI. Ehrliche Grenzen: openssl-CLI im Testlauf vorausgesetzt (fehlt sie, sichtbarer Fehlschlag); nodemailer als Root-devDependency (gleiche Version, gleicher Modulgraph); provider_tls_required läuft mit Backoff weiter bis zur Behebung.
- [x] **MAIL-NOTIFY-01 — Website-Anfragebenachrichtigung per E-Mail** _(abgeschlossen 21.11.2026, `feat: notify about website inquiries by email`)_: neue Website-Anfragen zusätzlich zu Telegram per E-Mail an eine konfigurierte Zieladresse benachrichtigen (auf MAIL-021-B; bestehende Telegram-Zustellung unverändert; synthetische Tests). **Abgenommen (21.11.2026):** Einstellungen (Migration 0070, Zieladressen + Ein/Aus, keine Zugangsdaten), genau ein Mail-Auftrag je neuem dauerhaft angenommenem Eingang (Idempotenzschlüssel + Unique, Replays bleiben 1/1/1), Absender = erstes aktives Mailkonto (ohne Konto ehrlich kein Auftrag), Inhalt = Telegram-Textmaß + Anfrage-ID; Telegram unverändert und unabhängig (Doppel-Sendung ausgeschlossen, getestet). RED beobachtet → unit 360/360, component 1027/1027, gezielte Integration 153/12 Dateien, typecheck/lint/format/build grün; PR #66 (`8e8c086`) nach grüner CI. Ehrliche Grenzen: stillschweigend kein Auftrag ohne aktives Konto (Panel benannt); Navigationslabel „Telegram“ mit E-Mail-Abschnitt darunter; kein DELETE-Endpunkt; kein voller Coverage-Lauf.
- [x] **MAIL-DOC-01 — Dokumente als Anhang senden** _(abgeschlossen 21.11.2026, `feat: send a finalized document as a mail attachment`, PR #68 `0ad9324` gemergt 08:28; **Plan-/Handoff-Status war bis 21.11.2026 Abend veraltet und ist anhand von Code und Tests korrigiert**)_: Dokumente bewusst ausgewählt als Anhang an Kunden/Buchhaltung senden (auf MAIL-021-B; Anhänge nur geprüft/autorisiert; bestehende Datei- und Dokumentverträge erhalten; kein echter Versand ohne Nutzeranweisung). **Tatsächlicher Stand (Code geprüft 21.11.2026):** `scheduleDocumentSend` in `mail.ts` (idempotente Geste `document-send:<doc>:<requestId>`, nur finale nummerierte Belege, Anhang = Referenz auf den eingefrorenen PDF-Artefakt per `mail_attachments`, Bytes nie in der DB), Route `POST /api/v1/mail/document-send`, Zeilenaktion „Per E-Mail senden“ in `EventDocuments.tsx`, Worker-Versand mit Anhang aus dem Content-Addressed-Store (`prepareMailAttempt` liest pro Versuch neu; unlesbarer Anhang = definitiv nicht gesendet), Migration 0071 (mail_attachments + Audit `mail.document_send_scheduled` + Fehlercode `attachment_unavailable`). Vertrag „keine Mailfläche neben der dokumentierten Senden-Aktion“ in `event-record-contexts.test.tsx` präzisiert (CI-MAILFLAKE-01). Tests: mail.test.ts/mail-smtp.test.ts/identity.test.ts erweitert; Main-CI zu `eecd278` und `1482043` grün. Ehrliche Grenzen: Kontoanlage/Key-Datei im Betrieb weiterhin offen (siehe MAIL-ACCOUNT-01), kein echter Versand ohne Nutzeranweisung.
- [x] **MAIL-ACCOUNT-01 — Einstellungen für das Versandkonto (GOAL A)** _(GOAL 21.11.2026 Abendsitzung; Bestandscheck 21.11.2026: Mailkern/Outbox/SMTP-Adapter/Dokumentanhang/Anfragebenachrichtigung vorhanden, aber **keine** Konten-HTTP-Routen und **keine** SMTP-Kontoeinstellungen im Frontend – `listAccounts`/`saveAccount` nur repository-intern, `saveAccount` nur INSERT, kein Absendername/-adresse, keine Transportverschlüsselungswahl)_: Nutzer kann in den Einstellungen Absendername, Absenderadresse, SMTP-Host, SMTP-Port, Transportverschlüsselung (STARTTLS/SSL-TLS/Ohne), Benutzername und Passwort einrichten, das Konto aktivieren/deaktivieren und sicher ändern. **Umsetzung:** additive Migration (Absendername/-adresse, `smtp_security` auf `mail_accounts`; Audit-Vokabular erweitert), Repository-Update-Pfad (leeres/fehlendes Passwort überschreibt ein vorhandenes Secret **nie**, nur ein nichtleeres ersetzt es; `hasSecret`-Flag statt Secret-Rückgabe), neue Routen `GET/POST/PUT /api/v1/mail/accounts[/:id]` mit bestehendem Admin-/Mandanten-/CSRF-Schutz und geschlossenen neutralen Fehlercodes, Key wie beim Telegram-Muster (`AK_TELEGRAM_ENCRYPTION_KEY_FILE`, ohne Key 503 `encryption_unavailable`, nie Klartext in DB/Logs/Audit), SMTP-Sender erweitert um explizite Transportverschlüsselung (STARTTLS erzwungen bei Zugangsdaten = MAIL-021-B2-Vertrag erhalten, Zertifikatsprüfung nie abschwächen, „Ohne“ nur ohne Benutzername) und Absenderidentität (Anzeige im From-Header, Umschlagadresse unverändert), Worker/Outbox-Verträge unverändert. UI: neuer Einstellungsbereich „E-Mail-Versand“ (Kontoliste + Anlage-/Bearbeitenformular, Statuszeile aktiv/inaktiv/Secret gesetzt, Passwortfeld leer = unverändert, Validierung/Fehler/Ladezustände zugänglich `role=status/alert`, Tastatur, 320–1440, axe). **Sicherheitsprüfungen:** kein Secret in Antworten/Logs/Audit/Testsnapshots, TLS- und SSRF-Grenzen der bestehenden Implementierung prüfen und in docs/mail-accounts.md dokumentieren (Betriebs-Secret/Schlüsselstatus verständlich, keine Secrets im Chat, keine Schlüsselrotation ohne Autorisierung). **Abnahmekriterien:** RED zuerst; Integration (Repository + Routen: Secret nie in der Antwort, leeres Passwort behält Secret, Anlage ohne Secret bei enabled → Fehler, Konflikt/409, Mandanten-/Rollen-/CSRF-Fälle, 503 ohne Key), Unit (Sender-Mapping), Component (Panel inkl. Fehler-/Ladezustände), betroffene E2E/axe; format/lint/typecheck/build; Changed-Code-Coverage ≥80 % Zeilen/Zweige; synthetische Daten, **kein echter Versand, keine echten Providerzugangsdaten** – falls kein echtes Providerkonto vorliegt: Oberfläche + synthetische Tests fertigstellen und fehlende Angaben melden. Docs: `docs/mail-accounts.md`, `.env.example`-Korrektur (Mailkommentar war veraltet), Plan/Übergabe. GitHub Flow: Branch `codex/mail-account-01` von main, ein Commit, PR erst bei allen grünen Checks mergen, danach Main-CI inkl. Images + Live/Updater prüfen, Branch löschen. **Abgenommen (21.11.2026):** RED sauber per `git stash` des Kerns beobachtet (7/7 neue Konten-Integrationstests fehlgeschlagen – fehlende Update-/Routen-/Neufeld-Verträge), danach grün: `mail-accounts.test.ts` 7/7 (Secret nie in Antwort/DB-Klartext, leeres/fehlendes Passwort behält Ciphertext unverändert, nichtleeres ersetzt, Enable ohne Secret → `secret_required`, `invalid_sender`/`invalid_security` inkl. Header-Name `<>"\` und „Ohne“+Benutzername, Mandantenisolation/`already_exists`/`not_found`, CSRF 403, 401, 503 ohne Key ohne Speicherung, 403 ohne Membership); Mail-Gesamtumfeld `mail`+`mail-smtp`+`identity`+`inquiry-email-notification` 45/45 (eine Adapter-Assertion aussagenerhalten um `security` erweitert, Migrations-Erwartung 0072); unit 16/16, davon 5 neue Sender-Mapping-/From-Header-Fälle als **klar abgegrenzte Delegation an DeepSeek V4.1 Flash** (`hermes -z -m deepseek-v4.1-flash --provider opencode-go`, Promptdatei wegen CLI-Quoting; Review durch MiMo: Verträge korrekt, nur Importzeile bestehender Tests erweitert, eigener Lauf 16/16); component 31/31 (4 neue Panel-Fälle + Navigation 14 Bereiche); fokussierter E2E `mail-account-settings.spec.ts` 1/1 in echtem Chromium (echter Login, Anlage mit Secret im POST, Bearbeiten ohne Passwort → PUT ohne `secret`-Schlüssel, keine API-Antwort enthält das Secret, axe 0 Verstöße im Panel, Geometrie 1280/320 ohne horizontalen Überlauf); **volle lokale E2E-Suite 53 Tests: 52 grün**, der eine Fehlschlag war der bewusst geänderte Zählvertrag `document-layout.spec.ts` (Einstellungsbereiche 13→14) – gezielte Wiederholung danach grün (voller Zweitlauf bewusst unterlassen, Nutzerhinweis 29.10.). Gates: format/lint/typecheck/docs/workspace/build grün (`check:quality` bis auf den **vorbestehend** roten Ops-Fall weiter unten durchgelaufen), globale Coverage 95,90 % Zeilen / 94,28 % Statements / 95,36 % Funktionen / 90,73 % Zweige, Changed-Code-Coverage gegen `origin/main` vor dem Push gemessen: 133/157 Zeilen (84,7 %) und 128/146 Zweige (87,7 %) – beide ≥80 %). **Visuelle Abnahme:** Impeccable-Detektor `[]` über MailAccountSettingsPanel/Navigation/AuthPanel; Dateibild-Vision (lokales Qwen-VL via llama.cpp, nichts verlässt das Gerät) über die echten Panel-Screenshots 1280/320: alle Feldbeschriftungen vollständig, kein Überlauf, keine Überlappung; Bilder unter `tests/test-results/mail-account-settings-*.png`. **Ehrlich notiert:** `tests/ops/test_run_backup.py::test_child_file_limit_preserves_the_disk_reserve` ist lokal rot und **auf unverändertem `origin/main` identisch rot** (umgebungsabhängig, Linux-CI grün) – nicht angetastet, kein Slice-Zusammenhang; kein echter Versand und keine echten Providerzugangsdaten (wie beauftragt); für echten Versand fehlen SMTP-Host/-Port, Benutzername/Passwort, erlaubte Absenderadresse, TLS-Art (docs/mail-accounts.md); Betriebs-Schlüsselstatus live geprüft (CT 114: `/run/secrets/telegram_key` in API und Worker vorhanden, Modus 400, 64 Zeichen – Inhalte nie angezeigt), damit sind Kontenänderungen live möglich; `requireMember` der Mail-Routen ist tatsächlich ein Administratorcheck; SSRF bewusst ohne Allow-Liste (lokales Relay), Grenze dokumentiert; der Speicherpfad für `smtpSecurity='starttls'` als Default bedeutet für hypothetische Altzeilen mit Port 465 STARTTLS statt SMTPS (real existieren keine Altzeilen, die UI sendet stets einen expliziten Wert).
- [x] **MAIL-EDITOR-01 — Formatierter Dokument-Mail-Editor mit Platzhaltern (GOAL B, aktiv nach MAIL-ACCOUNT-01)** _(GOAL 21.11.2026 Abendsitzung; aktiviert 21.11.2026 mit konkreten Kriterien)_: E-Mail zum Dokumentversand (Zeilenaktion „Per E-Mail senden“, MAIL-DOC-01) mit echter Formatierung (fett/kursiv/unterstrichen, Absätze, Listen, Links) und zugänglicher Einfügeauswahl für Platzhalter. **Verbindliche Platzhaltersyntax = die vorhandene des Projekts** (docs/documents.md): `{{contact}}`, `{{event}}`, `{{date}}`, `{{location}}`, `{{eventType}}`, `{{package}}`, `{{total}}`, `{{documentLink}}` – keine erfundenen Namen; unbekannte Platzhalter bleiben ungültiger Inhalt (`invalid_content`), fehlende Werte transparent statt ersetzt; Einfügewerkzeuge nach dem bestehenden BKP015.10-Muster (Klartextbeschreibung je Platzhalter + „Einfügen“ an der Cursorposition, Auswahl verändert allein nichts). **Editorbibliothek:** vor Coding eine dokumentierte Bewertung (offizielle Doku, Lizenz, Bundlegröße, Accessibility, Sanitizing-Zusammenspiel, Maintenance) der Kandidaten TipTap, Plate, Lexical, Quill 2 und des vorhandenen contentEditable-Baus (EventDetails-Notizen, `document.execCommand` ist veraltet); Ergebnis und Begründung in docs festhalten; nur „klein und wartbar“ gewinnt, sonst kleinster tragfähiger Weg mit Begründung. **Sicherheit:** Mail-HTML serverseitig strikt bereinigen (vorhandener `sanitize-html`-Pfad `sanitizeNotes` in `packages/core/src/events.ts` als Muster, Mail-Allowlist: p/br/strong/em/u/ul/ol/li/a mit eingeschränktem href – keine Bilder, kein Style, keine Skripte; XSS-Fälle als Tests), Textalternative (`bodyText`) serverseitig erzeugen, keine Header-Injection (Betreff bleibt `plainText`), Versand weiterhin ausschließlich Outbox/idempotent, **kein automatischer Kundenversand**. **Abnahmekriterien:** RED zuerst; Unit (Platzhalter-Auflösung inkl. fehlender Werte, Sanitize-Allowlist inkl. Angriffsfälle), Integration (gespeichertes Body-HTML ist stets bereinigt, Textalternative korrekt, bestehende MAIL-DOC-01-/Outbox-Verträge unverändert), Component (Toolbar/Formatierung/Platzhalterauswahl zugänglich, Tastatur, `role=status/alert`), fokussierter E2E (Formatieren + Platzhalter einfügen + Versandauftrag mit synthetischen Daten, axe 0, 320/1280 beide Themes, visuelle Abnahme), volle Gates + Changed-Code-Coverage ≥80 %; bestehende Vorlagen-/Platzhalterverträge unverändert. GitHub Flow wie MAIL-ACCOUNT-01. Danach MAIL-TPL-01.
      **Entscheidung 21.11.2026 (Editorbibliothek):** TipTap 3 mit schmaler Extension-Liste; Bewertung (TipTap/Plate/Lexical/Quill 2/contentEditable) mit selbst gemessenen Bundlegrößen, Lizenzen, Wartungs- und A11y-Befund in [docs/mail-editor.md](docs/mail-editor.md). Ergänzt wird genau ein neuer Platzhalter `{{contactFirstName}}` (Kontakt-Vorname) aus eigenem Feld `contacts.first_name` (Migration, nie aus dem vollen Namen geraten); fehlende Werte bleiben sichtbar, unbekannte sind `invalid_content`. Betreff bleibt der automatische Plain-Text-Dokumentbetreff (Betreff mit Platzhaltern erst mit MAIL-TPL-01).
      **Lieferstruktur:** auf dem Branch `codex/mail-editor-01` drei fokussierte Teilcommits dieses einen Slices (01a Kontakt-Vorname als rückwärtskompatible Vorbereitung, 01b Mail-Body-Sicherheit/Platzhalter/Vorschau serverseitig, 01c Editor-Oberfläche), ein PR, Merge erst nach allen grünen Checks; bewusste Abweichung vom Ein-Commit-Muster zugunsten kleiner vollständiger Änderungen (Nutzeranweisung 21.11.2026).
      **Abgenommen (21.11.2026, Nachtsitzung):** geliefert als die drei Teilcommits der Lieferstruktur. **01a** `feat: keep the contact first name as its own field`: Migration 0073 `contacts.first_name` (optional, keep-on-absent wie H034, immer in Antworten, DB-CHECK ≤200), „Vorname“ in Dialog/Inline-Bearbeitung/Kontaktakte (leere Werte ohne Zeile), strukturierte Übernahme des Formular-Vornamens bei neuen Website-Kontakten, altes Importschema bleibt gültig; RED beobachtet (3 neue Komponententests + 2 Integrationsprüfungen fehlgeschlagen), danach grün; Bewertung in docs/mail-editor.md, Vertrag in docs/contacts.md. **01b** `feat: resolve and sanitize document mail content`: `mail-content.ts` (Sanitize-Allowlist p/br/strong/em/u/ul/ol/li/a mit href-Schemata http/https/mailto, Textalternative mit Listenzählung/„Text (URL)“/NBSP→Leerzeichen, `{{…}}`-Assert gegen die neun Namen inkl. `{{contactFirstName}}` – jede andere `{{…}}`-Stelle ist `invalid_content`, `mailPlaceholderValues` ausschließlich aus strukturierten Feldern), `scheduleDocumentSend` mit `bodyHtml`/`bodyText` (exklusiv) und serverseitiger Auflösung/Bereinigung/Derivierung, Preview-Route `POST /api/v1/mail/document-send/preview` (identische Assembly, keine Persistenz, kein Audit); mail-content unit 21/21 (inkl. Angriffsfälle), Mail-Integration 25/25 mit echten DB-Rows. **01c** `feat: compose document mail in a formatted editor`: TipTap-3-`MailBodyEditor` (Toolbar Fett/Kursiv/Unterstrichen/Aufzählung/Nummerierung/Link mit `aria-pressed`, Linkzeile mit Ziel und Escape, BKP015.10-Platzhalterpicker „Einfügen“ am Cursor mit Fokusverbleib im Text), Vorschau mit Betreff, aufgelöstem Ergebnis, fehlenden Namen und Textalternativ-Fallback; EventDocuments sendet `bodyHtml`; Fokusfalle von TipTap v3 (`setOptions` bei Options-Churn) über stabile `deps` gelöst und kommentiert; jsdom-Shim `tests/component-setup.ts` für ProseMirror-Geometrie. **Gates:** unit 386, component 1046 (140 in event-documents, davon 7 Mail-Editor-Fälle), Integration inkl. Mail-Familie 25/25, volle Suite 2049/2049 grün (Statements 94,25 %, Zweige 90,57 %, Funktionen 95,44 %, Zeilen 95,89 %), Changed-Code-Coverage 01c: 80/80 Zeilen (100 %), 55/64 Zweige (85,9 %) – beide ≥80 %, die9 unbelegten Zweige sind defensive Null-Editor-Fälle; E2E `mail-editor.spec.ts` 1/1 in echtem Chromium (echtes Tippen, Fett-Auswahl, `{{contactFirstName}}`+`{{package}}` aus der Auswahl, echte Vorschau „Erika“ und sichtbares fehlendes `{{package}}`, axe 0, 320/1280 beide Themes ohne Body-Überlauf, DB-Rows body_html/body_text wie erwartet, outbox `pending`); Impeccable-Detektor über MailBodyEditor/EventDocuments `[]`, styles.css nur bestehende file-weite Hinweise (eigener Block ohne Befund); lokale Qwen-VL-Bildprüfung (llama.cpp, nichts verlässt das Gerät) aller vier Dialog-Screenshots: Beschriftungen, kein Überlauf, Toolbar, Picker und Vorschau bestätigt, ein Hinweis auf lange Eingabewerte, die im nativen Feld abgeschnitten werden. **Ehrliche Grenzen:** `firstName` fehlt weiterhin im `contacts.csv`-Export (Datenschnitt offen); Betreff nicht editierbar (kommt mit MAIL-TPL-01); `{{documentLink}}` bleibt ohne konfiguriertes Admin-Origin sichtbar ohne Wert; die PR-Gesamtzahlen (Bereich `a44bd88`→`4e93a5d`) sind 239/252 geänderte Zeilen (94,8 %) und 183/226 Zweige (81,0 %) – beide ≥80 %.
- [x] **MAIL-TPL-01 — E-Mail-Vorlagen mit Standardanhängen (GOAL C, danach, ggf. mehrere kleine Slices)**: Vorlagen in den Einstellungen anlegen/bearbeiten/wählen/archivieren; Betreff + formatierter Inhalt mit denselben Platzhaltern; Vorschau mit synthetischen Daten; Standard-Dateianhänge aus sicher vorhandenen Dateien wählbar (wie Bookitup aus beobachteter Nutzung – nur belegte Parität behaupten), beim Versand pro Mail sichtbar/änderbar; Mandanten-/Berechtigungsprüfung, stabile Referenz/Version; keine Kunden-/Mailinhalte ins Repo; fehlende/entfernte Dateien vor Versand transparent. Plan + Abnahmekriterien vor Slice-Start unten konkretisieren.
      **Konkretisierung 21.11.2026 (vor Slice-Start), Lieferung als drei nummerierte Teilslices auf eigenen `codex/`-Branches:**
      **MAIL-TPL-01a — Vorlagendaten und Routen:** additive Migration `mail_templates` (tenant_id, id, name ≤120, subject ≤998 als `plainText` mit Platzhaltern, `body_html` serverseitig bereinigt wie MAIL-EDITOR-01, state active/inactive/archived, version, Zeitstempel); Repository + Routen `GET/POST/PUT /api/v1/mail-templates[/:id]` mit bestehendem Admin-/Mandanten-/CSRF-Schutz, `{{…}}`-Assert gegen dieselben neun Namen, Betreffauflösung ohne Steuerzeichen (keine Header-Injection), Archivieren als sichtbarer Zustandswechsel (keine Löschung), 409 bei Version/Archivkonflikten; Vorschau-Route mit rein synthetischen Beispielwerten (analog Dokumentlayout-Vorschau, `example.invalid`, „VORSCHAU“) – eine fiktive Vorschau ohne Kontakt/Datum erfindet nichts. **Tests:** Unit (Vorlagen-Render inkl. fehlender Werte), Integration (Routen, Archiv, Version, Mandantenisolation, CSRF), RED zuerst. Commit `feat: keep reusable mail templates`. **01a abgenommen (21.11.2026, Nacht):** Migration 0074 (`mail_templates` + Audit `mail.template_saved`), `packages/core/src/mail-templates.ts` mit `mailTemplateFields` (Validierung/Sanitizing/`{{…}}`-Assert), `previewMailTemplate` (feste Beispielwerte, in [docs/mail-templates.md](docs/mail-templates.md) tabelliert) und Routen `GET/POST/PUT /api/v1/mail-templates[/:id]` + `POST /api/v1/mail-templates/preview` (Admin/Mandant/CSRF, 404 not_found / 409 conflict / 400 invalid_*; Schemafehler generisch); `resolveMailSubject` in `mail-content.ts` bringt Werte auf eine Zeile (keine Header-Injection). Unit mail-templates 5/5 und mail-content 22/22, Integration mail-templates 4/4 + identity (Migrationspin 0074), typecheck/lint/format/workspace/docs grün.
      **MAIL-TPL-01b — Vorlagen in den Einstellungen pflegen:** eigener Einstellungsbereich „E-Mail-Vorlagen“ (Liste Name/Zustand, Anlegen/Bearbeiten/Archivieren; bewusst kein Duplizieren im Plan-Entry), Editor mit `MailBodyEditor` + Betrefffeld + Platzhalterpicker + Vorschau mit synthetischen Daten; Zählvertrag der Einstellungsbereiche (`document-layout.spec.ts` 14→15) bewusst anpassen. **Tests:** Component (Formular/Archiv/Lade-/Fehlerzustände), E2E-Ausschnitt, axe. Commit `feat: manage mail templates in the settings`. **01b abgenommen (21.11.2026, Nacht):** Einstellungsbereich „E-Mail-Vorlagen“ (`#settings-mail-templates`; Zählvertrag der Einstellungsbereiche 14→15 bewusst angepasst), `MailTemplatesPanel` mit Liste/Zustandslabel, Anlegen/Bearbeiten/Archivieren über die Zustandsauswahl, `MailBodyEditor` + Platzhalterpicker + Beispielvorschau mit benannten fehlenden Werten; „Abbrechen“ kehrt ohne Schreibvorgang zur Liste zurück (eigener Regressionstest – genau diesen Fehler fand der E2E-Lauf vorab). `MailBodyEditor` übernimmt spät eintreffende externe Inhalte einmalig, ohne Tippen zu überschreiben (Detailabruf der Vorlage). Component mail-templates-panel 12/12, volle Component-Suite 1058/1058, unit 391/391, E2E `mail-templates-settings.spec.ts` 1/1 in echtem Chromium (Listen-/Editorflow mit Detailabruf, Platzhalter aus der Auswahl, Speichern, Beispielvorschau, axe 0, 1280/320 ohne Überlauf); format/lint/typecheck/build grün; Changed-Code-Coverage 127/129 Zeilen (98,4 %) und 61/68 Zweige (89,7 %).
      **MAIL-TPL-01c — Aus Vorlage senden: Betreff und Inhalt** _(22.11.2026 von 01c abgeteilt, „kleine vollständige Änderungen“)_: im Dokument-Mail-Dialog eine Auswahl „Aus Vorlage“ (nur aktive Vorlagen; die Auswahl allein ändert nichts) mit Übernehmen-Aktion; Betreff und Inhalt landen im danach voll editierbaren Entwurf (Änderungen an der Vorlage ändern weder Entwurf noch gesendete Mails), ein schmutziger Entwurf fragt per `window.confirm` vor dem Ersetzen (Hausmuster). Der Dialog erhält ein sichtbares Betrefffeld (Standard „Dokument <Nummer>“); `scheduleDocumentSend` und die Vorschau akzeptieren optional `subject` (plainText ≤998, Platzhalter, serverseitig über `resolveMailSubject` aufgelöst – keine Header-Injection; fehlender/leerer Betreff behält den automatischen Dokumentbetreff, alte Aufrufe unverändert). **Tests:** Vorlagenwahl/Dirty-Schutz/Betreffauflösung inkl. Zeilenumbruch-Versuch/Outbox-Verträge unverändert; Unit, Integration, Component und E2E-Ausschnitt. Commit `feat: apply mail templates to document mails`. **01c abgenommen (22.11.2026):** `scheduleDocumentSend` und die Vorschau akzeptieren optional `subject` (plainText ≤998, `{{…}}`-Assert, serverseitig `resolveMailSubject` – Werte eine Zeile, getestet mit mehrzeiligem Venue; aufgelöster Betreff >998 oder mit Steuerzeichen → `invalid_subject`; leerer/fehlender Betreff behält den automatischen Dokumentbetreff, alte Aufrufe unverändert). Der Dialog erhält Betrefffeld (Standard „Dokument <Nummer>“) und die Auswahl „Aus Vorlage“ (nur aktive; Auswahl allein ändert nichts) mit „Übernehmen“: Betreff/Inhalt werden einmalig in den voll editierbaren Entwurf kopiert, ein schmutziger Entwurf fragt per `window.confirm` (Hausmuster), die Vorlage wird nie geschrieben. Component 141/141 (neu: Vorlagenannahme/Dirty-Schutz/„Übernehmen“ sendet `subject`, kein PUT), Integration mail 26/26 (Betreffauflösung inkl. Zeilenumbruch-Versuch, `invalid_content`, Defaultbetreff, Vorschau), E2E `mail-editor.spec.ts` 1/1 (Vorlagenannahme im echten Dialog, Vorschau „Erinnerung für Fictional Mail Recipient“, DB-Betreff aufgelöst); unit 391/391, format/lint/typecheck/build grün. Ehrliche Grenze: Standard-Dateianhänge folgen in 01d.
      **MAIL-TPL-01d — Standard-Dateianhänge: Daten und Sendeweg** _(22.11.2026 weiter geteilt, „kleine vollständige Änderungen“)_: additive Migration `mail_template_attachments` (Vorlage → Bibliotheksdatei) und `mail_file_attachments` (Mail → Bibliotheksdatei; der bestehende Vertrag `mail_attachments` mit seinem „nur finale Dokumente“-Trigger bleibt bytegleich unverändert) samt eigenem Trigger „nur `state='available'` und aktueller Prüfstand“; die Vorlage speichert/antwortet ihre `attachmentFileIds` (nur existierende, verfügbare Dateien); `scheduleDocumentSend` akzeptiert `fileIds`, prüft jede Datei erneut (fehlende/archivierte Datei = ganze Auftrag wird mit `attachment_unavailable` abgelehnt, nie stillschweigend weggelassen) und der Worker liest beide Anhangtabellen pro Versuch neu; der Dialog zeigt die Standardanhänge der übernommenen Vorlage sichtbar/entfernbar und benennt fehlende Dateien vor dem Versand. **Tests:** Migration/Trigger, Anlage/Update der Vorlagenanhänge, Sendeweg mit/ohne Dateien, fehlende/archivierte Datei, Worker-Lesepfad, Idempotenz, Outbox unverändert. Commit `feat: attach library files to document mails`. **01d abgenommen (22.11.2026):** Migration 0075 (`mail_template_attachments` + `mail_file_attachments` mit Verfügbarkeits-Triggern; der Vertrag `mail_attachments` von 0071 bleibt bytegleich); `mail-templates.ts` speichert/antwortet `attachmentFileIds` (keep-on-absent, höchstens 20, erneute Verfügbarkeitsprüfung + Trigger, `attachment_unavailable` statt Weglassen); `scheduleDocumentSend` akzeptiert `fileIds`, friert je Datei Speicherschlüssel/Hash/Größe ein, `mail_file_attachments` (Server-erzeugter Dateiname aus `display_name`), der Worker liest beide Anhangtabellen pro Versuch neu und verifiziert den SHA-256 (beschädigt/ersetzt = `attachment_unavailable`), Antworten und Replays nennen `files`; der Dialog zeigt die Standardanhänge sichtbar/entfernbar und sendet die Verbleibenden. Integration mail 27/27 + mail-templates 6/6 + identity (Migrationspin 0075) – inkl. Worker-Bytes-Beleg, Rollback ohne Nachricht bei fehlender Datei, Replays mit identischen Dateien; Component 142/142 (Anhang sichtbar/reisend/entfernbar). Ehrliche Grenze: die Anhangswahl in den Einstellungen folgt in 01e. Beobachtungspunkt (23.11.2026 geschlossen): die Picker-Einfügung landete nach Leerzeichen/Fokusverlust gelegentlich an falscher Stelle – Ursache war ein Render-Rennschild im Inhalts-Sync von `MailBodyEditor` (veralteter Prop-Wert überschrieb getippten Text); mit dem Guard gegen den zuletzt gesehenen Prop behoben (ATTACH-01b).
      **MAIL-TPL-01e — Anhänge in den Einstellungen wählen:** in „E-Mail-Vorlagen“ die wählbaren Dateien aus der vorhandenen Bibliothek (nur verfügbare) pro Vorlage auswählen/entfernen; Zustände ehrlich (keine Datei/keine Auswahl), Zählverträge unverändert. **Tests:** Component/UX, betroffene E2E, axe. Commit `feat: choose template attachments in the settings`. **01e abgenommen (23.11.2026):** „Standard-Anhänge“ in „E-Mail-Vorlagen“: die Auswahl zeigt die verfügbaren Bibliotheksdateien (Name/Medientyp/Größe) als Checkboxen; eine nicht mehr verfügbare, aber noch gewählte Datei bleibt benannt und einzeln entfernbar (Zustände ehrlich, „Keine verfügbaren Dateien in der Bibliothek.“); jede Speicherung sendet die Gesamtmenge `attachmentFileIds`, `attachment_unavailable` wird verständlich benannt. Component mail-templates-panel 14/14 (inkl. Auswahl/Entfernen und Abweisung mit Namensnennung), volle Component-Suite 1062/1062, unit 391/391, E2E `mail-templates-settings.spec.ts` 1/1 (Auswahl → Speichern → erneutes Öffnen zeigt die Wahl; axe im bestehenden Abschnitt ohne Befund); format/lint/typecheck/docs/workspace grün. **Damit ist MAIL-TPL-01 vollständig.**
      **Gesamtabnahme:** Mandanten-/Rollen-/CSRF-Fälle in jedem Slice; dieselben neun Platzhalter und dieselbe Formatierung wie MAIL-EDITOR-01; keine echten Mail-/Kundeninhalte im Repo, ausschließlich synthetische Daten; pro Slice volle schnelle Gates + betroffene Integration/E2E und Changed-Code-Coverage ≥80 %.
- [x] **MAIL-LATER — IMAP-Postfach/Planung** (BKP022/BKP025 der Parität): erst nach MAIL-ACCOUNT-01/MAIL-EDITOR-01/MAIL-TPL-01.

- [ ] **PARITY-REST — weitere Bookitup-Parität und Designsystem** (GOAL-Priorität 4): kleine belegte Paritätsslices in UI/UX/Logik; Designsystem aus bestehenden Tokens/Komponenten konsolidieren, mobil/Desktop und Hell/Dunkel prüfen; kein dekorativer Redesign-Großumbau, keine neue Abstraktion ohne Bedarf.

## Nutzauftrag 23.11.2026 (Editor, Anhänge, Dokumente wie Bookitup)

Konkrete Reihenfolge des Nutzers: (1) Editor wie bei bookitup – mehr
Möglichkeiten, Icon-Buttons, Enter = Absatz mit Abstand, Shift+Enter =
Zeilenumbruch im selben Absatz; TinyMCE prüfen und ggf. tauschen;
(2) der fehlgeschlagene GitHub-Run muss gefixt werden; (3) spontane Anhänge
beim Mail-Schreiben (Drop-Zone auf dem Textbereich, Bibliothek,
Event-Dokumente) mit Liste aller Anhänge samt Lösch-Icon (nach Bestätigung)
inklusive des ursprünglich zu versendenden Dokuments; (4) Dokumente-
Verwaltung (allgemein und Event) genauer wie bei bookitup mit allen
Funktionen und möglichst ähnlicher UI (Belege: Screenshots
`~/Downloads/bookitup`, Doku im Repo). Skills REA/taste/impeccable/ponytail,
Umsetzung bevorzugt per DeepSeek-V4.1-Flash-Subagents; GitHub Flow,
Branches nach dem Merge löschen.

- [x] **E2E-HARDENING — fehlgeschlagener GitHub-Run** _(23.11.2026, erledigt
      als `fix: absorb e2e teardown connection noise`, PR #88)_: der rote
      Browser-Lauf stammte aus dem Teardown (Testkörper war längst fertig –
      Trace-Beweis), nicht aus dem Test; ein letzter pg-Fehler einer sterbenden
      Testcontainer-Verbindung ließ `pool.end()` im `finally` ablehnen. Dasselbe
      Signaturbild wurde zuvor als „Flake“ am document-layout-Spec notiert. Alle
      sieben container-basierten E2E-Specs hören jetzt auf Idle-Verbindungsfehler
      (Aufräum-Rauschen, nie ein Testergebnis; abgewartete Queries lehnen weiter
      dort, wo Tests hinschauen), entleeren den Pool und stoppen den Container
      ohne Ablehnung; die beiden Specs ohne `app.close()` schließen die App vor
      dem Entleeren. Lokal 3/3 der betroffenen Specs grün; Main-CI des Merges
      ist der Nachweis.
- [x] **EDITOR-02 — Editor-Upgrade: Icons, Werkzeuge, Enter/Shift+Enter**:
      TinyMCE-Prüfung dokumentiert (docs/mail-editor.md; Ergebnis: kein Tausch –
      Lizenz GPL/proprietär für ein öffentliches Repo, ≈1,24 MB Assets gegen
      129 KB gzip, Inline-Styles kollidieren mit dem Sanitizing; TipTap bleibt).
      Icon-Leiste im Hausstil (24×24-Stroke, Lucide-Geometrie, `aria-label`/
      `title`/`aria-pressed`) mit Fett/Kursiv/Unterstrichen/Durchgestrichen/
      Überschrift 2/Überschrift 3/Zitat/Aufzählung/Nummerierung/Link/
      Rückgängig/Wiederholen; `@tiptap/extension-hard-break` für Shift+Enter
      (`<br>` im selben Absatz, ohne Abstand) bei Enter = neuer Absatz mit
      Abstand; Allowlist serverseitig um `h2`,`h3`,`s`,`blockquote` erweitert
      (Sanitize + Textalternative mit „> “-Zitatmarken), Angriffsfälle erweitert.
      **Tests:** Unit (neue Tags/Textalternative), Component (Icon-Leiste/aria/
      Zustände), E2E (Enter/Shift+Enter gegen die echte Textalternative, Icons,
      axe 0, 320/1280 beide Themes). Commit `feat: upgrade the mail editor
toolbar and line breaks`.
- [x] **ATTACH-01 — Spontane Anhänge im Mail-Dialog** _(23.11.2026 in 01a/01b
      geteilt, „kleine vollständige Änderungen“)_.
      **ATTACH-01a — Anhänge sichtbar/entfernbar, drei Quellen:** der Mail-Dialog
      zeigt alle Anhänge als eine Liste mit Lösch-Icon, Löschen erst nach
      Bestätigung (`window.confirm`, Hausmuster) – ausdrücklich **auch** das
      ursprüngliche Dokument (z. B. Angebot), dessen Entfernen möglich ist;
      Quellen sind das Hauptdokument, vorhandene Event-Dokumente (finale,
      auswählbar) und Bibliotheksdateien (auch die Standardanhänge der
      Vorlage). Serverseitig additiv: `attachDocument` (Standard true) und
      `documentIds` (weitere Event-Dokumente) in `scheduleDocumentSend`;
      Antwort `attachment` wird nullable (nur bei mitgesendetem Hauptdokument),
      `files` unverändert; jede Datei/jedes Dokument wird erneut geprüft
      (fehlend/archiviert/nicht final = ganze Auftrag abgelehnt, nie
      stillschweigend weggelassen); Worker/Outbox unverändert. **Tests:**
      Integration (ohne Hauptdokument, Zusatzdokumente, abgelehnte Quellen,
      Replay identisch), Component (Liste/Icons/Bestätigung/drei Quellen).
      Commit `feat: list and choose mail attachments in the composer`. **01a abgenommen (23.11.2026):** eine benannte Anhängeliste im Mail-Dialog – Hauptdokument, weitere Event-Dokumente und Bibliotheksdateien – jedes Entfernen fragt per `window.confirm` zuerst, ausdrücklich auch das ursprüngliche Dokument; zwei Picker ergänzen finale Event-Dokumente und verfügbare Bibliotheksdateien, die Vorlagen-Standardanhänge reihen sich in dieselbe Liste. Serverseitig additiv: `scheduleDocumentSend` akzeptiert `attachDocument` (Standard true) und `documentIds`; jede Datei/jedes Dokument wird erneut geprüft (nicht verfügbar/nicht final = ganzer Auftrag abgelehnt), Worker/Outbox unverändert, Antwort `attachment` nullable (Geste-Dokument = Hauptanhang, Replays identisch). Integration mail 29/29 (ohne Hauptdokument, Zusatzdokumente im Worker, Ablehnung ohne Nachricht, Replay mit `attachDocument: true` bleibt dokumentfrei), Component 144/144 (Liste/Icons/Bestätigung ja-nein/drei Quellen), E2E-Paar grün; Changed-Code 68/74 Zeilen (91,9 %) und 46/51 Zweige (90,2 %). **Korrektur 24.11.2026:** das Routenschema von `POST /api/v1/mail/document-send` kannte `attachDocument`/`documentIds` nicht, Fastify entfernte beide still – Zusatzdokumente reisten nie, das Hauptdokument immer; Schema ergänzt (`documentIds` höchstens 10 wie im Repository), Routen-Integrationstest belegt die Wahl über HTTP.
      **ATTACH-01b — Drop-Zone und Upload:** Drop-Zone auf dem Textbereich für
      eine oder mehrere Dateien (Upload in die Bibliothek über die vorhandene
      Upload-API, Base64-JSON-Vertrag), zusätzlich ein beschrifteter
      Datei-Wähler als tastaturbedienbare Alternative (Barrierefreiheit);
      Fehler/Zustände ehrlich (Laden, abgelehnt, zu groß), neue Dateien
      erscheinen in der Anhängeliste. **Tests:** Upload/Erfolg/Fehler,
      Mehrfachauswahl, Zustände. Commit `feat: attach dropped files to mails`. **01b abgenommen (23.11.2026):**
      Drop-Zone auf dem Textbereich und beschrifteter Datei-Wähler (Tastaturpfad);
      Upload über die vorhandene Bibliotheks-API mit denselben Helfern und
      Fehlermeldungen wie die Dateien-Fläche, Mehrfachauswahl, ehrliche Zustände
      (Laden, Erfolg benannt, Typ abgelehnt, zu groß, unklarer Stand). Im echten
      Chromium belegt, dass Drop-Ereignisse die Editorfläche überhaupt erreichen –
      ProseMirror verschluckt sie auf dem eigenen Ziel, die Zone hört deshalb in
      der **Capture-Phase**; interne Text-Dropes ohne Dateien bleiben unberührt.
      Zugleich zwei echte Produktfehler gefunden und behoben: (1) ein
      Render-Rennschild im Inhalts-Sync überschrieb getippten Text und setzte die
      Cursorposition (Wurzel des oben geschlossenen Beobachtungspunkts); (2)
      fehlende Routen im E2E-Harness ließen den echten Upload scheitern – beide
      über den E2E-Beweis geführt. Component 150/150 (sechs neue Fälle: Drop,
      Mehrfach, Typ, Größe, Netzfehler, Datei-Wähler – von DeepSeek V4.1 Flash
      nach Vertrag geschrieben, von MiMo reviewt und selbst gelaufen), E2E
      mail-editor 1/1 inkl. echtem Datei-Drop und Listenzeile.

## Nutzauftrag 23.11.2026 (zweite Runde: fünf UX-Slices)

- [x] **MAIL-UX-02 — jede Mail-Ablehnung benennt ihre Ursache (23.11.2026):**
      die irreführende Allerweltsmeldung „Der Auftrag wurde nicht angelegt“
      erschien für Vorschau und Versand, sobald der Server einen der vielen
      unmappeten Codes lieferte (20 Codes standen 8 gemappten gegenüber) oder
      ein unerwarteter Fehler als fremder Fastify-Body antwortete. Jetzt:
      vollständige Code-Abbildung mit handlungsweisenden Meldungen, unbekannte
      Codes werden wörtlich zitiert, unerwartete Fehler antworten mit dem
      stabilen Code `internal` (Vollfehler nur im Serverlog). Zusätzlich die
      Wurzel des wiederaufgetretenen Picker-Versatzes geschlossen: TippTaps
      verzögertes `focus()` ließ ein Fokusfenster, in dem der Browser-Caret
      beim Refocus auf 0 stand und der Observer das in den Editor-State spülte
      – die Einfügeposition wird jetzt beim Öffnen der Auswahl gemerkt,
      explizit gesetzt und der Fokus synchron zurückgegeben; Value-Echos
      können den getippten Text ersetzt gar nicht mehr (`replaceKey`-Vertrag).
      Component 168/168, Mail-Integration 30/30 (neuer `internal`-Fall),
      E2E mail-editor in echtem Chromium mehrfach grün.
- [x] **UI-SCROLL-01 — Scrollen bei offenen Dialogen verhindern (23.11.2026):**
      ein zentraler DOM-Beobachter sperrt das Body-Scrollen, solange irgendein
      offenes Modal-Dialogelement existiert (`dialog[open]` oder
      `[role="dialog"]`) – keine Einzelverdrahtung, kein Dialog kann fehlen,
      gestapelte Dialoge brauchen keinen Zähler. Die Sperre erhält und
      stellt einen vorhandenen Overflow-Wert wieder her. Component 1081/1081
      (7 neue Fälle). Ursprüngliche Fassung: die
      nativen `<dialog>`-Modals sperren das Hintergrundscrollen nicht
      zuverlässig; Body-Scroll-Lock beim Öffnen, Freigabe beim Schließen,
      referenzgezählt wegen übereinanderliegender Dialoge.
- [x] **INQUIRY-INFO-01 — Anfrage-Infos mit Ressourcen und Links
      (23.11.2026):** die
      Benachrichtigungen zu Website-Anfragen (Telegram und E-Mail) erhalten
      die Anzahl freier Einheiten je Ressourcenkategorie (Fotoboxen, Drucker)
      am Eventdatum, einen Link zum Event und einen Link zum Antwort-Mail.
      Umgesetzt als `inquiryNoticeExtras` (Zählung über `bufferedPeriod` –
      eine Ableitung der Sperrsemantik; lesbarer Zeitraum sperrt konservativ),
      dieselben Zusatzzeilen in beiden Kanälen, Zeilen stehen vor dem
      Kommentar, damit das Kürzen nur den Kommentar-Schwanz trifft. Der
      Event-Verweis zeigt auf `#event-<id>`, sobald die Übernahme das Event
      angelegt hat, sonst ehrlich auf den Tag in der Eventübersicht; der
      Antwort-Link ist ein `mailto:` ohne Namen im Betreff. Ohne die
      Worker-Variable `AK_AUTH_ORIGIN` tritt keine kaputte Linkzeile auf.
      Unit 403/403 (Zählung, Kürzen, Kanalgleichheit) plus Integrationsfall
      gegen echte Tabellen (Frei-Zählung, Tages- und Event-Verweis).
- [x] **MAIL-EVENT-01 — neue Mail direkt aus dem Event (23.11.2026):**
      „Neue Mail schreiben“ im Event-Dokumentenbereich öffnet einen
      Compose-Dialog (An vorbelegt aus dem Eventkontakt, Betreff, formatierter
      Editor ohne Platzhalterwähler, da freie Mails nichts auflösen). Eine
      Geste, ein dauerhafter Auftrag: `POST /api/v1/mail/compose` unter einer
      Anfrage-ID (Wiederholung erreicht nur denselben Auftrag), Body durch
      dieselbe Allowlist-Bereinigung und Textalternative wie die Dokument-
      mail, Betreff/Adressen durch dieselbe Plain-Text-/Adressprüfung
      (keine Header-Injection), Event/Kontakt mandantengebunden verknüpft,
      Audit `mail.message_created` + `mail.send_scheduled` (keine neue
      Migration nötig). Ablehnungen benennen ihre Ursache wie MAIL-UX-02.
      Integration 32/32 (idempotent, sanitisiert, Refusals), Component 156/156.
      Ursprüngliche Fassung: zusätzlich zum
      Dokumentversand kann aus dem Event heraus eine neue Mail begonnen
      werden (derselbe Editor, dieselbe Vorschau, ohne Dokument).
- [x] **MAIL-FWD-01 — ausgehende Mails weiterleiten (23.11.2026):**
      Optionen in den
      Einstellungen für die Buchhaltungs-Mail und Schalter im Editor, um
      ausgehende Mails an App-User und/oder die Buchhaltung weiterzuleiten.
      Umgesetzt: Einstellung `mail_forward_settings` (0076, nur die Adresse,
      validiert wie jede Empfängeradresse); in beiden Mail-Dialogen ein
      „Weiterleitung"-Bereich – „Kopie an Buchhaltung" (nennt die hinterlegte
      Adresse) und „Kopie an <App-User>" je aktivem App-User. Die Schalter
      reisen als `forwardAccounting`/`forwardUserIds`; jede Adresse wird
      serverseitig aus Einstellung und eigenen Usern dieses Mandanten
      gelöst (nie vom Client), eine unerfüllbare Weiterleitung verweigert
      mit `forward_unavailable` statt eine Kopie still zu lassen. Die
      Adressen landen als `cc_addresses`; Outbox-/Idempotenzverträge
      unverändert. Integration 36/36, Component 161/161.

- [x] **DOCS-BOOKITUP — Dokumentenverwaltung wie bei bookitup** _(23.11.2026
      konkretisiert)_. **Belege:** die CSV `Dokumente-2026-alle-arten-status.csv`
      ist eine reine Kopfzeile und belegt die Spaltenstruktur der globalen Liste
      (Dokumentnummer, Dokumenttyp, Dokumentdatum, Kundenname, Dokumentensumme,
      Buchungsstatus, erste/letzte Veranstaltung, Veranstaltungsart/-name,
      Akzeptiert, Bezahlt – keine Kundendaten übernommen); die UX-Referenz §7
      belegt Filter (Dokumentart, Datumsbereich, Status) und Tabelle
      (Status/Event/Portal/aktionslos) mit Pagination; die Screenshots belegen
      „Dokument bereitstellen" (an Buchhaltung senden / Online freigeben /
      E-Mail an Kunde), den Rechnungsentwurf (Kopf-/Fußtext, Positionen,
      Produktpicker) und „Ressource verknüpfen"; dazu DO-01…DO-13 und
      RG-01…RG-09 des Funktionsinventars. Der Iststand (FilesPanel) hat
      bereits Art/Status/Zahlung/Fälligkeit/Suche/PDF/Seitenzahl und die
      Spalten Status/Dokument/Datum/Betrag/Fällig/Event/Zahlung/Aktionen.
      **Unter-Slices:**
      **DOCS-01 — Globale Dokumente wie in der CSV:** Spalten **Kundenname**
      und **Akzeptiert** ergänzen (beide CSV-belegt), **Datumsbereich**-Filter
      (Dokumentdatum von/bis – der von Bookitup benannte fehlende Filter) und
      die Event-Spalte mit Art und Name; bestehende Filter, Suche,
      Seitenzahl und PDF-Aktion bleiben unverändert. **Tests:** Integration
      (API-Filter Datumsbereich), Component (Spalten/Filter), E2E-Ausschnitt.
      Commit `feat: match the global documents table to bookitup`.
      **DOCS-02 — „Dokument bereitstellen" am Event:** Aktionsbereich pro
      Dokument mit den belegten Funktionen der Screenshots: „E-Mail an Kunde"
      (vorhandener Mail-Dialog), „An Buchhaltung senden" (Mail-Dialog mit
      vorbelegter Buchhaltungsadresse aus einer kleinen Einstellung) und
      „Online freigeben" ehrlich als **nicht verfügbar** benannt (Kundenportal
      KP-* = M5 bewusst zurückgestellt; keine unbelegte Gleichheit).
      **Tests:** Component/E2E. Commit `feat: offer document delivery actions`.
      **DOCS-03 — Positionen mit Ressourcen-Verknüpfung (PR-06):** die
      Screenshots belegen „Ressource verknüpfen" an Positionen; Angebots-/
      Rechnungspositionen können einer Ressource zugeordnet werden (Verknüpfung
      im Editor sichtbar/änderbar, Umfang am vorhandenen Ressourcenmodell
      klein halten). **Tests:** Component/Integration. Commit
      `feat: link document positions to resources`.
      **Stand 11.12.2026:** Bereits erfüllt, kein eigener Slice. Produkte
      werden in der Ressourcenakte unter „Verknüpfte Produkte“ mit
      Ressourcen verbunden (#229), und bestätigte Positionen reservieren
      diese automatisch (RES-AUTO-01, #230). Eine zweite Verknüpfung je
      Position würde das doppeln; sie entsteht nur auf ausdrücklichen
      Wunsch.

- [x] **DOCS-01 — Globale Dokumente wie in der CSV** _(11.12.2026)_: Spalte
      „Kunde“ (Kontakt des Dokuments), „Angenommen“ als Hinweis bei
      angenommenen Angeboten statt einer eigenen Spalte „Akzeptiert“ (die
      Tabelle bleibt schmal) und Eventart vor dem Eventnamen. Der
      Datumsbereich-Filter bestand bereits. Die Metadaten-Liste liefert
      `contactName` und `eventTypeName` über mandantengebundene Joins.
      Abnahme: Integration (Namen, null ohne Verknüpfung), Komponente
      (Spalte, Hinweis, ältere Antwort). Commit
      `feat: match the global documents table to bookitup`.

## Nutzauftrag 24.11.2026 (Versandstatus, Event-Mail, Signaturen)

- [x] **MAIL-STATUS-01 — echter Versandstatus statt „vorgemerkt“
      (24.11.2026):** Anlass: Dokument-Mails endeten im Worker als `failed`
      (`attachment_unavailable`, fehlendes Volume), der Dialog meldete aber
      Erfolg. Die Mail-Liste antwortet zusätzlich `sendErrorCode` (Fehlercode
      des jüngsten Outbox-Auftrags, auch im Detail); keine Migration, keine neue
      Route. Die Eventakte zeigt unter Dateien den Bereich „Mails“ (ausgehende
      Mails des Events mit Status in Worten, Ursache je Worker-Code, „Erneut
      senden“ bei `failed` über die vorhandene Send-Route mit neuem Schlüssel);
      solange eine Mail in der Warteschlange ist, liest die Liste alle 3 s neu
      (höchstens etwa 2 min, danach ehrlicher Hinweis) und meldet das Ergebnis
      einmal als Status bzw. Alert. Die Dialoge melden nur noch „in der
      Warteschlange“ und stoßen die Liste an. Jede Seite nennt nicht zugestellte
      Mails (`failed`/`uncertain`) mit Link zum Event. `uncertain` bekommt
      bewusst keinen Ein-Klick-Neuversand (Doppelversand). **Tests:**
      Integration (Fehlercode in Liste/Detail nach Worker-Lauf), Component
      (Polling bis Ergebnis, Alert bei Fehlschlag, Erneut senden mit CSRF und
      Schlüssel, Ladefehler, leer/inaktiv, globaler Hinweis, eigene Texte je
      Code). Commit `feat: show the real delivery state of event mails`.
- [x] **MAIL-EVENT-02 — freie Event-Mail mit Anhängen und Vorlagen
      (24.11.2026):** der Compose-Dialog bietet dieselben Bausteine wie der
      Dokumentdialog – „Aus Vorlage“ samt Standardanhängen, Datei-Upload/Drop,
      finale Event-Dokumente und Bibliotheksdateien in einer entfernbaren Liste
      (ohne eigenes Hauptdokument). Die Bausteine sind dafür in gemeinsame
      Render-Funktionen gezogen, beide Dialoge teilen den Anhangszustand.
      Serverseitig nutzen `scheduleDocumentSend` und `scheduleCompose` dieselben
      Helfer (`freezeFiles`, `freezeDocuments`, `insertAttachments`); `POST
/api/v1/mail/compose` akzeptiert `documentIds` (≤ 10) und `fileIds`
      (≤ 20). Weil Vorlagen Platzhalter mitbringen, löst die freie Mail sie
      jetzt aus Kontakt und Event auf; ein Platzhalter ohne Wert (Betrag und
      Dokumentlink gibt es nur mit Dokument) wird mit `missing_placeholder`
      abgelehnt statt wörtlich versendet. **Tests:** Integration (Route über
      HTTP mit Dokument und Datei bis in den Worker, aufgelöste und maskierte
      Platzhalter, Replay, Ablehnungen ohne Nachricht), Component (Vorlage mit
      Standardanhang, Dokument/Bibliothek, Upload, benannte Ablehnung).
      Commit `feat: attach files and templates to event mails`.
- [x] **MAIL-SIG-01 — Signaturen** _(24.11.2026 in 01a/01b geteilt)_.
      **MAIL-SIG-01a — Signaturen verwalten (24.11.2026 umgesetzt):**
      Migration 0077 `mail_signatures` (Bezeichnung, Text in der Mail-Allowlist,
      optionales Logo als Schlüssel/Typ/Größe/SHA-256 im Storage-Adapter,
      optionaler Logo-Link, `is_default` mit partiellem Unique-Index: höchstens
      ein Standard je Mandant) plus Auditaktion `mail.signature_saved`. Routen
      `GET/POST /api/v1/mail-signatures`, `PUT/DELETE …/:id`, `PUT/DELETE/GET
…/:id/logo` (rohes PNG/JPEG, Bytes-Prüfung wie das Dokumentlogo, 512 KiB).
      Der Text kennt nur den Baustein `{{logo}}`, jeder andere Platzhalter wird
      abgelehnt; ein neuer Standard löst den alten in derselben Transaktion ab.
      Einstellungen → E-Mail-Vorlagen zeigt darunter „E-Mail-Signaturen“
      (Liste mit Standard/Logo, Editor mit Logo-Baustein, Upload mit Vorschau,
      Link, Standardschalter, Löschen mit Rückfrage). **Tests:** Integration
      (CRUD, ein Standard, Allowlist, Ablehnungen, Logo-Bytes, Mandanten-
      trennung, DB-Index), Component (6), E2E (echter Upload, Vorschau, axe,
      1280/320). Commit `feat: manage mail signatures`.
      **MAIL-SIG-01b — Signatur im Versand (25.11.2026 umgesetzt):** beide
      Mail-Dialoge (Dokumentversand, freie Event-Mail) laden die Signaturen,
      wählen den Standard vor und bieten im Feld „Signatur“ jede andere und
      „Keine Signatur“; ohne Signaturen bleibt das Feld weg. `signatureId`
      reist mit Compose, Dokumentversand und Vorschau. Der Server hängt die
      Signatur an (ein reiner Standardtext wird dafür zu Absätzen), setzt an
      `{{logo}}` das Logo als `<img src="cid:signature-logo">`, optional in
      seinem Link, und friert die zuvor geprüften Logo-Bytes in der neuen
      Tabelle `mail_inline_images` (0078, additiv) am Auftrag ein. Der Worker
      liest und prüft sie pro Versuch per SHA-256 und übergibt sie mit
      `cid` an nodemailer (`multipart/related`, `Content-Disposition: inline`).
      Die Vorschau zeigt das Logo über die Logo-Route. Gelöschte Signatur =
      `invalid_link`, ersetzte Logo-Bytes = `attachment_unavailable`.
      **Tests:** Integration (Compose und Dokumentversand mit Signatur, Worker
      mit CID-Bytes, Vorschau, ersetzte Bytes, gelöschte Signatur; SMTP-MIME
      mit Content-ID; Migrationspin 0078), Component (Vorauswahl, Keine,
      Wechsel, Vorschau, ohne Signaturen), E2E (Vorauswahl und gespeicherter
      Text in Chromium). Commit `feat: send mails with the chosen signature`.

## Nutzauftrag 25.11.2026 (UI-Abgleich mit Bookitup, Backend unverändert)

Grundlage: Bookitup-Screenshots des Benutzers vom 24.11.2026 und älter
(privat, außerhalb des Repositorys; enthalten echte Daten und werden nicht
kopiert). Browser-/Bildbeobachtung, **kein REA-Beleg**: der REA-Skill ist
installiert, die REA-MCP-Werkzeuge waren in dieser Sitzung nicht verfügbar
und der Diagnoseaufruf wurde von der Rechteprüfung abgelehnt. Je Slice
nur Oberfläche; fehlende Bookitup-Fachmodule (Aufgaben, Workflows,
Freigaben, Verdienst, Vermittlungen, eigene Felder) werden nicht als
Attrappen nachgebaut.

- [x] **UI-PARITY-01 — Einstellungen in Bookitups Gruppen (25.11.2026):**
      Einstellungsnavigation in Bookitup-Reihenfolge mit benannten, dauerhaft
      offenen Gruppen (Integrationen, E-Mail, Dokumente, Daten) und
      Bookitup-Bezeichnungen, wo sie zutreffen (Ein- & Ausgangsserver,
      Dokument-Vorlagen, Dokument-Layout, Passwort & Account); „Signatur“ als
      eigene Seite unter E-Mail. Unter 1100 px derselbe Inhalt als
      Bereichswähler mit `<optgroup>`. Hashes und Deep Links bleiben.
      **Tests:** Component (Gruppen in Links und Auswahl, Reihenfolge,
      Hashes), E2E (Grenze 1099/1100, Signatur-Seite, Linknamen).
      Commit `feat: group the settings like bookitup`.
- [x] **UI-PARITY-02 — Bereiche der Eventakte wie Bookitup (25.11.2026):**
      Bookitups Eventakte führt Details (mit Notizen und Logbuch), Ressourcen,
      Dateien und E-Mails mit Ordnern. Die Akte hat jetzt genau diese vier
      Bereiche: Notizen und Logbuch stehen unter Details (keine Logikänderung,
      nur Sichtbarkeit; die doppelte Pausiert-/Lade-Meldung der Notizen entfällt,
      weil der Eventeditor darüber denselben Speicherzustand meldet). „E-Mails“
      enthält „Neue Mail schreiben“ und die ausgehenden Mails (MAIL-STATUS-01)
      mit den Ordnern Alle/Geplant/Fehlgeschlagen/Gesendet aus dem vorhandenen
      `sendState`; Posteingang, Entwürfe und Papierkorb gibt es fachlich noch
      nicht und werden nicht vorgetäuscht. Der Compose-Dialog rendert per Portal,
      damit er auch aus dem E-Mails-Bereich öffnet. Mobil vier statt fünf
      Spalten. Keine API-Änderung. **Tests:** Component (Bereichsliste, Dialog
      aus E-Mails, Ordnerfilter, Notizen unter Details, Fokus), E2E (Status im
      E-Mails-Bereich, mobile Leiste, Notizen/Logbuch-Wege).
      Commit `feat: shape the event record areas like bookitup`.
- [x] **UI-PARITY-03 — „Dokument bereitstellen“ (setzt DOCS-02 um,
      25.11.2026):** jedes finale Dokument hat die Zeilenaktion
      „Bereitstellen“. Sie öffnet wie Bookitups Bereitstellen-Spalte einen
      Dialog mit „Vorschau öffnen“ (das unveränderte PDF in einem neuen Tab, dort
      auch Drucken), „An Buchhaltung senden“ (vorhandener Mail-Dialog mit der
      hinterlegten Buchhaltungsadresse als Empfänger; ohne Adresse deaktiviert
      mit Hinweis, wo sie gepflegt wird), „E-Mail an Kunden“ (vorhandener
      Dialog) und „Herunterladen“ (Link mit `download`). Bookitups eingebettete
      Vorschau ist hier bewusst **nicht** übernommen: die Admin-Richtlinie
      verbietet Framing (`frame-ancestors 'none'`, `X-Frame-Options DENY`), eine
      Lockerung nur für gleiche Herkunft wäre eine eigene Sicherheitsentscheidung
      des Betreibers. „Online freigeben“ wird ehrlich als noch nicht verfügbar
      benannt (Kundenportal zurückgestellt). Keine API-Änderung. **Tests:**
      Component (Vorschau-Link, Download, Buchhaltung mit/ohne Adresse,
      Kundenmail, Fokusrückgabe, Browser-Dialogpfad), E2E (echtes PDF über die
      Route, axe, 1280/320 ohne Überlauf). Commit `feat: deliver a document from
one view`.
- [x] **UI-PARITY-04 — Notizen und Logbuch in der Hauptspalte (25.11.2026):**
      wie Bookitups Mittelspalte stehen „Interne Notizen“ und „Logbuch“ jetzt als
      Karten in der Hauptspalte der Details (h4 wie Termin/Allgemein), Kontakt
      und Ort bleiben rechts daneben, statt dass beide Abschnitte nach
      UI-PARITY-02 in voller Breite unter allen Spalten stehen. Im
      Dreispaltenraster ab 90rem werden Termin/Allgemein/Abschnitte/Seitenleiste
      ausdrücklich platziert. Nur Markup-Ort und CSS. **Tests:** Component
      (unverändert grün), E2E (Spaltengeometrie 320/1280/1600, axe).
      Commit `feat: keep notes and logbook in the details column`.
- [x] **UI-PARITY-05 — Logbuch als Zeitleiste (25.11.2026):** wie Bookitups
      Logbuch steht der neueste Eintrag oben, der Text über seinem Datum, jeder
      Eintrag mit neutraler Markierung auf einer verbindenden Linie (keine
      Farbe als einziges Signal, Datum `muted` mit Ziffern in Tabellenbreite).
      Die API-Reihenfolge bleibt unverändert, nur die Anzeige dreht. **Tests:**
      Component (Reihenfolge, Aufbau), E2E-Screenshot mit echten Einträgen.
      Commit `feat: show the logbook as a timeline`.
- [x] **UI-PARITY-06 — Eingebettete PDF-Vorschau (25.11.2026, Entscheidung
      des Betreibers „Einbetten erlauben“):** der Dialog „Dokument bereitstellen“
      zeigt das eingefrorene PDF wie Bookitup direkt neben den Aktionen; „Vorschau
      öffnen“ heißt jetzt „In neuem Tab öffnen“ (Drucken, Browser ohne
      PDF-Anzeige). Nginx erlaubt das Rahmen nur für `/api/v1/documents/:id/pdf`
      und nur vom eigenen Ursprung (`map $uri`), die Admin-CSP erhält
      `frame-src 'self'`; alle anderen Pfade bleiben `DENY`/`'none'`. Die
      Browsertests übernehmen die Header jetzt pfadgenau aus der
      Nginx-Konfiguration (`tests/helpers/nginx-headers.ts`). Keine API-Änderung.
      **Tests:** Workspace (Map-Vertrag, Route-Regex positiv/negativ), Component
      (iframe-Titel/-Quelle, Tab-Link), E2E (gerahmte PDF-Antwort mit
      `SAMEORIGIN`, keine Frame-Ablehnung). Commit `feat: embed the document
preview in the delivery dialog`.

## Nutzauftrag 25.11.2026 (Quick Wins, Backend erlaubt)

Priorisierte Angleichungen aus dem Stand-Abgleich vom 25.11.2026, der Reihe
nach, je ein PR. Aufgaben (M6) sind vorerst ausgeklammert.

- [x] **QW1 — Akte: „Event duplizieren“ und Kontaktdetails:** „Weitere
      Eventaktionen“ im Aktenkopf bietet „Event duplizieren“ mit derselben
      Kopierlogik wie die Listenzeile (archivierte Auswahlen entfallen, ein
      stillgelegter Ort bleibt als Text, Status Anfrage); bei offenen Änderungen
      gesperrt, weil die Kopie vom gespeicherten Stand ausgeht. Jeder Kontakt in
      „Kontakt und Ort“ verlinkt mit „Details anzeigen“ seine Kontaktakte. Eine
      „PRIMÄR“-Marke am Ort entfällt bewusst: ein Event hat genau einen Ort.
      Keine API-Änderung. **Tests:** Component (Kopie aus der Akte,
      Kontaktlink), E2E (Aktion im Aktenkopf, Screenshot).
      Commit `feat: duplicate events from the record`.
- [x] **QW2 — Absagegrund am Event (C071):** Beim Status „Abgesagt“ wählt
      die Akte einen aktiven Absagegrund oder „Kein Grund angegeben“; der Kopf
      zeigt „Grund: …“. API-Feld `cancellationReasonId` (optional beim Schreiben,
      ohne Angabe bleibt der Grund), Migration 0079 mit Fremdschlüssel und
      Status-Prüfregel. **Tests:** Integration (Speichern, Erhalten, Löschen beim
      Statuswechsel, fremde/archivierte/andersartige Gründe, DB-Regeln),
      Component (Auswahl, Nutzlast, Kopf, archivierter Grund, Ladefehler).
      Commit `feat: capture cancellation reasons on events`.
- [x] **QW3 — Datierte Notizen wie Bookitup:** Die Einzelnotiz wird durch
      datierte Notizen mit Verfasser, Hinzufügen (gemeinsamer Texteditor) und
      Löschen als Grabstein ersetzt (Betreiberentscheidung 25.11.2026 „Ersetzen
      wie Bookitup“). Migration 0080 übernimmt jede vorhandene Notiz und leert das
      alte Feld; `notesHtml` in der Event-API wird beim Schreiben zur Notiz,
      Export führt alle Notizen. Der alte Rich-Text-Editor samt Autosave-Pfad
      entfällt. **Tests:** Integration (API, Mandanten, Bereinigung, Grabstein,
      Audit, Umwandlung, Idempotenz, Export, Migrationsumzug), Component
      (Liste, Hinzufügen, Löschen, Fehler, Laden), E2E (Editor, Liste, Löschen,
      Screenshots 320/1280 hell/dunkel).
      Commit `feat: replace event notes with dated notes`.
- [x] **QW4 — Offene Posten über alle Events:** „Dateien“/„Dokumente“
      zeigen über der Liste eine Zeile „Offene Posten: n Rechnungen · Betrag offen
      · davon m überfällig (Betrag)“ mit „Offene anzeigen“ und „Überfällige
      anzeigen“; der Zahlungsfilter kennt zusätzlich „Noch offen“ (offen oder
      teilweise bezahlt). Neue Route `GET /api/v1/documents/receivables` und
      Filterwert `payment=open` lesen dieselben Forderungs-, Zahlungs- und
      Verzugsausdrücke wie die Liste. **Tests:** Integration (Summen, Verzug,
      bezahlt/kein Anspruch ausgeschlossen, Filter, Route), Component (Zeile,
      Kurzwege, leer, ungültige Antwort), E2E (Zeile, Tastaturreihenfolge,
      Spaltenausrichtung, Screenshots).
      Commit `feat: show open receivables across events`.
- [x] **QW5 — Mail später senden:** Beide Mail-Dialoge haben „Senden am
      (optional)“; der Versandauftrag wartet über sein vorhandenes
      `next_attempt_at`. Die Event-Mails zeigen „Geplant für …“, fragen dafür
      nicht ständig nach und bieten „Planung aufheben“, solange kein Worker den
      Auftrag abgeholt hat; danach „Jetzt senden“. Migration 0081 nur für die
      Audit-Aktion. **Tests:** Integration (Planung, Worker wartet, Liste und
      Detail, ungültige Zeiten, Aufheben inkl. 403/404/409, erneut senden,
      Dokumentversand), Component (Dialog, Nutzlast, Fehlertext, Liste, Aufheben,
      kein Polling).
      Commit `feat: send mails later`.
- [x] **QW7 — Gesamtrabatt steuerlich anteilig (STEUER-BLOCKER):**
      Betreiberentscheidung 25.11.2026 „Anteilig je Steuersatz“: Der Gesamtrabatt
      ist eine Entgeltminderung und mindert jeden Steuersatz im Verhältnis seines
      Bruttoanteils (Ganzzahlanteile, Rest nach größtem Bruchteil, Summe exakt
      gleich dem Rabatt). Je Satz wird das geminderte Brutto wie eine
      Bruttoposition in Netto und Steuer geteilt; das PDF zeigt unter dem Rabatt
      „Netto nach Rabatt“ und „Umsatzsteuer x % nach Rabatt“. Zahlbetrag,
      gespeicherte Positionssummen, Forderungen und fertige Belege bleiben
      unverändert. Keine Migration. Steuerberatung zur Bestätigung empfohlen.
      **Tests:** Unit (ein Satz, gemischte Sätze, Restverteilung, Grenzen,
      Ablehnung, Druck je Satz, Snapshot), Component/E2E (Hinweistext).
      Commit `fix: lower each tax rate by its share of the total discount`.
- [x] **QW8 — Commitplan-Stand C027–C085 nachgetragen:** Die veraltete
      Sammelzeile „noch nicht implementiert“ ersetzt eine belegte Bereichstabelle
      (umgesetzt über welche Slices, was offen ist); keine formale Abnahme.
      Commit `docs: record the real state of the commit plan`.

## Nutzauftrag 04.12.2026 (Kontaktformular-Builder wie Bookitup, BKP028)

Referenz: Bookitup Einstellungen → Integrationen → Kontaktformulare, am 04.12.2026 angemeldet nur lesend beobachtet. Liste mit Bezeichnung, Erstellungsdatum, Einsendungen; Detail mit den Tabs Einstellungen, Formular, Webseitenansicht und Code. Einstellungen umfassen Allgemein (Bezeichnung, Domain), Formular absenden (Button-Beschriftung, Dankestext, Danke-Seite, Webhook) und Stile (Farbvorlage, Schrift, Formular, Feld, Absendebutton, jeweils mit Live-Vorschau). Der Tab Formular bietet vorgefertigte Layouts, verfügbare Felder nach Gruppen und je Feld eine Seitenleiste mit Beschriftung, Platzhalter, Pflichtfeld, Vorausfüllparameter und Bedingung. reCAPTCHA wird bewusst nicht übernommen (nicht DSGVO-konform, Honeypot und Ratenbegrenzung bleiben).

- [x] **FORM-01 — `feat: manage contact form settings`**: Seite „Kontaktformulare“ mit Formularliste (Bezeichnung, Erstellungsdatum, Einsendungen) und den Bereichen Einstellungen, Formular und Webseitenansicht. Einstellungen speichert Bezeichnung, Domain, Button-Beschriftung, Dankestext, Danke-Seite und die Stile von Formular, Feld und Absendebutton samt Farbvorlagen (Hell, Dunkel, Natur) versioniert im Core (Migration 0102, `GET/PUT /api/v1/inquiry-forms[/:id]`); jede Stilgruppe hat eine Live-Vorschau, die Webseitenansicht zeigt das Formular im Entwurfsstil, Formular die gesendeten Felder nur lesend. Das bestehende Formular wird als erstes Formular angelegt; Änderungen gelten als unveröffentlicht. Abnahme: Integrationstests für Validierung, Versionskonflikt, Mandantentrennung und Adminrecht; Komponententests für Bearbeiten, Vorschau und Fehler.
- [x] **FORM-02 — `feat: publish contact forms to the gateway`**: Veröffentlichen friert die gespeicherten Einstellungen als unveränderlichen Stand ein (`inquiry_form_publications`); der Worker überträgt ihn signiert (`forms.publish`, stabile `operationId`) an das Gateway, das ihn idempotent speichert und mit der Formulardefinition ausliefert. Das Widget lädt Texte und Stile zur Laufzeit und fällt sonst auf das eingebaute Formular zurück; eine Danke-Seite öffnet sich nach dem GTM-`eventCallback` (höchstens 2 s). Felder und Einsendeversion bleiben 1 bis FORM-03; der Bereich Code folgt mit FORM-05, weil erst dort mehrere Formulare eigene Einbettcodes brauchen. Abnahme: Vertrags- und Gatewaytests (gefälschte Quittung, Wiederholung), Widget mit und ohne veröffentlichten Stand, Webseiten-Einbettung unverändert.
- [x] **FORM-03 — `feat: build contact form fields`**: Tab Formular: Elemente ziehen oder per Pfeiltasten-Buttons sortieren (mit Ansage), bearbeiten (Beschriftung, Platzhalter, Pflichtfeld, ganze oder halbe Zeile), entfernen, entfernte Felder sowie Überschrift, Etikette und Absatz hinzufügen, drei vorgefertigte Layouts. Vorname, Nachname, E-Mail und Veranstaltungsdatum bleiben Pflicht, weil der Eingang Kontakt und Event daraus bildet. Core, Gateway und Widget prüfen das Layout; Einstellungen ohne Layout zeigen die bisherige Webseite. Abnahme: Komponenten- (Baukasten, Widget), API- und Gatewaytests, Chromium mit axe in hell/dunkel bei 1280 und 390.
- [x] **FORM-04 — `feat: map custom contact form fields`**: Eigene Felder (Text, Auswahl, Checkbox, Mehrfachauswahl, höchstens zehn) im Baukasten anlegen; das Widget sendet `submission.custom`, das Gateway reicht die Antworten typtreu weiter, der Core übernimmt nur veröffentlichte Felder und Möglichkeiten und speichert sie als Zeilen der Eventbeschreibung und in der Originalanfrage. Ein eigenes Event-Datenmodell „Eigene Felder“ folgt mit dem Event-Ticket B04. Abnahme: Schema-, Gateway-, Eingangs-, API-, Komponenten- und Chromium-Tests.
- [x] **FORM-05a — `feat: run several contact forms`**: Formulare anlegen, duplizieren, archivieren und wiederherstellen (Migration `0104`, Audit); eigene öffentliche Kennung je Formular, die das Gateway ab dem ersten veröffentlichten Stand ausliefert und annimmt; Widget-Option `formId`; Bereich Code mit Einbettcode und konfigurierbaren Adressen. Abnahme: API-, Gateway-, Widget-, Komponenten- und Chromium-Tests.
- [x] **FORM-05b — `feat: split contact forms into steps`**: Element „Neuer Schritt“ im Baukasten (höchstens zehn, jede Seite mit Feld); das Widget zeigt einen Schritt mit Fortschrittsbalken, prüft je Schritt, springt beim Senden zum ersten Fehler und sendet unverändert. Abnahme: Regel-, API-, Komponenten- und Chromium-Tests mit Bildschirmfotos.
- [x] **FORM-05c — `feat: prefill and condition contact form fields`**: Das Widget füllt Felder aus den Parametern der Seitenadresse vor (geprüfte Werte, Liste im Bereich Code); Felder und eigene Felder können von einer früheren eigenen Auswahl abhängen, ausgeblendete Felder werden weder geprüft noch gesendet, der Core verwirft solche Antworten. Abnahme: Regel-, Eingangs-, API-, Komponenten- und Chromium-Tests.

## Nutzauftrag 25.11.2026 (UI wie Bookitup, Laufzeitabgleich)

Grundlage: [Laufzeitabgleich](docs/bookitup-parity/ui-runtime-2026-11-25.md).
Vom Betreiber gewählt: Gestaltungswerte, Eventliste, Notizen bearbeiten,
Dokumentübersicht, Eventakte. Dokumenteditor, Mail zweispaltig und
Gesamtrahmen bleiben vorerst aus.

- [x] **UI-BKP-01 — Bookitup-Palette und Grundbausteine:** Nunito Sans lokal,
      14-px-Fließtext, helle Fläche `#fbfbfb` mit weißen Karten, ein Blau
      (`#1d5191`) für Links, Primäraktion und Fokus, helle Navigation, Bookitups
      Statusfarben, Kartenradius 10, Feldradius 4, kleine graue Feldbeschriftungen,
      Dialoge mit Verlaufsstreifen; Formulargruppen ohne eigenen Rahmen. Grautöne
      unter WCAG AA sind abgedunkelt, Tippflächen bleiben 44 px. Hell und dunkel.
      Commit `style: adopt the Bookitup palette, type and base components`.
- [x] **UI-BKP-02 — Eventliste wie Bookitup:** graue Monatsbänder, weiße
      Karten mit Schatten und 5-px-Statusbalken, Datumsblock mit Trenner,
      Eventart nur wenn gesetzt, Ort mit Pin; Bearbeiten/Duplizieren im
      ⋯-Zeilenmenü statt als Symbole. Filterspalte als helle Kontextspalte mit
      Markierungsbalken; Buchungsstatus als Mehrfachauswahl (URL `statuses`,
      clientseitig), Annulliert und Nicht verfügbar standardmäßig aus; ein alter
      `status`-Link wählt genau diesen Status. **Tests:** Component (Filter,
      Menü, Fokus, Schnellfilter), E2E (neuer Listen-Look hell/dunkel mit axe,
      Statusauswahl, 390 px; Auth-Ablauf angepasst).
      Commit `feat: shape the event list like bookitup`.
- [x] **UI-BKP-07b — Neue Mail im Lesebereich:** „Neue Mail schreiben“ im
      Bereich „E-Mails“ öffnet den bestehenden Editor eingebettet im Lesebereich
      statt als modalen Dialog (ohne Abdunklung und Verlaufsstreifen); die
      gewählte Mail tritt so lange zurück. Escape schließt, der Fokus kehrt zum
      Knopf zurück. Aus „Dateien“ bleibt es der Dialog. **Tests:** Component
      (Platz im Lesebereich, nicht modal, Escape, Fokus), E2E (eingebettet neben
      der Liste, axe, Escape).
      Commit `feat: compose event mails inline like bookitup`.
- [x] **UI-BKP-09 — Dateibibliothek in den Einstellungen:** „Dateien“ ist
      kein Hauptmenüpunkt mehr (wie Bookitup); die Bibliothek steht unter
      Einstellungen → Dokumente → „Dateibibliothek“ (`#settings-files`, die alte
      Adresse `#files` führt weiter dorthin). Die doppelte Liste der
      Geschäftsdokumente auf dieser Seite entfällt; Dokumente gibt es nur noch
      unter „Dokumente“. Der Link „Dateibibliothek öffnen“ im Event zeigt auf die
      neue Adresse. **Tests:** Component (Navigation, Einstellungsgruppen, eine
      Seitenüberschrift, keine Dokumentliste), E2E (Dokumentabläufe auf
      `#documents`, alte Adresse zeigt die Bibliothek).
      Commit `feat: move the file library into the settings`.

- [x] **UI-BKP-10 — Dokumente aus der Übersicht öffnen:** Der Dokumentname in
      der Übersicht führt wie bei Bookitup ins Event (`?doc=<id>#event-<id>`):
      Die Akte öffnet direkt „Dateien“, ein bearbeitbarer Entwurf öffnet seinen
      Editor, ein fertiges Dokument wird markiert und fokussiert. Ein unbekanntes
      oder ungültiges `doc` ändert nichts; andere Eventlinks lassen `doc` fallen.
      Die Event-Pille führt weiter nur ins Event. **Tests:** Component (Linkziel,
      Entwurf öffnet Editor, fertiges Dokument fokussiert, unbekannt, Akte in
      Dateien), E2E (Linkziel).
      Commit `feat: open documents from the overview in their event`.

- [x] **UI-BKP-11 — Brutto/Netto je Dokument:** Wie bei Bookitup gibt es im
      Dokumenteditor einen Brutto/Netto-Schalter für das ganze Dokument (im
      Balken „Positionen“) statt eines Schalters je Position. Umschalten rechnet
      jeden Einzelpreis und einen Euro-Rabatt exakt in Cent um (kaufmännisch
      gerundet), damit die Summen gleich bleiben; ein Hinweis nennt die
      mögliche Cent-Rundung. Neue freie Positionen folgen der Dokumentbasis,
      Katalogprodukte werden beim Einfügen in sie umgerechnet; ein nicht
      umrechenbarer Katalogpreis wird mit Hinweis abgelehnt. Ältere Entwürfe mit
      gemischten Positionen zeigen einen Hinweis, bis eine Basis gewählt wird.
      Datenmodell und PDF bleiben je Position. **Tests:** Unit (Umrechnung,
      Rundung, Überlauf), Component (Schalter, Umrechnung inkl. Euro-Rabatt,
      neue Position, Katalog, gemischter Entwurf, gespeicherte Netto-Basis),
      E2E (Angebotsablauf).
      Commit `feat: switch gross and net once per document`.

- [x] **DOC-VALID-0 — Angebote ohne Gültigkeit:** „Gültigkeit in Tagen“ erlaubt
      0 = ohne Gültigkeit (Editor und Dokumentvorlage, mit Hinweis am Feld). Ein
      solches Angebot druckt keine Zeile „Gültig bis“, speichert kein
      `valid_until` und läuft nie ab. Migration 0083 erweitert die beiden
      CHECK-Regeln auf 0–365 (nur Erweiterung, keine Datenänderung); negative
      Werte bleiben abgewiesen. **Tests:** Integration (0 Tage: kein Datum,
      keine PDF-Zeile, kein Ablauf; −1 abgewiesen), Component (Feldgrenzen 0–365
      mit Hinweis).
      Commit `feat: allow offers without a validity period`.

- [x] **MAIL-SUBJ-01 — Sprechende Betreffzeilen für Dokumentmails:** Statt
      „Dokument AN-…“ schlägt der Versanddialog „Angebot für <Event> am <Datum> –
      <Nummer>“ vor (Art inkl. Schlussrechnung, Eventname und -datum aus der Akte;
      fehlende Teile entfallen). Der Betreff bleibt im Formular frei änderbar,
      eigene Formulierungen wie „Fotobox-Angebot …“ gehen über die Mailvorlagen.
      **Tests:** Component (alle Fallbacks, Dialog ohne Event).
      Commit `feat: suggest friendlier subjects for document mails`.

- [x] **INQUIRY-INFO-02 — Mehr in Anfrage-Benachrichtigungen:** Telegram und
      E-Mail nennen zusätzlich andere aktive Events am Tag (je Status), einen
      bekannten Kontakt mit früheren Events und „Antwort in der App“
      (`?mail=new` öffnet die Akte in „E-Mails“ mit dem Editor); der
      Antwort-Mail-Betreff nennt das Datum. **Tests:** Unit (Zeilen, Kurzweg ohne
      Datenbank), Integration (Tag, bekannter Kontakt ohne Groß-/Kleinschreibung,
      eigenes Event ausgenommen, Links), Component (Akte öffnet den Editor).
      Commit `feat: tell more in inquiry notifications`.

- [x] **FEED-02 — Kalender-Abos filtern und ausführlicher:** Abos filtern nach
      Buchungsstatus (Vorgabe ohne Annulliert/Nicht verfügbar, auch für
      bestehende Abos) und Eventarten; Termine nennen immer die Uhrzeit, auf
      Wunsch Ansprechpartner mit Telefon/Mobil/E-Mail, die zehn neuesten Notizen
      und Paket. Migration 0084 (Spalten mit Vorgaben und CHECK-Regeln).
      **Tests:** Integration (Vorgabefilter, Eventart, Kontakt, Notizen, Zeit,
      fremde Eventart 404), Component (Formular, Zusammenfassung, mindestens ein
      Status).
      Commit `feat: filter calendar feeds and fill their entries`.
- [x] **UI-NATIVE-01 — Formulardialoge nativ:** Event anlegen, Kontakt,
      Produkt, Ressource, Produktwahl und Position entfernen nutzen
      `<dialog>` mit `showModal()` über die gemeinsame Hülle `ModalDialog`
      statt eigener Fokusfalle und Backdrop-`div`; `aria-modal` an nativen
      Dialogen entfällt. Escape und Außenklick schließen nur ohne laufendes
      Speichern; ein Dialog auf verborgener Seite verlässt den Top Layer;
      Fokus, den der Aufrufer beim Schließen setzt, wird nachgeholt.
      **Tests:** Component (nativer Dialog, Escape, Außenklick per
      Koordinaten), E2E (Fokusrückgabe, Seitenwechsel, Tab bleibt aus der
      inerten Seite, Hell/Dunkel).
      Commit `refactor: use native modal dialogs for the forms`.
- [x] **UI-NATIVE-02 — ⋯-Menüs als native Popover:** Eventkarten-Menü,
      Produkt- und Vorlagenaktionen sowie das Positionsmenü im Dokumenteditor
      sind `popover="auto"` mit Ankerpositionierung (`popover-menu.ts`, Klasse
      `popover-menu`) statt eigener Außenklick-Logik. Der Browser schließt bei
      Klick daneben und Escape und hält genau ein Menü offen; der Zustand
      folgt über das `toggle`-Ereignis, Fokus, der das Menü verlässt, schließt
      es. **Tests:** Component (Helfer mit/ohne Popover, Escape, eine Zeile
      offen), E2E (Vorlagenmenüs hell/dunkel bei 320/1280, Eventkarten-Menü).
      Commit `refactor: open the row menus as native popovers`.
- [x] **UI-BKP-12 — Kontaktliste wie Bookitup:** Ab 1024 px steht links neben
      der Leiste die Kontextspalte mit Titel „Kontakte“, Plus, gefülltem
      Suchfeld und CSV-Export; die Liste ist eine Tabelle Name · E-Mail ·
      Telefonnummer mit abwechselnden Zeilen und einem ⋯-Menü („Bearbeiten“).
      E-Mail und Nummer stehen selbst als Links da. In der globalen Suche und
      schmal bleibt die Spalte eine Werkzeugleiste über der Liste.
      **Tests:** Component (Spalte, Menü, Fokusrückgabe, Links), E2E (Spalte
      neben der Leiste, Tabelle ohne Überlauf, Suche mit Eventspalte,
      Hell/Dunkel bei 1280/390).
      Commit `feat: list contacts in a bookitup table with a context column`.
- [x] **UI-BKP-13 — Kontaktakte wie Bookitup:** Die geöffnete Akte beginnt
      mit der Brotkrume „Kontakte / Name“ (zurück zur Liste, Name „Kontakte –
      Kontakt-Details schließen“); die übrigen Zeilen treten zurück. Darunter
      weiße Karten: Kontakt mit Stift oben rechts (öffnet den Dialog), die
      direkte Bearbeitung (EDIT-01 unverändert) und „Events“ mit den Reitern
      „Chronologisch“ (datiert, aufsteigend) und „Ohne Datum“. Notizen,
      Aufgaben, Dateien und Mails je Kontakt gibt es noch nicht; sie werden
      nicht vorgetäuscht. **Tests:** Component (Brotkrume, Stift, Reiter,
      Aktionsstufen), E2E (Akte ohne Überlauf, Hell/Dunkel).
      Commit `feat: open the contact record like bookitup`.
- [x] **PERF-MENU-01 — Zeilenmenüs leicht halten:** Nach UI-NATIVE-02 lagen
      500 Eventkarten/Kontakte lokal ~120 ms über dem Ausgangswert und rissen
      in CI zweimal das 2-s-Budget. Ein Ankername je Menü-Hülle per
      `anchor-scope` statt Inline-Stilen je Zeile, und nur das offene Menü
      rendert seine Einträge – genauer: ein Menü existiert nur, solange es
      offen ist (`menuRendered`), öffnet sich beim Einhängen selbst und meldet
      Schließen über sein `toggle`-Ereignis; ein Druck auf den Auslöser eines
      offenen Menüs öffnet es nicht erneut. Die Kontakttabelle blendet Zeilen über
      React-Attribute statt `:has()`-Regeln aus. Lokal wieder auf
      Ausgangsniveau oder darunter (Events 0,78/0,84 s, Kontakte 0,61/0,66 s
      bei 390/1280; vorher 0,78/0,84 und 0,61/0,63). **Tests:** Component
      (keine Inline-Stile), E2E-Lastmessung.
      Commit `perf: keep row menus light in long lists`.
- [x] **PERF-MENU-02 — Seitenspalte ohne Volltextsuche im Baum:** Die
      Spalten von Kontakte und Ressourcen setzten den Seitenabstand über
      `.app-shell:has(… .contacts-context)`-Regeln, die ab 1024 px bei jeder
      Änderung alle Listen (500 Events, 500 Kontakte) durchsuchen; die
      Event-Lastmessung lag in CI bei 1280 px knapp über 2 s. Die Arbeitsfläche
      trägt jetzt `data-route`, die Regeln prüfen nur dieses direkte Kind;
      die Eventspalte prüft ihren Pfad nur über Kind-Kombinatoren
      (`main.app-shell` überwiegt zudem die gleich gewichtete Regel der
      eingeklappten Leiste).
      Lokal Events 1280 px 0,81 s (vorher 0,84–0,89). **Tests:** Component
      (Attribut), E2E-Lastmessung.
      Commit `perf: read the page column from the workspace route`.
- [x] **RES-BKP-01 — Ressourcen-Einstellungen wie Bookitup:** Nach Bookitups
      Bildschirmfotos vom 31.10.2026 führt Einstellungen → Ressourcen wieder
      zu einer eigenen Einstellungsseite (die Liste bleibt die Hauptseite
      `#resources`): Schalter „Ressourcen-Modul in Navigation ausblenden“
      (blendet nur den Menüpunkt aus, nie die offene Seite) und die Karte
      „Kategorien“ mit Plus, verschachtelbar („Innerhalb Kategorie“), je Zeile
      ⋯ mit Bearbeiten/Löschen. Migration 0085: `resource_categories`
      (eindeutige Namen je Mandant, Oberkategorie, Version), ein Trigger legt
      die Kategorie einer gespeicherten oder importierten Ressource an,
      `resource_settings.hide_navigation`; Umbenennen ändert die Ressourcen
      mit, Löschen nur ohne Verwendung und Unterkategorien; Audit.
      **Tests:** Integration (Bestand, Anlage per Ressource, Umbenennen,
      Version, Dublette, Zyklus, Löschregeln, CSRF, Schalter), Component
      (Baum, Schalter, Dialog, Fehler, Navigation), E2E (Seite hell/dunkel).
      Commit `feat: manage resource categories and the navigation switch`.
- [x] **RES-BKP-02 — Ressourcentyp und Liste wie Bookitup:** Jede Ressource
      ist ein Item, Set oder Case (Migration 0086, Vorgabe Item; ältere
      Clients ohne Typ behalten den gespeicherten). Der Dialog wählt den Typ
      mit Bookitups Erklärung und schlägt die verwalteten Kategorien vor
      (eine neue wird angelegt). Die Kontextspalte zeigt wie Bookitup Typ
      (Set/Case/Item) und Kategorie als Listen (Stift → Einstellungen) und
      „Archivierte anzeigen“ statt der Zustandsauswahl; Archivierte sind
      standardmäßig ausgeblendet. Die Tabelle beginnt mit dem Typ.
      **Tests:** Integration (Typ, Beibehalten, ungültiger Typ), Component
      (Listenfilter, Archiv, Typ-Hinweis, Kategorievorschläge, Ausfall der
      Kategorieliste).
      Commit `feat: type resources and filter them like bookitup`.
- [x] **RES-BKP-03 — Ressourcenakte wie Bookitup:** Der Name in der Liste
      öffnet `#resource-<id>`: die Kontextspalte nennt „Ressource / Name“ mit
      Details, Bestand und Planung, der Inhalt beginnt mit der Brotkrume
      zurück zur Liste. Details zeigt die Stammdaten (Stift öffnet den
      Ressourcendialog), Bestand die Stückzahl und die physischen Einheiten
      (planbar/stillgelegt), Planung je Event und Zeitraum Menge, Bestätigt
      (gebucht) oder Vorgemerkt und das Event mit Status als Link. Neue
      lesende Route `GET /api/v1/resources/:id/planning`; geplant wird weiter
      im Event. Abbildung, Zubehör/Alternativen/Produkte/Sets und geplante
      Lagerbewegungen folgen als eigene Slices. **Tests:** Integration
      (Einheiten, Planung je Event, abgelaufene Vormerkung, 401/404),
      Component (Öffnen, Kontextspalte, Stammdaten, Stift, Rückweg mit Fokus,
      Bestand, Planung, Fehler/Wiederholung, unbekannte Adresse).
      Commit `feat: open a resource record like bookitup`.
- [x] **RES-BKP-04 — Verknüpfungen der Ressourcenakte wie Bookitup:** Rechts
      neben dem Akteninhalt (schmal darunter) die Karten Zubehör, Alternativen,
      Verknüpfte Produkte, bei Set/Case Bestandteile (eigene Auslegung: Bookitups
      Bilder zeigen nur eine Item-Akte) sowie Verbaut in folgenden Cases und
      Bestandteil folgender Sets (umgekehrt gelesen). Das Plus öffnet die Auswahl
      wie „Zubehör hinzufügen“ (Suche, Typ, Kategorie, Häkchen, Speichern) und
      ersetzt die Karte. Migration 0087 `resource_links` (accessory/alternative/
      component, nie auf sich selbst) und `resource_products` (entfällt mit dem
      Produkt); Bestandteile nur bei Set/Case, keine Zyklen. Verknüpfungen sind
      Planungshinweise und reservieren nichts. **Tests:** Integration (ersetzen,
      umgekehrt lesen, Set/Case-Regel, Zyklus, unbekanntes Ziel, Produkt
      gelöscht, CSRF), Component (Karten, Auswahl, Filter, Fehler, Laden),
      E2E (Akte hell/dunkel 1280/390).
      Commit `feat: link resources and products like bookitup`.

- [x] **UI-BKP-14 — Ressourcen wie Bookitup:** „Ressourcen“ ist eine eigene
      Seite statt eines Kastens im Einstellungsrahmen (alte Hashes und der
      Einstellungslink führen dorthin). Ab 1024 px Kontextspalte mit Titel,
      Plus, Suche, Kategorie und Zustand; die Liste ist eine Tabelle Name ·
      Bestand · Kategorie · Zustand mit abwechselnden Zeilen, „Gesperrt“ rot.
      Die zugängliche Zeilenzeile bleibt unverändert. Bookitups Ressourcenmodul
      ist im Konto per Testphase gesperrt; Typ (Set/Case/Item) und
      Kategorienverwaltung fehlen im Datenmodell und werden nicht vorgetäuscht.
      **Tests:** Component (Gliederung, Hauptnavigation), E2E (Spalte,
      Tabelle, Verlauf über alte und neue Hashes, Hell/Dunkel).
      Commit `feat: give resources a bookitup page of their own`.
- [x] **UI-BKP-15 — Ressourcen in der Eventakte als Karten:** Status, Termin
      und jede Einheit stehen als weiße Karten (Bookitups Kartensprache);
      Pufferzeile gedämpft, Verfügbarkeit als farbige Pille (frei grün,
      Vormerkung orange, belegt/gesperrt rot, „erneut prüfen“ grau), Texte und
      Abläufe unverändert. Bookitups eigener Ressourcenreiter ist im Konto per
      Testphase gesperrt (B07); es wird kein Layout nachgebaut, nur die
      Gestaltung angeglichen. **Tests:** Component (Pillenzustand, veraltet
      nach Änderung), E2E (Zuweisung, Hell/Dunkel).
      Commit `style: show event resources as bookitup cards`.
- [x] **UI-BKP-08 — Gesamtrahmen wie Bookitup:** eingeklappte Navigation als
      60-px-Symbolleiste mit feiner Linie; ab 1024 px steht die Eventfilter-Spalte
      als helle, volle Höhe direkt neben der Leiste und scrollt für sich, mit
      Kopf „Events“ (22/600), Plus und „Entfernte Events anzeigen“; die
      h1 im Kopf bleibt für Screenreader. Ab 1280 px gilt das ebenso für die
      Dokumentfilter. Die Regeln greifen nur für die sichtbare Seite.
      **Tests:** E2E (Leistenbreite, Spaltenlage und -höhe, Titel und Plus in
      der Spalte, h1 verborgen; Dokumentspalte), Component (eine Seitenüberschrift).
      Commit `feat: frame the workspace like bookitup`.
- [x] **UI-BKP-07a — E-Mails zweispaltig:** Im Bereich „E-Mails“ der Akte
      steht links die kompakte Liste (Betreff fett, Empfänger und Datum), rechts
      ein Lesebereich mit Betreff, An/CC, Datum, Status und dem gespeicherten
      Klartext der Mail (HTML wird nie gerendert). Laden über die bestehende
      Route `GET /api/v1/mail/messages/:id`; ein Fehler bietet „Erneut laden“,
      eine späte Antwort einer früher gewählten Mail wird verworfen. Der
      eingebettete Editor folgt getrennt. **Tests:** Component (Öffnen, Klartext,
      CC, Fehler und Wiederholung, falsche Form, späte Antwort), E2E
      (Zwei-Spalten-Ansicht hell/dunkel).
      Commit `feat: read event mails in a bookitup reading pane`.
- [x] **UI-BKP-06b — Editorkopf wie Bookitup:** Brotkrume „Dateien /
      Angebot bearbeiten“ statt „Schließen“ (der Knopf heißt für Screenreader
      „Dateien – Bearbeitung schließen“), rechts „Vorschau“ als blaue
      Hauptaktion, gesperrt solange ungespeichert; die Vorschau unten bleibt mit
      ihrem Hinweis. **Tests:** Component (Kopf, Vorschau aktiv/gesperrt),
      Editorabläufe angepasst.
      Commit `feat: give the document editor bookitup's breadcrumb head`.
- [x] **UI-BKP-06a — Dokumenteditor: Bookitup-Optik:** jede Position als
      graue Karte ohne Rahmen (Radius 10), „Positionen“ als dunkler Balken,
      Netto, Umsatzsteuer und Gesamtbetrag als rechtsbündiger Summenblock mit dem
      Gesamtbetrag zuletzt, größer und über einer Linie. Nur Oberfläche; Aufbau
      mit Vorschau-Kopf und Brotkrumen folgt getrennt. **Tests:** Component
      (Summenblock), bestehender Editorablauf mit axe hell/dunkel.
      Commit `style: give the document editor bookitup's cards and totals`.
- [x] **UI-BKP-05b — „Dateien“ der Akte wie Bookitup:** Dokumentkarten und
      Bibliotheksdateien als weiße Karten mit 18/700-Titel, Erklärtexte klein und
      leise, Status als getöntes Etikett neben der Nummer, Dokumentaktionen als
      ruhige Textaktionen statt einer Reihe gerahmter Knöpfe (44-px-Ziele
      bleiben). Die ⋯-Menüs der Event- und Dokumentliste zeigen ein gezeichnetes
      Punktsymbol statt eines Textzeichens. Kein Verhalten geändert.
      **Tests:** Component (Status-Etikett), bestehende Abläufe unverändert grün.
      Commit `style: align the record's file cards with bookitup`.
- [x] **UI-BKP-03b — Akte: Farben wie Bookitup:** Logbuch-Marker farbig
      (Anlage/Website-Anfrage in Akzentblau, Statuswechsel in der Farbe des neuen
      Status, z. B. grün für Gebucht), Statusauswahl mit farbigem Punkt, der der
      aktuellen Wahl folgt, aktueller Aktenbereich mit 5-px-Markierung statt
      Rahmen. **Tests:** Component (Logbuch-Attribute, Statuspunkt folgt der
      Auswahl), E2E (Markerfarben, Punkt, Markierung).
      Commit `style: colour the record logbook and status like bookitup`.
- [x] **UI-BKP-03 — Eventakte wie Bookitup (Aufbau):** Ab 64rem links die
      Aktenspalte mit Kopf (Datum, Titel, Status, Ort), den Bereichen
      untereinander und „Event duplizieren“ (blau) / „Event löschen“ (rot) als
      Textlinks darunter; das Aufklappmenü „Weitere Eventaktionen“ entfällt. Unter
      64rem stehen die beiden Links unter dem Arbeitsbereich statt oben. Details
      als Kartenraster: Felder links (Zeitplan), Allgemein (Status), Notizen und
      Logbuch in der Mitte, Kontakt und Ort rechts als Schattenkarten ohne
      Aufklapptitel; die doppelte Nur-Lese-Liste „Allgemein“ entfällt, der Stift
      „Stammdaten bearbeiten“ sitzt im Kartenkopf. Kontaktlinks als 44-px-Zeilen
      (H042). Die geöffnete Akte liegt auf der Fläche statt in der Listenkarte.
      **Tests:** Component (Aktionen am Fuß, Löschen als roter Link), E2E (neuer
      Akten-Look 1440/1024/390 hell/dunkel mit axe, Spaltenreihenfolge,
      Kontaktzeilen; Inline-Ablauf angepasst).
      Commit `feat: shape the event record like bookitup`.
- [x] **UI-BKP-04 — Notizen wie Bookitup bearbeiten:** Das Plus im Kartenkopf
      öffnet den Editor; jede Notiz zeigt Zeitpunkt (fett) und Verfasser, einen
      Bearbeiten-Stift, den Text in grauer Box und darunter rot „Event-Notiz
      löschen“. Auch ältere Notizen sind bearbeitbar: neue Route
      `PUT /api/v1/events/:id/notes/:noteId`, Zeitpunkt und Verfasser bleiben,
      „· bearbeitet“ zeigt die Änderung; Migration 0082 (`updated_at`,
      `updated_by`, Audit `event_note.updated`). **Tests:** Integration
      (Bearbeiten, leer, CSRF, unbekannt, gelöscht, Audit), Component (Plus,
      Bearbeiten, Abbrechen, Löschen), E2E (Ablauf mit Screenshots).
      Commit `feat: edit event notes like bookitup`.
- [x] **UI-BKP-05 — Dokumentübersicht wie Bookitup:** Filterspalte mit
      gefülltem Suchfeld, Dokumentart als Einzelauswahl in Listenzeilen, Status
      als Segmentschalter; Tabelle flach mit Zebra und 2-px-Kopflinie, Frist als
      farbiges Etikett („Gültig bis …“/„Fällig …“: grau laufend, grün
      angenommen/bezahlt, rot abgelaufen/überfällig), Event als Pille mit
      Statuspunkt, Zeilenaktionen (PDF, Im Event öffnen) im ⋯-Menü als natives
      Popover mit Anker-Positionierung. `include=metadata` liefert dafür
      zusätzlich `eventStatus`, `offerStatus`, `validUntil`, `offerExpired`.
      „Dateien“ der Akte und der Dialog „Vorlage wählen“ folgen getrennt.
      **Tests:** Integration (neue Felder, Ablauf am Tagesende), Component
      (Etikett-Töne, Pille, Popover, Filterknöpfe, kaputte Felder), E2E (Look
      hell/dunkel mit axe, Menü unter dem Knopf, 390 px; Auth-Ablauf angepasst).
      Commit `feat: shape the document overview like bookitup`.

## Aktueller Nachtrag: Bookitup-Parität (22.10.2026)

- [x] **WIDGET-GTM-01 — `feat: report sent inquiries to the tag manager`**: Nach bestätigtem Eingang (202) pusht das Anfrage-Widget genau einmal `anfrage_gesendet` mit Formular-ID, -Version und Seitenpfad in `window.dataLayer`, ohne Formularangaben oder Einsendungs-ID. Bei Ablehnung, Konflikt, Ratenbegrenzung, Serverfehler, Zeitüberschreitung und fehlgeschlagenem Retry nichts; Trackingfehler bleiben still. Kein gtag, kein Consent im Widget. Abnahme: Komponententests für Erfolg, fehlendes/werfendes dataLayer und alle Fehlerfälle.

- [x] **DOC-OPTION-01 — `feat: support optional document positions`**: Positionen in Dokumententwürfen als optional markieren. Im PDF „Optional:“ vor dem Titel und bei der Summe einen Hinweis anzeigen; optionale Positionen samt Rabatten und Steuern nicht in Netto-, Steuer- oder Bruttosummen aufnehmen. Auswahl und Infotexte speichern, in Folgebelegen erhalten und bestehende finale PDFs unverändert lassen. Abnahme mit gemischten Steuersätzen und Rabatten, Preisen, Vorschau/PDF, Mandanten- und Versionsschutz und fehlenden regulären Positionen.

- [x] **DOC-ORDER-02 — `fix: announce repeated position moves`**: Beim Sortieren jede Bewegung auch bei wiederholtem identischem Ausgangs- und Zielplatz für Screenreader ankündigen. Bestehende Maus-, Tastatur- und Touchbedienung sowie Speicherverhalten erhalten.

- [x] **DOC-ORDER-01 — `feat: reorder document positions`**: Positionen im Dokumententwurf per Drag-and-drop und zugänglichen Aktionen für Tastatur und Mobilgeräte sortieren. Zugehörige Infotexte bleiben an der Position; Änderungen werden nach Speichern und Neuladen in Vorschau und PDF in derselben Reihenfolge ausgegeben. Bestehende freie Textzeilen, Eingaben, Summen und Versionierung erhalten. Abnahme mit synthetischen Daten auf Desktop und Mobil.

- [x] **DOC-TEXT-02 — `feat: attach product information to document positions`**: Produktbeschreibungen beim Einfügen als bearbeitbaren Infotext derselben Position übernehmen, analog Bookitup. Der Text wird mit der Position gespeichert, gelöscht und in Folgebelege kopiert und erscheint unter dem Positionsnamen im PDF. Bestehende freie Textzeilen und finale PDFs erhalten; Preise und Summen unverändert. Abnahme mit synthetischen Daten, mehreren Produkten, Speichern, Neuladen und Folgebelegen.

- [x] **DOC-REV-01 — `feat: revise finalized offers`**: Abgeschlossene, versandte oder angenommene Angebote über einen verknüpften neuen Entwurf bearbeiten. Vorgänger-PDF, Nummer, Annahme und bestehende Folgebelege bleiben erhalten; die neue Fassung erhält erst bei Finalisierung eine eigene Nummer. Abnahme mit synthetischen Daten: Herkunft und Reihenfolge, sichere wiederholte Anlage, Mandantenschutz und unveränderte Originalbytes. Rechnungen werden separat behandelt.

- [x] **DOC-TEXT-01 — `feat: add editable document information rows`**: Infotextzeilen in Dokumententwürfen anlegen, bearbeiten und speichern; Reihenfolge in Vorschau, PDF und Folgebelegen erhalten. Ohne Preise, Steuergruppen oder Positionsnummer; alte Leistungszeilen bleiben kompatibel. Nur Infotext reicht nicht zum Finalisieren. Abnahme mit synthetischen Daten einschließlich gemischter Zeilen, escaped Text, Summen und bestehender finaler PDFs. Vorlagen folgen separat.

- [x] **DOC-PRINT-02 — `fix: keep position heading on one line`**: Im PDF-Positionsraster die Überschrift „Pos.“ ohne Umbruch darstellen. Mit und ohne Positionsnummern, langen Preisen und mehrseitigem synthetischem Chromium-PDF prüfen; Dokumentwerte und bestehende finale PDFs bleiben erhalten.

- [x] **DOC-PRINT-01 — `feat: align offer print layout`**: Angebotsvorschau und neu erzeugte PDFs an die vom Nutzer bereitgestellte Bookitup-Vorlage angleichen: kompakte Typografie, lesbares Positionsraster ohne Rabattspalte und konfigurierbare Geschäftsfußzeile. Nichtnull-Rabatte und exakte Summen bleiben sichtbar; vorhandene finale PDFs bleiben unverändert. Abnahme mit fiktiven Daten: Vorschau und PDF, Rabatt/kein Rabatt, mehrseitige Dokumente, Speicherung/Leerwerte und Zugriffsschutz prüfen. Separate Infotext-Positionen, Nettoauswahl und vollständige Bookitup-Rabattbedienung folgen später.

- [x] **DOC-PRODUCT-01.2 — `style: align document position actions`**: Im Dokumenteditor die bestehende Entfernen-Aktion auf breiten Positionszeilen neben den Eingabefeldern ausrichten; auf schmalen Ansichten bleibt sie darunter. Bedienung, Tastaturreihenfolge und mindestens 44 px Touchfläche erhalten. Abnahme: bestehende Chromiumprüfung mit synthetischen Daten für breite und schmale Ansichten in beiden Themes, ohne Überlauf oder Überlappung.

- [x] **CI-DOC-UX-04 — `test: follow separate document editor`**: Den bestehenden Browserablauf für Angebotsentwürfe auf die eigene Editoransicht umstellen und alle fachlichen Prüfungen erhalten. Abnahme: Chromium-Ablauf mit synthetischen Daten läuft ohne Zugriff auf den ausgeblendeten Listenbereich.

- [x] **DOC-UX-04 — `feat: open document editor in separate view`**: Den bestehenden Entwurfseditor in der Eventakte als eigene, übersichtliche Ansicht statt innerhalb der Dokumentzeile öffnen. Zurückführung, bestehende Speicher- und Konfliktschutzregeln, Fokus sowie alle unterstützten Dokumentarten und mobile Bedienung erhalten. Abnahme: Öffnen, Rückkehr ohne Verlust, Fehler- und Dirty-Zustände sowie Desktop-/Mobilansicht prüfen. Keine Änderung der Dokumentlogik.

- [x] **DOC-UX-04.1 — `style: compact the document editor header`**: Im Dokumenteditor der Eventakte bleiben der Dokumenttitel und die kurze Schließen-Aktion auch mobil nebeneinander. Der Titel darf umbrechen. Abnahme mit synthetischem Rechnungsentwurf in Chromium bei 320, 390 und 1440 px in beiden Themes: Touchfläche mindestens 44 × 44 px, kein horizontaler Überlauf, Fokusrückgabe nach Schließen per Tastatur. Zusätzlich bei 320 px den längsten Titel „Auftragsbestätigung bearbeiten“ und die Fokusrückgabe prüfen.

- [x] **BKP013.2 — `style: arrange event details in reference columns`**: Die bestehende Eventübersicht auf breiten Ansichten mit Eventdaten, weiteren Details und rechts separierten Kontakt-/Ortskarten anordnen; auf schmalen Ansichten in sinnvoller Reihenfolge stapeln. Bestehende Aktionen, Entwürfe, Autosave und Bereichsnavigation unverändert erhalten. Keine Aufgabenfunktion vortäuschen.

### Betreiberauftrag 04.11.2026: Anfragebenachrichtigung

- [x] **FORM-ERROR-01 — `fix: show inquiry validation errors at each field`**: Öffentliche Formulareingaben vor dem Versand mit konkreten, zugänglich zugeordneten Feldmeldungen prüfen, insbesondere Telefonnummern nach dem bestehenden Serverformat. Fehler auf Mobilgeräten sichtbar markieren, beim Korrigieren aktualisieren und den ersten Fehler fokussieren. Empfangsbestätigung, Servervalidierung und idempotente Wiederholung ungeklärter Sendungen unverändert erhalten.

- [x] **TG-DETAIL-01 — `feat: send detailed inquiries to Telegram topics`**: Administratoren können optional eine Telegram-Topic-ID hinterlegen; ohne ID bleibt die bestehende Zustellung erhalten. Neue Website-Anfragen senden alle verfügbaren Formularfelder als begrenzten Klartext an das konfigurierte Ziel. Mandanten- und Geheimnisschutz, Wiederholungen und bestehende Einstellungen bleiben erhalten; Migration, API, Worker und Oberfläche gemeinsam prüfen.

- [x] **TG-DIAG-01 — `fix: diagnose and retry Telegram notification failures`**: Worker-Logs erhalten ausschließlich feste Fehlerkategorien und numerischen Telegram-HTTP-/Fehlercode, niemals Tokens, Chat-IDs, URLs, Antworttexte oder Eingabedaten. Nach erfolgreichem Speichern neuer Zugangsdaten werden fehlgeschlagene, ungesperrte und nicht abgeschlossene Jobs tenant-isoliert sofort wiederholbar; laufende sowie zugestellte oder verworfene Jobs bleiben unberührt. Fehlerklassifikation, Log-Redaktion, Wiederholbarkeit und Parallelität gezielt testen und den Betriebsweg dokumentieren.

- [x] **INQUIRY-WAKE-01 — `fix: promptly process newly received inquiries`**: Nach erfolgreichem Gateway-Empfang den bereits aktivierten automatischen Optionstakt unmittelbar anstoßen, ohne laufende Takte zu überlappen oder einen Anstoß zu verlieren. Deaktivierung, idempotente Übernahme, dauerhafte Eingänge und Fehlerwiederholung bleiben unverändert; keine bestehenden echten Anfragen erneut übernehmen.

- [x] **CI-PARALLEL-01 — `ci: run browser checks alongside quality`**: Browserprüfungen und alle übrigen Qualitätsprüfungen in unabhängigen CI-Jobs ausführen; beide müssen erfolgreich sein, bevor Images veröffentlicht werden. Lokal bleibt `pnpm check` vollständig, Coverage und Artefakte bleiben erhalten. Die tatsächlich erzielte Laufzeit erst nach störungsfreier CI messen.

- [x] **CI-NOTIFY-01 — `test: include telegram in settings navigation count`**: Die bestehende Chromiumprüfung des Dokumentlayouts zählt auch den neuen Telegram-Einstellungsbereich; responsive und themenbezogene Prüfungen bleiben erhalten.

- [x] **NOTIFY-01 — `feat: notify about website inquiries via telegram`**: Administratoren können Bot-Token und Chat-ID in den Einstellungen sicher hinterlegen und entfernen. Neue, dauerhaft lokal angenommene Website-Eingänge erzeugen eine neutrale Telegram-Benachrichtigung über eine beständige Warteschlange; bestehende Eingänge werden nicht nachträglich versendet. Geheimnisse, Mandantentrennung, CSRF und Eingangsverarbeitung schützen; Ausfälle dürfen keine Anfrage verlieren. Zustände, Wiederholungen und Einrichtungsweg gezielt testen und dokumentieren.

- [x] **CI-MAIN-01 — `fix: handle release-sized coverage diffs`**: Changed-Code-Coverage muss den vollständigen 6,6-MB-Merge-Diff ohne Node-ENOBUFS auswerten; Grenzen und Fehler bei fehlender Coverage bleiben unverändert.

### Betreiberauftrag 03.11.2026: Dokumenterstellung an Bookitup angleichen

- [x] **CI-LOCAL-80 — `test: check coverage locally before push`**: Globale und geänderte Coverage auf 80 % setzen; vor dem Push Build und Qualitätsprüfung samt geänderter Coverage gegen die Zielbasis lokal ermöglichen, ohne den Git-Index zu verändern. Fehlende Coverage und unberücksichtigte neue Quelldateien müssen Fehler bleiben.

- [x] **DOC-PLAN-01 — `docs: map document creation paths`**: Die vorhandenen dokumentbezogenen Erstellungswege und Schutzregeln als Grundlage für den Bookitup-ähnlichen Dokumentdialog und die Folge-Slices dokumentieren; keine zusätzlichen Dokumentaktionen vortäuschen.

- [x] **DOC-UX-03 — `feat: select event offer in a dialog`**: Den bestehenden Angebotsweg in einen zugänglichen, kompakten Auswahldialog mit Eventkontakt und Vorlage/Blanko überführen. Weitere Dokumentarten erst anbieten, wenn ihre tatsächlichen Erstellungswege vollständig bedienbar sind. Tastatur, Mobilbreite, Fehler, unklare Antworten und Fokus-Rückkehr erhalten.

- [x] **CI-DOC-01 — `test: cover offer dialog dismissal`**: Dialog-Abbruch, Escape und Fokus-Rückkehr sowie die Sperre während laufender Anlage gezielt prüfen; bestehende Abdeckungsschwellen beibehalten.

- [x] **DOC-CREATE-02 — Quellengebundene Dokumentarten**: Für Auftragsbestätigung, Anzahlungs-, Schluss- und Standardrechnung sowie Korrektur zulässige Quellbelege und Versionen im Dialog auswählen. Bestehende Status-, Mandanten-, CSRF-, Nummern- und Unveränderlichkeitsschutzregeln erhalten; Gutschrift als vorhandene Korrekturrichtung behandeln. Freie, von Quelldokumenten unabhängige Anlage erfordert eigene fachlich vollständige Slices statt Umgehung bestehender Regeln.

- [x] **DOC-CREATE-02.1 — `feat: select source offer for order confirmation`**: Den Event-Dokumentdialog um die Auswahl „Auftragsbestätigung“ erweitern. Nur finalisierte, angenommene Angebote des aktuellen Events ohne vorhandene Auftragsbestätigung sind auswählbar. Die Bestätigung verwendet den bestehenden versionsgebundenen POST-Pfad, CSRF-Token, Fehler-/Reload- und Duplicate-Schutz; Inline-Aktion und Dialog dürfen keinen doppelten POST auslösen. Abnahme: geeignete Quelle auswählbar, andere Zustände/Duplikate ausgeschlossen, Abbruch/Escape ohne Request, genau ein POST mit Angebots-ID und -Version, Fehler/unklare Antwort sichtbar und Fokus wird nach Schließen zurückgegeben.

- [x] **DOC-CREATE-02.3 — `feat: select source confirmation for invoice`**: Reguläre Rechnung im Event-Dokumentdialog aus einer zulässigen finalisierten Auftragsbestätigung auswählen; die Zeilenaktion öffnet denselben Dialog. Bestehenden versionsgebundenen POST und Schutzregeln erhalten. Unklare Antworten sperren weitere Anlage bis zum Listenabgleich. Abnahme: Auswahl und Ausschlüsse, Version/CSRF, Abbruch, Konflikte und unklarer Ausgang sowie mobiler Dialog.

- [x] **DOC-BLANK-INVOICE-01 — `feat: create standalone invoice drafts`**: Regulären Rechnungsentwurf ohne Vorlage oder Quellbeleg aus einem vorhandenen Event und Mandantenkontakt per eigenem, idempotentem Admin-POST anlegen (RG-01, BKP017/BKP019). Abnahme: Mandanten-/CSRF-Schutz, idempotente parallele Wiederholung, vollständiger Event- und Kontaktkontext, regulärer Nummernkreis erst bei erfolgreicher Finalisierung sowie fortbestehende Quellenpflicht bei Schlussrechnung, Korrektur und vorlagenloser Anzahlung. Oberfläche folgt separat.

- [x] **DOC-BLANK-INVOICE-02 — `feat: open standalone invoice drafts from event documents`**: Im Event-Dokumentdialog eine Rechnung ohne Auftragsbestätigung mit dem Hauptkontakt anlegen und im vorhandenen Editor öffnen (RG-01, BKP017/BKP019). Abnahme: freie Anlage ohne Vorlage und Quellbeleg, CSRF, derselbe Auftrag bei unklarer Antwort, gesicherter Kontextwechsel sowie Tastatur- und Mobilbedienung.

- [x] **DOC-CREATE-02.2 — `feat: select source confirmation for deposit invoice`**: Den Event-Dokumentdialog um „Anzahlungsrechnung“ erweitern. Nur finalisierte Auftragsbestätigungen dieses Events anbieten; eine zurückgezogene Ursprungsbestellung wird vom bestehenden Endpunkt abgelehnt und bei sichtbarer Quelle ausgefiltert. Die Zeilenaktion öffnet denselben vorausgewählten Dialog. Erzeugung erfolgt über den vorhandenen versionsgebundenen POST-Pfad mit CSRF, Fehler-/Reload-Schutz und Sperre nach unklarem Ausgang bis zum expliziten Listenabgleich. Mehrere Anzahlungen bleiben zulässig; keine Dubletten-Erkennung behaupten. Der Dialog erklärt, dass die kopierten Positionen im Entwurf auf den vereinbarten Anzahlungsbetrag gekürzt werden müssen. Abnahme: Quelle/Version, Abbruch/Escape ohne Request und Fokus-Rückgabe, genau ein POST, Withdrawn-/Versions-/Netzwerk-/unklare Antwortfälle, Retry nur lesend und Dialogbedienung bei Mobilbreite.

- [x] **DOC-PRODUCT-01.1 — `style: align existing document position fields`**: Im Dokumenteditor Beschreibung, Menge, Einheit, Brutto-Einzelpreis, Steuer und Rabatt mit sichtbaren Labels auf breiten Editorflächen in einer Zeile ausrichten. Auf schmalen Editorflächen nach verfügbarer Breite ohne Überlauf umbrechen. Abnahme: Desktop, schmaler Desktop-Container und Mobilbreiten im synthetischen Browserablauf, gleichbleibende Tastaturreihenfolge und gespeicherte Werte. Lokale Abnahme: Chromium mit PostgreSQL, 1440 px, simulierter 22rem-Container und 390/320 px, sichtbare Labels, 44px Eingabehöhe, Tab-Reihenfolge und gespeicherte Werte geprüft. 35 Komponententests grün.

- [x] **DOC-PRODUCT-01 — Produktoptionen in Dokumenten**: Produkt-/Positionsdarstellung und die fehlenden belegten Optionen Brutto/Netto und Rabatt in Euro oder Prozent mit exakter Minor-Unit-Arithmetik, revisionssicherer Speicherung und Mobilansicht ausarbeiten; Produktstamm und bestehende finale Dokumente bleiben unverändert. Keine Ressourcenverknüpfung vortäuschen, bevor Datenmodell und Konfliktregeln vorhanden sind. **Aufgeteilt gemäß priorisierter Dokumentreihe (20.11.2026): DOC-PRODUCT-01.3 (Brutto/Netto), .4 (Positions-Rabatt Euro/Prozent), .5 (kommentierter Gesamtrabatt), .6 (Position als Produkt speichern); DOC-PRODUCT-01.1/.2 sind abgeschlossene Stil-Unter-Slices.**

- [x] **DOC-UX-02 — `style: prioritize event documents before library files`**: Geschäftsdokumente in der Event-Dateiansicht vor Bibliotheksdateien anzeigen; Verknüpfen, Lade-/Fehlerzustände und Navigation erhalten.

- [x] **DOC-UX-01 — `style: disclose offer creation on demand`**: Den vorhandenen Angebots-Anlagebereich in der Eventakte erst nach bewusster Öffnung zeigen. Vorlage, Kontakt-, Schreib-, Konflikt- und Fokusverhalten erhalten; mobile und Tastaturbedienung sowie bestehende Tests prüfen. Keine nicht unterstützten Dokumentarten vortäuschen.

### Betreiberauftrag 27.10.2026: gezielte Bedien- und Dokumentverbesserung

- [x] **CI-EFFICIENCY-01 — `test: run file layout matrix once`**: Die loginunabhängige Dateien-Breiten-/Theme-/Axe-Matrix einmal mit Passwortlogin prüfen; beide vollständigen Loginabläufe und alle Layoutfälle erhalten.

- [x] **BKP030.7 — `style: simplify resource assignment guidance`**: Ressourcenzuordnung von technischen Zeitzonenhinweisen entlasten; Hinweise zu Belegungsprüfung und Vormerkung sowie lokale Zeitberechnung erhalten.

- [x] **BKP007.5 — `style: simplify event filter timezone display`**: Die technische Zeitzonenzeile im Eventfilter entfernen, tenant-lokale Datumsberechnung und Ladeverhalten erhalten.

- [x] **CI-EVENT-04 — `test: wait for loaded website event details`**: Im bestehenden Website-Optionstest die geladene Eventüberschrift statt der bereits während des Ladens vorhandenen Region abwarten.

- [x] **CI-TEMPLATE-01 — `fix: preserve template menu switch during pointer focus`**: Beim Wechsel per Maus oder Touch darf das alte Menü vor dem abgeschlossenen Klick das Ziel nicht verschieben; Tastatur- und Außenklick-Verhalten erhalten.

- [x] **CI-ICON-02 — `fix: include visible logo in accessible home label`**: Das sichtbare AK im barrierefreien Namen des Heimlinks aufführen und bestehende Prüfungen anpassen; CI-Vorlagenprüfung erneut ausführen.

- [x] **CI-ICON-01 — `test: recognize hidden account identity`**: Browserprüfungen prüfen die vorhandene Kontoidentität trotz eingeklappter Leiste, ohne Sichtbarkeit der E-Mail zu verlangen.

- [x] **BKP006.4 — `style: place settings navigation beside content`**: Einstellungsnavigation auf breiten Ansichten links neben dem Inhalt anordnen; mobile Auswahl und alle vorhandenen Bereiche erhalten.

- [x] **BKP006.3 — `style: default to compact icon navigation`**: Desktop standardmäßig als schmale Symbolleiste mit AK-Heimlink anzeigen, ohne E-Mail oder Beschriftungen; mobile Navigation, Labels und wählbare Erweiterung erhalten.

- [x] **BKP006.2 — `fix: align header utility controls`**: Suche und Farbschema in der Desktop-Kopfzeile mittig ausrichten; vorhandene Bedienung und Touchflächen erhalten.

- [x] **BKP007.4 — `feat: add last month event filter`**: Den Vormonat als Schnellfilter ergänzen; Monats- und Jahresgrenzen, Auswahlzustand und vorhandene Filter erhalten.

- [x] **CI-CALENDAR-03 — `test: keep today distinct from selected day`**:
      Der Kalendertest wählt auch am zehnten Tag ein anderes synthetisches Datum,
      damit seine Prüfung von Heute- und Auswahlmarkierung dauerhaft aussagekräftig bleibt.

- [x] **BKP019.2 — `fix: explain where new offers are created`**:
      Im neuen Dokumentbereich den tatsächlich vorhandenen Weg zur Angebotserstellung
      über Event → Dateien knapp benennen und zur Eventübersicht verlinken; keine
      nicht vorhandene globale Dokumentanlage vortäuschen.

- [x] **BKP019.1 — `feat: expose documents in main navigation`**:
      Die bestehende Geschäftsdokumentliste zusätzlich als eigenen Bereich in der
      Hauptnavigation anbieten; dort die Dateibibliothek ausblenden. Der bisherige
      Dateienbereich und vorhandene Deep Links, Filter und Schutzregeln bleiben.

- [x] **BKP030.6 — `feat: disclose resource filters on mobile`**:
      Die Filter auf schmalen Bildschirmen über einen beschrifteten Knopf öffnen,
      aktive Kriterien zählen und Eingaben beim Schließen erhalten. Desktopfilter,
      Filterlogik, Tastaturbedienung und Fokus bei Breitenwechsel bleiben erhalten.

- [x] **BKP010.5 — `style: compact product row actions`**:
      Produktbearbeitung und zusätzliche Aktionen als kompakte, benannte Symbole
      analog zu Event- und Ressourcenzeilen ausrichten. Offenlegung, Fokus,
      Archivschutz und mobile Lesbarkeit langer Namen bleiben erhalten.

- [x] **CI-RESOURCE-01 — `test: recognize compact resource edit action`**:
      Die bestehende Hierarchieprüfung auf den beschrifteten, ruhigen Stiftknopf
      abstimmen; die Prüfung auf eine eindeutige Primäraktion bleibt erhalten.

- [x] **BKP030.5 — `style: compact resource row actions`**:
      Die Ressourcenbearbeitung als kompakte, beschriftete Symbolaktion ausführen
      und mit den Zeileninhalten auch mobil ausrichten. Der bedienbare Bereich,
      Tastaturfokus, bestehender Editor und lange Namen bleiben erhalten.

- [x] **BKP030.4 — `style: separate resource filters from results`**:
      Die vorhandenen Ressourcenfilter auf breiten Ansichten links neben der Liste
      gruppieren, mobil über der Liste; Anlage kompakt in den Bereichskopf setzen.
      Filter, Zustände, Sperrverwaltung und Editor bleiben vollständig bedienbar.

- [x] **CI-CALENDAR-02 — `test: account for today in calendar label`**:
      Der Barrierefreiheitstest für den dritten Monatstag berücksichtigt „Heute“,
      wenn dieser selbst der aktuelle Tag ist; Inhalts- und Namenprüfung bleiben.

- [x] **BKP030.3 — `feat: make resources directly accessible`**:
      Die bereits vorhandene Ressourcenverwaltung zusätzlich wie in der beobachteten
      Bookitup-Hauptnavigation direkt erreichbar machen, auf Desktop und mobil.
      Bestehende Einstellungslinks und Deep Links, Entwurfsschutz und fachliche
      Reservierungslogik bleiben erhalten. Aktiver Zustand und Titel müssen den
      Ressourcenbereich korrekt benennen; Navigation gezielt prüfen.

Aufgaben/Workflows, Auswertungen und Exporte sind ausdrücklich ausgeschlossen.
Direkte Feldbearbeitung speichert gemäß Betreiberentscheidung beim Verlassen des
Feldes; Escape verwirft ausschließlich noch ungesendete Änderungen des aktiven
Feldes, niemals eine bereits bestätigte oder laufende Servermutation.
Lieferfolge: UI-01.1 (CI der Dokumentansicht), DOC-SEARCH-01 (Dokumentsuche),
BKP020.2 (Dateien am Event), EDIT-01ff (kontextuelle Event-/Kontaktbearbeitung),
DOC-CREATE-01ff (freie und katalogbasierte Angebote/Rechnungen mit/ohne Vorlage).
Ein Slice wird vollständig geprüft und gepusht, bevor der nächste beginnt.

- [x] **CI-FOCUS-01 — `test: wait for document logo focus restoration`**:
      Die bestehende Fokusprüfung nach Logo-Abgleich auf die asynchrone
      Fokuswiederherstellung warten lassen; alle übrigen Assertions beibehalten.

- [x] **CI-CONTACT-01 — `fix: synchronize contact dirty state before paint`**:
      Den im GitHub-Lauf beobachteten Zeitspalt schließen, in dem die Kontaktakte
      nach bestätigtem Autosave noch als schmutzig gilt. Bestehende Speicherung,
      Konfliktbehandlung und Schutz vor unbestätigten Eingaben unverändert lassen.

- [x] **CI-CALENDAR-01 — `test: remove calendar month dependency`**:
      Der große Chromiumablauf erwartet beim Kalenderstart irrtümlich Oktober.
      Den aktuellen tenant-lokalen Monat prüfen und für die 31-Tage-Geometrie ein
      festes synthetisches Datum wählen; keine Prüfungen oder Zeitgrenzen entfernen.

- [x] **BKP-MASTER-01 — `style: simplify master data editing`**:
      Die drei Stammdatenkataloge listenorientiert darstellen und ihre bisher
      ständig sichtbaren Formulare erst bei Bedarf öffnen. Ein- und Ausklappen
      erhält Entwürfe; Bearbeiten öffnet den Editor, der Wechsel verwirft keine
      unbestätigte Eingabe ohne Rückfrage. Bestätigte Speicherung mit fehlgeschlagenem
      Listenabruf klar melden und erneutes Speichern bis zum Abgleich sperren.
      Bestehende API und Versionen erhalten.

- [x] **BKP030.2 — `docs: capture event resource planning reference`**:
      Die beobachtete Event-Ressourcennavigation und den ungespeicherten Dialog
      für Planungsgruppen ergänzen, ohne reale Eventdaten oder Speicherannahmen.

- [x] **BKP010.4 — `style: clarify product list hierarchy`**:
      Produktnamen und Preis-/Steuer-/Statusangaben klar gliedern und vorhandene
      Aktionen ausrichten; Suche, Archivierung, exakte Beträge und Dialoge erhalten.
      Darstellung und Bedienung mit fiktiven Daten in beiden Themes prüfen.

- [x] **BKP009.3 — `style: clarify resource list hierarchy`**:
      Bestehende Ressourcenliste als übersichtliche Zeilen mit führendem Namen,
      sekundären Bestands-/Kategorie-/Statusangaben und ausgerichteter Bearbeitung
      gestalten. Filter, Sperren, API und Datenmodell bleiben unverändert. Beide
      Themes, Mobilbreiten und vorhandene Bedienabläufe gezielt prüfen.

- [x] **BKP030.1 — `docs: document observed resource workflows`**:
      Das nun aktivierte Bookitup-Ressourcenmodul lesend untersuchen und belegte
      Ansichten, Modellhinweise, Bedienung, Grenzen und sichere Folgeschritte für
      Agenten dokumentieren; keine Kundendaten oder echten Änderungen übernehmen.

- [x] **BKP011.2 — `style: clarify contact list hierarchy`**:
      Die Kontaktübersicht lesbar und mobil ausgerichtet darstellen: Name führt,
      Kontaktangaben und Aktionen bleiben erkennbar und bedienbar; geöffnete
      Kontaktakten und bestehende Bedienung unverändert. Beide Themes prüfen.

- [x] **CI-DOC-01 — `test: update document layout reference hashes`**:
      Nach DOC-PDF-01 die synthetischen HTML-Referenzprüfsummen der Datums- und
      Bankverbindungs-Integrationstests anhand der neuen Darstellung aktualisieren;
      die Prüfungen auf unveränderte finale Dokumente und fehlende Zeilen erhalten.

- [x] **BKP014.7 — `style: clarify event list hierarchy in both themes`**:
      Monatsüberschriften auf Event- und Suchansicht gleichermaßen gestalten und
      Eventzeilen durch dezente Flächen und Abstände besser unterscheiden. Namen,
      Status, Tastaturbedienung und mobile Vollständigkeit bleiben erhalten;
      Kontrast und Ansichten bei 320, 390, 768 und 1280 px in beiden Themes prüfen.

- [x] **DOC-LOGO-01 — `feat: resize large logos before upload`**:
      Große PNG- und JPEG-Logos im Browser proportional verkleinern und innerhalb
      der bestehenden Uploadgrenze speichern; Fehler ohne unklaren Serverstand
      melden und unveränderte kleinere Dateien weiterhin direkt hochladen.

- [x] **DOC-PDF-01 — `feat: align document print layout with reference`**:
      Gemeinsames Vorschau- und PDF-Layout am bereitgestellten Bookitup-Beispiel
      ausrichten: Logo rechts, dezente Tabellenköpfe und gut lesbare Summen. Keine
      Angaben erfinden; bestehende Dokumentinhalte und eingefrorene PDFs bewahren.

- [x] **DOC-FOOT-01 — `fix: place document closing text after positions`**:
      In allen vom gemeinsamen Dokumenteditor unterstützten Dokumentarten und in
      Dokumentvorlagen den Schlusstext hinter den Positionen anordnen; Inhalte,
      Speicherung und Platzhalter unverändert lassen. Reihenfolge gezielt getestet;
      128 betroffene Komponententests, ein Chromium-Ablauf und schnelle Gates grün.

- [x] **FORM-UI-01 — `fix: simplify website inquiry form presentation`**:
      Websiteformular hell darstellen, Kommentar als „Details zur Veranstaltung“
      beschriften, gewähltes Paket nicht wiederholen und die bestätigte Nachricht
      um die vom Betreiber gewünschte 24-Stunden-Rückmeldung ergänzen. Feldnamen und
      Transportvertrag bleiben unverändert. Acht betroffene Komponententests,
      Chromium mit Hell-/Dunkel-Geräteeinstellung, Format, Lint, Typen, Docs und
      Build lokal grün. CI und automatische Auslieferung separat prüfen.

- [x] **CI-AUTH-01 — `test: allow time for full authenticated browser journeys`**:
      GitHub-Lauf 40963485443 untersuchen: die bestehenden umfangreichen Google- und
      Passwort-Abläufe erreichten ihre Zeitgrenzen, nachdem zahlreiche tatsächliche
      Browser- und Barrierefreiheitsprüfungen durchgeführt wurden. Die Laufzeitgrenze
      für diese beiden langen Abläufe angemessen erhöhen, ohne Prüfungen, Assertions
      oder den separaten Dateien-Ablauf zu entfernen. Beide Abläufe gezielt ausführen;
      anschließend die tatsächliche GitHub-CI und sichere automatische Auslieferung
      prüfen. Weitere Entkopplung großer Tests bleibt ein eigener Schritt. Lokal
      bestanden beide betroffenen Abläufe; Format, Lint, Typen und Docs sind grün.
      Die Wirksamkeit muss der GitHub-Lauf noch bestätigen.

- [x] **CI-EDIT-02.5 — `test: check notes editor in authenticated browser flows`**:
      Die beiden im vollständigen lokalen Chromiumlauf fehlgeschlagenen HTTPS-
      Anmeldeabläufe verwenden noch den nach EDIT-02.5 entfernten Vorschau-Selektor.
      Den Selektor auf den sichtbaren Notizeditor aktualisieren und die bestehende
      Assertion zum formatierten Notizinhalt unverändert erhalten. Beide betroffenen
      Abläufe und passende schnelle Gates prüfen. Keine Änderung des Anwendungscodes.
      CI-TEST-01 bleibt bis zum Push dieses Testfixes liegen. Beide HTTPS-Abläufe
      (Google und Passwort) bestehen gezielt; unabhängiges Review und schnelle Gates
      sind grün. Der volle GitHub-Lauf muss danach erneut abgewartet werden.

- [x] **CI-TEST-01 — `ci: run test projects once with coverage`**:
      Den auf Nutzerhinweis belegten doppelten Testlauf in `pnpm check` entfernen.
      `test:coverage` führt weiterhin alle drei bestehenden Vitest-Projekte mit
      unveränderten globalen Coverage-Grenzen aus; Format, Lint, Typen, Workspace-,
      Dokumentations-, Chromium-, Build- und Betriebsprüfungen sowie die separate
      Changed-Code-Coverage in CI bleiben verpflichtend. Test zuerst für die
      vollständige Projekt- und Gate-Auswahl sowie das Ausbleiben doppelter Läufe;
      keine Tests löschen und keine Schranken senken. Wirksamkeit im nächsten
      GitHub-Lauf anhand tatsächlicher Dauer und Ergebnissen prüfen. Lokal waren
      Coverage mit 1.640 Tests und 38 Browserfälle grün; ein alter Browserselektor
      wurde in CI-EDIT-02.5 repariert und beide Abläufe anschließend gezielt grün
      geprüft. Workspace, Betriebsprüfung, Build und schnelle Gates sind grün;
      unabhängiges Review erfolgte. Ein vollständig grüner zusammenhängender
      GitHub-Lauf steht noch aus.

- [x] **EDIT-02.5 — `feat: autosave event notes in the event record`**:
      Interne Eventnotizen direkt im bestehenden Notizenbereich bearbeiten
      (BKP013, Beobachtung B04; das Autosave-Verhalten der Referenz ist nicht
      belegt). Vorhandenen HTML-/Sanitizer-Vertrag und die gemeinsame versionierte
      Event-Autosave-Warteschlange verwenden; ein kleiner formatierter Editor ohne
      neue Abhängigkeit vermeidet die HTML-Rohtexteingabe. Kein zweiter
      konkurrierender Hook, keine neue API oder Migration. Beim Verlassen speichern, Escape
      verwirft nur den aktuellen ungesendeten Entwurf. Nur bestätigtes,
      serverseitig bereinigtes HTML als Vorschau darstellen. Bereichswechsel,
      andere Feldentwürfe, Navigation, Status, Ressourcen, Konflikt und unklare
      Antworten dürfen keine Eingaben oder bestätigte Mutationen verlieren.
      Tests zuerst: Komponentenfälle für Blur/Escape, Warteschlange, Fokus und
      Abgleich; API-Integration für Sanitizer und Schutzregeln; synthetische
      Chromium-Prüfung für Mobil/Desktop und beide Themes. Danach Review,
      notwendige Gates, Dokumentation, explizites Staging und sofortiger Push.
      Abschluss: vollständiger Coverage-Lauf mit 1.638 Tests grün; danach zwei
      gezielte Bedienprüfungen ergänzt. Gezielte Changed-Code-Abdeckung 169/183
      Zeilen und 105/131 Zweige, eigenständiger Chromium-/Axe-Ablauf 320/1280 px
      in beiden Themes grün. Unabhängiges Review und Sicherheitskorrekturen erfolgt.

- [x] **EDIT-02.4 — `feat: edit event schedule in the event record`**:
      Den bisher nur lesenden Terminbereich in der Eventakte direkt bearbeitbar
      machen (BKP013, Beobachtung B04/B): Datum und vorhandenes Start-/Endpaar
      als zusammenhängenden Entwurf mit lokaler Uhrzeiteingabe. Derselbe
      versionierte Event-Autosave-Pfad speichert beim Verlassen der Gruppe; Escape
      verwirft nur den aktiven ungesendeten Entwurf. Datums-/Zeitvalidierung und
      vorhandene Zeithilfen wiederverwenden. Bestätigte Ressourcen und Buchungen
      dürfen nicht aufgehoben oder ohne atomare Serverprüfung verschoben werden;
      Status-/Ressourcen-/Versionssperren und Konfliktabgleich bleiben bestehen.
      Keine neue API, Migration oder nachgeahmte zusätzliche Zeitplaneinträge.
      RED zuerst, fachliche Negativfälle, Tastatur, mobile/weite Darstellung,
      Entwürfe und Konflikte testen; UI-Review, passende Gates und Browserprüfung.
      Abschluss: 1.634 Tests im vollständigen Coverage-Lauf; geänderte Zeilen
      113/126, Zweige 91/110. Format, Lint, Typen, Build, Dokumentationsprüfung,
      vier betroffene Chromium-Abläufe sowie synthetische Screenshots 320/1280 px
      in beiden Themes grün. Unabhängiges Review und Detector ohne Befunde.

- [x] **EDIT-02.3 — `feat: autosave additional event contacts`**:
      Weitere Kontakte direkt in der Eventakte hinzufügen und entfernen; vorhandene
      Kontaktsuche und dieselbe versionierte Event-Autosave-Warteschlange nutzen.
      Gruppierter Entwurf speichert beim Verlassen; Escape verwirft nur die noch
      ungesendete Auswahl, nicht frühere Blur-Aufträge. Hauptkontakt und bereits
      gewählte Kontakte nicht doppelt anbieten; bestehende archivierte Zuordnungen
      erhalten, keine neuen archivierten Zuordnungen. Hauptkontaktwechsel und rasche
      aufeinanderfolgende Änderungen dürfen keine Zuordnung wiederherstellen oder
      überschreiben; bei Konflikten bewusst abgleichen und fremde neue Kontakte
      erhalten. Bestehende Mandanten-, Versions-, Ressourcen-, Buchungs- und
      Navigationssperren beibehalten. Keine API, Migration, Neuanlage, Aufgaben,
      Auswertungen oder Exporte. RED zuerst, komponenten- und browsergestützte
      Prüfung von Blur/Escape, Fokus, Fehlern, Warteschlange und Konflikt; passende
      API-Integrationsfälle und mobile Darstellung berücksichtigen. Der in CI-Lauf
      40771829787 belegte ungültige ARIA-Verweis des gemeinsamen Hauptkontakt-
      Suchfelds wird in diesem Kontakt-Slice mit repariert und mit Axe bei leerer
      Suche und Treffern geprüft; keine Lockerung der Barrierefreiheitstests.
      Abschluss: 1.626 Tests im vollständigen Coverage-Lauf, geänderte Zeilen
      63/63 und Branches 50/56. Format, Lint, Typen, Build und betroffene Chromium-
      Abläufe (7/7 einschließlich Google-/Passwort-Axe) grün; unabhängige Reviews
      und 320/1280-Theme-Screenshots geprüft.

- [x] **CI-EDIT-02.2 — `test: verify event editor focus before escape`**:
      Fehlgeschlagenen GitHub-Lauf 40708170257 untersuchen. Test für gegenseitige
      Status-/Stammdaten-Sperren prüft vor der Eingabe, dass das Feld bedienbar und
      fokussiert ist, sowie vor/nach Escape, dass kein PUT ausgelöst wurde. Kein
      Abschwächen der Sperren, Assertions oder Timeouts. Ein vorangehender Blur mit
      laufendem PUT reproduziert den Fehlerzustand, aber die ursprüngliche Ursache
      ist nicht aus dem CI-Log belegt. Betroffene Komponententests, schnelle Gates
      und vollständiger Diff-Review vor Commit und Push. Images und automatische
      Auslieferung erst nach grünem CI prüfen.
      Lokal 840 Komponententests, 274 Unit-Tests, Format, Lint, Typen, Build,
      Workspace- und Dokumentationsprüfung grün; nach der ergänzten Negativprüfung
      die betroffene Komponentendatei 30/30 grün. Unabhängiges Review erfolgt.

- [x] **EDIT-02.2 — `feat: autosave the event primary contact`**:
      Hauptkontakt in der Eventakte über vorhandene Kontaktsuche auswählen oder
      entfernen. Die Auswahl bildet einen Feldentwurf und wird beim Verlassen
      gespeichert; Escape verwirft nur die aktuelle ungesendete Auswahl. Bereits
      angestoßene Änderungen bleiben erhalten. Dieselbe versionierte Event-PUT-
      Warteschlange wie EDIT-02.1 verwenden; einen neu gewählten Hauptkontakt aus
      den weiteren Kontakten entfernen, übrige Zuordnungen erhalten. Bestehende
      archivierte Kontakte erhalten, keine neuen archivierten Kontakte anbieten.
      Bei 409/unklarem Ausgang nur nach ausdrücklichem Serverabgleich fortfahren;
      alle bestehenden Status-/Ressourcen- und Dirty-Sperren erhalten. Keine neue
      API, Migration, Kontakt-Neuanlage oder Änderungen an Aufgaben und Exporten.
      RED und Komponenten-/Chromiumtests für Auswahl, Blur/Escape, Versionierung,
      Konflikt, Duplikat und Bedienung bei mobiler Breite; zugehörige API-Regeln
      mit Integrationstests belegen. Bestehende Nutzeroberfläche bewahren.
      Abschluss: 1.614 Tests, Chromium, Format, Lint, Typen und Build grün;
      geänderter Code 56/60 Zeilen und 61/73 Branches. Unabhängiges Review erfolgt.

- [x] **EDIT-02.1 — `feat: autosave event master fields inside the event record`**:
      erster Event-Unter-Slice: Name, Art, Paket, Herkunft, Ort/individuelle Anschrift
      und Beschreibung direkt in der Akte mit Blur/Escape und bestehendem Autosave-
      Vertrag. Vollständiger PUT aus expliziter Whitelist, aktuelle bestätigte
      Eventversion sofort übernehmen; sichere saubere Übernahme fremder bestätigter
      Status-/Ressourcenänderungen ohne Remount pro Version. Gegenseitige synchrone
      Sperre mit bestehenden Status-/Ressourcenentwürfen und laufenden Mutationen.
      Keine Änderung der atomaren Buchungsregeln. Listenrefresh darf aktive Akte
      nicht entfernen; Suchmitgliedschaft erst nach sicherem Verlassen prüfen.
      RED, Sequenz-/409-/Antwortverlust-/Refresh-/Fokus-/Escape-Tests und Chromium.
      Termin-/DST-Gruppe, Kontaktrollen/-daten und Notiz-/Status-Autosave folgen als
      getrennte beauftragte Unter-Slices; bestehende vollständige Bearbeitung bleibt
      bis dahin erreichbar. Keine Aufgaben, Auswertungen, Exporte oder neue API.
      Abnahme: 1606 Tests mit Coverage grün (96,50 % Zeilen, 91,24 % Zweige;
      geänderte Zeilen 339/360, Zweige 378/450), Format/Lint/Typen/Build und
      Workspace-/Docs-Tests grün. Chromium: Event-Autosave, Google- und Passwort-
      Anmeldung jeweils grün; Dateien-Prüfungen zuvor 2/2 grün. Unabhängiger
      Review und Regressionen für Konflikte, unklare Antworten, Abgleich, Filter-
      und Ressourcenprojektion. Ein sporadischer URL-/Dokumentfilter-Widerspruch
      trat einmal auf und ließ sich bisher nicht gezielt reproduzieren.

- [x] **EDIT-01 — `feat: autosave contact fields in their record with escape to cancel`**:
      Kontaktakte direkt bearbeiten, Feldänderungen beim Verlassen speichern und
      Escape nur für ungesendete Änderungen des aktiven Felds. Bestehende Anlage
      unverändert; vollständige versionierte PUTs einzeln serialisieren, spätere
      Entwürfe erhalten. Bestätigte Zeile sofort übernehmen statt von Listen-GET
      abhängig machen. Mandantengesicherter Einzelkontakt-GET für expliziten Abgleich
      nach 409/unklarem Fehler; keine automatische Wiederholung/Überschreibung.
      Gemeinsamer kleiner Autosave-Hook für folgenden Event-Slice, Schutz für
      Entwürfe/Warteschlange/laufende Mutationen, sichtbarer Speicherstatus.
      Abnahme RED → Unit/Component/API/Chromium, Fokus/Escape/Blur/Reihenfolge,
      Normalisierung, Versionskonflikt, Antwortverlust, Tenant, Navigation/Reload.
      Abnahme: 1567 Tests im vollständigen Coverage-Lauf grün, 96,62 % Zeilen/
      91,61 % Branches; geänderte Zeilen 300/320, Branches 202/250. Node 24:
      Format/Lint/Typen/Build und 6/6 betroffene Chromium-Läufe einschließlich
      beider HTTPS-Loginmodi, Dateimatrizen, Eventdatei und Kontakt-Back/Escape grün.
      Unabhängige Reviews: spätere Rückänderung zum Original auch beim Abgleich
      erhalten, Link/Filter-Navigation atomar geschützt, Filter nach Aktschließen
      erneut geprüft, Dirty-Meldung bei Unmount bereinigt. CI-Regression aus
      BKP020.2: Dateien-Region in bestehendem Auth-Test exakt adressiert, ohne
      Abschwächung der Assertions oder Timeouts. Screenshots 320/1280 geprüft.
      Auch eine bestätigte Neuanlage bleibt bei Listenfehler sichtbar. Kein Schemawechsel.

- [x] **BKP020.2 — `feat: link library files to events without copying uploads`**:
      eigener Bereich in Event → Dateien für verfügbare/archivierte Verknüpfungen,
      Bibliotheksauswahl und Entfernen allein der Zuordnung. Keine Kopie von Bytes;
      Upload bleibt über die bestehende Bibliothek erreichbar. Additive Migration
      mit zusammengesetzten Mandanten-FKs; idempotente GET/PUT/DELETE-Endpunkte
      `/api/v1/events/:eventId/library-files[/:fileId]`, Änderungen atomar mit Audit.
      Ungeprüft-Status und fehlender Virenscan bleiben ausdrücklich sichtbar;
      archivierte Dateien behalten ihre Zuordnung, sind nicht herunterladbar.
      Abnahme: RED zuerst; DB/FK/Auth/CSRF/Tenant/Retry/Archivierungsrennen und
      Komponenten-/Chromium-Ablauf (mobil, Tastatur, Fehler und bestätigte Mutation
      bei fehlgeschlagenem Refresh). Keine Mailanhänge, Löschung oder Exporte.
      Abnahme: RED belegt, danach Node 24 Format/Lint/Typen/Build, 274 Unit-,
      766 Komponenten-, 20 Workspace-/3 Docs-Tests und fokussierter Chromium-Lauf
      grün; 320/1280-Screenshots geprüft. Vollständige Integration zuerst 498 grün
      und eine veraltete Erwartung des letzten Migrationsnamens; korrigiert und
      beide betroffenen DB-Dateien einschließlich weiterer Fremdmandantenfälle
      mit 17/17 grün. Unabhängiger Review; Migration 0050 ausschließlich additiv.
      Auslieferung bleibt bis erfolgreicher CI/Images separat offen.

- [x] **DOC-SEARCH-01 — `feat: search documents by number, customer and subject`**:
      mandantengesicherte wortwörtliche Suche nach Belegnummer, Betreff und
      Kontaktname/Ansprechpartner vor Pagination; begrenztes `q`, eigenes `df_q`
      für Desktop/Filterdialog mit History und Seitenreset. Fremde Daten bleiben
      unsichtbar, Prozent-/Unterstrich sind keine Wildcards. Kein Export.
      Abnahme: API-/DB-Negativfälle, Komponenten- und Chromium-Filterablauf.
      RED vor Umsetzung beobachtet; danach Node 24: Format/Lint/Typprüfung/Build,
      274 Unit-, 761 Komponenten-, 153 Dokument-Integrationstests sowie 20 Workspace-
      und 3 Docs-Tests grün. Chromium prüft echte Mehrworteingabe samt erhaltenem
      Fokus, eigenem URL-Zustand, Seitenreset und Browser-Zurück. Unabhängiger
      SQL-/UI-Review; dabei gefundener Formular-Remount behoben. Screenshot geprüft.
      CI/Images und tatsächlicher Rollout werden getrennt verifiziert.

- [x] **UI-01.2 — `style: flatten the document list and filter column`**: Die globale Dokumentliste gemäß der beobachteten Anordnung B36 als flache Arbeitsfläche mit rahmenloser Desktop-Filterspalte und ruhiger Tabelle mit Zeilentrennern darstellen. Prüfung am synthetischen Beispiel: Hell und Dunkel auf Desktop und Mobil, kein Seitenüberlauf, Filterdialog per Tastatur und Rückkehr zum Auslöser, benannter Tabellenbereich mit sichtbarem Fokus und horizontalem Scrollen per Pfeiltaste, Dateibibliothek auf eigener Route. Lokale Abnahme: Chromium bei 320, 390, 768, 1280 und 1440 px in beiden Themes, vier axe-Prüfungen ohne Verstöße und 30 Komponententests erfolgreich. Bilder bei 390 und 1440 px mit synthetischem Beleg geprüft.

- [x] **UI-01.1 — `test: isolate document layout audits from login journeys`**:
      die hinzugefügten Dokumentfilter-Browserprüfungen als eigenständig budgetierten
      Ablauf prüfen, bestehende Auth-/Sicherheitsassertionen erhalten, keine bloße
      Timeout-Erhöhung. Abnahme: beide Loginmodi und separater Dokumentablauf grün,
      lokal 4/4 E2E grün (Hauptläufe 1,3/2,2 min, Dateien-Matrizen 10,8/12,3 s),
      Typprüfung sowie Format/Lint/274 Unit-/20 Workspace-/3 Docs-Tests grün.
      Die ursprünglichen Timeouts waren lokal nicht reproduzierbar; CI und Images
      werden nach Push geprüft, bevor eine Auslieferung behauptet wird.

- [x] **UI-01 — `feat: filter documents from a quiet context column and a mobile drawer`** (27.10.2026)

  EIN Frontend-Slice der Nachsteuerung: Dokumentübersicht/Dateien an Bookitup
  angleichen. Referenzbeleg B36 (27.10.2026, manuelle Browserbeobachtung
  Desktop + 390 px, KEIN REA-MCP-Beleg, keine Kundenwerte ins Git):
  links eigene Dokument-Kontextspalte mit Dokument-Art, Datumsbereich, Status;
  rechts ruhige kompakte Tabelle (Status/Nummer/Name/Datum/Betrag/Frist/Event,
  seltene Zeilenaktionen am Zeilenende); mobil kompakter „Filter“-Zugang mit
  aktiven Kriterien statt Filterwand (Bookitup führt ihn in der unteren
  Leiste – sein geöffneter Dialog blieb unbeobachtet, daher greift unser
  eigenes erprobtes Drawer-Muster aus BKP007). Konkreter Defekt des
  e12-Stands: `FilesPanel.tsx` rendert acht gleichrangige, dauerhaft
  sichtbare Filter über der Tabelle (Filterwand). Ziel: Desktop
  Kontextspalte mit Gruppierung Dokumentart/Datum/Status wie beobachtet und
  zurückhaltender Untergruppe „Zahlung und Frist“ (Fällig von/bis,
  Überfällig, Zahlungsstand); mobil kompakter Filterzugang mit Kriterienzahl
  - bedienbarer Drawer statt acht Eingaben, Ergebnisliste früh sichtbar;
    Tabelle ruhig/kompakt, Spaltenordnung an die beobachtete angleichen
    (Status · Dokument/Nummer · Name · Datum · Betrag · Frist · Event ·
    Zahlung · PDF/Aktionen). Eine Zustandsquelle bleibt die URL (`df_*`:
    readFilters/apply wie heute); History/Back, Paging („es gibt mehr“),
    Sicherheits- und Geschäftsregeln unverändert. Keine Attrappen für
    Verträge/Fragebogen/Portal/Mail; Dateibibliothek bleibt getrennt
    erreichbar; nur vorhandene Möglichkeiten umordnen – KEINE neue Such-API
    (Beobachtungssuche „Kunde/Nummer durchsuchen“ bleibt offener späterer
    Slice), KEIN CSV-Export, KEINE neue Finanzlogik, KEINE Schemaänderungen.
    1024-px-Geometrie messen statt raten (Analyse: Kontextspalte + Tabelle
    min-width 40rem kollidieren – Breakpoint aus Messung entscheiden,
    Kontextspalte ≥1280, darunter kompakter Filterzugang). Akzeptanz:
    synthetischer Bestand, 320/390/768/1280 hell+dunkel, keine
    Body-Überbreite, vollständige Inhalte, Tastatur/Fokus/Escape/Abbruch,
    Filter-URL/Zurück, Laden/Leer/Keine Treffer/Fehler; UI-Review vor finalen
    Gates; Vorher/Nachher/Warum mit privaten Screenshots. Referenz ehrlich:
    B36 ist Browserbeobachtung, kein REA-Beleg; Mobil-Dialogverhalten der
    Referenz unbekannt; Taste v2 gilt nicht für Admin.
    Coding-Subagent: DeepSeek V4.1 Flash, MiMo besitzt Plan/Docs und reviewt.
    Abgenommen: RED beobachtet (5 neue Verträge gegen den Altstand, 22
    bestehende blieben grün), danach grün: `test:unit` 274/274,
    `test:component` 759/759 (5 neue Verträge: Kontextspalte ohne Filterwand,
    Untergruppe bei Deep-Link aufgeklappt, kompakter Zugang „Filter, N aktive
    Kriterien“ + Entwurfs-Drawer mit genau einem History-Eintrag,
    Abbrechen/Escape/Reset + Fokusrückkehr, beobachtete Spaltenordnung),
    `test:integration` 495/495 unverändert, `test:coverage` vollständig
    (FilesPanel 97,71% Zeilen/95,70% Zweige), `test:workspace`/`test:docs`/
    schnelle Gates/Build grün; E2E 16/16 (Passwort-Szenario 2,4 min im Budget)
    mit 4 Breiten × 2 Themes, Overflow-/Inhalts-/axe-Prüfung (9 axe-Scans
    0 Verstöße), 1024-/1280-Geometriemessung, Sheet-Flow (ein History-Eintrag,
    Back), Screenshots in tests/test-results. Gemessene Geometrie: 1024 px →
    kompakter Zugang (Kontextspalte bräuchte 892 px in 638 px Fläche),
    1280 px → Kontextspalte 192 px + 684 px Tabelle ohne Body-Überlauf.
    Impeccable-Detektor über FilesPanel/styles.css: keine neuen Verstöße
    (eine Warnung `side-tab` styles.css:1623 ist vorbestehender Datei-Drift
    bei HEAD; 72 Advisory-Werte ebenfalls Altbestand – neue Werte 0.8rem/
    0.75rem Radius sind on-Ramp; MiMo-„Angleichung“ auf Datei-übliche Werte
    war off-ramp und wurde revidiert). Bewusst nicht gebaut (laut Auftrag):
    Suchfelder (keine Such-API), „…“-Menü ohne Inhalt, „+“-Anlegen
    (keine Route). Mobil-Drawer ist unser BKP007-Muster, kein erfundenes
    Bookitup-Verhalten; 320/390/768 behalten alle acht Spalten mit
    Shell-Scroll (H035) statt Spaltenreduktion – „vollständige Inhalte“
    gewinnt, Body bleibt schmal.

- [x] **BKP019.e12 — `feat: filter documents by payment state and due day`** (26.10.2026)

  Erster der (e)-Slices nach rein lesender DeepSeek-Analyse zu `e0c0095`
  (BKP019 (e) „verständliche Fristen-/Statusfilter und Export“; e1+e2 werden
  bewusst EIN Slice – kein Backend-Fragment ohne UI –, der Export (e3)
  folgt gesondert). Staleness: (e) offen; der Geschäftsdokumentindex
  filtert nur Art/`state`/Ausstellungsdatum. **Serverfilter VOR
  `limit`/`offset`** (sonst lügt „es gibt mehr“): `due_from`/`due_to`
  (Fälligkeitsgrenzen; ohne `due_date` fallende Belege scheiden bei
  gesetzten Grenzen aus), `overdue` dreiwertig (abwesend/`true`/`false`),
  `payment` ∈ `none|partial|paid` (bestehende Formel, keine
  Sondersemantik bei Anspruch 0). **Gemeinsamer SQL-`claim`/`paid`-
  Baustein** (Anzeige und Filter rechnen identisch, kein Drift). Die
  Metadaten-Projektion wird **bewusst additiv** um
  `dueDate`/`paymentState`/`openMinor`/`overdue` erweitert (Bruch des
  „metadata wächst nicht“-Entwurfs: alte Clients ignorieren Zusatzfelder;
  Freeze-Kommentar/Pins gezielt aktualisiert, `oldListKeys` und
  `:298–308` unantastbar) – keine vierte Projektion. Migration `0049`:
  Index `(tenant_id, kind, due_date)`. UI im `df_*`-Deep-Link-Vertrag
  (`df_due_from`/`df_due_to`/`df_overdue`/`df_payment`): Zeile zeigt
  Zahlungsstand + „Überfällig“-Badge + Fälligkeitsdatum, Filter verständlich
  beschriftet, serverseitig, kein N+1 (Statement-Zähler-Tests).
  Referenz ehrlich: Bookitup-Filter-UI unbekannt (B35 sah keine Filter),
  Soll aus RG-08/10/12/NF-10, keine Rechts-/Buchhaltungsaussage.
  Tests zuerst rot (Filtermatrix inkl. DST-Grenzen/fällig-heute/voll
  storniert/Mandantentrennung/Pagination). Coding-Subagent: DeepSeek
  V4.1 Flash, MiMo besitzt Plan/Docs und reviewt.
  Abgenommen: rot sauber beobachtet (Filter wirkungslos/Schlüsselmengen-
  Fehler, 6 Component-Fehler; ehrlich benannt: zwei eigene Testfehler
  korrigiert, ein Pin in document-dates.test.ts nicht separat rot), danach
  grün: `test:unit` 274/274, `test:component` 754/754 (Dateien-Datei 22
  Fälle), `test:integration` 495/495 (documents 152, davon 13 neu:
  Filtermatrix, beide DST-Grenzen, fällig-heute, Dreiwertigkeit,
  Kombination über vier Achsen, Pagination nach Filter,
  Mandantentrennung, Statement-Zähler, 400-Liste + 7 ungültige Werte),
  `test:coverage` 1523 vollständig (Changed ≥85/80; FilesPanel 99,21%
  Zeilen), `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 16/16 (Passwort 2,4 min im Budget) inkl.
  Dateiindex-Ablauf (Filter setzen → Badge/Fälligkeit → Deep-Link stellt
  wieder her). Notiert: Geldformel `claimMinorSql`/`paidMinorSql` genau
  einmal in SQL definiert (JS-Zweitpfad entfällt, Gleichheit per
  Zeile-für-Zeile-Test gepinnt); drei testseitige Zusatzpfade außerhalb
  der Freigabeliste (veraltete Pins/Fixture, ehrlich dokumentiert, von
  MiMo reviewt); `overdue=false` ist die echte Gegenmenge (auch Belege
  ohne Frist); `df_*`-Namespace derzeit zweigeteilt (url-state.ts nicht
  im Satz – Aufräumslice folgt); `validRows` lehnt Antworten ohne die
  vier Felder ab (Client/Server gemeinsam ausgeliefert); Index = Plan-
  zusage, kein EXPLAIN gemessen. **UI-Hinweis für den Folgeslice:** die
  acht permanent sichtbaren Filter über der Tabelle sind ein bekannter
  Gestaltungsdefekt und werden im UI-Slice Dokumentübersicht durch die
  Bookitup-Kontextspalte (Desktop) bzw. den kompakten Filterdialog
  (mobil) ersetzt. Export (e3) bewusst zurückgestellt.

- [x] **RG-08** — `feat: derive an overdue invoice from its due day`** (26.10.2026)

  RG-08 („Dokumentstatus … überfällig“) nach rein lesender DeepSeek-Analyse
  zu `06f7919`. Staleness: „überfällig“ fehlt als einziger der sieben
  RG-08-Status (sechs existieren bereits als `state`/`offerStatus`/
  `paymentState`/`correctionState`). **Rein abgeleitet, nie gespeichert,
  keine Migration:** `overdue = zahlbar (invoice|deposit_invoice ∧ final)
∧ offener Saldo > 0 ∧ due_date < Mandantenheute` (strikt – „fällig heute“
  ist nicht überfällig; Muster `offerExpired` mit `at`-Parameter,
  DST-sicher). Gilt bei Teilzahlung, Anzahlungen und Schlussrechnungen
  (reduzierter Anspruch), nicht bei Korrekturen/AB/Angeboten, nicht ohne
  Zahlungsziel, nicht bei bezahlt/voll storniert. Typ
  `overdue: boolean | null` (null für nicht zahlbare Belege, konsistent zu
  `paymentState`). Eigene Schlüsselgruppe `overdueKeys` in der
  `include=offer`-Projektion (Metadaten-/Einzelprojektionen unverändert);
  UI-Badge „Überfällig“ als eigenes `<strong>` **neben** „Offen/Teilweise
  bezahlt/Bezahlt“ (Muster „Abgelaufen“, keine neue CSS-Regel); die
  bisherigen „fehlt noch“-Hinweise entfallen. Keine Historie („war
  überfällig“ entsteht nicht); Gutschriften können Überfälligkeit heilen,
  Lastschriften schaffen (natürlicher Anspruchsweg). E2E nutzt
  dokumentiertes Test-Backdating per SQL (reine Testfixture – ein Beleg ist
  am Erstellungstag nie überfällig). Referenz ehrlich: RG-08 Soll,
  Bookitup-UI unbekannt, keine Rechtsaussage (kein Mahnwesen/Zinsen).
  Tests zuerst rot (13 Fälle inkl. zwei DST-Grenzen 2029-10-28/2029-03-25,
  Mandantentrennung über Zeitzone, „Ableiten schreibt nichts“;
  Schlüsselsatz-Pins aussagenerhalten erweitern, `:298–308` unantastbar).
  Coding-Subagent: DeepSeek V4.1 Flash, MiMo besitzt Plan/Docs und reviewt.
  Abgenommen: rot sauber gegen unveränderte Quellen beobachtet (14
  Integrationsfehler „Schlüssel `overdue` fehlt“, 1 Component- und 1
  E2E-Fehler; die Negativfälle waren erwartungsgemäß schon grün), danach
  grün: `test:unit` 274/274, `test:component` 748/748 (2 neu),
  `test:integration` 482/482 (14 neue Fälle: fällig-heute-Grenze,
  ohne Zahlungsziel, bezahlt vor/nach Fälligkeit, Teilzahlung, Anzahlung,
  Korrektur/AB/Angebot nie `true`, Schlussrechnung mit reduziertem
  Anspruch, voll storniert, zwei DST-Grenzen 2029-10-28/2029-03-25,
  Projektionsschlüssel nur `include=offer`, Mandantentrennung Berlin vs.
  Auckland bei gleichem `due_date`, „Ableiten schreibt nichts“,
  Funktionsgrenzen), `test:coverage` vollständig grün (0 ungedeckte
  Zeilen in den neuen Bereichen), `test:workspace`/`test:docs`/schnelle
  Gates/Build grün; E2E auth+template-product-price 16/16 (Passwort 2,1 min
  im Budget) inkl. frischer Rechnung OHNE Badge und nach dokumentiertem
  Test-Backdating (SQL-Fixture, kein Produktweg) Badge neben „Teilweise
  bezahlt“. Notiert: Badge als eigenes `<strong>` ohne neue CSS-Regel;
  keine Historie „war überfällig“; im E2E-Backdating musste
  `payment_term_days=1` mitgesetzt werden (CHECK 0047), die Fixture ist
  sichtbar künstlich; zwei Testerwartungen waren in der GREEN-Phase falsch
  (im Test korrigiert, nicht im Produkt); MiMo-Reviewfix tilgte zwei
  veraltete „Überfällig fehlt“-Stellen (Code-Kommentar
  `document-payments.ts` + Doku).

- [x] **RG-07b** — `feat: print the bank account on an invoice`** (26.10.2026)

  Zweiter RG-07-Unter-Slice nach rein lesender DeepSeek-Analyse zu `e9ccbed`
  (Bankverbindung ist das letzte fehlende RG-07-Feld – Staleness bestätigt:
  nirgends im Repo existiert ein Bankfeld). Migration `0048` (additiv):
  `bank_account text` (1…500 nach `btrim`, Steuerzeichen-Regel wie
  `acceptanceNoteOf` mit erlaubtem `\n`), nur für
  Rechnung/Anzahlung/Korrektur; **keine Einfrier-Spalte** (der fehlende
  Update-Pfad nach Finalisierung friert ein – im Code begründet). Semantik:
  optionaler Freitext, **keine Platzhalter** (wörtlich gedruckt), **keine
  IBAN-/Bankprüfung** (keine Banklogik erfunden), Speichern wie RG-07a
  (undefined = unverändert, null/leer = löschen). Druck als Zeile
  „Bankverbindung: …“ unter der Fälligkeitszeile in der bestehenden
  Print-Option (mehrzeilig per `<br/>`, **keine neue CSS-Regel** – die
  Goldhash-Wächter brechen sonst), ohne Bezug bytegleich. Projektion
  `include=offer` additiv um `bankAccount`; UI/Editor-Feld nur für die
  Rechnungsfamilie wie RG-07a. Kein Mandanten-/Layout-Default (Vorrangregel
  offen); keine Rechts-/Steuerabnahme („abbilden können“). Tests zuerst rot
  (500/501, `\n` vs. Steuerzeichen, Familie/DB-CHECK 23514, Einfrieren,
  Löschen, Bytegleichheit, Mandantentrennung, FK 23503; Goldhash-Wächter
  `document-dates.test.ts:673–681` und `documents.test.ts:298–308`
  unantastbar; fünf Schlüsselsatz-Pins aussagenerhalten um `bankAccount`
  erweitern). Coding-Subagent: DeepSeek V4.1 Flash, MiMo besitzt
  Plan/Docs und reviewt.
  Abgenommen: rot sauber per `git stash` getrennt beobachtet (14 Fehlerbilder
  auf Integrations-/Component-Ebene; ehrlich vermerkt: E2E nicht rot
  beobachtet, der Ablauf braucht den vollen Stack), danach grün:
  `test:unit` 274/274, `test:component` 746/746 (2 neu),
  `test:integration` 468/468 (11 neue Bankfälle: 500/501, `\n` erlaubt/
  Steuerzeichen abgelehnt, Familie + DB-CHECK 23514/23503, Einfrieren nach
  Finalisierung, Löschen, Bytegleichheit Nicht-Rechnungs-Belege,
  Mandantentrennung, Projektion/Routenvertrag), `test:coverage` 1488
  vollständig (Changed ≥85/80), `test:workspace`/`test:docs`/schnelle
  Gates/Build grün; E2E auth+template-product-price 16/16 (Passwort 2,1 min
  im Budget) inkl. Ablauf Banktext → finalisieren → gedruckte Zeile mit
  `<br>` unter dem Zahlungsziel → bytegleiche Nicht-Rechnungs-Belege;
  **nebenbei echter RG-07a-Defekt gefunden und behoben:** der
  Editor-Ladepfad verlor Leistungsdatum/Zahlungsziel beim Neuladen (nächste
  Speicherung hätte sie gelöscht) – im selben erlaubten File korrigiert,
  der Reload-Test beweist es. Notiert: keine Einfrier-Spalte (fehlender
  Update-Pfad friert ein); keine neue CSS-Regel (Goldhash-Wächter intakt);
  Steuerzeichen-Regel in der DB für 0x7F–0x9F möglicherweise laxer als die
  Domäne (sichere Richtung gewählt); Längenmessung UTF-16 vs. Zeichen bei
  Emoji (Domäne strenger, belegt); einmaliger nicht reproduzierbarer
  E2E-Flake an unberührter History-Restore-Stelle (auth.spec.ts:2610–2631,
  bei Wiederholung eigener Kleinslice).

- [x] **RG-07a** — `feat: date an invoice by service and due day`** (26.10.2026)

  Erster der drei RG-07-Unter-Slices nach rein lesender DeepSeek-Analyse zu
  `b906f57` (RG-07 „Rechnungsdatum, Leistungsdatum, Zahlungsziel und
  Bankverbindung müssen unterstützt werden“; RG-08 „überfällig“ folgt
  gesondert). Staleness: RG-07 nicht umgesetzt (keine der vier Felder
  existiert; gedruckt wird heute nur Nummer/Datum/„Gültig bis“). Migration
  `0047` (additiv, kein Backfill): `service_date`, `payment_term_days`
  (0…365, 0 = sofort fällig), `due_date`; Felder nur für
  Rechnung/Anzahlung/Korrektur, optional (RG-07 sagt „unterstützt“),
  im Entwurf editierbar, bei Finalisierung eingefroren (Muster `valid_until`).
  **Tage-Modell:** `due_date` = Rechnungsdatum (= `issued_at`,
  mandantenlokal) + Tage, beim Finalisieren eingefroren – „Ziel vor
  Rechnungsdatum“ wird strukturell unmöglich; **Rechnungsdatum bleibt das
  Ausstellungsdatum** (keine Rückdatierung – fiskalisch heikel, nicht
  erfunden; „unterstützt“ = geführt und gedruckt). `service_date` nie in
  der Zukunft (wie Zahlungen). Gedruckt nur wo gesetzt (Print-Option ohne
  Bezug bytegleich): „Leistungsdatum“ und „Zahlungsziel: … Tage, fällig …“.
  Projektion `include=offer` additiv um die drei Felder; **„überfällig“
  wird NICHT abgeleitet** (eigener nächster Slice, ehrlich offen). Kein
  Mandanten-Default (spätere Einstellungen), keine Bankverbindung (0048),
  keine Rechts-/Steuerabnahme („abbilden können“, nicht „richtig“).
  Tests zuerst rot (neue Datei `tests/integration/document-dates.test.ts`
  inkl. DST-Grenze wie documents.test.ts:2272–2310; `:298–308`
  unantastbar; `offer-draft-editor.test.tsx`-Pins :662/:1067/:1170 beachten).
  Coding-Subagent: DeepSeek V4.1 Flash, MiMo besitzt Plan/Docs und reviewt.
  Abgenommen: rot sauber per `git stash` getrennt beobachtet (12 Fehlerbilder:
  fehlende Spalte/Projektion/Felder, Migrationserwartung; ehrlich vermerkt:
  der Byte-Wächter „Nicht-Rechnungs-Belege bytegleich“ war schon vor der
  Implementierung grün – er pinnt Unverändertheit, die drei Goldwerte
  stammen vom Vor-Slice-Code; ein echter E2E-Rotfall wurde behoben, indem
  der Editor gespeicherte Daten an die Zeile gibt), danach grün:
  `test:unit` 274/274, `test:component` 744/744 (2 neu),
  `test:integration` 456/456 (10 neue Fälle in neuer
  `document-dates.test.ts`: Entwurf ändern, Einfrieren 409 ohne
  Update-Pfad, DST-Grenze 2029-10-27, Term 0/365/366/−1/1,5/NaN,
  Service-Tag-Grenzen inkl. Schalttag, Familie-Anwendung + DB-CHECKs
  23514/23503, Bytegleichheit, Mandantentrennung, Projektion;
  `:298–308` unantastbar), `test:coverage` 1474 vollständig (Changed
  ≥85/80), `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 16/16 (Passwort-Szenario 2,2 min im
  240-s-Budget) inkl. Ablauf Entwurf → Leistungsdatum 29.02.2020 + 14 Tage
  → finalisieren → gedruckte Zeilen/`due_date` = Mandantentag+14 →
  AB/Angebot-HTML ohne beide Labels. Notiert: Service-Tag-Grenze ist
  „nicht nach dem Mandanten-Heute“ (bewusst strenger, später lockerbar);
  `due_date` ausschließlich abgeleitet (nie Eingabe); „überfällig“ bleibt
  offen (RG-08 eigener Slice); kein `due_date`-Index (kommt mit (e));
  eine bewusste Zusatzanpassung der vier exakten Schlüsselsatz-Pins in
  `documents.test.ts` (Aussage erhalten); AJV-Coercion-Falle (null vor
  String im `anyOf`) dokumentiert.

- [x] **BKP019.c3.2** — `feat: settle a final invoice against its deposits`** (26.10.2026)

  Zweiter c3-Unter-Slice nach rein lesender DeepSeek-Analyse zu `0640a30`
  (RG-03 „Eine Schlussrechnung muss geleistete Anzahlungen korrekt ausweisen
  und verrechnen“). Staleness: c3.2 nicht begonnen; **zentrale Analysebefunde
  werden eingehalten:** (1) `documents_one_invoice` garantiert bereits
  `order_invoiced` (genau eine Rechnung je Bestätigung, rollenunabhängig –
  Index bleibt unangetastet); (2) der Abzug wirkt in genau zwei Stellen
  (Forderungsberechnung + Projektion), sonst „Offener Betrag“ ≠
  Erfassungsgrenze. Modell: Migration `0046` additiv ohne Backfill
  (`invoice_role='final'`/NULL=Standard; `deposit_applied_minor` wird beim
  Finalisieren eingefroren); `POST …/final-invoice` aus finaler Bestätigung
  erzeugt einen bearbeitbaren Rechnungsentwurf mit Rolle „Schlussrechnung“;
  **Verrechnungsblock** (Print-Option nach c2-Muster, nur bei Bezug) zeigt
  „Anzahlungen gesamt / davon geleistet / Zu zahlender Betrag“ – gedrucktes
  Brutto bleibt die volle Auftragssumme; eingefroren wird der Abzug =
  **Summe der finalisierten Anzahlungs-Bruttosummen** (nur „geleistet“ wäre
  eine Doppelforderung: 1.690 − 1.300 = 390), „davon geleistet“ ist reine
  Anzeige. Guards: Zahlungen auf Schlussrechnungen nur bis zum reduzierten
  Anspruch; der Bestätigungs-Kredit-Guard zählt künftig auch
  Anzahlungszahlungen. Schlussrechnung ohne Anzahlungen erlaubt (0/0/voll);
  spätere Anzahlungs-/Gutschriftänderungen ändern die eingefrorener
  Schlussrechnung nie (Korrektur nur über eigene Folgedokumente). Die drei
  gepinnten Lücken-Texte („… noch nicht verfügbar“) werden auf den
  tatsächlichen Stand gebracht. KEINE Steuergruppenaufteilung des Abzugs
  behauptet; keine Rechts-/Steuerabnahme. Tests zuerst rot (16 Negativfälle,
  `documents.test.ts:298–308` unantastbar, `PaymentBalance` ohne neues
  Feld). Coding-Subagent: DeepSeek V4.1 Flash, MiMo besitzt Plan/Docs
  und reviewt.
  Abgenommen (inkl. Nachträgen c3.2b „Über-Verrechnung verhindern“ und
  c3.2c „Verrechnungsbetrag auf korrigierte Ansprüche“): rot beobachtet
  (RED je Nachtrag sauber getrennt, u. a. der Beweis, dass die dokumentierte
  Lösung „per Korrektur reduzieren“ unter Bruttosummen-Regel tot war),
  danach grün: `test:unit` 274/274, `test:component` 742/742,
  `test:integration` 446/446 (Kopie/Rolle, Dublette seq.+parallel, exakter
  1.690/1.300/390-Verrechnungsbetrag, Einfrieren gegen spätere Änderungen,
  0-Anzahlungen, beide Kredit-Guard-Richtungen, DB-CHECKs; Nachtrag b:
  Über-Verrechnung 409 `deposits_exceed_order` mit unversehrtem Entwurf,
  Grenzfall exakt/1 Cent; Nachtrag c: Gutschrift senkt, Lastschrift erhöht
  den Verrechnungsbetrag, Entzerrung einer Über-Verrechnung finalisiert
  danach), `test:coverage` vollständig grün (documents.ts 92,91%
  Statements), `test:workspace`/`test:docs`/schnelle Gates/Build grün;
  E2E auth+template-product-price 16/16 inkl. Ablauf Bestätigung + zwei
  Anzahlungen (30/10) + 20 gezahlt → Schlussrechnung mit Block 40/20/60 →
  Finalisierung friert 4.000 ein → Teilzahlung 30 → 30,01 abgelehnt →
  Quell-PDFs bytegleich. Notiert: `deposit_applied_minor` ist `bigint`
  (Wertebereich wie alle Geldspalten; bewusste Abweichung vom int4-Vorschlag);
  „davon geleistet“ bleibt live (nur der Abzug ist eingefroren); die
  Verrechnung zählt korrigierte Ansprüche (ohne Korrekturen = Bruttosumme,
  c3.1-Beispiel unverändert); Grenze ehrlich: eine Über-Verrechnung aus VOLL
  BEZAHLTEN Anzahlungen lässt sich weiterhin nicht per Gutschrift entzerren
  (der Kredit-Guard begrenzt Gutschriften durch geleistetes Geld –
  Rückzahlungslücke, unverändert Nicht-Scope); genau eine Rechnung je
  Bestätigung (Standard ODER Schluss) bleibt DB-garantiert; keine
  Steuergruppenaufteilung behauptet.

- [x] **BKP019.c3.1 — `feat: invoice a deposit of a confirmed order`** (26.10.2026)

  Erster der beiden c3-Unter-Slices nach rein lesender DeepSeek-Analyse zu
  `1a2307e` (RG-02 „Anzahlungsrechnung“, DV-02; RG-03 „Schlussrechnung“ folgt
  in c3.2). Staleness: c3 fehlt vollständig – `deposit_invoice` ist nur
  Enum-/Vorlagen-/Nummernkreis-/Beschriftungswert; vier Sperren blockieren
  heute (Zahlungs-Guard, Quell-CHECK, Korrektur-Quelle, Entwurfsbearbeitung);
  kein Test finalisiert je eine Anzahlung. c3.1: `POST …/deposit-invoice`
  aus finaler Auftragsbestätigung erzeugt einen bearbeitbaren
  Anzahlungsentwurf (Positionen 1:1 als Magnituden, Summen exakt, Betreff
  „Anzahlungsrechnung für {{contact}}“, `source_document_id` = Bestätigung);
  **mehrere Anzahlungen je Bestätigung sind erlaubt** (Raten, kein Unique –
  Doppelklick erzeugt per Guard/Test GENAU eine); Nummernkreis `AZ-` (0027).
  Migration `0045` erweitert Quell-CHECK/Blanko-Regel additiv
  (`deposit_invoice` mit Quelle erlaubt, Blanko-Anzahlung bleibt 23514);
  **Anzahlungen sind korrigierbar** (c2-Quellregel auf
  `invoice|order_confirmation|deposit_invoice`); Zahlungen gelten auch für
  Anzahlungen (Zahlungsstand/„Offener Betrag“); Entwurfsbearbeitung wie
  andere Belegarten (Editor-Überschrift „Anzahlungsrechnung bearbeiten“);
  UI: „Anzahlung erstellen“ neben „Rechnung erstellen“, Anzahlungszeile mit
  Quelle/Zahlungsstand, ehrlicher Hinweis dass die Verrechnung in der
  Schlussrechnung mit c3.2 kommt. **Für c3.2 verbindlich festgehalten:**
  Saldoabzug = abgerechnete Anzahlungs-Bruttosumme (nur „geleistet“ wäre eine
  Doppelforderung), „davon geleistet“ nur Ausweis, `invoice_role` +
  `deposit_applied_minor` (Finalisierung friert ein). Referenz ehrlich:
  NK-01 nennt Anzahlung nicht (AZ- aus DV-02/0027, kein erfundener Kreis;
  Schlussrechnung bleibt RE-), Bookitup-UI unbekannt, keine Rechts-/Steuer-
  abnahme. Tests zuerst rot (18 Fälle, `documents.test.ts:298–308`
  unantastbar). Coding-Subagent: DeepSeek V4.1 Flash, MiMo besitzt
  Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (37 Fehlschläge gegen per `git stash`
  zurückgenommene UI-Kernstellen: fehlende Methode/Route/UI/Spalte –
  sauber getrennt), danach grün: `test:unit` 274/274, `test:component`
  735/735 (6 neu), `test:integration` 425/425 (12 neue c3.1-Fälle +
  Zahlungsfälle auf Anzahlungen: Zweitanlage/Raten, Rückzug, Version,
  Parallelität, AZ-Nummer, Renderer-Rollback, Entwurfsbearbeitung,
  Korrektur der Anzahlung, PDF-Unveränderlichkeit, Mandantentrennung,
  Blanko-DB 23514; `:298–308` unantastbar), `test:coverage` vollständig
  grün (documents.ts 92,90% Statements, document-payments.ts 96,39%),
  `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 16/16 inkl. Ablauf finale Bestätigung →
  Anzahlung (`AZ-JJJJ-NNNN`, Quelle) → Teilzahlung 30,00 € auf 100,00 € →
  „Teilweise bezahlt“/offen 70,00 € → Korrektur der Anzahlung mit
  AZ-PDF-Link → Bestätigungs-/Rechnungs-PDF bytegleich, axe-Audit
  `event-anzahlungsrechnung` 0 Verstöße. Notiert: Anzahlungshöhe entsteht
  durch Kürzen der Positionen im Entwurf (kein Prozent-/Festbetrag-
  Parameter, keine zweite Rundung); zwei parallele API-Aufrufe erzeugen
  zwei Anzahlungen (Raten gewollt, Doppelklick per UI-Guard verhindert);
  Projektionserweiterung bewusst nur `payable`/`paymentState` (Storno-Stand/
  Restbetrag fehlen Anzahlungen – Lücke für c3.2); kein
  `order_invoiced`-Guard und der Bestätigungs-Kredit-Guard zählt noch keine
  Anzahlungszahlungen (beides c3.2); ein alter Hinweistext
  „Anzahlungs- … noch nicht verfügbar“ wurde entpinnt und aktualisiert.

- [x] **BKP019.d — `feat: record incoming payments against a finalized invoice`** (26.10.2026)

  Unter-Slice (d) von BKP019 nach rein lesender DeepSeek-Analyse zu `9d8e8a2`
  (RG-09 „Zahlungseingänge mit Datum, Betrag, Zahlweg und Notiz“). Staleness:
  (d) nicht begonnen (keine Tabelle/Route/UI); Zusatzbefunde: kein Zahlungsziel
  (RG-07 offen) und der c2-Über-Gutschrift-Guard kennt Zahlungen nicht. Neu:
  Migration `0044_document_payments` (append-only, keine Unique wegen
  Teilzahlungen, Audit `payment.recorded`); `document-payments.ts` mit
  Erfassung nur gegen **finale Rechnungen** (`POST /api/v1/documents/:id/
payments`: Datum nicht in der Zukunft, Betrag ≥1, Zahlweg
  `bank_transfer|cash|card|other` = eigene dokumentierte Konvention, Notiz
  ≤2000), `lockTenant`/Admin/Audit in einer Transaktion; **Überzahlung 409
  `overpaid`** (Σ Zahlungen + neu ≤ offener Saldo); **erweiterter
  Kredit-Guard aus c2:** `Σ Gutschriften + Σ Zahlungen ≤ Brutto + Σ
Lastschriften` – solange es keine Rückzahlungslogik gibt, darf nicht
  gutgeschrieben werden, was bezahlt wurde (dokumentierter Zwischenzustand).
  Abgeleitete Werte (nie gespeichert): Zahlungsstand `none|partial|paid` +
  offener Betrag (`Brutto + Σdebit − Σcredit − ΣZahlungen`; die fehlende
  Lastschriftensumme wird in der Projektion ergänzt); „überfällig“ bleibt
  offen (RG-07 = eigener Slice, nicht erfunden). UI: Zahlungsstand/„Offener
  Betrag“ auf der Rechnungszeile, kompakte Zahlungserfassung/-liste nur bei
  finalen Rechnungen, ehrlicher Hinweis „bezahlt“ nur aus erfassten
  Zahlungen (nie aus Druck), Zahlungen unveränderlich. Referenz ehrlich:
  RG-08/09 Lastenheft-Soll, Bookitup-Zahlungs-UI unbekannt, keine Rechts-/
  Steuerabnahme, keine Bank-/PSP-Anbindung. Tests zuerst rot (Negativfälle
  inkl. Zukunft/0/negativ, Überzahlung, Parallelität, kein PATCH/DELETE,
  erweiterter Kredit-Guard; `documents.test.ts:298–308` unantastbar).
  Coding-Subagent: DeepSeek V4.1 Flash (gleiche Delegationsform), MiMo
  besitzt Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (14/15 Integrationstests gegen entfernte
  Migration – echtes Produkt-RED; ehrlich getrennt: sechs Harness-/Testfehler
  wurden beim Rotlauf repariert und benannt), danach grün: `test:unit`
  274/274, `test:component` 729/729 (6 neu), `test:integration` 410/410
  (16 neu: Erfassung+Audit, Teilzahlung→bezahlt ohne Versionssprung,
  Überzahlung 409 ohne Zeile/Audit, Datums-/Betrags-/Zahlweg-/Notizgrenzen,
  Nicht-Rechnung/Entwurf/fremd, Administratorrecht, Parallelzahlung (genau
  eine), Routen inkl. kein PATCH/DELETE, erweiterter Kredit-Guard
  „50,00 € gezahlt → höchstens 223,10 € gutgeschrieben“, Projektion nur in
  `include=offer`, Mandantentrennung, DB-CHECKs/FK/kein Cascade),
  `test:coverage` 1413 vollständig (Changed 91,8%/80,7%),
  `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 16/16 inkl. Ablauf zweite Rechnung: offen →
  40,00 € → teilweise → 60,00 € bar → bezahlt/0,00 € → Überzahlung
  abgelehnt, DB-/Audit-/Projektionsnachweise, PDF/Hash unverändert,
  PATCH/DELETE 404. Notiert: „überfällig“ fehlt ehrlich (RG-07 =
  Zahlungsziel eigener Slice); keine Rückzahlungslogik (bezahlt wird nicht
  gutgeschrieben – dokumentierter Zwischenzustand); kein
  Idempotenzschlüssel (UI blockt Doppelklick, Netz-Retry theoretisch
  möglich – Kandidat für späteren Beleg-Mechanismus); Überzahlungsregel
  lebt unter `lockTenant`, nicht strukturell in der DB; AJV coerct
  numerische Strings; Zahlwegwerte sind eigene Konvention; ein
  vorbestehender Parallelitäts-Flake (testcontainers file-lock in
  worker-main.test.ts) fiel einmal aus, Wiederholungslauf grün.

- [x] **BKP019.c2 — `feat: correct a finalized invoice with a credit or debit correction`** (26.10.2026)

  Unter-Slice (c2) von BKP019 nach rein lesender DeepSeek-Analyse zu `c2e8ef2`
  (RG-02 „Rechnungskorrektur/Storno“). Zwei Befunde prägen den Slice: (1)
  Negieren ist mit der bestehenden `roundedRatio`-Rundung NICHT exakt
  (BigInt-Schnitt zur Null: 5/5/0 wird zu −4/−3/−1) – negative Beträge auf
  Zeilenebene wären also ungenau; (2) ein halbfertiger, fachlich falscher
  Pfad existiert (Vorlagenart `correction` erzeugt unbearbeitbare Entwürfe
  mit `KO-`-Nummer und positiven Beträgen). Gewähltes Modell B′:
  `correction_direction` (`credit|debit`) auf Belegebene, gespeicherte
  Summen bleiben nicht-negative Magnituden, die signierte Summe ist
  `−1 ×` gespeichert (per Konstruktion exakt – `document-totals`/DB-CHECKs
  unangetastet). Migration `0043`: Richtungs-CHECK, Quellpflicht für
  `correction` (Quelle = finalisierte `invoice` ODER `order_confirmation`,
  keine Kettenkorrekturen in diesem Slice), Blanko-Regel nur additiv
  (`invoice`-Klausel wörtlich, `correction` ohne Quelle bleibt 23514),
  partieller Unique nur auf offene Entwürfe. Erzeugung
  `POST /api/v1/documents/:id/correction` (Pflicht-`version`, Richtung),
  bearbeitbarer Entwurf mit Positionen als Magnituden (Standard 1:1),
  Betreff „Rechnungskorrektur für {{contact}}“, Finalisierung mit `KO-`-Nummer;
  Über-Gutschrift-Guard beim Finalisieren (`credit`-Summe der Quelle +
  neue Bruttosumme ≤ Quellbrutto, `lockTenant`); Storno-Stand der Rechnung
  (`none|partial|full`) wird in der Projektion ABGELEITET (nie gespeichert,
  RG-08 „storniert“ ohne Unveränderlichkeitsbruch); UI zeigt Richtungswahl,
  verbleibende kreditierbare Summe und abgeleiteten Stand; Bezugszeile +
  Korrektur-Summenblock nur bei gesetztem Bezug (c1-Bytegleichheit bleibt).
  Halbfertiger Vorlagen-Korrekturpfad wird gesperrt (klarer Fehler).
  Saldenformel für (d) dokumentiert: `gross + Σdebit − Σcredit − ΣZahlungen`.
  Referenz ehrlich: RG-02/08/NK-01 sind Lastenheft-Soll, Bookitup-Korrektur-
  belege unbekannt, keine Rechts-/Steuerabnahme. Tests zuerst rot (18 Fälle
  inkl. Über-Gutschrift, bytegleiche Originale, Vorlagenpfad-Ablehnung;
  gepinnte Projektionsschlüssel bewusst um drei erweitert,
  `documents.test.ts:298–308` unantastbar). Coding-Subagent: DeepSeek
  V4.1 Flash (gleiche Delegationsform), MiMo besitzt Plan/Docs und reviewt.
  Abgenommen (inkl. Nachtrag c2b „Korrektur-Entwurf in der UI bearbeitbar“):
  rot beobachtet (27 Fehlschläge gegen per `git stash` ausgeblendeten Kern –
  fehlende Methode/Spalte/Schlüssel/Route/Projektion; Nachtrag: fehlende
  Bearbeiten-Aktion), danach grün: `test:unit` 274/274, `test:component`
  722/722 (5+1 neu), `test:integration` 393/393 (14 neu: Quelltyp/Status,
  Doppelentwurf, Über-Gutschrift 409 `credit_exceeds_invoice`, `KO-`-Nummer/
  Parallelität/Rollback, bytegleiche Originale, Mandantentrennung,
  23514/23503, Projektion `correctionState`/`remainingCredit`, Route,
  Vorlagenpfad-Ablehnung 400 `invalid_kind`), `test:coverage` vollständig
  grün (Changed 93,3% Zeilen), `test:workspace`/`test:docs`/schnelle
  Gates/Build grün; E2E auth+template-product-price 16/16 inkl. Ablauf
  finale Rechnung → Gutschrift → `KO-JJJJ-NNNN` → abgeleiteter Stand
  „storniert“/0,00 € → bytegleiche Quell-PDFs → zweite Gutschrift 409, im
  Nachtrag: Korrektur-Entwurf öffnet den geteilten Editor (eigene
  Überschrift/Verwerfen-Text), Positionsänderung wird gespeichert und
  finalisiert, Original bleibt unverändert. Notiert: keine Kettenkorrekturen
  (Quelle `correction` = 400); Bezugsdaten reisen als reine Print-Option im
  Layout-Objekt (document-snapshot.ts nicht im Satz; ohne Bezug bleibt das
  HTML zeichengleich – Bedingung der c1-Bytegleichheit); Bytegleichheit über
  hash-adressierte Artefakte geprüft, nicht über zweiten Renderlauf;
  Vorlagenhinweis in der Verwaltung fehlt noch (DocumentTemplatesPanel nicht
  im Satz – Doku benennt es ehrlich); `debit` ist absichtlich unbegrenzt,
  E2E deckt nur `credit` (derselbe Editorpfad).

- [x] **BKP019.c1 — `feat: invoice a confirmed order with its own number`** (26.10.2026)

  Erster Unter-Slice von BKP019.(c) nach rein lesender DeepSeek-Analyse zu
  `87e5b99`. Staleness-Befund: (c) fehlt vollständig – die Rechnungsarten sind
  nur Enum/Vorlagenart/Nummernkreis; die eigentliche Blockade ist der
  Blanko-CHECK (`documents.test.ts:298–308`: vorlagenlose `invoice` = 23514).
  Neu: `POST /api/v1/documents/:id/invoice` erzeugt aus einer **finalen
  Auftragsbestätigung** einen bearbeitbaren Rechnungsentwurf (Positionen 1:1,
  Summen exakt = Quellendsummen, Betreff „Rechnung für {{contact}}“,
  Einleitung/Schluss kopiert, `PUT /draft`-Rechte für `invoice`), finalisiert
  mit eigener Nummer im Rechnungsnummernkreis (NK-01/NK-05 bestehende
  Verträge). Migration `0042` weitet die Quellmechanik aus 0041 auf
  `invoice` aus (CHECK/mandantengebundener FK/partieller Unique-Index =
  genau eine Rechnung je Quelle, Dublette 409 ohne Nummernverbrauch);
  Quellanzeige über die bestehende `include=offer`-Projektion (keine neuen
  Schlüssel in gepinnte Antwortformen). Keine Rechnung für zurückgezogene
  Quellen; die Blanko-Sperre bleibt unverändert (nur der Quellpfad ist neu).
  **Ersatzbeleg-Entscheidung (dokumentiert):** Dublettensperren bleiben
  endgültig; finalisierte Belege werden nie ersetzt, sondern nur durch
  Korrektur-/Storno-Folgedokumente ergänzt (c2 mit Vorzeichenmodell –
  negative Beträge sind heute auf vier Ebenen verboten). Nicht im Slice:
  Anzahlung/Schlussrechnung (brauchen Zahlungsaussage aus (d)),
  Korrektur/Storno, Pflichtangaben RG-04/RG-07 (eigener Slice) – die Lücken
  werden ehrlich benannt statt durch einen „vollständig“-Eindruck verdeckt.
  Referenz ehrlich: RG/NK sind Lastenheft-Soll, Bookitup-Rechnungs-UI
  unbekannt, keine Rechts-/Steuerbehauptung. Tests zuerst rot (≥16
  Negativfälle; `documents.test.ts:4692–4700` bewusst präzisieren,
  `documents.test.ts:298–308` unantastbar). Coding-Subagent: DeepSeek
  V4.1 Flash (gleiche Delegationsform), MiMo besitzt Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (13 Integrationsfehler fehlender Methode,
  DB-Vertrag/Migrationserwartung, 7 Component-/E2E-Feeler), danach grün:
  `test:unit` 274/274, `test:component` 716/716 (9 neu),
  `test:integration` 379/379 (15 neu: Positions-/Summengleichheit, Art-/
  Statusvertrag, Dublette ohne Nummernverbrauch, Parallelität/Rollback,
  eigene `RE-`-Nummer, Unveränderlichkeit, Mandantentrennung, DB-CHECKs
  23514/23503/23505, Projektion, Routenvertrag; Quell-CHECK-Test bewusst
  präzisiert – `deposit_invoice` bleibt negativ, `:298–308` unantastbar),
  `test:coverage` 1369 vollständig (Changed 93,24% Zeilen/85,53% Zweige),
  `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 16/16 inkl. Ablauf finale Bestätigung →
  Rechnung mit kopierten Positionen → Dublette → Finalisierung
  `RE-JJJJ-NNNN` → PDF, Angebots-/Bestätigungs-PDF bytegleich. MiMo-
  Reviewfix: Editor-Überschrift/Verwerfen-Dialog auch für Rechnungen
  artabhängig. Notiert: Doppelverrechnung über den Vorlagenpfad bleibt
  möglich (Unique deckt nur den Quellpfad; bewusst, da der Vorlagenpfad
  unverändert bleiben soll); die DB erzwingt nicht „Quelle ist eine
  Bestätigung“ (Anwendung prüft `invalid_kind`); Pflichtangaben RG-04/RG-07,
  Anzahlung/Schlussrechnung/Korrektur/Zahlungen fehlen ehrlich (UI-Hinweis);
  „final“ heißt „eingefroren“, nicht „rechtlich vollständig“.

- [x] **BKP019.b — `feat: confirm an accepted offer without retyping positions`** (26.10.2026)

  Unter-Slice (b) von BKP019 nach rein lesender DeepSeek-Analyse zu `ef664b3`
  (Lastenheft AG-05: angenommenes Angebot ohne erneute Positionserfassung in
  eine Auftragsbestätigung übernehmen). Staleness-Befund: (b) fehlt vollständig
  – `order_confirmation` ist reiner Enumwert; zwei nicht offensichtliche
  Blockaden werden behoben (Blanko-CHECK erlaubt vorlagenlos nur Angebote;
  `PUT /draft` verweigert Nicht-Angebotsarten, sodass eine Bestätigung sonst
  den Angebotstext unkorrigierbar drucken würde). Neuer Erzeugungsweg
  `POST /api/v1/documents/:id/order-confirmation` mit Statusvertrag
  final+accepted und Pflicht-`version`; erzeugt einen BEARBEITBAREN
  Bestätigungsentwurf mit Positionen 1:1 aus dem Angebot (Bruttopreise,
  Steuer-/Rabatt-Basispunkte unverändert, keine Umrechnung; Summen serverseitig
  exakt = Angebotsendsummen), Texten aus dem Angebot (Betreff „Auftrags-
  bestätigung für {{contact}}“, Einleitung/Schluss korrigierbar) und
  Quellverknüpfung `source_document_id` (Migration `0041` mit
  mandantengebundenem FK, CHECK nur für Bestätigungen, partiellem
  Unique-Index = genau eine Bestätigung je Angebot, endgültig; Dublette → 409
  ohne Nummernverbrauch). Spätere Änderungen an Angebot oder Bestätigung
  beeinflussen sich nie gegenseitig (Pflichttest beide Richtungen); die
  Bestätigung finalisiert art-agnostisch mit eigener Nummer. UI-Aktion nur
  bei `accepted`-Angeboten; Quellnummer sichtbar. Referenz ehrlich: AG-05
  ist Lastenheft-Soll, Bookitup-UI unbekannt, die Bestätigung ist KEIN
  Rechnungsbeleg. Tests zuerst rot (17 Fälle inkl. Übernahme-Gleichheit,
  Dublette, Rollback/Parallelität, DB-CHECKs; `documents.test.ts:298–308`
  bleibt unantastbar). Coding-Subagent: DeepSeek V4.1 Flash (gleiche
  Delegationsform), MiMo besitzt Plan/Docs und reviewt.
  Abgenommen (inkl. Nachtrag BKP019.b2 „Bestätigungsentwurf in der UI
  bearbeitbar“): rot beobachtet (13 Integrationsfehler fehlender Methode,
  fehlende Route/UI-Aktion, Migrationserwartung; Nachtrag: fehlende
  Bearbeiten-Aktion), danach grün: `test:unit` 274/274, `test:component`
  707/707, `test:integration` 364/364 (16 neue Pflichttests: Positions-/
  Summen-/Steuer-/Rabatt-/Preisbasisgleichheit, Status-/Artvertrag,
  Fremdmandant, Dublette 409 ohne Nummernverbrauch, Parallelität/Rollback,
  Unabhängigkeit beide Richtungen, eigene Nummer/PDF, fehlender
  Nummernkreis, DB-CHECKs 23514/23503/23505, Projektion, HTTP-Route),
  `test:coverage` 1343 vollständig (Changed ≥85/80),
  `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 16/16 inkl. Ablauf angenommenes Angebot →
  Bestätigung mit kopierten Positionen (kein Editor geöffnet) →
  Dublettenerklärung → Finalisierung mit eigener Nummer → Quellhinweis,
  Angebots-PDF bytegleich; im Nachtrag: Bestätigungsentwurf öffnet den
  geteilten Editor mit eigener Überschrift, geänderte Texte werden
  gespeichert und finalisiert. MiMo-Reviewfix: auch der Verwerfen-Dialog des
  Editors ist jetzt artabhängig („Änderungen an der Auftragsbestätigung“).
  Notiert: Dublettensperre ist endgültig (Ersatzbeleg = Entscheidung in (c));
  `validity_days` wird aus Vorlagengründen kopiert, fachlich inert für
  Bestätigungen; Angebot ohne Kontakt/Event wird mit `missing_reference`
  abgelehnt statt mit erfundenem Inhalt bestätigt; die Erzeugung antwortet in
  der alten Zeilenform, die Quelle erscheint über `include=offer`.

- [x] **BKP019.a — `feat: record how an offer was accepted`** (26.10.2026)

  Unter-Slice (a) von BKP019 nach rein lesender DeepSeek-Analyse zu `44a055f`
  (Lastenheft AG-06/AG-08). Zwei zentrale Befunde werden behoben: der
  Annahmezeitpunkt darf NICHT `status_changed_at` sein (beim Rückzug
  überschrieben – eigene Spalte `accepted_at`), und der Idempotenz-No-op darf
  abweichende Angaben nicht still verschlucken (identische Wiederholung =
  No-op, abweichende = 409 `acceptance_conflict`). Migration `0040`:
  `accepted_at`, `acceptance_channel` (email|phone|pdf|other aus AG-06),
  `acceptance_note` (≤2000), `acceptance_file_id` (FK auf `library_files`,
  zusammengesetzt mandantengebunden), vier benannte CHECKs, kein Backfill,
  `schema.ts` unverändert. „Angenommen“ öffnet eine kompakte Eingabe
  (Kanal Pflicht, Zeitpunkt optional mit Default jetzt – Zukunft verboten,
  Notiz optional, Anhang optional als Verweis auf eine eigene nicht
  archivierte `available`-Datei; „unverprüft“ bleibt sichtbar, kein
  Scan-Versprechen, ohne Eventverknüpfung alle eigenen Dateien). Rückzug
  erhält die Annahmedaten unverändert lesbar (Regressionstest). Erweiterung
  der bestehenden Route/Prozedur (genau ein Lock/Version/Audit-Pfad),
  Projektion `include=offer` zeigt die Annahmedaten, Eventansicht zeigt
  Kanal/Zeitpunkt/Notiz/Anhang-Dateiname. Referenz ehrlich: Kanalwerte nur
  aus AG-06/08, Bookitup-Annahme-UI unbekannt, keine Rechtsaussage.
  Tests zuerst rot (≥16 Fälle inkl. Ungültigfällen, FK/CHECK 23514, Tenant,
  Version, unveränderte Übergangsmatrix/`state`-Verträge).
  Coding-Subagent: DeepSeek V4.1 Flash (gleiche Delegationsform), MiMo
  besitzt Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (Typfehler der fehlenden Details +
  Component-Suite 10/35 gegen den Altstand; ehrlich vermerkt: der
  Integrationslauf traf teilweise bereits gebauten Kern – als
  „Feature-fehlte“-Beleg dienen Typfehler und Component-Lauf), danach grün:
  `test:unit` 274/274, `test:component` 699/699 (7 neu), `test:integration`
  348/348 (12 neu: Kanal/Zeit/Notiz/Anhang, fünf ungültige Kanalwerte,
  Zukunfts-/Grenzzeitpunkte, Notizgrenzen, fremde/unbekannte/archivierte
  Anhang-ID, No-op vs. `acceptance_conflict`, Regression „Annahme → Rückzug →
  Daten bleiben lesbar“, vier DB-CHECKs + Fremdmandanten-FK, Routenverträge,
  Unveränderlichkeit von state/Nummer/Snapshot/PDF/Summen), `test:coverage`
  vollständig grün (Changed-Code 91,0% Zeilen/85,8% Zweige),
  `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 16/16 inkl. echter synthetischer
  Bibliotheksdatei (Anhang, Bytevergleich-Download), Annahmeformular ohne
  Schreibzugriff beim Öffnen, Rückzug lässt Annahme sichtbar. Impeccable-
  Finish-Detektor ohne Befund. Notiert: eine gespeicherte Annahme ist im UI
  nicht korrigierbar (409 bei Abweichung – ausdrücklicher Korrekturpfad als
  eigener späterer Slice); DB-CHECK erlaubt Annahmedaten auch bei
  `withdrawn` (Voraussetzung für den Regressionstest, Domäne unterscheidet);
  Anhang-Picker ohne Eventbezug listet alle eigenen Dateien (BKP020-Reste);
  `datetime-local` wird als Mandanten-Wandzeit gedeutet.

- [x] **BKP019.0 — `feat: track offer validity and status transitions`** (26.10.2026)

  Erster Unter-Slice von BKP019 (kommerzieller Dokumentablauf; Ticket verlangt
  zwingende Unterteilung) nach rein lesender DeepSeek-Analyse zu `27fb085`.
  Staleness-Befund: (0) ist nicht umgesetzt – `withdrawn` ist ein Enum ohne
  Schreiber, die Gültigkeit nur eine Tageszahl mit bei jedem Rendern neu
  berechneter Frist (gedruckte Frist verschiebt sich mit dem
  Finalisierungszeitpunkt, widerspricht AG-02). Neu: **zweite Statusachse**
  `offer_status` (sent/accepted/withdrawn) getrennt von `state`
  (Inhaltsreife draft|final|withdrawn); Migration `0039` mit `valid_until`
  (beim Finalisieren einmalig fixiert – heutige Drucksemantik eingefroren,
  danach bytegleiche PDFs über alle Statuswechsel), `status_changed_at`,
  Audit-CHECK-Erweiterung und datenerhaltendem Backfill (bestehende finale
  Angebote erhalten die heute gedruckte Frist, `offer_status` bleibt NULL =
  ehrlich „kein Anspruch“). „Abgelaufen“ wird in der Mandantenzeitzone
  abgeleitet (kein Worker, keine Schreibaktion). Explizite Übergänge:
  null→sent, null→withdrawn, sent→accepted, sent→withdrawn,
  accepted→withdrawn; `withdrawn` terminal (Kopie = neuer Datensatz);
  ungültige Übergänge 409, erneute identische Aktion idempotent ohne zweiten
  Audit, versioniert, nur für `kind='offer'`, Audit in derselben Transaktion.
  UI in EventDocuments: Statuszeile mit Fachstatus/„Gültig bis“/abgeleitetem
  „Abgelaufen“, Aktionen nur bei zulässigem Übergang, Bestätigung bei
  Zurückziehen. Der bestehende `state`-Vertrag bleibt unverändert
  (documents.test.ts:2396: `state=sent` bleibt 400). KEINE Automatik aus
  E-Mail/Druck, keine Annahme-/Versanddetails (kommen in (a)), keine
  Rechnungs-/Zahlungslogik, keine Rechts-/Steuerbehauptungen (Referenz: nur
  Spalten „Status“/„Frist“ belegt, Werte UNBEKANNT). Tests zuerst rot
  (Übergangsmatrix, DST-Grenze, bytegleiche PDF, CHECK-Verstoß, Backfill,
  UI). Coding-Subagent: DeepSeek V4.1 Flash (gleiche Delegationsform), MiMo
  besitzt Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (10/12 neue Integrationstests + 8/8
  Komponententests gegen per `git stash` zurückgesetzten Kern; ehrlich vermerkt:
  zwei reine DB-Tests waren migrationsabhängig schon grün, kein E2E-RED möglich
  ohne UI), danach grün: `test:unit` 274/274, `test:component` 692/692,
  `test:integration` 336/336 (vollständige Übergangsmatrix, verbotene
  Übergänge ohne Zustandsänderung, Idempotenz ohne zweiten Audit,
  Versionskonflikt, Tenant/Admin, `invalid_kind`, DB-CHECK 23514,
  DST-Grenze Europe/Berlin 2029-03-25, bytegleiche PDF über alle Wechsel,
  `state=sent` bleibt 400, Backfill gegen Vor-0039-Stand), `test:coverage`
  vollständig grün (1302 Tests; documents.ts 93,38% Statements,
  EventDocuments.tsx 95,95%; alle neuen Zeilen abgedeckt),
  `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 16/16 inkl. echtem Ablauf finalisieren →
  versendet → angenommen → zurückgezogen mit sichtbarer Frist und
  bytegleichem PDF. Notiert: `AuditAction`-Union ohne die neuen Aktionen –
  genau eine dokumentierte Typverengung an der Aufrufstelle,
  `appendAudit` bleibt einziger Audit-Schreibpfad (Folgeslice erweitert die
  Union); die neuen Spalten sind für Drizzle unsichtbar (schema.ts
  unverändert), die Achse erscheint nur über `include=offer`/die neue Route –
  bewusst, um alte Antwortformen schlüsselgleich zu halten; die globale
  Dateiliste zeigt weiterhin nur die Inhaltsreife (Frist-/Statusfilter folgen
  in BKP019-(e)); ein finales Angebot ohne Statusclaim liest nach Fristablauf
  „Abgelaufen“ (wortgetreue Regel); Bytegleichheit mit injiziertem Renderer
  belegt (nicht mit echtem Chromium-PDF).

- [x] **BKP020.1 — `feat: upload and download library files safely`** (26.10.2026)

  Erster vertikaler Unter-Slice von BKP020 (Datei- und Eventbibliothek) nach
  rein lesender DeepSeek-Analyse zu `3feceda`. Staleness-Befund: BKP016/017/018
  sind materiell über frühere Slices geliefert (Plan:941/:939/:937/:931,
  :929, :923–:842), BKP019/BKP020 sind unberührt; `FilesPanel` ist ein
  Dokumentindex über `documents`, keine Dateibibliothek. Neu: tenantgebundene
  Dateientität `library_files` (Migration `0038`): `display_name` nur als
  Daten (Schlüssel ausschließlich aus UUID + abgeleiteter Endung),
  `media_type` pdf/png/jpeg/zip mit serverseitiger Signaturprüfung
  (MIME-Spoofing → 415 ohne Zeile/Datei), `size_bytes`/`sha256`, einheitliche
  10-MiB-Grenze (exakt erlaubt, +1 → 413), `scan_state='not_scanned'`
  (KEIN Virenscan eingerichtet – ehrlich dokumentiert; Mail-Anhänge bleiben
  später davon abhängig), `state` available/archived/rejected (rejected wird
  nicht persistiert: abgewiesene Uploads = HTTP-Ergebnis + Audit). Upload
  transport über JSON+Base64 (strenge Validierung, Name bleibt aus URL/Logs),
  Download nur autorisiert mit `Content-Disposition: attachment`,
  `filename*`-Säuberung, `nosniff`, kein HTML/SVG im App-Origin; ZIP wird
  NIEMALS entpackt. UI `LibraryFiles.tsx` als EIGENE benannte Region neben
  `FilesPanel` im `#files`-Bereich (Testverträge auth.test.tsx:327 /
  auth.spec.ts:741 bleiben sonst rot; Listenantwort als Array wegen
  files.test.tsx:95 / auth-Stub), Upload-/Liste-/Download-/Archivweg mit
  getrennten Leer-/Lade-/Fehlerzuständen und sichtbarem „unverprüft“-Hinweis;
  `FilesPanel`-Untertitel künftig „Geschäftsdokumente“. Archivieren
  idempotent; KEINE Dedupe-Unique auf sha256. Nicht im Slice: Eventverknüpfung,
  Ersetzen/Versionierung, Kategorien, Mailanhangpicker, DA-07-Import,
  Retention, Virenscan. Referenz ehrlich: Bibliotheksaufbau unbekannt (B05
  belegt nur die Event-Kartengliederung). Tests zuerst rot (Ticketliste:
  Typen, Tenant/ID-Leak, MIME-Spoofing, Grenzgröße, ZIP nie entpackt,
  bösartige Namen, Storage-Fehler ohne available-Zeile, keine Doppelzeile,
  Downloadheader, idempotent-Archiv, UI-Zustände); Migration + Integrationstest
  im selben Slice. Coding-Subagent: DeepSeek V4.1 Flash (gleiche
  Delegationsform), MiMo besitzt Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (Unit-/Component-Suites gegen fehlende Module;
  ehrlich vermerkt: der Integrationstest entstand zusammen mit dem Kern und
  wurde beim ersten echten Lauf von einem Testfehler bereinigt, kein
  Feature-Defekt), danach grün: `test:unit` 274/274 (9 neu),
  `test:component` 681/681 (12 neu; bestehende Verträge „genau ein Abruf“ /
  auth.test.tsx:327 unverändert grün), `test:integration` 324/324 (11 neu:
  vier Typen, Tenant/ID-Leak, MIME-Spoofing, exakt/+1 MiB, ZIP nie entpackt,
  bösartige Namen, Storage-Fehler ohne available-Zeile, requestId ohne
  Doppelzeile, Downloadheader, idempotent-Archiv, Auth/CSRF),
  `test:coverage` vollständig grün (library-files.ts 94,48% Zeilen/86,11%
  Zweige, LibraryFiles.tsx 99,23%/90,40% – Changed-Gate ≥85/80 erfüllt),
  `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 16/16 inkl. echtem Upload-/Download-/Archiv-
  Fluss mit Byte-Vergleich, Tastaturfokus, 320/1440 beiden Themes, axe
  0 Verstöße (ein anfänglicher `scrollable-region-focusable`-Befund der
  Tabelle wurde durch eine fokussierbare benannte Fläche behoben);
  Impeccable-Detektor ohne Befund. Notiert: Auditzeilen `file.*` werden
  direkt in der Transaktion geschrieben (Union in `appendAudit` ohne
  `file.*`, DB-CHECK sichert ab – späterer Refactor); Replay einer
  gespeicherten Upload-Antwort kann „available“ zeigen, obwohl die Datei
  später archiviert wurde (Idempotenzbeleg-Muster); Liste ohne
  Suche/Paginierung (Folgeslice bei Bedarf); eine notwendige Zusatzzeile in
  `tests/integration/identity.test.ts` (Migrationserwartung 0038) war als
  Überschreibung der Dateigrenze ehrlich gemeldet und reviewt.

- [x] **BKP014.2 — `feat: show assigned resources in event summaries`** (26.10.2026)

  Tatsächlicher offener Teil von BKP014 (BKP014.1 „scannbare Karten mit
  Datumsspalte“ ist bereits am 23.10.2026 erledigt – Plan:917; veraltete
  Statuszeilen werden bereinigt). Der Listenabruf `GET /api/v1/events` erhält
  eine **additive tenantgesicherte Projektion** (keine Migration): für alle
  gelisteten Event-IDs genau EINE Abfrage auf `reservations`
  (`hold`/`booked`-Zuordnungen; `blocked` hat immer `event_id null`) plus
  korreliertes `exists` für echte Konflikte (überschneidende `holds` derselben
  Einheit; `booked`/`blocked` sind per Exclusion-Constraint überlappungsfrei).
  Antwort-Schema wird erweitert (Zeilenschema hat `additionalProperties:false`),
  bestehende Felder bleiben unverändert. Kompakte Kartenzeile im Meta-Bereich
  (KEINE neue Desktop-Spalte): zugewiesene physische Boxen/Einheiten kompakt,
  ohne Zuordnung „Noch keine Ressource“, abgelaufene/archivierte Auskunft
  explizit markiert (kein stiller aktueller Schein), echte Konflikte nur mit
  textlicher Erklärung; Datum/Name/Ort, textlicher Status, nativer Hauptlink
  und Edit/Duplicate bleiben unverändert. KEINE Verfügbarkeitsaussage
  (Referenz unbekannt – EV-04/RE-12 sind Lastenheft-IDs, keine Beobachtung).
  Tests zuerst rot: 0/1/mehrere Einheiten, abgelaufener Hold, archivierte
  Einheit, echter Konflikt, Mandantentrennung, **genau eine Ressourcenabfrage
  je Listenabruf bei 1 und 50 Events** (kein N+1), bestehende Kartenverträge.
  Coding-Subagent: DeepSeek V4.1 Flash (gleiche Delegationsform), MiMo
  besitzt Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (4 Komponententests + Projektionsintegration +
  Ein-Statement-Nachweis + E2E-Erwartung gegen den Altstand; ehrlich vermerkt:
  Fixture-Aufbau brauchte Zwischenkorrekturen am echten App-Pfad, ein
  vorbestehend flaky `password.test.ts` (scrypt unter Last) fiel einmal aus
  und war isoliert/im Wiederholungslauf grün), danach grün: `test:component`
  669/669, `test:integration` 313/313 (Projektionsmatrix gegen echtes
  PostgreSQL inkl. Mandantentrennung/Drahtschema und GENAU einem
  `reservations`-Statement bei 1 und 50 Events), `test:unit` 265/265,
  `test:coverage` vollständig grün (events.ts 96,77% Statements/95,14%
  Zweige), `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 16/16 inkl. Kartenzeilen „Noch keine Ressource“
  und echter Doppelzuweisung. Notiert: kein Index auf
  `(tenant_id, unit_id, starts_at, ends_at)` für die korrelierte
  Konfliktprüfung – bei gemessenen Größen unkritisch, bei sehr großen
  Beständen eigener migrationspflichtiger Slice; vom Worker gesweepte
  abgelaufene Vormerkungen erscheinen als „Noch keine Ressource“ (nie
  falsch-aktuell, aber ohne Historiehinweis); `.event-resources` erbt die
  Meta-Textgestaltung ohne eigene CSS-Regel (bewusst textlich).

- [x] **BKP013.2 — `fix: keep a created draft reachable when the files list cannot reload`** (26.10.2026)

  Tatsächlicher Rest von BKP013 (BKP013.1 ist bereits über `605f75b`
  abgeschlossen und live ausgeliefert – die älteren Statuszeilen in
  tasks-core/handoff waren veraltet). Das Ticketkriterium „Dokumenterfolg
  bleibt bei Neuladefehler sichtbar“ ist im Vorlagenpfad (Normalfall) nur
  halb erfüllt: `EventDocuments.tsx` setzt die bestätigte Zeile nur im Pfad
  „ohne Vorlage“ in die Liste ein; scheitert danach das Neuladen, verschwindet
  der gerade angelegte Entwurf aus der Ansicht. Behebung im bewährten
  Save-vs-GET-Muster: jede bestätigte Anlage (mit und ohne Vorlage) setzt die
  gespeicherte Zeile aus der Antwort lokal in die Liste; der GET-Fehler ist
  nur ein Reload-Problem mit GET-only-Wiederholung, kein blindes POST.
  Bestehende Vertragstests werden geschärft (GET-/POST-Mocks trennen, damit
  die Aussage echte Beweiskraft bekommt), E2E-Beweis im Dokumenten-Event-
  segment. Unverändert: atomare Status-/Ressourcenmutationen, die 13
  erfüllten BKP013-Kriterien, keine API-/Kernänderung. Bewusst offen und
  nicht in diesem Slice: Bereichs-Deep-Links (Referenz unbekannt),
  Notizbearbeitung in der Akte (dokumentierter Weg über das Eventformular),
  Kürzen der unteren Bereichsleiste. Coding-Subagent: DeepSeek V4.1 Flash
  (gleiche Delegationsform), MiMo besitzt Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (5 Komponententests gegen den Altstand, darunter
  die Vorlagenanlage mit GET 500; zusätzlich beide E2E-Szenarien gegen den
  zurückgesetzten Stand gescheitert – echte Beweiskraft der zuvor blinden
  Mocks durch getrennte Fixtures hergestellt), danach grün: `test:component`
  665/665, `test:integration` 311/311, `test:unit` 265/265, `test:coverage`
  vollständig grün (EventDocuments 98,42% Zeilen/91,85% Zweige),
  `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 16/16 inklusive neuem Beweis (Vorlagenanlage →
  GET 503 → Entwurf „130,00 €“ sichtbar/bedienbar, genau ein POST, Retry nur
  GET, genau eine Zeile). Notiert: ersetzt ein erfolgreicher Reload die
  lokale Zeile nicht (z. B. Replikationsverzug), verschwindet sie wie zuvor –
  Altzustand, nicht neu; im Vorlagenpfad öffnet sich der Editor nach der
  Anlage nicht automatisch (bewusst unverändert).

- [x] **BKP015.10 — `feat: insert template placeholders from a picker`** (26.10.2026)

  Vorlagenrest II gemäß Übergabeprompt (Zusatzanforderung): verständlich
  auswählbare Platzhalter-Einfügewerkzeuge an den drei Textfeldern des
  Vorlagen-Editors (Betreff/Einleitung/Schluss). Zweistufiger Picker nach dem
  Hausmuster des Produktwählers (Umschalter mit `aria-expanded`, Auswahl mit
  Klartextbeschreibung je der acht AK-Tokens, Knopf „Einfügen“) – ausdrücklich
  **Nutzerwunsch**, keine belegte Bookitup-Funktion (Platzhalterwelt
  unbeobachtet). Einfügen an der Cursorposition (ohne Caret: ans Ende),
  Längenwächter gegen `maxLength`, Fokus zurück ins Feld; GENAU EINE
  Vorschau-Invalidierung pro Einfügen (Doppelfeuer leert die Warnung),
  bloße Auswahl im Picker verwirft keine gültige Vorschau, Dirty-Baseline
  bleibt DOM-basiert und wird nicht von Picker-Steuerung ausgelöst. Der
  statische Hilfsabsatz weicht den Pickern; die Aussage „nur in Betreff/
  Einleitung/Schluss“ bleibt. Drift-Schutz: die UI-Tokenliste wird exportiert
  und per Test gegen `templatePlaceholders` aus dem Kern geprüft (Test darf
  beide importieren). Markup außerhalb der Labels, damit `getByLabelText`-
  Verträge gültig bleiben; kein neues `role="status"`, Editor-Startfokus
  unverändert. Tests zuerst rot (zehn Fälle inkl. genau-einer-Invalidierung,
  Längenwächter, Zugänglichkeit/Escape, Drift), kompakter E2E-Beweis
  (Einfügen → Vorschau verworfen → Speichern mit Token). Nicht im Slice:
  Angebotsentwurfs-Editor, Positionsbeschreibungen (Tokens bleiben dort
  wörtlich), Fehlformen wie `{{contact-name}}`, Kern-/APIänderung.
  Coding-Subagent: DeepSeek V4.1 Flash (gleiche Delegationsform), MiMo
  besitzt Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (10 Tests gegen den Altstand; nach der
  Implementierung zusätzlich ein echter Vertragsbruch der statischen
  Tokenlisten-Assertion bewusst auf die neue Aussage umgestellt – „Editor
  erklärt die Platzhalter“ bleibt), danach grün: `test:component` 658/658
  (Vorlagendatei 95 Tests), `test:integration` 311/311, `test:unit` 265/265,
  `test:coverage` vollständig grün (DocumentTemplatesPanel 96,25% Zeilen),
  `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 16/16 inklusive Chromium-Fall (Auswahl allein
  lässt Vorschau stehen, Einfügen verwirft sie genau einmal, Caret-/Fokus-
  verhalten, Tastaturpfad, PUT-Nutzlast mit Token, keine unerwarteten
  Schreibzugriffe). Drift-Test sichert die UI-Tokenliste gegen den Kern ab;
  eine additive CSS-Regel nutzt die Formularzeile des Feldes (explizit
  gemeldet). Notiert: Passt ein vollständiger Platzhalter nicht ins
  Restlimit, wird gar nicht eingefügt (kein halbes Token im Kunden-PDF),
  Feldwert bleibt erhalten – bewusste Lesart des Längenwächters.

- [x] **BKP015.9 — `feat: filter document templates by search, kind and archive`** (26.10.2026)

  Vorlagenrest I gemäß Übergabeprompt (Zusatzanforderung): kompakte
  Werkzeugleiste über den gruppierten Vorlagen mit Suche über den Vorlagennamen,
  Art-Auswahl („Alle Dokumentarten“ + fünf Gruppenlabels + „Weitere
  Dokumentarten“ als Bucket unbekannter Arten) und Zustandsauswahl
  (Alle/Aktiv/Inaktiv/Archiviert). Ausdrücklich **Nutzerwunsch**, keine belegte
  Bookitup-Funktion (B35 sah auf der untersuchten Desktopansicht keine Filter).
  Clientseitig über die geladene Liste, `GET` bleibt querylos; Gruppierung
  entsteht aus der gefilterten Menge (nur befüllte Gruppen, Bucket bleibt
  auffindbar); zwei getrennte Leerzustände („Noch keine Vorlagen“ vs.
  „Keine Treffer“ + „Filter zurücksetzen“); Zeilentext trägt additiv
  „ – Inaktiv“. Filtererhalt über Editieren/Vorschau/Archivieren ist Pflicht;
  Fokus-Fallback, wenn die bearbeitete Zeile weggefiltert wird. Unverändert:
  „Vorlage anlegen“ (inkl. Tier-Klasse), ruhige Aktionen (höchstens eine
  Offenlegung), Editor nur auf Aufruf, Vorschau mit Verwerfen alter Antworten,
  sichere Speicher-/Archiv-/Versionsverträge, UUID-Auftragsbeleg,
  eingefrorene Drafts. Tests zuerst rot (Toolbar/Filter/Leerzustände/
  Filtererhalt/Fokus-Fallback/„GET ohne Query“), bestehende Zeilentext- und
  Aktionsverträge bewusst mitgezogen. Kompakte E2E-Abnahme
  320/390/1280 × light/dark der gefilterten Liste mit axe.
  Nicht im Slice: Platzhalter-Einfügewerkzeuge (eigener Folgeslice),
  API-/Coreänderung. Coding-Subagent: DeepSeek V4.1 Flash (gleiche
  Delegationsform), MiMo besitzt Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (11 Tests gegen den Altstand, Fehlertexte je
  fehlender Toolbar; ehrlich vermerkt: ein Vorschau-Test brauchte zusätzlich
  den vorhandenen `URL.createObjectURL`-Stub der jsdom-Lücke wegen, kein
  Produktfehler), danach grün: `test:component` 648/648 (Vorlagendatei 85/85),
  `test:integration` 311/311, `test:unit` 265/265, `test:coverage` vollständig
  grün (DocumentTemplatesPanel 96,76% Zeilen/89,80% Zweige),
  `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 15/15 inklusive neuem Filtersegment mit
  320/390/1280 × light/dark (sechs Screenshots, Überlaufprüfungen, axe
  `#document-templates` 0 Verstöße, keine API-Schreibzugriffe). Bestehende
  Zeilen-/Aktions-/Fokusverträge blieben ohne Abschwächung grün. Notiert:
  Suche nur über `name` (kein Textinhalt), kein GET mit Query, keine
  Reload-Persistenz; `.resource-toolbar` genügte ohne CSS-Ergänzung.

- [x] **BKP012.2 — `feat: choose the main contact through the picker in the event editor`** (26.10.2026)

  Zweiter Unter-Slice von BKP012: der Hauptkontakt im Event-Editor (Bearbeiten)
  wird wie im Anlege-Dialog über den suchbaren Picker gewählt. Der Picker wird
  dafür aus `EventCreateDialog.tsx` in eine gemeinsame `ContactPicker.tsx`
  extrahiert (`useContactSearch()` mit Sequenzschutz, Trefferliste, 20er-Schnitt);
  der Anlege-Dialog wird umgestellt und muss verhaltenstreu bleiben. Label
  „Hauptkontakt“ bleibt, „Kunde entfernen“ setzt auf „Noch offen“
  (`primaryContactId: null`); archivierte historische Zuordnung bleibt lesbar
  und wird unverändert mitgesendet, ist aber nicht erneut wählbar; der
  Ausschlussvertrag Hauptkontakt ↔ „Weitere Kontakte“ bleibt unverändert
  (Weiterer Multi-Select, kein Picker). „Neuen Kunden anlegen“ wechselt
  INNERHALB des Editors auf die `inline`-Variante des gemeinsamen
  `ContactDialog` (keine zweite Dialogebene, kein zweiter Validator); das
  Event-Formular bleibt gemountet, Datum/Art/Angaben-Eingaben bleiben über den
  Ansichtswechsel erhalten; Auswahl aus der bestätigten POST-Antwort inkl.
  lokaler Zusammenführung in die Auswahlliste, Abbruch/POST-Fehler ohne
  Entwurfsverlust; Enter im Suchfeld speichert das Event nicht;
  `view`-Reset beim Öffnen/Schließen/Abbrechen. 409/`version`/Busy-/Fokus-
  Verträge des Editors unverändert. Tests zuerst rot (13 Fälle laut
  Auftrag: Suche+Entwurfserhalt, Enter, Ausschluss, Archiv lesbar/nicht
  wählbar, Abbruch, POST-Fehler, POST ok + GET-Fehler, keine Doppelanlage,
  409, kontaktlos, vertauschte Antworten, „Kunde entfernen“, keine zweite
  Dialogebene); geteilte Vertragstests (events.test.tsx ~:1099/:2632,
  auth.spec.ts ~:4032–4091) bewusst mitgezogen, Aussagen erhalten.
  Nicht im Slice: „Weitere Kontakte“ als Picker, Panel-Refresh nach Anlage,
  `registerUnsavedChanges`-Registrierung des Event-Editors (eigener
  Folgeslice), Datenmodell-/APIänderung. Referenz: nur B30 belegt; Editor-
  Picker-Details sind vorsichtige Vereinfachungen. Coding-Subagent: DeepSeek
  V4.1 Flash (gleiche Delegationsform), MiMo besitzt Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (14 Tests gegen den Altstand; nach dem ersten
  Implementierungsschritt blieben drei Verhaltensnachweise rot, darunter ein
  echter Produktfehler – frisch angelegte Kontakte verschwanden nach einem
  Hauptkontaktwechsel aus „Weitere Kontakte“, behoben über eine eigene
  Sichtungsliste – sowie zwei Fixture-Korrekturen), danach grün:
  `test:component` 637/637 (Anlege-Dialog 29/29 verhaltenstreu),
  `test:integration` 311/311, `test:unit` 265/265, `test:coverage` vollständig
  grün (ContactPicker 91,48% Statements, EventPanel 94,83%),
  `test:workspace`/`test:docs`/schnelle Gates/Build grün; E2E
  auth+template-product-price 14/14 mit zwei neuen axe-Audits der
  Editor-Kontaktansicht (0 Verstöße) und Nachtragsabnahme 320/390/1280 ×
  light/dark der geöffneten Inline-Kontaktansicht (sechs Screenshots,
  Überlauf-/Beschnittprüfungen aller Bedienelemente, axe bei 320 px 0
  Verstöße; ehrlich gemeldet: zwei axe-„incomplete“-Stellen der Shell bzw.
  ein Icon-Button-Label, keine Verstöße). Notiert: der Picker teilt `value`
  (zu sendende ID) und `selected` (aufgelöste Zeile), damit eine gespeicherte,
  nicht mehr gelistete Zuordnung beim Speichern nicht still auf `null` wird;
  der Editor registriert weiterhin keinen globalen Dirty-Check (eigener
  Folgeslice); Leerzustand nennt jetzt konsistent „Kein Kunde ausgewählt“.

- [x] **BKP012.1 — `feat: select or create contacts within the event flow`** (26.10.2026)

  Erster Unter-Slice von BKP012 (Kontaktpicker im Event) nach rein lesender
  DeepSeek-Quellanalyse zu `57183a4`. Nur der Event-Anlege-Dialog: die bisherige
  Volllisten-Auswahl `Kunde` wird ein suchbarer Picker gemäß B30
  („Kundensuche/neuen Kunden anbieten“) über die vorhandene Suche
  `GET /api/v1/contacts?q=…` mit Sequenzschutz (verspätete/vertauschte
  Antworten werden verworfen), Trefferliste mit Name und Firma/Ansprechpartner,
  begrenzte sichtbare Trefferzahl. Bewusste Inline-Anlage als Ansichtswechsel
  INNERHALB derselben Dialogbox (keine zweite Dialogebene): das Eventformular
  bleibt gemountet und damit Datum/Art/Angaben-Entwurf erhalten; das
  Kontaktanlageformular wird aus `ContactPanel` als gemeinsame `ContactDialog.tsx`
  extrahiert (idPrefix-Muster) und nutzt weiterhin den EINEN vorhandenen
  Validator (Client-Pflichtfelder/Längen + serverseitige `contactFields`;
  KEIN zweiter Validator). Erst der tatsächlich bestätigt gespeicherte Kontakt
  (Auswahl aus der POST-Antwort, nicht aus einem Listenrefresh) wird im Event
  ausgewählt; Abbruch/Fehler lassen den Evententwurf unberührt, kein heimliches
  Gemeinschaftsspeichern von Event und Kontakt. Kontaktlose Events bleiben
  möglich; historische archivierte Zuordnungen bleiben lesbar, werden aber nicht
  als neue Auswahl angeboten (bestehende Filterlogik unverändert). Tests zuerst
  rot: vertauschte langsame Suchantworten, kein Treffer, abgebrochene Anlage,
  Kontakt-POST-Fehler, bestätigter Kontakt mit anschließendem GET-Fehler
  (Auswahl bleibt), keine Doppelanlage, Fokus/Dirty/Zurück; dazu
  Vertragsanpassungen (event-create, action-hierarchy, ui-language, auth.spec).
  Nicht in diesem Slice: Editor/Hauptkontakt-Bearbeitung des Events (eigener
  Folgeslice BKP012.2), Dublettenblockade-Neuerungen, Datenmodelländerung.
  Referenzgrenzen: nur B30 ist belegt (Suche + Neuanlage-Auswahl); Picker-/
  Dialogdetails sind bewusste vorsichtige Vereinfachungen, keine Bookitup-
  Nachbauten. Coding-Subagent: DeepSeek V4.1 Flash (gleiche Delegationsform),
  MiMo besitzt Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (12 Tests gegen den Altstand, u. a. fehlende
  „Kunde suchen“-Oberfläche; ehrlich vermerkt: zwei Vertragstests in
  `events.test.tsx` mussten außerhalb der Freigabeliste mitgezogen werden, da
  sie die entfernte Volllisten-Auswahl bedienten – Aussagen unverändert),
  danach grün: `test:component` 624/624, `test:integration` 311/311,
  `test:unit` 265/265, `test:coverage` vollständig grün (ContactDialog 97,39%
  Zeilen, EventCreateDialog 97,14%), `test:workspace`/`test:docs`/schnelle
  Gates/Build grün; E2E auth+template-product-price 14/14 mit realen
  Picker-/Inline-Pfaden, „nur eine Dialogbox“-Prüfung, Entwurfserhalt und zwei
  neuen axe-Audits (0 Verstöße). Der neue Audit deckte wie schon in BKP011.1
  einen bestehenden `heading-order`-Befund in den Dialogtiteln auf (h3 unter
  Seiten-h1); Dialogtitel sind jetzt h2 samt angeglichenem CSS-Selektor.
  Notiert: Picker ohne Pfeiltasten-Listbox (normale Schaltflächen, vollständig
  tastaturbedienbar); nach Inline-Anlage lädt die Panelliste erst nach
  Eventspeichern neu (bewusst, GET-Fehlerpfad bleibt außerhalb der Auswahl);
  Panel-Texte des Kontakt-Dialogs unverändert.

- [x] **BKP011.1 — `feat: show contact details and related events`** (26.10.2026)

  Erster Unter-Slice von BKP011 (Kontakt-Details, rein lesende Akte) nach rein
  lesender DeepSeek-Quellanalyse zu `e2b5646`. Der Kontaktname wird ein nativer
  Link (`#contact-<id>`, bestehende Route bleibt der Vertrag) auf eine lesende
  Detailansicht, die inline in der Zeile aufklappt (Zeilenzusammenfassung solange
  verborgen): Kopf mit Typ (Privat/Firma), Name/Firma und deutlichem
  Archivzustand; Kontaktweg (Ansprechpartner, Mail, Telefon – sichtbarer Text
  bleibt der gespeicherte Wert, `mailto:`/`tel:` korrekt escaped); Anschrift
  vollständig mit Land als verständlicher Bezeichnung (`Intl.DisplayNames`,
  Fallback auf gespeicherten ISO-Code; gespeicherter Wert bleibt unverändert);
  zugehörige Events aus der vorhandenen tenantgesicherten Projektion
  `GET /api/v1/contacts/:id/events` (Name, Datum bzw. „Ohne Datum“, Status;
  kein N+1, keine alle-Kunden-Abfrage, keine Notizeninhalte). Fehlende Werte
  ehrlich leer statt erfunden; unvollständige Anschrift wird als solche
  gezeigt. Genau eine sekundäre Bearbeiten-Aktion (öffnet den vorhandenen
  Dialog mit dessen unveränderten Dirty-/409-/Fokusverträgen) und eine
  tertiäre Schließen-Aktion; Schließen gibt `#contacts` frei und stellt
  Suche/Scroll/Fokus wieder her (Suche bleibt lokaler Panel-Zustand). Der
  bisherige panelweite „Events anzeigen“-Pfad (Zeilenaktion + Block unter der
  Liste) wird ersetzt; keine funktionslosen Mail-/Datei-Tabs, keine
  Geburtstags-/Gruppen-/Partnerfelder, keine Namensaufspaltung, keine
  automatische Dublettenzusammenführung, keine API-/Migrationsänderung.
  Tests zuerst rot: kein Event/mehrere Events, Firma mit Ansprechpartner,
  archiviert, fremder Tenant (fehlender Projektionstest in
  `tests/integration/events.test.ts` ergänzen), lange fiktive Werte, fehlende
  Anschrift/leere optionale Werte, Back/Reload/Dirty/409 über den Dialog,
  Escape in mailto/tel-Attributen. Geteilte Vertragstests bewusst mitgezogen
  (contacts.test.tsx, action-hierarchy Kontaktvertrag, ui-language H1/H2,
  auth.spec.ts-Kontaktflüsse). Neu eigene Dateien: `contact-links.ts`,
  `ContactDetails.tsx`, `tests/unit/contact-links.test.ts`,
  `tests/component/contact-details.test.tsx`. Coding-Subagent: DeepSeek
  V4.1 Flash (gleiche Delegationsform), MiMo besitzt Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (15 neue Akten-Tests + umgestellte Verträge, u. a.
  fehlender Name-Link und überencodiertes `mailto:`; ehrlich vermerkt: der
  Tenant-Isolationstest ist ein Regressionsbeweis bestehender Absicherung, sein
  erstes Rot kam aus der Fixture-Reihenfolge), danach grün: `test:component`
  614/614, `test:integration` 311/311, `test:unit` 265/265, `test:coverage`
  vollständig grün (contact-links 100% Zeilen, ContactDetails 97,43%,
  ContactPanel 97,33%), `test:workspace`/`test:docs`/schnelle Gates/Build grün;
  E2E auth+template-product-price 14/14 mit neuer Akten-Matrix 320/390/1280 ×
  light/dark (sechs Screenshots, Overflow-/Umbruch-/Kollisionsprüfungen) und
  axe je Kombination 0 Verstöße. Die Abnahme-Prüfung deckte einen echten
  a11y-Defekt auf (axe `heading-order`: Akte mit `h3` unter Seiten-`h1`);
  behoben auf `h2`/`h3` analog EventDetails, mit anschließend angeglichenen
  CSS-Selektoren und echten Stil-Nachweisen (Titel 19,2 px,
  `overflow-wrap: anywhere`, Scroll-Offset 96 px, gemessen in Chromium bei
  320/390/1280 in beiden Themes). Notiert: Langnamen-Umbruch ist im CI über die
  Component-Assertion mit angewandtem Stylesheet belegt, in Chromium über eine
  einmalige Messung (190 Zeichen); px-Werte der Typo-Skala sind bewusst in
  einer Test-Assertion verankert. Keine API-/Migrationsänderung.

- [x] **BKP010.2 — `feat: disclose rare product row actions and archive safely`** (26.10.2026)

  Zweiter Unter-Slice von BKP010: „Bearbeiten: <Name>“ bleibt direkt an der
  Produktzeile; „Duplizieren“ und die neue Archivaktion „Archivieren: <Name>“
  erscheinen hinter einer benannten kompakten Offenlegung pro Zeile (BKP015.7-
  Vertrag: höchstens eine offen, Escape/Tab/Outside schließen, sichtbare
  Fokusrückkehr an den Auslöser). Archivieren setzt über den vorhandenen
  PUT-Vertrag mit `version` den Zustand `archived`; Busy/Doppelklickschutz und
  Versionskonflikt verständlich, Reaktivierung weiter über Bearbeiten möglich.
  Kein Löschen, keine API-/Migrationsänderung. Nachweis im Slice: bestehende
  Dokumentpositionen/-summen bleiben durch Archivieren unverändert
  (Integrationstest) und die Zeile aktualisiert nur ihre Anzeige
  (Komponententest). Tests zuerst rot (Offenlegung zu/anfangs, höchstens eine
  offen, Fokus/Escape/Outside, Archivpfad inkl. 409/Busy/Doppelklick,
  Dokument-Unverändertheit, Regression Duplizieren = eigener Datensatz).
  Coding-Subagent: DeepSeek V4.1 Flash; MiMo besitzt Plan/Docs und reviewt.
  Abgenommen: rot beobachtet (7 Tests, fehlender Auslöser „Weitere Aktionen
  für <Name>“; ehrlich vermerkt: Fokus-nach-Filter-Test erst nach Implementierung
  ergänzt, Dokument-Unverändertheit ist ein Charakterisierungsnachweis für
  bestehendes DB-Verhalten ohne künstliches Rot, E2E-Schritt nur grün verifiziert),
  danach grün: `test:component` 599/599, `test:integration` 310/310
  (inkl. neuem Nachweis: finalisierte Dokumentzeilen/-summen/Snapshot-Hash
  byte-identisch nach Produktarchivierung), `test:coverage` vollständig grün,
  `test:unit` 260, `test:workspace`/`test:docs`/schnelle Gates/Build grün;
  E2E auth+template-product-price 14/14 inklusive Overflow-/Theme-Zusagen.
  Notiert: die Aktionsgruppe ist ohne eigene CSS-Klasse inline umgesetzt
  (styles.css war nicht im Slice); Archivieren aktualisiert nur die Zeile aus
  der PUT-Antwort, unplausible Antworten werden als „Archivierungsstand
  unklar“ abgewiesen.

- [x] **BKP010.1 — `feat: make product management compact and list-first`** (26.10.2026)

  Erster Unter-Slice von BKP010 (Produkte, UI-Slice ohne Domainänderung) nach
  rein lesender DeepSeek-Quellanalyse zu `99e9eac`. Liste zuerst: Produktformular
  nur noch im Dialog (Anlegen/Bearbeiten/Duplikat – Duplizieren öffnet „… (Kopie)“-
  Entwurf als eigenen Datensatz, `state` wird 1:1 mitkopiert), kompakte
  Werkzeugleiste mit clientseitiger Suche über Name/Beschreibung/Einheit und
  Zustandsauswahl; `GET /api/v1/products` bleibt querylos (vorhandener
  Testvertrag), Sortierung unverändert servers. Zeile zeigt Preis mit deutlicher
  Preisbasis (Netto/Brutto), Steuer, Einheit und Zustand. Dialogverträge wie
  BKP009.1: Fokusfalle/Escape/Fokusrückkehr, Dirtyschutz über
  `unsaved-changes`, Doppelklick-Guard, Dialog bleibt während Busy offen,
  Filterzustand über Öffnen/Schließen/Speichern erhalten. Deutscher Dezimaltext
  ausschließlich über `decimal.ts`-Helper (Regex/BigInt), kein `parseFloat*100`;
  Feldvertrag und Defaults (Stück/0/brutto/1900 bp) unverändert. Ehrliche
  Save-vs-GET-Trennung (heutiger Defekt: bestätigtes Speichern mit
  fehlgeschlagenem Nachladen wird als Verbindungsfehler gemeldet und erneutes
  Speichern könnte duplizieren): Erfolg wird zuerst gemeldet, Nachladen nur per
  GET wiederholt; unklarer Ausgang sperrt erneutes Speichern mit verständlichem
  Hinweis, KEIN zweiter POST, keine Idempotenz behauptet (die ist möglicher
  vertikaler Folgeslice BKP010.3 mit Backend-Auftragsbeleg analog
  Vorlagen-Idempotenz). Ungültige Dezimalwerte feldbezogen getrennt
  (Nachkommastellen vs. zu groß) ohne POST; 409 behält Eingaben mit Fokus.
  Geteilte Vertragstests bewusst mitgezogen: Produktvertrag in
  `action-hierarchy.test.tsx`, Produktsegment in `ui-language.test.tsx` und
  Produktabläufe in `tests/e2e/auth.spec.ts` inklusive kompakter
  320/390/1280-×-Theme-Prüfung der Produktfläche. Nicht dabei (eigene
  Folgeslices): Archiv-Zeilenaktion mit Nachweis unveränderter historischer
  Dokumente (BKP010.2), Backend-Idempotenz (BKP010.3), Mengen/Rabatt/
  Ressourcenfelder, Format-Vereinheitlichung, API-/Migrationsänderung.
  Coding-Subagent: DeepSeek V4.1 Flash (gleiche Delegationsform), MiMo besitzt
  Plan/Docs und reviewt.
  Abgenommen: zuerst rot beobachtet (13 Tests gegen den Altstand, darunter
  Liste/Dialog/Suche/Filter/Leerzustand; ehrlich vermerkt: zwei Tests erst nach
  der ersten Grünrunde ergänzt, Vertragstest-Anpassungen nicht separat rot),
  danach grün: `test:component` 592/592, `test:coverage` vollständig grün
  (ProductPanel 98,19% Zeilen/90,90% Zweige), `test:unit` 260,
  `test:workspace`/`test:docs` grün, schnelle Gates/Build grün; E2E auth beide
  Modi plus template-product-price vollständig grün (14 Tests) mit
  320/390/1280-×-Theme-Matrix der Produktfläche (sechs Screenshots) und
  Entwurfserhalt über Hash-/History-Wechsel ohne API-Lesefläche. Nicht
  abgedeckte Zweige in ProductPanel (Antwort-JSON unlesbar, GET-Wiederholung
  nach unklarem Ausgang scheitert, Warnung bei gesperrtem Speichern mit
  geschlossenem Dialog) sind implementiert, aber nur review-belegt.

- [x] **BKP009.2 — `feat: open temporary resource blocks on demand`** (26.10.2026)

  Zweiter Unter-Slice von BKP009: die seltene Sperrverwaltung „Zeitweise
  Ressourcensperren“ wird bewusst geöffnet statt dauerhaft aufgeklappt. Benannte
  native Offenlegung (`<details>/<summary>`, sichtbares Zustandslabel „Sperrverwaltung
  öffnen/schließen“) um Erklärungsabsatz, Sperrformular, Leerhinweis und Sperrliste;
  `h2`, Statusmeldung, Reload-Warnung samt „Sperrliste erneut laden“, „Sperren
  aktualisieren“ und Ladehinweis bleiben außerhalb sichtbar. Inhalt wird nur im
  offenen Zustand gerendert (jsdom bildet geschlossene `<details>` nicht ab —
  bedingtes Rendern hält „nicht im Tabpfad“ ehrlich prüfbar). Unverändert: die
  komplette Sperrübersicht mit allen Zeilenaktionen (Zeiten übernehmen, Freigeben),
  Formular-/Entwurfs-/Idempotenzverträge (requestId, draftKey, prefill), DST-/Zeit-
  logik und alle API-/Datenbankverträge. Entwurf beim Zuklappen verlangt bewusstes
  Verwerfen, unberührtes Formular schließt ohne Rückfrage, während laufender Mutation
  kein Zuklappen; Schließen gibt den Fokus an das Summary, „Zeiten übernehmen“ öffnet
  die Offenlegung mit. Kein Refetch beim Öffnen/Schließen; der Offen-/Zustand überlebt
  Filter-, Dialog- und Hash-Wechsel (Panel bleibt gemountet), ohne Reload-Persistenz.
  Gleichzeitig wird die notierte Zählempfindlichkeit bereinigt: die Vertragstests
  liefern gültige fiktive Blockdaten statt eines kaputten Stubs, sodass „eine
  Primäraktion pro Rahmen“ strukturell gilt (zu = nur „Ressource anlegen“, offen =
  Sperrformular-Frame mit „Zeitraum sperren“). Tests zuerst rot (Disclosure-Haupttest
  plus zehn Negativfälle: Entwurf/Bestätigung, unberührt, busy, Wiederöffnung,
  Übernahme, Tastatur/kein Escape-Schließen, kein Refetch, Zustandswechsel,
  Fehlerpfad, leere Liste), E2E-Sperrablauf öffnet die Offenlegung, Overflow/Theme-
  Schleife läuft in beiden Zuständen, zusätzlicher axe-Lauf mit offener Sperrverwaltung.
  Keine Sperrenfilter/-zählung, kein Listenumbau, keine API-/Migrationsänderung,
  keine Persistenz über Reload. Coding-Subagent: DeepSeek V4.1 Flash (gleiche
  Delegationsform wie BKP009.1), MiMo besitzt Plan/Docs und reviewt.
  Abgenommen: zuerst rot beobachtet (35 Tests gegen den Altstand via
  `git stash`-Vergleich, darunter Haupttest und alle zehn Negativfälle sowie
  drei Rahmenvertragstests mit gültigen Blockdaten), danach grün:
  `test:component` 580/580, `test:coverage` vollständig grün (ResourceBlocks
  99,35% Statements/97,29% Zweige), `test:unit` 260, `test:workspace`/`test:docs`
  grün, schnelle Gates/Build grün; auth-E2E beide Modi komplett grün mit
  Tastaturbeweis (Enter/Space öffnen/schließen, kein Escape-Schließen),
  axe-Lauf mit offener Sperrverwaltung (0 Befunde) und Layout-/Theme-Matrix in
  beiden Offen-Zuständen (16 Screenshots). Bewusste Abweichung: das
  Disclosure-Element rendert erst mit geladenen Daten (kein toter Aufklapp-
  Punkt im Fehlerfall; Fehlerpfad bleibt ohne Öffnen sichtbar). Notiert:
  Übernahme gespeicherter Zeiten markiert den Entwurf als ungespeichert,
  bestätigtes Speichern löscht die Entwurfsmarkierung.

- [x] **BKP009.1 — `feat: make resource management list-first with explicit editing`** (26.10.2026)

  Erster vollständiger Unter-Slice von BKP009 (Ressourcen, UI-Slice ohne Domainänderung),
  geschnitten gemäß rein lesender DeepSeek-Quellanalyse zu `bc8f888` (Bericht privat im
  Scratch, keine Repo-Datei verändert). Liste zuerst: normale Bestandsliste sofort
  sichtbar, kompakte Werkzeugleiste mit Suche (Name/Code/Kategorie, clientseitig über
  die bereits vollständig geladene Liste), Kategorieauswahl aus tatsächlich
  vorkommenden Kategorien und Archiv-/Zustandsauswahl für aktive/inaktive/archivierte
  Einträge. Anlage über „Ressource anlegen“, Bearbeiten über die Zeile: beide öffnen
  bewusst denselben accessiblen Dialog (role=dialog/aria-modal, Fokusfalle, Escape/
  Abbruch, Fokusrückkehr auf den Auslöser, ersatzweise Plus wenn die Zeile verschwand).
  Formular initial nicht im Tabpfad. Dirtyschutz über vorhandenes
  `unsaved-changes`-Muster (unverändert schließt ohne Rückfrage, geänderter Entwurf
  verlangt bewusstes Verwerfen); Speichern hält den Dialog bis zur bestätigten
  Mutation, Doppelklick sendet genau eine Mutation. Fehlerverträge: 409 `conflict`
  behält Eingaben mit Fokussierung der Meldung, `code_exists` erhält eigenen Text
  (bisher generisch), `resource_in_use`/Netzwerkfehler unverändert verständlich;
  bestätigtes Speichern mit fehlgeschlagenem Nachladen wird ehrlich als gespeichert
  gemeldet mit GET-Wiederholung (Muster ResourceBlocks/contacts), kein blindes POST.
  Leerzustände „Noch keine Ressourcen“ und „Keine Treffer“ getrennt, Ladezustand.
  Filterzustand bleibt über Dialog-Öffnen/Schließen/Speichern erhalten.
  Unverändert: Feldvertrag (Name 1–120, Code 1–40, Kategorie 1–120 Freitext,
  Beschreibung ≤2000, Bestand 0–10000 Default 1, Puffer je 0–365 Default 2/2,
  Sortierung 0–9999, Zustand/Gesperrt, `version`), API/GET-POST-PUT, physische
  Einheiten und DB-Reservierungsschutz. Sperrverwaltung (`ResourceBlocks`) bleibt
  unverändert eingehängt erreichbar; ihr bewusstes Öffnen ist BKP009.2.
  Geteilte Vertragstests bewusst mitgezogen (ein Besitzer): Ressourcen-Primäraktions-
  vertrag in `action-hierarchy.test.tsx` und Ressourcensegment in `tests/e2e/auth.spec.ts`.
  Tests zuerst rot beobachtet (Liste-zuerst/Dialog/Dirty/Doppelklick/409/Filter/Leer),
  dann implementiert. Keine Sperrverwaltungs-Offenlegung, Sets/Bedarfsautomatik,
  Einheitenlogik, Kategoriemigration, Server-Defaults, API-Änderungen oder neues
  Designsystem. Coding-Subagent: DeepSeek V4.1 Flash über die Hermes-CLI
  (`hermes -z … -m deepseek-v4.1-flash --provider opencode-go`), getrennte
  Dateizuständigkeiten, MiMo reviewt vollständigen Diff und integriert.
  Abgenommen: zuerst rot beobachtet (13 neue/umgestellte Komponententests plus
  drei fremde Vertragsstellen), danach grün: `test:component` 568/568,
  `test:coverage` vollständig grün (1137 Tests; ResourcePanel 100% Zeilen/
  92,06% Zweige), `test:unit` 260, `test:workspace` 20, `test:docs` grün,
  schnelle Gates/Build grün; auth-E2E beide Modi komplett grün inklusive
  Ressourcenablauf und neuer 320/390/768/1280-×-Theme-Schleife mit acht
  Screenshots (tests/test-results, gitignored). Offen für BKP009.2:
  bewusstes Öffnen der Sperrverwaltung sowie die im A1-Vertragstest notierte
  Zählempfindlichkeit des Sperrformulars (Stub ohne gültige Blockdaten).

- [x] **H055 — `docs: prepare current Hermes parity goal`** (26.10.2026)

  Nach BKP015.7/.8 tatsächlichen Abschlussstand, Tests, offenen CI-/Liefernachweis
  und nächste priorisierte Ressourcen-/Produkt-/Kontaktwelle im dauerhaften Goal-
  Prompt aktualisieren. Alte BKP001-Einstiegsanweisung ersetzen. MiMo-Koordination,
  DeepSeek-Coding mit getrennten Dateien, Skills/Geltungsgrenzen, Referenzlücken,
  Abnahme und Datenschutz/Betriebsgrenzen eigenständig verständlich festhalten.
  Unabhängiger Luna-Dokumentenreview und Dokumentationsgates, expliziter Commit/
  sofortiger Push. Computer-Use-Übergabe/Modell-/Arbeitsstart anschließend wirklich
  prüfen; dieser vorbereitende Dokumentationscommit behauptet keinen Start.
  Einmalige Codex-Automation nach Übergabe oder dokumentiertem Blocker löschen.

- [x] **BKP015.8 — `feat: preview document templates with synthetic data`** (26.10.2026)

  Ein vertikaler Slice für eine ausdrücklich fiktive Inhaltsvorschau des offenen,
  ungespeicherten Vorlagenentwurfs. Bestehende Vorlagenvalidierung und exakten
  Preis-/Steuerregeln wiederverwenden; serverseitig acht unterstützte Platzhalter,
  feste Beispieldaten/-datum und neutrales fiktives Briefpapier ohne gespeichertes
  Logo durch denselben HTML-/PDF-Renderer wie echte Dokumente rendern. Gleiche
  Eingaben erzeugen gleiche Beispielinhalte/HTML; keine Garantie identischer
  PDF-Metadatenbytes. Authentifizierter, CSRF-geschützter strikter POST-Preview-
  Vertrag, PDF/no-store, neutrale Fehler; nur Autorisierung lesen, weder Nummern
  noch Dokumente, Vorlagen, Audit oder Dateien schreiben. Keine Migration.
  Im vorhandenen Inline-Editor eine sekundäre Vorschauaktion und nach Prüfung
  der PDF-Antwort ein bewusst betätigbarer Downloadlink. Kein Speichern, Öffnen
  eines Popups oder Dirty-Reset durch Vorschau. Veraltete/verspätete Vorschau nach
  Eingabeänderung, anderem Entwurf, Schließen oder Unmount verwerfen; Blob-URLs
  freigeben. Unbekannte Tokens/ungültige Beträge und Renderfehler verständlich
  melden, Entwurf und bestehende Wiederhol-/Archiv-/Fokusverträge erhalten.
  Keine Suchfilter, Platzhalter-Einfügewerkzeuge, Mailvorlagen oder Layoutbuilder
  hineinziehen. Tests zuerst: Escaping/alle Tokens/Geld/Gültigkeit, strikte
  Validierung/Auth/CSRF und nachweislich keine fachlichen Writes; Komponenten für
  ungespeicherten Inhalt, PDF-Prüfung, Fehler, Rennen/URL-Cleanup und Dirtyschutz.
  Chromium mit fiktiven APIs, beide Themes/Mobil/Desktop, axe und Screenshots;
  unabhängiger Review vor finalen Gates, Coverage, expliziter Commit/sofort Push.
  Abgenommen:1126 Tests/Coverage,74 Panelkomponenten, zwölf Vorlagen-Chromium-
  abläufe plus echter angemeldeter API-/PostgreSQL-/Chromium-PDF-Lauf im vorhandenen
  Layout-E2E. Geändert117/122 Zeilen und102/117 Branches; globale Coverage97,06%
  Zeilen/93,05% Branches. Fiktives einseitiges PDF visuell geprüft; 320/1280px,
  beide Themes, axe/Überlauf und44px-Downloadziel grün. Unabhängige Luna-Reviews,
  Impeccable ohne Panelbefund, Design-/API-Doku ergänzt. Schnelle Gates/Build grün.
  Lieferung/CI getrennt prüfen; kein echter Geschäftsvorgang wurde erzeugt.

- [x] **BKP015.7 — `feat: disclose secondary document template actions`** (26.10.2026)

  Auf B35 aufbauender fokussierter UI-Slice: Bearbeiten bleibt direkt erreichbar;
  Duplizieren und Archivieren erscheinen erst hinter einem benannten kompakten
  Aktionsschalter pro Zeile. Höchstens eine Auswahl offen. Bestehende Aktionen,
  Daten, Dirtyschutz und alle sicheren Speicher-/Archivverträge unverändert;
  keine Löschenfunktion, neue API, Abhängigkeit, Animation oder Filter/Vorschau.
  Native Buttons/benannte Offenlegung verwenden; keine falsche ARIA-Menürolle
  ohne vollständigen dazu passenden Tastaturvertrag. Enter/Space/Tab, Escape,
  außerhalb klicken und Fokus nach Auswahl/Abbruch/Fehler/Erfolg berücksichtigen.
  Kein Fokus auf versteckte/entfernte Aktionen, keine externen Fokuswechsel
  zurückreißen. Auch bei umgruppierter Zeile und archiviertem Eintrag sicher.
  Vorhandene Tokens/Touchziele, beide Themes, keine abgeschnittenen Overlay-Aktionen
  oder horizontaler Überlauf bei320px. Kein allgemeines Menüframework.
  Tests zuerst: anfangs seltene Aktionen verborgen, genau eine offen, Keyboard/
  Escape/Outside, bestehende Duplikat-/Archiv-/Fehler-/Dirty-/Fokusfälle erhalten.
  Komponenten, betroffene Chromiumabläufe mit fiktiven Daten, axe/Screenshots
  Mobil/Desktop beider Themes, unabhängiger Review vor finalen Gesamtläufen,
  Coverage, expliziter Commit und sofortiger Push. Lieferung getrennt verifizieren.
  Abgenommen:1114 Tests mit Coverage,63 Panelkomponenten, zehn Chromiumabläufe;
  geändert48/49 Zeilen und41/49 Branches, bestehende Gates erfüllt. Native
  Tastatur-/Außenwechsel und gesperrte Archivabgleich-Zustände geprüft; 320/1280px
  in beiden Themes mit axe/Überlauf/Aktionsgrenzen und Screenshots. Unabhängiger
  Luna-Review klar, Impeccable-Paneldetektor ohne Befund und DESIGN.md ergänzt.
  Keine Änderung von API, Datenbank oder sicheren Schreibverträgen.

- [x] **H054 — `docs: verify template delivery and resume handoff`** (26.10.2026)

  Vor Wiederaufnahme echtes neues Fenster mit regulärer Nutzung geprüft.
  H053-CI40228205140 zu c21330c komplett grün einschließlich Images; automatisches
  Update tatsächlich abgeschlossen. Drei gesunde Container mit identischer OCI-
  Revision, Timer aktiv/Service inaktiv, kein needs-attention, Option-Drain off.
  Checkpoint CT/Host/Betreiber identisch; neun Vorlagen-Chromiumabläufe gegen
  echte statische Auslieferung mit lokalen fiktiven APIs und Versionslabel grün.
  Keine Änderung echter Daten oder paralleles manuelles Update. Übergabe an
  Hermes/MiMo/DeepSeek ausdrücklich vor Ende dieses Fensters vorbereiten und
  tatsächlichen Start kontrollieren; keine weitere Codex-Wiederaufnahme.

- [x] **H053 — `test: await loaded event detail language`** (25.10.2026)

  CI40227220526 zu249aa47 scheitert in ui-language.test.tsx:88: Region ist
  bereits vorhanden, Detailinhalt aber noch aria-busy=true. Gleiches geladenes
  Überschriftenziel mit findByRole statt sofortigem getByRole abwarten. Kein
  höheres Zeitbudget, Skip, Retry oder geänderte Produktassertion. CI-Fehler ist
  der RED-Nachweis; schnelle Gates und gesamte Komponenten-/Unit-Suite prüfen.
  Separater Testcommit nach abgeschlossenem Darstellungsslice, sofort pushen.
  Schnelle Gates/Build, gesamte Unit-/Komponentensuite grün, unabhängiger
  Luna-Review klar. CI/Images und Lieferung separat neu prüfen.

- [x] **BKP015.6 — `feat: group document templates by document kind`** (25.10.2026)

  Kleiner lesender UI-Slice nach neuer Browserbeobachtung B35: Bookitup zeigt
  Vorlagen nach Dokumentart gruppiert und ruhige Zeilenaktionen; keine Such-/
  Archivfilter auf dieser untersuchten Ansicht beobachtet. Nur vorhandene Arten
  als benannte Gruppen, nur befüllte Gruppen; unbekannte Arten sichtbar erhalten.
  Leerbestand mit einem verständlichen Hinweis. Liste ohne Aufzählungspunkte,
  Metadaten und vorhandene Aktionen sauber ausrichten, mobil umbrechend, gleiche
  bestehenden Touchziele. Keine neue API/Migration, kein CSS außerhalb dieses
  Panels, keine neuen Farben/Animation/Abhängigkeiten. Bestehende Texte,
  Editieren/Duplizieren/Archivieren, Dirtyschutz, Fokus-Refs und Speichersicherheit
  unverändert; alle Zustände einschließlich Archiv sichtbar. Aktionsmenü und
  Such-/Archivfilter bleiben spätere eigene Entscheidungen/Slices.
  Tests zuerst: mehrere Arten, leerer Bestand, unbekannte Art bleibt sichtbar,
  alle bisherigen Aktionen/Fokusfälle; synthetisches Chromium mit Gruppen und
  ausgerichteten Zeilen bei320/1280px in beiden Themes, axe/Überlauf. Review vor
  finalen Gates, geänderte Coverage und Impeccable-Finish; explizit committen/pushen.
  Abgenommen:1113 Tests,62 Panelkomponenten, neun Chromiumabläufe; geändert
  26/26 Zeilen und34/34 Branches. Gruppierungszustand mit axe/Überlaufprüfung
  bei320/1280px und beiden Themes, Screenshots geprüft. Luna-Review klar;
  geänderte Art erhält Zeilenfokus auch nach DOM-Neuanlage. Impeccable ohne neue
  Befunde,61 bestehende Hinweise im unverändert gelassenen gemeinsamen CSS.

- [x] **BKP015.5b — `fix: reconcile document template saves safely`** (25.10.2026)

  Vorhandenen Editor-/Archiv-/Dirty-/Fokusvertrag erhalten, kein CSS-/Filter-
  oder Vorschauumbau. Tests zuerst. POST nutzt frische UUID pro logischer Anlage
  und eingefrorenen Auftrag; unklarer Ausgang sperrt Änderungen, explizite sichere
  Wiederholung nur mit derselben UUID und identischem Snapshot. GET-Neuladen
  bleibt ausschließlich lesend und gibt unklare Neuanlage nicht blind frei.
  POST/PUT-Ergebnis vollständig auf ID/Version, Inhalt, Status, Positionen und
  Servertrim prüfen. Bestätigtes Ergebnis sofort übernehmen und Editor schließen;
  anschließender Listenfehler darf Erfolg nicht widerrufen. GET-Retry entfernt
  bestätigten Datensatz weder bei leerer noch älterer Antwort; neuere gültige
  Version ehrlich übernehmen. Synchrone In-flight-Sperre; 400/401/403 erhalten
  Entwurf, 404/409 erfordern ausdrücklichen Abgleich ohne Entwurfüberschreibung.
  Unklarer PUT wird per GET abgeglichen, nie mit still neuer Version wiederholt.
  Tests: bestätigte201/200+GET503/leer/älter/neuer, Doppelclick, unplausible
  Erfolgsantwort/JSON, bekannte Ablehnungen, Konflikt, POST-Antwortverlust und
  sichere identische Wiederholung (genau eine Vorlage). Preise/Produktbezüge,
  Tastaturfokus und Dirtyschutz erhalten. Komponenten/Coverage, synthetischer
  Chromiumablauf in Mobil/Desktop und beiden Themes, Impeccable-Finish/Review.
  Abgenommen:1110 Tests, acht Chromiumabläufe, alle drei Wiederherstellungszustände
  mit axe/Überlaufprüfung bei320/1280px und beiden Themes. Geändert170/185 Zeilen
  und214/250 Branches; unabhängiger Luna-Review klar, Impeccable-Zielscan leer.
  Eingangs-GET-Rennen (Erfolg/Fehler), laufende unveränderte Kopie und gezielte
  Fokuswiederherstellung nach Abgleich zusätzlich abgesichert. Kein Browser-
  Neuladen-/Schließen-Entwurfsspeicher; bestehende SPA-Grenze ist dokumentiert.

- [x] **BKP015.5a — `feat: make document template creation retries idempotent`** (25.10.2026)

  Separat deploybare kompatible Vorbereitung für sichere Speicherrückmeldung:
  POST akzeptiert optional eine UUID requestId, alte Clients ohne Schlüssel
  unverändert. Neuer tenantgebundener Operationssatz mit Request-Hash und exakt
  ursprünglichem Ergebnis (einschließlich Positions-IDs). Gleicher Schlüssel und
  Inhalt liefert ursprüngliches Ergebnis ohne zweite Vorlage/Audit; anderer
  Inhalt409. Nach späterem Bearbeiten/Archivieren Originalreceipt wiedergeben,
  keine Rücksetzung aktueller Daten. Bestehenden Tenantlock/Adminprüfung/Transaktion
  verwenden; Vorlage, Positionen, Audit und Receipt atomar. Fremdtenant/Fremdrolle
  dürfen nichts lesen oder schreiben. PUT-CAS unverändert; requestId dort nicht
  zulassen. Keine öffentliche Receipt-Liste, kein Idempotenzframework oder Ablauf-
  /Löschprozess ohne gesonderte Anforderung. Migration0037 vorwärts und additiv,
  tenantgebundener FK/PK und Hash-/Objektconstraints. Receipt enthält nur bereits
  vorhandene Vorlagendaten; keine echten Daten in Git.
  Tests zuerst: doppelte/parallele POSTs, Inhaltkonflikt, anderer Tenant gleicher
  Schlüssel, verlorene Antwort+Retry, Neustart/Persistenz, später geänderte Vorlage,
  alte unkeyed POSTs, invalidUUID400/PUT-Abweisung, Auth/CSRF, Audit-/FK-Rollback,
  Migration/Constraints/Bestandsdaten. Echte PG-/API-Tests, schnelle Gates und
  Coverage/Review; expliziter Diff/Commit/sofortiger Push. UI folgt in BKP015.5b;
  diese optionale Protokollerweiterung ist allein kompatibel auslieferbar.
  RED: identischer Schlüssel erzeugte zuvor zwei Vorlagen. 1087 Tests grün,
  geänderte Zeilen21/22 und Branches22/22; unabhängiger Luna-Review ohne Blocker.

- [x] **H052 — `test: measure settled sidebar toggle geometry`** (25.10.2026)

  H051-CI40197576242 besteht Komponenten/Coverage, scheitert im Passwort-
  Chromiumablauf an expectSharedBrandRow: Togglebreite43,999130249 statt44.
  Echte Ursache anhand Styles/Transforms/Animation und Browsergeometrie prüfen.
  Zuerst reproduzierbarer Beleg, dann kleinste richtige Korrektur: keine pauschale
  Relaxierung aller Touchprüfungen, kein Skip/Retry oder größeres Zeitbudget.
  Bei laufender Transition tatsächlichen Endzustand abwarten; bei bloßer
  Gleitkommadarstellung Messung gegen echten44px-Layoutvertrag absichern.
  Betroffene Auth-Chromiumabläufe, schnelle Gates und unabhängiger Review;
  danach CI/Images/Lieferung abschließen. Kein Deploy bei roter CI.
  Abnahme: deterministischer Chromiumprobe mit echten Styles misst laufende
  transform-Transition43,9998627px, nach animation.finished exakt44×44.
  Nur betroffenen Toggle vor Messung abwarten, unveränderte strenge44px-
  Assertions. Beide HTTPS-Authmodi2/2, 519 Komponenten-/260 Unit-Tests und
  schnelle Gates/Build grün; unabhängiger Review ohne Blocker. Kein Produktcode.

- [x] **H051 — `test: await layout reload focus restoration`** (25.10.2026)

  CI40197096114 scheitert ausschließlich in der bestehenden Logo404-Recovery-
  Fokusprüfung: Status ist gerendert, document.activeElement noch body. Der
  Produktcode fokussiert in einem passiven React-Effekt nach loading/busy.
  Denselben exakten Fokusvertrag im Test mit vorhandenem waitFor und unverändertem
  Standardbudget prüfen, keine Produktänderung/entfernte Assertion/Testsperre.
  CI-RED als Ausgangsbeleg, 519 Komponenten-/260 Unit-Tests und schnelle Gates/Build grün,
  unabhängiger Review, expliziter Diff/Commit/Push. Kein Image/Deploy aus roter CI.

- [x] **BKP015.4 — `feat: open document template editors on demand`** (25.10.2026)

  Zunächst Vorlagenliste mit einer Anlegen-Aktion statt dauerhaft großem Formular.
  Anlegen/Bearbeiten/Duplizieren öffnet genau einen bestehenden Inline-Editor;
  Felder, exakte Produkt-/Positionspreise und API bleiben unverändert. Abbrechen
  und erfolgreicher bestehender Speicherablauf schließen ihn. Getippte Texte
  und Positionsänderungen vor Abbrechen/anderer Vorlage/Neuanlage ausdrücklich
  schützen; bestehende appweite Dirty-Registrierung nutzen. Beim Öffnen sinnvoll
  fokussieren, nach Schließen zum Auslöser zurück; kein Fokus auf hidden-Flächen.
  Liste bleibt für bestehenden Archiv-/GET-Abgleich erreichbar, Entwurf dabei
  erhalten. Nur eine dominante Hauptaktion je Frame. Kein Filter-/Vorschauprojekt,
  keine neue Abhängigkeit, API oder Migration. Der bisherige Speicherfehler bei
  bestätigtem PUT/POST plus fehlgeschlagenem Listen-GET ist ein gesonderter
  anschließender Korrekturslice, keine heimliche Ausweitung dieses UI-Auftrags.
  Tests zuerst für Liste ohne Formular, explizite Anlage, Fokus, Abbrechen mit
  Dirty-Entscheidung, Duplikat und bestehenden Preis-/Archiv-/Fehlerpfad. Alle
  bisherigen Tests über echte Öffnungsaktionen erhalten. Mobil/Desktop beider
  Themes im Chromium, axe/Overflow, Screenshots und unabhängiger Review. Ponytail,
  Impeccable, getrennte Luna-Dateizuständigkeiten; alle schnellen Gates, betroffene
  Coverage/E2E, ein Commit und sofort pushen. BKP015 insgesamt bleibt offen.

  Abnahme: echte RED-Fälle für initial offenes Formular, Verwerfen derselben
  Vorlage, fälschlich schmutzige deaktivierte Felder und Fokusverlust; danach
  36 fokussierte/519 gesamte Komponentenfälle, gesamte Coverage-Suite 1082 Tests,
  schnelle Gates/Build und alle 21 Chromiumabläufe grün. Panel 99,37 Prozent
  Zeilen/91,29 Prozent Zweige, Changed-Code 75/75 und 79/82. Acht Mobil-/Desktop-
  Bilder in beiden Themes geprüft, axe/Overflow sauber; Impeccable null neue
  Funde bei unveränderter gemeinsamer CSS-Baseline 61, unabhängiger Review klar.
  Erster paralleler Ops-Lauf scheiterte ohne vollständige Diagnose am erwarteten
  Fehlertext der leeren Restore-Datenbank; isolierter unveränderter Test mit
  Zusatzdiagnose danach grün, ursprüngliche Ursache nicht belegt. Vollständiger
  Ops-Abschluss anschließend vollständig grün (38 Python-/zwei Nodefälle samt
  realem Compose-Backup/Restore). CI/Images/Lieferung gesondert festhalten. Nächster
  fachlich nötiger Slice ist BKP015.5 für sichere Speicherrückmeldung, siehe
  detaillierte Paritätsanweisungen; Filter und Vorschau folgen danach.

- [x] **BKP015.3 — `fix: read document template lists from one snapshot`** (25.10.2026)

  Die bestehende Vorlagenliste liest Vorlagen und Positionen in zwei unabhängigen
  READ-COMMITTED-Abfragen. Deterministisch prüfen, ob ein paralleles Speichern
  neue Version plus alte Positionen liefert und eine spätere versionsgültige
  Archivierung dadurch neue Positionen zurückschreiben kann. Zuerst echter
  PostgreSQL-Interleavingtest: alte Position lesen, normale Änderung auf Version 2
  committen, dann verzögerte Vorlagenabfrage ausführen. Testbar getrennte Lese-
  und Schreibpools, begrenzte Gates mit garantiertem Cleanup, keine Sleeps oder
  produktiven Testhooks. Danach beide bestehenden Listenabfragen in genau einem
  lesenden Repeatable-Read-Snapshot; Tenantfilter, Sortierung, Preis-/Positions-
  modell und API-Vertrag erhalten. Keine Sperre, Migration oder UI-Erweiterung.
  Snapshot muss alte zusammengehörige Version/Position liefern, anschließende
  Archivierung mit alter Version muss 409 auslösen und neue Position erhalten.
  Ponytail/Luna mit getrenntem Code-/Testbesitz; betroffene echte Integration,
  schnelle Gates/Coverage, unabhängiger Review, explizit stagen und sofort pushen.

  Abnahme: echtes RED mit neuer Version 2/alten Positionen A und akzeptierter
  veralteter Archivierung; nach Fix zusammengehörige Version 1/A, alter Schreib-
  versuch abgewiesen und gespeicherte Version 2/B erhalten. Vier fokussierte
  Integrationsfälle, gesamte Coverage-Suite 1074 Tests und schnelle Gates/Build
  grün. Gesamtabdeckung 97,20 Prozent Zeilen/93,31 Prozent Zweige, geänderte
  Zeilen 4/4; unabhängiger Luna-Review ohne Blocker. Keine neue UI oder Migration.

- [x] **BKP015.2 — `fix: handle document template archive outcomes safely`** (25.10.2026)

  Genau den bestehenden Archivieren-Ablauf nach detailliertem Auftrag in
  docs/bookitup-parity/tasks-documents-mail.md korrigieren. Vorhandener kompletter
  DTO inklusive gespeicherter Produktpositionen/Version/CSRF bleibt unverändert.
  Bekannte Ablehnungen, 409/404-Bestandsabgleich, bestätigten 200-Erfolg und
  unklaren Netzwerk-/5xx-/unplausiblen Erfolg unterscheiden. Laufenden Auftrag
  gegen Doppelklick sperren. Bestätigte Archivierung lokal sichtbar/gesperrt
  halten, auch wenn anschließender GET fehlschlägt; nur GET wiederholen. Vor
  erneutem Archivieren nach unklarem Ausgang/Versionskonflikt aktuellen Bestand
  ausdrücklich laden. Gültige Antworten vor Verwendung prüfen. Offenen
  Vorlagenentwurf/unkontrollierte Felder/Positionen beim Listenabgleich erhalten.
  Kein neuer API-/Schema-/Migrationsvertrag, keine große Editor-/Filterarbeit.

  Tests zuerst: roter 409- und Netzwerkfall, 400/401/403/404/5xx, ungültige
  Erfolgsantwort, bestätigter PUT plus GET-Fehler/Retry ohne zweites PUT,
  Doppelklick, vollständige gespeicherte Positionen (auch alter Produktbezug),
  unveränderter getippter Entwurf, Fokus/Meldungen. Betroffene synthetische
  Chromiumstrecke 320/1280 × Themes mit axe, bestehende Preis-/Produktfälle
  erhalten. Ponytail/Impeccable, getrennte Luna-Dateizuständigkeiten; schnelle
  Gates/Komponenten-/Changed-Code-Coverage/betroffene E2E, unabhängiger Review,
  dokumentieren, explizit stagen/gesamten Diff prüfen, ein Commit und sofort
  auf UX pushen. Gesamtticket BKP015 bleibt für fokussierten Editor/Filter/
  deterministische Vorlagenvorschau offen.

  Abnahme: tatsächliches RED für 409/Netzwerk und neuere Serverversion sowie
  Fokusverlust im Chromium, danach 28 fokussierte/511 gesamte Komponentenfälle,
  260 Unit-Tests, schnelle Gates/Build und vier betroffene Chromiumabläufe grün.
  Panel-Coverage 99,24 Prozent Zeilen/90,19 Prozent Zweige; Changed-Code
  179/180 Zeilen und 172/190 Zweige. Vier Mobil-/Desktopbilder in beiden Themes
  und zwei zusätzliche Fehlerbilder geprüft, axe/Overflow ohne Befund.
  Impeccable: Panel null Detektorfunde, unveränderte gemeinsame CSS-Baseline 61;
  unabhängiger Luna-Review ohne Blocker. Kein neuer API-/Datenbankvertrag.
  Linux-CI/Images und Auslieferung nach Push gesondert nachweisen.

- [x] **H050 — `docs: record quota pause and pending branding delivery`** (25.10.2026)

  Bei beobachteten 92 Prozent mit Abschlussreserve sichern: Funktionsstand
  7ac0ba9 auf UX gepusht, CI 40172043659 noch aktiv, H048 offen. Tatsächlich
  verifizierten Runtime-Zwischenstand und lokale Prüfungen getrennt festhalten,
  genauen BKP015.2-Archivierungsauftrag für nächste Agenten dokumentieren.
  Nur Doku auf eigener Branch, um die laufende UX-Freigabe nicht abzubrechen.
  Keine Zusatzcredits, keine automatische Wiederaufnahme; vor Fortsetzung
  Limits/CI/Runtime prüfen und erst H048 abschließen. Dokumentationscheck,
  explizite Pfade, gesamter staged Diff und sofortiger Push.

- [x] **H049 — `fix: reconcile workspace routes when listeners mount`** (25.10.2026)

  CI 40171302012 scheitert im Sprach-/Navigationskomponentenfall an fehlender
  Suchüberschrift (lokal 494 Komponenten grün). Eng prüfen, ob ein Hashwechsel
  zwischen initialem Hook-Render und Listener-Effektinstallation verloren geht.
  Deterministische rote Regression mit URL-Wechsel vor passivem Hook-Effekt,
  dann nur bei bestätigter Lücke bestehendes useWorkspaceRoute nach Registrierung
  gegen die aktuelle URL abgleichen. Callers AuthPanel/Navigation/SettingsNavigation,
  Direkt-/Legacylinks, Query/History und keine doppelten Listener prüfen.
  Keine höhere globale Wartezeit, Retrys, Skips oder entfernten Assertions.
  CI-Ursache nur soweit durch Belege gestützt benennen. Ponytail/Impeccable,
  schnelle Gates plus betroffene Komponenten/Coverage/Auth-Chromium, unabhängiger
  Review, explizite Pfade, voller staged Diff, ein Commit und sofort pushen.
  H048 bleibt bis tatsächlicher freigegebener Auslieferung offen.
  Abnahme: deterministische Layout-Effekt-Regression ohne Fix rot, mit Fix
  grün; 28 fokussierte und 495 gesamte Komponententests, 260 Unit-Tests,
  schnelle Gates/Build und drei Auth-/Layout-Chromiumabläufe grün. Navigation
  100 Prozent Zeilen/95,55 Prozent Zweige; geänderte Zeile 1/1 gedeckt.
  Unabhängiger Review ohne Blocker. Der reale Hookfehler ist bewiesen;
  Zusammenhang mit genau diesem CI-Lauf bleibt plausible Inferenz.

- [x] **H048 — `docs: verify mobile settings and logo delivery`** (abgeschlossen, 25.10.2026)

  Nach H049 ausschließlich aktuellen Lieferstand abschließen: vollständige
  grüne quality+images-CI, alleinigen automatischen Updater abwarten, drei
  gesunde Container/exakte OCI, Checkpoint CT/Host/Betreiber mit identischen
  Bytes/Hash und privaten Rechten, kein needs-attention/Drain off. Live-Assets
  mit sichtbarer Buildkennung, vollständig fiktiven lokalen Geschäfts-APIs/
  PostgreSQL/Renderer prüfen: kompakte mobile Navigation, Logoauswahl/
  PNG-/JPEG-Upload/Reload/Versionierung, PDF mit sichtbarem Logo, responsive
  Themes/axe, keine Browseranfrage an echte Geschäfts-API. Gesamte lokale
  Chromium- und Betriebssuite mit Restore abschließen. Grenzen ausdrücklich
  dokumentieren, nächste Vorlagen-Archivkorrektur detailliert vorbereiten.
  Keine parallelen manuellen Updates oder echten Datenänderungen. Dokuabschluss
  erst nach tatsächlichen Belegen committen/pushen, laufende freigegebene Images
  bei Kontingentabschluss nicht durch unnötigen Releasebranch-Push abbrechen.
  Abnahme im neuen Fenster: CI 40172043659 quality+images grün; 7ac0ba9
  auf allen drei Containern gesund/exakte OCI, Timer aktiv/Service inaktiv,
  kein needs-attention/Drain off. Checkpoint CT/Host/Betreiber 2.587.194 Bytes,
  SHA-256 046e1466e204fa420731652d5da0d5fcb7566a66a344bf063c601e1044e44375
  identisch, private Rechte. Live-Assets sichtbare Version7ac0ba9, 16 Bilder
  plus axe und zwei echte Logo-PDFs grün; API/DB/Renderer lokal fiktiv,
  keine externen Browser-HTTP(S)-Requests. Abschließende gesamte lokale
  Chromiumfolge 18/18 (2,7 Minuten); vorherige unveränderte Betriebssuite
  38 Python-/zwei Node-Fälle samt realem Compose-Backup/Restore grün,
  vollständige neue Linux-CI ebenfalls. Unabhängiger Dokumentationsreview,
  getrennte Doku-Historie per geprüftem Fast-forward in UX zurückgeführt.

- [x] **H047 — `test: wait for worker readiness through startup probes`** (25.10.2026)

  Reale rote Linux-CI 40170018957 scheitert in worker-main.test.ts während
  Coverage: Datenbank up, Worker noch down, erste gültige HTTP-Antwort 503.
  Bestehender Testhelper wartet nur auf einen offenen Port statt Bereitschaft.
  Ausschließlich begrenzte Testabholung korrigieren: bis 200 pollend warten,
  auch bei 503 dieselbe kurze Pause; letzte nicht-bereite Antwort bei
  Erschöpfung zurückgeben, damit bestehender exakter Ready-Vertrag rot bleibt.
  Kein Produkt-Healthcheck, Timeoutbudget, Skip oder automatischer Testretry
  ändern. Kleine deterministische Regressionen für 503→200, dauerhafte503
  und vorübergehenden Verbindungsfehler; realen Worker mit/ohne Drain und
  geordnetes Shutdown weiterhin prüfen. Tests zuerst (rote CI als Reproduktion),
  erforderliche Gates, unabhängiger Review, explizite Pfade/gesamter Diff,
  ein Commit und sofort pushen. BKP015-Archivfehler danach separat offen lassen.
  Abnahme: fokussiert 5/5 einschließlich beider realer Workerstarts/Shutdowns,
  gesamte Unitfolge 260 Tests, Format/Lint/Typen/Workspace/Docs/Build grün.
  Unabhängiger Review ohne Blocker. Keine Produktdatei verändert, bestehende
  exakte Readiness-/Shutdown-Assertions erhalten; vollständige Linux-CI und
  finale Imagefreigabe bleiben erforderlich.

- [x] **BKP018.2 — `feat: upload document logos from layout settings`** (25.10.2026)

  Gespeichertes Dokumentlayout in der Zusammenfassung um eine progressive,
  beschriftete PNG-/JPEG-Auswahl und ausdrückliches Hochladen/Ersetzen ergänzen.
  Bestehende raw-PUT-API mit CSRF, Signatur- und 512KiB-Validierung verwenden;
  keine neue API, CAS, Migration, Abhängigkeit, Löschung oder Logo-Thumbnail.
  Auswahl allein schreibt nichts. Während Inhaltsbearbeitung kein Upload,
  während Upload keine Vorschau/Änderung/Reload parallel. Eindeutig bestätigte
  vollständige Antwort aktualisiert Layoutversion und Logoanzeige; alte
  Vorschau widerrufen. Abweichende/stale Antwort, Netzwerk-/5xx-/unlesbarer
  Erfolg sind unklar: Eingaben erhalten, Wiederholung sperren und expliziten
  GET-Abgleich anbieten, auch bei fehlgeschlagenem Abgleich in Zusammenfassung.
  Validierungsfehler lassen den letzten Stand bestehen. Logo-API bleibt ohne
  CAS: konkurrierende autorisierte Uploads zuletzt schreibend maßgeblich.

  Tests zuerst: keine Mutation bei Auswahl, rohe PNG/JPEG-Bytes+CSRF, Limit/
  Typ/Signatur, Ersetzen und aktuelle Version für folgende Layoutspeicherung,
  bekannte Fehler vs unklarer Ausgang ohne doppelte PUTs, GET-Fehler/Retry,
  fehlendes Layout, montierter Bereich/unmount, exklusiver Bearbeitungszustand,
  alte Blobvorschau ungültig. Vorhandene serverseitige Auth-/Tenantgrenzen
  weiter prüfen. Reale synthetische Chromiumstrecke mit tatsächlich gerenderter
  Logo-PDF, 320/390/768/1280 × Themes/axe; gespeichertes finales PDF bleibt
  nach Logowechsel byte-/hashidentisch (fokussierte Integration).
  Ponytail/Impeccable, getrennte Luna-Dateizuständigkeiten; schnelle Gates plus
  betroffene Integration/E2E/Coverage, unabhängiger Review, dokumentieren,
  explizit stagen, vollständigen Diff prüfen, ein Commit und sofort pushen.

  Abnahme: tatsächliche Komponenten- und Browser-REDs vor Umsetzung; 34
  fokussierte Layout-Komponenten- und 35 Dokumentintegrationstests grün.
  Gesamte Coverage-Suite 1051 Tests grün; finale Komponentenfolge mit zwei zusätzlichen Netzwerk-/JSON-Fehlerfällen 494 Tests,
  Panel 94,35 Prozent Zeilen/88,99 Prozent Zweige, Changed-Code 108/109 Zeilen
  und 105/116 Zweige. Schnelle Gates/Build und echter Chromiumablauf mit
  PNG/JPEG, Reload, folgender versionsgesicherter Layoutspeicherung und
  Signatur-/Größenfehlern grün. Acht Logo-Theme-/Breitenbilder plus axe und
  echte einseitige A4-PDF mit sichtbarem synthetischem Logo geprüft.
  Finalartefakt nach Logowechsel byte-/hashidentisch; alte Logobytes bleiben
  ausdrücklich erhalten. Reviewkorrekturen: keine versteckte Dateiauswahl,
  klare Verwerf-/GET-Beschriftung, Fokus nach Upload/Abbruch/Abgleich und
  keine Fokusübernahme aus verborgenem Bereich. Unabhängiger Review ohne
  Blocker; Impeccable ohne neue Befunde (61 Bestandshinweise). Kein neuer
  Backendvertrag, keine echte Buchung oder Kundendaten verändert.

- [x] **BKP018.1b — `feat: keep mobile settings navigation compact`** (25.10.2026)

  Scope: `SettingsNavigation` nutzt dieselben vorhandenen zwölf Bereichs-/Hashwerte
  für einen beschrifteten nativen Select „Einstellungsbereich“ bis einschließlich
  900px; darüber bisherige Links unverändert. Auswahl ändert den Hash, vorhandene
  Hook-/History-/Panelzustände erhalten, keine neue Routing-/UI-Abhängigkeit,
  keine Backend-/Logo-/Filteränderung. Bestehende Tokens, 44px Höhe und Impeccable
  Operate, kein Dashboard-Marketingstil. Anleitung im Dokument-/Mailticket.

  Tests zuerst: aktueller Bereich/Direktlinks/Legacy-Hashes, alle Optionen,
  Wechsel und Browser-Zurück, Query erhalten, schmutziger Layoutentwurf nach
  Wechsel/Rückkehr erhalten und Home-/Dateien-/Suchschutz unverändert. Bei
  320/390/768 Select sichtbar/Links verborgen, bei 1280 umgekehrt; auch 900/901
  Grenze, Tastatur und kein Overflow prüfen. Alle betroffenen mobilen
  Auth-Browserkonsumenten auf tatsächliche Bedienung anpassen, Desktopfälle
  unverändert. Acht Theme-/Breitenbilder plus axe, Vorher/Nachher und Fokus.

  Genau ein Slice; Komponenten-RED vor Umsetzung, erforderliche schnelle Gates,
  betroffene Chromium-/Coverage-Prüfung, unabhängiger Review, DESIGN/Handoff
  aktualisieren, explizites Staging und vollständiger Diff, Commit sofort pushen.

  Abnahme: echte rote Komponentenregression vor Umsetzung, 257 Unit- und
  476 Komponententests grün; Navigation 100 Prozent Zeilen/95,55 Prozent Zweige,
  Changed-Code 4/4 Zeilen und 4/4 Zweige. Format/Lint/Typen/Workspace/Docs/Build
  grün, drei betroffene Chromiumabläufe (beide Logins und Dokumentlayout) grün.
  Acht Theme-/Breitenbilder visuell geprüft, axe und 900/901px-Grenze grün;
  320px-Überschrift ungefähr y=226 statt y=535. Native Buchstabenauswahl,
  Fokus/History/Query und schmutziger Entwurf geprüft; Popup-Pfeilfolgen bleiben
  lokale Headless-Grenze ohne Produkt-Sonderlogik. Unabhängiger Review ohne
  Blocker, Impeccable-Detector ohne neue Befunde (61 Bestandshinweise).
  Kein Backend verändert, daher keine neue betroffene Integrationsstrecke;
  vollständige Linux-CI bleibt zwingende Auslieferungssperre.

- [x] **H046 — `docs: verify layout delivery and record the next mobile slice`** (24.10.2026): Den gepushten Funktionsstand e9ca99d nach vollständiger quality+images-CI und alleiniger automatischer Aktualisierung abschließen: exakte OCI ×3/gesund, Checkpoint CT/Host/Betreiber gleich, Drain off/kein needs-attention, Live-Assets mit sichtbarer Buildkennung plus vollständig fiktiver lokaler Geschäfts-API prüfen. Lokale abschließende gesamte Chromium-/Betriebssuite und tatsächliche Auslieferungsbeweise dokumentieren. Mobile Einstellungsnavigation als nächsten klar begrenzten Slice mit bestehender 320px-Wortbruch-Lücke notieren; Logooberfläche und übrige Parität offen lassen. Kontingent vor Erschöpfung mit Reserve beenden, keine Zusatzcredits oder automatische Wiederaufnahme. Ein Dokumentationscommit, explizites Staging/Review und sofortiger Push; dessen neue CI ist kein weiterer Funktionsdeploynachweis. Zwischenabschluss bei 95 Prozent: lokal alle 18 Chromiumabläufe und 38 Python-/zwei Node-Ops samt Restore grün; CI 40134505361 quality erfolgreich, images noch aktiv. Laufzeit bleibt zuletzt geprüft 132ace1. Doku separat auf codex/layout-delivery-handoff-20261024 pushen, damit laufende UX-Images nicht abgebrochen werden. H046 bleibt bis echtem Liefer-/Checkpoint-/Live-Asset-Nachweis offen. Abschluss am 25.10.2026: CI 40134505361 quality+images grün; e9ca99d auf drei gesunden Containern mit exakter OCI, Drain off/kein needs-attention. Checkpoint CT/Host/Betreiber identisch, 2.384.655 Bytes, SHA-256 `bc5efc03feccbde5ce8d11469e2ae721e9f0f60a6714428cdebbf0b6e4953164`. Live-Assets mit sichtbarer Version e9ca99d, acht Theme-/Breitenbildern, axe und tatsächlicher lokaler Chromium-PDF erfolgreich; APIs/DB/Renderer ausschließlich lokal fiktiv. Getrennte Doku-Historie per geprüftem Fast-forward in UX zurückgeführt, kein Force-Push. Mobiler Wortbruch bleibt nächster Slice.

- [x] **BKP018.1 — `feat: configure document layout with a safe unsaved preview`** (24.10.2026): Einstellungen→Dokumentlayout als kleiner vertikaler Slice auf vorhandener Layout-API. Zusammenfassung mit explizitem Bearbeiten, bei 404 bewusste Ersteinrichtung; keine automatischen Geschäftsdaten oder Speicherung. Absendername/-anschrift plus bestehende Farben/Schrift und Seiten-/Positionsnummern, Darstellung progressiv; sichtbare neutrale Darstellungsstartwerte vor ausdrücklichem Speichern zulässig. POST-Erstanlage/versionsgesichertes PUT, gültige bestätigte Antwort direkt übernehmen; Ladefehler von 404 trennen, Konflikt/unklarer Speicherausgang erhalten Eingaben und verlangen Bestandsabgleich, Dirty-Schutz vorhandener Navigation verwenden. Neuer authentifizierter/CSRF-geschützter POST /api/v1/document-layout/preview nimmt genau dieselben neun editierbaren Felder ohne Version und rendert ausschließlich fiktive Beispieldaten über vorhandenen Renderer; aktuelles gespeichertes Logo nur aus eigenem Mandanten. Keine Kontakte/Events/Nummern/Dokumente/Artefakte/Audits/Layouts verändern, no-store und neutrale Fehler bei fehlendem Logo/Renderer. Gemeinsamen Renderer/Storage im API-Prozess injizieren, keine neue Abhängigkeit. UI zeigt ausdrücklich erzeugte Vorschau über geprüftes PDF-Blob und bewusst geklickten neuen Tab/Download, alte URLs widerrufen; kein iframe/CSP-Aufweichen, Vorschau nicht mit Speichern verwechseln. Logo-Uploadoberfläche folgt separat. Tests zuerst für Setup/GET404vsFehler/POST/PUT/409/unklare Antwort/Reload/Dirty und unsaved Preview; API Auth/CSRF/Schema/Tenant/keine Nebenwirkung/Logo-/Rendererfehler; realer synthetischer PG-/HTTPS-Chromiumablauf, 320/390/768/1280 beide Themes, axe und echte Vorschau-PDF. Vorhandene finale Bytes/Hashes unverändert. Ponytail/Impeccable bestehende Designwelt, klar getrennte Luna-Dateizuständigkeiten, required Gates/Review, explizites Staging, ein Commit und sofortiger Push. Keine vollständige BKP018-Parität behaupten. Abnahme: echte REDs vor Umsetzung, 16 neue Komponentenregressionen und 12 Layout-Integrationstests; gesamte Coverage-Suite 1033 Tests grün (97,06 Prozent Zeilen/93,29 Prozent Branches), Changed-Code 215/234 Zeilen und 201/236 Branches. Format/Lint/Typen/Workspace/Docs/Build grün; realer PG-/HTTPS-/Chromiumablauf mit acht Theme-/Breitenbildern, axe und tatsächlicher einseitiger PDF grün. Unabhängige Backend-/UI-Reviews ohne Blocker; Detector ohne Befund im geänderten Code (61 Bestandshinweise). Headless Chrome lädt den PDF-Öffnenlink herunter, daher gültige Bytes statt interner Viewer-URL geprüft. Mobile Einstellungsnavigation bricht lange Wörter weiterhin unschön; kein Anspruch vollständiger mobiler Navigationsparität. Testauslieferung erst mit final grünen Images/Checkpoint belegen.

- [x] **BKP018.0b — `fix: number every page of generated document PDFs`** (24.10.2026): Bestätigte DV-04-Lücke: bei fünf Seiten erscheint bisher nur am Dokumentende „Seite 1“. Zuerst rote Renderingtests für bedingte echte Seitenzähler; im vorhandenen HTML-Renderer native Chromium-`@page`-Marginbox mit `counter(page)`/`counter(pages)` statt des festen Absatzes verwenden. Abschalten lässt die Marginbox vollständig weg. Schrift/Farbe aus bestehendem Layout; keine neue Abhängigkeit, Renderer-Signatur oder Nachbearbeitung gespeicherter finaler PDFs. Tatsächliches CT-Chromium 156 unterstützt den Pfad, lokale fünfseitige Diagnose belegt Ursache. Unit-/betroffene Integrationstests, echter Chromium-PDF-Smoke als CI-Artefakt und lokales seitenweises Text-/Bildreview bei ein/mehrseitig und ausgeschaltet; keine Parserdependency allein für QA. Vorhandene finale Bytes/Hashes unverändert, nur neue Vorschau/Finalisierung betroffen. Required Gates, Changed-Code-Coverage, unabhängiger Review, explizites Staging und sofortiger Push. Abnahme: Unit-/Chromium-RED vor Implementierung; 62 fokussierte Unit-/Integrationstests, 257 Unit-/459 Komponenten gesamt und echter Chromium-Smoke grün. Geänderte Zeile und beide Branches vollständig gedeckt, schnelle Gates/Build grün. Alle elf tatsächlich gerenderten Seiten visuell geprüft; Textauszug bestätigt 1–5 von 5, 1 von 1 und keine Nummer bei deaktiviert. Fußzeile an bestehende Inhaltskante ausgerichtet, Impeccable-Detector `[]`. Keine neue Runtime-/Parserabhängigkeit oder Änderung gespeicherter finaler Artefakte.

- [x] **BKP018.0 — `fix: preserve document logos across rejected and failed uploads`** (24.10.2026): Voraussetzung für die Layout-/Logooberfläche. Erst rote Integrationstests: Aufrufer ohne aktive Mandantenberechtigung darf bestehende Bytes/Zeiger/Version/Audit nicht ändern (kein neues Rollenmodell); Speicher-/DBfehler und konkurrierende Uploads dürfen das aktive Logo nicht beschädigen. Administratorprüfung unter bestehender Mandantensperre vor jedem Storage-Schreibzugriff; neue eindeutige unveränderliche Schlüssel je Upload, Zeigerwechsel/Version/Audit transaktional. Alte Schlüssel/Dateien für Sicherungsreferenzen und laufende Vorschauen erhalten; kein GC, keine neue Abhängigkeit, keine API-/CAS-Vertragsänderung oder UI in diesem Slice. Additive Migration 0036 akzeptiert unveränderte Legacy-Schlüssel und mandantengebundene UUID-Schlüssel, lehnt falsche Endung/fremden Tenant ab. Bestehende MIME-/Größen-/Tenant-/CSRF-Sperren erhalten. Kleine ungefährliche verwaiste neue Dateien bei unklarem Commit dürfen bleiben, niemals möglicherweise aktive Bytes löschen. Tests zuerst, erforderliche Gates/Changed-Code-Coverage, unabhängiger Review, explizite Pfade, vollständiger staged Diff, ein Commit und sofortiger Push auf die bestehende UX-Branch. Abnahme: echte REDs vor Implementierung, 47 fokussierte Integrationsfälle und 1016 Tests der vollständigen Coverage-Suite grün (97,22 Prozent Zeilen/93,65 Prozent Branches). 257 Unit-/459 Komponententests, schnelle Gates, Build und betroffener Chromium-Angebotsablauf grün; unabhängiger Review ohne Blocker. Neue Migration erhält vorhandene Legacy-Zeilen und erzwingt Schlüssel-/Tenant-/MIME-Paarung. Keine neue Oberfläche; erhaltene alte/unklare Dateien benötigen weiterhin gemeinsame Storage-/DB-Sicherung.

- [x] **H045 — `docs: verify delivery of blank offers and product positions`** (24.10.2026): Nach tatsächlichem Kontingentreset zuerst ausstehende Auslieferung abschließen: vollständig grüne Source-CI auf 132ace1 (40123365972), geprüfter UX-Fast-forward, grüne quality+images auf exakt diesem SHA, alleinigen automatischen Updater abwarten. Drei gesunde Container/exakte OCI, kein needs-attention, Drain off, Checkpoint CT/Host/Betreiber identisch; Live-Assets mit sichtbarer Version und fiktiver lokaler API/DB prüfen. Produktwahl und Blankoanlage bis Vorschau/Finalisierung sowie Mobil-/Desktop-Themes abnehmen; Grenzen echter API-/PDF-/Geräteabnahme offen dokumentieren. Liefermatrix/Handoff aktualisieren, Docs-Gates, explizites Staging und sofortiger Push. Keine neue Funktionswelle vor diesem Abschluss. Abgeschlossen: Source-CI 40123365972 und Release-CI 40130269260 vollständig grün; 132ace1 auf drei gesunden Containern, Drain off, kein needs-attention. Checkpoint CT/Host/Betreiber identisch SHA-256 `3d09edb19709b93336b996b6ab2be8442a6700f786cc85335f39bcbc8959facc`. Live-Assets mit sichtbarer Version, fiktiver lokaler API/DB, zwölf Theme-/Breitenbildern, axe und natürlicher 320px-Fokusgeometrie geprüft. Drei echte Chromium-PDFs (Vorlagenvorschau, Blankovorschau, Blankofinale) jeweils eine Seite gerendert und visuell geprüft. Keine echte Geschäfts-API-/Geräte- oder Mehrseitenabnahme. Weitere Implementierung direkt auf bestehender freigegebener UX-Branch nach geprüftem Fast-forward, um doppelte CI-Ketten zu vermeiden; sämtliche Gates, Imagefreigabe und Sicherung bleiben verbindlich.

- [x] **H044 — `docs: record quota pause and pending offer delivery`** (24.10.2026): Abschlussstand nach BKP015.1/BKP016.4/BKP017.1 mit exakten Commits, lokalen Gates, verifiziertem Testbetrieb und noch offenen CI-/Image-/Sicherungsnachweisen dokumentieren. Keine neue Funktion oder Auslieferungsfreigabe. Dokumentationscheck und gestagten Diff prüfen, sofort pushen; letzte Docs-CI kann den noch laufenden Feature-Branch-Lauf ersetzen, daher bei Fortsetzung immer tatsächlichen neuesten HEAD prüfen.

- [x] **BKP017.1 — `feat: create blank offer drafts without a template`** (24.10.2026): Vertikale Blankoanlage für ein Event mit bereits zugeordnetem Kontakt. Eigenständiger `POST /api/v1/documents/blank-offer` mit Event-/Kontaktbezug; vorhandener Vorlagen-POST bleibt unverändert. Kein verstecktes Vorlagenobjekt: additive nullable `template_id`-Migration, eigener Betreff „Angebot“, leere Einleitung/Schluss, Gültigkeit 14 Tage gemäß DV-05, 0 Positionen/0 Cent, keine Nummer/PDF. Nur Blankoangebote dürfen mit leerem Positionssatz beginnen; vor Speichern/Vorschau/Finalisierung mindestens eine gültige Position verlangen. Editor öffnet nach Anlage und bietet dieselbe freie/Katalog-Neuanlage; neutraler Leerhinweis, keine falsche Änderungsverwerfrückfrage nur wegen leerem Bestand. Texte/Positionen nach bestehender Versions-/Tenant-/CSRF-/Konfliktlogik speichern; Renderer verwendet eigene Inhalte ohne Vorlagenfallback, finale Dokumente bleiben unveränderlich. Fehlender Kontakt verhindert diese Anlage mit klarem Hinweis (Kontaktverwaltung bleibt bestehender Ablauf). Bestehende Vorlage-/Legacy-Angebote unverändert. Keine anderen Dokumentarten, E-Mail, Produktiv-Cutover oder Geschäftsdefaults erfinden. Tests zuerst für echte Migration, Blanko-API/0-Position-Sperre/Nummernverbrauch=0, Tenant/Autorisierung/CSRF, Texte+freie/Katalogposition speichern/Reload/Vorschau/Finalisierung, Komponenten und Chromium bei Desktop/Mobil/Hell/Dunkel. Ein Slice mit erforderlichen Gates, Review und sofortigem Push; vorhandene Anlage besitzt keine dauerhafte POST-Idempotenz, verlorene Antwort daher als unklar behandeln und Bestand prüfen statt blind erneut anlegen. Abnahme: echte REDs, 257 Unit-/459 Komponenten-/295 Integrationstests und 1011 Coverage-Tests grün; geänderte Zeilen 61/65, Branches 99/109. Alle 16 Chromiumfälle im isolierten Nachlauf grün; vier neue Blanko-Breite-/Theme-Bilder und mobile axe-Prüfungen ebenfalls grün. Build sowie 38 Python-/zwei Node-Betriebstests inklusive realer Compose-Sicherung/Restore grün. Anfangs Test-Body nach PDF-Navigation nicht lesbar und parallel gelöschte Trace-Artefakte: ausschließlich Testharness korrigiert/Output getrennt, gesamte E2E wiederholt. Unabhängiger Review ohne Blocker, Impeccable-Detector `[]`; normale mobile Scrollfreiheit/Geräteprüfung und echte PDF-Layoutabnahme bleiben offen.

- [x] **BKP016.4 — `feat: add catalog products to offer draft positions`** (24.10.2026): Im vorhandenen Angebotseditor genau eine progressive Produktwahl neben der freien Neuanlage. Erst „Produkt hinzufügen“ lädt den aktiven Katalog; beschriftete Auswahl und ausdrückliches „Als Position hinzufügen“ hängen eine neue, frei bearbeitbare Snapshot-Position an (Produkt-ID, Name, Einheit, Brutto-Einzelpreis über `grossProductPrice`, Steuer, Menge 1, Rabatt 0). Vorhandene oder während des Ladens bearbeitete Positionen werden nie ersetzt. Keine Produktschreibzugriffe, neue API/Migration, Netto-Umschaltung oder automatische Verknüpfung. Laden/Fehler mit Wiederholen/leer/ungültiger Preis erhalten alle Eingaben und freie Neuanlage; archivierte Produkte fehlen in der neuen Auswahl, gespeicherte alte Produktbezüge bleiben erhalten. Versionsgesichertes PUT, Dirty-/Konflikt-/Unklar-/Vorschau-/Finalisierungsschutz erhalten; Fokus in neue Beschreibung, Bedienung mit Tastatur und 320px. Tests zuerst: keine initiale Katalogabfrage, ausdrückliche append-Semantik, Netto/Brutto, Überlauf ohne Änderung, Fehler/Retry/leer, asynchrone Antwort ohne Überschreiben und atomarer Speichern/Reload-Nachweis; Chromium mit synthetischen Daten, beiden Themes und axe. Ein Slice, explizite Pfade, Review und sofortiger Push; CI-Freigaben nicht durch unnötige Pushes abbrechen. Abnahme: echte RED-Komponentenfälle einschließlich überschriebenem Konflikthinweis; 24 Editor-Komponententests, reale PostgreSQL-/Fastify-/HTTPS-Chromiumstrecke mit Persistenz-/Reload-/Katalog-Unverändert-Nachweis, acht Theme-/Breitenbilder und axe grün. Gesamte Coverage-Suite 1001 Tests grün; Changed-Code 52/54 Zeilen und 74/82 Branches, schnelle Gates und Build grün. Unabhängiger Review ohne kritischen Befund, Impeccable-Detector `[]`.

- [x] **BKP015.1 — `fix: respect product price basis when copying template positions`** (24.10.2026): Die vorhandene Produktwahl einer Dokumentvorlage kopiert bisher `priceMinor` ohne `priceBasis` und behandelt Netto-Produktpreise dadurch als Brutto. Zuerst rote Regression (100,00 Euro netto/19 Prozent muss 119,00 Euro Brutto-Positionspreis ergeben). Kleine exakt ganzzahlige Umrechnung für die ausdrückliche Produktübernahme, mit sicherem Centbereich/halbauf-Rundung, unveränderter Brutto-Kopie und Überlaufablehnung ohne Verlust bestehender Eingaben. Vorhandene Dezimalhelfer und UI-Stile verwenden; Positionslabel nennt Brutto. Keine Netto-Umschaltung, neue API/Migration oder automatische Änderung gespeicherter Vorlagen/Produkte/finaler Dokumente. Unit-/Komponenten-/Browsernachweis für Netto/Brutto, 0/19 Prozent, Halbcent und große Werte sowie erhaltene freie Eingaben. Hilfsfunktion nur für die konkrete Übernahme, spätere Angebots-Produktwahl verwendet denselben Pfad. Ein Commit, sofort pushen; H043-CI vor diesem Push abschließen lassen, damit die ausstehende Releasefreigabe nicht wieder abgebrochen wird. Abnahme: echte rote Komponentenregressionen, fünf Unit-/zwölf Vorlagen-Komponententests und zwei Chromiumfälle grün; gesamte Coverage-Suite 995 Tests, geänderte Zeilen/Branches vollständig abgedeckt, schnelle Gates und Build grün. Sechs Theme-/Breitenprüfungen mit axe; unabhängiger Review ohne Befund, Impeccable-Detector `[]`. Bestehende gespeicherte Nettoprodukt-Übernahmen bleiben ausdrücklich manuell zu prüfen.

- [x] **H043 — `test: budget and assert every authenticated browser audit`** (24.10.2026): CI 40088360284 scheitert nach fortlaufender normaler Browserarbeit am 180-s-Gesamtbudget des sehr großen Passwort-Szenarios; synthetischer Trace belegt 75 abgeschlossene axe-Berichte und die erreichte H031-Navigation, keinen nachgewiesenen Produkt-Deadlock. Ausschließlich dessen Gesamtbudget auf 240 s anheben, Google-Budget sowie 10-s-Aktions-/5-s-Erwartungsgrenzen erhalten. Jede axe-Auswertung nach Berichtablage unmittelbar mit Zustandsname prüfen, statt spätere Matrixprüfungen nach einem zu frühen Sammelassert unbemerkt zu lassen. Keine Assertion entfernen, kein Retry/Skip, keine App-/Auth-/Timeout-Konfiguration im Produkt ändern. Echter roter CI-Lauf ist die Reproduktion; beide Auth-Abläufe und schnelle Gates lokal grün; vollständige Linux-CI bleibt zwingende Auslieferungssperre. Eigener Commit und sofortiger Push, erst danach Auslieferungsfreigabe.

- [x] **BKP016.3 — `feat: edit offer draft positions atomically`** (24.10.2026): Im Angebotseditor bestehende Positionen und neue freie Positionen bearbeiten/entfernen/hinzufügen: Beschreibung, ganzzahlige Menge, Einheit, ausdrücklich Brutto-Einzelpreis, Steuer und Rabatt. Speichern ersetzt Texte und optional mitgesendete Positionen in einer versionsgesicherten Transaktion, berechnet Summen serverseitig exakt und erhöht Version/Audit genau einmal; alte Text-only-Aufrufe behalten Positionen. Vorlagen und Produktstammdaten bleiben unverändert, vorhandene Produktbezüge bleiben mandantengebunden; Produktkatalog-Auswahl für neue Positionen folgt separat. Mobile Feldgruppen statt breiter Tabelle, exakte Dezimaleingabe mit vorhandenen Helfern, klar gespeicherte Gesamtsumme, Dirty-/Konflikt-/Retry-/Finalisierungsschutz aus BKP016.1 erhalten. Tests zuerst für Reload, Summen/Steuer/Rabatt, leere/ungültige Positionen, falsche Referenz, finale Unveränderbarkeit, zwei konkurrierende Versionen und Vorschau ohne Mutation. Kein Netto-Schalter, keine neue Dokumentart/Blankoanlage, keine Migration. Ein vertikaler Slice mit Backend/UI/Browserprüfung, explizitem Staging und sofortigem Push.

- [x] **BKP016.2 — `fix: calculate offer totals with exact integer intermediates`** (24.10.2026): Vorbereitung der Positionsbearbeitung. Der bestehende Summendienst verliert bei zulässigen großen Centbeträgen durch Float-Zwischenprodukte einzelne Cent (z. B. MAX_SAFE_INTEGER ohne Rabatt). Reproduktion zuerst als roter Unit-Test; Bruttorabatt, Steuerextraktion, Summierung und Steuergruppen intern mit exakten Integer-Zwischenwerten und kaufmännischer Rundung berechnen, nach außen weiter sichere Number-Centwerte. Vorhandene Eingabegrenzen, Brutto-Bedeutung, Überlaufablehnung und finale gespeicherte Artefakte bleiben erhalten. Tests für 0/19 Prozent, Halbcent-Rundung, große Preise, Rabatt, Mengen, Überlauf und Gruppen/Summen. Keine Migration, keine Netto-Preiseingabe oder UI-Erweiterung; vorhandene Dokument-/Vorlagendienste und betroffene Integrationen prüfen. Eigener Commit und sofortiger Push.

- [x] **BKP016.1 — `feat: snapshot and edit offer draft content`** (24.10.2026): Angebote erhalten beim Anlegen eigene Texte (Betreff, Einleitung, Schluss) und Gültigkeit; spätere Vorlagenänderungen beeinflussen sie nicht. Ein fokussierter Editor speichert diese Felder versionsgesichert, zeigt die bestehenden Positionen nur lesend und öffnet eine mit demselben Renderer erzeugte PDF-Vorschau ohne Nummernverbrauch oder gespeichertes Artefakt. Finalisierung verwendet gespeicherte Entwurfstexte. Bestehende Entwürfe ohne historischen Textsnapshot bleiben als solche erkennbar; eine ausdrückliche Speicherung übernimmt aktuelle Vorlagenwerte, ohne historische Inhalte zu behaupten. Finale Dokumente und ihre gespeicherten Bytes bleiben unverändert. Neue additive Migration, Tenant-/Auth-/CSRF-/Versionsschutz, Konflikt-/Fehler-/Retryfälle, Vorschau ohne Nebenwirkung und Vorlagenänderung nach Anlage werden zuerst durch Regressionen belegt. Positionen bearbeiten und Blankoanlage sind ausdrücklich Folge-Slices, keine vollständige AG-02-Abnahme. Umsetzung durch abgegrenzte Luna-Subagents (Backend/UI), Integration und unabhängige Prüfung durch den Hauptagenten. Kein echter Dokumentversand oder Datenimport; Kontingentreserve und keine kostenpflichtige Ausweichnutzung.

Der neue Benutzerauftrag erweitert das Ziel auf möglichst vollständige Funktions-/Bedienparität mit Bookitup und vorsichtige Vereinfachung. [Spezifikation und Einstieg](docs/bookitup-parity/README.md), [konkrete Agentenanleitung](docs/bookitup-parity/agent-playbook.md). Die ältere verkürzte Lieferfolge bleibt Betriebs-/Historienkontext; neue Paritätstickets werden einzeln hier aktiviert. Sicherheits-/Daten-/Testregeln bleiben verbindlich. Keine pauschale Wiederaufnahme aller früher verschobenen Module und kein Produktions-Cutover.

- [x] **R001 — `docs: specify comprehensive Bookitup parity work for agents`**: rein lesender UI-/Source-Vergleich auf `cf68f1e`, anonymisierte Befunde, exakte Skill-/Beweisgrenzen, Interaktionsvertrag, BKP001–BKP030 mit Abhängigkeiten, Source-/Testpfaden und Akzeptanzfällen, discoverable Übergabe. Abnahme: bestehende Dokumentationsprüfungen, rekursive Links/Sourcepfade der neuen Doku, vollständiger explizit gestagter Diff ohne PII/Secrets; Commit und sofortiger Push. Keine App-Verhaltensänderung und kein Deployment. Lokal grün: Plan-/Link-/Anforderungsprüfung, 3 Dokumentationstests, rekursive Prüfung aller 8 neuen Auditdateien einschließlich Sourcepfaden und 30 eindeutiger Ticketüberschriften sowie `git diff --check`. Fachlicher Source-Gegencheck durch drei getrennte Leser eingearbeitet; Runtime-/Skillgrenzen explizit dokumentiert. Commit/Push im selben Dokumentationsabschluss, Remote-SHA separat prüfen.
- [x] **R002 — `docs: prepare Hermes implementation handoff`**: ausführlicher [Hermes-Übergabeprompt](docs/bookitup-parity/hermes-handoff.md) mit MiMo-Koordination, abgegrenzten DeepSeek-Aufgaben, Dateibesitz, erster Arbeitswelle BKP001–BKP008, Skill-/Test-/Gitregeln und Aktivierungsgrenze. Abnahme: Dokumentationstests, lokale Links, vollständiger staged Diff, Commit/Push. **Übergabe inzwischen verifiziert:** Nach manuellem Entsperren am 22.10.2026 wurde der vollständige Prompt per Computer Use in eine neue Hermes-Session mit `opencode-go: mimo-v2.6-pro` (High) übertragen und abgesendet. Inhalt des eingefügten Textanhangs vollständig abgeglichen; Hermes begann sichtbar mit Repository-/Prozessprüfung und erkannte bestehende uncommittete H042-Arbeit. Damit ist der Arbeitsbeginn, nicht die Umsetzung der BKP-Tickets, belegt. Für die Übergabe kein App-Code und keine Provider-/Zugangskonfiguration geändert; das Sessionmodell wurde bewusst ausgewählt.
- [x] **BKP001 — `fix: align month calendar days with weekday headings`** (22.10.2026): Wochentagskopf im DOM vor die führenden Pads gesetzt (`CalendarPanel.tsx`), Offsetberechnung und Backend-Datumsfenster unverändert, keine CSS-Kompensation. Erste Paritätswelle auf `codex/bkp-wave1` (Basis `16616a5`), eigene Arbeitskopie `/Users/gp/Developer/GitHub/auftragskompass-bkp`. Erster Slice nach dem MiMo/DeepSeek-Schnitt: Codetests und Fix durch DeepSeek V4.1 Flash (opencode-go, `hermes -z`-Einzelaufruf, 45 API-Calls, Beleg im Session-Scratch), MiMo prüfte den vollständigen Diff, ergänzte die Transition-Regression (Vor/Zurück/Ansichtswechsel) und führte Gates und Geometrielauf unabhängig aus. Abnahme: Komponentenregression DOM-Reihenfolge (rot beobachtet: `expected '' to be 'calendar-weekday-head'`, 2 fehlgeschlagen) plus echter Chromium-Geometrietest `tests/e2e/month-alignment.spec.ts` für Juni 2026 (Mo), Oktober 2026 (Do), Februar 2026 (So) bei 390/1440 in beiden Themes: Tag 1 in der richtigen Wochentagsspalte (x=33/174/316 bei 390, Spalten 1/4/7), jede Tageszelle in Spalte und Reihe ihres Wochentags, Reihengrenze Sonntag→Montag, 28/30/31 Tage ohne Doppelzellen, fiktiver Eventlink am Monatsanfang `#event-…` erreichbar, kein Body-Overflow in 12 Messungen. Grün: unit 232/232, component 359/359, integration 274/274 (standalone), E2E 6/6 (Port 14883), Format/Lint/Typen/Build/Workspace/Docs, Changed-Code-Coverage 1/1 Zeilen und 2/2 Zweige. Lokale Grenze ehrlich: der kombinierte `test:coverage`-Lauf scheiterte auf diesem Mac viermal allein an Testcontainer-Start-Hooks (120 s) unter Parallellast und einmal am lastempfindlichen `ui-language.test.tsx`; alle betroffenen Dateien standalone grün, Linux-CI maßgeblich. Vorbereitend eigener Commit: `tests/playwright.config.ts` akzeptiert `AK_E2E_PORT` für parallele E2E-Läufe mehrerer Checkouts.
- [x] **BKP002 — `feat: create website options without requiring a resolved contact`** (22.10.2026): gültige Website-Eingänge erzeugen auch ohne auflösbaren Kontakt/Land ein Option-Event. Festgelegte Slice-Entscheidungen (MiMo, aus Ticket/Zielvertrag abgeleitet): (a) die neue kontaktlose Soll-Semantik gilt für den **Optionpfad** (`status:'option'`, automatischer Drain und manuelle Wiederholung); der direkte Legacy-Aufruf (`status:'inquiry'`) behält sein ausdrücklich abweichendes Verhalten laut Ticket-Permissive samt Tests. (b) Kontaktzuordnung: eindeutiger aktiver Exakttreffer → zuordnen (Felder nie überschreiben); null Kandidaten bei klarer Identität → Kontakt nur mit bekanntem Land anlegen, wobei ausschließlich die Betreiber-/Deployment-Vorgabe (`newContactCountry`, `AK_INQUIRY_DEFAULT_CONTACT_COUNTRY`, z. B. DE) das Land liefert — nie öffentliche Eingabe, kein neuer Domänen-Default; Land fehlt oder Identität ist unsicher (mehrdeutig, nur archiviert, Firma/Privat-Mismatch, Namens-/Mail-Kollision) → Event **ohne** Kontakt, kein erfundener/Leerkontakt. (c) neue vorwärtsgerichtete Migration `0033_*` für nullable `website_inquiries.contact_id` (Bestand unverändert, FK/Unique/Hash/Idempotenz erhalten); Receipt-/Response-Typen tragen `null` explizit (`website-inbox-routes.ts` erlaubt `contactId: null`), alle Aufrufer gehen damit um. (d) Rückgabe-/Replayvertrag: ein anfänglich `null`-Receipt bleibt unverändert, aktueller Kontakt kommt aus der Eventbeziehung (in `docs/website-inquiries.md` dokumentieren); Retry/Replay auf vorhandenes Event liefert `duplicate` ohne Zurücksetzen von inzwischen manuell geändertem Status/Kontakt; Option bleibt ohne Reservierung. (e) Öffentliches v1-Schema bleibt unverändert (kein Landfeld). Tests zuerst in `tests/integration/website-inquiries.test.ts` (Fälle F/J auf neues Soll ändern, nicht entfernen; plus kein Treffer/inaktiv/Mismatch/DE-Default/ausdrücklich anderes Land/null-Rückgabe/paralleler Replay/Absturz-Rollback/fremder Tenant/Hashkonflikt/ungültige Signatur) sowie nullable Beziehung in `website-inquiry-sync`/`-ack`/Restoretests; Kontaktdatenbank behält Landpflicht. Aktivierungsgrenze: vor jedem Rollout von BKP002–BKP004 muss die explizite Aktivierungsgrenze aus BKP004 stehen; ein Betreiberentscheid zur Übernahme echter Rückstände fehlt bisher und wurde nicht aus dieser Übergabe abgeleitet — deshalb kein Merge in den Auslieferungs-Branch und kein Deployment dieser Semantik. Basis `16616a5`, Slice-Basis `1f68042`; Codetests/Implementierung delegiert an DeepSeek V4.1 Flash (100 API-Calls, Bericht/Usage im Session-Scratch), Review/Integration/Commit MiMo. **Abnahme:** RED beobachtet und zitiert (u. a. F/J `expected [ 'website_option_contact_review' ] to deeply equal []`, Inbox-API 409 statt 200, Migration `expected 'NO' to be 'YES'`, Komponente ohne „Kontakt noch offen“); GREEN unabhängig wiederholt: integration 284/284 (31 Dateien, inkl. neuem `tests/integration/website-inquiry-migration.test.ts`: Bestandszeile unverändert, FK 23503, UNIQUE 23505, Hash-CHECK 23514, doppeltes `migrate()` idempotent), unit 232/232, component 360/360, vollständiger `test:coverage` grün (876 Tests, alle globalen Schwellen), Changed-Code-Coverage 10/10 Zeilen und 13/14 Zweige, Format/Lint/Typen/Build/Docs grün. Semantik-Matrix und Rückgabe-/Replayvertrag in `docs/website-inquiries.md`; die Intake-Doku hat MiMo auf die neue Semantik nachgezogen (`docs/website-inquiry-intake.md`). Ausgewiesen und zwingend angepasst: `tests/integration/identity.test.ts` (letzte Migration 0033). `contact_review` bleibt ausschließlich für den Legacy-Modus und im Fehlercode-Mapping. **Kein Merge/Deploy:** die Aktivierungsgrenze aus BKP004 steht noch nicht, ein Betreiberentscheid zur Übernahme echter Rückstände ist offen und wurde nicht aus der Übergabe abgeleitet. **Nachtrag (CI-Nachprüfung):** Der erste CI-Lauf zu `20910b1` war rot in `tests/e2e/auth.spec.ts` (beide HTTPS-Sign-in-Läufe erwarteten noch den `contact_review`-Alarm von vor BKP002; Rot-Beleg Run 39871013436: `expect(inboxEntry.getByRole('alert')).toContainText` – „element(s) not found“). Die Browser-Erwartung folgt jetzt der ausgelieferten Semantik (kontaktloser Erfolg „Kontakt noch offen“, Eingang verlässt das Ausnahmefach, Receipt-Kontakt bleibt auch beim Replay `null`); außerdem relayt der HTTPS-Testrahmen statische Requests nun auf `AK_E2E_PORT` statt hartkodiert 14873 (Vervollständigung des Test-Port-Commits `bd69faa`). Lokal grün: genau die beiden zuvor roten Läufe 2/2 (32 s/58 s), Typen/Format/Lint sauber.
- [x] **BKP003 — `fix: retry website options fairly without starving later entries`** (22.10.2026): der vorhandene `startWebsiteOptionDrain()`-Lauf fair und wiederholbar machen (kein zweiter Worker). Defekt: älteste-zehn-Abfrage plus prozesslanges `attempted`-Set verdrängt neuere Eingänge dauerhaft und hält temporäre Fehler bis Neustart fest. Soll (MiMo festgelegt): begrenzter sequenzieller Drain mit fairer Keyset-Fortsetzung über den gesamten Pending-Bestand pro Takt (Reihenfolge `staged_at,id`), sodass spätere gültige Eingänge hinter alten Fehlern erreicht werden; per-entry Fehlerbehandlung ohne Prozess-Blacklist — vorübergehende/Infrastrukturfehler im nächsten zulässigen Takt erneut, dauerhafte Eingabefehler (expired/conflict/invalid) nicht in Hotloop wiederholt (in-memory Rückhalte bis Neustart genügt, keine neue Persistenz ohne Bedarf, kein Redis/kein zweiter Scheduler); Fehler eines Eintrags blockiert keine Nachbarn; genau ein Takt gleichzeitig (keine Parallelität, kein Shutdown-Race), Abbruch hinterlässt über den Pending-Bestand wiederaufnehmbaren Zustand; Readiness-Konventionen erhalten („ready“ heißt nicht erledigter Geschäftseingang); Signatur-/Quittierungs-/Ablaufsemantik unverändert. Tests zuerst: elf Eingänge, älteste zehn scheitern, elfter wird erreicht; erster temporärer Fehler ohne Neustart wiederholt; Listenfehler erholt sich; Neustart/Replay ohne Doppel-Events; kein gleichzeitiger Takt/Shutdown-Race; bestehender Test „nur einmal pro Prozess“ bewusst auf neues Soll ändern. Zusätzlich `docs/website-inquiry-intake.md` (Absatz „prozesslokaler Satz“) auf die neue Wiederholungssemantik ziehen. Basis `20910b1`; Codetests/Implementierung delegiert an DeepSeek V4.1 Flash (62 API-Calls), Review/Integration/Commit MiMo. **Abnahme:** RED beobachtet (Unit u. a. Kerndefekt „expected […] to have a length of 11 but got 10“ und „temporary failure … called once, but got 0 times“; Integration gegen die alte Worker-Version „11. Eingang nie erreicht, Retry nie“); GREEN unabhängig wiederholt: unit 234/234, integration 286/286 (je ein neuer Fairness- und Wiederholungstest; A–K/F/J unverändert grün), Format/Lint/Typen/Docs grün. Umgesetzt: `listPending` mit Keyset-Cursor `(staged_at,id)` und Seitenfortsetzung bis zur leeren Seite (voller Pending-Bestand pro Takt), `attempted`-Blacklist ersetzt durch prozesslokales `held`-Set nur für dauerhafte Eingabefehler (einmal gemeldet, keine Hotloop), temporäre/Infrastrukturfehler werden im nächsten Takt ohne Neustart erneut versucht, Fehler eines Eintrags blockiert keine Nachbarn, `pending`-Guard/`stop()`/Readiness-Konventionen unverändert, keine Migration, kein zweiter Worker, kein Redis. Bestehender Test „nur einmal pro Prozess“ bewusst ersetzt (Solländerung im Testkommentar dokumentiert); `docs/website-inquiry-intake.md` auf die neue Wiederholungssemantik gezogen. Bekanntes Risiko (im Bericht offen benannt): ein Takt arbeitet den kompletten Rückstand ab (Laufzeit linear zum Rückstand), kein Tick-Zeitbudget; `held` wächst prozesslokal mit dauerhaft fehlerhaften Eingängen. Endabnahme mit BKP002 erfüllt; kein Rollout ohne Aktivierungsgrenze.
- [x] **BKP004 — `refactor: handle website inquiries through normal option events`** (22./23.10.2026, in zwei Unter-Slices abgeschlossen). **BKP004.1 abgeschlossen (22.10.2026, `feat: gate the automatic website option drain behind explicit activation`):** explizite Aktivierungsgrenze `AK_INQUIRY_OPTION_DRAIN` (nur `on` startet den automatischen Takt; fehlend/`off` paussiert ihn mit einmaliger Warnung `website_option_drain_inactive` bei weiter bereitem Worker; jeder andere Wert `website_option_config_invalid`, nicht bereit; kein Trimmen, keine Kleinschreibung — Prüfreihenfolge: Identitäten zuerst, dann Aktivierung). Gateway-Empfang, Staging, Quittung, Sync und manuelle Übernahme unberührt. Deploymentvorlagen reichen die Grenze bewusst pausiert durch (compose.yaml `AK_INQUIRY_OPTION_DRAIN:-off` samt Identitäts-Optionalität, Quadlet `Environment=AK_INQUIRY_OPTION_DRAIN=off`; Vertragstest `tests/ops/deployment-env.test.mjs`, rot beobachtet und grün nachgereicht; `docker compose config` real geprüft). Doku: `.env.example` mit Warnung, `docs/website-inquiries.md` + `docs/website-inquiry-intake.md` „Aktivierungsgrenze und Rollout“ mit Wertetabelle, 3-Schritt-Rollout (zuerst rein lesende Mengen-/Fehlerübersicht außerhalb Git, dann Betreiberprüfung, dann `on`) und rein lesenden SQL-Beispielen; ausdrücklich festgehalten: keine Übersicht erstellt, kein Drain aktiviert, keine Bestandsdaten ausgewertet. Rot beobachtet (6 failed: „loadWebsiteOptionDrainActivation is not a function“, inaktiver Drain startete trotzdem, falsche Startfolge); GREEN unabhängig wiederholt: unit 241/241, component 360/360, integration 286/286, `test:coverage` vollständig (887 Tests, Schwellen erreicht), Changed-Code 14/15 Zeilen und 8/8 Zweige, Format/Lint/Typen/Build/Docs grün, Compose-Config real valide. Ausgewiesen und zwingend angepasst: `packages/core/src/index.ts` (Export), `tests/unit/worker-main.test.ts` (Aktivierung im bestehenden Draht-Test). **BKP004.2 abgeschlossen (23.10.2026, `refactor: handle website inquiries through normal option events`):** Die Ausnahmequeue ist aus dem Event-Arbeitsbereich entfernt (`EventPanel` rendert `WebsiteInbox` nicht mehr); website-erzeugte Optionen stehen als normale Eventzeilen mit ruhigem Quellenlabel „Website“ (`.event-source-quiet`, Quiet-Tokens, Herkunft statt Status; Restrisiko dokumentiert: Erkennung nur über `Website:`-Präfix). Die Diagnose lebt als Einstellungsabschnitt „Website-Eingänge (Diagnose)“ (`#settings-website`, Unternavigation wie `settings-resources`/`settings-products`, `aria-current` erhalten) mit technischem Einleitungstext („kein Pflichtschritt vor der Eventanlage“), manueller Übernahme als autorisierte Wiederholung, Landfeld als Betreiberentscheid und unverändertem Leerzustand; sie liest beim Mount (ein GET pro Besuch der Einstellungsseite, nur bei `route==='website'` gemountet). In der Eventakte heißt die Offenlegung „Website-Anfrage“, das Original bleibt escaped lesbar und ist auch für kontaktlose Optionen erreichbar (lazy, `/api/v1/events/:id/website-inquiry` unverändert); die Kontaktkarte zeigt „Kontakt noch offen.“ als normalen offenen Zustand, spätere Zuordnung über die normale Eventbearbeitung (Status/Version geprüft). Keine Migration, keine Schema-/API-Änderung, keine gelöschten Aufbewahrungs-/Quittungsdaten. Rot beobachtet (16 failed/106 passed in 6 Komponentendateien, u. a. „Unable to find … Website-Anfrage“, fehlende Region „Website-Eingänge (Diagnose)“, `#settings-website` fiel auf `events` zurück); GREEN unabhängig wiederholt: unit 241/241, component 362/362, integration 286/286, `test:coverage` vollständig (889 Tests, Schwellen erreicht), Changed-Code 6/7 Zeilen und 8/8 Zweige, Format/Lint/Typen/Build/Docs grün, E2E auth 2/2 (beide Anmeldemodi, vollständiger synthetischer Weg Eingang → Diagnose → Übernahme → Badge-Option → Event → Original → „Kontakt noch offen“ → spätere Zuordnung mit Version+1; axe wcag2a/aa+21/22 und kein Body-Overflow bei 1280/390 in Hell und Dunkel). Ausgewiesen und zwingend angepasst: `docs/website-inquiry-intake.md` (alte Heimat beschrieben). Badge nur in der Eventzeile (Kopf zeigt „Anfragequelle“ als Text) — bewusst kompakt gehalten. Damit ist BKP004 insgesamt abgeschlossen; die Aktivierungsgrenze aus 004.1 bleibt Voraussetzung jedes Rollouts, weiterhin kein Merge/Deploy ohne Betreiberentscheid.

- [x] **BKP005 — `style: use restrained neutral surfaces in both themes`** (23.10.2026): neutrale Flächen in beiden Themes statt dominanter Grünflächen. Umgesetzt (MiMo/DeepSeek-Schnitt, 112 API-Calls, Bericht `scratch/bkp005-report.txt`, Vorher-/Nachher-Screenshots im Scratch): alle Theme-Tokens in `styles.css` neu abgestimmt (Darkmode warmes Anthrazit, Hellmode neutrales Offwhite), die festen Seitenleisten-/Backdrop-/Scrim-/Kalender-Farben in Tokens überführt (`--sidebar-*`, `--menu-close-border`, `--backdrop`, `--scrim`, `--calendar-ink`), neue `--disabled-surface`/`--disabled-ink` (gestaffelte Disabled-Tiers nennen jetzt eigene Farben statt 0,6-Deckkraft; generische Inputs behalten die Deckkraft). Grün bleibt als kleiner entsättigter Akzent (Aktion/Fokus/aktive Navigationszeile, `--accent`/`--action` #3d6b58/#9dc1af); H036-Tiers, 44-px-Ziele und Fokus 3px/3px unverändert. Kontraste beider Themes gemessen (Fließtext 16,2/13,3; gedämpft 6,7/7,3; Aktion 6,1/8,6; Fokus 6,5/10,0; Disabled 4,57/6,13; Grenzen ≥3), Status weiterhin textlich benannt. Abnahme im echten Chromium bei 390/1280 in Hell und Dunkel: Referenzfläche (Liste, Formular, Legende, Dialog) sichtbar, kein Body-Overflow, Fokusring ≥3:1, Grünstich-Pixelanteil dunkel 96,2 % → 1,5 % (390) bzw. 0,6 % (1280); `apps/admin/DESIGN.md` trägt exakt die ausgelieferten Werte. Rot beobachtet (4 Component-Tests + E2E „rail is anthracite“ 15 > 4 gegen die Alt-Palette); GREEN unabhängig wiederholt: component 366/366 (u. a. neue Greenness-/Kontrast-/Disabled-Regressionen), unit 241/241 (ein bekannter `worker-main`-Readiness-Timing-Flake im Sammellauf, standalone 2/2 grün — vorbestehend), integration 286/286, `test:coverage` vollständig (893 Tests, Schwellen erreicht), Format/Lint/Typen/Build/Docs grün, E2E 6/6 (shell inkl. Referenzfläche + beide HTTPS-Anmeldemodi). Changed-Code-Coverage 0/0 (keine geänderten TS-Quellzeilen; Abnahme tragen die Messwerte). **Offen dokumentiert:** `.impeccable/design.json` zeigt noch die alte Palette (Sidecar-Drift; regelkonform nicht als Nebenwirkung repariert — nächster Design-Pass: `$impeccable doctor`); die Statuspastellen in `CalendarPanel.tsx` (colors-Map, „frei“ grün-pastell) blieben als kleine belegungsbezogene Zustandsflächen bewusst unverändert; enge Margen: Disabled hell 4,57:1, `quiet-action-border` hell 3,43:1 (jeweils über der 3:1-Grenze).
- [x] **BKP007.1 — `feat: place event filters in a contextual sidebar and mobile drawer`** (23.10.2026): Die Eventfilter stehen als Desktop-Kontextspalte (`.event-context`, 15–17,5 rem = 240–280 px, direkt links der Ergebnisse, geprüfte Bounding-Box bei 1280/1024) mit der Bookitup-Gruppenfolge (Suche → Ansicht mit nur vorhandenen Zielen `#events`/`#calendar` → Sortieren mit „Ohne Datum“-Zähler → „Anfragen“ als Schnellfilter außerhalb der Sortier-Radiogruppe → Zeitraum-Presets → gefaltetes „Eigener Zeitraum“ → Buchungsstatus → Auftragsarten → Aktionen); genau eine Filterkopie, ein Formular (`filterPanel(mobile)` als gemeinsame Quelle), ein URL-Schreiber, keine Filterwand über den Ergebnissen. Mobil (≤1023) bleibt die Liste zuerst: kompakter „Filter“-Zugang mit Kriterienzahl (`activeFilterCriteria` zählt Dimensionen q / from+to+undated / status / eventTypeId, nicht Zeilen) und „Zurücksetzen“, dahinter ein voll bedienbares Sheet mit denselben Gruppen, „Ergebnisse anzeigen“ = genau ein History-Eintrag (per Zurück exakt die vorherige URL), „Filter schließen“ verwirft nur den Entwurf, Escape/Fokussalle (24× Tab) und Fokusrückkehr auf den Zugang; schmutziger Event-Editor bleibt erhalten; Preset-/Tenant-Zeitzonen-/Schaltjahres-/`df_*`-Logik unverändert (matchMedia 1024 mit Fallback „Spalte“ ohne matchMedia). Rot beobachtet (unit 1/242 „activeFilterCriteria is not a function“, neue Komponentendatei 10/10); GREEN unabhängig wiederholt: unit 242/242, component 381/381 (neue `event-filter-layout.test.tsx` 10 Tests), integration 286/286, `test:coverage` (909 Tests), Changed-Code 128/132 Zeilen und 168/180 Zweige, Format/Lint/Typen/Build/Docs grün, E2E 5/5 (auth beide Modi + shell) mit Browserabnahme 1280/1024/768/390/320 in Hell und Dunkel (kein Body-/Sheet-Overflow, Fokusverhalten, ein History-Eintrag). **BKP007.2 abgeschlossen (23.10.2026, `fix: count event filter totals server-side`):** `GET /api/v1/events` liefert additiv `filterCounts: {undated, inquiries}`, berechnet in derselben Repeatable-Read-Transaktion wie die Liste über EINE `count(*) filter (…)`-Aggregatsabfrage neben den Zeilen (keine Abfrage je Event, keine unbeschränkte Gesamtliste; Testbeleg: genau 2 `events`-Lesezugriffe, davon einer mit `count(`). Gemeinsame Filterliste `narrowing()` für Zeilen und Zähler: `q`/`status`/`eventTypeId` schränken ein, `from`/`to`, Sortierung und Undatiert-Ansicht nie (Datumsunabhängigkeit gemäß H041); Antwortfelder alt/`filterCounts`/`timeZone` exakt, `events` feldgleich zum Repository-Ergebnis (Abwärtskompatibilität getestet), Mandantentrennung getestet. Client zeigt die Serverwerte; die toten Clienthelfer `eventFilterCounts`/`filterRows`/`countable`/`FilterRow` sind entfernt, `FilterCounts`/`emptyFilterCounts` ersetzen sie; Zählbasis tabellarisch in `docs/event-search.md`. Rot beobachtet (Integration `expected undefined to deeply equal { undated: 2, inquiries: 3 }`, Component `expected '0' to be '4'`); GREEN unabhängig wiederholt: unit 242/242, component 382/382, integration 287/287, `test:coverage` (911 Tests), Changed-Code 15/15 Zeilen und 14/16 Zweige, Format/Lint/Typen/Build/Docs grün, E2E auth 2/2. **Offene Referenzfrage (bewusst nicht erfunden):** Die Statusabhängigkeit des Anfragenzählers bleibt wie bisher (angewandter Statusfilter gilt mit) — ob Bookitup das ebenso handhabt, ist unbelegt und vor einer Änderung gezielt an der Referenz abzugleichen. **Weiter offen:** Monat/Jahr-Bedienung, echte Ansichtwechsel, Status-/Art-Mehrfachwahl (API kennt Einzelwerte), Solo/Agentur ohne Referenz — laut Ticket Folge-Unter-Slices erst nach gezielter Referenzprüfung.
- [x] **BKP007.3 — `fix: keep the mobile filter sheet a coherent draft until applied`** (23.10.2026, Korrektur-Slice): Von Codex unabhängig reproduzierte P1-Regression der mobilen Filter (Reproduktion am unveränderten `836d627` mit Vitest-Komponentenregression, 3 Assertions rot; Testkopie außerhalb Git unter `/Users/gp/Documents/AuftragsKompass-Sicherung/hermes-review-2026-10-23/review-mobile-filter.tmp.test.tsx`). Fehlerbild: (1) Im mobilen Sheet schreiben Sortierung/Presets/„Anfragen“/„Eventfilter zurücksetzen“ sofort die URL, während Suche/Status/Datum Entwurf bis „Ergebnisse anzeigen“ sind; der URL-Key `key={urlSearch + ':' + timeZone}` remountet daraufhin das Formular und verwirft den Eingabeentwurf (Beleg: Suchfeld springt nach Klick auf „Ohne Datum“ von „Synthetic unsaved search“ auf „Synthetic“ zurück, `pushState` wurde bereits einmal aufgerufen). (2) „Filter schließen“/Escape nehmen die schon geschriebenen Änderungen nicht zurück (URL nach Schließen `?q=Synthetic&undated=true` statt der ursprünglichen `?q=Synthetic&from=2026-10-01`). (3) `applyFilters` setzt `undated` immer auf leer: „Ohne Datum“ auswählen und anschließend „Ergebnisse anzeigen“ hebt die eigene Auswahl wieder auf. Soll (verbindlich): Im mobilen Drawer gilt EIN kohärenter Entwurf für ALLE Filter (Suche/Status/Art/Datum/Sortierung/Presets/„Anfragen“/„Zurücksetzen“); nichts im Sheet schreibt die URL. „Ergebnisse anzeigen“ schreibt atomar genau einen History-Eintrag und holt Ergebnisse; Sortierung „Ohne Datum“ bleibt dabei bestehen und löscht gemäß bestehender Semantik die Datumsgrenzen; chronologisch setzt `undated` leer. „Filter schließen“ und Escape verwerfen ALLE Entwurfsänderungen, erhalten die angewandte URL/Ergebnisse und geben den Fokus an den Filterzugang zurück. Der Entwurf geht bei keiner Kombination (Suche+Preset/Sort/Status/„Anfragen“) verloren. Desktopverhalten bewusst unverändert (sofortige Schreibaktionen in der Kontextspalte bleiben); keine neuen Abhängigkeiten, keine neue Formulararchitektur. Erhalten bleiben `df_*`/fremde Queryparameter, Tenant-Zeitzone, Browser-Zurück (trifft die vorherige URL), ungültige Bereiche (Eingaben bleiben) und der schmutzige Eventeditor. Bestehender Test „both presentations read the same applied filter state“ schreibt den Fehler als Vertrag fest und wird SINNVOLL korrigiert (Sheet-Preset = Entwurf ohne History-Eintrag, Abschluss = genau ein Eintrag mit `undated=true` und ohne `from`), nicht durch zusätzliche grüne Tests ersetzt. Tests zuerst rot (Reproduktionsfall + negative Fälle), echter Chromium-Ablauf Desktop+Mobil mit Mischbedienung, Abbruch, Abschluss und Zurück. MiMo prüft vollständigen Diff und Gates unabhängig; explizites Staging, sofortiger Push, finale CI exakt zum neuen HEAD. Kein Merge/Deploy, keine echten Daten, keine Aktivierung des Website-Drains, keine BKP009–030.
      **Abnahme BKP007.3:** Rot auf unveränderter HEAD-Fassung beobachtet (8 failed/9 passed, u. a. `expected 'Synthetic' to be 'Synthetic unsaved search'`, URL `?q=Synthetic&undated=true` statt `?q=Synthetic&from=2026-10-01`, 4 bzw. 2 statt 1 `pushState`); GREEN unabhängig wiederholt: `event-filter-layout.test.tsx` 17/17 (Reproduktion + korrigierter Vertrag „both presentations …“ — Sheet-Sort = Entwurf ohne History-Eintrag, Abschluss = genau ein Eintrag mit `undated=true` ohne `from` — plus Mischkombination, Bug 3, Abbruch/Escape, In-Sheet-Reset, Desktop-Kontrast), component 402/402, unit 243/243, integration 287/287, `test:coverage` (932 Tests, Schwellen erreicht), Changed-Code 44/47 Zeilen und 67/70 Zweige, Format/Lint/Typen/Build/Docs grün, E2E 13/13 (alle Spec-Dateien; auth beide Modi mit Mischbedienung ohne URL-Schreiben, Abbruch mit Fokusrückkehr, Abschluss mit genau einem `/api/v1/events`-Abruf, `goBack` trifft exakt die vorherige URL, 390 hell+dunkel und Desktop-Kontrast 1280/320/768 ohne Overflow). Umgesetzt: `filterDraft` wird beim Öffnen aus der angewandten URL initialisiert, jedes Sheet-Bedienlement schreibt nur in den Entwurf (stabiler Form-Key, kontrollierte Felder, kein Remount), „Ergebnisse anzeigen“ schreibt atomar genau einen History-Eintrag (Sortierung „Ohne Datum“ bleibt bestehen und löscht die Datumsgrenzen; `undated` nie mehr pauschal leer), „Filter schließen“/Escape verwerfen ALLE Entwurfsänderungen und geben den Fokus zurück, In-Sheet-Reset leert nur den Entwurf; Desktop-Kontextspalte behält den Sofortschreiber. **Ehrliche Grenzen dieses Korrekturslices:** eine neu getippte Datumsgrenze hebt den Entwurfs-Sortierer weiterhin auf (bisherige `applyFilters`-Regel „eingereichter eigener Zeitraum ist chronologisch“, auch Desktop-Submit lässt `undated` beim Absenden los — bewusst unverändert laut Vorgabe „Desktopverhalten erhalten“); Popstate bei offenem Sheet lässt den Entwurf stehen (Sheet ist modal); Desktop verliert getippte Suche beim Sofort-Preset weiterhin (unverändert); „Eigener Zeitraum“ öffnet im Sheet imperativ; keine Bildsicht (Belege: Geometrie-/Overflow-Asserts + Screenshots).
- [x] **BKP008 — `feat: make the mobile month calendar readable with a day agenda`** (23.10.2026): Das Monatsraster bleibt ein echtes Mo–So-Raster (BKP001-Ausrichtung unverändert, `month-alignment.spec.ts` 3/3 grün) und wird mobil lesbar: Tageszelle ist ein nativer Tagesknopf mit einzeiliger Zahl (nicht mehr „Do., 01.10.“ in jeder Zelle), Ereignisanzahl als Pille ab zwei Events, gezeichnete SVG-Statusmarken je Status (Form statt Farbe), „heute“ gestrichelt plus Wort und Auswahl als Kontur plus Innenring — ohne große Farbfläche unterscheidbar. Darunter die vollständige Tagesagenda: ganzer Titel (kein Abschneiden, Langtitel geprüft), Zeit bzw. „Tagesbuchung, ohne Uhrzeit“, Status/Ort/Kontakt/Ressourcen und erreichbarer Eventlink; ein leerer Tag sagt „Keine Events an diesem Tag.“; Tageswechsel ohne Refetch, Raster mit genau einem Tab-Stopp plus Pfeiltasten (Home/End am Rand), Legende kompakt, fachliche Warnung unverändert. BKP001 fordert den Eventlink zusätzlich in der Zelle ab 60 rem — erhalten. **H042-Abgleich erfüllt:** die Tageliste von `codex/h042-mobile-geometry` wurde bewusst nicht übernommen (Zielvertrag §4 „keine freie Terminliste“), Sticky-Footer/44-px-Regeln dort bleiben separat dokumentiert. Rot beobachtet (10/10 neue Komponententests, u. a. `expected ['1','2',…] to deeply equal ['Do., 01.10.', …]`); zwei echte Regressionsfunde der Gates behoben: axe `label-content-name-mismatch` (auth.spec 2/2 rot, 41 Knoten → 0) und 2 px Grid-Überlauf durch globales `li > button`-Margin (272 → 270 bei 320). GREEN unabhängig wiederholt: unit 243/243, component 395/395 (neu `calendar-mobile.test.tsx` 13), integration 287/287, `test:coverage` (925 Tests), Changed-Code 57/58 Zeilen und 87/93 Zweige, Format/Lint/Typen/Build/Docs grün, E2E 13/13 (calendar-mobile 3 neu, month-alignment 3, auth 2, shell 4+Referenzfläche) mit Browserabnahme 320/390/768/1280/1440 hell+dunkel (Agenda-Langtitel 132,8 px ungekürzt, Kontraste hell 6,1–16,2 / dunkel 7,3–13,3). **Dokumentierte geometrische Grenze:** bei 320 px sind es 7 Spalten à 32,9 px — 44 px Zielbreite ist im Mo–So-Raster unmöglich; Höhe 44 px gehalten, die ganze Zelle ist Ziel, zusätzlich bestehen Pfeiltasten und die Agenda. Offen vermerkt: kein physischer Touch-/Swipe-Test (kein Gerät), Datumsfeld bleibt ungefaltet, `auth.spec` läuft lokal nur unter Node 26 (Node 23 scheitert unabhängig an `sanitize-html`).
- [x] **BKP031.1 — geprüften Stand sicher in den Testbetrieb geliefert** (23.10.2026, Release-/Betriebsslice): geprüften Stand `eef40bd` sicher in den bestehenden Testbetrieb liefern (Sequenz A aus `docs/bookitup-parity/delivery-workflow.md`, die hier verbindlich verlinkt ist). Vorgehen: (1) Fast-forward-Beziehung `cf68f1e` → `eef40bd` erneut prüfen; die freigegebene UX-Branch `codex/ux-event-simplification` nur per Fast-forward auf den geprüften Paritätsstand vorziehen (Historie erhalten, kein Force-Push, `main` unangetastet). (2) Vollständig grüne CI **einschließlich images** exakt zum freigegebenen SHA auf dieser Branch abwarten (Allowlist `quality.yml`; ein quality-Lauf allein ist kein Deploynachweis). (3) Genau EINEN Updateweg nutzen: den koordinierten automatischen Updater `ak-test-update.timer` (Checkpoint mit Dienste-Pause, verifizierter Dump, zusätzliche Hostkopie mit identischem SHA-256, Digest-Pins, OCI-Revisionsprüfung, `needs-attention`-Fehlersperre, gemeinsames Schloss `/run/lock/auftragskompass-update.lock`); keine parallelen manuellen Updates, laufenden Service abwarten, Timerzustand bewahren. (4) Der automatische Website-Option-Drain bleibt ausdrücklich **off** (kein `AK_INQUIRY_OPTION_DRAIN=on`; Beleg: Worker-Meldung `website_option_drain_inactive`, bereit, Gateway-Empfang läuft, keine Übernahme echter Rückstände). (5) Nach dem Update: drei gesunde Container + exakte OCI-Revision + sichtbare Buildkennung + Browser neu laden (keine ungespeicherten Eingaben verwerfen) + Assets/Filterposition/Theme + **direkte Desktop-/Mobil-Bildprüfung** (Screenshots privat, Build-SHA-bezogen); Betreiberausgleich der Hostkopie mit identischem SHA-256 notieren. (6) Statusmatrix `docs/bookitup-parity/delivery-workflow.md` auf VISUELL ABGENOMMEN / AUSGELIEFERT hochziehen. Kein Produktiv-Cutover, keine echten Datenimporte/Mails, kein Schema-/Datenkontrollverlust; Checkpointfehler stoppen vor Änderungen. Danach Sequenz B (BKP014.1, dann BKP013.1, jeweils einzeln aktiviert, getestet und über denselben Weg ausgeliefert).
- [x] **BKP013.1 — `refactor: organize event details around focused work areas`** (23.10.2026): stabiler Ereigniskopf (Datum/Titel/Status) und klare Kontexte Details/Ressourcen/Dateien (Auftrag Sequenz B.2 + tasks-core BKP013): vorhandene Dokumente aus „Allgemein/Übersicht“ in einen eigenen Dateien-Kontext verschieben (nach tatsächlicher Art beschriften, bestehende Angebote dürfen nicht verschwinden), Notizen/Logbuch sinnvoll zugänglich erhalten, KEIN Mail-Attrappenreiter ohne Mailfunktion; Hauptinformationen Allgemein/Termin/Kontakt/Ort gut gruppiert, mobil Fokus aufs Nötigste; unvollständiges Website-Event ist ein normaler Zustand. Anlegen/Bearbeiten/Speichern/Abbrechen, Dirtyschutz, Wiederladen und Zurück müssen einen vollständigen benutzbaren Weg ergeben; alte Bereichsanker/Back sauber kompatibel auflösen; Ressourcen-/Statusmutation bleibt dieselbe atomare API; kein Backend-Umbau. Tests: Bereichswechsel erhält schmutzige Entwürfe oder fragt, Hintergrundrefresh überschreibt nicht, Dokumenterfolg bleibt bei Neuladefehler sichtbar, Fokus auf gewähltem Bereich, Tastatur/320px. Commit `refactor: organize event details around focused work areas`; danach Auslieferung über denselben Weg und visuelle Abnahme am ausgelieferten Build. **Abnahme/Belege BKP013.1:** Stabiler Ereigniskopf (`event-record-head`, Datum/Zeitfenster/Titel/Status/Art/wirksamer Ort, `data-status` + Statusmarke, Website-Badge, defensiv `source ?? ''`); fünf Bereiche Details/Ressourcen/Dateien/Notizen/Logbuch (kein Mail-Reiter), Dokumente aus „Übersicht“ in den Dateien-Konticht verschoben und nach tatsächlicher Art gruppiert (Angebote als vorhandene Gruppe, andere Arten nur mit echten Zeilen — keine erfundenen Gruppen, bestehende Angebote bleiben); Notizen/Logbuch direkt erreichbar (Notizen bleiben wie zuvor Anzeige — Bearbeitung im Eventformular); Bereiche bleiben `hidden` eingehängt (Status-/Dispositionsentwürfe überleben jeden Wechsel und Hintergrundrefresh), gewählter Bereich erhält den Tastaturfokus; Kontakt/Ort ab 64rem daneben, darunter als bewusstes Disclosure; unvollständiges Website-Event = normaler Zustand („Kontakt noch offen.“). Anker: Bereiche waren nie URL-adressierbar (State), `#event-<id>`/`eventTargetHref` treffen die Akte unverändert, „Übersicht“ = „Details“ mit identischem Inhalt. Nebenbefund behoben: Fixture ohne `source` ließ den Kopf abstürzen → `(source ?? '')`. Rot beobachtet (11/11 neue Kriterientests, u. a. fehlende Rollen „Details“/„Dateien“, `expected null to be truthy` für den Kopf); GREEN unabhängig wiederholt: component 423/423 (`event-record-contexts.test.tsx` 11), unit 243/243, integration 287/287, `test:coverage` (953 Tests, Schwellen erreicht), Changed-Code 61/62 Zeilen und 94/99 Zweige, Format/Lint/Typen/Build/Docs grün, E2E 6/6 (auth beide Modi mit Aktenwegen + shell) und im Agentenlauf zusätzlich axe 0/12 Aktenzustände, 320/390/1280 hell+dunkel ohne Overflow, Aktenschale einzeilig, Aside mobil zu/1280 rechts daneben, Dirty-Weg Status+Disposition, Zurück zur Liste. **Restabweichungen:** Notizen in der Akte read-only (Bearbeitung im Eventformular — unveränderter Vorstand); Browser-Zurück/„Schließen“ verwerfen schmutzige Entwürfe ohne Rückfrage (app-weiter dokumentierter Altzustand, popstate nie abgesichert); Kopf nicht sticky; Kontakt/Ort-Disclosure erst unter 64rem; bei 320 brechen die fünf Bereichsnamen um (44 px Höhe bleibt); keine Bildsicht/echten Zoom-/Touch-Abnahme. **Nachtrag Auslieferung/Abnahme (23.10.2026):** UX-Branch FF `f8d19ea` → `605f75b`, CI 40014987242 quality+images success, `ak-test-update.timer`-Lauf 22:09:59, drei gesunde Container auf `605f75bd1a913feb6087b4b954de39c5e6420b46`, Checkpoint-Kopien ×3 identisch `dcc63a566bc2…`, `last-success` gesetzt, kein `needs-attention`, Drain weiter inaktiv. Visuelle Abnahme am live ausgelieferten Build: acht Zustände 320/390/768/1280 × Hell/Dunkel (Kopf/Bereiche/Artengruppierung/„Kontakt noch offen“/kein Mail-Reiter/Overflow 0), Belege privat `delivery-2026-10-23/bkp013-1-605f75b-*`; Vorher `bkp013-1-vorher-*` (vier Bereiche, Dokumente in Übersicht), Warum = Nutzerbefund + Referenz B04/B05.
- [x] **BKP014.1 — `feat: make event rows scannable cards with a date column`** (23.10.2026): Bookitup-nahe lesbare Eventliste aus vorhandenen Daten, Desktop und mobil (Auftragstext `delivery-and-visible-parity.txt` Sequenz B.1; Referenz B01 „ruhige Eventkarten mit Datumsspalte/Statusstrich/Art/Titel/Ort/Öffnen“). Soll: Datumsspalte (Tag dominant, Wochentag/Monat klein — vorhandene `calendar-range`-Helfer wiederverwenden), klarer Statusmarker PLUS zugänglicher Statusname, Art über Titel, Ort darunter, kompakte native Öffnenaktion, ruhige Monatsüberschrift mit Anzahl; KEINE langen zusammengeklebten Name-Datum-Uhrzeit-Status-Strings als einzige Hierarchie, KEINE technische Ressourcenanweisung in jeder Zeile; Bearbeiten/Duplizieren über kontextuelle ruhige Aktion, keine verschachtelten Buttons in Links; KEINE unechten Ressourcenbadges (fehlende Daten = ehrlich unbekannt/zuordnen; echte aggregierte Ressourcenprojektion ist BKP014.2); Reservierungs-/Geld-/Importlogik unverändert. Tests, die die Nutzerkriterien tatsächlich nachweisen (Scan-Reihenfolge Datum/Status/Name/Ort, vollständige Titel ohne Abschneiden, Monatskopf mit Anzahl, Leer-/Keine-Treffer-/Fehlerzustand), nicht nur „kein Overflow“. Nach Review/Push über denselben sicheren Weg ausliefern, dann visuelle Abnahme am AUSGELIEFERTEN Build (320/390/768/1280(1440), beide Themes, synthetischer Bestand ≥ 6 Events/2 Monate, 0/1/mehrere Ressourcen, Tagesbuchung und Zeitfenster, fehlender Kontakt/Ort, sehr lange Namen) mit Vorher/Nachher/Warum und benannten Restabweichungen. Ponytail full + Impeccable (Operate) einhalten; Markenname/Assets/neutrale Themes/A11y erhalten; kein Bookitup-Logo, kein fremder Code. **Abnahme/Belege BKP014.1:** Umgesetzt als Kartenzeile `.event-card` mit Datumsspalte (dominante Tageszahl 1,65rem/700, klein „Fr / Okt“ über vorhandene `calendar-range`-Formatierung; undatiert ehrlich „– / ohne Datum“), 3px-Statusstrich plus Punkt UND geschriebenem Statusname (neue ruhige `--status-*`-Tokens, Farbe nur zweite Kodierung), Körperreihenfolge Status → Art („Art offen“ bei fehlender Art) → vollständiger umbrechender Titel (kein Ellipsis/Clamp) → Ort („Ort offen“) → Meta (Zeit/„Tagesbuchung, ohne Uhrzeit“/Kontakt/ruhiges „Website“-Quellenlabel), genau ein Link je Karte mit `sr-only` „Öffnen: “ und ohne Button darin; Bearbeiten/Duplizieren bleiben ruhige `tier-quiet-icon`-Aktionen AUSSERHALB des Links; die technische Ressourcenanweisung je Zeile ist gelöscht (keine erfundenen Ressourcenbadges — echte Projektion bleibt BKP014.2). Monatskopf mit „· N Event(s)“ erhalten. Rot beobachtet (8 failed/1 passed, u. a. `card part .event-date: expected null not to be null`, `expected '…' not to match /Ressourcen/i`, Titel-/Tagesbuchungs-/offenes-Ende-Asserts); GREEN unabhängig wiederholt: component 411/411 (`event-list-cards.test.tsx` 9 neue Kriterientests, 35 Flachstring-Asserts in `events.test.tsx` gezielt umgestellt), unit 243/243, integration 287/287, `test:coverage` (941 Tests, Schwellen erreicht), Changed-Code 21/21 Zeilen und 30/31 Zweige, Format/Lint/Typen/Build/Docs grün, E2E 6/6 (auth beide Modi mit Scan-Reihenfolge Datum→Status→Art→Titel→Ort per Bounding-Box, Öffnen/Zurück, 1280/390 beide Themes, plus 320/768/1440 ohne Overflow, axe ohne Verstoß). Zusatzfund und mitbehoben: WCAG 2.5.3 am mobilen Filterzugang („Filter 0“ vs. Name „Filter“). Ausgewiesen außerhalb der Allowlist (je ein alter Flachstring-Assert): `action-hierarchy.test.tsx`, `event-create.test.tsx`, `ui-language.test.tsx`. **Restabweichungen:** echte Ressourcenanzahl/Paket-Symbole der Referenz fehlen bewusst (BKP014.2, keine Listen-Datenquelle); Datumsspalte nutzt `eventDate` (Geschäftsdatum); „Start ohne Ende“ zeigt defensiv „ab HH:MM Uhr“; ICU-Kürzel („Sa / Okt“). **Nachtrag Auslieferung/Abnahme (23.10.2026):** Nach einem ersten rot-gelaufenen CI-Versuch (`ui-language.test.tsx:261`, Abrufzähler-Basislauf-Rasse — Test-Härtung `f8d19ea`: Basis wartet jetzt auf die drei Mount-Abrufe, Assertions unverändert; 5× lokal stabil) lief die Auslieferung über denselben sicheren Weg: UX-Branch FF `f9adac7` → `f8d19ea`, CI 40002841789 quality+images success, `ak-test-update.timer`-Lauf 20:40:52–20:41:43, drei gesunde Container auf `f8d19ea114861970a874f784059ee04781dd0f5b`, Checkpoint-Dump + Hostkopie + Betreiberkopie identisch `6b8b4fd9c4df…`, Drain inaktiv. Visuelle Abnahme am live ausgelieferten Build: acht Zustände 320/390/768/1280 × Hell/Dunkel (alle Kriterien erfüllt, Details in der Statusmatrix) plus Leer-/Fehlerzustand; Vorher = flache Strings + Ressourcenhinweis (vorherige Live-Aufnahmen `live-f9adac7-*`), Nachher = Karten (`bkp014-1-f8d19ea-*`), Warum = Nutzerbefund „optisch weit von Bookitup entfernt“ + Referenz B01 (Datumsspalte/Statusstrich/Art/Titel/Ort/Öffnen). **Abnahme A (23.10.2026, belegt):** UX-Branch `codex/ux-event-simplification` per geprüftem Fast-forward `cf68f1e` → `f9adac7` (Historie erhalten, `main` unangetastet bei `9b5f913`); CI 39986484891 `quality` + `images` success exakt zu `f9adac75fe08e5f9cfa41690159c63d61d937809`; genau ein Updateweg (`ak-test-update.timer`, Lauf 18:42:28–18:43:27, `update-available` → `last-success.json`), drei gesunde Container mit identischer OCI-Revision, Checkpoint-Dump + Hostkopie + Betreiberkopie mit identischem SHA-256 `85a8cc795c6a…`, kein `needs-attention`, Drain ausdrücklich inaktiv (`website_option_drain_inactive`, Worker bereit, Gateway unverändert, 1 unübernommener Eingang bleibt liegen — keine Massenübernahme). Ausgelieferte Assets bewiesen (Bundle `assets/index-BQumZFeG.js` enthält die Revision und alle Wellen-Marker); direkte Desktop-/Mobilprüfung der live ausgelieferten Assets bei 1280/390 in Hell und Dunkel: Overflow 0, 7 Events ohne Filterwand, Kontextspalte 280 px bzw. „Filter 0“-Zugang, Flächen `#f5f4f1`/`#141312`, Grünstich-Anteil 0,25–0,81 %, sichtbare Buildkennung „Version f9adac7“ (Screenshots + Pixelstatistik privat unter `AuftragsKompass-Sicherung/delivery-2026-10-23/`). **Ehrliche Grenze:** keine echte angemeldete Sitzungsansicht in diesem Lauf (die im Auftrag genannten Browserfenster waren geschlossen; kein gespeicherter AK-Login im Tresor, Bitwarden gesperrt; Real-Profil-Browser erfordert ausdrückliche Freigabe zum Schließen) — die Abnahme lief auf den tatsächlich ausgelieferten live Assets mit fiktivem Bestand; ein Real-Sitzungs-Klickpfad bleibt Betreiberkontrolle.

- [x] **Erste Paritätswelle BKP001–BKP008 (22./23.10.2026) abgeschlossen.** Alle acht Tickets sind implementiert, mit echten Tests und Browserabnahmen belegt, einzeln committet und gepusht (`codex/bkp-wave1`, Basis `16616a5`) sowie unter MiMo-Koordination mit DeepSeek-V4.1-Flash-Coding-Slices umgesetzt. **BKP009–BKP030 sind nicht Teil dieser Welle und bleiben offen.** Weiterhin offen (echte Blocker/Entscheidungen, nicht als erledigt markiert): (1) Kein Merge/Deploy der Website-Semantik (BKP002–BKP004) ohne Betreiberentscheid — die Aktivierungsgrenze `AK_INQUIRY_OPTION_DRAIN` steht und ist in den Deploymentvorlagen pausiert; der dokumentierte Rollout-Laufplan beginnt mit einer rein lesenden Mengenübersicht echter Eingänge außerhalb Git (nicht erstellt, keine echten Daten ausgewertet). (2) Referenzabgleich Statusabhängigkeit des Anfragenzählers (BKP007.2) sowie Monat/Jahr-Bedienung, echte Ansichtwechsel, Status-/Art-Mehrfachwahl und Solo/Agentur (BKP007-Folge) warten auf gezielte Bookitup-Beobachtung. (3) Sidecar `.impeccable/design.json` zeigt noch die BKP005-Palette nicht (Drift, Reparatur nur über `$impeccable doctor`). (4) Buchbare Mobil-Gesten/Geräteabnahme und 200 %-Zoom als echter Browserzoom sind mit headless Chromium nicht abbildbar. H042 (Mobile-Workflow) liegt als eigener Branch `codex/h042-mobile-geometry` (`68eee0f`) erhalten und geprüft bereit; die Übernahme der 44-px-/Sticky-Regeln ist ein kleiner separater Schritt. Notiert: das Filterformular remountet weiter bei URL-Wechsel (bestehende Zurück-/Reload-Logik); ein Preset im offenen Sheet lässt es offen und der Fokus fällt auf den Dialog zurück; E2E lokal unter Node 26.7.0 (Shell-Default 23.11 bricht unabhängig davon an `sanitize-html`-Cache-Fehlern).
- [x] **BKP006 — `style: integrate sidebar collapse into the brand row`** (23.10.2026): Der Collapse-Schalter sitzt nicht mehr als eigene Zeile vor der Marke, sondern in einer kompakten `.sidebar-brand-row` mit dem Marken-/Heimlink (Desktop-Seitenleiste); eingeklappt stapelt dieselbe Zeile AK-Marke über Ausklapp-Schalter, beide 44×44 und zentriert, am selben DOM-Knoten und damit an derselben logischen Position mit erhaltenem Fokusziel. Marke/`Home`-Link, Labels, `title`, `aria-expanded`, gespeicherte `ak-sidebar`-Präferenz und Storage-Sync bleiben unverändert (Marke als `brand()`-Helfer identisch in Leiste und mobilem Drawer wiederverwendet); mobil gibt es weiterhin nur Menü öffnen/schließen (kein zusätzlicher Collapse im Drawer, genau ein „Menü öffnen“), der Schriftzug bricht nicht ab und überlappt nichts. Rot beobachtet (2 von 22 Navigations-Tests: `sidebar.firstElementChild`/`toggle.parentElement`); GREEN unabhängig wiederholt: navigation 22/22, component 371/371 (u. a. Struktur-/Fokus-/Label-Regressionen), unit 241/241, integration 286/286, `test:coverage` (898 Tests), Changed-Code 3/3 Zeilen und 8/8 Zweige, Format/Lint/Typen/Build/Docs grün, E2E 5/5 (shell + beide Anmeldemodi) mit Bounding-Box-Abnahme: Zeile 204×44 bei 240er Leiste (Marke 156 px ungekürzt, Schalter 44×44), gestapelt 60 px Zeile ohne Überdeckung, kein Body-Overflow bei 320/390/640/768. **Ehrliche Grenze:** 200 %-Zoom ist als Layoutbreiten-Äquivalent (960/1024/640) geprüft, weil headless Chromium keinen echten Browser-Zoom kennt; Modifier-/Mittelklick auf Marke/Nav bleibt nativ (unveränderter `onClick`-Pfad). **CI-Nachtrag (Run 39924234516):** Der erste CI-Lauf war rot in `auth.spec.ts` (`name.clipped` true): die Wortmarke wurde unter den breiteren Linux-Fonts der Runner ellipsiert, weil die geteilte Zeile nur 156 px Platz ließ (lokal unter macOS-Schrift passten 150,7 px). Gefixt als eigener Folge-Commit `style: keep the sidebar wordmark unclipped in the brand row`: die Markenzeile läuft randlos über beide Innenabstände (Marke ~176 px), die Rail-Wortmarke erhält die dokumentierte Größe `1rem` (Drawer bleibt `1.15rem`), und die E2E hält zusätzlich die font-unabhängige Layoutgarantie `brand.width >= 168` fest (Worst-Case-Schätzung breitester üblicher Systemschrift bei `1rem`: ~157 px Text). `clipped === false` bleibt als Vertrag bestehen; DESIGN.md führt die neue Geometrie.

Prüfbasis: `cf68f1e` ist im gelesenen Remote-Source und der geöffneten App vorhanden; ältere H041-Notiz „Commit/Push ausstehend“ darunter ist ein historischer Zwischenstand. CI-/Container-/Produktivabnahme wurden für R001 nicht wiederholt.

- [x] H022: AuftragsKompass nach Host-Neustart automatisch starten. Admin und Gateway an `multi-user.target` binden; Datenbank, Worker und API über vorhandene Health-Abhängigkeiten starten. Abnahme: Boot-Vertrag zunächst rot, nativer Quadlet-Generator mit beiden Boot-Symlinks, alle fünf Dienste gesund und öffentliche Adresse erreichbar; kein vollständiger Host-Neustart.

## 1. Lieferstrategie

**Neue Priorität vom 16.10.2026:** Für einen früheren Bookitup-Ausstieg gilt die
[verkürzte Lieferfolge mit Sicherungs- und Umschaltplan](docs/bookitup-exit.md).
M5/M6 werden verschoben; M2/M3/M4 ebenfalls, sofern die dort beschriebenen
externen Ersatzprozesse vor Umschaltung geprüft sind. Notwendige Migration und
Betriebssicherheit aus M7 werden vorgezogen. Die C-Slices unten bleiben der
vollständige Ausbauplan, nicht die Pflichtliste für den verkürzten Erststart.

- [x] E001: Sicherungsmatrix und verkürzte Lieferfolge dokumentiert
- [x] E002: gewünschter Exportumfang privat gesichert: historische Übersichten, Zukunftsdetails, Vorlagen, Standarddateien, Stammdaten und erreichbare Finanzstände; fachliche Abnahme und unabhängige Zweitkopie offen **Erledigt durch den Umzug: Bookitup ist seit etwa 20.11.2026 abgelöst (Betreiberangabe 04.12.2026); eine unabhängige Zweitkopie ist im Repository nicht belegt.**
- [x] E003: Minimalimport nach [Sicherheitsvertrag und Schritten E003.1–E003.3](docs/minimal-import.md) implementiert und synthetisch geprüft; echte Übernahme und Ressourcenfreigabe separat offen
- [x] E003.1: versionierte, geschützte Importvorschau mit Feld-, Referenz-, Status- und Zukunftsprüfung; keine Schreiboperationen
- [x] E003.2: atomare Übernahme mit Alt-ID-Mapping, Delta-Versionsschutz, expliziten Dublettenentscheidungen und transaktionalem Dry-run; ungeprüfte Zusagen separat
- [x] E003.3: sichtbare Herkunft, Ressourcen-Prüfliste, Mengen-/Versionsabgleich und privater Bericht; synthetischer Gesamtprobelauf; Buchungssperre bei ungeprüften Altzusagen
- [x] H001 (Testbetrieb vorgezogen): Docker-Hub-Images nach grüner CI, getrennte Runtime-/Admin-Tags je Commit für den geprüften amd64-Host; keine Produktivfreigabe. Abnahme: Registry-Konfiguration, Branch-/PR-Schranken und gepinnte Actions geprüft; bestehende Docker-Builds und Qualitätssuite grün. [Einrichtung](docs/homelab.md)
- [x] H002 (Testbetrieb vorgezogen): isolierte Podman-Quadlets für Datenbank, Worker, API und Admin; Loopback-Zugriff, Startfolge und externe Secrets. Abnahme: Schutzregeln getestet und Quadlet-Generator des Zielhosts akzeptiert alle Einheiten. Installation und Browserabnahme bleiben bis zur Login-Entscheidung offen.
- [x] H003: fester Docker-Hub-Name `auftragskompass` aus den vorhandenen USER-/TOKEN-Secrets; Repository vor Veröffentlichung wie ausdrücklich gewählt öffentlich anlegen, vorhandene Sichtbarkeit erhalten; API- und Workflowtests.
- [x] H004: vorhandenes Backup-/Restore-Werkzeug auf benannte Podman-Container erweitern; atomare Sicherung, Dateirechte, getrenntes leeres Restore-Ziel und Schreibsperre beibehalten. Abnahme: Adapter-/Negativtests, bisheriger Compose-Probelauf und isolierter Podman-Probelauf mit veröffentlichten Images; keine Freigabe realer Daten oder der App-Anmeldung.

- [x] H005: eigener Login per E-Mail oder Benutzername und Passwort gemäß Nutzerentscheidung; einmaliger externer Inhaber-Bootstrap, scrypt, persistente Fehlversuchssperre, sichere bestehende Sitzungen und Loginformular. Abnahme: Mandantentrennung, Neustart/Sperre, CSRF, Fehlerfälle und vollständiger Chromium-Geschäftsablauf; bestehendes Google-OIDC unverändert nutzbar. Der eigene Passwortwechsel folgt in H008 und die Betreiber-Wiederherstellung in H009; zusätzliche Passwortkonten folgen bei Bedarf.

- [x] H004.1: CI-Wartebedingung im Import-Oberflächentest korrigiert; erst nach vollständig geladener Ressourcenprüfung bestätigen. Abnahme: betroffener Test und komplette Komponenten-Suite grün.

- [x] H006: Podman-Testinstallation mit eigenem Inhaberkonto, externer einmaliger Passwortdatei und gepinnten veröffentlichten Images. Node-Healthchecks als Exec-Array statt fehleranfälliger Shell-Quotes; optionaler LAN-Port nur für Caddy durch eigene Firewall vor DNAT; bestehende Dienste unverändert. Abnahme: nativer Quadlet-/Firewall-Check, erlaubte/verbotene Zugriffe, Login/Logout, Neustart ohne Bootstrap-Secret und Sicherung; anschließend Caddy und Homer auf Testbetrieb umstellen.

- [x] H007: lesbare responsive Grundgestaltung der vorhandenen Testoberfläche ohne neue UI-Abhängigkeit. Abnahme: bedienbare Eingabegrößen, sichtbarer Tastaturfokus und kein Seitenüberlauf bei 390 px; vorhandene Anmelde- und Geschäftsabläufe bleiben grün.

- [x] H008: eigener Passwortwechsel mit Prüfung des aktuellen Passworts, gemeinsamer persistenter Fehlversuchssperre und atomarem Widerruf aller Sitzungen; nur für lokale Konten, CSRF und Audit unverändert verpflichtend. Abnahme: schwache/falsche Passwörter, gesperrte/fremde Konten, paralleler Widerruf, Audit-Rollback und erneute Anmeldung mit dem neuen Passwort in Chromium.

- [x] H009: kontrollierte Passwortwiederherstellung ausschließlich über den bestehenden SSH-/Podman-Betreiberzugriff; externe geschützte Passwortdatei per stdin, bestehendes aktives Konto, keine Reaktivierung und kein HTTP-Endpunkt. Abnahme: Dateirechte/Git-Grenze, neutrale Ausgaben, Mandantentrennung, Sitzungswiderruf, Audit-Rollback und isolierter nativer CLI-Probelauf ohne Änderung des echten Inhaberkontos.

- [x] C026.1: CI-Screenshot nach dem zweiten Ressourcen-/Terminwechsel erst nach der neu geladenen Eventliste und fertigen Zuweisung aufnehmen; keine pauschale Wartezeit oder Retry. Abnahme: kompletter Chromium-Geschäftsablauf mit einem Worker wiederholt grün.

- [x] E005.1: vorhandene externe Sicherungsdateien mit dem bereits verfügbaren OpenSSL authentifiziert verschlüsseln und vor Veröffentlichung vollständig entschlüsseln/prüfen; Schlüssel bleiben außerhalb von Git. Abnahme: echter CMS-Rundlauf, Manipulation/falscher Schlüssel, Dateirechte, Git-Grenze, atomare Veröffentlichung und Überschreibschutz. Kein unabhängiges Ziel, Zeitplan oder Produktivfreigabe wird damit als erledigt gewertet.

- [x] E005.2: Podman-Dump und vorhandene CMS-Verschlüsselung als serialisierten Sicherungslauf verbinden; private Prüfsummen/Status, Platz- und Rechteprüfung sowie systemd-Service/Timer vorbereiten. Abnahme: Fehler/Parallelität erhalten die letzte erfolgreiche Sicherung, keine Klartextreste nach behandeltem Fehler, nativer Dump→Entschlüsselung→Restore-Probelauf und gültige Units. Aktivierung, unabhängige Kopie und Aufbewahrungsentscheidung separat offen.

- [x] H010: PostgreSQL-Bereitschaft in Compose, Quadlet und nativem Probelauf über TCP statt temporären Initialisierungs-Socket prüfen. Abnahme: Konfigurationsvertrag zunächst rot, frischer Compose-Start mit Backup/Restore und native Abnahme; keine Änderungen an Daten oder anderen Anwendungen.

- [x] E002.1: vorhandenen privaten Bookitup-Bestand unverändert in ein verschlüsseltes Transportarchiv übernehmen; eigenen Wiederherstellungsschlüssel nur beim Betreiber verwahren. Abnahme: jede enthaltene Datei gegen SHA-256 prüfen, entschlüsselte Archivkopie vollständig lesen, Originale unverändert bestätigen; unabhängiges Ziel und fachliche Abnahme bleiben offen.

- [x] H011: getrennte Arbeitsbereiche mit Desktop-Seitenleiste, mobilem zugänglichem Menü und unterteilten Einstellungen; bestehende Eingaben, Suchzustand und direkte Event-/Importlinks erhalten. Abnahme: Bereichswechsel, Browserhistorie, Tastatur-/Fokusbedienung und Chromium-Geschäftsablauf bei 390 px ohne Seitenüberlauf; eigenständige Gestaltung anhand der Nutzerreferenzen.

- [x] H012: Hell-/Dunkelmodus mit sichtbarem Umschalter, Systemeinstellung beim ersten Aufruf und lokaler Speicherung gemäß Nutzerwunsch. Abnahme: Neuladen, Systemwechsel, andere Tabs und gesperrter Browserspeicher; vollständige Farbpalette einschließlich Formularen, Tabellen, Meldungen und mobiler Navigation in Chromium prüfen.

- [x] H013: Eventliste nach Monaten gliedern; Filter und Eventformular nur bei Bedarf öffnen, Bearbeiten/Duplizieren automatisch zum Formular führen und Eingaben beim Einklappen erhalten. Abnahme: Monat/Ohne-Datum-Gruppen, aktive Filter, Entwürfe, Speichern/Abbrechen und direkte Eventlinks im mobilen Chromium-Geschäftsablauf.

- [x] H014: Eventakte als eigener Arbeitskontext mit Bereichen Übersicht, Ressourcen, Notizen und Logbuch; mobile untere Bereichsnavigation, erhaltene Bereichsauswahl nach Aktualisierung und Rückkehr zur Liste. Abnahme: Bereiche verbergen fremde Inhalte, Reservierungsablauf bleibt grün, Neuladen/direkte Links/Browser-Zurück sowie mobile Tastatur-/Fokusbedienung.

- [x] H014.1: fehlende Komponententests für Öffnen, Schließen und Bearbeiten der Eventakte einschließlich Fokusrückgabe ergänzen. Abnahme: Changed-Code-Coverage für den gesamten H014-Diff ab 0773613 erfüllt; keine Laufzeitänderung und kein Deployment eines ungeprüften Standes.

- [x] H015.1: Dokumentation der Anmeldestatus-Platzierung nach finalem Designreview präzisieren; reine Dokumentation, JSON- und Formatprüfung.

- [x] H015: mobile Menüleiste verdichten, Konto/Abmeldung ins Menü verschieben und kontrastreiche Kalenderlinks in beiden Farbmodi sichern. Abnahme: Abmeldung erreichbar, Menüfokus unverändert, mobile Überlagerung/Überlauf ausgeschlossen und gemessener Kalenderlink-Kontrast mindestens 4,5:1.

- [x] E005.3: geschützter vollständiger Event-CSV-Export als offenes Betriebsformat gemäß NF-10; UTF-8, UTC-Zeitpunkte/Zeitzone, Referenzen und Notizen, Formelschutz und no-store. Abnahme: anonymer/fremder Zugriff abgewiesen, alle eigenen Events einschließlich undatierter und annullierter Datensätze enthalten; kein Ersatz für Reservierungsbackup.

- [x] E005.4: geschützter Produkt-CSV-Export mit unveränderten ganzzahligen Cent-/Steuerwerten, Netto-/Bruttobasis und allen Archivzuständen; Formelschutz, no-store und Mandantentrennung. Abnahme: Grenzwerte bleiben exakt, fremde/anonyme Sitzungen scheitern, Archivbestand und Sonderzeichen bleiben enthalten.

- [x] E005.5: Exportbereich unter Einstellungen mit Downloads für Kontakte, alle Events und den Produktkatalog; mobile und helle/dunkle Darstellung, klare Exportgrenzen und private Ablage. Abnahme: geschützter Download im vollständigen Chromium-Ablauf, direkte Navigation/aktive Auswahl und kein mobiler Überlauf.

- [x] E005.6: indirektes source-map-js auf den behobenen Patchstand für CVE-2026-93749 aktualisieren, ohne weitere Versionssprünge. Abnahme: Regression für übergroße Source-Map-Offsets zunächst rot, gültige Maps unverändert, Laufzeit-Audit ohne Befunde und vollständige Suite grün.

- [x] E005.7: CI vor Image-Veröffentlichung auf hohe/kritische Laufzeit-Abhängigkeitsbefunde prüfen; Fehler der Audit-Abfrage stoppen ebenfalls. Abnahme: Workflowvertrag zunächst rot, Prüfung nach eingefrorener Installation und vor Qualitätssuite, keine Fehlertoleranz und Images weiter an quality gebunden.

- [x] E005.8: rein lesende Betreiberprüfung für verschlüsselte Sicherungsbelege, Alter, letzten Versuch, Dateirechte und Chiffretext-Prüfsumme. Abnahme: aktuelle konsistente Sicherung gesund; fehlende/veraltete/manipulierte, fremde, unvollständige und parallel geschriebene Bestände scheitern ohne sensible Ausgabe; keine Timeraktivierung oder externe Übertragung.

- [x] E005.9: beide veröffentlichten Images mit OCI-Quellrepository und vollständiger Commit-Revision kennzeichnen. Abnahme: Workflowvertrag zunächst rot, beide Buildziele tragen exakt github.sha; Tags, Digest-Pins und Veröffentlichungsschranken bleiben erhalten. Tatsächlicher Revisionsabgleich beim nächsten Testdeployment.

- [x] E005.10: Event-CSV um lesbare Namen für Arten/Pakete, Ort und Kontakte ergänzen, IDs und bisherige Spalten erhalten. Abnahme: archivierte Referenzen lesbar, Null-/Leerbestand und fremde Mandanten sicher, Name/ID-Paare aus einem konsistenten Snapshot ohne Abfrage je Event; CSV bleibt formelgeschützt.

- [x] E005.11: native Podman-Sicherungsprobe um den neuen lesenden Zustandsprüfer ergänzen (reiner Testslice). Abnahme: echter fiktiver Dump → Verschlüsselung → Prüfer → Entschlüsselung → frischer Restore; absichtlich beschädigtes Chiffrat und fehlgeschlagener Folgelauf werden erkannt, Testressourcen verschwinden und bestehende Dienste bleiben unverändert.

- [x] E005.12: synthetischer Mengenprobelauf des vorhandenen Datenkerns mit 500 Kontakten und 500 verknüpften Events als begrenzte C081-Vorziehung (Testslice). Abnahme: vollständige Listen und Namenszuordnung, kombinierte Suche, Mandantentrennung sowie jeweils fünf Repository-Durchläufe unter zwei Sekunden; keine allgemeine Last-/Produktivfreigabe.

- [x] H016: offenes mobiles Menü beim Wechsel auf Desktopbreite schließen und Fokus auf sichtbare aktuelle Navigation beziehungsweise Suche zurückgeben. Abnahme: geschlossene/offene Zustände, Suchroute, Listener-Abmeldung, erneutes mobiles Öffnen und Chromium-Breitenwechsel ohne verdeckten Fokus.

- [x] E005.13: schreibfreien Vorabstand für manuelle Podman-Updates sichern; aktive App-Dienste vor Dump stoppen, Datenbank weiterlaufen lassen und bei Fehler vor Image-/Schemaänderungen alte Dienste wieder starten. Abnahme: Reihenfolge, geschlossene Ausgabe, Fehler beim Stoppen/Dump/Wiederanlauf und private Dateigrenze; keine automatische Datenbankrücksetzung.

- [x] E005.14: Authentifizierung und CSRF auf die vom Router aufgelöste Route binden, damit URL-kodierte Präfixe keinen Zugriffsschutz umgehen. Abnahme: kodierte API-/Auth-Pfade ohne, mit fremder/ungültiger und gültiger Sitzung; Schreibzugriffe ohne CSRF abgewiesen, deaktivierte Anmeldung bleibt geschlossen.

- [x] E005.15: Browser-Sicherheitsheader der Admin-Auslieferung ergänzen: lokale Ressourcenrichtlinie ohne Inline-Skripte, keine Einbettung, kein Referrer. Abnahme: Nginx-Vertrag, echte Compose-Antworten und vollständige HTTPS-/Chromium-Abläufe ohne Richtlinienverstöße; eingeschleustes fiktives Inline-Skript wird blockiert.

- [x] E005.16: aktive Admin-Abläufe mit axe in Chromium auf WCAG-A/AA prüfen und bestätigte Befunde im bestehenden Design beheben; fokussierte C082-Vorziehung. Abnahme: Anmeldung, Arbeitsbereiche, Eventakte und mobiles Menü in beiden Darstellungen ohne automatische Verstöße; manuelle Tastatur-/Fokusprüfung und dokumentierte Grenzen, keine pauschale WCAG-Zertifizierung.

- [x] E005.17: vorhandene Mengenprobe um echte HTTPS-/Chromium-Listen mit je 500 fiktiven Kontakten und Events bei 390/1280 Pixel ergänzen (Testslice). Abnahme: vollständige sichtbare Listen, nutzbare erste Aktion, kein Seitenüberlauf und Laden bis zum nächsten Paint jeweils unter zwei Sekunden; kein allgemeiner Hardware-/Produktivnachweis.

- [x] E005.18: veraltete Fastify-Requestlog-Option durch den dokumentierten LogController ersetzen, vorhandene Datensparsamkeit erhalten. Abnahme: frischer Node-Prozess startet ohne FSTDEP023; erfolgreiche, fehlgeschlagene und unbekannte Requests protokollieren weiterhin keine URLs, Header, Inhalte oder internen Fehlermeldungen.

- [x] E005.19: synthetische Chromium-Belege in der CI sieben Tage als eigenes Artefakt erhalten, auch bei Testfehlern. Abnahme: gepinnte Upload-Action, enges Testausgabeverzeichnis, keine erweiterten Berechtigungen oder Veröffentlichung trotz roter Gates; Artefakt am grünen Lauf prüfen.

- [x] E005.20: vorhandene Bewegungsregeln im echten Chromium prüfen (Testslice). Abnahme: Zeigeraufruf mit normaler Bewegung, bewegungsfreier Tastaturaufruf sowie reduzierte Bewegung bei Menü und gedrückter Schaltfläche; Escape/Fokusrückgabe bleiben erhalten. Keine Gestaltungsänderung.

- [x] E005.21: nativen isolierten Podman-Probelauf um Worker-/Datenbankausfall und Wiederanlauf ergänzen; begrenztes Störungshandbuch für den internen MVP (C083-Teil). Abnahme: Bereitschaft fällt geschlossen aus, Liveness bleibt erreichbar, Verbindungspools und Ablaufworker erholen sich ohne Datenverlust; fremde Testinstallation unverändert und eigene Testressourcen entfernt.

- [x] H017: bestehende Desktop-Navigation bei geringer Fensterhöhe mit einem Chromium-Regressionstest absichern (reiner Testslice). Abnahme: Konto/Abmeldung und Rückkehr zu oberen Links bei 1280×420 Pixel in beiden Darstellungen mit echtem Chromium; normales Desktop-/Mobilmenü, Fokus und bestehende Abläufe bleiben unverändert.

- [x] E005.22: nativen und CI-Compose-Restore um fiktive fachliche Daten und Zugriffsschutz erweitern (Testslice). Abnahme: wiederhergestelltes Passwortkonto/Sitzung, Kontakt-/Eventbezug, exakte Produktwerte und gebuchte Ressource erhalten; SQL-Überlappungsschutz, Audit-Unveränderbarkeit, Mandantentrennung und Migrationsprüfsummen bleiben wirksam; leeres Ziel kann nicht als bestandener Restore gelten.

- [x] E003.4: aus vorhandenen privaten Sicherungen einen offline geprüften Importentwurf und eine konkrete Klärungsliste vorbereiten. Abnahme: Quellprüfsummen, eindeutige Kontaktvorschläge, unveränderte Datums-/Statusangaben und deterministische Quellanker; fehlende Werte bleiben als Lücken sichtbar. Reale Dateien bleiben außerhalb Git; keine Übernahme oder Ressourcenfreigabe.

- [x] E003.5: Importvorschau bei ungültigen Feldern um sichere Feldhinweise ergänzen. Abnahme: richtige Felder auch bei mehreren Zeilen und fehlenden Angaben, keine Eingangswerte oder unbekannten Eigenschaftsnamen im Bericht, optionale kompatible API-Angabe und verständliche Anzeige in der vorhandenen Oberfläche.

- [x] E003.6: private Korrekturliste aus dem geprüften Offline-Entwurf und seinen Feldfehlern vorbereiten. Abnahme: eindeutige Quellanker und Zeilen, unveränderte Ausgangswerte, leere Korrektur-/Entscheidungsfelder, Formelschutz und reproduzierbare Ausgabe; kein Rückimport oder Ändern der Originale.

- [x] E004.1: Betreiberwahl LibreOffice als externen Übergangsweg für Angebote/Rechnungen festhalten. Abnahme: Werkzeugentscheidung von noch ungeprüftem Ablauf trennen, Originalbelege/Nummern erhalten und Website-Anfrageweg ausdrücklich offen lassen; keine Produktivfreigabe oder Kundenkommunikation.

- [x] E004.2: das aktuelle Websiteformular als versionierte Felddefinition und unverändernden Eingangsvertrag abbilden. Abnahme: alle acht beobachteten Felder, Pflichtangaben und sichtbaren Paketwerte; sichere Schema-/Datumsprüfung, keine alten Paketwerte als Ziel-ID verwenden, Formular-ID/Version als Grundlage für spätere mehrere/bearbeitbare Formulare. Kein öffentlicher Empfang oder Websiteaustausch.

- [x] E004.3: signierten Übergabevertrag für Anfragen als klar begrenzten C028-Teil implementieren. Abnahme: feste Version/Zwecke, Bindung an Mandant/Richtung/Schlüssel-ID, sichere Signaturprüfung, begrenzte Zeit/Grenzgrößen und überlappende Schlüsselrotation; neutrale Ablehnung ohne sensible Ausgabe. Persistenter Replay-/Operationsschutz folgt getrennt vor jedem Empfangsendpunkt; C028 bleibt insgesamt offen.

- [x] E004.4: persistente Nachrichtensperre und atomare, idempotente Gateway-Operationen ergänzen. Abnahme: Signatur vor DB-Wirkung, PostgreSQL-Eindeutigkeit/Parallelität, gleiche Operation nur einmal, abweichender Inhalt abgewiesen, vollständiger Rollback, Neustart und Mandantentrennung; eigene minimale Gateway-Migration ohne Geschäftstabellen. Keine echten Empfangsendpunkte oder automatisches Löschen von Belegen.

- [x] E004.5: mandantengebundenen verschlüsselten Anfrage-Zwischenspeicher implementieren. Abnahme: alle acht Felder und Datenschutzhinweis erhalten, authentifizierte Verschlüsselung/Schlüsselrotation, idempotenter Eingang auch parallel, begrenzte konfigurierte Kapazität/Laufzeit, private lesende Abholung und Quittierung ohne Klartextrest sowie gezielte Ablaufbereinigung; keine öffentliche Route, kein Versand oder realer Import.

- [x] E004.6: getrennte versionierte Anfrage-API im synthetischen Gateway implementieren. Abnahme: öffentliche Definition/Eingangsbestätigung, strenge Origin-/Größen-/Feld-/Spamprüfung, Rate-Limit, keine internen IDs oder sensiblen Fehler; ausschließlich signierte private Abholung/Quittierung mit Replay-Schutz und begrenzter Antwort. Keine öffentliche Installation, Website-Umschaltung oder reale Übernahme.

- [x] E004.7: lesende Formularvorschau unter Einstellungen ergänzen. Abnahme: dieselben acht versionierten Felder, Pflichtangaben/Paketoptionen/Datenschutzhinweis, lokale native Eingabeprüfung ohne Versand oder Speicherung, geschützter Definitionsabruf, Hell/Dunkel und mobile Bedienung in Chromium. Kein öffentlicher Empfang und keine Formularverwaltung.

- [x] E004.8: atomare lokale Übernahme einer geprüften Website-Anfrage als Kontakt und unverbindliches Event implementieren. Abnahme: Originalfelder/Datenschutzhinweis und Herkunft im Logbuch, idempotenter Neustart/Parallelität, konservative Kontaktzuordnung ohne Stammdaten-Überschreiben, explizites Land für neue Kontakte, vollständiger Rollback und Mandantentrennung; keine Netzwerkabholung, echte Übernahme oder Reservierung.

- [x] E004.9: vollständige Originalanfrage über einen geschützten lesenden Endpunkt und eine aufklappbare Eventaktenansicht zugänglich machen. Abnahme: alle acht Originalfelder einschließlich langer Kommentare/Datenschutzhinweis, klare Trennung von bearbeiteten Stammdaten, Abruf erst beim Öffnen, Lade-/Fehlerzustände, Mandantentrennung und mobiles Hell/Dunkel in Chromium; keine Schreiboperation oder echte Übernahme.

- [x] E004.10: vollständige Website-Eingänge vor fachlicher Zuordnung dauerhaft lokal zwischenlagern. Abnahme: geschützter mandantengebundener Dienst, strikte Originalprüfung, idempotenter Neustart/Parallelität, abweichender Inhalt abgewiesen, atomarer Rollback und Erhalt nach Gateway-Ablauf im echten Restore-Probelauf; keine Eventanlage, Netzwerkabholung oder Quittierung.

- [x] E004.11: signierte Gateway-Abholantworten atomar in den dauerhaften lokalen Eingang übernehmen. Abnahme: Bindung an den eigenen Pull-Aufruf, strikte Batch-/Originalprüfung, persistenter Replay-/Operationsschutz, Neustart und Parallelität, vollständiger Rollback bei einem fehlerhaften Eintrag und aktive Betreiberberechtigung auch bei Wiederholung; kein Netzwerkaufruf, keine Quittierung oder reale Aktivierung.

- [x] E004.12: einen dauerhaft gesicherten Eingang kontrolliert als unverbindliches Event weiterverarbeiten. Abnahme: ursprünglicher lokaler Prüfzeitpunkt statt abgelaufener Gateway-Frist, erneute aktive Betreiberprüfung, Land ausschließlich explizit für neue Kontakte, unklare Zuordnung bleibt ohne Teilanlage erhalten, idempotente Parallelität/Neustart und Mandantentrennung; keine automatische Verarbeitung oder Quittierung.

- [x] E004.13: offene Website-Eingänge im bestehenden Eventbereich geschützt prüfen und bewusst als Anfrage übernehmen. Abnahme: paginierte Mandantenliste, vollständige Originalangaben erst im aufgeklappten Prüfbereich, explizites Land ohne Vorbelegung, CSRF/Autorisierung, sichtbare und wiederholbare Zuordnungsfehler, kein Duplikat bei Retry sowie mobile Hell/Dunkel-/Tastaturprüfung in Chromium; keine öffentliche Anbindung oder echte Übernahme.

- [x] E004.14: ausgehende HTTPS-Abholung signierter Gateway-Batches implementieren. Abnahme: fester versionierter Pull-Pfad ohne Redirects/Cookies, aktive lokale Freigabe vor dem Abruf, feste Zeit-/Bytegrenzen einschließlich fehlerhafter Streams, erneute Signatur-/Zeitprüfung und atomare dauerhafte Ablage; keine Quittierung, Worker-Aktivierung oder echte Verbindung.

- [x] E004.15: dauerhafte Quittierungs-Outbox ausschließlich für lokal gesicherte Originale ergänzen. Abnahme: stabile Operations-ID und unveränderliche Batch-Zuordnung über Neustart/Parallelität, frische persistente Versuch-ID, signierter und gebundener Empfangsbeleg, atomarer Abschluss/Replay-Schutz und Mandantentrennung; kein HTTP-Versand oder automatischer Lauf.

- [x] E004.16: vorbereitete Quittierungsaufträge über begrenztes HTTPS versenden. Abnahme: Commit vor Versand, stabile Operation bei verlorener Gateway-Antwort und Neustart, frischer signierter Versuch, Bindung des Empfangsbelegs an den aktuellen Aufruf, sichere Transportgrenzen und kein lokaler Abschluss bei Fehler; kein automatischer Lauf oder echte Verbindung.

- [x] E004.17: browsergeeignete gemeinsame Formulardefinition und öffentlichen Sendeclient bereitstellen. Abnahme: unverändert acht Felder ohne Servermodule im Browser-Bundle, feste HTTPS-Route ohne Cookies/Redirects, begrenzte neutrale Antworten und unveränderliche Einsendung mit gleicher ID bei Wiederholung/Parallelität; keine Website-Umschaltung oder echte Einsendung.

- [x] E004.18: die acht bisherigen Anfragefelder als mobil bedienbares, isoliert einbettbares React-Formular umsetzen. Abnahme: Pflichtangaben/Datenschutz unverändert, native Prüfung, eindeutige Lade-/Fehler-/Erfolgszustände, gesperrter unveränderlicher Retry bei unklarem Eingang, externe isolierte CSS-Datei, Tastatur/Hell/Dunkel und echte Chromium-Gateway-Einsendung mit synthetischen Daten; keine echte Website-Umschaltung.

- [x] H018: Sitzungen gemäß Nutzerwunsch auf 90 Tage absolute Laufzeit verlängern; gemeinsame Dauer für Passwort-/Google-Login und Browser-Cookie. Abnahme: identische Cookie-/Datenbankfrist, Erhalt bei API-Neustart, kein stilles Verlängern bei Zugriff, Ablauf/Logout/Passwortwechsel/Kontosperre bleiben wirksam. Bestehende Sitzungen unverändert; neue Frist nach erneuter Anmeldung.

- [x] H019: Projekt- und Betreiberübergabe für einen Sessionwechsel dokumentieren, Skill-Vorgaben in AGENTS.md verankern und Einstieg in README/Plan verlinken. Abnahme: Funktionsstand, Entscheidungen, offene Grenzen, geprüfter Laufzeitstand und Fortsetzungsschritte nachvollziehbar; Dokumentations-/Linkprüfungen grün, private Betreiberangaben ausschließlich außerhalb Git. Reiner Dokumentationsslice ohne Deployment.

- [x] H020: gemäß Nutzerwunsch automatische koordinierte Podman-Testupdates alle fünf Minuten einrichten. Nur grüner aktueller Branch-Head samt beiden Images, vorwärts gerichtete Revision, geprüfte Image-Labels/Digests, pausierter Checkpoint und verifizierte CT-/Host-Sicherung vor Änderungen; gemeinsames Schloss mit manuellem Update, dauerhafte Fehlersperre ohne Schema-Rollback. Abnahme: Negativ-/Reihenfolgetests, native systemd-Prüfung, echter abgesicherter Update-/No-op-Probelauf und aktivierter Timer; andere Dienste und laufende Gateway-Entwicklung unverändert.
- [x] C028: öffentliche Gateway-Laufzeit und dauerhafter Pull/Quittung im Worker. Scope: `apps/gateway` als eigenständiger Fastify-Server, der `pullWebsiteInquiries`, `receiveWebsiteInquiryBatch`, `receiveWebsiteInquiryAcknowledgement` und `registerWebsiteInquiryRoutes` aus `@auftragskompass/core` über eine gesonderte HTTP-Route (kein gemeinsamer Listener mit `apps/api`) mit strikter Origin-/Größen-/Rate-Limit-Prüfung, Loopback-Bindung `127.0.0.1` und ohne anonyme Klartext-Antworten exponiert. `apps/worker/main.ts` wird um eine Pull-/Quittungs-Schleife mit `startWebsiteInquirySync` und `acknowledgeWebsiteInquiries` erweitert; Stop/Neustart über die vorhandenen Fastify-Lifecycle-Hooks. `compose.yaml` und `infrastructure/podman/` erhalten einen `gateway`-Service bzw. `ak-test-gateway.container` (gleiches `runtime`-Image, eigener Port, eigener Healthcheck). Im Testbetrieb bleiben diese gestoppt, bis die M2-Abnahme grün ist — die bestehenden Container `ak-test-api`, `ak-test-worker`, `ak-test-admin`, `ak-test-database` werden nicht verändert. Sperren: keine Exposure unter `auftragskompass.samuelgesang.de`, keine WordPress-Anbindung, keine Caddy-/Tunnel-Änderung, kein echter Empfang in Produktion; reale Domain erst nach gemeinsamer Abnahme und ausdrücklicher Freigabe. Umgesetzt und abgenommen: Prozesskonfiguration des Gateway (`loadInquiryConfig`) und Synchronisationskonfiguration des Workers (`loadInquirySyncConfig`) mit zehn Konfigurationstests; drei neue Integrationstests fahren die Schleife gegen eine echte Testdatenbank und synthetische signierte Pull-Antworten und prüfen Eingang, Quittung, Fehlerlauf und die Pflicht auf eine aktive Betreiberberechtigung; bestehende 443 Tests und vier Chromium-Abläufe unverändert grün; alle Gates (`format:check`, `lint`, `typecheck`, `unit`, `integration`, `component`, `e2e`, `build`) grün; Conventional Commit, explizites Staging, sofortiger Push. Risiko ohne Maßnahme: Bibliotheks- und Contract-Tests belegen die Datenverträge, aber keine betriebene Verbindung — solange die App öffentlich erreichbar ist, ohne dass ein Gateway läuft, wirkt der Anschluss fertig, obwohl kein Pull und keine Quittung stattfinden. Umgesetzt in `2543107` (Gateway-Laufzeit) und `7107edb` (Worker-Takt); der dokumentierte Sync ist noch an keinem real gestarteten Gateway erprobt.
- [x] C028.1: Gateway-Kaltstart und M2-Aktivierung abgenommen. Umgesetzt: Caddy in LXC 120 leitet `/public/*` und `/sync/*` an den Gateway (`192.168.68.194:3002`), alles andere bleibt beim Admin; Gateway veröffentlicht den Port im LXC, bleibt gesund und meldet `ready`; Worker führt Pull und Quittung über HTTPS gegen `https://auftragskompass.samuelgesang.de` aus. Nachgewiesen mit einer synthetischen Einsendung: öffentlicher `POST` → **202**, Worker-Abholung → **ein Eintrag** in `website_inquiry_deliveries`, Quittung → `acknowledged_at` gesetzt und Chiffretext vernichtet (`t|t`). Der öffentliche Endpunkt erwartet die Hülle `{submissionId, submission}` und antwortet mit 202, nicht mit der nackten Submission. Abnahme: drei Statusabfragen im Betrieb, Worker dauerhaft healthy. Offen: Formular auf der Website einbinden; Caddy- und Worker-Sicherungen liegen auf dem Host.
- [x] C038.1: lokaler Storage-Adapter als gezogene Vorstufe aus C038. Umgesetzt: `localStorageAdapter` mit Wurzelverzeichnis und Größenlimit, Schlüsselprüfung gegen Pfadtrenner/Traversal/versteckte Namen, Schreiben über eine synchronisierte temporäre Datei und atomares Umbenennen, Rechte 0600 für Dateien und 0700 für das Verzeichnis, typisierte Fehler (`invalid_key`, `too_large`, `missing`, `failed`) ohne Pfadleck, idempotentes Entfernen. Abnahme: sechs Unit-Tests (Round-trip samt Rechteprüfung, fehlendes Objekt, Größenlimit ohne Rückstand, Traversal vor jedem Dateizugriff, idempotentes Löschen, Schlüsselformat). Offen: Einbindung in PDF-Ablage und Logo; S3-Unterstützung bleibt Sache der späteren Umsetzung.
- [x] C047: Dokumentvorlagen als Datengrundlage für Angebot, Auftragsbestätigung, Anzahlungsrechnung, Rechnung und Korrektur (DV-01/DV-02/DV-03). Umgesetzt: Migration `0026`, mandantengebundene Vorlagen mit Art, Bezeichnung, Betreff, Einleitungs-/Schlusstext, konfigurierbarer Angebotsgültigkeit und Archivzustand; Positionen als eigene Tabelle mit Produktbezug, Menge, Einheit, exakten Centpreisen, Steuersatz und Rabatt, in Reihenfolge und atomar mit der Vorlage ersetzt; Versionszähler mit Konfliktschutz; Auditaktionen `document_template.created/updated`; Platzhaltervertrag nach ET-02 mit Zurückweisung unbekannter Platzhalter beim Speichern und fehlender Werte beim Rendern. Abnahme: neun Rendering-Tests, drei Integrationstests (Reihenfolge/Version/Archiv, Mandantentrennung inklusive Fremdschlüssel, API mit 401/400/409), Migrationszählung nachgezogen; alle Gates grün. Offen bleibt die Bedienoberfläche (C047.1).
- [x] C047.1: Vorlagenverwaltung in der bestehenden Einstellungsoberfläche. Umgesetzt: Eintrag „Dokumentvorlagen" unter Einstellungen, Liste nach Dokumentart mit Positionszahl und Archivkennzeichnung, Formular für Art/Bezeichnung/Betreff/Einleitung/Schluss/Gültigkeit/Zustand, mehrere Positionen mit Produktauswahl (übernimmt Einheit, Preis und Steuer), freie Positionen, Entfernen/Hinzufügen, Platzhalterhilfe mit den acht ET-02-Namen, Bearbeiten/Duplizieren/Archivieren ohne Positionsverlust. Abnahme: drei Komponententests (Laden und Speichern mit exakten Centwerten und Version, Meldung bei unbekanntem Platzhalter, Produktübernahme), 141 Komponententests und vier Chromium-Abläufe grün.
- [x] C050: getrennte Nummernkreise mit Jahr/Monat/Tag/Sequenz und unverbindlicher Vorschau (NK-01 bis NK-04). Umgesetzt: Migration `0027`, ein Nummernkreis je Dokumentart mit Muster, konfigurierbarer Mindestlänge (führende Nullen), nächstem Wert und Versionsschutz; Musterprüfung mit genau einem `{SEQ}` und ausschließlich `{YYYY}`/`{YY}`/`{MM}`/`{DD}`; Datumsanteile werden in der Mandantenzeitzone gebildet; `preview` liest nur und verbraucht nie eine Nummer; `allocateDocumentNumber` erhöht in genau einer Anweisung und ist damit auch parallel eindeutig; Auditaktion `document_number.updated` bei jeder Übernahme der nächsten Nummer. Abnahme: sieben Formattests inklusive Jahreswechsel an der Zeitzonengrenze, fünf Integrationstests (Vorschau verbraucht nicht, zwanzig parallele Zuweisungen ohne Dublette, Rollback gibt die Nummer zurück, Versionskonflikt und Mandantentrennung, API mit 401/400/404); Migrationzählung nachgezogen.
- [x] C050.1: Nummernkreise in der Oberfläche verwalten. Umgesetzt: Eintrag „Nummernkreise" unter Einstellungen, je Dokumentart ein Bereich mit Muster, Mindestlänge und nächster Nummer, getrennte Schaltflächen zum Speichern und für die unverbindliche Vorschau, Vorschau bleibt gesperrt solange kein Nummernkreis eingerichtet ist, Meldungen für ungültiges Muster, Versionskonflikt und fehlenden Nummernkreis. Abnahme: fünf Komponententests (Laden/Vorschau ohne Verbrauch/Speichern mit Version, Neuanlage je Art, Muster- und Konfliktmeldung, fehlende Vorschau, Ladefehler), 151 Komponententests und vier Chromium-Abläufe grün.
- [x] C048: Marken-Layout und deterministische Dokument-Erzeugung (DV-03/DV-04 teilweise, Grundlage für C049). Umgesetzt: Migration `0028`, ein Layout je Mandant mit Absenderblock, Primär-/Textfarbe (Hex, per CHECK erzwungen), Schriftfamilie, Seitenzahlen- und Positionsnummern-Schalter, Versionsschutz und Auditaktion `document_layout.updated`; exakte Geldrechnung in `document-totals.ts` (Bruttopreise, Rabatt auf brutto, Steuer aus brutto extrahiert, Steuergruppen je Satz, Überlauf- und Plausibilitätsprüfung, `assertTotalsConsistent`); deterministische HTML-Erzeugung mit vollständiger Maskierung aller eingesetzten Werte, Platzhalterauflösung aus dem Vorlagenvertrag und Formatierung ohne `Intl`-Währungsabhängigkeit. Abnahme: 16 Unit-Tests (Steuer-Extraktion centgenau, Rabatt, Menge, Steuersatz 0 und 100 % Rabatt, acht abgewiesene Eingaben, Überlauf, Steuergruppen, Betragsformat mit Tausenderpunkten, Datum über die Jahresgrenze, Maskierung, Positions-/Seitennummern-Schalter, zwei Steuersätze) und drei Integrationstests (Anlage/Versionierung/Konflikt/Rendering, Mandantentrennung, API mit 401/400/409); Migrationzählung nachgezogen. Bewusst noch offen: Logo (braucht den Storage-Adapter) und die PDF-Erzeugung selbst.
- [x] C048.1: Logo im Dokumentlayout über den lokalen Storage-Adapter. Umgesetzt: Migration `0031` ergänzt `logo_key` und `logo_media_type` mit Paar-CHECK und Schlüsselformat; `assertLogo` prüft PNG-/JPEG-Signatur gegen den deklarierten Typ und die 512-KB-Grenze; `saveLogo` schreibt über den vorhandenen Storage-Adapter, setzt Schlüssel und Medientyp im Layout, erhöht die Version und protokolliert `document_layout.updated`; ein ersetztes Logo wird erst nach dem erfolgreichen Update entfernt. `PUT /api/v1/document-layout/logo` nimmt einen rohen Bildkörper über einen eigenen Parser mit Größenlimit an; Auth und CSRF gelten wie bei den übrigen Schreibzugriffen. Beim Finalisieren liest der Dokumentdienst die Bytes und bettet sie als `data:`-URI in das HTML ein, ein fehlendes Artefakt bricht mit `missing_reference` ab. Abnahme: drei neue Logo-Integrationstests im Layoutmodul (Ablage/Version/Referenz, Ersetzen ohne Rückstand und fremder Mandant, abgewiesene Bytes und Größe, API mit 401/403/400/404/413/415), ein Unit-Test für die Logo-Einbettung, ein Integrationstest für die Einbettung in das finale HTML samt fehlendem Artefakt; Migrationszählung 31. Keine Öffnung der bestehenden Speicherregeln.
- [x] C049: unveränderliche PDF-Erzeugung als Kern. Umgesetzt: `renderDocumentPdf` prüft die Eingabe vor dem Renderer, ruft einen injizierten Renderer auf und liefert Bytes, Länge und einen sha256 über exakt diese Bytes; `contentHash` ist separat prüfbar; `chromiumPdfRenderer` kapselt Chromium (puppeteer-core, A4, 20 s Zeitgrenze, `--no-sandbox`/`--disable-dev-shm-usage` im Container) und wird nur auf bereits erzeugtem HTML eingesetzt. Das Runtime-Image erhält `chromium` und `fonts-dejavu-core`. Abnahme: fünf Unit-Tests (stabiler Hash, wechselnder Inhalt, Byte-Gleichheit, leerer Eingang ohne Rendereraufruf, typisierter Rendererfehler, leere und nicht-Buffer-Ausgabe). Offen: dauerhafte Ablage der Artefakte und die Einbindung in Angebot/Rechnung.
- [x] C049.1: PDF-Download für finalisierte Dokumente. Umgesetzt: `GET /api/v1/documents/:id/pdf` liest den PDF-Hash aus der Dokumentzeile und die Bytes über `readDocumentPdf`; die Antwort ist `application/pdf` mit `inline`-Dateinamen aus der Dokumentnummer, auf unkritische Zeichen reduziert. Entwürfe, fremde Dokumente und fehlende Artefakte liefern `404`, ein Ablagefehler `500`. Abnahme: Integrationsprüfungen am Repository und an der API (Download mit `%PDF-`-Kopf und Content-Type, Entwurf, fremder Mandant, nachträglich entfernte Datei, defekter Adapter, fehlende Anmeldung); alle Gates grün.
- [x] C051.1: Domänenkern für Dokument-Snapshots als Vorstufe zu C051. Umgesetzt: `assertTransition` lässt nur Entwurf → final oder zurückgezogen zu und friert danach jeden weiteren Wechsel ein; `buildDocumentSnapshot` verlangt Empfänger, Dokumentnummer und mindestens eine Position, löst die Vorlagenplatzhalter auf, berechnet Netto/Steuer/Brutto in Cent und liefert HTML, sha256 über genau diese Bytes, Byte-Länge und Summen; Vorlagen-, Layout- und Rechenfehler werden zu einem typisierten Snapshot-Fehler statt zu einem rohen Fehler. Abnahme: fünf Unit-Tests (erlaubte und verbotene Zustandswechsel, Determinismus samt exakter Summen, Hash-Änderung bei einem geänderten Zeichen, fehlende Referenzen, Platzhalterfehler). Offen: Persistenz, Nummernvergabe beim Finalisieren und PDF-Ablage.
- [x] C051: Angebote persistieren und finalisieren. Umgesetzt: Migration `0030` mit `documents` (Art, Vorlage, Event, Kontakt, Nummer nullable und je Mandant eindeutig, Zustand `draft|final|withdrawn`, `issued_at`, `finalized_at`, Snapshot- und PDF-Hash, Netto/Steuer/Brutto in Cent, Version) und `document_lines` als Positions-Snapshot mit Reihenfolge und Produktbezug; Datenbank-Invarianten verlangen eine vollständige finale Zeile und halten Entwürfe frei von Nummer und Hashes; Auditaktionen `document.created`/`document.finalized` samt gepflegter CHECK-Constraint. `createDraft` übernimmt ohne eigene Positionen die Vorlagenpositionen und speichert die Summen schon im Entwurf; `finalize` zieht die Nummer, baut den Snapshot, rendert die PDF über Chromium, legt sie inhaltsadressiert ab und setzt die Zeile in **einer** Transaktion auf final. Ein zweites Finalisieren liefert `invalid_state` ohne weiteren Nummernverbrauch; ein Renderer- oder Ablagefehler rollt Nummer und Zustand zurück, ein unerwarteter Adapterfehler wird nicht verschluckt. Empfänger und Platzhalter stammen aus Kontakt, Event und Summen; ein fehlender Wert bricht ab, statt Lücken zu drucken. API: `POST /api/v1/documents`, `POST /api/v1/documents/:id/finalize`, `GET /api/v1/documents/:id` mit Anmeldung, CSRF, Administratorrecht und Mandantentrennung. Betrieb: `AK_DOCUMENT_STORAGE` (Standard `/data`) und `AK_CHROMIUM_PATH`, Volume `ak-test-documents`/`documents`, das Image legt `/data` für den Containerbenutzer an. Abnahme: 15 Integrationstests (Entwurf aus Vorlage mit exakten Summen, Finalisieren mit Nummer/Hash/Ablage, zweites Finalisieren, Rollback bei Renderer-, Ablage- und unerwartetem Adapterfehler, Mandantentrennung inklusive fremder Vorlage und fremdem Kontakt, fehlendes Layout/Kontakt/Nummernkreis, leere und ungültige Positionen, Eventart/Paket-Platzhalter, Platzhalter ohne Wert, Kontakt ohne Ansprechpartner, Wanduhr als Standardzeit, API mit 401/403/400/404/409/500), ein Unit-Test für alle Zustandsübergänge inklusive Selbstübergang, Migrationszählung 30; neue Datei bei 97,6 % Zeilen und 85,9 % Zweigen. Offen: Bedienoberfläche, Gültigkeitsdatum und Status `sent`/`expired`/`accepted`, Bearbeiten von Entwürfen, PDF-Download (C049.1) und Logo (C048.1).
- [x] C051.2: Dokumentübersicht als Grundlage der späteren Angebotsoberfläche. Umgesetzt: `GET /api/v1/documents` mit optionalen Filtern `eventId`, `kind` und `state`, mandantengebunden, neueste zuerst, ohne Positionen und Hashes; unbekannte Filterwerte weist das Schema mit `400` ab. Abnahme: ein Integrationstest für Liste, Filter und Mandantentrennung sowie API-Prüfungen auf `200`, `401` und `400`; alle Gates grün.
- [x] C051.3: Angebote in der Eventakte bedienbar. Umgesetzt: Abschnitt „Angebote“ in der Übersicht der Eventakte; lädt die Dokumente des Events und die aktiven Angebotsvorlagen, legt einen Entwurf aus der Vorlage mit dem Hauptkontakt an, finalisiert mit Rückmeldung der vergebenen Nummer und verlinkt die PDF. Fehlende Vorlage oder fehlender Hauptkontakt werden erklärt und deaktivieren das Formular; Lade-, Fehler-, Leer- und Beschäftigt-Zustände sind abgedeckt, eine strukturell unerwartete Zeile wird verworfen, statt die Akte zu brechen. Abnahme: acht Komponententests (Liste und Vorlagenfilter, Anlegen mit Event und Kontakt, Finalisieren mit Nummer und PDF-Verweis, Konfliktmeldung, abgewiesener Entwurf und fehlgeschlagene PDF, fehlende Vorlage/Kontakt, Ladefehler, zurückgezogenes Dokument ohne Aktionen), 159 Komponententests grün, Format, Lint, Typen und Build grün. Offen: Logo-Upload in der Oberfläche, Bearbeiten von Entwürfen und Gültigkeitsdatum.
- [x] H021: Korrekturen aus dem Betreiberfeedback vom 19.10.2026. Umgesetzt: (1) Kalender-Abos laufen nicht mehr ab — Migration `0029` macht `expires_at` nullable, entfernt Vorgabe und Räumung, List- und Token-Abfrage prüfen keine Frist mehr; Altbestände mit abgelaufenem Datum bleiben gültig, bis der Link gelöscht wird; die Oberfläche sagt „läuft nicht ab" statt eines Datums. (2) Termine werden als echte Ganztagstermine ausgegeben: `DTSTART;VALUE=DATE`, `DTEND;VALUE=DATE` (Folgetag, exklusiv) und `X-MICROSOFT-CDO-ALLDAYEVENT:TRUE` statt `DURATION:P1D`, damit Kalender sie in der Ganztagszeile führen. (3) Hamburger-Menü mittig im 44-px-Rahmen; „Menü schließen", „Abmelden" und „Dunkelmodus" sind reine Icon-Schaltflächen mit `aria-label` und unverändertem zugänglichem Namen. Abnahme: ICS-Tests auf das neue Format umgestellt (inklusive Abwesenheit von `DURATION`), Feed-Test auf „Altbestand bleibt gültig" umgestellt, 159 Unit-, 216 Integrations- und 151 Komponententests grün, Passwort-Chromium-Ablauf isoliert grün; die volle Chromium-Suite lief zuvor in einen Timeout unter Parallelast und wurde deshalb einzeln bestätigt.
- [x] H022 (UX-Vereinfachung, pausierte neue Funktionen): Terminzeiten ohne manuelle UTC-Versatzfelder in Anlegen, Bearbeiten und Duplizieren. Scope: (1) Die Felder „UTC-Versatz Beginn/Ende" entfallen; die Oberfläche fragt nur lokales Datum und lokale Uhrzeit ab und löst eindeutige Zeiten automatisch in der Event-/Mandantenzeitzone auf. (2) Nur doppelte Herbst-Uhrzeiten zeigen eine Auswahl „Sommerzeit/Normalzeit" mit dem jeweiligen Versatz; nicht existierende Frühjahrszeiten erklären einen Feldfehler am Beginn-/Endefeld und werden nicht gesendet. (3) Unveränderte Zeiten übernehmen den gespeicherten Zeitpunkt exakt, auch innerhalb der doppelten Stunde und mit Sekunden/Millisekunden; nach einer Änderung von Datum oder Uhrzeit wird nie ein früherer Versatz weiterverwendet. Keine Server-, API-, Datenbank- oder Migrationsänderung; die Versatzfelder der Disposition bleiben unverändert. Abnahme: Unit-Regressionstests für Sommer-/Winterauflösung, beide Auswahlmöglichkeiten der doppelten Stunde, nicht existierende Uhrzeit, unveränderte doppelte Stunde und Erhalt von Sekunden; Komponententests für Datumswechsel Sommer→Winter und Winter→Sommer, beide Auswahlmöglichkeiten, Feldfehler ohne Absenden und unveränderte doppelte Stunde; echter Datumswechsel über die Zeitumstellung im Chromium-Ablauf (16.10. nach 16.11. und zurück). Status: umgesetzt; 184 Unit-, 164 Komponenten-, 237 Integrationstests und vier Chromium-Abläufe grün, Format, Lint, Typen, Coverage und Build grün. Offen: die Versatzfelder der Ressourcen-/Sperrdisposition bleiben bewusst unverändert und folgen erst mit einem eigenen Slice. Korrektur nach unabhängiger Prüfung: neue und geänderte doppelte Uhrzeiten verlangen ausdrücklich „Bitte wählen“ und lösen ohne Wahl weder still auf noch senden sie; ein gespeicherter doppelter Zeitpunkt zeigt seinen Versatz vorausgewählt, behält ohne Änderung den exakten Zeitpunkt (inklusive Sekunden/Millisekunden) und lässt den bewussten Wechsel auf den anderen Versatz zu, der dann Vorrang hat. Ein unlesbarer gespeicherter Zeitstempel verwirft eine gültige Wanduhrzeit nicht mehr; Beginn und Ende werden getrennt geprüft, und der erste fehlerhafte Feldeingang erhält den Fokus. Abnahme: drei zusätzliche Unit-Tests (Vorrang der expliziten Wahl, Vorauswahl des gespeicherten Versatzes, toleranter Umgang mit beschädigtem Altzeitpunkt) und sechs zusätzliche Komponententests (Beginn und Ende doppelt ohne Wahl blockiert, Frühjahrslücke am Ende, Duplikat mit erhaltenem Zeitpunkt und Millisekunden, geänderte doppelte Uhrzeit erneut ohne Wahl, bewusster Versatzwechsel); 187 Unit-, 170 Komponenten- und 237 Integrationstests, der Chromium-Passwortablauf mit Datumswechsel über die Zeitumstellung sowie Coverage und Build grün.

- [x] H023 (UX-Zuverlässigkeit, pausierte neue Funktionen): Bestätigtes Speichern von anschließendem Ladefehler trennen. Scope: `EventPanel.tsx`, `EventDetails.tsx`, `ResourceAssignments.tsx` und `EventDocuments.tsx` melden nach einer 2xx-Antwort „gespeichert“ und schließen bzw. leeren den Anlegeeditor, auch wenn das folgende `GET` scheitert; ein Hinweis „gespeichert, aber nicht neu geladen“ mit Schaltfläche zum erneuten Laden ersetzt jede Aufforderung, erneut zu speichern oder anzulegen. Nur ein tatsächlich fehlgeschlagener Schreibzugriff behält die Eingabe. Eine synchrone Sperre verhindert doppelte Mutationen durch schnelle Doppelklicks, zusätzlich zu den vorhandenen Beschäftigt-Zuständen. `EventDetails` nummeriert Ladeanfragen und ignoriert verspätete Antworten älterer Anfragen. Keine API-, Datenbank- oder Migrationsänderung. Abnahme: je ein Komponententest für `POST`/`PUT` mit 2xx und anschließend fehlgeschlagenem `GET` samt genau einer Mutation und funktionierender Wiederholung des Ladens, ein Test für verspätete Eventakten-Antworten und ein Test, dass eine abgelehnte Statusänderung die Auswahl behält; 187 Unit-, 175 Komponenten- und 237 Integrationstests, der Chromium-Ablauf und Coverage grün.

- [x] H024 (UX-Vereinfachung, pausierte neue Funktionen): Termin-Editor auf den Normalfall reduzieren und Zeitplan feldbezogen prüfen. Scope: Der sichtbare Normalfall umfasst Eventname, Status, Hauptkontakt und Termin; Eventart, Paket, Veranstaltungsort, Anfragequelle, weitere Kontakte, Beschreibung und interne Notizen wandern in das aufklappbare „Weitere Angaben“, ohne Werte, HTML-Eingabe oder serverseitige Bereinigung zu verändern. Die Prüfung verlangt Beginn und Ende gemeinsam oder gar nicht, ein Ende nach dem Beginn und leitet bei vorhandenem Beginn das fachliche Eventdatum aus dem lokalen Starttag ab (auch über Mitternacht und an Zeitumstellungstagen); ohne Uhrzeiten bleiben Datum oder undatiertes Event möglich. Der Hauptkontakt ist in den weiteren Kontakten ausgeschlossen, ein Hauptkontaktwechsel entfernt ihn dort, und eine doppelte Zuordnung blockiert mit Erklärung. Fehler bleiben am betroffenen Feld sichtbar, der Entwurf bleibt erhalten; ein gebuchtes Event behält seinen Status. Keine API-, Datenbank- oder Migrationsänderung. Abnahme: Komponententests für Basis-Anlegen/-Bearbeiten/-Duplizieren, abgeleitetes Datum über Mitternacht und Zeitumstellung, erhaltene Werte der weiteren Angaben, Ausschluss des Hauptkontakts, teilweise oder umgekehrte Zeiten ohne Mutation und unveränderten Gebucht-Status; Chromium-Ablauf klappt „Weitere Angaben“ für Fortgeschrittenfelder auf; 187 Unit-, 181 Komponenten- und 237 Integrationstests, alle vier Chromium-Abläufe, Format, Lint, Typen, Build und Coverage (97,11 % Zeilen, 94,67 % Zweige) grün.

- [x] H025 (UX-Härtung aus der unabhängigen Prüfung von H023/H024, pausierte neue Funktionen): Scope: (1) Der aufklappbare Bereich „Weitere Angaben“ nutzt die volle Breite des Formulargitters; seine Felder stehen in einem responsiven Raster, das auf schmalen Geräten einspaltig wird. Geprüft wird die tatsächliche DOM-Geometrie bei 1280 px und 375 px, nicht ein Screenshot. (2) Ein aus dem Beginn abgeleitetes Eventdatum erscheint bei vorhandenem Beginn schreibgeschützt samt Hinweis und folgt weiterhin dem lokalen Starttag; nach dem Leeren des Beginns ist das Datum wieder eingebbar, Datum ohne Uhrzeiten und undatiertes Event bleiben unverändert möglich. (3) Weitere Kontakte werden beim Laden einer gespeicherten Fassung, beim Duplizieren und bei einem Hauptkontaktwechsel ohne den Hauptkontakt normalisiert; der bisherige, im geschlossenen Bereich unsichtbare Blockierzustand entfällt, sodass kein nicht auflösbarer Zustand das Speichern sperrt. Die Serverprüfung bleibt unverändert. (4) Ein erneutes Laden der Eventakte verwirft ungespeicherte Status- und Ressourceneingaben nur nach ausdrücklicher Bestätigung; ohne Bestätigung bleiben Entwurf und Hinweis stehen, mit Bestätigung werden die Formulare neu aufgebaut, und der nächste Schreibzugriff verwendet die frisch geladene Version statt einer veralteten. (5) Jeder erfolgreiche Listenabruf löscht einen alten Hinweis „gespeichert, aber nicht neu geladen“; eine bestätigte Ressourcenspeicherung bleibt als Meldung im stabilen Elternteil sichtbar, auch wenn die Ressourcenkomponente nach dem versionsbedingten Neuladen neu eingehängt wird und die Listenabfrage danach scheitert. Gespeichert und fehlgeschlagen bleiben getrennt. (6) Hinweistext und Schaltfläche sind getrennt (die Live-Region enthält nur den Text); die Abdeckung für ein Tagesende am selben Tag in der doppelten Stunde ist wiederhergestellt, und ein Duplikattest prüft die erhaltenen Werte der weiteren Angaben über einen echten Klick auf das Summary. Keine API-, Datenbank- oder Migrationsänderung. Abnahme: acht zuvor fehlschlagende Komponentenregressionen (Normalisierung statt Blockade, abgeleitetes Datum schreibgeschützt und wieder eingebbar inklusive datumslosem und undatiertem Event, erhaltene Werte beim Duplizieren, Löschen eines alten Hinweises nach erfolgreichem Listenabruf, bestätigte Ressourcenspeicherung bei fehlgeschlagener Listenabfrage, Bestätigungspflicht beim erneuten Laden für Status- und Ressourceneingaben mit anschließender Verwendung der frischen Version) sowie eine echte DOM-Geometrieprüfung mit Chromium in einem lokalen Scratch-Ablauf (Details 1238 px in einem 1280-px-Gitter, vier Spalten, 21 px Rand beidseitig; mobil 345,8 px, eine Spalte, kein horizontaler Überlauf); 187 Unit-, 187 Komponenten- und 237 Integrationstests, alle vier Chromium-Abläufe, Format, Lint, Typen, Build und Coverage (97,64 % Zeilen, 94,66 % Zweige) grün. Status: umgesetzt. Offen bleiben die UTC-Versatzfelder der Ressourcen- und Sperrdisposition und eine eigene Führung für gleichzeitige 409-Konflikte in der Akte; beides ist nicht Teil dieses Slices.

- [x] H026 (UX-Vereinfachung der Ressourcendisposition, pausierte neue Funktionen): Termin und Ressourcenzuweisung der Eventakte auf den Normalfall reduzieren und manuelle UTC-Versätze verbergen. Scope: (1) Ein Terminblock fragt nur lokales Datum und lokale Uhrzeit ab und löst den Versatz über die vorhandenen Helfer `EventTimeField`/`event-time.ts` in der Eventzeitzone auf; die Versatzfelder für Eventbeginn und Eventende entfallen. (2) Nur doppelte Herbst-Uhrzeiten verlangen eine Auswahl Sommerzeit/Normalzeit für Beginn und Ende getrennt; Frühjahrslücken erzeugen einen Feldfehler und fokussieren das betroffene Feld, ohne zu senden. Ein unveränderter gespeicherter Zeitpunkt bleibt exakt erhalten, auch in der doppelten Stunde und mit Sekunden/Millisekunden; nach einer bewussten Änderung wird nie ein früherer Versatz weiterverwendet. (3) Das Eventdatum wird bei vorhandenem Beginn aus dem lokalen Starttag abgeleitet, sichtbar schreibgeschützt und nach dem Leeren des Beginns wieder eingebbar; Datum ohne Uhrzeiten und undatiertes Event bleiben möglich. (4) Eigene Dispositionszeiträume je Einheit liegen im zugänglichen Bereich „Erweitert“; gespeicherte Werte sind bereits im zugeklappten Zustand sichtbar und werden unverändert übernommen, auch wenn der Bereich geschlossen bleibt. (5) Eine erforderliche Korrektur in diesem verborgenen Bereich öffnet ihn und fokussiert das erste fehlerhafte Feld. (6) Eine ausdrückliche Speicherung bleibt; bestätigtes Speichern und anschließender Ladefehler bleiben getrennt, ungespeicherte Eingaben werden vor einem erneuten Laden nur nach Bestätigung verworfen. Pflichtprüfungen zu Quelle, Prüfstatus, Fotobox und Belegungskonflikten sowie alle Server-APIs und Reservierungsconstraints bleiben unverändert; keine API-, Datenbank- oder Migrationsänderung, keine neue Funktion. Die Versatzfelder der zeitweisen Sperren blieben in H026 ausdrücklich unverändert offen und entfallen mit H040 (`ResourceBlocks.tsx`). Abnahme: Komponentenregressionen für Frühjahrslücke mit Feldfehler und Fokus ohne Mutation, doppelte Herbststunde für Beginn und Ende mit ausdrücklicher Wahl und getrennten Zeitpunkten, erhaltenen exakten Zeitpunkt in der doppelten Stunde samt Millisekunden, Datumswechsel Sommer→Winter und Winter→Sommer ohne alten Versatz, schreibgeschütztes abgeleitetes Datum samt wieder eingebbarem Datum, erhaltenen gespeicherten Zeitraum bei zugeklapptem „Erweitert“ sowie Öffnen und Fokussieren eines dort verborgenen fehlerhaften Feldes; bestehende Tests zu Speichern plus Ladefehler, Doppelklick-Sperre und schmutzigem Neuladen bleiben erhalten. Der Chromium-Ablauf prüft den Terminblock ohne Versatzfelder, das schreibgeschützte Datum und das Öffnen von „Erweitert“ über einen echten Summary-Klick. Ein Nachtrag nach der unabhängigen Prüfung behebt zwei Befunde ohne Architekturänderung: Ein korrigiertes Terminfeld löscht seinen Fehler und `aria-invalid` ohne erneutes Speichern; Partnerfehler (Beginn/Ende sowie je Einheit) verschwinden mit der Korrektur des jeweils anderen Felds, während eine weiterhin unmögliche lokale Uhrzeit ihren aktuellen Feldfehler behält. Termin-Editor und Eventakte vergeben über einen festen `idPrefix` getrennte Fehler-IDs, sodass `aria-describedby` jeweils den eigenen Text nennt. Die sechs Feldprüfungen der Akte (Beginn oder Ende fehlt, Ende nicht nach dem Beginn, Dispositionsbeginn oder -ende leer, Dispositionsende nicht nach dem Beginn) sind mit Fokus belegt. Abnahme: zwei neue Komponentenregressionen für den gelöschten Altfehler ohne zweites Speichern und für gleichzeitige Editor- und Aktenfehler mit eigenen IDs und eigenem Text. Status: umgesetzt; 187 Unit-, 197 Komponenten- und 237 Integrationstests sowie beide Chromium-Abläufe grün, Format, Lint, Typen, Build und Coverage (97,68 % Zeilen, 94,57 % Zweige; `ResourceAssignments.tsx` 100 % Zeilen und 93,8 % Zweige, `EventTimeField.tsx` 100 % Zeilen und 89,7 % Zweige). Offen blieben die UTC-Versatzfelder der zeitweisen Sperren (seit H040 entfernt) und eine eigene Führung für gleichzeitige 409-Konflikte in der Akte.

- [x] H027 (Testbetrieb, pausierte UI): Images der freigegebenen UX-Branch veröffentlichen, ohne `main` zu mergen oder fremde Branches zu überschreiben. Scope: Der `images`-Job in `quality.yml` prüft die Veröffentlichungsfreigabe über genau eine `fromJSON`-Allowlist der vollständigen Branch-Refs `refs/heads/main`, `refs/heads/codex/local-runtime-ci` und `refs/heads/codex/ux-event-simplification`; weiterhin nur bei `push`, niemals bei Pull Requests, unverändert nach `needs: quality`, mit denselben gepinnten Actions, Secrets, `linux/amd64`-Plattform und SHA-Tags. Keine neue Berechtigung, kein `latest`-Tag, kein Merge, kein Force-Push; `main` und `local-runtime-ci` behalten ihre bisherige Freigabe. Abnahme: Workspace-Test auf die exakte Allowlist-Menge, genau einen `github.ref`-Vergleich, ausgeschlossene Pull Requests und weiterhin vorhandene Sicherheitsmerkmale; Dokumentation der Freigabe, der zweiten Veröffentlichungsbranch und der Regel, dass jeder künftige Head erst nach grünem Lauf samt beiden Images automatisch folgt.

- [x] H028 (Testbetrieb, pausierte UI): Zielbranch des automatischen Testupdates sicher konfigurierbar machen. Scope: `scripts/auto_update.py` liest den optionalen Schlüssel `branch` aus der privaten Betreiberkonfiguration; ohne Schlüssel gilt unverändert `codex/local-runtime-ci`, ausdrücklich freigegeben sind nur `codex/local-runtime-ci` und `codex/ux-event-simplification`. Der Wert wird als exakter Token gegen ein hartes Allowlist-Set und ein enges Muster geprüft; fremde Branches, URLs, Pfadanteile, Leerraum und andere Typen werden vor jedem GitHub-Aufruf abgewiesen. Die konfigurierte Branch steuert Ref-Abfrage, `branch`-Filter der Workflow-Läufe und die `head_branch`-Prüfung des Laufs; unverändert bleiben Redirect-Abweisung, Größenlimit, Prüfung des aktuellen exakten SHA, Vorwärtszwang, Revision/Digest-Pins, Quadlet-Snapshot, Marker, gemeinsames Schloss, Checkpoint mit verifizierter Hostkopie, atomare Quadlets und Gesundheitsprüfung. Keine UI-, API-, Datenbank- oder Migrationsänderung. Abnahme: Standardkonfiguration ohne `branch` folgt weiterhin der bisherigen Branch; UX-Konfiguration verwendet dieselbe Branch in Ref, Lauf-Filter und Kopfprüfung; ein grüner Lauf einer anderen freigegebenen Branch oder mit abweichendem SHA ergibt `waiting-for-green-head` ohne Pull; unbekannte, fehlerhafte und fremde Branchwerte sowie zusätzliche Konfigurationsschlüssel werden ohne GitHub-Kontakt abgewiesen; Dokumentation von Allowlist, Umschaltprozedur und Vorwärtsbedingung.

- [x] H029 (P1, Bookitup-inspiriertes Anlegen): Leichtes, Bookitup-inspiriertes Event-Anlegen mit Datum zuerst. Scope: Ein modaler Dialog öffnet mit nativem Datumsfeld, Kundenauswahl und Eventart; Zeiten, Ort, Notizen, Paket, Quelle, Status und weitere Kontakte liegen zugeklappt unter „Weitere Angaben“ und behalten ihre Eingaben beim Auf- und Zuklappen. Der serverseitig erforderliche Name wird deterministisch aus Eventart und Hauptkontakt erzeugt und ist unter „Weitere Angaben“ manuell überschreibbar; ein zusätzliches Pflichtfeld nur für die API entsteht nicht. Datum ohne Zeiten speichert `startsAt`/`endsAt` als `null` mit korrektem `eventDate`, undatiert bleibt zulässig; es wird nie Mitternacht erfunden. Die vorhandenen Terminregeln (gemeinsam oder gar nicht, Ende nach Beginn, Sommerzeit-Auswahl, Frühjahrslücke) und die schreibgeschützte Datumsableitung aus dem Beginn bleiben. Fokus startet im Datumsfeld, Tab bleibt im Dialog, Escape und Schließen schreiben nichts und geben den Fokus zurück; genau eine primäre Speichern-Aktion, ein zugänglich benanntes Schließen. Doppelte POSTs sind synchron gesperrt; ein bestätigtes Speichern schließt den Dialog auch bei anschließend fehlgeschlagener Listenabfrage. Bestehendes Bearbeiten/Duplizieren, gebuchter Status, schmutziger Entwurf und Speichern-vs-Neuladen bleiben gleich stark. Keine Server-, API-, Datenbank- oder Migrationsänderung. Abnahme: zuerst fehlschlagende Komponenten- und Chromium-Regressionen für Datum-only, undatiert, generierten Namen samt Überschreibung, optionale Zeiten, Werterhalt der weiteren Angaben, Abbrechen/Escape/Fokus, echte Platzhalter-Eingabe ohne Löschen gespeicherter Werte, Doppelklick und Speichern-Erfolg bei Neuladefehler; Desktop-/Mobilgeometrie und Tastaturführung mit synthetischen Daten. Status: umgesetzt; 187 Unit-, 210 Komponenten- und 237 Integrationstests, vier Chromium-Abläufe, Format, Lint, Typen, Build und Coverage (97,37 % Zeilen, 93,75 % Zweige; `EventCreateDialog.tsx` 99,1 % Zeilen und 91,7 % Zweige) lokal grün. Review-Nachtrag: Anlegen/Duplizieren sind bei offenem Bearbeiten-Entwurf gesperrt, der Dialog nutzt eigene `event-create-*`-IDs, der Fokus kehrt nach Editor-Abbruch/-Speichern auf einen überlebenden Auslöser zurück, Schließen und Escape sind während eines laufenden POST wirkungslos, und der Hinweis nennt Datum, Kunde oder Eventart als ausreichend. Keine Server-, API-, Datenbank- oder Migrationsänderung.

- [x] H030 (P1, UX-Grundlage, umgesetzt): Automatische Aktualisierung statt manueller Aktualisieren-Schaltflächen. Die sichtbaren Schaltflächen „Events aktualisieren“, „Eventakte aktualisieren“ und „Kalender aktualisieren“ entfallen. Ein gemeinsamer, fokussierter Lifecycle-Hook aktualisiert Eventliste, Eventakte und Kalender nach erfolgreichen Schreibvorgängen sowie beim Sichtbarwerden des Dokuments oder Fokusgewinn des Fensters. Fokus und Sichtbarkeit derselben Rückkehr lösen genau eine Abfrage aus; ein laufender Abruf und ein verborgenes Dokument werden übersprungen, Listener verschwinden beim Unmount, es gibt keinen Takt und keine Umfrage. Ein schmutziger Entwurf wird nie still verworfen: Liste und Kalender dürfen sich um einen intakten Editor aktualisieren; die Eventakte hält Hintergrundladungen zurück, solange Status- oder Ressourceneingaben ungespeichert sind, und zeigt stattdessen einen ruhigen Hinweis mit ausdrücklicher Verwerfen-und-Neuladen-Aktion. Kein Hintergrund-`window.confirm`, kein versionsbedingter Remount schmutziger Formulare. Nach Speichern oder Abbrechen wird sicher neu geladen; die danach verwendete Fassung ist die zuletzt geladene. Ein Ladefehler behält die letzten guten Zeilen beziehungsweise Details und bietet eine reine Wiederholungsaktion ohne erneute Mutation; gespeichert und nicht neu geladen bleiben getrennt. Abnahme: kein manueller Aktualisieren-Knopf im Normalfall, keine Doppelabfragen, Entwurfsschutz und ehrliche Fehlerzustände. Status: umgesetzt in `b2100b4c7df0b05dec81ada119017e13f01ad424`. Die unabhängige Prüfung ist eingearbeitet: doppelter Aktenabruf bei gleichzeitiger Listenaktualisierung durch In-Flight-/Id-/Revisionsschutz samt Kombinationstest behoben, verzögerter Hinweis präzisiert und als Status angekündigt, obsoleter WebsiteInbox-Text und Kalender-Fokusverlust korrigiert. Lokal grün: 187 Unit-, 231 Komponententests, vier Chromium-Abläufe, Format, Lint, Typen, Build, Coverage 97,38 % Zeilen/93,81 % Zweige, Changed-Code 65/65 Zeilen und 73/77 Zweige. GitHub-Qualitätslauf 39477841511 mit Quality und beiden Images erfolgreich; der automatische Testupdater hat `ak-test-api`, `ak-test-worker` und `ak-test-admin` gesund auf exakt diesem SHA übernommen (`last-success.json` stimmt, `ak-test-update.timer` aktiv, kein `needs-attention`). `https://auftragskompass.samuelgesang.de` antwortet 200; das ausgelieferte Admin-Bundle enthält die drei alten Aktualisieren-Texte nicht mehr und zeigt die Fehler-Wiederholungsaktionen sowie den verzögerten Hinweis. Eine echte Tab-Rückkehr lässt sich im headless Chromium nicht abbilden; der E2E-Ablauf löst dieselbe Sichtbarkeits-/Fokusfolge im gebauten Bundle aus. Die manuelle Sichtprüfung eines echten Tab-Wechsels bleibt als Restrisiko dokumentiert.

- [x] H031 (P1, Navigation und ruhige Aktionen, Phase 2 Quellstand): Markenname, Bereichstitel und Eventzeilen führen zur Übersicht beziehungsweise Eventakte; die Navigation lässt sich auf Icons einklappen, und häufige Aktionen sind ruhige, benannte Icon-Schaltflächen. Scope: (1) Desktop-Markenname und mobiler Bereichstitel bleiben echte `#events`-Links; der bereits aktive Heimweg erzeugt keinen zusätzlichen Historieneintrag und fragt nicht. (2) Die Eventzeile selbst ist der native Link zur Akte (`#event-<id>`, Fokus beim Schließen zurück auf die Zeile); der separate „Eventakte öffnen“-Knopf entfällt. Die Zusammenfassung enthält keine verschachtelten Links oder Knöpfe, Textauswahl verhindert das Öffnen, Bearbeiten/Duplizieren bleiben unabhängige Geschwisteraktionen, und ein Klick öffnet die Akte genau einmal. (3) Sichtbare Icon-only-Bedienelemente in Navigation, Kopf, Theme, Abmelden, Dialog-Schließen, Event, Kalender und Kontaktsuche haben präzise `aria-label` und `title`; der Theme-Knopf beschreibt die nächste Aktion („Dunkelmodus aktivieren“/„Hellmodus aktivieren“) und behält `aria-pressed`. (4) Die Desktop-Seitenleiste klappt über einen benannten Knopf mit `aria-expanded` auf reine Icons ein und wieder aus; Marke/Home bleibt als „AK“-Link nutzbar, Links behalten `aria-label`, `title` und `aria-current`, Version/Untertitel/Kontozusatz werden kompakt ausgeblendet, und die Präferenz liegt unter `ak-sidebar` inklusive Storage-Sync. Der mobile Dialog bleibt unverändert eine Textnavigation. (5) Event anlegen, Event bearbeiten und Event duplizieren sind 44-px-Icon-Schaltflächen mit denselben semantischen Namen, Disabled-/Busy-Regeln und ohne sichtbaren Text; Kalender-Vor/Zurück/Heute und die Kontaktsuche folgen demselben Muster, während Datum und Ansichtsauswahl den Kalenderkontext sichtbar halten. (6) Die globale Suche startet als Icon, öffnet ein fokussiertes Eingabefeld, behält einen nicht abgesendeten Entwurf über Schließen/erneutes Öffnen, schließt per Escape oder Knopf mit Fokusrückkehr und schreibt erst beim Absenden `q` plus `#search` in einem Historieneintrag; die bestehenden Ergebnislisten und URL-Filter bleiben unverändert. Heim- und Suchwechsel verwenden den kleinen registrierten Dirty-Hook für die Eventakte; Abbrechen hält Route und Eingabe, Bestätigen erlaubt den Wechsel. Keine API-, Datenbank- oder Migrationsänderung. Grenzen: Andere Navigationslinks, „Eventakte schließen“, Browser-Zurück und nicht registrierte Formulare (z. B. eine gewählte, nicht abgesendete Dokumentvorlage) bleiben außerhalb dieser Abfrage; keine universelle Dirty-Garantie. Abnahme: fehlschlagende Komponentenregressionen für direkte Eventzeilen samt Textauswahl und unabhängigen Icons, Icon-Titel und Theme-Labelwechsel, Einklappen/Ausklappen samt `aria-current`, Tooltip, Fokus, Storage-Sync und mobil unverändertem Dialog, Icon-Aktionen in Event/Kalender/Kontakten, Suche öffnen/fokussieren/Entwurf/Escape/Absenden/Route sowie Heim- und Such-Dirty-Schutz. Die unabhängige Prüfung ist eingearbeitet: eingeklappte Leiste blendet nur die Konto-Identität aus und hält Logout-Fehlerstatus sichtbar/angekündigt; Modifier- und Mittelklick auf Eventzeilen ändern den aktuellen Tab nicht; Desktop→Mobil verliert den Fokus aus der Leiste nicht; „Stammdaten bearbeiten“ ist eine benannte Icon-Aktion; der AK-Heimlink hat einen Titel; die Eventzeilen verwenden sichtbaren Text als zugänglichen Namen ohne Label-Mismatch. Lokal: 187 Unit- und 244 Komponententests, Format, Lint, Typen, Build und Dokumentationsprüfung grün; Changed-Code 103/103 Zeilen und 84/87 Zweige. Die vollständige Chromium-Suite (4 Abläufe, Google- und Passwortanmeldung) ist mit synthetischen Daten grün, einschließlich 1280/390-Geometrie, eingeklappter Leiste mit Persistenz und Logout-Fehlerstatus, Suche/Entwurf/Overflow, Tastatur-Enter auf Eventzeilen, 44-px-Zielen und Dirty-Dialogen. Commit, CI und Testbetrieb sind nach diesem Stand zu verifizieren; Integrationstests und Linux-CI bleiben maßgeblich. Kein Merge nach `main`.

- [x] H032 (P1, Website-Anfragen, umgesetzt: Quellstand und lokale Abnahme grün; Push/CI/Testbetrieb im Scratch-Beleg): Eine übernommene Website-Anfrage wird automatisch zur Option ohne Zeiten und ohne Reservierung; Herkunft und Logbuch bleiben erhalten. Umgesetzt: `receiveWebsiteInquiry` nimmt einen optionalen Status `'inquiry' | 'option'` an (Standard `'inquiry'` für bestehende direkte Aufrufe); Automatik und autorisierte manuelle Wiederholung `POST /api/v1/website-inquiries/:id/import` verwenden dieselbe Transaktion und liefern eine Option - Fingerabdruck-Idempotenz, Mandantensperre, Fremdschlüssel, Herkunft `Website: <formId> (v<version>)`, Original-Payload, leer bleibende Uhrzeiten, `eventDate` und Logbuch `website_received` mit `nextStatus option` sind unverändert, ohne Reservierung, Mail und Paket-/Eventartzuordnung. `startWebsiteOptionDrain` (`packages/core/src/website-option-worker.ts`) verarbeitet pro Takt höchstens zehn noch nicht übernommene Eingänge (`NOT EXISTS`, sortiert nach lokalem Eingang und ID), jeden Eintrag in eigener Transaktion; ein fachlich scheiternder Eintrag wird mit festem Code protokolliert, beendet den Lauf nicht und bleibt als Ausnahme sichtbar; nur Infrastruktur-/Datenbankfehler setzen die Bereitschaft herab; kein persistenter Zähler/Backoff, ein prozesslokaler Satz versucht jeden Eintrag im laufenden Prozess genau einmal (Neustart oder manuelle Übernahme setzt ihn zurück). `apps/worker/src/worker-start.ts` verdrahtet Start, Health (`expiry && (!drain || drain.ready()) && (!sync || sync.ready())`) und Reihenfolge beim Herunterfahren (erst Drain, dann Sync, Ablauf, Pool); die echte `apps/worker/src/main.ts` wird in einem Kindprozess samt Health-Abfrage und Signalende geprüft. Die Inquiry-Kennungen sind optional: fehlen beide, startet kein Takt, eine Warnung `website_option_drain_unconfigured`, der Worker bleibt gesund und alle Eingänge bleiben Ausnahmen; genau eine Kennung oder eine Nicht-UUID bleibt ein Fehler (`website_option_config_invalid`, nicht bereit). Eine kaputte Sync-Konfiguration bricht den Start nicht ab (`inquiry_sync_config_invalid`). Die unabhängige Prüfung bestätigte genau einen deployment-kritischen Defekt (die Bereitschaft hing an der optionalen Inquiry-Konfiguration und hätte einen frischen oder wiederhergestellten Testbetrieb dauerhaft unhealthy gemacht); er ist mit fehlschlagender Regression zuerst behoben, und `tests/unit/worker-main.test.ts` prüft den echten Worker jetzt ohne diese Kennungen (bereit, genau eine Warnung, kein Takt) sowie sauberes Signalende mit Exitcode 0. Land: `AK_INQUIRY_DEFAULT_CONTACT_COUNTRY` (`^[A-Z]{2}$`, Betreiberentscheidung 19.10.2026: DE als Deployment-Wert) und `AK_INQUIRY_OPTION_INTERVAL_MS`; ohne ENV bleibt jeder Eingang mit neuem Kontakt als sichtbare Ausnahme `contact_review` stehen, in der Domäne ist kein Land fest verdrahtet. Die Oberfläche heißt „Website-Eingänge (Ausnahmen)“, erklärt die automatische Option, zeigt nur noch nicht automatisch angelegte Eingänge mit leerem Landfeld (nur für neue Kontakte), behält die idempotente autorisierte Wiederholung und lädt beim Öffnen bzw. bei Rückkehr statt zu pollen. Kontaktregeln unverändert (nur exakter aktiver privater Name+E-Mail-Treffer wird wiederverwendet, sonst Prüfung); zwei Anfragen derselben Person werden über die Mandantensperre serialisiert und die zweite nutzt den ersten Kontakt. Keine Migration, keine neue Route, keine Schema-/Auth-/CSRF-/Tenant-Änderung. Abnahme lokal: 226 Unit-, 315 Komponenten- und 274 Integrationstests (39 davon Website-Eingänge mit den H032-Fällen A-K: neue Option mit Datum, leeren Zeiten, null Reservierungen, einem Beleg und exakter Herkunft; Wiederholung/Parallelität/Pool-Neustart ohne Dublette; Mandantentrennung und fremde IDs; ungültige Zustellungen ohne Wirkung; mehrdeutiger Kontakt als Ausnahme bei weiterlaufendem Lauf; Rollback ohne Reste; Worker-Start/Bereitschaft/Stopp/kein Überlappen; ENV-Land gültig/ungültig/fehlend; idempotente manuelle Wiederholung), der Chromium-Ablauf, Format, Lint, Typen, Build und Dokumentationsprüfung grün. Coverage, vollständige Chromium-Suite, CI und Testbetrieb werden nach dem Push im Scratch-Ergebnis belegt, ohne zweiten Dokumentations-Commit. H035 (Dateien, d1999e7/f1344c1/9984cbf) und H037 (Kalender, c744fd7) waren zum Zeitpunkt dieses Eintrags bereits released (die H035-Checkbox war stale und ist nachgezogen); offen bleibt H036. Grenze: der macOS-`RLIMIT_FSIZE`-Backuptest bleibt lokal rot, Linux-CI ist maßgeblich.

- [x] H033 (P2, Einstellungen, umgesetzt: Quellstand und lokale Abnahme grün; Push/CI/Testbetrieb werden nach dem Commit im Scratch-Ergebnis belegt): Ressourcen- und Produktverwaltung wandern vollständig unter Einstellungen und verlassen die Hauptnavigation; bestehende Ressourcen-, Sperr-, Kalender-, Preis-, Katalog- und Eventzuordnungsfunktionen bleiben unverändert. Die Nutzerentscheidung vom 20.10.2026 erweitert den ursprünglichen Ressourcen-Scope ausdrücklich um die Produktverwaltung. Scope: (1) Die Hauptnavigation enthält in Desktop-Seitenleiste und mobilem Dialog weder „Ressourcen“ noch „Produkte“; die Einstellungsunterseite führt beide als Abschnitte `#settings-resources` und `#settings-products` mit korrektem `aria-current` in Haupt- und UnterNavigation. (2) Die bisherigen Tokens `#resources` und `#products` bleiben exakt erhalten und werden ohne Router-Umbau auf dieselben Routen abgebildet; alte Lesezeichen sowie Zurück/Vorwärts und Hash-Wechsel öffnen die Verwaltung innerhalb von Einstellungen ohne vollständiges Neuladen, ohne Auth-Reset und ohne Verlust von Query, Filter- oder Entwurfszustand. (3) Beide Panels werden genau einmal gerendert und beim Wechsel zwischen den Einstellungsabschnitten nur verborgen, nicht neu eingehängt; Ressourcen- und Produktabrufe fallen dadurch nicht doppelt an, ungespeicherte Eingaben bleiben erhalten. (4) Jeder Abschnitt hat genau eine eigene H2 („Ressourcen“ beziehungsweise „Produkte“) unter dem einzigen Seiten-H1 „Einstellungen“; Bereichsnamen, einklappbare Icon-Beschriftungen, Tastaturfokus und mobile Geometrie bei 320/390 px ohne horizontalen Überlauf bleiben intakt. (5) Ressourcenbearbeitung samt zeitweisen Sperren und Produkte samt Steuer, Preisen, Zustand und Duplizieren bleiben mit bestehender Berechtigungs-/Deaktiviert-Logik erreichbar; Ressourcenzuweisung in Event und Kalender sowie Produktauswahl in Angeboten/Events bleiben im normalen Workflow. Keine API-, Schema-, Migrations-, Auth-, Tenant-, CSRF- oder Geschäftsregeländerung, keine öffentliche Projektion. Abnahme: fehlschlagende Komponententests für Haupt-/Unternavigation, kanonische und alte Hashes, genau ein sichtbares Panel ohne doppelte Abrufe/IDs, erhaltene Entwürfe beim Alias-Wechsel sowie bestehende Ressourcen-/Produktabläufe; Chromium bei 1280/390/320 für die betroffenen Einstellungs-, Ressourcen-, Sperr- und Produktpfade. Lokaler Abschluss: 190 Unit-, 265 Komponenten- und 237 Integrationstests grün; Format, Lint, Typen, Build, Workspace- und Dokumentationsprüfung grün; Coverage 97,40 % Zeilen und 93,80 % Zweige. Die vollständige Chromium-Suite ist mit 6/6 Abläufen grün, einschließlich beider Anmeldearten, Ressourcen-/Sperr-/Produktpfaden, echter Zurück-/Vorwärts-Navigation zwischen kanonischen und alten Hashes ohne Neuladen oder Query-Verlust, erhaltener Entwürfe und einzelner Abrufe, Tastatur-Enter/Fokus in der Einstellungs-Unternavigation auf Desktop und mobil sowie 1280/390/320 ohne horizontalen Überlauf (lange Untermenü-Labels brechen bei 320 px um). Changed-Code-Coverage, Linux-CI und Testbetrieb werden nach Commit/Push im Scratch-Ergebnis belegt; keine zweite Dokumentations-Pushrunde. Die unabhängige Quellprüfung fand keine bestätigten funktionalen Defekte. Offen bleiben H032 (Website-Option) und H034 (Locations).

- [x] H034 (P2, Ort/Adresse am Event, umgesetzt: Quellstand und lokale Abnahme grün; Push/CI/Testbetrieb werden nach dem Commit im Scratch-Ergebnis belegt): Nutzerentscheidung 21.10.2026 ersetzt „keine Migration“): Der Ort ist eine optionale Freitextangabe der Buchung; Orts-Stammdaten verschwinden aus dem regulären UX-Pfad, bestehende Ortsdaten, Eventbezüge und die Locations-API bleiben unangetastet. Scope: (1) Additive Migration `0032_event_venue.sql` mit `events.venue` (bis 1.000 Zeichen, mehrzeilig, getrimmt) und `events.venue_override` (Default false); keine Tabelle, kein Service, keine Rückfüllung, keine Destruktion. (2) Wirksame Quelle: `venueOverride=true` zeigt ausschließlich den Freitext (leer = bewusst kein Ort, kein Rückfall), `false` die bisherige Bestandsanschrift mit unveränderter Formatierung. (3) `POST`/`PUT` akzeptieren beide Eigenschaften optional; alte Voll-PUTs ohne sie erhalten den Stand, nur ein tatsächlich geänderter `locationId` setzt `venueOverride=false` und behält den Freitext; ein Status-PUT und unabhängige Bearbeitungen erhalten den Stand; Duplizieren kopiert Rohtext, Flag und Bestandsbezug. (4) Eventliste, Event-Details, Suche (nur wirksame Quelle), Kalender, ICS, CSV und `{{location}}` nutzen dieselbe Auflösung; CSV behält Spaltennamen/-reihenfolge, `locationName` ist der wirksame Ort, `locationId` bei Freitext leer; finale Dokument-Snapshots bleiben unverändert. (5) Oberfläche: „Ort / Adresse“ statt Location-Select in Event-Editor und Anlegen-Dialog (Werte bleiben beim Zu-/Aufklappen erhalten, Bestandsort vollständig vorbelegt, Sent nur bei Bearbeitung), Details zeigen nur den wirksamen Ort, kein Locations-Menü und keine Locations-Einstellungen, `#locations` leitet ohne neuen History-Eintrag und ohne Query-Verlust auf Events um; kein verstecktes `POST /locations`. (6) Website-Intake übernimmt den freien Ort als `venue`/`venueOverride` und lässt nur die neue Doppelzeile der generierten Beschreibung weg; Original-Payload und alte Beschreibungen bleiben. Keine Änderung an Ressourcen-/Produkt-Einstellungen, Event-Ressourcenzuweisung, Auth, Mandanten, CSRF oder Buchungsinvarianten. Abnahme: fehlschlagende Integrationstests für Neu ohne Ort, Freitext/mehrzeilig/1.001 Zeichen, Bestand unverändert, Ersetzen und bewusstes Leeren ohne Wiederkehr in Detail/Suche/Kalender/CSV/ICS/Dokument, Duplikat/Status/fremde Bearbeitung, alter PUT mit/ohne `locationId`-Wechsel, explizite Null-/False-/True-Grenzen, Fremdmandant, Migration auf Altstand und wiederholte Migration; Komponententests für Feld, Leeren, Vorbelegung ohne stille Übernahme, Duplikat, Details und `#locations`; Komponenten-/E2E-Geometrie folgt im Review. Lokaler Abschluss (Node 24.15.0): 201 Unit-, 277 Komponenten- und 257 Integrationstests, Format, Lint, Typen, Workspace- und Dokumentationsprüfung, Build, Coverage 97,40 % Zeilen/93,84 % Zweige, Changed-Code und 6/6 Chromium-Abläufe inklusive Ortsablauf, Alt-Hash, Einstellungen, Kontakten, Theme, Favicon, optionalen Zeiten und DST grün. Die unabhängigen Reviews sind eingearbeitet (Migranzählung/Spalten, Laufzeit-Hash-Normalisierung, archivierter Bestandsort beim Duplizieren, explizites `null` im Request-Schema, späte Ortsdaten, vollständige Bestandsadresse, CSV-/ICS-/Dokument-/Suchabdeckung). Bekannt: macOS-`RLIMIT_FSIZE`-Backuptest lokal rot, Linux-CI maßgeblich; Changed-Code-Coverage, CI und Testbetrieb folgen nach dem Push im Scratch-Beleg. Kein Locations-Menü, keine Locations-Einstellungen, Locations-API/-Tabelle und Integrationstests bleiben.

- [x] H035 (P2, Dateien, released: Commits d1999e7, f1344c1 und 9984cbf, GitHub-Lauf 39738657651 quality und images success, Testbetrieb auf 9984cbf verified): Eigener Dateien-Navigationspunkt mit Liste und Filtern auf Basis der vorhandenen Ablage; noch kein neues Datei-Backend. Umgesetzt: `#files` in der Hauptnavigation (Desktop-Icon-Leiste und mobiler Dialog) mit `aria-current` und Titel „Dateien“; `FilesPanel` listet ausschließlich die bestehenden Geschäftsdokumente über `GET /api/v1/documents?include=metadata&limit=26&offset=…` mit Art-/Status-/Zeitraumfiltern, die serverseitig auf das gesamte Ergebnis wirken, Seitenumbruch über eine zusätzliche Zeile (`hasMore`, kein erfundenes Total), ehrlichem letzten Stand bei Fehlern mit reinem GET-Retry, Stale-Guard, `useAutoRefresh` bei Rückkehr und einem lokalen Filter-Namensraum `df_kind`/`df_state`/`df_from`/`df_to`/`df_page`, der die globale Suche und Eventfilter nicht überschreibt. Eine eigene H1 gibt es nicht (einzige Seitenüberschrift bleibt die Werkzeugleiste), Beträge nutzen einen exakten Cent-Formatter ohne Float-Rundung, der Event-Link entfernt nur den Event-Filter-Namensraum, ein regulärer Klick auf den neuen Dateien-Eintrag fragt bei registrierten ungespeicherten Eingaben nach (Abbrechen hält Hash/Entwurf/Fokus; Modifier-Klick ohne Dialog und ohne Änderung der aktuellen Ansicht), das Panel lädt nur bei aktiver Route, und ein nummernloses `withdrawn`-Dokument zeigt seinen echten Zustand. Zeilen zeigen Art und Nummer (kein erfundener Dateiname), Datum aus dem serverseitigen `issuedDate` (tenant-lokaler `issued_at`), Eventname mit nativem `#event-<id>`-Link nur bei gültiger ID, exakten Betrag in Cent und einen PDF-Link ausschließlich bei `pdfAvailable`. Additive API: optionale `from`/`to` (inklusive lokale Tage, halboffen bis zum nächsten lokalen Mitternacht, DST-fest), `limit` 1–100, `offset` und `include=metadata`; ohne diese Parameter bleibt der Abruf unverändert ungepaggt mit exakt alten Feldern. Keine neue Tabelle, Route, Migration, Ablage, kein Upload, kein Finalisieren, keine Nummernvergabe, keine Finanzwirkung. Abnahme: Navigation, leere/fehlerhafte Zustände, keine Rechteausweitung; Befund: eine vollständige Nutzer-Upload-Bibliothek, Standard- und Eventdateien sind weiterhin nicht vorhanden und bleiben eine eigene Scheibe.

- [x] H036 (P3, visuelle Hierarchie, Phase 2 eingearbeitet: Quellstand und lokale Abnahme grün, unabhängige Prüfung eingearbeitet; Commit/Push/Deploy folgen): Jede Fläche hat genau eine visuell dominante primäre Aktion; sekundäre und tertiäre Aktionen sind ruhiger, bleiben aber erreichbar und gleich bedienbar. Scope: (1) `apps/admin/src/styles.css` erhält einen kleinen gemeinsamen Token-/Klassensatz statt einer akzentgefüllten Schaltfläche für alle Aktionen: `--action`/`--action-border` (gefüllte Primäraktion), `--quiet-ink`/`--quiet-action-border` (Sekundär/Tertiär) sowie die Klassen `.primary-action` (gefüllt, Gewicht 650), `.secondary-action` (transparent, Rand, Gewicht 600), `.tertiary-action` (transparent, randlos, Gewicht 500, Unterstreichung und Fläche erst bei Hover) und `.nav-action` (ruhige Bereichsnavigation) sowie die Icon-Modifikatoren `.tier-primary-icon` (einziges anlegenden Icon je Bereich, weiterhin 44-px-Icon) und `.tier-quiet-icon` (Filter-, Such-, Navigations- und Zeilenicons). (2) Angewendet auf alle vorhandenen Flächen ohne Layout-, Positions-, Wortlaut- oder Funktionsänderung: Anmeldung/Abmelden/Theme, Events (Liste, Filter, Editor), Anlegen-Dialog, Event-Details, Ressourcenzuweisung, zeitweise Sperren, Kalender, Kontakte (Werkzeugleiste, Zeilen, Dialog), Dateien, Website-Eingänge, Angebote, Nummernkreise bleiben unverändert bei einer Speichern-Aktion, Stammdaten, Ressourcen, Produkte, Kalender-Abos, Konto/Zugriff. H031s ruhige Icon-Aktionen (Event anlegen/bearbeiten/duplizieren, Kalendernavigation, Kontaktsuche) bleiben erhalten und werden nur in denselben Satz eingeordnet, nicht zurückgedreht. (3) Keine reine Farbcodierung: jede Stufe unterscheidet sich in Füllung, Rand und Schriftgewicht; der aktive Bereich der Detailnavigation trägt zusätzlich Gewicht und Rand; der gedrückte Theme-Umschalter zusätzlich 2-px-Rand; deaktivierte Aktionen erhalten Deckkraft **und** gestrichelten Rand mit `not-allowed`, Fehlerfarben bleiben serverunverändert. Sichtbarer `:focus-visible`-Rahmen (`3px solid var(--focus)`, Offset 3px) und 44-px-Mindestfläche gelten für alle Stufen inklusive der ruhigsten; Tastaturreihenfolge, Namen und `title` bleiben unverändert, nichts wird versteckt. Keine API-, Datenbank-, Migrations-, Auth- oder Textänderung; keine neue Abhängigkeit. Abnahme (fail-first, dann grün): neue `tests/component/action-hierarchy.test.tsx` mit 12 zuvor fehlschlagenden Tests — je Fläche genau eine primäre Aktion und für jede sichtbare Aktion eine benannte Stufe, Icon-Stufen und ruhige Zeilen-/Navigations-Aktionen, verschachtelte Event-Detailflächen (Übersicht, Angebote, Ressourcen) getrennt, Stylesheet-Vertrag (Tokenpaare, 44 px, Fokus, deaktiviert), WCAG-AA-Kontrast in Hell **und** Dunkel für Primär-, Hover-, Sekundär- und Tertiärtext sowie Hover-/Stapelzustände; dazu `tests/component/ui-language.test.tsx` mit einer Mount-Reihenfolge-Härtung (die Grundlinie der Abrufzähler wartet jetzt auf den abgeschlossenen Erstaufbau). Lokal (Node 24.15.0, seriell): 227 Unit-, 341 Komponenten- (achtmal hintereinander stabil), Format, Lint, Typen, Build, Workspace- und Dokumentationsprüfung grün; alle sechs Chromium-Abläufe grün. Zusätzlich im echten Chromium gegen das gebaute Bundle mit synthetischen Antworten gemessen: 246 sichtbare Aktionen auf sechs angemeldeten Flächen in beiden Themen bei 1280/390/320 px ohne Kontrast- (< 4,5:1) und ohne 44-px-Verstoß sowie ohne Body-Überlauf, dazu die Anmeldeseite; Fokusrahmen in beiden Themen 3 px/Offset 3 px. Grenzen: Coverage-Lauf, Linux-CI und Testbetrieb stehen noch aus; der macOS-`RLIMIT_FSIZE`-Backuptest bleibt unverändert lokal rot. Zwischenstand aufgelöst: die speziell angefragten H031-Icon-Aktionen waren bereits ruhig, die allgemeine sekundäre Hierarchie war offen und ist mit dieser Phase abgedeckt; Commit/Push folgen erst nach der unabhängigen Prüfung. Phase 2 nach der unabhängigen Prüfung (die Kontrast, Fokus, 44 px, Tastatur, Overflow und Wortlaut bestätigte und drei Lücken benannte), alles mit fehlschlagender Regression zuerst: (a) **Abdeckungslücke behoben**: `PasswordPanel.tsx` hatte gar keine Stufe - „Passwort ändern“ ist jetzt `.primary-action`; als ausdrücklich zu H036 gehörende gewöhnliche Flächen (keine Designsystem-Neufassung) sind zusätzlich `ImportPanel.tsx` (5 Aktionen: Vorschau/Probelauf/Dublettenentscheidung secundary, geprüfte Übernahme primary, Dublettenverwerfen zusätzlich in `ImportOverview.tsx` tertiary/secondary), `DocumentTemplatesPanel.tsx` (7: Vorlage speichern primary, Position hinzufügen/entfernen, Bearbeiten, Duplizieren, Archivieren secondary bzw. tertiary, Abbrechen tertiary), `DocumentNumbersPanel.tsx` (2 je Nummernkreis: Speichern primary nur im bearbeiteten Kreis, sonst secondary, Vorschau secondary) und `ImportPromiseReview.tsx` (3: Schließen/Aktualisieren tertiary, Ausschluss secondary; die bestätigte Übernahme bleibt über `ResourceAssignments importReview` primary) getaggt. (b) **Testvertrag geschlossen**: die Flächentests rendern weiterhin einzeln; neu kommt ein echter Hüllentest über alle 13 Routen (AuthPanel/Navigation mit `[hidden]`-Workspace-Seiten) hinzu, der pro gemounteter Route 0 oder 1 **sichtbare** primary und für jede sichtbare Aktion eine benannte Stufe prüft - `[hidden]{display:none!important}` wird dabei als Vertrag ausgewertet, nicht als Zählung verborgener Knoten. Beim Bau des Tests fiel auf, dass die Einstellungsseite drei „Speichern“ gleichzeitig zeigte: `MasterDataPanel` bekommt dafür ein optionales `primary` (Paketwerte und Absagegründe secondary), die Nummernkreise tragen die primary am gerade bearbeiteten Kreis, und die Zeilen-Icons `Event duplizieren`/`Event bearbeiten`, `Stammdaten bearbeiten` sowie die Such-Icons in `Navigation` tragen `tier-quiet-icon`. (c) **Rahmenregel entschärft**: Event-Details behält beide primaries in getrennten Frames („Status speichern“ und „Entwurf anlegen“); die Zusicherung lautet jetzt je Frame ≤ 1 statt starr genau 2 offene Frames. (d) ResourcePanel hält seine zwei gemounteten primaries (eigener Editor + geerbtes `MasterDataPanel`); der Test kodiert, dass nur einer sichtbar ist. Lokal (Node 24.15.0, seriell): fail-first belegt (neue Flächentests rot auf dem unveränderten Quellstand, Hüllentest rot mit drei sichtbaren primaries auf `#settings`), danach 227 Unit-, 346 Komponententests (davon 17 in `action-hierarchy`), Format, Lint, Typen, Build, Workspace- und Dokumentationsprüfung sowie alle sechs Chromium-Abläufe grün; Coverage 97,13 % Zeilen / 93,94 % Zweige, Changed-Code 8/9 Zeilen und 12/12 Zweige (die einzige ungetroffene Zeile ist der bereits vorher ungetroffene zweite Retry-Knopf auf der Kontaktseite, nicht H036-Code). Vorbestehend und ausdrücklich **nicht** Teil von H036, als eigene Scheibe zu führen: die in `[hidden]`-Workspace-Seiten weiterhin fokussierbaren Bedienelemente (Mount-Zustand) und der doppelte „Bearbeiten“-Knopf in Ressourcen. Grenzen: Linux-CI und Testbetrieb folgen nach dem Push im Scratch-Beleg; der macOS-`RLIMIT_FSIZE`-Backuptest bleibt lokal rot, Linux-CI ist maßgeblich; der `worker-main`-Unit-Test ist vorbestehend sporadisch (auf `c52e4ca` reproduziert, Child-Prozess-Timing). **Geliefert auf `main` mit `36c594c` (feat: give every admin surface one primary action tier).**

- [x] H037 (P3, Termine, umgesetzt: Quellstand und lokale Abnahme grün; Push/CI/Testbetrieb im Scratch-Beleg): Einfachere Kalenderübersicht und wahrheitsgetreue Datum-anzeige in Liste und Kalender. Scope: (1) Ohne ausdrückliche URL-Wahl startet der Kalender im Monat; Tag/Woche/Monat bleiben verfügbar, Ansicht und Datum überstehen den Bereichswechsel, weil die Ansicht eingehängt bleibt. Keine neue Präferenzablage. (2) Eine ruhige Navigationszeile mit Vorheriger Zeitraum/Heute/Nächster Zeitraum als benannten 44-px-Icon-Aktionen, sichtbarer Zeitraumüberschrift samt Spanne und den vorhandenen Feldern für Ansicht und Datum; kein manueller Aktualisieren-Knopf, H030 unverändert. (3) Die Ressourcenbelegung ist ein natives, unkontrolliertes `<details>`; der Inhalt bleibt eingehängt und wird vom Browser im zugeklappten Zustand verborgen. Auf-/Zuklappen über Maus, Tastatur und programmatisches `open` zeigt denselben Inhalt, der Fokus bleibt auf dem Summary, es gibt keinen zusätzlichen Abruf. Kalender-Ladefehler, ungeprüfte Bestandszusagen („Bestand ungeprüft", kein „Frei") und die Legende bleiben außerhalb des Bereichs sichtbar. (4) Datumsgenaue Events zeigen „Tagesbuchung, ohne Uhrzeit" ohne synthetisches „00:00"; die Entscheidung stützt sich ausschließlich auf die vorhandenen nullbaren `startsAt`/`endsAt`, ohne neues API-Feld. Ein echtes Mitternachts-Event behält seine reale Uhrzeit, mehrtägige Buchungen zeigen ihren ursprünglichen Zeitraum in jeder belegten Tageszelle (nicht auf den sichtbaren Tag umdatiert), und die Eventliste nutzt dieselbe Regel (`listScheduleText`); die Event-Details nennen fehlende Uhrzeiten ausdrücklich. Undatierte Events bleiben „Ohne Datum". (5) Nach einem fehlgeschlagenen Ansichts-/Datumswechsel bleibt der letzte Stand in seinem eigenen Raster: Spalten, Wochentagsköpfe und Monats-Padding richten sich nach `data.view`, während Select/Datum und Fehlerhinweis den angeforderten Zustand ehrlich zeigen; „Kalender erneut laden" stellt ihn her. (6) Die Monatsübersicht passt in den Container (sieben Spalten, Wochentagskopf, kompakte Zellen, gekürzte Eventchips mit vollem Namen/Status im Titel und 44-px-Linkziel), sodass bei 1280 px mit ausgeklappter und eingeklappter Seitenleiste sowie bei 320/390 px weder das Raster noch der Body horizontal scrollt; Woche und Tag behalten ihre innere Belegungsscrollung. Keine API-, Schema-, Migrations-, Buchungs- oder Geldänderung, kein neues Kalender-Framework, kein Drag-and-drop. Abnahme: 209 Unit- und 290 Komponententests (unter anderem Monatsdefault gegen URL-Wahl, erhaltener Zustand, Navigationszeile und 44-px-Ziele, Datum-only gegen echtes Mitternachts-Event im Kalender und in der Liste, Mehrtagestermin ohne Umdatierung, zugeklappte Belegung mit echtem Klick, Tastatur/Summary-Fokus und programmatischem `open` ohne Abruf, Warnungen und Legende außerhalb der Belegung samt „kein Frei" nach dem Aufklappen, Fehlerfall mit Raster der geladenen Ansicht); Format, Lint, Typen, Build, Workspace- und Dokumentationsprüfung und Coverage (97,40 % Zeilen, 93,82 % Zweige; 756 Tests, `calendar-range.ts` 100 % Zeilen) grün; alle sechs Chromium-Abläufe grün, darunter echte Summary-Interaktion per Klick und Enter samt Fokuserhalt, Monatsraster ohne innere/Body-Scrollung bei 1280/390/320 und 44-px-Navigation. Commit, Linux-CI und Testbetrieb werden nach dem Push im Scratch-Beleg geführt. Offen bleiben H032 (Website-Option) und H035 (Dateien). Grenze: Der macOS-`RLIMIT_FSIZE`-Backuptest bleibt lokal rot, Linux-CI ist maßgeblich.
- [x] H038 (P1, UI-Sprache und Seitenhierarchie, umgesetzt): Eigene Oberfläche spricht nicht mehr von „Eventakte“, doppelte Seitentitel und der Marken-Hero entfallen, und die App erhält ein eigenes Kompass-Favicon. Scope: (1) Sichtbare Labels, Überschriften, Tooltips, zugängliche Namen, Status- und Fehlertexte verwenden „Event“ beziehungsweise „Event-Details“; interne Komponenten-, CSS-, URL-, API- und Datenbankbezeichnungen bleiben unverändert. Historische Bookitup-Recherche und datierte Übergabenotizen dürfen den alten Begriff als Beleg behalten. (2) Der App-Ebenen-Hero „AuftragsKompass / Anfragen, Kontakte und Stammdaten verwalten.“ entfällt; die Seitenleiste trägt die Marke. Die Anmeldung erhält genau einen H1 „Anmelden bei AuftragsKompass“. Der Bereichstitel der Werkzeugleiste wird der einzige sichtbare Seiten-H1; Bereichsflächen wiederholen ihn nicht als sichtbares H2. Auf der Suchroute bleiben „Events“ und „Kontakte“ als eigene sichtbare Abschnitts-H2 erhalten. Eigenständige Unterabschnitte wie der Kalender behalten ihre genaueren H2. Zugängliche Bereichsnamen bleiben bestehen; keine Routen-, Daten- oder Entwurfs-Remount-Änderung. (3) Ein originales, geometrisches Kompass-SVG-Favicon (eigene Marke, kein Bookitup-Asset) liegt unter dem stabilen Vite-Pfad `/favicon.svg` samt 32px-PNG-Fallback und korrekt deklarierten `link`-Elementen; Dokumenttitel bleibt „AuftragsKompass“. Keine neue Abhängigkeit, keine CSP-Ausweitung. Abnahme: fehlschlagende Komponentenregressionen für Event-Sprache, eindeutigen Seiten-H1, Anmelde-H1, Suchabschnitte, Ressourcen-Überschriftenfolge sowie genau einen Theme-Umschalter vor und nach der Anmeldung; bestehende Detail-Öffnen/Speichern/Fehler/Schließen-Abläufe bleiben unverändert; Favicon-Link und ausgeliefertes Asset mit korrektem MIME, identischer SVG-/PNG-Geometrie und 16/32-Renderkontrast in Chromium. Review-Befunde sind eingearbeitet: ThemeToggle sitzt wieder in Anmeldekarte und Werkzeugleiste, ResourceBlocks verwendet h2, Importbericht h3, und die Monatsüberschriften-Dokumentation ist korrigiert. Lokal: 190 Unit- und 247 Komponententests, fünf Chromium-Abläufe, Format, Lint, Typen, Build und Dokumentationsprüfung grün. CI und Testbetrieb werden nach dem Push im Scratch-Ergebnis belegt.

- [x] H039 (P2, Kontakte-UX, released: Suche/Liste zuerst, Plus-Dialog; Commit 065b6faece92eb3fea48da235a2d8d59e1f848fb, GitHub-Lauf 39514678870 und Testbetrieb verifiziert): Die Kontaktseite zeigt zuerst die Suche und unmittelbar darunter die Liste; das Anlegeformular liegt hinter einer zugänglich benannten Plus-Aktion und öffnet das bestehende Formular in einem Dialog. Scope: (1) Die sichtbare Reihenfolge ist Suchwerkzeugleiste (Suchfeld, Icon-Suche, CSV-Export, Plus) und darunter die Kontaktliste; das Anlegeformular ist initial nicht gerendert und damit nicht tabbar. (2) Die Plus-Aktion ist eine 44-px-Icon-Schaltfläche ohne sichtbaren Text mit `aria-label`/`title` „Kontakt anlegen“; der Dialog trägt `role=dialog`, `aria-modal`, `aria-labelledby` und den eigenen Titel „Kontakt anlegen“ beziehungsweise „Kontakt bearbeiten“ (kein doppelter Seitentitel, kein Hero). (3) Der Dialog folgt dem vorhandenen Muster aus H029 ohne neue Abhängigkeit: Fokus im ersten Bedienelement (Kontaktart), Tab-Falle, Schließen über X mit Namen „Dialog schließen“, Escape und „Kontakt abbrechen“ mit Fokusrückkehr auf den auslösenden Knopf beziehungsweise die Zeile und Rückfall auf die Plus-Aktion. (4) Alle Formularwerte sind kontrolliert; beim Wechsel zwischen Neuanlage, verschiedenen bestehenden Kontakten und erneutem Öffnen werden keine alten Werte weiterverwendet. Neuanlage startet mit `kind=private`, `state=active` und `country=DE`; Bearbeiten übernimmt die gespeicherten Werte samt `version`, bestehende Kontaktarten, Privat-/Firmenfelder, Pflichtfelder (Name, Ländercode), Längenbegrenzungen, Trimmen, CSRF, Dublettenprüfung mit `excludeId` und der CSV-Export bleiben unverändert. (5) Ein geänderter Entwurf ist über den vorhandenen kleinen Dirty-Hook registriert und verlangt beim Schließen eine ausdrückliche Verwerfen-Bestätigung; ein unverändert geöffneter Dialog gilt nicht als schmutzig. Ehrliche Grenze: Der Hook wird nur von Heim- und Suchwechsel ausgewertet; andere Navigationslinks und Browser-Zurück bleiben wie bei den Events ungeschützt. (6) Während eines laufenden POST sperren Schließen, Escape und Abbrechen; ein synchroner Ref-Guard verhindert doppelte Mutationen auch bei doppeltem Submit. Ein Fehlschlag behält Dialog, Eingaben und Fehlermeldung für den erneuten Versuch. Ein bestätigtes Speichern schließt und leert den Entwurf, lädt die Liste neu und unterscheidet einen anschließenden GET-Fehler ehrlich („gespeichert, die Liste konnte nicht neu geladen werden“) mit reiner GET-Wiederholung ohne zweite Mutation. (7) Suchtext, Filterergebnis und Listeninhalt bleiben beim Öffnen/Schließen erhalten; `#contact-<id>` bleibt als Route erreichbar, die Liste vergibt passende Zeilenanker und scrollt den Treffer. Die Zeilenaktionen „Events anzeigen“ und „Kontakt bearbeiten“ sind ebenfalls ruhige 44-px-Icon-Aktionen ohne sichtbaren Text mit unveränderten zugänglichen Namen und lokalem `title`; E-Mail-, Telefon- und CSV-Links bleiben Text. Keine neue API, keine Datenbank-/Migrationsänderung, kein Auto-Refresh und kein Hintergrund-Confirm. (8) Review-Befunde der unabhängigen Phase-1-Prüfung sind eingearbeitet: Ein erfolgreicher Listenabruf löscht den Neuladehinweis samt Wiederholungsknopf, auch bei einem Such-/Filterneuladen, und ein verspäteter älterer Abruf kann einen neueren Fehler nicht mehr löschen (`sequence`-Guard). Während eines laufenden POST/PUT bleibt der Fokus im als `aria-busy` markierten Dialog: Der Dialogwurzel ist programmatisch fokussierbar, Tab und Shift+Tab bleiben auch dann im Dialog, wenn alle Bedienelemente inklusive des deaktivierten Fieldsets gesperrt sind, Escape/Schließen brechen nichts ab, und nach einem Fehlschlag wird der Fehlertext (`role=alert`, fokussierbar) fokussiert, während Eingaben erhalten bleiben. Eine erfolgreiche Dublettenprüfung meldet „Keine möglichen Dubletten gefunden.“ als ruhigen `role=status` ohne Fehlerfarbe, wird bei Eingabeänderung verworfen, und echte Fehler bleiben `role=alert` mit Feldfehlerfarbe. Abnahme (Phase 2): 21 Komponententests der Kontaktoberfläche (neu beziehungsweise angepasst unter anderem: initiale Reihenfolge ohne Formular, Plus-Name/-Titel, Dialog-Fokus/Tab-Falle/Escape/Fokusrückkehr, Fokusbindung bei laufendem POST inklusive Tab/Shift+Tab ohne aktive Bedienelemente und Fehlerfokus, Privat-/Firmen-Payload und DE-Default, Version und kein Wertabfluss beim Zielwechsel, erhaltener Such-/Listenzustand, Dirty-Bestätigung mit erneutem Bearbeiten ohne Altwerte, Fokus-Rückfall auf Plus nach verschwundener Zeile, ehrlicher Speicher-/Neuladefehler mit GET-only-Retry und verschwindendem Hinweis nach Erfolg, Stale-GET-Schutz, Dubletten-Erfolgs-/Fehlersemantik, Deep-Link ohne Treffer/bei Filterung, keine Platzhalter-/Fokuslöschung, CSV-Export); die bestehenden Fehler-, Dubletten-, Eventverknüpfungs- und Suchrennen-Tests bleiben erhalten. Lokal grün: 190 Unit- und 263 Komponententests, Format, Lint, Typen, Build und Dokumentationsprüfung, Coverage 97,39 % Zeilen und 93,79 % Zweige sowie Changed-Code 164/170 Zeilen und 97/109 Zweige. Die vollständige Chromium-Suite ist mit sechs Abläufen grün, darunter beide Anmeldearten mit Kontakt anlegen/bearbeiten/suchen, Dirty-Abbruch, tatsächlichem Mutationsfehler und anschließendem Neuladefehler samt GET-Retry sowie Dialog-/Toolbar-/Bereichsgeometrie bei 1280/390/320 ohne horizontalen Überlauf, 44-px-Plus- und Zeilenaktionen, initialem Fokus, Escape-Fokusrückkehr und Tab im Dialog. Release: Commit 065b6faece92eb3fea48da235a2d8d59e1f848fb am 21.10.2026 gepusht, Remote-Readback identisch; GitHub-Quality-Lauf 39514678870 mit quality und images success; Auto-Updater auf pve1/CT114 mit last-success 065b6fa, ak-test-api/-worker/-admin healthy auf derselben Revision; öffentliche URL HTTP 200 mit den Kontakt-Markern im ausgelieferten Bundle. Nutzerentscheidung vom 20.10.2026, bewusst außerhalb von H038. Offen bleiben H032 (Website-Option) und H033 (Ressourcen/Produkte unter Einstellungen, eigener Commit).
- [x] H040 (P2, Zeitweise Ressourcensperren): Die zeitweisen Sperren fragen wie Termin und Disposition nur noch lokale Datum-/Uhrzeitwerte ab; die manuellen UTC-Versatzfelder `startOffset`/`endOffset` entfallen. Scope: (1) `ResourceBlocks.tsx` nutzt unverändert `EventTimeField`/`event-time.ts` (`resolveEventTime`, `savedAmbiguousChoice` über die Feldkomponente) in der Mandantenzeitzone; keine zweite Zeitzonenrechnung, keine Server-, API-, Datenbank- oder Migrationsänderung, keine neuen Endpunkte, unveränderte Reason-/State-/Historien-Semantik, Einheitenbezüge, Auth/Tenant/CSRF und Konfliktprüfung. Ein neues Sperrformular startet leer; gespeicherte Zeitfenster gelangen ausschließlich über die ausdrückliche Aktion „Zeiten übernehmen: <Grund>“ je Listeneintrag in den Entwurf, die bei ungespeichertem Entwurf vorher nachfragt. Dadurch kann ein Speichern mit nur Einheit und Grund kein vorhandenes Fenster still duplizieren und keine vergangene Sperre den Serverfehler `invalid_period` auslösen. (2) Nur doppelte Herbst-Uhrzeiten zeigen je Feld eine Auswahl „Sommerzeit (UTC+..)/Normalzeit (UTC+..)“ mit vorausgewähltem gespeichertem Versatz; Frühjahrslücken erzeugen einen Feldfehler mit `aria-invalid`/`aria-describedby`, Fokus auf das Feld und keine Anfrage. Eine unveränderte Zeit behält ihren exakten Zeitpunkt einschließlich Sekunden/Millisekunden; nach jeder Änderung von Datum oder Uhrzeit wird kein früherer Versatz weiterverwendet (Senderichtung Sommer→Winter und Winter→Sommer). (3) `idPrefix` `block-start`/`block-end` verhindert ID-Kollisionen mit `EventPanel`/`EventCreateDialog` (`event-*`) und `ResourceAssignments` (`assignment-*`), wenn mehrere Formulare gleichzeitig eingehängt sind. Ein fehlendes bzw. umgekehrtes Sperrende wird am Feld erklärt und fokussiert; ein korrigiertes Feld löscht seine Meldung ohne erneute Anfrage. (4) Bestätigtes Speichern und anschließender Ladefehler bleiben getrennt (genau ein POST, Hinweis „gesperrt, aber nicht neu geladen“ mit reinem GET-Retry); ein Hintergrund-/Listenabruf überschreibt keinen ungespeicherten Entwurf. Abnahme: zuerst fehlschlagende Komponentenregressionen (Versatzfelder fort, Frühjahrslücke Beginn und Ende mit Fokus ohne Mutation, neue doppelte Stunde mit Pflichtwahl, unveränderte doppelte Sperre mit Sekunden und bewusstem Versatzwechsel, Datumswechsel Sommer↔Winter, eindeutige Fehler-IDs bei gleichzeitig eingehängtem `EventPanel` und `ResourceAssignments`, fehlendes/umgekehrtes Ende, Speichern-vs-Neuladen, Entwurfserhalt bei Listenaktualisierung), ein Unit-Test auf die gemeinsamen Helfer und eine E2E-Prüfung ohne Versatzfelder. Lokal (Node 24.15.0): 227 Unit-, 329 Komponenten- und 274 Integrations- (Reservierungen/Sperren) Tests, Format, Lint, Typen, Workspace- und Dokumentationsprüfung sowie Build grün. Ein Nachtrag nach der unabhängigen Phase-1-Prüfung behebt zwei Befunde ohne Architekturänderung: (a) Das Neuformular war aus `data.blocks[0]` unabhängig von dessen Zustand vorbelegt und duplizierte beim Speichern mit nur Einheit und Grund still das vorhandene Fenster beziehungsweise scheiterte bei ausschließlich vergangenen Sperren an `invalid_period`; es startet jetzt leer, und die Vorbelegung ist eine ausdrückliche, rückfragende Aktion je Eintrag. (b) `attached()`/`formRef` waren an kein Formular gebunden und damit wirkungslos; der tote Code samt `wallClock`/`localDateTime`-Import ist entfernt, der Byte-Erhalt kommt sichtbar aus `EventTimeField` (`instant` + `savedAmbiguousChoice`). Neue Regressionen: leeres Neuformular bei vergangener und gesperrter Sperre, ausdrückliche Übernahme samt Bestätigungspflicht, kein stilles Duplikat, Normalzeit-Wechsel im Endfeld der doppelten Stunde. Lokal weiter grün: alle sechs Chromium-Abläufe, Coverage 97,13 % Zeilen und 93,86 % Zweige (`ResourceBlocks.tsx` 99,14 % Zeilen / 96,84 % Zweige, `EventTimeField.tsx` 100 % Zeilen / 89,65 % Zweige), Changed-Code 63/64 Zeilen und 54/57 Zweige. Linux-CI und Testbetrieb folgen in Phase 2.
- [x] H041 (P2, Eventliste-Filter nach bookitup; Quellstand und lokale Abnahme grün, unabhängige Prüfung eingearbeitet; Commit/Push/Deploy stehen aus): Die Eventliste filtert mit Schnellzeiträumen, Zählern und einer Sortierzeile wie die bookitup-Referenz (Abschnitt 3 und 9), ohne API-, Datenbank- oder Schemaänderung. Scope: (1) Die beiden nackten Datumsfelder „Filter von“/„Filter bis“ liegen in einem zugeklappten „Eigener Zeitraum“; darüber stehen die Schnellknöpfe „Dieser Monat“, „Nächster Monat“ und „Nächste Events“, die `q`/`from`/`to` atomar in genau einem History-Eintrag setzen. Die Zeiträume sind tenant-lokale Kalendertage (Temporal-Polyfill mit der geladenen Mandantenzeitzone, nicht Browserzone/-sprache): „Dieser Monat“ erster bis letzter Tag, „Nächster Monat“ dasselbe im Folgemonat (Schaltjahr über `with({day:31})` geklemmt), „Nächste Events“ nur untere Grenze. Ein Knopf ist ausgewählt, wenn die URL exakt seinen Bereich trägt (`aria-pressed`, 2-px-Rand, Gewicht 700 und Unterstreichung, nicht nur Farbe). Ohne geladene Mandantenzeitzone ist ein Preset wirkungslos (kein History-Eintrag, keine Markierung). „Events filtern“ für eigene Bereiche und „Eventfilter zurücksetzen“ bleiben unverändert. (2) Zähler für „Ohne Datum“ (in der Sortierzeile) und „Anfragen“ kommen ausschließlich aus der bereits geladenen Liste (kein zusätzlicher Abruf), wenden `q`/`status`/`eventTypeId` an, blenden aber Sortierung und Datumsgrenzen aus, damit eine Option sich nicht selbst zählt, und folgen jedem Filterwechsel. „Anfragen“ zählt `status === 'inquiry'` (eine eigene Statusart „Neue Anfrage“ existiert nicht; Statusliste: inquiry/option/booked/unavailable/cancelled). (3) Über den Zeiträumen steht die Radiogruppe „Sortieren“ mit ausschließlich „Chronologisch“ (Standard) und „Ohne Datum“. „Ohne Datum“ setzt `undated=true` und löscht `from`/`to` – dieselbe URL-Semantik wie die alte Checkbox, damit Lesezeichen und bestehende Tests weiter gelten. Die Checkbox „Nur Events ohne Datum“ und ihr Erklärsatz entfallen; die Undatiert-Ansicht filtert die geladene Liste zusätzlich clientseitig, damit sie ohne erneuten Abruf stimmt. (4) Jede Monatsüberschrift trägt grau „· N Event(s)“ aus der Zahl der Gruppe; die Gruppe „Ohne Datum“ bleibt am Ende. Grenzen: kein neuer API-Parameter (`from`/`to` existieren), keine neue Abhängigkeit, keine Änderung an Anlegen, Kalender, Kontakten, Dateien, Einstellungen, Website-Optionen, Icon-Hierarchie, Suche, Favicon, Theme, Entwurf/Auto-Aktualisierung (H025/H030) oder den H036-Stufen; die Filteraktionen behalten `.secondary-action`/`.tertiary-action`. Nach der unabhängigen Prüfung (keine funktionalen Defekte an Presets, Zählern, Sortierung und Monatszähler) alles fehlschlagend zuerst repariert: (a) **Design/Semantik** – „Anfragen“ war ein drittes Radio in „Sortieren“, obwohl es nur `status` setzt und `from`/`to` stehen lässt und damit Screenreader als Sortierwahl täuscht. Es ist jetzt eine eigene Schnellfilter-Zeile (`role="group"`, `aria-label="Schnellfilter"`) mit erhaltenem Zähler und `aria-pressed`; ein Klick schreibt ausschließlich `status=inquiry` und behält `from`/`to`/`q`/`eventTypeId`, ein zweiter Klick hebt den Status wieder auf. Die Radiogruppe enthält nur noch „Chronologisch“ und „Ohne Datum“. (b) **Belege** – `scripts/changed-coverage.mjs` verglich `<rev>..HEAD` und übersah damit die Arbeitskopie samt untracked `event-filters.ts`; es kennt jetzt `COVERAGE_DIFF=worktree` (Intent-to-add nur für `apps`/`packages`, danach zurückgenommen) mit eigenem Workspace-Test. Abnahme, fehlschlagend zuerst: neue Unit-Datei `tests/unit/event-filters.test.ts` (tenant-lokaler Tag gegen Browser-/UTC-Tag, Monats-/Folgemonats-/Schaltjahresgrenzen, Auswahl nur bei exaktem Bereich, Zähler aus der Liste ohne Eigenzählung, Sortier- und Monatsgruppen-Helfer) sowie zehn neue bzw. verschärfte Komponentenregressionen in `tests/component/events.test.tsx` (fester Clock: ein History-Eintrag und Abruf mit exaktem Bereich, „Nächster Monat“ tenant-lokal mit erhaltenen Filtern, Auswahl ohne reine Farbcodierung, zugeklappter eigener Zeitraum mit weiter funktionierenden Datumsfeldern, Sortierwechsel setzt `undated=true` und löscht Grenzen, Zähler ohne Zusatzabruf und mit Filterfolge, Schnellfilter „Anfragen“ = `status=inquiry` bei erhaltenem `from`/`to`/`q`/`eventTypeId` und Sortiergruppe mit genau zwei Radios, Umschalten auf leerer URL, wirkungsloses Preset ohne Zeitzone, Monatsüberschrift mit Einzahl/Mehrzahl). Angepasst ohne Abschwächung: der bestehende Filterablauf nutzt die Sortierzeile, die Suchüberschriften erwarten den Zähl-Suffix, der Chromium-Ablauf öffnet den eigenen Zeitraum und prüft Presets (ein History-Eintrag, `aria-pressed`), den Schnellfilter außerhalb der Sortiergruppe mit erhaltener Spanne, Zurück, die Undatiert-Sortierung, den Monatszähler sowie 1280/390/320 ohne Body-Überlauf und 44-px-Ziele. Lokal (Node 24.15.0 über `pnpm --use-node-version`, seriell): 232 Unit-, 357 Komponenten- und 274 Integrationstests, Format, Lint, Typen, Build, Workspace- und Dokumentationsprüfung grün; alle sechs Chromium-Abläufe grün; Coverage `event-filters.ts` 39/39 Zeilen und 39/39 Zweige, `EventPanel.tsx` 94,35 % Zeilen und 88 % Zweige (Gesamtlauf 96,58 %/94,13 %); Changed-Code über `scripts/changed-coverage.mjs` mit `BASE_REVISION=2772847` **66/66 Zeilen und 97/97 Zweige** – derselbe Befehl wie in CI (dort der vorherige Commit), und im Worktree-Modus dieselbe Zahl. Grenzen: macOS-`RLIMIT_FSIZE`-Backuptest unverändert lokal rot, Linux-CI maßgeblich; der `worker-main`-Unit-Test war sporadisch rot (vorbestehendes Child-Prozess-Timing, Wiederholung grün). Kein Merge nach `main`. **Geliefert auf `main` mit `cf68f1e`, später erweitert (`c197986`, `84fbc32`, `805371f`).**

Die Entwicklung beginnt mit einem bewusst kleinen internen MVP. Dieser kann Kontakte und Events verwalten, FB1/FB2 konfliktfrei reservieren, die Belegung im Kalender zeigen und einen ICS-Feed bereitstellen. Erst danach kommen öffentliche Anfragen, E-Mail, Geschäftsdokumente, Verträge, Fragebögen und weitere Komfortfunktionen hinzu.

Es gibt keine lange Integrationsphase am Ende: Jeder Commit liefert einen vertikalen, testbaren Fortschritt. Datenbank, API und Oberfläche werden für ein Feature möglichst gemeinsam erweitert.

C001 wird mit dieser Planprüfung nachgebessert; es wird noch kein Implementierungsschritt vorgezogen. Prüfungen: `python3 -B scripts/check_docs.py` und `python3 -B -m unittest discover -s tests/docs -v`. Die Zuordnung aller Anforderungen steht in [docs/requirements.md](docs/requirements.md), die fachlichen Präzisierungen in [docs/decisions.md](docs/decisions.md).

- [x] C001: Planungsunterlagen und überprüfbare Anforderungszuordnung
- [x] C002: privater TypeScript-Workspace mit Build und Typecheck
- [x] C003: Format-, Lint- und Commitprüfungen mit Negativtests
- [x] C004: Vitest, React-Komponenten, PostgreSQL-Testcontainer und Chromium-E2E
- [x] C005: Compose-Clean-start, persistente Daten, Backup/Restore geprüft
- [x] C006: Qualitätsworkflow und Changed-Code-Coverage (CI-Abnahme am gepushten Commit)
- [x] C007: validierte Konfiguration, minimale Logs und Liveness/Readiness
- [x] C008: transaktionale Migrationen, Mandanten und isolierte Benutzer-Repositories
- [x] C009: Google-OIDC, PKCE, sichere Sitzungen, CSRF und Logout
- [x] C010: einmaliger Bootstrap, Kontofreigaben, Sitzungswiderruf, Aussperrschutz und Änderungsnachweis
- [x] C011: unveränderbares Auditlog, atomare Sitzungsereignisse und mandantenbegrenzter Lesezugriff
- [x] C012: Eventarten und Paketwerte mit Archivierung/Versionsschutz; fünf bestätigte Startwerte und feste Status
- [x] C013: konfigurierbare Absagegründe mit acht Startwerten und Erhalt historischer Zuordnungen
- [x] C014: Ressourcenstamm mit getrennten Boxen/Zubehör, Bestand, Puffern, Sperre und Archivierung
- [x] C015: Produktkatalog mit exakten Centwerten, Steuerbasis, Duplizieren und Archivierung
- [x] C016: Privat-/Firmenkontakte, Suche, Dublettenvorschläge, Archiv und CSV-Export; Event-/E-Mail-Verknüpfungen folgen mit den Fachmodellen
- [x] C017: wiederverwendbare Locations mit Anschrift, Suche, Archiv und Versionsschutz
- [x] C018: Eventanlage/-bearbeitung mit Terminen, sicheren Notizen, Kontakt-/Stammdatenbezügen und Versionsschutz; Buchung folgt mit C023
- [x] C019: chronologische Eventliste, kombinierbare Suche/Filter, URL-Zustand und gemeinsame Kontaktsuche
- [x] C020: gebündelte Eventakte mit direkter Statusänderung und unveränderbarem fachlichem Logbuch
- [x] C021: physische Einheiten, getrennte Reservierungszeiträume, Kalenderpuffer, idempotente Vormerkungen und Ablaufbereinigung; feste Buchungen bleiben gesperrt
- [x] C022: PostgreSQL-Konfliktschutz für feste Buchungen und Sperren einschließlich Parallelität und Rollback
- [x] C023: Verfügbarkeit und atomare Box-/Zubehörzuweisung in der Eventakte, manuelle Buchung, geprüfte Termin-/Boxwechsel und Logbuch
- [x] C024: zeitweise Sperren ohne Kundenauftrag, genaue Zeiträume und Gründe, idempotente Anlage und Freigabe mit Historie
- [x] C025: interner Tages-/Wochen-/Monatskalender mit physischer Ressourcen-Zeitleiste, Puffern, Sperren und textlich/farblich sichtbaren Vormerkungskonflikten
- [x] C076 (vorgezogen): [manueller Ressourcenabgleich](docs/import-resource-review.md), atomare Übernahme, Wiederholschutz und Ausschluss inzwischen vergangener Zusagen; synthetisch geprüft, echte Ressourcenabnahme offen
- [x] C026: Gesamt- und Ressourcen-ICS mit widerrufbaren, ablaufenden Bearer-Links, datensparsamer Ausgabe und Einstellungen; synthetische HTTPS-/Chromium-Abnahme grün. [Kalender-Abo und noch offener Smartphone-Probelauf](docs/calendar-feeds.md).
- [x] **C027.1 — `feat: allow bookings without resource assignments`**: Nutzeränderung 02.11.2026 hebt ausschließlich die Pflichtzuweisung auf. POST, Eventstatus, Ressourceneditor und manuelle Bestandsprüfung dürfen Gebucht ohne Ressource speichern; Bestandsholds werden bei einem Statuswechsel ohne Zuweisungsliste atomar und nur nach Verfügbarkeitsprüfung zu festen Reservierungen. Ein vollständiger Zuweisungsplan darf Holds im selben Vorgang abwählen/ersetzen. Die PostgreSQL-Überschneidungssperre bleibt verbindlich; Konflikt oder gesperrte Einheit rollen Status und Reservierungen gemeinsam zurück. Vorwärtsmigration entfernt die veraltete Fotobox-Pflicht. Tests: API Anlage/Änderung ohne Ressource, Komponenten Eventanlage/Eventakte, Hold-Promotion, gesperrte Ressource, Konflikt und atomarer Ressourcenersatz; außerdem DB-Constraint bleibt aktiv. Dokumentation/Lastenheft aktualisieren.
- [x] **C027.2 — `fix: keep resource drafts editable after domain conflicts`**: Bekannte fachliche 409-Ablehnungen im Ressourceneditor und Statusformular behalten den Entwurf und erlauben Korrektur/erneutes Speichern ohne vorherigen GET; nur Versionskonflikte und unbekannte/unklare Antworten erzwingen sicheren Serverabgleich. Bei einer abgelehnten Statusbuchung führt eine klare Aktion nur den Statusentwurf zurück und öffnet Ressourcen; andere Entwürfe sperren diese Aktion. Strukturierte HTTP-5xx-Antworten sind ebenfalls unklar und bleiben bis Abgleich gesperrt. Abnahme: Komponententests mit produktivem `onConfirmed`-Pfad für fachlichen Ressourcen-409, erneutem PUT ohne Zwischen-GET und unveränderter Version; echte Ressourcen-Korrektur nach abgelehnter Statusbuchung; Versionskonflikt, unbekannter 409 und strukturierter 5xx bleiben gesperrt bis Abgleich. Dokumentation ergänzt.
- [x] **C027.3 — `feat: safely remove and restore events`**: Evententfernung als wiederherstellbarer Tombstone mit Zeit/Administrator in einer Vorwärtsmigration. Versioniertes, mandantengesperrtes und Admin-/CSRF-geschütztes Entfernen setzt Event und alle aktiven Vormerkungen/Buchungen in einer Transaktion auf entfernt/freigegeben und schreibt Audit; Konflikte rollen vollständig zurück. Entfernte Events verschwinden aus aktiven Event-/Kontaktlisten, Suche, Export, Kalender/ICS und Ressourcenaktionen; Event-GET, Verfügbarkeit, neue Dokumentbezüge, Website-Anfragen, Dateienzuordnungen und Import-Matches/Bestätigungen dürfen sie nicht wieder aktivieren. Finale Dokumente, Aktivitäten, Audit und freigegebene Reservierungen bleiben als Historie. Wiederherstellung ist versioniert/auditiert und reaktiviert keine Reservierungen. UI mit ausdrücklicher Bestätigung, gekennzeichnetem Entfernungszustand und eigener Wiederherstellungsansicht. Tests: atomare DB-/API-Freigabe und Rollback, Mandant/Rolle/CSRF/Version, Restore ohne Buchung/Overlap, sämtliche aktiven Referenz- und Direktzugriffspfade sowie zugängliche UI-Bestätigung und Restore. Verträge und Dokumentation ergänzen.
- [x] **CI-C027.1 — `test: allow later migrations in identity checks`**: Der Migrationstest prüft die Dateiliste bereits vollständig gegen die Datenbank; die zusätzliche Prüfung der Dateiverknüpfungsmigration darf nicht verlangen, dass sie für immer die letzte ist. Gezielter Datenbanktest erhält alle Schema-, Integritäts- und Wiederanlaufprüfungen.
- [x] **C027.4 — `fix: correct resource assignment guidance`**: Veraltete Behauptung entfernen, eine Fotobox sei zum Buchen eines Events erforderlich; ein kurzer Hinweis erklärt stattdessen die Zuweisung und Verfügbarkeitsprüfung. Komponententest prüft den angezeigten Text.
- [x] **E004.19 — `fix: align inquiry preview wording`**: Die interne Formularvorschau zeigt dieselbe Feldbeschriftung „Details zur Veranstaltung“ wie das öffentliche Widget; Schema, Feldname, Verarbeitung und Versand bleiben unverändert. Der Komponententest prüft alle acht Felder und die konkrete Beschriftung.
- [x] **BKP013.3 — `style: place event actions in the record header`**: Die seltene Aktion „Event entfernen“ liegt in einem nativen, zunächst geschlossenen Menü im Eventkopf und bleibt in allen Eventbereichen erreichbar. Bestätigung, Dirty- und Versionsschutz bleiben unverändert. Komponententests prüfen Auffindbarkeit, Tastaturbedienung und die bestehenden Fehler- und Löschpfade; synthetische Ansichten in beiden Themes bei Mobil- und Desktopbreite prüfen.
- [x] **C027.5 — `fix: return to events after removing a record`**: Nach bestätigter oder ungeklärter Entfernung wird der Aktenlink durch die Eventliste ersetzt, sodass ein Neuladen keine entfernte Akte erneut öffnet; die bestehenden Listenabgleiche und Hinweise bleiben erhalten. Komponententest prüft die Adresse nach Entfernung.
- [ ] C027–C075 und C077–C085: als Commitfolge nicht abgenommen. Viele
      Inhalte sind seither über eigene Slices (E…, BKP…, MAIL-…, DOC-…, QW…) und in
      anderer Reihenfolge umgesetzt. Stand 25.11.2026 (QW8, aus Code und Doku
      belegt; **keine** formale Meilensteinabnahme):

  | Bereich                            | Umgesetzt (Beleg)                                                                                                                                                                                                                                                                                                                         | Offen                                                                                                                                                                                             |
  | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | M1 Abschluss (C027)                | C001–C026, C027.1–C027.5                                                                                                                                                                                                                                                                                                                  | Release-Markierung                                                                                                                                                                                |
  | M2 Anfragen (C028–C037)            | Signierter Übergabevertrag (E004.3), getrennte Anfrage-API und Gateway (E004.6), Formular-Widget mit Baukasten, Schritten und Bedingungen (FORM-02–05), lokale Übernahme mit automatischer Option statt Hold (E004.8–E004.14, H032), Telegram/Mail-Hinweis                                                                                | Anonymisierte Verfügbarkeitsprojektion und -widget (C029–C031, C036), Branding-Einstellungen (C032), WordPress-Shortcode (C033), Release                                                          |
  | M3 Kommunikation (C038–C046)       | Dateiablage (C038), SMTP-Versand mit Outbox und Status (C039, MAIL-021, MAIL-STATUS-01), Vorlagen und Platzhalter (C043, MAIL-TPL-01), Anhänge und Signaturen (Teil C044, ATTACH-01, MAIL-SIG-01), Später senden (Teil C045, QW5)                                                                                                         | IMAP-Abruf, Zuordnung, Posteingang (C040–C042), Entwürfe und Antworten (Rest C044), Nachfassen (Rest C045), Release                                                                               |
  | M4 Dokumente (C047–C056)           | Vorlagen, Layout, PDF, Nummern, Angebote, Annahme, AB, Rechnungen, Anzahlung, Schlussrechnung, Korrektur, Zahlungen, offene Posten (C047–C055; DOC-…, BKP019, QW4, QW7)                                                                                                                                                                   | Fachliche Gesamtabnahme mit echten Belegen, Release                                                                                                                                               |
  | M5 Verträge/Fragebögen (C057–C066) | –                                                                                                                                                                                                                                                                                                                                         | vollständig                                                                                                                                                                                       |
  | M6 Aufgaben/Absagen (C067–C073)    | Absagegrund am Event (C071, QW2), Aufgaben und Abläufe (TASKS-01–05), Absage-Auswertung (CANCEL-REPORT-01), Erinnerungen (REMINDERS-01)                                                                                                                                                                                                   | Aufgaben (C067–C070, vom Betreiber vorerst ausgeklammert), Auswertung (C072), Release                                                                                                             |
  | M7 Produktionsreife (C074–C085)    | Minimalimport mit Prüfliste (Teil C074/C075, E003), verschlüsselte Sicherung und Zeitplanvorlage (Teil C078, E005.1/E005.2), Browserschutz (Teil C079, E005.15), Mengenprobe (Teil C081, E005.12/17), Oberflächenprüfung (Teil C082, E005.16), Störungsleitfaden (Teil C083, E005.21), Umzug von Bookitup (produktiv seit ca. 20.11.2026) | Offene Posten/Zähler-Import (C077), unabhängiges Sicherungsziel und Restore-Abnahme, vollständige Härtung und Mandantenprüfung (C079/C080), Migrationsprobe und Umstellung (C084), Release (C085) |

## 2. Qualitätsregeln

- Jeder Funktionscommit enthält passende Tests.
- Kein Commit darf die vorhandene Suite rot hinterlassen.
- Kritische Buchungs- und Finanzregeln werden zusätzlich mit Parallelitäts- und Negativtests geprüft.
- Milestone-Commits enthalten keine neuen Features, sondern nur Versionierung, Dokumentation und vollständig grüne Abnahmetests.
- Die genauen Coverage-Grenzen und Git-Regeln stehen in `AGENTS.md`.

## 3. Milestones

| Milestone                           | Ergebnis                                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| M0 – Walking Skeleton               | Projekt startet lokal reproduzierbar und besitzt CI, Datenbank und Testgrundlage                     |
| M1 – Minimaler interner MVP         | Kontakte, Events, Ressourcen, konfliktfreie Buchung, Kalender und ICS sind produktiv nutzbar         |
| M2 – Öffentliche Anfragen           | WordPress zeigt anonymisierte Verfügbarkeit und erzeugt lokale Anfragen/Vormerkungen                 |
| M3 – Kommunikation                  | Postfach, Zuordnung, Vorlagen, Entwürfe und geplante E-Mails funktionieren                           |
| M4 – Angebote und Rechnungen        | Produkte, Vorlagen, PDFs, Nummernkreise, Angebote, Rechnungen und Zahlungen funktionieren            |
| M5 – Verträge und Fragebögen        | Kunden können sichere Formulare ausfüllen und Verträge unterschreiben                                |
| M6 – Aufgaben und Erkenntnisse      | Relative To-dos, Absagegründe und einfache Auswertungen sind verfügbar                               |
| M7 – Migration und Produktionsreife | Relevante Bestandsdaten sind übernommen; Backup, Sicherheit, Leistung und Barrierearmut sind geprüft |

## 4. Commitfolge

### M0 – Walking Skeleton

| ID   | Commit                                                 | Inhalt                                                                                                                                                                                               | Tests/Abnahme                                                                                                       |
| ---- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| C001 | `docs: define product scope and delivery rules`        | Lastenheft, Konkurrenzinventar, AGENTS-Regeln, Commitplan und sichere Git-Allowlist                                                                                                                  | Links/Markdown prüfen; ausschließlich freigegebene Dateien sind trackbar                                            |
| C002 | `chore: initialize typescript workspace`               | pnpm-Workspace, gemeinsame TypeScript-Konfiguration, Verzeichnisstruktur für Admin, API, Worker, Gateway, Widget und Pakete                                                                          | Typecheck eines Minimalmoduls; Workspace-Install reproduzierbar                                                     |
| C003 | `chore: add formatting linting and commit checks`      | Prettier, ESLint, Commit-Konvention und lokale Prüfskripte                                                                                                                                           | Absichtlich fehlerhafte Fixture wird von jedem Gate erkannt                                                         |
| C004 | `test: establish unit integration and e2e harnesses`   | Vitest, disposable PostgreSQL-Testdatenbank, React-Komponententests und Playwright-Grundlage                                                                                                         | Je ein grüner Beispieltest pro Ebene                                                                                |
| C005 | `chore: add local docker compose environment`          | PostgreSQL, API, Worker und Admin; persistente Volumes, Healthchecks sowie automatisierbare tägliche Backup-/Restore-Skripte, Loopback-Bindung der Administration und dokumentierte TLS-Terminierung | Clean-start-Test; Container werden healthy; gesicherte Testdaten lassen sich in eine frische Umgebung zurückspielen |
| C006 | `ci: run quality gates on every push`                  | GitHub Actions für Format, Lint, Typen, Tests, Build und Coverage-Artefakte                                                                                                                          | CI läuft auf Repository-Branch vollständig grün                                                                     |
| C007 | `feat: add runtime configuration and health endpoints` | Validierte Umgebungsvariablen, strukturierte, von personenbezogenen Daten und Tokens bereinigte Logs, Readiness/Liveness und Build-Info                                                              | Fehlende Konfiguration stoppt sicher; Healthchecks unterscheiden DB/Worker-Zustand                                  |

### M1 – Minimaler interner MVP

| ID   | Commit                                                 | Inhalt                                                                                                                                                                                                                     | Tests/Abnahme                                                                                                                 |
| ---- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| C008 | `feat: add tenant and user persistence`                | Mandant, Benutzer, Membership und Grundschema mit `tenant_id` und mandantengebundenen Fremdschlüsseln                                                                                                                      | Migrationstest, Eindeutigkeit, tenant-gefilterte Repositories                                                                 |
| C009 | `feat: authenticate administrators with google oidc`   | Authorization-Code-Flow, sichere Session-Cookies, Logout und Callback, PKCE, CSRF-/Origin-Schutz für schreibende Admin-Routen                                                                                              | OIDC-Adaptertest, State/Nonce/Redirect-Angriffe, Sessionablauf                                                                |
| C010 | `feat: restrict login with an administrator allowlist` | Oberfläche und Regel für freigegebene Google-Konten; sicherer Erstkonto-Bootstrap über lokale Konfiguration; Sitzungswiderruf bei Sperre; letzter Admin vor Aussperrung geschützt; deaktivierter Notfallzugang vorbereitet | Nicht erlaubtes Konto abgewiesen; Erstkonto ohne offene Registrierung; Sperre widerruft Sitzungen; Änderung auditiert         |
| C011 | `feat: record append-only audit events`                | Auditlog für Anmeldung und spätere Fachaktionen                                                                                                                                                                            | Einträge unveränderbar; Tenantzugriff geprüft                                                                                 |
| C012 | `feat: manage event types packages and statuses`       | Konfigurationsoberflächen für Eventarten (fünf bestätigte Startwerte), Paketwerte und feste Status                                                                                                                         | CRUD-/Archivtests; historische Referenzen bleiben gültig                                                                      |
| C013 | `feat: manage cancellation reasons`                    | Konfigurierbare Absagegründe als Stammdaten                                                                                                                                                                                | Archivierung statt Löschung; tenant-isolierte API/UI                                                                          |
| C014 | `feat: manage resource master data`                    | FB1, FB2, Glamour- und Schwarzwald-Paket; Bestand, Kategorien, Sperrstatus und Puffer                                                                                                                                      | CRUD, Bestand ≥ 0, Archivregeln, synthetische Seeds                                                                           |
| C015 | `feat: manage product catalog`                         | Produkte, Preise, Steuer, Einheit, Aktivierung und Sortierung                                                                                                                                                              | Exakte Geldwerte, Archivierung und Validierung                                                                                |
| C016 | `feat: manage private and company contacts`            | Kontakt-CRUD, Firmen/Ansprechpartner, Suche, Eventbezüge, Archiv und offener Datenexport                                                                                                                                   | Normalisierung, Dublettenvorschlag, Tenantgrenzen, UI-Komponenten                                                             |
| C017 | `feat: manage reusable event locations`                | Location-CRUD und Suche                                                                                                                                                                                                    | Validierung, Archivierung, Eventreferenz bleibt bestehen                                                                      |
| C018 | `feat: create and edit events`                         | Eventmodell, Status, Art, Termin, Ort, Paket, Anfragequelle, Haupt-/weitere Kontakte und sanitizierte formatierte Notizen; Versionsprüfung gegen verlorene Änderungen                                                      | Zustands- und Validierungstests; vollständiger API/UI-Pfad                                                                    |
| C019 | `feat: add event list search and filters`              | Chronologische Liste, Suchtext, Zeitraum, Status, Art und Events ohne Datum; gemeinsame Suchnavigation zu Kontakten und Events                                                                                             | Filterkombinationen, URL-Zustand, leere/fehlerhafte Ansichten                                                                 |
| C020 | `feat: add event details and activity log`             | Gebündelte Eventakte und fachliches Logbuch                                                                                                                                                                                | Änderungen erzeugen korrekte unveränderbare Aktivitäten                                                                       |
| C021 | `feat: model resource holds and bookings`              | Reservierungszeitraum getrennt vom Event, Status Vormerkung/Gebucht/Blockiert, Pufferberechnung, Ablauf temporärer Vormerkungen und konsistente Statusübergänge gemäß docs/decisions.md                                    | Randgrenzen, beide DST-Wechsel, Zwei-Tage-Puffer, Storno-Freigabe und Ablauf bei ausgefallenem Worker                         |
| C022 | `feat: prevent overlapping confirmed reservations`     | PostgreSQL-Zeitbereiche und Exclusion Constraint pro physischer Ressourceneinheit/Mandant; Sperren nehmen am selben Konfliktschutz teil                                                                                    | Gleichzeitige Transaktionen; gleiche Box blockiert, FB1/FB2 parallel erlaubt                                                  |
| C023 | `feat: show availability and assign resources`         | Event-UI für Verfügbarkeit, Konflikte, Wechsel und Zubehör; manuelles Buchen ohne Vertrag; Terminverschiebung mit atomarer Neuprüfung                                                                                      | Komponenten- und API-Tests; atomare Zuweisung; alte Buchung bleibt bei Konflikt erhalten; konkurrierende Änderungen; Auditlog |
| C024 | `feat: add resource blocks for maintenance`            | Interne Sperren ohne Kundenauftrag                                                                                                                                                                                         | Sperre kollidiert mit Buchung; Freigabe und Historie geprüft                                                                  |
| C025 | `feat: add internal event and resource calendar`       | Tages-/Wochen-/Monatsansicht und Ressourcen-Zeitleiste                                                                                                                                                                     | Parallele Boxen, Puffer, Optionen und Konfliktfarben visuell/E2E geprüft                                                      |
| C026 | `feat: publish revocable ics calendar feeds`           | Gesamtfeed und Feeds pro Ressource; Tokenverwaltung, geschützter TLS-Zugriff aus Kalenderclients ohne Freigabe der Admin-API; optionaler ausgehender Feed-Abgleich zu einem getrennten Token-Endpunkt                      | RFC-nahe Parser-Tests, Update/Storno, keine ungewollten Datenfelder                                                           |
| C027 | `release: mark minimal internal mvp`                   | Version, Betriebsanleitung und M1-Abnahmetest; tägliche Sicherung und Restore geprüft; reale Nutzung erst nach Ressourcenabgleich, Zugriffsschutz und dokumentierter Datenübernahme                                        | Frische Installation; kompletter Kontakt→Event→FB1/FB2→Kalender→ICS-Pfad                                                      |

### M2 – Öffentliche Verfügbarkeit und Anfragen

| ID   | Commit                                              | Inhalt                                                                                                                                                                                                        | Tests/Abnahme                                                            |
| ---- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| C028 | `feat: define versioned public gateway protocol`    | Signierte Sync-Nachrichten, Idempotenzschlüssel und minimale öffentliche Datenverträge, Schlüsselrotation, Replay-Schutz, Payload-Limits und getrennte Endpunkte für anonymisierte und token-geschützte Daten | Contract-Tests beider Seiten; alte/ungültige Signaturen abgewiesen       |
| C029 | `feat: project anonymized availability snapshots`   | Lokale Projektion von Ressourcenständen ohne Kundendaten                                                                                                                                                      | Datenschutztest; Status-/Pufferänderungen erzeugen korrekte Deltas       |
| C030 | `feat: synchronize availability through the outbox` | Ausgehende, wiederholbare Übertragung mit Quittierung; Job-Leases, Crash-Recovery, Backoff und sichtbare endgültige Fehler                                                                                    | Netzfehler, Retry, Duplikat und Reihenfolge getestet                     |
| C031 | `feat: render the embeddable availability widget`   | Responsiver Monatskalender als Web Component                                                                                                                                                                  | Browser-/Theme-Isolation, Tastatur, Mobilansicht und visuelle Snapshots  |
| C032 | `feat: configure widget branding and labels`        | Farben, Schrift, Rundungen, Legende und öffentliche Statusregeln, erlaubte Einbettungsdomains sowie widerrufbare Widget-Kennungen (keine Geheimnisse)                                                         | Konfiguration wirkt ohne Neubuild; unsichere CSS-/HTML-Werte abgewehrt   |
| C033 | `feat: add wordpress shortcode integration`         | Minimales WordPress-Plugin, Script-Laden und Shortcode                                                                                                                                                        | WordPress-Integrationsfixture; Mehrfacheinbindung; Cache-Versionierung   |
| C034 | `feat: collect public availability inquiries`       | Datum, Paket, Zubehör, Kontakt, konfigurierbare Formularquellen/Feldzuordnung, Einwilligung und Spam-Schutz; serverseitige Prüfung der Snapshot-Aktualität; getrennte Eingangs- und Übernahmebestätigung      | Schema-, Rate-limit-, Honeypot- und Consent-Tests                        |
| C035 | `feat: import inquiries and create temporary holds` | Ausgehendes Abholen, Dublettenschutz, Eventanlage und lokale Vormerkung mit Ablauf; verschlüsselte Zwischenablage im Gateway, Quittierung und befristete Löschung                                             | At-least-once-Zustellung, doppelte Anfrage, inzwischen belegte Ressource |
| C036 | `feat: degrade safely when availability is stale`   | Aktualitätsanzeige, keine Zusage bei Störung, verständliche Alternativen; Versionen verhindern Rücksprünge, Aktualisierung binnen 60 Sekunden im Normalbetrieb                                                | Gateway offline, verspätete Snapshots und Race-Condition E2E             |
| C037 | `release: mark public inquiry milestone`            | M2-Dokumentation und vollständiger WordPress→lokales Event-Abnahmetest                                                                                                                                        | Öffentlicher Test enthält keinerlei Bestandskundendaten                  |

### M3 – E-Mail und Kommunikation

| ID   | Commit                                              | Inhalt                                                                                                                                     | Tests/Abnahme                                                                                                            |
| ---- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| C038 | `feat: add secure local file storage`               | Storage-Adapter, Metadaten, Limits, MIME-Prüfung, verpflichtende Quarantäne und Scan-Freigabe, unveränderbare Dateiversionen               | Traversal, falscher MIME-Typ, Größe, Tenantzugriff, Ersetzen und Scanner-Ausfall ohne Dateifreigabe                      |
| C039 | `feat: send email through configurable smtp`        | SMTP-Konfiguration, Signatur, Anhänge und Outbox                                                                                           | Fake-SMTP, TLS-Fehler und Retry vor Übergabe; unklarer SMTP-Ausgang wird sichtbar angehalten statt blind erneut gesendet |
| C040 | `feat: synchronize mailbox messages through imap`   | IMAP-Polling/Idle, Ordner, UIDVALIDITY/UID-Cursor und Umschaltgrenze ohne historische Nachrichtenimporte                                   | Fake-IMAP, Reconnect, Duplikate, gelöschte/verschobene Nachrichten                                                       |
| C041 | `feat: associate messages with contacts and events` | Automatische Vorschläge und manuelle Korrektur                                                                                             | Absender-/Thread-/Referenzfälle und falsche Zuordnung                                                                    |
| C042 | `feat: add inbox and event conversation views`      | Posteingang, unerledigt, gesendet, Entwürfe, geplant, Fehler, Papierkorb                                                                   | Listen-/Statusaktionen, Tenant- und Berechtigungstests                                                                   |
| C043 | `feat: manage email templates and placeholders`     | Vorlagen, elf Ausgangstypen, Platzhalter und Standardanhänge                                                                               | Fehlende Werte, Escaping, Vorschau und Archivierung                                                                      |
| C044 | `feat: compose drafts replies and attachments`      | Editor, Antworten, Weiterleiten und Dateibibliothek                                                                                        | Header/Threading, Uploadgrenzen, XSS und Entwurfserhalt                                                                  |
| C045 | `feat: schedule email delivery and follow ups`      | Geplanter Versand und zwei feste Regeln für interne Erinnerungen (offen/erledigt/verworfen); Kunden-Nachfassmails nur ausdrücklich geplant | Uhrzeit/Zeitzone, Reaktion stoppt Erinnerung; keine doppelten Jobs; unklarer Versand wird angehalten                     |
| C046 | `release: mark communication milestone`             | M3-Abnahme und Betriebsdokumentation                                                                                                       | Anfrage→Antwort→Zuordnung→Follow-up vollständig E2E                                                                      |

### M4 – Angebote, Rechnungen und Zahlungen

| ID   | Commit                                           | Inhalt                                                                                                                                  | Tests/Abnahme                                                      |
| ---- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| C047 | `feat: manage document templates`                | Vorlagentexte, Produktpositionen, Platzhalter und Versionen                                                                             | Rendering, Archivierung, alte Version unverändert                  |
| C048 | `feat: configure branded document layouts`       | Logo, Farben, Schrift, Absender, Seitenzahlen und Vorschau                                                                              | Deterministischer HTML-/Visual-Snapshot                            |
| C049 | `feat: render immutable pdf documents`           | Chromium-PDF, Inhalts-Hash und dauerhafte Artefakte                                                                                     | PDF parsebar, Fonts stabil, Hash ändert sich nur bei Inhalt        |
| C050 | `feat: allocate atomic document numbers`         | Getrennte Nummernkreise mit Jahr/Monat/Tag/Sequenz und unverbindlicher Nummernvorschau                                                  | Parallelität, Rollback, führende Nullen und keine Wiederverwendung |
| C051 | `feat: create and finalize offers`               | Positionen, Rabatt, Steuer, konfigurierbare Gültigkeit (Standard 14 Tage) und Status                                                    | Geld-/Steuerbranches, Ablauf, finale Version unveränderbar         |
| C052 | `feat: record offer acceptance by channel`       | E-Mail, Telefon, PDF oder Sonstiges mit Zeitpunkt/Notiz                                                                                 | Zustandsübergänge und optionaler Anhang                            |
| C053 | `feat: convert offers to order confirmations`    | Übernahme ohne Neueingabe                                                                                                               | Positions-/Summengleichheit und unabhängige Finalisierung          |
| C054 | `feat: create invoices deposits and corrections` | Rechnung, Anzahlung, Schlussrechnung und Korrektur                                                                                      | Pflichtangaben, Steuer, Verrechnung, Storno und Unveränderbarkeit  |
| C055 | `feat: record payments and outstanding balances` | Zahlungen, Teilzahlung, bezahlt/überfällig und CSV-Export inklusive Dokumentmetadaten; Schutz vor Tabellenformeln in allen CSV-Exporten | Über-/Teilzahlung, Datum, Korrektur und exakte Salden              |
| C056 | `release: mark commercial documents milestone`   | M4-Abnahme und Dokumentationsstand                                                                                                      | Angebot→Annahme→Anzahlung→Schlussrechnung→Zahlung E2E              |

### M5 – Online-Verträge und Fragebögen

| ID   | Commit                                            | Inhalt                                                                                                                                                                     | Tests/Abnahme                                                                                                                 |
| ---- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| C057 | `feat: manage versioned contract templates`       | Vertragsbausteine, Felder, Bestätigungen, Sichtbarkeit und Sperrregeln                                                                                                     | Schema-/Versions-/Archivtests; Rich-Text-Sanitizing                                                                           |
| C058 | `feat: issue secure public contract links`        | Gehashte Tokens, Ablauf, Widerruf, Prefill und Autosave; ausgehender Abgleich persönlicher Vertragsinstanzen, befristete Gateway-Aufbewahrung und sichere Offline-Zustände | Token-Raten, fremder Tenant, Ablauf, Replay und Zwischenspeichern                                                             |
| C059 | `feat: validate and capture contract signatures`  | Pflichtfelder, Einwilligungen und Unterschrift                                                                                                                             | Fehlende/gefälschte Felder, mobile Eingabe und Abschluss nur einmal                                                           |
| C060 | `feat: finalize signed contracts and evidence`    | Unveränderbares PDF, Dokumenthash, Nachweisprotokoll und Versand erst nach verbindlichem Abschluss; wiederanlaufbare PDF-Bereitstellung gemäß docs/decisions.md            | Manipulationserkennung, Vorlagenversion und deterministische Artefakte                                                        |
| C061 | `feat: confirm resources after contract signing`  | Lokaler atomarer Abschluss nach ausgehend abgeholtem Signaturauftrag; Gateway meldet bis zur Quittierung nur ausstehend, erneute Ressourcenprüfung, Status Gebucht         | Zwei parallele Signaturen auf letzte Box; Offline, Crash, verlorene Quittierung und Replay; sicherer Abbruch ohne Widerspruch |
| C062 | `feat: remind customers about unsigned contracts` | Konfigurierbare Erinnerung und Stop nach Abschluss/Widerruf                                                                                                                | Zeitsteuerung, Retry und kein Versand nach Abschluss                                                                          |
| C063 | `feat: manage questionnaire templates`            | Feldtypen, Sortierung, Uploadregeln und Feldmapping                                                                                                                        | Schema, Archivierung, sichere Konfiguration                                                                                   |
| C064 | `feat: collect fotobox questionnaire responses`   | Sicherer Link, Prefill, Autosave, Abgabe und Eventanzeige                                                                                                                  | Mobil-E2E, Uploadschutz, Tenanttrennung und Logbuch                                                                           |
| C065 | `feat: map questionnaire answers into event data` | Kontrollierte Übernahme und Korrekturfreigabe                                                                                                                              | Konflikt mit intern geänderten Daten, Audit und Wiederöffnung                                                                 |
| C066 | `release: mark customer forms milestone`          | M5-Abnahme und rechtliche Prüfliste                                                                                                                                        | Angebot→Vertrag→Signatur→Buchung→Fragebogen vollständig E2E                                                                   |

### M6 – To-dos und Absagegründe

| ID   | Commit                                            | Inhalt                                                                    | Tests/Abnahme                                                              |
| ---- | ------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| C067 | `feat: manage event and general tasks`            | Offen/erledigt/verworfen, Fälligkeit und Übersichten                      | Überfällig, Filter, Eventbezug und Audit                                   |
| C068 | `feat: manage relative task templates`            | Mehrere Aufgaben, Anker Anfrage/Buchung/Event, Vor-/Nachlauf und Filter   | Relative Datumsberechnung über DST/Zeitzonen und Pakete                    |
| C069 | `feat: instantiate and reschedule relative tasks` | Automatische/manuelle Anwendung und Vorschau bei Datumsänderung           | Keine Duplikate, erledigte Tasks bleiben, offene werden korrekt verschoben |
| C070 | `feat: notify about due and overdue tasks`        | E-Mail-/Browserhinweise                                                   | Debounce, Zeitzone, erledigte/verworfene Aufgaben stoppen Meldung          |
| C071 | `feat: capture cancellation reasons on events`    | Pflichtauswahl oder bewusst unbekannt; Notiz und Trennung der Absagearten | Statusübergänge, archivierte Gründe und bestehende Events                  |
| C072 | `feat: report cancellation reasons`               | Zeitraum, Anteil, Eventart, Quelle, Paket und CSV                         | Aggregations-/Tenanttests und nachvollziehbare Prozentwerte                |
| C073 | `release: mark operations insight milestone`      | M6-Abnahmetests und Dokumentation                                         | Aufgabe relativ verschoben; Absage korrekt ausgewertet                     |

### M7 – Migration, Sicherheit und Produktionsreife

| ID   | Commit                                                   | Inhalt                                                                                                                                                                                                                         | Tests/Abnahme                                                                |
| ---- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| C074 | `feat: import contacts with duplicate reporting`         | Bookitup-Import, Dry-run und Fehlerbericht; Auskunftsexport und dokumentierte Lösch-/Anonymisierungsvorgänge mit Aufbewahrungssperren                                                                                          | Zeichensätze, Firmen, Dubletten, Wiederholung und Rollback                   |
| C075 | `feat: import events and master data`                    | Aktive/zukünftige Events, Arten, Pakete, Produkte, Locations und Notizen; Export von Events/Produkten; Übernahme von E-Mail-/Dokumentvorlagen, Logo, Gestaltung, Signatur und acht Standarddateien über die vorhandenen Module | Referenzintegrität, Statusmapping und Wiederanlauf                           |
| C076 | `feat: reconcile resource assignments before cutover`    | Manuelle Prüfliste für FB1/FB2 und Zubehör                                                                                                                                                                                     | Jeder gebuchte Zukunftstermin konfliktfrei oder explizit blockiert           |
| C077 | `feat: import open commercial balances and counters`     | Offene Vorgänge und nächste Nummern; keine Altarchive/E-Mails; Originalnummern und unveränderbare Originalbelege offener Vorgänge erhalten, keine Neuausstellung                                                               | Summenkontrolle, Nummernüberschneidung und Dry-run-Bericht                   |
| C078 | `ops: automate encrypted backup and restore`             | PostgreSQL- und Dateisicherung, Rotation und Restore-Befehl                                                                                                                                                                    | Vollständiger Restore in frische Umgebung mit Prüfsummen                     |
| C079 | `security: harden public and administrative endpoints`   | Modulübergreifende Nachprüfung der bereits bei Einführung verpflichtenden Security Header, CSRF, Rate-Limits, Uploadscan, Tokenrotation und Dependency Audits                                                                  | Automatisierte Missbrauchs-/Autorisierungsfälle und Security-Scan            |
| C080 | `test: verify tenant isolation across all modules`       | Systematische Negativsuite für späteren Mehrmandantenbetrieb                                                                                                                                                                   | Kein Zugriff über IDs, Suche, Dateien, Jobs, Exporte oder öffentliche Tokens |
| C081 | `perf: validate production data volumes and concurrency` | Lasttests für Listen, Mail, Widget und gleichzeitige Reservierung                                                                                                                                                              | Definierte Antwortzeiten und keine Doppelbuchung unter Last                  |
| C082 | `a11y: audit administrative and public workflows`        | Tastatur, Fokus, Kontrast, Labels und Screenreader-Grundlagen                                                                                                                                                                  | Automatisierte axe-Prüfung plus dokumentierte manuelle Checks                |
| C083 | `ops: document update rollback and incident procedures`  | Betriebshandbuch, Updates, Rollback nur bei kompatiblem Schema, sonst getestete Wiederherstellung; OAuth-/Mail-/Gateway-Ausfall                                                                                                | Dry-run der Verfahren auf Testinstallation                                   |
| C084 | `test: rehearse migration and production cutover`        | Vollständiger Probelauf mit synthetischem Export und Delta-Verfahren; echte Exporte ausschließlich lokal und ignoriert                                                                                                         | Mengen-/Summen-/Ressourcenabgleich vollständig grün                          |
| C085 | `release: publish the first production-ready version`    | Changelog, versionierte Images, Prüfsummen und finale Abnahme                                                                                                                                                                  | Gesamte Suite, Clean install, Restore und Kernprozess vollständig grün       |

## 5. Definition des minimalen MVP nach C027

Der erste bewusst minimale Nutzwert ist erreicht, wenn:

1. der Inhaber sich mit dem gewählten Anmeldeverfahren anmelden kann,
2. Eventarten, Pakete, Produkte und Ressourcen konfigurierbar sind,
3. Kontakte und Events manuell verwaltet werden können,
4. FB1 und FB2 sowie einmaliges Zubehör mit zwei Tagen Puffer disponiert werden,
5. die Datenbank gleichzeitige Doppelbuchungen verhindert,
6. Kalender und Ressourcenansicht die Belegung verständlich zeigen,
7. ein widerrufbarer ICS-Feed auf dem Smartphone funktioniert,
8. Auditlog, Backup-Grundlage und automatisierte Tests vorhanden sind.

Dieser Stand ersetzt noch nicht bookitup vollständig, ist aber bereits als verlässliche interne Disposition nutzbar. Für die frühere Ablösung sind zusätzlich die vorgezogenen Archiv-, Migrations-, Ersatzprozess- und Betriebsabnahmen aus dem [Ausstiegsplan](docs/bookitup-exit.md) erforderlich. Jede spätere Phase fügt einen fachlichen Bereich hinzu.

## 6. Release- und Push-Regel

- Nach jedem Commit: vollständige relevante Tests, explizite Staging-Prüfung, Commit und sofortiger Push.
- Nach jedem Milestone: komplette Testsuite, E2E-Abnahme, aktualisierte Dokumentation und ein versionierter Tag.
- Kein Milestone wird durch Überspringen eines fehlgeschlagenen Tests abgeschlossen.
- Der konfigurierte Remote ist `https://github.com/gcode-de/auftragskompass.git`; Sichtbarkeit und Repository-Einstellungen werden nicht beiläufig geändert.

- [x] **BACKLOG-01 — `docs: prioritize observed parity gaps`**: Belegte und noch zu verifizierende UI-, Funktions- und Betriebsbefunde mit Quellen und Evidenzgrenzen sammeln; UI-Angleichung vor späteren Fehlerbehebungen priorisieren.

- [x] **BACKLOG-02 — `docs: record local verification limitations`**: Beobachtete Last- und Zeitgrenzen im Backlog festhalten, ohne eine Ursache als bewiesen auszugeben oder Testregeln abzuschwächen.

- [x] **H020-F01 — `fix: allow larger GitHub compare responses`**: Nur Compare-Antworten bis 5 MiB erlauben, Größenfehler sicher kategorisieren. Abnahme durch Grenzwert- und Fehlertests.
