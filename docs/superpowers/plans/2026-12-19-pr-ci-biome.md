# PR-CI mit Biome, Typecheck und Tests – Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jeder Pull Request und jeder Push auf `main` läuft durch Tests, Typecheck und Biome-Lint/-Formatierung – dieselben Checks per npm-Script auch lokal.

**Architecture:** Biome ist die einzige neue Dev-Abhängigkeit und ersetzt den bisherigen "kein Linter"-Beschluss; ein neuer Workflow `.github/workflows/ci.yml` ruft ausschließlich dieselben npm-Scripts wie lokal auf. Das einmalige Aufräumen der 105 Findings passiert in zwei klar getrennten Commits: rein mechanisch (`biome check --write`) und danach manuell (a11y, Hook-Deps, Rest).

**Tech Stack:** Node.js 24, npm, Biome 2.x, GitHub Actions.

**Spec:** Im Chat abgestimmtes Design vom 2026-12-19 – Linter Biome, Formatierung wird erzwungen, streng ab Tag 1 (alle Findings beheben).

## Global Constraints

- Node.js 24 oder neuer (README), npm; CI nutzt `node-version: 24`.
- Keine neuen Runtime-Abhängigkeiten; nur `@biomejs/biome` als devDependency.
- Deutsch für UI-Texte, Kommentare, Commit-Messages und Workflow-Beschreibungen (Projektkonvention).
- Stil ab jetzt von Biome erzwungen: 2 Leerzeichen, keine Semikolons (`asNeeded`), einfache Anführungszeichen, JSX-Attribute doppelt.
- GitHub Actions werden per SHA gepinnt, mit Versionskommentar – SHAs aus den bestehenden Workflows übernehmen.
- `main` ist per Ruleset geschützt (PR-Pflicht): Arbeit auf Branch `ci/biome-pr-checks`, Integration am Ende über einen PR.
- Nach jedem Task: `npm test` und `npx tsc --noEmit` grün.
- `npm run check` ist die eine Quelle der Wahrheit für lokal und CI.

## Review Focus

1. **Hook-Dependencies**: Ein "Fix" an `useExhaustiveDependencies` kann Laufzeitverhalten ändern (Effekt läuft häufiger/seltener) – das Frontend hat keine Tests. Im Zweifel `biome-ignore` mit Begründung statt Verhaltensänderung; pro Datei `npm test` + `tsc`.
2. **Biome grenzt die Dateien richtig ab**: Ohne VCS-Ignore zählt Biome auch `dist/` und `package-lock.json` (13k+ Findings im gebündelten Frontend). Die Konfiguration muss nachweisen, dass kein `dist/`, `release/`, `data/`, `design/` geprüft wird.
3. **ASI-Fallen**: `semicolons: "asNeeded"` entfernt Semikolons; nach dem Format-Commit müssen Tests und Typecheck beweisen, dass nichts umgebrochen ist.
4. **`--write` wendet auch organizeImports an**: Importreihenfolge ändert sich in vielen Dateien – Tests/tsc fangen echte Fehler.
5. **Electron und Service Worker**: `electron/main.js` (Node) und `public/sw.js` (Browser) haben unterschiedliche Globals – bei Umgebungs-Meldungen `overrides` in `biome.json` setzen statt Regeln global abzuschalten.
6. **CI-Plattform**: Tests nutzen `node:sqlite` – der Workflow muss Node 24 auf `ubuntu-latest` installieren, bevor `npm test` läuft.

---

### Task 1: Biome einrichten und npm-Scripts ergänzen

**Files:**

- Create: `biome.json`
- Modify: `package.json` (devDependencies, scripts)
- Modify: `package-lock.json` (durch `npm install`)

**Interfaces:**

- Produces: `npm run lint` = `biome check .` · `npm run lint:fix` = `biome check --write .` · `npm run typecheck` = `tsc --noEmit` · `npm run check` = `npm run lint && npm run typecheck && npm test`

- [ ] **Step 1: Arbeitsbranch anlegen und Plan ablegen**

