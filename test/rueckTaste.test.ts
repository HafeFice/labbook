import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, TextSelection } from 'prosemirror-state'
import { schema, ladeText, schreibeText } from '../src/renderer/src/textModell.ts'
import { zurueckInListe } from '../src/renderer/src/listenTasten.ts'

// Rücktaste am Anfang eines Stichpunkts (Rückmeldungen vom 28.10. und 04.11.2026), erfundener Text
function amAnfangVon(md: string, zeile: string): EditorState {
  const doc = ladeText(md).doc
  let pos = -1
  doc.descendants((n, p) => {
    if (pos < 0 && n.isTextblock && n.textContent === zeile) pos = p + 1
  })
  assert.ok(pos > 0, zeile)
  return EditorState.create({ doc, selection: TextSelection.create(doc, pos) })
}
function rueck(s: EditorState): { md: string; s: EditorState } {
  let neu = s
  assert.ok(zurueckInListe(s, (tr) => (neu = s.apply(tr))))
  return { md: schreibeText(neu.doc, null).trim(), s: neu }
}

test('Rücktaste am Anfang eines Punkts: erst ist der Punkt weg, dann rückt die Zeile ans Ende der Zeile davor', () => {
  // letzter Punkt
  let r = rueck(amAnfangVon('- eins\n- zwei\n- drei', 'drei'))
  assert.equal(r.md, '- eins\n- zwei\n\ndrei')
  assert.equal(r.s.selection.$from.parent.textContent, 'drei')
  assert.equal(r.s.selection.$from.parentOffset, 0)
  r = rueck(r.s)
  assert.equal(r.md, '- eins\n- zweidrei')
  assert.equal(r.s.selection.$from.parent.textContent, 'zweidrei')
  assert.equal(r.s.selection.$from.parentOffset, 4)
  // mittlerer Punkt: dazwischen gewöhnlicher Text, beim zweiten Mal wieder eine Liste
  r = rueck(amAnfangVon('- eins\n- zwei\n- drei', 'zwei'))
  assert.equal(r.md, '- eins\n\nzwei\n\n- drei')
  r = rueck(r.s)
  assert.equal(r.md, '- einszwei\n- drei')
  assert.equal(r.s.doc.childCount, 1)
  // erster Punkt: steht dann über der Liste; dort tut die Rücktaste nichts Besonderes mehr
  r = rueck(amAnfangVon('- eins\n- zwei', 'eins'))
  assert.equal(r.md, 'eins\n\n- zwei')
  assert.equal(zurueckInListe(r.s, () => undefined), false)
})

test('Rücktaste: leerer Punkt wird erst leere Zeile, dann ist er weg; eingerückter Punkt rückt erst heraus', () => {
  const doc = schema.node('doc', null, [
    schema.node('bullet_list', null, ['eins', '', 'Öl'].map((x) => schema.node('list_item', null, [schema.node('paragraph', null, x ? [schema.text(x)] : [])])))
  ])
  // Anfang des leeren Punkts: hinter <ul><li><p>eins</p></li><li><p>
  const s = EditorState.create({ doc, selection: TextSelection.create(doc, 3 + 'eins'.length + 4) })
  assert.equal(s.selection.$from.parent.textContent, '')
  assert.equal(s.selection.$from.index(1), 1)
  let r = rueck(s)
  assert.equal(r.s.doc.child(1).type, schema.nodes.paragraph)
  assert.equal(r.s.doc.child(1).content.size, 0)
  r = rueck(r.s)
  assert.equal(r.md, '- eins\n- Öl')
  assert.equal(r.s.selection.$from.parent.textContent, 'eins')
  assert.equal(r.s.selection.$from.parentOffset, 4)
  // Unterpunkt: eine Ebene heraus, dann wie oben
  r = rueck(amAnfangVon('- eins\n    - zwei', 'zwei'))
  assert.equal(r.md, '- eins\n- zwei')
  r = rueck(r.s)
  assert.equal(r.md, '- eins\n\nzwei')
})

test('Rücktaste: mitten im Text, im zweiten Absatz und unter gewöhnlichem Text tut sie nichts Besonderes', () => {
  const s = amAnfangVon('- eins\n- zwei', 'zwei')
  const mitten = s.apply(s.tr.setSelection(TextSelection.create(s.doc, s.selection.from + 2)))
  assert.equal(zurueckInListe(mitten, () => undefined), false)
  assert.equal(zurueckInListe(amAnfangVon('eins\n\nzwei', 'zwei'), () => undefined), false)
  assert.equal(zurueckInListe(amAnfangVon('- eins\n\n## Titel', 'Titel'), () => undefined), false)
})
