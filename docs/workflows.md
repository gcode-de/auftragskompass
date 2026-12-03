# Abläufe (TASKS-02)

Ein Ablauf ist eine Vorlage aus Schritten, die als Aufgaben relativ zu einem
Bezugspunkt des Events fällig werden (TD-04 bis TD-10), zum Beispiel
„1 Tag vor Event-Beginn“ oder „3 Tage nach Rechnung bezahlt“.

## Bedienung

- **Einstellungen → Abläufe:** anlegen, bearbeiten, duplizieren (die Kopie
  ist inaktiv), aktivieren oder deaktivieren, archivieren und
  wiederherstellen. Ohne vorhandene Abläufe bietet „Mit Standardablauf
  beginnen“ einen vorausgefüllten Ablauf (Drucklayout anfordern, Kundendaten
  prüfen, letzte Absprachen, Fotobox und Accessoires vorbereiten, Bilder
  übermitteln, Rücknahme prüfen, Rechnung nachbereiten).
- **Schritt:** Titel, optionale Beschreibung, Abstand 0 bis 999 in Stunden,
  Tagen, Wochen oder Monaten, vor oder nach einem Bezugspunkt, bei ganzen
  Tagen optional eine Uhrzeit. Die Regel steht als Satz unter dem Schritt.
  Optional eine Aktion wie bei [Aufgaben](tasks.md) (TASKS-03); die
  erzeugte Aufgabe übernimmt sie beim Anlegen, eine Checkliste unabgehakt.
  Der Standardablauf bringt drei Beispiele mit: Mail beim Drucklayout,
  Checkliste beim Vorbereiten, Rechnung beim Nachbereiten.
- **Anwenden:** „Nur von Hand“ (Event → Aufgaben → „Ablauf anwenden“), „Bei
  jeder neuen Anfrage“ oder „Bei jeder Buchung“. Ein aktiver Ablauf wendet
  sich selbst nur auf Anfragen beziehungsweise Buchungen nach seiner
  (letzten) Aktivierung an, nie rückwirkend. Optional nur für eine Eventart
  und/oder ein Paket. Von Hand lässt sich jeder nicht archivierte Ablauf
  anwenden, je Event einmal.
- **Mitwandern:** Ändert sich ein Bezugspunkt (Eventdatum, Zahlung, Versand)
  oder der Abstand in der Vorlage, verschieben sich offene Aufgaben sofort.
  Ein von Hand geändertes Datum bleibt fest („Datum fest“), erledigte und
  verworfene Aufgaben bleiben stehen. Der Betreiber hat am 02.12.2026
  entschieden, ohne die in TD-08 genannte Vorschau sofort zu verschieben.
- Ein Schritt, dessen Bezugspunkt noch fehlt (zum Beispiel kein Angebot
  gesendet), wird erst dann zur Aufgabe. Ein aus der Vorlage entfernter
  Schritt lässt seine Aufgaben stehen; sie wandern nicht mehr.

## Regeln (TASKS-04)

Unter jedem Schritt klappt „Regeln“ auf; die Zusammenfassung steht im
Titel und in der Liste.

- **Nur bei Status:** Die Aufgabe entsteht nur, solange das Event in einem
  der gewählten Status ist (leer: immer). Verlässt es ihn, entfällt eine
  offene Aufgabe.
- **Entfällt, sobald eintritt:** ein Bezugspunkt (zum Beispiel „Rechnung
  bezahlt“) oder „Kundenantwort“ (eine eingehende Mail am Event). Er zählt
  nur, wenn er zum Bezugspunkt des Schritts oder danach eintritt.
- **Nach dem Erledigen wiederholen:** alle 1 bis 90 Tage, insgesamt 2 bis
  10 Runden. Die nächste Runde ist die gewählten Tage nach dem Erledigen
  fällig, wandert nicht mit dem Event und zeigt „Runde n von m“. Verwerfen
  beendet die Wiederholung.
- Entfallene Aufgaben schließt das System ohne Person mit „Entfallen“; von
  Hand wieder geöffnet, schließt die Regel sie beim nächsten Lesen erneut.
- Der Standardablauf startet bei jeder Anfrage: „Auf Anfrage antworten“
  (2 Tage nach Eingang, nur bei Anfrage, entfällt bei der ersten Antwort,
  ER-01) und „Angebot nachfassen“ (7 Tage nach Versand, nur bei Anfrage
  oder Option, entfällt bei einer Kundenantwort, alle 7 Tage höchstens
  3-mal, ER-02); die übrigen Schritte nur bei „Gebucht“.

## Bezugspunkte

