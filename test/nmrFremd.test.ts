import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { alsBruker, ausSpektrum, jcampWerte, jeolGrpdly, kernName, leseJcamp, leseJeol, leseVarian, loesungsmittelName, procparWerte } from '../src/shared/nmr/fremd.ts'
import { brukerGrpdly } from '../src/shared/nmr/filter.ts'
import { leseMessung, ppmAchse, transformiere, VORGABEN } from '../src/shared/nmr/verarbeitung.ts'
import { brukerSpektrum } from '../src/shared/bruker.ts'
import { leseNmr, nmrRohdatei, nmrRohpaket } from '../src/main/rohdaten.ts'

// Erfundene Messung: eine Linie bei +1000 Hz von der Mitte, in der Zählweise von Bruker (dreht mit +i)
const SW = 8000
const SFO1 = 400.002
const SF = 400
const N = 2048
function linie(hz = 1000): { re: Float64Array; im: Float64Array } {
  const re = new Float64Array(N)
  const im = new Float64Array(N)
  for (let i = 0; i < N; i++) {
    const zeit = i / SW
    const a = Math.exp(-zeit * 6)
    re[i] = 1000 * a * Math.cos(2 * Math.PI * hz * zeit)
    im[i] = 1000 * a * Math.sin(2 * Math.PI * hz * zeit)
  }
  return { re, im }
}
// ppm des höchsten Punkts nach der Verarbeitung der App (Betrag, damit die Phase keine Rolle spielt)
function gipfel(d: { acqus: string; fid: Uint8Array; procs: string; titel: string }): number {
  const m = leseMessung(d.acqus, d.fid, d.procs, d.titel)
  const tr = transformiere(m, { ...VORGABEN, ...m.topspin })
  let best = 0
  for (let i = 1; i < tr.re.length; i++) if (Math.hypot(tr.re[i], tr.im[i]) > Math.hypot(tr.re[best], tr.im[best])) best = i
  const a = ppmAchse(m, tr.re.length)
  return a.ppmLinks - ((a.ppmLinks - a.ppmRechts) * best) / (tr.re.length - 1)
}
const SOLL = ((SFO1 - SF) / SF) * 1e6 + 1000 / SF // 5 ppm Mitte + 2,5 ppm

