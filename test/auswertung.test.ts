// Auswertung für Claude (auswertung.ts): erwartete Ionen, NMR von der FID bis zum Bericht an einer erfundenen Messung,
// das Bild über Python (nur, wenn Python mit matplotlib da ist)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ausgabeOrdner, findePython, ionen, nmrAnalyse, rufeAuswertung, setzeAuswertungOrte } from '../src/main/auswertung.ts'
import type { NmrRohpaket } from '../src/main/rohdaten.ts'

test('Ionen aus der neutralen Masse: [M+H]+, [M+Na]+, ab 500 [M+2H]2+, negativ [M−H]−; m/z bleibt', () => {
  const l = ionen([{ name: 'P', masse: 641.2 }], '+')
  assert.deepEqual(l.map((x) => x.name), ['P [M+H]⁺', 'P [M+Na]⁺', 'P [M+2H]²⁺'])
  assert.equal(l[0].mz, 642.2073)
  assert.equal(l[1].mz, 664.1892)
  assert.equal(l[2].mz, 321.6073)
  assert.deepEqual(ionen([{ name: 'S', masse: 200 }], '-'), [{ name: 'S [M−H]⁻', mz: 198.9927 }])
  assert.deepEqual(ionen([{ name: 'x', mz: 301.1 }, { name: 'leer' }], '+'), [{ name: 'x', mz: 301.1 }])
})

// erfundene 1H-Messung (Ethylacetat-ähnlich) in CDCl3: s 2,05 (3H), q 4,12 (2H, J 7,1), t 1,26 (3H, J 7,1), CHCl3 7,26
// loesungsmittel: SOLVENT in den Messparametern; dazu: weitere Singuletts (ppm, Höhe)
function messung(loesungsmittel = 'CDCl3', dazu: { ppm: number; h: number }[] = []): NmrRohpaket {
  const td = 16384
  const sw = 6000
  const bf = 400
  const mitte = 6
  const sfo1 = bf * (1 + mitte * 1e-6)
  const linien: { ppm: number; h: number }[] = [{ ppm: 7.26, h: 0.3 }, { ppm: 2.05, h: 3 }, ...dazu]
  const multi = (ppm: number, n: number, j: number, h: number) => {
    const b = [1]
    for (let i = 1; i < n; i++) b.push((b[i - 1] * (n - i)) / i)
    const s = b.reduce((x, y) => x + y, 0)
    b.forEach((w, i) => linien.push({ ppm: ppm + ((i - (n - 1) / 2) * j) / bf, h: (h * w) / s }))
  }
  multi(4.12, 4, 7.1, 2)
  multi(1.26, 3, 7.1, 3)
  const daten = new Int32Array(td)
  const dt = 1 / sw
  for (let k = 0; k < td / 2; k++) {
    const t = k * dt
    let re = 0
    let im = 0
    for (const l of linien) {
      const f = (l.ppm - mitte) * bf
      const d = Math.exp(-t * Math.PI * 1.0)
      re += l.h * d * Math.cos(2 * Math.PI * f * t)
      im += l.h * d * Math.sin(2 * Math.PI * f * t)
    }
    daten[2 * k] = Math.round(re * 1e6)
    daten[2 * k + 1] = Math.round(im * 1e6)
  }
  const acqus = `##$TD= ${td}\n##$SW_h= ${sw}\n##$SFO1= ${sfo1}\n##$BF1= ${bf}\n##$NUC1= <1H>\n##$SOLVENT= <${loesungsmittel}>\n##$DTYPA= 0\n##$BYTORDA= 0\n##$GRPDLY= 0\n##$NS= 16\n##$PULPROG= <zg30>\n`
  return { pfad: 'NMR/ST250_1H', experiment: '', experimente: [''], acqus, procs: '', titel: '', fid: new Uint8Array(daten.buffer), r1: null }
}

