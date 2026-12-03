// LC-MS aus mzML und mzXML (resources/auswertung/auswertung.py, lies_mzml und lies_mzxml) an erfundenen Dateien:
// MS1-Spektren mit einem Signal bei 3,05 min, ein MS/MS-Spektrum, das übergangen wird, und Spektren eines
// Diodenarrays mit einem Peak bei 3,00 min. Läuft nur, wenn Python mit numpy, scipy und matplotlib da ist.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { deflateSync } from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { findePython, rufeAuswertung, setzeAuswertungOrte } from '../src/main/auswertung.ts'

setzeAuswertungOrte([path.join('resources', 'auswertung', 'auswertung.py')])
const py = findePython()
const pakete = py ? spawnSync(py.befehl, [...py.vorne, '-c', 'import numpy, scipy, matplotlib'], { windowsHide: true }).status === 0 : false
const ohne = !pakete && 'kein Python mit numpy, scipy und matplotlib'

const gauss = (t: number, mitte: number, breite: number) => Math.exp(-(((t - mitte) / breite) ** 2))
// Zahlenfeld wie in mzML: little endian, 64 oder 32 Bit, mit zlib oder ohne
function feld(werte: number[], bits: 64 | 32, zlib: boolean, accession: string): string {
  const roh = Buffer.alloc(werte.length * (bits / 8))
  werte.forEach((v, i) => (bits === 64 ? roh.writeDoubleLE(v, i * 8) : roh.writeFloatLE(v, i * 4)))
  const daten = zlib ? deflateSync(roh) : roh
  return `<binaryDataArray><cvParam accession="${bits === 64 ? 'MS:1000523' : 'MS:1000521'}"/><cvParam accession="${zlib ? 'MS:1000574' : 'MS:1000576'}"/><cvParam accession="${accession}"/><binary>${daten.toString('base64')}</binary></binaryDataArray>`
}
function mzml(): string {
  const spektren: string[] = []
  const wellen = Array.from({ length: 51 }, (_, i) => 200 + 2 * i)
  for (let k = 0; k < 120; k++) {
    const t = 0.05 * k
    // MS1, positiv; die Polarität steht in einer gemeinsamen Gruppe, die Zeit abwechselnd in Minuten und Sekunden
    const zeit = k % 2 ? `<cvParam accession="MS:1000016" value="${t * 60}" unitAccession="UO:0000010"/>` : `<cvParam accession="MS:1000016" value="${t}" unitAccession="UO:0000031"/>`
    spektren.push(
      `<spectrum index="${spektren.length}" id="scan=${k}"><referenceableParamGroupRef ref="gemeinsam"/><cvParam accession="MS:1000511" value="1"/><scanList><scan>${zeit}</scan></scanList><binaryDataArrayList>` +
        feld([500.3, 150.1, 301.1], 64, true, 'MS:1000514') +
        feld([200, 300, 100 + 5000 * gauss(t, 3.05, 0.08)], 32, false, 'MS:1000515') +
        '</binaryDataArrayList></spectrum>'
    )
    // Spektrum des Diodenarrays
    spektren.push(
      `<spectrum index="${spektren.length}" id="pda=${k}"><cvParam accession="MS:1000804"/><scanList><scan><cvParam accession="MS:1000016" value="${t}" unitAccession="UO:0000031"/></scan></scanList><binaryDataArrayList>` +
        feld(wellen, 32, true, 'MS:1000617') +
        feld(wellen.map((w) => 2 + 800 * gauss(t, 3.0, 0.07) * (w < 260 ? 1 : 0.4)), 64, false, 'MS:1000515') +
        '</binaryDataArrayList></spectrum>'
    )
  }
  // ein MS/MS-Spektrum: wird übergangen
  spektren.push(`<spectrum index="${spektren.length}" id="ms2"><cvParam accession="MS:1000511" value="2"/><cvParam accession="MS:1000130"/><scanList><scan><cvParam accession="MS:1000016" value="3.1" unitAccession="UO:0000031"/></scan></scanList><binaryDataArrayList>${feld([301.1], 64, false, 'MS:1000514')}${feld([9e9], 64, false, 'MS:1000515')}</binaryDataArrayList></spectrum>`)
  return (
    '<?xml version="1.0" encoding="utf-8"?><mzML xmlns="http://psi.hupo.org/ms/mzml"><referenceableParamGroupList><referenceableParamGroup id="gemeinsam"><cvParam accession="MS:1000130"/></referenceableParamGroup></referenceableParamGroupList>' +
    `<instrumentConfigurationList><instrumentConfiguration id="IC"><componentList><analyzer order="2"><cvParam accession="MS:1000081" name="quadrupole"/></analyzer></componentList></instrumentConfiguration></instrumentConfigurationList><run id="r"><spectrumList count="${spektren.length}">${spektren.join('')}</spectrumList></run></mzML>`
  )
}
function mzxml(): string {
  const scans: string[] = []
  for (let k = 0; k < 120; k++) {
    const t = 0.05 * k
    const paare = [150.1, 300, 301.1, 100 + 5000 * gauss(t, 3.05, 0.08), 500.3, 200]
    const roh = Buffer.alloc(paare.length * 4)
    paare.forEach((v, i) => roh.writeFloatBE(v, i * 4))
    scans.push(`<scan num="${k + 1}" msLevel="1" polarity="+" retentionTime="PT${(t * 60).toFixed(3)}S"><peaks precision="32" byteOrder="network" contentType="m/z-int">${roh.toString('base64')}</peaks></scan>`)
  }
  return `<?xml version="1.0"?><mzXML xmlns="http://sashimi.sourceforge.net/schema_revision/mzXML_3.2"><msRun><msInstrument><msMassAnalyzer category="msMassAnalyzer" value="Quadrupole"/></msInstrument>${scans.join('')}</msRun></mzXML>`
}

