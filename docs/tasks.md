# Aufgaben (TASKS-01, TASKS-03)

Aufgaben sind Arbeit mit einer Fälligkeit, mit oder ohne Event (TD-01 bis
TD-03, TD-11, TD-13). Aufgaben aus Vorlagen beschreibt
[Abläufe](workflows.md). Weitere Schritte (Regeln, Benachrichtigung,
Kalender-Abo) stehen im
[Implementierungsplan](../IMPLEMENTATION_PLAN.md) unter „Aufgaben und Abläufe“.

## Bedienung

- **Hauptmenü → Aufgaben** zeigt alle Aufgaben. Suche (Titel, Beschreibung,
  Eventname), Filter nach Status, Fälligkeit (überfällig, heute, nächste 7
  Tage), Herkunft (von Hand, aus Ablauf, Erinnerung) und Eventart; Sortierung nach
  Fälligkeit, Eventdatum oder Titel. Nach Fälligkeit sortiert gruppiert die
  offene Liste in Überfällig, Heute, Nächste 7 Tage und Später.
- **Event → Aufgaben** zeigt nur die Aufgaben dieses Events. Dort angelegte
  Aufgaben gehören zum Event; im Hauptmenü angelegte stehen allein.
- Eine Aufgabe hat Titel, optionale Beschreibung, ein Fälligkeitsdatum und
  optional eine Uhrzeit (Ortszeit). „Erledigt“ und „Verwerfen“ lassen sich
  rückgängig machen; verworfene Aufgaben öffnet „Wieder öffnen“.
- **Erinnerungen:** Fällige Erinnerungen (unbeantwortete Anfrage, Angebot
  ohne Reaktion, siehe [Erinnerungen](reminders.md)) erscheinen mit dem
  Hinweis „Erinnerung“. Sie werden erledigt oder verworfen, aber nicht
  bearbeitet.
- **Aufgaben aus Abläufen** tragen „Ablauf: Name“; ein von Hand geändertes
  Datum zeigt „Datum fest“ und wandert nicht mehr mit. Wiederholte Schritte
  zeigen „Runde n von m“; Aufgaben, die eine Regel beendet, stehen als
  „Entfallen“ unter den verworfenen (TASKS-04, siehe [Abläufe](workflows.md)).
- **Aktion (TASKS-03):** Jede Aufgabe kann eine Aktion tragen. Sie öffnet
  etwas vorausgefüllt und sendet oder speichert nie selbst:

  | Aktion               | Öffnet                                                          | „Erledigt“ auf Wunsch, sobald …      |
  | -------------------- | --------------------------------------------------------------- | ------------------------------------ |
  | Mail schreiben       | Event → E-Mails mit „Neue Mail schreiben“, optional mit Vorlage | die Mail gesendet oder geplant ist   |
  | Dokument erstellen   | Event → Dateien mit „Dokument anlegen“ für die gewählte Art     | ein neues Dokument dieser Art da ist |
  | Event-Bereich öffnen | Details, Ressourcen, Dateien, E-Mails oder Aufgaben             | die Aktion geöffnet wurde            |
  | Status setzen        | Event → Details mit dem gewählten Status vorausgewählt          | dieser Status gespeichert ist        |
  | Kontakt anrufen      | `tel:` mit Mobil- oder Festnetznummer des Hauptkontakts         | die Aktion geöffnet wurde            |
  | Checkliste           | Punkte zum Abhaken direkt in der Zeile                          | alle Punkte abgehakt sind            |
  | Link öffnen          | eine `http(s)`-Adresse in einem neuen Fenster                   | die Aktion geöffnet wurde            |

  Ohne Event gibt es nur Checkliste und Link. Ein Entwurf (Mail „Als Entwurf
  speichern“) schließt nichts; ohne Telefonnummer steht „Keine
  Telefonnummer“ statt des Knopfes. Im Event öffnet die Aktion den Bereich
  direkt, in der Gesamtliste über einen Link `?ta_…#event-…`, dessen
  Schlüssel die Eventakte nach dem Öffnen aus der Adresse entfernt.

- Ein Link auf ein Event, das die Eventliste noch nicht kennt, lädt die Liste
  einmal neu. Ein Event, das die gerade gesetzten Eventfilter ausschließen,
  öffnet sich erst ohne diese Filter.
- **Quellen (DESIGN-58, Nr. 23):** Eine Aufgabe kann aus einer Event-Notiz
  oder einer zugeordneten Nachricht im Postfach entstehen. „Als Aufgabe" in
  der Notiz öffnet das vorhandene Aufgabenformular des Events; „Als Aufgabe"
  im Mailleser führt über `?ta_taskmail=<id>#event-<id>` ins gleiche
  Formular. Event, kurzer Titel (bei der Nachricht der Betreff) und
  Quellenhinweis sind vorbelegt; die Fälligkeit bleibt leer und wird bewusst
  gewählt, ein Termin wird nie aus Notiztext oder Betreff geraten. Nur
  „Aufgabe anlegen" speichert; „Abbrechen" lässt nichts zurück und ein
  zweiter bewusstter Auftrag bleibt möglich. Danach zeigt die Notiz „Zur
  Aufgabe" und die Aufgabe „Zur Quelle"; die Nachricht öffnet sich dafür im
  Postfach (`#postfach?tasksource=<id>`), ist die Quelle gelöscht, sagt das
  die Oberfläche offen. Der Notiz- bzw. Nachrichtentext selbst wird nicht in
  die Aufgabenliste kopiert. In der Gesamtliste ohne Event öffnet „Zur
  Quelle" die Eventakte.

