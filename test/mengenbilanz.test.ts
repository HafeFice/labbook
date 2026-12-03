import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mengenbilanz } from '../src/shared/mengenbilanz.ts'

// erfundene Einträge AB010 bis AB014; Verbindung C8H9NO2 (151,16 g/mol)
const SMILES = 'CC(=O)Nc1ccc(O)cc1'
const schluessel = (s: string) => (s === SMILES ? 'AAAAAAAAAAAAAA' : undefined)
const knoten = { schluessel: 'AAAAAAAAAAAAAA', formel: 'C8 H9 N O2', erzeugtIn: ['AB010'], verwendetIn: ['AB011', 'AB012', 'AB013', 'AB014'] }
const eintraege = new Map<string, Record<string, unknown>>([
  [
    'AB010',
    {
      ansaetze: [
        { id: 'A', produkte: [{ id: 'AB010-A', name: 'Produkt', smiles: SMILES, mw: 151.16, ausbeute_mg: 302.3 }] },
        { id: 'B', produkte: [{ id: 'AB010-B', mw: 151.16 }] } // ohne Ausbeute, über die Molmasse
      ]
    }
  ],
  ['AB011', { ansaetze: [{ id: 'A', stoffe: [{ name: 'Phenol', smiles: SMILES, mw: 151.16, menge_mg: 75.58, bezug: true }, { name: 'Ac2O', mw: 102.09, aequiv: 1.5 }] }] }],
  ['AB012', { ansaetze: [{ id: 'A', stoffe: [{ name: 'Amin', mw: 200, menge_mg: 200, bezug: true }, { name: 'Phenol', quelle: 'AB010-A', mw: 151.16, aequiv: 0.5 }] }] }],
  ['AB013', { ansaetze: [{ id: 'A', stoffe: [{ name: 'X', mw: 151.2, menge_mg: 30.24, bezug: true }, { name: 'DCM', rolle: 'loesungsmittel', mw: 151.1 }] }] }],
  ['AB014', { ansaetze: [{ id: 'A', stoffe: [{ name: 'Y', mw: 300, menge_mg: 10, bezug: true }] }] }]
])

test('Mengen einer Verbindung: hergestellt, eingesetzt (eingetragen und gerechnet), übrig', () => {
  const b = mengenbilanz(knoten, eintraege, schluessel, () => false)
  assert.equal(b.hergestellt.length, 2)
  assert.deepEqual(
    b.hergestellt.map((x) => [x.nr, x.ansatz, x.zuordnung, x.mg, x.quelle]),
    [
      ['AB010', 'A', 'struktur', 302.3, 'eingetragen'],
      ['AB010', 'B', 'molmasse', null, null]
    ]
  )
  assert.ok(Math.abs(b.hergestellt[0].mmol! - 302.3 / 151.16) < 1e-9)
  assert.deepEqual(b.ohneMenge, ['AB010 B'])
  // AB011 eingetragen über die Struktur, AB012 über den Verweis und aus 0,5 Äq. gerechnet, AB013 über die Molmasse
  // (das Lösungsmittel mit ähnlicher Zahl zählt nicht), AB014 passt nicht
  assert.deepEqual(
    b.eingesetzt.map((x) => [x.nr, x.zuordnung, x.quelle]),
    [
      ['AB011', 'struktur', 'eingetragen'],
      ['AB012', 'verweis', 'berechnet'],
      ['AB013', 'molmasse', 'eingetragen']
    ]
  )
  assert.ok(Math.abs(b.eingesetzt[1].mmol! - 0.5) < 1e-9)
  assert.ok(Math.abs(b.eingesetzt[1].mg! - 75.58) < 1e-9)
  assert.deepEqual(b.ohneZeile, ['AB014'])
  const uebrig = 302.3 / 151.16 - 75.58 / 151.16 - 0.5 - 30.24 / 151.2
  assert.ok(Math.abs(b.uebrig_mmol! - uebrig) < 1e-9)
  assert.ok(b.uebrig_mg! > 120 && b.uebrig_mg! < 122)
})

test('Produkt ohne Struktur und mit anderer Molmasse zählt nur als einziges Produkt laut Schema', () => {
  const k = { schluessel: 'AAAAAAAAAAAAAA', formel: 'C8 H9 N O2', erzeugtIn: ['AB020'], verwendetIn: [] }
  const e = new Map([['AB020', { ansaetze: [{ id: 'A', produkte: [{ id: 'AB020', mw: 265.18, ausbeute_mg: 53 }] }] }]])
  assert.equal(mengenbilanz(k, e, schluessel, () => false).hergestellt.length, 0)
  assert.deepEqual(mengenbilanz(k, e, schluessel, () => false).ohneZeile, ['AB020'])
  const b = mengenbilanz(k, e, schluessel, () => true)
  assert.equal(b.hergestellt[0].zuordnung, 'einziges')
  assert.ok(Math.abs(b.uebrig_mmol! - 53 / 265.18) < 1e-9)
})

