import { mitNamensHinweis, OHNE_NAMEN } from '../src/shared/person.ts'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { findeImText, haengeAnAbschnitt, verweisEinfuegen } from '../src/shared/gedaechtnis.ts'
import { aendereImGedaechtnis, konfliktkopieErledigt, leseNotiz, anweisungsDatei, chatAnleitung, notizPfad, projektHinweis, projektSeite, sucheGedaechtnis, trageInsGedaechtnis, trefferText } from '../src/main/gedaechtnis.ts'
import { gedaechtnisNetz } from '../src/main/uebersicht.ts'
import { Schreibzugriff } from '../src/main/schreibzugriff.ts'

test('Gedächtnis: Block ans Ende eines Abschnitts, sonst ans Ende; Unterabschnitte gehören dazu, Code zählt nicht', () => {
  const notiz = '---\ntitel: x\n---\n# Alpha\n\n## Ansätze\n\nZeile 1\n\n### Einzeln\n\nmehr\n\n## Offen\n\n```\n## Ansätze\n```\n'
  assert.equal(
    haengeAnAbschnitt(notiz, 'NEU', 'Ansätze'),
    '---\ntitel: x\n---\n# Alpha\n\n## Ansätze\n\nZeile 1\n\n### Einzeln\n\nmehr\n\nNEU\n\n## Offen\n\n```\n## Ansätze\n```\n'
  )
  assert.equal(haengeAnAbschnitt('# A\n\nText\n\n\n', 'NEU'), '# A\n\nText\n\nNEU\n')
  assert.equal(haengeAnAbschnitt(notiz, 'NEU', '## offen'), notiz + '\nNEU\n')
  const f = haengeAnAbschnitt(notiz, 'NEU', 'Gibt es nicht')
  assert.ok(typeof f !== 'string' && /Ansätze/.test(f.fehler) && /Offen/.test(f.fehler))
  assert.ok(!/[^\r]\n/.test(String(haengeAnAbschnitt('# A\r\n\r\nText\r\n', 'NEU'))))
})

test('Gedächtnis: Verweis im Eintrag unter ## Claude, vor den Karten, einmal', () => {
  const mit = '# ST301\n\n## Analytik\n\nx\n\n## Claude\n\n### Karte\n*Frage*\n\nText\n\n## Dateien\n'
  const a = verweisEinfuegen(mit, 'Alpha_Notizen/Methoden', 'Methoden')
  assert.equal(a, '# ST301\n\n## Analytik\n\nx\n\n## Claude\n\nIm Gedächtnis: [[Alpha_Notizen/Methoden|Methoden]]\n\n### Karte\n*Frage*\n\nText\n\n## Dateien\n')
  const b = verweisEinfuegen(a, 'Gemeinsam/Methoden', 'Methoden')
  assert.match(b, /^Im Gedächtnis: \[\[Alpha_Notizen\/Methoden\|Methoden\]\], \[\[Gemeinsam\/Methoden\|Methoden\]\]$/m)
  assert.equal(verweisEinfuegen(b, 'Gemeinsam/Methoden', 'Methoden'), b)
  assert.equal(verweisEinfuegen('# ST301\n\n## Dateien\n\n- a.png\n', 'X/Y', 'Y'), '# ST301\n\n## Claude\n\nIm Gedächtnis: [[X/Y|Y]]\n\n## Dateien\n\n- a.png\n')
  assert.equal(verweisEinfuegen('# ST301\n', 'X/Y', 'Y'), '# ST301\n\n## Claude\n\nIm Gedächtnis: [[X/Y|Y]]\n')
})

test('Gedächtnis: Fundstelle im Text, tiefgestellte Ziffern wie normale, alle Wörter müssen vorkommen', () => {
  assert.deepEqual(findeImText('a\nVeresterung mit H₂SO₄ bei 65 °C\nb', 'h2so4'), { zeile: 2, ausschnitt: 'Veresterung mit H₂SO₄ bei 65 °C' })
  assert.equal(findeImText('Benzoesäure mit Thionylchlorid', 'Benzoesäure Pyridin'), null)
  assert.equal(findeImText('', 'x'), null)
})

