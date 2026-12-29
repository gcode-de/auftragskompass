# Geschäftsdokumente: Entwurf, Nummer und finale PDF

Stand: 26.10.2026, einschließlich BKP015.8 und BKP017.1. Dokumente entstehen aus einer
Dokumentvorlage; Angebote können auch ohne Vorlage beginnen. Sie tragen eigene
Inhalte und Positionen als Snapshot und werden
beim Finalisieren mit einer Nummer aus dem Nummernkreis als PDF festgeschrieben. Angebotsentwürfe lassen sich in der Eventakte bearbeiten und
vorab als PDF ansehen; finale PDFs können heruntergeladen werden.

## Kopfzeile im PDF

Der Titel besteht aus Belegart und Nummer, beispielsweise „Rechnung Nr.
RE-2030-0001“. Die nächste Zeile nennt den Termin und bei vorhandenen Angaben
den Eventtitel und den Ort, beispielsweise „für das Event am 14.11.2030
(Fiktive Hochzeit - Beispielsaal)“. Fehlt ein Teil, wird er ausgelassen.

## Finalisierte Dokumente bearbeiten

Seit DOC-REV-02 (07.12.2026) überarbeitet „Bearbeiten“ jedes fertige Dokument
wie eine Rechnung unter derselben Nummer: Angebote, Auftragsbestätigungen,
Rechnungen, Anzahlungsrechnungen, Mahnungen, Lieferscheine und Packlisten.
Ausgenommen sind Korrekturen (Gutschrift/Lastschrift) mit ihrer eigenen
Betragsgrenze und zurückgezogene Angebote. Ein Angebot behält dabei seinen
Status samt Annahme; die frühere Fassung bleibt im Archiv. Bei Angeboten und
Auftragsbestätigungen darf der neue Betrag nicht unter die bereits gestellten
Anzahlungen fallen (`deposits_exceed_order`). Die Gültigkeitsfrist eines
Angebots wird ab dem unveränderten Ausstellungsdatum neu berechnet.

Angebote, die vor DOC-REV-02 überarbeitet wurden, behalten ihren nummerierten
Nachfolger. Bearbeitet wird dann nur noch dieser neuere Beleg; das Original
antwortet mit `invalid_state`.

Für fertige Rechnungen, Anzahlungsrechnungen und Auftragsbestätigungen öffnet
„Korrigieren“ nach Wahl von Gutschrift oder Lastschrift den verknüpften
Korrekturentwurf im Editor. Die ausgestellten Belege behalten Nummer, PDF
und gespeicherten Stand.

### Fertige Rechnungen überarbeiten

„Bearbeiten“ warnt bei einer finalisierten Rechnung oder Anzahlungsrechnung vor
möglichem vorherigem Versand. Die Bestätigung öffnet den regulären Editor mit
den bisherigen Positionen, Preisen, Steuern, Rabatten, Texten und Fristen. Der
Entwurf kann gespeichert und erneut geöffnet werden. Bis zur Veröffentlichung
bleibt die bisherige Rechnung aktiv. „Überarbeitung finalisieren“ setzt die
neue Fassung unter derselben Rechnungsnummer und demselben Ausstellungsdatum
als aktuelles PDF ein. Die Angaben zur Überarbeitung stehen im Archiv.
Die App sendet das PDF auf ausdrücklichen Aufruf von „Bereitstellen“.

Wenn der Hauptkontakt des Events gewechselt hat, kann der Rechnungseditor ihn
unter „Kopfdaten und Einleitung“ als Rechnungsempfänger übernehmen.
„Änderungen speichern“ aktualisiert den Rechnungsentwurf. Die Vorschau zeigt
die gespeicherte Anschrift. Das gilt auch für den Entwurf einer Überarbeitung.

Die bisherigen PDF-Fassungen und bereits erstellte Berichtigungs-PDFs stehen
über „Bearbeiten“ → „Frühere Fassungen“ zur Verfügung. Bereits versendete
Anhänge behalten ihre gespeicherten PDF-Dateien. Erfasste Zahlungen bleiben
bestehen. Eine falsche Zahlung wird storniert
(`POST /api/v1/documents/:id/payments/:paymentId/cancel`, optional `note`): Die
Zeile bleibt mit Zeitpunkt, Person und Grund erhalten und zählt in keiner Summe
mehr. Bereits angelegte Aufgaben eines Ablaufs bleiben stehen. Der neue Zahlbetrag muss zu ihnen und zu bereits verrechneten
Anzahlungen passen.

`POST /api/v1/documents/:id/same-number-revision` öffnet mit der Version des
Dokuments den vorhandenen Überarbeitungsentwurf oder legt ihn an; die Antwort
nennt `predecessorDocumentId` und `predecessorNumber`. Die früheren Namen
`/invoice-revision` und `/revision` antworten gleich. Migration 0115 erlaubt
verknüpfte Entwürfe für jede Belegart. Der Entwurf
verwendet die bestehenden Routen für Speichern, Vorschau und Finalisieren. Er
erscheint außerhalb des Editors nicht als zusätzliche Rechnung. Bei der
Finalisierung erhält die bestehende Rechnung die neue Fassung, die bisherige
Fassung landet atomar im Archiv, und der Entwurf wird aufgelöst. Ein erneuter
Finalisierungsaufruf mit derselben Entwurf-ID liefert die bestehende Rechnung.

`GET /api/v1/documents/:id/amendments` listet archivierte PDFs. `fullInvoice`
kennzeichnet eine frühere vollständige Rechnungsfassung. `GET
/api/v1/documents/:id/amendments/:revision/pdf` öffnet das zugehörige PDF. Die
Ablage aus Migration 0094 bleibt für frühere Berichtigungs-PDFs erhalten.
Migration 0095 ergänzt archivierte Rechnungsfassungen und erlaubt verknüpfte
Rechnungsentwürfe.

## Lebenszyklus

| Zustand     | Bedeutung                                                  | Nummer               | Snapshot/PDF                   |
| ----------- | ---------------------------------------------------------- | -------------------- | ------------------------------ |
| `draft`     | bearbeitbarer Snapshot, Angebot auch ohne Vorlage          | keine                | keiner                         |
| `final`     | finalisiert, Fassungen atomar überarbeitbar                | eindeutig je Mandant | HTML-Hash und PDF-Hash gesetzt |
| `withdrawn` | zurückgezogen (Domänenregel vorhanden, noch kein Endpunkt) | keine                | keiner                         |

Die Übersicht `GET /api/v1/documents` liefert die Kopfdaten ohne Positionen und
Hashes, neueste zuerst, und lässt sich nach Event, Art und Zustand filtern.
Der optionale Filter `q` durchsucht Belegnummer, Betreff und den zugeordneten
Kunden (Name oder Ansprechpartner) ohne Unterscheidung von Groß-/Kleinschreibung.
Er akzeptiert bis zu 100 Zeichen und muss nach dem Trimmen Inhalt enthalten.
Prozentzeichen und Unterstriche werden wörtlich gesucht. Die Suche bleibt auf
den angemeldeten Mandanten beschränkt und wird vor `limit`/`offset` angewandt.
Die Dateienansicht speichert diese Suche in `df_q`, getrennt von der globalen
Suche, und setzt bei einer Änderung die Dokumentseite zurück.
Ein `POST /api/v1/documents` kopiert ohne eigene `lines` die Positionen der
Vorlage. Die Dokumentart stammt immer aus der Vorlage, damit Art und Vorlage
nicht auseinanderlaufen. Summen werden aus den Bruttopreisen in Cent berechnet
und schon im Entwurf gespeichert.

`current=true` (DOC-CURRENT-01) liefert nur, was noch auf einen Schritt wartet:
Entwürfe; unbeantwortete Angebote, solange der Eventtag nicht vorbei ist;
angenommene Angebote ohne Auftragsbestätigung oder Rechnung;
Auftragsbestätigungen ohne Rechnung; Rechnungen und Anzahlungsrechnungen mit
offenem Betrag. Eine frei geschriebene Rechnung desselben Events erledigt den
angenommenen Auftrag mit. Ersetzte Fassungen, zurückgezogene Dokumente und
Angebote oder Aufträge abgesagter und gelöschter Events fehlen; eine offene
Forderung bleibt auch dann stehen.

`issued_at` ist das auf dem Dokument gedruckte Datum: beim Entwurf der
Anlagezeitpunkt, beim Finalisieren der Ausgabezeitpunkt. `finalized_at` ist
identisch mit dem Ausgabezeitpunkt.

## Finalisieren

### Angebot ohne Vorlage (BKP017.1)

`POST /api/v1/documents/blank-offer` verlangt `eventId` und `contactId` als
mandantengebundene UUIDs sowie die vorhandene Anmeldung/Administratorberechtigung
und CSRF-Prüfung. Es entsteht ausschließlich ein Angebotsentwurf: `templateId`
ist `null`, Betreff „Angebot“, Einleitung/Schluss leer, Gültigkeit 14 Tage,
Version 1, keine Positionen und Summen 0 Cent. Keine Geschäftsnummer, PDF oder
Vorlage wird angelegt. Der bisherige Vorlagen-POST bleibt unverändert.

In Event → Dateien → Neues Angebot steht „Ohne Vorlage“ zur Wahl, auch wenn es
keine aktive Angebotsvorlage gibt. Ein zugeordneter Kontakt bleibt Voraussetzung.
Nach der Blankoanlage öffnet der vorhandene Editor mit neutralem Leerhinweis.
Freie Positionen und Katalogprodukte verwenden denselben Ablauf wie andere
Angebotsentwürfe. Vor dem Speichern, der PDF-Vorschau und der Finalisierung muss
mindestens eine gültige Position vorhanden sein; leere Entwürfe verbrauchen keine
Nummer. Nach dem Speichern sind eigene Texte und Positionen unabhängig von
Vorlagen vorhanden. Finale PDFs bleiben unveränderbar.

Migration `0035_blank_offer_drafts` erlaubt eine nullable Vorlagenreferenz und
behält den zusammengesetzten Mandanten-Fremdschlüssel. Ein neuer Check erlaubt
Vorlagenlosigkeit nur bei Angeboten mit Event, Kontakt und vollständigen eigenen
Inhaltsfeldern. Alte vorlagengebundene Dokumente werden nicht verändert. Es gibt
keinen neuen dauerhaften Idempotenzschlüssel für die Anlage: Eine verlorene oder
unplausible Erfolgsantwort sperrt das direkte erneute Anlegen im UI. Zuerst
„Angebote aktualisieren“ und den Bestand prüfen; ein Browserneustart ersetzt
keine serverseitige Wiederholungsgarantie.

### Optionale Positionen (DOC-OPTION-01)

Leistungspositionen können `optional: true` tragen; ohne Angabe gelten sie als
regulär. Ihr Einzelbetrag bleibt sichtbar, die Position wird mit „Optional:“
gekennzeichnet und nicht in Netto, Steuergruppen oder Brutto eingerechnet. Ein
Hinweis unter der Summe erklärt dies. Der Status bleibt beim Kopieren in
Folgebelege und Angebotsfassungen erhalten. Ein Beleg mit ausschließlich
optionalen Positionen kann wie andere Nullbetragsbelege finalisiert werden.
Bei Schlussrechnungen mit Optionen dürfen verrechnete Anzahlungen weder den
korrigierten Auftrag noch den nichtoptionalen Rechnungsbetrag übersteigen.
Bestehende finale PDFs bleiben unverändert. Migration
`0060_document_optional_positions` ergänzt den Status.

