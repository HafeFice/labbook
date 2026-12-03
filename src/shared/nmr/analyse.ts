// Laborbuch NMR, Auswertung: Rauschen, Peaks, Integrale, Multipletts und der Bericht für die Beschreibung, im Stil
// von ACS-Zeitschriften ("¹H NMR (300 MHz, CDCl₃) δ 7.26 (d, J = 8.4 Hz, 2H), …").
// Alles auf dem fertig verarbeiteten Realteil (Index 0 = linker Rand, höchste ppm); ppm(i) = links - i · schritt.

export type Achse = { ppmLinks: number; ppmRechts: number; n: number; sf_MHz: number }
export type Peak = { ppm: number; hoehe: number; i: number }
export type Bereich = { von: number; bis: number } // ppm, von > bis (links nach rechts)
export type Integral = Bereich & { wert: number } // Fläche in Einheiten des Spektrums · ppm
export type Art = 's' | 'd' | 't' | 'q' | 'p' | 'dd' | 'dt' | 'td' | 'ddd' | 'm'
export type Multiplett = Bereich & { zentrum: number; art: Art; j: number[]; h: number; peaks: Peak[] }

const schritt = (a: Achse) => (a.ppmLinks - a.ppmRechts) / (a.n - 1)
export const ppmVon = (a: Achse, i: number) => a.ppmLinks - i * schritt(a)
export const indexVon = (a: Achse, ppm: number) => Math.round((a.ppmLinks - ppm) / schritt(a))

// Rauschen (Standardabweichung) wie in TopSpin und MestReNova aus signalfreien Stücken: das Spektrum in 64 Stücke
// teilen, in jedem eine Gerade abziehen, die Streuung nehmen; das ruhigste Viertel der Stücke zählt. (Aus den Sprüngen
// von Punkt zu Punkt ginge es nur bei unabhängigen Punkten; nach Nullauffüllen und Linienverbreiterung sind
// Nachbarpunkte verbunden, das Rauschen erschien an einer echten Messung viel zu klein.)
export function rauschen(y: ArrayLike<number>): number {
  const stuecke = 64
  const laenge = Math.floor(y.length / stuecke)
  if (laenge < 8) {
    const d: number[] = []
    for (let i = 1; i < y.length; i++) d.push(Math.abs(y[i] - y[i - 1]))
    d.sort((a, b) => a - b)
    return (d[Math.floor(d.length / 2)] ?? 0) / (0.6745 * Math.SQRT2) || 1
  }
  const streu: number[] = []
  for (let s = 0; s < stuecke; s++) {
    const i0 = s * laenge
    // Gerade durch das Stück (kleinste Quadrate)
    let sx = 0
    let sy = 0
    let sxx = 0
    let sxy = 0
    for (let k = 0; k < laenge; k++) {
      const v = y[i0 + k]
      sx += k
      sy += v
      sxx += k * k
      sxy += k * v
    }
    const steig = (laenge * sxy - sx * sy) / (laenge * sxx - sx * sx || 1)
    const ab = (sy - steig * sx) / laenge
    let q = 0
    for (let k = 0; k < laenge; k++) q += (y[i0 + k] - ab - steig * k) ** 2
    streu.push(Math.sqrt(q / laenge))
  }
  streu.sort((a, b) => a - b)
  const ruhig = streu.slice(0, Math.max(1, Math.floor(stuecke / 4)))
  return ruhig[Math.floor(ruhig.length / 2)] || 1
}

