// Messungen auswerten für Claude (Werkzeuge nmr_auswerten und lcms_auswerten; Auftrag aus der Auswertung der
// Chat-Gespräche, Rückmeldung vom 11.11.2026: „bauen“). Claude schrieb bisher für jede Messung neue Python-Skripte über die
// Shell (Züge von 2 bis 11 min, die meisten Shell-Fehler kamen daher). Jetzt:
// - NMR: verarbeitet und ausgewertet wie im NMR-Fenster der App (shared/nmr: FID, Phase passend zu TopSpins Spektrum
//   oder automatisch, Basislinie, Peaks, Integrale, Multipletts, Bericht); das Bild nach der Vorlage der
//   Arbeitsgruppe zeichnet resources/auswertung/auswertung.py.
// - LC-MS: Lesen, Auswerten und Bilder in auswertung.py (Agilent .D, Thermo .raw), Reinheit nach den Regeln in
//   Gemeinsam/Methoden.md.
// Python läuft als eigener Prozess mit einer Eingabedatei (keine Shell, keine Anführungszeichen-Probleme), Bilder und
// Ergebnis landen in einem eigenen Ordner unter Temp; die Rohdaten werden nur gelesen, eine ZIP höchstens in den
// Zwischenordner von Windows ausgepackt (rohdaten.ts). Nichts geht nach außen.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brukerSpektrum } from '../shared/bruker.ts'
import { autoPhase, leseMessung, phase, phaseWie, ppmAchse, transformiere, VORGABEN, whittaker, type Einstellungen } from '../shared/nmr/verarbeitung.ts'
import { bericht, findePeaks, gipfel, integralBereiche, integriere, LM_SIGNALE, lmSignaleVoll, loesungsmittelText, multiplett, rauschen, type Achse, type Multiplett } from '../shared/nmr/analyse.ts'
import type { NmrRohpaket } from './rohdaten.ts'

// ---------------------------------------------------------------------------------------------------------------
// Python

let skriptOrte: string[] = []
export function setzeAuswertungOrte(orte: (string | null | undefined)[]): void {
  skriptOrte = orte.filter((o): o is string => !!o)
}
export function auswertungSkript(): string | null {
  return skriptOrte.find((o) => existsSync(o)) ?? null
}

type Python = { befehl: string; vorne: string[] }
let gefundenesPython: Python | null | undefined
// python auf dem Pfad, sonst der Starter py; der Platzhalter aus dem Microsoft Store meldet keine Version und zählt nicht
export function findePython(): Python | null {
  if (gefundenesPython !== undefined) return gefundenesPython
  const kandidaten: Python[] = [...(process.env.LABORBUCH_PYTHON ? [{ befehl: process.env.LABORBUCH_PYTHON, vorne: [] }] : []), { befehl: 'python', vorne: [] }, { befehl: 'py', vorne: ['-3'] }, { befehl: 'python3', vorne: [] }]
  // gerade erst installiert (Willkommensfenster): der Suchpfad der laufenden App kennt es noch nicht, deshalb auch
  // der übliche Ort %LOCALAPPDATA%\Programs\Python\Python3xx, neueste Fassung zuerst
  const lokal = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Programs', 'Python') : null
  if (lokal && existsSync(lokal)) {
    try {
      for (const n of readdirSync(lokal).filter((x) => /^Python3\d+/i.test(x)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))) {
        if (existsSync(join(lokal, n, 'python.exe'))) kandidaten.push({ befehl: join(lokal, n, 'python.exe'), vorne: [] })
      }
    } catch {
      /* Ordner nicht lesbar */
    }
  }
  for (const k of kandidaten) {
    try {
      const r = spawnSync(k.befehl, [...k.vorne, '-c', 'import sys; print(sys.version_info[0])'], { encoding: 'utf8', timeout: 20000, windowsHide: true })
      if (r.status === 0 && r.stdout.trim() === '3') return (gefundenesPython = k)
    } catch {
      /* nächster */
    }
  }
  return (gefundenesPython = null)
}

// nach einer Installation neu suchen
export function vergissPython(): void {
  gefundenesPython = undefined
}

export const OHNE_PYTHON =
  'Für die Bilder braucht es Python 3 mit numpy, scipy und matplotlib (für Agilent dazu rainbow-api, für Thermo fisher-py). Python wurde auf diesem Rechner nicht gefunden.'