const pp = (name: string, wert: string) => `${name} 1 1 100 0 0 2 1 0 1 64\n1 ${wert}\n0\n`
const PROCPAR = pp('sfrq', String(SFO1)) + pp('sw', String(SW)) + pp('reffrq', String(SF)) + pp('tn', '"H1"') + pp('solvent', '"cdcl3"') + pp('seqfil', '"s2pul"') + pp('ct', '16') + pp('time_run', '"20260102T101500"') + pp('samplename', '"Probe X"')
function varianFid(): Buffer {
  const { re, im } = linie()
  const b = Buffer.alloc(32 + 28 + N * 2 * 4)
  b.writeInt32BE(1, 0) // Blöcke
  b.writeInt32BE(1, 4)
  b.writeInt32BE(N * 2, 8)
  b.writeInt32BE(4, 12)
  b.writeInt32BE(N * 2 * 4, 16)
  b.writeInt32BE(N * 2 * 4 + 28, 20)
  b.writeInt16BE(0x1 | 0x8 | 0x40, 26) // Daten, Gleitkomma, komplex
  b.writeInt32BE(1, 28)
  for (let i = 0; i < N; i++) {
    b.writeFloatBE(re[i], 60 + i * 8)
    b.writeFloatBE(-im[i], 60 + i * 8 + 4) // Varian dreht andersherum
  }
  return b
}
function jcampFid(): string {
  const { re, im } = linie()
  const seite = (w: Float64Array) => {
    const z: string[] = []
    for (let i = 0; i < N; i += 4) z.push(`${i} ${[...w.subarray(i, i + 4)].map((x) => Math.round(x * 1000)).join(' ')}`)
    return z.join('\n')
  }
  return (
    `##TITLE= Probe Y\n##JCAMP-DX= 6.0\n##DATA TYPE= NMR FID\n##DATA CLASS= NTUPLES\n##ORIGIN= Testgerät\n##.OBSERVE FREQUENCY= ${SFO1}\n##.OBSERVE NUCLEUS= ^1H\n` +
    `##.SOLVENT NAME= DMSO-d6\n##.AVERAGES= 8\n##LONG DATE= 2026/01/02 10:15:00\n##$SF= ${SF}\n##NTUPLES= NMR FID\n##VAR_NAME= TIME, FID/REAL, FID/IMAG, PAGE NUMBER\n##SYMBOL= X, R, I, N\n` +
    `##VAR_DIM= ${N}, ${N}, ${N}, 2\n##UNITS= SECONDS, ARBITRARY UNITS, ARBITRARY UNITS\n##FIRST= 0, 0, 0, 1\n##LAST= ${(N - 1) / SW}, 0, 0, 2\n##FACTOR= ${1 / SW}, 0.001, 0.001, 1\n` +
    `##PAGE= N=1\n##DATA TABLE= (X++(R..R)), XYDATA\n${seite(re)}\n##PAGE= N=2\n##DATA TABLE= (X++(I..I)), XYDATA\n${seite(im)}\n##END NTUPLES= NMR FID\n##END=\n`
  )
}
// verarbeitetes Spektrum mit 1000 Punkten (keine Zweierpotenz), 10 bis 0 ppm, eine Linie bei 7,5 ppm; Achse in Hz
function jcampSpektrum(aufsteigend = false): { text: string; werte: number[] } {
  const n = 1000
  const werte = Array.from({ length: n }, (_, i) => {
    const ppm = 10 - (10 * i) / (n - 1)
    return Math.round(1e6 / (1 + ((ppm - 7.5) / 0.02) ** 2))
  })
  const w = aufsteigend ? [...werte].reverse() : werte
  const z: string[] = []
  for (let i = 0; i < n; i += 5) z.push(`${i} ${w.slice(i, i + 5).join(' ')}`)
  const text =
    `##TITLE= Probe Z\n##JCAMP-DX= 5.01\n##DATA TYPE= NMR SPECTRUM\n##DATA CLASS= XYDATA\n##ORIGIN= Testgerät\n##.OBSERVE FREQUENCY= ${SF}\n##.OBSERVE NUCLEUS= ^13C\n` +
    `##XUNITS= HZ\n##YUNITS= ARBITRARY UNITS\n##XFACTOR= 1\n##YFACTOR= 0.5\n##FIRSTX= ${aufsteigend ? 0 : 10 * SF}\n##LASTX= ${aufsteigend ? 10 * SF : 0}\n##NPOINTS= ${n}\n##XYDATA= (X++(Y..Y))\n${z.join('\n')}\n##END=\n`
  return { text, werte: werte.map((x) => x * 0.5) }
}

test('JCAMP-DX: gepackte Werte (SQZ, DIF, DUP) und die Prüfwiederholung am Zeilenanfang', () => {
  // 1000, +2, +3, +0, Differenz noch einmal, -7; die zweite Zeile beginnt mit der Wiederholung von 998
  assert.deepEqual([...jcampWerte(['0A000KL%Tp', '6I98@'])], [1000, 1002, 1005, 1005, 1005, 998, 0])
  // Wiederholung eines festen Werts, negative Werte, Kommentar
  assert.deepEqual([...jcampWerte(['0@Ub5 $$ Kommentar'])], [0, 0, 0, -25])
  // reine Zahlen, auch mit Exponent
  assert.deepEqual([...jcampWerte(['0 1 2 3', '3.0 1.5E3 -2'])], [1, 2, 3, 1500, -2])
  // Abszisse mit Nachkommastellen direkt vor dem ersten gepackten Wert
  assert.deepEqual([...jcampWerte(['0.001200a065B'])], [-1065, 2])
})

