// Laborbuch NMR, Rechenkern: aus der Rohmessung (Bruker fid) ein Spektrum, wie in TopSpin oder MestReNova.
// Schritte: Fensterfunktion (exponentiell, Gauß), Nullauffüllung, FFT, Digitalfilter (GRPDLY), Phase (0. und 1. Ordnung,
// automatisch über Entropie), Basislinie (Whittaker), Glätten (Savitzky-Golay), Referenz.
// Alles ohne Oberfläche, damit es sich an echten Messungen gegen TopSpins eigenes Ergebnis (pdata/1/1r) prüfen lässt.
import { jcampParameter } from '../bruker.ts'
import { fft, zweierpotenz } from './fft.ts'
import { brukerGrpdly } from './filter.ts'
import { t } from '../sprache.ts'

export type Messung = {
  titel: string
  kern: string // z. B. 1H, 13C
  loesungsmittel: string
  pulsprogramm: string
  scans: number | null
  datum: string // JJJJ-MM-TT
  sw_hz: number // spektrale Breite
  sfo1_MHz: number // Sendefrequenz (Mitte des Spektrums)
  sf_MHz: number // Bezugsfrequenz für ppm (aus procs, sonst BF1)
  grpdly: number // Verzögerung des Digitalfilters in Punkten (0: unbekannt)
  re: Float64Array // FID, Real- und Imaginärteil
  im: Float64Array
  topspin: Partial<Einstellungen> // was in TopSpin eingestellt war (procs), als Ausgangspunkt
}

export type Fenster = 'keine' | 'exp' | 'gauss'
export type Einstellungen = {
  fenster: Fenster
  lb: number // Linienverbreiterung in Hz (bei gauss negativ wie in TopSpin)
  gb: number // Gauß-Anteil 0 bis 1 (nur gauss)
  si: number // Punkte des Spektrums (komplex), Zweierpotenz
  ph0: number // Phase 0. Ordnung in Grad
  ph1: number // Phase 1. Ordnung in Grad über die ganze Breite, Drehpunkt am linken Rand
  basislinie: 'keine' | 'whittaker' | 'polynom'
  basislinieGlaette: number // λ des Whittaker-Glätters als Zehnerpotenz, z. B. 7
  basislinieOrdnung: number // Ordnung des Polynoms (nur polynom), 1 bis 6
  glaetten: number // 0: aus, sonst halbe Fensterbreite des Savitzky-Golay-Filters in Punkten
  verschiebung: number // Referenz: so viele ppm wird die Achse verschoben
  spiegeln?: boolean // Messung dreht andersherum (anderer Hersteller): Imaginärteil der FID umkehren, das Spektrum liegt dann gespiegelt um die Sendefrequenz
}

export type Spektrum = {
  re: Float64Array // nach Phase, Basislinie und Glätten; Index 0 = linker Rand (höchste ppm)
  im: Float64Array
  ppmLinks: number
  ppmRechts: number
  sf_MHz: number
}

// Suchbereich der automatischen Phase 1. Ordnung in Grad
const GRENZE_PH1 = 120

export const VORGABEN: Einstellungen = { fenster: 'exp', lb: 0.3, gb: 0, si: 65536, ph0: 0, ph1: 0, basislinie: 'keine', basislinieGlaette: 7, basislinieOrdnung: 3, glaetten: 0, verschiebung: 0 }

function zahl(v: string | undefined): number | null {
  const n = Number(v)
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : null
}