// Peaks: örtliche Maxima über schwelle · Rauschen (und über anteil · größter Peak), Lage per Parabel durch drei Punkte.
// Maxima näher als abstandHz zusammen sind einer (Rauschen auf dem flachen Gipfel einer Linie macht sonst mehrere).
// prominenz: der Peak muss so viele Rauschen aus seinen Tälern herausragen (siehe prominenzVon); sonst zählen
// Rauschwellen auf breiten Signalen und auf den Flanken großer Peaks mit (an einer echten Messung 876 Peaks, davon 20
// mit Prominenz ab 6 · Rauschen, alle übrigen unter 5; in einer scharfen Messung fielen von 54 nur zwei Schultern weg).
export function findePeaks(y: ArrayLike<number>, a: Achse, o: { schwelle?: number; anteil?: number; von?: number; bis?: number; abstandHz?: number; prominenz?: number } = {}): Peak[] {
  const s = rauschen(y)
  const i0 = Math.max(1, o.von === undefined ? 1 : indexVon(a, o.von))
  const i1 = Math.min(y.length - 2, o.bis === undefined ? y.length - 2 : indexVon(a, o.bis))
  let groesster = 0
  for (let i = i0; i <= i1; i++) groesster = Math.max(groesster, y[i])
  const grenze = Math.max((o.schwelle ?? 10) * s, (o.anteil ?? 0.005) * groesster)
  const peaks: Peak[] = []
  for (let i = i0; i <= i1; i++) {
    const v = y[i]
    if (v < grenze || v <= y[i - 1] || v < y[i + 1]) continue
    // Parabel durch die Nachbarn: Versatz des Gipfels in Punkten
    const nenner = y[i - 1] - 2 * v + y[i + 1]
    const d = nenner ? (0.5 * (y[i - 1] - y[i + 1])) / nenner : 0
    const p = { ppm: ppmVon(a, i + d), hoehe: v - 0.25 * (y[i - 1] - y[i + 1]) * d, i }
    const vorher = peaks[peaks.length - 1]
    if (vorher && (vorher.ppm - p.ppm) * a.sf_MHz < (o.abstandHz ?? 0.25)) {
      if (p.hoehe > vorher.hoehe) peaks[peaks.length - 1] = p
    } else peaks.push(p)
  }
  return o.prominenz ? peaks.filter((p) => prominenzVon(y, p.i) >= o.prominenz! * s) : peaks
}

// Prominenz wie bei Bergen: Höhe über dem höheren der beiden Täler, die man links und rechts bis zum nächsten höheren
// Punkt (oder bis zum Rand) durchquert
export function prominenzVon(y: ArrayLike<number>, i: number): number {
  const v = y[i]
  let tiefL = v
  let l = i
  while (l > 0 && y[l - 1] <= v) tiefL = Math.min(tiefL, y[--l])
  let tiefR = v
  let r = i
  while (r < y.length - 1 && y[r + 1] <= v) tiefR = Math.min(tiefR, y[++r])
  // am Rand ohne höheren Punkt zählt nur das andere Tal (wie beim höchsten Berg)
  const links = l > 0 ? tiefL : -Infinity
  const rechts = r < y.length - 1 ? tiefR : -Infinity
  const tal = Math.max(links, rechts)
  return v - (tal === -Infinity ? Math.min(tiefL, tiefR) : tal)
}

// Spitze des Peaks an einer Stelle (Lösungsmittel-Werkzeug L; Wunsch: auf den höchsten Teil des Peaks eichen):
// höchster Punkt im Fenster ± fenster ppm, von dort bergauf bis zum Gipfel (ragt der Peak über das Fenster hinaus,
// höchstens viermal die Fensterbreite weit), Lage und Höhe per Parabel durch drei Punkte wie bei findePeaks
export function gipfel(y: ArrayLike<number>, a: Achse, ppm: number, fenster: number): Peak | null {
  const n = y.length
  if (n < 3) return null
  const breite = Math.max(1, Math.round(fenster / schritt(a)))
  const mitte = indexVon(a, ppm)
  const i0 = Math.max(1, mitte - breite)
  const i1 = Math.min(n - 2, mitte + breite)
  if (i1 < i0) return null
  let i = i0
  for (let k = i0; k <= i1; k++) if (y[k] > y[i]) i = k
  for (let k = 0; k < 4 * breite; k++) {
    if (i > 1 && y[i - 1] > y[i]) i--
    else if (i < n - 2 && y[i + 1] > y[i]) i++
    else break
  }
  const nenner = y[i - 1] - 2 * y[i] + y[i + 1]
  const d = nenner ? (0.5 * (y[i - 1] - y[i + 1])) / nenner : 0
  return { ppm: ppmVon(a, i + d), hoehe: y[i] - 0.25 * (y[i - 1] - y[i + 1]) * d, i }
}

