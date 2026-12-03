import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bildTransform, dreheAusschnitt, gedreht, normDrehung, nurText, ordneBilder, saeubere, umfasse, verschiebeBild, zerlegeText, type Knoten } from '../src/shared/bildBearbeiten.ts'

test('Drehung: Viertelschritte, Bildraum, Transform', () => {
  assert.equal(normDrehung(90), 90)
  assert.equal(normDrehung(-90), 270)
  assert.equal(normDrehung(450), 90)
  assert.equal(normDrehung('90'), 0)
  assert.deepEqual(gedreht({ w: 800, h: 600 }, 90), { w: 600, h: 800 })
  assert.deepEqual(gedreht({ w: 800, h: 600 }, 180), { w: 800, h: 600 })
  assert.equal(bildTransform(0, 800, 600), undefined)
  assert.equal(bildTransform(90, 800, 600), 'translate(600 0) rotate(90)')
  assert.equal(bildTransform(270, 800, 600), 'translate(0 800) rotate(270)')
})

test('Ausschnitt dreht mit: dieselbe Stelle bleibt gezeigt, vier Drehungen geben ihn zurück', () => {
  const a = { x: 0.1, y: 0.2, b: 0.3, h: 0.4 }
  const rund = (r: typeof a) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v * 1e9) / 1e9]))
  // rechts herum: die linke obere Ecke des Bilds wandert nach rechts oben
  assert.deepEqual(rund(dreheAusschnitt(a, true)), { x: 0.4, y: 0.1, b: 0.4, h: 0.3 })
  let r = a
  for (let i = 0; i < 4; i++) r = dreheAusschnitt(r, true)
  assert.deepEqual(rund(r), a)
  assert.deepEqual(rund(dreheAusschnitt(dreheAusschnitt(a, true), false)), a)
})

test('Text wie in PowerPoint: Zeilen, fett, tiefgestellt (KMnO4), Sonderzeichen bleiben Text', () => {
  assert.deepEqual(zerlegeText('30 % EA in cHex, KMnO<sub>4</sub>'), [[{ t: '30 % EA in cHex, KMnO' }, { t: '4', tief: true }]])
  assert.deepEqual(zerlegeText('<b>A</b>\nB<sup>2</sup>'), [[{ t: 'A', fett: true }], [{ t: 'B' }, { t: '2', hoch: true }]])
  assert.deepEqual(zerlegeText('a &lt; b <i>c</i>'), [[{ t: 'a < b ' }, { t: '<i>c</i>' }]].map((z) => [{ t: z.map((l) => l.t).join('') }]))
  assert.equal(nurText('KMnO<sub>4</sub>\n<b>x</b>'), 'KMnO4\nx')
})

test('Textfeld säubern: nur b, sub, sup und Zeilen', () => {
  const t = (s: string): Knoten => ({ nodeType: 3, nodeName: '#text', textContent: s, childNodes: [] })
  const e = (n: string, ...c: Knoten[]): Knoten => ({ nodeType: 1, nodeName: n.toUpperCase(), textContent: null, childNodes: c })
  const wurzel = e('div', t('KMnO'), e('sub', t('4')), e('span', t(' <x>')), e('div', e('strong', t('fett'))), e('br'))
  assert.equal(saeubere(wurzel), 'KMnO<sub>4</sub> &lt;x&gt;\n<b>fett</b>')
})

test('Blickfeld umfasst Ausschnitt und Beschriftungen', () => {
  assert.deepEqual(umfasse([{ x: 0, y: 0, b: 100, h: 50 }, { x: 20, y: -30, b: 40, h: 20 }]), { x: 0, y: -30, b: 100, h: 80 })
})

test('Reihenfolge der Bilder: bildfolge zuerst, neue dahinter, Verschieben vor und hinter ein Bild', () => {
  const b = ['Dateien/a.png', 'Dateien/b.png', 'Dateien/c.png', 'Dateien/d.png'].map((pfad) => ({ pfad }))
  const pfade = (l: { pfad: string }[]) => l.map((x) => x.pfad.slice(8, 9)).join('')
  assert.equal(pfade(ordneBilder(b, undefined)), 'abcd')
  // c und a festgelegt, b und d neu dazugekommen; ein entferntes Bild (x) und Doppeltes zählen nicht
  assert.equal(pfade(ordneBilder(b, ['Dateien/c.png', 'Dateien/x.png', 'Dateien/a.png', 'Dateien/c.png'])), 'cabd')
  const p = b.map((x) => x.pfad)
  assert.equal(verschiebeBild(p, 'Dateien/d.png', 'Dateien/a.png', false).map((x) => x.slice(8, 9)).join(''), 'dabc')
  assert.equal(verschiebeBild(p, 'Dateien/a.png', 'Dateien/c.png', true).map((x) => x.slice(8, 9)).join(''), 'bcad')
  assert.equal(verschiebeBild(p, 'Dateien/a.png', 'Dateien/a.png', true), p)
  assert.equal(verschiebeBild(p, 'Dateien/x.png', 'Dateien/a.png', true), p)
})
