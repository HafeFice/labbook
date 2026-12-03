// Nummer eines Ansatzes (seit 10.11.2026): Vorgabe Nummer-Buchstabe, eigene Nummer wie ST240_1, Produkt-IDs gehen mit
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ansatzNummer,
  ansatzNummerAendern,
  freierAnsatzBuchstabe,
  gueltigeAnsatzNummer,
  idsFuerEinenAnsatz,
  idsFuerZweitenAnsatz,
  istLeererAnsatz,
  kopiereAnsatz,
  naechsteAnsatzNummer,
  naechsteProduktId
} from '../src/shared/kopie.ts'
import { wendeAufWerteAn } from '../src/shared/aenderungen.ts'

const zwei = () => ({
  nr: 'ST240',
  ansaetze: [
    { id: 'A', stoffe: [{ name: 'X', quelle: 'ST240-B' }], produkte: [{ id: 'ST240-A' }, { id: 'ST240-A2' }, { id: 'Probe 1' }] },
    { id: 'B', stoffe: [{ name: 'Y', quelle: 'ST240-A' }], produkte: [{ id: 'ST240-B' }] }
  ],
  daten: [
    { pfad: 'NMR/a.zip', zu: 'ST240-A' },
    { pfad: 'NMR/b.zip', zu: ['ST240-A2', 'ST240-B'] },
    { pfad: 'NMR/c.zip' }
  ]
})

test('Nummer eines Ansatzes: wie der Eintrag, Nummer-Buchstabe oder die eigene', () => {
  assert.equal(ansatzNummer({ nr: 'ST240', ansaetze: [{ id: 'A' }] }, 0), 'ST240')
  // eine eigene Nummer zeigt sich erst bei mehreren Ansätzen
  assert.equal(ansatzNummer({ nr: 'ST240', ansaetze: [{ id: 'A', nummer: 'ST240_1' }] }, 0), 'ST240')
  const f = { nr: 'ST240', ansaetze: [{ id: 'A', nummer: 'ST240_1' }, { id: 'B' }, { id: 'D', nummer: '  ' }] }
  assert.deepEqual([0, 1, 2].map((i) => ansatzNummer(f, i)), ['ST240_1', 'ST240-B', 'ST240-D'])
  // ein weiteres Produkt trägt die Nummer des Ansatzes
  assert.equal(naechsteProduktId(f, 0), 'ST240_1')
  assert.equal(naechsteProduktId(f, 1), 'ST240-B')
})

test('Eigene Nummer: beginnt mit der Nummer des Eintrags, keine Ziffer direkt dahinter, keine Leerzeichen', () => {
  for (const gut of ['ST240_1', 'ST240-A', 'ST240a', 'st240_2', 'ST240.1', 'ST240']) assert.equal(gueltigeAnsatzNummer(gut, 'ST240'), true, gut)
  for (const schlecht of ['ST2401', 'ST241_1', 'ST240 1', 'ST240_1.', 'X', '', 'ST240/1', 'ST240_' + '1'.repeat(40)]) assert.equal(gueltigeAnsatzNummer(schlecht, 'ST240'), false, schlecht)
  assert.equal(gueltigeAnsatzNummer('ST240_1', ''), false)
})