test('Varian/Agilent: fid und procpar ergeben die Linie an der richtigen Stelle', () => {
  assert.deepEqual(procparWerte(PROCPAR).tn, 'H1')
  const m = leseVarian(PROCPAR, new Uint8Array(varianFid()))
  assert.equal(m.kern, '1H')
  assert.equal(m.loesungsmittel, 'CDCl3')
  assert.equal(m.scans, 16)
  assert.equal(m.re.length, N)
  const d = alsBruker(m)
  assert.ok(Math.abs(gipfel(d) - SOLL) < 0.02, String(gipfel(d)))
  assert.match(d.titel, /Probe X\nVarian\/Agilent/)
  assert.equal(leseMessung(d.acqus, d.fid, d.procs, d.titel).datum, '2026-01-02')
  // ohne reffrq: Bezug aus rfl und rfp (rechter Rand bei rfp - rfl)
  const rechts = (SFO1 - SF) * 1e6 - SW / 2
  const ohne = PROCPAR.replace(pp('reffrq', String(SF)), pp('rfl', '100') + pp('rfp', String(rechts + 100)))
  assert.ok(Math.abs(gipfel(alsBruker(leseVarian(ohne, new Uint8Array(varianFid())))) - SOLL) < 0.02)
  assert.throws(() => leseVarian(PROCPAR, new Uint8Array(40)))
})

test('JCAMP-DX: FID mit zwei Seiten', () => {
  const m = leseJcamp(jcampFid())
  assert.equal(m.kern, '1H')
  assert.equal(m.loesungsmittel, 'DMSO')
  assert.ok(Math.abs(m.sw_hz - SW) < 1e-6)
  assert.equal(m.zurueckgerechnet, undefined)
  assert.ok(Math.abs(gipfel(alsBruker(m)) - SOLL) < 0.02)
})

test('JCAMP-DX: verarbeitetes Spektrum bleibt Punkt für Punkt erhalten', () => {
  for (const aufsteigend of [false, true]) {
    const { text, werte } = jcampSpektrum(aufsteigend)
    const m = leseJcamp(text)
    assert.equal(m.kern, '13C')
    assert.equal(m.zurueckgerechnet, true)
    const d = alsBruker(m)
    assert.match(d.titel, /zurückgerechnet/)
    // das Spektrum aus der Datei, über dieselbe Achse von 1000 auf 1024 Punkte umgerechnet (linear)
    const s = brukerSpektrum(d.procs, d.acqus, d.r1!)
    assert.equal(s.werte.length, 1024)
    assert.ok(Math.abs(s.ppmLinks - 10) < 1e-9 && Math.abs(s.ppmRechts) < 1e-9)
    const soll = (j: number) => {
      const x = (j * 999) / 1023
      const i = Math.min(998, Math.floor(x))
      return werte[i] + (werte[i + 1] - werte[i]) * (x - i)
    }
    for (let j = 0; j < 1024; j++) assert.ok(Math.abs(s.werte[j] - soll(j)) < 0.5, `Punkt ${j}`)
    assert.equal(s.werte[0], werte[0])
    assert.equal(s.werte[1023], werte[999])
    assert.match(d.titel, /1000 Punkte/)
    // die zurückgerechnete FID ergibt mit der Verarbeitung der App wieder dieses Spektrum, an derselben Stelle
    const mess = leseMessung(d.acqus, d.fid, d.procs, d.titel)
    assert.equal(mess.topspin.fenster, 'keine')
    const tr = transformiere(mess, { ...VORGABEN, ...mess.topspin })
    assert.equal(tr.re.length, 1024)
    let abw = 0
    for (let i = 0; i < 1024; i++) abw = Math.max(abw, Math.abs(tr.re[i] - soll(i)))
    assert.ok(abw < 1e-3, String(abw))
    const a = ppmAchse(mess, tr.re.length)
    assert.ok(Math.abs(a.ppmLinks - 10) < 1e-6 && Math.abs(a.ppmRechts - s.ppmRechts) < 1e-6)
  }
})