// Fläche zwischen zwei ppm-Werten (Summe · Punktabstand)
export function integriere(y: ArrayLike<number>, a: Achse, b: Bereich): number {
  const i0 = Math.max(0, indexVon(a, Math.max(b.von, b.bis)))
  const i1 = Math.min(y.length - 1, indexVon(a, Math.min(b.von, b.bis)))
  let s = 0
  for (let i = i0; i <= i1; i++) s += y[i]
  return s * schritt(a)
}

// Bereiche automatisch: Peaks, die näher als luecke Hz beieinander liegen, gehören zusammen; dazu rand Hz zu beiden
// Seiten (die Flanken einer Lorentzlinie tragen viel zur Fläche bei)
export function autoBereiche(peaks: Peak[], a: Achse, luecke = 12, rand = 6): Bereich[] {
  const sortiert = [...peaks].sort((p, q) => q.ppm - p.ppm)
  const hz = (p: number) => p / a.sf_MHz
  const aus: Bereich[] = []
  for (const p of sortiert) {
    const letzter = aus[aus.length - 1]
    if (letzter && letzter.bis - p.ppm < hz(luecke)) letzter.bis = p.ppm - hz(rand)
    else aus.push({ von: p.ppm + hz(rand), bis: p.ppm - hz(rand) })
  }
  return aus
}

// Bereiche für die automatische Integration: wie autoBereiche, aber zusätzlich dort geteilt, wo das Spektrum zwischen
// zwei Peaks zur Grundlinie zurückkehrt (unter grenze · Rauschen); sonst verbinden kleine Spitzen aus dem Rauschen
// getrennte Multipletts zu einem Bereich. Umgekehrt trennt autoBereiche Multipletts, zwischen denen die Linie nicht
// ganz zur Grundlinie kommt (breite Buckel, Fett). Geteilt wird, wo eine der beiden Regeln teilt (an echten Messungen
// verglichen; jede allein lag bei einigen falsch).
export function integralBereiche(y: ArrayLike<number>, a: Achse, peaks: Peak[], o: { grenze?: number; luecke?: number; rand?: number } = {}): Bereich[] {
  const grenze = (o.grenze ?? 3) * rauschen(y)
  const hz = (p: number) => p / a.sf_MHz
  // Stücke über der Grenze, die einen Peak enthalten
  const signal: Bereich[] = []
  for (const p of [...peaks].sort((p, q) => q.ppm - p.ppm)) {
    if (signal.length && p.ppm >= signal[signal.length - 1].bis) continue
    let i0 = p.i
    let i1 = p.i
    while (i0 > 0 && y[i0 - 1] > grenze) i0--
    while (i1 < y.length - 1 && y[i1 + 1] > grenze) i1++
    signal.push({ von: ppmVon(a, i0) + hz(1), bis: ppmVon(a, i1) - hz(1) })
  }
  const aus: Bereich[] = []
  for (const b of autoBereiche(peaks, a, o.luecke, o.rand))
    for (const s of signal) {
      const von = Math.min(b.von, s.von)
      const bis = Math.max(b.bis, s.bis)
      if (von > bis) aus.push({ von, bis })
    }
  return aus
}

