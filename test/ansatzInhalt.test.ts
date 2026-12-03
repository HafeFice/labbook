// Beschreibung und Bilder je Ansatz (seit 10.11.2026); Daten bleiben beim Eintrag
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ansatzBeschreibung,
  ansatzDesBilds,
  ansatzEntfernenAenderungen,
  bilderDesAnsatzes,
  bildGenannt,
  bildZuAnsatz,
  mischeBildfolge
} from '../src/shared/ansatzInhalt.ts'
import { wendeAufWerteAn } from '../src/shared/aenderungen.ts'

const drei = () => ({
  nr: 'ST250',
  ansaetze: [
    { id: 'A', stoffe: [], produkte: [{ id: 'ST250-A' }] },
    { id: 'B', beschreibung: 'Zweiter Versuch.\r\nBei 0 °C.', stoffe: [], produkte: [{ id: 'ST250-B' }] },
    { id: 'C', stoffe: [], produkte: [{ id: 'ST250-C' }] }
  ],
  bilder: [
    { datei: 'Dateien/a.png', unterschrift: 'DC nach 1 h' },
    { datei: 'Dateien/b.png', ansatz: 'B' },
    { datei: 'Dateien/b2.png', ansatz: 'b', drehung: 90 },
    { datei: 'Dateien/alt.png', ansatz: 'X' }
  ],
  bildfolge: ['Dateien/b2.png', 'Dateien/a.png', 'Dateien/b.png']
})

const pfade = ['Dateien/a.png', 'Dateien/b.png', 'Dateien/b2.png', 'Dateien/alt.png', 'Dateien/frei.png'].map((pfad) => ({ pfad }))

test('Zu welchem Ansatz ein Bild gehört', () => {
  const f = drei()
  assert.equal(ansatzDesBilds(f, 'Dateien/a.png'), 0)
  assert.equal(ansatzDesBilds(f, 'Dateien/b.png'), 1)
  assert.equal(ansatzDesBilds(f, 'Dateien/b2.png'), 1) // Groß- und Kleinschreibung des Buchstabens ist gleich
  assert.equal(ansatzDesBilds(f, 'Dateien/alt.png'), 0) // den Ansatz X gibt es nicht mehr: erster Ansatz
  assert.equal(ansatzDesBilds(f, 'Dateien/frei.png'), 0) // ohne Angabe: erster Ansatz
  assert.deepEqual(bilderDesAnsatzes(pfade, f, 0).map((b) => b.pfad), ['Dateien/a.png', 'Dateien/alt.png', 'Dateien/frei.png'])
  assert.deepEqual(bilderDesAnsatzes(pfade, f, 1).map((b) => b.pfad), ['Dateien/b.png', 'Dateien/b2.png'])
  assert.deepEqual(bilderDesAnsatzes(pfade, f, 2), [])
  // bei einem einzigen Ansatz sind alle Bilder seine, auch mit einer alten Angabe
  const einer = { ...f, ansaetze: [f.ansaetze[0]] }
  assert.equal(ansatzDesBilds(einer, 'Dateien/b.png'), 0)
  assert.equal(bilderDesAnsatzes(pfade, einer, 0).length, 5)
})

