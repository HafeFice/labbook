// Was auf diesem Rechner da ist und was sich von der App aus nachholen lässt (Willkommensfenster, Schritt „Programme“;
// Rückmeldung vom 16.11.2026: „wie klappt das alles auf einem ganz neuen Rechner, das müssen dann meine Arbeitskollegen später
// machen“). Nur feststellen und, auf Klick, über winget oder pip einrichten; ohne Electron, damit es testbar bleibt.
import { execFile } from 'node:child_process'
import { lstatSync } from 'node:fs'
import { join } from 'node:path'
import type { RechnerStand } from '../shared/typen'

// Python-Pakete der Auswertung (resources/auswertung/auswertung.py): Modulname, Name bei pip, wofür
export const PYTHON_PAKETE: { modul: string; pip: string }[] = [
  { modul: 'numpy', pip: 'numpy' },
  { modul: 'scipy', pip: 'scipy' },
  { modul: 'matplotlib', pip: 'matplotlib' },
  { modul: 'rainbow', pip: 'rainbow-api' }, // Agilent
  { modul: 'fisher_py', pip: 'fisher-py' } // Thermo; läuft unter Windows mit dem .NET Framework des Systems (am 17.11.2026 auf einem Rechner ohne .NET 8 nachgesehen)
]

export type Python = { befehl: string; vorne: string[] }
export type Starter = (exe: string, args: string[], zeit?: number) => Promise<{ code: number; text: string }>

export const starte: Starter = (exe, args, zeit = 20 * 60 * 1000) =>
  new Promise((fertig) => {
    execFile(exe, args, { windowsHide: true, timeout: zeit, maxBuffer: 16 * 1024 * 1024 }, (fehler, stdout, stderr) => {
      const code = fehler ? (typeof (fehler as { code?: unknown }).code === 'number' ? (fehler as unknown as { code: number }).code : 1) : 0
      fertig({ code, text: `${stdout}\n${stderr}${fehler && !String(stderr).trim() ? `\n${fehler.message}` : ''}` })
    })
  })

// die letzten Zeilen einer Ausgabe, für eine Fehlermeldung
export function ende(text: string, zeilen = 3): string {
  return text
    .split(/\r?\n/)
    .map((z) => z.trim())
    .filter(Boolean)
    .slice(-zeilen)
    .join(' | ')
    .slice(0, 400)
}

// Welche Pakete der Auswertung fehlen diesem Python? null: Python antwortet nicht
export async function fehlendePakete(py: Python, starter: Starter = starte): Promise<string[] | null> {
  const module = PYTHON_PAKETE.map((p) => p.modul)
  const r = await starter(py.befehl, [...py.vorne, '-c', `import importlib.util, json; print(json.dumps([m for m in ${JSON.stringify(module)} if importlib.util.find_spec(m) is None]))`], 60000)
  try {
    const fehlt = JSON.parse(r.text.trim().split(/\r?\n/).filter(Boolean)[0] ?? '') as unknown
    if (!Array.isArray(fehlt)) return null
    return PYTHON_PAKETE.filter((p) => fehlt.includes(p.modul)).map((p) => p.pip)
  } catch {
    return null
  }
}

// Pakete für den angemeldeten Nutzer einrichten (kein Administrator nötig)
export async function richtePaketeEin(py: Python, pakete: string[], starter: Starter = starte): Promise<{ ok: true } | { fehler: string }> {
  const erlaubt = pakete.filter((p) => PYTHON_PAKETE.some((x) => x.pip === p))
  if (!erlaubt.length) return { ok: true }
  const r = await starter(py.befehl, [...py.vorne, '-m', 'pip', 'install', '--user', '--disable-pip-version-check', '--no-input', ...erlaubt])
  return r.code === 0 ? { ok: true } : { fehler: ende(r.text) || `Code ${r.code}` }
}

// Programme, die die App über winget (Paketverwaltung von Windows) einrichten kann: Kennung des Pakets
export const WINGET_PAKETE = { claude: 'Anthropic.ClaudeCode', python: 'Python.Python.3.12' } as const
export type WingetPaket = keyof typeof WINGET_PAKETE

// Ohne Fenster installieren; die Bedingungen der Quelle und des Pakets nimmt winget dabei als angenommen (das
// Willkommensfenster sagt das vor dem Klick). Code 0 oder „schon installiert“ gilt als gelungen.
export async function wingetInstalliere(was: WingetPaket, starter: Starter = starte): Promise<{ ok: true } | { fehler: string }> {
  const r = await starter('winget', ['install', '--id', WINGET_PAKETE[was], '--exact', '--source', 'winget', '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity'])
  if (r.code === 0 || /already installed|bereits installiert/i.test(r.text)) return { ok: true }
  return { fehler: ende(r.text) || `Code ${r.code}` }
}

export function wingetDa(umgebung: Record<string, string | undefined> = process.env): boolean {
  // winget.exe ist dort ein Verweis von Windows (App Execution Alias): existsSync meldet dafür „fehlt“, lstat nicht
  const da = (datei: string): boolean => {
    try {
      lstatSync(datei)
      return true
    } catch {
      return false
    }
  }
  const lokal = umgebung.LOCALAPPDATA
  if (lokal && da(join(lokal, 'Microsoft', 'WindowsApps', 'winget.exe'))) return true
  return (umgebung.PATH ?? umgebung.Path ?? '').split(';').some((p) => p && da(join(p, 'winget.exe')))
}

export async function rechnerStand(
  finde: { python: () => Python | null; chemdraw: () => string | null; mestrenova: () => string | null; msconvert: () => string | null; claude: () => string | null },
  starter: Starter = starte
): Promise<RechnerStand> {
  const py = finde.python()
  const fehlt = py ? await fehlendePakete(py, starter) : null
  return {
    claude: !!finde.claude(),
    chemdraw: !!finde.chemdraw(),
    mestrenova: !!finde.mestrenova(),
    proteowizard: !!finde.msconvert(),
    winget: wingetDa(),
    python: py ? { da: true, fehlt: fehlt ?? [], unklar: fehlt === null } : { da: false, fehlt: PYTHON_PAKETE.map((p) => p.pip), unklar: false }
  }
}
