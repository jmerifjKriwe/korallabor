import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { resolveDataDir, resolveDistDir } from './paths.js'

test('KORALLABOR_DATA_DIR überschreibt den Datenpfad', () => {
  assert.equal(resolveDataDir({ KORALLABOR_DATA_DIR: 'daten' }, '/app'), path.resolve('/app', 'daten'))
})

test('ohne Angabe bleibt data/ im Arbeitsverzeichnis', () => {
  assert.equal(resolveDataDir({}, '/app'), path.join('/app', 'data'))
})

test('KORALLABOR_DATA_DIR akzeptiert absolute Pfade', () => {
  // Die Electron-Hülle übergibt absolute userData-Pfade.
  const base = path.resolve('/app')
  const absolute = path.join(base, 'nutzerdaten')
  assert.equal(resolveDataDir({ KORALLABOR_DATA_DIR: absolute }, base), absolute)
})

test('KORALLABOR_DIST überschreibt den Frontend-Pfad', () => {
  assert.equal(resolveDistDir({ KORALLABOR_DIST: 'web' }, '/app'), path.resolve('/app', 'web'))
})

test('KORALLABOR_DIST akzeptiert absolute Pfade', () => {
  const base = path.resolve('/app')
  const absolute = path.join(base, 'frontend')
  assert.equal(resolveDistDir({ KORALLABOR_DIST: absolute }, base), absolute)
})

test('ohne Angabe bleibt dist/ im Arbeitsverzeichnis', () => {
  assert.equal(resolveDistDir({}, '/app'), path.join('/app', 'dist'))
})
