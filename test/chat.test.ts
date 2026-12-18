import { Schreibzugriff } from '../src/main/schreibzugriff.ts'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ClaudeChat, MAX_RUHEND } from '../src/main/chat.ts'
import { leseZeilen } from '../src/main/chatAblage.ts'
import type { ChatEreignis, ChatZustand } from '../src/shared/typen'

// Gespräche je Eintrag (erfundene Einträge). Statt Claude Code läuft ein kleines Ersatzprogramm, das stream-json
// spricht wie claude -p --input-format stream-json: es meldet die Sitzung, antwortet „Antwort auf: <letzte Zeile>“
// und hält Argumente und Eingabe fest.
let wurzel = ''
let vault = ''
let claude = ''
const ereignisse: ChatEreignis[] = []
const chats: ClaudeChat[] = []
before(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbchat-'))
  vault = path.join(wurzel, 'vault')
  for (const nr of ['AB012', 'AB013', 'AB014', 'AB015', 'AB016']) {
    fs.mkdirSync(path.join(vault, 'Laborbuch', nr), { recursive: true })
    fs.writeFileSync(path.join(vault, 'Laborbuch', nr, `${nr}.md`), `---\nnr: ${nr}\n---\n`)
  }
  fs.mkdirSync(path.join(vault, 'Laborbuch', 'Eingang'), { recursive: true })
  const js = path.join(wurzel, 'claude-ersatz.js')
  // Wie Claude Code 2.1.302 (am 02.11.2026 ausprobiert): Nachrichten kommen in eine Schlange; mit
  // --replay-user-messages meldet es jede gelesene zurück. Steht WERKZEUG in der Frage, gibt es einen Arbeitsschritt;
  // was währenddessen kommt, liest es danach im selben Zug. Bei LANGSAM schreibt es nur länger; was dann kommt, wird
  // eine eigene Runde nach dem Ende.
  fs.writeFileSync(
    js,
    String.raw`const fs = require('fs')
const args = process.argv.slice(2)
const i = args.indexOf('--resume')
const resume = i >= 0 ? args[i + 1] : null
const sid = resume && !args.includes('--fork-session') ? resume : 'sitzung-' + process.pid
const zurueck = args.includes('--replay-user-messages')
const raus = (a) => process.stdout.write(JSON.stringify(a) + '\n')
const schlange = []
let puffer = ''
let init = false
let beschaeftigt = false
const gelesen = (n) => zurueck && raus({ type: 'user', isReplay: true, message: { role: 'user', content: [{ type: 'text', text: n }] } })
function zug() {
  if (beschaeftigt || !schlange.length) return
  beschaeftigt = true
  const erste = schlange.shift()
  if (!init) raus({ type: 'system', subtype: 'init', session_id: sid, model: 'claude-opus-5-5' })
  init = true
  gelesen(erste)
  const texte = [erste]
  const ende = () => {
    raus({ type: 'assistant', uuid: 'u' + Math.random(), message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Antwort auf: ' + texte.map((x) => x.split('\n').pop()).join(' + ') }] } })
    raus({ type: 'result', subtype: 'success', result: 'ok', session_id: sid })
    beschaeftigt = false
    zug()
  }
  const bild = /BILD (\S+)/.exec(erste)
  if (bild) {
    raus({ type: 'assistant', uuid: 'b' + Math.random(), message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 'lesen1', name: 'Read', input: { file_path: bild[1] } }] } })
    raus({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'lesen1', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: fs.readFileSync(bild[1]).toString('base64') } }] }] } })
    ende()
  } else if (erste.includes('WERKZEUG')) {
    raus({ type: 'assistant', uuid: 'w' + Math.random(), message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 'werkzeug1', name: 'Bash', input: { command: 'sleep 1' } }] } })
    setTimeout(() => {
      raus({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'werkzeug1', content: 'fertig' }] } })
      while (schlange.length) {
        const n = schlange.shift()
        gelesen(n)
        texte.push(n)
      }
      ende()
    }, 400)
  } else if (erste.includes('LANGSAM')) setTimeout(ende, 400)
  else ende()
}
process.stdin.setEncoding('utf8')
process.stdin.on('data', (d) => {
  puffer += d
  let k
  while ((k = puffer.indexOf('\n')) >= 0) {
    const zeile = puffer.slice(0, k)
    puffer = puffer.slice(k + 1)
    if (!zeile.trim()) continue
    const m = JSON.parse(zeile)
    if (m.type !== 'user') continue
    const text = m.message.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n')
    fs.appendFileSync(process.env.LB_CHAT_ARGS, JSON.stringify({ args, text, pid: process.pid }) + '\n')
    schlange.push(text)
    zug()
  }
})
`
  )
  if (process.platform === 'win32') {
    claude = path.join(wurzel, 'claude.cmd')
    fs.writeFileSync(claude, `@node "${js}" %*\r\n`)
  } else {
    claude = path.join(wurzel, 'claude')
    fs.writeFileSync(claude, `#!/bin/sh\nexec node "${js}" "$@"\n`, { mode: 0o755 })
  }
  process.env.LB_CHAT_ARGS = path.join(wurzel, 'aufrufe.jsonl')
})
after(async () => {
  for (const c of chats) c.beenden()
  // die Ersatzprogramme laufen im Ordner; unter Windows erst nach ihrem Ende löschbar
  for (let i = 0; i < 20; i++) {
    try {
      fs.rmSync(wurzel, { recursive: true, force: true })
      return
    } catch {
      await new Promise((r) => setTimeout(r, 250))
    }
  }
})

