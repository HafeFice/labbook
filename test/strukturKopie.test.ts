import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Slice } from 'prosemirror-model'
import { ladeText } from '../src/renderer/src/textModell.ts'
import { bildNamen, strukturenZumKopieren } from '../src/renderer/src/strukturKopie.ts'

// erfundener Eintrag mit einer Struktur und einem Foto
const MD = '- Stufe 3\n- ![[Laborbuch/ST280/Dateien/ST280_ChemDraw1.svg]]\n- Foto ![[Foto_1.jpg]]\n'
const doc = ladeText(MD).doc
const bilder: { name: string; pos: number }[] = []
doc.descendants((n, pos) => void (n.type.name === 'bild' && bilder.push({ name: String(n.attrs.name), pos })))
const struktur = bilder.find((b) => b.name.includes('ChemDraw'))!
// das kopierte Stück: genau die Struktur
const stueck = doc.slice(struktur.pos, struktur.pos + 1)

test('Struktur kopieren: steht das Original noch da, braucht die Kopie eine eigene Datei', () => {
  const ende = doc.content.size
  assert.deepEqual(strukturenZumKopieren(doc, stueck, ende - 1, ende - 1, 'Laborbuch/ST280', 'Laborbuch/ST280'), ['Laborbuch/ST280/Dateien/ST280_ChemDraw1.svg'])
  // ersetzt das Einfügen gerade das Original (markiert und darüber eingefügt): keine Kopie
  assert.deepEqual(strukturenZumKopieren(doc, stueck, struktur.pos, struktur.pos + 1, 'Laborbuch/ST280', 'Laborbuch/ST280'), [])
  // ausgeschnitten und woanders eingefügt: das Original ist weg, also dieselbe Datei
  const ohne = ladeText('- Stufe 3\n').doc
  assert.deepEqual(strukturenZumKopieren(ohne, stueck, 1, 1, 'Laborbuch/ST280', 'Laborbuch/ST280'), [])
  // in einen anderen Eintrag: immer eine eigene Datei dort
  assert.deepEqual(strukturenZumKopieren(ohne, stueck, 1, 1, 'Laborbuch/ST281', 'Laborbuch/ST280'), ['Laborbuch/ST280/Dateien/ST280_ChemDraw1.svg'])
  // Fotos werden nie kopiert
  const foto = bilder.find((b) => b.name === 'Foto_1.jpg')!
  assert.deepEqual(strukturenZumKopieren(doc, doc.slice(foto.pos, foto.pos + 1), 1, 1, 'Laborbuch/ST280', 'Laborbuch/ST280'), [])
})

test('Struktur kopieren: Namen im Stück werden ersetzt, Breite und das Übrige bleiben', () => {
  const neu = bildNamen(stueck, (n) => (n.includes('ChemDraw1') ? 'Laborbuch/ST280/Dateien/ST280_ChemDraw2.svg' : null))
  const namen: string[] = []
  neu.content.descendants((n) => void (n.type.name === 'bild' && namen.push(String(n.attrs.name))))
  assert.deepEqual(namen, ['Laborbuch/ST280/Dateien/ST280_ChemDraw2.svg'])
  assert.ok(neu instanceof Slice)
  assert.equal(neu.openStart, stueck.openStart)
})
