import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leseNamen } from '../src/shared/namen.ts'

test('Namen von Claude: nur gültige Schlüssel und Namen, Kennzeichen übernommen (08.11.2026)', () => {
  const n = leseNamen({
    namen: {
      AAAAAAAAAAAAAA: { name: ' 4-acetamidobenzoic acid ', smiles: 'CC(=O)Nc1ccc(cc1)C(O)=O', einig: true, datum: '2026-11-08' },
      BBBBBBBBBBBBBB: { name: 'erfunden A', einig: false, zweiter: 'erfunden B', pruefung: ' Grund ', geprueft: 'ja' },
      CCCCCCCCCCCCCC: { name: '' },
      'kein-schluessel': { name: 'x' },
      DDDDDDDDDDDDDD: 'kein Objekt'
    }
  })
  assert.deepEqual(Object.keys(n), ['AAAAAAAAAAAAAA', 'BBBBBBBBBBBBBB'])
  assert.deepEqual(n.AAAAAAAAAAAAAA, { name: '4-acetamidobenzoic acid', smiles: 'CC(=O)Nc1ccc(cc1)C(O)=O', einig: true, datum: '2026-11-08' })
  // geprueft gilt nur als echtes true; der Grund der Prüfung kommt mit
  assert.deepEqual(n.BBBBBBBBBBBBBB, { name: 'erfunden A', pruefung: 'Grund', einig: false, zweiter: 'erfunden B' })
  assert.deepEqual(leseNamen(null), {})
  assert.deepEqual(leseNamen({ namen: [] }), {})
})