// Rohmessung aus acqus und fid (dazu procs für die Bezugsfrequenz und TopSpins Einstellungen)
export function leseMessung(acqus: string, fid: Uint8Array, procs = '', titel = ''): Messung {
  const a = jcampParameter(acqus)
  const p = jcampParameter(procs)
  const td = Number(a.TD)
  const sw = Number(a.SW_H)
  const sfo1 = Number(a.SFO1)
  if (!(td > 0) || !(sw > 0) || !(sfo1 > 0)) throw new Error(t('acqus ist unvollständig (TD, SW_h oder SFO1 fehlt).'))
  // DTYPA 0: 32-Bit-Ganzzahlen, 2: 64-Bit-Gleitkomma; BYTORDA 0: little endian
  const gleitkomma = a.DTYPA === '2'
  const breite = gleitkomma ? 8 : 4
  const klein = a.BYTORDA !== '1'
  const punkte = Math.min(td, Math.floor(fid.byteLength / breite))
  const n = Math.floor(punkte / 2)
  if (n < 16) throw new Error(t('Die fid ist leer.'))
  const dv = new DataView(fid.buffer, fid.byteOffset, fid.byteLength)
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    re[i] = gleitkomma ? dv.getFloat64(2 * i * 8, klein) : dv.getInt32(2 * i * 4, klein)
    im[i] = gleitkomma ? dv.getFloat64((2 * i + 1) * 8, klein) : dv.getInt32((2 * i + 1) * 4, klein)
  }
  const sek = Number(a.DATE)
  const wdw = p.WDW
  const topspin: Partial<Einstellungen> = {}
  if (zahl(p.SI)) topspin.si = zweierpotenz(Number(p.SI))
  if (zahl(p.LB) !== null) topspin.lb = Number(p.LB)
  if (zahl(p.GB) !== null) topspin.gb = Number(p.GB)
  if (wdw === '0') topspin.fenster = 'keine'
  else if (wdw === '1') topspin.fenster = 'exp'
  else if (wdw === '2') topspin.fenster = 'gauss'
  if (zahl(p.PHC0) !== null) topspin.ph0 = Number(p.PHC0)
  if (zahl(p.PHC1) !== null) topspin.ph1 = Number(p.PHC1)
  return {
    titel: titel.trim(),
    kern: (a.NUC1 ?? '').replace(/[<>]/g, ''),
    loesungsmittel: a.SOLVENT ?? '',
    pulsprogramm: a.PULPROG ?? '',
    scans: zahl(a.NS),
    datum: Number.isFinite(sek) && sek > 0 ? new Date(sek * 1000).toISOString().slice(0, 10) : '',
    sw_hz: sw,
    sfo1_MHz: sfo1,
    sf_MHz: zahl(p.SF) ?? zahl(a.BF1) ?? sfo1,
    // ältere Geräte schreiben GRPDLY nicht (oder -1): dann aus der Tabelle nach DECIM und DSPFVS
    grpdly: brukerGrpdly(a.GRPDLY, a.DECIM, a.DSPFVS),
    re,
    im,
    topspin
  }
}

// Fensterfunktion auf die FID; t in Sekunden
export function fensterFunktion(re: Float64Array, im: Float64Array, e: Pick<Einstellungen, 'fenster' | 'lb' | 'gb'>, sw: number): void {
  if (e.fenster === 'keine' || (e.fenster === 'exp' && !e.lb)) return
  const n = re.length
  const aq = n / sw
  const a = Math.PI * e.lb
  // Lorentz-Gauß wie TopSpin (GM): w = exp(-a t - b t²) mit b = -a / (2 GB AQ)
  const b = e.fenster === 'gauss' && e.gb > 0 ? -a / (2 * e.gb * aq) : 0
  for (let k = 0; k < n; k++) {
    const t = k / sw
    const w = Math.exp(-a * t - b * t * t)
    re[k] *= w
    im[k] *= w
  }
}

// Phase anwenden wie TopSpin (PHC0, PHC1): φ(k) = ph0 + ph1 · k / n, Drehpunkt am linken Rand, gedreht um -φ.
// Geprüft an einer echten Messung: mit TopSpins PHC0/PHC1 gleicht das Ergebnis TopSpins 1r (Korrelation 0,997).
export function phase(re: Float64Array, im: Float64Array, ph0: number, ph1: number): void {
  const n = re.length
  for (let k = 0; k < n; k++) {
    const phi = ((ph0 + (ph1 * k) / n) * Math.PI) / 180
    const c = Math.cos(phi)
    const s = Math.sin(phi)
    const r = re[k]
    const i = im[k]
    re[k] = r * c + i * s
    im[k] = -r * s + i * c
  }
}

