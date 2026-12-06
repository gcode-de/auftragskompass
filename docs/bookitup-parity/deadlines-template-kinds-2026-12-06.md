# Fristen und Vorlagenarten – Bookitup-Abgleich (06.12.2026)

Laufzeitbeobachtung in der stillgelegten Bookitup-Instanz des Betreibers
(Browser, keine REA-Evidenz). Vorlagennamen und Kundendaten der Instanz sind
bewusst nicht übernommen.

## Fristen (FR-01)

Beobachtet unter Einstellungen → Dokumente → Dokument-Vorlagen:

- Unter der Vorlagenliste steht ein Kasten **„Fristen“** mit zwei Textfeldern:
  „Gültigkeit eines Angebots (in Tagen)“ (Instanz: 14) und „Fälligkeit einer
  Rechnung (in Tagen)“ (Instanz: leer).
- Gespeichert wird beim Verlassen des Feldes im Profil (`auth.bookitup.de/profiles/…`),
  ohne eigenen Knopf. Ein geleertes Fälligkeitsfeld steht danach auf „0“.
- Die Vorlagen selbst haben keine eigene Gültigkeit. Ihr Reiter „Einstellungen“
  enthält nur Dokumentsprache, Dokumentlayout und Fahrtkosten.

Umsetzung in AuftragsKompass (FR-01): derselbe Bereich mit beiden Feldern unter
den Dokumentvorlagen. Neue Angebote übernehmen die Gültigkeit, neue Rechnungen
und Anzahlungsrechnungen das Zahlungsziel. Das Gültigkeitsfeld im
Vorlageneditor entfällt.

Abweichungen:

1. **Speichern.** AuftragsKompass speichert mit einem Knopf „Fristen speichern“
   und Versionsprüfung, statt beim Verlassen des Feldes. Das passt zu allen
   anderen Einstellungsseiten und verhindert stilles Überschreiben.
2. **Leer bleibt leer.** Ein leeres Zahlungsziel bleibt „ohne Zahlungsziel“.
   Bookitup macht daraus „0“, also sofort fällig.
3. **Einzelbeleg.** Gültigkeit und Zahlungsziel lassen sich je Entwurf weiter
   im Editor ändern, wie bisher.

## Vorlagenarten und Belege (VA-01, VA-02)

Beobachtet im Dialog „Dokument-Typ auswählen“ (Plus-Knopf der Vorlagenliste):
Angebot, Auftragsbestätigung, Rechnung, Abschlagsrechnung, Gutschrift,
Mahnung, Lieferschein, Packliste, Rechnungskorrektur. Die Liste gruppiert nach
diesen Arten und zeigt leere Gruppen mit „Noch nichts hinzugefügt.“

- **Mahnung:** Editor wie bei einer Rechnung. Er hat Kopftext, Positionen mit
  Preisen, Fußtext und den Schalter Brutto/Netto. Der Reiter „Einstellungen“
  enthält Dokumentsprache und Dokumentlayout.
- **Lieferschein:** Er hat Kopftext, Positionen und Fußtext, aber keinen
  Schalter Brutto/Netto. Eine Position zeigt nur Name, Beschreibung und
  „Menge/Einheit“, keinen Preis. Ein eigener Reiter „Unterschrift“ bietet ein
  Unterschriftenfeld („Ohne“ als Vorgabe) und die Art der Kunden-Unterschrift
  bei Online-Freigabe; dazu kommen die Fahrtkosten-Felder.
- **Packliste:** Aufbau wie der Lieferschein (Kopftext, Positionen nur mit
  Menge/Einheit, Fußtext, kein Brutto/Netto). Statt „Unterschrift“ hat sie den
  Reiter „Einstellungen“ mit Dokumentsprache, Dokumentlayout und Fahrtkosten.
- **Löschen:** Die letzte Vorlage einer Art lässt sich nicht löschen
  („Es muss mindestens eine Vorlage pro Typ existieren.“). Die drei beim
  Abgleich angelegten Testvorlagen („AK Test …“) bleiben deshalb in der
  stillgelegten Instanz stehen.

Weitere Laufzeitbefunde:

- **Nummernkreise** (Einstellungen → Dokumente → Nummernkreise): Es gibt eigene
  Kreise für Lieferschein, Packliste, Gutschrift und Storno, aber keinen für
  Mahnungen.
- **Neuer Beleg** (Dokumente → „+“): Der Dialog „Vorlage wählen“ fragt nach
  Dokumentenart, Vorlage und Kunde. Jede Art lässt sich frei anlegen.

Umsetzung in AuftragsKompass (VA-01): Die Vorlagenliste, der Editor und die
Nummernkreise kennen Mahnung, Lieferschein und Packliste. Bei Lieferschein und
Packliste blendet der Editor die Preisfelder aus, und das PDF zeigt nur Menge
und Einheit.

Umsetzung in AuftragsKompass (VA-02): Der Dialog „Dokument anlegen“ der
Eventakte bietet Mahnung, Lieferschein und Packliste als Dokumentenart an,
darunter die aktiven Vorlagen dieser Art. Kunde ist der Hauptkontakt des
Events. Entwürfe lassen sich bearbeiten, finalisieren (eigene Nummer) und als
PDF öffnen.

Abweichungen:

4. **Nummernkreis für Mahnungen.** AuftragsKompass bietet auch für Mahnungen
   einen eigenen Kreis (Vorgabe `MA-{YYYY}-{SEQ}`), damit jeder fertige Beleg
   eine eindeutige Nummer trägt.
5. **Unterschrift und Fahrtkosten.** Den Reiter „Unterschrift“ des
   Lieferscheins und die Fahrtkosten-Felder übernimmt AuftragsKompass nicht.
   Es gibt dafür bisher kein passendes Gegenstück.
6. **Letzte Vorlage einer Art.** AuftragsKompass archiviert Vorlagen, statt sie
   zu löschen, und verlangt keine Mindestzahl je Art.
7. **Nur in der Eventakte, nur mit Vorlage.** Bookitup legt Belege auch frei
   unter „Dokumente“ an und fragt dort nach dem Kunden. AuftragsKompass legt
   sie wie alle Belege in der Eventakte an, für deren Hauptkontakt, und
   verlangt eine aktive Vorlage der Art.
8. **Mahnung ohne Zahlungslogik.** Die Mahnung ist ein eigenständiger Beleg
   mit Positionen und Preisen. Sie verweist nicht auf eine Rechnung, hat kein
   Zahlungsziel und keine Zahlungserfassung. Eine solche Verknüpfung haben
   wir in Bookitup nicht beobachtet.
