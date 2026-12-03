// NMR-Messungen anderer Hersteller und Programme lesen (Rückmeldung vom 16.11.2026: seine Daten seien nur ein kleiner Teil
// dessen, was andere verwenden; die App soll möglichst viel abdecken):
// - Varian/Agilent (VnmrJ, OpenVnmrJ): Ordner mit fid und procpar
// - JCAMP-DX (.jdx, .dx): das Austauschformat, das fast jedes NMR-Programm schreibt (TopSpin, Delta, MestReNova,
//   Tischgeräte), als FID oder als verarbeitetes Spektrum
// - JEOL Delta (.jdf): die FID mit den Parametern der Messung
// Ergebnis ist eine FremdMessung; alsBruker macht daraus die Dateien einer TopSpin-Messung (acqus, fid, procs, 1r),
// damit Vorschau, NMR-Fenster und Auswertung unverändert damit arbeiten. Messwerte werden dabei nicht verändert.
// Geprüft an öffentlichen Beispieldaten (cheminfo/jcamp-data-test, nmrML/nmrML), siehe test/nmrFremd.test.ts.
import { fft, zweierpotenz } from './fft.ts'
import { brukerGrpdly } from './filter.ts'
import { t } from '../sprache.ts'

export type FremdMessung = {
  format: string // für die Anzeige, z. B. „Varian/Agilent“
  titel: string
  kern: string // 1H, 13C
  loesungsmittel: string
  pulsprogramm: string
  scans: number | null
  datum: number | null // Sekunden seit 1970
  sw_hz: number
  sfo1_MHz: number // Mitte des Spektrums
  sf_MHz: number // 0 ppm
  grpdly: number
  re: Float64Array
  im: Float64Array
  // verarbeitetes Spektrum aus der Datei, Index 0 = links (hohe ppm); so viele Punkte wie das Spektrum der App
  spektrum?: { werte: Float64Array; ppmLinks: number; ppmRechts: number }
  // true: die Datei enthält nur das verarbeitete Spektrum, die FID ist daraus zurückgerechnet
  zurueckgerechnet?: boolean
  hinweise: string[]
}