// Multiplett in einem Bereich: Linien sind Peaks, die deutlich aus ihren Tälern herausragen (Prominenz wie bei Bergen:
// Höhe über dem höheren der beiden Täler zu den Nachbarn, mindestens 5 % der höchsten Linie und 8 · Rauschen);
// Art aus Zahl, Abständen und Höhen
export function multiplett(y: ArrayLike<number>, a: Achse, b: Bereich, h = 0): Multiplett {
  const alle = findePeaks(y, a, { von: b.von, bis: b.bis, schwelle: 4 }).sort((p, q) => p.i - q.i)
  const hoechste = Math.max(0, ...alle.map((p) => p.hoehe))
  const s = rauschen(y)
  const tal = (i0: number, i1: number) => {
    let m = Infinity
    for (let i = Math.min(i0, i1); i <= Math.max(i0, i1); i++) m = Math.min(m, y[i])
    return m
  }
  const linien = alle
    .filter((p, k) => {
      const links = k > 0 ? tal(alle[k - 1].i, p.i) : -Infinity
      const rechts = k < alle.length - 1 ? tal(p.i, alle[k + 1].i) : -Infinity
      const prominenz = p.hoehe - Math.max(links, rechts, 0)
      return prominenz >= Math.max(0.05 * hoechste, 8 * s)
    })
    .sort((p, q) => q.ppm - p.ppm)
  const { art, j } = erkenne(linien, a.sf_MHz)
  const zentrum = linien.length ? (art === 'm' ? (linien[0].ppm + linien[linien.length - 1].ppm) / 2 : linien.reduce((s, p) => s + p.ppm * p.hoehe, 0) / linien.reduce((s, p) => s + p.hoehe, 0)) : (b.von + b.bis) / 2
  return { ...b, zentrum, art, j, h, peaks: linien }
}

const nah = (x: number, y: number, rel = 0.15, abs = 0.6) => Math.abs(x - y) <= Math.max(abs, rel * Math.max(Math.abs(x), Math.abs(y)))
const verhaeltnis = (h: number[], soll: number[], toleranz = 0.45) => {
  const f = h.reduce((s, x) => s + x, 0) / soll.reduce((s, x) => s + x, 0)
  return h.every((x, i) => Math.abs(x / (soll[i] * f) - 1) <= toleranz)
}

// Muster erkennen: s, d, t, q, p (Quintett), dd, dt, td, ddd; sonst m. J in Hz, größte zuerst. Jedes erkannte Muster
// wird nachgerechnet (Multiplett erster Ordnung aus den J) und mit den gemessenen Linien verglichen; passt es nicht, m.
export function erkenne(linien: Peak[], sf: number): { art: Art; j: number[] } {
  const e = erkenneRoh(linien, sf)
  return e.art === 'm' || e.art === 's' || passt(e, linien, sf) ? e : { art: 'm', j: [] }
}

// Linien eines Multipletts erster Ordnung relativ zur Mitte (Hz) mit Gewichten; Folge der Kopplungen wie im Namen
function ideal(art: Art, j: number[]): { hz: number; w: number }[] {
  const n: Record<string, number> = { d: 2, t: 3, q: 4, p: 5 }
  const teile = art.split('').map((c) => n[c])
  let lagen = [{ hz: 0, w: 1 }]
  teile.forEach((zahl, k) => {
    const neu: { hz: number; w: number }[] = []
    // Binomialkoeffizienten
    const b = [1]
    for (let i = 1; i < zahl; i++) b.push((b[i - 1] * (zahl - i)) / i)
    for (const l of lagen) b.forEach((w, i) => neu.push({ hz: l.hz + (i - (zahl - 1) / 2) * j[k], w: l.w * w }))
    lagen = neu
  })
  // zusammenfallende Linien zusammenfassen
  lagen.sort((x, y) => y.hz - x.hz)
  const aus: { hz: number; w: number }[] = []
  for (const l of lagen) {
    const v = aus[aus.length - 1]
    if (v && Math.abs(v.hz - l.hz) < 0.3) v.w += l.w
    else aus.push({ ...l })
  }
  return aus
}

function passt(e: { art: Art; j: number[] }, linien: Peak[], sf: number): boolean {
  // die J in der Reihenfolge des Namens: bei dd, ddd die größte zuerst; bei dt, td wie zurückgegeben
  const soll = ideal(e.art, e.j)
  if (soll.length !== linien.length) return false
  const hz = linien.map((p) => p.ppm * sf)
  const mitte = hz.reduce((s, x) => s + x, 0) / hz.length
  const hoehe = linien.map((p) => p.hoehe)
  const fh = hoehe.reduce((s, x) => s + x, 0) / soll.reduce((s, x) => s + x.w, 0)
  return soll.every((l, i) => Math.abs(hz[i] - mitte - l.hz) <= Math.max(0.7, 0.08 * Math.min(...e.j)) && Math.abs(hoehe[i] / (l.w * fh) - 1) <= 0.45)
}

