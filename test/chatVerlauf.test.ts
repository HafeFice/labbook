import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GESTOPPT, gespraechsOrdner, leseGespraech, leseGespraechMitEintraegen, letzteModellKennungen, listeGespraeche } from '../src/main/chatVerlauf.ts'

// Zeilen wie in den Gesprächsdateien von Claude Code, Inhalte erfunden
function zeilen(...z: object[]): string {
  return z.map((x) => JSON.stringify(x)).join('\n') + '\n'
}
const frage = (uuid: string, text: string) => ({ type: 'user', uuid, message: { role: 'user', content: text } })

const GESPRAECH = zeilen(
  { type: 'summary', summary: 'egal' },
  { type: 'user', uuid: 'u0', isMeta: true, message: { role: 'user', content: 'Caveat: interne Zeile' } },
  { type: 'user', uuid: 'u1', message: { role: 'user', content: [{ type: 'text', text: '<laborbuch-kontext>Geöffnet in der Laborbuch-App: ST900 „Test“.</laborbuch-kontext>\n\nWie viel Base?' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }] } },
  { type: 'assistant', uuid: 'a1', message: { role: 'assistant', content: [{ type: 'text', text: 'Ich schaue nach.' }, { type: 'tool_use', id: 'w1', name: 'mcp__laborbuch__eintrag_lesen', input: { ordner: 'ST900' } }] } },
  { type: 'user', uuid: 'u2', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'w1', content: [{ type: 'text', text: 'Eintrag ST900' }] }] } },
  { type: 'assistant', uuid: 'a2', isSidechain: true, message: { role: 'assistant', content: [{ type: 'text', text: 'Hilfsagent' }] } },
  { type: 'assistant', uuid: 'a3', message: { role: 'assistant', content: [{ type: 'text', text: '2,0 Äq.' }] } },
  { type: 'user', uuid: 'u4', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] } },
  { type: 'user', uuid: 'u3', message: { role: 'user', content: '<command-name>/clear</command-name>' } }
) + 'kaputte Zeile\n'

test('gespraechsOrdner wie Claude Code', () => {
  assert.equal(gespraechsOrdner('C:\\Users\\x\\Nextcloud', '/heim'), join('/heim', '.claude', 'projects', 'C--Users-x-Nextcloud'))
})

test('leseGespraech: Kontext weg, Werkzeug mit Ergebnis, Internes und Nebenläufe weg, Stopp als Vermerk', () => {
  const ort = mkdtempSync(join(tmpdir(), 'lb-chat-'))
  try {
    const datei = join(ort, 'a.jsonl')
    writeFileSync(datei, GESPRAECH)
    const n = leseGespraech(datei)
    assert.deepEqual(
      n.map((x) => x.rolle),
      ['du', 'claude', 'claude', 'claude']
    )
    assert.deepEqual(n[0].bloecke, [{ art: 'text', text: 'Wie viel Base?' }])
    assert.equal(n[0].bilder, 1)
    assert.deepEqual(n[1].bloecke[1], { art: 'werkzeug', id: 'w1', name: 'mcp__laborbuch__eintrag_lesen', eingabe: { ordner: 'ST900' }, ergebnis: 'Eintrag ST900', fehler: false })
    assert.deepEqual(n[2].bloecke, [{ art: 'text', text: '2,0 Äq.' }])
    assert.deepEqual(n[3].bloecke, [{ art: 'text', text: GESTOPPT }])
    assert.deepEqual(leseGespraechMitEintraegen(datei).eintraege, ['ST900'])
  } finally {
    rmSync(ort, { recursive: true, force: true })
  }
})

test('listeGespraeche: neueste zuerst, erste Frage als Titel, leere weg', () => {
  const heim = mkdtempSync(join(tmpdir(), 'lb-chat-'))
  try {
    const ordner = gespraechsOrdner('C:\\Arbeit', heim)
    mkdirSync(ordner, { recursive: true })
    writeFileSync(join(ordner, 'alt.jsonl'), zeilen(frage('x', 'Erste Frage')))
    writeFileSync(join(ordner, 'neu.jsonl'), GESPRAECH)
    writeFileSync(join(ordner, 'leer.jsonl'), zeilen({ type: 'summary', summary: 'nur Zusammenfassung' }))
    writeFileSync(join(ordner, 'notiz.txt'), 'kein Gespräch')
    utimesSync(join(ordner, 'alt.jsonl'), new Date('2026-01-01'), new Date('2026-01-01'))
    utimesSync(join(ordner, 'neu.jsonl'), new Date('2026-02-01'), new Date('2026-02-01'))
    const l = listeGespraeche('C:\\Arbeit', 30, heim)
    assert.deepEqual(
      l.map((g) => [g.id, g.titel, g.eintraege.join()]),
      [
        ['neu', 'Wie viel Base?', 'ST900'],
        ['alt', 'Erste Frage', '']
      ]
    )
    assert.equal(listeGespraeche('C:\\Arbeit', 1, heim).length, 1)
    assert.deepEqual(listeGespraeche('C:\\Anderswo', 30, heim), [])
  } finally {
    rmSync(heim, { recursive: true, force: true })
  }
})

test('Modellversionen aus den Gesprächen von Claude Code: je Wahl die neueste aus den jüngsten Dateien', () => {
  const heim = mkdtempSync(join(tmpdir(), 'lbmodelle-'))
  try {
    const a = join(heim, '.claude', 'projects', 'C--Projekt-A')
    const b = join(heim, '.claude', 'projects', 'C--Projekt-B')
    mkdirSync(a, { recursive: true })
    mkdirSync(b, { recursive: true })
    writeFileSync(join(a, 'alt.jsonl'), '{"message":{"model":"claude-opus-5-1"}}\n{"message":{"model":"claude-haiku-5-1"}}\n')
    writeFileSync(join(b, 'neu.jsonl'), '{"message":{"model":"claude-opus-5-1"}}\n{"message":{"model":"claude-opus-5-5"}}\n')
    utimesSync(join(a, 'alt.jsonl'), new Date('2026-10-01'), new Date('2026-10-01'))
    utimesSync(join(b, 'neu.jsonl'), new Date('2026-10-20'), new Date('2026-10-20'))
    assert.deepEqual(letzteModellKennungen(['opus', 'sonnet', 'haiku'], heim), { opus: 'claude-opus-5-5', haiku: 'claude-haiku-5-1' })
    assert.deepEqual(letzteModellKennungen(['opus'], join(heim, 'gibtsnicht')), {})
    // Rückmeldung vom 09.11.2026: im jüngsten Gespräch auf Opus 5 heruntergestuft, die Anzeige bleibt bei Opus 5.5
    writeFileSync(join(b, 'neu.jsonl'), '{"message":{"model":"claude-opus-5-5"}}\n{"message":{"model":"claude-opus-5"}}\n')
    assert.equal(letzteModellKennungen(['opus'], heim).opus, 'claude-opus-5-5')
  } finally {
    rmSync(heim, { recursive: true, force: true })
  }
})