function neuerChat(ordnerName: string, rechner: string): ClaudeChat {
  const ordner = path.join(wurzel, ordnerName)
  fs.mkdirSync(ordner, { recursive: true })
  const c = new ClaudeChat(claude, vault, ['--mcp-config', 'werkzeuge.json'], ordner, (e) => ereignisse.push(e), rechner)
  chats.push(c)
  return c
}
const ablage = (k: string) => {
  try {
    return leseZeilen(fs.readFileSync(path.join(vault, 'Laborbuch', 'Eingang', 'Claude', `${k}.jsonl`), 'utf8'))
  } catch {
    return []
  }
}
const aufrufe = () =>
  fs
    .readFileSync(process.env.LB_CHAT_ARGS!, 'utf8')
    .trim()
    .split('\n')
    .map((z) => JSON.parse(z) as { args: string[]; text: string; pid: number })
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

// senden und warten, bis die Antwort in der Ablage steht
async function frage(c: ClaudeChat, k: string, text: string): Promise<void> {
  const vorher = ablage(k).length
  const r = await c.sende(k, text, `Geöffnet in der Laborbuch-App: ${k}`, [])
  assert.equal(r, null)
  for (let i = 0; i < 200 && ablage(k).length < vorher + 2; i++) await pause(50)
  assert.equal(ablage(k).length, vorher + 2, `keine Antwort in ${k}`)
  // bis der Zug ganz zu Ende ist (unter Last dauerte das am 17.11.2026 länger als 2 s; aktualisiere() wartet bewusst,
  // solange ein Zug läuft, und der nächste Test fand dann kein „geladen“)
  for (let i = 0; i < 500 && c.laufende().includes(k); i++) await pause(20)
  assert.ok(!c.laufende().includes(k), `Zug in ${k} läuft noch`)
}

