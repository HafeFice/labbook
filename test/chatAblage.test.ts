import { test } from 'node:test'
import assert from 'node:assert/strict'
import { abschnitte, aktuell, alsNachrichten, gueltigerSchluessel, kuerzeBloecke, leseZeilen, nachholen, titelVon, verlaufText, type AblageZeile } from '../src/main/chatAblage.ts'

// Gespräche je Eintrag in der Ablage (erfundene Zeilen)
const z = (id: string, von: AblageZeile['von'], text: string, mehr: Partial<AblageZeile> = {}): AblageZeile => ({ id, von, zeit: '2026-10-28T09:00:00.000Z', text, ...mehr })

test('Schlüssel: Ordner eines Eintrags wie in der App oder _allgemein, nichts mit Pfadzeichen', () => {
  for (const s of ['ST201', 'XY009', 'AB012', 'AB-310', 'Probe7', 'Versuch_1', '_allgemein']) assert.equal(gueltigerSchluessel(s), true, s)
  for (const s of ['', '.', '..', 'AB012/..', 'AB012\\x', '_Werkzeuge', 'a.', 'x'.repeat(41), 7]) assert.equal(gueltigerSchluessel(s), false, String(s))
})

test('Zeilen lesen: halbe und fremde Zeilen fallen weg', () => {
  const text = [JSON.stringify(z('a', 'basti', 'Frage')), '{"id":"b","von":"claude","te', JSON.stringify({ id: 'c', von: 'jemand', text: 'x' }), '', JSON.stringify(z('d', 'claude', 'Antwort'))].join('\r\n')
  assert.deepEqual(leseZeilen(text).map((x) => x.id), ['a', 'd'])
})

test('Abschnitte an „Neues Gespräch“; das laufende ist das letzte', () => {
  const zeilen = [z('1', 'basti', 'erste'), z('2', 'claude', 'eins'), z('n1', 'app', 'Neues Gespräch', { neu: true }), z('3', 'basti', 'zweite')]
  const a = abschnitte(zeilen)
  assert.deepEqual(a.map((x) => [x.start, x.zeilen.map((y) => y.id)]), [
    ['', ['1', '2']],
    ['n1', ['3']]
  ])
  assert.equal(aktuell(zeilen).start, 'n1')
  assert.equal(aktuell([]).start, '')
  assert.equal(titelVon(a[0].zeilen), 'erste')
})

test('Als Chat: Handy-Fragen markiert, Werkzeuge der Antwort bleiben, Meldung der App kursiv', () => {
  const n = alsNachrichten([
    z('1', 'basti', 'vom Handy'),
    z('2', 'basti', 'am Rechner', { quelle: 'desktop', bilder: 2 }),
    z('3', 'claude', 'Text', { bloecke: [{ art: 'werkzeug', id: 'w', name: 'mcp__laborbuch__wert_setzen', eingabe: {} }, { art: 'text', text: 'Text' }] }),
    z('4', 'app', 'Abgebrochen')
  ])
  assert.equal(n[0].quelle, 'handy')
  assert.equal(n[1].quelle, undefined)
  assert.equal(n[1].bilder, 2)
  assert.equal(n[2].bloecke.length, 2)
  assert.deepEqual(n[3].bloecke, [{ art: 'text', text: '*Abgebrochen*' }])
})

test('Nachholen: nach „gesehen“, ohne die eigene Sitzung; nach neuem Gespräch alles darin', () => {
  const zeilen = [
    z('1', 'basti', 'a', { quelle: 'desktop', sitzung: 'S1' }),
    z('2', 'claude', 'b', { quelle: 'desktop', sitzung: 'S1' }),
    z('h', 'basti', 'vom Handy'),
    z('h', 'claude', 'Antwort fürs Handy'),
    z('3', 'claude', 'eigene', { quelle: 'desktop', sitzung: 'S1' })
  ]
  assert.deepEqual(nachholen(zeilen, '1', 'S1').map((x) => x.text), ['vom Handy', 'Antwort fürs Handy'])
  assert.deepEqual(nachholen(zeilen, null, 'S2').map((x) => x.text), ['a', 'b', 'vom Handy', 'Antwort fürs Handy', 'eigene'])
  const danach = [...zeilen, z('n', 'app', 'Neues Gespräch', { neu: true }), z('4', 'basti', 'neu', { quelle: 'desktop', rechner: 'B' })]
  assert.deepEqual(nachholen(danach, '1', 'S1').map((x) => x.text), ['neu'])
})

test('Vorgeschichte für Claude: wer wo, jüngste zuerst behalten', () => {
  const zeilen = [z('1', 'basti', 'alt '.repeat(50), { quelle: 'desktop', rechner: 'LAPTOP' }), z('2', 'basti', 'Handyfrage'), z('3', 'claude', 'Antwort', { bilder: 1 })]
  const t = verlaufText(zeilen, 100000, 'Anna')
  assert.match(t, /Anna \(am Rechner LAPTOP\): alt/)
  assert.match(t, /Anna \(am Handy\): Handyfrage/)
  assert.match(t, /Claude: Antwort \(1 Bild\)/)
  const kurz = verlaufText(zeilen, 80)
  assert.match(kurz, /^\[… ältere Nachrichten weggelassen\]/)
  assert.match(kurz, /Antwort/)
  assert.doesNotMatch(kurz, /alt alt/)
})

test('Werkzeuge für die Ablage gekürzt, Text bleibt', () => {
  const lang = 'x'.repeat(3000)
  const b = kuerzeBloecke([
    { art: 'text', text: lang },
    { art: 'werkzeug', id: 'w', name: 'n', eingabe: { text: lang, liste: [lang] }, ergebnis: lang }
  ])
  assert.equal((b[0] as { text: string }).text.length, 3000)
  const w = b[1] as { eingabe: { text: string; liste: string[] }; ergebnis: string }
  assert.ok(w.eingabe.text.length < 510 && w.eingabe.liste[0].length < 510)
  assert.ok(w.ergebnis.length < 1510)
})