// FID → Spektrum ohne Phase (Index 0 = höchste Frequenz wie in TopSpin), Digitalfilter schon herausgerechnet
export function transformiere(m: Pick<Messung, 're' | 'im' | 'sw_hz' | 'grpdly'>, e: Pick<Einstellungen, 'fenster' | 'lb' | 'gb' | 'si' | 'spiegeln'>): { re: Float64Array; im: Float64Array } {
  const si = Math.max(zweierpotenz(e.si || m.re.length), zweierpotenz(m.re.length))
  const re = new Float64Array(si)
  const im = new Float64Array(si)
  re.set(m.re)
  im.set(m.im)
  // gespiegelt: konjugierte FID, alles Weitere wie sonst (Digitalfilter, Sortierung)
  if (e.spiegeln) for (let k = 0; k < m.im.length; k++) im[k] = -im[k]
  fensterFunktion(re.subarray(0, m.re.length), im.subarray(0, m.re.length), e, m.sw_hz)
  fft(re, im)
  // umsortieren wie TopSpin: Punkt j liegt bei der Frequenz (si/2 - j) · SW/si, links also die hohe Frequenz, die
  // Mitte (Sendefrequenz) bei si/2 (an echten Messungen geprüft, vorher lag alles einen Punkt daneben); Digitalfilter
  // als lineare Phase über die Frequenz
  const r2 = new Float64Array(si)
  const i2 = new Float64Array(si)
  const h = si / 2
  for (let j = 0; j < si; j++) {
    const q = (h - j + si) % si
    const ks = (si - j) % si
    const phi = (2 * Math.PI * m.grpdly * ks) / si
    const c = Math.cos(phi)
    const s = Math.sin(phi)
    r2[j] = re[q] * c - im[q] * s
    i2[j] = re[q] * s + im[q] * c
  }
  return { re: r2, im: i2 }
}

export function ppmAchse(m: Messung, n: number, verschiebung = 0): { ppmLinks: number; ppmRechts: number } {
  const mitte = ((m.sfo1_MHz - m.sf_MHz) / m.sf_MHz) * 1e6
  const breite = m.sw_hz / m.sf_MHz
  const links = mitte + breite / 2 + verschiebung
  return { ppmLinks: links, ppmRechts: links - (breite * (n - 1)) / n }
}

// alles zusammen
export function verarbeite(m: Messung, e: Einstellungen): Spektrum {
  const { re, im } = transformiere(m, e)
  phase(re, im, e.ph0, e.ph1)
  const b = basislinieVon(re, e)
  if (b) for (let k = 0; k < re.length; k++) re[k] -= b[k]
  const aus = e.glaetten > 0 ? savitzkyGolay(re, e.glaetten) : re
  return { re: aus, im, ...ppmAchse(m, re.length, e.verschiebung), sf_MHz: m.sf_MHz }
}

// Automatische Phase: zwei Verfahren, genommen wird das mit weniger negativer Fläche nach der Basislinie.
// 1. Entropie nach Chen et al. (J. Magn. Reson. 2002, 158, 164): Entropie der ersten Ableitung des Realteils plus
//    Strafe für negative Werte, kleinster Wert mit Nelder-Mead über (ph0, ph1). Gut bei 1H, bei 13C oft ein falsches Tal.
// 2. Phasen der einzelnen Signale: am Gipfel eines Signals ist die Phase genau die, die es rein absorptiv macht; durch
//    diese Phasen eine Gerade (0. und 1. Ordnung), gewichtet mit der Höhe. Gut bei scharfen, getrennten Signalen (13C).
export function autoPhase(re: Float64Array, im: Float64Array, start: [number, number] = [0, 0], protokoll?: (x: string) => void): [number, number] {
  const kandidaten = [phaseEntropie(re, im, start), phaseSignale(re, im)].filter((x): x is [number, number] => !!x)
  if (kandidaten.length === 1) return kandidaten[0]
  // negative Fläche nach Abzug einer glatten Basislinie, auf verdichteten Daten
  const f = Math.max(1, Math.floor(re.length / 8192))
  const n = Math.floor(re.length / f)
  const bewerte = ([p0, p1]: [number, number]) => {
    const r = new Float64Array(n)
    for (let k = 0; k < n; k++)
      for (let j = 0; j < f; j++) {
        const i = k * f + j
        const phi = ((p0 + (p1 * i) / re.length) * Math.PI) / 180
        r[k] += re[i] * Math.cos(phi) + im[i] * Math.sin(phi)
      }
    const b = whittaker(r, 1e5, 0.01, 6)
    let neg = 0
    let pos = 0
    for (let k = 0; k < n; k++) {
      const v = r[k] - b[k]
      if (v < 0) neg += v * v
      else pos += v * v
    }
    return neg / (pos || 1)
  }
  const bewertet = kandidaten.map((k) => ({ k, w: bewerte(k) }))
  protokoll?.(bewertet.map((b) => `${b.k.map((x) => x.toFixed(1)).join('/')}: ${b.w.toExponential(2)}`).join(' | '))
  return bewertet.sort((a, b) => a.w - b.w)[0].k
}