// „H1“, „^1H“, „<1H>“ → „1H“
export function kernName(roh: string): string {
  const s = roh.replace(/[\^<>\s"]/g, '')
  const m = /^([A-Za-z]{1,2})(\d{1,3})$/.exec(s)
  return m ? `${m[2]}${m[1]}` : s
}

// Lösungsmittel so, wie TopSpin sie nennt (damit die Tabelle der Restsignale der App sie kennt)
export function loesungsmittelName(roh: string): string {
  const s = roh.replace(/["<>]/g, '').trim()
  const k = s.toLowerCase().replace(/[\s_]/g, '')
  if (/^(cdcl3|chloroform-?d)/.test(k)) return 'CDCl3'
  if (/^dmso/.test(k)) return 'DMSO'
  if (/^(cd3od|meod|methanol-?d)/.test(k)) return 'MeOD'
  if (/^(d2o|deuteriumoxide)/.test(k)) return 'D2O'
  if (/^acetone/.test(k)) return 'Acetone'
  if (/^(c6d6|benzene-?d)/.test(k)) return 'C6D6'
  if (/^(cd3cn|acetonitrile-?d)/.test(k)) return 'CD3CN'
  if (/^(cd2cl2|dichloromethane-?d)/.test(k)) return 'CD2Cl2'
  return s
}

function fehler(text: string): never {
  throw new Error(text)
}

// ---------------------------------------------------------------- Varian/Agilent

// procpar: je Parameter eine Kopfzeile (Name und zehn Angaben), dann die Werte („1 599.83“ oder „1 "cd3od"“)
export function procparWerte(text: string): Record<string, string> {
  const z = text.split(/\r?\n/)
  const p: Record<string, string> = {}
  for (let i = 0; i < z.length - 1; i++) {
    const kopf = z[i].split(' ')
    if (kopf.length !== 11 || !/^[A-Za-z_]\w*$/.test(kopf[0])) continue
    const m = /^\d+\s+(.*?)\s*$/.exec(z[i + 1])
    if (!m) continue
    const wert = m[1]
    p[kopf[0]] = /^".*"$/.test(wert) ? wert.slice(1, -1) : wert.split(' ')[0]
    i++
  }
  return p
}

export function leseVarian(procpar: string, fid: Uint8Array): FremdMessung {
  const p = procparWerte(procpar)
  const zahl = (name: string) => {
    const n = Number(p[name])
    return p[name] !== undefined && p[name] !== '' && Number.isFinite(n) ? n : null
  }
  if (fid.byteLength < 60) fehler(t('Die fid ist leer.'))
  const dv = new DataView(fid.buffer, fid.byteOffset, fid.byteLength)
  // Dateikopf (32 Byte, big endian): Blöcke, Spuren je Block, Punkte je Spur, Byte je Punkt, …, Status, Blockköpfe
  const bloecke = dv.getInt32(0)
  const np = dv.getInt32(8)
  const ebytes = dv.getInt32(12)
  const status = dv.getInt16(26)
  const koepfe = Math.max(1, dv.getInt32(28))
  const gleitkomma = (status & 0x8) !== 0
  if (!(np > 0) || (ebytes !== 2 && ebytes !== 4)) fehler(t('Die fid ist keine Varian-Messung (Dateikopf nicht lesbar).'))
  const start = 32 + 28 * koepfe
  const n = Math.floor(Math.min(np, Math.floor((fid.byteLength - start) / ebytes)) / 2)
  if (n < 16) fehler(t('Die fid ist leer.'))
  const lies = (i: number) => (gleitkomma ? dv.getFloat32(start + i * 4) : ebytes === 4 ? dv.getInt32(start + i * 4) : dv.getInt16(start + i * 2))
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  // Varian dreht die Phase andersherum als Bruker: Imaginärteil mit umgekehrtem Vorzeichen, sonst läge das Spektrum
  // gespiegelt (an Messungen in CD3OD geprüft: Restsignal bei 3,31 ppm)
  for (let i = 0; i < n; i++) {
    re[i] = lies(2 * i)
    im[i] = -lies(2 * i + 1)
  }
  const sw = zahl('sw')
  const sfrq = zahl('sfrq')
  if (!sw || !sfrq || sw <= 0 || sfrq <= 0) fehler(t('procpar ist unvollständig (sw oder sfrq fehlt).'))
  const hinweise: string[] = []
  // 0 ppm: reffrq, sonst aus rfl und rfp (Lage und Frequenz der Bezugslinie, gerechnet vom rechten Rand)
  let sf = zahl('reffrq')
  if (!sf || sf <= 0) {
    const rfl = zahl('rfl')
    const rfp = zahl('rfp')
    if (rfl !== null && rfp !== null) sf = sfrq! - (rfp - rfl + sw! / 2) / 1e6
    else {
      sf = sfrq!
      hinweise.push(t('Keine Referenz in der Datei: die Mitte des Spektrums liegt bei 0 ppm.'))
    }
  }
  if (bloecke > 1) hinweise.push(t('Die Datei enthält {n} Spuren (Messreihe oder 2D). Gezeigt wird die erste.', { n: bloecke }))
  const d = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/.exec(p.time_run ?? p.time_saved ?? '')
  return {
    format: 'Varian/Agilent',
    titel: p.samplename || p.comment || '',
    kern: kernName(p.tn ?? ''),
    loesungsmittel: loesungsmittelName(p.solvent ?? ''),
    pulsprogramm: p.seqfil ?? p.pslabel ?? '',
    scans: zahl('ct') || zahl('nt'),
    datum: d ? Date.UTC(+d[1], +d[2] - 1, +d[3], +d[4], +d[5], +d[6]) / 1000 : null,
    sw_hz: sw!,
    sfo1_MHz: sfrq!,
    sf_MHz: sf,
    grpdly: 0,
    re,
    im,
    hinweise
  }
}

// ---------------------------------------------------------------- JEOL Delta (.jdf)

// Aufbau nach dem offenen Leser jeolconverter (MIT, github.com/bjonnh/jeolconverter) und an zwei öffentlichen
// Messungen nachgeprüft (cheminfo/jeol-data-test): Kopf mit festen Stellen (big endian), dann die Parameter (je 64
// Byte) und die Daten in der Byte-Reihenfolge, die im Kopf steht. Gelesen wird die 1D-FID.
const JEOL_KERNE: Record<string, string> = { proton: '1H', deuterium: '2H', carbon13: '13C', nitrogen15: '15N', fluorine19: '19F', phosphorus31: '31P', boron11: '11B', silicon29: '29Si', lithium7: '7Li', sodium23: '23Na', aluminum27: '27Al' }

// Verzögerung des Digitalfilters in Punkten aus den Parametern orders („2 54 73“: zwei Stufen mit den Ordnungen 54
// und 73) und factors („8 2“: Verkleinerung je Stufe): je Stufe (Ordnung - 1) / 2, geteilt durch die Verkleinerung
// dieser und aller folgenden Stufen
export function jeolGrpdly(orders: string, factors: string): number {
  const o = orders.trim().split(/\s+/).map(Number)
  const f = factors.trim().split(/\s+/).map(Number)
  const stufen = o[0]
  if (!Number.isInteger(stufen) || stufen < 1 || o.length < stufen + 1 || f.length < stufen || [...o, ...f].some((x) => !Number.isFinite(x))) return 0
  let summe = 0
  for (let i = 0; i < stufen; i++) {
    let teiler = 1
    for (let j = i; j < stufen; j++) teiler *= f[j]
    summe += (o[i + 1] - 1) / 2 / teiler
  }
  return summe
}

export function leseJeol(datei: Uint8Array): FremdMessung {
  if (datei.byteLength < 1360 || String.fromCharCode(...datei.subarray(0, 8)) !== 'JEOL.NMR') fehler(t('Keine JEOL-Datei (.jdf): die Kennung JEOL.NMR fehlt.'))
  const dv = new DataView(datei.buffer, datei.byteOffset, datei.byteLength)
  const klein = dv.getUint8(8) === 1
  const format = dv.getUint8(14) & 0x3f
  const breite = dv.getUint8(14) >> 6 === 0 ? 8 : 4
  const achse = dv.getUint8(24)
  const einheit = dv.getInt8(33) // Einheit der ersten Achse: 28 Sekunde (FID), 26 ppm, 13 Hertz (Spektrum)
  const text = (von: number, laenge: number) => String.fromCharCode(...datei.subarray(von, von + laenge)).split(String.fromCharCode(0))[0].trim()
  if (format !== 1) fehler(t('JEOL: die App liest bisher nur 1D-Messungen (.jdf mit einer Achse).'))
  if (einheit !== 28) fehler(t('JEOL: die Datei enthält ein verarbeitetes Spektrum, keine FID. Bitte die Rohmessung nehmen oder in Delta als JCAMP-DX speichern.'))
  if (achse !== 3 && achse !== 4) fehler(t('JEOL: die FID ist nicht komplex aufgenommen; das liest die App bisher nicht.'))
  const punkte = dv.getUint32(176)
  const bis = Math.min(punkte, dv.getUint32(240) + 1)
  const paramStart = dv.getUint32(1212)
  const datenStart = dv.getUint32(1284)
  // Parameter: Name → Wert (Zahlen in der Grundeinheit: der Vorsatz der Einheit ist eingerechnet)
  const p: Record<string, string | number> = {}
  const anzahl = dv.getUint32(paramStart + 8, klein) + 1
  for (let i = 0; i < anzahl; i++) {
    const o = paramStart + 16 + i * 64
    if (o + 64 > datei.byteLength) break
    const typ = dv.getInt32(o + 32, klein)
    const name = text(o + 36, 28).replace(/ /g, '').toLowerCase()
    if (!name) continue
    if (typ === 0) p[name] = text(o + 16, 16)
    else if (typ === 1) p[name] = dv.getInt32(o + 16, klein)
    else if (typ === 2) {
      // Vorsatz der Einheit: obere vier Bit als Zahl mit Vorzeichen (1 = Milli, -1 = Kilo), je Schritt 10^-3
      const roh = dv.getUint8(o + 6) >> 4
      const vorsatz = roh > 7 ? roh - 16 : roh
      p[name] = dv.getFloat64(o + 16, klein) * 10 ** (-3 * vorsatz)
    }
  }
  const zahl = (name: string) => (typeof p[name] === 'number' && Number.isFinite(p[name] as number) ? (p[name] as number) : null)
  const wort = (name: string) => (typeof p[name] === 'string' ? (p[name] as string) : '')
  const frequenz = zahl('x_freq')
  const sw = zahl('x_sweep')
  if (!frequenz || !sw || frequenz <= 0 || sw <= 0) fehler(t('JEOL: Messfrequenz oder spektrale Breite fehlt in der Datei (X_FREQ, X_SWEEP).'))
  const n = bis
  if (n < 16 || datenStart + 2 * punkte * breite > datei.byteLength) fehler(t('Die fid ist leer.'))
  const lies = (i: number) => (breite === 8 ? dv.getFloat64(datenStart + i * 8, klein) : dv.getFloat32(datenStart + i * 4, klein))
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  // JEOL dreht andersherum als Bruker: Imaginärteil mit umgekehrtem Vorzeichen (an Messungen in CD3OD geprüft)
  for (let i = 0; i < n; i++) {
    re[i] = lies(i)
    im[i] = -lies(punkte + i)
  }
  const hinweise: string[] = []
  // 0 ppm liegt bei X_FREQ, die Mitte des Spektrums bei X_OFFSET (ppm)
  const mitte = zahl('x_offset')
  if (mitte === null) hinweise.push(t('Keine Referenz in der Datei: die Mitte des Spektrums liegt bei 0 ppm.'))
  const sf = frequenz! / 1e6
  // Datum der Messung: Jahr ab 1990 in sieben Bit, Monat in vier, Tag in fünf
  const b0 = dv.getUint8(400)
  const b1 = dv.getUint8(401)
  const jahr = 1990 + (b0 >> 1)
  const monat = ((b0 << 3) & 8) + (b1 >> 5)
  const tag = b1 & 31
  const kern = wort('x_domain')
  return {
    format: 'JEOL Delta',
    titel: text(48, 124) || wort('sample_id'),
    kern: JEOL_KERNE[kern.toLowerCase()] ?? kernName(kern),
    loesungsmittel: loesungsmittelName(wort('solvent')),
    pulsprogramm: wort('experiment'),
    scans: zahl('total_scans') ?? zahl('scans'),
    datum: monat >= 1 && monat <= 12 && tag >= 1 ? Date.UTC(jahr, monat - 1, tag, 12) / 1000 : null,
    sw_hz: sw!,
    sfo1_MHz: sf * (1 + (mitte ?? 0) / 1e6),
    sf_MHz: sf,
    grpdly: wort('digital_filter').toUpperCase() === 'FALSE' ? 0 : jeolGrpdly(wort('orders'), wort('factors')),
    re,
    im,
    hinweise
  }
}

// ---------------------------------------------------------------- JCAMP-DX

// Namen ohne Leerzeichen, Bindestrich, Schrägstrich und Unterstrich vergleichen, wie die Norm es vorsieht
// („DATA CLASS“ = „DATACLASS“, „VAR_NAME“ = „VARNAME“, „JCAMP-DX“ = „JCAMPDX“)
const marke = (s: string) => s.toUpperCase().replace(/[\s\-/_]/g, '')

type Tabelle = { symbol: string; zeilen: string[] }
type Block = { kopf: Record<string, string>; tabellen: Tabelle[] }

export function jcampBloecke(text: string): Block[] {
  const bloecke: Block[] = []
  let b: Block | null = null
  let tab: Tabelle | null = null
  for (const roh of text.split(/\r?\n/)) {
    if (roh.startsWith('##')) {
      tab = null
      const gleich = roh.indexOf('=')
      if (gleich < 0) continue
      const name = marke(roh.slice(2, gleich))
      const k = roh.indexOf('$$', gleich)
      let wert = (k >= 0 ? roh.slice(gleich + 1, k) : roh.slice(gleich + 1)).trim()
      if (/^<.*>$/.test(wert)) wert = wert.slice(1, -1)
      if (name === 'TITLE') {
        b = { kopf: {}, tabellen: [] }
        bloecke.push(b)
      }
      if (!b || name === '') continue
      if (name === 'END') continue
      if (name === 'XYDATA' || name === 'DATATABLE' || name === 'XYPOINTS' || name === 'PEAKTABLE') {
        // (X++(Y..Y)) oder (X++(R..R)), XYDATA: das Zeichen in der inneren Klammer sagt, welche Größe folgt
        const m = /\(\s*X\s*\+\+\s*\(\s*([A-Z])\s*\.\.\s*[A-Z]\s*\)\s*\)/i.exec(wert)
        tab = m ? { symbol: m[1].toUpperCase(), zeilen: [] } : null
        if (tab) b.tabellen.push(tab)
        continue
      }
      // der erste Wert zählt (NTUPLES wiederholt z. B. ##PAGE)
      if (!(name in b.kopf)) b.kopf[name] = wert
    } else if (tab && roh.trim() !== '') tab.zeilen.push(roh)
  }
  return bloecke
}

// Wertezeilen einer Tabelle (X++(Y..Y)) lesen: AFFN (Zahlen mit Leerzeichen) oder ASDF (gepackt: SQZ, DIF, DUP).
// Der erste Wert jeder Zeile ist die Abszisse und wird übergangen. Endete die Zeile davor mit einer Differenz, ist
// der erste Ordinatenwert der neuen Zeile nur die Prüfwiederholung und zählt nicht mit.
const SQZ = '@ABCDEFGHIabcdefghi'
const DIF = '%JKLMNOPQRjklmnopqr'
const DUP = 'STUVWXYZs'
export function jcampWerte(zeilen: string[]): Float64Array {
  const aus: number[] = []
  let letzter = 0
  let differenz = 0
  let warDiff = false
  for (const roh of zeilen) {
    const k = roh.indexOf('$$')
    const z = (k >= 0 ? roh.slice(0, k) : roh).trim()
    if (!z) continue
    const teile = z.split(/[\s,;]+/)
    if (teile.every((x) => x !== '' && Number.isFinite(Number(x)))) {
      // AFFN: reine Zahlen
      for (let i = 1; i < teile.length; i++) aus.push(Number(teile[i]))
      warDiff = false
      continue
    }
    let i = 0
    const zahl = (): string => {
      const a = i
      while (i < z.length && ((z[i] >= '0' && z[i] <= '9') || z[i] === '.')) i++
      return z.slice(a, i)
    }
    // Abszisse: Vorzeichen, Ziffern, Punkt
    if (z[i] === '+' || z[i] === '-') i++
    zahl()
    let erster = true
    const neu = (v: number, diff: boolean): void => {
      if (erster && warDiff) {
        // Prüfwiederholung des letzten Werts der Zeile davor
        erster = false
        letzter = v
        warDiff = diff
        return
      }
      erster = false
      aus.push(v)
      letzter = v
      warDiff = diff
    }
    while (i < z.length) {
      const c = z[i]
      if (c === ' ' || c === '\t' || c === ',') {
        i++
        continue
      }
      let p: number
      if (c === '+' || c === '-' || (c >= '0' && c <= '9') || c === '.') {
        const vz = c === '-' ? -1 : 1
        if (c === '+' || c === '-') i++
        neu(vz * Number(zahl()), false)
      } else if ((p = SQZ.indexOf(c)) >= 0) {
        i++
        const ziffer = p <= 9 ? p : p - 9
        neu((p <= 9 ? 1 : -1) * Number(`${ziffer}${zahl()}`), false)
      } else if ((p = DIF.indexOf(c)) >= 0) {
        i++
        const ziffer = p <= 9 ? p : p - 9
        differenz = (p <= 9 ? 1 : -1) * Number(`${ziffer}${zahl()}`)
        neu(letzter + differenz, true)
      } else if ((p = DUP.indexOf(c)) >= 0) {
        i++
        const mal = Number(`${p + 1}${zahl()}`)
        for (let j = 1; j < mal; j++) neu(warDiff ? letzter + differenz : letzter, warDiff)
      } else fehler(t('JCAMP-DX: unerwartetes Zeichen „{zeichen}“ in den Daten.', { zeichen: c }))
    }
  }
  return Float64Array.from(aus)
}

const liste = (s: string | undefined) => (s ?? '').split(',').map((x) => x.trim())
const num = (s: string | undefined): number | null => {
  const n = Number(s)
  return s !== undefined && s.trim() !== '' && Number.isFinite(n) ? n : null
}

function jcampDatum(k: Record<string, string>): number | null {
  const s = k.LONGDATE ?? k.DATE ?? ''
  let m = /(\d{4})[/-](\d{1,2})[/-](\d{1,2})/.exec(s)
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], 12) / 1000
  m = /(\d{1,2})[/.](\d{1,2})[/.](\d{4})/.exec(s)
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], 12) / 1000
  const d = Date.parse(s)
  return Number.isFinite(d) ? Math.round(d / 1000) : null
}