test('Bild einem Ansatz zuordnen', () => {
  const f = drei()
  // neu zuordnen: die übrigen Angaben des Bilds bleiben
  const nachC = wendeAufWerteAn(f, bildZuAnsatz(f, 'Dateien/a.png', 2)) as ReturnType<typeof drei>
  assert.deepEqual(nachC.bilder[0], { datei: 'Dateien/a.png', unterschrift: 'DC nach 1 h', ansatz: 'C' })
  assert.equal(ansatzDesBilds(nachC, 'Dateien/a.png'), 2)
  // ein Bild ohne Angaben bekommt einen Eintrag
  const frei = wendeAufWerteAn(f, bildZuAnsatz(f, 'Dateien/frei.png', 1)) as ReturnType<typeof drei>
  assert.deepEqual(frei.bilder.at(-1), { datei: 'Dateien/frei.png', ansatz: 'B' })
  // zurück zum ersten Ansatz: die Angabe fällt weg, ein Eintrag nur mit dem Dateinamen auch
  const zurueck = wendeAufWerteAn(f, bildZuAnsatz(f, 'Dateien/b.png', 0)) as ReturnType<typeof drei>
  assert.deepEqual(zurueck.bilder.map((b) => b.datei), ['Dateien/a.png', 'Dateien/b2.png', 'Dateien/alt.png'])
  const gedreht = wendeAufWerteAn(f, bildZuAnsatz(f, 'Dateien/b2.png', 0)) as ReturnType<typeof drei>
  assert.deepEqual(gedreht.bilder[2], { datei: 'Dateien/b2.png', drehung: 90 })
  // nichts zu tun
  assert.deepEqual(bildZuAnsatz(f, 'Dateien/b.png', 1), [])
  assert.deepEqual(bildZuAnsatz(f, 'Dateien/a.png', 0), [])
  assert.deepEqual(bildZuAnsatz(f, 'Dateien/frei.png', 0), [])
  // das letzte Bild mit Angaben: die Liste fällt weg
  const eins = { ...f, bilder: [{ datei: 'Dateien/b.png', ansatz: 'B' }] }
  assert.deepEqual(bildZuAnsatz(eins, 'Dateien/b.png', 0), [{ art: 'entferne', pfad: ['bilder'] }])
})

test('Beschreibung eines Ansatzes', () => {
  const f = drei()
  const notiz = '# ST250\n\nErster Versuch bei RT.\n\n## Analytik\n\nLCMS sauber.\n'
  assert.equal(ansatzBeschreibung(f, 0, notiz), 'Erster Versuch bei RT.')
  assert.equal(ansatzBeschreibung(f, 1, notiz), 'Zweiter Versuch.\nBei 0 °C.')
  assert.equal(ansatzBeschreibung(f, 2, notiz), '')
  assert.equal(ansatzBeschreibung(f, 7, notiz), '')
})

test('Bild in einem Text oder unter Daten genannt', () => {
  assert.equal(bildGenannt('a.png', ['Siehe ![[a.png]]'], undefined), true)
  assert.equal(bildGenannt('a.png', ['nichts'], [{ pfad: 'Dateien/a.png' }]), true)
  assert.equal(bildGenannt('a.png', ['nichts', ''], [{ pfad: 'NMR/x.zip' }]), false)
})

test('Ansatz entfernen: ein späterer von dreien', () => {
  const f = drei()
  const nach = wendeAufWerteAn(f, ansatzEntfernenAenderungen(f, 1, ['Dateien/b.png'])) as ReturnType<typeof drei>
  assert.deepEqual(nach.ansaetze.map((a) => a.id), ['A', 'C'])
  // drei Ansätze: die anderen heißen weiter wie bisher
  assert.deepEqual(nach.ansaetze.map((a) => a.produkte[0].id), ['ST250-A', 'ST250-C'])
  // das Bild im Papierkorb verliert seine Angaben; das bleibende Bild des Ansatzes nur die Zuordnung
  assert.deepEqual(nach.bilder, [
    { datei: 'Dateien/a.png', unterschrift: 'DC nach 1 h' },
    { datei: 'Dateien/b2.png', drehung: 90 },
    { datei: 'Dateien/alt.png', ansatz: 'X' }
  ])
  assert.deepEqual(nach.bildfolge, ['Dateien/b2.png', 'Dateien/a.png'])
  assert.equal(ansatzDesBilds(nach, 'Dateien/b2.png'), 0)
})

