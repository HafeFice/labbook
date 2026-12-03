// Veröffentlicht den gebauten Installer als GitHub Release (seit 02.12.2026): Installer und Ankündigung
// aktualisierung.json (Version, Datei, Größe, SHA-512), aus der die installierten Apps ihre Updates holen
// (src/main/aktualisierung.ts, GITHUB_REPO). Notizen aus dem Abschnitt der Version in CHANGELOG.md.
// Braucht die GitHub-CLI (gh), angemeldet mit Schreibrecht auf das Repository. Erst "npm run installer".
// Aufruf: npm run github-release            (nur prüfen und anzeigen, was hochginge)
//         npm run github-release -- --los   (wirklich veröffentlichen)
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const { version } = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'))
const ziel = /GITHUB_REPO = '([^']+)'/.exec(readFileSync(join(repo, 'src', 'main', 'aktualisierungDaten.ts'), 'utf8'))?.[1]
if (!ziel) throw new Error('GITHUB_REPO nicht gefunden (src/main/aktualisierungDaten.ts).')
const datei = `Laborbuch-Setup-${version}.exe`
const installer = join(repo, 'dist', datei)
if (!existsSync(installer)) {
  console.error(`${datei} fehlt in dist. Erst "npm run installer".`)
  process.exit(1)
}
const ankuendigung = { version, datei, groesse: statSync(installer).size, sha512: createHash('sha512').update(readFileSync(installer)).digest('hex') }
const json = join(repo, 'dist', 'aktualisierung.json')
writeFileSync(json, JSON.stringify(ankuendigung, null, 2) + '\n')

// Notizen: der Abschnitt "## <version>" bis zum nächsten "## "
const log = existsSync(join(repo, 'CHANGELOG.md')) ? readFileSync(join(repo, 'CHANGELOG.md'), 'utf8') : ''
const m = new RegExp(`^## \\[?${version.replace(/\./g, '\\.')}\\]?[^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm').exec(log)
const notizen = (m?.[1] ?? '').trim() || `Labbook ${version}`
const notizDatei = join(repo, 'dist', `notizen-${version}.md`)
writeFileSync(notizDatei, notizen + '\n')

console.log(`Release v${version} nach ${ziel}: ${datei} (${Math.round(ankuendigung.groesse / 1e6)} MB) und aktualisierung.json`)
console.log(`Notizen:\n${notizen}\n`)
if (!process.argv.includes('--los')) {
  console.log('Nur geprüft. Zum Veröffentlichen: npm run github-release -- --los')
  process.exit(0)
}
execFileSync('gh', ['release', 'create', `v${version}`, installer, json, '--repo', ziel, '--title', `Labbook ${version}`, '--notes-file', notizDatei, '--latest'], { stdio: 'inherit' })
console.log(`veröffentlicht: https://github.com/${ziel}/releases/tag/v${version}`)
