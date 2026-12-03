// Agilent-ChemStation-Dateien aus einem .D-Ordner lesen, nur so weit, wie die Vorschau es braucht: UV-Spur aus
// DAD1x.ch und Gesamtionenstrom (TIC) aus MSD1.MS. Übernommen aus Chrompotato (v2.3.2, parseCH und parseMS),
// dort an echten Messungen erprobt.
import { t } from './sprache.ts'

export type Spur = { zeiten: Float32Array; werte: Float32Array }

// Text mit Längenbyte davor, als ASCII oder UTF-16 (LE)
function pascalAscii(dv: DataView, off: number): string {
  if (off >= dv.byteLength) return ''
  const n = dv.getUint8(off)
  if (!n || n > 200) return ''
  let s = ''
  for (let i = 0; i < n && off + 1 + i < dv.byteLength; i++) s += String.fromCharCode(dv.getUint8(off + 1 + i))
  return s.trim()
}

function pascalUtf16(dv: DataView, off: number): string {
  if (off >= dv.byteLength) return ''
  const n = dv.getUint8(off)
  if (!n || n > 200) return ''
  let s = ''
  for (let i = 0; i < n && off + 3 + 2 * i <= dv.byteLength; i++) s += String.fromCharCode(dv.getUint16(off + 1 + 2 * i, true))
  return s.replace(/\0/g, '').trim()
}

// UV-Spur (oder anderes 1D-Signal) aus einer .ch-Datei; wellenlaenge aus "Sig=254,4" im Signalnamen
export function leseCh(buf: Uint8Array): Spur & { wellenlaenge: number | null } {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const kopf = pascalAscii(dv, 0)
  let off: { zeit: number; faktor: number; daten: number }
  let signal = ''
  if (kopf === '130' || kopf === '179' || kopf === '181') {
    off = { zeit: 0x11a, faktor: 0x127c, daten: 0x1800 }
    signal = pascalUtf16(dv, 0x1075)
  } else if (kopf === '30') {
    off = { zeit: 0x11a, faktor: 0x284, daten: 0x400 }
    signal = pascalAscii(dv, 0x254)
  } else throw new Error(t('.ch in unbekannter Fassung "{kopf}"', { kopf }))

  let faktor = dv.getFloat64(off.faktor, false)
  if (!Number.isFinite(faktor) || faktor === 0 || Math.abs(faktor) > 1e9) faktor = 1

  const werte: number[] = []
  if (kopf === '179') {
    for (let p = off.daten; p + 8 <= buf.byteLength; p += 8) werte.push(dv.getFloat64(p, true) * faktor)
  } else {
    // Differenzen in Blöcken: 0x10, Anzahl, dann je 2 Byte (oder -32768 und 4 Byte absolut)
    let pos = off.daten
    let v = 0
    while (pos + 2 <= buf.byteLength) {
      if (dv.getUint8(pos) !== 0x10) break
      const n = dv.getUint8(pos + 1)
      pos += 2
      if (!n) break
      for (let j = 0; j < n && pos + 2 <= buf.byteLength; j++) {
        const d = dv.getInt16(pos, false)
        pos += 2
        if (d === -32768) {
          v = dv.getInt32(pos, false)
          pos += 4
        } else v += d
        werte.push(v * faktor)
      }
    }
  }
  if (werte.length < 2) throw new Error(t('.ch ohne Messpunkte'))

  let t0: number
  let t1: number
  if (kopf === '179' || kopf === '181') {
    t0 = dv.getFloat32(off.zeit, false)
    t1 = dv.getFloat32(off.zeit + 4, false)
  } else {
    t0 = dv.getInt32(off.zeit, false)
    t1 = dv.getInt32(off.zeit + 4, false)
  }
  t0 /= 60000
  t1 /= 60000
  const zeiten = new Float32Array(werte.length)
  const dt = (t1 - t0) / (werte.length - 1)
  for (let i = 0; i < werte.length; i++) zeiten[i] = t0 + i * dt
  const m = /Sig\s*=\s*(\d+(?:\.\d+)?)/i.exec(signal)
  return { zeiten, werte: Float32Array.from(werte), wellenlaenge: m ? parseFloat(m[1]) : null }
}

// Gesamtionenstrom je Scan aus MSD1.MS (Summe aller Intensitäten)
export function leseTic(buf: Uint8Array): Spur {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const lc = /MSD Spectral/i.test(pascalAscii(dv, 0x4))
  let anzahl = lc ? dv.getUint32(0x116, false) : dv.getUint16(0x142, true)
  const start = dv.getUint16(0x10a, false) * 2 - 2
  if (start < 0x10 || start > buf.byteLength) throw new Error(t('.MS mit ungültigem Datenanfang'))
  if (!anzahl || anzahl > 5e6) anzahl = 5e6
  const zeiten: number[] = []
  const werte: number[] = []
  let pos = start
  for (let t = 0; t < anzahl; t++) {
    if (pos + 18 > buf.byteLength) break
    const rt = dv.getUint32(pos + 2, false) / 60000
    const n = dv.getUint16(pos + 12, false)
    const p0 = pos + 18
    if (p0 + n * 4 + 10 > buf.byteLength) break
    let tic = 0
    for (let j = 0; j < n; j++) {
      const roh = dv.getUint16(p0 + j * 4 + 2, false)
      tic += (roh & 0x3fff) * Math.pow(8, roh >> 14)
    }
    zeiten.push(rt)
    werte.push(tic)
    pos = p0 + n * 4 + 10
  }
  if (!werte.length) throw new Error(t('.MS ohne Scans'))
  return { zeiten: Float32Array.from(zeiten), werte: Float32Array.from(werte) }
}

// Spur auf n Punkte zwischen t0 und t1 bringen (je Abschnitt der größte Wert, Lücken mit dem vorigen gefüllt),
// auf 0 bis 1 skaliert; so liegen UV und TIC in der Vorschau auf derselben Zeitachse
export function spurVorschau(s: Spur, t0: number, t1: number, n = 280): number[] {
  const aus = new Array<number>(n).fill(-Infinity)
  const breite = (t1 - t0) / n || 1
  for (let i = 0; i < s.werte.length; i++) {
    const k = Math.floor((s.zeiten[i] - t0) / breite)
    if (k >= 0 && k < n && s.werte[i] > aus[k]) aus[k] = s.werte[i]
  }
  let vorher = Number.NaN
  for (let k = 0; k < n; k++) {
    if (aus[k] === -Infinity) aus[k] = vorher
    else vorher = aus[k]
  }
  const da = aus.filter((v) => !Number.isNaN(v))
  const min = Math.min(...da)
  const spanne = Math.max(...da) - min || 1
  return aus.map((v) => (Number.isNaN(v) ? 0 : (v - min) / spanne))
}