### Angebotsfassungen (DOC-REV-01)

`POST /api/v1/documents/:id/revision` erzeugt für ein finalisiertes, nicht
zurückgezogenes Angebot einen verknüpften Entwurf und benötigt die aktuelle
`version`. Wiederholungen liefern dieselbe Folgefassung. Eine neue Nummer wird
erst beim Finalisieren vergeben; die ursprüngliche Fassung, ihr PDF, ihre
Annahme und bestehende Folgebelege bleiben unverändert. Aus einer Fassungsfolge
ist höchstens eine Auftragsbestätigung möglich. Sehr alte Angebote ohne
gespeicherte Textinhalte können nicht überarbeitet werden. Migration
`0058_offer_revisions` speichert die mandantengebundene Vorgängerbeziehung.

### Eigene Entwurfstexte (BKP016.1)

Neue Dokumententwürfe kopieren Betreff, Einleitungs-/Schlusstext und
`validityDays` aus der Vorlage. Spätere Vorlagenänderungen verändern diese Werte
nicht. Die Positionen sind ebenfalls eigene Kopien. Der Editor bearbeitet Texte,
Gültigkeit und Positionen von Angebotsentwürfen.

`PUT /api/v1/documents/:id/draft` ersetzt die vier Inhaltsfelder mit der
erwarteten `version`. Seit BKP016.3 kann optional `lines` mitgesendet werden:
eine vollständige Liste von 1 bis 1000 Positionen. Beschreibung, Menge, Einheit,
Bruttopreis in Cent, Steuer und Rabatt werden validiert; Produktbezüge müssen
zum Mandanten gehören (ein bestehender archivierter Bezug bleibt erlaubt). Texte,
Positionen und neu berechnete Summen werden atomar gespeichert. Ohne `lines`
bleiben Positionen und Summen unverändert, auch ihre IDs. Ein mitgesendeter
Positionssatz erhält neue Zeilen-IDs; diese sind keine externen Belegreferenzen. Veraltete Versionen liefern `409 conflict`, abgeschlossene
Dokumente `409 invalid_state`. Eine bestätigte Speicherung erhöht die Version
und erzeugt genau einen `document.updated`-Audit-Eintrag. Nach einer verlorenen
Antwort ist der Ausgang unklar: zuerst neu laden, statt den Schreibauftrag
blind zu wiederholen. Ein Retry mit alter Version kann keine zweite Änderung
auslösen. Betreff und Texte erlauben dieselben Platzhalter wie Vorlagen;
unbekannte Platzhalter sind ungültiger Inhalt.

Seit DOC-TEXT-01 kann `lines` neben unveränderten Leistungspositionen auch
Infotexte der Form `{ "kind": "info", "description": "…" }` enthalten.
Der Text ist nicht leer, höchstens 4000 Zeichen lang und enthält kein Nullzeichen.
Reihenfolge und Zeilenumbrüche bleiben in Vorschau, PDF und Folgebelegen erhalten;
Infotexte erhalten weder Positionsnummer noch Preis oder Steuer und zählen nicht
zu Summen. Ein reiner Infotextentwurf kann gespeichert und angesehen, aber nicht
finalisiert werden. Die Anfrage ist auf 1 MiB begrenzt; der Editor meldet zu große
Entwürfe vor dem Speichern. Vorhandene freie Infotextzeilen bleiben lesbar und bearbeitbar; neue Infotexte werden an Positionen gepflegt. Vorlagen unterstützen diese Infotexte noch nicht.
Migration `0057_document_information_rows` ergänzt den Zeilentyp und prüft die
zugehörigen Felder; bestehende Leistungszeilen bleiben unverändert.

Seit DOC-TEXT-02 kann eine Leistungsposition optional `infoText` (bis 4000
Zeichen) enthalten. Der Text gehört zur Position und erscheint im PDF unter
ihrem Namen. Katalogbeschreibungen werden beim Einfügen kopiert und können im
Entwurf bearbeitet werden; Folgebelege übernehmen sie. Beim Löschen der Position
entfällt auch ihr Text. Migration `0059_document_position_info_text` ergänzt das
Feld; bestehende freie Textzeilen und finale PDFs bleiben unverändert.

Migration `0034_document_draft_content` ergänzt nullable Inhaltsfelder mit
Längen-/Gültigkeitsprüfung. Bereits bestehende Dokumente werden nicht mit
vermeintlich historischen Texten nachbefüllt. Bei älteren Entwürfen erklärt der
Editor die fehlende Textkopie; eine ausdrückliche Speicherung übernimmt die
angezeigte aktuelle Vorlage. Bis dahin bleibt die bisherige Vorlagenauflösung
erhalten. Bereits finale PDFs werden weder neu gerendert noch verändert.

`GET /api/v1/documents/:id/preview` rendert ausschließlich den gespeicherten
Entwurf als PDF mit der Kennzeichnung „VORSCHAU“. Es wird keine Geschäftsnummer
vergeben, kein Artefakt abgelegt und kein Geschäfts-/Auditdatensatz verändert.
Vorschau und Finalisierung verwenden dieselbe Renderaufbereitung. Bei Angeboten
ergibt sich „Gültig bis“ aus dem jeweiligen Ausgabedatum und der gespeicherten
Tageszahl in der Mandantenzeitzone. Die Vorschau ist keine Finalisierung und
kann bei späterem tatsächlichem Ausgabedatum eine andere Frist zeigen. Mit der
Finalisierung wird die Frist einmalig als `valid_until` fixiert (BKP019.0) –
genau der Wert, den das finale PDF druckt. Spätere Statusänderungen lassen die
Frist und die PDF-Bytes unverändert.

Eine Vorschau ungespeicherter Eingaben wird nicht behauptet: zuerst speichern,
dann die Vorschau der gespeicherten Fassung öffnen. `POST
/api/v1/documents/:id/finalize` akzeptiert zusätzlich optional die erwartete
`version`; die vorhandenen Aufrufe ohne Body bleiben kompatibel. Der neue
Editor verwendet die geprüfte Version. Authentifizierung, Mandantentrennung,
CSRF für Schreibzugriffe und unveränderliche finale Artefakte bleiben erhalten.

`POST /api/v1/documents/:id/finalize` arbeitet in genau einer
Datenbanktransaktion:

1. Zeile sperren und den Übergang `draft → final` prüfen,
2. Nummer aus dem Nummernkreis der Dokumentart ziehen,
3. Snapshot aus eigenen Entwurfstexten (bei alten Entwürfen ohne Textkopie aus
   der Vorlage), Layout, Empfänger, Event und Positionen bauen,
4. PDF über Chromium rendern,
5. PDF inhaltsadressiert ablegen,
6. Zeile auf `final` setzen und `document.finalized` protokollieren.

Scheitert Schritt 4 oder 5, wird die Transaktion zurückgerollt: Das Dokument
bleibt Entwurf, die Nummer bleibt unverbraucht. Ein zweites Finalisieren wird
mit `409 invalid_state` abgewiesen; die Zeile bleibt unverändert.

Der Empfänger kommt aus dem verknüpften Kontakt, die Platzhalter `{{contact}}`,
`{{event}}`, `{{date}}`, `{{location}}` (wirksamer Ort: Freitext bei
`venueOverride=true`, sonst der Bestandsname; ein bewusst geleerter Ort lässt den
Platzhalter leer und die Erstellung mit `invalid_content` scheitern),
`{{eventType}}`, `{{package}}`,
`{{total}}` und `{{documentLink}}` aus Kontakt, Event und Summen. Fehlt ein
verwendeter Wert, schlägt das Finalisieren mit `400 invalid_content` fehl statt
ein unvollständiges Dokument zu erzeugen.

### Produkte im Angebotsentwurf (BKP016.4)

Neben „Freie Position hinzufügen“ öffnet „Produkt hinzufügen“ eine kleine
Katalogauswahl. Erst dann wird der Katalog geladen. Die Auswahl zeigt nur aktive
Produkte und deren Preisbasis/Steuer; „Als Position hinzufügen“ hängt die
gewählte Leistung als neue Position an. Das bloße Auswählen ändert den Entwurf
noch nicht. Vorhandene Eingaben werden nicht überschrieben, auch wenn die
Katalogantwort verzögert eintrifft. Schließen der Auswahl verwirft keine Position.

Die neue Position kopiert Produkt-ID, Namen als bearbeitbare Beschreibung,
Einheit, Steuer und den exakt umgerechneten Brutto-Einzelpreis; Menge beginnt
bei 1, Rabatt bei 0. Spätere Änderungen im Katalog verändern den gespeicherten
Snapshot nicht. Abweichende Beschreibungen/Preise bleiben dokumentbezogen.
Bestehende archivierte Produktbezüge bleiben beim Speichern erhalten; archivierte
Produkte werden lediglich nicht neu angeboten. Der Katalog wird nie geschrieben.

Ladefehler bieten „Katalog erneut laden“, ein leerer Katalog wird ausdrücklich
benannt. Freie Positionen und bereits vorhandene Eingaben bleiben dabei nutzbar.
Eine unmögliche Preisumrechnung fügt nichts hinzu. Katalogmeldungen stehen
getrennt von Speicher-/Konfliktmeldungen. Speichern, Vorschau und Finalisieren
verwenden unverändert den versionsgesicherten Ablauf; ungespeicherte Positionen
müssen vor der Vorschau gespeichert werden. Keine neue API oder Migration.

## Exakte Summen (BKP016.2)

Positionspreise bleiben Bruttobeträge in Cent. Rabatt wird zuerst auf den
Bruttobetrag angewendet; anschließend wird die enthaltene Steuer je Position
ermittelt. Zwischenprodukte und Summen verwenden Ganzzahlarithmetik mit
kaufmännischer Rundung auf volle Cent. Die API liefert weiterhin sichere
Integer-Centwerte; ein Ergebnis über `Number.MAX_SAFE_INTEGER` wird abgewiesen.
Damit verlieren auch große zulässige Beträge keine Cent durch Float-Zwischenwerte.
Bereits gespeicherte Dokumente werden nicht pauschal neu berechnet: finale PDFs
bleiben unverändert, Finalisieren eines Entwurfs übernimmt die neu berechneten
Snapshot-Summen atomar in den Datensatz. Bei früheren extrem hohen Entwürfen
können deshalb gespeicherte Altsummen bis zur Finalisierung von der neu
berechneten Vorschau abweichen. Ein Netto-Eingabemodus gehört nicht dazu.

### Produktpreise ausdrücklich übernehmen (BKP015.1)

Bei der Produktauswahl für eine Dokumentvorlage bezeichnet der Positionspreis
immer Brutto. Ein Nettopreis im Produktkatalog wird dafür anhand des
Produktsteuersatzes exakt auf den Brutto-Einzelpreis umgerechnet (100,00 Euro
netto mit 19 Prozent ergeben 119,00 Euro brutto); ein Brutto-Katalogpreis bleibt
unverändert. Ein Überlauf oder ungültiger Katalogwert verhindert die Übernahme
und erhält die bisherigen Positionseingaben. Der Produktdatensatz selbst wird
nicht geschrieben. Bereits gespeicherte Vorlagenpositionen, Entwürfe und finale
Dokumente werden nicht rückwirkend geändert. Bei früher falsch übernommenen
Netto-Produkten ist eine ausdrückliche Neuübernahme/Prüfung der Vorlage nötig.
Dies ist keine Netto-Eingabefunktion für Dokumentpositionen.

