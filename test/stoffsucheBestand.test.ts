import { test } from 'node:test'
import assert from 'node:assert/strict'
import { imBestand, ortKurz, vereine } from '../src/shared/stoffsuche.ts'
import { STOFFLISTE } from '../src/shared/stoffliste.ts'

test('Bestand: Treffer über CAS und Namen, auch alle Flaschen derselben CAS; Marke mit Kürzel der Liste (08.11.2026)', () => {
  const stoffe = vereine(STOFFLISTE, [
    { name: 'Erfundenes Reagenz', cas: '9999-11-1', ort: 'Box 1 · Abschnitt' },
    { name: 'Erfundenes Reagenz (zweite Flasche)', cas: '9999-11-1', ort: '2-107 KS · HU-Liste', menge: '5 g' },
    { name: 'Ganz anderes', cas: '9999-22-2', ort: 'HU/TU-Bestand' }
  ])
  const b = imBestand('Erfundenes Reagenz', '', stoffe)
  assert.deepEqual(b.lager.map((s) => s.ort), ['Box 1 · Abschnitt', '2-107 KS · HU-Liste'])
  assert.deepEqual(imBestand('', '9999-11-1', stoffe).lager.length, 2)
  assert.equal(imBestand('nichts davon', '', stoffe).lager.length, 0)
  // dieselbe Liste: Ergebnis aus dem Verzeichnis gleich beim zweiten Aufruf
  assert.deepEqual(imBestand('Erfundenes Reagenz', '', stoffe), b)
  assert.equal(ortKurz('Box 1 · Abschnitt'), 'Box 1')
  assert.equal(ortKurz('2-107 KS · HU-Liste'), '2-107 KS · HU')
  assert.equal(ortKurz('HU/TU-Bestand'), 'HU/TU')
})
