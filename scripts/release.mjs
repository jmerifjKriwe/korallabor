// Baut ein schlankes Release-Archiv: dist/ + Server (ohne Tests) + Metadaten.
// Mit --docker wird zusätzlich das Docker-Image lokal gebaut. Mit --publish
// wird ein Git-Tag gesetzt und ein GitHub-Release hochgeladen; der Tag-Push
// startet den Container-Workflow, der das Image nach GHCR lädt.
import { execSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const version = pkg.version
const name = `korallabor-${version}`
const staging = `release/${name}`
const archive = `release/${name}.tar.gz`
const publish = process.argv.includes('--publish')
const buildImage = process.argv.includes('--docker')
const image = process.env.KORALLABOR_IMAGE || 'ghcr.io/jmerifjkriwe/korallabor'
const tags = [`${image}:v${version}`, `${image}:latest`]

rmSync('release', { recursive: true, force: true })
mkdirSync(staging + '/server', { recursive: true })

console.log('▸ Build …')
execSync('npm run build', { stdio: 'inherit' })

console.log('▸ Dateien zusammenstellen …')
cpSync('dist', staging + '/dist', { recursive: true })
for (const f of [
  'index.js',
  'db.js',
  'suggest.js',
  'labparse.js',
  'csvimport.js',
  'todos.js',
  'push.js',
  'reminders.js',
  'reminder-logic.js'
]) {
  cpSync(`server/${f}`, `${staging}/server/${f}`)
}
for (const f of ['package.json', 'package-lock.json', 'README.md', 'LICENSE']) {
  cpSync(f, `${staging}/${f}`)
}

console.log('▸ Archiv packen …')
execSync(`tar -czf ${archive} -C release ${name}`)
const size = (await import('node:fs')).statSync(archive).size
console.log(`▸ ${archive} (${Math.round(size / 1024)} KB)`)

if (buildImage) {
  console.log(`▸ Docker-Image lokal bauen (${tags.join(', ')}) …`)
  execSync(`docker build ${tags.map((t) => `-t ${t}`).join(' ')} .`, { stdio: 'inherit' })
}

if (publish) {
  const gitTag = `v${version}`
  console.log(`▸ Tag ${gitTag} und GitHub-Release (der Tag-Push startet den Container-Workflow) …`)
  execSync(`git tag -a ${gitTag} -m "Korallabor ${version}"`)
  execSync(`git push origin ${gitTag}`, { stdio: 'inherit' })
  execSync(`gh release create ${gitTag} ${archive} --title "Korallabor ${version}" --generate-notes`, {
    stdio: 'inherit'
  })
}