## Ablage

PDFs liegen außerhalb der Datenbank unter `AK_DOCUMENT_STORAGE`
(Standard `/data`, im Container ein Volume). Der Dateiname ist der
sha256-Hash der PDF-Bytes mit Endung `.pdf`; derselbe Inhalt überschreibt sich
also nie mit einem anderen. `snapshot_hash` ist der Hash des erzeugten HTML,
`pdf_hash` benennt das Artefakt. Dateien werden mit Rechten `0600` geschrieben.

Im Testbetrieb hängt `ak-test-documents.volume` am API- **und** am
Worker-Container, im Compose-Betrieb das Volume `documents` an `api` und
`worker`; beide setzen `AK_DOCUMENT_STORAGE=/data`. Die API schreibt die PDFs,
der Worker liest sie als Mail-Anhang. Fehlt das Volume am Worker, endet jeder
Versand mit Anhang in `mail_outbox` als `failed` mit
`attachment_unavailable`, Mails ohne Anhang gehen weiter raus. Das Image legt
`/data` bereits dem Containerbenutzer gehörend an, damit ein frisches Volume
nicht root gehört.

## API

| Route                                  | Erfolg                                                                                                                                                                                                                                                           | Fehler                                                                                                                          |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/documents`               | `201` Dokument                                                                                                                                                                                                                                                   | `400` ungültige Positionen/Vorlage, `404` fremde Referenz                                                                       |
| `PUT /api/v1/documents/:id/draft`      | `200` aktualisierter Angebotsentwurf                                                                                                                                                                                                                             | `400` Inhalt/Version, `404`, `409` Konflikt oder falscher Zustand                                                               |
| `POST /api/v1/documents/totals`        | `200` `netMinor`, `taxMinor`, `grossMinor`, `discountMinor`, `payableMinor` (Rabatt-Werte `null` ohne Gesamtrabatt) für `lines` und optional `totalDiscountKind`/`totalDiscountValue`; rechnet wie das Speichern, liest und schreibt nichts (DOC-LIVE-TOTALS-01) | `400` Positionen oder Rabatt, `401`, `403` CSRF                                                                                 |
| `GET /api/v1/documents/:id/preview`    | `200` Vorschau-PDF, `no-store`                                                                                                                                                                                                                                   | `400` fehlender Inhalt, `404`, `409` falscher Zustand, `500` Renderfehler                                                       |
| `POST /api/v1/documents/:id/finalize`  | `200` finales Dokument                                                                                                                                                                                                                                           | `400` fehlende Nummer/Inhalt, `404`, `409` bereits final, `500` Render-/Ablagefehler                                            |
| `GET /api/v1/documents`                | `200` Liste (Filter `eventId`, `kind`, `state`, optional `q`, `from`/`to`, `limit`, `offset`, `include=metadata`, `current=true`)                                                                                                                                | `400` ungültiger Filter                                                                                                         |
| `GET /api/v1/documents/receivables`    | `200` `{ count, openMinor, overdueCount, overdueMinor }`: alle finalen Rechnungen und Anzahlungsrechnungen mit offenem Betrag, Summe des noch Offenen, davon überfällig (QW4)                                                                                    | `401`/`403`                                                                                                                     |
| `GET /api/v1/documents/:id`            | `200` Dokument                                                                                                                                                                                                                                                   | `404`                                                                                                                           |
| `GET /api/v1/documents/:id/pdf`        | `200` PDF (`application/pdf`)                                                                                                                                                                                                                                    | `404` Entwurf, fremdes Dokument oder fehlendes Artefakt, `500` Ablagefehler                                                     |
| `GET /api/v1/document-layout`          | `200` gespeichertes Layout                                                                                                                                                                                                                                       | `404` noch nicht eingerichtet                                                                                                   |
| `POST /api/v1/document-layout`         | `201` bewusst angelegtes Layout                                                                                                                                                                                                                                  | `400` ungültige Felder, `409` bereits vorhanden                                                                                 |
| `PUT /api/v1/document-layout`          | `200` aktualisiertes Layout                                                                                                                                                                                                                                      | `400` ungültige Felder/Version, `404`, `409` Versionskonflikt                                                                   |
| `POST /api/v1/document-layout/preview` | `200` fiktive PDF-Vorschau der übergebenen Werte, `no-store`                                                                                                                                                                                                     | `400` ungültige Felder, `403` fehlende Berechtigung, `404` fehlendes referenziertes Logo, `500` neutrale Speicher-/Renderfehler |
| `PUT /api/v1/document-layout/logo`     | `200` Layout mit Logo                                                                                                                                                                                                                                            | `400` falsche Bildbytes, `404` kein Layout, `413` zu groß, `415` fremder Typ                                                    |

Alle Routen verlangen eine angemeldete Betreiberberechtigung, die
CSRF-Prüfung gilt wie bei den übrigen schreibenden Endpunkten. Jede Abfrage ist
auf den Mandanten begrenzt; fremde IDs liefern `404`.

## Dokumentlayout in Einstellungen (BKP018.1)

„Dokumentlayout“ zeigt den gespeicherten Absender und die vorhandene Gestaltung.
Erst „Bearbeiten“ öffnet die Felder; eine noch fehlende Konfiguration wird über
„Layout einrichten“ ausdrücklich begonnen und gespeichert. Absenderdaten werden
nicht erfunden oder automatisch aus Kunden-/Eventdaten übernommen. Schrift,
Farben und Nummernoptionen stehen in einer aufklappbaren Darstellungsgruppe.
Die Administrationsfarben bleiben davon unabhängig. Im gespeicherten Layout
öffnet „Logo hinzufügen“ beziehungsweise „Logo ersetzen“ die Dateiauswahl.
Auswahl allein schreibt nichts; erst die gesonderte Uploadaktion übernimmt
die PNG-/JPEG-Datei bis 512KiB. Während der Inhaltsbearbeitung steht kein
Logo-Upload zur Verfügung. Die PDF-Vorschau zeigt das gespeicherte Logo; eine
separate Thumbnail- oder Löschfunktion gehört nicht zu diesem Ablauf.

Upload und Layoutbearbeitung laufen nacheinander. Die bestätigte vollständige
Antwort aktualisiert die Layoutversion, eine alte Vorschau wird verworfen.
Nach Netzwerk-/Serverfehler oder unplausibler Antwort ist der Ausgang unklar:
kein automatisches Wiederholen, sondern ausdrücklich den Bestand laden. Ein
fehlgeschlagener Abgleich kann erneut geladen werden, ohne nochmals hochzuladen.
Die Auswahl bleibt bis zur bestätigten Übernahme beziehungsweise zum Abgleich
erhalten. Andere autorisierte Tabs können das Logo weiterhin ersetzen; der
bestehende Logo-Endpunkt besitzt keine erwartete Versionsnummer.

Erstanlage nutzt POST, Änderungen nutzen PUT mit der geladenen Version. Eine
bestätigte gültige Speicherantwort wird direkt übernommen. Nach Konflikt oder
unklarem Speicherausgang bleiben die Eingaben erhalten; vor erneutem Speichern
muss der tatsächliche Bestand bewusst geladen werden. Ein Ladefehler gilt nie
als Beleg für ein fehlendes Layout. Vorhandene Home-/Dateien-/Suchnavigation
berücksichtigt den registrierten Änderungszustand; dies ist keine Behauptung,
dass sämtliche historischen Navigationswege der gesamten App bereits schützen.

Die Vorschau verwendet die aktuellen, auch ungespeicherten Layoutfelder.
Unter **Einstellungen → Dokument-Layout → Geschäftsfußzeile** lassen sich
drei Klartextspalten pflegen; Absender, Steuernummer und **Bankverbindung**
kommen aus **Einstellungen → Stammdaten**. Jede Spalte erlaubt bis zu vier
Zeilen mit je 48 Zeichen. Ist eine Bankverbindung
hinterlegt, erscheint sie in der vierten Spalte auf allen neu erzeugten
Geschäftsbelegen. Drei und vier Spalten sind jeweils gleich breit und
linksbündig innerhalb der Seitenränder. Die PDF-Fußzeile erscheint auf jeder
Seite. Aktivierte Seitenzahlen stehen darunter mittig.

Die optionalen API-Felder heißen `footerLeft`, `footerCenter`, `footerRight`
und `bankAccount`. Ein ausgelassenes Feld behält seinen gespeicherten Wert.
Ein leerer Wert leert die jeweilige Spalte. Die Migrationen `0056` und `0093`
ergänzen die Layoutfelder mit leeren Standardwerten. Neue PDFs und ihre Vorschauen zeigen
tatsächliche Rabatte an der jeweiligen Position. Bereits finale PDFs werden
weiterhin aus dem gespeicherten Artefakt ausgeliefert.
`POST /api/v1/document-layout/preview` akzeptiert keine Versions-/Tenant-/Logo-
Schlüssel aus dem Request. Die API prüft aktive Mandantenberechtigung und nutzt
nur den eigenen gespeicherten Logoverweis. Empfänger, Leistungen und Nummer
„VORSCHAU“ sind fiktiv; keine Geschäftsnummer wird vergeben, kein Layout,
Kontakt, Event, Dokument, Artefakt oder Audit geschrieben. Die Antwort ist eine
PDF mit `Cache-Control: no-store`; bei fehlenden Logobytes/Renderfehlern wird
kein vermeintlich erfolgreiches Ergebnis geliefert. Die Oberfläche bietet nach
Prüfung der PDF eine ausdrücklich angeklickte Vorschau/Download-Verknüpfung,
keine automatische Popupöffnung oder eingebetteten aktiven Fremdinhalte.
Änderungen an den Feldern machen eine ältere Vorschau ungültig; Blob-URLs werden
bei Ersatz und beim Verlassen der Komponente widerrufen.

### Mehrwertsteuer und Kleinunternehmerregelung (KU-01 bis KU-03, RG-06)

**Einstellungen → Dokumente → Mehrwertsteuer** (wie Bookitup) führt den
allgemeinen **MwSt.-Satz** und den Schalter „Kleinunternehmerregelung
(§ 19 UStG)“. Die Seite setzt ein eingerichtetes Dokument-Layout voraus und
verweist sonst darauf. Satz und Zusatzerklärung werden über eigene Knöpfe
gespeichert; der Schalter wirkt sofort, das Einschalten nach Rückfrage. Alle
Änderungen teilen die Layoutversion (Konflikt → neu laden).

- **Satz ändern:** Produkte und Vorlagenpositionen mit dem bisherigen Satz
  erhalten den neuen. Neue Positionen und Produkte starten mit dem
  allgemeinen Satz (vorher fest 19 %).
- **Regel einschalten:** setzt in einer Transaktion die Steuersätze aller
  Produkte, Vorlagenpositionen und Positionen offener Entwürfe (außer
  Rechnungskorrekturen) auf 0 % und rechnet die Entwurfssummen neu
  (Version + 1). Der Satz ist dann gesperrt.
- **Regel ausschalten:** Produkte und Vorlagenpositionen mit 0 % erhalten
  wieder den allgemeinen Satz; offene Entwürfe bleiben, wie sie sind.
- Finale, zurückgezogene Belege und Rechnungskorrekturen bleiben immer
  unverändert.

Die Zusatzerklärung (1–500 Zeichen, Zeilenumbrüche erlaubt, sonst keine
Steuerzeichen) ist mit dem Bookitup-Standardtext vorbelegt. Neue PDFs und
Vorschauen zeigen bei aktiver Regel nur „Gesamtbetrag“, keine Steuerzeilen
nach Gesamtrabatt und die Erklärung direkt unter den Summen. Ein Beleg mit
einer Position über 0 % druckt unverändert mit Steuerausweis und ohne
Erklärung, damit keine berechnete Steuer verschwiegen wird. Die
Layoutvorschau druckt die gespeicherte Regel.

Bei aktiver Regel blenden Produkt-, Vorlagen- und Dokumenteditor Steuersatz
und Preisbasis aus, solange der Satz 0 % ist; der Einzelpreis heißt dann
„Einzelpreis in Euro“, und die Summen des Dokumenteditors zeigen nur den
Gesamtbetrag. Eine Position über 0 % zeigt ihre Felder weiter. Die Oberfläche
liest die Einstellungen einmal nach der Anmeldung und übernimmt gespeicherte
Änderungen sofort; ein Ladefehler gilt als „aus, 19 %“.

API: `GET`/`PUT /api/v1/vat-settings` mit `vatBasisPoints` (0–10000),
`smallBusiness`, `smallBusinessNote` und Pflichtfeld `version`; ausgelassene
Felder bleiben. Das Layout-API nimmt `smallBusiness`/`smallBusinessNote`
weiter an. Migrationen `0105` (Regel, Erklärung) und `0106` (Satz, Standard
1900). Bookitup-Abgleich:
[bookitup-parity/small-business-2026-12-06.md](bookitup-parity/small-business-2026-12-06.md).

## PDF-Seitenzählung (BKP018.0b)

Wenn `showPageNumbers` aktiv ist, erzeugt der vorhandene HTML-Renderer eine
native Chromium-`@page`-Marginbox rechts unten mit „Seite X von Y“.
`counter(page)` und `counter(pages)` folgen den tatsächlichen Druckseiten;
ein fester Absatz am Dokumentende wird nicht mehr verwendet. Bei deaktivierter
Option fehlt diese Marginbox vollständig. Farbe und Schrift folgen dem
Dokumentlayout. Der Testcontainer verwendet Chromium 156; die Referenzprüfung
mit dem echten Renderer umfasst ein- und mehrseitige synthetische Dokumente.
Bereits final gespeicherte HTML-/PDF-Artefakte werden nicht neu gerendert oder
verändert; die Korrektur gilt nur für neu erzeugte Vorschauen und Finalisierungen.
Die Browserprüfung legt PDF-Smoke-Artefakte ab, seitenweise Text-/Bildprüfung ist
zusätzliche lokale QA ohne neue Laufzeit- oder Parserabhängigkeit.

## Logo

Das Layout kann genau ein Logo tragen. `PUT /api/v1/document-layout/logo`
nimmt einen rohen PNG- oder JPEG-Körper bis 512KiB (524.288 Bytes) an. Geprüft werden
die magische Signatur gegen den angegebenen Inhaltstyp und die Größe; ein
umbenanntes Fremdformat wird abgewiesen. Die Bytes liegen außerhalb der
Datenbank. Neue Uploads erhalten einen eindeutigen Schlüssel
`logo-<mandant>-<upload-uuid>.png|jpg`; bereits gespeicherte Legacy-Schlüssel
`logo-<mandant>.png|jpg` bleiben gültig. Migration 0036 erhält diese Referenzen,
bindet neue Schlüssel an den Mandanten und prüft die Zuordnung von Endung
und Medientyp. Unter der Mandantensperre wird zuerst
die Administratorberechtigung geprüft, erst danach eine neue Datei geschrieben.
Zeiger, Version und `document_layout.updated` werden gemeinsam transaktional
geändert. Ein abgewiesener oder fehlgeschlagener Upload überschreibt niemals
die aktive Datei. Alte Logodateien bleiben für Sicherungsreferenzen und bereits
laufende Vorschauen erhalten; dieser Slice führt keine automatische Bereinigung
ein. Bei unklarem Datenbank-Commit wird eine möglicherweise unreferenzierte neue
Datei gegenüber dem Risiko bevorzugt, aktive Bytes zu löschen. Speicher und
Datenbank müssen gemeinsam gesichert werden; ein DB-Dump enthält keine Bilder.
Der bestehende Uploadvertrag bleibt unverändert: keine erwartete Version im
Request, bei konkurrierenden autorisierten Uploads gewinnt der zuletzt erfolgreich
unter der Mandantensperre gespeicherte Zeiger.
Beim Finalisieren liest der Dokumentdienst das Logo und
bettet es als `data:`-URI in das HTML ein, damit die PDF ohne externe Quelle
deterministisch bleibt. Fehlt ein eingetragenes Logo, bricht das Finalisieren
mit `missing_reference` ab, statt still ohne Marke zu drucken.

## Liste: Filter, Seiten und Metadaten (H035)

Alle neuen Parameter sind optional. Ohne `limit`, `offset` und `include` bleibt
der Abruf unverändert: ein Array mit genau den bisherigen Feldern, ohne
Pagination, neueste zuerst (`issued_at` absteigend, dann `id` absteigend).

- `from`/`to` (`YYYY-MM-DD`, echte Kalendertage) filtern `issued_at` über
  inklusive Tage in der Zeitzone des Mandanten. Die Obergrenze ist der nächste
  lokale Mitternachtspunkt (halboffen), damit 23- und 25-Stunden-Tage der
  Zeitumstellung exakt bleiben. `from > to` ist `400`.
- `limit` ist eine Obergrenze von 1 bis 100 und liefert höchstens genau so
  viele Zeilen; `offset` ist ≥ 0. Beide sind Integer, sonst `400`. Ohne `limit`
  wird nichts abgeschnitten. Eine Gesamtzahl gibt es bewusst nicht; einen
  „es gibt mehr“-Hinweis leitet die Oberfläche aus einer zusätzlich
  angeforderten Zeile ab.
- `include=metadata` ergänzt je Zeile `eventName` (mandantengebundener
  Left Join, nie eine Abfrage pro Zeile), `issuedDate` (dasselbe `issued_at`
  als lokales `YYYY-MM-DD`) und `pdfAvailable`. `pdfAvailable` folgt exakt der
  PDF-Route: `final` **und** Nummer **und** pdf-Hash. Hashes, Snapshot-HTML und
  Ablageschlüssel verlassen den Server nicht.
  Seit UI-BKP-05 außerdem `eventStatus` (Statuscode des verknüpften Events,
  sonst `null`) sowie `offerStatus`, `validUntil` und `offerExpired` mit
  denselben Werten wie `include=offer` (andere Zeilen: `null`/`false`). Die
  Übersicht zeigt daraus die Fristetiketten und den Statuspunkt der Event-Pille.
  Seit DOC-QUICK-01 sagt `hasFollowUp`, ob bereits eine Auftragsbestätigung oder
  Rechnung auf dieses Dokument folgt; nur sonst bietet das Zeilenmenü sie an.
- `issued_at` ist das Dokumentdatum (Entwurf: Anlagezeitpunkt, final:
  Ausgabezeitpunkt). Ein `created_at` existiert nicht, deshalb filtern und
  sortieren Liste und Oberfläche ausschließlich über dieses Feld.

Die Oberfläche unter „Dateien“ (`#files`) ist seit UI-01 an die beobachtete
Bookitup-Dokumentübersicht angeglichen (Beleg B36, Browserbeobachtung –
kein REA-Beleg): ab 1280 px führt links eine **Dokument-Kontextspalte** die
Filter in der Gruppierung Dokumentart / Datumsbereich / Status, die
Zahlungs-/Fälligkeitsfilter stehen zurückhaltend in der eingeklappten
Untergruppe „Zahlung und Frist“. Darunter greift ein kompakter Zugang
„Filter, N aktive Kriterien“ über der Liste, der einen Entwurfs-Drawer
öffnet („Ergebnisse anzeigen“ schreibt genau einen URL-Eintrag,
„Abbrechen“/Escape verwirft den Entwurf). Die Liste bleibt eine ruhige
kompakte Tabelle in der Reihenfolge Status · Dokument · Datum · Betrag ·
Fällig · Event · Zahlung · Aktionen; die Zeilenaktionen sind die vorhandenen
PDF- und Eventlinks. Die URL (`df_*`) bleibt die einzige Zustandsquelle für
Filter, History/Back, Paging und Geschäftsregeln sind unverändert; die
Dateibibliothek bleibt als eigene Region darunter getrennt erreichbar. Die
in der Referenz sichtbaren Suchfelder (Kunde/Nummer) sind ohne Such-API
bewusst nicht gebaut (eigener späterer Slice).