// eigener Ausgabeordner je Aufruf
export function ausgabeOrdner(stamm: string): string {
  const d = join(tmpdir(), 'laborbuch-auswertung', `${stamm.replace(/[^\w.-]+/g, '_').slice(0, 60)}-${Date.now().toString(36)}`)
  mkdirSync(d, { recursive: true })
  return d
}

export async function rufeAuswertung(eingabe: Record<string, unknown>, aus: string, zeit = 300_000): Promise<Record<string, unknown>> {
  const skript = auswertungSkript()
  if (!skript) throw new Error('Das Auswerteskript der App fehlt (resources/auswertung/auswertung.py).')
  const py = findePython()
  if (!py) throw new Error(OHNE_PYTHON)
  const ein = join(aus, 'eingabe.json')
  writeFileSync(ein, JSON.stringify({ ...eingabe, aus }))
  const r = await new Promise<{ code: number | null; fehler: string }>((fertig) => {
    let fehler = ''
    const p = spawn(py.befehl, [...py.vorne, '-X', 'utf8', skript, ein], { windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8', MPLBACKEND: 'Agg' } })
    const uhr = setTimeout(() => p.kill(), zeit)
    p.stderr.on('data', (d) => (fehler += String(d)))
    p.stdout.on('data', () => undefined)
    p.on('error', (e) => {
      clearTimeout(uhr)
      fertig({ code: -1, fehler: e.message })
    })
    p.on('close', (code) => {
      clearTimeout(uhr)
      fertig({ code, fehler })
    })
  })
  const datei = join(aus, 'ergebnis.json')
  if (existsSync(datei)) {
    const e = JSON.parse(readFileSync(datei, 'utf8')) as Record<string, unknown>
    if (typeof e.fehler === 'string') throw new Error(`Auswertung: ${e.fehler}`)
    return e
  }
  // vor dem Ergebnis abgebrochen, z. B. ein Paket fehlt (das Skript schreibt dann eine Zeile mit fehler)
  const m = /\{"fehler":[\s\S]*?\}/.exec(r.fehler)
  if (m) {
    try {
      throw new Error(String((JSON.parse(m[0]) as { fehler: string }).fehler))
    } catch (e) {
      if (e instanceof SyntaxError) throw new Error(m[0])
      throw e
    }
  }
  throw new Error(`Das Auswerteskript brach ab (Code ${r.code}): ${r.fehler.slice(-600) || 'ohne Meldung'}`)
}

export function bildAus(datei: string): { base64: string; typ: string } | null {
  try {
    return { base64: readFileSync(datei).toString('base64'), typ: 'image/png' }
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------------------------------------------
// LC-MS: erwartete Ionen aus der neutralen Masse

const PROTON = 1.007276
const NATRIUM = 22.989218 // Na⁺ (Atom minus Elektron)
export type Masse = { name: string; mz: number }
export function ionen(l: { name?: unknown; mz?: unknown; masse?: unknown }[], polaritaet: '+' | '-'): Masse[] {
  const aus: Masse[] = []
  for (const x of l.slice(0, 12)) {
    const name = String(x.name ?? '').trim().slice(0, 60)
    const mz = Number(x.mz)
    const m = Number(x.masse)
    if (Number.isFinite(mz) && mz > 0) aus.push({ name: name || `m/z ${mz}`, mz })
    else if (Number.isFinite(m) && m > 0) {
      if (polaritaet === '-') aus.push({ name: `${name} [M−H]⁻`.trim(), mz: m - PROTON })
      else {
        aus.push({ name: `${name} [M+H]⁺`.trim(), mz: m + PROTON }, { name: `${name} [M+Na]⁺`.trim(), mz: m + NATRIUM })
        if (m > 500) aus.push({ name: `${name} [M+2H]²⁺`.trim(), mz: (m + 2 * PROTON) / 2 })
      }
    }
  }
  return aus.map((x) => ({ ...x, mz: Math.round(x.mz * 10000) / 10000 }))
}

// ---------------------------------------------------------------------------------------------------------------
// NMR

export type NmrVorgabe = {
  referenz?: 'loesungsmittel' | 'keine' | number // number: um so viele ppm verschieben
  integrale?: { von: number; bis: number; h?: number }[] // Signale der Verbindung; h: bekannte Zahl der Kerne
  ausschnitte?: { von: number; bis: number }[] // 1H: höchstens zwei vergrößerte Ausschnitte; [] keine
  bereich?: [number, number] // links, rechts in ppm
  signale?: number[] // 13C: Signale der Verbindung (ppm); ohne: alle Peaks außer dem Lösungsmittel
  spiegeln?: boolean // Messung eines anderen Herstellers dreht andersherum: Spektrum um die Sendefrequenz spiegeln
  // Lösungsmittel von Hand statt SOLVENT der Messparameter (Auswertung der Chats vom 19.11.2026, Fund A 3: eine
  // CDCl₃-Probe lief mit dem Parametersatz für CD₃CN, die Referenz landete still auf dem falschen Signal)
  loesungsmittel?: string
}

// Kopplung zum Deuterium (Hz) und Muster der 13C-Restsignale, für die Referenz auf das ganze Muster (am 11.11.2026 nahm
// die höchste Einzellinie des DMSO-Septetts eine Nachbarlinie und verschob das Spektrum um 0,46 ppm)
const MUSTER: Record<string, number[]> = { t: [1, 1, 1], quint: [1, 2, 3, 2, 1], sept: [1, 3, 6, 7, 6, 3, 1] }
const J_CD: Record<string, number> = { DMSO: 21.0, 'DMSO-D6': 21.0, CD3OD: 21.4, MEOD: 21.4, ACETONE: 19.4, 'ACETONE-D6': 19.4, CD3CN: 20.8, CDCL3: 32.0, C6D6: 24.3, CD2CL2: 27.2 }
// Mitte des Musters, das am besten passt (Summe der Linienhöhen, gewichtet wie das Muster), im Fenster ± fenster ppm
function musterMitte(y: ArrayLike<number>, a: Achse, ppm: number, fenster: number, gewichte: number[], abstandPpm: number): number | null {
  const schritt = (a.ppmLinks - a.ppmRechts) / (a.n - 1)
  const wert = (q: number) => {
    const f = (a.ppmLinks - q) / schritt
    const i = Math.floor(f)
    if (i < 0 || i >= a.n - 1) return 0
    return y[i] + (y[i + 1] - y[i]) * (f - i)
  }
  let best: number | null = null
  let bestWert = -Infinity
  const mitte = (gewichte.length - 1) / 2
  for (let c = ppm - fenster; c <= ppm + fenster; c += schritt / 2) {
    let w = 0
    gewichte.forEach((g, k) => (w += g * wert(c + (k - mitte) * abstandPpm)))
    if (w > bestWert) {
      bestWert = w
      best = c
    }
  }
  return bestWert > 0 ? best : null
}
export type NmrBereich = { nr: number; von: number; bis: number; zentrum: number; art: string; j: number[]; wert: number; fremd?: string }
export type NmrErgebnis = {
  kern: string
  mhz: number
  loesungsmittel: string
  verarbeitung: string
  referenz: string
  warnung?: string // Referenz fraglich: das gefundene Signal sieht nicht wie das Restsignal des Lösungsmittels aus
  bereiche: NmrBereich[] // 1H und andere: Integralbereiche (fremd: Lösungsmittel oder Wasser)
  peaks13c: number[] // 13C: Peaks der Verbindung
  vorschlag: boolean // ohne vorgegebene Integrale: automatisch gefunden, Claude wählt aus
  normiert: string
  bericht: string
  bild: Record<string, unknown> // Eingabe für auswertung.py (nmr_bild)
}

const runde = (x: number, n = 3) => Math.round(x * 10 ** n) / 10 ** n

// Form eines ¹H-Restsignals am Gipfel bei ppm: Nebenlinien im Abstand von 1,0 bis 3 Hz auf beiden Seiten, jede
// mindestens 30 % so hoch wie der Gipfel (Quintett 1:2:3:2:1 hat sie mit zwei Dritteln). null: zu grob aufgelöst.
// Untere Grenze 1,0 Hz: ein CD₃OD-Quintett bei 300 MHz hatte 1,44 Hz Abstand (Gegenprobe an 40 Messungen, 23.11.2026).
export function restsignalForm(y: ArrayLike<number>, a: Achse, ppm: number): { nebenlinien: boolean } | null {
  const hzJePunkt = ((a.ppmLinks - a.ppmRechts) * a.sf_MHz) / Math.max(1, a.n - 1)
  if (!(hzJePunkt > 0) || hzJePunkt > 0.5) return null
  const i0 = Math.round(((a.ppmLinks - ppm) / (a.ppmLinks - a.ppmRechts)) * (a.n - 1))
  if (i0 < 1 || i0 >= a.n - 1) return null
  const top = y[i0]
  if (!(top > 0)) return null
  const seite = (richtung: 1 | -1) => {
    const von = Math.max(1, Math.round(1.0 / hzJePunkt))
    const bis = Math.round(3 / hzJePunkt)
    for (let k = von; k <= bis; k++) {
      const i = i0 + richtung * k
      if (i <= 0 || i >= a.n - 1) return false
      if (y[i] >= 0.3 * top && y[i] >= y[i - 1] && y[i] >= y[i + 1]) return true
    }
    return false
  }
  return { nebenlinien: seite(1) && seite(-1) }
}

export function nmrAnalyse(p: NmrRohpaket, v: NmrVorgabe = {}): NmrErgebnis {
  if (p.zweiD) throw new Error('Das ist eine 2D-Messung; ausgewertet werden hier nur 1D-Spektren.')
  const m = leseMessung(p.acqus, p.fid, p.procs, p.titel)
  // Lösungsmittel von Hand: gilt für Referenz, Beschriftung, Bericht; die Antwort nennt beide
  const lmMessung = m.loesungsmittel
  if (v.loesungsmittel) {
    const bekannt = Object.keys(LM_SIGNALE)
    if (!LM_SIGNALE[v.loesungsmittel.trim().toUpperCase()]) throw new Error(`Unbekanntes Lösungsmittel „${v.loesungsmittel}“; bekannt: ${bekannt.join(', ')}`)
    m.loesungsmittel = v.loesungsmittel.trim()
  }
  const lmHinweis = v.loesungsmittel && v.loesungsmittel.trim().toUpperCase() !== lmMessung.toUpperCase() ? `; Lösungsmittel von Hand: ${loesungsmittelText(m.loesungsmittel)} (Messparameter: ${loesungsmittelText(lmMessung) || 'keins'})` : ''
  // wie das NMR-Fenster: TopSpins Einstellungen, Phase passend zu TopSpins Spektrum (wenn da), sonst automatisch;
  // Basislinie (Whittaker) an
  let r1: Float32Array | null = null
  try {
    r1 = p.r1 && p.procs ? brukerSpektrum(p.procs, p.acqus, p.r1).werte : null
  } catch {
    r1 = null
  }
  const e: Einstellungen = { ...VORGABEN, ...m.topspin, basislinie: 'whittaker', ph0: 0, ph1: 0, verschiebung: 0, glaetten: 0, ...(v.spiegeln ? { spiegeln: true } : {}) }
  if (m.kern === '13C' && !m.topspin.lb) e.lb = 1
  // gespiegelt passt das Spektrum aus der Datei nicht mehr als Vorbild für die Phase
  if (v.spiegeln) r1 = null
  const tr = transformiere(m, r1 ? { ...e, si: r1.length } : e)
  const [p0, p1] = r1 ? phaseWie(tr.re, tr.im, r1) : autoPhase(tr.re, tr.im)
  const re = new Float64Array(tr.re)
  const im = new Float64Array(tr.im)
  phase(re, im, p0, p1)
  const b = whittaker(re, 10 ** e.basislinieGlaette)
  const y = re.map((x, i) => x - b[i])
  const verarbeitung = `FID${v.spiegeln ? ' (gespiegelt)' : ''}, Fenster ${e.fenster} ${e.lb} Hz, ${y.length} Punkte, Phase ${runde(p0, 1)}°/${runde(p1, 1)}° (${r1 ? (p.fremd ? 'passend zum Spektrum aus der Datei' : 'passend zu TopSpins Spektrum') : 'automatisch'}), Basislinie Whittaker`
  // Referenz: auf das Restsignal des Lösungsmittels (dessen höchste Linie)
  const lm = lmSignaleVoll(m.loesungsmittel, m.kern)
  let a: Achse = { ...ppmAchse(m, y.length, 0), n: y.length, sf_MHz: m.sf_MHz }
  let verschiebung = 0
  let referenz = 'nicht nachreferenziert'
  let warnung: string | undefined
  // was Claude bei einer fraglichen Referenz tun soll: liegt die ganze Achse verschoben (Probe mit dem Parametersatz eines
  // anderen Lösungsmittels, in Fund A 3 um 5,3 ppm), findet auch das richtige Lösungsmittel nichts in der Nähe
  const ratschlag = v.loesungsmittel
    ? 'Liegt die ganze Achse verschoben (Parametersatz eines anderen Lösungsmittels), das Restsignal am Bild suchen und die Verschiebung mit referenz (ppm) angeben.'
    : 'Stimmt das Lösungsmittel der Messparameter? Sonst mit loesungsmittel angeben; liegt die ganze Achse verschoben, die Verschiebung mit referenz (ppm). Bild prüfen.'
  if (typeof v.referenz === 'number' && Number.isFinite(v.referenz)) {
    verschiebung = v.referenz
    referenz = `von Hand um ${runde(verschiebung)} ppm verschoben`
  } else if (v.referenz !== 'keine') {
    const ziel = lm.find((s) => !s.wasser)
    const muster = ziel && m.kern === '13C' ? MUSTER[ziel.art] : undefined
    const jcd = J_CD[m.loesungsmittel.toUpperCase()]
    const gefunden = !ziel ? null : muster && jcd ? musterMitte(y, a, ziel.ppm, 1, muster, jcd / m.sf_MHz) : (gipfel(y, a, ziel.ppm, m.kern === '13C' ? 1 : 0.08)?.ppm ?? null)
    if (ziel && gefunden !== null && Math.abs(gefunden - ziel.ppm) < (m.kern === '13C' ? 1.5 : 0.15)) {
      verschiebung = ziel.ppm - gefunden
      referenz = `auf das Restsignal von ${loesungsmittelText(m.loesungsmittel)} bei ${ziel.ppm} ppm (${muster && jcd ? 'Mitte des ganzen Musters ' : ''}gefunden bei ${runde(gefunden)}, verschoben um ${runde(verschiebung)} ppm)`
      // ¹H: passt die Form? Restsignale wie CHD₂ (DMSO, CD₃OD, CD₃CN, Aceton) sind Quintette mit J(H,D) um 2 Hz, CHCl₃
      // ist ein Singulett. Fehlen die Nebenlinien beim Quintett oder sind sie beim Singulett da, ist es vermutlich ein
      // anderes Signal (Fund A 3: CHCl₃ als CD₃CN genommen)
      if (m.kern === '1H') {
        const form = restsignalForm(y, a, gefunden)
        const erwartet = ziel.art === 'quint' ? 'Quintett' : ziel.art === 's' ? 'Singulett' : null
        if (form && erwartet && ((erwartet === 'Quintett' && !form.nebenlinien) || (erwartet === 'Singulett' && form.nebenlinien)))
          warnung = `Das Signal bei ${runde(gefunden)} ppm sieht nicht wie das Restsignal von ${loesungsmittelText(m.loesungsmittel)} aus (erwartet ${erwartet}, gefunden ${form.nebenlinien ? 'mit Nebenlinien im Abstand von etwa 2 Hz' : 'ohne Nebenlinien'}). ${ratschlag}`
      }
      // ¹³C: das Restsignal des Lösungsmittels ist meist eines der größten Signale. Ist das gefundene Muster klein
      // (unter 15 % des größten Signals), ist es vermutlich nicht das Lösungsmittel (an der echten Messung aus Fund A 3:
      // „Mitte des Musters“ bei 2,09 ppm im leeren Bereich, das CDCl₃-Triplett lag woanders)
      if (m.kern === '13C') {
        const breite = muster && jcd ? ((muster.length / 2 + 1) * jcd) / m.sf_MHz : 0.3
        const g = gipfel(y, a, gefunden, breite)
        const groesstes = findePeaks(y, a, { schwelle: 8, prominenz: 8 }).reduce((h, p) => Math.max(h, p.hoehe), 0)
        if (groesstes > 0 && (!g || g.hoehe < 0.15 * groesstes))
          warnung = `Das Muster bei ${runde(gefunden)} ppm ist klein (${g ? Math.round((100 * g.hoehe) / groesstes) : 0} % des größten Signals); das Restsignal von ${loesungsmittelText(m.loesungsmittel)} ist im ¹³C sonst eines der größten Signale. ${ratschlag}`
      }
    } else referenz = ziel ? `Restsignal von ${loesungsmittelText(m.loesungsmittel)} bei ${ziel.ppm} ppm nicht gefunden, nicht nachreferenziert` : 'kein bekanntes Lösungsmittelsignal, nicht nachreferenziert'
  }
  referenz += lmHinweis
  a = { ...ppmAchse(m, y.length, verschiebung), n: y.length, sf_MHz: m.sf_MHz }
  const ppm = (i: number) => a.ppmLinks - (i * (a.ppmLinks - a.ppmRechts)) / (a.n - 1)
  // Namen ohne tiefgestellte Zeichen (Arial hat sie nicht; das Bild setzt die Ziffern selbst tief)
  const lmName = (s: { wasser?: boolean }) => (s.wasser ? (/D2O/i.test(m.loesungsmittel) ? 'HDO' : 'H2O') : loesungsmittelText(m.loesungsmittel).replace(/[₀-₉]/g, (z) => String(z.charCodeAt(0) - 0x2080)))
  // Lösungsmittel und Wasser, die im Spektrum zu sehen sind: nur mit Namen beschriften. Wasser wandert mit Temperatur,
  // Konzentration und pH (am 11.11.2026 in DMSO-d₆ bei 3,21 statt 3,33): breiteres Fenster
  // im Fenster findet sich sonst immer ein Rauschgipfel oder eine Abbruchwelle (im Test 0,1 % des größten Signals)
  const rausch = rauschen(y)
  const yMax = y.reduce((t, x) => Math.max(t, x), 0)
  const lmDa = lm
    .map((s) => ({ s, g: gipfel(y, a, s.ppm, m.kern === '13C' ? 0.6 : s.wasser ? 0.25 : 0.06) }))
    // der Gipfel muss im Fenster liegen (sonst ist es die Flanke eines anderen Signals: im Test lief es vom Wasser ins Triplett)
    .filter((x) => x.g && Math.abs(x.g.ppm - x.s.ppm) <= (m.kern === '13C' ? 0.6 : x.s.wasser ? 0.25 : 0.06) && x.g.hoehe > Math.max(10 * rausch, 0.005 * yMax))
    .map((x) => ({ ppm: runde(x.g!.ppm), name: lmName(x.s) }))
  let bereiche: NmrBereich[] = []
  let peaks13c: number[] = []
  let normiert = ''
  let txt = ''
  const vorschlag = !v.integrale?.length
  if (m.kern === '13C') {
    // ohne Angabe alle Peaks ab 8 · Rauschen außer Lösungsmittel und Rand (dort Artefakte der Verarbeitung); mit
    // signale nur diese, auf den nächsten Peak gesetzt
    const alle = findePeaks(y, a, { schwelle: 8, prominenz: 8 }).filter((x) => x.ppm < ppm(0) - 3 && x.ppm > ppm(a.n - 1) + 3)
    peaks13c = v.signale?.length
      ? v.signale.map((z) => {
          const nah = alle.filter((x) => Math.abs(x.ppm - z) < 0.3).sort((p, q) => Math.abs(p.ppm - z) - Math.abs(q.ppm - z))[0]
          return runde(nah ? nah.ppm : z, 2)
        })
      : alle.map((x) => runde(x.ppm, 2)).filter((x) => !lm.some((s) => Math.abs(s.ppm - x) < 1.2))
    txt = bericht('13C', m.sf_MHz, m.loesungsmittel, peaks13c.map((z) => ({ von: z, bis: z, zentrum: z, art: 's', j: [], h: 0, peaks: [] }) as Multiplett))
  } else {
    const roh = v.integrale?.length
      ? v.integrale.map((x) => ({ von: Math.max(x.von, x.bis), bis: Math.min(x.von, x.bis), h: x.h }))
      : integralBereiche(y, a, findePeaks(y, a, { prominenz: 6 })).map((x) => ({ ...x, h: undefined as number | undefined }))
    let mit = roh.map((x) => {
      const mu = multiplett(y, a, { von: x.von, bis: x.bis })
      const fremd = vorschlag ? (lmDa.find((s) => s.ppm <= x.von + 0.01 && s.ppm >= x.bis - 0.01)?.name ?? (lm.find((s) => s.ppm <= x.von + 0.02 && s.ppm >= x.bis - 0.02) ? lmName(lm.find((s) => s.ppm <= x.von + 0.02 && s.ppm >= x.bis - 0.02)!) : undefined)) : undefined
      return { x, mu, flaeche: integriere(y, a, x), fremd }
    })
    // Vorschlag: winzige Bereiche (unter 0,3 % der Fläche) weglassen, das ist meist Rauschen oder Spuren
    let weg = 0
    if (vorschlag) {
      const summe = mit.filter((z) => !z.fremd && z.flaeche > 0).reduce((t, z) => t + z.flaeche, 0)
      const vorher = mit.length
      mit = mit.filter((z) => z.fremd || z.flaeche >= 0.003 * summe)
      weg = vorher - mit.length
    }
    const nummeriert = mit.map((z, k) => ({ ...z, nr: k + 1 }))
    const eigene = nummeriert.filter((z) => !z.fremd && z.flaeche > 0)
    const bezug = eigene.find((z) => z.x.h && z.x.h > 0)
    const summe = eigene.reduce((t, z) => t + z.flaeche, 0) || 1
    // ohne vorgegebene Bereiche: Anteile in Prozent (die Kernzahlen kommen erst mit der Auswahl); sonst auf die
    // vorgegebene Kernzahl, ohne sie auf den kleinsten Bereich = 1
    const faktor = bezug ? bezug.x.h! / bezug.flaeche : vorschlag ? 100 / summe : eigene.length ? 1 / Math.min(...eigene.map((z) => z.flaeche)) : 1
    normiert = bezug
      ? `normiert auf Bereich ${bezug.nr} = ${bezug.x.h}`
      : vorschlag
        ? `Vorschlag: Werte in Prozent der Fläche aller Bereiche außer Lösungsmittel und Wasser${weg ? `; ${weg} winzige Bereiche (unter 0,3 %) weggelassen` : ''}`
        : 'normiert auf den kleinsten Bereich = 1 (keine Kernzahl vorgegeben)'
    bereiche = nummeriert.map((z) => ({ nr: z.nr, von: runde(z.x.von), bis: runde(z.x.bis), zentrum: runde(z.mu.zentrum), art: z.mu.art, j: z.mu.j, wert: runde(z.flaeche * faktor, 2), ...(z.fremd ? { fremd: z.fremd } : {}) }))
    txt = vorschlag ? '' : bericht(m.kern, m.sf_MHz, m.loesungsmittel, nummeriert.filter((z) => !z.fremd).map((z) => ({ ...z.mu, h: z.flaeche * faktor })))
  }
  // Bereich des Bilds: 1H mindestens 11 bis −1, 13C 220 bis −5, sonst um die Signale
  const sig = m.kern === '13C' ? peaks13c : bereiche.flatMap((x) => [x.von, x.bis])
  const hoechst = sig.length ? Math.max(...sig) : ppm(0)
  const tiefst = sig.length ? Math.min(...sig) : ppm(a.n - 1)
  const bereich: [number, number] = v.bereich
    ? [Math.max(...v.bereich), Math.min(...v.bereich)]
    : m.kern === '1H'
      ? [Math.max(11, Math.ceil(hoechst + 0.5)), Math.min(-1, Math.floor(tiefst - 0.5))]
      : m.kern === '13C'
        ? [Math.max(220, Math.ceil(hoechst + 5)), Math.min(-5, Math.floor(tiefst - 5))]
        : [Math.min(ppm(0), hoechst + 10), Math.max(ppm(a.n - 1), tiefst - 10)]
  // Ausschnitte (1H): Gruppen eng beieinander liegender Bereiche, höchstens zwei, je höchstens 1,5 ppm breit
  const eigene = bereiche.filter((x) => !x.fremd)
  let ausschnitte = v.ausschnitte?.slice(0, 2).map((x) => ({ von: Math.max(x.von, x.bis), bis: Math.min(x.von, x.bis) }))
  if (!ausschnitte && m.kern === '1H') {
    const gruppen: NmrBereich[][] = []
    for (const x of [...eigene].sort((p, q) => q.von - p.von)) {
      const g = gruppen[gruppen.length - 1]
      if (g && g[g.length - 1].bis - x.von < 0.3 && g[0].von - x.bis <= 1.5) g.push(x)
      else gruppen.push([x])
    }
    ausschnitte = gruppen
      .filter((g) => g.length >= 2)
      .sort((p, q) => q.length - p.length)
      .slice(0, 2)
      .map((g) => ({ von: runde(g[0].von + 0.08, 2), bis: runde(g[g.length - 1].bis - 0.08, 2) }))
      .sort((p, q) => q.von - p.von)
  }
  // Daten fürs Bild: nur der gezeigte Bereich, auf höchstens 65536 Punkte
  const i0 = Math.max(0, Math.round(((a.ppmLinks - bereich[0]) / (a.ppmLinks - a.ppmRechts)) * (a.n - 1)))
  const i1 = Math.min(a.n - 1, Math.round(((a.ppmLinks - bereich[1]) / (a.ppmLinks - a.ppmRechts)) * (a.n - 1)))
  const schritt = Math.max(1, Math.ceil((i1 - i0 + 1) / 65536))
  const xs: number[] = []
  const ys: number[] = []
  for (let i = i0; i <= i1; i += schritt) {
    xs.push(runde(ppm(i), 5))
    ys.push(Number(y[i].toPrecision(6)))
  }
  const peaksBild = m.kern === '13C' ? peaks13c : eigene.flatMap((x) => multiplett(y, a, { von: x.von, bis: x.bis }).peaks.map((q) => runde(q.ppm, 3)))
  // Höhe des Bilds: überragt Lösungsmittel oder Wasser die Verbindung um mehr als das Doppelte, richtet sich die Skala
  // nach der Verbindung, das Lösungsmittel wird oben gekürzt und so beschriftet (sonst sah man im 13C nur das Septett)
  const hoehe = (von: number, bis: number) => {
    let h = 0
    for (let i = 0; i < a.n; i++) {
      const q = ppm(i)
      if (q <= von && q >= bis) h = Math.max(h, y[i])
    }
    return h
  }
  const hVerbindung = Math.max(0, ...(m.kern === '13C' ? peaks13c.map((z) => hoehe(z + 0.05, z - 0.05)) : eigene.map((x) => hoehe(x.von, x.bis))))
  const hFremd = Math.max(0, ...lmDa.map((x) => hoehe(x.ppm + (m.kern === '13C' ? 1.2 : 0.06), x.ppm - (m.kern === '13C' ? 1.2 : 0.06))))
  const gekuerzt = hVerbindung > 0 && hFremd > 2 * hVerbindung
  // was in einem Bereich der Verbindung liegt, ist kein Lösungsmittel
  const lmBild = lmDa.filter((x) => vorschlag || !eigene.some((r) => x.ppm <= r.von && x.ppm >= r.bis)).map((x) => ({ ...x, name: gekuerzt && hoehe(x.ppm + 0.06, x.ppm - 0.06) > 1.15 * hVerbindung ? `${x.name} (gekürzt)` : x.name }))
  return {
    kern: m.kern,
    mhz: Math.round(m.sf_MHz),
    loesungsmittel: m.loesungsmittel,
    verarbeitung,
    referenz,
    ...(warnung ? { warnung } : {}),
    bereiche,
    peaks13c,
    vorschlag,
    normiert,
    bericht: txt,
    bild: {
      art: 'nmr_bild',
      kopf: `${m.kern} NMR (${Math.round(m.sf_MHz)} MHz, ${lmName({})})`, // Kopfzeile oben links (Feinschliff 12.11.2026)
      kern: m.kern,
      x: xs,
      y: ys,
      bereich,
      // im Vorschlag tragen die Klammern die Nummern der Bereiche statt der Werte
      integrale: m.kern === '13C' ? [] : eigene.map((x) => ({ von: x.von, bis: x.bis, wert: x.wert, ...(vorschlag ? { text: `#${x.nr}` } : {}) })),
      peaks: peaksBild,
      lm: lmBild,
      ...(gekuerzt ? { oben: Number((1.15 * hVerbindung).toPrecision(6)) } : {}),
      ausschnitte: ausschnitte ?? []
    }
  }
}
