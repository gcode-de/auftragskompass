# Projektübergabe AuftragsKompass

Stand: 19.12.2026, evening. Ältere Chronik: `docs/changelog.md`.

## Arbeitsgrundlage

- Branch `codex/kompass-vereinfachen`; `main` liegt bei `a7265e5`.
  Der UX-Review `docs/ux-review-2026-12-19.md` (Nr. 36–48) ist als
  Tickets DESIGN-84 bis 96 in `IMPLEMENTATION_PLAN.md` registriert.
- Autoritierte Reihenfolge: `AGENTS.md` → `Lastenheft_Fotobox-Verwaltung_MVP.md`
  → `IMPLEMENTATION_PLAN.md` → Paritäts-Spezifikation.
- Ein nummerierter Slice pro Arbeitsphase: RED-Test, Implementierung,
  volle Gates, Coverage-Gate gegen den letzten gepushten SHA, ein
  Conventional Commit, sofortiger Push, CI-Verifikation.

## Aktueller Zustand

- **UX-Review Nr. 36 (DESIGN-84) läuft:** der Branch geht in vier
  Etappen-PRs nach `main` (#269 bis `bc93ec2`, #270 bis `1a97048`,
  #271 bis `7f21aaf`, #272-branch = `codex/kompass-vereinfachen`).
  Der Betreiber hat das direkte Mergen freigegeben (19.12.2026);
  gemerge wird erst nach grüner CI der jeweiligen Etappe.
- **Letzter verifizierter Volllauf:** Run `50424079357` (SHA `5e80ad5`)
  success. Davor `50421139230` (Rerun success), `50417950467` success.
- **DESIGN-94 (Nr. 46, Locale):** Contract-Test
  `tests/e2e/browser-locale.spec.ts` plus `locale: 'de-DE'` und
  `timezoneId: 'Europe/Berlin'` in `tests/playwright.config.ts`;
  volle E2E-Suite als Regressionsnachweis läuft.
- **DESIGN-96 (Nr. 48):** diese Datei ist der Stand; die Chronik liegt
  in `docs/changelog.md`.
- **DESIGN-85 (Nr. 37, Eventakte-Überblick):** Mockup-Screenshot liegt
  zur Abstimmung vor (`overview-mockup-tmp.html` im Workspace,
  Screenshot unter `/tmp/overview-mockup-*.png`); Umsetzung erst nach
  Freigabe des Betreibers.

## Betrieb

- Stage-Deployment läuft automatisch auf dem Host (Updater auf grüne
  `main`-Stände); keine manuelle Stage-Auslieferung.
- `main` muss jederzeit releasbar und grün sein; der Branch trägt die
  Umbauten, bis sie gemerged sind.

## Offene Entscheidungen

- **Nr. 37:** Mockup-Freigabe des Betreibers abwarten (sieht aus:
  Überblicksblock mit klickbaren Werten, Status-Segmente ohne eigenen
  Speichern-Knopf, „Mehr"-Menü, phasenbezogene Karten).
- **Nr. 41 (beschlossen 19.12.2026):** Logistik standardmäßig aus,
  Drucklayout-Freigaben, Galerie-Link und Website-Anfragen an.
- **Nr. 36:** Etappen-Merge läuft; der letzte Merge bringt den
  Branch-Stand auf `main` und damit auf die Stage.

## Nächste Schritte (Reihenfolge des Reviews)

1. Etappen-PRs #269–271 bzw. Folge-PR grüner CI und Merge abwarten.
2. DESIGN-85 nach Mockup-Freigabe (größte sichtbare Änderung).
3. DESIGN-86 (Status ohne Speichern-Knopf) – greift in denselben
   Bereich wie DESIGN-85, danach umsetzen.
4. DESIGN-87 bis 93 in Review-Reihenfolge (Hilfetexte, Phasen-Karten,
   Modul-Schalter, Kopf, Filter, Leerzustände, Aufgaben mobil).
5. DESIGN-95 (Komponenten-Splits entlang echter Grenzen) zum Schluss.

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
