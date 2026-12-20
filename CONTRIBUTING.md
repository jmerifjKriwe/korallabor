# Mitmachen bei Korallabor

Danke für dein Interesse! Korallabor ist eine Web-App für Meerwasser-Aquarien:
React-Frontend (`src/`), Express-Server (`server/`) mit SQLite über das
eingebaute `node:sqlite`.

## Voraussetzungen

- Node.js 24 oder neuer (nutzt das eingebaute `node:sqlite`)
- npm
- Optional: Docker für Container-Tests (`docker compose up --build`)

## Entwicklungsumgebung

```bash
npm ci          # exakt die Versionen aus package-lock.json
npm run dev     # Server (3001) + Vite-Frontend parallel; Demo-Becken werden angelegt
```

Das Frontend läuft bei Vite (Standard-Port 5173), die API auf 3001 –
`vite.config.ts` proxyt `/api` dorthin. Die Datenbank liegt unter
`data/korallabor.db` und wird nie committet.

## Tests und Build

```bash
npm test            # node --test server/*.test.js src/lib/*.test.js
npm run typecheck   # tsc --noEmit
npm run lint        # Biome: Lint + Formatprüfung
npm run lint:fix    # Biome wendet sichere Fixes und Formatierung an
npm run check       # lint + typecheck + test – genau das prüft die CI
npm run build       # tsc --noEmit + vite build
```

Für das Frontend gibt es keine Testabdeckung: Neue Logik gehört deshalb
möglichst nach `server/` (oder `src/lib/`) mit einem begleitenden `*.test.js`.
Ein Pull Request gilt als grün, wenn `npm run check` und die CI
(`.github/workflows/ci.yml`) ohne Fehler durchlaufen.

## Code-Stil

Der Stil wird von Biome erzwungen (`biome.json`); fixen mit `npm run lint:fix`. Die Kurzfassung:

- 2 Leerzeichen Einrückung, **keine Semikolons**, einfache Anführungszeichen
- TypeScript strict (`tsconfig.json`) – keine `any`-Fluchten
- Deutsche UI-Texte und deutsche Kommentare
- Seiten in `src/pages/`, wiederverwendbare Bausteine in `src/components/`,
  API-Zugriffe gebündelt in `src/api.ts`
- CSS zentral in `src/index.css` mit Klassen; Inline-Styles nur für einmalige
  Abstände und Breiten
- Design-Vorgaben: siehe `DESIGN.md`

## Datenbank

`server/db.js` legt das Schema idempotent mit `CREATE TABLE IF NOT EXISTS` an –
Änderungen werden dort ergänzt (neue Tabelle/Spalte), es gibt keine
Migrationsdateien. Daten unter `data/` sind lokal und gehören in kein Repository.

## Commits und Pull Requests

Kurze, deutsche Commit-Nachrichten mit Präfix, wie im Verlauf:

- `feat: …` neue Funktion · `fix: …` Fehlerbehebung · `feat(api): …` mit Bereich
- `refactor:`, `docs:`, `test:` für Struktur, Doku und Tests

Ein PR beschreibt: was sich ändert und warum, wie es getestet wurde
(`npm run check`, bei UI-Änderungen gern ein Screenshot).

## Release

```bash
npm run release              # Archiv unter release/ bauen
npm run release -- --docker  # zusätzlich das Docker-Image lokal bauen
npm run release -- --publish # Tag + GitHub-Release; der Tag-Push startet den Container-Workflow
```

Für `--publish` muss `gh` eingerichtet sein. Alternativ geht das
Release über GitHub Actions (Actions → Release → Run workflow): Der Workflow
`.github/workflows/release.yml` erhöht die Version, merged den Bump per PR
(`main` ist geschützt), setzt den Tag und erstellt das Release mit Notes. Das Image wird nicht vom Rechner
hochgeladen: `.github/workflows/publish.yml` baut es bei Tag-Push in GitHub
Actions und pusht es mit dem automatischen `GITHUB_TOKEN` nach
`ghcr.io/jmerifjkriwe/korallabor` (`permissions: packages: write`) – ein eigener
PAT ist nicht nötig. Beim ersten Push entsteht das Paket privat; für anonyme
Pulls die Sichtbarkeit in den GitHub-Package-Einstellungen auf public stellen.
`KORALLABOR_IMAGE` überschreibt den Image-Namen nur beim lokalen Build.
