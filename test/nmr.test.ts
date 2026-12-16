import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fft } from '../src/shared/nmr/fft.ts'
import { phase, polynomBasis, savitzkyGolay, whittaker } from '../src/shared/nmr/verarbeitung.ts'
import { autoBereiche, bericht, erkenne, findePeaks, gipfel, integralBereiche, integriere, multiplett, prominenzVon, rauschen, type Achse } from '../src/shared/nmr/analyse.ts'
import { bezugNach, INTEGRAL_HOEHE, leseAuswertung } from '../src/shared/nmr/auswertung.ts'

test('FFT: Sinus ergibt einen Peak an der richtigen Stelle, hin und zurück gleich', () => {
  const n = 64
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  for (let k = 0; k < n; k++) {
    re[k] = Math.cos((2 * Math.PI * 5 * k) / n)
    im[k] = Math.sin((2 * Math.PI * 5 * k) / n)
  }
  const r0 = re.slice()
  fft(re, im)
  let max = 0
  for (let k = 1; k < n; k++) if (Math.hypot(re[k], im[k]) > Math.hypot(re[max], im[max])) max = k
  assert.equal(max, 5)
  fft(re, im, true)
  for (let k = 0; k < n; k++) assert.ok(Math.abs(re[k] - r0[k]) < 1e-9)
})

test('Phase: 90° dreht Real- in Imaginärteil wie in TopSpin', () => {
  const re = Float64Array.from([1, 1])
  const im = Float64Array.from([0, 0])
  phase(re, im, 90, 0)
  assert.ok(Math.abs(re[0]) < 1e-12 && Math.abs(im[0] + 1) < 1e-12)
})

test('Basislinie (Whittaker) folgt einer schiefen Linie unter einem Signal, Glätten erhält eine Gerade', () => {
  const n = 2000
  const y = new Float64Array(n)
  for (let i = 0; i < n; i++) y[i] = 0.002 * i + 5 + (Math.abs(i - 1000) < 5 ? 100 : 0)
  const b = whittaker(y, 1e6)
  assert.ok(Math.abs(b[1000] - (0.002 * 1000 + 5)) < 0.5)
  assert.ok(Math.abs(b[100] - (0.002 * 100 + 5)) < 0.2)
  const g = savitzkyGolay(Float64Array.from({ length: 50 }, (_, i) => 3 * i), 4)
  assert.ok(Math.abs(g[20] - 60) < 1e-9)
})

test('Basislinie (Polynom): findet eine gebogene Grundlinie unter Signalen und Rauschen, die Signale bleiben stehen', () => {
  const n = 32768
  const y = new Float64Array(n)
  const grund = (i: number) => {
    const x = (2 * i) / (n - 1) - 1
    return 40 + 25 * x - 30 * x * x + 12 * x * x * x
  }
  let z = 4711
  const linien = [2000, 2100, 9000, 9050, 9100, 15000, 21000, 21040, 27000, 30000]
  for (let i = 0; i < n; i++) {
    z = (z * 1103515245 + 12345) % 2147483648
    let s = grund(i) + 2 * (z / 2147483648 - 0.5)
    for (const l of linien) s += (800 * 36) / ((i - l) ** 2 + 36)
    y[i] = s
  }
  const b = polynomBasis(y, 3)
  let groesste = 0
  for (let i = 0; i < n; i += 97) groesste = Math.max(groesste, Math.abs(b[i] - grund(i)))
  // das Rauschen hat ±1; die Linie liegt überall näher an der wahren Grundlinie als das
  assert.ok(groesste < 1, `Abweichung ${groesste}`)
  // ein Signal bleibt in voller Höhe über der Linie
  assert.ok(Math.abs(y[15000] - b[15000] - 800) < 5)
  // Ordnung 1 kann die Biegung nicht beschreiben, Ordnung 5 schon
  const gerade = polynomBasis(y, 1)
  assert.ok(Math.abs(gerade[n >> 1] - grund(n >> 1)) > 5)
  const hoch = polynomBasis(y, 5)
  assert.ok(Math.abs(hoch[n >> 1] - grund(n >> 1)) < 1)
})

