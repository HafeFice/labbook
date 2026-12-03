// Verbundene Programme ohne Electron (testbar): gespeicherte Angaben prüfen, Einträge der Windows-Registry lesen,
// Programme für die Vorschläge filtern. Wer was verbindet und startet, regelt apps.ts.
import { basename } from 'node:path'
import type { AppArt, AppOrt, StrukturFormat, VerbundeneApp } from '../shared/typen'

export const ARTEN: AppArt[] = ['struktur', 'nmr', 'lcms']
export const ORTE: AppOrt[] = ['struktur', 'peptid', 'nmr', 'lcms']
export const FORMATE: StrukturFormat[] = ['cdxml', 'cdx', 'rxn', 'mol']

// welche Art von Programm an welchem Ort gewählt werden kann
export function artFuer(ort: AppOrt): AppArt {
  return ort === 'peptid' ? 'struktur' : ort
}

// Dateiendungen, für die Windows typischerweise ein Programm der Art kennt (für die Vorschläge)
export const ENDUNGEN: Record<AppArt, string[]> = {
  struktur: ['.cdxml', '.cdx', '.mrv', '.rxn', '.mol', '.sk2'],
  nmr: ['.mnova', '.jdf', '.nmrdata'],
  lcms: ['.raw', '.wiff', '.mzml', '.mzxml']
}

// Programme, die Windows zwar für solche Dateien kennt, die aber keine Fachprogramme sind
const KEINE_FACHPROGRAMME = /^(notepad|notepad\+\+|wordpad|write|code|sublime_text|msedge|chrome|firefox|iexplore|explorer|openwith|rundll32|dllhost|winword|excel|powerpnt|laborbuch|electron)\.exe$/i

export function istFachprogramm(exe: string): boolean {
  return /\.exe$/i.test(exe) && !KEINE_FACHPROGRAMME.test(basename(exe))
}

// Name für die Anzeige: Dateiname ohne .exe ("ChemDraw.exe" → "ChemDraw")
export function appName(exe: string): string {
  return basename(exe).replace(/\.exe$/i, '') || exe
}

// Messformate bekannter LC-MS-Programme (Hersteller lesen meist nur ihre eigenen Daten): FreeStyle von Thermo öffnete
// beim Nutzer eine Agilent-Messung nicht. Unbekannte Programme: keine Einschränkung (null).
const MS_PROGRAMME: { muster: RegExp; formate: string[] }[] = [
  { muster: /thermo|freestyle|xcalibur|qual ?browser/i, formate: ['.raw'] },
  { muster: /masshunter|agilent|openlab|chemstation/i, formate: ['.d'] },
  { muster: /sciex|analyst/i, formate: ['.wiff'] },
  { muster: /waters|masslynx/i, formate: ['.raw'] }
]
export function lcmsFormate(name: string, exe: string): string[] | null {
  const text = `${name} ${exe}`
  return MS_PROGRAMME.find((p) => p.muster.test(text))?.formate ?? null
}

// Messformat einer Datei oder eines Ordners für ein LC-MS-Programm: .raw, .d, .wiff, .mzml …
export function messformat(pfad: string): string {
  const m = /(\.[a-z0-9]+)[\\/]*$/i.exec(pfad)
  return m ? m[1].toLowerCase() : ''
}

// Name aus den Versionsangaben der Programmdatei (Produktname, sonst Beschreibung), z. B. "FreeStyle" statt
// "ThermoFisher.FreeStyle.App"; Angaben von Windows selbst ("Betriebssystem Microsoft Windows") zählen nicht
export function besterName(produkt: string | null | undefined, beschreibung: string | null | undefined, exe: string): string {
  for (const roh of [produkt, beschreibung]) {
    const t = (roh ?? '').replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim()
    if (t.length >= 2 && t.length <= 30 && !/windows|betriebssystem|operating system/i.test(t)) return t
  }
  return appName(exe)
}

// Wert aus der Ausgabe von "reg query … /ve" oder "/v Name" (Zeile mit REG_SZ oder REG_EXPAND_SZ)
export function regWert(ausgabe: string): string | null {
  const m = /REG_(?:EXPAND_)?SZ[ \t]+(.+?)\s*$/m.exec(ausgabe)
  return m ? m[1] : null
}

// Programm aus einem Öffnen-Befehl, z. B. "C:\Program Files\X\x.exe" "%1" oder C:\X\x.exe /open %1;
// Umgebungsvariablen wie %ProgramFiles% werden eingesetzt
export function exeAusBefehl(befehl: string, umgebung: Record<string, string | undefined> = process.env): string | null {
  const t = befehl.trim()
  const roh = t.startsWith('"') ? t.slice(1, t.indexOf('"', 1) > 0 ? t.indexOf('"', 1) : undefined) : (/^(.+?\.exe)\b/i.exec(t)?.[1] ?? '')
  if (!/\.exe$/i.test(roh)) return null
  return roh.replace(/%([^%]+)%/g, (ganz, name: string) => {
    const schluessel = Object.keys(umgebung).find((k) => k.toLowerCase() === name.toLowerCase())
    return schluessel ? (umgebung[schluessel] ?? ganz) : ganz
  })
}

const ID = /^[a-z0-9-]{1,40}$/

// gespeicherte Programme aus einstellungen.json: nur vollständige Angaben, jede id einmal
export function pruefeApps(roh: unknown): VerbundeneApp[] {
  if (!Array.isArray(roh)) return []
  const aus: VerbundeneApp[] = []
  for (const a of roh) {
    if (!a || typeof a !== 'object') continue
    const x = a as Record<string, unknown>
    if (typeof x.id !== 'string' || !ID.test(x.id) || aus.some((b) => b.id === x.id)) continue
    if (typeof x.exe !== 'string' || !/\.exe$/i.test(x.exe)) continue
    if (typeof x.art !== 'string' || !ARTEN.includes(x.art as AppArt)) continue
    const app: VerbundeneApp = { id: x.id, name: typeof x.name === 'string' && x.name.trim() ? x.name.trim() : appName(x.exe), exe: x.exe, art: x.art as AppArt }
    if (typeof x.format === 'string' && FORMATE.includes(x.format as StrukturFormat)) app.format = x.format as StrukturFormat
    if (x.chemdraw === true) app.chemdraw = true
    aus.push(app)
  }
  return aus
}

// Standard je Ort: nur ids verbundener Programme der passenden Art
export function pruefeStandard(roh: unknown, apps: VerbundeneApp[]): Partial<Record<AppOrt, string>> {
  const aus: Partial<Record<AppOrt, string>> = {}
  if (!roh || typeof roh !== 'object') return aus
  for (const ort of ORTE) {
    const id = (roh as Record<string, unknown>)[ort]
    if (typeof id === 'string' && apps.some((a) => a.id === id && a.art === artFuer(ort))) aus[ort] = id
  }
  return aus
}

// neue id aus dem Namen, eindeutig unter den vorhandenen ("chemdraw", "chemdraw-2")
export function neueId(name: string, vorhanden: string[]): string {
  const stamm =
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'programm'
  let id = stamm
  for (let i = 2; vorhanden.includes(id); i++) id = `${stamm}-${i}`
  return id
}