Die Projektion zeigt Art und
Nummer, Datum, Eventname, Status und den exakten Bruttobetrag. Eine PDF wird
nur für `pdfAvailable` verlinkt und erst beim Klick geladen; Entwürfe verweisen
auf ihr Event. Es gibt keinen Portalstatus und keine Gesamtsumme. Der
Geschäftsdokumentindex wird seit BKP020.1 von der eigenen „Dateibibliothek“
unterhalb ergänzt (Upload/Download/Archiv von PDF/PNG/JPEG/ZIP, siehe
[Dateibibliothek](files.md)); Standarddateien und Eventverknüpfungen bleiben
offene Folgeslices.

## Oberfläche

In der Eventakte steht unter „Dateien“ der Abschnitt „Angebote“. Er listet
Nummer, Zustand, Datum und Bruttobetrag der Dokumente dieses Events und legt aus
einer aktiven Angebotsvorlage einen Entwurf mit dem Hauptkontakt an.
„Bearbeiten“ öffnet genau einen Angebotseditor mit Betreff, Einleitung,
Schlusstext und Gültigkeit in Tagen. Vorhandene Positionen lassen sich mit
Beschreibung, Menge, Einheit, Brutto-Einzelpreis, Steuer und Rabatt bearbeiten;
freie Positionen können ergänzt oder entfernt werden. Die vorhandenen exakten
Dezimalhelfer übersetzen Euro/Prozent in Cent/Basispunkte, ohne Float-Konvertierung.
Die angezeigte Gesamtsumme bezeichnet ausdrücklich den gespeicherten Stand;
aktuelle Eingaben werden erst beim Speichern serverseitig berechnet. Ein
Dokumentpreis verändert weder Vorlage noch Produkt. Die Auswahl neuer Positionen
aus dem Produktkatalog folgt separat. Ungespeicherte Änderungen sperren Vorschau und Finalisierung;
Versionskonflikte und unklarer Speicherstatus erhalten die Eingaben und bieten
einen ausdrücklichen Neuabruf an. Nach bestätigtem Speichern ist die Vorschau
der gespeicherten Fassung verfügbar. Finalisieren erzeugt die nummerierte PDF;
der fertige Download bleibt in der Liste. Fehlt eine aktive Vorlage oder ein
Hauptkontakt, erklärt der Abschnitt das und deaktiviert die Anlage. Nach einer
bestätigten Anlage (mit oder ohne Vorlage) bleibt der gespeicherte Entwurf in
der Liste sichtbar und bedienbar, auch wenn der anschließende Listenabruf
scheitert; das Neuladen wird dann ausdrücklich als reine GET-Wiederholung
angeboten und nie blind erneut gesendet.

