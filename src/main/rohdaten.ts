// Rohdaten in der Nextcloud: zur Nummer suchen und NMR-Spektren lesen. In der Nextcloud nur lesen, nie schreiben;
// für MestReNova wird eine Messung aus einer ZIP höchstens in den Zwischenordner von Windows ausgepackt.
// Ordner und Lage der Nextcloud kommen aus den Einstellungen des Obsidian-Moduls (data.json).
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync, type Dirent } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import type { MsVorschau, NmrSpektrum, RohdatenFund, RohdatenSuche } from '../shared/typen'
import { leseCh, leseTic, spurVorschau, type Spur } from '../shared/agilent.ts'
import { artMitZuordnung, normPfad, nummerAusName, rohdatenMuster, waehleD } from '../shared/rohdaten.ts'
import { brukerPeaks, brukerSpektrum } from '../shared/bruker.ts'
import { alsBruker, leseJcamp, leseJeol, leseVarian, type BrukerDateien } from '../shared/nmr/fremd.ts'
import { autoPhase, leseMessung, phase, ppmAchse, transformiere, VORGABEN } from '../shared/nmr/verarbeitung.ts'
import { t } from '../shared/sprache.ts'
import { modulDatenPfad } from './laborbuch.ts'
import { zipLies, zipVerzeichnis, type ZipEintrag } from './zip.ts'

// arten: welche Analytik in welchem Ordner liegt (Einrichtung mit Claude, P11), sonst nach dem Namen (artVon)
export type RohdatenOrte = { wurzel: string; ordner: string[]; arten?: Record<string, string> }

const ZIP_MAX = 500 * 1024 * 1024

// In der Einrichtung gewählte Orte (je Rechner) gehen vor den Einstellungen des Obsidian-Moduls
let gewaehlt: RohdatenOrte | null = null
let arten: Record<string, string> | undefined
export function setzeRohdatenOrte(o: RohdatenOrte | null, a?: Record<string, string>): void {
  gewaehlt = o
  arten = a && Object.keys(a).length ? a : undefined
}

export function rohdatenOrte(vault: string): RohdatenOrte {
  const o = rohdatenOrteOhneArten(vault)
  return arten ? { ...o, arten } : o
}

function rohdatenOrteOhneArten(vault: string): RohdatenOrte {
  if (gewaehlt) return gewaehlt
  let d: Record<string, unknown> = {}
  try {
    d = JSON.parse(readFileSync(modulDatenPfad(vault), 'utf8'))
  } catch {
    d = {}
  }
  const rel = typeof d.nextcloudRelativ === 'string' && d.nextcloudRelativ.trim() ? d.nextcloudRelativ.trim() : '..'
  const ordner = Array.isArray(d.rohdatenOrdner) ? d.rohdatenOrdner.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim()) : ['NMR', 'MS Data']
  return { wurzel: resolve(vault, rel), ordner }
}

// Pfad ab dem Nextcloud-Hauptordner; nur, was wirklich darin liegt (auch nicht über Verknüpfungen hinaus)
export function innerhalb(wurzel: string, rel: unknown): string | null {
  if (typeof rel !== 'string' || !rel.trim() || isAbsolute(rel)) return null
  const ziel = resolve(wurzel, normPfad(rel))
  const r = relative(wurzel, ziel)
  if (!r || r.startsWith('..') || isAbsolute(r) || !existsSync(ziel)) return null
  const rEcht = relative(realpathSync(wurzel), realpathSync(ziel))
  if (!rEcht || rEcht.startsWith('..') || isAbsolute(rEcht)) return null
  return ziel
}

// Datei oder Ordner (absoluter Pfad) als Pfad ab dem Nextcloud-Hauptordner, wie er unter daten steht; null, wenn sie
// nicht darin liegt (dann stimmte der Pfad auf dem anderen Rechner nicht) oder es sie nicht gibt
export function inDerNextcloud(wurzel: string, voll: unknown): { pfad: string; ordner: boolean } | null {
  if (typeof voll !== 'string' || !voll.trim() || !isAbsolute(voll) || !existsSync(voll)) return null
  const r = relative(realpathSync(wurzel), realpathSync(voll))
  if (!r || r.startsWith('..') || isAbsolute(r)) return null
  return { pfad: normPfad(r), ordner: statSync(voll).isDirectory() }
}

