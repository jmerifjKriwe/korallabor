# Korallabor

Web-App für Meerwasser-Aquarien: Messwerte erfassen, Dosierungen
verwalten und Dosierungsvorschläge auf Basis der letzten Messung.

## Screenshots

![Übersicht](docs/screenshots/dashboard.png)

| Messungen | Dosierung |
| --- | --- |
| ![Messungen](docs/screenshots/messungen.png) | ![Dosierung](docs/screenshots/dosierung.png) |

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

## PWA & Benachrichtigungen

Korallabor ist als PWA installierbar (Android: Chrome-Menü → „App installieren",
iOS: Teilen → „Zum Home-Bildschirm"). Voraussetzung ist HTTPS – im Betrieb z. B.
über den Reverse Proxy.

Push-Benachrichtigungen: In den Einstellungen aktivieren (sendet sofort einen
Test). Der Server prüft alle 15 Minuten fällige Mess-Erinnerungen und – sobald es
das Todo-Feature gibt – fällige Todos. VAPID-Schlüssel erzeugt der Server beim
ersten Start in `data/vapid.json`; überschreibbar mit `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY` und `VAPID_SUBJECT`.