test('Gespräch je Eintrag: Frage und Antwort in der Ablage, Ereignisse mit Schlüssel, Zustand je Eintrag', async () => {
  const c = neuerChat('appA', 'RechnerA')
  await frage(c, 'AB012', 'erste Frage')
  const z = ablage('AB012')
  assert.deepEqual(z.map((x) => [x.von, x.quelle, x.rechner]), [
    ['person', 'desktop', 'RechnerA'],
    ['claude', 'desktop', 'RechnerA']
  ])
  assert.equal(z[1].text, 'Antwort auf: erste Frage')
  assert.match(z[1].sitzung ?? '', /^sitzung-\d+$/)
  const a = aufrufe()[0]
  assert.match(a.text, /^<laborbuch-kontext>Gespräch zum Eintrag AB012\. Geöffnet in der Laborbuch-App: AB012/)
  assert.doesNotMatch(a.text, /laborbuch-verlauf/)
  assert.equal(a.args[a.args.indexOf('--allowedTools') + 1], 'mcp__laborbuch')
  // Einstellungen ändern auch hier, aber nur nach Rückfrage (seit 18.12.2026; vorher gesperrt)
  assert.ok(!a.args.includes('--disallowedTools'))
  const fragen = JSON.parse(fs.readFileSync(a.args[a.args.indexOf('--settings') + 1], 'utf8'))
  assert.deepEqual(fragen, { permissions: { ask: ['mcp__laborbuch__einrichtung_setzen'] } })
  assert.ok(!a.args.includes('--resume'))
  assert.ok(ereignisse.some((e) => e.gespraech === 'AB012' && e.art === 'nachricht'))
  assert.equal(c.zustand('AB012').nachrichten.length, 2)
  // ein anderer Eintrag hat sein eigenes, leeres Gespräch
  assert.equal(c.zustand('AB013').nachrichten.length, 0)
  assert.equal(c.zustand('../x').gespraech, '_allgemein')
})

test('Frage vom Handy dazwischen: kommt als Vorgeschichte mit, eigene Zeilen nicht doppelt, Sitzung bleibt', async () => {
  const c = chats[0]
  const datei = path.join(vault, 'Laborbuch', 'Eingang', 'Claude', 'AB012.jsonl')
  fs.appendFileSync(datei, JSON.stringify({ id: 'AB012_h', von: 'basti', zeit: new Date().toISOString(), text: 'Handyfrage', quelle: 'handy' }) + '\n')
  fs.appendFileSync(datei, JSON.stringify({ id: 'AB012_h', von: 'claude', zeit: new Date().toISOString(), text: 'Handyantwort', quelle: 'handy' }) + '\n')
  // die App liest neu, sobald die Datei sich ändert; solange sie selbst noch eine Zeile schreibt, wartet sie damit
  // (unter Last kam das vor), deshalb wie bei der nächsten Änderung erneut fragen
  ereignisse.length = 0
  const findeGeladen = () => ereignisse.find((e) => e.art === 'geladen' && e.gespraech === 'AB012')
  for (let i = 0; i < 40 && !findeGeladen(); i++) {
    c.aktualisiere('AB012')
    if (!findeGeladen()) await pause(50)
  }
  const geladen = findeGeladen()
  assert.ok(geladen && geladen.art === 'geladen' && geladen.nachrichten.length === 4)
  assert.equal(geladen.nachrichten[2].quelle, 'handy')
  await frage(c, 'AB012', 'zweite Frage')
  const a = aufrufe().at(-1)!
  assert.match(a.text, /<laborbuch-verlauf>Inzwischen in diesem Gespräch:\n.*\[Name\] \(am Handy\): Handyfrage\n.*Claude: Handyantwort\n<\/laborbuch-verlauf>\n\nzweite Frage$/)
  assert.doesNotMatch(a.text, /erste Frage/)
  assert.equal(a.pid, aufrufe()[0].pid) // derselbe Claude Code läuft weiter
})