| Bezugspunkt                                                | Quelle                                                           |
| ---------------------------------------------------------- | ---------------------------------------------------------------- |
| Erstellung                                                 | erster Logbucheintrag des Events                                 |
| Anfrage-Eingang                                            | Website-Eingang, sonst Erstellung                                |
| Erste Antwort / Letzte gesendete Mail                      | erste beziehungsweise letzte gesendete Mail am Event             |
| Status Option, Gebucht, Annulliert                         | letzter Wechsel in diesen Status                                 |
| Angebot gesendet                                           | Mailversand, sonst „als gesendet markiert“                       |
| Angebot angenommen                                         | Annahmezeitpunkt                                                 |
| Auftragsbestätigung, Anzahlungsrechnung, Rechnung gesendet | erster Mailversand des finalen Dokuments                         |
| Anzahlungsrechnung / Rechnung bezahlt                      | Tag der Zahlung, mit der die Forderung vollständig beglichen ist |
| Event-Beginn / Event-Ende                                  | Beginn- beziehungsweise Endzeit, ohne Uhrzeit der Eventtag 0 Uhr |

Stunden rechnen vom genauen Zeitpunkt in der Zeitzone des Betriebs; Tage,
Wochen und Monate vom Kalendertag. Ein Eventtag ohne Uhrzeit zählt ab 0 Uhr,
„2 Stunden vor Event-Beginn“ ist dann 22 Uhr am Vortag.

## Daten und API

Migration `0098_workflows.sql`: `workflows` (Name, Auslöser, optional
Eventart und Paket, Zustand `active`/`inactive`/`archived`, Aktivierungszeit,
Version), `workflow_steps` (Position, Titel, Beschreibung, Bezugspunkt,
Abstand, Einheit, Richtung, Uhrzeit nur bei ganzen Tagen; seit
`0099_task_actions.sql` optional `action`, seit `0100_task_rules.sql`
`statuses`, `until_anchor`, `repeat_days`, `repeat_max`),
`workflow_applications` (Event und Ablauf, einmal je Paar; `applied_by` leer
bei automatischer Anwendung). `tasks` erhält `workflow_id`, `step_id`
(beim Entfernen des Schritts geleert) und `due_pinned`; `created_by` ist bei
Ablauf-Aufgaben leer. Ein eindeutiger Index verhindert doppelte Aufgaben je
Event und Schritt.

Die Anwendung und das Anlegen oder Verschieben der Aufgaben laufen bei jedem
Lesen der Aufgabenliste (`GET /api/v1/tasks`) und beim Anwenden;
gleichzeitige Läufe sind durch `ON CONFLICT` sicher.

| Route                                  | Zugriff              | Verhalten                                                                          |
| -------------------------------------- | -------------------- | ---------------------------------------------------------------------------------- |
| `GET /api/v1/workflows`                | Sitzung              | alle Abläufe mit Schritten; mit `eventId` ohne archivierte und mit `applied`       |
| `POST /api/v1/workflows`               | Administrator + CSRF | `name`, `trigger`, `eventTypeId`, `packageId`, `state`, `steps` (1 bis 50); 201    |
| `PUT /api/v1/workflows/:id`            | Administrator + CSRF | dieselben Felder plus `version`; Schritte mit `id` bleiben erhalten; 200, 404, 409 |
| `POST /api/v1/workflows/:id/duplicate` | Administrator + CSRF | inaktive Kopie „Name (Kopie)“; 201, 404                                            |
| `POST /api/v1/events/:id/workflows`    | Sitzung + CSRF       | `workflowId`; wendet einmalig an und legt fällige Aufgaben an; 204, 404            |

## Grenzen

- Die bisherigen Erinnerungen (ER-01, ER-02, siehe
  [Erinnerungen](reminders.md)) laufen weiter. Ist der Standardablauf
  aktiv, erscheint eine unbeantwortete Anfrage deshalb zweimal: als
  „Erinnerung“ und als Ablauf-Aufgabe.
- Kundenantworten kennt die App erst mit dem IMAP-Abruf; bis dahin
  greift „Kundenantwort“ nur für Mails, die schon als eingehend vorliegen.

- Kein Filter nach Zubehör (TD-05); es gibt noch kein Zubehör-Modell.
- Ein angewendeter Ablauf lässt sich nicht wieder vom Event lösen; seine
  Aufgaben werden einzeln verworfen.
- Eine später geänderte Schritt-Aktion gilt nur für neu entstehende
  Aufgaben; bestehende behalten ihre Aktion samt abgehakter Punkte.
- Wiederholung, Bedingungen und Benachrichtigung folgen in TASKS-04 und
  TASKS-05.
