import { test } from 'node:test'
import assert from 'node:assert/strict'
import { katasterNachZuordnung, pruefeKatasterZuordnung } from '../src/main/kataster.ts'
import { artMitZuordnung, pruefeRohdatenArten } from '../src/shared/rohdaten.ts'

// Einrichtung mit Claude (P11, 08.11.2026): feste Zuordnung einer Bestandsliste und Art je Rohdatenordner.
// Erfundene Beispiele, keine Laborbuchdaten.

test('Kataster-Zuordnung: nur gültige Einträge, Spalten als Buchstaben, name muss sein', () => {
  const z = pruefeKatasterZuordnung([
    { datei: 'C:\\Listen\\Bestand.xlsx', blaetter: ['Lager'], kopfzeile: 2, spalten: { name: 'b', cas: 'C', ort: 'A', menge: 'AA', unsinn: 'Z' }, quelle: 'Liste A' },
    { datei: 'C:\\Listen\\ohneName.xlsx', spalten: { cas: 'C' } },
    // .csv geht seit 0.98.0 (Test in bestandsliste.test.ts), das alte .xls nicht
    { datei: 'C:\\Listen\\falsch.xls', spalten: { name: 'A' } },
    { datei: 'C:\\Listen\\Spalte.xlsx', spalten: { name: 'A1' } },
    // relativ oder Netzwerkpfad: nicht
    { datei: 'Listen\\relativ.xlsx', spalten: { name: 'A' } },
    { datei: '\\\\server\\freigabe\\liste.xlsx', spalten: { name: 'A' } },
    'kein Objekt'
  ])
  assert.deepEqual(z, [{ datei: 'C:\\Listen\\Bestand.xlsx', blaetter: ['Lager'], kopfzeile: 2, spalten: { name: 'B', cas: 'C', menge: 'AA', ort: 'A' }, quelle: 'Liste A' }])
  assert.deepEqual(pruefeKatasterZuordnung(null), [])
})

test('Kataster-Zuordnung: liest ab der Kopfzeile, Abschnitte und Lagerort, nur gewählte Blätter', () => {
  const blaetter = [
    {
      blatt: 'Lager',
      zeilen: [
        ['Bestand 2026'],
        ['Fach', 'Bezeichnung', 'CAS-Nr.', 'Menge'],
        ['Säuren'],
        ['A1', 'Essigsäure', '64-19-7', '1 L'],
        ['A2', '', '7647-01-0', '500 mL'],
        ['A3', 'Salzsäure 37 %', '7647-01-0', '#N/A']
      ]
    },
    { blatt: 'Bestellungen', zeilen: [['x', 'Aceton', '67-64-1', '2 L']] }
  ]
  const st = katasterNachZuordnung(blaetter, { datei: 'C:\\L\\Bestand.xlsx', blaetter: ['lager'], kopfzeile: 2, spalten: { name: 'B', cas: 'C', ort: 'A', menge: 'D' }, quelle: 'Liste A' })
  assert.deepEqual(st, [
    { name: 'Essigsäure', cas: '64-19-7', ort: 'Lager · Säuren · A1 · Liste A', menge: '1 L' },
    { name: 'Salzsäure 37 %', cas: '7647-01-0', ort: 'Lager · Säuren · A3 · Liste A' }
  ])
})

test('Rohdaten: Art je Ordner aus der Einrichtung geht vor dem Namen, unbekannte Arten fallen weg', () => {
  const arten = pruefeRohdatenArten({ Massen: 'hrms', 'LC Daten': 'LCMS', Kaputt: 'Raman', 'a/b': 'NMR' })
  assert.deepEqual(arten, { Massen: 'HRMS', 'LC Daten': 'LCMS' })
  assert.equal(artMitZuordnung('massen/ST201_1.raw', arten), 'HRMS')
  assert.equal(artMitZuordnung('NMR/ST201', arten), 'NMR')
  assert.equal(artMitZuordnung('MS Data/ST201.d', arten), 'LCMS')
  assert.equal(artMitZuordnung('Sonst/ST201', undefined), 'sonstiges')
})

test('Kataster-Zuordnung: steht der Name in Spalte A, ist eine Zeile nur mit Namen ein Stoff', () => {
  const st = katasterNachZuordnung([{ blatt: 'Liste', zeilen: [['Name', 'CAS'], ['Aceton', '67-64-1'], ['Natriumchlorid']] }], { datei: 'C:\\L\\a.xlsx', kopfzeile: 1, spalten: { name: 'A', cas: 'B' }, quelle: 'L' })
  assert.deepEqual(st.map((s) => s.name), ['Aceton', 'Natriumchlorid'])
})
