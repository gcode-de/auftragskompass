# Drucklayout-Freigaben je Version (DESIGN-60, Nr. 25)

Kunden senden ihr Drucklayout-Material durch das Portal; jede Datei ist eine
Version des Layouts. Die Freigabe verfolgt, welche Version freigegeben ist,
wer sie freigegeben hat und ob sie auf dem Gerät geprüft wurde. Am
Veranstaltungstag ist so eindeutig, welche Datei zuletzt freigegeben und
welche tatsächlich aufgespielt wurde.

## Fachmodell

- **Eine Datei je Version.** Die Dateien bleiben die Portal-Uploads
  (`portal_uploads`, Fläche `layout`); Uploads ohne Fläche `layout` sind
  nie Drucklayouts. Die Versionsnummer ist die Reihenfolge
  nach `received_at` (älteste = Version 1); die Liste nennt die neueste
  zuerst.
- **Freigabe nur durch Handlung.** `print_layout_reviews` speichert je
  Upload `approved_at`/`approved_by` und `device_checked_at`/
  `device_checked_by` (Mitglieder-Fremdschlüssel). Eine Freigabe wird nie
  erben oder erraten: Eine neue Datei steht bis zur bewussten Freigabe auf
  „Freigabe ausstehend", auch wenn eine ältere Version freigegeben ist.
- **Gerätestand unabhängig.** „Auf Gerät geprüft" wird getrennt gesetzt und
  wieder gelöscht; es lässt die Freigabe unverändert.
- **Gelöschte Events.** Wie bei Aufgaben und Logistik bleiben die Zeilen
  erhalten; ein gelöschtes Event hat keine Liste und keine Aktion.

## Daten und API

Migration `0138_print_layout_reviews.sql` legt `print_layout_reviews` an:
Primärschlüssel `(tenant_id, upload_id)`, Fremdschlüssel auf
`portal_uploads` und auf `memberships` je Actor. Nur additive Tabelle, kein
bestehender Vertrag ändert sich.

| Route                                                                   | Zugriff        | Verhalten                                                       |
| ----------------------------------------------------------------------- | -------------- | --------------------------------------------------------------- |
| `GET /api/v1/events/:eventId/print-layout-files`                        | Sitzung        | Die Versionen, neueste zuerst; 404 für fremdes/gelöschtes Event |
| `PUT /api/v1/events/:eventId/print-layout-files/:uploadId/approval`     | Sitzung + CSRF | Freigabe mit Actor und Zeit; erneute Freigabe aktualisiert      |
| `PUT /api/v1/events/:eventId/print-layout-files/:uploadId/device-check` | Sitzung + CSRF | `{"checked": true/false}` setzt oder löscht den Gerätestand     |

Alle Antworten tragen `uploadId`, `fileName`, `note`, `receivedAt`,
`version`, Freigabe- und Gerätestand mit Actor-E-Mail. Unbekannte Uploads,
fremde Events und `other`-Uploads antworten 404, ungültige Bodies 400.

## Bedienung

Die Sidebar nennt neben der PRINT-01-Festlegung den aktiven (neuesten)
Dateinamen mit Version, Freigabezeile („Freigegeben von <E-Mail> am
<Zeitpunkt>“ oder „Freigabe ausstehend“) und Gerätestand („Auf Gerät
geprüft am <Zeitpunkt>“ / „Nicht auf Gerät geprüft“) mit den ruhigen
Aktionen „Freigeben“, „Auf Gerät prüfen“ und „Gerätestand zurücknehmen“.
Ältere Versionen stehen aufgeklärt unter „Verlauf (n)“ mit denselben
Angaben und Aktionen. Alle Zeiten rechnet die Oberfläche in die
Mandantenzeitzone. Eine neue Datei zeigt „Freigabe ausstehend“, auch wenn
eine ältere Version freigegeben ist; Freigaben werden nie geerbt.

## Entwürfe zur Freigabe durch den Kunden (PORTAL-11)

Der Betrieb lädt seinen Entwurf (PNG oder JPG, höchstens 15 MB) in der Karte
„Drucklayout“ hoch. Jeder Entwurf ist eine eigene Version in
`print_layout_drafts` (Migration 0150); ein neuer ersetzt den alten nicht.
Der Kunde sieht im Portal den neuesten Entwurf als webtaugliches JPEG
(längste Kante 1600 Pixel) und gibt ihn mit seinem Namen frei oder schreibt,
was anders werden soll. Das Original bleibt im Kern.

- Die Antwort gehört zu genau der Version, auf die sie sich bezieht; nur die
  erste zählt. Sie kommt über `ak_gateway_portal_answers` und erscheint als
  Meldung in Telegram und auf „Heute“.
- Beim Hochladen legt der Kern bei Bedarf den Kundenlink an und schickt auf
  Wunsch eine Mail mit dem Link (Sie oder Du wie beim Hauptkontakt).
- „Freigabe von Hand eintragen“ ist für Zusagen am Telefon; der Kunde sieht
  dann die Freigabe, aber nicht, wer sie eingetragen hat. Ein Entwurf ohne
  Antwort lässt sich zurückziehen.

| Route                                                                      | Verhalten                                                    |
| -------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `GET /api/v1/events/:id/print-layout-drafts`                               | Alle nicht zurückgezogenen Entwürfe, neuester zuerst         |
| `POST /api/v1/events/:id/print-layout-drafts`                              | Neuer Entwurf: `fileName`, `contentBase64`, `note`, `notify` |
| `PUT /api/v1/events/:id/print-layout-drafts/:draftId`                      | `action`: `approve`, `withdraw`, `check` oder `uncheck`      |
| `GET /api/v1/events/:id/print-layout-drafts/:draftId/preview` oder `/file` | Vorschau als JPEG oder das Original als Download             |

Der Webserver der Verwaltung lässt dafür Anfragen bis 21 MB durch
(`infrastructure/nginx.conf`). Vorher galt dort 1 MB, größere Uploads aller
Art scheiterten also schon vor der API.
