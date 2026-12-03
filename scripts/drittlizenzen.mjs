// Lizenzen der mitgelieferten Fremdpakete in eine Datei (resources/lizenzen/THIRD_PARTY_LICENSES.txt), die mit dem
// Installer ausgeliefert wird: MIT, ISC, BSD und Apache-2.0 verlangen, dass ihr Lizenztext (bei Apache auch NOTICE)
// mitkommt. Erfasst werden die Laufzeit-Pakete (dependencies) und die Pakete, die in die Oberfläche gebündelt werden
// (Ketcher mit Indigo, React, ProseMirror, Lexical, xterm, markdown-it, pptxgenjs, DOMPurify, transformers.js), jeweils
// mit allen ihren Abhängigkeiten. Electron und Chromium bringen ihre eigenen Lizenzdateien mit (LICENSE.electron.txt,
// LICENSES.chromium.html). Aufruf: node scripts/drittlizenzen.mjs (läuft auch vor jedem Installer).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'))
const GEBUENDELT = [
  '@huggingface/transformers', '@xterm/addon-fit', '@xterm/xterm', 'dompurify', 'events', 'ketcher-core', 'ketcher-react',
  'ketcher-standalone', 'lexical', 'markdown-it', 'pptxgenjs', 'react', 'react-dom',
  ...Object.keys(pkg.devDependencies).filter((n) => n.startsWith('prosemirror-'))
]
const start = [...Object.keys(pkg.dependencies ?? {}), ...GEBUENDELT]

// Paketordner suchen wie Node (vom Ordner des Abhängigen nach oben)
function finde(name, von) {
  let d = von
  for (;;) {
    const p = join(d, 'node_modules', name)
    if (existsSync(join(p, 'package.json'))) return p
    const hoch = dirname(d)
    if (hoch === d) return null
    d = hoch
  }
}
const gesehen = new Map() // Ordner -> package.json
const stapel = start.map((n) => [n, repo])
while (stapel.length) {
  const [name, von] = stapel.pop()
  const ordner = finde(name, von)
  if (!ordner || gesehen.has(ordner)) continue
  const p = JSON.parse(readFileSync(join(ordner, 'package.json'), 'utf8'))
  gesehen.set(ordner, p)
  for (const d of Object.keys({ ...(p.dependencies ?? {}), ...(p.optionalDependencies ?? {}) })) stapel.push([d, ordner])
}

const lizenzDatei = (ordner) => readdirSync(ordner).filter((f) => /^(licen[cs]e|copying|notice)(\.|$|-)/i.test(f)).sort()
const lizenzName = (p) => (typeof p.license === 'string' ? p.license : p.license?.type ?? (Array.isArray(p.licenses) ? p.licenses.map((l) => l.type ?? l).join(' OR ') : 'unbekannt'))
const eintraege = [...gesehen.entries()]
  .map(([ordner, p]) => ({ ordner, name: p.name, version: p.version, lizenz: lizenzName(p), dateien: lizenzDatei(ordner) }))
  .sort((a, b) => a.name.localeCompare(b.name) || String(a.version).localeCompare(String(b.version)))
// je Name und Version nur einmal; die leeren Platzhalter der App (scripts/leer-paket für onnxruntime-node und sharp) nicht
const einmal = eintraege.filter((e, i) => e.name !== 'leer-paket' && (i === 0 || e.name !== eintraege[i - 1].name || e.version !== eintraege[i - 1].version))

let text =
  'Labbook (Laborbuch) includes the following third-party software. Each component is listed with its version, its\n' +
  'license and the license and notice files shipped with it. Electron and Chromium are covered by LICENSE.electron.txt\n' +
  'and LICENSES.chromium.html in the installation folder.\n\n'
text += `Components: ${einmal.length}\n\n`
for (const e of einmal) {
  text += `${'='.repeat(100)}\n${e.name} ${e.version}\nLicense: ${e.lizenz}\n`
  if (!e.dateien.length) text += '(no license file in the package; license as declared in its package.json)\n'
  for (const f of e.dateien) text += `\n--- ${f} ---\n${readFileSync(join(e.ordner, f), 'utf8').trim()}\n`
  text += '\n'
}
// Pakete unter Apache-2.0 ohne eigene Lizenzdatei (z. B. Ketcher): der volle Lizenztext einmal am Ende
if (einmal.some((e) => !e.dateien.length && /Apache-2\.0/.test(e.lizenz))) {
  const apache = einmal.find((e) => e.lizenz === 'Apache-2.0' && e.dateien.some((f) => /^licen[cs]e/i.test(f)) && /Apache License\s+Version 2\.0/.test(readFileSync(join(e.ordner, e.dateien.find((f) => /^licen[cs]e/i.test(f))), 'utf8')))
  if (apache) text += `${'='.repeat(100)}
Full text of the Apache License 2.0 (applies to the Apache-2.0 components above without a license file)

${readFileSync(join(apache.ordner, apache.dateien.find((f) => /^licen[cs]e/i.test(f))), 'utf8').trim()}
`
}
const ziel = join(repo, 'resources', 'lizenzen')
mkdirSync(ziel, { recursive: true })
writeFileSync(join(ziel, 'THIRD_PARTY_LICENSES.txt'), text)
const nachLizenz = {}
for (const e of einmal) nachLizenz[e.lizenz] = (nachLizenz[e.lizenz] ?? 0) + 1
console.log(`${einmal.length} Pakete, ${Math.round(text.length / 1024)} KB; Lizenzen:`, JSON.stringify(nachLizenz))
const ohne = einmal.filter((e) => !e.dateien.length).map((e) => `${e.name}@${e.version} (${e.lizenz})`)
if (ohne.length) console.log('ohne Lizenzdatei:', ohne.join(', '))