// ##.SHIFT REFERENCE= INTERNAL, CDCl3, 1, 15.47866 → Punkt (ab 1) und ppm
function bezug(k: Record<string, string>): { punkt: number; ppm: number } | null {
  const teile = liste(k['.SHIFTREFERENCE'])
  if (teile.length < 4) return null
  const punkt = Number(teile[teile.length - 2])
  const ppm = Number(teile[teile.length - 1])
  return Number.isFinite(punkt) && Number.isFinite(ppm) && punkt >= 1 ? { punkt, ppm } : null
}

export function leseJcamp(text: string): FremdMessung {
  const bloecke = jcampBloecke(text)
  const b = bloecke.find((x) => /NMR\s*(FID|SPECTRUM)/i.test(x.kopf.DATATYPE ?? '') && x.tabellen.length > 0)
  if (!b) {
    if (bloecke.some((x) => /ND\s*NMR|NMR\s*PEAK/i.test(x.kopf.DATATYPE ?? ''))) fehler(t('JCAMP-DX: 2D-Spektren und Peaklisten liest die App bisher nicht.'))
    fehler(t('JCAMP-DX: keine NMR-Messung in der Datei (DATA TYPE ist weder NMR FID noch NMR SPECTRUM).'))
  }
  const k = b.kopf
  const istFid = /FID/i.test(k.DATATYPE)
  const symbole = liste(k.SYMBOL).map((s) => s.toUpperCase())
  const spalte = (name: string, symbol: string): number | null => {
    const i = symbole.indexOf(symbol)
    return i >= 0 ? num(liste(k[name])[i]) : null
  }
  const tab = (symbol: string) => b.tabellen.find((x) => x.symbol === symbol)
  const hinweise: string[] = []
  const obs = num(k['.OBSERVEFREQUENCY']) ?? num(k.$SFO1) ?? num(k.$SF) ?? num(k.$BF1)
  if (!obs || obs <= 0) fehler(t('JCAMP-DX: die Messfrequenz fehlt (.OBSERVE FREQUENCY).'))
  const gemeinsam = {
    titel: k.TITLE ?? '',
    kern: kernName(k['.OBSERVENUCLEUS'] ?? k.$NUC1 ?? ''),
    loesungsmittel: loesungsmittelName(k['.SOLVENTNAME'] ?? k['.SOLVENT'] ?? k.$SOLVENT ?? ''),
    pulsprogramm: k['.PULSESEQUENCE'] ?? k.$PULPROG ?? '',
    scans: num(k['.AVERAGES']) ?? num(k.$NS),
    datum: jcampDatum(k)
  }
  const herkunft = [k.ORIGIN, k.SPECTROMETERDATASYSTEM].filter(Boolean).join(', ')
  const format = herkunft ? `JCAMP-DX (${herkunft.slice(0, 60)})` : 'JCAMP-DX'

  if (istFid) {
    const r = tab('R')
    const i = tab('I')
    if (!r || !i) fehler(t('JCAMP-DX: die FID braucht Real- und Imaginärteil (zwei Seiten R und I).'))
    if (/SEQUENTIAL/i.test(k['.ACQUISITIONMODE'] ?? '')) fehler(t('JCAMP-DX: nacheinander aufgenommene FIDs (SEQUENTIAL) liest die App bisher nicht.'))
    const fr = spalte('FACTOR', 'R') ?? 1
    const fi = spalte('FACTOR', 'I') ?? 1
    const re = jcampWerte(r!.zeilen)
    const im = jcampWerte(i!.zeilen)
    const n = Math.min(re.length, im.length)
    if (n < 16) fehler(t('Die fid ist leer.'))
    const soll = spalte('VARDIM', 'R')
    if (soll && Math.abs(soll - re.length) > 1) hinweise.push(t('JCAMP-DX: {ist} statt {soll} Punkte gelesen.', { ist: re.length, soll }))
    // Zeit je Punkt aus erstem und letztem Wert der Zeitachse
    const t0 = spalte('FIRST', 'X')
    const t1 = spalte('LAST', 'X')
    const zeit = t0 !== null && t1 !== null && t1 > t0 ? (t1 - t0) / (n - 1) : null
    const sw = num(k.$SWH) ?? (zeit ? 1 / zeit : null)
    if (!sw || sw <= 0) fehler(t('JCAMP-DX: die spektrale Breite lässt sich nicht bestimmen.'))
    const sfo1 = num(k.$SFO1) ?? obs!
    let sf = num(k.$SF) ?? num(k.$BF1)
    if (!sf) {
      // Bezugspunkt des Spektrums: Anteil der Breite vom linken Rand; ohne Angabe der Punktzahl des Spektrums gilt
      // Punkt 1 als linker Rand und alles andere als Mitte
      const bz = bezug(k)
      if (bz) {
        const mitte = bz.punkt <= 1 ? bz.ppm - sw! / obs! / 2 : bz.ppm
        sf = sfo1 / (1 + mitte / 1e6)
      } else {
        sf = sfo1
        hinweise.push(t('Keine Referenz in der Datei: die Mitte des Spektrums liegt bei 0 ppm.'))
      }
    }
    // Vorzeichen des Imaginärteils: Bruker wie in der fid; Geräte, die andersherum drehen, stehen in dieser Liste
    // (an den Beispieldateien der Hersteller geprüft)
    const gespiegelt = JCAMP_GESPIEGELT.test(`${k.ORIGIN ?? ''} ${k.OWNER ?? ''} ${k.SPECTROMETERDATASYSTEM ?? ''}`)
    const a = new Float64Array(n)
    const c = new Float64Array(n)
    for (let j = 0; j < n; j++) {
      a[j] = re[j] * fr
      c[j] = (gespiegelt ? -1 : 1) * im[j] * fi
    }
    return { format, ...gemeinsam, sw_hz: sw!, sfo1_MHz: sfo1, sf_MHz: sf, grpdly: brukerGrpdly(k.$GRPDLY, k.$DECIM, k.$DSPFVS), re: a, im: c, hinweise }
  }

  // verarbeitetes Spektrum: XYDATA (Y) oder die Seite mit dem Realteil (R)
  const y = tab('Y') ?? tab('R')
  if (!y) fehler(t('JCAMP-DX: keine Werte gefunden (XYDATA).'))
  const faktor = (y!.symbol === 'Y' ? num(k.YFACTOR) : spalte('FACTOR', 'R')) ?? 1
  let werte = jcampWerte(y!.zeilen)
  const n = werte.length
  if (n < 16) fehler(t('Das Spektrum (1r) ist leer.'))
  for (let j = 0; j < n; j++) werte[j] *= faktor
  const x0 = y!.symbol === 'Y' ? num(k.FIRSTX) : spalte('FIRST', 'X')
  const x1 = y!.symbol === 'Y' ? num(k.LASTX) : spalte('LAST', 'X')
  if (x0 === null || x1 === null || x0 === x1) fehler(t('JCAMP-DX: die Achse fehlt (FIRSTX, LASTX).'))
  const einheit = (y!.symbol === 'Y' ? k.XUNITS : liste(k.UNITS)[symbole.indexOf('X')]) ?? ''
  const sf = num(k.$SF) ?? obs!
  const jePpm = /PPM/i.test(einheit) ? 1 : sf
  let ppmLinks: number
  let ppmRechts: number
  const bz = bezug(k)
  if (bz && !/PPM/i.test(einheit)) {
    // Bezugspunkt: Punkt bz.punkt liegt bei bz.ppm, die Achse fällt von dort mit dem Punktabstand (so schreibt
    // TopSpin: Hz vom Rand gezählt, nicht von 0 ppm)
    const schritt = Math.abs(x1! - x0!) / (n - 1) / jePpm
    ppmLinks = bz.ppm + (bz.punkt - 1) * schritt
    ppmRechts = ppmLinks - (n - 1) * schritt
  } else {
    ppmLinks = x0! / jePpm
    ppmRechts = x1! / jePpm
    if (ppmLinks < ppmRechts) {
      werte = werte.reverse()
      ;[ppmLinks, ppmRechts] = [ppmRechts, ppmLinks]
    }
  }
  if (n !== zweierpotenz(n)) hinweise.push(t('Das Spektrum hat {n} Punkte; für die Auswertung ist es auf {p} Punkte umgerechnet (linear zwischen den Punkten).', { n, p: zweierpotenz(n) }))
  return { format, ...gemeinsam, ...ausSpektrum(werte, ppmLinks, ppmRechts, sf), hinweise }
}