// nr: Nummer des Eintrags oder mehrere (dazu frühere Nummern aus nr_frueher); Funde ohne doppelte
export function sucheRohdaten(orte: RohdatenOrte, nr: unknown): RohdatenSuche {
  if (Array.isArray(nr)) {
    const nummern = nr.filter((x): x is string => typeof x === 'string' && !!rohdatenMuster(x))
    if (nummern.length <= 1) return sucheRohdaten(orte, nummern[0] ?? nr[0])
    const funde = new Map<string, RohdatenFund>()
    const hinweise = new Set<string>()
    for (const n of nummern) {
      const r = sucheRohdaten(orte, n)
      for (const f of r.funde) funde.set(f.pfad, f)
      for (const h of r.hinweise) hinweise.add(h)
    }
    const alle = [...funde.values()].sort((a, b) => a.ordner.localeCompare(b.ordner, 'de') || a.name.localeCompare(b.name, 'de', { numeric: true }))
    return { funde: alle, hinweise: [...hinweise] }
  }
  const muster = typeof nr === 'string' ? rohdatenMuster(nr) : null
  if (!muster) return { funde: [], hinweise: [t('Aus der Nummer {nr} lässt sich kein Suchmuster bilden.', { nr: String(nr) })] }
  const funde: RohdatenFund[] = []
  const hinweise: string[] = []
  for (const o of orte.ordner) {
    const voll = innerhalb(orte.wurzel, o)
    let eintraege: Dirent[]
    try {
      if (!voll) throw new Error()
      eintraege = readdirSync(voll, { withFileTypes: true })
    } catch {
      hinweise.push(t('{ordner}: Ordner nicht gefunden ({pfad}).', { ordner: o, pfad: join(orte.wurzel, o) }))
      continue
    }
    for (const d of eintraege) {
      if (!muster.test(d.name)) continue
      let geaendert = ''
      try {
        geaendert = statSync(join(voll!, d.name)).mtime.toISOString()
      } catch {
        geaendert = ''
      }
      funde.push({ pfad: `${normPfad(o)}/${d.name}`, ordner: o, name: d.name, istOrdner: d.isDirectory(), geaendert, art: artMitZuordnung(`${normPfad(o)}/${d.name}`, orte.arten) })
    }
  }
  funde.sort((a, b) => a.ordner.localeCompare(b.ordner, 'de') || a.name.localeCompare(b.name, 'de', { numeric: true }))
  return { funde, hinweise }
}

// Suche über alle NMR-Messungen der Rohdaten (Laborbuch NMR, „Spektrum hinzufügen“, Wunsch vom 17.11.2026: jede
// beliebige Messung überlagern, auch aus einem anderen Eintrag): alles in den NMR-Ordnern, dessen Name den Suchtext
// enthält, ohne Rücksicht auf Groß- und Kleinschreibung, Leerzeichen, Binde- und Unterstriche („ab207“ findet
// „AB-207_18“). Die jüngsten zuerst, höchstens max. Unter zwei Zeichen wird nicht gesucht.
export function sucheNmrMessungen(orte: RohdatenOrte, text: unknown, max = 60): { pfad: string; name: string; geaendert: string }[] {
  if (typeof text !== 'string') return []
  const glatt = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, '')
  const gesucht = glatt(text.slice(0, 80))
  if (gesucht.length < 2) return []
  const funde: { pfad: string; name: string; zeit: number }[] = []
  for (const ordner of orte.ordner) {
    if (artMitZuordnung(`${normPfad(ordner)}/x`, orte.arten) !== 'NMR') continue
    const voll = innerhalb(orte.wurzel, ordner)
    let eintraege: Dirent[] = []
    try {
      if (voll) eintraege = readdirSync(voll, { withFileTypes: true })
    } catch {
      continue
    }
    for (const d of eintraege) {
      if (d.name.startsWith('.') || !glatt(d.name).includes(gesucht)) continue
      let zeit = 0
      try {
        zeit = statSync(join(voll!, d.name)).mtimeMs
      } catch {
        zeit = 0
      }
      funde.push({ pfad: `${normPfad(ordner)}/${d.name}`, name: d.name, zeit })
    }
  }
  funde.sort((a, b) => b.zeit - a.zeit || a.name.localeCompare(b.name, 'de', { numeric: true }))
  return funde.slice(0, max).map((x) => ({ pfad: x.pfad, name: x.name, geaendert: x.zeit ? new Date(x.zeit).toISOString() : '' }))
}

