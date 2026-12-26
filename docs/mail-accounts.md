# E-Mail-Postfach: Einrichtung (MAIL-ACCOUNT-01, IMAP-01, MAIL-SET-01)

Seit MAIL-SET-01 (07.12.2026) richtet der Betreiber das Postfach unter
**Einstellungen → E-Mail** (`#settings-mail`) ein; dieselbe Seite enthält
Buchhaltungs-Mail, Signaturen und Vorlagen. Je Postfach stehen Adresse,
Beschreibung und Abrufstatus mit „Posteingang einrichten“ (noch ohne
IMAP-Host) oder „Postfach bearbeiten“; „Postfach hinzufügen“ legt ein
weiteres an. Unter den Mailordnern erscheint nur noch ein Hinweis, wenn ein
Abruf scheitert, mit Link zu dieser Seite.
Der Dialog „Posteingang einrichten“ fragt E-Mail-Adresse, Absendername,
SMTP (Host, Port, StartTLS oder SSL-verschlüsselt), IMAP-Host, Benutzername,
Passwort und unter „Andere“ BCC, Antwortadresse und Beschreibung ab.
Das Speichern sendet selbst keine
E-Mail; echter Versand entsteht nur über die dokumentierten Versandaktionen
und die idempotente Outbox.

## Zusätzliche Felder (IMAP-01)

- **IMAP-Host** – aus dem SMTP-Host (`smtp.` → `imap.`) oder der Domain der
  Adresse vorausgefüllt, bis der Betreiber ihn selbst ändert. Port fest 993.
  Leer bedeutet „nur versenden“.
- **Blind-Kopie-E-Mail (BCC)** – eine Adresse, die jede Mail dieses Postfachs
  zusätzlich als Blindkopie erhält (nur im Umschlag, nie als Kopfzeile;
  doppelte Adressen werden zusammengefasst).
- **Antwort-E-Mail-Adresse** – wird als `Reply-To` gesetzt.
- **Beschreibung (nur für Dich)** – Notiz unter der Adresse in der
  Seitenleiste, wird nie versendet.

Der Dialog setzt den Kontonamen bei neuen Postfächern auf die Adresse;
bestehende Konten behalten ihren Namen. Migration `0110_mail_account_inbox.sql`.

## Felder

- **Kontoname** – eindeutiger Name je Mandant (wird intern für die Auswahl
  des ersten aktiven Kontos sortiert).
