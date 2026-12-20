# Design-System Korallabor

Verbindliche Vorgaben für die Oberfläche. Quelle der Wahrheit ist das
implementierte CSS in `src/index.css`; dieses Dokument beschreibt es und legt
Regeln für neue Seiten und Komponenten fest. Der Stitch-Export unter
`design/stitch/` (HTML-Entwürfe und `design-system.json`) ist historische
Inspiration und keine Vorgabe – er weicht in Details vom echten System ab
(z. B. `outline #3e484f` statt `--border #2b363f`).

## Haltung

- Dunkles, ruhiges Interface als Standard: tiefes Blau-Grün als Grund, Karten
  als Flächen, Farbe nur für Status und Aktionen. Drei Themes sind umschaltbar
  (siehe Themes) – hell nur als bewusste Alternative, nie als Standard.
- Eine Akzentfarbe (Himmelblau) für primäre Aktionen und aktive Navigation;
  Grün/Gelb/Rot ausschließlich für Zustände (ok / gering / hoch).
- Dichte statt Großzügigkeit: kompakte Karten, kleine Schrift, alles Wichtige
  ohne Scrollen sichtbar.
- Deutsch als UI-Sprache (`<html lang="de">`).

## Farb-Tokens

Alle Farben sind CSS-Variablen aus `:root` in `src/index.css`. Neue Farben
werden dort als Token ergänzt – nie als Hex-Wert in Komponenten.

| Token              | Wert      | Verwendung                     |
| ------------------ | --------- | ------------------------------ |
| `--bg`             | `#09151c` | Seitenhintergrund              |
| `--bg-deep`        | `#050f17` | Karten-Gradient unten, Modal   |
| `--surface`        | `#162129` | Karten oben                    |
| `--surface-2`      | `#202b34` | Eingaben, Segmente             |
| `--surface-3`      | `#27323a` | Buttons, Badges, Progress-Spur |
| `--border`         | `#2b363f` | Rahmen, Trennlinien            |
| `--text`           | `#d8e4ef` | Fließtext                      |
| `--muted-2`        | `#bdc8d1` | Sekundärtext, Labels           |
| `--muted`          | `#87929a` | Meta-Text, Hinweise            |
| `--primary`        | `#8ed5ff` | Links, aktive Elemente         |
| `--primary-strong` | `#38bdf8` | Fokus, Primär-Verlauf          |
| `--primary-ink`    | `#001e2c` | Text auf Primärflächen         |
| `--success`        | `#45dfa4` | Status ok, Fortschritt         |
| `--warn`           | `#f5c76a` | Status gering                  |
| `--danger`         | `#ff9391` | Status hoch, Löschen           |

`--success-soft`, `--warn-soft` und `--danger-soft` sind dieselben Farben mit
14 % Deckkraft und dienen als Badge-/Callout-Hintergründe.

Dazu kommen abgeleitete Tokens für Bausteine, die nicht direkt aus der Palette
lesen: `--accent-soft[-border]` (aktive Navigation, Chips, Segmente),
`--header-bg`, `--overlay`, `--row-line`, `--focus-ring`, `--shadow-modal`,
`--body-bg`, `--card-bg`, `--btn-primary-bg`, `--progress-bg`,
`--danger-text`, `--warn-text`, `--success-text` sowie `--radius-md`,
`--radius-sm`, `--radius-pill`, `--font-display` und `--font-num`.

## Themes

Drei Themes, umschaltbar über die Auswahl im Header, gespeichert in
`localStorage` (`korallabor.theme`) und angewendet über `data-theme` am
`<html>`-Element (Logik in `src/lib/theme.ts`):

| id      | Name         | Charakter                                                     |
| ------- | ------------ | ------------------------------------------------------------- |
| `ozean` | Ozean        | Standard: dunkles Blau-Grün, Himmelblau, Inter                |
| `sonar` | Sonar        | Dunkles Messgerät: Mono-Zahlen, Haarlinien, Phosphor-Grün     |
| `riff`  | Riff bei Tag | Helles Feldprotokoll: warmes Papier, Serif-Titel, Korallenrot |

Jedes Theme setzt ausschließlich die Tokens aus `:root` neu (Block
`[data-theme="…"]` in `src/index.css`) – Farben, Radien, Schriften.
Komponenten dürfen deshalb keine Farben, Radien oder Schriftfamilien
hartkodieren; Bibliotheken, die echte Farbwerte brauchen (Recharts), lesen sie
zur Laufzeit über `cssVar()` aus `src/lib/theme.ts`. Ein neues Theme ist ein
neuer Token-Block, kein Komponenten-Umbau; die wenigen Ausnahmen, die sich
nicht über Tokens ausdrücken lassen, stehen gesammelt am Ende von
`src/index.css`.

## Status-Semantik

| Zustand             | Klasse | Farbe       |
| ------------------- | ------ | ----------- |
| im Korridor         | `ok`   | `--success` |
| zu niedrig          | `low`  | `--warn`    |
| zu hoch             | `high` | `--danger`  |
| unbekannt / neutral | –      | `--muted`   |

Statuspunkte (`.dot`) tragen einen dezenten Glow in ihrer Farbe; Badges und
Callouts nutzen die jeweilige `*-soft`-Fläche.

## Typografie

- Schrift: Inter mit System-Fallbacks (`--font`), 15 px Basisgröße, Zeilenhöhe 1.5.
- Skala (px): 26 Wert in Kachel · 24 Seiten-Titel (`h1`) · 22 Kartenbetrag · 18 Marke ·
  15 Karten-Titel (`h2`) · 14 Buttons, `h3`, Nav · 13 Meta, Tabellen, Hinweise ·
  12 Untertitel, Labels, Badges · 11 kleinste Hinweise.
