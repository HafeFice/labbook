import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brukerSpektrum2D, hoehenlinien, stufen, verarbeite2D, verkleinere } from '../src/shared/nmr/zweiD.ts'

const procs = (si: number, xdim: number, offset: number, sw: number, sf: number) =>
  `##$SI= ${si}\n##$XDIM= ${xdim}\n##$OFFSET= ${offset}\n##$SW_p= ${sw}\n##$SF= ${sf}\n##$DTYPP= 0\n##$BYTORDP= 0\n##$NC_proc= 0\n`

test('2D: 2rr aus Blöcken richtig zusammengesetzt, Achsen aus procs und proc2s', () => {
  // 4 × 4 Punkte in Blöcken von 2 × 2; Wert = 10 · Zeile + Spalte
  const n = 4
  const daten = new DataView(new ArrayBuffer(n * n * 4))
  let k = 0
  for (let i1 = 0; i1 < 2; i1++)
    for (let i2 = 0; i2 < 2; i2++)
      for (let z = 0; z < 2; z++)
        for (let s = 0; s < 2; s++, k++) daten.setInt32(k * 4, 10 * (i1 * 2 + z) + (i2 * 2 + s), true)
  const sp = brukerSpektrum2D(procs(4, 2, 8, 2400, 300), procs(4, 2, 160, 12000, 75), '##$NUC1= <1H>\n##$PULPROG= <hsqcetgp>\n##$NS= 2\n', '##$NUC1= <13C>\n', new Uint8Array(daten.buffer))
  assert.deepEqual([...sp.werte], [0, 1, 2, 3, 10, 11, 12, 13, 20, 21, 22, 23, 30, 31, 32, 33])
  assert.equal(sp.kern2, '1H')
  assert.equal(sp.kern1, '13C')
  assert.equal(sp.pulsprogramm, 'hsqcetgp')
  assert.equal(sp.f2.links, 8)
  assert.ok(Math.abs(sp.f2.rechts - (8 - (8 * 3) / 4)) < 1e-9) // SW 2400 Hz / 300 MHz = 8 ppm
  assert.equal(sp.f1.links, 160)
  assert.equal(sp.hoechster, 33)
  assert.throws(() => brukerSpektrum2D(procs(4, 3, 8, 2400, 300), procs(4, 2, 160, 12000, 75), '', '', new Uint8Array(daten.buffer)), /XDIM/)
})

test('2D: Höhenlinien schließen einen Peak ein, auch einen negativen', () => {
  const g = new Float32Array(25)
  g[12] = 10 // Mitte eines 5 × 5-Gitters
  const l = hoehenlinien(g, 5, 5, 5)
  assert.equal(l.length, 16) // vier Strecken um die Mitte
  for (let i = 0; i < l.length; i += 2) assert.ok(Math.abs(Math.hypot(l[i] - 2, l[i + 1] - 2) - 0.5) < 1e-9)
  g[12] = -10
  assert.equal(hoehenlinien(g, 5, 5, 5).length, 0)
  assert.equal(hoehenlinien(g, 5, 5, -5).length, 16)
})

test('2D: Verkleinern behält Spitzen und Vorzeichen, Stufen steigen geometrisch', () => {
  const s = { n1: 4, n2: 4, werte: new Float32Array([0, 1, 0, 0, 0, 0, 0, -9, 0, 0, 0, 0, 5, 0, 0, 0]) }
  const v = verkleinere(s, 0, 3, 0, 3, 2, 2)
  assert.deepEqual([...v.werte], [1, -9, 5, 0])
  assert.deepEqual(stufen(1, 10, 2), [1, 2, 4, 8])
  assert.deepEqual(stufen(20, 10), [20])
})

// erfundene Rohdaten: ein Signal bei f2 = +300 Hz und f1 = −450 Hz, SF = SFO1 = 300 MHz (Mitte 0 ppm), SW 3000 Hz
// in beiden Richtungen; erwartet bei δ2 = +1,0 und δ1 = −1,5 ppm
function kuenstlich(fnmode: '4' | '5' | '6' | '', td1 = 128) {
  const td2 = 512
  const sw = 3000
  const n2 = td2 / 2
  const ser = new DataView(new ArrayBuffer(td1 * td2 * 4))
  for (let k = 0; k < td1; k++) {
    const paar = Math.floor(k / 2)
    const t1 = paar / sw
    const vz = fnmode === '5' && paar % 2 ? -1 : 1
    // States: erster FID des Paars cos(ω1 t1), zweiter sin(ω1 t1)
    const a = vz * (k % 2 ? Math.sin(2 * Math.PI * -450 * t1) : Math.cos(2 * Math.PI * -450 * t1))
    for (let i = 0; i < n2; i++) {
      const t2 = i / sw
      const d = Math.exp(-t2 * 20) * 1e6 * a
      ser.setInt32((k * td2 + 2 * i) * 4, Math.round(d * Math.cos(2 * Math.PI * 300 * t2)), true)
      ser.setInt32((k * td2 + 2 * i + 1) * 4, Math.round(d * Math.sin(2 * Math.PI * 300 * t2)), true)
    }
  }
  const acqus = `##$TD= ${td2}\n##$SW_h= ${sw}\n##$SFO1= 300\n##$BF1= 300\n##$NUC1= <1H>\n##$DTYPA= 0\n##$BYTORDA= 0\n##$GRPDLY= 0\n##$PULPROG= <noesy>\n`
  const acqu2s = `##$TD= ${td1}\n##$SW_h= ${sw}\n##$SFO1= 300\n##$NUC1= <1H>\n${fnmode ? `##$FnMODE= ${fnmode}\n` : ''}`
  const procs = '##$SI= 256\n##$SF= 300\n##$WDW= 0\n##$PH_mod= 1\n##$PHC0= 0\n##$PHC1= 0\n'
  const proc2s = '##$SI= 256\n##$SF= 300\n##$WDW= 0\n##$PHC0= 0\n##$PHC1= 0\n##$FCOR= 0.5\n'
  return { acqus, acqu2s, procs, proc2s, ser: new Uint8Array(ser.buffer) }
}

