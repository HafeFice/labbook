import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ausrichtung, datenCodewoerter, formatBits, qrCode, qrSvg, rsRest, rsTeiler, versionBits, type QrMatrix } from '../src/shared/qr.ts'

// Vergleichswerte aus der Norm bzw. den üblichen Tabellen (Thonky, QR Code Tutorial): Reed-Solomon für „HELLO WORLD“
// in 1-M, Formatbits der Stufe M, Versionsbits 7, Ausrichtungsmuster, Kapazitäten
test('QR: Reed-Solomon, Format- und Versionsbits, Ausrichtung, Kapazität wie in der Norm', () => {
  const daten = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17]
  assert.deepEqual(rsRest(daten, rsTeiler(10)), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23])
  const m = ['101010000010010', '101000100100101', '101111001111100', '101101101001011', '100010111111001', '100000011001110', '100111110010111', '100101010100000']
  m.forEach((b, i) => assert.equal(formatBits(i).toString(2).padStart(15, '0'), b, `Maske ${i}`))
  assert.equal(versionBits(7).toString(2).padStart(18, '0'), '000111110010010100')
  assert.deepEqual(ausrichtung(1), [])
  assert.deepEqual(ausrichtung(2), [6, 18])
  assert.deepEqual(ausrichtung(7), [6, 22, 38])
  assert.deepEqual(ausrichtung(10), [6, 28, 50])
  assert.deepEqual(
    Array.from({ length: 10 }, (_, i) => datenCodewoerter(i + 1)),
    [16, 28, 44, 64, 86, 108, 124, 154, 182, 216]
  )
})