// Eine Quelle von NMR-Messungen: ein Ordner, eine ZIP-Datei oder eine einzelne Datei, darin eine oder mehrere Messungen.
// Messungen anderer Formate (Varian/Agilent: fid und procpar; JCAMP-DX: .jdx, .dx) erscheinen als gedachte
// TopSpin-Messungen mit acqus, fid und, wenn die Datei ein verarbeitetes Spektrum enthält, pdata/1/procs und 1r
// (shared/nmr/fremd.ts). fremd(exp) nennt dann die Datei, die ein anderes Programm öffnen soll ("" = die Quelle
// selbst), bei TopSpin-Messungen null.
type Quelle = { experimente: string[]; hat: (exp: string, datei: string) => boolean; lies: (exp: string, datei: string) => Buffer; fremd?: (exp: string) => string | null }
type Fremd = { original: string; lade: () => BrukerDateien; dateien?: BrukerDateien }
// einzelne Dateien fremder Formate: JCAMP-DX (Text) und JEOL Delta (.jdf)
const JCAMP = /\.(jdx|dx|jcamp|jdf)$/i
const istJeol = (name: string) => /\.jdf$/i.test(name)
const JCAMP_MAX = 64 * 1024 * 1024
const nachNamen = (a: string, b: string) => a.localeCompare(b, 'de', { numeric: true })

function mitFremden(q: Quelle, fremde: Map<string, Fremd>): Quelle {
  for (const x of q.experimente) fremde.delete(x)
  if (!fremde.size) return q
  // erst beim Lesen umrechnen (ein Ordner kann viele Dateien enthalten); acqus, fid und Titel gibt es immer
  const inhalt = (exp: string, datei: string): Uint8Array | string | null => {
    if (!['acqus', 'fid', 'pdata/1/title', 'pdata/1/procs', 'pdata/1/1r'].includes(datei)) return null
    const f = fremde.get(exp)!
    const d = (f.dateien ??= f.lade())
    return datei === 'acqus' ? d.acqus : datei === 'fid' ? d.fid : datei === 'pdata/1/title' ? d.titel : datei === 'pdata/1/procs' ? d.procs : d.r1
  }
  return {
    experimente: [...q.experimente, ...fremde.keys()].sort(nachNamen),
    hat: (exp, datei) => (fremde.has(exp) ? ['acqus', 'fid', 'pdata/1/title'].includes(datei) || inhalt(exp, datei) !== null : q.hat(exp, datei)),
    lies: (exp, datei) => {
      if (!fremde.has(exp)) return q.lies(exp, datei)
      const x = inhalt(exp, datei)
      if (x === null) throw new Error(t('In der Messung fehlt die Rohdatei (fid bzw. ser).'))
      return typeof x === 'string' ? Buffer.from(x, 'latin1') : Buffer.from(x.buffer, x.byteOffset, x.byteLength)
    },
    fremd: (exp) => fremde.get(exp)?.original ?? null
  }
}

function ordnerQuelle(voll: string): Quelle {
  const experimente = existsSync(join(voll, 'acqus'))
    ? ['']
    : readdirSync(voll, { withFileTypes: true })
        .filter((d) => d.isDirectory() && existsSync(join(voll, d.name, 'acqus')))
        .map((d) => d.name)
        .sort(nachNamen)
  const fremde = new Map<string, Fremd>()
  const varian = (ordner: string, exp: string): void => {
    const pp = join(ordner, 'procpar')
    const fid = join(ordner, 'fid')
    if (existsSync(pp) && existsSync(fid)) fremde.set(exp, { original: exp ? `${exp}/fid` : 'fid', lade: () => alsBruker(leseVarian(readFileSync(pp, 'latin1'), new Uint8Array(readFileSync(fid)))) })
  }
  varian(voll, '')
  for (const d of readdirSync(voll, { withFileTypes: true })) {
    if (d.isDirectory()) varian(join(voll, d.name), d.name)
    else if (JCAMP.test(d.name)) fremde.set(d.name, { original: d.name, lade: () => alsBruker(istJeol(d.name) ? leseJeol(jeolDatei(join(voll, d.name))) : leseJcamp(jcampText(join(voll, d.name)))) })
  }
  return mitFremden({ experimente, hat: (exp, datei) => existsSync(join(voll, exp, datei)), lies: (exp, datei) => readFileSync(join(voll, exp, datei)) }, fremde)
}

function jcampText(datei: string): string {
  if (statSync(datei).size > JCAMP_MAX) throw new Error(t('Die JCAMP-DX-Datei ist größer als 64 MB.'))
  return readFileSync(datei, 'latin1')
}

function jeolDatei(datei: string): Uint8Array {
  if (statSync(datei).size > JCAMP_MAX) throw new Error(t('Die JEOL-Datei ist größer als 64 MB.'))
  return new Uint8Array(readFileSync(datei))
}

// eine einzelne JCAMP-DX- oder JEOL-Datei
function dateiQuelle(voll: string): Quelle {
  return mitFremden({ experimente: [], hat: () => false, lies: () => Buffer.alloc(0) }, new Map([['', { original: '', lade: () => alsBruker(istJeol(voll) ? leseJeol(jeolDatei(voll)) : leseJcamp(jcampText(voll))) }]]))
}