function erkenneRoh(linien: Peak[], sf: number): { art: Art; j: number[] } {
  const n = linien.length
  if (n === 0) return { art: 'm', j: [] }
  if (n === 1) return { art: 's', j: [] }
  const hz = linien.map((p) => p.ppm * sf)
  const ab = hz.slice(1).map((v, i) => hz[i] - v) // Abstände benachbarter Linien in Hz
  const h = linien.map((p) => p.hoehe)
  const gleich = (xs: number[]) => xs.every((x) => nah(x, xs[0]))
  const mittel = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length
  const r1 = (x: number) => Math.round(x * 10) / 10
  if (n === 2 && verhaeltnis(h, [1, 1], 0.6)) return { art: 'd', j: [r1(ab[0])] }
  if (n === 3 && gleich(ab) && verhaeltnis(h, [1, 2, 1])) return { art: 't', j: [r1(mittel(ab))] }
  if (n === 4 && gleich(ab) && verhaeltnis(h, [1, 3, 3, 1])) return { art: 'q', j: [r1(mittel(ab))] }
  if (n === 5 && gleich(ab) && verhaeltnis(h, [1, 4, 6, 4, 1])) return { art: 'p', j: [r1(mittel(ab))] }
  // dd: vier Linien gleich hoch, äußere Abstände gleich (J klein), J groß = Abstand 1. zu 3. Linie
  if (n === 4 && nah(ab[0], ab[2]) && verhaeltnis(h, [1, 1, 1, 1], 0.6)) return { art: 'dd', j: [r1(hz[0] - hz[2]), r1(mittel([ab[0], ab[2]]))].sort((x, y) => y - x) }
  // dt: zwei Tripletts (1:2:1) im Abstand J groß; td: drei Dubletts (1:2:1 je Paar)
  if (n === 6) {
    const links = ab.slice(0, 2)
    const rechts = ab.slice(3, 5)
    if (gleich([...links, ...rechts]) && verhaeltnis(h, [1, 2, 1, 1, 2, 1])) return { art: 'dt', j: [r1(hz[0] - hz[3]), r1(mittel([...links, ...rechts]))] }
    if (nah(ab[0], ab[2]) && nah(ab[2], ab[4]) && nah(ab[1], ab[3]) && verhaeltnis(h, [1, 1, 2, 2, 1, 1])) return { art: 'td', j: [r1(hz[0] - hz[2]), r1(mittel([ab[0], ab[2], ab[4]]))] }
  }
  // ddd: acht Linien gleich hoch
  if (n === 8 && verhaeltnis(h, [1, 1, 1, 1, 1, 1, 1, 1], 0.6) && nah(ab[0], ab[6])) {
    const j3 = mittel([ab[0], ab[2], ab[4], ab[6]])
    const j2 = hz[0] - hz[2]
    const j1 = hz[0] - hz[4]
    return { art: 'ddd', j: [r1(j1), r1(j2), r1(j3)] }
  }
  return { art: 'm', j: [] }
}