test('JCAMP-DX: Bezugspunkt statt Achse ab 0 ppm, und was die App nicht liest', () => {
  // wie TopSpin: Hz vom rechten Rand gezählt, Punkt 1 liegt bei 12 ppm
  const text = jcampSpektrum().text.replace('##XUNITS', '##.SHIFT REFERENCE= INTERNAL, CDCl3, 1, 12.0\n##XUNITS')
  const m = leseJcamp(text)
  assert.ok(Math.abs(m.spektrum!.ppmLinks - 12) < 1e-9)
  assert.throws(() => leseJcamp('##TITLE= x\n##DATA TYPE= INFRARED SPECTRUM\n##XYDATA= (X++(Y..Y))\n0 1 2\n##END=\n'), /NMR/)
  assert.throws(() => leseJcamp(jcampFid().replace('##.OBSERVE NUCLEUS', '##.ACQUISITION MODE= SEQUENTIAL\n##.OBSERVE NUCLEUS')), /SEQUENTIAL/)
})

test('ausSpektrum: Zweierpotenz bleibt ohne Auffüllen', () => {
  const w = Float64Array.from({ length: 64 }, (_, i) => (i === 20 ? 100 : 1))
  const r = ausSpektrum(w, 8, 0, 100)
  assert.equal(r.spektrum!.werte.length, 64)
  assert.equal(r.re.length, 33)
  assert.ok(Math.abs(r.spektrum!.ppmRechts) < 1e-12)
})

test('Namen und Digitalfilter', () => {
  assert.equal(kernName('H1'), '1H')
  assert.equal(kernName('^13C'), '13C')
  assert.equal(kernName('<19F>'), '19F')
  assert.equal(loesungsmittelName('"cd3od"'), 'MeOD')
  assert.equal(loesungsmittelName('Chloroform-d'), 'CDCl3')
  assert.equal(loesungsmittelName('Toluol'), 'Toluol')
  assert.equal(brukerGrpdly('67.98', '2', '20'), 67.98)
  assert.ok(Math.abs(brukerGrpdly('-1', '24', '10') - 61.0208333) < 1e-6)
  assert.equal(brukerGrpdly(undefined, undefined, undefined), 0)
})