```bash
git switch -c ci/biome-pr-checks
git add docs/superpowers/plans/2026-12-19-pr-ci-biome.md
git commit -m "docs: Umsetzungsplan für PR-CI und Biome"
```

So bleibt der später `git add -A`-Schritt frei von der Plandatei.

- [ ] **Step 2: Biome installieren**

```bash
npm install -D @biomejs/biome
```

- [ ] **Step 3: `biome.json` anlegen**

```json
{
  "$schema": "./node_modules/@biomejs/biome/configuration_schema.json",
  "vcs": { "enabled": true, "clientKind": "git", "useIgnoreFile": true },
  "files": { "includes": ["**", "!design/**", "!package-lock.json"] },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2,
    "lineWidth": 120
  },
  "javascript": {
    "formatter": {
      "semicolons": "asNeeded",
      "quoteStyle": "single",
      "jsxQuoteStyle": "double",
      "trailingCommas": "none"
    }
  },
  "linter": { "enabled": true, "rules": { "preset": "recommended" } },
  "assist": { "actions": { "source": { "organizeImports": "on" } } }
}
```

`lineWidth: 120`: der Bestand hat 505 Zeilen über 100 und 264 über 120 Zeichen – 120 erzeugt den kleinsten mechanischen Diff. `trailingCommas: "none"`: im Bestand stehen nur 21 mehrzeilige Abschlüsse mit Komma vor der Klammer gegenüber 94 ohne – der Bestand nutzt überwiegend keine.

- [ ] **Step 4: Scripts in `package.json` ergänzen**

```json
"lint": "biome check .",
"lint:fix": "biome check --write .",
"typecheck": "tsc --noEmit",
"check": "npm run lint && npm run typecheck && npm test",
```

Bestehende Scripts (`build`, `test`, …) bleiben unverändert.

- [ ] **Step 5: Verifizieren, dass Konfiguration und Dateiabgrenzung stimmen**

```bash
npx biome check . --reporter=summary 2>&1 | grep -E 'dist/|release/|design/|package-lock'
```

Erwartet: keine Ausgabe (keine dieser Pfade wird geprüft). Zusätzlich die Zusammenfassung notieren:

```bash
npx biome check . --reporter=summary 2>&1 | grep -E 'Checked|Found'
```

Erwartet: `Checked` zählt nur Quelldateien (deutlich weniger als die 87 ohne Konfiguration). Die 105 Lint-Fehler bleiben unverändert (Formatierungen kommen bei `check` als zusätzliche Diagnostics dazu):

```bash
npx biome lint --reporter=summary . 2>&1 | grep -E 'Checked|Found'
```

- [ ] **Step 6: Commit**

```bash
git add biome.json package.json package-lock.json
git commit -m "chore: Biome für Lint und Formatierung einrichten"
```

---

### Task 2: Mechanischen Format-/Sicher-Fix-Commit anwenden

**Files:**

- Modify: alle von Biome geprüften Quelldateien (Formatierung, sichere Lint-Fixes, Importreihenfolge)

**Interfaces:**

- Consumes: Scripts und `biome.json` aus Task 1.
- Produces: Stand "Formatierung sauber"; die restlichen Lint-Fehler (a11y, Hook-Deps, Zuweisungen) für Task 3 und 4.

- [ ] **Step 1: Sichere Fixes und Formatierung anwenden**

```bash
npm run lint:fix
```

- [ ] **Step 2: Diff-Umfang prüfen**

```bash
git diff --stat
```

Erwartet: nur Quellcode (src/, server/, electron/, scripts/, public/sw.js, index.html, vite.config.ts, ggf. JSON-Dateien) – keine Binärdateien, kein `dist/`.

- [ ] **Step 3: Tests und Typecheck beweisen, dass die Mechanik nichts kaputt gemacht hat**

```bash
npm test
npx tsc --noEmit
```

Erwartet: 41 Tests grün, tsc Exit 0.

- [ ] **Step 4: Restbestand notieren**

```bash
npx biome lint --reporter=summary .
```

Erwartet: nur noch nicht-sichere Findings (a11y, useExhaustiveDependencies, noAssignInExpressions u. a.) – die Liste ist die Eingabe für Task 3 und 4.