function zipQuelle(voll: string): Quelle {
  const buf = readFileSync(voll)
  const eintraege = new Map<string, ZipEintrag>(zipVerzeichnis(buf).map((e) => [e.name, e]))
  const experimente = [...eintraege.keys()]
    .filter((n) => /(^|\/)acqus$/.test(n) && !n.includes('__MACOSX'))
    .map((n) => n.slice(0, -'acqus'.length).replace(/\/$/, ''))
    .sort(nachNamen)
  const name = (exp: string, datei: string) => (exp ? `${exp}/${datei}` : datei)
  const fremde = new Map<string, Fremd>()
  for (const n of eintraege.keys()) {
    if (n.includes('__MACOSX') || n.endsWith('/')) continue
    if (/(^|\/)procpar$/.test(n)) {
      const ordner = n.slice(0, -'procpar'.length).replace(/\/$/, '')
      const fid = name(ordner, 'fid')
      if (eintraege.has(fid)) fremde.set(ordner, { original: fid, lade: () => alsBruker(leseVarian(zipLies(buf, eintraege.get(n)!).toString('latin1'), new Uint8Array(zipLies(buf, eintraege.get(fid)!)))) })
    } else if (JCAMP.test(n)) fremde.set(n, { original: n, lade: () => alsBruker(istJeol(n) ? leseJeol(new Uint8Array(zipLies(buf, eintraege.get(n)!))) : leseJcamp(zipLies(buf, eintraege.get(n)!).toString('latin1'))) })
  }
  return mitFremden(
    {
      experimente,
      hat: (exp, datei) => eintraege.has(name(exp, datei)),
      lies: (exp, datei) => zipLies(buf, eintraege.get(name(exp, datei))!)
    },
    fremde
  )
}

function quelleVon(voll: string, st: { isDirectory(): boolean; size: number }): Quelle | { fehler: string } {
  if (st.isDirectory()) return ordnerQuelle(voll)
  if (/\.zip$/i.test(voll)) return st.size > ZIP_MAX ? { fehler: t('Die ZIP-Datei ist größer als 500 MB.') } : zipQuelle(voll)
  if (JCAMP.test(voll)) return dateiQuelle(voll)
  return { fehler: t('Kein NMR-Datensatz. Erwartet wird eine Messung aus TopSpin oder VnmrJ (Ordner oder ZIP-Datei), eine JCAMP-DX-Datei oder eine JEOL-Datei (.jdf).') }
}

// Vorschau für Messungen, zu denen es kein verarbeitetes Spektrum gibt (fremde Formate mit FID): die App verarbeitet
// selbst mit ihren Vorgaben und automatischer Phase
function vorschauAusFid(acqus: string, fid: Uint8Array, titel: string): Omit<NmrSpektrum, 'pfad' | 'experiment' | 'experimente' | 'peaks'> {
  const m = leseMessung(acqus, fid, '', titel)
  const tr = transformiere(m, { ...VORGABEN, lb: m.kern === '13C' ? 1 : VORGABEN.lb })
  const [p0, p1] = autoPhase(tr.re, tr.im)
  phase(tr.re, tr.im, p0, p1)
  return {
    titel: [m.titel, t('Vorschau: von der App automatisch verarbeitet.')].filter(Boolean).join('\n'),
    kern: m.kern,
    loesungsmittel: m.loesungsmittel,
    frequenz_MHz: m.sfo1_MHz,
    pulsprogramm: m.pulsprogramm,
    scans: m.scans,
    datum: m.datum,
    ...ppmAchse(m, tr.re.length),
    werte: Float32Array.from(tr.re)
  }
}

