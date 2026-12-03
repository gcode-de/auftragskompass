# Erinnerungen (ER-01 bis ER-03)

Über der Eventliste erscheint „N fällige Erinnerungen“, sobald es etwas
nachzufassen gibt. Jede Zeile führt zum Event und lässt sich als „Erledigt“
markieren oder „Verwerfen“; die letzte Entscheidung ist mit „Rückgängig“
umkehrbar. Ohne fällige Erinnerungen bleibt der Bereich weg.

## Wann eine Erinnerung fällig ist

- **Anfrage unbeantwortet (ER-01):** Das Event hat noch den Status „Anfrage“
  und weder eine gesendete noch eine geplante Mail, und seit dem Eingang sind
  die eingestellten Tage vergangen. Eingang ist der Empfang der
  Website-Anfrage, sonst die Anlage des Events.
- **Angebot ohne Reaktion (ER-02):** Ein finales Angebot steht noch auf
  „Gesendet“ (weder angenommen noch zurückgezogen, nicht überarbeitet), das
  Event ist noch Anfrage oder Option, und seit Versand oder Statuswechsel sind
  die eingestellten Tage vergangen.

Erinnerungen werden beim Lesen aus Events, Mails und Angeboten abgeleitet;
es gibt keinen Hintergrundjob. Ändert sich der Sachverhalt (Mail geplant,
Angebot angenommen, Event verloren), verschwindet die Erinnerung von selbst.
Gespeichert werden nur die Entscheidungen „erledigt“ und „verworfen“
(ER-03) in `reminder_resolutions`. Antworten von Kunden erkennt die App erst
mit dem IMAP-Abruf; bis dahin schließt der Betreiber eine Angebotserinnerung
selbst. Die Meldung per E-Mail (ER-04) übernimmt die tägliche
Zusammenfassung der Aufgaben ([Aufgaben](tasks.md#tägliche-zusammenfassung-tasks-05)).

## Fristen

Einstellungen → Stammdaten → „Erinnerungen“: Anfrage unbeantwortet nach
1–60 Tagen (Standard 2), Angebot ohne Reaktion nach 1–90 Tagen (Standard 7).
Speichern braucht Administratorrechte und die gelesene Version.

## API

- GET `/api/v1/reminders?state=open|done|dismissed` (Standard `open`) liefert
  `{ kind, subjectId, eventId, eventName, eventDate, documentNumber, since,
  dueAt, state }` nach Fälligkeit sortiert.
- PUT `/api/v1/reminders/:kind/:subjectId` mit `{ state }`; `open` löscht die
  Entscheidung. 204 bei Erfolg, 404 für ein unbekanntes oder fremdes Event
  oder Angebot.
- GET/PUT `/api/v1/reminder-settings` mit `{ inquiryDays, offerDays, version }`;
  Version 0 bedeutet „noch nie gespeichert“. 409 `conflict` bei veralteter
  Version, 403 ohne Administratorrecht.

TASKS-04 bildet ER-01 und ER-02 zusätzlich als Schritte des
Standardablaufs ab ([Abläufe](workflows.md)); diese Erinnerungen bleiben
bis zu einer Entscheidung des Betreibers bestehen.

Migration `0096_reminders.sql` legt `reminder_settings` und
`reminder_resolutions` an.
