import { test } from 'node:test'
import assert from 'node:assert/strict'
import { enthaelt, leseMolfile, type Mol } from '../src/shared/teilstruktur.ts'

// Moleküle als Graph (ohne H), aromatische Bindungen mit Ordnung 4
const ring = (atome: string[], extra: Mol['bindungen'] = [], zusatz: string[] = []): Mol => ({
  atome: [...atome, ...zusatz],
  bindungen: [...atome.map((_a, i) => ({ a: i, b: (i + 1) % atome.length, o: 4 })), ...extra]
})
const BENZOL = ring(['C', 'C', 'C', 'C', 'C', 'C'])
const TOLUOL = ring(['C', 'C', 'C', 'C', 'C', 'C'], [{ a: 0, b: 6, o: 1 }], ['C'])
const PYRIDIN = ring(['N', 'C', 'C', 'C', 'C', 'C'])
// Acetanilid: Ring, N am Ring, C(=O)C
const ACETANILID = ring(['C', 'C', 'C', 'C', 'C', 'C'], [{ a: 0, b: 6, o: 1 }, { a: 6, b: 7, o: 1 }, { a: 7, b: 8, o: 2 }, { a: 7, b: 9, o: 1 }], ['N', 'C', 'O', 'C'])
const AMID: Mol = { atome: ['N', 'C', 'O'], bindungen: [{ a: 0, b: 1, o: 1 }, { a: 1, b: 2, o: 2 }] }
// Ester C(=O)-O-C
const ESTER: Mol = { atome: ['C', 'O', 'O', 'C'], bindungen: [{ a: 0, b: 1, o: 2 }, { a: 0, b: 2, o: 1 }, { a: 2, b: 3, o: 1 }] }

test('Teilstruktur: Ring, Heteroatom, Amid, Joker', () => {
  assert.equal(enthaelt(TOLUOL, BENZOL), true)
  assert.equal(enthaelt(BENZOL, TOLUOL), false)
  assert.equal(enthaelt(TOLUOL, PYRIDIN), false)
  assert.equal(enthaelt(ACETANILID, AMID), true)
  assert.equal(enthaelt(ACETANILID, ESTER), false)
  assert.equal(enthaelt(PYRIDIN, ring(['Q', 'C', 'C', 'C', 'C', 'C'])), true)
  assert.equal(enthaelt(BENZOL, ring(['Q', 'C', 'C', 'C', 'C', 'C'])), false)
  assert.equal(enthaelt(TOLUOL, { atome: [], bindungen: [] }), false)
})

test('Teilstruktur: Molfile V2000 lesen, Wasserstoff fällt weg', () => {
  const mol = [
    'Ethanol',
    '  Indigo',
    '',
    '  4  3  0  0  0  0  0  0  0  0999 V2000',
    '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
    '    1.2990    0.7500    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
    '    2.5981    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0',
    '    3.0000    1.0000    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
    '  1  2  1  0  0  0  0',
    '  2  3  1  0  0  0  0',
    '  3  4  1  0  0  0  0',
    'M  END'
  ].join('\n')
  assert.deepEqual(leseMolfile(mol), { atome: ['C', 'C', 'O'], bindungen: [{ a: 0, b: 1, o: 1 }, { a: 1, b: 2, o: 1 }] })
  assert.equal(leseMolfile('kein Molfile'), null)
})