test('Ausgangsstoff: nur eingesetzt, nichts übrig gerechnet; zwei gleich schwere Zeilen bleiben offen', () => {
  const k = { schluessel: 'AAAAAAAAAAAAAA', formel: 'C8H9NO2', erzeugtIn: [], verwendetIn: ['AB030'] }
  const e = new Map([['AB030', { ansaetze: [{ id: 'A', stoffe: [{ name: 'P', mw: 151.16, menge_mg: 10, bezug: true }, { name: 'Q', mw: 151.17, aequiv: 1 }] }] }]])
  const b = mengenbilanz(k, e, schluessel, () => false)
  assert.equal(b.eingesetzt.length, 0)
  assert.deepEqual(b.ohneZeile, ['AB030'])
  assert.equal(b.uebrig_mmol, null)
})

test('Mengen einer Verbindung: Ausbeute der hergestellten Zeilen wie in der Tabelle', () => {
  const e = new Map<string, Record<string, unknown>>([
    ['AB040', { ansaetze: [{ id: 'A', stoffe: [{ name: 'Edukt', mw: 100, menge_mg: 100, bezug: true }], produkte: [{ id: 'AB040', smiles: SMILES, mw: 151.16, ausbeute_mg: 75.58 }] }] }],
    ['AB041', { ansaetze: [{ id: 'A', stoffe: [{ name: 'Edukt', mw: 100, menge_mg: 100, bezug: true }], produkte: [{ id: 'AB041', smiles: SMILES, mw: 151.16, ausbeute_prozent: 64 }] }] }]
  ])
  const b = mengenbilanz({ ...knoten, erzeugtIn: ['AB040', 'AB041'], verwendetIn: [] }, e, schluessel, () => false)
  assert.ok(Math.abs(b.hergestellt[0].prozent! - 50) < 1e-6)
  assert.equal(b.hergestellt[1].prozent, 64)
})

test('Verweis auf eine ID, die auch ein anderes Produkt trägt: zählt nur mit passender Molmasse (Prüfung vom 07.11.2026)', () => {
  // AB030 hat Hauptprodukt (unsere Verbindung) und Nebenprodukt mit derselben ID
  const k = { schluessel: 'AAAAAAAAAAAAAA', formel: 'C8 H9 N O2', erzeugtIn: ['AB030'], verwendetIn: ['AB031', 'AB032'] }
  const e = new Map<string, Record<string, unknown>>([
    ['AB030', { ansaetze: [{ id: 'A', produkte: [{ id: 'AB030', name: 'Haupt', smiles: SMILES, mw: 151.16, ausbeute_mg: 100 }, { id: 'AB030', name: 'Neben', mw: 250, ausbeute_mg: 20 }] }] }],
    // AB031 setzt das Nebenprodukt ein (Molmasse 250), AB032 das Hauptprodukt
    ['AB031', { ansaetze: [{ id: 'A', stoffe: [{ name: 'Neben', quelle: 'AB030', mw: 250, menge_mg: 10, bezug: true }] }] }],
    ['AB032', { ansaetze: [{ id: 'A', stoffe: [{ name: 'Haupt', quelle: 'AB030', mw: 151.16, menge_mg: 15.116, bezug: true }] }] }]
  ])
  const b = mengenbilanz(k, e, schluessel, () => false)
  assert.deepEqual(b.eingesetzt.map((x) => [x.nr, x.zuordnung]), [['AB032', 'verweis']])
  assert.deepEqual(b.ohneZeile, ['AB031'])
})

test('Verweis auf eine ID mit zwei gleich schweren Produkten (Isomere): zählt bei keinem, statt bei beiden (08.11.2026)', () => {
  const k = { schluessel: 'AAAAAAAAAAAAAA', formel: 'C8 H9 N O2', erzeugtIn: ['AB050'], verwendetIn: ['AB051', 'AB052'] }
  const e = new Map<string, Record<string, unknown>>([
    ['AB050', { ansaetze: [{ id: 'A', produkte: [{ id: 'AB050', name: 'para', smiles: SMILES, mw: 151.16, ausbeute_mg: 100 }, { id: 'AB050', name: 'ortho', mw: 151.16, ausbeute_mg: 30 }] }] }],
    // ohne Struktur in der Zeile ist nicht zu entscheiden, welches Isomer eingesetzt wurde
    ['AB051', { ansaetze: [{ id: 'A', stoffe: [{ name: 'Isomer', quelle: 'AB050', mw: 151.16, menge_mg: 10, bezug: true }] }] }],
    // mit Struktur schon
    ['AB052', { ansaetze: [{ id: 'A', stoffe: [{ name: 'para', quelle: 'AB050', smiles: SMILES, mw: 151.16, menge_mg: 15.116, bezug: true }] }] }]
  ])
  const b = mengenbilanz(k, e, schluessel, () => false)
  assert.deepEqual(b.eingesetzt.map((x) => [x.nr, x.zuordnung]), [['AB052', 'struktur']])
  assert.deepEqual(b.ohneZeile, ['AB051'])
})
