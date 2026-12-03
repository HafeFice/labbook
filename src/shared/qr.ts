// QR-Code für Etiketten, ohne fremde Bibliothek und ohne Netz (Rückmeldung vom 07.11.2026: „QR als kleinen Button mit
// Symbol, ich benutz aber keine QR, also als Zusatzfeature mit reinnehmen“). Nur, was ein Etikett braucht:
// Byte-Modus (UTF-8), Fehlerkorrektur M (etwa 15 % dürfen fehlen), Versionen 1 bis 10 (bis 213 Byte). Aufbau nach
// ISO/IEC 18004 in derselben Reihenfolge wie Nayukis freier QR-Code-Generator (MIT): Daten in Codewörter,
// Reed-Solomon je Block, verschränkt, im Zickzack in die Matrix, die Maske mit der kleinsten Strafe.

export type QrMatrix = boolean[][] // [zeile][spalte], true = dunkel

const EC_JE_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26] // Stufe M, Version 1 bis 10
const BLOECKE = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5]
export const QR_MAX_VERSION = 10

// Module für Daten und Fehlerkorrektur (ohne Such-, Takt-, Ausrichtungs-, Format- und Versionsmuster)
function rohModule(v: number): number {
  let n = (16 * v + 128) * v + 64
  if (v >= 2) {
    const a = Math.floor(v / 7) + 2
    n -= (25 * a - 10) * a - 55
    if (v >= 7) n -= 36
  }
  return n
}
export function datenCodewoerter(v: number): number {
  return Math.floor(rohModule(v) / 8) - EC_JE_BLOCK[v] * BLOECKE[v]
}

// Rechnen im Körper GF(256) mit dem Polynom x⁸ + x⁴ + x³ + x² + 1
function gfMal(x: number, y: number): number {
  let z = 0
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d)
    z ^= ((y >>> i) & 1) * x
  }
  return z & 0xff
}
export function rsTeiler(grad: number): number[] {
  const aus = new Array<number>(grad).fill(0)
  aus[grad - 1] = 1
  let wurzel = 1
  for (let i = 0; i < grad; i++) {
    for (let j = 0; j < aus.length; j++) {
      aus[j] = gfMal(aus[j], wurzel)
      if (j + 1 < aus.length) aus[j] ^= aus[j + 1]
    }
    wurzel = gfMal(wurzel, 0x02)
  }
  return aus
}
export function rsRest(daten: number[], teiler: number[]): number[] {
  const aus = new Array<number>(teiler.length).fill(0)
  for (const b of daten) {
    const f = b ^ (aus.shift() as number)
    aus.push(0)
    teiler.forEach((c, i) => (aus[i] ^= gfMal(c, f)))
  }
  return aus
}

// 15 Formatbits: Stufe M (00) und Maske, BCH-geschützt, mit 101010000010010 maskiert
export function formatBits(maske: number): number {
  const d = (0 << 3) | maske
  let r = d
  for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537)
  return ((d << 10) | r) ^ 0x5412
}
// 18 Versionsbits (ab Version 7)
export function versionBits(v: number): number {
  let r = v
  for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25)
  return (v << 12) | r
}
export function ausrichtung(v: number): number[] {
  if (v === 1) return []
  const n = v * 4 + 17
  const anzahl = Math.floor(v / 7) + 2
  const schritt = Math.floor((v * 8 + anzahl * 3 + 5) / (anzahl * 4 - 4)) * 2
  const aus = [6]
  for (let p = n - 7; aus.length < anzahl; p -= schritt) aus.splice(1, 0, p)
  return aus
}

// Datencodewörter in Blöcke, je Block die Fehlerkorrektur, dann spaltenweise verschränkt
export function mitFehlerkorrektur(daten: number[], v: number): number[] {
  const anzahl = BLOECKE[v]
  const ec = EC_JE_BLOCK[v]
  const roh = Math.floor(rohModule(v) / 8)
  const kurz = anzahl - (roh % anzahl)
  const kurzLaenge = Math.floor(roh / anzahl)
  const teiler = rsTeiler(ec)
  const bloecke: number[][] = []
  for (let i = 0, k = 0; i < anzahl; i++) {
    const d = daten.slice(k, k + kurzLaenge - ec + (i < kurz ? 0 : 1))
    k += d.length
    const r = rsRest(d, teiler)
    if (i < kurz) d.push(0)
    bloecke.push([...d, ...r])
  }
  const aus: number[] = []
  for (let i = 0; i < bloecke[0].length; i++)
    bloecke.forEach((b, j) => {
      if (i !== kurzLaenge - ec || j >= kurz) aus.push(b[i])
    })
  return aus
}

// Text als Datencodewörter (Byte-Modus) für die kleinste Version, in die er passt; null, wenn er zu lang ist
export function datenFuer(text: string): { v: number; daten: number[] } | null {
  const bytes = [...new TextEncoder().encode(text)]
  let v = 1
  while (v <= QR_MAX_VERSION && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > datenCodewoerter(v) * 8) v++
  if (v > QR_MAX_VERSION) return null
  const kap = datenCodewoerter(v) * 8
  const bits: number[] = []
  const dazu = (wert: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((wert >>> i) & 1)
  }
  dazu(0b0100, 4)
  dazu(bytes.length, v < 10 ? 8 : 16)
  for (const b of bytes) dazu(b, 8)
  dazu(0, Math.min(4, kap - bits.length))
  dazu(0, (8 - (bits.length % 8)) % 8)
  for (let p = 0xec; bits.length < kap; p ^= 0xec ^ 0x11) dazu(p, 8)
  const daten: number[] = []
  for (let i = 0; i < bits.length; i += 8) daten.push(bits.slice(i, i + 8).reduce((s, b) => (s << 1) | b, 0))
  return { v, daten }
}

