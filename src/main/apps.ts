// Programme dieses Rechners verbinden (Plan vom 25.10.2026): Zu jeder Aufgabe kommt ein Werkzeug mit der App
// (Ketcher, Sequenz-Zeichner, NMR-Ansicht, LC-MS-Fenster). Wer will, verbindet dazu eigene Programme, z. B. ChemDraw
// zum Zeichnen oder MestReNova für NMR, und macht sie zum Standard. Verbunden wird nur, was die Person selbst wählt
// (aus den Vorschlägen oder im Dateidialog), und gestartet wird nur ein verbundenes Programm. Die Angaben gelten je
// Rechner (einstellungen.json), weil Programme auf jedem Rechner woanders liegen.
import { app as electronApp, BrowserWindow, dialog, type IpcMain } from 'electron'
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { basename } from 'node:path'
import type { AppArt, AppOrt, AppsStand, AppVorschlag, StrukturFormat, VerbundeneApp } from '../shared/typen'
import { appName, ARTEN, artFuer, besterName, ENDUNGEN, exeAusBefehl, FORMATE, istFachprogramm, neueId, ORTE, regWert } from './appsDaten.ts'
import { findeChemDraw } from './chemdraw.ts'
import { findeMestReNova } from './mestrenova.ts'
import { leseEinstellungen, schreibeEinstellungen } from './einstellungen.ts'
import { t } from '../shared/sprache.ts'

function reg(args: string[]): string | null {
  try {
    return regWert(execFileSync('reg', ['query', ...args], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }))
  } catch {
    return null
  }
}

// Programm, mit dem Windows eine Dateiendung öffnet: zuerst die Wahl der Person, dann die Vorgabe des Systems
const zuordnungen = new Map<string, string | null>()
export function programmFuerEndung(endung: string): string | null {
  if (zuordnungen.has(endung)) return zuordnungen.get(endung) ?? null
  const arten = [
    reg([`HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\${endung}\\UserChoice`, '/v', 'ProgId']),
    reg([`HKCR\\${endung}`, '/ve'])
  ].filter((x): x is string => !!x)
  let exe: string | null = null
  for (const art of arten) {
    const befehl = reg([`HKCR\\${art}\\shell\\open\\command`, '/ve'])
    const kandidat = befehl ? exeAusBefehl(befehl) : null
    if (kandidat && existsSync(kandidat)) {
      exe = kandidat
      break
    }
  }
  zuordnungen.set(endung, exe)
  return exe
}

function gleich(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

function istChemDraw(exe: string): boolean {
  return /^chemdraw\.exe$/i.test(basename(exe))
}

// Format für ein Zeichenprogramm: das erste, das Windows mit diesem Programm öffnet; sonst RXN/MOL, die fast jedes
// Zeichenprogramm liest
function strukturFormat(exe: string): StrukturFormat {
  return FORMATE.find((f) => {
    const p = programmFuerEndung('.' + f)
    return !!p && gleich(p, exe)
  }) ?? 'rxn'
}

function apps(): VerbundeneApp[] {
  return leseEinstellungen().apps ?? []
}

// Name aus den Versionsangaben der Programmdatei (über PowerShell, Pfad als Umgebungsvariable), einmal je Programm
const namen = new Map<string, Promise<string>>()
function programmName(exe: string): Promise<string> {
  const schluessel = exe.toLowerCase()
  let n = namen.get(schluessel)
  if (!n) {
    n = new Promise<string>((fertig) => {
      const skript = "$v = (Get-Item -LiteralPath $env:LB_EXE).VersionInfo; [Console]::OutputEncoding = [Text.Encoding]::UTF8; $v.ProductName; '|'; $v.FileDescription"
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', skript], { env: { ...process.env, LB_EXE: exe }, windowsHide: true, timeout: 8000 }, (fehler, aus) => {
        if (fehler) return fertig(appName(exe))
        const [produkt, beschreibung] = String(aus).split('|').map((x) => x.trim())
        fertig(besterName(produkt, beschreibung, exe))
      })
    })
    namen.set(schluessel, n)
  }
  return n
}

// Symbol eines Programms wie im Explorer, als Bild-URL (einmal je Programm)
const symbole = new Map<string, Promise<string | undefined>>()
function symbol(exe: string): Promise<string | undefined> {
  const schluessel = exe.toLowerCase()
  let s = symbole.get(schluessel)
  if (!s) {
    s = electronApp
      .getFileIcon(exe, { size: 'normal' })
      .then((b) => (b.isEmpty() ? undefined : b.toDataURL()))
      .catch(() => undefined)
    symbole.set(schluessel, s)
  }
  return s
}

export async function appsStand(): Promise<AppsStand> {
  const e = leseEinstellungen()
  const apps = await Promise.all(
    (e.apps ?? []).map(async (a) => {
      const da = existsSync(a.exe)
      const bild = da ? await symbol(a.exe) : undefined
      // früher aus dem Dateinamen benannt: jetzt mit dem Namen aus der Programmdatei zeigen
      const name = da && a.name === appName(a.exe) ? await programmName(a.exe) : a.name
      return { ...a, name, da, ...(bild ? { symbol: bild } : {}) }
    })
  )
  return { apps, standard: e.standard ?? {} }
}

// verbundenes Programm einer Art, das es noch gibt
export function verbundeneApp(id: unknown, art: AppArt): VerbundeneApp | { fehler: string } {
  const a = apps().find((x) => x.id === id && x.art === art)
  if (!a) return { fehler: t('Dieses Programm ist nicht (mehr) verbunden.') }
  if (!existsSync(a.exe)) return { fehler: t('{name} liegt nicht mehr an {pfad}. Bitte unter „Apps verbinden“ neu verbinden.', { name: a.name, pfad: a.exe }) }
  return a
}

