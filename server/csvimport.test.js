import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseAquaCalculatorCsv } from './csvimport.js'

const fixture =
  '\uFEFFWasserwerte;;;;;;;;\nDatum;19.12.2026;;;;;;;\nAquarien-Bezeichnung;[Armatus 375XD / 325l];;;;;;;;\n;;;;;;;;\nDatum;Sal.;Temp.;pH;NO3;PO4;Ca;Alk;Mg;Notiz\n;[psu];[°C];[-];[mg/l];[mg/l];[mg/l];[°dKH];[mg/l];\n19.12.2026   09:43:19;37,10;24,2;-;-;0,030;-;8,3;-;null\n12.09.2026   10:09:26;35,50;25,5;-;3,00;0,141;430;7,4;-;"Ermittelter Verbrauch:\nCalcium: 3,75 mg/l"\n01.01.2026;-,;24,0;;0,050;0,110;400;7,3;1200;\nkaputte Zeile;1;2\n'

test('erkennt Kopfzeile, Aquarium und deutsche Zahlen', () => {
  const r = parseAquaCalculatorCsv(fixture)
  assert.equal(r.aquariumLabel, 'Armatus 375XD / 325l')
  assert.equal(r.records.length, 3)
  assert.deepEqual(r.records[0].values, { sal: 37.1, temp: 24.2, po4: 0.03, kh: 8.3 })
  assert.equal(r.records[0].measured_at, '2026-12-19T09:43:19.000Z')
})

test('mehrzeilige Notizen in Anführungszeichen stören nicht', () => {
  const r = parseAquaCalculatorCsv(fixture)
  assert.deepEqual(r.records[1].values, { sal: 35.5, temp: 25.5, no3: 3, po4: 0.141, ca: 430, kh: 7.4 })
})

test('- ist leer, 0,050 ist ein echter Wert', () => {
  const r = parseAquaCalculatorCsv(fixture)
  assert.equal(r.records[2].values.sal, undefined)
  assert.equal(r.records[2].values.no3, 0.05)
  assert.equal(r.records[2].values.po4, 0.11)
  assert.equal(r.records[2].values.mg, 1200)
  assert.equal(r.records[2].values.temp, 24)
})

test('Zeilen ohne Datum landen in skippedRows', () => {
  const r = parseAquaCalculatorCsv(fixture)
  assert.ok(r.skippedRows.includes('kaputte Zeile'))
})

test('ohne Kopfzeile kommt ein Fehler', () => {
  const r = parseAquaCalculatorCsv('irgendwas;anderes')
  assert.match(r.error, /Kopfzeile/)
})

test('zu große Eingabe wird abgewiesen statt unbegrenzt geparst', () => {
  const r = parseAquaCalculatorCsv(`Datum;Sal.\n${'x'.repeat(3 * 1024 * 1024)}`)
  assert.match(r.error, /zu groß/)
})
