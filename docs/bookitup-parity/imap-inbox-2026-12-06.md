# Posteingang per IMAP – Bookitup-Abgleich (06.12.2026)

Laufzeitbeobachtung in der stillgelegten Bookitup-Instanz des Betreibers
(Browser, keine REA-Evidenz). Mailinhalte, Namen und Adressen der Instanz sind
bewusst nicht übernommen.

## Beobachtet

- **Postfach** (Hauptnavigation): Ordner Posteingang, Unerledigt (mit Zähler),
  ohne Eventbezug, Gesendet, Entwürfe, Geplant, Fehlgeschlagen, Papierkorb.
  Darunter je Postfach die Adresse, der Satz „Empfange E-Mails direkt in
  bookitup“ und der Knopf „Posteingang einrichten“.
- **Dialog „Posteingang einrichten“:** E-Mail-Adresse; Schalter „SMTP-Relay“;
  Abschnitt SMTP mit SMTP-Host, SMTP-Port (Auswahlfeld) und den Kästchen
  „StartTLS“ und „SSL-Verschlüsselt“; Abschnitt IMAP „Posteingang verbinden“
  mit dem Hinweis, dass der wahrscheinliche Server vorausgefüllt ist, und nur
  dem IMAP-Host; Abschnitt Authentifizierung mit einem gemeinsamen
  Benutzernamen und Passwort; Abschnitt Andere mit „Blind-Kopie-E-Mail (BCC)“,
  „Antwort-E-Mail-Adresse“ und „Beschreibung (nur für Dich)“; Speichern.
- **Liste und Lesebereich:** Liste mit Absender, Betreff, Datum, Punkt für
  ungelesen und Büroklammer; darüber Aktualisieren, „alle gelesen“ und Neue
  Mail. Die geöffnete Mail zeigt Von/An, den Event-Chip „Event am …“ oder
  „+ Event daraus erstellen“, Anhänge und den Text; oben Antworten,
  gelesen/ungelesen, „Event zuweisen“ (Dialog mit Eventsuche und Speichern)
  und Papierkorb.
- **Zuordnung:** Gesendete Mails tragen keine sichtbare Kennung in Betreff
  oder Text. Eine Kundenantwort mit „AW: Re: …“ auf eine Bookitup-Mail lag
  trotzdem unter „ohne Eventbezug“; die Zuordnung über Kopfzeilen und
  Absender greift also nicht immer.

## Umsetzung und Abweichungen

Entscheidungen des Betreibers vom 06.12.2026: Zuordnung nur über Kopfzeilen
wie Bookitup, Dialog nachbauen, einmalig 30 Tage abrufen, dazu vier
Verbesserungen (siehe unten).

IMAP-01 (umgesetzt): Seitenleistenblock und Dialog wie beobachtet. BCC und
Antwortadresse wirken bei jedem Versand dieses Postfachs.

1. **Kein Schalter „SMTP-Relay“.** Bookitup versendet ohne den Schalter über
   eigene Server. AuftragsKompass versendet immer über das eigene SMTP-Konto,
   der Schalter hätte keine Wirkung.
2. **Absendername und „Postfach aktiv“.** Beide Felder stehen zusätzlich im
   Dialog, weil der Versand sie braucht (Anzeigename im Absender, Pausieren
   ohne Löschen).
3. **IMAP-Port fest 993 (SSL/TLS).** Wie bei Bookitup wird nur der Host
   abgefragt; der Port ist der übliche verschlüsselte IMAP-Port.
4. **Ein leerer IMAP-Host** bedeutet „nur versenden“. So bleiben bestehende
   Versandkonten unverändert nutzbar.
5. **Ort der Einrichtung.** Die Kontoverwaltung zog mit IMAP-01 ins
   Postfach. Seit MAIL-SET-01 (Entscheidung des Betreibers vom 07.12.2026)
   liegt sie stattdessen auf der einen Einstellungsseite „E-Mail“ zusammen
   mit Buchhaltungs-Mail, Signaturen und Vorlagen; Bookitup verteilt das auf
   das Postfach und drei Einstellungsseiten. Im Postfach bleibt nur ein
   Hinweis bei gescheitertem Abruf.

IMAP-02 (umgesetzt): Der Worker liest den Posteingang jede Minute nur
lesend; Bookitup-Nutzer sehen Mails dort ebenfalls ohne Zutun.

10. **Anhänge nur PDF, PNG und JPEG (IMAP-05).** Ohne Virenscanner werden
    nur diese drei Typen, an ihren Bytes erkannt und bis 10 MB, gespeichert
    und als Download angeboten. Andere Anhänge (auch Word, Excel, ZIP) stehen
    mit Name und Größe an der Mail und bleiben beim Mailanbieter; sie lassen
    sich dort im Mailprogramm öffnen.
11. **Abrufstatus je Postfach.** Statt einer stillen Lücke zeigt die
    Seitenleiste „Zuletzt abgerufen“ oder den Fehler mit nächstem Schritt
    (z. B. Passwort prüfen). Bookitup zeigte im beobachteten Zustand keinen
    Abrufstatus.
12. **Eigene BCC-Kopien** (Message-ID einer gesendeten Mail) werden nicht
    erneut als Eingang angelegt.

IMAP-03a (umgesetzt): Zuordnung nur über Kopfzeilen und Absender wie
Bookitup, Ordner „Ohne Eventbezug“ und Dialog „Event zuweisen“ mit Eventsuche.

13. **Feste Message-ID beim Versand.** Damit In-Reply-To einer Kundenantwort
    die gesendete Mail und ihr Event findet, setzt AuftragsKompass die
    Message-ID selbst und speichert sie (gleich bei Wiederholungen).