export function leseNmr(orte: RohdatenOrte, rel: unknown, experiment?: unknown): NmrSpektrum | { fehler: string } {
  const voll = innerhalb(orte.wurzel, rel)
  if (!voll) return { fehler: t('Die Daten liegen nicht (mehr) an diesem Ort im Rohdaten-Ordner.') }
  try {
    const q = quelleVon(voll, statSync(voll))
    if ('fehler' in q) return q
    if (!q.experimente.length) return { fehler: t('Keine NMR-Messung gefunden (keine Datei acqus).') }
    const exp = typeof experiment === 'string' && q.experimente.includes(experiment) ? experiment : q.experimente[0]
    if (q.fremd?.(exp) != null && !q.hat(exp, 'pdata/1/1r')) {
      const s = vorschauAusFid(q.lies(exp, 'acqus').toString('latin1'), new Uint8Array(q.lies(exp, 'fid')), q.lies(exp, 'pdata/1/title').toString('latin1'))
      return { pfad: normPfad(rel as string), experiment: exp, experimente: q.experimente, ...s, peaks: [] }
    }
    if (!q.hat(exp, 'pdata/1/1r') || !q.hat(exp, 'pdata/1/procs')) {
      if (q.hat(exp, 'pdata/1/2rr')) return { fehler: t('2D-Spektrum. Die App zeigt bisher nur 1D-Spektren.') }
      return { fehler: t('Kein verarbeitetes Spektrum (pdata/1/1r). In TopSpin verarbeiten und speichern, dann erscheint es hier.') }
    }
    const text = (datei: string) => (q.hat(exp, datei) ? q.lies(exp, datei).toString('latin1') : '')
    const s = brukerSpektrum(text('pdata/1/procs'), text('acqus'), q.lies(exp, 'pdata/1/1r'), text('pdata/1/title'))
    return { pfad: normPfad(rel as string), experiment: exp, experimente: q.experimente, ...s, peaks: brukerPeaks(text('pdata/1/peaklist.xml')) }
  } catch (e) {
    return { fehler: t('Das Spektrum ließ sich nicht lesen: {fehler}', { fehler: e instanceof Error ? e.message : String(e) }) }
  }
}

// Rohmessung für Laborbuch NMR: acqus, fid und, wenn da, TopSpins Verarbeitung (procs, 1r, title), nur lesen. Bei
// 2D-Messungen (ser) das von TopSpin verarbeitete Spektrum pdata/1/2rr mit proc2s und acqu2s; fehlt es, die Rohdaten
// ser, und die App verarbeitet selbst (zweiD, seit 27.10.2026)
export type NmrRohpaket = {
  pfad: string
  experiment: string
  experimente: string[]
  acqus: string
  procs: string
  titel: string
  fid: Uint8Array
  r1: Uint8Array | null
  fremd?: boolean // anderes Format als TopSpin (Varian/Agilent, JCAMP-DX), von der App umgerechnet
  // ir: TopSpins pdata/1/2ir, mit umgekehrtem Vorzeichen der Imaginärteil in F2 zu 2rr (für die Phase in F2,
  // geprüft am 19.11.2026 an einer HSQC: Korrelation −0,89 mit dem Imaginärteil der eigenen Verarbeitung, 2ri 0,01)
  zweiD?: { proc2s: string; acqu2s: string; rr: Uint8Array | null; ir?: Uint8Array | null; ser: Uint8Array | null }
}
export function nmrRohpaket(orte: RohdatenOrte, rel: unknown, experiment?: unknown): NmrRohpaket | { fehler: string } {
  const voll = innerhalb(orte.wurzel, rel)
  if (!voll) return { fehler: t('Die Daten liegen nicht (mehr) an diesem Ort im Rohdaten-Ordner.') }
  try {
    const q = quelleVon(voll, statSync(voll))
    if ('fehler' in q) return q
    // 1D-Messungen (mit fid) und 2D-Messungen (verarbeitet mit pdata/1/2rr oder roh mit ser und acqu2s); vorgewählt
    // ist die erste 1D
    const ist1D = (x: string) => q.hat(x, 'fid')
    const verarbeitet = (x: string) => q.hat(x, 'pdata/1/2rr') && q.hat(x, 'pdata/1/procs') && q.hat(x, 'pdata/1/proc2s')
    const ist2D = (x: string) => !q.hat(x, 'fid') && (verarbeitet(x) || (q.hat(x, 'ser') && q.hat(x, 'acqu2s')))
    const experimente = q.experimente.filter((x) => ist1D(x) || ist2D(x))
    if (!experimente.length) return { fehler: t('Keine NMR-Messung gefunden (keine Datei acqus).') }
    const exp = typeof experiment === 'string' && experimente.includes(experiment) ? experiment : (experimente.find(ist1D) ?? experimente[0])
    const text = (datei: string) => (q.hat(exp, datei) ? q.lies(exp, datei).toString('latin1') : '')
    return {
      pfad: normPfad(rel as string),
      experiment: exp,
      experimente,
      acqus: text('acqus'),
      procs: text('pdata/1/procs'),
      titel: text('pdata/1/title'),
      fid: ist1D(exp) ? new Uint8Array(q.lies(exp, 'fid')) : new Uint8Array(0),
      r1: q.hat(exp, 'pdata/1/1r') ? new Uint8Array(q.lies(exp, 'pdata/1/1r')) : null,
      ...(q.fremd?.(exp) != null ? { fremd: true } : {}),
      ...(ist1D(exp)
        ? {}
        : {
            zweiD: {
              proc2s: text('pdata/1/proc2s'),
              acqu2s: text('acqu2s'),
              rr: verarbeitet(exp) ? new Uint8Array(q.lies(exp, 'pdata/1/2rr')) : null,
              ir: verarbeitet(exp) && q.hat(exp, 'pdata/1/2ir') ? new Uint8Array(q.lies(exp, 'pdata/1/2ir')) : null,
              ser: verarbeitet(exp) ? null : new Uint8Array(q.lies(exp, 'ser'))
            }
          })
    }
  } catch (e) {
    return { fehler: t('Die Messung ließ sich nicht lesen: {fehler}', { fehler: e instanceof Error ? e.message : String(e) }) }
  }
}

