// Rohdaten zu einem Eintrag finden und einordnen. Die Regel für die Namen ist dieselbe wie im Obsidian-Modul
// (Block laborbuch-rohdaten): der Name beginnt mit der Nummer, auch als ST-207, ST207 oder ST 207.

export function rohdatenMuster(nr: string): RegExp | null {
  const m = /^([A-Za-z]+)[\s_-]?0*(\d+)$/.exec(nr.trim())
  if (!m) return null
  return new RegExp(`^${m[1]}[\\s_-]?0*${Number(m[2])}(?![0-9])`, 'i')
}

// Art nach dem Ordner: NMR\ → NMR, MS Data\ → LCMS (HRMS lässt sich am Namen nicht erkennen, dann von Hand ändern)
export function artVon(pfad: string): string {
  const erster = normPfad(pfad).split('/')[0].toLowerCase()
  if (erster.includes('nmr')) return 'NMR'
  if (/\bms\b/.test(erster)) return 'LCMS'
  return 'sonstiges'
}

// Welche Analytik in welchem Rohdatenordner liegt, wenn der Name es nicht sagt (P11, Einrichtung mit Claude, 08.11.2026):
// Ordnername → Art. Dieselben Arten, die ein Eintrag unter daten kennt (pruefeEintrag.ts, werkzeuge.ts; Prüfung vom
// 08.11.2026: GCMS, UV oder HPLC hätten im Eintrag „Unbekannte Art“ ergeben); alles andere ist „sonstiges“.
export const ROHDATEN_ARTEN = ['NMR', 'LCMS', 'HRMS', 'IR', 'DC', 'Rechnung', 'sonstiges'] as const
export function pruefeRohdatenArten(roh: unknown): Record<string, string> {
  const aus: Record<string, string> = {}
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return aus
  for (const [k, v] of Object.entries(roh as Record<string, unknown>)) {
    const name = k.trim()
    if (!name || name.length > 80 || /[\\/]/.test(name) || typeof v !== 'string') continue
    const art = ROHDATEN_ARTEN.find((a) => a.toLowerCase() === v.trim().toLowerCase())
    if (art) aus[name] = art
  }
  return aus
}
// Art eines Funds: erst die Zuordnung des Ordners (ohne Rücksicht auf Groß- und Kleinschreibung), sonst nach dem Namen
export function artMitZuordnung(pfad: string, arten?: Record<string, string>): string {
  const erster = normPfad(pfad).split('/')[0].toLowerCase()
  const k = arten ? Object.keys(arten).find((x) => x.toLowerCase() === erster) : undefined
  return k ? arten![k] : artVon(pfad)
}

// Art nach der Endung, wenn der Ordner nichts sagt: Dateien aus Rechenprogrammen (Avogadro, ORCA, Gaussian)
// arten: Zuordnung der Rohdatenordner aus der Einrichtung (seit 10.11.2026 auch beim Verknüpfen von Hand)
export function artVonDatei(pfad: string, arten?: Record<string, string>): string {
  return /\.(cml|cjson|xyz|mol2|pdb|cube|molden|fchk|wfn|wfx|hess|gjf|inp|gbw|chk)$/i.test(pfad) ? 'Rechnung' : artMitZuordnung(pfad, arten)
}

// Dateien, die die App mit dem Programm öffnen darf, das Windows dafür kennt (z. B. Avogadro, Excel, PDF): nur
// Daten und Dokumente, nie Ausführbares (.exe, .com, .bat, .ps1, .js, .lnk, .html …)
const PROGRAMM_ENDUNGEN = new Set(
  (
    'cml cjson xyz mol mol2 sdf pdb cif cube molden fchk wfn wfx hess gjf inp out log gbw chk trj ' +
    'cdx cdxml ket rxn jdx dx mnova spc opj opju ' +
    'pdf txt csv tsv xlsx xls docx doc pptx ppt png jpg jpeg tif tiff bmp gif zip json'
  ).split(' ')
)
export function mitProgrammOeffenbar(pfad: string): boolean {
  const m = /\.([a-z0-9]+)$/i.exec(pfad.trim())
  return !!m && PROGRAMM_ENDUNGEN.has(m[1].toLowerCase())
}

// Nummer am Anfang eines Namens, z. B. ST201 aus „ST201 Probe 2026-09-11“ oder AB2 aus „AB-002_A_1.zip“
export function nummerAusName(name: string): string | null {
  const m = /^([A-Za-z]+)[\s_-]?0*(\d+)/.exec(name.trim())
  return m ? `${m[1]}${m[2]}` : null
}

// Welcher .D-Ordner einer LC-MS-Messung in die Vorschau kommt (namen: alle Dateien, relativ mit /). In einer Sequenz
// liegt zuerst der Vorlauf (001-…-Prerun 00.D); deshalb der Ordner, in dessen Namen eine der Nummern vorkommt, sonst
// der erste. "" heißt: alle Dateien (es liegen auch Dateien außerhalb der .D-Ordner).
export function waehleD(namen: string[], nummern: string[]): string {
  const ds = [...new Set(namen.map((n) => /^(.*?\.D)\//i.exec(n)?.[1] ?? ''))].sort()
  const frei = nummern
    .map((n) => rohdatenMuster(n))
    .filter((m): m is RegExp => !!m)
    .map((m) => new RegExp(m.source.replace(/^\^/, '(^|[^A-Za-z0-9])'), 'i'))
  return ds.find((d) => d && frei.some((m) => m.test(d.split('/').pop()!))) ?? ds[0] ?? ''
}

export function normPfad(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
}

// Windows unterscheidet bei Pfaden nicht nach Groß- und Kleinschreibung
export function gleicherPfad(a: string, b: string): boolean {
  return normPfad(a).toLowerCase() === normPfad(b).toLowerCase()
}

// Liegt pfad in oben oder ist es oben? z. B. NMR/ST201_1H/10 in NMR/ST201_1H
export function liegtIn(pfad: string, oben: string): boolean {
  const p = normPfad(pfad).toLowerCase()
  const o = normPfad(oben).toLowerCase()
  return p === o || p.startsWith(o + '/')
}

// MS-Daten, die Chrompotato lesen kann: Thermo .raw, ZIP mit .D-Ordner, Agilent-Ordner, mzML/mzXML, CSV
export function istMs(pfad: string, istOrdner: boolean): boolean {
  return istOrdner ? artVon(pfad) === 'LCMS' || /\.d$/i.test(pfad) : /\.(raw|zip|mzml|mzxml|csv|ms|ch|uv)$/i.test(pfad) && artVon(pfad) !== 'NMR'
}
