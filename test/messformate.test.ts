import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MESSFORMATE, artAusFunden, formatVonDatei, formatVonOrdner } from '../src/shared/messformate.ts'

test('Messdateien verschiedener Hersteller werden am Namen erkannt', () => {
  const faelle: [string, string | null][] = [
    ['acqus', 'bruker-nmr'],
    ['procpar', 'varian-nmr'],
    ['acqu.par', 'magritek-nmr'],
    ['Probe_1H.jdf', 'jeol-nmr'],
    ['ST250_1H.mnova', 'mnova'],
    ['spektrum.JDX', 'jcamp'],
    ['ST250.raw', 'thermo-raw'],
    ['lauf.wiff', 'sciex'],
    ['lauf.wiff2', 'sciex'],
    ['lauf.lcd', 'shimadzu'],
    ['lauf.mzML', 'offen-ms'],
    ['lauf.mgf', 'offen-ms'],
    ['gc.cdf', 'andi'],
    ['film.spa', 'ir'],
    ['notiz.txt', null],
    ['bericht.pdf', null]
  ]
  for (const [name, soll] of faelle) assert.equal(formatVonDatei(name), soll, name)
})

test('Ordner, die als Ganzes eine Messung sind', () => {
  assert.equal(formatVonOrdner('ST250.D', () => ['DAD1A.ch', 'MSD1.MS']), 'agilent-d')
  assert.equal(formatVonOrdner('ST250.d', () => ['AcqData', 'Results']), 'agilent-mh')
  assert.equal(formatVonOrdner('ST250.d', () => ['analysis.baf', 'ST250.m']), 'bruker-ms')
  assert.equal(formatVonOrdner('ST250.d', () => ['analysis.tdf']), 'bruker-ms')
  assert.equal(formatVonOrdner('ST250.raw', () => ['_FUNC001.DAT']), 'waters-raw')
  let gelesen = false
  assert.equal(formatVonOrdner('ST250_1H', () => ((gelesen = true), [])), null)
  assert.equal(gelesen, false)
})

test('Art eines Ordners nur bei eindeutigen Funden', () => {
  assert.equal(artAusFunden(['bruker-nmr', 'mnova']), 'NMR')
  assert.equal(artAusFunden(['thermo-raw', 'agilent-d', 'offen-ms']), 'LCMS')
  assert.equal(artAusFunden(['bruker-nmr', 'thermo-raw']), null)
  assert.equal(artAusFunden(['mnova', 'jcamp']), null)
  assert.equal(artAusFunden([]), null)
})

test('jede Kennung gibt es nur einmal', () => {
  assert.equal(new Set(MESSFORMATE.map((f) => f.id)).size, MESSFORMATE.length)
})
