// Updates ohne Electron (testbar): die Ankündigung aktualisierung.json prüfen und Versionen
// vergleichen, die Orte der Updates und der Rückmeldungen. Wer prüft und installiert, regelt aktualisierung.ts.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export type Ankuendigung = { version: string; datei: string; groesse: number; sha512: string }

// Öffentliche Quelle der Updates (seit 02.12.2026, Veröffentlichung auf GitHub): jedes Release trägt den Installer und
// dieselbe Ankündigung aktualisierung.json wie die Ordner. Die App fragt nur nach der Ankündigung des neuesten
// Releases und lädt den Installer erst, wenn er neuer ist; dabei geht nichts aus dem Laborbuch hinaus.
export const GITHUB_REPO = 'HafeFice/labbook'
// quelle: nur zum Testen (LABORBUCH_UPDATE_QUELLE, z. B. ein lokaler Server mit denselben Pfaden), sonst GitHub
export function githubAdresse(was: { ankuendigung: true } | { version: string; datei: string }, repo = GITHUB_REPO, quelle?: string): string {
  const basis = quelle?.trim().replace(/\/+$/, '') || `https://github.com/${repo}`
  return 'ankuendigung' in was ? `${basis}/releases/latest/download/aktualisierung.json` : `${basis}/releases/download/v${was.version}/${encodeURIComponent(was.datei)}`
}
// ob die App bei GitHub nachsehen darf: nur die installierte App, nicht in Tests, nicht abgeschaltet (Einrichtung);
// mit LABORBUCH_UPDATE_QUELLE (Test gegen einen lokalen Server) auch die Entwicklerfassung
export function githubErlaubt(installiert: boolean, env: Record<string, string | undefined>, einstellung: boolean | undefined): boolean {
  if (env.LABORBUCH_UPDATE_QUELLE?.trim()) return einstellung !== false
  return installiert && !env.LABORBUCH_UPDATE_ORDNER?.trim() && !env.LABORBUCH_VAULT?.trim() && einstellung !== false
}

// nur vollständige Angaben; der Dateiname muss zur Version passen, damit nie etwas anderes gestartet wird
export function pruefeAnkuendigung(roh: unknown): Ankuendigung | null {
  if (!roh || typeof roh !== 'object') return null
  const x = roh as Record<string, unknown>
  const version = typeof x.version === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(x.version) ? x.version : null
  if (!version) return null
  if (x.datei !== `Laborbuch-Setup-${version}.exe`) return null
  if (typeof x.groesse !== 'number' || !Number.isInteger(x.groesse) || x.groesse < 1_000_000) return null
  if (typeof x.sha512 !== 'string' || !/^[0-9a-f]{128}$/.test(x.sha512)) return null
  return { version, datei: x.datei, groesse: x.groesse, sha512: x.sha512 }
}

// ist a neuer als b? (je drei Zahlen, z. B. 0.10.2 gegen 0.9.0)
export function istNeuer(a: string, b: string): boolean {
  const ta = a.split('.').map(Number)
  const tb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((ta[i] ?? 0) !== (tb[i] ?? 0)) return (ta[i] ?? 0) > (tb[i] ?? 0)
  return false
}

// Wo nach Updates gesucht wird (Wunsch vom 03.11.2026, damit die App auch ohne Nextcloud Updates bekommt): im
// Laborbuch unter _Werkzeuge\Desktop-App (über die Nextcloud) und im OneDrive im Ordner Laborbuch-Updates, den der Entwickler
// freigegeben hat. Mit LABORBUCH_UPDATE_ORDNER (Tests) nur dort.
export const ONEDRIVE_UPDATES = 'Laborbuch-Updates'
export const RUECKMELDUNGEN = 'Rückmeldungen'

export function eigenerUpdateOrdner(vault: string): string {
  return join(vault, 'Laborbuch', '_Werkzeuge', 'Desktop-App')
}

// weitere: geteilte Ordner Laborbuch-Updates in der Nextcloud (nextcloudUpdateOrte)
export function updateOrte(vault: string | null, env: Record<string, string | undefined> = process.env, weitere: string[] = []): string[] {
  const test = env.LABORBUCH_UPDATE_ORDNER?.trim()
  if (test) return [test]
  const orte = vault ? [eigenerUpdateOrdner(vault)] : []
  for (const w of [env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial]) if (w?.trim()) orte.push(join(w.trim(), ONEDRIVE_UPDATES))
  orte.push(...weitere)
  const gesehen = new Set<string>()
  return orte.filter((o) => {
    const k = o.toLowerCase()
    if (gesehen.has(k)) return false
    gesehen.add(k)
    return true
  })
}

