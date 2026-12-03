import { test } from 'node:test'
import assert from 'node:assert/strict'
import { beziehungenAus, bildeWege } from '../src/shared/synthesewege.ts'

// erfundener Weg wie im Entwurf: AB260 → AB262 → AB263 → AB265, Nebenweg AB262 → AB264; dazu ein Eintrag aus einem
// anderen Projekt, der AB262 einsetzt, und zwei unverbundene
const E = [
  { nr: 'AB260', projekt: 'P', datum: '2026-09-22' },
  { nr: 'AB262', projekt: 'P', datum: '2026-09-25' },
  { nr: 'AB263', projekt: 'P', datum: '2026-09-27' },
  { nr: 'AB264', projekt: 'P', datum: '2026-09-26' },
  { nr: 'AB265', projekt: 'P', datum: '2026-09-30' },
  { nr: 'AB270', projekt: 'Q', datum: '2026-10-01' },
  { nr: 'AB280', projekt: 'P', datum: '2026-10-02' },
  { nr: 'AB281', projekt: 'P', datum: '2026-10-03' }
]

test('Synthesewege: Beziehungen aus den Verbindungen', () => {
  const b = beziehungenAus([
    { erzeugtIn: ['AB260'], verwendetIn: ['AB262'] },
    { erzeugtIn: ['AB262'], verwendetIn: ['AB263', 'AB264', 'AB270'] },
    { erzeugtIn: ['AB263'], verwendetIn: ['AB265', 'AB263'] },
    { erzeugtIn: [], verwendetIn: ['AB280'] }
  ])
  assert.deepEqual(b, [['AB260', 'AB262'], ['AB262', 'AB263'], ['AB262', 'AB264'], ['AB262', 'AB270'], ['AB263', 'AB265']])
})

test('Synthesewege: Gruppe je Projekt, längster Weg auf der Linie, Nebenweg daneben', () => {
  const b: [string, string][] = [['AB260', 'AB262'], ['AB262', 'AB263'], ['AB262', 'AB264'], ['AB262', 'AB270'], ['AB263', 'AB265']]
  const w = bildeWege(E, b)
  assert.equal(w.length, 1)
  assert.deepEqual(w[0], { schluessel: 'AB260', projekt: 'P', nrn: ['AB260', 'AB262', 'AB264', 'AB263', 'AB265'], haupt: ['AB260', 'AB262', 'AB263', 'AB265'], ende: 'AB265' })
  // gleich lange Wege: der mit dem späteren Ende
  const zwei = bildeWege(E, [['AB280', 'AB281'], ['AB260', 'AB262']])
  assert.deepEqual(zwei.map((x) => x.haupt), [['AB260', 'AB262'], ['AB280', 'AB281']])
  // Kreis (wieder entschützt) hängt nicht
  assert.deepEqual(bildeWege(E, [['AB280', 'AB281'], ['AB281', 'AB280']])[0].nrn, ['AB280', 'AB281'])
  assert.deepEqual(bildeWege(E, []), [])
})
