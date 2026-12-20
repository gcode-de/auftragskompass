# Projektübergabe AuftragsKompass

Stand: 20.12.2026. Ältere Chronik: `docs/changelog.md`.

## Arbeitsgrundlage

- Branch `codex/kompass-vereinfachen`; `main` liegt bei `e5b6781`.
  Der UX-Review `docs/ux-review-2026-12-19.md` (Nr. 36–48) ist als
  Tickets DESIGN-84 bis 96 in `IMPLEMENTATION_PLAN.md` registriert.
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
- **Letzter verifizierter Volllauf:** Run `50575089276` (SHA `36a9c4a`)
  success auf `codex/kompass-vereinfachen`.

## Betrieb

- Stage-Deployment läuft automatisch auf dem Host (Updater auf grüne
  `main`-Stände); keine manuelle Stage-Auslieferung.
- `main` muss jederzeit releasbar und grün sein; der Branch trägt die
  Umbauten, bis sie gemerged sind.

## Offene Entscheidungen

- **Nr. 41 (beschlossen 19.12.2026):** Logistik standardmäßig aus,
  Drucklayout-Freigaben, Galerie-Link und Website-Anfragen an; die
  Umsetzung fällt mit dem zuständigen Ticket.
- Keine weiteren offenen Entscheidungen.

## Nächste Schritte (Reihenfolge des Reviews)

1. DESIGN-87 (Nr. 39, Hilfetexte beschränken) – Inventur liegt vor:
   `.field-hint` (~14 Stellen) und `.document-hint` (EventDocuments
   15+, OfferDraftEditor 11+), Intro-Zeilen in `EventCreateDialog` und
   `ResourceSettingsPanel`; Streich-Kandidaten sind reine Füllsätze,
   Folge-Hinweise (Reservierungswirkung, Neuberechnung) bleiben. Regel:
   höchstens ein Hinweis je Abschnitt im Ruhezustand, DESIGN.md-Regel.
2. DESIGN-88 bis 93 in Review-Reihenfolge (Phasen-Karten, Modul-Schalter,
   Kopf, Filter, Leerzustände, Aufgaben mobil).
3. DESIGN-95 (Komponenten-Splits entlang echter Grenzen) zum Schluss.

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

## Referenzen

- `docs/ux-review-2026-12-19.md` – Review Nr. 36–48 (Arbeitsvorlage).
- `IMPLEMENTATION_PLAN.md` – Tickets DESIGN-37 bis 96.
- `apps/admin/DESIGN.md` – Designentscheidungen und Ausnahmen.
- `docs/AGENT-UEBERGABE.md` – UX-Prüfung Nr. 1–35 (historisch).
- `docs/changelog.md` – archivierte Chronik bis 19.12.2026.