test('Rohdaten: fremde Formate als Ordner und als Datei öffnen', () => {
  const wurzel = mkdtempSync(join(tmpdir(), 'lb-fremd-'))
  try {
    mkdirSync(join(wurzel, 'NMR', 'ST250_1H.fid'), { recursive: true })
    writeFileSync(join(wurzel, 'NMR', 'ST250_1H.fid', 'procpar'), PROCPAR)
    writeFileSync(join(wurzel, 'NMR', 'ST250_1H.fid', 'fid'), varianFid())
    writeFileSync(join(wurzel, 'NMR', 'ST251_13C.jdx'), jcampSpektrum().text)
    writeFileSync(join(wurzel, 'NMR', 'ST252_1H.dx'), jcampFid())
    const orte = { wurzel, ordner: ['NMR'] }

    // Varian: Vorschau aus der FID, von der App verarbeitet
    const v = leseNmr(orte, 'NMR/ST250_1H.fid')
    assert.ok(!('fehler' in v), JSON.stringify(v).slice(0, 200))
    if (!('fehler' in v)) {
      assert.equal(v.kern, '1H')
      assert.match(v.titel, /automatisch verarbeitet/)
      let best = 0
      for (let i = 1; i < v.werte.length; i++) if (v.werte[i] > v.werte[best]) best = i
      const ppm = v.ppmLinks - ((v.ppmLinks - v.ppmRechts) * best) / (v.werte.length - 1)
      assert.ok(Math.abs(ppm - SOLL) < 0.02, String(ppm))
    }
    const paket = nmrRohpaket(orte, 'NMR/ST250_1H.fid')
    assert.ok(!('fehler' in paket) && paket.fid.byteLength === N * 16 && paket.r1 === null)
    assert.deepEqual(nmrRohdatei(orte, 'NMR/ST250_1H.fid'), { datei: join(wurzel, 'NMR', 'ST250_1H.fid', 'fid') })

    // JCAMP-DX mit verarbeitetem Spektrum: Vorschau zeigt die Werte der Datei
    const j = leseNmr(orte, 'NMR/ST251_13C.jdx')
    assert.ok(!('fehler' in j), JSON.stringify(j).slice(0, 200))
    if (!('fehler' in j)) {
      assert.equal(j.kern, '13C')
      assert.equal(j.werte.length, 1024)
      assert.equal(j.werte[0], jcampSpektrum().werte[0])
      assert.ok(Math.abs(j.ppmRechts) < 1e-6)
    }
    const pj = nmrRohpaket(orte, 'NMR/ST251_13C.jdx')
    assert.ok(!('fehler' in pj) && pj.r1 !== null && pj.fid.byteLength === 513 * 16)
    assert.deepEqual(nmrRohdatei(orte, 'NMR/ST251_13C.jdx'), { datei: join(wurzel, 'NMR', 'ST251_13C.jdx') })

    // JCAMP-DX mit FID
    const f = leseNmr(orte, 'NMR/ST252_1H.dx')
    assert.ok(!('fehler' in f) && f.kern === '1H')

    // andere Dateien bleiben ein Fehler, eine kaputte JCAMP-Datei auch
    writeFileSync(join(wurzel, 'NMR', 'ST253.txt'), 'x')
    writeFileSync(join(wurzel, 'NMR', 'ST254.jdx'), '##TITLE= leer\n##END=\n')
    assert.ok('fehler' in leseNmr(orte, 'NMR/ST253.txt'))
    assert.ok('fehler' in leseNmr(orte, 'NMR/ST254.jdx'))
  } finally {
    rmSync(wurzel, { recursive: true, force: true })
  }
})

// Erfundene JEOL-Datei (.jdf): Kopf mit festen Stellen, Parameter zu je 64 Byte, Daten als 64-Bit-Zahlen
function jdf(klein: boolean): Buffer {
  const { re, im } = linie()
  const b = Buffer.alloc(16384 + N * 16)
  b.write('JEOL.NMR', 0, 'latin1')
  b.writeUInt8(klein ? 1 : 0, 8)
  b.writeUInt8(1, 12) // eine Achse
  b.writeUInt8(1, 14) // 64 Bit, One_D
  b.writeUInt8(3, 24) // komplex
  b.writeUInt8(1, 32)
  b.writeInt8(28, 33) // Sekunde: eine FID
  b.write('Probe J', 48, 'latin1')
  b.writeUInt32BE(N, 176)
  b.writeUInt32BE(N - 1, 240)
  b.writeUInt8((2026 - 1990) << 1, 400) // 2. Januar 2026
  b.writeUInt8((1 << 5) | 2, 401)
  b.writeUInt32BE(1360, 1212)
  b.writeUInt32BE(16384, 1284)
  const u32 = (v: number, o: number) => (klein ? b.writeUInt32LE(v, o) : b.writeUInt32BE(v, o))
  const i32 = (v: number, o: number) => (klein ? b.writeInt32LE(v, o) : b.writeInt32BE(v, o))
  const f64 = (v: number, o: number) => (klein ? b.writeDoubleLE(v, o) : b.writeDoubleBE(v, o))
  const werte: [string, string | number, number?][] = [
    ['X_DOMAIN', 'Proton'],
    ['X_FREQ', SF * 1e6],
    ['X_SWEEP', SW / 1000, -1], // in kHz gespeichert: der Vorsatz der Einheit zählt
    ['X_OFFSET', ((SFO1 - SF) / SF) * 1e6],
    ['solvent', 'CHLOROFORM-D'],
    ['total_scans', -8],
    ['experiment', 'single_pulse.jxp'],
    ['digital_filter', 'TRUE'],
    ['orders', '2 54 73'],
    ['factors', '8  2']
  ]
  u32(64, 1360)
  u32(werte.length - 1, 1368)
  werte.forEach(([name, wert, vorsatz], k) => {
    const o = 1376 + k * 64
    if (typeof wert === 'string') {
      b.write(wert.padEnd(16, ' '), o + 16, 'latin1')
      i32(0, o + 32)
    } else if (wert < 0) {
      i32(-wert, o + 16)
      i32(1, o + 32)
    } else {
      f64(wert, o + 16)
      i32(2, o + 32)
      b.writeUInt8(((vorsatz ?? 0) & 15) << 4, o + 6)
    }
    b.write(name.padEnd(28, ' '), o + 36, 'latin1')
  })
  for (let i = 0; i < N; i++) {
    f64(re[i], 16384 + i * 8)
    f64(-im[i], 16384 + (N + i) * 8) // JEOL dreht andersherum
  }
  return b
}

