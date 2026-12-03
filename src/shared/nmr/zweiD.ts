// Laborbuch NMR, 2D (Merkliste Punkt 3, 27.10.2026): das von TopSpin verarbeitete Spektrum pdata/1/2rr lesen und als
// Höhenlinien zeichnen. Verarbeitet wird hier nichts; die Werte kommen wie gespeichert, nur mit 2^NC_proc skaliert.
// 2rr liegt in Blöcken (Submatrizen): XDIM aus proc2s Zeilen (F1) mal XDIM aus procs Spalten (F2), Blöcke zeilenweise.
// Zeile 0 ist F1 bei OFFSET (höchste ppm), Spalte 0 ist F2 bei OFFSET.
import { jcampParameter } from '../bruker.ts'
import { fft, zweierpotenz } from './fft.ts'
import { autoPhase, fensterFunktion, phase, transformiere } from './verarbeitung.ts'
import { brukerGrpdly } from './filter.ts'
import { t } from '../sprache.ts'

export type Spektrum2D = {
  n1: number // Zeilen (F1)
  n2: number // Spalten (F2)
  f1: { links: number; rechts: number } // ppm von Zeile 0 bis Zeile n1-1
  f2: { links: number; rechts: number } // ppm von Spalte 0 bis Spalte n2-1
  werte: Float32Array // Zeile für Zeile: werte[z * n2 + s]
  kern1: string
  kern2: string
  pulsprogramm: string
  loesungsmittel: string
  frequenz_MHz: number | null
  scans: number | null
  titel: string
  rauschen: number // Standardabweichung, geschätzt aus dem Median der Beträge
  hoechster: number // größter Betrag
}

const zahl = (v: string | undefined) => {
  const n = Number(v)
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : null
}

function achse(p: Record<string, string>, wo: string): { si: number; xdim: number; links: number; rechts: number } {
  const si = Number(p.SI)
  const xdim = Number(p.XDIM) || si
  const offset = Number(p.OFFSET)
  const sw = Number(p.SW_P)
  const sf = Number(p.SF)
  if (!(si > 0) || !Number.isFinite(offset) || !(sw > 0) || !(sf > 0)) throw new Error(t('{datei} ist unvollständig (SI, OFFSET, SW_p oder SF fehlt).', { datei: wo }))
  return { si, xdim, links: offset, rechts: offset - ((sw / sf) * (si - 1)) / si }
}

export function brukerSpektrum2D(procs: string, proc2s: string, acqus: string, acqu2s: string, rr: Uint8Array, titel = ''): Spektrum2D {
  const p2 = jcampParameter(procs)
  const p1 = jcampParameter(proc2s)
  const a2 = jcampParameter(acqus)
  const a1 = jcampParameter(acqu2s)
  const x2 = achse(p2, 'procs')
  const x1 = achse(p1, 'proc2s')
  const gleitkomma = p2.DTYPP === '2'
  const breite = gleitkomma ? 8 : 4
  const klein = p2.BYTORDP !== '1'
  const faktor = 2 ** (Number(p2.NC_PROC) || 0)
  const n1 = x1.si
  const n2 = x2.si
  if (rr.byteLength < n1 * n2 * breite) throw new Error(t('2rr ist zu kurz ({bytes} Byte für {n1} × {n2} Punkte).', { bytes: rr.byteLength, n1, n2 }))
  if (n1 % x1.xdim || n2 % x2.xdim) throw new Error(t('XDIM passt nicht zu SI.'))
  const dv = new DataView(rr.buffer, rr.byteOffset, rr.byteLength)
  const werte = new Float32Array(n1 * n2)
  const b1 = n1 / x1.xdim
  const b2 = n2 / x2.xdim
  let k = 0
  for (let i1 = 0; i1 < b1; i1++)
    for (let i2 = 0; i2 < b2; i2++)
      for (let z = 0; z < x1.xdim; z++)
        for (let s = 0; s < x2.xdim; s++, k++) {
          const v = gleitkomma ? dv.getFloat64(k * 8, klein) : dv.getInt32(k * 4, klein) * faktor
          werte[(i1 * x1.xdim + z) * n2 + i2 * x2.xdim + s] = v
        }
  return {
    n1,
    n2,
    f1: { links: x1.links, rechts: x1.rechts },
    f2: { links: x2.links, rechts: x2.rechts },
    werte,
    kern1: a1.NUC1 ?? '',
    kern2: a2.NUC1 ?? '',
    pulsprogramm: a2.PULPROG ?? '',
    loesungsmittel: a2.SOLVENT ?? '',
    frequenz_MHz: zahl(a2.SFO1),
    scans: zahl(a2.NS),
    titel: titel.trim(),
    ...kennzahlen(werte)
  }
}

