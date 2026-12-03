// ChemDraw als zweiter Zeichner neben Ketcher (Wunsch, ChemDraw ist ihm lieber): ChemDraw auf diesem Rechner
// finden und darin die ChemDraw-Datei eines Schemas öffnen. Gezeichnet und gespeichert wird in ChemDraw selbst; die
// App sieht das Speichern über den Beobachter und lädt die Datei in den Zeichner zum Übernehmen.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { t } from '../shared/sprache.ts'

// leeres Dokument für ein neues Schema; ChemDraw öffnet es und speichert mit Strg+S hinein
export const LEERES_CDXML =
  '<?xml version="1.0" encoding="UTF-8" ?>\n<!DOCTYPE CDXML SYSTEM "http://www.cambridgesoft.com/xml/cdxml.dtd" >\n<CDXML><page id="1"/></CDXML>\n'

function ausRegistry(): string | null {
  try {
    const art = /REG_SZ\s+(\S+)/.exec(execFileSync('reg', ['query', 'HKCR\\.cdx', '/ve'], { encoding: 'utf8', windowsHide: true }))?.[1]
    if (!art) return null
    const befehl = execFileSync('reg', ['query', `HKCR\\${art}\\shell\\open\\command`, '/ve'], { encoding: 'utf8', windowsHide: true })
    return /REG_SZ\s+"([^"]+\.exe)"/i.exec(befehl)?.[1] ?? null
  } catch {
    return null
  }
}

let gefunden: string | null | undefined
export function findeChemDraw(): string | null {
  if (gefunden !== undefined) return gefunden
  const kandidaten = [
    process.env.LABORBUCH_CHEMDRAW ?? '',
    'C:\\Program Files\\RevvitySignalsSoftware\\ChemDrawApplications_x64\\ChemDraw.exe',
    'C:\\Program Files\\RevvitySignalsSoftware\\ChemDrawApplications\\ChemDraw.exe'
  ]
  // ältere Fassungen: PerkinElmer ChemOffice
  for (const wurzel of ['C:\\Program Files\\PerkinElmerInformatics', 'C:\\Program Files (x86)\\PerkinElmerInformatics']) {
    try {
      for (const d of readdirSync(wurzel)) kandidaten.push(join(wurzel, d, 'ChemDraw', 'ChemDraw.exe'))
    } catch {
      /* nicht da */
    }
  }
  gefunden = kandidaten.find((p) => p && existsSync(p)) ?? ausRegistry()
  if (gefunden && !existsSync(gefunden)) gefunden = null
  return gefunden ?? null
}

// Bild eines ChemDraw-Dokuments, gezeichnet von ChemDraw selbst: sein Steuerelement (ActiveX, wird mit ChemDraw
// installiert) öffnet die Datei unsichtbar im eigenen PowerShell-Prozess und speichert sie als SVG. Das laufende
// ChemDraw-Programm bleibt unberührt. Pfade gehen über Umgebungsvariablen, nicht über die Befehlszeile.
// (Meldungen über [Console]::Error als einfacher Text, sonst schreibt PowerShell sie als CLIXML). Die Skripte werden
// erst beim Aufruf gebaut, damit ihre Meldungen in der Sprache der Oberfläche stehen; ps: Text für '…' in PowerShell
const ps = (s: string) => s.replace(/'/g, "''")
const bildSkript = () =>
  [
    "$ErrorActionPreference = 'Stop'",
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    'try {',
    '  $c = New-Object -ComObject ChemDrawControl_x64.ChemDrawCtl',
    '  $c.AllowInvisibleView = $true',
    `  if (-not $c.Open($env:LB_CDX, $false)) { throw '${ps(t('ChemDraw konnte die Datei nicht öffnen'))}' }`,
    '  $c.SaveAs($env:LB_SVG)',
    '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 3 }'
  ].join('\n')

export async function chemdrawAlsSvg(datei: string): Promise<string> {
  const ziel = join(tmpdir(), `laborbuch-chemdraw-${process.pid}-${Date.now()}.svg`)
  const powershell = join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  try {
    await new Promise<void>((fertig, fehler) => {
      const p = spawn(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(bildSkript(), 'utf16le').toString('base64')], {
        env: { ...process.env, LB_CDX: datei, LB_SVG: ziel },
        stdio: ['ignore', 'ignore', 'pipe'],
        windowsHide: true
      })
      let meldung = ''
      p.stderr.on('data', (d: Buffer) => (meldung += d.toString()))
      const uhr = setTimeout(() => p.kill(), 30000)
      p.on('error', (e) => (clearTimeout(uhr), fehler(e)))
      p.on('close', (code) => {
        clearTimeout(uhr)
        // PowerShell stellt der Fehlerausgabe "#< CLIXML" und XML voran; gemeint ist die erste einfache Zeile
        const zeile = meldung.split(/\r?\n/).find((z) => z.trim() && !z.startsWith('#< CLIXML') && !z.startsWith('<Objs'))
        if (code === 0 && existsSync(ziel)) fertig()
        else fehler(new Error(`${t('ChemDraw hat kein Bild geliefert')}${zeile ? ': ' + zeile.trim().replace(/\.$/, '') : ''}.`))
      })
    })
    return await readFile(ziel, 'utf8')
  } finally {
    await rm(ziel, { force: true })
  }
}

