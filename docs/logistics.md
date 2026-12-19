# Logistik: Abholung, Lieferung und Rückgabe (DESIGN-59, Nr. 24)

Der Logistikabschnitt eines Events hält die vereinbarten Übergaben getrennt
fest: Abholung, Lieferung und Rückgabe, je höchstens eine Zeile pro Art. Eine Zeile
trägt das vereinbarte Zeitfenster (beide Enden oder keines), den Ort, den
Ansprechpartner und eine Zubehör-Checkliste. Nicht Vereinbarte bleibt leer;
die Oberfläche kennzeichnet fehlende Angaben und Konflikte in Textform. Die
Zeilen sind reine Absprachen: Ein logistischer Termin verschiebt keine
bestätigte Reservierung.

## Fachmodell

- **Eine Zeile je Art.** `event_logistics` ist je Event und Art (`pickup`,
  `delivery`, `return`) genau einmal belegt. Zwei gleichzeitig speichernde
  Bediener: einer gewinnt, der andere erhält 409 `conflict`.
- **Zeitfenster.** `window_start` und `window_end` (UTC) sind paarweise
  gesetzt; nur ein Ende oder eine umgekehrte Reihenfolge lehnt der Server mit
  400 `invalid_window` ab. Ein Fenster über Mitternacht ist zulässig und wird
  über das Datum hinweg angezeigt.
- **Ort und Kontakt.** Der Ort ist freier Text (leer heißt: noch nicht
  vereinbart); der Kontakt verweist auf einen Kontakt des Mandanten
  (404 `contact_not_found` sonst).
- **Checkliste und „erledigt".** Jeder Punkt ist `{"label", "done"}` (höchstens
  50 Punkte, Label 1–120 Zeichen, Server vergibt die `id`). Ist die Checkliste
  gefüllt, folgt `done` ihr: alle Punkte abgehakt ⇒ erledigt, sonst offen.
  Eine leere Checkliste behält das manuelle Flag. Die DB sichert die Form
  über `logistics_checklist_ok` (IMMUTABLE Funktion, CHECK ohne Subquery).
- **Version.** Jede Änderung erhöht `version`; ein altersschwaches Update mit
  `version` lehnt der Server mit 409 `conflict` ab. Ein Update ohne `version`
  überschreibt (ein Bediener, bewusste letzte Speicherung).
- **Konflikte.** Die Liste nennt je Zeile die aktiven Reservierungen des
  Events (`booked`, `blocked` oder fristgerechter `hold`), deren Zeitraum das
  vereinbarte Fenster überschneidet – mit Ressourcenname und Zeiten, in
  Textform darstellbar.

## Bedienung

Die Eventakte bietet „Logistik“ als eigenen Bereich hinter den Aufgaben. Je
vereinbarter Art steht eine aufklappbare Zeile mit Art, Zeitfenster (in der
Mandantenzeitzone), Ort und dem Textstatus „Offen“/„Erledigt“; im
Aufgeklappten stehen Ansprechpartner, Reservierungskonflikte in
Warnfarbe und die Zubehör-Checkliste als ruhige Checkboxen. Arten ohne Zeile
bieten „… vereinbaren“; das Formular nennt Zeitfenster, Ort, Kontakt und
Checkliste und bittet bei einem einseitigen Zeitfenster erneut. Fehlende
Angaben kennzeichnet der Zeilentext („Zeitfenster fehlt“, „Ort fehlt“). Das
Speichern einer Vereinbarung verändert keine Reservierung.

## Daten und API

Migration `0137_event_logistics.sql` legt `event_logistics` an: Mandant,
Event (Fremdschlüssel), Art, Zeitfenster (UTC, paarweise), Ort, Kontakt
(Fremdschlüssel), Checkliste (`jsonb`), `done`, `version`, Zeitstempel.
Gelöschte Events behalten ihre Zeilen (weiche Löschung wie bei Aufgaben).

| Route                                         | Zugriff        | Verhalten                                                                                                                                                                                                     |
| --------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/events/:eventId/logistics`       | Sitzung        | Die Zeilen des Events, nach Zeitfenster sortiert; 404 für ein unbekanntes oder gelöschtes Event                                                                                                               |
| `PUT /api/v1/events/:eventId/logistics/:kind` | Sitzung + CSRF | Legt die Zeile der Art an oder ersetzt sie; optionales `version`; 200 mit der Zeile, 400 bei ungültigem Fenster oder der Checkliste, 404 bei Event/Kontakt, 409 bei veralteter Version oder doppeltem Anlegen |

Der PUT-Body nennt nur die zu ändernden Felder: `windowStart`, `windowEnd`
(ISO oder `null`), `location`, `contactId`, `checklist` (Punkte ohne `id`),
`done` (wirkt nur bei leerer Checkliste) und `version`.