let wurzel = ''
let vault = ''
const ENTRY = (nr: string, projekt: string, titel: string, stoff: string) =>
  `---\nformat: 2\ntyp: ansatz\nnr: ${nr}\ndatum: 2026-09-03\nprojekt: ${projekt}\ntitel: "${titel}"\nansaetze:\n  - id: A\n    stoffe:\n      - name: ${stoff}\n        rolle: edukt\n    produkte:\n      - id: ${nr}\n---\n# ${nr} · ${titel}\n\n## Claude\n\n### Alt\n*Frage · 01.10.2026 · x*\n\nText\n`

before(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbgedaechtnis-'))
  vault = path.join(wurzel, 'Claude')
  fs.mkdirSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch'), { recursive: true })
  fs.writeFileSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch', 'data.json'), JSON.stringify({ projekte: [{ name: 'Alpha', farbe: '#643779' }, { name: 'Projekt B', farbe: '#0E2841', gedaechtnis: 'Gemeinsam/B.md' }, { name: 'Ohne', farbe: '#111111' }] }))
  for (const [nr, p, t, s] of [
    ['ST201', 'Alpha', 'Amidkupplung mit Hünig-Base, 5 g Einsatz', 'Hünig-Base'],
    ['PROBE7', 'Ohne', 'Jetzt auch mit Titel 2', 'DIPEA']
  ]) {
    fs.mkdirSync(path.join(vault, 'Laborbuch', nr), { recursive: true })
    fs.writeFileSync(path.join(vault, 'Laborbuch', nr, `${nr}.md`), ENTRY(nr, p, t, s))
  }
  fs.mkdirSync(path.join(vault, 'Alpha_Notizen'))
  fs.writeFileSync(path.join(vault, 'Alpha_Notizen', 'PROJECT_STATE.md'), '# Alpha\n\n## Ansätze\n\n| ST200 | Veresterung |\n\n## Offen\n\n- nichts\n')
  fs.writeFileSync(path.join(vault, 'Alpha_Notizen', 'Protokoll.md'), '# Protokoll\n\nIn [[ST201]] hast du mit Hünig-Base 82 % Amid bekommen.\n')
  fs.mkdirSync(path.join(vault, 'Gemeinsam'))
  fs.writeFileSync(path.join(vault, 'Gemeinsam', 'B.md'), '# B\n')
  fs.mkdirSync(path.join(vault, 'Laborbuch', '_Werkzeuge'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Laborbuch', '_Werkzeuge', 'Hünig-Base.md'), 'Hünig-Base im Werkzeugordner')
  fs.writeFileSync(path.join(vault, 'Claude_Science_Kontext.md'), '# Kontext\n\nIch bin Chemiker.\n')
  fs.writeFileSync(path.join(vault, 'INDEX.md'), '# INDEX\n\n- `Alpha_Notizen/PROJECT_STATE.md`\n')
})

after(() => fs.rmSync(wurzel, { recursive: true, force: true }))

test('Gedächtnis: Anweisung, Projektseite (ausdrücklich, sonst Ordner wie das Projekt) und Hinweis zum Eintrag', () => {
  assert.equal(anweisungsDatei(vault), 'Claude_Science_Kontext.md')
  assert.equal(projektSeite(vault, 'Alpha'), 'Alpha_Notizen/PROJECT_STATE.md')
  assert.equal(projektSeite(vault, 'Projekt B'), 'Gemeinsam/B.md')
  assert.equal(projektSeite(vault, 'Ohne'), null)
  assert.match(projektHinweis(vault, 'ST201'), /Gedächtnis des Projekts Alpha: Alpha_Notizen\/PROJECT_STATE\.md/)
  assert.match(projektHinweis(vault, 'PROBE7'), /keine Startseite/)
  fs.writeFileSync(path.join(vault, 'Alpha_Notizen', 'AKTUELL.md'), '# Aktuell\n')
  assert.equal(projektSeite(vault, 'Alpha'), 'Alpha_Notizen/AKTUELL.md')
  fs.unlinkSync(path.join(vault, 'Alpha_Notizen', 'AKTUELL.md'))
  const a = chatAnleitung(vault, 'Chatfenster.')
  // die festen Texte bringt der Aufrufer mit (Oberfläche und mitgelieferte Anleitung), dann Anweisungen und INDEX.md
  assert.ok(a.startsWith('Hinweis: „[Name]“ steht in diesen Texten für die Person'))
  assert.ok(a.includes('\n\nChatfenster.\n\n<anweisungen-der-person'))
  assert.match(a, /<anweisungen-der-person datei="Claude_Science_Kontext.md">\n# Kontext\n\nIch bin Chemiker.\n<\/anweisungen-der-person>/)
  assert.match(a, /<gedaechtnis-einstieg datei="INDEX.md">/)
})

test('Gedächtnis: Suche mit mehreren Namen findet den früheren Eintrag und die Notiz, nicht den Werkzeugordner', () => {
  const t = sucheGedaechtnis(vault, ['DIPEA', 'Hünig-Base'])
  assert.deepEqual(t.eintraege.map((e) => e.nr).sort(), ['PROBE7', 'ST201'])
  assert.deepEqual(t.eintraege.find((e) => e.nr === 'ST201')!.begriffe, ['Hünig-Base'])
  assert.deepEqual(t.notizen.map((n) => n.pfad), ['Alpha_Notizen/Protokoll.md'])
  assert.equal(t.notizen[0].zeile, 3)
  const text = trefferText(t)
  assert.match(text, /ST201 · 2026-09-03 · Alpha · Amidkupplung mit Hünig-Base/)
  assert.match(text, /Alpha_Notizen\/Protokoll\.md:3/)
  assert.deepEqual(sucheGedaechtnis(vault, ['Hünig-Base'], { bereich: 'notizen' }).eintraege, [])
  assert.match(trefferText(sucheGedaechtnis(vault, ['gibtesnicht'])), /Nichts gefunden/)
})

test('Gedächtnis: Eintragen mit Datum, Herkunft und Verweis in beide Richtungen; Laborbuch, Anweisungen und Ausbrüche gesperrt', async () => {
  const geaendert: string[] = []
  const r = await trageInsGedaechtnis(
    vault,
    { datei: 'Alpha_Notizen/PROJECT_STATE.md', abschnitt: 'Ansätze', text: '| ST201 | Amidkupplung mit Hünig-Base |', herkunft: 'gemessen, aus dem Laborbuch', eintrag: 'ST201' },
    (o) => geaendert.push(o)
  )
  assert.match(r, /Eingetragen in Alpha_Notizen\/PROJECT_STATE\.md \(Abschnitt Ansätze\), Verweis darauf unter ## Claude in ST201/)
  const notiz = fs.readFileSync(path.join(vault, 'Alpha_Notizen', 'PROJECT_STATE.md'), 'utf8')
  assert.match(notiz, /\| ST200 \| Veresterung \|\n\n\| ST201 \| Amidkupplung mit Hünig-Base \|\n\*Claude, \d\d\.\d\d\.\d{4}, gemessen, aus dem Laborbuch \(\[\[ST201\]\]\)\*\n\n## Offen/)
  const eintrag = fs.readFileSync(path.join(vault, 'Laborbuch', 'ST201', 'ST201.md'), 'utf8')
  assert.match(eintrag, /## Claude\n\nIm Gedächtnis: \[\[Alpha_Notizen\/PROJECT_STATE\|PROJECT_STATE\]\]\n\n### Alt/)
  assert.deepEqual(geaendert, ['ST201'])
  // zweites Mal: kein doppelter Verweis
  await trageInsGedaechtnis(vault, { datei: 'Alpha_Notizen/PROJECT_STATE.md', text: 'Noch etwas.', herkunft: 'vermutet', eintrag: 'ST201' })
  assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST201', 'ST201.md'), 'utf8').split('Alpha_Notizen/PROJECT_STATE').length, 2)
  // neue Notiz in einem vorhandenen Ordner bekommt einen Titel
  await trageInsGedaechtnis(vault, { datei: 'Gemeinsam/Methoden.md', text: 'Amidkupplung mit Hünig-Base: [[ST201]].', herkunft: 'gemessen' })
  assert.match(fs.readFileSync(path.join(vault, 'Gemeinsam', 'Methoden.md'), 'utf8'), /^# Methoden\n\nAmidkupplung/)
  for (const [datei, muster] of [
    ['Laborbuch/ST201/ST201.md', /Laborbuch-Werkzeugen/],
    ['Claude_Science_Kontext.md', /\[Name\]s Anweisungen/],
    ['../draussen.md', /hinaus/],
    ['Neu/Ordner.md', /gibt es nicht/],
    ['Alpha_Notizen/bild.png', /Markdown/]
  ] as const) {
    await assert.rejects(trageInsGedaechtnis(vault, { datei, text: 'x', herkunft: 'y' }), muster)
  }
  await assert.rejects(trageInsGedaechtnis(vault, { datei: 'Gemeinsam/B.md', text: 'x', herkunft: '' }), /herkunft/)
  await assert.rejects(trageInsGedaechtnis(vault, { datei: 'Gemeinsam/B.md', text: 'x', herkunft: 'y', abschnitt: 'Fehlt' }), /Abschnitt "Fehlt"/)
  assert.ok('fehler' in notizPfad(vault, 'CLAUDE.md'))
})

test('Gedächtnis: erwähnte Einträge bekommen einen Verweis in der Herkunftszeile, der Text bleibt', async () => {
  await trageInsGedaechtnis(vault, { datei: 'Gemeinsam/B.md', text: 'Wie in ST201 und probe7, aber nicht ST2010.', herkunft: 'gemessen, aus ST201' })
  const t = fs.readFileSync(path.join(vault, 'Gemeinsam', 'B.md'), 'utf8')
  assert.match(t, /Wie in ST201 und probe7, aber nicht ST2010\.\n\*Claude, [\d.]+, gemessen, aus ST201 \(\[\[ST201\]\], \[\[PROBE7\]\]\)\*/)
})

test('Gedächtnis: Stelle korrigieren, alter Wortlaut bleibt mit Datum und Grund sichtbar, hinter Absatz oder Tabelle', async () => {
  const datei = path.join(vault, 'Gemeinsam', 'K.md')
  fs.writeFileSync(datei, '# K\n\nDie Spaltung kommt sicher von Ethylen.\nZweite Zeile.\n\n| a | b |\n| 1 | 2 |\n\nEnde\n')
  assert.match(await aendereImGedaechtnis(vault, { datei: 'Gemeinsam/K.md', alt: 'kommt sicher von Ethylen', neu: 'kommt vermutlich von Ethylen', grund: 'Hypothese, nicht belegt' }), /korrigiert/)
  assert.match(fs.readFileSync(datei, 'utf8'), /^# K\n\nDie Spaltung kommt vermutlich von Ethylen\.\nZweite Zeile\.\n\*Claude, korrigiert am [\d.]+: Hypothese, nicht belegt\. Vorher stand: „kommt sicher von Ethylen“\*\n\n\| a/)
  await aendereImGedaechtnis(vault, { datei: 'Gemeinsam/K.md', alt: '| 1 | 2 |', neu: '| 1 | 3 |', grund: 'Tippfehler' })
  assert.match(fs.readFileSync(datei, 'utf8'), /\| a \| b \|\n\| 1 \| 3 \|\n\*Claude, korrigiert am [\d.]+: Tippfehler\. Vorher stand: „\| 1 \| 2 \|“\*\n\nEnde\n$/)
  await aendereImGedaechtnis(vault, { datei: 'Gemeinsam/K.md', alt: 'Ende', neu: '', grund: 'überholt' })
  assert.match(fs.readFileSync(datei, 'utf8'), /\*Claude, korrigiert am [\d.]+: überholt\. Vorher stand: „Ende“\*\n$/)
  await assert.rejects(aendereImGedaechtnis(vault, { datei: 'Gemeinsam/K.md', alt: 'Claude', neu: 'x', grund: 'y' }), /-mal/)
  await assert.rejects(aendereImGedaechtnis(vault, { datei: 'Gemeinsam/K.md', alt: 'gibt es nicht', neu: 'x', grund: 'y' }), /steht so nicht/)
  await assert.rejects(aendereImGedaechtnis(vault, { datei: 'Gemeinsam/K.md', alt: 'Zweite Zeile', neu: 'x', grund: '' }), /grund/)
  await assert.rejects(aendereImGedaechtnis(vault, { datei: 'Laborbuch/ST201/ST201.md', alt: 'x', neu: 'y', grund: 'z' }), /Laborbuch-Werkzeugen/)
})

test('Gedächtnis: Konfliktkopien der Nextcloud werden gemeldet, nicht durchsucht, und lassen sich beiseitelegen', async () => {
  const kopie = path.join(vault, 'Gemeinsam', 'B (conflicted copy 2026-10-25 120000).md')
  fs.writeFileSync(kopie, '# B\n\nNur in der Kopie: Hünig-Base.\n')
  const t = sucheGedaechtnis(vault, ['Hünig-Base'])
  assert.deepEqual(t.konfliktkopien, ['Gemeinsam/B (conflicted copy 2026-10-25 120000).md'])
  assert.ok(!t.notizen.some((n) => n.pfad.includes('conflicted')))
  assert.match(trefferText(t), /Konfliktkopien der Nextcloud/)
  assert.match(await trageInsGedaechtnis(vault, { datei: 'Gemeinsam/B.md', text: 'Übernommen.', herkunft: 'entschieden' }), /Konfliktkopie der Nextcloud/)
  assert.throws(() => konfliktkopieErledigt(vault, 'Gemeinsam/B.md'), /keine Konfliktkopie/)
  assert.match(konfliktkopieErledigt(vault, 'Gemeinsam/B (conflicted copy 2026-10-25 120000).md'), /_Werkzeuge\/Konfliktkopien_erledigt\/\d{4}-\d\d-\d\d\/Gemeinsam__B \(conflicted/)
  assert.ok(!fs.existsSync(kopie))
  assert.deepEqual(sucheGedaechtnis(vault, ['x']).konfliktkopien, [])
})

test('Gedächtnis: Notiz lesen, ganz oder Zeilen, nur .md im Ordner', () => {
  assert.equal(leseNotiz(vault, 'INDEX.md'), 'INDEX.md, Zeilen 1 bis 4 von 4\n\n# INDEX\n\n- `Alpha_Notizen/PROJECT_STATE.md`\n')
  assert.match(leseNotiz(vault, 'Nextcloud\\Claude\\Alpha_Notizen\\Protokoll.md', 3, 3), /^Alpha_Notizen\/Protokoll\.md, Zeilen 3 bis 3 von 4 \(weiter mit von\)\n\nIn \[\[ST201\]\]/)
  // ganzer Pfad im eigenen Laborbuch-Ordner, wie Claude ihn bei einem Laborbuch außerhalb der Nextcloud nennt
  assert.match(leseNotiz(vault, path.join(vault, 'Alpha_Notizen', 'Protokoll.md'), 3, 3), /^Alpha_Notizen\/Protokoll\.md, Zeilen 3 bis 3/)
  assert.throws(() => leseNotiz(vault, '../draussen.md'), /gibt es nicht/)
  assert.throws(() => leseNotiz(vault, '.obsidian/plugins/laborbuch/data.md'), /gesperrt/)
  assert.throws(() => leseNotiz(vault, 'Gemeinsam/bild.png'), /Notizen/)
})

test('Gedächtnis-Netz: jeder Eintrag der Liste zählt zum Laborbuch, auch PROBE7', () => {
  const netz = gedaechtnisNetz(vault)
  assert.ok(!netz.knoten.some((k) => k.pfad.startsWith('Laborbuch/PROBE7')))
  assert.equal(netz.knoten.find((k) => k.pfad === 'Laborbuch/Einträge')?.anzahl, 2)
  assert.ok(netz.kanten.some((k) => k.von === 'Alpha_Notizen/Protokoll.md' && k.nach === 'Laborbuch/Einträge'))
})

test('Gedächtnis über die Werkzeuge: Suchen und Eintragen sind für Claude da', async () => {
  const { laborbuchWerkzeuge, antwortText } = await import('../src/main/werkzeuge.ts')
  const w = laborbuchWerkzeuge(vault, new Schreibzugriff(vault), () => undefined)
  const suchen = w.find((x) => x.name === 'gedaechtnis_suchen')!
  assert.match(antwortText(await suchen.ausfuehren({ begriffe: ['Hünig-Base'] })), /ST201/)
  await assert.rejects(suchen.ausfuehren({ begriffe: [] }), /begriffe/)
  const eintragen = w.find((x) => x.name === 'gedaechtnis_eintragen')!
  assert.match(antwortText(await eintragen.ausfuehren({ datei: 'Gemeinsam/B.md', text: 'Lehre.', herkunft: 'entschieden' })), /Eingetragen in Gemeinsam\/B\.md/)
})

test('ohne Namen in der Einrichtung: Hinweis für Claude, was der Platzhalter „[Name]“ bedeutet', () => {
  assert.match(mitNamensHinweis('[Name] sieht deine Antworten.', null), /^Hinweis: „\[Name\]“ steht in diesen Texten für die Person/)
  assert.equal(mitNamensHinweis('Text', 'Anna'), 'Text')
  assert.equal(mitNamensHinweis('Text', '  '), `${OHNE_NAMEN}\n\nText`)
})