test('mzML: Ionenspur, UV-Spuren aus dem Diodenarray, MS/MS übergangen', { skip: ohne }, async () => {
  const aus = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-mzml-'))
  try {
    const datei = path.join(aus, 'ST250_Lauf.mzML')
    fs.writeFileSync(datei, mzml())
    const e = await rufeAuswertung({ art: 'lcms', datei, name: 'probe', polaritaet: '+', massen: [{ name: 'Produkt', mz: 301.1 }, { name: 'Klein', mz: 120.1 }], wellenlaengen: [210, 254, 280] }, aus)
    assert.deepEqual(e.wellenlaengen_da, [210, 254, 280])
    // gemessener Bereich m/z 150,1 bis 500,3; ein Ion darunter heißt „außerhalb“, nicht „kein Signal“
    assert.deepEqual(e.mz_bereich, [150.1, 500.3])
    const klein = (e.ionen as { name: string; ausserhalb?: number[] }[])[1]
    assert.deepEqual(klein.ausserhalb, [150.1, 500.3])
    assert.ok(!('ausserhalb' in (e.ionen as object[])[0]))
    assert.ok((e.hinweise as string[]).some((h) => /Klein m\/z 120\.1: außerhalb des gemessenen Bereichs/.test(h)))
    assert.ok(!(e.hinweise as string[]).some((h) => /Klein.*kein Signal/.test(h)))
    assert.equal(e.toleranz_mz, 0.5) // Quadrupol: Einheitsauflösung
    const ion = (e.ionen as { rt_max: number; intensitaet_max: number }[])[0]
    assert.ok(Math.abs(ion.rt_max - 3.05) < 0.051, String(ion.rt_max))
    // das MS/MS-Spektrum (Intensität 9e9) zählt nicht mit
    assert.ok(ion.intensitaet_max < 6000, String(ion.intensitaet_max))
    assert.ok((e.hinweise as string[]).some((h) => /1 Spektren höherer Stufe/.test(h)))
    const uv = e.uv as { nm: number; peaks: { rt: number; prozent: number }[] }[]
    assert.equal(uv.length, 3)
    for (const spur of uv) {
      assert.ok(spur.peaks.length >= 1, `${spur.nm} nm ohne Peak`)
      const haupt = [...spur.peaks].sort((a, b) => b.prozent - a.prozent)[0]
      assert.ok(Math.abs(haupt.rt - 3.0) < 0.06, `${spur.nm} nm: ${haupt.rt}`)
    }
    assert.ok((e.bilder as string[]).every((b) => fs.existsSync(b)))
    // ohne Angabe gilt bei mzML keine Verzögerung; die Schätzung aus der Messung findet die 0,05 min zwischen
    // dem UV-Peak (3,00) und dem MS-Signal (3,05)
    assert.equal(e.verzoegerung_min, 0)
    assert.ok(Math.abs((e.verzoegerung_geschaetzt as number) - 0.05) < 0.015, String(e.verzoegerung_geschaetzt))
    assert.equal((e.verzoegerung_geschaetzt_aus as number[]).length, 1)
    const e4 = await rufeAuswertung({ art: 'lcms', datei, name: 'probe4', polaritaet: '+', massen: [], wellenlaengen: [254], verzoegerung: 0.05 }, aus)
    assert.equal(e4.verzoegerung_min, 0.05)
    // eine Wellenlänge außerhalb des Diodenarrays gibt keine Spur
    const e2 = await rufeAuswertung({ art: 'lcms', datei, name: 'probe2', polaritaet: '+', massen: [], wellenlaengen: [400] }, aus)
    assert.deepEqual(e2.wellenlaengen_da, [])
    // negative Polarität: keine Spektren, mit Hinweis
    const e3 = await rufeAuswertung({ art: 'lcms', datei, name: 'probe3', polaritaet: '-', massen: [{ name: 'x', mz: 301.1 }] }, aus)
    assert.ok((e3.hinweise as string[]).some((h) => /Keine MS1-Spektren/.test(h)))
  } finally {
    fs.rmSync(aus, { recursive: true, force: true })
  }
})

test('mzXML: Ionenspur aus den Scans', { skip: ohne }, async () => {
  const aus = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-mzxml-'))
  try {
    const datei = path.join(aus, 'ST251_Lauf.mzXML')
    fs.writeFileSync(datei, mzxml())
    const e = await rufeAuswertung({ art: 'lcms', datei, name: 'probe', polaritaet: '+', massen: [{ name: 'Produkt', mz: 301.1 }] }, aus)
    const ion = (e.ionen as { rt_max: number }[])[0]
    assert.ok(Math.abs(ion.rt_max - 3.05) < 0.051, String(ion.rt_max))
    assert.deepEqual(e.wellenlaengen_da, [])
  } finally {
    fs.rmSync(aus, { recursive: true, force: true })
  }
})
