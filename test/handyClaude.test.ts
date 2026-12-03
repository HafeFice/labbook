import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { antwortAus, befehlAusName, HandyClaude, istZustaendig, leseVerlauf, liegengeblieben, zustaendigerRechner } from '../src/main/handyClaude.ts'

// Fragen vom Handy an Claude (erfundene Einträge). Statt Claude Code läuft ein kleines Ersatzprogramm, das die
// Argumente festhält und eine Antwort im Format von claude -p --output-format json gibt.
let wurzel = ''
let vault = ''
let ordner = ''
let claude = ''
before(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbhandy-'))
  vault = path.join(wurzel, 'vault')
  ordner = path.join(wurzel, 'app')
  fs.mkdirSync(path.join(vault, 'Laborbuch', 'AB012'), { recursive: true })
  fs.mkdirSync(path.join(vault, 'Laborbuch', 'Eingang'), { recursive: true })
  fs.mkdirSync(ordner)
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'AB012', 'AB012.md'), '---\nnr: AB012\n---\n')
  const js = path.join(wurzel, 'claude-ersatz.js')
  fs.writeFileSync(
    js,
    [
      "const fs = require('fs')",
      "let ein = ''",
      "process.stdin.on('data', (d) => (ein += d))",
      "process.stdin.on('end', () => {",
      "  fs.appendFileSync(process.env.LB_ARGS, JSON.stringify({ args: process.argv.slice(2), ein }) + '\\n')",
      "  const frage = ein.split('\\n').slice(1).join(' ')",
      "  console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'Erledigt: ' + frage, session_id: 'sitzung-1' }))",
      '})'
    ].join('\n')
  )
  if (process.platform === 'win32') {
    claude = path.join(wurzel, 'claude.cmd')
    fs.writeFileSync(claude, `@node "${js}" %*\r\n`)
  } else {
    claude = path.join(wurzel, 'claude')
    fs.writeFileSync(claude, `#!/bin/sh\nexec node "${js}" "$@"\n`, { mode: 0o755 })
  }
  process.env.LB_ARGS = path.join(wurzel, 'args.jsonl')
})
after(() => fs.rmSync(wurzel, { recursive: true, force: true }))

const eingang = () => path.join(vault, 'Laborbuch', 'Eingang')
const verlauf = (nr: string) => leseVerlauf(fs.readFileSync(path.join(eingang(), 'Claude', `${nr}.jsonl`), 'utf8'))
const aufrufe = () =>
  fs
    .readFileSync(process.env.LB_ARGS!, 'utf8')
    .trim()
    .split('\n')
    .map((z) => JSON.parse(z) as { args: string[]; ein: string })

test('Befehl im Eingang: Nummer vorn, Endung .claude', () => {
  assert.deepEqual(befehlAusName('ST201_2026-10-25_161000.claude'), { nr: 'ST201', id: 'ST201_2026-10-25_161000' })
  assert.equal(befehlAusName('ST201_2026-10-25_161000.txt'), null)
  assert.equal(befehlAusName('.ST201_x.claude'), null)
  assert.equal(befehlAusName('Frage.claude'), null)
})

test('Nur eine App antwortet: eingetragen, frisch, veraltet; zwei Apps auf einem Rechner', () => {
  const jetzt = Date.parse('2026-10-25T16:00:00Z')
  const eintrag = (rechner: string, prozess: number, vorMin: number) => JSON.stringify({ rechner, prozess, zuletzt: new Date(jetzt - vorMin * 60000).toISOString() })
  assert.equal(istZustaendig(null, 'A', 1, jetzt), true)
  assert.equal(istZustaendig(eintrag('A', 1, 1), 'A', 1, jetzt), true)
  assert.equal(istZustaendig(eintrag('A', 2, 1), 'A', 1, jetzt), false) // andere App auf demselben Rechner
  assert.equal(istZustaendig(eintrag('B', 1, 1), 'A', 1, jetzt), false)
  assert.equal(istZustaendig(eintrag('B', 1, 4), 'A', 1, jetzt), true)
  assert.equal(istZustaendig('kaputt', 'A', 1, jetzt), true)
})

test('Reservierung einer abgestürzten App wird wieder aufgenommen', () => {
  const tot = () => false
  const lebt = () => true
  assert.deepEqual(liegengeblieben('.AB012_2026-10-25_161000.claude.~lb-4711', tot), { nr: 'AB012', id: 'AB012_2026-10-25_161000' })
  assert.equal(liegengeblieben('.AB012_2026-10-25_161000.claude.~lb-4711', lebt), null)
  assert.equal(liegengeblieben('AB012_2026-10-25_161000.claude', tot), null)
})