test('Ansatz entfernen: der erste von zweien, der zweite rückt nach', () => {
  const f = { ...drei(), ansaetze: drei().ansaetze.slice(0, 2), daten: [{ pfad: 'NMR/b.zip', zu: 'ST250-B' }] }
  const a = ansatzEntfernenAenderungen(f, 0, ['Dateien/a.png', 'Dateien/alt.png'])
  // das Entfernen steht zuletzt, alles davor zählt mit den alten Indizes
  assert.deepEqual(a.at(-1), { art: 'entferne', pfad: ['ansaetze', 0] })
  const nach = wendeAufWerteAn(f, a) as typeof f
  assert.equal(nach.ansaetze.length, 1)
  assert.equal(nach.ansaetze[0].id, 'B')
  // seine Beschreibung steht ab jetzt im Text der Notiz (macht der Aufrufer), das Feld fällt weg
  assert.equal('beschreibung' in nach.ansaetze[0], false)
  // nur noch ein Ansatz: Produkt und Daten heißen wieder wie der Eintrag
  assert.equal(nach.ansaetze[0].produkte[0].id, 'ST250')
  assert.deepEqual(nach.daten, [{ pfad: 'NMR/b.zip', zu: 'ST250' }])
  // die Bilder des zweiten Ansatzes bleiben mit ihrer Zuordnung; bei einem Ansatz sind ohnehin alle seine
  assert.deepEqual(nach.bilder, [
    { datei: 'Dateien/b.png', ansatz: 'B' },
    { datei: 'Dateien/b2.png', ansatz: 'b', drehung: 90 }
  ])
  assert.deepEqual(nach.bildfolge, ['Dateien/b2.png', 'Dateien/b.png'])
})

test('Ansatz entfernen: der zweite von zweien, eigene Nummer des ersten fällt weg', () => {
  const f = {
    nr: 'ST251',
    ansaetze: [
      { id: 'A', nummer: 'ST251_1', stoffe: [], produkte: [{ id: 'ST251_1' }, { id: 'ST251_1-2' }] },
      { id: 'B', nummer: 'ST251_2', stoffe: [], produkte: [{ id: 'ST251_2' }] }
    ],
    bilder: [{ datei: 'Dateien/b.png', ansatz: 'B' }]
  }
  const nach = wendeAufWerteAn(f, ansatzEntfernenAenderungen(f, 1, ['Dateien/b.png'])) as Record<string, unknown>
  assert.deepEqual(nach.ansaetze, [{ id: 'A', stoffe: [], produkte: [{ id: 'ST251' }, { id: 'ST251-2' }] }])
  assert.equal('bilder' in nach, false)
})

test('Ansatz entfernen: nichts zu tun beim einzigen oder bei einem Ansatz, den es nicht gibt', () => {
  assert.deepEqual(ansatzEntfernenAenderungen({ nr: 'ST252', ansaetze: [{ id: 'A' }] }, 0, []), [])
  assert.deepEqual(ansatzEntfernenAenderungen(drei(), 5, []), [])
})

test('Reihenfolge der sichtbaren Bilder in die Reihenfolge aller mischen', () => {
  const voll = ['a', 'b1', 'c', 'b2', 'b3']
  assert.deepEqual(mischeBildfolge(voll, ['b3', 'b1', 'b2']), ['a', 'b3', 'c', 'b1', 'b2'])
  assert.deepEqual(mischeBildfolge(voll, []), voll)
})

test('Geht der erste Ansatz, rücken die weiteren Beschreibungen des zweiten in den Kopf (Rückmeldung vom 18.11.2026)', () => {
  const f = {
    nr: 'AB203',
    beschreibung_2: 'zu A',
    beschreibung_3: 'nur A hat eine dritte',
    ansaetze: [{ id: 'A' }, { id: 'B', beschreibung_2: 'zu B' }, { id: 'C', beschreibung_2: 'zu C' }]
  }
  const nach = wendeAufWerteAn(f, ansatzEntfernenAenderungen(f, 0, [])) as Record<string, unknown>
  assert.equal(nach.beschreibung_2, 'zu B')
  assert.equal(nach.beschreibung_3, undefined)
  const ans = nach.ansaetze as Record<string, unknown>[]
  assert.equal(ans.length, 2)
  assert.equal(ans[0].beschreibung_2, undefined)
  assert.equal(ans[1].beschreibung_2, 'zu C')
  // ein anderer Ansatz geht: seine weitere Beschreibung geht mit ihm, der Kopf bleibt
  const ohneB = wendeAufWerteAn(f, ansatzEntfernenAenderungen(f, 1, [])) as Record<string, unknown>
  assert.equal(ohneB.beschreibung_2, 'zu A')
  assert.equal((ohneB.ansaetze as Record<string, unknown>[])[1].beschreibung_2, 'zu C')
})