test('Neues Gespräch: Zeile neu, leer; das frühere geht in einem eigenen Reiter weiter; danach neue Sitzung ohne Vorgeschichte', async () => {
  const c = chats[0]
  await c.neu('AB012')
  assert.equal(c.zustand('AB012').nachrichten.length, 0)
  const z = ablage('AB012')
  assert.equal(z.at(-1)!.neu, true)
  const v = c.verlauf('AB012')
  assert.deepEqual(v.map((g) => [g.art, g.titel]), [['frueher', 'erste Frage']])
  // früheres Gespräch im Reiter AB012~2 fortsetzen (Wunsch vom 05.11.2026, vorher nur zum Lesen)
  const fort = (await c.oeffne('AB012~2', v[0].id)) as ChatZustand
  assert.equal(fort.gespraech, 'AB012~2')
  assert.equal(fort.nachrichten.length, 6)
  assert.equal(ablage('AB012~2').length, 6)
  assert.equal(c.zustand('AB012').nachrichten.length, 0) // das leere Gespräch bleibt leer
  assert.deepEqual(c.verlauf('AB012').filter((g) => g.art === 'frueher'), []) // nicht doppelt unter den früheren
  const pidVorher = aufrufe().at(-1)!.pid
  await frage(c, 'AB012', 'dritte Frage')
  const a = aufrufe().at(-1)!
  assert.ok(!a.args.includes('--resume'))
  assert.notEqual(a.pid, pidVorher)
  assert.doesNotMatch(a.text, /laborbuch-verlauf/)
  assert.equal(c.zustand('AB012').nachrichten.length, 2)
})

test('Anderer Rechner: ohne eigene Sitzung kommt das bisherige Gespräch als Vorgeschichte mit', async () => {
  const b = neuerChat('appB', 'RechnerB')
  assert.equal(b.zustand('AB012').nachrichten.length, 2) // sieht das Gespräch aus der Nextcloud
  await frage(b, 'AB012', 'vom Laptop')
  const a = aufrufe().at(-1)!
  assert.ok(!a.args.includes('--resume'))
  assert.match(a.text, /<laborbuch-verlauf>Bisheriges Gespräch:\n.*\[Name\] \(am Rechner RechnerA\): dritte Frage\n.*Claude: Antwort auf: dritte Frage\n<\/laborbuch-verlauf>/)
  assert.doesNotMatch(a.text, /erste Frage/) // das frühere Gespräch gehört nicht dazu
  // zurück am ersten Rechner: der hört vom Laptop
  await frage(chats[0], 'AB012', 'wieder am Rechner A')
  assert.match(aufrufe().at(-1)!.text, /Inzwischen in diesem Gespräch:\n.*\[Name\] \(am Rechner RechnerB\): vom Laptop\n.*Claude: Antwort auf: vom Laptop\n</)
})

test('Nach einem Neustart der App wird die Sitzung fortgesetzt', async () => {
  chats[0].beenden()
  const neu = neuerChat('appA', 'RechnerA')
  const s = (neu.zustand('AB012') as ChatZustand).sitzung
  assert.match(s ?? '', /^sitzung-\d+$/)
  await frage(neu, 'AB012', 'nach Neustart')
  const a = aufrufe().at(-1)!
  assert.equal(a.args[a.args.indexOf('--resume') + 1], s)
  assert.doesNotMatch(a.text, /laborbuch-verlauf/)
})

test(`Höchstens ${MAX_RUHEND} ruhende Claude Code; die übrigen setzen beim nächsten Senden fort`, async () => {
  const c = chats.at(-1)!
  for (const k of ['AB013', 'AB014', 'AB015', 'AB016', '_allgemein']) {
    await frage(c, k, `Frage zu ${k}`)
    assert.ok(c.prozesse() <= MAX_RUHEND, `${c.prozesse()} offen nach ${k}`)
  }
  const sitzungAB013 = ablage('AB013')[1].sitzung
  await frage(c, 'AB013', 'noch einmal')
  const a = aufrufe().at(-1)!
  assert.equal(a.args[a.args.indexOf('--resume') + 1], sitzungAB013)
  assert.match(fs.readdirSync(path.join(vault, 'Laborbuch', 'Eingang', 'Claude')).join(' '), /_allgemein\.jsonl/)
})