// Hersteller, deren JCAMP-FID andersherum dreht als Bruker (Imaginärteil mit umgekehrtem Vorzeichen).
// Geprüft an Beispieldateien: Oxford Instruments dreht andersherum; Bruker, Nanalysis und Q Magnetics nicht. Andere
// Hersteller gelten bis zum Gegenbeweis wie Bruker.
const JCAMP_GESPIEGELT = /oxford/i

// Aus einem verarbeiteten Spektrum (links hohe ppm) die Angaben der Messung und eine FID, die mit der Verarbeitung
// der App (ohne Fenster, ohne Phase) genau dieses Spektrum wieder ergibt. Hat das Spektrum keine Zweierpotenz an
// Punkten (z. B. ein Ausschnitt aus MestReNova), wird es über dieselbe Achse auf die nächste Zweierpotenz umgerechnet,
// linear zwischen den Nachbarpunkten. (Zuerst rechts mit Nullen aufgefüllt, 16.11.2026: die Auswertung schätzte das
// Rauschen dann aus den Nullen und hielt alles für Signale.)
export function ausSpektrum(werte: Float64Array, ppmLinks: number, ppmRechts: number, sf: number): Pick<FremdMessung, 'sw_hz' | 'sfo1_MHz' | 'sf_MHz' | 'grpdly' | 're' | 'im' | 'spektrum' | 'zurueckgerechnet'> {
  const n = werte.length
  const p = zweierpotenz(n)
  const voll = new Float64Array(p)
  if (p === n) voll.set(werte)
  else
    for (let j = 0; j < p; j++) {
      const x = (j * (n - 1)) / (p - 1)
      const i = Math.min(n - 2, Math.floor(x))
      voll[j] = werte[i] + (werte[i + 1] - werte[i]) * (x - i)
    }
  const schritt = (ppmLinks - ppmRechts) / (p - 1)
  const breite = schritt * p // ppm
  const mitte = ppmLinks - breite / 2
  // Umkehrung von transformiere: Punkt j des Spektrums ist Punkt (p/2 - j) der Fourier-Transformierten
  const h = p / 2
  const re = new Float64Array(p)
  const im = new Float64Array(p)
  for (let j = 0; j < p; j++) re[(h - j + p) % p] = voll[j]
  fft(re, im, true)
  // nur der Teil ab der Zeit 0 (doppelt gezählt), dann ergibt die Transformation wieder den Realteil
  const m = h + 1
  const fr = new Float64Array(m)
  const fi = new Float64Array(m)
  fr[0] = re[0]
  fi[0] = im[0]
  for (let j = 1; j < h; j++) {
    fr[j] = 2 * re[j]
    fi[j] = 2 * im[j]
  }
  fr[h] = re[h]
  fi[h] = im[h]
  return {
    sw_hz: breite * sf,
    sfo1_MHz: sf * (1 + mitte / 1e6),
    sf_MHz: sf,
    grpdly: 0,
    re: fr,
    im: fi,
    spektrum: { werte: voll, ppmLinks, ppmRechts },
    zurueckgerechnet: true
  }
}