// Verfahren 2: Phase aus den Gipfeln der stärksten Signale (aus dem Betragsspektrum), Gerade über die Frequenz
function phaseSignale(re: Float64Array, im: Float64Array): [number, number] | null {
  const n = re.length
  const betrag = new Float64Array(n)
  for (let k = 0; k < n; k++) betrag[k] = Math.hypot(re[k], im[k])
  // Rauschen aus den Sprüngen von Punkt zu Punkt (Median), unabhängig von einer schiefen oder welligen Basislinie
  const spruenge = new Float64Array(n - 1)
  for (let k = 1; k < n; k++) spruenge[k - 1] = Math.abs(betrag[k] - betrag[k - 1])
  const rausch = Array.from(spruenge).sort((a, b) => a - b)[Math.floor((n - 1) / 2)] || 1
  const spitzen: { k: number; w: number; phi: number }[] = []
  const abstand = Math.max(3, Math.floor(n / 4000))
  for (let k = abstand; k < n - abstand; k++) {
    const v = betrag[k]
    if (v < 30 * rausch) continue
    let gipfel = true
    for (let j = 1; j <= abstand && gipfel; j++) if (betrag[k - j] > v || betrag[k + j] > v) gipfel = false
    if (!gipfel) continue
    // örtliche Basislinie (komplex, Median links und rechts daneben) abziehen: ein Versatz der ganzen Linie, wie ihn
    // 13C-Spektren oft haben, verfälscht sonst die Phase am Gipfel (an einer echten Messung gesehen: 120° daneben)
    const nr: number[] = []
    const ni: number[] = []
    const breit = abstand * 12
    for (let j = abstand * 4; j <= breit; j++) {
      if (k - j >= 0) nr.push(re[k - j]), ni.push(im[k - j])
      if (k + j < n) nr.push(re[k + j]), ni.push(im[k + j])
    }
    const med = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0
    const br = med(nr)
    const bi = med(ni)
    spitzen.push({ k, w: v, phi: (Math.atan2(im[k] - bi, re[k] - br) * 180) / Math.PI })
  }
  if (spitzen.length < 2) return null
  spitzen.sort((a, b) => b.w - a.w)
  const genutzt = spitzen.slice(0, 60)
  // ph1 so, dass die Restphasen am engsten beieinander liegen (Kreismittel), ph0 = deren Mittel
  const dichte = (p1: number) => {
    let c = 0
    let s = 0
    for (const q of genutzt) {
      const psi = ((q.phi - (p1 * q.k) / n) * Math.PI) / 180
      c += q.w * Math.cos(psi)
      s += q.w * Math.sin(psi)
    }
    return { r: Math.hypot(c, s), ph0: (Math.atan2(s, c) * 180) / Math.PI }
  }
  let beste = { p1: 0, r: -1, ph0: 0 }
  // nach dem Herausrechnen des Digitalfilters bleibt die Phase 1. Ordnung klein (an den Messungen des Nutzers: -35° bis +5°)
  for (let p1 = -GRENZE_PH1; p1 <= GRENZE_PH1; p1 += 2) {
    const d = dichte(p1)
    if (d.r > beste.r) beste = { p1, r: d.r, ph0: d.ph0 }
  }
  for (let p1 = beste.p1 - 2; p1 <= beste.p1 + 2; p1 += 0.1) {
    const d = dichte(p1)
    if (d.r > beste.r) beste = { p1, r: d.r, ph0: d.ph0 }
  }
  return [beste.ph0, beste.p1]
}

