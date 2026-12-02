# Eventarten, Paketwerte und Status

C012 bietet im angemeldeten Administrationsbereich die Pflege von Eventarten und
Paketwerten. Bezeichnung, Sortierung (0–9999) und Zustand (aktiv/inaktiv/archiviert)
sind konfigurierbar. Archivierung erhält die ID und bestehende Verweise. Es gibt
keinen Löschendpunkt; historische Zuordnungen können später zusammengesetzte
Mandanten-/Datensatz-/Art-Fremdschlüssel nutzen. Feste Auftragsstatus sind Anfrage,
Option, Gebucht, Nicht verfügbar und Annulliert; sie sind nicht frei änderbar.

Migration `0005_master_data.sql` legt für vorhandene Mandanten die fünf vom Inhaber
bestätigten Eventarten Hochzeit, Geburtstag, Firmenfeier, Weihnachtsfeier und
sonstiges an. Neue Mandanten erhalten dieselben Startwerte beim Anlegen. Spätere
Neustarts legen keine umbenannten oder archivierten Einträge erneut an. Paketwerte
werden über die Oberfläche eingetragen. Es gibt keine Obergrenze von fünf oder sieben
Eventarten. Details der Mengenklärung stehen in [decisions.md](decisions.md).

Die geschützten Routen liegen unter `/api/v1/master-data/:kind`, mit `kind` gleich
`event_type`, `package` oder (ab C013) `cancellation_reason`:

- GET listet alle Einträge in Sortierreihenfolge, einschließlich archivierter Werte.
- POST erwartet `{ "name": "Beispiel", "position": 0, "state": "active" }` und liefert 201.
- PUT `/:id` erwartet dieselben Werte und zusätzlich `version` aus dem gelesenen
  Datensatz. Erfolg liefert 200 mit erhöhter Version. Gleichzeitige Änderungen
  führen zu 409 `conflict`; Eingaben bleiben im Formular erhalten.
- Doppelte Bezeichnungen werden pro Mandant und Art ohne Beachtung von Großschreibung
  und äußeren Leerzeichen mit 409 `name_exists` abgewiesen, ungültige Eingaben mit
  400 und fremde/unbekannte IDs mit 404. Schreiben benötigt Session, Origin und
  CSRF-Token; die aktive Administratorberechtigung wird in der Transaktion erneut geprüft.
- GET `/api/v1/statuses` liefert die fünf festen Status; Schreibendpunkte fehlen.

Änderungen und `master_data.created`/`master_data.updated` werden zusammen committed.
Der Auditdatensatz enthält nur Akteur-/Datensatz-ID und keine Bezeichnung. Die
zusätzliche `record_id` ist ein unveränderbarer Belegverweis, ohne Löschkaskade.
Scheitert das Audit, wird die Stammdatenänderung zurückgerollt.

Die Prüfung der sieben synthetischen, zusätzlich angelegten Eventarten sowie
historischer Verweise erfolgt in PostgreSQL. Chromium prüft Paket anlegen und
archivieren nach echtem Browser-Login mit synthetischem OIDC-Provider.

## Absagegründe (C013)

Die gemeinsame Stammdatenoberfläche verwaltet auch Absagegründe mit denselben
Versions-, Berechtigungs- und Archivierungsregeln. Migration `0006_cancellation_reasons.sql`
ergänzt pro vorhandenem und künftigem Mandanten acht aktive Startwerte: Termin belegt,
Zubehör nicht verfügbar, Preis, keine Rückmeldung, anderer Anbieter, Kunde abgesagt,
Termin verschoben und Sonstiges. Änderungen in der Oberfläche bleiben bei Neustarts
bestehen. Archivierte Gründe erhalten ihre ID; vorhandene Referenzen bleiben lesbar.
Die Zuordnung zu Events ist umgesetzt ([Absagegrund](events.md#absagegrund-qw2-c071)).

## Auswertung der Absagen (AB-06 bis AB-09, C072)

Unter den Absagegründen zeigt „Auswertung der Absagen“ Anzahl und Anteil der
verlorenen Events eines Zeitraums. Gezählt werden nicht gelöschte Events mit
Status „Annulliert“ oder „Nicht verfügbar“, deren Eventdatum im Zeitraum liegt
(beide Enden eingeschlossen); Events ohne Eventdatum fehlen. Annullierte Events
erscheinen je Grund, ohne Grund als „Ohne Grund“; archivierte Gründe behalten
ihren Namen mit dem Zusatz „(archiviert)“. „Nicht verfügbar“ steht als eigene
Gruppe getrennt von Kundenabsagen (AB-08), weil dieser Status keinen Grund
trägt. Der Anteil bezieht sich auf alle gezählten Absagen. Filter: Eventart und
Paket (AB-07); die Anfragequelle ist Freitext und bleibt ungefiltert. Der
Zeitraum beginnt mit dem laufenden Kalenderjahr.

- GET `/api/v1/reports/cancellations?from=JJJJ-MM-TT&to=JJJJ-MM-TT`
  `[&eventTypeId=…][&packageId=…]` liefert Zeilen
  `{ status, reasonId, reasonName, reasonArchived, count }`, nur für den
  eigenen Mandanten und mit Sitzung. Fehlende oder ungültige Daten und IDs
  liefern 400, `from` nach `to` 400 `invalid_range`.
- „Als CSV herunterladen“ (AB-09) erzeugt die Datei im Browser: Semikolon,
  UTF-8 mit BOM für Tabellenprogramme, Spalten Status/Grund/Anzahl/Anteil.
  Ein führendes `=`, `+`, `-`, `@` wird mit `'` entschärft.