test('NMR: Vorschlag ohne Bereiche (Prozent, Lösungsmittel markiert, kein Bericht), dann mit Bereichen und Kernzahl', () => {
  const p = messung()
  const v = nmrAnalyse(p)
  assert.equal(v.kern, '1H')
  assert.ok(v.vorschlag)
  assert.equal(v.bericht, '')
  assert.match(v.referenz, /CDCl₃ bei 7.26/)
  const lm = v.bereiche.find((b) => b.fremd)
  assert.ok(lm && lm.von > 7.2 && lm.bis < 7.3, JSON.stringify(v.bereiche))
  const eigene = v.bereiche.filter((b) => !b.fremd)
  assert.equal(eigene.length, 3, JSON.stringify(v.bereiche))
  assert.ok(Math.abs(eigene.reduce((s, b) => s + b.wert, 0) - 100) < 0.5)
  // Klammern im Bild mit Nummern
  assert.deepEqual((v.bild.integrale as { text?: string }[]).map((x) => x.text), eigene.map((b) => `#${b.nr}`))
  // mit Bereichen: Werte, Muster, J, Bericht
  const r = nmrAnalyse(p, { integrale: [{ von: 4.25, bis: 4.0 }, { von: 2.12, bis: 1.98, h: 3 }, { von: 1.38, bis: 1.14 }] })
  assert.ok(!r.vorschlag)
  assert.deepEqual(r.bereiche.map((b) => Math.round(b.wert)), [2, 3, 3])
  assert.deepEqual(r.bereiche.map((b) => b.art), ['q', 's', 't'])
  assert.ok(Math.abs(r.bereiche[2].j[0] - 7.1) < 0.3, String(r.bereiche[2].j))
  assert.match(r.bericht, /^¹H NMR \(400 MHz, CDCl₃\) δ 4\.1\d \(q, J = 7\.\d Hz, 2H\), 2\.0\d \(s, 3H\), 1\.2\d \(t, J = 7\.\d Hz, 3H\)\.$/)
  // Bild: nur die Signale der Verbindung in der Peakliste, CDCl3 nur mit Namen; ein Ausschnitt hat keine Gruppe
  assert.ok((r.bild.peaks as number[]).every((x) => x < 4.3))
  assert.deepEqual((r.bild.lm as { name: string }[]).map((x) => x.name), ['CDCl3'])
})

test('NMR-Bild über Python', { skip: !findePython() && 'kein Python' }, async () => {
  setzeAuswertungOrte([path.join('resources', 'auswertung', 'auswertung.py')])
  const r = nmrAnalyse(messung(), { integrale: [{ von: 4.25, bis: 4.0 }, { von: 2.12, bis: 1.98, h: 3 }, { von: 1.38, bis: 1.14 }] })
  const aus = ausgabeOrdner('test-nmr')
  try {
    const e = await rufeAuswertung({ ...r.bild, datei: path.join(aus, 'Bild.png') }, aus)
    assert.deepEqual(e.bilder, [path.join(aus, 'Bild.png')])
    assert.ok(fs.statSync(path.join(aus, 'Bild.png')).size > 10000)
    // ein Fehler im Skript kommt als Meldung zurück, nicht als Absturz
    await assert.rejects(rufeAuswertung({ art: 'nmr_bild', x: [1, 2], y: [1, 2], bereich: [1, 2], datei: path.join(aus, 'x.png') }, aus), /Auswertung: ValueError/)
  } finally {
    fs.rmSync(aus, { recursive: true, force: true })
  }
  assert.ok(os.tmpdir())
})

// Auswertung der Chats vom 19.11.2026, Fund A 3: eine CDCl₃-Probe mit dem Parametersatz für CD₃CN. Das Werkzeug nahm ein
// Singulett nahe 1,94 als Restsignal von CD₃CN (dort erwartet: Quintett). Jetzt eine Warnung, und loesungsmittel übersteuert.
test('NMR: Warnung, wenn das Restsignal nicht zum Lösungsmittel passt; Lösungsmittel von Hand', () => {
  // richtig: CDCl₃, Singulett bei 7,26, keine Warnung
  assert.equal(nmrAnalyse(messung()).warnung, undefined)
  // falsch: Messparameter CD₃CN, im Spektrum ein Singulett bei 1,97 statt des Quintetts bei 1,94
  const falsch = messung('CD3CN', [{ ppm: 1.97, h: 0.4 }])
  const r = nmrAnalyse(falsch)
  assert.match(r.referenz, /CD₃CN bei 1.94/)
  assert.match(r.warnung ?? '', /erwartet Quintett, gefunden ohne Nebenlinien/)
  // von Hand: CDCl₃; Referenz auf 7,26, beide Lösungsmittel genannt, keine Warnung
  const h = nmrAnalyse(falsch, { loesungsmittel: 'CDCl3' })
  assert.match(h.referenz, /CDCl₃ bei 7.26/)
  assert.match(h.referenz, /Lösungsmittel von Hand: CDCl₃ \(Messparameter: CD₃CN\)/)
  assert.equal(h.warnung, undefined)
  assert.equal(h.loesungsmittel, 'CDCl3')
  assert.throws(() => nmrAnalyse(falsch, { loesungsmittel: 'Wasser' }), /Unbekanntes Lösungsmittel/)
  // Gegenprobe: ein echtes Quintett (DMSO-d₅H bei 2,50, J 1,9 Hz, 1:2:3:2:1) gibt keine Warnung
  const quint = [1, 2, 3, 2, 1].map((w, i) => ({ ppm: 2.5 + ((i - 2) * 1.9) / 400, h: 0.1 * w }))
  const dmso = nmrAnalyse(messung('DMSO', quint))
  assert.match(dmso.referenz, /DMSO-d₆ bei 2.5/)
  assert.equal(dmso.warnung, undefined)
})