test('JEOL .jdf: FID, Parameter, Digitalfilter; beide Byte-Reihenfolgen', () => {
  assert.ok(Math.abs(jeolGrpdly('2 54 73', '8  2') - 19.65625) < 1e-9)
  assert.equal(jeolGrpdly('1 61', '4'), 7.5)
  assert.equal(jeolGrpdly('', ''), 0)
  assert.equal(jeolGrpdly('3 5 7', '2 2'), 0) // unvollständig
  for (const klein of [true, false]) {
    const m = leseJeol(new Uint8Array(jdf(klein)))
    assert.equal(m.format, 'JEOL Delta')
    assert.equal(m.titel, 'Probe J')
    assert.equal(m.kern, '1H')
    assert.equal(m.loesungsmittel, 'CDCl3')
    assert.equal(m.scans, 8)
    assert.ok(Math.abs(m.sw_hz - SW) < 1e-6)
    assert.ok(Math.abs(m.sf_MHz - SF) < 1e-9)
    assert.ok(Math.abs(m.grpdly - 19.65625) < 1e-9)
    assert.equal(m.re.length, N)
    const d = alsBruker({ ...m, grpdly: 0 })
    assert.ok(Math.abs(gipfel(d) - SOLL) < 0.02, String(gipfel(d)))
    assert.equal(leseMessung(d.acqus, d.fid, d.procs, d.titel).datum, '2026-01-02')
  }
  assert.throws(() => leseJeol(new Uint8Array(2000)), /JEOL/)
  const spektrum = jdf(true)
  spektrum.writeInt8(26, 33) // ppm: verarbeitetes Spektrum
  assert.throws(() => leseJeol(new Uint8Array(spektrum)), /verarbeitetes Spektrum/)
})

test('Rohdaten: JEOL-Datei öffnen', () => {
  const wurzel = mkdtempSync(join(tmpdir(), 'lb-jeol-'))
  try {
    mkdirSync(join(wurzel, 'NMR'), { recursive: true })
    writeFileSync(join(wurzel, 'NMR', 'ST255_1H.jdf'), jdf(true))
    const orte = { wurzel, ordner: ['NMR'] }
    const v = leseNmr(orte, 'NMR/ST255_1H.jdf')
    assert.ok(!('fehler' in v) && v.kern === '1H', JSON.stringify(v).slice(0, 200))
    const p = nmrRohpaket(orte, 'NMR/ST255_1H.jdf')
    assert.ok(!('fehler' in p) && p.fid.byteLength === N * 16 && p.fremd === true)
    assert.deepEqual(nmrRohdatei(orte, 'NMR/ST255_1H.jdf'), { datei: join(wurzel, 'NMR', 'ST255_1H.jdf') })
  } finally {
    rmSync(wurzel, { recursive: true, force: true })
  }
})