// Verfahren 1 (Entropie)
function phaseEntropie(reIn: Float64Array, imIn: Float64Array, start: [number, number] = [0, 0]): [number, number] {
  // auf höchstens 8192 Punkte verdichten (Summe benachbarter Punkte), das reicht für die Phase und ist schnell
  const f = Math.max(1, Math.floor(reIn.length / 8192))
  const n = Math.floor(reIn.length / f)
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  for (let k = 0; k < n; k++) {
    for (let j = 0; j < f; j++) {
      re[k] += reIn[k * f + j]
      im[k] += imIn[k * f + j]
    }
  }
  // gleichmäßigen Versatz (komplexer Median) abziehen, sonst zählt er als negative Fläche
  const mr = Array.from(re).sort((a, b) => a - b)[Math.floor(n / 2)]
  const mi = Array.from(im).sort((a, b) => a - b)[Math.floor(n / 2)]
  for (let k = 0; k < n; k++) {
    re[k] -= mr
    im[k] -= mi
  }
  const r = new Float64Array(n)
  const ziel = ([p0, p1]: number[]) => {
    for (let k = 0; k < n; k++) {
      const phi = ((p0 + (p1 * k) / n) * Math.PI) / 180
      r[k] = re[k] * Math.cos(phi) + im[k] * Math.sin(phi)
    }
    let summe = 0
    for (let k = 1; k < n; k++) summe += Math.abs(r[k] - r[k - 1])
    if (!summe) return 0
    let entropie = 0
    let negativ = 0
    for (let k = 1; k < n; k++) {
      const h = Math.abs(r[k] - r[k - 1]) / summe
      if (h > 0) entropie -= h * Math.log(h)
    }
    let gesamt = 0
    for (let k = 0; k < n; k++) gesamt += Math.abs(r[k])
    for (let k = 0; k < n; k++) if (r[k] < 0) negativ += (r[k] / (gesamt || 1)) ** 2
    // große Phase 1. Ordnung nur, wenn sie wirklich viel besser ist
    const ueber = Math.max(0, Math.abs(p1) - GRENZE_PH1)
    return entropie + 1000 * negativ + ueber * ueber * 1e-3
  }
  // erst grob über ph0 (die Entropie hat viele Täler), dann fein mit beiden Phasen
  let beste: [number, number] = [start[0], start[1]]
  let wert = ziel(beste)
  for (let p0 = -180; p0 < 180; p0 += 10) {
    const w = ziel([p0, start[1]])
    if (w < wert) [wert, beste] = [w, [p0, start[1]]]
  }
  const ergebnis = nelderMead(ziel, beste, [10, 30], 300)
  // Entropie kennt kein Vorzeichen: stehen die Signale nach unten, um 180° drehen (sonst bei 13C oft verkehrt). Die
  // Signale findet das Betragsspektrum (hängt nicht von der Phase ab), nicht der Realteil (dort stört die Basislinie)
  for (let k = 0; k < n; k++) {
    const phi = ((ergebnis[0] + (ergebnis[1] * k) / n) * Math.PI) / 180
    r[k] = re[k] * Math.cos(phi) + im[k] * Math.sin(phi)
  }
  const betrag = new Float64Array(n)
  for (let k = 0; k < n; k++) betrag[k] = Math.hypot(re[k], im[k])
  const spitzen: number[] = []
  for (let k = 2; k < n - 2; k++) if (betrag[k] > betrag[k - 1] && betrag[k] >= betrag[k + 1] && betrag[k] > betrag[k - 2] && betrag[k] >= betrag[k + 2]) spitzen.push(k)
  spitzen.sort((a, b) => betrag[b] - betrag[a])
  let summe = 0
  for (const k of spitzen.slice(0, 30)) summe += r[k]
  const p0 = summe < 0 ? ergebnis[0] + 180 : ergebnis[0]
  return [((((p0 + 180) % 360) + 360) % 360) - 180, ergebnis[1]]
}