- [ ] **Step 5: Commit (rein mechanisch, im Review überspringbar)**

```bash
git add -A
git commit -m "style: Biome-Formatierung und sichere Lint-Fixes anwenden"
```

---

### Task 3: a11y-Findings beheben

**Files:**

- Modify: `src/pages/*.tsx`, `src/components/*.tsx` (alle Dateien, die `npx biome lint --only=a11y .` nennt)

**Interfaces:**

- Consumes: Restbestand aus Task 2.

Regeln für die Fixes (je Finding genau eine dieser Strategien):

- `useButtonType`: `type="button"` ergänzen; nur wenn der Button ein Formular absenden soll: `type="submit"`.
- `noLabelWithoutControl`: einzelne Kontrolle in das `<label>` einwickeln oder `htmlFor` + `id` verbinden; Chip-/Button-Gruppen werden `<fieldset>` + `<legend>`; reine Textbeschriftung ohne Kontrolle wird `<span>`.
- `useKeyWithClickEvents`, `noStaticElementInteractions`, `useSemanticElements`: klickbares `div` durch `<button type="button">` (oder `<a href>` bei Navigation) ersetzen; nur wenn das Element strukturell ein div bleiben muss: `role="button"` + `tabIndex={0}` + `onKeyDown` für Enter/Space.
- `useValidAnchor`: `href="#"`/leere Anker durch `<button>` oder echten Link ersetzen.

- [ ] **Step 1: a11y-Verstöße auflisten**

```bash
npx biome lint --only=a11y .
```

- [ ] **Step 2: Datei für Datei beheben, nach jeder Datei prüfen**

```bash
npx tsc --noEmit && npm test
```

- [ ] **Step 3: Verifizieren, dass a11y sauber ist**

```bash
npx biome lint --only=a11y .
```

Erwartet: keine Diagnostics mehr.

- [ ] **Step 4: Commit**

```bash
git add src/
git commit -m "fix: a11y-Findings von Biome beheben"
```

---

### Task 4: Hook-Dependencies, Zuweisungen und restliche Findings

**Files:**

- Modify: Dateien aus `npx biome lint --reporter=summary .` (u. a. `src/pages/Dashboard.tsx`, `src/pages/Dosing.tsx`, `src/pages/Measurements.tsx`, `src/pages/Settings.tsx`, `src/pages/Todos.tsx`, `server/index.js`, `src/components/ParameterModal.tsx`)

**Interfaces:**

- Consumes: Restbestand aus Task 3.
- Produces: `npm run lint` endet mit Exit 0 (Warnungen erlaubt).

- [ ] **Step 1: `useExhaustiveDependencies` einzeln entscheiden**

Je Finding genau eine Strategie, dann prüfen:

- Fehlende Abhängigkeit ergänzen, wenn der Effekt wirklich auf die Änderung reagieren soll.
- Überflüssige Abhängigkeit entfernen, wenn der zusätzliche Re-Run unnötig ist (Verhalten beachten).
- Hilfsfunktion in den Effekt ziehen oder per `useCallback` stabilisieren.
- Absichtlich schmale Liste: `// biome-ignore lint/correctness/useExhaustiveDependencies: <Begründung>` – nur wenn das Verhalten nachweislich gleich bleibt.

- [ ] **Step 2: `noAssignInExpressions` umschreiben**

Muster `while ((m = re.exec(s)))` durch `let m = re.exec(s); while (m) { …; m = re.exec(s) }` ersetzen.

- [ ] **Step 3: Warnungen sichten**

Unbenutzte Imports entfernen; ungenutzte Parameter entfernen oder mit `_` präfixen; `noNonNullAssertion` durch echte Prüfung ersetzen, wenn trivial. `noExplicitAny` bleibt Warnung (nicht blockierend) – keine neuen `any`-Fluchten einführen.

- [ ] **Step 4: Verifizieren**

```bash
npm run lint
npm test
```