// Nextcloud (Wunsch vom 05.11.2026, für einen Kollegen am Unirechner): wer veröffentlicht, teilt ihm aus der Cloud den Ordner
// Laborbuch-Updates. Das Nextcloud-Programm gleicht ihn in einen seiner Ordner ab, direkt hinein oder eine Ebene tiefer
// (beim Veröffentlichenden Claude\Laborbuch-Updates, bei anderen z. B. Shared\Laborbuch-Updates). Welche Ordner das Programm
// abgleicht, steht in seiner nextcloud.cfg („0\Folders\1\localPath=C:/…/“, mit virtuellen Dateien
// „FoldersWithPlaceholders“).
export function nextcloudWurzeln(cfg: string): string[] {
  const aus: string[] = []
  for (const z of cfg.split(/\r?\n/)) {
    const m = /^\d+\\[A-Za-z]+\\\d+\\localPath=(.+)$/.exec(z.trim())
    if (m) aus.push(m[1].trim().replace(/[\\/]+$/, '').replace(/\//g, '\\'))
  }
  return aus
}

export function nextcloudUpdateOrte(wurzeln: string[], liste: (ordner: string) => string[], gibt: (pfad: string) => boolean): string[] {
  const aus: string[] = []
  for (const w of wurzeln) {
    if (gibt(join(w, ONEDRIVE_UPDATES))) aus.push(join(w, ONEDRIVE_UPDATES))
    let namen: string[] = []
    try {
      namen = liste(w)
    } catch {
      continue
    }
    for (const n of namen) {
      if (n.startsWith('.') || n === ONEDRIVE_UPDATES) continue
      const o = join(w, n, ONEDRIVE_UPDATES)
      if (gibt(o)) aus.push(o)
    }
  }
  return aus
}

// alle Orte auf diesem Rechner: eigenes Laborbuch, OneDrive, Nextcloud (ohne nextcloud.cfg der Ordner Nextcloud im
// Benutzerordner, wenn es ihn gibt)
export function alleUpdateOrte(vault: string | null, env: Record<string, string | undefined> = process.env): string[] {
  let wurzeln: string[] = []
  try {
    if (env.APPDATA) wurzeln = nextcloudWurzeln(readFileSync(join(env.APPDATA, 'Nextcloud', 'nextcloud.cfg'), 'utf8'))
  } catch {
    /* kein Nextcloud-Programm */
  }
  if (!wurzeln.length && existsSync(join(homedir(), 'Nextcloud'))) wurzeln = [join(homedir(), 'Nextcloud')]
  const ordner = (p: string) => {
    try {
      return statSync(p).isDirectory()
    } catch {
      return false
    }
  }
  return updateOrte(vault, env, nextcloudUpdateOrte(wurzeln, (w) => readdirSync(w), ordner))
}

// die neueste Ankündigung aus allen Orten; bei gleicher Version gilt der erste Ort
export function neuesteAnkuendigung(orte: string[], lies: (ort: string) => Ankuendigung | null): { ort: string; a: Ankuendigung } | null {
  let beste: { ort: string; a: Ankuendigung } | null = null
  for (const ort of orte) {
    const a = lies(ort)
    if (a && (!beste || istNeuer(a.version, beste.a.version))) beste = { ort, a }
  }
  return beste
}

// Rückmeldungen (Knopf unten links, nur für die Testphase): in den Ordner Rückmeldungen neben den Updates, wenn es
// ihn gibt. Wer selbst veröffentlicht (Ankündigung im eigenen Laborbuch, also der Entwickler), bekommt den Knopf nicht, damit
// nichts aus seinem Laborbuch im geteilten Ordner landet.
export function rueckmeldungOrdner(vault: string | null, orte: string[], gibt: (pfad: string) => boolean): string | null {
  if (vault && gibt(join(eigenerUpdateOrdner(vault), 'aktualisierung.json'))) return null
  for (const o of orte) if (gibt(join(o, RUECKMELDUNGEN))) return join(o, RUECKMELDUNGEN)
  return null
}