// Rauschen aus dem Median der Beträge (der größte Teil eines 2D-Spektrums ist leer); 0,6745 macht daraus σ
// dasselbe Spektrum mit anderen Werten (z. B. nach mischePhaseF2), Rauschen und Höchstwert neu geschätzt
export function mitWerten<T extends Spektrum2D>(s: T, werte: Float32Array): T {
  return { ...s, werte, ...kennzahlen(werte) }
}

function kennzahlen(werte: Float32Array): { rauschen: number; hoechster: number } {
  const schritt = Math.max(1, Math.floor(werte.length / 200000))
  const probe: number[] = []
  let hoechster = 0
  for (let i = 0; i < werte.length; i++) {
    const b = Math.abs(werte[i])
    if (b > hoechster) hoechster = b
    if (i % schritt === 0) probe.push(b)
  }
  probe.sort((a, b) => a - b)
  const rauschen = (probe[Math.floor(probe.length / 2)] ?? 0) / 0.6745 || hoechster / 1000 || 1
  return { rauschen, hoechster }
}

// ---------------------------------------------------------------------------------------------------------------------
// 2D aus den Rohdaten (ser), wenn TopSpin nicht verarbeitet hat (Wunsch vom 27.10.2026). Wie TopSpin xfb:
// je FID Fensterfunktion, Nullauffüllung, FFT und Digitalfilter wie im 1D-Kern, Phase in F2; dann je Spalte die
// t1-Reihe nach der Erfassungsart (FnMODE in acqu2s) zusammensetzen, Fensterfunktion, FFT, Phase in F1.
//   FnMODE 1 (QF, z. B. HMBC, COSY mit Gradienten): komplexe FFT über t1, dann Betrag (wie TopSpin mit MC2 = QF und
//     Betragsrechnung)
//   FnMODE 4 und 5 (States, States-TPPI, z. B. NOESY, ROESY): je zwei FIDs ein komplexer t1-Punkt aus den Realteilen,
//     bei States-TPPI jeder zweite Punkt mit umgekehrtem Vorzeichen
//   FnMODE 6 (Echo-Antiecho, z. B. HSQC mit Gradienten): je Paar E, A ein Kosinus- und ein Sinusanteil, danach wie
//     States
// Fensterfunktionen, Punktzahlen, FCOR und Phasen kommen aus procs und proc2s; fehlt dort eine Phase in F2 (PH_mod
// nicht 1), wird sie am ersten t1-Punkt automatisch bestimmt (wie im 1D-Fenster). Lineare Vorhersage (ME_mod) gibt es
// hier nicht. Geprüft gegen TopSpins 2rr derselben Messungen: NOESY ohne lineare Vorhersage Korrelation 0,9994 und
// 0,9996, ROESY und HSQC mit linearer Vorhersage in TopSpin 0,88 und 0,87.
// ---------------------------------------------------------------------------------------------------------------------

export type Verarbeitung2D = { phaseF2: [number, number]; phaseF1: [number, number]; f2Automatisch: boolean; art: string; t1Punkte: number }

// Fensterfunktionen wie TopSpin (WDW): 1 EM, 2 GM, 3 SINE, 4 QSINE; SSB ≥ 2 verschiebt den Sinus um π/SSB
function fenster2D(re: Float64Array, im: Float64Array, n: number, p: Record<string, string>, sw: number): void {
  const wdw = p.WDW
  if (wdw === '3' || wdw === '4') {
    const ssb = Number(p.SSB) || 0
    const start = ssb >= 2 ? Math.PI / ssb : 0
    for (let k = 0; k < n; k++) {
      const s = Math.sin(start + ((Math.PI - start) * k) / n)
      const w = wdw === '4' ? s * s : s
      re[k] *= w
      im[k] *= w
    }
  } else if (wdw === '1' || wdw === '2') {
    fensterFunktion(re.subarray(0, n), im.subarray(0, n), { fenster: wdw === '1' ? 'exp' : 'gauss', lb: Number(p.LB) || 0, gb: Number(p.GB) || 0 }, sw)
  }
}