// Restsignale der Lösungsmittel und Wasser (Fulmer et al., Organometallics 2010, 29, 2176), in ppm, mit der
// Multiplizität, wie sie im Spektrum aussieht (Restsignal CHD2 als Quintett, 13C von CD3 als Septett usw.;
// Wunsch vom 05.11.2026, im Fenster „Lösungsmittel“ zu sehen). wasser: H2O bzw. HOD im Lösungsmittel; seine Lage
// schwankt mit Temperatur, Konzentration und pH. Sie werden gezeigt, aber nicht in den Bericht übernommen.
export type LmSignal = { ppm: number; art: string; wasser?: boolean }
const s = (ppm: number, art: string, wasser?: boolean): LmSignal => (wasser ? { ppm, art, wasser } : { ppm, art })
const CDCL3: { h: LmSignal[]; c: LmSignal[] } = { h: [s(7.26, 's'), s(1.56, 's', true)], c: [s(77.16, 't')] }
const DMSO = { h: [s(2.5, 'quint'), s(3.33, 's', true)], c: [s(39.52, 'sept')] }
const CD3OD = { h: [s(3.31, 'quint'), s(4.87, 's', true)], c: [s(49.0, 'sept')] }
const ACETON = { h: [s(2.05, 'quint'), s(2.84, 's', true)], c: [s(29.84, 'sept'), s(206.26, 's')] }
export const LM_SIGNALE: Record<string, { h: LmSignal[]; c: LmSignal[] }> = {
  CDCL3,
  DMSO,
  'DMSO-D6': DMSO,
  MEOD: CD3OD,
  CD3OD,
  D2O: { h: [s(4.79, 's', true)], c: [] },
  ACETONE: ACETON,
  'ACETONE-D6': ACETON,
  CD3CN: { h: [s(1.94, 'quint'), s(2.13, 's', true)], c: [s(1.32, 'sept'), s(118.26, 's')] },
  C6D6: { h: [s(7.16, 's'), s(0.4, 's', true)], c: [s(128.06, 't')] },
  CD2CL2: { h: [s(5.32, 't'), s(1.52, 's', true)], c: [s(53.84, 'quint')] }
}
export const LOESUNGSMITTEL: Record<string, { h: number[]; c: number[] }> = Object.fromEntries(
  Object.entries(LM_SIGNALE).map(([k, v]) => [k, { h: v.h.map((x) => x.ppm), c: v.c.map((x) => x.ppm) }])
)
export function lmSignaleVoll(lm: string, kern: string): LmSignal[] {
  const e = LM_SIGNALE[lm.toUpperCase()]
  return e ? (kern === '13C' ? e.c : kern === '1H' ? e.h : []) : []
}
export function loesungsmittelSignale(lm: string, kern: string): number[] {
  const e = LOESUNGSMITTEL[lm.toUpperCase()]
  return e ? (kern === '13C' ? e.c : kern === '1H' ? e.h : []) : []
}

// Werte im Bericht: δ mit zwei Nachkommastellen (13C: eine), J mit einer, Punkt als Dezimalzeichen wie in den Zeitschriften
const KERNE: Record<string, string> = { '1H': '¹H', '13C': '¹³C', '19F': '¹⁹F', '31P': '³¹P', '15N': '¹⁵N', '11B': '¹¹B', '29Si': '²⁹Si' }
const TIEF: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉' }
export function loesungsmittelText(lm: string): string {
  const t = lm.replace(/^DMSO(-d6)?$/i, 'DMSO-d6').replace(/^Acetone(-d6)?$/i, 'acetone-d6').replace(/^MeOD$/i, 'CD3OD').replace(/^C6D6$/i, 'C6D6')
  return t.replace(/(?<=[A-Za-z)])(\d)/g, (d) => TIEF[d])
}

export function bericht(kern: string, mhz: number, lm: string, multipletts: Multiplett[]): string {
  const k = KERNE[kern] ?? kern
  const kopf = `${k} NMR (${Math.round(mhz)} MHz, ${loesungsmittelText(lm)}) δ `
  const sortiert = [...multipletts].sort((a, b) => b.zentrum - a.zentrum)
  if (kern === '13C') return kopf + sortiert.map((m) => m.zentrum.toFixed(1)).join(', ') + '.'
  const teile = sortiert.map((m) => {
    const ort = m.art === 'm' ? `${Math.max(m.von, m.bis).toFixed(2)}–${Math.min(m.von, m.bis).toFixed(2)}` : m.zentrum.toFixed(2)
    const j = m.j.length ? `, J = ${m.j.map((x) => x.toFixed(1)).join(', ')} Hz` : ''
    // Kerne je Signal mit dem Element des Kerns (19F: „3F“, nicht „3H“)
    const h = m.h ? `, ${Math.round(m.h)}${kern.replace(/^\d+/, '') || 'H'}` : ''
    return `${ort} (${m.art}${j}${h})`
  })
  return kopf + teile.join(', ') + '.'
}
