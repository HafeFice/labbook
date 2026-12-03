import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alsMarkdown, beiLeertaste, beiNeuerZeile, beiRuecktaste, beiTab, duTeile, type ListenAenderung } from '../src/renderer/src/chatListe.ts'

// Änderung anwenden wie das Eingabefeld: Text und Cursor danach
const wende = (text: string, a: ListenAenderung | null): [string, number] | null =>
  a ? [text.slice(0, a.von) + a.text + text.slice(a.bis), a.cursor ?? a.von + a.text.length] : null

test('Chat-Aufzählung: „- “ und „* “ am Zeilenanfang werden ein Punkt, sonst nicht', () => {
  assert.deepEqual(wende('-', beiLeertaste('-', 1)), ['• ', 2])
  assert.deepEqual(wende('Hier Anmerkung\n-', beiLeertaste('Hier Anmerkung\n-', 16)), ['Hier Anmerkung\n• ', 17])
  assert.deepEqual(wende('*', beiLeertaste('*', 1)), ['• ', 2])
  // eingerückt: Unterpunkt
  assert.deepEqual(wende('    -', beiLeertaste('    -', 5)), ['    ◦ ', 6])
  // vor schon geschriebenem Text
  assert.deepEqual(wende('-Ausbeute', beiLeertaste('-Ausbeute', 1)), ['• Ausbeute', 2])
  // mitten im Satz, nach einer Zahl oder zwei Strichen: bleibt Text
  assert.equal(beiLeertaste('pH 7 -', 6), null)
  assert.equal(beiLeertaste('--', 2), null)
  assert.equal(beiLeertaste('-5', 2), null)
})

test('Chat-Aufzählung: Umschalt+Enter setzt fort, auf leerem Punkt endet die Aufzählung', () => {
  assert.deepEqual(wende('• erste', beiNeuerZeile('• erste', 7)), ['• erste\n• ', 10])
  assert.deepEqual(wende('    ◦ tiefer', beiNeuerZeile('    ◦ tiefer', 12)), ['    ◦ tiefer\n    ◦ ', 19])
  assert.deepEqual(wende('1. Boc', beiNeuerZeile('1. Boc', 6)), ['1. Boc\n2. ', 10])
  assert.deepEqual(wende('9) x', beiNeuerZeile('9) x', 4)), ['9) x\n10) ', 9])
  // leerer Punkt: Zeile wird leer, kein neuer Punkt
  assert.deepEqual(wende('• erste\n• ', beiNeuerZeile('• erste\n• ', 10)), ['• erste\n', 8])
  // gewöhnliche Zeile oder Cursor vor dem Punkt: normale neue Zeile
  assert.equal(beiNeuerZeile('Text', 4), null)
  assert.equal(beiNeuerZeile('• erste', 0), null)
})

test('Chat-Aufzählung: Rücktaste hinter dem Punkt nimmt ihn weg, Tab rückt ein und aus', () => {
  assert.deepEqual(wende('a\n• ', beiRuecktaste('a\n• ', 4)), ['a\n', 2])
  assert.deepEqual(wende('    ◦ ', beiRuecktaste('    ◦ ', 6)), ['    ', 4])
  assert.deepEqual(wende('2. ', beiRuecktaste('2. ', 3)), ['', 0])
  assert.equal(beiRuecktaste('• a', 3), null)
  assert.deepEqual(wende('• Säule', beiTab('• Säule', 7, false)), ['    ◦ Säule', 11])
  assert.deepEqual(wende('    ◦ Säule', beiTab('    ◦ Säule', 11, true)), ['• Säule', 7])
  // schon ganz außen: bleibt, Tab tut aber nichts anderes
  assert.deepEqual(wende('• a', beiTab('• a', 3, true)), ['• a', 3])
  // höchstens drei Ebenen tief
  assert.deepEqual(wende('            ◦ a', beiTab('            ◦ a', 15, false)), ['            ◦ a', 15])
  assert.equal(beiTab('Text', 2, false), null)
})

test('Chat-Aufzählung: an Claude geht Markdown, die eigene Nachricht zeigt Punkte', () => {
  assert.equal(alsMarkdown('Anmerkung\n• erste\n    ◦ tiefer\nText mit • mittendrin'), 'Anmerkung\n- erste\n    - tiefer\nText mit • mittendrin')
  assert.equal(duTeile('nur Text\nzweite Zeile'), null)
  assert.deepEqual(duTeile('Anmerkung\nzweite\n- erste\n  - tiefer\n* dritte'), [
    { art: 'text', text: 'Anmerkung\nzweite' },
    { art: 'punkt', ebene: 0, text: 'erste' },
    { art: 'punkt', ebene: 1, text: 'tiefer' },
    { art: 'punkt', ebene: 0, text: 'dritte' }
  ])
})
