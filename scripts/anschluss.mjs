// Baut den Laborbuch-Anschluss für die Claude-App: src/anschluss/server.ts als eine Datei für Node, dazu manifest.json
// (MCP Bundle, Fassung 0.3), das Symbol und die Anleitung für Claude, gepackt als resources/anschluss/Laborbuch.mcpb. In der Claude-App unter
// Einstellungen > Erweiterungen hineinziehen (oder doppelklicken); die App bringt Node selbst mit. Der Installer
// liefert die Datei mit, damit die Einrichtung sie anbieten kann.
//   npm run anschluss
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'rolldown'

const wurzel = join(dirname(fileURLToPath(import.meta.url)), '..')
const paket = JSON.parse(readFileSync(join(wurzel, 'package.json'), 'utf8'))
const arbeit = join(wurzel, 'out', 'anschluss')
rmSync(arbeit, { recursive: true, force: true })

// Seit 0.73.0 zwei Dateien: server/kern.js ist der Server (eine Datei, auch mit Indigo, das schema_zeichnen erst bei
// Bedarf lädt), server/index.js eine kleine Startdatei, die den Kern aus der installierten App nimmt, wenn er dort
// neuer ist (src/anschluss/laden.ts). So aktualisiert sich ein einmal installierter Anschluss mit jedem Update.
await build({
  input: join(wurzel, 'src', 'anschluss', 'server.ts'),
  platform: 'node',
  output: { file: join(arbeit, 'server', 'kern.js'), format: 'cjs', codeSplitting: false },
  logLevel: 'warn'
})
await build({
  input: join(wurzel, 'src', 'anschluss', 'laden.ts'),
  platform: 'node',
  output: { file: join(arbeit, 'server', 'index.js'), format: 'cjs', codeSplitting: false },
  logLevel: 'warn'
})
const code = readFileSync(join(arbeit, 'server', 'kern.js'), 'utf8')
for (const datei of ['kern.js', 'index.js'])
  if (/require\(["']electron["']\)/.test(readFileSync(join(arbeit, 'server', datei), 'utf8'))) throw new Error('Der Anschluss zieht Electron mit hinein; er muss ohne die App laufen.')

// Werkzeuge für die Anzeige in der Claude-App, aus derselben Liste wie im Chat (nur Name und erster Satz)
const { laborbuchWerkzeuge } = await import('../src/main/werkzeuge.ts').catch(() => ({ laborbuchWerkzeuge: null }))
const werkzeuge = laborbuchWerkzeuge
  ? laborbuchWerkzeuge(wurzel, {}, () => undefined).map((w) => ({ name: w.name, description: w.beschreibung.split(/(?<=\.)\s/)[0] }))
  : []

const manifest = {
  manifest_version: '0.3',
  name: 'laborbuch',
  display_name: 'Laborbuch',
  version: paket.version,
  description: 'Laborbuch und gemeinsames Gedächtnis: Einträge lesen und bearbeiten, im Gedächtnis suchen und eintragen.',
  long_description:
    'Dieselben Werkzeuge wie im Chat der Laborbuch-App. Claude findet frühere Ansätze und Notizen, trägt markiert ins Laborbuch ein und hält das gemeinsame Gedächtnis im Laborbuch-Ordner auf dem Stand, auch in Cowork. Läuft auf diesem Rechner; es geht nichts nach außen.',
  author: { name: 'Sebastian Trunschke' },
  icon: 'icon.png',
  server: {
    type: 'node',
    entry_point: 'server/index.js',
    mcp_config: { command: 'node', args: ['${__dirname}/server/index.js'], env: { LABORBUCH_VAULT: '${user_config.vault}' } }
  },
  user_config: {
    vault: {
      type: 'directory',
      title: 'Laborbuch-Ordner',
      description: 'Der Ordner mit Laborbuch, INDEX.md und den Projektordnern, z. B. Nextcloud\\Claude oder OneDrive\\Claude.',
      required: true,
      default: '${HOME}/Nextcloud/Claude'
    }
  },
  tools: werkzeuge,
  compatibility: { platforms: ['win32'], runtimes: { node: '>=18.0.0' } }
}
writeFileSync(join(arbeit, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')

// gepackt wie jede ZIP-Datei der App (src/main/zip.ts)
const { zipSchreiben: zip } = await import('../src/main/zip.ts')

const ziel = join(wurzel, 'resources', 'anschluss', 'Laborbuch.mcpb')
mkdirSync(dirname(ziel), { recursive: true })
writeFileSync(
  ziel,
  zip([
    { name: 'manifest.json', daten: readFileSync(join(arbeit, 'manifest.json')) },
    { name: 'server/index.js', daten: readFileSync(join(arbeit, 'server', 'index.js')) },
    { name: 'server/kern.js', daten: readFileSync(join(arbeit, 'server', 'kern.js')) },
    { name: 'icon.png', daten: readFileSync(join(wurzel, 'build', 'icon.png')) },
    // die Anleitung der App für Claude; der Anschluss liest sie neben server/index.js (src/main/appWissen.ts)
    { name: 'Anleitung_fuer_Claude.md', daten: readFileSync(join(wurzel, 'resources', 'anleitung', 'Anleitung_fuer_Claude.md')) },
    // Auswerteskript für nmr_auswerten und lcms_auswerten (src/main/auswertung.ts sucht es neben server/)
    { name: 'auswertung.py', daten: readFileSync(join(wurzel, 'resources', 'auswertung', 'auswertung.py')) }
  ])
)
// dieselben Dateien ausgepackt für die installierte App (resources\anschluss\aktuell): dort holt sich ein schon
// installierter Anschluss den neueren Kern
const aktuell = join(wurzel, 'resources', 'anschluss', 'aktuell')
rmSync(aktuell, { recursive: true, force: true })
mkdirSync(join(aktuell, 'server'), { recursive: true })
copyFileSync(join(arbeit, 'manifest.json'), join(aktuell, 'manifest.json'))
copyFileSync(join(arbeit, 'server', 'kern.js'), join(aktuell, 'server', 'kern.js'))
copyFileSync(join(wurzel, 'resources', 'anleitung', 'Anleitung_fuer_Claude.md'), join(aktuell, 'Anleitung_fuer_Claude.md'))
copyFileSync(join(wurzel, 'resources', 'auswertung', 'auswertung.py'), join(aktuell, 'auswertung.py'))
console.log(`Laborbuch.mcpb ${paket.version}: ${werkzeuge.length} Werkzeuge, ${Math.round(code.length / 1024)} KB Code`)