test('Gespeicherte Auswertung: einzelne Handpeaks, gestapelt, Versatz und Ausblenden der überlagerten Spektren, Polynom', () => {
  const roh = {
    version: 1,
    messung: 'NMR/AB201',
    experiment: '10',
    einstellungen: { basislinie: 'polynom', basislinieOrdnung: 9 },
    integrale: [],
    peaksHand: [7.2612, 'x', 1.25],
    stapeln: true,
    peakAnteil: 80,
    integralGroesse: 1.5,
    lmMarke: { ppm: 7.2912, text: 'CDCl₃' },
    ueberlagert: [{ pfad: 'NMR/AB202', experiment: '10', verschiebung: 0, versatz: 0.35, aus: true }, { pfad: 'NMR/AB203' }]
  }
  const a = leseAuswertung(roh, 'NMR/AB201', '10')!
  assert.deepEqual(a.peaksHand, [7.2612, 1.25])
  assert.equal(a.stapeln, true)
  assert.equal(a.peakAnteil, 50) // höchstens 50 %
  assert.equal(a.integralGroesse, 1.5)
  assert.deepEqual(a.lmMarke, { ppm: 7.2912, text: 'CDCl₃' }) // Lösungsmittel, auf das geeicht wurde
  assert.equal('lmMarke' in leseAuswertung({ ...roh, lmMarke: { ppm: 'x', text: 'CDCl3' } }, 'NMR/AB201', '10')!, false)
  assert.equal(a.einstellungen.basislinie, 'polynom')
  assert.equal(a.einstellungen.basislinieOrdnung, 6) // höchstens 6
  assert.deepEqual(a.ueberlagert, [{ pfad: 'NMR/AB202', experiment: '10', verschiebung: 0, versatz: 0.35, aus: true }, { pfad: 'NMR/AB203', experiment: '', verschiebung: 0 }])
  // ältere Auswertungen ohne diese Felder: Vorgaben
  const alt = leseAuswertung({ version: 1, messung: 'NMR/AB201', experiment: '10' }, 'NMR/AB201', '10')!
  assert.deepEqual(alt.peaksHand, [])
  assert.equal('peakAnteil' in alt, false)
  assert.equal('integralGroesse' in alt, false)
  assert.equal('lmMarke' in alt, false)
  assert.equal(alt.stapeln, false)
  assert.equal(alt.einstellungen.basislinie, 'whittaker')
  assert.equal(alt.einstellungen.basislinieOrdnung, 3)
})

// erfundenes Spektrum aus Lorentzlinien (400 MHz), Werte wie in einem Lehrbuchbeispiel
const SF = 400
const A: Achse = { ppmLinks: 10, ppmRechts: 0, n: 65536, sf_MHz: SF }
function spektrum(linien: { ppm: number; h: number }[], breiteHz = 0.8, rausch = 0) {
  const y = new Float64Array(A.n)
  const g = breiteHz / 2 / SF
  let z = 12345
  for (let i = 0; i < A.n; i++) {
    const x = A.ppmLinks - (i * (A.ppmLinks - A.ppmRechts)) / (A.n - 1)
    let s = 0
    for (const l of linien) s += (l.h * g * g) / ((x - l.ppm) ** 2 + g * g)
    z = (z * 1103515245 + 12345) % 2147483648
    y[i] = s + rausch * (z / 2147483648 - 0.5)
  }
  return y
}
const muster = (zentrum: number, j: number[], h: number) => {
  let lagen = [{ hz: zentrum * SF, w: 1 }]
  for (const k of j) lagen = lagen.flatMap((l) => [{ hz: l.hz + k / 2, w: l.w / 2 }, { hz: l.hz - k / 2, w: l.w / 2 }])
  return lagen.map((l) => ({ ppm: l.hz / SF, h: h * l.w }))
}

