# Kleinunternehmerregelung: Bookitup-Abgleich (06.12.2026)

Auftrag des Betreibers vom 06.12.2026: die Kleinunternehmerregelung so
umsetzen, wie Bookitup sie regelt, und dabei bemerkte weitere Abweichungen
nachvollziehbar dokumentieren. Bookitup ist seit etwa 20.11.2026 stillgelegt;
der Betreiber hat das Ausprobieren in seiner Instanz ausdrücklich erlaubt.

## Beweisgrenzen

- **Browserbeobachtung, keine REA-Evidence.** Beobachtet wurde die
  Bookitup-Weboberfläche im eingebauten Browser (Einstellungen, Vorlagen,
  Produkte, Dokumenteditor, PDF-Vorschau). Es wurde kein Code dekompiliert
  und kein Netzwerkprotokoll ausgewertet.
- Die Instanz enthält echte Kunden- und Geschäftsdaten. Es wurden keine
  Screenshots, Exporte, Namen oder Beträge aus ihr übernommen; diese Datei
  beschreibt nur Bedienung und Verhalten.
- Alle Testeingriffe wurden zurückgenommen: Regel wieder aus, MwSt.-Satz
  wieder 19 %, die Testposition in einer Rechnungsvorlage gelöscht.
  Bestehende Belege wurden nicht finalisiert, versendet oder gelöscht.

## Bookitup-Verhalten

| Bereich           | Beobachtung                                                                                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ort               | Einstellungen → Dokumente → Abschnitt „Mehrwertsteuer“: Feld „MwSt.-Satz“ (allgemeiner Satz) und Kästchen „Klein-Unternehmer-Regelung“; Tooltip: entweder allgemeinen Satz setzen oder das Profil auf die Regel umstellen |
| Einschalten       | Rückfrage „Vorlagen werden angepasst – Die Steuersätze werden in allen Dokument-Vorlagen entfernt“; danach ist der Satz gesperrt                                                                                          |
| Zusatzerklärung   | Zwei bearbeitbare Felder (Deutsch, Englisch), vorbelegt mit einem Hinweis auf § 19 UStG                                                                                                                                   |
| Vorlagen/Produkte | Positionen zeigen „Steuer: ____ %“ (leer); der Positionsdialog hat kein Steuerfeld; der Brutto/Netto-Schalter der Vorlage ist ausgeblendet                                                                                |
| Editor-Summen     | Nur Zwischensumme, Rabatt, Währung, Gesamtbetrag; keine „enthält USt“-Zeile                                                                                                                                               |
| PDF               | Nur eine Zeile „Gesamtbetrag“; die Erklärung steht direkt unter der Summentabelle, vor dem Schlusstext                                                                                                                    |
| Offene Entwürfe   | Ein vorhandener Angebotsentwurf mit 19 %-Positionen druckt ohne Steuer, mit Erklärung; Gesamtbetrag = Summe der Preise                                                                                                    |
| Fertige Rechnung  | Unverändert: „Zwischensumme (netto)“, „zzgl. Umsatzsteuer (19 %) von …“, „Gesamtbetrag“                                                                                                                                   |
| Ausschalten       | Keine Rückfrage; der Satz steht auf 0 %. Erst das erneute Eintragen von 19 % setzte die Vorlagenpositionen wieder auf 19 % und brachte Brutto/Netto und „enthält USt. 19 %“ zurück                                        |

## Umsetzung in AuftragsKompass

| Ticket | Bookitup                                            | AuftragsKompass                                                                                                                                  |
| ------ | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| KU-03  | Kästchen unter Dokumente → Mehrwertsteuer           | Eigene Seite Einstellungen → Dokumente → Mehrwertsteuer; Kästchen wirkt sofort nach Rückfrage                                                    |
| KU-03  | Allgemeiner MwSt.-Satz, Änderung zieht Vorlagen mit | Gleich, zusätzlich Produkte; neue Positionen starten mit dem Satz                                                                                |
| KU-03  | Ausschalten: Satz 0 %, erst Neueingabe stellt her   | Ausschalten gibt 0 %-Produkten und -Vorlagenpositionen sofort den gespeicherten Satz zurück                                                      |
| KU-01  | Steuersätze in Vorlagen entfernt                    | Beim Speichern: Produkte, Vorlagenpositionen und offene Entwürfe (außer Korrekturen) auf 0 %, Entwurfssummen neu berechnet, in einer Transaktion |
| KU-01  | Erklärung DE/EN                                     | Eine deutsche Erklärung, Bookitup-Text vorbelegt, bearbeitbar                                                                                    |
| KU-01  | PDF nur Gesamtbetrag plus Erklärung                 | Gleich; zusätzlich keine Steuerzeilen nach Gesamtrabatt                                                                                          |
| KU-01  | Fertige Belege unverändert                          | Gleich (finale Belege sind ohnehin unveränderlich)                                                                                               |
| KU-02  | Kein Steuerfeld, kein Brutto/Netto im Editor        | Gleich bei 0 %; neue Positionen 0 %; Summen nur Gesamtbetrag                                                                                     |