Erwartet: `npm run lint` Exit 0 (0 Fehler, Warnungen erlaubt), Tests grün.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "fix: restliche Biome-Findings beheben"
```

---

### Task 5: CI-Workflow für Pull Requests

**Files:**

- Create: `.github/workflows/ci.yml`

**Interfaces:**

- Consumes: `npm run check`-Bausteine (`npm test`, `npm run typecheck`, `npm run lint`).
- Produces: Workflow `CI`, Job `checks` – der spätere erforderliche PR-Check.

- [ ] **Step 1: Workflow anlegen**

```yaml
name: CI

# Prüft jeden Pull Request und main: Tests, Typecheck und Lint/Formatierung.
on:
  pull_request:
  push:
    branches: [main]

permissions: {}

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  checks:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with: { node-version: 24, cache: npm }
      - run: npm ci
      - name: Tests
        run: npm test
      - name: Typecheck
        run: npm run typecheck
      - name: Lint und Formatierung
        run: npm run lint
```

Die SHA-Pins sind aus `desktop.yml` übernommen (checkout v7.0.1, setup-node v7.2.0).

- [ ] **Step 2: YAML parsen**

```bash
python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))" && echo OK
```

Erwartet: `OK` (falls PyYAML fehlt: Datei sorgfältig gegen die bestehenden Workflows prüfen, GitHub validiert beim Push).

- [ ] **Step 3: Denselben Ablauf lokal durchspielen**

```bash
npm run check
```

Erwartet: Exit 0 – exakt das, was der Workflow ausführt.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: Tests, Typecheck und Lint für Pull Requests"
```

---

### Task 6: CONTRIBUTING.md aktualisieren

**Files:**

- Modify: `CONTRIBUTING.md` (Abschnitte „Tests und Build", „Code-Stil", „Commits und Pull Requests")

- [ ] **Step 1: „Tests und Build" erweitern**

```bash
npm test            # node --test server/*.test.js
npm run typecheck   # tsc --noEmit
npm run lint        # Biome: Lint + Formatprüfung
npm run lint:fix    # Biome wendet sichere Fixes und Formatierung an
npm run check       # lint + typecheck + test – genau das prüft die CI
npm run build       # tsc --noEmit + vite build
```

Und den Satz „Ein Pull Request gilt als grün, wenn Tests und Build ohne Fehler durchlaufen." ersetzen durch: „Ein Pull Request gilt als grün, wenn `npm run check` und die CI (`.github/workflows/ci.yml`) ohne Fehler durchlaufen."

- [ ] **Step 2: „Code-Stil" anpassen**

„Der Stil folgt dem Bestand; es gibt bewusst keinen Linter:" ersetzen durch „Der Stil wird von Biome erzwungen (`biome.json`); fixen mit `npm run lint:fix`. Die Kurzfassung:". Die bestehenden Stil-Bullets bleiben.

- [ ] **Step 3: PR-Absatz anpassen**

`npm test, npm run build` in der Liste der PR-Angaben durch `npm run check` ersetzen.

- [ ] **Step 4: Commit**

```bash
git add CONTRIBUTING.md
git commit -m "docs: Biome-Checks in CONTRIBUTING dokumentieren"
```

---

### Task 7: PR öffnen und CI-Lauf verifizieren

**Files:** keine – Verifikation.

- [ ] **Step 1: Branch pushen**

```bash
git push -u origin ci/biome-pr-checks
```

- [ ] **Step 2: PR öffnen (nur wenn `gh` angemeldet ist)**

```bash
gh pr create --base main --title "CI: Tests, Typecheck und Lint (Biome) für Pull Requests" \
  --body "Führt Biome ein (Lint + Formatierung), räumt bestehende Findings auf und prüft jeden PR per GitHub Actions. Lokal identisch: npm run check."
```

- [ ] **Step 3: CI-Lauf beobachten**

```bash
gh pr checks --watch
```

Erwartet: Check `checks` grün. Danach in den Repo-Einstellungen (Ruleset für `main`) den Check `CI / checks` als erforderlich eintragen – das ist eine manuelle GitHub-Einstellung, kein Code.

## Verifikation (Endstand)

```bash
npm run check        # Exit 0
npm run build        # Exit 0
gh pr checks         # CI / checks: pass
```