test('Nummer ändern: Produkt-IDs, Daten und Verweise im Eintrag gehen mit, eigene Namen bleiben', () => {
  const f = zwei()
  const r = ansatzNummerAendern(f, 0, ' ST240_1 ')
  assert.ok('aenderungen' in r)
  const hin = r.aenderungen
  assert.deepEqual(r, {
    nummer: 'ST240_1',
    aenderungen: [
      { art: 'setze', pfad: ['ansaetze', 0, 'nummer'], wert: 'ST240_1' },
      { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'id'], wert: 'ST240_1' },
      { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 1, 'id'], wert: 'ST240_1-2' },
      { art: 'setze', pfad: ['daten', 0, 'zu'], wert: 'ST240_1' },
      { art: 'setze', pfad: ['daten', 1, 'zu'], wert: ['ST240_1-2', 'ST240-B'] },
      { art: 'setze', pfad: ['ansaetze', 1, 'stoffe', 0, 'quelle'], wert: 'ST240_1' }
    ]
  })
  // und zurück (leeres Feld: wieder die Vorgabe): der Eintrag steht wie vorher
  const danach = wendeAufWerteAn(f, hin)
  assert.equal(ansatzNummer(danach, 0), 'ST240_1')
  const zurueck = ansatzNummerAendern(danach, 0, '')
  assert.ok('aenderungen' in zurueck)
  assert.equal(zurueck.nummer, 'ST240-A')
  assert.deepEqual(wendeAufWerteAn(danach, zurueck.aenderungen), zwei())
  // von einer eigenen Nummer zur nächsten
  const weiter = ansatzNummerAendern(danach, 0, 'ST240a')
  assert.ok('aenderungen' in weiter)
  const dritte = wendeAufWerteAn(danach, weiter.aenderungen) as ReturnType<typeof zwei>
  assert.deepEqual(dritte.ansaetze[0].produkte.map((p) => p.id), ['ST240a', 'ST240a-2', 'Probe 1'])
  assert.equal(dritte.daten[0].zu, 'ST240a')
})

test('Nummer ändern: nichts zu tun, Fehler, Varianten eines Screenings bleiben', () => {
  const f = zwei()
  assert.deepEqual(ansatzNummerAendern(f, 0, ''), { aenderungen: [], nummer: 'ST240-A' })
  assert.deepEqual(ansatzNummerAendern(f, 0, 'st240-a'), { aenderungen: [], nummer: 'ST240-A' })
  assert.ok('fehler' in ansatzNummerAendern({ nr: 'ST240', ansaetze: [{ id: 'A' }] }, 0, 'ST240_1'))
  assert.ok('fehler' in ansatzNummerAendern(f, 0, 'ST241_1'))
  assert.ok('fehler' in ansatzNummerAendern(f, 0, 'ST240 1'))
  // so heißt schon der andere Ansatz (seine Vorgabe)
  assert.ok('fehler' in ansatzNummerAendern(f, 0, 'ST240-B'))
  // Variante M eines Screenings im Ansatz A: ihre ID ST240-M trägt den Buchstaben der Variante, nicht den des Ansatzes
  const screening = {
    nr: 'ST240',
    ansaetze: [
      { id: 'A', produkte: [{ id: 'ST240-A', variante: 'A' }, { id: 'ST240-M', variante: 'M' }] },
      { id: 'B', produkte: [{ id: 'ST240-B' }] }
    ]
  }
  assert.deepEqual(ansatzNummerAendern(screening, 0, 'ST240_1'), { nummer: 'ST240_1', aenderungen: [{ art: 'setze', pfad: ['ansaetze', 0, 'nummer'], wert: 'ST240_1' }] })
  // eine ID, die auch ein Produkt des anderen Ansatzes trägt: Daten hängen danach an beiden
  const doppelt = {
    nr: 'ST240',
    ansaetze: [
      { id: 'A', produkte: [{ id: 'ST240-A' }] },
      { id: 'B', produkte: [{ id: 'ST240-A' }] }
    ],
    daten: [{ pfad: 'NMR/a.zip', zu: 'ST240-A' }]
  }
  const d = ansatzNummerAendern(doppelt, 0, 'ST240_1')
  assert.ok('aenderungen' in d)
  assert.deepEqual(d.aenderungen.at(-1), { art: 'setze', pfad: ['daten', 0, 'zu'], wert: ['ST240-A', 'ST240_1'] })
})

