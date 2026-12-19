// Baut ein schlankes Release-Archiv: dist/ + Server (ohne Tests) + Metadaten.
// Mit --publish wird ein Git-Tag gesetzt und ein GitHub-Release hochgeladen.
import { execSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const version = pkg.version
const name = `korallabor-${version}`
const staging = `release/${name}`
const archive = `release/${name}.tar.gz`
const publish = process.argv.includes('--publish')

rmSync('release', { recursive: true, force: true })
mkdirSync(staging + '/server', { recursive: true })

console.log('▸ Build …')
execSync('npm run build', { stdio: 'inherit' })

console.log('▸ Dateien zusammenstellen …')
cpSync('dist', staging + '/dist', { recursive: true })
for (const f of ['index.js', 'db.js', 'suggest.js', 'labparse.js', 'csvimport.js', 'todos.js', 'push.js', 'reminders.js', 'reminder-logic.js']) {
  cpSync(`server/${f}`, `${staging}/server/${f}`)
}
for (const f of ['package.json', 'package-lock.json', 'README.md', 'LICENSE']) {
  cpSync(f, `${staging}/${f}`)
}

console.log('▸ Archiv packen …')
execSync(`tar -czf ${archive} -C release ${name}`)
const size = (await import('node:fs')).statSync(archive).size
console.log(`▸ ${archive} (${Math.round(size / 1024)} KB)`)

if (publish) {
  const tag = `v${version}`
  console.log(`▸ Tag ${tag} und GitHub-Release …`)
  execSync(`git tag -a ${tag} -m "Korallabor ${version}"`)
  execSync(`git push origin ${tag}`, { stdio: 'inherit' })
  execSync(`gh release create ${tag} ${archive} --title "Korallabor ${version}" --generate-notes`, { stdio: 'inherit' })
}