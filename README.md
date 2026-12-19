# Korallabor

Web-App für Meerwasser-Aquarien: Messwerte erfassen, Dosierungen
verwalten und Dosierungsvorschläge auf Basis der letzten Messung.

## Starten

- `npm install`
- Entwicklung: `npm run dev` – Demo-Becken mit Beispieldaten werden automatisch angelegt
- Produktion: `npm run build && npm start` – startet ohne Demo-Daten mit einem leeren
  Aquarium „Mein Aquarium"; Demo-Daten erzwingen: `KORALLABOR_DEMO=1 npm start`

Die Datenbank liegt unter `data/korallabor.db` und ist bewusst nicht im Repository.
Backup: einfach diese Datei sichern.

## Release

`npm run release` baut ein schlankes Archiv unter `release/` – nur Laufzeit-Dateien
(dist, Server ohne Tests, README, Lizenz), keine Testdateien oder Design-Exports.
`npm run release -- --publish` setzt zusätzlich den Git-Tag und lädt das Archiv als
GitHub-Release hoch.

Ein Release installieren: Archiv entpacken, dann `npm ci --omit=dev` und `npm start`.
