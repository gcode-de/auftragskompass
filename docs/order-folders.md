# Auftragsordner auf dem NAS (NAS-01)

Für jedes gebuchte Event legt der Worker einen Ordner auf dem NAS an:

```text
Aufträge/
  2027/
    FB 2027-05-14 Firmenname/
      Uploads/       Dateien des Kunden aus dem Kundenportal
      Drucklayout/   Material für das Drucklayout aus dem Kundenportal
      Dokumente/     festgeschriebene Dokumente als PDF
      Fotos/         fertige Fotos (Übergabe folgt mit PORTAL-04)
```

## Regeln

- **Wann:** sobald ein Event den Status „Gebucht“ und ein Datum ab heute hat
  (nicht gelöscht). Vergangene Events bekommen keinen Ordner, damit die
  bisherigen, von Hand angelegten Ordner allein bleiben. Der Worker prüft
  jede Minute.
- **Name:** `FB <Datum> <Kunde>`; Kunde ist der Name des Hauptkontakts, sonst
  der Eventname. Zeichen, die auf NAS, macOS oder Windows stören (`/ \ : * ?
" < > |`, Steuerzeichen, führende Punkte), werden zu Leerzeichen. Bei
  gleichem Datum und Kunden folgt „ (2)“.
- **Ein Ordner bleibt, wo er ist:** Spätere Änderungen an Datum oder Kunde
  verschieben nichts. Ein Ordner, den du vorher von Hand unter genau diesem
  Namen angelegt hast, wird übernommen.
- **Dateien:** Jede Datei wird einmal kopiert, als „Rechnung RE-2027-001.pdf“
  bzw. unter dem Namen, den der Kunde hochgeladen hat. Gibt es den Namen
  schon, entsteht „ (2)“; es wird nie überschrieben. Was du dort löschst oder
  verschiebst, wird nicht erneut angelegt. Die Kopie entsteht erst unter
  einem temporären Namen (`.ak-….part`) und erscheint vollständig.
- **Quelle der Wahrheit** bleibt die Datenbank mit dem Dokumentspeicher; der
  NAS-Ordner ist die Arbeitskopie. Eine Wurzel gilt für eine Installation.
- **Ausfall:** Fehlt die Markierungsdatei `.auftragskompass` in der Wurzel
  (z. B. weil das NAS nicht eingehängt ist), schreibt der Worker nichts und
  meldet `order_folder_root_unavailable`. Die Verwaltung läuft weiter; der
  Worker bleibt gesund.

Migration `0130_order_folders.sql`: `order_folders` (Pfad je Event, eindeutig
je Mandant) und `order_folder_files` (was kopiert wurde). API:
`GET /api/v1/events/:id/order-folder` liefert `{ path, state }`; `state` ist
`ready` (Ordner vorhanden), `pending` (nach der Eligibility-Regel des Workers
berechtigt, Ordner noch ausstehend) oder `none`, und folgt derselben Regel wie
der Durchlauf. Die Event-Akte zeigt die Karte „Auftragsordner“.

## Einrichtung (Homelab)

1. **Synology (192.168.68.126):** Systemsteuerung → Gemeinsamer Ordner →
   „Backup“ → Bearbeiten → NFS-Berechtigungen → Erstellen: Hostname
   `192.168.68.211`, Lesen/Schreiben, Squash „Alle Benutzer zu admin
   zuordnen“, Sicherheit `sys`, „Zugriff auf eingebundene Unterordner
   erlauben“ an. Der Ordner `Aufträge` liegt in `/volume1/Backup`.
2. **Proxmox-Host:** NFS-Mount von `192.168.68.126:/volume1/Backup/Aufträge`
   nach `/mnt/ak-orders` (fstab, `_netdev`), dann
   `pct set 114 -mp0 /mnt/ak-orders,mp=/srv/ak-orders`.
3. **Wurzel markieren:** `touch /srv/ak-orders/.auftragskompass`.
4. **Worker:** Drop-in in `ak-test-worker.container.d/` mit
   `Volume=/srv/ak-orders:/srv/orders` und
   `Environment=AK_ORDER_FOLDER_ROOT=/srv/orders`; der Updater ändert nur
   die Image-Zeile und lässt das Drop-in stehen.

## Fotoübergabe (PORTAL-04a)

- **Ablauf:** Fertige Fotos in den Unterordner „Fotos“ legen, dann in der
  Akte unter „Auftragsordner“ → „Fotos freigeben“. Der Worker liest den
  Ordner beim nächsten Durchlauf (höchstens eine Minute) ein; die Karte
  zeigt Anzahl und Größe. „Fotos neu einlesen“ übernimmt später
  hinzugefügte, ersetzte und entfernte Fotos.