// Datei, mit der ein anderes Programm (MestReNova) die Messung öffnet: die fid (bei 2D die ser) der gewählten
// Messung. Aus einer ZIP wird nur diese Messung in den Zwischenordner ausgepackt; die ZIP bleibt, wie sie ist.
// zwischen: Zwischenordner (Tests geben einen eigenen an)
export function nmrRohdatei(orte: RohdatenOrte, rel: unknown, experiment?: unknown, zwischen = join(tmpdir(), 'laborbuch-nmr')): { datei: string } | { fehler: string } {
  const voll = innerhalb(orte.wurzel, rel)
  if (!voll) return { fehler: t('Die Daten liegen nicht (mehr) an diesem Ort im Rohdaten-Ordner.') }
  try {
    const st = statSync(voll)
    const zip = !st.isDirectory() && /\.zip$/i.test(voll)
    const q = quelleVon(voll, st)
    if ('fehler' in q) return q
    if (!q.experimente.length) return { fehler: t('Keine NMR-Messung gefunden (keine Datei acqus).') }
    const exp = typeof experiment === 'string' && q.experimente.includes(experiment) ? experiment : q.experimente[0]
    // fremde Formate: die Datei, wie sie ist (Varian: die fid im Ordner, JCAMP-DX: die Datei selbst)
    const original = q.fremd?.(exp) ?? null
    if (original !== null && !zip) return { datei: original ? join(voll, ...original.split('/')) : voll }
    const roh = original !== null ? '' : q.hat(exp, 'fid') ? 'fid' : q.hat(exp, 'ser') ? 'ser' : null
    if (roh === null) return { fehler: t('In der Messung fehlt die Rohdatei (fid bzw. ser).') }
    if (!zip) return { datei: join(voll, exp, roh) }
    // nach <Zwischenordner>\<Name der ZIP>\<Messung>; Namen mit .. oder Laufwerk werden übersprungen
    const buf = readFileSync(voll)
    const ziel = join(zwischen, basename(voll).replace(/\.zip$/i, ''))
    const vorn = exp ? `${exp}/` : ''
    for (const e of zipVerzeichnis(buf)) {
      if (!(e.name.startsWith(vorn) || e.name === original) || e.name.endsWith('/') || e.name.includes('__MACOSX')) continue
      const teile = e.name.split('/')
      if (teile.some((t) => t === '..' || t.includes(':')) || e.name.startsWith('/')) continue
      const pfad = join(ziel, ...teile)
      mkdirSync(dirname(pfad), { recursive: true })
      writeFileSync(pfad, zipLies(buf, e))
    }
    const datei = original !== null ? join(ziel, ...original.split('/')) : join(ziel, ...exp.split('/').filter(Boolean), roh)
    return existsSync(datei) ? { datei } : { fehler: t('Die Messung ließ sich nicht aus der ZIP auspacken.') }
  } catch (e) {
    return { fehler: t('Die Messung ließ sich nicht öffnen: {fehler}', { fehler: e instanceof Error ? e.message : String(e) }) }
  }
}

