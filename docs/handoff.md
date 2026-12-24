# Projektübergabe AuftragsKompass

Stand: 23.12.2026. Ältere Chronik: `docs/changelog.md`.

## Arbeitsgrundlage

- `main` liegt bei `8340a56`: der UX-Review Nr. 36–48 (DESIGN-84 bis 97)
  ist vollständig gemergt (PR #273), das formale Release `v1.0.0` (C085)
  ist mit dem Tag `v1.0.0` gesetzt (PR #274). Der öffentliche
  Verfügbarkeitskalender (C029–C033, C036; Nutzertrag 22.12.2026) ist
  vollständig umgesetzt: alle sieben Slices auf
  `codex/availability-calendar`, ausgeliefert über
  `codex/kompass-vereinfachen`.
- Autoritierte Reihenfolge: `AGENTS.md` → `Lastenheft_Fotobox-Verwaltung_MVP.md`
  → `IMPLEMENTATION_PLAN.md` → Paritäts-Spezifikation.
- Ein nummerierter Slice pro Arbeitsphase: RED-Test, Implementierung,
  volle Gates, Coverage-Gate gegen den letzten gepushten SHA, ein
  Conventional Commit, sofortiger Push, CI-Verifikation.

## Aktueller Zustand

- **DESIGN-84 (Nr. 36) abgeschlossen:** vier Etappen-PRs (#269–#272)
  nach `main` gemerged (`e5b6781`), CI grün.
- **DESIGN-94 (Nr. 46, Locale) abgeschlossen:** `0297e7a` –
  `locale: 'de-DE'`/`timezoneId: 'Europe/Berlin'` in
  `tests/playwright.config.ts`, Contract `tests/e2e/browser-locale.spec.ts`.
- **DESIGN-96 (Nr. 48):** diese Datei ist der Stand (Rewrite `34e1cee`);
  die Chronik liegt in `docs/changelog.md`.
- **DESIGN-85 (Nr. 37, Eventakte-Überblick) abgeschlossen:**
  `f71290f`, `720b1e5`, `5e636d0`; Mockup vorab vom Betreiber freigegeben.
- **DESIGN-86 (Nr. 38, Status ohne Speichern-Knopf) abgeschlossen:**
  `e479544` (Segment-Slice), `f0bb73d` (gedrückter Zustand ohne eigenen
  State über `activeState`), `36a9c4a` (trimneutraler E2E-Beweis für den
  Dirty-Leave-Prompt); CI-Run `50575089276` success.
- **DESIGN-87 (Nr. 39, Hilfetexte beschränken) abgeschlossen:**
  `356552c` (focus-gated `.hint-focus`), `7623fe8` (layoutstabiles
  Verstecken via `visibility:hidden`); CI-Run `50596452114` success.
- **DESIGN-88 (Nr. 40, Karten nach Phase) abgeschlossen:** `89044d5` –
  die Eventakte-Sidebar zeigt nur phasenrelevante Karten, Übriges unter
  „Weitere Bereiche"; CI-Run `50599774815` success.
- **DESIGN-89 (Nr. 41, Module abschaltbar) abgeschlossen:** `3688c42`
  (Feature-Settings mit optimistischem Locking, Gating in Eventakte,
  Galerie und Navigation) und `3335647` (E2E-Count auf 18 Settings-Areas);
  CI-Run `50653428972` success. Der auth-E2E-Fehler („Alle Arten") war
  ein Flake (bei Repeat grün).
- **DESIGN-90 bis 93 abgeschlossen:** Kopf-Schlankung `0ee1247` (Nr. 42),
  Eventfilter `11b72ba` (Nr. 43), Leerzustände/Aktionen `f04cead` (Nr. 44),
  Aufgabenmobil `d4d2956` (Nr. 45).
- **DESIGN-95 (Komponenten-Splits) abgeschlossen:** `styles.css` → 9
  Bereichsdateien (`2e54559`); `EventDetails.tsx` 2664→1588 → Head/
  Overview/Aside (`cfef812`, Tests `4085905`); `EventDocuments.tsx`
  5728→2698 → Liste/Versand/Zahlungen/Editor-Rahmen in 8 Dateien
  (`3327f26`). Der EventDocuments-Parent bleibt 2698 Zeilen – geteilter
  State/Effects waren ohne Verhaltensänderung nicht extrahierbar
  (dokumentierte Abweichung vom ~1500-Zeilen-Ziel).
- **DESIGN-97 (Status kompakt im Überblick, Nutzerwunsch 21.12.2026)
  abgeschlossen:** `8f08310` – das Statusfeld mit der Buttonreihe aller
  Status entfällt; der Überblick trägt den Status als ruhigen Wert mit
  farbigem Punkt, der ein Popover-Menü mit allen Choices öffnet. Klick-
  Speichern und die Reservierungs-Bestätigung bleiben, `aria-current`
  markiert den aktiven Choice. Zwei E2E-Specs verankerten noch die
  entfernte Status-UI - der Look-Spec das Formular (`73865d9`), das
  Sign-in-Szenario die Segmente (`749f448`) - und folgen jetzt dem
  Menü.
- **DESIGN-85 bis 97 gemergt (PR #273, 22.12.2026):** `main` = `d175ca7`,
  alle 27 Commits als Einzelcommits erhalten; der UX-Review Nr. 36–48 ist
  damit vollständig auf `main`.
- **Release v1.0.0 (C085, 22.12.2026):** Tag `v1.0.0` (Objekt `3805069`)
  auf dem Release-Stand `8340a56` von `main` (PR #274) gesetzt und zur
  GitHub-Remote gepusht; Nachweis: Main-Läufe `51021080079` (`d175ca7`)
  und `51028297364` (`8340a56`) – quality (inkl. `test:ops` mit
  Clean-Install-Stack und Restore), browser und images grün; die
  Stage-Auslieferung läuft automatisch über den Updater.
- **Öffentlicher Verfügbarkeitskalender abgeschlossen (22.12.2026):**
  C029.1 `97da2ad`, C029.2 `49814ab`, C031.1 `f6f1472`, C032.1 `6c89736`,
  C033.1 `9ece04e` (WordPress-Shortcode und Embed-Code in den Settings),
  C030.1 `e698ac1` (Outbox-Sync, Gatewaysnapshot mit Aufbewahrungsfenster,
  öffentliche Route) und C036.1 `8833627` (Veraltungskennung,
  Versions-Rücksprungsschutz, 60-Sekunden-Aktualisierung) – alle sieben
  als Einzelcommits auf `codex/availability-calendar`, per Fast-Forward
  nach `codex/kompass-vereinfachen` ausgeliefert. Dazu `dd389c8`:
  pnpm-Override `domutils ^4.1.0` gegen GHSA-42h4-gpjh-8xhf in der
  Mail-Parse-Kette (Audit-Gate war rot; kein Slice-Code).
- **Steuer-Follow-up DOC-PRODUCT-01.5 abgeschlossen (23.12.2026):** Die
  Steuerberatung hat die umgesetzte QW7-Semantik (anteilige
  Entgeltminderung je Steuersatz nach Bruttoanteil, inklusive der
  Netto-Variante DOC-DISCOUNT-NET-01) und den PDF-Ausweis bestätigt
  (Betreiber-Auskunft 23.12.2026). Die Sperre „keine echten Rechnungen
  mit Gesamtrabatt" ist aufgehoben; die Funktion ist freigegeben.
  Ergebnis im Plan-Eintrag und in `docs/documents.md` nachgetragen.
- **Arbeitsauftrag 23.12.2026, Phase 1 und 2 umgesetzt**
  ([Auftrag](auftrag-2026-12-23.md)): OPS-UPD-01/02 und AVAIL-01 bis 07 als
  Einzelcommits auf `codex/kompass-vereinfachen`. Verhalten und Betrieb des
  Kalenders stehen in [availability-calendar.md](availability-calendar.md). Das
  WK-12-Follow-up ist mit AVAIL-05 erledigt. Zusätzlich behoben: Der Worker
  legte alle 30 Sekunden einen neuen Push an, weil `jsonb` die Reihenfolge der
  Schlüssel nicht erhält.
- **Letzter verifizierter Volllauf:** Run `51028297364` (SHA `8340a56`,
  `main`) – quality + browser + images success, 22.12.2026.

## Betrieb

- Produktion folgt `main`, die getrennte Stage dem Auslieferungszweig
  (Betreiberangabe 24.12.2026).
- Stage-Deployment läuft automatisch auf dem Host (Updater auf grüne
  Stände); keine manuelle Stage-Auslieferung. Die Images-Allowliste
  (`quality.yml` images-Job und `scripts/auto_update.py` BRANCHES)
  umfasst `main`, `codex/local-runtime-ci`, `codex/ux-event-simplification`
  und seit 23.12.2026 den Auslieferungszweig `codex/kompass-vereinfachen`;
  die Host-Konfiguration wählt den Zweig separat.
- `main` muss jederzeit releasbar und grün sein; Arbeitszweige tragen
  ihre Umbauten, bis sie gemerged sind (zuletzt PR #273).

## Offene Entscheidungen

- **Nr. 41 (beschlossen 19.12.2026):** Logistik standardmäßig aus,
  Drucklayout-Freigaben, Galerie-Link und Website-Anfragen an; die
  Umsetzung fällt mit dem zuständigen Ticket.

## Nächste Schritte

1. **Betreiber, Phase 1:** Installation des neuen `scripts/auto_update.py` auf
   dem Host freigeben (Platzprüfung, 5-MiB-Grenze und Zielzweig in einem Stand).
2. **Betreiber, Phase 2:** `AK_AVAILABILITY_WIDGET_URL` am API-Container setzen,
   Kennung, Domains und Anfrageseite speichern, auf einer Testseite prüfen,
   dann einbinden.
3. **Phase 3:** DESIGN-99 bis 103 sind umgesetzt. DESIGN-98 (Eventakte) wartet
   auf die Freigabe des Mockups und wird vorher nicht gebaut. **Phase 4** (E-Rechnung) folgt mit den Freigaben laut Auftrag.

## Arbeitshinweise

- **Skills:** Ponytail (full) für Coding/Reviews, Impeccable für
  Frontend (`impeccable detect --json --changed` nach UI-Edits; Skript
  unter `/Users/sgesang/.agents/skills/impeccable/scripts/`),
  emil-design-eng/animate für Motion, REA für Bookitup-Vergleiche.
- **Finale Antwort** nach Impeccable-Nutzung exakt schließen mit dem
  Impeccable-Hinweistext (siehe AGENTS.md/Chat-Historie).
- **Tests:** Komponenten `pnpm exec vitest run --config
tests/vitest.config.ts --project component <datei>`; Coverage
  `pnpm test:coverage` (~10 Min, nie mit offenen Edits starten);
  E2E `pnpm exec playwright test --config tests/playwright.config.ts`.
- **Lokale Docker-Tests:** `DOCKER_HOST=unix:///Users/sgesang/.colima/default/docker.sock`,
  `TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE=/var/run/docker.sock`,
  `TMPDIR=$HOME/tmp`; Colima muss laufen.
- **CI:** `gh run watch <id> --repo gcode-de/auftragskompass --exit-status`;
  API-Timeouts sind Flakes, Run direkt prüfen. Kein Push während eines
  laufenden CI-Runs der selben Concurrency-Gruppe.
- **Coverage-Gate:** `COVERAGE_DIFF=local BASE_REVISION=<sha> node
scripts/changed-coverage.mjs` nach `pnpm test:coverage`; der Baum muss
  beim Start sauber sein (Preflight).
- **E2E Einzeldatei:** `pnpm exec playwright test --config
tests/playwright.config.ts auth.spec.ts`; vor jedem Lauf Port 14873
  freigeben (`lsof -ti:14873 | xargs kill -9`) – ein `vite preview`
  überlebt abgebrochene Playwright-Läufe und blockiert den Server.
- **Reihenfolge pro Slice:** Commit (lokal) → `BASE_REVISION=<letzter
gepushter SHA> pnpm check:local` bei sauberem Baum → Push → CI.
- **testing-library:** `getByRole` kennt hier kein `exact`; für
  Elementtyp-Zugriffe Generika nutzen
  (`getByRole<HTMLButtonElement>('button', …)`).
- **Git:** nur explizite Pfade mit `git add --`; keine
  Personendaten/Secrets; Migrationen nur vorwärts.

## Bekannte CI-Flakes (belegt, nicht behoben)

- `tests/component/mail-workspace.test.tsx`: „reopened drafts retain
  attachments …" – `writes[1]` kann den alten Anhangstand sehen
  (Reihenfolge/Timing). Lokal grün, Rerun sufficed. Härtungskandidat.
- `tests/unit/worker-main.test.ts`: „the real worker entrypoint serves
  readiness …" – Testcontainers-Postgres kann auf geteilten Runnern
  beim Start hängen (`startup_failed`). Rerun sufficed. Härtungskandidat.
- `tests/e2e/auth.spec.ts`: „HTTPS browser signs in …" – der Dateien-
  Kind-Filter „Alle Arten" kann nach zwei `goBack()` verwaschen sein
  (aria-pressed „false"). Einmal beobachtet (Run `50650849619`), bei
  Repeat grün (Run `50653428972`). Härtungskandidat.

## Referenzen

- `docs/ux-review-2026-12-19.md` – Review Nr. 36–48 (Arbeitsvorlage).
- `IMPLEMENTATION_PLAN.md` – Tickets DESIGN-37 bis 97.
- `apps/admin/DESIGN.md` – Designentscheidungen und Ausnahmen.
- `docs/AGENT-UEBERGABE.md` – UX-Prüfung Nr. 1–35 (historisch).
- `docs/changelog.md` – archivierte Chronik bis 19.12.2026.
