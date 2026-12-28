# Telegram-Benachrichtigungen für Website-Anfragen

AuftragsKompass kann nach dem dauerhaften lokalen Empfang einer neuen
Website-Anfrage einen Hinweis mit den Formularangaben per Telegram senden.
Die Anfrage wird unabhängig vom Versand gespeichert
und wie bisher verarbeitet. Bereits vor der Aktivierung lokal empfangene
Anfragen werden nicht nachträglich benachrichtigt.

## Einrichtung

API und Worker benötigen denselben separat verwahrten 32-Byte-Schlüssel als
64 hexadezimale Zeichen in einer Datei. `AK_TELEGRAM_ENCRYPTION_KEY_FILE` muss
in beiden Containern auf diese Datei zeigen. Den Schlüssel mit einem sicheren
Zufallsgenerator erzeugen, als schreibgeschütztes Secret bereitstellen und
außerhalb des Git-Repositories zusammen mit den übrigen
Wiederherstellungsschlüsseln sichern. Niemals einen neuen Schlüssel über den
bestehenden schreiben: Ohne den ursprünglichen Schlüssel kann der gespeicherte
Bot-Token nach einer Wiederherstellung nicht entschlüsselt werden.

Unter **Einstellungen → Telegram** können Administratoren den Bot-Token und
die Chat-ID hinterlegen oder die Benachrichtigung wieder deaktivieren. Der
Token wird nach dem Speichern nicht erneut angezeigt. Den Bot zuvor im
gewünschten Chat starten. Nur Personen mit Administratorrechten sollen Zugang
zur Einstellung erhalten.

**Testnachricht senden** schickt danach eine feste Nachricht ohne Kundendaten
an den gespeicherten Chat. Die API sendet sie direkt. Lehnt Telegram ab, nennt
die Einstellung den Grund: Bot-Token, Chat-ID, Topic-ID, fehlende
Schreibrechte des Bots oder fehlende Verbindung.

## Betrieb

Optional kann eine numerische Topic-ID hinterlegt werden. Ohne Topic-ID sendet
der Bot in den allgemeinen Chat. Telegram unterstützt Topics nur, wenn sie für
den privaten Bot-Chat beziehungsweise die Forumgruppe aktiviert sind. Die ID
muss zum gewählten Chat und Bot gehören; das Speichern prüft sie nicht, die Testnachricht schon.

Neue Benachrichtigungen enthalten die verfügbaren Angaben aus dem
Websiteformular einschließlich Kontaktdaten und Veranstaltungshinweisen. Diese
Kundendaten werden damit an Telegram und den konfigurierten Chat übermittelt.
Überschreitet der Text Telegrams Zeichenlimit, wird er sichtbar gekürzt; die
vollständigen Angaben bleiben im AuftragsKompass einsehbar.

**Zusatzfakten (INQUIRY-INFO-01):** beide Benachrichtigungswege – Telegram und
die E-Mail-Benachrichtigung – tragen dieselben drei Zusatzzeilen: die Anzahl
freier Einheiten je Ressourcenkategorie (z. B. Fotoboxen und Drucker) am
Veranstaltungsdatum, einen Verweis auf das Event in der Verwaltung und einen
Antwort-Mail-Link an die anfragende Adresse. Der Verweis zeigt auf das Event,
sobald die Übernahme es angelegt hat, sonst auf den Tag in der
Eventübersicht. Die Zählung nutzt dieselbe Pufferregel wie die
Reservierungsprüfung; eine Reservierung, deren Zeitraum nicht lesbar ist,
sperrt konservativ mit. Die Links hängen von der Worker-Umgebungsvariable
`AK_AUTH_ORIGIN` (Admin-Adresse) ab; ohne sie enthält die Benachrichtigung
keine Linkzeilen, die übrigen Zusätze bleiben. Die E-Mail wird beim lokalen
Eingang gebildet – ihr Event-Verweis zeigt daher meist auf den Tag, die
Telegram-Nachricht entsteht beim Versand und zeigt meist direkt auf das
Event.

**Weitere Zusatzfakten (INQUIRY-INFO-02, 26.11.2026):** Beide Wege nennen
zusätzlich, welche anderen aktiven Events am angefragten Tag schon stehen
(„Bereits am 12.07.2031: 1× Gebucht, 2× Option“; abgesagte und nicht
verfügbare zählen nicht, das eigene Event der Anfrage auch nicht), einen
**bekannten Kontakt** mit derselben Adresse samt Zahl seiner früheren Events
(nur wenn er schon andere Events hat) und – sobald das Event existiert – den
Link **„Antwort in der App“** (`/?mail=new#event-<id>`), der die Akte direkt
unter „E-Mails“ mit geöffnetem Editor zeigt. Der Antwort-Mail-Link nennt im
Betreff das angefragte Datum. Für alle Links braucht **der Worker**
`AK_AUTH_ORIGIN`; fehlt sie dort (auch wenn die API sie hat), kommen
Benachrichtigungen ohne Links an.

Der Versand läuft über eine Datenbankwarteschlange mit Wiederholung bei
Fehlern und einem auf sechs Stunden begrenzten Wiederholungsabstand. Auch
dauerhaft ungültige Zugangsdaten werden weiter versucht; nach Korrektur der
gespeicherten Zugangsdaten setzt ungesperrte, offene Hinweise unmittelbar zur
erneuten Zustellung frei. Ein bereits laufender Versand bleibt gesperrt, bis er
endet oder seine Lease abläuft. Deaktivieren beendet wartende Hinweise.

Worker-Logs unterscheiden Datenbank-, Entschlüsselungs-, Netzwerk-, ungültige
Antwort- und Telegram-Ablehnungsfehler. Bei einer Ablehnung erscheinen nur der
HTTP-Status und ein numerischer Telegram-Fehlercode, falls vorhanden. Antworttexte,
URLs, Tokens, Chat-IDs und Anfragedaten werden nicht protokolliert. Eine
`telegram_rejected`-Meldung mit HTTP-Status und Code ist ein Hinweis für den
Betreiber, die gespeicherten Bot-/Chat-Zugangsdaten und Bot-Berechtigungen zu
prüfen.

Telegram kann eine Nachricht angenommen haben, obwohl die Antwort verloren
geht; beim erneuten Versuch kann dann ein Hinweis doppelt ankommen. Ein Hinweis
belegt den lokalen Eingang, nicht die erfolgreiche Anlage oder Bearbeitung eines
Events. Wenn die lokale App oder ihre Verbindung zum Gateway ausfällt, kann der
Hinweis erst nach Wiederherstellung und lokaler Übernahme eintreffen. Das ersetzt
keine Überwachung des Formulars oder Backups.

Bei Deaktivierung werden wartende Hinweise verworfen; ein bereits gestarteter
Versand kann noch eintreffen. Für eine Ende-zu-Ende-Abnahme eine ausdrücklich
als Test gekennzeichnete Anfrage und
den vorgesehenen Telegram-Chat verwenden; keine echten Kunden anschreiben.