// ChemDraw für eine ChemDraw-Datei (Struktur in der Beschreibung): das verbundene, sonst das auf diesem Rechner gefundene
export function chemdrawProgramm(): string | null {
  return apps().find((a) => a.chemdraw && existsSync(a.exe))?.exe ?? findeChemDraw()
}

// Programme, die die Person verbinden darf: angeboten als Vorschlag oder eben im Dateidialog gewählt
const angeboten = new Set<string>()

export async function vorschlaege(art: AppArt): Promise<AppVorschlag[]> {
  const aus: AppVorschlag[] = []
  const dazu = (exe: string | null, quelle: string) => {
    if (!exe || !istFachprogramm(exe) || !existsSync(exe)) return
    if (aus.some((v) => gleich(v.exe, exe)) || apps().some((a) => a.art === art && gleich(a.exe, exe))) return
    aus.push({ name: appName(exe), exe, art, quelle }) // Name unten aus der Programmdatei
  }
  if (art === 'struktur') dazu(findeChemDraw(), t('auf diesem Rechner gefunden'))
  if (art === 'nmr') dazu(findeMestReNova(), t('auf diesem Rechner gefunden'))
  for (const endung of ENDUNGEN[art]) dazu(programmFuerEndung(endung), t('Windows öffnet {endung}-Dateien damit', { endung }))
  for (const v of aus) {
    angeboten.add(v.exe.toLowerCase())
    v.name = await programmName(v.exe)
    const bild = await symbol(v.exe)
    if (bild) v.symbol = bild
  }
  return aus
}

async function melde(): Promise<AppsStand> {
  const stand = await appsStand()
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('apps:geaendert', stand)
  return stand
}

export function registriereApps(ipcMain: IpcMain): void {
  ipcMain.handle('apps:stand', () => appsStand())
  ipcMain.handle('apps:vorschlaege', (_e, art: unknown) => (ARTEN.includes(art as AppArt) ? vorschlaege(art as AppArt) : []))

  ipcMain.handle('apps:waehlen', async (e, art: unknown) => {
    if (!ARTEN.includes(art as AppArt)) return { fehler: t('Ungültige Anfrage.') }
    const w = BrowserWindow.fromWebContents(e.sender)
    const opt = {
      title: t('Programm wählen'),
      defaultPath: process.env.ProgramFiles ?? 'C:\\Program Files',
      filters: [{ name: t('Programme'), extensions: ['exe'] }],
      properties: ['openFile' as const]
    }
    const r = w ? await dialog.showOpenDialog(w, opt) : await dialog.showOpenDialog(opt)
    const exe = r.filePaths[0]
    if (r.canceled || !exe) return { abgebrochen: true as const }
    if (!/\.exe$/i.test(exe) || !statSync(exe).isFile()) return { fehler: t('Bitte die Programmdatei (.exe) wählen.') }
    angeboten.add(exe.toLowerCase())
    const bild = await symbol(exe)
    return { name: await programmName(exe), exe, art: art as AppArt, quelle: t('selbst gewählt'), ...(bild ? { symbol: bild } : {}) }
  })

  ipcMain.handle('apps:verbinden', async (_e, art: unknown, exe: unknown, ort: unknown) => {
    if (!ARTEN.includes(art as AppArt) || typeof exe !== 'string') return { fehler: t('Ungültige Anfrage.') }
    if (!angeboten.has(exe.toLowerCase())) return { fehler: t('Dieses Programm wurde nicht zum Verbinden angeboten.') }
    if (!existsSync(exe)) return { fehler: t('Das Programm gibt es dort nicht.') }
    const e = leseEinstellungen()
    const liste = e.apps ?? []
    let app = liste.find((a) => a.art === art && gleich(a.exe, exe))
    if (!app) {
      const name = await programmName(exe)
      app = { id: neueId(name, liste.map((a) => a.id)), name, exe, art: art as AppArt }
      if (art === 'struktur') {
        if (istChemDraw(exe)) app.chemdraw = true
        else app.format = strukturFormat(exe)
      }
      liste.push(app)
    }
    // ab jetzt Standard (Vorgabe): an dem Ort, von dem aus verbunden wurde, sonst für die Art selbst
    const standard = { ...(e.standard ?? {}) }
    standard[ORTE.includes(ort as AppOrt) && artFuer(ort as AppOrt) === art ? (ort as AppOrt) : (art as AppOrt)] = app.id
    schreibeEinstellungen({ apps: liste, standard })
    return melde()
  })

  ipcMain.handle('apps:trennen', (_e, id: unknown) => {
    const e = leseEinstellungen()
    const standard = Object.fromEntries(Object.entries(e.standard ?? {}).filter(([, v]) => v !== id))
    const liste = (e.apps ?? []).filter((a) => a.id !== id)
    schreibeEinstellungen({ apps: liste.length ? liste : undefined, standard: Object.keys(standard).length ? standard : undefined })
    return melde()
  })

  ipcMain.handle('apps:standard', (_e, ort: unknown, id: unknown) => {
    if (!ORTE.includes(ort as AppOrt)) return { fehler: t('Ungültige Anfrage.') }
    const o = ort as AppOrt
    const e = leseEinstellungen()
    const standard = { ...(e.standard ?? {}) }
    if (id === null) delete standard[o]
    else if (typeof id === 'string' && (e.apps ?? []).some((a) => a.id === id && a.art === artFuer(o))) standard[o] = id
    else return { fehler: t('Dieses Programm ist nicht verbunden.') }
    schreibeEinstellungen({ standard: Object.keys(standard).length ? standard : undefined })
    return melde()
  })
}
