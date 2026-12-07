import { test } from 'node:test'
import assert from 'node:assert/strict'
import { abschnitte, aktuell, nachholen, ohneErsetzte, type AblageZeile } from '../src/main/chatAblage.ts'
import { schnittVorFrage } from '../src/main/chatVerlauf.ts'

// „Neu formulieren“ nach einer Sperre der Schutzfilter (erfundene Zeilen und Gespräche)
const z = (id: string, von: AblageZeile['von'], text: string, mehr: Partial<AblageZeile> = {}): AblageZeile => ({ id, von, zeit: '2026-12-07T09:00:00.000Z', text, ...mehr })

test('Ablage: die neu formulierte Frage nimmt die alte und alles danach aus dem Gespräch, die Datei behält alles', () => {
  const zeilen = [z('1', 'person', 'erste'), z('2', 'claude', 'eins'), z('3', 'person', 'alte Frage'), z('4', 'claude', 'API Error: safeguards'), z('5', 'person', 'neue Frage', { ersetzt: '3' }), z('6', 'claude', 'Antwort')]
  assert.deepEqual(ohneErsetzte(zeilen).map((x) => x.id), ['1', '2', '5', '6'])
  assert.deepEqual(aktuell(zeilen).zeilen.map((x) => x.id), ['1', '2', '5', '6'])
  // zweimal neu formuliert
  const zwei = [...zeilen.slice(0, 5), z('6', 'claude', 'API Error: safeguards'), z('7', 'person', 'dritte Fassung', { ersetzt: '5' })]
  assert.deepEqual(aktuell(zwei).zeilen.map((x) => x.id), ['1', '2', '7'])
  // unbekannte ID (z. B. in einem früheren Gespräch): nichts fällt weg
  assert.deepEqual(ohneErsetzte([z('1', 'person', 'a'), z('2', 'person', 'b', { ersetzt: 'x' })]).map((x) => x.id), ['1', '2'])
})

test('Ablage: ersetzt wirkt nur im eigenen Gespräch, nicht über „Neues Gespräch“ hinweg', () => {
  const zeilen = [z('1', 'person', 'alt'), z('n', 'app', 'Neues Gespräch', { neu: true }), z('2', 'person', 'neu', { ersetzt: '1' })]
  const a = abschnitte(zeilen)
  assert.deepEqual(a[0].zeilen.map((x) => x.id), ['1'])
  assert.deepEqual(a[1].zeilen.map((x) => x.id), ['2'])
})

test('Ablage: nachholen nach dem Umformulieren schickt die alte Frage nicht als Vorgeschichte', () => {
  const zeilen = [z('1', 'person', 'erste', { sitzung: 's' }), z('2', 'claude', 'eins', { sitzung: 's' }), z('3', 'person', 'alte', { sitzung: 's' }), z('4', 'claude', 'Sperre', { sitzung: 's' }), z('5', 'person', 'neu', { ersetzt: '3', sitzung: 's' })]
  assert.deepEqual(nachholen(zeilen, '5', 's2').map((x) => x.id), [])
})

// Gespräch von Claude Code: Prompt, Anhänge, Antwort, Prompt mit Werkzeug, Werkzeugergebnis, Sperre
const eintrag = (o: Record<string, unknown>) => JSON.stringify(o)
const sitzung = (frage2: string, verlauf = '') =>
  [
    eintrag({ type: 'queue-operation' }),
    eintrag({ type: 'user', uuid: 'u1', parentUuid: null, message: { role: 'user', content: '<laborbuch-kontext>Gespräch zum Eintrag AB301.</laborbuch-kontext>\n\nErste Frage' } }),
    eintrag({ type: 'attachment', uuid: 'a1', parentUuid: 'u1' }),
    eintrag({ type: 'assistant', uuid: 'c1', parentUuid: 'a1', message: { role: 'assistant', content: [{ type: 'text', text: 'Antwort' }] } }),
    eintrag({ type: 'attachment', uuid: 'a2', parentUuid: 'c1' }),
    eintrag({ type: 'user', uuid: 'm1', parentUuid: 'a2', isMeta: true, message: { role: 'user', content: 'Caveat: intern' } }),
    eintrag({ type: 'user', uuid: 'u2', parentUuid: 'a2', message: { role: 'user', content: [{ type: 'text', text: `<laborbuch-kontext>Gespräch zum Eintrag AB301.</laborbuch-kontext>\n\n${verlauf}${frage2}` }, { type: 'image', source: {} }] } }),
    eintrag({ type: 'assistant', uuid: 'c2', parentUuid: 'u2', message: { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'x', input: {} }] } }),
    eintrag({ type: 'user', uuid: 'r1', parentUuid: 'c2', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } }),
    eintrag({ type: 'assistant', uuid: 'c3', parentUuid: 'r1', message: { role: 'assistant', content: [{ type: 'text', text: "API Error: Opus 5.5's safeguards flagged this session" }] } })
  ].join('\n')

test('Claude Code: Schnitt vor der letzten Frage, wenn sie zur Frage im Chat passt', () => {
  assert.deepEqual(schnittVorFrage(sitzung('Zweite Frage'), 'Zweite Frage'), { eltern: 'a2', verlauf: '' })
  // Vorgeschichte, die die App der alten Frage mitgab, kommt mit
  const v = '<laborbuch-verlauf>Inzwischen in diesem Gespräch:\n[07.12. 09:00] [Name] (am Handy): Messung läuft\n</laborbuch-verlauf>\n\n'
  assert.deepEqual(schnittVorFrage(sitzung('Zweite Frage', v), 'Zweite Frage  '), { eltern: 'a2', verlauf: v.trim() })
})

test('Claude Code: passt die letzte Frage nicht (anderswo gestellt), kein Schnitt; die erste Frage hat keine Eltern', () => {
  assert.equal(schnittVorFrage(sitzung('Zweite Frage'), 'Ganz andere Frage'), null)
  assert.equal(schnittVorFrage(sitzung('Zweite Frage'), ''), null)
  const nurEine = eintrag({ type: 'user', uuid: 'u1', parentUuid: null, message: { role: 'user', content: 'Erste Frage' } })
  assert.deepEqual(schnittVorFrage(nurEine, 'Erste Frage'), { eltern: null, verlauf: '' })
  assert.equal(schnittVorFrage('kaputt\n{', 'x'), null)
})
