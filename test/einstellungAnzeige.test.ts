import { test } from 'node:test'
import assert from 'node:assert/strict'
import { einstellungZeilen } from '../src/shared/einstellungAnzeige.ts'

test('Rückfrage zu einrichtung_setzen: zeigt lesbar, was sich ändert', () => {
  assert.deepEqual(
    einstellungZeilen({ rohdaten: { hauptordner: 'C:\\Daten', ordner: ['NMR', 'MS Data'], arten: { NMR: 'NMR', 'MS Data': 'LC-MS' } } }),
    ['Hauptordner der Rohdaten: C:\\Daten', 'Rohdatenordner: NMR, MS Data', 'Art der Analytik: NMR = NMR, MS Data = LC-MS']
  )
  assert.deepEqual(einstellungZeilen({ rohdaten: { ordner: ['NMR neu'] } }), ['Rohdatenordner: NMR neu'])
  assert.deepEqual(einstellungZeilen({ person: 'Testperson', kuerzel: 'AB', projekt: { name: 'Neu' } }), ['Name: Testperson', 'Kürzel der Nummern: AB', 'Neues Projekt: Neu'])
  assert.deepEqual(einstellungZeilen({ kataster: null }), ['Bestandslisten: Spalten wieder von der App erkennen lassen'])
  assert.deepEqual(einstellungZeilen({ kataster: [{ datei: 'C:\\Liste.xlsx' }] }), ['Bestandsliste: C:\\Liste.xlsx'])
  assert.deepEqual(einstellungZeilen({ gedaechtnis: {} }), ['Gedächtnis anlegen (nur was fehlt)'])
  // Unbekanntes oder Leeres: keine Zeilen (die Karte zeigt dann die rohe Eingabe)
  assert.deepEqual(einstellungZeilen({}), [])
  assert.deepEqual(einstellungZeilen(null), [])
})