// Unabhängiges Lesen der Matrix nach der Norm: Formatbits, Versionsbits, Funktionsbereiche, Zickzack, Maske, Blöcke,
// Byte-Modus. Der Leser nimmt nichts aus qr.ts (Prüfung vom 08.11.2026): Format- und Versionsbits und die Lage der
// Ausrichtungsmuster aus den Tabellen der Norm, die Fehlerkorrektur über eigene Syndrome in GF(256).
const FORMAT_M = [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0]
const VERSION_INFO: Record<number, number> = { 7: 0x07c94, 8: 0x085bc, 9: 0x09a99, 10: 0x0a4d3 }
const LAGE: Record<number, number[]> = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] }
const EXP: number[] = []
{
  let x = 1
  for (let i = 0; i < 255; i++) {
    EXP.push(x)
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
}
const LOG = new Array<number>(256).fill(0)
EXP.forEach((v, i) => (LOG[v] = i))
const mal = (a: number, b: number) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0)
// Codewort-Polynom (Daten, dann Fehlerkorrektur) an den Stellen α⁰ … α^(ec−1): alle Syndrome null
const syndromeNull = (cw: number[], ec: number) => {
  for (let j = 0; j < ec; j++) {
    let s = 0
    for (const c of cw) s = mal(s, EXP[j]) ^ c
    if (s) return false
  }
  return true
}
const EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26]
const BL = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5]
const ROH = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346]
const MASKE: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
]
function lies(m: QrMatrix): string {
  const n = m.length
  const v = (n - 17) / 4
  // Formatbits: beide Kopien müssen gleich sein und Stufe M nennen
  const b1: boolean[] = []
  for (let i = 0; i <= 5; i++) b1[i] = m[i][8]
  b1[6] = m[7][8]
  b1[7] = m[8][8]
  b1[8] = m[8][7]
  for (let i = 9; i < 15; i++) b1[i] = m[8][14 - i]
  const b2: boolean[] = []
  for (let i = 0; i < 8; i++) b2[i] = m[8][n - 1 - i]
  for (let i = 8; i < 15; i++) b2[i] = m[n - 15 + i][8]
  const zahl = (b: boolean[]) => b.reduce((s, x, i) => s | ((x ? 1 : 0) << i), 0)
  assert.equal(zahl(b1), zahl(b2), 'Formatbits gleich')
  const maske = FORMAT_M.indexOf(zahl(b1))
  assert.ok(maske >= 0, 'Formatbits wie in der Tabelle der Norm (Stufe M)')
  if (v >= 7) {
    // Versionsbits oben rechts (6 × 3) und unten links (3 × 6) wie in der Tabelle
    let a = 0
    let b = 0
    for (let i = 0; i < 18; i++) {
      if (m[Math.floor(i / 3)][n - 11 + (i % 3)]) a |= 1 << i
      if (m[n - 11 + (i % 3)][Math.floor(i / 3)]) b |= 1 << i
    }
    assert.equal(a, VERSION_INFO[v], 'Versionsbits oben rechts')
    assert.equal(b, VERSION_INFO[v], 'Versionsbits unten links')
  }
  assert.equal(m[n - 8][8], true, 'dunkles Modul')
  // Suchmuster oben links und Taktlinie
  for (let y = 0; y < 7; y++)
    for (let x = 0; x < 7; x++) {
      const a = Math.max(Math.abs(x - 3), Math.abs(y - 3))
      assert.equal(m[y][x], a !== 2, `Suchmuster ${x},${y}`)
    }
  for (let i = 8; i < n - 8; i++) {
    assert.equal(m[6][i], i % 2 === 0, 'Taktlinie waagrecht')
    assert.equal(m[i][6], i % 2 === 0, 'Taktlinie senkrecht')
  }
  const pos = LAGE[v]
  const funktion = (x: number, y: number) => {
    if ((x <= 8 && y <= 8) || (x >= n - 8 && y <= 8) || (x <= 8 && y >= n - 8) || x === 6 || y === 6) return true
    if (v >= 7 && ((x >= n - 11 && x <= n - 9 && y <= 5) || (y >= n - 11 && y <= n - 9 && x <= 5))) return true
    for (let i = 0; i < pos.length; i++)
      for (let j = 0; j < pos.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) continue
        if (Math.abs(x - pos[i]) <= 2 && Math.abs(y - pos[j]) <= 2) return true
      }
    return false
  }
  // Zickzack lesen und entmaskieren
  const bits: number[] = []
  for (let rechts = n - 1; rechts >= 1; rechts -= 2) {
    if (rechts === 6) rechts = 5
    const hoch = ((rechts + 1) & 2) === 0
    for (let s = 0; s < n; s++) {
      const y = hoch ? n - 1 - s : s
      for (const x of [rechts, rechts - 1]) if (!funktion(x, y)) bits.push((m[y][x] ? 1 : 0) ^ (MASKE[maske](x, y) ? 1 : 0))
    }
  }
  const woerter: number[] = []
  for (let i = 0; i + 8 <= bits.length && woerter.length < ROH[v]; i += 8) woerter.push(bits.slice(i, i + 8).reduce((s, b) => (s << 1) | b, 0))
  assert.equal(woerter.length, ROH[v])
  // Blöcke zurücksortieren
  const anzahl = BL[v]
  const kurz = anzahl - (ROH[v] % anzahl)
  const kurzDaten = Math.floor(ROH[v] / anzahl) - EC[v]
  const bloecke = Array.from({ length: anzahl }, (_, j) => ({ d: [] as number[], laenge: kurzDaten + (j < kurz ? 0 : 1), e: [] as number[] }))
  let k = 0
  for (let i = 0; i < kurzDaten + 1; i++) for (const b of bloecke) if (i < b.laenge) b.d.push(woerter[k++])
  for (let i = 0; i < EC[v]; i++) for (const b of bloecke) b.e.push(woerter[k++])
  for (const b of bloecke) assert.ok(syndromeNull([...b.d, ...b.e], EC[v]), 'Fehlerkorrektur des Blocks (Syndrome)')
  const d = bloecke.flatMap((b) => b.d)
  const db = d.flatMap((w) => Array.from({ length: 8 }, (_, i) => (w >>> (7 - i)) & 1))
  const lese = (von: number, n2: number) => db.slice(von, von + n2).reduce((s, b) => (s << 1) | b, 0)
  assert.equal(lese(0, 4), 0b0100, 'Byte-Modus')
  const lb = v < 10 ? 8 : 16
  const laenge = lese(4, lb)
  const bytes = Array.from({ length: laenge }, (_, i) => lese(4 + lb + 8 * i, 8))
  return new TextDecoder().decode(new Uint8Array(bytes))
}

test('QR: was hineingeht, kommt beim Lesen wieder heraus (Versionen 1 bis 10, Umlaute)', () => {
  const texte = ['ST201', 'AB015-A', 'Säure ä ö ü ß µ', 'x'.repeat(30), 'y'.repeat(60), 'v'.repeat(70), 'z'.repeat(100), 'u'.repeat(115), 'Q'.repeat(150), 'r'.repeat(170), 'W'.repeat(213)]
  const versionen = new Set<number>()
  for (const t of texte) {
    const q = qrCode(t)!
    assert.ok(q, t)
    versionen.add(q.version)
    assert.equal(q.matrix.length, q.version * 4 + 17)
    assert.equal(lies(q.matrix), t)
  }
  assert.deepEqual([...versionen].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert.equal(qrCode('W'.repeat(214)), null)
  const { groesse, pfad } = qrSvg(qrCode('ST201')!.matrix)
  assert.equal(groesse, 21 + 8)
  assert.match(pfad, /^M4 4h7v1h-7z/)
})
