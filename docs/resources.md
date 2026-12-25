# Ressourcenstamm (C014)

Der angemeldete Administrationsbereich verwaltet Ressourcen mit Bezeichnung,
eindeutigem internem Code, frei benennbarer Kategorie, Beschreibung, Bestand,
Vor-/Nachpuffer in ganzen Tagen, Sperrkennzeichen, Sortierung und Zustand
(aktiv/inaktiv/archiviert). Bestände sind ganze Zahlen von 0 bis 10000, Puffer
0 bis 365 Tage. Codes werden pro Mandant ohne Beachtung von Großschreibung und
äußeren Leerzeichen auf Eindeutigkeit geprüft.

Die additive Migration `0007_resources.sql` legt für bestehende und neue Mandanten
FB1 und FB2 als getrennte Fotoboxen mit Bestand eins und jeweils zwei Tagen Puffer
vorher/nachher an. Glamour-Paket und Schwarzwald-Paket beginnen als Zubehör mit
Bestand eins und ohne Standardpuffer. Alle Werte sind danach konfigurierbar;
Neustarts setzen Änderungen nicht zurück. Kategorie ist eine freie Bezeichnung.

`GET /api/v1/resources` liefert alle Ressourcen einschließlich archivierter Werte.
`nextUse` nennt den nächsten geplanten Einsatz oder `null`.
POST auf denselben Pfad legt eine Ressource an; PUT `/api/v1/resources/:id` ersetzt
ihre bearbeitbaren Werte und verlangt zusätzlich die zuletzt gelesene `version`.
Felder: `name`, `code`, `category`, `description`, `quantity`, `beforeDays`,
`afterDays`, `blocked`, `position`, `state`. Erfolg: 201 bzw. 200; veraltete Version
oder doppelter Code: 409; unbekannte oder fremde ID: 404; ungültige Eingabe: 400.
Seit RES-REC-01 darf POST `code` weglassen: der Server leitet ihn aus dem Namen ab
(Großbuchstaben, Ziffern und Bindestriche, ohne Akzente, höchstens 32 Zeichen,
sonst `RESSOURCE`) und hängt `-2`, `-3` … an, solange er vergeben ist. PUT
verlangt `code` weiterhin.
Session, Origin und CSRF-Schutz gelten auch hier. Schreibberechtigung wird unter
Mandantensperre innerhalb der Transaktion erneut geprüft. Änderungen und Audit
(`resource.created`/`resource.updated`) sind atomar; Audit enthält nur interne IDs.

Die Verwaltung liegt seit H033 unter Einstellungen (`#settings-resources`) und
nicht mehr in der Hauptnavigation. Der alte Deep Link `#resources` öffnet
denselben Abschnitt ohne Neuladen; Ressourcenzuweisung in Event-Details und
Kalender bleibt unverändert erreichbar. Die Oberfläche führt mit der
Bestandsliste: eine kompakte Werkzeugleiste bietet Suche über Name, Code und
Kategorie, eine Kategorie- und eine Zustandsauswahl (aktive, inaktive und
archivierte Einträge). Seit RES-REC-01 öffnet die ganze Zeile die
Ressourcenakte (der Name bleibt der eine Link); dort sind die Stammdaten und der
Bestand Felder, die beim Verlassen speichern, Escape verwirft. „Ressource
anlegen“ fragt wie Bookitup nur Bezeichnung, Typ und Kategorie ab und öffnet
danach die neue Akte. Ohne Bestand und ohne Filtertreffer werden getrennte
Leerhinweise gezeigt; der Filterzustand bleibt beim Bearbeiten erhalten.

Archivierung erhält die Ressourcen-ID; ein Löschendpunkt existiert nicht. Historische
Verweise können den zusammengesetzten Fremdschlüssel `(tenant_id, id)` verwenden.
Die Oberfläche hält Eingaben bei Fehlern vor und meldet Versionskonflikte;
ungespeicherte Dialogentwürfe werden vor dem Schließen bewusst bestätigt.

Der Ressourcenstamm umfasst zusätzlich stabile physische Einheiten
(`0013_reservations.sql`) und ist über die vorhandenen Reservationen bereits an den
Buchungsbetrieb angebunden: der Exclusion-Constraint `0014_reservation_overlap.sql`
verhindert überschneidende Belegungen, `0015_resource_activity.sql` verlangt für
gebuchte Events eine feste Fotobox-Zuweisung und schützt zugewiesene Einheiten vor
Bestandsreduktion und Archivierung. Zeitlich begrenzte Sperren sind als eigene
Reservationen mit Zustand `blocked` umgesetzt und werden im selben
Überschneidungsschutz abgesichert (Sperrverwaltung „Zeitweise Ressourcensperren“
im Ressourcenbereich, hinter der bewusst zu öffnenden Offenlegung
„Sperrverwaltung öffnen/schließen“; Details siehe [Reservierungsmodell](reservations.md)). Das
allgemeine Sperrkennzeichen im Stamm bleibt davon unabhängig ein Stammdatenzustand.
Vor dem Speichern nennt `GET /api/v1/resource-blocks/conflicts` die
Überschneidungen am Zeitraum (DESIGN-63, Nr. 28): harte Belegungen (`booked`,
`blocked`) und gültige Vormerkungen, halboffen wie der Exclusion-Constraint –
ein Randkontakt am Periodenanfang oder -ende ist keine Überschneidung.
Abgelaufene Vormerkungen zählen nicht, ein fremder Mandant bleibt unsichtbar,
und ein unvollständiger Zeitraum antwortet 400.
