import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { resolveDataDir, resolveDistDir } from './paths.js'

test('KORALLABOR_DATA_DIR überschreibt den Datenpfad', () => {
  assert.equal(resolveDataDir({ KORALLABOR_DATA_DIR: 'daten' }, '/app'), path.resolve('/app', 'daten'))
})

test('ohne Angabe bleibt data/ im Arbeitsverzeichnis', () => {
  assert.equal(resolveDataDir({}, '/app'), path.join('/app', 'data'))
})

test('KORALLABOR_DIST überschreibt den Frontend-Pfad', () => {
  assert.equal(resolveDistDir({ KORALLABOR_DIST: 'web' }, '/app'), path.resolve('/app', 'web'))
})

test('ohne Angabe bleibt dist/ im Arbeitsverzeichnis', () => {
  assert.equal(resolveDistDir({}, '/app'), path.join('/app', 'dist'))
})