- **Absendername** – Anzeigename im „From“-Header. Zeichen `<`, `>`, `"` und
  `\` sind nicht erlaubt (Header-Injection-Schutz, wird nie „saniert“,
  sondern abgelehnt).
- **Absenderadresse** – die eigentliche Absenderadresse. Ohne eigene
  Nachrichtenadresse greift der Versand auf diese Adresse zurück, sonst auf
  den Benutzernamen.
- **SMTP-Server / SMTP-Port** – Host und Port (1–65535) des Providers oder
  Relays.
- **Transportverschlüsselung**
  – `STARTTLS` (Standard, erzwungenes Upgrade),
  – `SSL/TLS (SMTPS)` (TLS ab Verbindungsaufbau, üblich Port 465),
  – `Ohne` (nur für ein lokales Relay **ohne** Benutzername; mit Benutzername
  verweigern Datenbank-CHECK und Validierung diese Wahl – ein Passwort reist
  nie unverschlüsselt, MAIL-021-B2).
- **Benutzername** – optional (ein Relay ohne Anmeldung bleibt möglich).
- **Passwort** – wird verschlüsselt gespeichert und **nie wieder angezeigt**
  (die API antwortet nur mit `hasSecret`). Beim Bearbeiten gilt: leer lassen =
  gespeichertes Passwort bleibt unverändert; nur ein nichtleeres Passwort
  ersetzt es. Für ein **aktives** Konto ist ein gespeichertes Passwort Pflicht.
- **Konto aktiv** – nur aktive Konten kommen für den Versand in Frage. Ohne
  aktives Konto entsteht bewusst gar kein Versandauftrag (MAIL-NOTIFY-01).

## Secret- und Schlüsselbehandlung

- Das Passwort liegt ausschließlich im AES-256-GCM-Umschlag des Telegram-Musters
  (`mail_accounts.secret_ciphertext/-nonce/-tag`), nie als Klartext.
- Verwendet wird dieselbe Schlüsseldatei wie beim Telegram-Bot:
  **`AK_TELEGRAM_ENCRYPTION_KEY_FILE`** (64 Hex-Zeilenzeichen außerhalb des
  Repos, Zugriffsrechte 600). API und Worker lesen dieselbe Datei.
- **Ohne gültigen Schlüssel ist keine Kontenänderung möglich:** die Routen
  antworten `503 encryption_unavailable`, es wird nichts gespeichert
  (fail closed). Der Zustand ist in den Einstellungen als Fehlermeldung
  sichtbar und im Worker-Log als `mail_outbox_encryption_unavailable`
  (ohne Werte) nachvollziehbar.
- Kein Endpunkt, kein Log und kein Audit-Eintrag enthält das Passwort oder
  den Schlüssel; Kontenantworten sind eine Whitelist (`hasSecret` statt Secret).
  Der Audit-Eintrag `mail.account_saved` nennt nur Aktion, Akteur und Konto-ID.
- **Keine Schlüsselrotation ohne gesonderte Autorisierung:** nach einem
  Schlüsselwechsel sind vorhandene Passwörter nicht mehr entschlüsselbar und
  müssen neu gesetzt werden. Ein Rotationsverfahren ist bewusst nicht
  umgesetzt.

## TLS- und SSRF-Grenzen der Implementierung

- **TLS:** Zertifikatsprüfung wird nirgends abgeschwächt (`rejectUnauthorized`
  bleibt Standard). `starttls` setzt `requireTLS` hart (auch ohne Benutzername),
  `implicit` ist TLS ab dem ersten Byte. Ein Provider ohne TLS scheitert vor
  der Anmeldung, das Passwort verlässt den Client nicht (Leak-Beweis in
  MAIL-021-B2).
- **SSRF:** Der SMTP-Host ist eine Betreiberangabe; der Worker baut die
  Verbindung dorthin (mit festen Timeouts: Verbindung/Gruß je 10 s, Socket
  60 s). Es gibt **bewusst keine Host- oder IP-Allow-Liste**, weil ein
  lokales Relay (z. B. `127.0.0.1:25`) ein dokumentierter Anwendungsfall ist.
  Die bestehende Grenze: ein kompromittiertes Administrationskonto kann
  Verbindungen zu internen Hosts auf dem konfigurierten Port auslösen; alle
  Fehlerantworten werden redigiert (geschlossener Kodesatz, nie Servertexte
  oder Adressen). Eine weitergehende Härtung (Allow-Liste, getrenntes
  Netzwerk) ist eine eigene, bewusste Betriebsentscheidung und hier nicht
  umgesetzt.
- Der Versandpfad sendet nie ungefragt: Outbox-Aufträge entstehen nur durch
  die dokumentierten Aktionen (Dokument senden, Anfragebenachrichtigung),
  doppelte Gesten bleiben über Idempotenzschlüssel wirkungslos.

## Fehlercodes (geschlossen, neutral)

| Code | Bedeutung |
| --- |
| `invalid_account` | Kontoname/Host/Benutzername ungültig |
| `invalid_sender` | Absendername oder -adresse ungültig |
| `invalid_security` | Transportverschlüsselung passt nicht (z. B. „Ohne“ mit Benutzername) |
| `invalid_port` | Port nicht 1–65535 |
| `secret_required` | Aktives Konto ohne gespeichertes Passwort |
| `already_exists` | Kontoname im Mandanten bereits vergeben (409) |
| `encryption_unavailable` | Kein gültiger Schlüssel hinterlegt (503) |

## Posteingang abrufen (IMAP-02)

Der Worker (`startMailboxSync`) liest jede Minute jedes aktive Postfach mit
IMAP-Host über IMAPS (Port 993, Zertifikat geprüft, `INBOX` nur lesend). Der
erste Lauf holt die letzten 30 Tage, danach nur UIDs über dem Cursor in
`mail_mailbox_sync`; ändert der Server UIDVALIDITY, beginnt der Cursor neu und
bekannte Message-IDs werden übersprungen. Höchstens 50 Nachrichten je Lauf;
der nächste Lauf setzt fort. Gespeichert werden Absender, Empfänger, Betreff,
Text, bereinigtes HTML, Message-ID, In-Reply-To und References; Anhänge noch
nicht (IMAP-05).

Fehler landen als Code in `mail_mailbox_sync.error_code` und über
`GET /api/v1/mail/mailbox-status` (nur `accountId`, `syncedAt`, `errorCode`,
`failedAt`) in der Seitenleiste; der nächste erfolgreiche Lauf löscht ihn:
`provider_auth_failed`, `provider_timeout`, `provider_unavailable`,
`provider_tls_failed`, `encryption_unavailable`, `internal`. Serverantworten
und Zugangsdaten werden weder gespeichert noch geloggt.

## Jetzt abrufen (IMAP-06)

Im Postfach stößt das Abrufsymbol („Jetzt abrufen“) über
`POST /api/v1/mail/fetch-now` (Sitzung, CSRF, `202` ohne Inhalt) einen
sofortigen Lauf an: Die Route sendet nur `pg_notify('ak_mailbox_sync', '')`,
der Worker hört mit einer eigenen Verbindung (`LISTEN`) und startet einen
Lauf. Läuft schon einer, folgt höchstens ein weiterer; der Inhalt des Signals
wird ignoriert. Geht die Hörverbindung verloren, verbindet der Worker beim
nächsten Minutentakt neu, bis dahin liest der Takt weiter. Die Oberfläche
wartet bis etwa 20 Sekunden, bis jedes Postfach einen neueren Abruf oder
Fehler meldet, lädt dann die Liste neu und zeigt „Zuletzt abgerufen: …“.
Ohne Postfach mit IMAP-Host lädt das Symbol („Mails aktualisieren“) nur die
Liste neu.

## Zuordnung eingehender Mails (IMAP-03a)

Gesendete Mails tragen die Message-ID `<Mail-ID@Absenderdomain>`, gespeichert
vor dem ersten Versuch. Beim Abruf: Antwort-Kopfzeilen (In-Reply-To, dann
References) → Event der beantworteten Mail; sonst ein eindeutiger aktiver
Kontakt mit der Absenderadresse → dessen einziges offenes Event; bei mehreren
offenen Events nur `suggested_event_id` (das nächste). `GET
/api/v1/mail/messages?unassigned=true` liefert eingehende Mails ohne Event mit
`suggestedEventId`/`suggestedEventName`. Mit `eventId` und
`includeSuggested=true` (MAIL-THREAD-02) kommen neben den Mails des Events auch
die eingehenden, die ihm nur vorgeschlagen sind. `POST
/api/v1/mail/messages/:id/assign` mit `{ "eventId": uuid | null }`
(Administration, CSRF) setzt oder löst die Zuordnung und löscht den Vorschlag;
unbekannte oder gelöschte Events und ausgehende Mails antworten `404`.
Audit: `mail.message_assigned`.

IMAP-03b: `POST /api/v1/mail/messages/:id/contact` mit `{ "contactId" }`
verknüpft einen aktiven Kontakt mit der Mail und allen weiteren eingehenden
Mails derselben Absenderadresse ohne Kontakt. `POST
/api/v1/mail/messages/:id/create-event` legt eine Anfrage mit dem Kontakt der
Mail an und antwortet `201 { "eventId" }`; ohne Kontakt `409
contact_required`, mit Event bereits `409 already_exists`.

## Erledigt, Logbuch und Glocke (IMAP-04)

`POST /api/v1/mail/messages/:id/done` mit `{ "done": boolean }`
(Administration, CSRF; Audit `mail.message_done`) setzt den Bearbeitungsstand.
Der nächste Abruf schreibt für eingehende Mails mit abweichendem
`imap_seen` das Flag `\Seen` (bzw. entfernt es) in einer schreibbaren
Auswahl von `INBOX`, aber nur unter der UIDVALIDITY des Imports; danach wird
wieder nur lesend gelesen. `GET /api/v1/mail/messages?open=true` liefert
unerledigte eingehende Mails, `GET /api/v1/mail/open-inbound` die Zahl und
die acht neuesten für die Glocke. Wird eine eingehende Mail einem Event
zugeordnet, schreibt der Kern `event_activities.kind='mail_received'` mit dem
Betreff (≤ 200 Zeichen) als Quelle.

### Abgleich mit dem Mailprogramm (MAIL-SYNC-01)

Jeder Abruf liest zusätzlich alle UIDs, die noch in `INBOX` liegen (nur
lesend). Eine bekannte eingehende Mail derselben UIDVALIDITY bis zum alten
Cursor, die dort fehlt, wurde im Mailprogramm archiviert, verschoben oder
gelöscht: Sie bekommt einmalig `imap_removed_at` (Migration 0120),
`edit_state='done'` und `imap_seen=true`; war sie offen, entsteht ein Audit
`mail.message_done` ohne Akteur. Für solche Mails wird kein Flag mehr
geschrieben, daher bleibt ein Wiedereröffnen in der App bestehen. Die
Nachrichtenliste nennt `removedFromInbox`, der Leser den Grund. Wird eine
Antwort versendet (direkt oder ein gespeicherter Antwortentwurf), erledigt
der Kern die eingehende Mail mit der Message-ID aus `In-Reply-To`
(Audit mit Akteur). Gelesen im Mailprogramm ändert nichts.

### Kundenpost und „Sonstige“ (MAIL-SORT-01)

`GET /api/v1/mail/messages` kennt zusätzlich `customer=true` und
`other=true`. Kundenpost ist eine eingehende Mail mit Kontakt, Event oder
Eventvorschlag oder eine, deren `In-Reply-To` eine eigene ausgehende Mail
nennt; `other=true` liefert alle übrigen eingehenden Mails. Die Ordner
Posteingang, Unerledigt und Ohne Eventbezug fragen mit `customer=true`, der
Ordner „Sonstige“ mit `other=true`. `GET /api/v1/mail/open-inbound` (Glocke)
zählt nur offene Kundenpost.

### Ordnerzahlen (MAIL-UI-04)

`GET /api/v1/mail/folder-counts` (Mitglied) antwortet
`{ open, unassigned, other, planned, failed }`: offene Kundenpost, davon ohne
Event, offene sonstige Mails, geplante und fehlgeschlagene Sendungen. Die
Ordner „Unerledigt“, „Ohne Eventbezug“, „Sonstige“, „Geplant“ und
„Fehlgeschlagen“ zeigen die Zahl, wenn sie größer als null ist.

## Anhänge eingehender Mails (IMAP-05)

Der Abruf übernimmt höchstens 50 echte Anhänge je Mail (keine Inline-Teile).
PDF, PNG und JPEG bis 10 MB, erkannt an den Bytes, liegen unter
`mailin-<sha256>.<ext>` im Dokumentenspeicher (`AK_DOCUMENT_STORAGE`, derselbe
wie für PDFs); `mail_inbound_attachments` hält Name, angegebenen Typ, Größe,
Zustand und Hash. Alles andere wird mit `blocked_type`/`blocked_size`
gelistet, ein Speicherfehler als `unavailable`. Die Mail-Detailantwort nennt
`inboundAttachments`; `GET
/api/v1/mail/messages/:id/attachments/:attachmentId` liefert nur `available`
als Download (`Content-Disposition: attachment`, `nosniff`, `no-store`,
`Content-Security-Policy: default-src 'none'; sandbox`) und verweigert eine
Datei mit abweichendem Hash mit `409 attachment_unavailable`.

## Was für echten Versand fehlt

Die Oberfläche und die Tests sind vollständig synthetisch; es sind **keine
echten Providerzugangsdaten** hinterlegt (bewusst, siehe GOAL-Auftrag). Für
einen echten Versand werden benötigt: SMTP-Host/-Port des Providers,
Benutzername/Passwort, eine erlaubte Absenderadresse und die passende
Transportverschlüsselung. Bis dahin enden Versandaufträge ehrlich als
`failed`/`provider_missing` oder `provider_auth_failed`, ohne dass eine
Nachricht das Haus verlässt.