test('Nachtrag, während Claude arbeitet: geht gleich an Claude Code, steht als „wartet“ da, kommt in die Ablage, wo Claude ihn gelesen hat', async () => {
  const c = neuerChat('appNachtrag', 'RechnerN')
  const k = 'AB014'
  const vorher = ablage(k).length
  // 1. während eines Arbeitsschritts: Claude liest den Nachtrag danach, im selben Zug, eine Antwort auf beides
  assert.equal(await c.sende(k, 'erste WERKZEUG', 'Geöffnet: AB014', []), null)
  await pause(100)
  assert.ok(c.laufende().includes(k))
  assert.equal(await c.sende(k, 'Nachtrag eins', 'Geöffnet: AB014', []), null)
  const wartend = c.zustand(k).nachrichten.find((n) => n.bloecke.some((b) => b.art === 'text' && b.text === 'Nachtrag eins'))
  assert.equal(wartend?.wartet, true)
  for (let i = 0; i < 100 && (c.laufende().includes(k) || ablage(k).length < vorher + 4); i++) await pause(30)
  assert.ok(!c.laufende().includes(k))
  const a1 = aufrufe().filter((x) => x.text.endsWith('Nachtrag eins'))
  assert.equal(a1.length, 1)
  assert.match(a1[0].text, /^<laborbuch-kontext>Nachtrag, während du arbeitest\. Geöffnet: AB014/)
  assert.doesNotMatch(a1[0].text, /laborbuch-verlauf/)
  const z1 = ablage(k).slice(vorher)
  assert.deepEqual(
    z1.map((x) => `${x.von}: ${x.text}`),
    // Claudes Arbeitsschritt (ohne Text) vor dem Nachtrag, die Antwort danach
    ['person: erste WERKZEUG', 'claude: ', 'person: Nachtrag eins', 'claude: Antwort auf: erste WERKZEUG + Nachtrag eins']
  )
  // Werkzeug vor dem Nachtrag, der Text danach: im Chat in dieser Reihenfolge, nichts wartet mehr
  const n1 = c.zustand(k).nachrichten.slice(-3)
  assert.deepEqual(n1.map((n) => n.rolle + ':' + n.bloecke.map((b) => b.art).join()), ['claude:werkzeug', 'du:text', 'claude:text'])
  assert.ok(!c.zustand(k).nachrichten.some((n) => n.wartet))

  // 2. Claude schreibt nur noch: der Nachtrag wird eine eigene Runde nach dem Ende, „arbeitet“ bleibt so lange
  const v2 = ablage(k).length
  assert.equal(await c.sende(k, 'zweite LANGSAM', 'Geöffnet: AB014', []), null)
  await pause(100)
  assert.equal(await c.sende(k, 'Nachtrag zwei', 'Geöffnet: AB014', []), null)
  const fertigVorher = ereignisse.filter((e) => e.gespraech === k && e.art === 'fertig').length
  for (let i = 0; i < 100 && ablage(k).length < v2 + 4; i++) await pause(30)
  for (let i = 0; i < 100 && c.laufende().includes(k); i++) await pause(30)
  assert.deepEqual(
    ablage(k)
      .slice(v2)
      .map((x) => `${x.von}: ${x.text}`),
    ['person: zweite LANGSAM', 'claude: Antwort auf: zweite LANGSAM', 'person: Nachtrag zwei', 'claude: Antwort auf: Nachtrag zwei']
  )
  // zwischen den Runden kein „fertig“, erst am Schluss
  assert.equal(ereignisse.filter((e) => e.gespraech === k && e.art === 'fertig').length - fertigVorher, 1)
})