// Peptid als Struktur (Wunsch vom 26.10.2026): das Steuerelement liest SMILES, ordnet die Atome selbst an und
// speichert als CDX, mit der Vorlage der Gruppe, wenn es eine gibt (Laborbuch\_Vorlagen); umgekehrt gibt es die SMILES
// einer gespeicherten Datei. Wie beim Bild unsichtbar im eigenen PowerShell-Prozess; das laufende ChemDraw bleibt
// unberührt. Geprüft an einem erfundenen 25-mer: hin und zurück dieselbe Sequenz, Stereochemie bleibt.
const smilesNachCdx = () =>
  [
    "$ErrorActionPreference = 'Stop'",
    'try {',
    '  $c = New-Object -ComObject ChemDrawControl_x64.ChemDrawCtl',
    '  $c.AllowInvisibleView = $true',
    '  if ($env:LB_VORLAGE) { if ($c.Open($env:LB_VORLAGE, $false)) { $c.Objects.Clear() } }',
    "  $c.Objects.Data('chemical/x-daylight-smiles') = $env:LB_SMILES",
    `  if ($c.Atoms.Count -lt 1) { throw '${ps(t('ChemDraw hat die Struktur nicht gelesen'))}' }`,
    // ChemDraw legt eine Struktur aus SMILES um den Ursprung, also halb außerhalb der Seite (17.11.2026: beim Öffnen
    // saß sie oben links fast außerhalb). Einen Zoll (72 pt) vom linken und oberen Rand; das Bild ändert sich nicht.
    '  try { $c.Objects.Move(72 - $c.Objects.Left, 72 - $c.Objects.Top) } catch { }',
    '  $c.SaveAs($env:LB_CDX)',
    '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 3 }'
  ].join('\n')
// leere Zeichnung mit den Einstellungen der Vorlage (Notizbuch: „In ChemDraw zeichnen“)
const leeresCdx = () =>
  [
    "$ErrorActionPreference = 'Stop'",
    'try {',
    '  $c = New-Object -ComObject ChemDrawControl_x64.ChemDrawCtl',
    '  $c.AllowInvisibleView = $true',
    '  if ($env:LB_VORLAGE) { if ($c.Open($env:LB_VORLAGE, $false)) { $c.Objects.Clear() } }',
    '  $c.SaveAs($env:LB_CDX)',
    '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 3 }'
  ].join('\n')
const cdxNachSmiles = () =>
  [
    "$ErrorActionPreference = 'Stop'",
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    'try {',
    '  $c = New-Object -ComObject ChemDrawControl_x64.ChemDrawCtl',
    '  $c.AllowInvisibleView = $true',
    `  if (-not $c.Open($env:LB_CDX, $false)) { throw '${ps(t('ChemDraw konnte die Datei nicht öffnen'))}' }`,
    "  [Console]::Out.Write($c.Objects.Data('chemical/x-daylight-smiles'))",
    '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 3 }'
  ].join('\n')

