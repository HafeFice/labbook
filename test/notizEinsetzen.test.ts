import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, TextSelection } from 'prosemirror-state'
import { ladeText, schreibeText, schema, textAlsAbsatz } from '../src/renderer/src/textModell.ts'

// Notiz vom Handy in die Beschreibung: eigener Absatz hinter dem Absatz mit dem Cursor, Zeilenwechsel bleiben
// (erfundener Text)
function mitCursor(text: string, nach: string) {
  const g = ladeText(text)
  const s = EditorState.create({ schema, doc: g.doc })
  let pos = -1
  s.doc.descendants((n, p) => {
    if (pos < 0 && n.isText && n.text!.includes(nach)) pos = p + n.text!.indexOf(nach) + nach.length
  })
  return { g, s: s.apply(s.tr.setSelection(TextSelection.create(s.doc, pos))) }
}

test('Notiz als eigener Absatz hinter dem Absatz mit dem Cursor', () => {
  const { g, s } = mitCursor('Erster Absatz\n\nZweiter Absatz', 'Erster')
  const tr = textAlsAbsatz(s, 'Lösung gelb\r\nRf 0,4')
  assert.ok(tr)
  const neu = schreibeText(tr.doc, g)
  assert.equal(neu, 'Erster Absatz\n\nLösung gelb\nRf 0,4\n\nZweiter Absatz')
})

test('Leerer Absatz am Cursor wird ersetzt, leere Notiz ändert nichts', () => {
  const s0 = EditorState.create({ schema })
  const tr = textAlsAbsatz(s0, '  Notiz  ')
  assert.ok(tr)
  assert.equal(tr.doc.childCount, 1)
  assert.equal(tr.doc.textContent, 'Notiz')
  assert.equal(textAlsAbsatz(s0, ' \n '), null)
})