test('Bild, das Claude liest: sofort im Chat, nach der Antwort für den Chat aufgehoben (nicht im Eintrag), in der Ablage nur der Pfad', async () => {
  const c = neuerChat('appBild', 'RechnerB')
  const k = 'AB015'
  const png = path.join(wurzel, 'AB015_Spektrum.png')
  fs.writeFileSync(png, 'erfundenes Bild')
  const vorher = ablage(k).length
  assert.equal(await c.sende(k, `Sieh dir das an: BILD ${png}`, 'Geöffnet: AB015', []), null)
  for (let i = 0; i < 100 && ablage(k).length < vorher + 2; i++) await pause(30)
  const e = ereignisse.find((x) => x.gespraech === k && x.art === 'ergebnis' && x.werkzeugId === 'lesen1')
  assert.ok(e && e.art === 'ergebnis' && e.bild?.startsWith('data:image/png;base64,'))
  const z = ablage(k).at(-1)!
  const w = z.bloecke?.find((b) => b.art === 'werkzeug')
  assert.ok(w && w.art === 'werkzeug')
  assert.equal(w.bild, 'Laborbuch/_Claude-Bilder/AB015/AB015_Spektrum.png')
  assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', '_Claude-Bilder', 'AB015', 'AB015_Spektrum.png'), 'utf8'), 'erfundenes Bild')
  assert.ok(!fs.existsSync(path.join(vault, 'Laborbuch', 'AB015', 'Dateien', 'AB015_Spektrum.png')))
  assert.doesNotMatch(fs.readFileSync(path.join(vault, 'Laborbuch', 'Eingang', 'Claude', `${k}.jsonl`), 'utf8'), /base64/)
  // im Chat steht jetzt auch der Pfad
  const imChat = c.zustand(k).nachrichten.flatMap((n) => n.bloecke).find((b) => b.art === 'werkzeug' && b.id === 'lesen1')
  assert.ok(imChat && imChat.art === 'werkzeug' && imChat.bild === 'Laborbuch/_Claude-Bilder/AB015/AB015_Spektrum.png')
})

test('Eigenes Bild in der Nachricht: für den Chat aufgehoben, in der Ablage nur der Pfad, im Chat zu sehen', async () => {
  const c = neuerChat('appEigenesBild', 'RechnerB')
  const k = 'AB016'
  const vorher = ablage(k).length
  const bild = { typ: 'image/png', base64: Buffer.from('erfundenes Foto').toString('base64') }
  assert.equal(await c.sende(k, 'Was ist das?', 'Geöffnet: AB016', [bild]), null)
  for (let i = 0; i < 100 && ablage(k).length < vorher + 2; i++) await pause(30)
  const frage = ablage(k).find((z) => z.von === 'person' && z.text === 'Was ist das?')!
  assert.equal(frage.bilder, 1)
  assert.equal(frage.bildDateien?.length, 1)
  assert.match(frage.bildDateien![0], /^Laborbuch\/_Claude-Bilder\/AB016\/Eingefuegt_\d{4}-\d{2}-\d{2}\.png$/)
  assert.equal(fs.readFileSync(path.join(vault, ...frage.bildDateien![0].split('/')), 'utf8'), 'erfundenes Foto')
  assert.doesNotMatch(fs.readFileSync(path.join(vault, 'Laborbuch', 'Eingang', 'Claude', `${k}.jsonl`), 'utf8'), /base64/)
  const du = c.zustand(k).nachrichten.find((n) => n.id === frage.id)!
  assert.deepEqual(du.bildDateien, frage.bildDateien)
})

test('App beendet Claude Code mitten im Zug: was bis dahin da war, steht mit „Antwort abgebrochen“ im Gespräch', async () => {
  const c = neuerChat('appAbbruch', 'RechnerX')
  const k = 'AB016'
  const vorher = ablage(k).length
  assert.equal(await c.sende(k, 'lange WERKZEUG', 'Geöffnet: AB016', []), null)
  for (let i = 0; i < 100 && !c.zustand(k).nachrichten.some((n) => n.bloecke.some((b) => b.art === 'werkzeug')); i++) await pause(20)
  assert.ok(c.laufende().includes(k))
  c.beenden()
  const z = ablage(k).slice(vorher)
  const letzte = z[z.length - 1]
  assert.equal(letzte.von, 'claude')
  assert.match(letzte.text, /\*Antwort abgebrochen\.\*$/)
  assert.ok((letzte.bloecke ?? []).some((b) => b.art === 'werkzeug'), 'der begonnene Arbeitsschritt steht in der Zeile')
  assert.ok(!c.laufende().includes(k))
})

