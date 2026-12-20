# Korallabor

[![CI](https://img.shields.io/github/actions/workflow/status/jmerifjKriwe/korallabor/ci.yml?branch=main&style=flat-square&label=CI&logo=githubactions&logoColor=white&labelColor=162129)](https://github.com/jmerifjKriwe/korallabor/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/jmerifjKriwe/korallabor?style=flat-square&label=Release&color=38bdf8&logo=github&labelColor=162129)](https://github.com/jmerifjKriwe/korallabor/releases)
[![Lizenz: MIT](https://img.shields.io/github/license/jmerifjKriwe/korallabor?style=flat-square&label=Lizenz&color=45dfa4&labelColor=162129)](LICENSE)
[![Container](https://img.shields.io/badge/ghcr.io-korallabor-2496ED?style=flat-square&logo=docker&logoColor=white&labelColor=162129)](https://github.com/jmerifjKriwe/korallabor/pkgs/container/korallabor)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A524-339933?style=flat-square&logo=nodedotjs&logoColor=white&labelColor=162129)](https://nodejs.org)
[![PWA](https://img.shields.io/badge/PWA-installierbar-38bdf8?style=flat-square&labelColor=162129)](#pwa--benachrichtigungen)
[![Desktop](https://img.shields.io/badge/Desktop-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-09151c?style=flat-square&logo=electron&logoColor=8ed5ff&labelColor=162129)](#desktop-app-electron)

Web-App für Meerwasser-Aquarien: Messwerte nach der Fauna-Marin-Gliederung
erfassen (inkl. berechneter Relationswerte), Dosierungen verwalten und
Dosierungsvorschläge auf Basis der letzten Messung.

## Screenshots

![Übersicht](docs/screenshots/dashboard.png)

| Messungen                                    | Dosierung                                    |
| -------------------------------------------- | -------------------------------------------- |
| ![Messungen](docs/screenshots/messungen.png) | ![Dosierung](docs/screenshots/dosierung.png) |

## Voraussetzungen

- Node.js 24 oder neuer (der Server nutzt das eingebaute SQLite-Modul `node:sqlite`)
- npm
- alternativ Docker bzw. Docker Compose

## Lokal starten

- `npm ci`
- Entwicklung: `npm run dev` – Demo-Becken mit Beispieldaten werden automatisch
  angelegt; das Frontend läuft unter http://localhost:5173 und spricht die API auf
  Port 3001 an
- Produktion: `npm run build && npm start` – startet ohne Demo-Daten mit einem
  leeren Aquarium „Mein Aquarium" unter http://localhost:3001; Demo-Daten erzwingen:
  `KORALLABOR_DEMO=1 npm start`

## Konfiguration

| Variable                                | Standard                                 | Bedeutung                                 |
| --------------------------------------- | ---------------------------------------- | ----------------------------------------- |
| `PORT`                                  | `3001`                                   | HTTP-Port des Servers                     |
| `KORALLABOR_DEMO`                       | –                                        | `1` legt auch in Produktion Demo-Daten an |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | automatisch erzeugt in `data/vapid.json` | Schlüssel für Push-Benachrichtigungen     |
| `VAPID_SUBJECT`                         | `mailto:korallabor@localhost`            | Kontaktadresse für den Push-Dienst        |

## Container (Docker)

Fertige Images liegen in der GitHub Container Registry:
`ghcr.io/jmerifjkriwe/korallabor:latest` – für einen festen Stand `:v<version>`.

Direkt mit Docker:

```bash
docker run -d --name korallabor \
  -p 3001:3001 \
  -v korallabor-data:/app/data \
  --restart unless-stopped \
  ghcr.io/jmerifjkriwe/korallabor:latest
```

Oder mit dem mitgelieferten Compose-Setup (baut das Image lokal, wenn es fehlt):

```bash
docker compose up -d
```

Die App läuft dann unter http://localhost:3001. Datenbank und VAPID-Schlüssel
liegen im Volume `korallabor-data` (`/app/data`) und überleben Updates:

```bash
docker compose pull && docker compose up -d
```

Eigene Push-Schlüssel oder ein anderer Port: `environment:` in
`docker-compose.yml` bzw. `-e` und `-p` bei `docker run`.

## Desktop-App (Electron)

Dieselbe App gibt es als Desktop-Anwendung für Windows, macOS und Linux:
Electron startet den Korallabor-Server im Hintergrund und zeigt ihn in einem
eigenen Fenster.

Entwicklung:

```bash
npm install && npm run electron:dev
```

`electron:dev` baut das Frontend und startet Electron; im Entwicklungsmodus
nutzt die App das lokale `data/`-Verzeichnis.

Pakete bauen: `npm run electron:build` (nur den entpackten Ordner ohne
Installer: `npm run electron:build:dir`). Das geht nur auf dem jeweiligen
Betriebssystem – die CI (`.github/workflows/desktop.yml`) baut bei einem
Release-Tag alle drei Systeme (Windows: NSIS-Installer, macOS: DMG/ZIP, Linux:
AppImage) und hängt sie an das GitHub-Release.

Datenablage pro System: Electron legt die Daten unter dem App-Namen ab –
`%APPDATA%\korallabor` (Windows), `~/Library/Application Support/korallabor`
(macOS) und `~/.config/korallabor` (Linux). Maßgeblich ist der Name aus der
`package.json` (`korallabor`); Anwendung und Installer heißen „Korallabor".
Dort liegen Datenbank und VAPID-Schlüssel – Backup wie beim Docker-Volume:
einfach das ganze Verzeichnis sichern.

Die Installer sind unsigniert: Windows SmartScreen meldet einen unbekannten
Herausgeber – „Weitere Informationen" → „Trotzdem ausführen"; unter macOS die
App im Finder per Rechtsklick → „Öffnen" starten.

Updates laufen über die GitHub-Releases: Die App prüft beim Start und über
„Hilfe → Nach Updates suchen …". Web- und Docker-Betrieb bleiben unverändert.

## Daten & Backup

Die Datenbank liegt unter `data/korallabor.db` und ist bewusst nicht im Repository.
Backup: einfach diese Datei sichern (im Container: aus dem Volume `korallabor-data`).

## Release

`npm run release` baut ein schlankes Archiv unter `release/` – nur Laufzeit-Dateien
(dist, Server ohne Tests, README, Lizenz), keine Testdateien oder Design-Exports.
`npm run release -- --docker` baut zusätzlich das Docker-Image lokal.
`npm run release -- --publish` setzt den Git-Tag und lädt das Archiv als
GitHub-Release hoch. Der Tag-Push startet außerdem den Container-Workflow
(`.github/workflows/publish.yml`), der das Image nach GHCR lädt – ohne eigenen
Registry-Token, weil GitHub Actions seinen `GITHUB_TOKEN` mitbringt.

Ohne lokale Schritte geht es über GitHub Actions: Actions → Release →
Run workflow. Der Workflow (`.github/workflows/release.yml`) erhöht die Version
(patch/minor/major), merged den Bump per PR – `main` ist geschützt –, setzt den
Tag und erstellt das Release mit Archiv und automatisch generierten Notes.

Ein Release installieren: Archiv entpacken, dann `npm ci --omit=dev` und `npm start`
– oder das passende Image aus der Container Registry ziehen (siehe oben).

## PWA & Benachrichtigungen

Korallabor ist als PWA installierbar (Android: Chrome-Menü → „App installieren",
iOS: Teilen → „Zum Home-Bildschirm"). Voraussetzung ist HTTPS – im Betrieb z. B.
über den Reverse Proxy.

Push-Benachrichtigungen: In den Einstellungen aktivieren (sendet sofort einen
Test). Der Server prüft alle 15 Minuten fällige Mess-Erinnerungen und Aufgaben –
Aufgaben werden zur eingestellten Uhrzeit erinnert (Standard 12:00, in den
Einstellungen änderbar). VAPID-Schlüssel erzeugt der Server beim
ersten Start in `data/vapid.json`; überschreibbar mit `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY` und `VAPID_SUBJECT`.