## Abweichungen zwischen beiden Apps

Bewusst anders umgesetzt:

1. **Druck bei besteuerter Position.** Bookitup druckt einen Entwurf mit
   19 %-Positionen trotz Regel ohne Steuer. AuftragsKompass druckt einen Beleg
   nur dann ohne Steuer, wenn alle Positionen 0 % haben; sonst bleibt der
   Steuerausweis stehen und die Erklärung entfällt, damit keine berechnete
   Steuer verschwiegen wird. Beim Einschalten werden offene Entwürfe ohnehin
   auf 0 % gesetzt.
2. **Steueranzeige bei 0 %.** Bookitup zeigt ein leeres „____ %“;
   AuftragsKompass blendet das Feld aus. Eine Position mit einem Satz über
   0 % zeigt es weiter, damit sie korrigiert werden kann.
3. **Umfang der Umstellung.** Bookitup nennt in der Rückfrage nur
   Dokumentvorlagen; AuftragsKompass stellt auch Produkte und offene Entwürfe
   um und nennt das in der Rückfrage.

Weitere beobachtete Abweichungen (nicht Teil von KU-01/KU-02):

4. **Allgemeiner MwSt.-Satz (umgesetzt in KU-03).** Wie Bookitup gibt es
   einen Satz, dessen Änderung Produkte und Vorlagenpositionen mit dem alten
   Satz mitzieht. Anders als Bookitup bleibt er beim Einschalten der Regel
   gespeichert (nur gesperrt) und wird beim Ausschalten direkt
   wiederhergestellt; Bookitup zeigt danach 0 % bis zur Neueingabe.
5. **Englische Belege.** Bookitup bietet Dokumentsprache und eine englische
   Erklärung; AuftragsKompass erzeugt nur deutsche Belege.
6. **Vorlagenarten.** Bookitup kennt zusätzlich Mahnungen, Lieferscheine,
   Packlisten und Gutschriften als Vorlagen; AuftragsKompass hat davon nur
   die Rechnungskorrektur als Gutschrift-Gegenstück. Mahnung, Lieferschein
   und Packliste sind als VA-01 geplant (Befund in
   [Fristen und Vorlagenarten](deadlines-template-kinds-2026-12-06.md)).
7. **Fristen in den Vorlageneinstellungen (umgesetzt in FR-01).** Wie
   Bookitup pflegt AuftragsKompass Angebotsgültigkeit und Zahlungsziel
   zentral unter den Dokumentvorlagen; siehe
   [Fristen und Vorlagenarten](deadlines-template-kinds-2026-12-06.md).
8. **„Gesamtbetrag auf Dokument einblenden“.** Bookitup kann die Summe je
   Beleg ausblenden; AuftragsKompass druckt sie immer.
9. **Währung.** Bookitup hat eine Währungsauswahl je Beleg; AuftragsKompass
   rechnet nur in Euro.
10. **„An Buchhaltung senden“.** In Bookitup ein eigener Weg für fertige
    Rechnungen; in AuftragsKompass über „Bereitstellen“ (siehe
    [UI-Abgleich](ui-comparison-2026-11-25.md)).
11. **Summenbeschriftung.** Bookitup druckt „Zwischensumme (netto)“,
    „zzgl. Umsatzsteuer (19 %) von …“, „Gesamtbetrag“ beziehungsweise
    „enthält USt.“; AuftragsKompass druckt „Netto“, „Umsatzsteuer 19 %“,
    „Brutto“.
