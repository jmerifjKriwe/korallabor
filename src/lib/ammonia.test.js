import assert from 'node:assert/strict'
import test from 'node:test'
import { ionicStrength, nh3Fraction, parseDecimal, pKa, splitTotalAmmonia } from './ammonia.ts'

const close = (actual, expected, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < eps, `${actual} ≠ ${expected} (±${eps})`)

test('parseDecimal akzeptiert Komma und lehnt leere Eingaben ab', () => {
  assert.equal(parseDecimal('0,25'), 0.25)
  assert.equal(parseDecimal('8.2'), 8.2)
  assert.ok(Number.isNaN(parseDecimal('')))
  assert.ok(Number.isNaN(parseDecimal('   ')))
})

test('pKa folgt Emerson plus Ionenstärke-Korrektur', () => {
  close(pKa(25, 0), 9.2464, 1e-3)
  close(pKa(25, 35), 9.3529, 1e-3)
})

test('Ionenstärke kommt aus dem Salzgehalt und wird auf 0–45 psu begrenzt', () => {
  close(ionicStrength(35), 0.7229, 1e-3)
  assert.equal(ionicStrength(-5), 0)
  assert.equal(ionicStrength(100), ionicStrength(45))
})

test('NH3-Anteil steigt mit pH und sinkt mit Salzgehalt', () => {
  close(nh3Fraction(8.2, 25, 0), 0.0825, 1e-3)
  close(nh3Fraction(8.2, 25, 35), 0.0657, 1e-3)
  assert.ok(nh3Fraction(8.4, 25, 35) > nh3Fraction(8.2, 25, 35))
  assert.ok(nh3Fraction(8.2, 25, 35) < nh3Fraction(8.2, 25, 0))
})

test('Aufteilung erhält den Stickstoff und liefert mg/l je Spezies', () => {
  const r = splitTotalAmmonia(0.25, 'NH3', 8.2, 25, 35)
  close(r.fraction, 0.0657, 1e-3)
  close(r.nh3, 0.0164, 1e-4)
  close(r.nh4, 0.2474, 1e-4)
  close(r.nh3N + r.nh4N, 0.2056, 1e-4)
})

test('Skalenbasis ändert die Masse, nicht den NH3-Anteil', () => {
  const asN = splitTotalAmmonia(0.25, 'NH3-N', 8.2, 25, 35)
  const asNH3 = splitTotalAmmonia(0.25, 'NH3', 8.2, 25, 35)
  assert.equal(asN.fraction, asNH3.fraction)
  close(asN.nh3N + asN.nh4N, 0.25, 1e-9)
  close(asNH3.nh3 * 1.215878, asN.nh3, 1e-3)
})