## Daten und API

Migration `0097_tasks.sql` legt `tasks` an: Mandant, optionales Event
(Fremdschlüssel auf `events`), Titel (1 bis 200 Zeichen, nicht leer),
Beschreibung (bis 4000), `due_date`, optional `due_time` (Minuten),
Status `open`, `done` oder `dismissed`, Ersteller, Abschluss mit Zeitpunkt und
Person (nur bei erledigt oder verworfen, beim Wiederöffnen geleert) und eine
Version. Aufgaben eines gelöschten Events verschwinden aus allen Listen.
Migration `0099_task_actions.sql` ergänzt `action` (`jsonb`, Art aus der
festen Liste, `completes` als Wahrheitswert; Mail, Dokument, Bereich, Status
und Anruf nur mit Event). Der Server prüft die Felder je Art
(`task-actions.ts`) und speichert nur die Felder der gewählten Art.
Migration `0136_task_source.sql` ergänzt `source` (`jsonb`, DESIGN-58/Nr. 23):
`{"kind": "note" | "mail", "id": "<uuid>"}` oder `null`. Eine Quelle erfordert
ein Event (DB-Prüfung), ist nach dem Anlegen unveränderlich und nicht im
PUT-Schema. Ein Event-Wechsel bei gesourcer Aufgabe lehnt der Server mit
`source_event_fixed` ab, eine unpassende Quelle mit `invalid_source` bzw.
`source_needs_event` (alle 400).

| Route                                | Zugriff        | Verhalten                                                                                                                                                             |
| ------------------------------------ | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/tasks`                  | Sitzung        | `status` (`open` Standard, `done`, `dismissed`, `all`), optional `eventId`; sortiert nach Datum, Uhrzeit, Titel                                                       |
| `POST /api/v1/tasks`                 | Sitzung + CSRF | `title`, `description`, `eventId` (oder `null`), `dueDate`, `dueTime` (`HH:MM` oder `null`), `action` (oder `null`), optional `source`; 201, unbekanntes Event 404, ungültige Aktion oder Quelle 400 |
| `PUT /api/v1/tasks/:id`              | Sitzung + CSRF | dieselben Felder plus `status` und `version`; 200, 404, veraltete Version 409                                                                                         |
| `POST /api/v1/tasks/:id/action-done` | Sitzung + CSRF | schließt eine offene Aufgabe, deren Aktion `completes` trägt; sonst unverändert; 204, 404                                                                             |

Die Antwort nennt zusätzlich `contactPhone` (Mobil-, sonst Festnetznummer des
Hauptkontakts) für die Anrufaktion.

Es gibt keine Zuweisung an Personen (TD-13) und kein Löschen; „Verwerfen“
ersetzt es.

## Tägliche Zusammenfassung (TASKS-05)

Einstellungen → Abläufe → „Tägliche Zusammenfassung“ (TD-12, ER-04): einmal
am Tag eine Nachricht mit allen offenen Aufgaben, die heute oder früher fällig
sind, gruppiert in Überfällig und Heute, dazu die fälligen Erinnerungen und ein
Link auf die Aufgabenliste. Einstellbar sind:

- **Kanal:** E-Mail und/oder Telegram. Die E-Mail geht an die angegebenen
  Zieladressen über das erste aktive E-Mail-Konto und die Mail-Warteschlange
  (Schlüssel `task-digest:<Tag>`, einmal je Tag). Telegram nutzt die
  Verbindung unter Integrationen und eine eigene Job-Tabelle mit denselben
  Wiederholungen wie die Anfrage-Meldung. Ohne aktives Konto oder ohne
  Telegram-Verbindung entsteht für diesen Kanal nichts.
- **Uhrzeit** (Standard 9:00) in der Zeitzone des Mandanten und
  **Wochentage** (Standard alle).
- **Nur senden, wenn etwas fällig ist** (Standard an); sonst kommt auch
  „Heute ist nichts fällig.“

Ausgeschaltet ist sie, bis der Betreiber sie aktiviert. Der Worker prüft jede
Minute; ein Tag zählt höchstens einmal (`last_sent_on`), auch wenn der Worker
später startet. Wer nach der Uhrzeit speichert, bekommt die nächste
Zusammenfassung am folgenden gewählten Tag, nicht sofort. Der Text wird zum
Zeitpunkt der Zusammenfassung festgehalten und kürzt bei mehr als 4096 Zeichen
mit „… und n weitere“.

Migration `0101_task_notifications.sql` legt `task_notification_settings`
und `telegram_digest_jobs` an.

| Route                                     | Zugriff              | Verhalten                                                                                                                                                     |
| ----------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/settings/task-notifications` | Administrator        | `{ enabled, channels, recipients, time, weekdays, onlyWhenDue, version }`; Version 0 heißt „nie gespeichert“                                                  |
| `PUT /api/v1/settings/task-notifications` | Administrator + CSRF | dieselben Felder; 400 `channel_required`, `recipients_required`, `invalid_recipients` oder ungültige Felder, 409 `conflict` bei veralteter Version, 403 sonst |