test('Multipletts erkennen (d, t, q, s, dd) und Bericht im ACS-Stil', () => {
  const y = spektrum([...muster(7.78, [8.4], 2), ...muster(7.0, [8.0, 2.0], 1), ...muster(4.12, [7.1, 7.1, 7.1], 2), ...muster(2.05, [], 3), ...muster(1.26, [7.1, 7.1], 3)], 0.8, 0.002)
  assert.ok(rauschen(y) < 0.01)
  const peaks = findePeaks(y, A, { schwelle: 10 })
  const bereiche = autoBereiche(peaks, A)
  assert.equal(bereiche.length, 5)
  const m = bereiche.map((b) => multiplett(y, A, b))
  assert.deepEqual(m.map((x) => x.art), ['d', 'dd', 'q', 's', 't'])
  assert.ok(Math.abs(m[0].j[0] - 8.4) <= 0.15)
  assert.ok(Math.abs(m[1].j[0] - 8.0) <= 0.15 && Math.abs(m[1].j[1] - 2.0) <= 0.15)
  assert.ok(Math.abs(m[2].j[0] - 7.1) <= 0.15)
  assert.ok(Math.abs(m[0].zentrum - 7.78) < 0.001)
  // Integrale im Verhältnis 2 : 1 : 2 : 3 : 3 (innerhalb von 3 %)
  const werte = bereiche.map((b) => integriere(y, A, b))
  const eins = werte[1]
  const soll = [2, 1, 2, 3, 3]
  werte.forEach((w, i) => assert.ok(Math.abs(w / eins - soll[i]) / soll[i] < 0.03, `Integral ${i}: ${(w / eins).toFixed(3)}`))
  const mitH = m.map((x, i) => ({ ...x, h: soll[i] }))
  assert.equal(bericht('1H', 400.13, 'CDCl3', mitH), '¹H NMR (400 MHz, CDCl₃) δ 7.78 (d, J = 8.4 Hz, 2H), 7.00 (dd, J = 8.0, 2.0 Hz, 1H), 4.12 (q, J = 7.1 Hz, 2H), 2.05 (s, 3H), 1.26 (t, J = 7.1 Hz, 3H).')
  assert.equal(bericht('13C', 100.6, 'DMSO', [{ ...m[0], zentrum: 170.12 }, { ...m[1], zentrum: 21.04 }]), '¹³C NMR (101 MHz, DMSO-d₆) δ 170.1, 21.0.')
})

test('Integralbereiche: getrennt, wo die Linie zur Grundlinie zurückkehrt, auch über kleine Spitzen hinweg', () => {
  // zwei Dubletts 58 Hz auseinander, dazwischen vier kleine Spitzen im Abstand von 10 Hz (verbinden in autoBereiche)
  const spitzen = [14, 24, 34, 44].map((hz) => ({ ppm: 3.0 - hz / SF, h: 0.05 }))
  const y = spektrum([...muster(3.0, [7], 2), ...spitzen, ...muster(3.0 - 58 / SF, [7], 2)], 0.8, 0.002)
  const peaks = findePeaks(y, A, { schwelle: 10 })
  assert.equal(autoBereiche(peaks, A).length, 1)
  const b = integralBereiche(y, A, peaks)
  const gross = b.filter((x) => integriere(y, A, x) > 0.2 * integriere(y, A, b[0]))
  assert.equal(gross.length, 2)
  // im Lehrbuchbeispiel dieselben fünf Bereiche wie autoBereiche
  const y2 = spektrum([...muster(7.78, [8.4], 2), ...muster(7.0, [8.0, 2.0], 1), ...muster(4.12, [7.1, 7.1, 7.1], 2), ...muster(2.05, [], 3), ...muster(1.26, [7.1, 7.1], 3)], 0.8, 0.002)
  assert.equal(integralBereiche(y2, A, findePeaks(y2, A, { schwelle: 10 })).length, 5)
})

test('Peaks mit Prominenz: Wellen auf einem breiten Signal zählen nicht, die Linien eines Dubletts schon', () => {
  // breites Signal (40 Hz) bei 5 ppm mit Wellen alle 2 Hz, daneben ein scharfes Dublett bei 2 ppm
  const y = spektrum(muster(2.0, [7], 2), 0.8, 0.002)
  const halb = 20 / SF
  for (let i = 0; i < A.n; i++) {
    const x = A.ppmLinks - (i * (A.ppmLinks - A.ppmRechts)) / (A.n - 1)
    y[i] += 0.3 / (1 + ((x - 5) / halb) ** 2) * (1 + 0.003 * Math.cos((2 * Math.PI * (x - 5) * SF) / 2))
  }
  const alle = findePeaks(y, A, { schwelle: 10 })
  assert.ok(alle.length > 20, String(alle.length))
  const deutlich = findePeaks(y, A, { schwelle: 10, prominenz: 5 })
  assert.deepEqual(
    deutlich.map((p) => Math.round(p.ppm * 100) / 100),
    [5, 2.01, 1.99]
  )
  assert.ok(prominenzVon(y, deutlich[1].i) > 0.9 * deutlich[1].hoehe)
})