14. **Absendertreffer als Vorschlag (DESIGN-56).** Teilen sich zwei Kontakte
    eine Adresse, wird nichts geraten. Auch ein einzelnes offenes Event wird
    nur vorgeschlagen; vergangene, annullierte und gelöschte
    Events zählen nicht als offen. Eine Antwort auf eine Mail folgt deren Event
    dagegen immer, auch wenn es annulliert ist.
15. **Suche im Dialog** beginnt bei einem bekannten Absender mit dessen
    Adresse, zeigt höchstens 20 Treffer und bittet sonst um Eingrenzung;
    „Zuordnung lösen“ legt eine falsch zugeordnete Mail zurück.

IMAP-03b (umgesetzt): „Event daraus erstellen“ und „Kontakt anlegen“.

16. **Event sofort als Anfrage.** „Event daraus erstellen“ fragt keine
    Eventdaten ab, sondern legt eine Anfrage mit dem Absender als Kontakt an
    und öffnet die Eventakte; Datum, Paket und Ort ergänzt man dort wie bei
    jeder Anfrage. Ohne bekannten Kontakt kommt zuerst der Kontaktdialog.

IMAP-04 (umgesetzt): Erledigt-Abgleich, Logbuch und Glocke.

17. **„Erledigt“ statt „gelesen“.** Bookitups Augen-Haken schaltet gelesen;
    AuftragsKompass nutzt den vorhandenen Bearbeitungsstand „erledigt“
    (Ordner „Unerledigt“) und spiegelt ihn als `\Seen` zum Server. Öffnen
    allein markiert nichts.
18. **Glocke ohne Polling.** Sie zählt unerledigte eingehende Mails und lädt
    bei Start, Navigation, Rückkehr in die App und Mailaktionen neu, nicht im
    Sekundentakt.
19. **Logbuch bleibt Geschichte.** Wird eine Zuordnung gelöst, bleibt der
    Logbucheintrag des Events stehen; eine neue Zuordnung schreibt einen
    weiteren.

Geplant (vom Betreiber gewünschte Verbesserungen gegenüber Bookitup):

6. **Zuordnungsvorschlag** statt stillem „ohne Eventbezug“, wenn ein Kontakt
   mehrere Events hat (DESIGN-56: Auswahl mit Datum, Ort und Kontakt).
7. **„Kontakt anlegen“** für unbekannte Absender neben „Event daraus
   erstellen“ (umgesetzt in IMAP-03b; ordnet auch weitere Mails derselben
   Adresse dem Kontakt zu).
8. **Gelesen-Abgleich** zum IMAP-Server (umgesetzt in IMAP-04 als Erledigt-Abgleich).
9. **Eingang im Event-Logbuch und als Glocke** (umgesetzt in IMAP-04).

## Nachträge vom 07.12.2026

- **MAIL-UI-01/02:** Listenzeilen und Werkzeugleisten folgen der Beobachtung
  oben (Absender, Datum, Punkt, Büroklammer; Aktualisieren und „alle“ über der
  Liste; Aktionen über der Mail). Statt „alle gelesen“ heißt es „Alle
  erledigt“, weil AuftragsKompass gelesen und erledigt nicht trennt (IMAP-04).
- **MAIL-REPLY-01:** „Antworten“ fehlte bis dahin. Es antwortet mit
  Kopfzeilen, damit die Zuordnung über In-Reply-To und References greift.

## Nachtrag vom 10.12.2026: Mail-Workflow

Laufzeitbeobachtung im noch erreichbaren Bookitup des Betreibers (Chrome,
nur angesehen; Inhalte nicht übernommen):

- Das Postfach hat **zwei Bereiche**. „bookitup“ ist eine Kundenablage
  (Posteingang, Unerledigt, ohne Eventbezug, Gesendet, Entwürfe, Geplant,
  Fehlgeschlagen, Papierkorb) mit nur Kundenpost; Newsletter und
  Systemmails fehlen dort. Darunter steht je Postfach eine **Live-Ansicht
  aller IMAP-Ordner** des Servers mit deren Ungelesen-Zählern; dort gibt es
  nur Antworten und gelesen/ungelesen.
- „Unerledigt“ ist dort **ungelesen** (blauer Punkt) und wird nicht mit dem
  Archivieren im Mailprogramm abgeglichen; beim Betreiber standen 255 Mails
  bis zurück in den September darin.
- Das Öffnen eines Ordners zeigt die oberste Mail sofort an.

Umsetzung:

20. **MAIL-SYNC-01: Archiviert im Mailprogramm = erledigt.** Jeder Abruf
    liest die UIDs, die noch im Posteingang des Servers liegen. Fehlt eine
    bekannte Mail, ist sie erledigt; der Leser sagt warum. Das geschieht nur
    einmal (`imap_removed_at`), damit Wiedereröffnen bestehen bleibt, und nur
    unter derselben UIDVALIDITY. Eine aus der App gesendete Antwort erledigt
    die beantwortete Mail. „Gelesen“ im Mailprogramm erledigt nichts. Bookitup
    hat keinen solchen Abgleich.
21. **MAIL-SORT-01: Kundenpost und „Sonstige“.** Wie Bookitups eigene
    Ablage zeigen Posteingang, Unerledigt, Ohne Eventbezug und die Glocke nur
    Kundenpost: bekannter Kontakt, Event, Eventvorschlag oder Antwort auf eine
    eigene Mail. Anders als Bookitup verschwindet der Rest nicht, sondern
    liegt im zusätzlichen Ordner „Sonstige“ (ohne Glocke), damit eine neue
    Anfrage per Mail von einem unbekannten Absender nicht untergeht.
22. **Keine Live-Ansicht aller IMAP-Ordner.** Auf Wunsch des Betreibers nicht
    nachgebaut; dafür bleibt das Mailprogramm.
