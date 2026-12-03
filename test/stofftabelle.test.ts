import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stoffeCsv, type CsvStoff } from '../src/shared/stofftabelle.ts'
import { setzeSprache } from '../src/shared/sprache.ts'

const z = (x: Partial<CsvStoff>): CsvStoff => ({ name: '', formel: '', mw: null, smiles: '', hergestellt: [], eingesetzt: [], uebrigMg: null, uebrigMmol: null, offen: [], lager: [], kataster: [], ...x })

test('CSV der Stoffdatenbank: Deutsch mit Semikolon und Komma, berechnete Spalten benannt, Text sicher', () => {
  setzeSprache('de')
  const csv = stoffeCsv([
    z({ name: 'Amid; roh', formel: 'C7H7NO', mw: 121.139, smiles: 'NC(=O)c1ccccc1', hergestellt: ['ST201'], eingesetzt: ['ST202', 'ST203'], uebrigMg: -12.34, uebrigMmol: -0.1019, offen: ['ST203'], lager: ['Box 3 (120 mg)', 'Kühlschrank'] }),
    z({ name: '=SUMME(A1)', formel: 'C2H6O', kataster: ['Schrank 2'] }),
    z({ name: 'sagt "rein"' })
  ])
  const zeilen = csv.split('\r\n')
  assert.equal(zeilen.length, 5) // Kopf, drei Zeilen, leer nach dem letzten CRLF
  assert.match(zeilen[0], /^Name;Summenformel;M \(berechnet\) \[g\/mol\];SMILES;hergestellt in;eingesetzt in;übrig \(berechnet\) \[mg\];übrig \(berechnet\) \[mmol\];in der Bilanz nicht mitgerechnet;Lagerorte;Kataster$/)
  assert.equal(zeilen[1], '"Amid; roh";C7H7NO;121,14;NC(=O)c1ccccc1;ST201;ST202, ST203;-12,3;-0,102;ST203;Box 3 (120 mg) | Kühlschrank;')
  assert.equal(zeilen[2], "'=SUMME(A1);C2H6O;;;;;;;;;Schrank 2")
  assert.equal(zeilen[3], '"sagt ""rein""";;;;;;;;;;')
})

test('CSV der Stoffdatenbank: Englisch mit Komma und Punkt', () => {
  setzeSprache('en')
  try {
    const csv = stoffeCsv([z({ name: 'amide, crude', mw: 121.139, uebrigMg: 5 })])
    const [kopf, zeile] = csv.split('\r\n')
    assert.match(kopf, /^Name,/)
    assert.equal(zeile, '"amide, crude",,121.14,,,,5.0,,,,')
  } finally {
    setzeSprache('de')
  }
})
