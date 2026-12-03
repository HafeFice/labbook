import { test } from 'node:test'
import assert from 'node:assert/strict'
import { karten } from '../src/renderer/src/markdown.ts'

test('Claude-Karten: Titel, Kopfzeile, Kernaussage fett oder erster Satz; Code mit ### zählt nicht', () => {
  const r = karten(['', '### Ausbeute', '*Auswertung · 07.11.2026 · berechnet*', '', '**Die Ausbeute liegt bei 64 %.** Rest.', '', '### Alt', '*Frage · 23.10.2026 · Selbsttest*', '', 'Erreicht dich diese Karte? Zweiter Satz.', '```', '### kein Titel', '```'].join('\n'))
  assert.equal(r.karten.length, 2)
  assert.deepEqual([r.karten[0].titel, r.karten[0].meta, r.karten[0].kern, r.karten[0].fett], ['Ausbeute', 'Auswertung · 07.11.2026 · berechnet', 'Die Ausbeute liegt bei 64 %.', true])
  assert.deepEqual([r.karten[1].kern, r.karten[1].fett], ['Erreicht dich diese Karte?', false])
  assert.match(r.karten[1].rumpf, /### kein Titel/)
})