## Angebotsgültigkeit und -Status (BKP019.0)

Angebote tragen zwei getrennte Achsen: `state` beschreibt die Inhaltsreife
(Entwurf/final/zurückgezogen), der Fachstatus `offer_status` den
Geschäftsstand (versendet/angenommen/zurückgezogen). Beide werden nie
vermischt; ein Status ohne finalen Inhalt ist unmöglich. Erlaubte Übergänge:
auf ein finales Angebot ohne Anspruch „Versendet markieren“ oder
„Zurückziehen“, auf ein versendetes „Angenommen“ oder „Zurückziehen“, auf ein
angenommenes „Zurückziehen“; ein zurückgezogenes führt nur über
`POST /api/v1/documents/:id/reactivate` (`version`) zurück an die Stelle vor dem
Rückzug: angenommen, versendet oder noch ohne Anspruch. Dabei wird neu
reserviert, was der Rückzug freigab; Nummer, PDF und Annahmedaten bleiben.
Andere Belegarten lassen sich nicht zurückziehen, dort gilt die Korrektur. Ungültige Übergänge werden mit 409 abgewiesen, die
erneute identische Aktion ist ein wirkungsloser No-op ohne zweiten
Audit-Eintrag, jeder echte Wechsel ist versioniert und wird auditiert. Es
gibt keine Automatik: weder E-Mail-Eingang noch Druck erzeugen einen Status.
„Abgelaufen“ ist kein gespeicherter Wert, sondern wird aus `valid_until` in
der Mandantenzeitzone abgeleitet (gültig bis überschritten und weder
angenommen noch zurückgezogen). In der Event-Dateienansicht zeigt die
Angebotszeile Fachstatus, „Gültig bis“ und den abgeleiteten Ablauf; die
globale Dateiliste zeigt weiterhin nur die Inhaltsreife (Frist-/Statusfilter
folgen in einem späteren Unter-Slice). Rechts- oder Steuerbehauptungen sind
das ausdrücklich nicht.

### Annahmedaten (BKP019.a, AG-06/AG-08)

Die Annahme wird als kompakte Eingabe erfasst: Kanal ist Pflicht
(E-Mail, Telefon, unterschriebenes PDF, Sonstiges), dazu optional ein
Annahmezeitpunkt (Vorgabe jetzt, niemals in der Zukunft – gemeint ist die
Mandantenzeitzone), eine Notiz (bis 2000 Zeichen) und ein Anhang. Der Anhang
ist ein Verweis auf eine Datei der eigenen Bibliothek (nur nicht archivierte,
verfügbare Dateien wählbar; der Hinweis „unverprüft“ bleibt sichtbar – es
gibt weiterhin keinen Virenscan). Der Annahmezeitpunkt wird als eigener Wert
gespeichert und bleibt auch nach einem späteren Rückzug erhalten und lesbar;
derselbe Rückzug lässt die Annahmedaten unangetastet stehen. Eine erneute
Annahme mit identischen Angaben ist wirkungslos; abweichende Angaben werden
mit 409 abgewiesen (ein Korrekturpfad für bereits gespeicherte Annahmedaten
ist ein eigener späterer Slice). Eine gespeicherte Annahme verändert nie den
finalen Inhalt, die Nummer oder die PDF-Bytes des Angebots. Auch hier gilt:
keine Automatik aus E-Mail, keine Rechts- oder Beweiskraftbehauptung für ein
angehängtes unterschriebenes PDF.

### Rechnungsdatum, Leistungsdatum und Zahlungsziel (RG-07)

Rechnungs-, Anzahlungs- und Korrekturbelege tragen optional ein
**Leistungsdatum** und ein **Zahlungsziel** in Tagen (0 = sofort fällig).
Das **Rechnungsdatum ist das Ausstellungsdatum**. Seit DOC-DATE-01 ist es im
Entwurf jeder Dokumentart als „Dokumentdatum“ wählbar (siehe unten); leer gilt
der Tag des Finalisierens. Das **Fälligkeitsdatum wird beim Finalisieren eingefroren**:
Rechnungsdatum (Mandantentag) plus Zahlungsziel in Tagen, gerechnet in der
Mandantenzeitzone. Damit ist ein Zahlungsziel vor dem Rechnungsdatum
strukturell unmöglich. Beide Felder sind im Entwurf änderbar und danach
unveränderlich; gedruckt werden sie nur, wenn sie gesetzt sind (ohne Werte
verändert sich am Beleg kein Byte). Leistungsdaten in der Zukunft sind nicht
erlaubt – ein Leistungsdatum beschreibt eine Tatsache der Vergangenheit.

### Dokumentdatum (DOC-DATE-01)

Nutzauftrag 10.12.2026: Im Editor steht bei jeder Dokumentart das optionale
Feld **„Dokumentdatum“** (`documentDate`, `YYYY-MM-DD`, Mandantentag; Spalte
`documents.document_date`, Migration 0121). Leer bleibt alles wie bisher: Das
Dokument trägt den Tag des Finalisierens. Ein gewählter Tag – auch rückwirkend
oder in der Zukunft – wird beim Finalisieren als `issuedAt` (12:00 Uhr
Mandantenzeit, damit keine Zeitzone den Tag verschiebt) eingefroren und
gedruckt; Vorschau, „Gültig bis“ und Fälligkeit rechnen ab diesem Tag. Die
**Nummer** folgt weiter dem echten Zeitpunkt des Finalisierens (Nummernkreis und
Jahr). `PUT /api/v1/documents/:id/draft` nimmt `documentDate` optional an
(`null` = zurück zum Finalisierungstag, fehlend = unverändert); der Editor
sendet es nur, wenn es geändert wurde. Eine Berichtigung mit gleicher Nummer
behält das Datum der berichtigten Rechnung und lehnt das Feld ab.

Die Bankverbindung wird im Dokumentlayout gepflegt. Ein in einem älteren
Rechnungsentwurf gespeicherter Einzelwert bleibt als Rückfall verfügbar, bis
eine zentrale Bankverbindung gesetzt wird. Zeilenumbrüche werden im PDF
beibehalten.

Eine Rechnung gilt als **„Überfällig“**, sobald ihr Fälligkeitsdatum in der
Mandantenzeitzone überschritten ist und noch ein offener Betrag besteht –
abgeleitet, nie gespeichert; „fällig heute“ ist noch nicht überfällig, eine
spätere Zahlung hebt den Zustand auf (keine Historie „war überfällig“).
Das Badge „Überfällig“ erscheint neben dem Zahlungsstand; Korrekturen wirken
darüber: eine Gutschrift kann die Überfälligkeit heilen, eine Lastschrift
kann sie begründen.

Der Geschäftsdokumentindex filtert seit BKP019.e zusätzlich nach
**Zahlungsstand** (offen/teilweise bezahlt/bezahlt), **Fälligkeitsgrenzen**
(„fällig von/bis“) und **„Nur überfällig“** (Dreiwert: an/aus/egal) –
serverseitig, gemeinsam mit den bestehenden Filtern über eine einzige
Zustandsquelle in der URL (`df_*`-Namensraum). Die Filter rechnen mit
derselben Forderungsformel wie die Anzeige; die Liste zeigt Fälligkeitsdatum,
Zahlungsstand und das Badge „Überfällig“. Ohne Frist fällt ein Beleg bei
gesetzten Fristgrenzen heraus; „nicht überfällig“ ist die echte
Gegenmenge (enthält auch Belege ohne Frist).

**Ehrliche Grenze:** ein Mandanten-Default für Zahlungsziele und
Bankverbindung fehlt (spätere Einstellungen); ein Export der gefilterten
Dokumentliste folgt gesondert. Es wird keine Rechts- oder Steuerbehauptung
aufgestellt – kein Mahnwesen, keine Zinsen; „unterstützen“ heißt hier:
führen, drucken, prüfen – nicht die steuerliche Richtigkeit garantieren.

### Auftragsbestätigung aus einem Angebot (BKP019.b, AG-05)

Aus einem **finalen, angenommenen** Angebot entsteht ohne erneute
Positionserfassung eine Auftragsbestätigung: „Auftragsbestätigung erstellen“
legt einen Entwurf an, dessen Positionen 1:1 aus dem Angebot stammen
(Bruttobeträge, Steuer- und Rabattbasispunkte unverändert, keine Umrechnung)
und dessen Summen serverseitig exakt den Angebotsendsummen entsprechen. Der
Betreff lautet „Auftragsbestätigung für {{contact}}“, Einleitung und
Schlusstext übernimmt das Angebot; der Entwurf bleibt vollständig
bearbeitbar und finalisiert mit eigener Nummer wie jeder andere Entwurf.
Die Bestätigung trägt dauerhaft die Quelle („Aus Angebot AN-…“); genau eine
Bestätigung je Angebot (eine Dublette wird mit 409 abgewiesen, ohne
Nummernverbrauch). Angebot und Bestätigung sind danach unabhängig:
spätere Änderungen beeinflussen einander nie. Die Bestätigung ist ein
eigener Geschäftsbeleg und ausdrücklich **kein** Rechnungsbeleg – ohne
Rechts- oder Steuerbehauptung. Das Angebot selbst bleibt final und
unveränderlich; sein Angebotsstatus wird durch die Bestätigung nicht
berührt.

### Rechnung aus einer Auftragsbestätigung (BKP019.c1, RG-01)

Aus einer **finalen Auftragsbestätigung** entsteht mit „Rechnung erstellen“
ein Rechnungsentwurf: Positionen 1:1 (Bruttopreise, Steuer- und
Rabattbasispunkte unverändert), Summen exakt wie die Quelle, Betreff
„Rechnung für {{contact}}“, Einleitung/Schluss aus der Quelle – der Entwurf
bleibt bearbeitbar und finalisiert mit eigener Nummer im
Rechnungsnummernkreis. Genau eine Rechnung je Auftragsbestätigung (Dublette
wird mit 409 abgewiesen, ohne Nummernverbrauch); die Quelle bleibt als
„Aus Auftragsbestätigung AB-…“ sichtbar. Für zurückgezogene Aufträge
entsteht keine Rechnung aus der Bestätigung. Finalisierte Belege werden
durch eigene Korrekturbelege berichtigt.

**Ehrliche Grenze:** Anzahlungs-, Schluss- und Korrekturrechnungen sowie
Zahlungsverrechnung fehlen noch (eigene Folgeslices); „final“ bedeutet hier
„eingefroren“, nicht „rechtlich vollständig“ – Pflichtangaben nach § 14 UStG
(Leistungsdatum, Steuernummer, Zahlungsziel, Bankverbindung) sind noch nicht
ausgestattet. Es wird keine Rechts- oder Steuerbehauptung aufgestellt.

### Eigenständige reguläre Rechnung (DOC-BLANK-INVOICE-01, RG-01)