// In MestReNova gespeichertes Dokument zu einer Messung (Wunsch vom 02.11.2026: nach dem Speichern kam beim
// erneuten Öffnen wieder die Rohmessung). MestReNova schlägt zum Speichern den Ordner der geöffneten fid vor: bei
// einem Ordner in der Nextcloud den der Messung, bei einer ZIP den, in den die App sie auspackt. Gesucht wird dort
// (zwischen: der jetzige Zwischenordner zuerst, dann frühere wie %TEMP%\laborbuch-nmr bis 02.11.2026) und neben der
// Messung, wenn der Dateiname mit ihrem Namen beginnt; das zuletzt gespeicherte gewinnt. Liegt es in einem früheren
// Zwischenordner, kommt eine Kopie an dieselbe Stelle im jetzigen (dort speichert MestReNova dann weiter).
export function gespeichertesNmrDokument(orte: RohdatenOrte, rel: unknown, experiment: unknown, zwischen: string[], endungen = ['.mnova']): string | null {
  const voll = innerhalb(orte.wurzel, rel)
  if (!voll || !zwischen.length) return null
  const exp = typeof experiment === 'string' ? experiment.split('/').filter((t) => t && t !== '..') : []
  const name = basename(voll).replace(/\.zip$/i, '')
  let istOrdner: boolean
  try {
    istOrdner = statSync(voll).isDirectory()
  } catch {
    return null
  }
  let beste: { pfad: string; zeit: number; z: number } | null = null
  const nimm = (pfad: string, z: number) => {
    try {
      const zeit = statSync(pfad).mtimeMs
      if (!beste || zeit > beste.zeit) beste = { pfad, zeit, z }
    } catch {
      /* inzwischen weg */
    }
  }
  // im Ordner der Messung (und eine Ebene tiefer, z. B. pdata); z: Index des Zwischenordners, -1 in der Nextcloud
  const suche = (o: string, tief: number, z: number) => {
    let liste: Dirent[] = []
    try {
      liste = readdirSync(o, { withFileTypes: true })
    } catch {
      return
    }
    for (const d of liste) {
      if (d.isDirectory() && tief > 0 && !/^\d+$/.test(d.name)) suche(join(o, d.name), tief - 1, z)
      else if (d.isFile() && endungen.includes(extname(d.name).toLowerCase())) nimm(join(o, d.name), z)
    }
  }
  if (istOrdner) suche(join(voll, ...exp), 1, -1)
  else zwischen.forEach((z, i) => suche(join(z, name, ...exp), 1, i))
  // neben der Messung: Name der Messung am Anfang, danach kein Buchstabe und keine Ziffer (ST-260_A_1 nicht zu ST-260_A_10)
  const zuMessung = (n: string) => n.toLowerCase().startsWith(name.toLowerCase()) && !/[a-z0-9]/i.test(n.charAt(name.length))
  try {
    for (const d of readdirSync(dirname(voll), { withFileTypes: true }))
      if (d.isFile() && endungen.includes(extname(d.name).toLowerCase()) && zuMessung(d.name)) nimm(join(dirname(voll), d.name), -1)
  } catch {
    /* Ordner nicht lesbar */
  }
  const b = beste as { pfad: string; zeit: number; z: number } | null
  if (!b || b.z <= 0) return b?.pfad ?? null
  const neu = join(zwischen[0], relative(zwischen[b.z], b.pfad))
  try {
    if (!existsSync(neu)) {
      mkdirSync(dirname(neu), { recursive: true })
      copyFileSync(b.pfad, neu)
    }
    return neu
  } catch {
    return b.pfad
  }
}