test('Von zwei Ansätzen bleibt einer: er heißt wieder wie der Eintrag', () => {
  const f = zwei()
  // B geht: ST240-A wird ST240, ST240-A2 wird ST240-2, Daten gehen mit; der Verweis des gehenden Ansatzes bleibt
  assert.deepEqual(idsFuerEinenAnsatz(f, 0), {
    alt: 'ST240-A',
    neu: 'ST240',
    aenderungen: [
      { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'id'], wert: 'ST240' },
      { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 1, 'id'], wert: 'ST240-2' },
      { art: 'setze', pfad: ['daten', 0, 'zu'], wert: 'ST240' },
      { art: 'setze', pfad: ['daten', 1, 'zu'], wert: ['ST240-2', 'ST240-B'] }
    ]
  })
  // A geht: B heißt wieder ST240, der Verweis in A zählt nicht mehr
  assert.deepEqual(idsFuerEinenAnsatz(f, 1), {
    alt: 'ST240-B',
    neu: 'ST240',
    aenderungen: [
      { art: 'setze', pfad: ['ansaetze', 1, 'produkte', 0, 'id'], wert: 'ST240' },
      { art: 'setze', pfad: ['daten', 1, 'zu'], wert: ['ST240-A2', 'ST240'] }
    ]
  })
  // eigene Nummern: die des bleibenden Ansatzes fällt weg
  const eigen = {
    nr: 'ST240',
    ansaetze: [
      { id: 'A', nummer: 'ST240_1', produkte: [{ id: 'ST240_1' }, { id: 'ST240_1-2' }, { id: 'ST240_12' }] },
      { id: 'B', nummer: 'ST240_2', produkte: [{ id: 'ST240_2' }] }
    ]
  }
  assert.deepEqual(idsFuerEinenAnsatz(eigen, 0)?.aenderungen, [
    { art: 'entferne', pfad: ['ansaetze', 0, 'nummer'] },
    { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'id'], wert: 'ST240' },
    { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 1, 'id'], wert: 'ST240-2' }
  ])
  // drei Ansätze, einer oder schon ST240: nichts zu tun
  assert.equal(idsFuerEinenAnsatz({ nr: 'ST240', ansaetze: [{ id: 'A' }, { id: 'B' }, { id: 'C' }] }, 0), null)
  assert.equal(idsFuerEinenAnsatz({ nr: 'ST240', ansaetze: [{ id: 'A' }] }, 0), null)
  assert.equal(idsFuerEinenAnsatz({ nr: 'ST240', ansaetze: [{ id: 'A', produkte: [{ id: 'ST240' }] }, { id: 'B' }] }, 0), null)
})

test('Hin und zurück: zweiter Ansatz dazu und wieder weg lässt die IDs, wie sie waren', () => {
  const einer = {
    nr: 'ST241',
    ansaetze: [{ id: 'A', stoffe: [{ name: 'Z', quelle: 'ST241' }], produkte: [{ id: 'ST241' }, { id: 'ST241-2' }] }],
    daten: [{ pfad: 'NMR/a.zip', zu: 'ST241' }, { pfad: 'NMR/b.zip', zu: ['ST241', 'ST241-2'] }]
  }
  const hin = idsFuerZweitenAnsatz(einer)!
  assert.deepEqual(hin.aenderungen, [
    { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'id'], wert: 'ST241-A' },
    { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 1, 'id'], wert: 'ST241-A2' },
    { art: 'setze', pfad: ['daten', 0, 'zu'], wert: 'ST241-A' },
    { art: 'setze', pfad: ['daten', 1, 'zu'], wert: ['ST241-A', 'ST241-A2'] },
    { art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 0, 'quelle'], wert: 'ST241-A' }
  ])
  const mitB = wendeAufWerteAn(einer, [...hin.aenderungen, { art: 'haengeAn', pfad: ['ansaetze'], wert: { id: 'B', stoffe: [], produkte: [{ id: 'ST241-B' }] } }])
  const weg = idsFuerEinenAnsatz(mitB, 0)!
  assert.deepEqual(wendeAufWerteAn(mitB, [...weg.aenderungen, { art: 'entferne', pfad: ['ansaetze', 1] }]), einer)
})

