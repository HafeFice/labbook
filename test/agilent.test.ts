import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leseCh, leseTic, spurVorschau } from '../src/shared/agilent.ts'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { leseMsVorschau } from '../src/main/rohdaten.ts'

// Erfundene Dateien im Aufbau von ChemStation: .ch in Fassung 130 (Differenzen) und MSD1.MS mit zwei Scans
function chDatei(): Uint8Array {
  const b = new Uint8Array(0x1800 + 16)
  const dv = new DataView(b.buffer)
  b.set([3, ...'130'].map((c) => (typeof c === 'string' ? c.charCodeAt(0) : c)), 0)
  dv.setInt32(0x11a, 0, false)
  dv.setInt32(0x11e, 60000, false) // 0 bis 1 min
  dv.setFloat64(0x127c, 0.5, false)
  const sig = 'DAD1 A, Sig=254,4'
  dv.setUint8(0x1075, sig.length)
  for (let i = 0; i < sig.length; i++) dv.setUint16(0x1076 + 2 * i, sig.charCodeAt(i), true)
  let p = 0x1800
  dv.setUint8(p++, 0x10)
  dv.setUint8(p++, 3)
  dv.setInt16(p, 10, false) // +10
  p += 2
  dv.setInt16(p, -32768, false) // absolut 100
  dv.setInt32(p + 2, 100, false)
  p += 6
  dv.setInt16(p, 5, false) // +5
  return b
}

function msDatei(): Uint8Array {
  const start = 0x200
  const b = new Uint8Array(start + 2 * (18 + 2 * 4 + 10))
  const dv = new DataView(b.buffer)
  const art = 'MSD Spectral File'
  dv.setUint8(0x4, art.length)
  for (let i = 0; i < art.length; i++) dv.setUint8(0x5 + i, art.charCodeAt(i))
  dv.setUint16(0x10a, (start + 2) / 2, false)
  dv.setUint32(0x116, 2, false)
  let pos = start
  for (const [rt, a, c] of [
    [30000, 100, 0x4000 | 10], // 0,5 min; 100 + 10·8
    [60000, 7, 3]
  ]) {
    dv.setUint32(pos + 2, rt, false)
    dv.setUint16(pos + 12, 2, false)
    dv.setUint16(pos + 18, 200 * 20, false)
    dv.setUint16(pos + 20, a, false)
    dv.setUint16(pos + 22, 300 * 20, false)
    dv.setUint16(pos + 24, c, false)
    pos += 18 + 2 * 4 + 10
  }
  return b
}

test('Agilent .ch: Differenzen, absolute Werte, Faktor, Zeitachse, Wellenlänge', () => {
  const s = leseCh(chDatei())
  assert.deepEqual([...s.werte], [5, 50, 52.5])
  assert.deepEqual([...s.zeiten], [0, 0.5, 1])
  assert.equal(s.wellenlaenge, 254)
  assert.throws(() => leseCh(new Uint8Array(100)), /unbekannter Fassung/)
})

test('Agilent MSD1.MS: TIC je Scan mit gepackten Intensitäten', () => {
  const t = leseTic(msDatei())
  assert.deepEqual([...t.zeiten], [0.5, 1])
  assert.deepEqual([...t.werte], [180, 10])
})

test('Spuren auf gemeinsamer Zeitachse', () => {
  const p = spurVorschau({ zeiten: Float32Array.from([0, 1, 2, 3]), werte: Float32Array.from([0, 4, 2, 0]) }, 0, 4, 4)
  assert.deepEqual(p, [0, 1, 0.5, 0])
  // Lücken übernehmen den Wert davor
  assert.deepEqual(spurVorschau({ zeiten: Float32Array.from([0, 3]), werte: Float32Array.from([1, 3]) }, 0, 4, 4), [0, 0, 0, 1])
})

test('Vorschau einer Sequenz: die Messung mit der Nummer, nicht der Vorlauf', () => {
  const wurzel = mkdtempSync(join(tmpdir(), 'lb-sequenz-'))
  try {
    const seq = join(wurzel, 'MS Data', 'XY88 Probe 2026-09-11 11-36-36')
    for (const d of ['001-NV-C1 Prerun 00.D', '002-P1-D3-XY88 Probe.D']) {
      mkdirSync(join(seq, d), { recursive: true })
      writeFileSync(join(seq, d, 'DAD1A.ch'), chDatei())
    }
    writeFileSync(join(seq, 'CSlbk.ini'), '')
    const v = leseMsVorschau({ wurzel, ordner: ['MS Data'] }, 'MS Data/XY88 Probe 2026-09-11 11-36-36')
    assert.ok(!('fehler' in v))
    assert.equal(v.kopf, '002-P1-D3-XY88 Probe.D')
  } finally {
    rmSync(wurzel, { recursive: true, force: true })
  }
})