const ARTEN: Record<string, string> = { '1': 'QF', '4': 'States', '5': 'States-TPPI', '6': 'Echo-Antiecho' }

// zusatzF2: zusätzliche Phase in F2 (PHC0, PHC1) auf die aus procs bzw. die automatische; mit [90, 0] entsteht der
// Imaginärteil in F2, aus dem mischePhaseF2 jede weitere F2-Phase ohne neue Verarbeitung mischt
export function verarbeite2D(
  procs: string,
  proc2s: string,
  acqus: string,
  acqu2s: string,
  ser: Uint8Array,
  titel = '',
  zusatzF2: [number, number] = [0, 0]
): Spektrum2D & { verarbeitung: Verarbeitung2D } {
  const p2 = jcampParameter(procs)
  const p1 = jcampParameter(proc2s)
  const a2 = jcampParameter(acqus)
  const a1 = jcampParameter(acqu2s)
  const fn = a1.FNMODE ?? ''
  const art = ARTEN[fn]
  const td2 = Number(a2.TD)
  const td1 = Number(a1.TD)
  const sw2 = Number(a2.SW_H)
  // Breite in F1: SW (ppm) mal SFO1 der indirekten Dimension. SW_h in acqu2s ist bei indirekten Dimensionen oft ein
  // alter Wert (an drei öffentlichen Messungen: 2000 bzw. 6667 Hz statt 11444, 27933 und 5499 Hz; die richtigen Werte
  // bestätigen proc2s SW_p und 1/IN0). Ohne SW in ppm: SW_p aus proc2s, zuletzt SW_h.
  const swPpm1 = Number(a1.SW)
  const sfo1Ind = Number(a1.SFO1)
  const sw1 = swPpm1 > 0 && sfo1Ind > 0 ? swPpm1 * sfo1Ind : Number(p1.SW_P) > 0 ? Number(p1.SW_P) : Number(a1.SW_H)
  if (!(td1 > 0) || !(sw1 > 0)) throw new Error(t('Die 2D-Messung ist unvollständig (acqu2s ohne TD oder SW_h); vermutlich abgebrochen.'))
  if (!art) throw new Error(t('Diese Erfassungsart (FnMODE {fn}) verarbeitet Laborbuch NMR nicht; bitte in TopSpin verarbeiten.', { fn: fn || '?' }))
  if (!(td2 > 0) || !(sw2 > 0) || !(Number(a2.SFO1) > 0)) throw new Error(t('acqus ist unvollständig (TD, SW_h oder SFO1 fehlt).'))
  // FIDs in ser: je TD Punkte, bei Bruker auf 1024 Byte aufgefüllt
  const breite = a2.DTYPA === '2' ? 8 : 4
  const klein = a2.BYTORDA !== '1'
  const roh = td2 * breite
  const schritt = ser.byteLength % (Math.ceil(roh / 1024) * 1024) === 0 ? Math.ceil(roh / 1024) * 1024 : roh
  const nFid = Math.min(td1, Math.floor(ser.byteLength / schritt))
  const n2c = Math.floor(td2 / 2)
  if (nFid < (art === 'QF' ? 2 : 4)) throw new Error(t('In ser stehen zu wenige t1-Punkte.'))
  const dv = new DataView(ser.buffer, ser.byteOffset, ser.byteLength)
  const si2 = zweierpotenz(Number(p2.SI) || n2c)
  // ältere Geräte schreiben GRPDLY nicht oder als -1: dann aus der Tabelle nach DECIM und DSPFVS, wie im 1D-Kern
  const grpdly = brukerGrpdly(a2.GRPDLY, a2.DECIM, a2.DSPFVS)

  // F2: je FID ins Spektrum, Phase später (bei automatischer Phase erst nach dem ersten Punkt bekannt)
  const zeilen: { re: Float64Array; im: Float64Array }[] = []
  for (let f = 0; f < nFid; f++) {
    const re = new Float64Array(n2c)
    const im = new Float64Array(n2c)
    const o = f * schritt
    for (let i = 0; i < n2c; i++) {
      re[i] = breite === 8 ? dv.getFloat64(o + 16 * i, klein) : dv.getInt32(o + 8 * i, klein)
      im[i] = breite === 8 ? dv.getFloat64(o + 16 * i + 8, klein) : dv.getInt32(o + 8 * i + 4, klein)
    }
    fenster2D(re, im, n2c, p2, sw2)
    zeilen.push(transformiere({ re, im, sw_hz: sw2, grpdly }, { fenster: 'keine', lb: 0, gb: 0, si: si2 }))
  }
  // Echo-Antiecho in Kosinus- und Sinusanteil: Kosinus E − A, Sinus i (E + A), dazu in F1 90° mehr als in proc2s.
  // Vorzeichen und Drehung aus 32 Varianten gegen TopSpins 2rr eines HSQC gewählt (Korrelation 0,87; den Rest macht
  // TopSpins lineare Vorhersage in F1, die hier fehlt)
  if (art === 'Echo-Antiecho') {
    for (let j = 0; j + 1 < zeilen.length; j += 2) {
      const e = zeilen[j]
      const a = zeilen[j + 1]
      for (let c = 0; c < si2; c++) {
        const er = e.re[c]
        const ei = e.im[c]
        const ar = a.re[c]
        const ai = a.im[c]
        e.re[c] = er - ar
        e.im[c] = ei - ai
        a.re[c] = -(ei + ai)
        a.im[c] = er + ar
      }
    }
  }
  // Phase in F2: aus procs (PH_mod 1), sonst automatisch am ersten t1-Punkt; QF bleibt ohne Phase (Betrag)
  let phaseF2: [number, number] = [Number(p2.PHC0) || 0, Number(p2.PHC1) || 0]
  let f2Automatisch = false
  if (art !== 'QF') {
    if (p2.PH_MOD !== '1') {
      phaseF2 = autoPhase(Float64Array.from(zeilen[0].re), Float64Array.from(zeilen[0].im))
      f2Automatisch = true
    }
    for (const z of zeilen) phase(z.re, z.im, phaseF2[0] + zusatzF2[0], phaseF2[1] + zusatzF2[1])
  }

  // F1: je Spalte die t1-Reihe
  const nT1 = art === 'QF' ? nFid : Math.floor(nFid / 2)
  const si1 = zweierpotenz(Math.max(Number(p1.SI) || 0, nT1))
  const phaseF1: [number, number] = art === 'QF' ? [0, 0] : [(Number(p1.PHC0) || 0) + (art === 'Echo-Antiecho' ? 90 : 0), Number(p1.PHC1) || 0]
  const fcor = zahl(p1.FCOR) ?? 0.5
  const werte = new Float32Array(si1 * si2)
  const re = new Float64Array(si1)
  const im = new Float64Array(si1)
  const r2 = new Float64Array(si1)
  const i2 = new Float64Array(si1)
  const h = si1 / 2
  for (let c = 0; c < si2; c++) {
    re.fill(0)
    im.fill(0)
    for (let k = 0; k < nT1; k++) {
      if (art === 'QF') {
        re[k] = zeilen[k].re[c]
        im[k] = zeilen[k].im[c]
      } else {
        const vz = art === 'States-TPPI' && k % 2 ? -1 : 1
        re[k] = vz * zeilen[2 * k].re[c]
        im[k] = vz * zeilen[2 * k + 1].re[c]
      }
    }
    // erster t1-Punkt mal FCOR wie TopSpin (Vorgabe 0,5; sonst entsteht ein Grat entlang F1)
    re[0] *= fcor
    im[0] *= fcor
    fenster2D(re, im, nT1, p1, sw1)
    fft(re, im)
    // Index 0 = höchste Frequenz wie im 1D-Kern; bei QF läuft F1 andersherum (gegen TopSpin geprüft: gespiegelt
    // Korrelation 0,74 mit |2rr|, sonst 0,34)
    for (let j = 0; j < si1; j++) {
      const q = art === 'QF' ? (h + j) % si1 : (h - j + si1) % si1
      r2[j] = re[q]
      i2[j] = im[q]
    }
    if (art !== 'QF') phase(r2, i2, phaseF1[0], phaseF1[1])
    for (let j = 0; j < si1; j++) werte[j * si2 + c] = art === 'QF' ? Math.hypot(r2[j], i2[j]) : r2[j]
  }

  // Achsen wie im 1D-Kern: Mitte bei der Sendefrequenz, Bezug SF aus procs bzw. proc2s
  const achseVon = (sfo1: number, sf: number, sw: number, n: number) => {
    const breiteP = sw / sf
    const links = ((sfo1 - sf) / sf) * 1e6 + breiteP / 2
    return { links, rechts: links - (breiteP * (n - 1)) / n }
  }
  const sfo1F1 = Number(a1.SFO1) || Number(a2.SFO1)
  return {
    n1: si1,
    n2: si2,
    f1: achseVon(sfo1F1, zahl(p1.SF) ?? zahl(a1.BF1) ?? sfo1F1, sw1, si1),
    f2: achseVon(Number(a2.SFO1), zahl(p2.SF) ?? zahl(a2.BF1) ?? Number(a2.SFO1), sw2, si2),
    werte,
    kern1: a1.NUC1 ?? '',
    kern2: a2.NUC1 ?? '',
    pulsprogramm: a2.PULPROG ?? '',
    loesungsmittel: a2.SOLVENT ?? '',
    frequenz_MHz: zahl(a2.SFO1),
    scans: zahl(a2.NS),
    titel: titel.trim(),
    ...kennzahlen(werte),
    verarbeitung: { phaseF2, phaseF1, f2Automatisch, art, t1Punkte: nT1 }
  }
}