test('Nächste Nummer: setzt das eigene Muster fort, sonst die Vorgabe', () => {
  const mit = (...nummern: (string | undefined)[]) => ({ nr: 'ST240', ansaetze: nummern.map((nummer, i) => ({ id: 'ABCDEFG'[i], ...(nummer ? { nummer } : {}) })) })
  assert.equal(naechsteAnsatzNummer(mit('ST240_1', 'ST240_2')), 'ST240_3')
  assert.equal(naechsteAnsatzNummer(mit('ST240_2', 'ST240_5')), 'ST240_6')
  assert.equal(naechsteAnsatzNummer(mit('ST240_01', 'ST240_02')), 'ST240_03')
  assert.equal(naechsteAnsatzNummer(mit('ST240a', 'ST240b')), 'ST240c')
  assert.equal(naechsteAnsatzNummer(mit('ST240_A', 'ST240_B', 'ST240_C')), 'ST240_D')
  // nicht alle mit eigener Nummer, verschiedene Muster oder nur ein Ansatz: Vorgabe
  assert.equal(naechsteAnsatzNummer(mit('ST240_1', undefined)), undefined)
  assert.equal(naechsteAnsatzNummer(mit('ST240_1', 'ST240-X')), undefined)
  assert.equal(naechsteAnsatzNummer(mit('ST240_1', 'ST240.2')), undefined)
  assert.equal(naechsteAnsatzNummer(mit('ST240_1')), undefined)
  // die Nummer des Eintrags selbst ist kein Muster mit Zahl am Ende
  assert.equal(naechsteAnsatzNummer(mit('ST240', 'ST240_2')), undefined)
})

test('Ansatz kopieren mit eigener Nummer: die Kopie trägt ihre Nummer, Produkt-IDs folgen', () => {
  const a = { id: 'A', nummer: 'ST240_1', stoffe: [], produkte: [{ id: 'ST240_1' }, { id: 'ST240_1-2' }, { id: 'Probe 1' }, { id: 'ST240-A2' }] }
  assert.deepEqual(kopiereAnsatz(a, 'ST240', 'C', { alt: 'ST240_1', neu: 'ST240_3' }), {
    id: 'C',
    nummer: 'ST240_3',
    stoffe: [],
    produkte: [{ id: 'ST240_3' }, { id: 'ST240_3-2' }, { id: 'Probe 1' }, { id: 'ST240_3-2' }]
  })
  // Kopie nach der Vorgabe: kein Feld nummer
  assert.deepEqual(kopiereAnsatz(a, 'ST240', 'C', { alt: 'ST240_1' }), { id: 'C', stoffe: [], produkte: [{ id: 'ST240-C' }, { id: 'ST240-C2' }, { id: 'Probe 1' }, { id: 'ST240-C2' }] })
  // der einzige Ansatz als Vorlage heißt wie der Eintrag: ST240 → ST240-B, ST240-2 → ST240-B2
  assert.deepEqual(kopiereAnsatz({ id: 'A', stoffe: [], produkte: [{ id: 'ST240' }, { id: 'ST240-2' }] }, 'ST240', 'B', { alt: 'ST240' }), {
    id: 'B',
    stoffe: [],
    produkte: [{ id: 'ST240-B' }, { id: 'ST240-B2' }]
  })
  // ohne Produkte: eines mit der Nummer des neuen Ansatzes
  assert.deepEqual(kopiereAnsatz({ id: 'A', stoffe: [] }, 'ST240', 'B', { neu: 'ST240_2' }), { id: 'B', nummer: 'ST240_2', stoffe: [], produkte: [{ id: 'ST240_2' }] })
})

test('Freier Buchstabe und leerer Ansatz kennen die eigene Nummer', () => {
  // B hat von Hand die Nummer ST240-C: C ist damit vergeben
  assert.equal(freierAnsatzBuchstabe({ nr: 'ST240', ansaetze: [{ id: 'A' }, { id: 'B', nummer: 'ST240-C' }] }), 'D')
  assert.equal(freierAnsatzBuchstabe({ nr: 'ST240', ansaetze: [{ id: 'A' }, { id: 'B', nummer: 'ST240_2' }] }), 'C')
  // die eigene Nummer als Produkt-ID füllt den Ansatz nicht, eine eigene Beschreibung schon
  assert.equal(istLeererAnsatz({ id: 'B', nummer: 'ST240_2', stoffe: [], produkte: [{ id: 'ST240_2' }] }, 'ST240'), true)
  assert.equal(istLeererAnsatz({ id: 'B', stoffe: [], produkte: [{ id: 'ST240_2' }] }, 'ST240'), false)
  assert.equal(istLeererAnsatz({ id: 'B', stoffe: [], produkte: [{ id: 'ST240-B' }], beschreibung: 'bei 40 °C' }, 'ST240'), false)
})
