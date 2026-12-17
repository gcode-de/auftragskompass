# Übergabeprompt für AuftragsKompass

**Beginne hier.** Du übernimmst die Vereinfachung einer bestehenden deutschsprachigen Verwaltungs-App. Lies diesen Text als Arbeitsauftrag. Arbeite ausschließlich auf `codex/kompass-vereinfachen` und der getrennten [Stage](https://app-stage.fotobox-bw.de/). Starte mit **Nr. 23**, sofern sie im aktuellen Plan noch offen ist. Bearbeite genau einen nummerierten Schritt gleichzeitig. Die folgenden Vorschläge sind Zielbilder. Kennzeichne offene Fachentscheidungen und frage vor extern wirksamen Änderungen nach. Keine automatische Veröffentlichung auf Live.

## Ausgangslage am 17.12.2026

- `main` und Live waren auf `a7265e5`. Die 22 darauffolgenden Commits bis `bbac1e6` liegen auf dem Arbeitsbranch. Diese Übergabe ist ein zusätzlicher Dokumentationscommit. Stage-Admin läuft auf `bbac1e6`, Stage-API auf `265198e`. Die letzte Änderung war rein im Frontend. Keine separate Mailzustellung auf Stage voraussetzen.
- Zuletzt lokal 2.884 Anwendungstests, 124 Chromium-Tests und drei Betriebstests bestanden. In GitHub Actions überschritt der große Chromium-Test in `tests/e2e/auth.spec.ts` vereinzelt die 2-s-Grenze. Prüfe den aktuellen Lauf und das konkrete Messresultat. Keine Schwelle lockern oder Tests überspringen.
- Frühere Branches sind bereinigt. Lass bestehende Stashes, fremde Worktrees, unversionierte Dateien und private Unterlagen unberührt. Keine Kundendaten in Ausgaben, Fixtures oder Commits. Nutze ausschließlich fiktive Testdaten. Die Stage kann echte Daten enthalten. Dort nur angemeldete Leseprüfungen, keine Teständerungen, Nachrichten, Freigaben oder Buchungen.
- Prüfe zuerst `git status -sb`, `git fetch origin`, `git log -5 --oneline`, `git branch -vv`, CI, Stage-Versionen und vorhandene Tests. Lies [AGENTS.md](../AGENTS.md), [Projektübergabe](handoff.md), [Plan](../IMPLEMENTATION_PLAN.md), [Lastenheft](../Lastenheft_Fotobox-Verwaltung_MVP.md), [Parität und Beleggrenzen](bookitup-parity/README.md) mit passendem Ticket sowie [Designregeln](../apps/admin/DESIGN.md). Alte Statusangaben sind Momentaufnahmen. Diese Datei enthält die verbleibenden Ziele unabhängig von temporären Dateien oder Chatverlauf.

## Werkzeuge und Gestaltung

Prüfe die installierten Skills des jeweiligen Clients, auf dem bisherigen Mac unter `~/.codex/skills/`. Fehlt einer, installiere ihn mit dem Skill-Installer des Clients aus der verifizierten Originalquelle oder übernimm die vorhandene lokale Version mitsamt Referenzdateien. Ist die Quelle unklar, frage nach dem Original. Prüfe die Installation, kündige die erste Verwendung an und lies die jeweilige `SKILL.md`. Nutze die Skills bei Planung, Umsetzung und Review.

- **Ponytail** (`ponytail`, full) für die kleinste vollständige Lösung mit Tests. **Impeccable** (`impeccable`) für Oberfläche, abschließende Sichtprüfung und Designdokumentation.
- **emil-design-eng** für Bedienung und Feinschliff. **animate** bei Bewegung, reduzierte Bewegung respektieren. **design-taste-frontend** (`taste-skill`) nur innerhalb seines Geltungsbereichs. Die bestehende Admin-App bleibt im vorhandenen Designsystem.
- **reverse-engineer-anything** (REA) für neue Bookitup-Vergleiche. Prüfe die tatsächliche Tool-Verfügbarkeit. Browserbeobachtungen allein sind kein REA-Nachweis.

Im Büro werden Anfragen und Events bearbeitet, unterwegs werden Informationen schnell geprüft und geändert. Häufigstes Ziel direkt am Objekt, seltene Aktionen unter „Mehr“ oder in ausklappbaren Details. Nutze vorhandene Dialoge, Formulare, Buttons, Abstände und Farbvariablen. Keine zusätzlichen Übersichtsseiten für einzelne Aktionen. Zeige die entscheidenden Unterschiede zuerst, z. B. Datum und Ort bei gleichnamigen Events. Eine klare Hauptaktion, konkrete deutsche Verben, verständliche Leer-, Lade-, Fehler- und Erfolgszustände. Eingaben bei Fehlern bewahren. Keine stillen Fachentscheidungen.

Kontrolliere bei 320, 390 und 1440 px mit echten Chromium-Screenshots und synthetischen Daten. Prüfe auch lange Namen, fehlende Werte, Touch, Tab-Reihenfolge, Escape, Fokus nach Schließen, Browser-Zurück und zugängliche Beschriftungen. Kein horizontales Scrollen, keine buchstabenweise umgebrochenen Titel, keine verdeckten Aktionen. Prüfe die Bilder selbst. Ein grüner Breitentest allein hat bereits einen vertikal umgebrochenen Titel übersehen.

## Bereits auf Stage verfügbar

- 01 · Verfügbarkeit verständlich halten
- 02 · Alle Boxen vergleichen und direkt speichern
- 03 · Passende Einheiten vorschlagen
- 04 · Dateien direkt am Event ablegen
- 05 · Mehrere Anhänge auf einmal wählen
- 06 · Uploadfehler pro Datei beheben
- 07 · Anhänge auch beim Antworten im Postfach
- 08 · Nachrichten prüfen und sicher senden
- 09 · Nicht zugeordnete Nachrichten zusammenführen
- 10 · Zustellfehler mit nächstem Schritt zeigen
- 11 · Anfrage in einem Arbeitsgang prüfen
- 12 · Einen nächsten Schritt pro Event anbieten
- 13 · Kontakte ohne Mehrfachauswahlliste hinzufügen
- 14 · Speicherzustand dort zeigen, wo man tippt
- 15 · Terminwechsel vorab prüfen
- 16 · Reservierungsfrist und Rückruf zusammen planen
- 17 · Vom Angebot zum passenden Folgebeleg
- 18 · Speichern und Vorschau in einem Schritt
- 19 · Zahlung und Restbetrag vor Abschluss prüfen
- 20 · Offene Posten direkt bearbeiten
- 21 · Rückruf direkt verschieben
- 22 · Lange Abläufe als Schrittübersicht bearbeiten

Bewahre diese Grenzen. Ressourcen nur aus verknüpften Positionen oder bewusster Produktwahl vorschlagen. Ein Website-Wunsch ist keine bestätigte Auswahl. Verknüpfungen mit fiktiven Daten testen. Im Postfach vorhandene Eventdateien und finale Belege auswählen. Kein lokaler Direktupload dort ohne Dateiprüfung. Bei neuen Mails reicht die Absenderadresse allein nie für eine automatische Eventzuordnung. Eindeutige Antwortreferenzen bleiben erhalten. Bei unklarer Zustellung kein automatischer Neuversand. Ein fehlender interner Eintrag unter „Gesendet“ beweist keinen Fehlschlag.

## Offene Vorschläge in Arbeitsreihenfolge

Die Nummern 23–35 bezeichnen die UX-Prüfung. Die nächste freie Plannummer war DESIGN-58. Prüfe vor jedem Schritt den aktuellen Plan. Dateinamen beziehen sich auf `apps/admin/src/`, Fachlogik auf `packages/core/src/`. Prüfe vorab, welche Teile bereits funktionieren. Übernimm vorhandene Berechtigungen und serverseitige Regeln.

### 23 · Telefonabsprachen in eine Aufgabe überführen

**Ziel.** Direkt aus einer Notiz oder Nachricht „Als Aufgabe“ öffnen. Event, kurzer Titel und Quellenverweis sind vorbelegt. Fälligkeit bewusst wählen.

**Bedienung und Prüfung.** Im Aktionsmenü der Notiz oder Mail öffnet „Als Aufgabe“ den bestehenden Aufgabendialog. Zeige Quelle und Event über Titel und Fälligkeit. Erst „Aufgabe anlegen“ speichert. Danach „Zur Aufgabe“ und dort „Zur Quelle“. Bei fehlendem Event gezielt nachfragen. Teste Abbruch, Doppelklick, fehlende Berechtigung und gelöschte Quelle. Ein zweiter bewusster Auftrag bleibt möglich.

**Abnahme.** Keine erneute Suche nach dem Event. Die Aufgabe bleibt zur ursprünglichen Absprache zurückverfolgbar. Keine komplette private Nachricht in die Aufgabenliste kopieren. Keine Termine aus Vermutungen ableiten.

**Einstieg.** `EventNotes.tsx`, `Tasks.tsx`

### 24 · Abholung, Lieferung und Rückgabe getrennt führen

**Ziel.** Einen Logistikabschnitt mit vereinbarten Zeitfenstern, Ort, Kontakt und Zubehör anbieten. Abweichungen zur Ressourcenbelegung kenntlich machen.

**Bedienung und Prüfung.** Zeige nur vereinbarte Arten als chronologische Zeilen mit Datum, Zeitfenster und Ort. Aufklappen zeigt Ansprechpartner und Zubehörcheckliste. Kennzeichne fehlende Angaben und Konflikte in Textform. Prüfe Übernachtung, Zeitzone, geändertes Zeitfenster und unterschiedliche Orte. Vor neuen Datenfeldern Fachmodell und Bedeutung von „erledigt“ klären.

**Abnahme.** Am Handy sind Übergabe, Rückgabe und fehlendes Zubehör aus einer Ansicht prüfbar. Neue Fachdaten erforderlich. Ein logistischer Termin verschiebt keine bestätigte Reservierung ohne bewusste Prüfung.

**Einstieg.** `ResourceAssignments.tsx`, `EventLocationDialog.tsx`

### 25 · Drucklayout bis zur Freigabe verfolgen

**Ziel.** Nur bei Bedarf Version, letzte Freigabe und „auf Gerät geprüft“ gemeinsam zeigen. Korrekturen als neue Version mit eigener Freigabe anlegen.

**Bedienung und Prüfung.** Im Event zuerst aktiven Dateinamen mit Version, Freigabe und Gerätestand zeigen. Ältere Versionen unter „Verlauf“. Nach neuer Datei muss „Freigabe ausstehend“ sichtbar sein. Prüfe V1 freigegeben und installiert, V2 hochgeladen und noch ungeprüft. Keine Freigabe stellvertretend erfinden.

**Abnahme.** Am Veranstaltungstag ist eindeutig, welche Datei zuletzt freigegeben und welche tatsächlich aufgespielt wurde. Eine vorhandene Datei oder ältere Freigabe gilt niemals automatisch als Freigabe der nächsten Version.

**Einstieg.** `EventPrintLayout.tsx`, `EventOrderFolder.tsx`

### 26 · Kundenportal und Gästegalerie klar trennen

**Ziel.** Vor dem Kopieren sichtbar „Für Auftraggeber“ oder „Für Gäste“ mit Inhaltsarten, Freigabestand und Ablaufdatum nennen. Sichere Vorschau vor dem Teilen anbieten.

**Bedienung und Prüfung.** Zwei getrennte Zeilen mit Publikum zuerst. Zeige „Vorschau“ und nur bei gültigem Zugriff „Link kopieren“. Teste Rollen, Sperre und Ablauf auch serverseitig. In der Gästeansicht dürfen keine Verträge oder Rechnungen erscheinen.

**Abnahme.** Anhand eines Blicks das richtige Publikum erkennen. Gesperrte oder abgelaufene Links sind keine Kopieroption. Keine automatische Freigabe, keine vertraulichen URLs im Verlauf des Berichts. Folgen von Sperren und Erneuern konkret benennen.

**Einstieg.** `EventPortal.tsx`, `EventGuestGallery.tsx`, `EventPhotoRelease.tsx`

### 27 · Auftragsordner auffindbar machen

**Ziel.** Für berechtigte Buchungen „Wird vorbereitet“, „Erneut prüfen“ oder den kopierbaren Pfad anbieten. NAS, Bibliothek und Kundenfreigabe unterscheiden.

**Bedienung und Prüfung.** Zeige genau eine passende Aktion zum aktuellen Zustand. Bei Netzfehler „Status unbekannt“ mit „Erneut prüfen“. Prüfe fehlende Berechtigung, ausstehende Bereitstellung, Wiederholung und kopierbaren Pfad. Wiederholen darf keinen zweiten Ordner erzeugen.

**Abnahme.** Bei einem Ladefehler ist ein erneuter Versuch im Event möglich. Manuelles Abschreiben entfällt. „Noch nicht erstellt“ darf nur bei bestätigtem Zustand angezeigt werden. Keine internen Pfade an Gäste ausgeben.

**Einstieg.** `EventOrderFolder.tsx`

### 28 · Kalender und Sperrzeiten verbinden

**Ziel.** Aus einer Einheit am gewählten Tag „Sperrzeit vorbereiten“ mit übernommenem Zeitraum, Grund und Vorschau auf Konflikte öffnen. Rückkehr zu Datum und Ansicht.

**Bedienung und Prüfung.** Öffne aus dem Kalender den vorhandenen Sperrzeitdialog mit editierbarem Zeitraum. Konflikte direkt am Zeitraum aufführen. Erst „Sperrzeit speichern“ schreibt. Prüfe parallele Buchung zwischen Vorschau und Speichern, Randzeiten und unveränderte Kalenderposition bei Abbruch.

**Abnahme.** Keine erneute Eingabe von Einheit und Datum. Überlappungen vor dem Speichern erklären. Kein Drag-and-drop mit sofortiger Umbuchung. Alternative per Tastatur und Touch. Bereits gebuchte Einsätze schützen.

**Einstieg.** `CalendarPanel.tsx`, `ResourceBlocks.tsx`, `ResourceRecord.tsx`

### 29 · Folgen von Archivieren, Löschen und Wiederherstellen zeigen

**Ziel.** Pro Aktion nennen, was erhalten bleibt, was entfällt und welcher Folgeschritt nötig ist. Nach Wiederherstellung „Ressourcen prüfen“ anbieten. Bei genutzten Produkten direkt „Archivieren“ anbieten.

**Bedienung und Prüfung.** Seltene Aktionen ins Kontextmenü. Verwende präzise Verben wie „Vom Event entfernen“, „Archivieren“ und „Wiederherstellen“. Zeige im Dialog den betroffenen Eintrag, konkrete Folgen und eine sichere Abbruchaktion. Prüfe auch das Verhalten bei Abhängigkeiten und Schreibfehlern.

**Abnahme.** Drei Fälle getrennt testen. Nur vom Event lösen, global archivieren, Event wiederherstellen und neu disponieren. Rückgängig nur bei tatsächlich reversiblen Aktionen. Keine Wiederbelegung, kein Löschen finaler Dokumente.

**Einstieg.** `EventDetails.tsx`, `EventPanel.tsx`, `ProductPanel.tsx`, `LibraryFiles.tsx`

### 30 · Produkte und Reservierungsregeln gemeinsam prüfen

**Ziel.** Beim Produkt „Reserviert bei …“ mit verknüpfter Ressource und Menge zeigen. Eine Beispielposition simulieren und auf unverknüpfte Leistungen hinweisen.

**Bedienung und Prüfung.** Direkt neben der Produktverknüpfung eine lesbare Regel und „Beispiel prüfen“. Ergebnis nach benötigter Menge, möglichen Einheiten und offenen Entscheidungen gliedern. Verwende dieselbe Fachlogik wie bei der echten Belegung. Prüfe Menge 2 bei nur einer freien Einheit.

**Abnahme.** Vor dem Angebot ist klar, welche Position welche Box reservieren würde und welche optional bleibt. Simulation ohne Buchung. Mengen, deaktivierte Einheiten und manuelle Zuweisungen berücksichtigen.

**Einstieg.** `ProductPanel.tsx`, `ResourceLinks.tsx`, `ResourceSettingsPanel.tsx`, `resource-auto.ts`

### 31 · Formularänderungen vor Veröffentlichung vergleichen

**Ziel.** Geänderte Pflichtfelder, Bedingungen und Zuordnungen zusammenfassen. Mit einem fiktiven Beispiel den Weg bis zur Eventübernahme zeigen.

**Bedienung und Prüfung.** Vor der Veröffentlichung eine kurze Änderungsliste und aufklappbare Beispieldaten zeigen. Ordne jeder Beispielantwort ihr Zielfeld zu oder markiere „Nur im Original“. Prüfe versteckte Pflichtfelder, geänderte Bedingungen, Abbruch und unveränderte Live-Version.

**Abnahme.** Für ein neues Feld wird erkennbar, ob es im Event nutzbar oder nur im Original sichtbar ist. Testdaten dürfen keine echte Anfrage, Mail oder Reservierung auslösen. Veröffentlichung bleibt eine eigene Entscheidung.

**Einstieg.** `InquiryFormsPanel.tsx`, `InquiryLayoutBuilder.tsx`, `WebsiteInquiry.tsx`

### 32 · Einstellungen nach Aufgabe führen

**Ziel.** Treffer um konkrete Ziele wie Absenderlogo, Mailkonten, Signaturen, Fristen, Nummernkreise oder Steuersatz ergänzen. Zielüberschrift ansteuern und fokussieren.

**Bedienung und Prüfung.** Erweitere die vorhandene Einstellungssuche mit Synonymen und Abschnittszielen. Zeige pro Treffer Ziel und Bereich. Teste Tastaturauswahl, direkte URL, Rücksprung, ungespeicherte Änderung und einen Begriff ohne Treffer.

**Abnahme.** Nach der Suche ist der passende Abschnitt sichtbar. Zurück führt an dieselbe Stelle im vorherigen Formular. Ungesicherte Änderungen und bestehende URLs respektieren. Nur bekannte Einstellungsbegriffe durchsuchen.

**Einstieg.** `Navigation.tsx`, `DocumentLayoutPanel.tsx`, `MailAccountSettingsPanel.tsx`

### 33 · Import und Export eindeutig abgrenzen

**Ziel.** Vor dem Export den tatsächlichen Umfang nennen. Importfehler nach Ursache gruppieren und direkt zur betroffenen Zeile führen. Nach Übernahme die Ressourcenprüfliste öffnen lassen.

**Bedienung und Prüfung.** Direkt am Exportknopf Umfang und Zahl nennen, soweit sicher bekannt. Beim Import Fehlergruppen mit Anzahl, Zeile und Korrekturweg. Prüfe gefilterte Ansicht, ungültige Zeilen, Abbruch und Verbindungsabbruch nach Übernahme. Kein stiller zweiter Import.

**Abnahme.** Ein Filter darf nicht den Eindruck erwecken, nur Treffer würden exportiert. Bei unklarer Übernahme zunächst abgleichen. Keine zusätzlichen personenbezogenen Daten in Protokollen. Keine erneute Übernahme nur wegen eines Ladefehlers.

**Einstieg.** `ImportPanel.tsx`, `ExportPanel.tsx`, `ContactPanel.tsx`

### 34 · Zugriff und Linkwechsel mit Wirkung erklären

**Ziel.** Vor dem Bestätigen Ziel, Wirkung und nächste nötige Handlung benennen. Nach Erneuern neuen Link gezielt kopieren, abgelösten Link als ungültig markieren.

**Bedienung und Prüfung.** Zeige betroffenen Zugang oder Kalender, Konsequenz und Folgeschritt im Bestätigungsdialog. Erst nach Erfolg den neuen Stand zeigen. Prüfe alten und neuen Zugang, Fehler und Abbruch. Keine Tokens in Logs, Screenshots oder URLs von Berichten.

**Abnahme.** Der Betreiber kann vor dem Klick sagen, wessen Zugriff endet und ob eine erneute Einrichtung nötig ist. Keine automatische Weitergabe. Heruntergeladene Kalendereinträge lassen sich nicht durch Widerruf zurückholen.

**Einstieg.** `AccessPanel.tsx`, `CalendarFeedsPanel.tsx`, `PasswordPanel.tsx`

### 35 · Letzten Arbeitskontext erhalten

**Ziel.** Für den Weg Suche → Kontakt → Event → Dokument eine eindeutige Rückkehr zum Ausgangstreffer mit Filter, Position und Fokus sichern. Bestehende Wege beibehalten.

**Bedienung und Prüfung.** Teste zuerst an einer langen gefilterten Liste mit einem Treffer außerhalb des ersten Bildschirms. Öffne Kontakt, Event und Dokument. Gehe schrittweise zurück und prüfe Filter, Scrollposition und Fokus. Wiederhole mobil und bei gelöschtem Treffer. Nur konkret belegte Lücken korrigieren.

**Abnahme.** Mit Tastatur und Browser-Zurück an denselben Treffer zurückkehren. Bei gelöschtem Eintrag den nächsten sinnvollen Fokus wählen. Als gezielten Regressionstest beginnen. Kein pauschaler Umbau der Navigation, solange der jeweilige Weg bereits funktioniert.

**Einstieg.** `Navigation.tsx`, `EventPanel.tsx`, `ContactPanel.tsx`, `MailWorkspace.tsx`

## Ablauf pro Schritt

1. Nenne Nummer, Ausgangsproblem und beobachtbares Ergebnis. Aktiviere genau diesen Schritt im Plan, für Nr. 23 etwa `feat: create tasks from event notes and messages`. Bei neuen Fachobjekten zuerst Datenmodell, Mandantentrennung und Rechte prüfen. Größere Schritte in eindeutig abnehmbare Einheiten teilen. Keine vorbereitenden Änderungen an anderen Vorschlägen.
2. Zeige den fehlenden Ablauf mit einem zunächst fehlschlagenden Test. Setze ihn um und prüfe Erfolg, Abbruch, Fehler, Wiederholung und Berechtigungen. Keine echten Mails. Neue Datenbankmigrationen nur vorwärts. Verwende vorhandene APIs und Transaktionen. Schreibe keine vertraulichen Inhalte in Tests.
3. Aktualisiere Plan, Designnotizen und bei Bedarf API-Dokumentation. Führe `pnpm check:local` und die nach AGENTS.md erforderlichen Prüfungen inklusive Build, Integration, Komponenten, Betrieb und vollständigem Chromium-Lauf aus. Prüfe die geänderten Zeilen und Zweige jeweils gegen HEAD vor dem Commit und gegen origin/main, mindestens 80 Prozent je Wert. Beachte auch die globalen Schwellen. Prüfe genug freien Speicher in Docker.
4. Nur explizite Anwendungspfade mit `git add -- <Pfade>` vormerken. Prüfe `git diff --cached --name-status`, `git diff --cached` und `git diff --cached --check`. Ein geprüfter Conventional Commit pro Schritt. Sofort auf den Arbeitsbranch pushen und GitHub Actions prüfen. Kein Force-Push, kein Merge nach main.
5. Nur bei weiter bestehendem Stage-Auftrag aus dem gepushten Commit ausliefern. Prüfe das vorhandene Homelab-Runbook und die aktiven Container vor Änderungen. Nur das Admin-Image unter `sgesang/auftragskompass-stage:admin-<Kurz-SHA>` und `:latest` veröffentlichen. Keine Runtime öffentlich hochladen. Bei Backendänderungen nur den Runtime-Build aus dem Commit per SSH in die getrennte Stage importieren. Vor dem Wechsel die Stage-Konfiguration sichern. Keine Produktionsdienste oder Produktivdaten ändern. Zugangsdaten ausschließlich aus der autorisierten lokalen Umgebung. Fehlt der geprüfte Ablauf, vor dem Deployment nachfragen.
6. Vergleiche GitHub-SHA, Image-Digest und aktive Revisionen, prüfe die angemeldete Stage lesend. Berichte auf Deutsch regelmäßig über fertig, in Prüfung, auf Stage und als Nächstes. Nenne Tests, Commit, Risiken und offene Entscheidungen. Keine kostenpflichtigen Zusatztokens. Bei unklarer Budgetlage pausieren.

**Erste konkrete Abnahme für Nr. 23:** Öffne eine fiktive Eventnotiz „Rückruf zur Abholung“. Wähle „Als Aufgabe“. Event und Quellenverweis stimmen, Fälligkeit ist leer. Brich ab und prüfe, dass keine Aufgabe entstand. Wiederhole mit bewusst gewählter Fälligkeit. Nach dem Speichern existiert genau eine Aufgabe. Ihr Quellenlink öffnet die richtige Notiz. Wiederhole den Weg aus einer zugeordneten Nachricht mit einem vertraulichen Testabsatz, der in der Aufgabenliste nicht erscheinen darf.
