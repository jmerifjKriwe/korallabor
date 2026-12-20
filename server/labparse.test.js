import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseLabText, parseShareHtml } from './labparse.js'

test('parseLabText: erkennt Alias-Namen und rechnet mg/l in µg/l um', () => {
  const text = ['KH 7,4 °dKH', 'Calcium 432 mg/l', 'Ba 14 µg/l', 'Zn 0,004 mg/l', 'Unbekannt 5'].join('\n')
  const { entries, unknown } = parseLabText(text, { zn: { unit: 'µg/l' } })
  const byKey = Object.fromEntries(entries.map((e) => [e.parameter_key, e.value]))
  assert.equal(byKey.kh, 7.4)
  assert.equal(byKey.ca, 432)
  assert.equal(byKey.ba, 14)
  assert.equal(byKey.zn, 4, '0,004 mg/l sind 4 µg/l')
  assert.ok(unknown.includes('Unbekannt 5'))
})

test('parseLabText: NBSP aus kopierten Berichten zählt als Leerraum', () => {
  const text = ['Ba 12\u00a0mg/l', 'Ca\u00a0432 mg/l'].join('\n')
  const { entries, unknown } = parseLabText(text, { ba: { unit: 'µg/l' }, ca: { unit: 'mg/l' } })
  const byKey = Object.fromEntries(entries.map((e) => [e.parameter_key, e.value]))
  assert.equal(byKey.ba, 12000, 'NBSP zwischen Zahl und Einheit darf die mg/l→µg/l-Umrechnung nicht verlieren')
  assert.equal(byKey.ca, 432, 'NBSP zwischen Name und Wert')
  assert.equal(unknown.length, 0)
})

test('parseLabText: überlange Zeilen werden begrenzt verarbeitet', () => {
  const { entries, unknown } = parseLabText('A' + ' '.repeat(10000) + 'x')
  assert.equal(entries.length, 0)
  assert.equal(unknown[0].length, 120, 'Zeilen werden auf 120 Zeichen gekappt')
})

test('parseShareHtml: Osmose-Tabelle liefert Medium, Meta und Nicht-nachweisbar', () => {
  const html = `
    <html><head><title>Fauna Marin Lab  - Osmosewasser-Analyse 261160</title></head><body>
    Entnahmedatum: 22.11.2025 Volumen in Litern: 320
    <table>
      <tr><td width="20%"><strong>Ca</strong></td><td width="33%"> Calcium</td><td> Nicht nachweisbar </td></tr>
      <tr><td width="20%"><strong>Si</strong></td><td width="33%"> Silizium</td><td> 0,012 mg/l </td></tr>
    </table></body></html>`
  const { entries, unknown, meta } = parseShareHtml(html, { ca: { unit: 'mg/l' } })
  assert.equal(meta.kind, 'osmosis')
  assert.equal(meta.volumeLiters, 320)
  assert.match(meta.measuredAt, /^2025-11-22T12:00:00/)
  const ca = entries.find((e) => e.parameter_key === 'ca')
  assert.equal(ca.value, 0)
  assert.equal(ca.belowLimit, true)
  assert.ok(unknown.some((u) => u.startsWith('Si')))
})

test('parseShareHtml: Becken-Analyse liest Gauge-Werte und ergänzt Nullwerte aus den Übersichts-Charts', () => {
  const html = `
    <html><head><title>Fauna Marin Lab  - Meerwasser-Analyse 123</title></head><body>
    Entnahmedatum: 06.06.2026
    <a class="anchor" name="Calcium"></a>
      <script>gauge.set(424);</script>
    <a class="anchor" name="Vanadium"></a>
      <script>gauge.set(1.39);</script>
    <a class="anchor" name="Sodium"></a>
      <script>gauge.set(11971);</script>
    <script>
      var labels_overviewCanvas_dynamic = ["Zn","Se"];
      var measuredValues_overviewCanvas_dynamic = [0.651,0];
    </script></body></html>`
  const { entries, meta } = parseShareHtml(html)
  assert.equal(meta.kind, 'reef_icp')
  const byKey = Object.fromEntries(entries.map((e) => [e.parameter_key, e]))
  assert.equal(byKey.ca.value, 424)
  assert.equal(byKey.v.value, 1.39)
  assert.equal(byKey.se.value, 0)
  assert.equal(byKey.se.belowLimit, true, 'Nullwerte gelten als unter Nachweisgrenze')
  assert.equal(byKey.na.value, 11971, 'Natrium ist jetzt zugeordnet')
})

test('parseShareHtml: Relationswerte kommen aus dem Anzeigetext statt aus dem gekappten Gauge', () => {
  const html = `
    <html><head><title>Fauna Marin Lab - Meerwasser-Analyse 261159</title></head><body>
    <a class="anchor" name="PO4Nitrate"></a>
      <div>Nitrat/PO 4 3- : 1.200,5 1200,5% des Idealwertes</div>
      <script>gauge.set(130);</script>
    <a class="anchor" name="MagnesiumCalcium"></a>
      <div>Magnesium/Kalzium: 2,84 90% des Idealwertes</div>
      <script>gauge.set(2.8359);</script>
    <a class="anchor" name="Ionbalance"></a>
      <div>Ionenbilanz: 2,4 % Idealwert: 0 %</div>
      <script>gauge.set(13.42103);</script>
    <a class="anchor" name="NPOC"></a>
      <div>NPOC Nicht gemessen!</div>
    </body></html>`
  const { entries } = parseShareHtml(html)
  const byKey = Object.fromEntries(entries.map((e) => [e.parameter_key, e.value]))
  assert.equal(byKey.rel_no3_po4, 1200.5, 'Textwert gewinnt gegen gekappten Gauge')
  assert.equal(byKey.rel_mg_ca, 2.84)
  assert.equal(byKey.ionbalance, 2.4, 'Ionenbilanz aus dem Text, nicht aus dem Gauge')
  assert.equal(byKey.npoc, undefined, 'Nicht gemessen wird nicht importiert')
})

test('parseShareHtml: Makro-Ionen, Gesamtphosphat und Silikat werden zugeordnet', () => {
  const html = `
    <a class="anchor" name="Sodium"></a><script>gauge.set(11569);</script>
    <a class="anchor" name="Chloride"></a><script>gauge.set(19496.39);</script>
    <a class="anchor" name="Sulfate"></a><script>gauge.set(2711.38);</script>
    <a class="anchor" name="Totalphosphate"></a><script>gauge.set(0.11559);</script>
    <a class="anchor" name="Silicate"></a><script>gauge.set(1.133);</script>
    <a class="anchor" name="Carbondioxide"></a><script>gauge.set(0.87);</script>`
  const { entries } = parseShareHtml(html)
  const byKey = Object.fromEntries(entries.map((e) => [e.parameter_key, e.value]))
  assert.equal(byKey.na, 11569)
  assert.equal(byKey.cl, 19496.39)
  assert.equal(byKey.so4, 2711.38)
  assert.equal(byKey.po4g, 0.11559)
  assert.equal(byKey.si, 1.133)
  assert.equal(byKey.co2, 0.87)
})