const MASKEN: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
]

// Strafpunkte einer fertigen Matrix (Regeln 1 bis 4 der Norm); die Maske mit den wenigsten wird genommen
export function strafe(m: QrMatrix): number {
  const n = m.length
  let p = 0
  const MUSTER = ['10111010000', '00001011101']
  for (const quer of [true, false]) {
    for (let a = 0; a < n; a++) {
      const zeile = Array.from({ length: n }, (_, b) => (quer ? m[a][b] : m[b][a]))
      let lauf = 1
      for (let b = 1; b < n; b++) {
        if (zeile[b] === zeile[b - 1]) {
          lauf++
          if (lauf === 5) p += 3
          else if (lauf > 5) p++
        } else lauf = 1
      }
      const s = zeile.map((x) => (x ? '1' : '0')).join('')
      for (const muster of MUSTER) for (let i = s.indexOf(muster); i >= 0; i = s.indexOf(muster, i + 1)) p += 40
    }
  }
  for (let y = 0; y < n - 1; y++)
    for (let x = 0; x < n - 1; x++) {
      const c = m[y][x]
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3
    }
  const dunkel = m.reduce((s, z) => s + z.filter(Boolean).length, 0)
  const k = Math.ceil(Math.abs(dunkel * 20 - n * n * 10) / (n * n)) - 1
  return p + Math.max(0, k) * 10
}

export function qrCode(text: string): { matrix: QrMatrix; version: number; maske: number } | null {
  const d = datenFuer(text)
  if (!d) return null
  const { v } = d
  const alle = mitFehlerkorrektur(d.daten, v)
  const n = v * 4 + 17
  const m: QrMatrix = Array.from({ length: n }, () => new Array<boolean>(n).fill(false))
  const fest: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false))
  const setze = (x: number, y: number, dunkel: boolean) => {
    m[y][x] = dunkel
    fest[y][x] = true
  }
  // Taktlinien, Suchmuster mit hellem Rand, Ausrichtungsmuster
  for (let i = 0; i < n; i++) {
    setze(6, i, i % 2 === 0)
    setze(i, 6, i % 2 === 0)
  }
  for (const [cx, cy] of [
    [3, 3],
    [n - 4, 3],
    [3, n - 4]
  ])
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx
        const y = cy + dy
        const a = Math.max(Math.abs(dx), Math.abs(dy))
        if (x >= 0 && x < n && y >= 0 && y < n) setze(x, y, a !== 2 && a !== 4)
      }
  const pos = ausrichtung(v)
  const k = pos.length
  for (let i = 0; i < k; i++)
    for (let j = 0; j < k; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === k - 1) || (i === k - 1 && j === 0)) continue
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setze(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
    }
  const zeichneFormat = (maske: number) => {
    const b = formatBits(maske)
    const bit = (i: number) => ((b >>> i) & 1) === 1
    for (let i = 0; i <= 5; i++) setze(8, i, bit(i))
    setze(8, 7, bit(6))
    setze(8, 8, bit(7))
    setze(7, 8, bit(8))
    for (let i = 9; i < 15; i++) setze(14 - i, 8, bit(i))
    for (let i = 0; i < 8; i++) setze(n - 1 - i, 8, bit(i))
    for (let i = 8; i < 15; i++) setze(8, n - 15 + i, bit(i))
    setze(8, n - 8, true)
  }
  zeichneFormat(0)
  if (v >= 7) {
    const b = versionBits(v)
    for (let i = 0; i < 18; i++) {
      const bit = ((b >>> i) & 1) === 1
      const a = n - 11 + (i % 3)
      const c = Math.floor(i / 3)
      setze(a, c, bit)
      setze(c, a, bit)
    }
  }
  // Codewörter im Zickzack: Spaltenpaare von rechts, abwechselnd nach oben und nach unten, Taktspalte 6 übersprungen
  let i = 0
  for (let rechts = n - 1; rechts >= 1; rechts -= 2) {
    if (rechts === 6) rechts = 5
    for (let s = 0; s < n; s++)
      for (let j = 0; j < 2; j++) {
        const x = rechts - j
        const hoch = ((rechts + 1) & 2) === 0
        const y = hoch ? n - 1 - s : s
        if (!fest[y][x] && i < alle.length * 8) {
          m[y][x] = ((alle[i >>> 3] >>> (7 - (i & 7))) & 1) === 1
          i++
        }
      }
  }
  const maskiere = (maske: number) => {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fest[y][x] && MASKEN[maske](x, y)) m[y][x] = !m[y][x]
  }
  let beste = 0
  let wenigste = Infinity
  for (let maske = 0; maske < 8; maske++) {
    maskiere(maske)
    zeichneFormat(maske)
    const p = strafe(m)
    if (p < wenigste) {
      wenigste = p
      beste = maske
    }
    maskiere(maske)
  }
  maskiere(beste)
  zeichneFormat(beste)
  return { matrix: m, version: v, maske: beste }
}

// als SVG-Pfad, ein Modul = 1 Einheit, mit hellem Rand (4 Module, wie die Norm verlangt)
export function qrSvg(m: QrMatrix, rand = 4): { pfad: string; groesse: number } {
  const teile: string[] = []
  m.forEach((zeile, y) => {
    for (let x = 0; x < zeile.length; x++) {
      if (!zeile[x]) continue
      let b = 1
      while (x + b < zeile.length && zeile[x + b]) b++
      teile.push(`M${x + rand} ${y + rand}h${b}v1h-${b}z`)
      x += b - 1
    }
  })
  return { pfad: teile.join(''), groesse: m.length + 2 * rand }
}