- **Was zählt:** JPG- und PNG-Dateien direkt in „Fotos“ (keine
  Unterordner, keine versteckten Dateien). Nicht lesbare Bilder bleiben
  draußen. Grenze: 10 GB, 3.000 Fotos und 200 MB je Foto; darüber wird
  nichts geändert und die Karte nennt den Grund.
- **Kundenportal:** Abschnitt „Fotos“ mit Vorschaubildern, Galerie
  (PhotoSwipe, wischen und zoomen, Original-Download je Foto) und
  „Alle Fotos herunterladen (ZIP)“. Das ZIP entsteht beim Herunterladen
  als Datenstrom, ohne Kompression und ohne Zwischendatei.
- **Speicher:** Der Worker legt je Foto Original, Galeriebild (2048 px)
  und Vorschaubild (480 px) verschlüsselt (AES-256-GCM) im Fotospeicher
  ab. Den Schlüssel kennen nur der Kern und der mit dem Kundenlink
  versiegelte Portalinhalt; das Gateway liest den Speicher nur. Der
  Speicher ist eine reproduzierbare Kopie der NAS-Fotos und braucht kein
  eigenes Backup.
- **Info-Mail (PORTAL-04b):** Unter Einstellungen → Kundenportal →
  „Foto-Mails und Löschfrist“ je eine Mail-Vorlage für Sie und für Du wählen. Nach dem
  ersten erfolgreichen Einlesen geht die passende Vorlage einmal an den
  Hauptkontakt (erstes aktives Mail-Konto, Postausgang). Der Platzhalter
  `{{portalLink}}` (Kundenportal-Link) hat in jeder Mail einen Wert, deren
  Event einen aktiven Kundenlink hat; Signatur
  und Anhänge der Vorlage werden nicht übernommen. Ohne E-Mail-Adresse,
  gültigen Kundenportal-Link, Vorlage, Mail-Konto oder mit fehlenden
  Platzhalterwerten bleibt die Mail aus; die Karte nennt den Grund, und
  „Fotos neu einlesen“ versucht es erneut. Der Worker braucht dafür
  `AK_GATEWAY_ORIGIN`.
- **Löschfrist (PORTAL-05a):** Die Fotos bleiben die am Event
  eingestellte Zahl von Tagen ab Freigabe im Portal (Vorgabe aus den
  Einstellungen, ab Werk 30). Danach geht die Lösch-Warnung, 7 Tage später
  die letzte Warnung, weitere 7 Tage später löscht der Worker die
  verschlüsselten Kopien. Der NAS-Ordner bleibt unberührt; „Fotos
  freigeben“ startet danach eine neue Frist. Beide Warnungen haben je eine
  Vorlage für Sie und Du; `{{photoDeadline}}` nennt das Löschdatum. Kann
  eine Warnung nicht gehen, wartet der Ablauf und es wird nichts gelöscht.
- **Verlängerung (PORTAL-05b):** Ab der Lösch-Warnung bietet das Portal
  „Um 30 Tage verlängern“ an, einmal je Freigabe und auch noch nach der
  letzten Warnung. Die letzte Warnung kommt dann 30 Tage nach Fristende
  (erneut), gelöscht wird 7 Tage danach. Der Klick wartet im Gateway und
  kommt mit der Upload-Abholung in den Kern; die Karte nennt ihn.
- **Logo:** Das Kundenportal zeigt das Logo der Dokumentvorlage
  (verkleinert auf höchstens 480 × 160 px, auf weißem Grund).
- **API:** `GET /api/v1/events/:id/photos` (Stand) und
  `POST /api/v1/events/:id/photos` (freigeben/neu einlesen; 409
  `no_folder` ohne Auftragsordner), `GET/PUT /api/v1/settings/photos`,
  `PUT /api/v1/events/:id/photos/retention` (Frist in Tagen, 1–365).
  Migrationen 0131 bis 0134, Gateway-Migration 0008.

### Einrichtung des Fotospeichers

1. **Proxmox-Host:** eigenes ZFS-Volume ohne Backup und Replikation:
   `pct set 114 -mp1 sata-zfs:120,mp=/srv/ak-photos,backup=0,replicate=0`,
   dann im Container `chown 1000:1000 /srv/ak-photos`.
2. **Worker:** im Drop-in zusätzlich `Volume=/srv/ak-photos:/srv/photos`
   und `Environment=AK_PORTAL_PHOTO_STORAGE=/srv/photos`.
3. **Gateway:** Drop-in in `ak-test-gateway.container.d/` mit
   `Volume=/srv/ak-photos:/srv/photos:ro` und
   `Environment=AK_PORTAL_PHOTO_STORAGE=/srv/photos`.

## Bestellen im Kundenportal

