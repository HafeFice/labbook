import { test } from 'node:test'
import assert from 'node:assert/strict'
import { anmeldungFehlt } from '../src/shared/chatAnmeldung.ts'

test('fehlende Anmeldung: nur die eigene Antwort von Claude Code zählt', () => {
  assert.equal(anmeldungFehlt('<synthetic>', 'Not logged in · Please run /login'), true)
  assert.equal(anmeldungFehlt('<synthetic>', 'OAuth token has expired'), true)
  // abgelaufene Anmeldung, die sich nicht erneuern ließ (Wortlaut vom 23.11.2026)
  assert.equal(anmeldungFehlt('<synthetic>', 'Failed to authenticate: OAuth session expired and could not be refreshed'), true)
  // Claude schreibt denselben Satz in einer echten Antwort: keine Karte
  assert.equal(anmeldungFehlt('claude-sonnet-5-5', 'Not logged in · Please run /login'), false)
  // andere eigene Meldungen von Claude Code bleiben, wie sie sind
  assert.equal(anmeldungFehlt('<synthetic>', 'Prompt is too long'), false)
  assert.equal(anmeldungFehlt(undefined, ''), false)
})