// Höhen der Linien: ab basis (Vielfaches des Rauschens) je um faktor höher, so viele, wie unter den größten Wert passen
export function stufen(basis: number, hoechster: number, faktor = 1.5, hoechstens = 16): number[] {
  const aus: number[] = []
  for (let h = basis; h <= hoechster && aus.length < hoechstens; h *= faktor) aus.push(h)
  return aus.length ? aus : [basis]
}

// Ausschnitt verkleinern: je Block der Wert mit dem größten Betrag (Spitzen bleiben sichtbar, Vorzeichen bleibt)
export function verkleinere(s: Pick<Spektrum2D, 'n1' | 'n2' | 'werte'>, z0: number, z1: number, s0: number, s1: number, zeilen: number, spalten: number): { werte: Float32Array; zeilen: number; spalten: number } {
  const nz = Math.max(2, Math.min(zeilen, z1 - z0 + 1))
  const ns = Math.max(2, Math.min(spalten, s1 - s0 + 1))
  const werte = new Float32Array(nz * ns)
  for (let a = 0; a < nz; a++) {
    const za = z0 + Math.floor(((z1 - z0 + 1) * a) / nz)
    const zb = Math.max(za, z0 + Math.floor(((z1 - z0 + 1) * (a + 1)) / nz) - 1)
    for (let b = 0; b < ns; b++) {
      const sa = s0 + Math.floor(((s1 - s0 + 1) * b) / ns)
      const sb = Math.max(sa, s0 + Math.floor(((s1 - s0 + 1) * (b + 1)) / ns) - 1)
      let best = 0
      for (let z = za; z <= zb; z++)
        for (let x = sa; x <= sb; x++) {
          const v = s.werte[z * s.n2 + x]
          if (Math.abs(v) > Math.abs(best)) best = v
        }
      werte[a * ns + b] = best
    }
  }
  return { werte, zeilen: nz, spalten: ns }
}