export function chemdrawSkript(skript: string, env: Record<string, string>, was: string): Promise<string> {
  const powershell = join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  return new Promise<string>((fertig, fehler) => {
    const p = spawn(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(skript, 'utf16le').toString('base64')], {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    })
    let aus = ''
    let meldung = ''
    p.stdout.on('data', (d: Buffer) => (aus += d.toString('utf8')))
    p.stderr.on('data', (d: Buffer) => (meldung += d.toString()))
    const uhr = setTimeout(() => p.kill(), 60000)
    p.on('error', (e) => (clearTimeout(uhr), fehler(e)))
    p.on('close', (code) => {
      clearTimeout(uhr)
      const zeile = meldung.split(/\r?\n/).find((z) => z.trim() && !z.startsWith('#< CLIXML') && !z.startsWith('<Objs'))
      if (code === 0) fertig(aus)
      else fehler(new Error(`${was}${zeile ? ': ' + zeile.trim().replace(/\.$/, '') : ''}.`))
    })
  })
}

// Ohne ChemDraw scheiterten die Aufrufe bisher mit einem rohen Fehler aus PowerShell (Prüfung vor der Veröffentlichung,
// Abschnitt 3 „Programme“). Jetzt eine klare Meldung, bevor etwas gestartet wird.
export function pruefeChemDraw(): void {
  if (!findeChemDraw()) throw new Error(t('ChemDraw ist auf diesem Rechner nicht installiert. Das Zeichnen aus SMILES braucht ChemDraw; Strukturen und Schemata lassen sich stattdessen im eingebauten Editor zeichnen.'))
}

export async function smilesAlsCdx(smiles: string, vorlage: string | null): Promise<Buffer> {
  pruefeChemDraw()
  const ziel = join(tmpdir(), `laborbuch-peptid-${process.pid}-${Date.now()}.cdx`)
  try {
    await chemdrawSkript(smilesNachCdx(), { LB_SMILES: smiles, LB_CDX: ziel, LB_VORLAGE: vorlage ?? '' }, t('ChemDraw hat aus der Sequenz keine Struktur gemacht'))
    if (!existsSync(ziel)) throw new Error(t('ChemDraw hat keine Datei gespeichert.'))
    return await readFile(ziel)
  } finally {
    await rm(ziel, { force: true })
  }
}

export async function leereZeichnung(vorlage: string | null): Promise<Buffer> {
  pruefeChemDraw()
  const ziel = join(tmpdir(), `laborbuch-leer-${process.pid}-${Date.now()}.cdx`)
  try {
    await chemdrawSkript(leeresCdx(), { LB_CDX: ziel, LB_VORLAGE: vorlage ?? '' }, t('ChemDraw hat keine leere Zeichnung angelegt'))
    if (!existsSync(ziel)) throw new Error(t('ChemDraw hat keine Datei gespeichert.'))
    return await readFile(ziel)
  } finally {
    await rm(ziel, { force: true })
  }
}

export async function cdxAlsSmiles(datei: string): Promise<string> {
  return (await chemdrawSkript(cdxNachSmiles(), { LB_CDX: datei }, t('ChemDraw konnte die Struktur nicht lesen'))).trim()
}

// Über "start" (ShellExecute) statt direkt: so erbt ChemDraw keine offenen Verbindungen der App (beim direkten
// Start hielt ChemDraw z. B. den Anschluss der App weiter fest, auch nachdem sie beendet war); gilt genauso für
// MestReNova. Pfade mit " oder % gehen nicht (cmd würde sie umdeuten), dann false.
export function oeffneMitProgramm(exe: string, datei: string): boolean {
  if (/["%]/.test(exe + datei)) return false
  const p = spawn('cmd.exe', ['/d', '/s', '/c', `start "" "${exe}" "${datei}"`], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true })
  p.on('error', () => undefined)
  p.unref()
  return true
}