test('Antwort von claude -p lesen', () => {
  assert.deepEqual(antwortAus('{"type":"result","is_error":false,"result":" Erledigt. ","session_id":"abc-1"}\n'), { text: 'Erledigt.', sitzung: 'abc-1', fehler: false })
  assert.equal(antwortAus('{"type":"result","is_error":true,"result":"","subtype":"error_max_turns"}').fehler, true)
  assert.equal(antwortAus('kein JSON').fehler, true)
  assert.deepEqual(
    leseVerlauf('{"id":"a","von":"basti","zeit":"x","text":"t"}\nkaputt\n').map((n) => n.id),
    ['a']
  )
})

test('Befehl: Frage und Antwort im Verlauf, nur Laborbuch-Werkzeuge, Gespräch je Eintrag fortgesetzt', async () => {
  fs.writeFileSync(path.join(eingang(), 'AB012_2026-10-25_161000.claude'), 'Setze die Äquivalente des Amins auf 1.3\n')
  fs.writeFileSync(path.join(eingang(), 'AB012_2026-10-25_161000.jpg'), 'kein Befehl')
  const h = new HandyClaude(vault, claude, ['--mcp-config', 'werkzeuge.json'], ordner, () => true, 'RechnerA')
  await h.pruefe()
  const v = verlauf('AB012')
  assert.deepEqual(v.map((n) => [n.id, n.von]), [
    ['AB012_2026-10-25_161000', 'person'],
    ['AB012_2026-10-25_161000', 'claude']
  ])
  assert.equal(v[0].text, 'Setze die Äquivalente des Amins auf 1.3')
  assert.equal(v[1].text, 'Erledigt: Setze die Äquivalente des Amins auf 1.3')
  assert.equal(fs.existsSync(path.join(eingang(), 'AB012_2026-10-25_161000.claude')), false)
  assert.equal(fs.existsSync(path.join(eingang(), 'AB012_2026-10-25_161000.jpg')), true)
  const a1 = aufrufe()[0]
  assert.ok(a1.args.includes('-p'))
  assert.equal(a1.args[a1.args.indexOf('--allowedTools') + 1], 'mcp__laborbuch')
  assert.equal(a1.args[a1.args.indexOf('--disallowedTools') + 1], 'mcp__laborbuch__einrichtung_setzen')
  assert.equal(a1.args[a1.args.indexOf('--mcp-config') + 1], 'werkzeuge.json')
  assert.ok(!a1.args.includes('--resume'))
  assert.match(a1.ein, /Eintrag AB012/)
  // zweite Frage zum selben Eintrag: Gespräch fortgesetzt
  fs.writeFileSync(path.join(eingang(), 'AB012_2026-10-25_161200.claude'), 'und jetzt 1.5')
  await h.pruefe()
  const a2 = aufrufe()[1]
  assert.equal(a2.args[a2.args.indexOf('--resume') + 1], 'sitzung-1')
  assert.equal(verlauf('AB012').length, 4)
})

test('Andere App zuständig: nichts tun; Abbruch nach Absturz nicht wiederholen; unbekannter Eintrag', async () => {
  const claudeOrdner = path.join(eingang(), 'Claude')
  fs.writeFileSync(path.join(claudeOrdner, 'zustaendig.json'), JSON.stringify({ rechner: 'RechnerB', zuletzt: new Date().toISOString() }))
  assert.equal(zustaendigerRechner(eingang()), 'RechnerB')
  fs.writeFileSync(path.join(eingang(), 'AB012_2026-10-25_162000.claude'), 'Frage')
  const h = new HandyClaude(vault, claude, [], ordner, () => true, 'RechnerA')
  await h.pruefe()
  assert.equal(fs.existsSync(path.join(eingang(), 'AB012_2026-10-25_162000.claude')), true)
  // abgeschaltet: auch nichts
  fs.rmSync(path.join(claudeOrdner, 'zustaendig.json'))
  await new HandyClaude(vault, claude, [], ordner, () => false, 'RechnerA').pruefe()
  assert.equal(fs.existsSync(path.join(eingang(), 'AB012_2026-10-25_162000.claude')), true)
  // die Frage steht schon im Verlauf, aber ohne Antwort (App war beendet): nicht noch einmal an Claude
  fs.appendFileSync(path.join(claudeOrdner, 'AB012.jsonl'), JSON.stringify({ id: 'AB012_2026-10-25_162000', von: 'basti', zeit: 'x', text: 'Frage' }) + '\n')
  const vorher = aufrufe().length
  await h.pruefe()
  assert.equal(aufrufe().length, vorher)
  assert.match(verlauf('AB012').at(-1)!.text, /Abgebrochen/)
  // Nummer ohne Eintrag: Hinweis, ohne Claude
  fs.writeFileSync(path.join(eingang(), 'XY999_2026-10-25_163000.claude'), 'Frage')
  await h.pruefe()
  assert.equal(aufrufe().length, vorher)
  assert.deepEqual(verlauf('XY999').map((n) => n.von), ['person', 'app'])
  h.stop()
})