// ---------------------------------------------------------------- als TopSpin-Messung

export type BrukerDateien = { acqus: string; fid: Uint8Array; procs: string; r1: Uint8Array | null; titel: string }

export function alsBruker(m: FremdMessung): BrukerDateien {
  const n = m.re.length
  const fid = new Uint8Array(n * 16)
  const dv = new DataView(fid.buffer)
  for (let i = 0; i < n; i++) {
    dv.setFloat64(i * 16, m.re[i], true)
    dv.setFloat64(i * 16 + 8, m.im[i], true)
  }
  const zeile = (name: string, wert: string | number) => `##$${name}= ${wert}\n`
  const acqus =
    zeile('TD', 2 * n) +
    zeile('SW_h', m.sw_hz) +
    zeile('SFO1', m.sfo1_MHz) +
    zeile('BF1', m.sf_MHz) +
    zeile('NUC1', `<${m.kern}>`) +
    zeile('SOLVENT', `<${m.loesungsmittel}>`) +
    zeile('PULPROG', `<${m.pulsprogramm}>`) +
    (m.scans !== null ? zeile('NS', m.scans) : '') +
    (m.datum !== null ? zeile('DATE', Math.round(m.datum)) : '') +
    zeile('GRPDLY', m.grpdly) +
    zeile('DTYPA', 2) +
    zeile('BYTORDA', 0)
  let procs = zeile('SF', m.sf_MHz)
  let r1: Uint8Array | null = null
  if (m.spektrum) {
    const s = m.spektrum
    const p = s.werte.length
    r1 = new Uint8Array(p * 8)
    const d1 = new DataView(r1.buffer)
    for (let i = 0; i < p; i++) d1.setFloat64(i * 8, s.werte[i], true)
    const breite = ((s.ppmLinks - s.ppmRechts) * p) / (p - 1)
    procs += zeile('SI', p) + zeile('OFFSET', s.ppmLinks) + zeile('SW_p', breite * m.sf_MHz) + zeile('DTYPP', 2) + zeile('BYTORDP', 0) + zeile('NC_proc', 0)
    // das Spektrum ist schon verarbeitet: kein Fenster, keine Phase
    if (m.zurueckgerechnet) procs += zeile('WDW', 0) + zeile('LB', 0) + zeile('PHC0', 0) + zeile('PHC1', 0)
  }
  const zusatz = [m.format, ...(m.zurueckgerechnet ? [t('Verarbeitetes Spektrum aus der Datei; die FID hat die App daraus zurückgerechnet.')] : []), ...m.hinweise]
  return { acqus, fid, procs, r1, titel: [m.titel.trim(), ...zusatz].filter(Boolean).join('\n') }
}
