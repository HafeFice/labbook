// Startdatei des Laborbuch-Anschlusses in der Claude-App (seit 0.73.0, Rückmeldung vom 11.11.2026: „Anschluss erneuern“ öffnete
// nur einen Ordner mit einer .mcpb-Datei, das verwirrt). Statt den Anschluss nach jedem Update neu zu installieren,
// lädt diese kleine Datei den Server aus der installierten Laborbuch-App, wenn er dort neuer ist als der eigene. So
// bleibt der Anschluss mit jedem Update der App aktuell, installiert wird nur einmal.
// Gesucht wird (1) dort, wo die App beim Start ihren Ort einträgt (~/.laborbuch/anschluss.json), (2) am üblichen Ort
// der Installation. Genommen wird nur ein Ordner …\resources\anschluss\aktuell mit dem Anschluss „laborbuch“.
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'

type Manifest = { name?: unknown; version?: unknown }
const lies = (ordner: string): Manifest | null => {
  try {
    return JSON.parse(readFileSync(join(ordner, 'manifest.json'), 'utf8')) as Manifest
  } catch {
    return null
  }
}
const teile = (v: string) => v.split('.').map((x) => Number.parseInt(x, 10) || 0)
const neuer = (a: string, b: string) => {
  const x = teile(a)
  const y = teile(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return false
}
const passt = (ordner: string) => /[\\/]resources[\\/]anschluss[\\/]aktuell[\\/]?$/i.test(ordner)

const eigen = join(__dirname, '..')
const kandidaten: string[] = []
try {
  const z = JSON.parse(readFileSync(join(homedir(), '.laborbuch', 'anschluss.json'), 'utf8')) as { ordner?: unknown }
  if (typeof z.ordner === 'string') kandidaten.push(z.ordner)
} catch {
  /* die App lief hier noch nicht mit dieser Fassung */
}
if (process.env.LOCALAPPDATA) kandidaten.push(join(process.env.LOCALAPPDATA, 'Programs', 'laborbuch-app', 'resources', 'anschluss', 'aktuell'))

let wahl = eigen
let fassung = String(lies(eigen)?.version ?? '0')
for (const k of kandidaten) {
  if (!passt(k)) continue
  const m = lies(k)
  if (!m || m.name !== 'laborbuch' || typeof m.version !== 'string' || !existsSync(join(k, 'server', 'kern.js'))) continue
  if (neuer(m.version, fassung)) {
    wahl = k
    fassung = m.version
  }
}
if (wahl !== eigen) process.stderr.write(`Laborbuch-Anschluss: nehme Fassung ${fassung} aus der installierten App (${wahl}).\n`)
createRequire(__filename)(join(wahl, 'server', 'kern.js'))