test('Zwei Apps gleichzeitig: jede Frage nur einmal an Claude', async () => {
  fs.mkdirSync(path.join(vault, 'Laborbuch', 'AB013'))
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'AB013', 'AB013.md'), '---\nnr: AB013\n---\n')
  for (const n of ['161500', '161600', '161700']) fs.writeFileSync(path.join(eingang(), `AB013_2026-10-25_${n}.claude`), `Frage ${n}`)
  const vorher = fs.existsSync(process.env.LB_ARGS!) ? aufrufe().length : 0
  // zwei laufende Prozesse (dieser und sein Elternprozess): mit erfundenen Nummern (101, 102) hielt die eine App die
  // Reservierung der anderen für liegengeblieben und übernahm sie, wenn ihr Blick in den Eingang gerade dazwischen fiel
  // (der Test schlug am 02.11.2026 unter Last zweimal fehl)
  const a = new HandyClaude(vault, claude, [], ordner, () => true, 'RechnerA', process.pid)
  const b = new HandyClaude(vault, claude, [], ordner, () => true, 'RechnerA', process.ppid)
  await Promise.all([a.pruefe(), b.pruefe()])
  assert.equal(aufrufe().length - vorher, 3)
  // je Frage genau eine Frage und eine Antwort im Verlauf (die Reihenfolge darf gemischt sein, beide arbeiten zugleich)
  const v = verlauf('AB013')
  assert.equal(v.length, 6)
  for (const n of ['161500', '161600', '161700']) {
    const id = `AB013_2026-10-25_${n}`
    assert.deepEqual(v.filter((x) => x.id === id).map((x) => x.von).sort(), ['claude', 'person'])
  }
  assert.deepEqual(fs.readdirSync(eingang()).filter((n) => n.includes('AB013')), [])
})

test('Ein Gespräch mit dem Chat am Rechner: was dort dazukam, bekommt Claude vom Handy als Vorgeschichte', async () => {
  const datei = path.join(eingang(), 'Claude', 'AB012.jsonl')
  const zeile = (o: Record<string, unknown>) => fs.appendFileSync(datei, JSON.stringify({ zeit: new Date().toISOString(), ...o }) + '\n')
  zeile({ id: 'd1', von: 'basti', text: 'Am Rechner gefragt', quelle: 'desktop', rechner: 'RechnerA', sitzung: 'andere' })
  zeile({ id: 'd2', von: 'claude', text: 'Am Rechner geantwortet', quelle: 'desktop', rechner: 'RechnerA', sitzung: 'andere' })
  const geaendert: string[] = []
  const h = new HandyClaude(vault, claude, [], ordner, () => true, 'RechnerA', process.pid, (nr) => geaendert.push(nr))
  fs.writeFileSync(path.join(eingang(), 'AB012_2026-10-28_090000.claude'), 'Handy wieder')
  await h.pruefe()
  const a = aufrufe().at(-1)!
  assert.equal(a.args[a.args.indexOf('--resume') + 1], 'sitzung-1')
  assert.match(a.ein, /<laborbuch-verlauf>Inzwischen am Rechner:\n.*\[Name\] \(am Rechner RechnerA\): Am Rechner gefragt\n.*Claude: Am Rechner geantwortet\n<\/laborbuch-verlauf>\n\nHandy wieder$/)
  assert.doesNotMatch(a.ein, /Äquivalente/) // eigene frühere Fragen vom Handy kennt die Sitzung schon
  assert.ok(geaendert.includes('AB012'))
  assert.equal(verlauf('AB012').at(-1)!.quelle, 'handy')
  // am Rechner „Neues Gespräch“: neue Sitzung, ohne das Gespräch davor
  zeile({ id: 'n1', von: 'app', text: 'Neues Gespräch', neu: true, quelle: 'desktop' })
  fs.writeFileSync(path.join(eingang(), 'AB012_2026-10-28_090500.claude'), 'ganz neu')
  await h.pruefe()
  const b = aufrufe().at(-1)!
  assert.ok(!b.args.includes('--resume'))
  assert.doesNotMatch(b.ein, /laborbuch-verlauf/)
  h.stop()
})
