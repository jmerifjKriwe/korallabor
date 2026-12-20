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
  const { entries, unknown, meta } = parseShareHtml(html)
  assert.equal(meta.kind, 'reef_icp')
  const byKey = Object.fromEntries(entries.map((e) => [e.parameter_key, e]))
  assert.equal(byKey.ca.value, 424)
  assert.equal(byKey.v.value, 1.39)
  assert.equal(byKey.se.value, 0)
  assert.equal(byKey.se.belowLimit, true, 'Nullwerte gelten als unter Nachweisgrenze')
  assert.ok(unknown.some((u) => u.startsWith('Sodium')))
})