// Phase so wählen, dass das Spektrum am besten zu TopSpins verarbeitetem Spektrum (1r) passt: so sieht man zuerst
// genau das, was TopSpin gezeigt hat. Nötig, weil ältere TopSpin-Fassungen (2.1, 3.2) in der Automatik Phasenwerte in
// procs ablegen, die sich nicht direkt übertragen lassen (an echten Messungen geprüft: mit der gesuchten Phase
// Korrelation 0,98 bis 0,9999, mit den gespeicherten Werten teils nur 0,75); TopSpin 4.5 passt auch direkt.
export function phaseWie(reIn: Float64Array, imIn: Float64Array, vorbild: ArrayLike<number>): [number, number] {
  const f = Math.max(1, Math.floor(reIn.length / 8192))
  const n = Math.floor(Math.min(reIn.length, vorbild.length) / f)
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  const y = new Float64Array(n)
  for (let k = 0; k < n; k++)
    for (let j = 0; j < f; j++) {
      re[k] += reIn[k * f + j]
      im[k] += imIn[k * f + j]
      y[k] += vorbild[k * f + j]
    }
  let my = 0
  for (let k = 0; k < n; k++) my += y[k]
  my /= n
  let syy = 0
  for (let k = 0; k < n; k++) syy += (y[k] - my) ** 2
  const kor = ([p0, p1]: number[]) => {
    let sx = 0
    let sxx = 0
    let sxy = 0
    for (let k = 0; k < n; k++) {
      const phi = ((p0 + (p1 * k) / n) * Math.PI) / 180
      const x = re[k] * Math.cos(phi) + im[k] * Math.sin(phi)
      sx += x
      sxx += x * x
      sxy += x * (y[k] - my)
    }
    return -sxy / Math.sqrt((sxx - (sx * sx) / n) * syy || 1)
  }
  let beste: [number, number] = [0, 0]
  let wert = kor(beste)
  for (let p1 = -360; p1 <= 360; p1 += 20)
    for (let p0 = -180; p0 < 180; p0 += 15) {
      const w = kor([p0, p1])
      if (w < wert) [wert, beste] = [w, [p0, p1]]
    }
  const e = nelderMead(kor, beste, [5, 10], 300)
  return [((((e[0] + 180) % 360) + 360) % 360) - 180, e[1]]
}

function nelderMead(f: (x: number[]) => number, x0: number[], schritt: number[], runden: number): number[] {
  const d = x0.length
  let punkte = [x0, ...x0.map((_, i) => x0.map((v, j) => (i === j ? v + schritt[i] : v)))].map((x) => ({ x, w: f(x) }))
  for (let r = 0; r < runden; r++) {
    punkte.sort((a, b) => a.w - b.w)
    const schwer = punkte[0].x.map((_, j) => punkte.slice(0, d).reduce((s, p) => s + p.x[j], 0) / d)
    const schlecht = punkte[d]
    const gespiegelt = schwer.map((v, j) => v + (v - schlecht.x[j]))
    const ws = f(gespiegelt)
    if (ws < punkte[0].w) {
      const weiter = schwer.map((v, j) => v + 2 * (v - schlecht.x[j]))
      const ww = f(weiter)
      punkte[d] = ww < ws ? { x: weiter, w: ww } : { x: gespiegelt, w: ws }
    } else if (ws < punkte[d - 1].w) punkte[d] = { x: gespiegelt, w: ws }
    else {
      const zusammen = schwer.map((v, j) => v + 0.5 * (schlecht.x[j] - v))
      const wz = f(zusammen)
      if (wz < schlecht.w) punkte[d] = { x: zusammen, w: wz }
      else punkte = punkte.map((p, i) => (i === 0 ? p : { x: p.x.map((v, j) => punkte[0].x[j] + 0.5 * (v - punkte[0].x[j])), w: 0 })).map((p, i) => (i === 0 ? p : { ...p, w: f(p.x) }))
    }
    if (Math.abs(punkte[d].w - punkte[0].w) < 1e-10) break
  }
  punkte.sort((a, b) => a.w - b.w)
  return punkte[0].x
}

// Basislinie mit dem Whittaker-Glätter (asymmetrische kleinste Quadrate nach Eilers): glatte Kurve, die unter den
// Signalen bleibt; λ groß = steife Linie. Löst je Runde ein fünfbandiges Gleichungssystem.
export function whittaker(y: Float64Array, lambda: number, p = 0.001, runden = 10): Float64Array {
  const n = y.length
  const w = new Float64Array(n).fill(1)
  let z: Float64Array = new Float64Array(n)
  for (let r = 0; r < runden; r++) {
    z = loeseFuenfband(y, w, lambda)
    for (let i = 0; i < n; i++) w[i] = y[i] > z[i] ? p : 1 - p
  }
  return z
}

