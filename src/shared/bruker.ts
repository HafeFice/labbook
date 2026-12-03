// NMR-Spektren aus TopSpin (Bruker) lesen: das verarbeitete Spektrum pdata/<n>/1r mit seinen Parametern (procs)
// und den Messparametern (acqus). Werte werden nicht verändert, nur mit dem Skalierungsfaktor aus procs gelesen.
import { t } from './sprache.ts'

// JCAMP-Parameterdatei: Zeilen "##$SI= 65536" oder "##$NUC1= <1H>". Listen ("(0..63)" mit Werten in den
// Folgezeilen) werden nicht gebraucht und nicht gelesen.
export function jcampParameter(text: string): Record<string, string> {
  const p: Record<string, string> = {}
  for (const m of text.matchAll(/^##\$?([^=\r\n]+)=[ \t]*(.*)$/gm)) {
    const wert = m[2].trim()
    p[m[1].trim().toUpperCase()] = /^<.*>$/.test(wert) ? wert.slice(1, -1) : wert
  }
  return p
}

export type BrukerSpektrum = {
  titel: string
  kern: string
  loesungsmittel: string
  frequenz_MHz: number | null
  pulsprogramm: string
  scans: number | null
  datum: string
  ppmLinks: number
  ppmRechts: number
  werte: Float32Array
}

function zahlOderNull(v: string | undefined): number | null {
  const n = Number(v)
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : null
}

export function brukerSpektrum(procs: string, acqus: string, r1: Uint8Array, titel = ''): BrukerSpektrum {
  const p = jcampParameter(procs)
  const a = jcampParameter(acqus)
  const si = Number(p.SI)
  const offset = Number(p.OFFSET)
  const sw = Number(p.SW_P)
  const sf = Number(p.SF)
  if (!(si > 0) || !Number.isFinite(offset) || !(sw > 0) || !(sf > 0)) throw new Error(t('{datei} ist unvollständig (SI, OFFSET, SW_p oder SF fehlt).', { datei: 'procs' }))
  // DTYPP 0: 32-Bit-Ganzzahlen mal 2^NC_proc, 2: 64-Bit-Gleitkomma; BYTORDP 0: little endian, 1: big endian
  const gleitkomma = p.DTYPP === '2'
  const breite = gleitkomma ? 8 : 4
  const klein = p.BYTORDP !== '1'
  const faktor = 2 ** (Number(p.NC_PROC) || 0)
  const n = Math.min(si, Math.floor(r1.byteLength / breite))
  if (n < 2) throw new Error(t('Das Spektrum (1r) ist leer.'))
  const dv = new DataView(r1.buffer, r1.byteOffset, r1.byteLength)
  const werte = new Float32Array(n)
  for (let i = 0; i < n; i++) werte[i] = gleitkomma ? dv.getFloat64(i * 8, klein) : dv.getInt32(i * 4, klein) * faktor
  // Punkt i liegt bei OFFSET - i * SW_p / SF / SI (ppm), wie in TopSpin
  const schritt = sw / sf / si
  const sek = Number(a.DATE)
  return {
    titel: titel.trim(),
    kern: a.NUC1 ?? '',
    loesungsmittel: a.SOLVENT ?? '',
    frequenz_MHz: zahlOderNull(a.SFO1) ?? sf,
    pulsprogramm: a.PULPROG ?? '',
    scans: zahlOderNull(a.NS),
    datum: Number.isFinite(sek) && sek > 0 ? new Date(sek * 1000).toISOString().slice(0, 10) : '',
    ppmLinks: offset,
    ppmRechts: offset - (n - 1) * schritt,
    werte
  }
}

// In TopSpin gepickte Peaks (pdata/<n>/peaklist.xml): <Peak1D F1="7.2600" intensity="1.2e6" .../>
export function brukerPeaks(xml: string): { ppm: number; intensitaet: number }[] {
  const peaks: { ppm: number; intensitaet: number }[] = []
  for (const m of xml.matchAll(/<Peak1D\b([^>]*)>/g)) {
    const attr = Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1].toLowerCase(), x[2]]))
    const ppm = Number(attr.f1)
    if (Number.isFinite(ppm)) peaks.push({ ppm, intensitaet: Number(attr.intensity) || 0 })
  }
  return peaks
}

// Kleine Vorschau eines Spektrums: n Punkte, je Abschnitt der größte Wert, auf 0 bis 1 gebracht (0 = kleinster,
// 1 = größter Wert im ganzen Spektrum). Schmale Signale bleiben so sichtbar.
export function vorschauLinie(werte: ArrayLike<number>, n = 260): number[] {
  const len = werte.length
  if (!len) return []
  const anzahl = Math.min(n, len)
  const aus: number[] = []
  for (let i = 0; i < anzahl; i++) {
    const von = Math.floor((i * len) / anzahl)
    const bis = Math.max(von + 1, Math.floor(((i + 1) * len) / anzahl))
    let m = -Infinity
    for (let j = von; j < bis; j++) if (werte[j] > m) m = werte[j]
    aus.push(m)
  }
  let min = Infinity
  let max = -Infinity
  for (const v of aus) {
    if (v < min) min = v
    if (v > max) max = v
  }
  const spanne = max - min || 1
  return aus.map((v) => (v - min) / spanne)
}