test('Die App schreibt selbst (neue Messdaten): Hinweis als Zeile der App, Claude bekommt den Auftrag und antwortet', async () => {
  const c = neuerChat('appWarten', 'RechnerW')
  const k = 'AB015'
  const vorher = ablage(k).length
  assert.equal(await c.sendeApp(k, 'Neue Messdaten: MS Data/AB015_LCMS.zip. Claude wertet sie aus.', 'Die Messdaten sind da. Dein Auftrag: auswerten'), null)
  for (let i = 0; i < 200 && ablage(k).length < vorher + 2; i++) await pause(50)
  const neu = ablage(k).slice(vorher)
  assert.equal(neu[0].von, 'app')
  assert.equal(neu[0].text, 'Neue Messdaten: MS Data/AB015_LCMS.zip. Claude wertet sie aus.')
  assert.equal(neu[1].von, 'claude')
  const a = aufrufe().at(-1)!
  assert.match(a.text, /Diese Nachricht schreibt die App selbst, nicht \[Name\]/)
  assert.match(a.text, /Dein Auftrag: auswerten$/)
  // im Chat steht der Hinweis, nicht der Auftrag
  const n = c.zustand(k).nachrichten.find((x) => x.id === neu[0].id)!
  assert.equal(n.rolle, 'claude')
  assert.deepEqual(n.bloecke, [{ art: 'text', text: '*Neue Messdaten: MS Data/AB015_LCMS.zip. Claude wertet sie aus.*' }])
  // nur ein Vermerk: Claude startet nicht
  for (let i = 0; i < 100 && c.laufende().includes(k); i++) await pause(20)
  const zahl = aufrufe().length
  await c.vermerkeApp(k, 'Gewartet bis gestern, aber es kamen keine neuen Messdaten.')
  await pause(100)
  assert.equal(aufrufe().length, zahl)
  assert.equal(ablage(k).at(-1)!.von, 'app')
})

// Auswertung der Chats vom 19.11.2026, Fund C 4.1: ändert die Person den Eintrag nach Claudes Antwort, sagt das der
// Kontext der nächsten Nachricht
test('Kontext: was die Person seit der letzten Antwort am Eintrag geändert hat', async () => {
  fs.mkdirSync(path.join(vault, 'Laborbuch'), { recursive: true })
  const s = new Schreibzugriff(vault, () => 'AB')
  assert.ok('ordner' in (await s.neu({ nr: 'AB030', datum: '2026-11-23', projekt: 'Projekt A', titel: 'Kontext' })))
  const c = neuerChat('appK', 'RechnerK')
  await frage(c, 'AB030', 'erste Frage zu AB030')
  const e = (await s.lade('AB030'))!
  await s.speichere('AB030', e.stempel, [{ art: 'setze', pfad: ['titel'], wert: 'Kontext, geändert' }])
  await frage(c, 'AB030', 'zweite Frage zu AB030')
  await frage(c, 'AB030', 'dritte Frage zu AB030')
  const texte = aufrufe().map((a) => a.text).filter((x) => /Frage zu AB030/.test(x))
  assert.equal(texte.length, 3)
  assert.doesNotMatch(texte[0], /Seit deiner letzten Antwort/)
  assert.match(texte[1], /Seit deiner letzten Antwort hat .* im Eintrag geändert: Kopf\./)
  // einmal gesagt; ohne neue Änderung beim nächsten Mal nicht mehr
  assert.doesNotMatch(texte[2], /Seit deiner letzten Antwort/)
})