- **Ein Schritt (PORTAL-09):** Beim Versand eines Angebots, einer
  Auftragsbestätigung oder einer Rechnung genügt das Häkchen „Online
  bestellen lassen“. Der Kern legt bei Bedarf den Kundenlink an, gibt das
  Dokument frei, bietet es zur Bestellung an und setzt den Link in die Mail:
  an die Stelle von `{{portalLink}}`, sonst vor `{{closing}}`, sonst ans
  Ende. Vorschau und Versand nutzen dieselbe Zusammenstellung; die Vorschau
  legt nichts an. Voraussetzung ist `AK_GATEWAY_ORIGIN` in der API.
- **Bestellseite:** Leistung, Termin, Ort und Gesamtpreis stehen direkt über
  „Zahlungspflichtig bestellen“. Seite und Bestätigungsmail sprechen den
  Hauptkontakt so an, wie es bei ihm eingestellt ist (Sie oder Du).
- **Sofortiger Beginn:** Einstellungen → Kundenportal. Die Zustimmung ist
  Pflicht, freiwillig oder aus. Dazu kann eine gesonderte Vereinbarung als
  Text, als PDF (bis 5 MB) oder beides stehen. Jede gespeicherte Fassung
  bleibt unverändert in `portal_agreements` (SHA-256 über Titel, Text und
  Datei). Der Nachweis enthält Fassung, Entscheidung und Bestellübersicht;
  Dokument und Vereinbarung hängen an der Bestätigungsmail.
- **Widerruf (PORTAL-10):** Ab Werk aus. Eingeschaltet zeigt das Portal nach
  einer Online-Buchung „Vertrag widerrufen“ und „Widerruf bestätigen“. Der
  Kern speichert die Erklärung unverändert (`portal_withdrawals`), schickt die
  Eingangsbestätigung an die angegebene Adresse und meldet es über Telegram
  und auf „Heute“. Am Event ändert sich nichts von selbst. Die Antwort geht
  auch dann nicht verloren, wenn der Link inzwischen gesperrt wurde.
- Alle Texte sind Entwürfe und ersetzen keine rechtliche Prüfung.

## Galerie für Kunden und Gäste (PORTAL-12)

- **Sichern oder teilen:** Ein einzelnes Foto oder bis zu 30 ausgewählte
  gehen an das Teilen-Menü des Telefons; dort steht auch das Sichern in der
  Fotomediathek. Dauert das Laden länger, bittet die Seite um einen zweiten
  Tipp, weil Browser das Teilen nur direkt nach einem Tipp erlauben. Browser
  ohne diese Funktion zeigen nur den Download. Eine Auswahl lässt sich
  überall als ZIP laden (`fotos.zip?fotos=…`, höchstens 500 Fotos).
- **Mit Gästen teilen** steht über den Fotos, mit Link und QR-Code. Der Code
  entsteht im Gateway und enthält nur die Adresse der Gästegalerie.
- **Ausblenden:** Der Kunde nimmt Fotos aus der Gästegalerie und holt sie
  wieder zurück (`photo_delivery_files.hidden_at`, Migration 0151). Seine
  eigene Seite behält sie. Für die Gäste gilt es, sobald der Kern die Wahl
  abgeholt und die Galerie neu veröffentlicht hat, also nach etwa einer
  Minute. Schon geladene Fotos bleiben auf den Geräten der Gäste.
- **Unter den Fotos:** Mit einem Link zur Google-Bewertung unter
  Einstellungen → Stammdaten sieht der Kunde die Bitte um eine Bewertung und der Gast einen
  kleinen Hinweis auf den Betrieb. Ohne Link erscheint nichts.

## Aufbau der Kundenseite (PORTAL-13)

- Oben steht, was der Kunde zu tun hat: bestellen, Drucklayout freigeben,
  Rechnung bezahlen. Bei mehreren Aufgaben führt „Das steht an“ dorthin.
  Erledigtes rückt nach unten.
- Rechnungen und Anzahlungsrechnungen zeigen „Bezahlt“ oder den offenen
  Betrag mit Fälligkeit. Grundlage sind die in der Verwaltung erfassten
  Zahlungen (`paymentBalance`); wer sie nicht erfasst, zeigt dem Kunden
  bezahlte Rechnungen als offen. Vollständig gutgeschriebene Rechnungen und
  solche, die noch zur Bestellung angeboten sind, tragen keinen Stand.
- Solange etwas offen ist, stehen Bankverbindung (Einstellungen →
  Stammdaten) und Verwendungszweck darunter.
- Die Formulare zum Hochladen sind zugeklappt. Offen ist das Drucklayout-
  Material, solange ein Layout gebucht ist und noch nichts kam, und beide
  Formulare direkt nach einer Sendung oder einem Fehler.
