# Aufgaben (TASKS-01)

Aufgaben sind Arbeit mit einer Fälligkeit, mit oder ohne Event (TD-01 bis
TD-03, TD-11, TD-13). Aufgaben aus Vorlagen beschreibt
[Abläufe](workflows.md). Weitere Schritte (Aktionsfeld, Regeln,
Benachrichtigung, Kalender-Abo) stehen im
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
  Datum zeigt „Datum fest“ und wandert nicht mehr mit.
- Ein Link auf ein Event, das die Eventliste noch nicht kennt, lädt die Liste
  einmal neu. Ein Event, das die gerade gesetzten Eventfilter ausschließen,
  öffnet sich erst ohne diese Filter.

## Daten und API

Migration `0097_tasks.sql` legt `tasks` an: Mandant, optionales Event
(Fremdschlüssel auf `events`), Titel (1 bis 200 Zeichen, nicht leer),
Beschreibung (bis 4000), `due_date`, optional `due_time` (Minuten),
Status `open`, `done` oder `dismissed`, Ersteller, Abschluss mit Zeitpunkt und
Person (nur bei erledigt oder verworfen, beim Wiederöffnen geleert) und eine
Version. Aufgaben eines gelöschten Events verschwinden aus allen Listen.

| Route                   | Zugriff        | Verhalten                                                                                                             |
| ----------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/tasks`     | Sitzung        | `status` (`open` Standard, `done`, `dismissed`, `all`), optional `eventId`; sortiert nach Datum, Uhrzeit, Titel        |
| `POST /api/v1/tasks`    | Sitzung + CSRF | `title`, `description`, `eventId` (oder `null`), `dueDate`, `dueTime` (`HH:MM` oder `null`); 201, unbekanntes Event 404 |
| `PUT /api/v1/tasks/:id` | Sitzung + CSRF | dieselben Felder plus `status` und `version`; 200, 404, veraltete Version 409                                          |

Es gibt keine Zuweisung an Personen (TD-13) und kein Löschen; „Verwerfen“
ersetzt es.