test('Muster: unklare Linien heißen m', () => {
  const p = (hz: number, h: number) => ({ ppm: hz / 400, hoehe: h, i: 0 })
  assert.equal(erkenne([p(1000, 1), p(990, 5), p(983, 2)], 400).art, 'm')
  assert.equal(erkenne([p(1000, 1), p(992, 1.1)], 400).art, 'd')
})

test('Gespeicherte Auswertung: Peak-Bereiche von Hand und Lage der Integralkurven, Falsches fällt weg', () => {
  const roh = {
    version: 1,
    messung: 'TEST-01_1',
    experiment: '1',
    peakBereiche: [{ von: 4.3, bis: 4.1, min: 1200 }, { von: 2, bis: 1 }, { von: 'a', bis: 1, min: 0 }, null],
    peaksWeg: [3.41, '3,2', null, Infinity],
    integralHoehe: 3
  }
  const a = leseAuswertung(roh, 'TEST-01_1', '1')
  assert.ok(a)
  assert.deepEqual(a.peakBereiche, [{ von: 4.3, bis: 4.1, min: 1200 }])
  assert.deepEqual(a.peaksWeg, [3.41])
  assert.equal(a.integralHoehe, 1)
  assert.equal(leseAuswertung({ ...roh, integralHoehe: -1 }, 'TEST-01_1', '1')?.integralHoehe, 0)
  // ältere Auswertungen ohne die Felder: keine Bereiche, Kurven oben
  const alt = leseAuswertung({ version: 1, messung: 'TEST-01_1', experiment: '1' }, 'TEST-01_1', '1')
  assert.deepEqual(alt?.peakBereiche, [])
  assert.deepEqual(alt?.peaksWeg, [])
  assert.equal(alt?.integralHoehe, INTEGRAL_HOEHE)
})

test('Peakspitze fürs Referenzieren: auch neben dem Gipfel geklickt, Lage zwischen den Punkten', () => {
  // Lorentz-Linie bei 7,2600 ppm (Breite 1 Hz bei 300 MHz), Punktabstand 0,001 ppm, Gipfel zwischen zwei Punkten
  const achse: Achse = { ppmLinks: 8, ppmRechts: 6.5, n: 1501, sf_MHz: 300 }
  const halb = 0.5 / 300
  const y = Array.from({ length: achse.n }, (_, i) => 1 / (1 + ((8 - i * 0.001 - 7.2604) / halb) ** 2))
  // Zeiger 0,03 ppm daneben, Fenster ± 0,02: höchster Punkt am Fensterrand, dann bergauf bis zur Spitze
  const g = gipfel(y, achse, 7.29, 0.02)
  assert.ok(g)
  assert.ok(Math.abs(g.ppm - 7.2604) < 0.0003, String(g.ppm))
  assert.ok(g.hoehe > 0.9 && g.hoehe <= 1.0001)
  // direkt auf der Spitze
  assert.ok(Math.abs((gipfel(y, achse, 7.2604, 0.005)?.ppm ?? 0) - 7.2604) < 0.0003)
  assert.equal(gipfel([1, 2], achse, 7, 0.1), null)
})

