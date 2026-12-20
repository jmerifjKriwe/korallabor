# Korallabor

[![Release](https://img.shields.io/github/v/release/jmerifjKriwe/korallabor?style=flat-square&label=Release&color=38bdf8&logo=github&labelColor=162129)](https://github.com/jmerifjKriwe/korallabor/releases)
[![Lizenz: MIT](https://img.shields.io/github/license/jmerifjKriwe/korallabor?style=flat-square&label=Lizenz&color=45dfa4&labelColor=162129)](LICENSE)
[![ohne KI](https://img.shields.io/badge/ohne%20KI-100%25-45dfa4?style=flat-square&labelColor=162129)](#open-source-kostenlos-ohne-ki)
[![Container](https://img.shields.io/badge/ghcr.io-korallabor-2496ED?style=flat-square&logo=docker&logoColor=white&labelColor=162129)](https://github.com/jmerifjKriwe/korallabor/pkgs/container/korallabor)

Web-App für Meerwasser-Aquarien: Messwerte nach der Fauna-Marin-Gliederung
erfassen (inkl. berechneter Relationswerte), Dosierungen verwalten und
Dosierungsvorschläge auf Basis der letzten Messung.

![Übersicht](docs/screenshots/dashboard.png)

| Messungen                                    | Dosierung                                    |
| -------------------------------------------- | -------------------------------------------- |
| ![Messungen](docs/screenshots/messungen.png) | ![Dosierung](docs/screenshots/dosierung.png) |

## Open Source, kostenlos, ohne KI

- **Open Source:** Der komplette Code ist einsehbar – Korallabor steht unter der [MIT-Lizenz](LICENSE).
- **Kostenlos:** Keine Accounts, keine Abos, keine Bezahlschranke.
- **Ohne KI:** Die Dosierungsvorschläge sind einfache Rechnungen aus deinen
  Messwerten und bisherigen Dosierungen – keine Empfehlungen aus einem
  Sprachmodell.
- **Deine Daten bleiben bei dir:** Keine Anmeldung, keine Cloud – alles liegt
  lokal in einer SQLite-Datenbank auf deinem Rechner oder deinem eigenen Server.

## Was die App kann

- **Messwerte nach Fauna-Marin-Gliederung** – Parameter gruppiert erfassen, mit
  Korridor je Messwert, Verlaufscharts und berechneten Relationswerten.
- **Dosierungen** – Produkte mit ihrer Wirkung pro ml anlegen und die täglich
  dosierte Menge im Blick behalten.
- **Dosierungsvorschläge** – auf Basis der letzten Messung, des Korridors und
  des geschätzten Verbrauchs des Beckens.
- **Salz und Wasserwechsel** – verwendetes Salz, Salzgehalt und Wasserwechsel
  dokumentieren.
- **Aufgaben mit Erinnerungen** – fällige Messungen und Aufgaben per
  Push-Benachrichtigung.
- **Mehrere Becken** – jedes Becken mit eigenem Volumen, Salz und eigenen
  Korridoren.
- **Import** – bestehende Daten z. B. aus dem Aqua-Calculator übernehmen.
- **PWA** – auf Handy und Desktop installierbar.

## Loslegen

### Desktop-App

Für Windows, macOS und Linux gibt es fertige Installer auf der
[Release-Seite](https://github.com/jmerifjKriwe/korallabor/releases):
herunterladen, installieren, fertig. Wo die Daten liegen und wie Updates
laufen, steht unter [Desktop-App](#desktop-app).

### Docker

Für Server, NAS oder Raspberry Pi. Fertige Images liegen in der GitHub
Container Registry: `ghcr.io/jmerifjkriwe/korallabor:latest` – für einen festen
Stand `:v<version>`.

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

Eigener Port oder eigene Push-Schlüssel: `environment:` in
`docker-compose.yml` bzw. `-e` und `-p` bei `docker run`.

### Aus dem Quellcode

Voraussetzungen: Node.js 24 oder neuer (der Server nutzt das eingebaute
SQLite-Modul `node:sqlite`) und npm.

- `npm ci`
- Entwicklung: `npm run dev` – Demo-Becken mit Beispieldaten werden automatisch
  angelegt; das Frontend läuft unter http://localhost:5173 und spricht die API auf
  Port 3001 an
- Produktion: `npm run build && npm start` – startet ohne Demo-Daten mit einem
  leeren Aquarium „Mein Aquarium" unter http://localhost:3001; Demo-Daten
  erzwingen: `KORALLABOR_DEMO=1 npm start`

## Betrieb & Einstellungen

### Konfiguration

| Variable                                | Standard                                 | Bedeutung                                 |
| --------------------------------------- | ---------------------------------------- | ----------------------------------------- |
| `PORT`                                  | `3001`                                   | HTTP-Port des Servers                     |
| `KORALLABOR_DEMO`                       | –                                        | `1` legt auch in Produktion Demo-Daten an |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | automatisch erzeugt in `data/vapid.json` | Schlüssel für Push-Benachrichtigungen     |
| `VAPID_SUBJECT`                         | `mailto:korallabor@localhost`            | Kontaktadresse für den Push-Dienst        |

### Daten & Backup

Die Datenbank liegt unter `data/korallabor.db` (im Container im Volume
`korallabor-data`) und ist bewusst nicht im Repository. Backup: einfach diese
Datei bzw. das ganze Verzeichnis sichern.

### PWA & Benachrichtigungen

Korallabor ist als PWA installierbar (Android: Chrome-Menü → „App installieren",
iOS: Teilen → „Zum Home-Bildschirm"). Voraussetzung ist HTTPS – im Betrieb z. B.
über den Reverse Proxy.

Push-Benachrichtigungen: In den Einstellungen aktivieren (sendet sofort einen
Test). Der Server prüft alle 15 Minuten fällige Mess-Erinnerungen und Aufgaben –
Aufgaben werden zur eingestellten Uhrzeit erinnert (Standard 12:00, in den
Einstellungen änderbar). VAPID-Schlüssel erzeugt der Server beim ersten Start in
`data/vapid.json`; überschreibbar mit `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` und
`VAPID_SUBJECT`.

## Desktop-App

Dieselbe App gibt es als Desktop-Anwendung für Windows, macOS und Linux:
Electron startet den Korallabor-Server im Hintergrund und zeigt ihn in einem
eigenen Fenster.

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

## Mitmachen & Entwicklung

Entwicklung, Tests, Code-Stil und Release-Prozess stehen in
[CONTRIBUTING.md](CONTRIBUTING.md).
