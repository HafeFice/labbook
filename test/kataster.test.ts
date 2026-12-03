import { test } from 'node:test'
import assert from 'node:assert/strict'
import { katasterAusDatei, katasterOhneKopf, quelleVon } from '../src/main/kataster.ts'

// erfundene Zeilen in den Formen der Bestandslisten (ohne Kopfzeile), keine echten Bestände
const ohneKopf = [
  ['1000001', ' Erfundenes Reagenz A', 'C10H18O5', '24424-99-5', 'Hersteller X', 'BT02', '2-107 KS', '226-315', '100 g', ''],
  ['1000002', 'Erfundenes Reagenz B', '', '7803-57-8', 'Hersteller Y, 98 %', 'BT02', '2-112, KS, F2, B3', '', '5 g', ''],
  ['1000003', 'Erfundenes Lösungsmittel', 'C2H6O', '64-17-5', 'Hersteller Z', 'BT02', '', '', '1 l', ''],
  ['1000004', 'Ohne CAS, mit Ort', 'C3H6O', '', 'Hersteller X', 'BT02', 'Box 3', '', '25 ml', '']
]

test('Bestandsliste ohne Kopfzeile: Spalten am Inhalt erkannt, Raumcode keine Formel, Liste im Ort', () => {
  const l = katasterOhneKopf('Tabelle1', ohneKopf, 'HU-Liste')
  assert.equal(l.length, 4)
  assert.deepEqual(l[0], { name: 'Erfundenes Reagenz A', formel: 'C10H18O5', cas: '24424-99-5', ort: '2-107 KS · HU-Liste', menge: '100 g', hersteller: 'Hersteller X' })
  assert.equal(l[1].formel, undefined)
  // ohne Lagerort steht nur die Liste da, nicht der Blattname
  assert.equal(l[2].ort, 'HU-Liste')
  assert.equal(l[3].cas, undefined)
  assert.equal(l[3].ort, 'Box 3 · HU-Liste')
})

test('Bestandsliste: Blatt ohne CAS-Spalte (z. B. Bestellliste) wird übersprungen; #VALUE! zählt als leer', () => {
  assert.deepEqual(katasterOhneKopf('Bestellung', [['Erfundener Stoff', 'https://example.org/a'], ['Noch einer', 'https://example.org/b'], ['Dritter', 'https://example.org/c']], 'HU/TU-Bestand'), [])
  const l = katasterOhneKopf('Bestand', [
    ['Erfundenes Amin', '7803-57-8', 'Hersteller Y', 'TC', '017, Box 23, GH', '#VALUE!', '#VALUE!', 'FL', '100 ml'],
    ['Erfundenes Keton', '123-54-6', 'Hersteller X', 'TC', '017, Box 11, A', '#VALUE!', '#VALUE!', 'FL', '250 ml'],
    ['Erfundenes Chlorid', '102-47-6', 'Hersteller Z', 'TC', '017, Box 20, D', '#VALUE!', '#VALUE!', 'FE', '100 g']
  ], 'HU/TU-Bestand')
  assert.deepEqual(l.map((s) => [s.name, s.cas, s.ort, s.menge, s.hersteller, s.formel]), [
    ['Erfundenes Amin', '7803-57-8', '017, Box 23, GH · HU/TU-Bestand', '100 ml', 'Hersteller Y', undefined],
    ['Erfundenes Keton', '123-54-6', '017, Box 11, A · HU/TU-Bestand', '250 ml', 'Hersteller X', undefined],
    ['Erfundenes Chlorid', '102-47-6', '017, Box 20, D · HU/TU-Bestand', '100 g', 'Hersteller Z', undefined]
  ])
})

test('Bestandslisten: Name der Liste aus dem Dateinamen, Kataster mit Kopfzeile unverändert', () => {
  assert.equal(quelleVon('C:/x/Chemikalienkataster_Box_1_bis_Box_4.xlsx'), null)
  assert.equal(quelleVon('C:/x/AK_Beispiel_Chemikalienliste_HU_14.08.xlsx'), 'HU-Liste')
  assert.equal(quelleVon('C:/x/HU_und_TU_Chemikalienbestand.xlsx'), 'HU/TU-Bestand')
  const mitKopf = [{ blatt: 'Box 1', zeilen: [['Box 1'], ['Anhydride'], ['Struktur', 'Name', 'Summenformel', 'CAS', 'Menge', 'Einheit'], ['', 'Erfundenes Anhydrid', 'C8H4O3', '85-44-9', '5', 'g']] }]
  assert.deepEqual(katasterAusDatei(mitKopf, null).map((s) => [s.name, s.ort, s.menge]), [['Erfundenes Anhydrid', 'Box 1 · Anhydride', '5 g']])
  assert.deepEqual(katasterAusDatei(mitKopf, 'HU-Liste').map((s) => s.ort), ['Box 1 · Anhydride · HU-Liste'])
})

test('Bestandsliste: Reste eines CSV-Exports geflickt, Einträge auf zwei Zeilen zusammengefügt, Raumcode kein Platz (08.11.2026)', () => {
  const zeilen = [
    ['1000011', 'Erfundenes Amin', 'C9H12N2O4', '716-61-0', 'TCI,&gt', '0.98', 'BT02', '2-128, schrank 1', '302-315', '25 g'],
    ['1000012', 'Erfundenes Nukleotid', 'C10H12N5O6P', '60-92-4', 'SIGMA'],
    ['cAMP', 'BT02', '2-110, Freezer/7', '', '100 mg'],
    ['1000013', 'Erfundene Säure', 'C7H6O2', '65-85-0', 'Hersteller X', 'BT02', '2&#039', '107 KS', '', '50 g'],
    ['1000014', 'Erfundener Ester', 'C8H8O2', '93-58-3', 'Hersteller Y', 'BT02', '2-112, KS', '226', '100 ml'],
    ['1000015', 'Erfundenes Keton', 'C3H6O', '67-64-1', 'Hersteller Z', 'BT02', 'BT02', '', '1 l']
  ]
  const l = katasterOhneKopf('Tabelle1', zeilen, 'HU-Liste')
  assert.deepEqual(l.map((s) => [s.name, s.ort, s.menge ?? null, s.hersteller ?? null]), [
    ['Erfundenes Amin', '2-128, schrank 1 · HU-Liste', '25 g', 'TCI,>0.98'],
    ['Erfundenes Nukleotid', '2-110, Freezer/7 · HU-Liste', '100 mg', 'SIGMA cAMP'],
    ['Erfundene Säure', "2'107 KS · HU-Liste", '50 g', 'Hersteller X'],
    ['Erfundener Ester', '2-112, KS · HU-Liste', '100 ml', 'Hersteller Y'],
    ['Erfundenes Keton', 'HU-Liste', '1 l', 'Hersteller Z']
  ])
  // kein Eintrag, der nur „BT02“ heißt
  assert.ok(!l.some((s) => s.name === 'BT02'))
})