- Kleinste zulässige Größe: 11 px. Darunter nur mit ausdrücklichem Grund.
- Zahlen in Tabellen und Werten: `font-variant-numeric: tabular-nums`
  (`.mono` bzw. automatisch in `.tbl`).

## Abstände, Radien, Layout

- Karten-Padding 18–20 px, Grid-Abstand 16 px, Seitenrand 28 px (mobil 16 px).
- `--radius` (14 px) für Karten und Modal, `--radius-md` (10 px) für Buttons,
  Eingaben, Nav-Pillen, Segmente, `--radius-sm` (8 px) für kleine Buttons,
  `--radius-pill` (999 px) für Badges, Chips, Progress – je Theme überschrieben
  (Sonar: 4/2/2/2 px, Riff bei Tag: 0).
- Inhaltsbreite: `.page { max-width: 1180px }`, zentriert.
- Header: sticky oben, Marke links, Navigation rechts (`margin-left: auto`).
- Grids sind fluide (`auto-fill`/`auto-fit` + `minmax`) und brechen, bevor
  Media Queries nötig werden:
  - `.grid-params`: `minmax(210px, 1fr)` – Messwert-Kacheln
  - `.grid-2`: `minmax(340px, 1fr)` – Karten-Spalten
  - `.grid-dash`: `1.6fr 1fr`, unter 980 px einspaltig
  - `.form-grid`: `minmax(200px, 1fr)`

## Komponenten

| Komponente | Klassen                                           | Regeln                                                                          |
| ---------- | ------------------------------------------------- | ------------------------------------------------------------------------------- |
| Karte      | `.card`                                           | Gradient `--surface` → `--bg-deep`, 1 px Rahmen, 18 px Padding                  |
| Button     | `.btn`, `.primary`, `.ghost`, `.danger`, `.small` | Primär = Verlauf Blau mit dunklem Text; Rest Fläche `--surface-3`               |
| Badge      | `.badge` + Status                                 | Pille, 12 px, Status-Farben                                                     |
| Callout    | `.callout` + Status                               | 12 px Radius, Statusfläche mit 35 % Rahmen                                      |
| Segment    | `.seg`, `.segmented`                              | Umschalter mit `aria-pressed` bzw. `.on`                                        |
| Chips      | `.chips`, `.chip`                                 | Auswahl-Pillen, aktiv blau                                                      |
| Tabelle    | `.tbl` in `.table-scroll`                         | 13 px, rechtsbündige Zahlen (`.num`), auf schmalen Screens horizontal scrollbar |
| Modal      | `.modal-overlay`, `.modal`                        | max. 780 px, unter 640 px Vollbild mit `100dvh`                                 |
| Progress   | `.progress > span`                                | 6 px hoch, Verlauf Grün → Blau                                                  |
| KV-Zeile   | `.kv`                                             | Label/Wert, umbricht bei 640 px                                                 |
| Empty      | `.empty`                                          | Muted-Text statt leerer Fläche                                                  |

## Responsive-Regeln

- **Kein horizontaler Überlauf des Layout-Viewports.** Grid-Kinder bekommen
  `min-width: 0` (`.grid > *, .grid-dash > *, .stack`).
- Feste Mindestbreiten in Grids immer gegen den Viewport absichern:
  `minmax(min(340px, 100%), 1fr)` statt `minmax(340px, 1fr)`.
- Tabellen immer in `.table-scroll`; die Tabelle darf breiter als der Bildschirm
  sein (`min-width: 560px`), gescrollt wird im Wrapper.
- Charts: Recharts `ResponsiveContainer` mit fester Höhe am Wrapper, nie feste
  Breiten.
- Vollbild-Elemente nutzen `100dvh` (nicht `100vh`).
- Breakpoints: **980 px** (Dashboard wird einspaltig), **640 px** (Seitenrand 16 px,
  Header kompakter, Modal Vollbild, `.seg` und `.kv` umbrechen).
- Zielgrößen: mindestens 360 px Breite müssen funktionieren (verbreitete
  Handys), 320 px sind wünschenswert.

## Accessibility

- Sichtbarer Fokus: `outline: 2px solid var(--primary-strong)` mit Offset.
- Umschalter mit `aria-pressed`, Icons-only-Buttons mit `aria-label`, Modal mit
  `role="dialog"` und `aria-modal="true"`.
- Touch-Ziele: mindestens 44 × 44 px anstreben.
- Kontrast: hell auf dunkel; `--muted` nur für sekundäre Information verwenden,
  nie für primäre Aktionen.

## Do / Don't

- **Do:** Tokens und bestehende Klassen nutzen, bestehende Seiten kopieren und
  anpassen, deutsche Beschriftungen, Zahlen tabellarisch ausrichten.
- **Don't:** Hex-Werte in Komponenten, neue Breakpoints ohne Not, Tabellen ohne
  Scroll-Wrapper, feste Pixelbreiten ohne `min(…)`-Schutz, Themes durch
  hartkodierte Farben in Komponenten, Schriftgrößen unter 11 px.

## Bekannte Schwächen (Stand: Audit Dezember 2026)

Diese Punkte verletzen die Vorgaben oben und sind noch offen:

- **Header mobil:** bleibt sticky und wird auf 360 px etwa vier Zeilen hoch –
  Soll: einklappbare Navigation oder eine kompakte Zeile.
- **`.grid-2`:** `minmax(340px, 1fr)` läuft unter ca. 372 px Viewport über –
  Soll: `minmax(min(340px, 100%), 1fr)`.
- **Touch-Ziele:** Nav-Links (ca. 34 px), `.btn.small` (ca. 26 px) und
  `.segmented.small` (ca. 20 px) liegen unter 44 px.
- **Labor-Vorschau** (`MeasurementForm.tsx`): Tabelle ohne `.table-scroll`.