// Die Basislinie nach den Einstellungen (null: keine Korrektur)
export function basislinieVon(y: Float64Array, e: Pick<Einstellungen, 'basislinie' | 'basislinieGlaette' | 'basislinieOrdnung'>): Float64Array | null {
  if (e.basislinie === 'whittaker') return whittaker(y, 10 ** e.basislinieGlaette)
  if (e.basislinie === 'polynom') return polynomBasis(y, e.basislinieOrdnung)
  return null
}

// Basislinie als Polynom niedriger Ordnung (Wunsch vom 17.11.2026: Einstellungen wie in anderen Programmen, dort
// „Polynomial Fit“ mit der Ordnung 3): ein Polynom, angepasst nur an die signalfreien Punkte. Welche das sind, findet
// es selbst: erst alle Punkte, dann Runde für Runde ohne die, die deutlich über der Kurve liegen (Signale), bis sich
// nichts mehr ändert. Die Streuung dafür kommt nur aus den Punkten unter der Kurve (dort liegt kein Signal). Gerechnet
// wird auf höchstens rund 2000 Stützpunkten (je Stück der Median, unempfindlich gegen einzelne Spitzen) und mit
// Legendre-Polynomen auf [-1, 1], damit das Gleichungssystem auch bei Ordnung 6 gut gestellt bleibt. Steifer als
// Whittaker: folgt breiten Signalen nicht, kann dafür eine wellige Grundlinie nicht ausgleichen.
export function polynomBasis(y: Float64Array, ordnung = 3, runden = 40): Float64Array {
  const n = y.length
  const grad = Math.max(0, Math.min(6, Math.round(ordnung)))
  const aus = new Float64Array(n)
  if (n < 2 * (grad + 1)) return aus
  const stueck = Math.max(1, Math.ceil(n / 2048))
  const m = Math.floor(n / stueck)
  const xs = new Float64Array(m)
  const ys = new Float64Array(m)
  const puffer: number[] = []
  for (let k = 0; k < m; k++) {
    puffer.length = 0
    for (let i = k * stueck; i < (k + 1) * stueck; i++) puffer.push(y[i])
    puffer.sort((a, b) => a - b)
    ys[k] = puffer[Math.floor(puffer.length / 2)]
    xs[k] = n > 1 ? (2 * (k * stueck + (stueck - 1) / 2)) / (n - 1) - 1 : 0
  }
  // Legendre-Polynome P0 … Pgrad an der Stelle x
  const legendre = (x: number, p: number[]) => {
    p[0] = 1
    if (grad >= 1) p[1] = x
    for (let j = 2; j <= grad; j++) p[j] = ((2 * j - 1) * x * p[j - 1] - (j - 1) * p[j - 2]) / j
  }
  const basis: number[][] = []
  for (let k = 0; k < m; k++) {
    const p = new Array<number>(grad + 1)
    legendre(xs[k], p)
    basis.push(p)
  }
  const dabei = new Uint8Array(m).fill(1)
  let c = new Array<number>(grad + 1).fill(0)
  const wert = (k: number) => {
    let s = 0
    for (let j = 0; j <= grad; j++) s += c[j] * basis[k][j]
    return s
  }
  for (let r = 0; r < runden; r++) {
    // kleinste Quadrate über die Punkte, die dabei sind (Normalgleichungen, Gauß mit Zeilentausch)
    const a = Array.from({ length: grad + 1 }, () => new Array<number>(grad + 2).fill(0))
    for (let k = 0; k < m; k++) {
      if (!dabei[k]) continue
      const p = basis[k]
      for (let i = 0; i <= grad; i++) {
        for (let j = 0; j <= grad; j++) a[i][j] += p[i] * p[j]
        a[i][grad + 1] += p[i] * ys[k]
      }
    }
    for (let i = 0; i <= grad; i++) {
      let gross = i
      for (let z = i + 1; z <= grad; z++) if (Math.abs(a[z][i]) > Math.abs(a[gross][i])) gross = z
      ;[a[i], a[gross]] = [a[gross], a[i]]
      if (Math.abs(a[i][i]) < 1e-12) continue
      for (let z = i + 1; z <= grad; z++) {
        const f = a[z][i] / a[i][i]
        for (let j = i; j <= grad + 1; j++) a[z][j] -= f * a[i][j]
      }
    }
    const neu = new Array<number>(grad + 1).fill(0)
    for (let i = grad; i >= 0; i--) {
      let s = a[i][grad + 1]
      for (let j = i + 1; j <= grad; j++) s -= a[i][j] * neu[j]
      neu[i] = Math.abs(a[i][i]) < 1e-12 ? 0 : s / a[i][i]
    }
    c = neu
    // Streuung aus den Punkten unter der Kurve; was mehr als das Doppelte darüber liegt, ist Signal
    let q = 0
    let anzahl = 0
    for (let k = 0; k < m; k++) {
      const d = ys[k] - wert(k)
      if (d < 0) {
        q += d * d
        anzahl++
      }
    }
    const streu = anzahl ? Math.sqrt(q / anzahl) : 0
    let geaendert = false
    let uebrig = 0
    for (let k = 0; k < m; k++) {
      const drin = ys[k] - wert(k) <= 2 * streu ? 1 : 0
      if (drin !== dabei[k]) geaendert = true
      dabei[k] = drin
      uebrig += drin
    }
    if (!geaendert || uebrig < 2 * (grad + 1)) break
  }
  const p = new Array<number>(grad + 1)
  for (let i = 0; i < n; i++) {
    legendre(n > 1 ? (2 * i) / (n - 1) - 1 : 0, p)
    let s = 0
    for (let j = 0; j <= grad; j++) s += c[j] * p[j]
    aus[i] = s
  }
  return aus
}

