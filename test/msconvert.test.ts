import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brauchtUmwandlung, findeMsconvert, nachMzml, type Starter } from '../src/main/msconvert.ts'

test('welche Messungen erst umgewandelt werden müssen', () => {
  const w = mkdtempSync(join(tmpdir(), 'lb-msc-'))
  try {
    mkdirSync(join(w, 'ST250.raw'))
    mkdirSync(join(w, 'ST251.d', 'AcqData'), { recursive: true })
    mkdirSync(join(w, 'ST252.D'))
    mkdirSync(join(w, 'ST253.d'))
    writeFileSync(join(w, 'ST253.d', 'analysis.baf'), '')
    writeFileSync(join(w, 'ST252.D', 'MSD1.MS'), '')
    for (const n of ['ST254.wiff', 'ST255.raw', 'ST256.mzML', 'ST257.lcd']) writeFileSync(join(w, n), 'x')
    assert.equal(brauchtUmwandlung(join(w, 'ST250.raw')), 'MS (Waters .raw)')
    assert.equal(brauchtUmwandlung(join(w, 'ST251.d')), 'LC-MS (Agilent MassHunter .d)')
    assert.equal(brauchtUmwandlung(join(w, 'ST253.d')), 'MS (Bruker .d)')
    assert.equal(brauchtUmwandlung(join(w, 'ST254.wiff')), 'MS (SCIEX .wiff)')
    assert.equal(brauchtUmwandlung(join(w, 'ST257.lcd')), 'LC-MS (Shimadzu)')
    // liest die App selbst
    assert.equal(brauchtUmwandlung(join(w, 'ST252.D')), null)
    assert.equal(brauchtUmwandlung(join(w, 'ST255.raw')), null)
    assert.equal(brauchtUmwandlung(join(w, 'ST256.mzML')), null)
    assert.equal(brauchtUmwandlung(join(w, 'fehlt.wiff')), null)
  } finally {
    rmSync(w, { recursive: true, force: true })
  }
})

test('msconvert finden: Angabe, Installationsordner (neueste Fassung), Suchpfad', () => {
  const w = mkdtempSync(join(tmpdir(), 'lb-msc-'))
  try {
    const alt = join(w, 'Programme', 'ProteoWizard', 'ProteoWizard 3.0.9000')
    const neu = join(w, 'Programme', 'ProteoWizard', 'ProteoWizard 3.0.24000')
    for (const o of [alt, neu, join(w, 'pfad')]) {
      mkdirSync(o, { recursive: true })
      writeFileSync(join(o, 'msconvert.exe'), '')
    }
    assert.equal(findeMsconvert({ ProgramFiles: join(w, 'Programme') }), join(neu, 'msconvert.exe'))
    assert.equal(findeMsconvert({ PATH: `${join(w, 'leer')};${join(w, 'pfad')}` }), join(w, 'pfad', 'msconvert.exe'))
    assert.equal(findeMsconvert({ LABORBUCH_MSCONVERT: join(alt, 'msconvert.exe'), ProgramFiles: join(w, 'Programme') }), join(alt, 'msconvert.exe'))
    assert.equal(findeMsconvert({ LABORBUCH_MSCONVERT: join(w, 'nichts.exe') }), null)
    assert.equal(findeMsconvert({}), null)
  } finally {
    rmSync(w, { recursive: true, force: true })
  }
})

test('umwandeln: Aufruf, Wiederverwendung, Fehler', async () => {
  const w = mkdtempSync(join(tmpdir(), 'lb-msc-'))
  try {
    const quelle = join(w, 'ST254.wiff')
    writeFileSync(quelle, 'x')
    const zwischen = join(w, 'zw')
    // ohne ProteoWizard: Meldung, was zu tun ist
    const ohne = await nachMzml(quelle, { msconvert: null, zwischen })
    assert.ok('fehler' in ohne && /ProteoWizard/.test(ohne.fehler) && /SCIEX/.test(ohne.fehler))
    // gedachtes msconvert: schreibt die Datei, die der Aufruf verlangt
    const aufrufe: string[][] = []
    const gut: Starter = async (_exe, args) => {
      aufrufe.push(args)
      writeFileSync(join(args[args.indexOf('-o') + 1], args[args.indexOf('--outfile') + 1]), '<mzML/>')
      return { code: 0, text: '' }
    }
    const r = await nachMzml(quelle, { msconvert: 'msconvert.exe', zwischen, starter: gut })
    assert.ok('datei' in r && existsSync(r.datei) && r.datei.endsWith('ST254.mzML'))
    assert.equal(aufrufe[0][0], quelle)
    assert.ok(aufrufe[0].includes('--mzML') && aufrufe[0].includes('--zlib'))
    // zweiter Aufruf: schon umgewandelt, msconvert läuft nicht noch einmal
    const r2 = await nachMzml(quelle, { msconvert: 'msconvert.exe', zwischen, starter: gut })
    assert.deepEqual(r2, r)
    assert.equal(aufrufe.length, 1)
    // Fehler von msconvert kommt als Meldung an
    const andere = join(w, 'ST258.wiff')
    writeFileSync(andere, 'y')
    const schlecht = await nachMzml(andere, { msconvert: 'msconvert.exe', zwischen, starter: async () => ({ code: 1, text: 'zeile 1\nkeine Lizenz' }) })
    assert.ok('fehler' in schlecht && /keine Lizenz/.test(schlecht.fehler))
  } finally {
    rmSync(w, { recursive: true, force: true })
  }
})