test('2D aus ser: States und States-TPPI setzen das Signal an die richtige Stelle beider Achsen', () => {
  for (const fn of ['4', '5'] as const) {
    const d = kuenstlich(fn)
    const s = verarbeite2D(d.procs, d.proc2s, d.acqus, d.acqu2s, d.ser)
    assert.equal(s.verarbeitung.art, fn === '4' ? 'States' : 'States-TPPI')
    assert.equal(s.verarbeitung.t1Punkte, 64)
    let best = 0
    for (let i = 1; i < s.werte.length; i++) if (s.werte[i] > s.werte[best]) best = i
    const z = Math.floor(best / s.n2)
    const x = best % s.n2
    const ppm2 = s.f2.links + ((s.f2.rechts - s.f2.links) * x) / (s.n2 - 1)
    const ppm1 = s.f1.links + ((s.f1.rechts - s.f1.links) * z) / (s.n1 - 1)
    assert.ok(Math.abs(ppm2 - 1.0) < 0.05, `F2 bei ${ppm2}`)
    assert.ok(Math.abs(ppm1 + 1.5) < 0.05, `F1 bei ${ppm1}`)
    assert.ok(Math.abs(s.f2.links - 5) < 1e-9 && Math.abs(s.f1.links - 5) < 1e-9)
    assert.ok(s.werte[best] > 20 * s.rauschen)
  }
})

test('2D aus ser: abgebrochene Messung und unbekannte Erfassungsart melden sich verständlich', () => {
  const d = kuenstlich('4')
  assert.throws(() => verarbeite2D(d.procs, d.proc2s, d.acqus, '##$TD= 0\n', d.ser), /unvollständig/)
  const u = kuenstlich('')
  assert.throws(() => verarbeite2D(u.procs, u.proc2s, u.acqus, u.acqu2s, u.ser), /Erfassungsart/)
  const k = kuenstlich('4', 2)
  assert.throws(() => verarbeite2D(k.procs, k.proc2s, k.acqus, k.acqu2s, k.ser), /zu wenige/)
})

test('2D aus ser: Breite in F1 aus SW (ppm) mal SFO1, nicht aus einem veralteten SW_h; GRPDLY -1 aus der Tabelle', () => {
  // Signal bei f2 = +300 Hz, f1 = −450 Hz; acqu2s mit stimmigem SW in ppm (3000 Hz bei 300 MHz = 10 ppm), aber falschem SW_h
  const d = kuenstlich('4')
  const a1 = d.acqu2s.replace('##$SW_h= 3000', '##$SW_h= 2000') + '##$SW= 10\n'
  const s = verarbeite2D(d.procs, d.proc2s, d.acqus, a1, d.ser)
  assert.ok(Math.abs(s.f1.links - s.f1.rechts - 10 * (1 - 1 / s.n1)) < 1e-6, `F1 ${s.f1.links} … ${s.f1.rechts}`)
  // ohne SW in ppm wie bisher aus SW_h
  const alt = verarbeite2D(d.procs, d.proc2s, d.acqus, d.acqu2s, d.ser)
  assert.ok(Math.abs(alt.f1.links - alt.f1.rechts - 10 * (1 - 1 / alt.n1)) < 1e-6)
  // GRPDLY -1 mit DECIM und DSPFVS: dieselbe Lage des Signals in F2 wie mit dem Wert aus der Tabelle
  const mitTabelle = verarbeite2D(d.procs, d.proc2s, d.acqus.replace('##$GRPDLY= 0', '##$GRPDLY= -1\n##$DECIM= 2\n##$DSPFVS= 12'), d.acqu2s, d.ser)
  const mitWert = verarbeite2D(d.procs, d.proc2s, d.acqus.replace('##$GRPDLY= 0', '##$GRPDLY= 46'), d.acqu2s, d.ser)
  assert.deepEqual(Array.from(mitTabelle.werte.slice(0, 64)), Array.from(mitWert.werte.slice(0, 64)))
})