// LC-MS-Messung für ein verbundenes Programm (z. B. FreeStyle): Ordner und Dateien wie sie sind; eine ZIP (so liegen
// viele Messungen in MS Data) kann kein solches Programm öffnen (Versuch mit FreeStyle). Daraus wird die
// erste .raw-Datei bzw. der erste .D-Ordner nach <Zwischenordner>\<Name der ZIP> ausgepackt, nur Namen ohne .. oder
// Laufwerk; die ZIP bleibt unverändert.
export function lcmsRohdatei(orte: RohdatenOrte, rel: unknown, zwischen = join(tmpdir(), 'laborbuch-lcms')): { datei: string } | { fehler: string } {
  const voll = innerhalb(orte.wurzel, rel)
  if (!voll) return { fehler: t('Die Daten liegen nicht (mehr) an diesem Ort im Rohdaten-Ordner.') }
  try {
    const st = statSync(voll)
    if (st.isDirectory() || !/\.zip$/i.test(voll)) return { datei: voll }
    if (st.size > ZIP_MAX) return { fehler: t('Die ZIP-Datei ist größer als 500 MB.') }
    const buf = readFileSync(voll)
    const eintraege = zipVerzeichnis(buf).filter((e) => !e.name.includes('__MACOSX'))
    const sicher = (name: string) => !name.startsWith('/') && !name.split('/').some((t) => t === '..' || t.includes(':'))
    const ziel = join(zwischen, basename(voll).replace(/\.zip$/i, ''))
    const auspacken = (liste: ZipEintrag[]) => {
      for (const e of liste) {
        if (e.name.endsWith('/') || !sicher(e.name)) continue
        const pfad = join(ziel, ...e.name.split('/'))
        mkdirSync(dirname(pfad), { recursive: true })
        writeFileSync(pfad, zipLies(buf, e))
      }
    }
    const raw = eintraege.find((e) => /\.(raw|mzml|mzxml)$/i.test(e.name) && !e.name.endsWith('/') && sicher(e.name))
    if (raw) {
      auspacken([raw])
      return { datei: join(ziel, ...raw.name.split('/')) }
    }
    // Agilent: alles unter dem ersten Ordner, der auf .D endet
    const d = eintraege.map((e) => /^(.*?\.d)\//i.exec(e.name)?.[1]).find((x): x is string => !!x && sicher(x))
    if (d) {
      auspacken(eintraege.filter((e) => e.name.startsWith(d + '/')))
      return { datei: join(ziel, ...d.split('/')) }
    }
    return { fehler: t('In der ZIP ist keine Messung (.raw-, .mzML- oder .mzXML-Datei oder .D-Ordner).') }
  } catch (e) {
    return { fehler: t('Die Messung ließ sich nicht öffnen: {fehler}', { fehler: e instanceof Error ? e.message : String(e) }) }
  }
}

// Vorschau einer Agilent-Messung (.D-Ordner, auch in einer ZIP): eine UV-Spur (254 nm, sonst die erste) und der TIC.
// Andere Formate (z. B. Thermo .raw) zeigt nur Chrompotato.
export function leseMsVorschau(orte: RohdatenOrte, rel: unknown): MsVorschau | { fehler: string } {
  const voll = innerhalb(orte.wurzel, rel)
  if (!voll) return { fehler: t('Die Daten liegen nicht (mehr) an diesem Ort im Rohdaten-Ordner.') }
  try {
    const st = statSync(voll)
    let dateien: { name: string; lies: () => Uint8Array }[] = []
    if (st.isDirectory()) {
      const sammle = (ordner: string, tiefe: number) => {
        for (const d of readdirSync(ordner, { withFileTypes: true })) {
          const p = join(ordner, d.name)
          if (d.isDirectory() && tiefe < 2) sammle(p, tiefe + 1)
          else if (d.isFile()) dateien.push({ name: normPfad(relative(voll, p)), lies: () => readFileSync(p) })
        }
      }
      sammle(voll, 0)
    } else if (/\.zip$/i.test(voll)) {
      if (st.size > ZIP_MAX) return { fehler: t('Die ZIP-Datei ist größer als 500 MB.') }
      const buf = readFileSync(voll)
      dateien = zipVerzeichnis(buf).map((e) => ({ name: e.name, lies: () => zipLies(buf, e) }))
    } else return { fehler: t('Vorschau gibt es bisher nur für Agilent-Daten (.D-Ordner, auch als ZIP). Ansehen mit „LC-MS“.') }

    // ein .D-Ordner, falls mehrere darin liegen: in einer Sequenz der mit der Nummer aus dem Namen, nicht der Vorlauf
    const nummer = nummerAusName(normPfad(rel as string).split('/').pop() ?? '')
    const d0 = waehleD(dateien.map((d) => d.name), nummer ? [nummer] : [])
    const imD = dateien.filter((d) => (d0 ? d.name.startsWith(d0 + '/') : true) && !d.name.includes('__MACOSX'))
    const uv: (Spur & { wellenlaenge: number | null; name: string })[] = []
    for (const d of imD.filter((x) => /(^|\/)DAD1[A-Z]?\.ch$/i.test(x.name)).sort((a, b) => a.name.localeCompare(b.name))) {
      try {
        uv.push({ ...leseCh(d.lies()), name: d.name })
      } catch {
        /* andere Fassung, überspringen */
      }
    }
    const ms = imD.find((x) => /(^|\/)MSD1\.MS$/i.test(x.name))
    const tic = ms ? leseTic(ms.lies()) : null
    const spur = uv.find((u) => u.wellenlaenge !== null && Math.round(u.wellenlaenge) === 254) ?? uv[0]
    if (!spur && !tic) return { fehler: t('Keine UV-Spur (DAD1….ch) und kein MS (MSD1.MS) gefunden.') }
    const alle = [spur, tic].filter((x): x is Spur => !!x)
    const tStart = Math.min(...alle.map((s) => s.zeiten[0]))
    const tEnde = Math.max(...alle.map((s) => s.zeiten[s.zeiten.length - 1]))
    const spuren: MsVorschau['spuren'] = []
    if (spur) spuren.push({ name: spur.wellenlaenge ? `UV ${Math.round(spur.wellenlaenge)} nm` : 'UV', punkte: spurVorschau(spur, tStart, tEnde) })
    if (tic) spuren.push({ name: 'TIC', punkte: spurVorschau(tic, tStart, tEnde) })
    return { kopf: d0 ? d0.split('/').pop()! : normPfad(rel as string).split('/').pop()!, tStart, tEnde, spuren }
  } catch (e) {
    return { fehler: t('Die Messung ließ sich nicht lesen: {fehler}', { fehler: e instanceof Error ? e.message : String(e) }) }
  }
}