// Höhenlinien (Marching Squares) auf einem Gitter: Strecken x1, y1, x2, y2 in Gitterkoordinaten (Spalte, Zeile), für
// eine Höhe; negative Höhen umschließen die Täler (Werte unter der Höhe)
export function hoehenlinien(werte: ArrayLike<number>, zeilen: number, spalten: number, hoehe: number): number[] {
  const aus: number[] = []
  const neg = hoehe < 0
  const w = (z: number, s: number) => (neg ? -werte[z * spalten + s] : werte[z * spalten + s])
  const h = Math.abs(hoehe)
  const t = (a: number, b: number) => (a === b ? 0.5 : (h - a) / (b - a))
  for (let z = 0; z < zeilen - 1; z++) {
    for (let s = 0; s < spalten - 1; s++) {
      const a = w(z, s) // oben links
      const b = w(z, s + 1) // oben rechts
      const c = w(z + 1, s + 1) // unten rechts
      const d = w(z + 1, s) // unten links
      const fall = (a > h ? 8 : 0) | (b > h ? 4 : 0) | (c > h ? 2 : 0) | (d > h ? 1 : 0)
      if (fall === 0 || fall === 15) continue
      // Schnittpunkte auf den vier Kanten
      const oben = () => [s + t(a, b), z]
      const rechts = () => [s + 1, z + t(b, c)]
      const unten = () => [s + t(d, c), z + 1]
      const links = () => [s, z + t(a, d)]
      const linie = (p: number[], q: number[]) => aus.push(p[0], p[1], q[0], q[1])
      switch (fall) {
        case 1: case 14: linie(links(), unten()); break
        case 2: case 13: linie(unten(), rechts()); break
        case 3: case 12: linie(links(), rechts()); break
        case 4: case 11: linie(oben(), rechts()); break
        case 6: case 9: linie(oben(), unten()); break
        case 7: case 8: linie(links(), oben()); break
        case 5: case 10: {
          // Sattel: nach dem Mittelwert der vier Ecken entscheiden
          const mitte = (a + b + c + d) / 4 > h
          if ((fall === 5) === mitte) {
            linie(links(), oben())
            linie(unten(), rechts())
          } else {
            linie(links(), unten())
            linie(oben(), rechts())
          }
          break
        }
      }
    }
  }
  return aus
}

