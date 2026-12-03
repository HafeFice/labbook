// MS-Daten der Hersteller, die die App nicht selbst liest (Waters .raw, SCIEX .wiff, Bruker .d, Agilent MassHunter .d,
// Shimadzu .lcd), mit ProteoWizard nach mzML umwandeln (Rückmeldung vom 16.11.2026: möglichst viele Formate abdecken).
// ProteoWizard ist kostenlos, bringt die Bibliotheken der Hersteller mit und läuft auf diesem Rechner; nichts geht nach
// außen. Die App installiert es nicht selbst, sie nutzt es, wenn es da ist. Das Original bleibt, wie es ist; die
// mzML-Datei liegt im Zwischenordner von Windows.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { formatVonDatei, formatVonOrdner, messformat } from '../shared/messformate.ts'
import { t } from '../shared/sprache.ts'

// Formate, die erst umgewandelt werden müssen
const UMWANDELN = new Set(['waters-raw', 'sciex', 'bruker-ms', 'agilent-mh', 'shimadzu'])

// Name des Formats, wenn die Messung umgewandelt werden muss, sonst null
export function brauchtUmwandlung(datei: string): string | null {
  let id: string | null = null
  try {
    id = statSync(datei).isDirectory() ? formatVonOrdner(basename(datei), () => readdirSync(datei)) : formatVonDatei(basename(datei))
  } catch {
    return null
  }
  return id && UMWANDELN.has(id) ? messformat(id)!.text : null
}

// msconvert.exe von ProteoWizard: Angabe in LABORBUCH_MSCONVERT, die üblichen Installationsorte (neueste Fassung),
// sonst der Suchpfad
export function findeMsconvert(umgebung: Record<string, string | undefined> = process.env): string | null {
  const fest = umgebung.LABORBUCH_MSCONVERT
  if (fest) return existsSync(fest) ? fest : null
  const treffer: string[] = []
  const sieh = (ordner: string, tiefe: number): void => {
    let namen: string[]
    try {
      namen = readdirSync(ordner)
    } catch {
      return
    }
    if (namen.some((n) => n.toLowerCase() === 'msconvert.exe')) treffer.push(join(ordner, 'msconvert.exe'))
    if (tiefe > 0) for (const n of namen) if (/proteowizard|pwiz/i.test(n)) sieh(join(ordner, n), tiefe - 1)
  }
  for (const wurzel of [umgebung.ProgramFiles, umgebung['ProgramFiles(x86)'], umgebung.LOCALAPPDATA && join(umgebung.LOCALAPPDATA, 'Apps')]) {
    if (!wurzel) continue
    let namen: string[] = []
    try {
      namen = readdirSync(wurzel)
    } catch {
      continue
    }
    for (const n of namen) if (/proteowizard|pwiz/i.test(n)) sieh(join(wurzel, n), 2)
  }
  if (treffer.length) return treffer.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop()!
  for (const p of (umgebung.PATH ?? umgebung.Path ?? '').split(';')) {
    if (p && existsSync(join(p, 'msconvert.exe'))) return join(p, 'msconvert.exe')
  }
  return null
}

export type Starter = (exe: string, args: string[]) => Promise<{ code: number; text: string }>
const starte: Starter = (exe, args) =>
  new Promise((fertig) => {
    execFile(exe, args, { windowsHide: true, timeout: 20 * 60 * 1000, maxBuffer: 16 * 1024 * 1024 }, (fehler, stdout, stderr) => {
      const code = fehler ? (typeof (fehler as { code?: unknown }).code === 'number' ? ((fehler as { code: number }).code as number) : 1) : 0
      fertig({ code, text: `${stdout}\n${stderr}${fehler && !stderr ? `\n${fehler.message}` : ''}` })
    })
  })

// Eine Messung nach mzML umwandeln. Je Messung und Stand (Änderungszeit) ein eigener Ordner: eine schon umgewandelte
// Messung wird wiederverwendet. Zentroide mit dem Verfahren des Herstellers, mit zlib gepackt.
export async function nachMzml(
  datei: string,
  opt: { msconvert?: string | null; zwischen?: string; starter?: Starter } = {}
): Promise<{ datei: string } | { fehler: string }> {
  const format = brauchtUmwandlung(datei) ?? basename(datei)
  const exe = opt.msconvert === undefined ? findeMsconvert() : opt.msconvert
  if (!exe)
    return {
      fehler: t(
        'Dieses Format ({format}) liest die App nicht selbst. Ist ProteoWizard installiert (kostenlos, proteowizard.sourceforge.io), wandelt sie die Messung nach mzML um: installieren und noch einmal auswerten. Oder die Messung im Programm des Herstellers als mzML speichern.',
        { format }
      )
    }
  try {
    const st = statSync(datei)
    const kennung = createHash('sha1').update(`${datei.toLowerCase()}|${st.mtimeMs}|${st.size}`).digest('hex').slice(0, 12)
    const ordner = join(opt.zwischen ?? join(tmpdir(), 'laborbuch-lcms', 'mzml'), kennung)
    const name = basename(datei).replace(/\.[A-Za-z0-9]+$/, '') + '.mzML'
    const ziel = join(ordner, name)
    if (existsSync(ziel) && statSync(ziel).size > 0) return { datei: ziel }
    mkdirSync(ordner, { recursive: true })
    const r = await (opt.starter ?? starte)(exe, [datei, '--mzML', '--zlib', '-o', ordner, '--outfile', name, '--filter', 'peakPicking vendor msLevel=1-'])
    if (r.code !== 0 || !existsSync(ziel) || statSync(ziel).size === 0)
      return { fehler: t('ProteoWizard konnte die Messung nicht umwandeln ({format}): {text}', { format, text: r.text.trim().split(/\r?\n/).filter(Boolean).slice(-3).join(' | ').slice(0, 400) || `Code ${r.code}` }) }
    return { datei: ziel }
  } catch (e) {
    return { fehler: t('Die Messung ließ sich nicht öffnen: {fehler}', { fehler: e instanceof Error ? e.message : String(e) }) }
  }
}