test('Lösungsmittel: Restsignal mit Multiplizität, Wasser gekennzeichnet; die reinen ppm-Listen bleiben gleich', async () => {
  const { LM_SIGNALE, LOESUNGSMITTEL, lmSignaleVoll, loesungsmittelSignale } = await import('../src/shared/nmr/analyse.ts')
  assert.deepEqual(loesungsmittelSignale('MeOD', '1H'), [3.31, 4.87])
  assert.deepEqual(lmSignaleVoll('MeOD', '1H'), [{ ppm: 3.31, art: 'quint' }, { ppm: 4.87, art: 's', wasser: true }])
  assert.deepEqual(lmSignaleVoll('DMSO', '13C'), [{ ppm: 39.52, art: 'sept' }])
  assert.deepEqual(LOESUNGSMITTEL.CDCL3, { h: [7.26, 1.56], c: [77.16] })
  // jedes Lösungsmittel mit Wasser im 1H hat genau ein Wassersignal
  for (const [k, v] of Object.entries(LM_SIGNALE)) assert.equal(v.h.filter((x) => x.wasser).length, 1, k)
})

test('Spektrum spiegeln: das Signal liegt danach auf der anderen Seite der Sendefrequenz, zweimal gespiegelt wie vorher', async () => {
  const { transformiere } = await import('../src/shared/nmr/verarbeitung.ts')
  const n = 1024
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  // eine abklingende Schwingung bei +100 von 1024 Punkten
  for (let k = 0; k < n; k++) {
    const d = Math.exp(-k / 200)
    re[k] = d * Math.cos((2 * Math.PI * 100 * k) / n)
    im[k] = d * Math.sin((2 * Math.PI * 100 * k) / n)
  }
  const m = { re, im, sw_hz: 1000, grpdly: 0 }
  const e = { fenster: 'keine' as const, lb: 0, gb: 0, si: n }
  const gipfelBei = (t: { re: Float64Array; im: Float64Array }) => {
    let max = 0
    for (let k = 1; k < n; k++) if (Math.hypot(t.re[k], t.im[k]) > Math.hypot(t.re[max], t.im[max])) max = k
    return max
  }
  const normal = gipfelBei(transformiere(m, e))
  const gespiegelt = gipfelBei(transformiere(m, { ...e, spiegeln: true }))
  // Mitte (Sendefrequenz) bei n/2: die beiden Lagen liegen gleich weit links und rechts davon
  assert.equal(Math.abs(normal - n / 2), 100)
  assert.equal(normal + gespiegelt, n)
  // die Messung selbst bleibt unverändert
  assert.ok(Math.abs(im[1] - Math.exp(-1 / 200) * Math.sin((2 * Math.PI * 100) / n)) < 1e-12)
  // gespeicherte Auswertung behält die Angabe; ohne sie steht nichts da
  const roh = { version: 1, messung: 'NMR/x', experiment: '1', einstellungen: { spiegeln: true } }
  assert.equal(leseAuswertung(roh, 'NMR/x', '1')?.einstellungen.spiegeln, true)
  assert.equal('spiegeln' in (leseAuswertung({ ...roh, einstellungen: {} }, 'NMR/x', '1')?.einstellungen ?? {}), false)
})

test('Bezug bleibt beim Hinzufügen, Entfernen und Teilen anderer Integrale am selben Integral', () => {
  const a = { von: 7.5, bis: 7.2 }
  const b = { von: 4.0, bis: 3.8 }
  const c = { von: 2.0, bis: 1.9 }
  const alt = [a, b, c]
  const bezug = { index: 1, h: 2 }
  // neues Integral weiter links: Index des Bezugs rückt nach
  const neu = { von: 9.0, bis: 8.9 }
  assert.deepEqual(bezugNach(alt, [neu, a, b, c], bezug), { index: 2, h: 2 })
  // anderes Integral entfernt
  assert.deepEqual(bezugNach(alt, [b, c], bezug), { index: 0, h: 2 })
  // gleiche Grenzen, neues Objekt (z. B. nach Rückgängig)
  assert.deepEqual(bezugNach(alt, [a, { von: 4.0, bis: 3.8 }, c], bezug), { index: 1, h: 2 })
  // Bezugsintegral selbst entfernt oder geteilt: kein Bezug mehr
  assert.equal(bezugNach(alt, [a, c], bezug), null)
  assert.equal(bezugNach(alt, [a, { von: 4.0, bis: 3.9 }, { von: 3.9, bis: 3.8 }, c], bezug), null)
  assert.equal(bezugNach(alt, alt, null), null)
})
