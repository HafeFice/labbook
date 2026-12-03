import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stufeEinfuegen, stufeEntfernen } from '../src/shared/stufeEntfernen.ts'
import { wendeAufWerteAn } from '../src/shared/aenderungen.ts'
import { aendereKopf, kopfWerte } from '../src/main/kopfAendern.ts'
import type { Aenderung } from '../src/shared/typen'

type Roh = Record<string, unknown>

// wie beim Speichern: der Reihe nach angewandt
const anwenden = (kopf: Roh, ae: Aenderung[]): Roh => wendeAufWerteAn(kopf, ae)

const kopf = (): Roh => ({
  ansaetze: [
    {
      id: 'A',
      stoffe: [
        { name: 'Edukt 1', bezug: true },
        { name: 'Edukt 2', bezug: true, stufe: 2 },
        { name: 'Base 1' },
        { name: 'Reagenz 2', stufe: 2 },
        { name: 'Edukt 3', bezug: true, stufe: 3 },
        { name: 'Reagenz 3', stufe: 3 }
      ],
      produkte: [{ id: 'P1' }, { id: 'P2', stufe: 2 }, { id: 'P3', stufe: 3 }],
      stufennamen: { '2': 'Spaltung', '3': 'Kupplung' }
    }
  ]
})

test('Stufe entfernen: Stoffe und Produkte der Stufe weg, spätere Stufen rücken samt Namen vor', () => {
  const k = kopf()
  const a = (anwenden(k, stufeEntfernen((k.ansaetze as Roh[])[0], ['ansaetze', 0], 2)).ansaetze as Roh[])[0]
  assert.deepEqual(a.stoffe, [{ name: 'Edukt 1', bezug: true }, { name: 'Base 1' }, { name: 'Edukt 3', bezug: true, stufe: 2 }, { name: 'Reagenz 3', stufe: 2 }])
  assert.deepEqual(a.produkte, [{ id: 'P1' }, { id: 'P3', stufe: 2 }])
  assert.deepEqual(a.stufennamen, { '2': 'Kupplung' })
})

test('Stufe entfernen: die erste Stufe, Stufe 2 wird Stufe 1 ohne Feld; die letzte, Namen bleiben', () => {
  const k = kopf()
  const a = (anwenden(k, stufeEntfernen((k.ansaetze as Roh[])[0], ['ansaetze', 0], 1)).ansaetze as Roh[])[0]
  assert.deepEqual(a.stoffe, [{ name: 'Edukt 2', bezug: true }, { name: 'Reagenz 2' }, { name: 'Edukt 3', bezug: true, stufe: 2 }, { name: 'Reagenz 3', stufe: 2 }])
  assert.deepEqual(a.produkte, [{ id: 'P2' }, { id: 'P3', stufe: 2 }])
  assert.deepEqual(a.stufennamen, { '1': 'Spaltung', '2': 'Kupplung' })
  const k2 = kopf()
  const b = (anwenden(k2, stufeEntfernen((k2.ansaetze as Roh[])[0], ['ansaetze', 0], 3)).ansaetze as Roh[])[0]
  assert.equal((b.stoffe as Roh[]).length, 4)
  assert.deepEqual(b.produkte, [{ id: 'P1' }, { id: 'P2', stufe: 2 }])
  assert.deepEqual(b.stufennamen, { '2': 'Spaltung' })
  // ohne Namen bleibt das Feld ganz weg
  const c = { stoffe: [{ name: 'x' }, { name: 'y', stufe: 2 }], stufennamen: { '2': 'nur die' } }
  assert.deepEqual(stufeEntfernen(c, ['ansaetze', 0], 2), [{ art: 'entferne', pfad: ['ansaetze', 0, 'stufennamen'] }, { art: 'entferne', pfad: ['ansaetze', 0, 'stoffe', 1] }])
})

test('Stufe entfernen im YAML-Kopf: schreibt genau das Erwartete', () => {
  const yaml = ['nr: ST900', 'ansaetze:', '  - id: A', '    stoffe:', '      - name: Edukt 1', '        bezug: true', '      - name: Edukt 2', '        bezug: true', '        stufe: 2', '      - name: Edukt 3', '        stufe: 3', '    produkte:', '      - id: P1', '      - id: P2', '        stufe: 2', '      - id: P3', '        stufe: 3', '    stufennamen:', '      "2": Spaltung', '      "3": Kupplung', ''].join('\n')
  const k = kopfWerte(yaml) as Roh
  const neu = aendereKopf(yaml, stufeEntfernen((k.ansaetze as Roh[])[0], ['ansaetze', 0], 2))
  const a = ((kopfWerte(neu) as Roh).ansaetze as Roh[])[0]
  assert.deepEqual(a.stoffe, [{ name: 'Edukt 1', bezug: true }, { name: 'Edukt 3', stufe: 2 }])
  assert.deepEqual(a.produkte, [{ id: 'P1' }, { id: 'P3', stufe: 2 }])
  assert.deepEqual(a.stufennamen, { '2': 'Kupplung' })
})

test('Stufe einfügen nach Stufe 2: Stufe 3 wird 4 samt Namen, neue Stufe 3 mit leerer Bezugszeile (08.11.2026)', () => {
  const k = kopf()
  const a = (anwenden(k, stufeEinfuegen((k.ansaetze as Roh[])[0], ['ansaetze', 0], 2)).ansaetze as Roh[])[0]
  const stoffe = a.stoffe as Roh[]
  assert.deepEqual(stoffe.map((s) => [s.name, s.stufe ?? 1]), [
    ['Edukt 1', 1],
    ['Edukt 2', 2],
    ['Base 1', 1],
    ['Reagenz 2', 2],
    ['Edukt 3', 4],
    ['Reagenz 3', 4],
    ['', 3]
  ])
  assert.equal(stoffe[6].bezug, true)
  assert.deepEqual((a.produkte as Roh[]).map((p) => p.stufe ?? 1), [1, 2, 4])
  assert.deepEqual(a.stufennamen, { '2': 'Spaltung', '4': 'Kupplung' })
})
