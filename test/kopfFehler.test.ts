// Unlesbarer Kopf eines Eintrags (Durchsicht vom 17.11.2026, Befund 2): eigener Zustand mit der Stelle, nicht „altes Format“
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { teileFrontmatter } from '../src/main/laborbuch.ts'

test('Kopf nicht lesbar: Meldung mit der Zeile in der Datei, Felder leer; ein lesbarer Kopf meldet nichts', () => {
  const a = teileFrontmatter('---\nformat: 2\nnr: ST901\ndatum: "2026-11-17\ntitel: Kaputt\n---\n\nText.\n')
  // fehlendes Anführungszeichen: die Zeile mit dem offenen Zeichen (Zeile 4 der Datei), nicht das Ende des Kopfs
  assert.match(a.kopfFehler ?? '', /^Zeile 4 der Datei: Missing closing "quote/)
  assert.deepEqual(a.felder, {})
  assert.equal(a.text, '\nText.\n')
  const b = teileFrontmatter('---\nformat: 2\nnr: ST901\n---\nText')
  assert.equal(b.kopfFehler, undefined)
  assert.deepEqual(b.felder, { format: 2, nr: 'ST901' })
  // ohne Kopf: auch kein Fehler
  assert.equal(teileFrontmatter('nur Text').kopfFehler, undefined)
})