`POST /api/v1/documents/blank-invoice` nimmt `eventId`, `contactId` und eine
vom Client erzeugte `requestId` als UUIDs entgegen. Die Route verlangt eine
Admin-Sitzung und CSRF-Schutz. Für neue Entwürfe müssen das Event aktiv und
beide Referenzen im aktuellen Mandanten vorhanden sein. Migration 0055
erlaubt reguläre Rechnungen mit vollständigem Kontext ohne Vorlage und
Quellbeleg. Schlussrechnungen, Korrekturen und Anzahlungen ohne Vorlage
setzen weiterhin ihren jeweiligen Quellbeleg voraus.

Der POST liefert HTTP 201 mit dem leeren Rechnungsentwurf. Eine Wiederholung
mit derselben `requestId` und denselben Referenzen liefert den aktuellen
Stand desselben Dokuments, auch nach Finalisierung. Andere Referenzen mit
demselben Schlüssel im Mandanten ergeben HTTP 409 (`conflict`). Für einen
neuen beabsichtigten Entwurf wird ein neuer Schlüssel verwendet. Der
Rechnungsnummernkreis beginnt für den Entwurf erst mit erfolgreicher
Finalisierung nach Bearbeitung und Speicherung mindestens einer Position.

### Zahlungseingänge (BKP019.d, RG-09)

Gegen **finale Rechnungen** werden Zahlungseingänge erfasst: Empfangsdatum
(nie in der Zukunft, Mandantenzeitzone), Betrag (mindestens ein Cent),
Zahlweg (Überweisung, Bar, Karte, Sonstiges – eigene bewusste Konvention,
keine Bank- oder Zahlungsdienst-Anbindung) und optionale Notiz. Zahlungen
sind **unveränderliche Einträge** (kein Ändern, kein Löschen – Korrekturen
müssten eigene Folgeschritte sein); jede Erfassung wird auditiert. Eine
**Überzahlung wird abgelehnt**: zusammen mit den Zahlungen darf der offene
Saldo nie negativ werden (`offener Saldo = Brutto + Σ Lastschriften − Σ
Gutschriften − Σ Zahlungen`). Umgekehrt darf eine Gutschrift nur noch das
gutschreiben, was die Zahlungen übrig gelassen haben – bezahltes Geld wird
solange nicht gutgeschrieben, wie es keine Rückzahlungslogik gibt
(dokumentierter Zwischenzustand).

Aus den erfassten Zahlungen entsteht der Zahlungsstand „Offen“,
„Teilweise bezahlt“ oder „Bezahlt“ samt offenem Betrag – **abgeleitet, nie
gespeichert**. „Bezahlt“ entsteht ausschließlich aus erfassten Zahlungen,
nie aus Druck, Versand oder Erzeugung eines Belegs. „Überfällig“ ist noch
nicht verfügbar: ohne Zahlungsziel/Fälligkeit (RG-07, eigener Folgeslice)
gibt es kein Datum dafür.

### Rechnungskorrektur und Storno (BKP019.c2, RG-02)

Eine **Rechnungskorrektur** ist ein eigener Beleg mit einer Richtung
(`Gutschrift` senkt den Rechnungsbetrag, `Lastschrift` erhöht ihn) und einem
Bezug zu einer finalen Rechnung oder Auftragsbestätigung. Die gespeicherten
Beträge bleiben – wie überall – nicht-negative Ganzzahlen in Hundertsteln;
die **Richtung** steht auf dem Beleg, die Vorzeichenwirkung entsteht beim
Verrechnen exakt (`−1 ×` gespeicherte Summe). Damit bleiben die
Geldrechnungsverträge unverändert; es wird nie negativ gerundet. Positionen
werden standardmäßig 1:1 als Betragsmagnituden übernommen und bleiben
bearbeitbar; der Betreff lautet „Rechnungskorrektur für {{contact}}“, die
Richtung nennt der Beleg selbst. Korrekturen finalisieren mit eigener Nummer
im Nummernkreis `KO-`.

Eine **Gutschrift darf den Rechnungsbetrag nicht übersteigen**: beim
Finalisieren wird geprüft, dass die Summe aller Gutschriften der Quelle plus
die neue Bruttosumme höchstens dem ursprünglichen Bruttobetrag entspricht
(409 sonst); die verbleibende kreditierbare Summe zeigt die Oberfläche vorab
an. Eine Rechnung gilt als abgeleiteten Storno-Stand „nicht storniert“,
„teilweise storniert“ oder „storniert“ – dieser Stand wird **nie gespeichert**,
sondern aus den Gutschriften berechnet (RG-08), sodass die Unveränderlichkeit
finaler Belege erhalten bleibt. Finalisierte Belege werden nie ersetzt oder
gelöscht; Korrekturen sind ausschließlich eigene Folgedokumente. Für die
künftige Zahlungsverrechnung gilt rechnerisch:
`offener Saldo = Bruttobetrag + Σ Lastschriften − Σ Gutschriften − Σ Zahlungen`.

**Ehrliche Grenzen:** Korrekturen von Korrekturen (Ketten) sind noch nicht
möglich; die Schlussrechnung mit Verrechnung fehlt weiter (c3.2);
Korrektur-Vorlagen erzeugen bewusst keine Entwürfe (nur der Quellpfad);
es wird keine Rechts- oder Steuerbehauptung aufgestellt.

### Anzahlungsrechnung (BKP019.c3.1, RG-02)

Aus einer finalen Auftragsbestätigung entsteht mit „Anzahlung erstellen“ eine
**Anzahlungsrechnung** (`AZ-`-Nummernkreis): Positionen 1:1 als
Betragsmagnituden, Summen exakt wie die Quelle, Betreff „Anzahlungsrechnung
für {{contact}}“ – der Entwurf bleibt bearbeitbar, die Anzahlungshöhe entsteht
durch Kürzen der Positionen. **Mehrere Anzahlungen je Auftrag sind erlaubt**
(Raten); ein Doppelklick erzeugt genau eine. Anzahlungen sind zahlbar
(Zahlungseingänge wie bei Rechnungen, Zahlungsstand/„Offener Betrag“),
korrigierbar (Korrektur-/Stornobelege wie bei Rechnungen) und tragen ihre
Quelle („Aus Auftragsbestätigung AB-…“). **Ehrliche Grenze:** die Verrechnung
geleisteter Anzahlungen in einer Schlussrechnung (RG-03) kommt mit c3.2 –
bis dahin weist keine Schlussrechnung Anzahlungen aus; die Karten sagen das
ausdrücklich. Eine Anzahlung aus einer reinen Vorlage (ohne Bestätigung)
bleibt möglich, ist aber weder verrechenbar noch quellenbezogen.

### Schlussrechnung mit Verrechnung (BKP019.c3.2, RG-03)

Die **Schlussrechnung** ist eine Rechnung mit der Rolle „Schlussrechnung“
(`invoice_role='final'`; gewöhnliche Rechnungen tragen keine Rolle). Sie
entsteht wie die Rechnung aus der finalen Auftragsbestätigung und finalisiert
mit einer `RE-`-Nummer im selben Nummernkreis; pro Auftrag gibt es genau
eine Rechnung (gewöhnlich ODER Schluss). Beim Finalisieren wird der
**Verrechnungsbetrag eingefroren**: die Summe der korrigierten Ansprüche
aller finalisierten Anzahlungen des Auftrags (Bruttobetrag je Anzahlung,
einschließlich ihrer eigenen Lastschrift-/Gutschriftkorrekturen). Eine
Gutschrift auf eine Anzahlung senkt also den Verrechnungsbetrag – so lässt
sich eine versehentlich zu hohe Anzahlungssumme per Korrektur entzerrn. Der Verrechnungsblock des Belegs zeigt
drei Zeilen – „Anzahlungen gesamt“ (der eingefrorene Abzug), „davon
geleistet“ (die darauf erfassten Zahlungen, reine Anzeige) und „Zu zahlender
Betrag“ (gedrucktes Brutto − Abzug). Das gedruckte Brutto bleibt die volle
Auftragssumme; es wird **keine** steuerliche Aufteilung des Abzugs
behauptet.

Rechnerisch gilt für die Schlussrechnung:
`offener Saldo = Brutto − Σ korrigierte Anzahlungsansprüche + Σ
Lastschriften − Σ Gutschriften − Σ Zahlungen`. Zahlungen auf die
Schlussrechnung sind nur bis zu diesem reduzierten Anspruch möglich. Der
Verrechnungsbetrag hat seit DOC-DEPOSIT-FIX-01 **zwei unbedingte
Obergrenzen**: den korrigierten Auftragsanspruch (Brutto der Bestätigung +
Lastschriften − Gutschriften) **und den eigenen Zahlbetrag der
Schlussrechnung** (inkl. Gesamtrabatt). Überschreitet eine Anzahlungssumme
eine der beiden Grenzen, wird die Finalisierung mit `deposits_exceed_order`
abgelehnt – ein negativer „Zu zahlender Betrag“ entsteht nie (auch nicht
nach Auftragskorrektur oder Kürzung des Entwurfs; zuvor konnte eine
Lastschrift auf die Bestätigung die Überverrechnung kaschieren, behoben
21.11.2026). Der Hinweis „Anzahlungen per Korrektur reduzieren“ ist
tatsächlich wirksam; eine Lastschrift auf den Auftrag allein legitimiert
keine Überverrechnung mehr – entweder stellt die Schlussrechnung den
korrigierten Betrag in Rechnung oder die Anzahlung wird per Gutschrift
reduziert. Der eingefrorene Betrag ändert sich durch spätere
Zahlungen, Gutschriften oder Anzahlungskorrekturen **nie**; dafür sind
eigene Korrekturbelege vorgesehen. „Geleistete“ Anzahlungen werden
ausgewiesen, aber nicht zusätzlich abgezogen – sonst entstünde eine
Doppelforderung. **Ehrliche Grenze:** die Vorschau eines noch nicht
finalisierten Entwurfs kann weiterhin einen negativen Betrag zeigen; ein
solcher Entwurf ist nicht mehr finalisierbar. Garantiert nie negativ sind
ausgestellte Belege.

## Dokumentvorlagen verwalten (BKP015.4)

Unter Einstellungen → Dokumentvorlagen erscheinen zuerst die Liste und
„Vorlage anlegen“. Anlegen, Bearbeiten und Duplizieren öffnen genau einen
Inline-Editor mit dem bestehenden Feld-/Positionsmodell. Platzhalter lassen
sich in Betreff, Einleitungstext und Schlusstext über ein #-Menü wie in
Bookitup einfügen (PLACEHOLDER-MENU-01): Der #-Knopf unter dem Feld öffnet
eine schwebende, scrollbare Liste mit Name und Bedeutung je Platzhalter; ein
Klick fügt ihn an der Cursorposition ein, schließt die Liste und setzt den
Cursor dahinter. Das Öffnen allein verändert weder Text noch Vorschau, das
Einfügen verwirft eine gültige Vorschau genau einmal. Passt ein
vollständiger Platzhalter nicht mehr ins Feld, wird nichts eingefügt und der
Feldwert bleibt erhalten. Die Werkzeuge werden erst im Editor angezeigt. Abbrechen und erfolgreich abgeschlossener Speicherablauf
führen zurück zur Liste. Ungespeicherte Texte und Positionen werden vor
Abbrechen oder Wechsel auf eine andere Vorlage mit einer Rückfrage geschützt;
ein bestätigter Wechsel auf dieselbe Vorlage lädt ihre gespeicherten Werte neu.
Die vorhandene appweite Dirty-Abfrage berücksichtigt diesen Entwurf. Das ist
kein neuer Schutz für bisher ungesicherte Browser-Zurück-/Schließen-Abläufe.