// (W + λ DᵀD) z = W y mit D zweite Differenzen; symmetrische Fünfbandmatrix, Zerlegung ohne Pivot (positiv definit)
function loeseFuenfband(y: Float64Array, w: Float64Array, lambda: number): Float64Array {
  const n = y.length
  // Diagonalen von DᵀD für zweite Differenzen
  const d0 = new Float64Array(n)
  const d1 = new Float64Array(n)
  const d2 = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const c = i === 0 || i === n - 1 ? 1 : i === 1 || i === n - 2 ? 5 : 6
    d0[i] = w[i] + lambda * c
    if (i < n - 1) d1[i] = lambda * (i === 0 || i === n - 2 ? -2 : -4)
    if (i < n - 2) d2[i] = lambda
  }
  // LDLᵀ-Zerlegung der Bandmatrix
  const dd = new Float64Array(n)
  const l1 = new Float64Array(n)
  const l2 = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    let v = d0[i]
    if (i >= 1) v -= l1[i - 1] * l1[i - 1] * dd[i - 1]
    if (i >= 2) v -= l2[i - 2] * l2[i - 2] * dd[i - 2]
    dd[i] = v
    if (i < n - 1) {
      let u = d1[i]
      if (i >= 1) u -= l1[i - 1] * l2[i - 1] * dd[i - 1]
      l1[i] = u / v
    }
    if (i < n - 2) l2[i] = d2[i] / v
  }
  const z = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    let v = w[i] * y[i]
    if (i >= 1) v -= l1[i - 1] * z[i - 1]
    if (i >= 2) v -= l2[i - 2] * z[i - 2]
    z[i] = v
  }
  for (let i = 0; i < n; i++) z[i] /= dd[i]
  for (let i = n - 1; i >= 0; i--) {
    if (i <= n - 2) z[i] -= l1[i] * z[i + 1]
    if (i <= n - 3) z[i] -= l2[i] * z[i + 2]
  }
  return z
}

// Glätten mit Savitzky-Golay (quadratisch), m = halbe Fensterbreite: Signalform bleibt besser als beim gleitenden Mittel
export function savitzkyGolay(y: Float64Array, m: number): Float64Array {
  const n = y.length
  const aus = new Float64Array(n)
  // Gewichte für quadratische Anpassung: c_j = (3(3m²+3m-1) - 15 j²) / ((2m-1)(2m+1)(2m+3))
  const nenner = (2 * m - 1) * (2 * m + 1) * (2 * m + 3)
  const c: number[] = []
  for (let j = -m; j <= m; j++) c.push((3 * (3 * m * m + 3 * m - 1) - 15 * j * j) / nenner)
  for (let i = 0; i < n; i++) {
    if (i < m || i >= n - m) {
      aus[i] = y[i]
      continue
    }
    let s = 0
    for (let j = -m; j <= m; j++) s += c[j + m] * y[i + j]
    aus[i] = s
  }
  return aus
}
