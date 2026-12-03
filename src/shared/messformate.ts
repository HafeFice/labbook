// Messdaten an Dateien und Ordnern erkennen, über die Geräte eines einzelnen Labors hinaus (Rückmeldung vom 16.11.2026: „NMR
// und MS Daten kommen ja in ganz vielen verschiedenen Formen und sollten erkannt werden“). Ohne Dateizugriff, testbar.
//
// lesbar: ob die App die Messung selbst zeigen oder auswerten kann (Stand 0.83.1). Alles andere wird gefunden, mit dem
// Eintrag verknüpft und mit dem verbundenen Programm geöffnet, aber nicht in der App dargestellt.
export type Messart = 'NMR' | 'LCMS' | 'IR'
export type Messformat = { id: string; text: string; art: Messart | null; lesbar: boolean }

export const MESSFORMATE: Messformat[] = [
  { id: 'bruker-nmr', text: 'NMR (Bruker)', art: 'NMR', lesbar: true },
  { id: 'varian-nmr', text: 'NMR (Varian/Agilent)', art: 'NMR', lesbar: true },
  { id: 'jeol-nmr', text: 'NMR (JEOL .jdf)', art: 'NMR', lesbar: true },
  { id: 'magritek-nmr', text: 'NMR (Magritek Spinsolve)', art: 'NMR', lesbar: false },
  { id: 'nmrml', text: 'nmrML', art: 'NMR', lesbar: false },
  { id: 'mnova', text: 'MestReNova', art: null, lesbar: false },
  { id: 'jcamp', text: 'JCAMP-DX', art: null, lesbar: true },
  { id: 'agilent-d', text: 'LC-MS (Agilent .D)', art: 'LCMS', lesbar: true },
  { id: 'agilent-mh', text: 'LC-MS (Agilent MassHunter .d)', art: 'LCMS', lesbar: false },
  { id: 'thermo-raw', text: 'MS (Thermo .raw)', art: 'LCMS', lesbar: true },
  { id: 'waters-raw', text: 'MS (Waters .raw)', art: 'LCMS', lesbar: false },
  { id: 'bruker-ms', text: 'MS (Bruker .d)', art: 'LCMS', lesbar: false },
  { id: 'sciex', text: 'MS (SCIEX .wiff)', art: 'LCMS', lesbar: false },
  { id: 'shimadzu', text: 'LC-MS (Shimadzu)', art: 'LCMS', lesbar: false },
  { id: 'offen-ms', text: 'mzML/mzXML', art: 'LCMS', lesbar: true },
  { id: 'andi', text: 'ANDI/netCDF', art: null, lesbar: false },
  { id: 'ir', text: 'IR', art: 'IR', lesbar: false }
]

const ENDUNG: [RegExp, string][] = [
  [/\.jdf$/, 'jeol-nmr'],
  [/\.nmrml$/, 'nmrml'],
  [/\.mnova$/, 'mnova'],
  [/\.(jdx|dx|jcamp)$/, 'jcamp'],
  [/\.raw$/, 'thermo-raw'],
  [/\.wiff2?$/, 'sciex'],
  [/\.(lcd|qgd)$/, 'shimadzu'],
  [/\.(mzml|mzxml|mzdata|imzml|mgf)$/, 'offen-ms'],
  [/\.(cdf|netcdf)$/, 'andi'],
  [/\.(spa|dpt|spc)$/, 'ir']
]

// Format einer Datei nach ihrem Namen, null: keine bekannte Messdatei
export function formatVonDatei(name: string): string | null {
  const n = name.toLowerCase()
  if (n === 'acqus') return 'bruker-nmr'
  if (n === 'procpar') return 'varian-nmr'
  if (n === 'acqu.par') return 'magritek-nmr'
  return ENDUNG.find(([m]) => m.test(n))?.[1] ?? null
}

// Format eines Ordners, der als Ganzes eine Messung ist (.d, .raw); inhalt: die Namen direkt darin. null: gewöhnlicher
// Ordner, in den hineingesehen wird.
export function formatVonOrdner(name: string, inhalt: () => string[]): string | null {
  const n = name.toLowerCase()
  if (n.endsWith('.raw')) return 'waters-raw'
  if (!n.endsWith('.d')) return null
  const drin = inhalt().map((x) => x.toLowerCase())
  if (drin.includes('acqdata')) return 'agilent-mh'
  if (drin.some((x) => /^analysis\.(baf|tdf|tsf|yep)$/.test(x) || x === 'ser')) return 'bruker-ms'
  return 'agilent-d'
}

export function messformat(id: string): Messformat | undefined {
  return MESSFORMATE.find((f) => f.id === id)
}

// Welche Analytik in einem Ordner liegt, wenn die Funde es eindeutig sagen (nur NMR oder nur MS); sonst null
export function artAusFunden(ids: string[]): Messart | null {
  const arten = new Set(ids.map((id) => messformat(id)?.art).filter((a): a is Messart => !!a))
  return arten.size === 1 ? [...arten][0] : null
}