Der Fokus beginnt in Bezeichnung und kehrt nach Schließen zur auslösenden
Aktion zurück. Ein asynchroner Speicherabschluss übersteuert keinen inzwischen
anderweitig gesetzten Fokus. Die Liste bleibt auch bei offenem Editor erreichbar,
damit Archivierung und Bestandsabgleich offene Eingaben weiterhin erhalten.

### Liste nach Dokumentart (BKP015.6)

Vorhandene Vorlagen stehen in benannten Gruppen nach Dokumentart. Nur befüllte
Gruppen erscheinen; ein leerer Gesamtbestand zeigt einen Hinweis. Unbekannte
Dokumentarten bleiben unter „Weitere Dokumentarten“ sichtbar. Alle bisherigen
Zustände einschließlich archivierter Vorlagen bleiben enthalten. Vorlagenzeilen
richten Zusammenfassung und Aktionen aus; auf schmalen Ansichten stehen die
Aktionen umbrechend unter der Zusammenfassung. Speichern, Archivierung und
Dirtyschutz bleiben gleich. Ein Wechsel der Dokumentart erhält die Fokus-Rückkehr
zur passenden Zeile. (Das Aktionsmenü und die Vorschau sind zwischenzeitlich mit
BKP015.7/.8 umgesetzt; die Filter siehe unten.)

### Filter (BKP015.9, ausdrücklicher Nutzerwunsch)

Eine kompakte Werkzeugleiste über den Gruppen bietet Suche über den
Vorlagennamen, eine Art-Auswahl („Alle Dokumentarten“, die fünf Gruppenlabels
und „Weitere Dokumentarten“) sowie eine Zustandsauswahl
(Alle/Aktiv/Inaktiv/Archiviert). Die Gruppierung entsteht aus der gefilterten
Menge; nur befüllte Gruppen erscheinen, unbekannte Arten bleiben über ihren
Bucket auffindbar. Ohne Bestand und ohne Filtertreffer werden getrennte
Hinweise gezeigt („Keine Treffer“ bietet „Filter zurücksetzen“); der Zeilentext
nennt inaktive Vorlagen additiv. Filter bleiben über Editieren, Vorschau und
Archivieren erhalten und überleben keinen Reload. Diese Filter sind ein
ausdrücklicher Nutzerwunsch und keine belegte Bookitup-Funktion: auf der
konkret untersuchten Bookitup-Desktopansicht (B35) waren keine Filter sichtbar.

### Speicherung und Bestandsabgleich (BKP015.5b)

Eine vollständige, passende POST-/PUT-Antwort bestätigt die Speicherung unabhängig
vom anschließenden Listenabruf. Der Editor schließt und die bestätigte Zeile bleibt
sichtbar. Scheitert das Neuladen oder enthält es einen älteren, leeren oder
widersprüchlichen Stand, erklärt die Oberfläche: gespeichert, Liste noch nicht
aktuell. „Vorlagen neu laden“ wiederholt ausschließlich den GET. Eine tatsächlich
neuere Serverversion kann als aktueller Stand übernommen werden.

Bei verlorener, fehlerhafter oder unplausibler Anlageantwort bleiben Eingaben und
der eingefrorene Auftrag erhalten; weitere Änderungen sind gesperrt.
„Speicherauftrag wiederholen“ sendet dieselben JSON-Daten mit derselben UUID.
Auch eine zwischenzeitlich abgelaufene Anmeldung oder fehlende Berechtigung darf
diese Vorgangsidentität nicht löschen. Es erfolgt keine automatische Wiederholung.
Die Zuordnung beruht auf der serverseitigen Quittung aus BKP015.5a und nicht auf
einer ähnlich aussehenden Listenzeile. Dieser Wiederholungszustand lebt im geöffneten
Editor; eine browserübergreifende Entwurfs-/Vorgangswiederherstellung ist nicht
implementiert. Beim Wechsel innerhalb der App greift die bestehende Dirty-Abfrage;
Browser-Neuladen oder -Schließen speichert diesen Wiederholungszustand nicht.

Bei unklarem PUT oder Versionskonflikt lädt die Abgleichaktion nur den aktuellen
Bestand; sie ersetzt weder den getippten Entwurf noch dessen Versionsnummer.
Die aktuelle Vorlage kann danach bewusst erneut geöffnet werden. Eine bekannte
Ablehnung wegen Eingaben, Anmeldung oder Berechtigung erklärt den Grund und erhält
die Eingaben. Fokus und Dirtyschutz bleiben erhalten; ein inzwischen anderweitig
gesetzter Fokus wird nicht zurückgerissen.

## Wiederholbare Vorlagenanlage: API-Vorbereitung (BKP015.5a)

`POST /api/v1/document-templates` akzeptiert optional `requestId` als UUID.
Für denselben Tenant, Schlüssel und normalisierten Eingabeinhalt liefert ein
Retry wieder HTTP201 mit dem ursprünglichen Ergebnis einschließlich Vorlagen-
und Positions-IDs. Es entstehen weder eine zweite Vorlage noch weitere
Audit-Einträge. Ein anderer Inhalt mit bereits verwendetem Schlüssel ergibt409.
Die Normalisierung entspricht den gespeicherten Textfeldern: Name, Positions-
beschreibung und Einheit werden getrimmt; Reihenfolge und übrige Werte bleiben
Bestandteil des Hashs. Clients sollen dieselbe UUID und denselben eingefrorenen
Auftrag wiederholen, nicht den Schlüssel mit veränderten Eingaben wiederverwenden.

Migration0037 ergänzt `document_template_create_operations` additiv. Tenantlock,
Adminprüfung und Transaktion schützen Anlage und persistente Antwort gemeinsam.
Auch nach Neustart oder späterem Bearbeiten/Archivieren wird nur das ursprüngliche
Ergebnis wiedergegeben; der aktuelle Datensatz wird dabei nicht zurückgesetzt.
Diese Antwort ist eine Auftragsquittung und kein aktueller Bestandsabruf.

Ohne Schlüssel bleibt das bisherige POST-Verhalten erhalten. PUT verwendet
weiterhin die Versionsprüfung und weist `requestId` zurück. Die Oberfläche nutzt
diese Vorbereitung erst mit BKP015.5b; die oben beschriebene UI-Speicherlücke ist
mit dieser API-Erweiterung allein noch nicht geschlossen. Keine öffentliche
Quittungsliste oder automatische Löschung/Aufbewahrungsfrist wird eingeführt.
Vor Schemaänderungen gilt der bestehende verifizierte Update-Checkpoint;
nach Migration keine alte App automatisch gegen das neue Schema zurückstarten.

## Dokumentvorlagen archivieren (BKP015.2)

„Archivieren“ sendet den gespeicherten Vorlagenstand einschließlich Version und
aller Positionen; ein gleichzeitig offener, ungespeicherter Entwurf wird dafür
nicht verwendet. Auch Referenzen auf inzwischen archivierte Produkte bleiben
erhalten. Während des Auftrags sind weitere Änderungen gesperrt.

Eine bestätigte Archivierung bleibt sichtbar, wenn das anschließende Laden der
Liste fehlschlägt. „Vorlagen neu laden“ wiederholt ausschließlich den GET, nie
den Schreibauftrag. Bei Versionskonflikt, nicht mehr vorhandener Vorlage oder
unklarem Ausgang (Verbindungsfehler, Serverfehler, unplausible Erfolgsantwort)
bleiben weitere Änderungen bis zu einem ausdrücklichen, gültigen Listenabruf
gesperrt. Bekannte Ablehnungen weisen auf Anmeldung, Berechtigung oder Angaben
hin. Eine tatsächlich neuere Serverversion wird als aktueller Stand übernommen;
ein widersprüchlicher älterer Stand hebt einen bestätigten Erfolg nicht auf.
Der Listenabgleich erhält getippte Texte und Positionen des offenen Entwurfs.

Der Listenendpunkt liest Vorlagen und ihre Positionen gemeinsam in einer
lesenden Repeatable-Read-Transaktion (BKP015.3). Eine parallel gespeicherte
Änderung kann dadurch keine neue Versionsnummer mit alten Positionen koppeln.
Ein nachfolgender Schreibversuch aus einem älteren Snapshot wird weiterhin
über die vorhandene Versionsprüfung abgewiesen; API und Sortierung bleiben gleich.

## Fiktive Inhaltsvorschau einer Vorlage (BKP015.8)

Im geöffneten Vorlageneditor erstellt „Inhaltsvorschau erstellen“ eine PDF aus
den aktuellen, auch ungespeicherten Texten und Positionen. Ein eigener Link lädt
das geprüfte PDF bewusst herunter. Die Vorschau speichert die Vorlage nicht und
setzt ihren Änderungszustand nicht zurück. Nach Eingabeänderungen oder Wechsel
des Entwurfs wird sie ungültig; verspätete Antworten werden verworfen und lokale
Blob-URLs wieder freigegeben. Fehler erhalten sämtliche Eingaben.

`POST /api/v1/document-templates/preview` verlangt den Vorlageninhalt mit
`kind`, `name`, `subject`, `introText`, `outroText`, `validityDays`, `state` und
`positions` nach denselben Feldgrenzen wie die Vorlagenverwaltung. Positionen
tragen Beschreibung, Menge, Einheit, Brutto-Centpreis, Steuer-/Rabattbasispunkte
und optional eine Produkt-UUID; diese UUID wird nicht nachgeschlagen. Zusätzliche
Felder wie `requestId`, Version, Kontakt-/Event-/Mandantenbezug sowie zusätzliche
Positionsfelder und numerische Strings werden zurückgewiesen. Bestehende
Speicherendpunkte behalten ihren Vertrag. Anmeldung, Administratorberechtigung
und CSRF-Schutz sind erforderlich.

Es wird nur die Berechtigung gelesen. Keine Dokumentnummer, kein Dokument, keine
Vorlage, kein Audit-Eintrag und keine gespeicherte Datei entstehen. Der bestehende
HTML-/PDF-Renderer verwendet feste fiktive Empfänger-/Eventwerte, Beispieldatum
26.10.2030, `VORSCHAU` als Nummer und neutrales fiktives Briefpapier ohne Logo.
Die Inhaltsvorschau zeigt damit ausdrücklich nicht das betriebliche Briefpapier;
dieses wird separat unter Dokumentlayout geprüft. Alle acht unterstützten
Platzhalter werden ersetzt, `{{total}}` stammt aus der exakten Bruttosumme der
Positionen, `{{documentLink}}` verweist auf `example.invalid`. Angebotsgültigkeit
verwendet dieselbe Datumsregel wie echte Angebote. Texte werden wie bei echten
Dokumenten escaped; unbekannte Platzhalter und unsichere Summen werden abgelehnt.
Gleiche Eingaben ergeben gleiche Beispielinhalte/HTML; zeitabhängige PDF-Metadaten
sind keine zugesicherte bytegleiche Ausgabe.

