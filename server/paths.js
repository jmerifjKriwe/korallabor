import path from 'node:path'

// Hülle und Tests steuern die Pfade über die Umgebung. Ohne gesetzte Variablen
// bleibt alles wie beim Web-/Docker-Betrieb: data/ und dist/ im Arbeitsverzeichnis.
export function resolveDataDir(env = process.env, cwd = process.cwd()) {
  return env.KORALLABOR_DATA_DIR ? path.resolve(cwd, env.KORALLABOR_DATA_DIR) : path.join(cwd, 'data')
}

export function resolveDistDir(env = process.env, cwd = process.cwd()) {
  return env.KORALLABOR_DIST ? path.resolve(cwd, env.KORALLABOR_DIST) : path.join(cwd, 'dist')
}

export const dataDir = resolveDataDir()
