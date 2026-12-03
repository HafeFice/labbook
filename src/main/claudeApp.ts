// Claude-App (Desktop) auf diesem Rechner, für die Einrichtung: ist sie da, ist der Laborbuch-Anschluss darin
// installiert, in welcher Fassung und für welchen Ordner. Nur lesen: Einstellungen der Claude-App ändert die
// Laborbuch-App nie selbst. Installiert wird der Anschluss in der Claude-App (Datei öffnen, dort "Installieren");
// damit dort nur noch ein Klick nötig ist, bekommt die Datei den eigenen Laborbuch-Ordner als Vorgabe.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { zipLies, zipSchreiben, zipVerzeichnis } from './zip.ts'

type Umgebung = Record<string, string | undefined>

// Datenordner der Claude-App: neuere Fassungen (Paket aus dem Microsoft Store) unter %LOCALAPPDATA%\Claude-Data\
// claude_<Kennung>, ältere Store-Pakete im umgeleiteten AppData des Pakets (%LOCALAPPDATA%\Packages\Claude_<Kennung>\
// LocalCache\Roaming\Claude, so bei einer zweiten Nutzerin am 03.11.2026), sonst unter %APPDATA%\Claude
export function claudeDatenordner(umgebung: Umgebung = process.env): string[] {
  const aus: string[] = []
  if (umgebung.LOCALAPPDATA) {
    const d = join(umgebung.LOCALAPPDATA, 'Claude-Data')
    try {
      for (const n of readdirSync(d)) if (/^claude/i.test(n)) aus.push(join(d, n))
    } catch {
      // keine neuere Fassung
    }
    const pakete = join(umgebung.LOCALAPPDATA, 'Packages')
    try {
      for (const n of readdirSync(pakete)) if (/^Claude_/i.test(n)) aus.push(join(pakete, n, 'LocalCache', 'Roaming', 'Claude'))
    } catch {
      // kein Store-Paket
    }
  }
  if (umgebung.APPDATA) aus.push(join(umgebung.APPDATA, 'Claude'))
  return aus.filter((d) => existsSync(join(d, 'config.json')) || existsSync(join(d, 'claude_desktop_config.json')) || existsSync(join(d, 'extensions-installations.json')))
}

// Claude-App installiert: ein Datenordner oder der Programmordner (Store-Paket oder Installer von Anthropic)
export function claudeAppDa(umgebung: Umgebung = process.env): boolean {
  if (claudeDatenordner(umgebung).length) return true
  const lokal = umgebung.LOCALAPPDATA
  if (!lokal) return false
  if (existsSync(join(lokal, 'AnthropicClaude'))) return true
  try {
    return readdirSync(join(lokal, 'Packages')).some((n) => /^Claude_/i.test(n))
  } catch {
    return false
  }
}

export type AnschlussStand = { version: string; aktiv: boolean; ordner: string | null }

const istObjekt = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)

// Laborbuch-Anschluss in der Claude-App: Eintrag in extensions-installations.json (Name laborbuch im Manifest),
// dazu aus den Einstellungen der Erweiterung, ob sie an ist und welcher Ordner gewählt wurde
export function laborbuchAnschluss(ordner: string[] = claudeDatenordner()): AnschlussStand | null {
  for (const d of ordner) {
    let liste: Record<string, unknown>
    try {
      const roh = JSON.parse(readFileSync(join(d, 'extensions-installations.json'), 'utf8')) as unknown
      liste = istObjekt(roh) && istObjekt(roh.extensions) ? roh.extensions : {}
    } catch {
      continue
    }
    const fund = Object.entries(liste).find(([id, e]) => (istObjekt(e) && istObjekt(e.manifest) && e.manifest.name === 'laborbuch') || /\.laborbuch$/.test(id))
    if (!fund) continue
    const [id, e] = fund
    const m = istObjekt(e) && istObjekt(e.manifest) ? e.manifest : {}
    const version = istObjekt(e) && typeof e.version === 'string' ? e.version : typeof m.version === 'string' ? m.version : ''
    let aktiv = true
    let vault: string | null = null
    try {
      const s = JSON.parse(readFileSync(join(d, 'Claude Extensions Settings', `${id}.json`), 'utf8')) as unknown
      if (istObjekt(s)) {
        aktiv = s.isEnabled !== false
        if (istObjekt(s.userConfig) && typeof s.userConfig.vault === 'string') vault = s.userConfig.vault
      }
    } catch {
      // ohne Einstellungsdatei: an, Ordner unbekannt
    }
    return { version, aktiv, ordner: vault }
  }
  return null
}

// Der mitgelieferte Anschluss mit dem eigenen Laborbuch-Ordner als Vorgabe im Manifest; alles andere bleibt Byte für
// Byte gleich
export function anschlussMitOrdner(mcpb: Buffer, vault: string): Buffer {
  return zipSchreiben(
    zipVerzeichnis(mcpb).map((e) => {
      let daten = zipLies(mcpb, e)
      if (e.name === 'manifest.json') {
        const m = JSON.parse(daten.toString('utf8')) as Record<string, unknown>
        const uc = istObjekt(m.user_config) ? m.user_config : null
        if (uc && istObjekt(uc.vault)) uc.vault.default = vault
        daten = Buffer.from(JSON.stringify(m, null, 2) + '\n', 'utf8')
      }
      return { name: e.name, daten }
    })
  )
}