// ---------------------------------------------------------------------------------------------------------------------
// Phase in F2 nachträglich (Wahl vom 19.11.2026: „Für F2 nehmen wir deinen Vorschlag“). Aus dem Realteil p0 und dem
// Imaginärteil in F2 p90 derselben Verarbeitung (aus den Rohdaten mit zusatzF2 [90, 0], bei TopSpin die Datei mit
// dem Imaginärteil in F2) wird jede weitere F2-Phase gemischt, Konvention wie phase() im 1D-Kern: Winkel
// d0 + d1·k/n2, k = Spalte (0 = linker Rand, höchste Frequenz): S = p0·cos + p90·sin. F1 bleibt, wie es ist.
// ---------------------------------------------------------------------------------------------------------------------
export function mischePhaseF2(p0: ArrayLike<number>, p90: ArrayLike<number>, n1: number, n2: number, d0: number, d1: number): Float32Array {
  const aus = new Float32Array(n1 * n2)
  const c = new Float64Array(n2)
  const s = new Float64Array(n2)
  for (let k = 0; k < n2; k++) {
    const phi = ((d0 + (d1 * k) / n2) * Math.PI) / 180
    c[k] = Math.cos(phi)
    s[k] = Math.sin(phi)
  }
  for (let j = 0; j < n1; j++) {
    const o = j * n2
    for (let k = 0; k < n2; k++) aus[o + k] = p0[o + k] * c[k] + p90[o + k] * s[k]
  }
  return aus
}