Erfolg: `application/pdf`, `Cache-Control: no-store`,
`Content-Disposition: inline; filename="VORSCHAU.pdf"`. Ungültige Rohstruktur oder
unsichere Summen ergeben400 `invalid_template`, unbekannte Platzhalter400
`unknown_placeholder`, Renderfehler500 `preview_failed`. Sonstige Schemafehler
verwenden die vorhandene API-Validierungsantwort. Die Oberfläche prüft Medientyp,
PDF-Signatur und höchstens10MiB Antwortgröße, bevor sie einen Download anbietet.

Suche/Art-/Archivfilter und auswählbare Platzhalter-Einfügewerkzeuge bleiben offen;
das übergeordnete Paritätsticket BKP015 bleibt offen.

## Protokoll

`document.created` beim Anlegen des Entwurfs, `document.updated` beim Speichern
seiner Texte/Gültigkeit und `document.finalized` beim
Finalisieren, jeweils mit Dokument-ID als `record_id`.

## Noch offen

- Neue Positionen aus dem Produktkatalog auswählen; Blankoanlage ohne Vorlage.
- Netto-Preiseingabe mit eigenem explizitem Preismodell (kein stiller Wechsel bestehender Bruttowerte).
- Status `sent`, `expired`, `accepted` und der Zurückziehen-Endpunkt.
- Rechnungen, Anzahlungen und Korrekturen (C054).

## Gesamtrabatt und Umsatzsteuer (QW7)

Der kommentierte Gesamtrabatt (DOC-PRODUCT-01.5, Prozent oder Euro auf das
Brutto) mindert den Zahlbetrag und ist eine Entgeltminderung im Sinn von
§ 14 Abs. 4 Nr. 7/8 und § 17 UStG. Er wird anteilig auf die Steuersätze
verteilt, im Verhältnis ihres Bruttoanteils: Jeder Satz erhält den ganzzahligen
Anteil, verbleibende Cent gehen an die größten Bruchteile, bei Gleichstand an
den zuerst gedruckten Satz. Je Satz wird das geminderte Brutto wie eine
Bruttoposition in Netto und Steuer geteilt. Das PDF druckt unter
„Gesamtrabatt“ je Satz „Netto nach Rabatt“ und „Umsatzsteuer x % nach Rabatt“,
danach „Zu zahlender Betrag“.

Die gespeicherten `netMinor`/`taxMinor`/`grossMinor` bleiben die
Positionssummen; der Zahlbetrag (`gross − Rabatt`) und alle daraus
abgeleiteten Forderungen sind unverändert. Fertige Belege bleiben, wie sie
gedruckt wurden. Betreiberentscheidung vom 25.11.2026 („Anteilig je
Steuersatz“); die Steuerberatung hat Semantik und Ausweis am 23.12.2026
bestätigt (Betreiber-Auskunft) — die Funktion ist freigegeben, echte
Belege mit Gesamtrabatt sind zulässig.

### Euro-Rabatt auf Nettopreise (DOC-DISCOUNT-NET-01, 07.12.2026)

Sind alle Positionen netto bepreist, zählt ein Euro-Gesamtrabatt netto
(`totalDiscountKind: "net_amount"`, Migration 0116). Der Editor nennt das Feld
„Gesamtrabatt in Euro (netto)“, sonst „(brutto)“. Der Bruttoabzug ist
`Betrag × Brutto / Netto` des Dokuments, ganzzahlig gerundet; die Verteilung
auf die Steuersätze folgt danach der Regel oben. Beispiel: 400,00 € netto,
19 % USt, 50,00 € Rabatt → 350,00 € netto, 66,50 € USt, 416,50 € zu zahlen.
Optionale Positionen zählen nicht mit. Ein Betrag über der Nettosumme wird
abgelehnt. Das PDF druckt „Gesamtrabatt netto“ mit dem eingegebenen Betrag.
Der Platzhalter `{{total}}` nennt seitdem den Zahlbetrag nach Gesamtrabatt.
Der Summenblock im Editor zeigt unter dem gespeicherten Gesamtbetrag den
gespeicherten Rabatt und den „Zu zahlenden Betrag“.

Sind alle Positionen netto bepreist (DOC-NET-BOLD-01, 08.12.2026), druckt
das PDF die Zeile „Netto“ im Summenblock fett, wie den Gesamtbetrag. Brutto-
und gemischte Dokumente bleiben byte-gleich.

## Zeilenbeträge in der Preisgrundlage der Position (25.11.2026)

Jede Positionszeile im PDF liest sich in ihrer eigenen Preisgrundlage: Ist der
Einzelpreis netto erfasst, steht rechts der Netto-Zeilenbetrag, bei einem
Bruttopreis der Bruttobetrag. Die Umsatzsteuer kommt nur einmal im
Summenblock dazu, der mit „Brutto“ endet. Bisher stand rechts immer der
Bruttobetrag, auch neben einem Nettopreis. Fertige Belege behalten ihr
gespeichertes PDF.

## Spaltenbreiten der Positionstabelle (26.11.2026)

Einzelpreis und Preis nehmen je 13 %, die Menge 12 % (ohne Umbruch) der
Tabellenbreite ein; die Beschreibung erhält den Rest, etwa 60 % statt bisher
etwa 45 %. Lange Positionstexte bleiben so breit statt hoch. Fertige Belege
behalten ihr gespeichertes PDF.

## Brutto/Netto je Dokument (UI-BKP-11, 26.11.2026)

Der Editor hat einen Brutto/Netto-Schalter für das ganze Dokument. Umschalten
rechnet jeden Einzelpreis und einen Euro-Rabatt einer Position exakt in
ganzen Cent um (Netto = Brutto · 10000 / (10000 + Steuer in Basispunkten),
kaufmännisch gerundet; umgekehrt entsprechend), sodass die Summen bis auf
Cent-Rundung gleich bleiben – ein Bruttopreis wird nie stillschweigend als
Netto umgedeutet. Neue Positionen und eingefügte Katalogprodukte übernehmen
die Dokumentbasis (ein Katalogpreis wird dabei umgerechnet). Gespeichert wird
die Basis weiterhin je Position; ältere gemischte Entwürfe bleiben gültig und
zeigen einen Hinweis. Dokumentvorlagen behalten ihre Basis je Position.

## Angebote ohne Gültigkeit (26.11.2026)

„Gültigkeit in Tagen“ akzeptiert 0–365; 0 bedeutet „ohne Gültigkeit“. Ein
Angebot mit 0 Tagen druckt keine Zeile „Gültig bis“, speichert beim
Finalisieren kein `valid_until`, zeigt in der Übersicht kein Fristetikett und
gilt nie als abgelaufen. Dokumentvorlagen können 0 als Vorgabe setzen.
Migration 0083 erweitert dafür die CHECK-Regeln von `documents` und
`document_templates`.

### Vorlagenarten Mahnung, Lieferschein und Packliste (VA-01, 06.12.2026)

`documentKinds` umfasst zusätzlich `reminder`, `delivery_note` und
`packing_list`. Migration 0108 erweitert dafür die CHECK-Regeln von
`document_templates` und `document_number_sequences`. Eine Mahnung führt
Preise wie eine Rechnung. Lieferschein und Packliste speichern in den
Vorlagenpositionen weder Preis noch Steuer noch Rabatt; der Server setzt diese
Werte beim Speichern auf 0. Ihr PDF druckt die Spalten Pos., Beschreibung und
Menge, ohne Summenblock, Gesamtrabatt und Kleinunternehmer-Erklärung.

### Mahnungen, Lieferscheine und Packlisten in der Eventakte (VA-02, 06.12.2026)

Migration 0109 erweitert `documents_kind_check` um die drei Arten.
`POST /api/v1/documents` legt aus einer aktiven Vorlage dieser Arten einen
Entwurf an; nur Rechnungskorrekturen bleiben dort `invalid_kind`. Der Dialog
„Dokument anlegen“ der Eventakte bietet Mahnung, Lieferschein und Packliste
mit ihren aktiven Vorlagen an. Gibt es keine, verweist er auf die
Dokumentvorlagen. Beim Bearbeiten setzt der Server bei Lieferschein und
Packliste Preis, Steuer und Rabatt jeder Position auf 0 und lehnt einen
Gesamtrabatt mit `invalid_content` ab. Ein Zahlungsziel nehmen alle drei
Arten nicht an. Finalisieren vergibt die Nummer aus dem eigenen Nummernkreis
und erzeugt das PDF.

### Zentrale Fristen (FR-01, 06.12.2026)

Wie Bookitup („Fristen“ unter den Dokumentvorlagen) gibt es eine Gültigkeit
für neue Angebote und ein optionales Zahlungsziel für neue Rechnungen und
Anzahlungsrechnungen. Die Tabelle `document_deadlines` (Migration 0107) hält
je Mandant eine Zeile; fehlt sie, gelten 14 Tage und kein Zahlungsziel.
`GET /api/v1/document-deadlines` liefert die Werte mit `version` (0 vor dem
ersten Speichern), `PUT` erwartet diese Version und antwortet bei Abweichung
mit 409. Das Speichern protokolliert `document_template.updated`. Der
Vorlageneditor zeigt keine eigene Gültigkeit mehr; die gespeicherten Tage
der Vorlage bleiben nur für die unveränderte API bestehen. Ein einzelner
Entwurf kann Gültigkeit und Zahlungsziel weiter im Editor ändern.

### Rechnung direkt aus einem Angebot

In der Eventakte unter „Dateien“ öffnet „Rechnung erstellen“ aus einem
finalisierten Angebot einen Rechnungsentwurf. Die Positionen, Preise,
Steuern und Rabatte werden übernommen. Angebot und Rechnung bleiben
verknüpft. Über die bestehende Auftragsbestätigung kann dieselbe
Angebotsserie alternativ abgerechnet werden.

`POST /api/v1/documents/:id/invoice` nimmt die aktuelle `version` des
Angebots oder der Auftragsbestätigung entgegen. Versionskonflikte,
zurückgezogene Quellen und parallele Abrechnungswege werden abgewiesen.
Die Rechnungsnummer wird beim Finalisieren vergeben.

### Versand per E-Mail

Ein PDF-Beleg erhält den Vermerk „Versendet“, sobald der Mailserver eine
Nachricht mit diesem Anhang angenommen hat. Das gilt für das Hauptdokument
und für zusätzliche PDF-Belege, auch in frei verfassten Mails. Der erste
bestätigte Versand bleibt sichtbar. Bei einem offenen Angebot setzt er
zusätzlich den Angebotsstatus auf „Versendet“, sodass die Annahme erfasst
werden kann. Bestehende Annahmen und Rückzüge haben Vorrang.

In der Eventakte und in der Dokumentenübersicht zeigt der Versandvermerk
einen eigenen Zustand neben den Angaben zur Finalisierung oder Zahlung.
Die Listenprojektionen `include=offer` und `include=metadata` geben die
Zeit des ersten bestätigten Versands als `mailSentAt` aus. Bei einem
Beleg ohne Versandbeleg ist das Feld `null`. Migration 0092 ergänzt
bereits nachweislich versendete Dokumentanhänge aus der Outbox.