// die stärksten Kreuzsignale (Betrag aus p0 und p90, also unabhängig von der Phase): Zeile, Spalte und die Breite des
// Signals entlang F2 (bis der Betrag unter 10 % fällt, mit Rand), höchstens n Signale mit Abstand zueinander
export function staerksteSignale(p0: ArrayLike<number>, p90: ArrayLike<number>, n1: number, n2: number, n = 8): { j: number; k: number; von: number; bis: number }[] {
  const betrag = (j: number, k: number) => Math.hypot(p0[j * n2 + k], p90[j * n2 + k])
  const kandidaten: { j: number; k: number; b: number }[] = []
  for (let j = 1; j < n1 - 1; j++)
    for (let k = 1; k < n2 - 1; k++) {
      const b = betrag(j, k)
      if (b > betrag(j, k - 1) && b >= betrag(j, k + 1) && b > betrag(j - 1, k) && b >= betrag(j + 1, k)) kandidaten.push({ j, k, b })
    }
  kandidaten.sort((x, y) => y.b - x.b)
  const abstandK = Math.max(8, Math.round(n2 / 128))
  const abstandJ = Math.max(2, Math.round(n1 / 128))
  const aus: { j: number; k: number; von: number; bis: number }[] = []
  for (const x of kandidaten) {
    if (aus.length >= n) break
    if (aus.some((y) => Math.abs(y.k - x.k) < abstandK && Math.abs(y.j - x.j) < abstandJ)) continue
    let von = x.k
    let bis = x.k
    while (von > 0 && betrag(x.j, von - 1) > 0.1 * x.b && x.k - von < 64) von--
    while (bis < n2 - 1 && betrag(x.j, bis + 1) > 0.1 * x.b && bis - x.k < 64) bis++
    const rand = Math.max(2, Math.round((bis - von) / 2))
    aus.push({ j: x.j, k: x.k, von: Math.max(0, von - rand), bis: Math.min(n2 - 1, bis + rand) })
  }
  return aus
}

// Absorptionsmaß: je Signal |Σ S| / Σ |S| entlang F2 (1 absorptiv, 0 dispersiv; der Betrag, weil im editierten HSQC
// CH₂ negativ ist), gemittelt über die Signale
export function absorptionsMass(p0: ArrayLike<number>, p90: ArrayLike<number>, n2: number, signale: { j: number; von: number; bis: number }[], d0: number, d1: number): number {
  if (!signale.length) return 0
  let summe = 0
  for (const g of signale) {
    let s = 0
    let b = 0
    for (let k = g.von; k <= g.bis; k++) {
      const phi = ((d0 + (d1 * k) / n2) * Math.PI) / 180
      const v = p0[g.j * n2 + k] * Math.cos(phi) + p90[g.j * n2 + k] * Math.sin(phi)
      s += v
      b += Math.abs(v)
    }
    summe += b > 0 ? Math.abs(s) / b : 0
  }
  return summe / signale.length
}

// F2-Phase automatisch: grobe Suche (PHC0 in 5°-, PHC1 in 10°-Schritten), dann fein um das Beste; von zwei
// gleichwertigen Lagen (0° und 180°) die, bei der die Signale überwiegend positiv sind. Zusatz zur bisherigen Phase.
export function autoPhaseF2(p0: ArrayLike<number>, p90: ArrayLike<number>, n1: number, n2: number): { d0: number; d1: number; mass: number; vorher: number } {
  const signale = staerksteSignale(p0, p90, n1, n2)
  const vorher = absorptionsMass(p0, p90, n2, signale, 0, 0)
  let best = { d0: 0, d1: 0, mass: vorher }
  for (let d1 = -180; d1 <= 180; d1 += 10)
    for (let d0 = -180; d0 < 180; d0 += 5) {
      const m = absorptionsMass(p0, p90, n2, signale, d0, d1)
      if (m > best.mass + 1e-9) best = { d0, d1, mass: m }
    }
  const grob = { ...best }
  for (let d1 = grob.d1 - 10; d1 <= grob.d1 + 10; d1 += 1)
    for (let d0 = grob.d0 - 5; d0 <= grob.d0 + 5; d0 += 0.5) {
      const m = absorptionsMass(p0, p90, n2, signale, d0, d1)
      if (m > best.mass + 1e-9) best = { d0, d1, mass: m }
    }
  // Vorzeichen: Summe aller Signale positiv
  let gesamt = 0
  for (const g of signale)
    for (let k = g.von; k <= g.bis; k++) {
      const phi = ((best.d0 + (best.d1 * k) / n2) * Math.PI) / 180
      gesamt += p0[g.j * n2 + k] * Math.cos(phi) + p90[g.j * n2 + k] * Math.sin(phi)
    }
  const d0 = ((((gesamt < 0 ? best.d0 + 180 : best.d0) + 180) % 360) + 360) % 360 - 180
  return { d0: Math.round(d0 * 10) / 10, d1: Math.round(best.d1 * 10) / 10, mass: best.mass, vorher }
}
