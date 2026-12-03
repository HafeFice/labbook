// Ansatz entfernen mit seiner Beschreibung und seinen Bildern (seit 10.11.2026): die Rechnung am Text der Notiz
// (ohneAnsatz) und das Schreiben mit Papierkorb (Schreibzugriff.ansatzEntfernen). Nummern erfunden.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ohneAnsatz } from '../src/main/ansatzEntfernen.ts'
import { kopfWerte, zerlegeNotiz } from '../src/main/kopfAendern.ts'
import { Schreibzugriff } from '../src/main/schreibzugriff.ts'
import { ansatzAbgang } from '../src/shared/ansatzInhalt.ts'
import { beschreibungAus } from '../src/shared/beschreibung.ts'
import type { Eintrag } from '../src/shared/typen'

const notiz = (nr: string) =>
  [
    '---',
    'format: 2',
    `nr: ${nr}`,
    'datum: 2026-11-10',
    'projekt: Projekt A',
    'titel: "Veresterung"',
    'ansaetze:',
    '  - id: A',
    '    stoffe:',
    '      - name: Benzoesäure',
    '        rolle: edukt',
    '    produkte:',
    `      - id: ${nr}-A`,
    '  - id: B',
    '    beschreibung: "Zweiter Versuch bei 0 °C.\\n\\n![[b_dc.png]]"',
    '    stoffe:',
    '      - name: Benzoesäure',
    '        rolle: edukt',
    '      - name: Methanol',
    '        rolle: reagenz',
    '    produkte:',
    `      - id: ${nr}-B`,
    'bilder:',
    '  - datei: Dateien/b_dc.png',
    '    ansatz: B',
    '    unterschrift: DC nach 2 h',
    '  - datei: Dateien/b_foto.png',
    '    ansatz: B',
    '  - datei: Dateien/b_karte.png',
    '    ansatz: B',
    'bildfolge:',
    '  - Dateien/b_foto.png',
    '  - Dateien/a_foto.png',
    'daten:',
    `  - pfad: NMR/${nr}_A`,
    `    zu: ${nr}-A`,
    `  - pfad: NMR/${nr}_B`,
    `    zu: ${nr}-B`,
    '---',
    `# ${nr}`,
    '',
    'Erster Versuch bei RT.',
    '',
    '## Analytik',
    '',
    'LCMS sauber.',
    '',
    '## Claude',
    '',
    '> [!note] Auswertung',
    '> Das Spektrum steht in b_karte.png.',
    ''
  ].join('\n')

const namen = ['a_foto.png', 'b_dc.png', 'b_foto.png', 'b_karte.png', 'Originalfolie_012.png']
const bilder = namen.map((name) => ({ pfad: `Dateien/${name}`, name }))
const WANN = '2026-11-10_120000'

test('Was mit einem Ansatz geht und was bleibt', () => {
  const text = notiz('ST255')
  const felder = kopfWerte(zerlegeNotiz(text).kopf)
  const rest = text.slice(text.indexOf('# ST255'))
  const b = ansatzAbgang(felder, 1, rest, bilder)
  assert.ok(b)
  assert.equal(b.beschreibung, 'Zweiter Versuch bei 0 °C.\n\n![[b_dc.png]]')
  assert.equal(b.text, rest) // der Text der Notiz gehört dem ersten Ansatz und bleibt
  // b_dc.png steht nur in der Beschreibung, die mitgeht; b_karte.png nennt eine Karte, es bleibt
  assert.deepEqual(b.bilderWeg.map((x) => x.name), ['b_dc.png', 'b_foto.png'])
  assert.deepEqual(b.bilderBleiben.map((x) => x.name), ['b_karte.png'])
  assert.deepEqual(b.verwaist, [{ pfad: 'NMR/ST255_B', zu: 'ST255-B' }])
  assert.deepEqual(b.aenderungen.at(-1), { art: 'entferne', pfad: ['ansaetze', 1] })

  // der erste Ansatz: seine Bilder sind die ohne Zuordnung, die Originalfolie gehört zum Eintrag und bleibt
  const a = ansatzAbgang(felder, 0, rest, bilder)
  assert.ok(a)
  assert.equal(a.beschreibung, 'Erster Versuch bei RT.')
  assert.deepEqual(a.bilderWeg.map((x) => x.name), ['a_foto.png'])
  assert.deepEqual(a.bilderBleiben, [])
  assert.equal(beschreibungAus(a.text), 'Zweiter Versuch bei 0 °C.\n\n![[b_dc.png]]')
  assert.match(a.text, /^# ST255\n/)
  assert.match(a.text, /## Analytik\n\nLCMS sauber\.\n\n## Claude\n\n> \[!note\] Auswertung/)
  assert.deepEqual(a.verwaist, [{ pfad: 'NMR/ST255_A', zu: 'ST255-A' }])

  // den Ansatz gibt es nicht, oder er ist der einzige
  assert.equal(ansatzAbgang(felder, 5, rest, bilder), null)
  assert.equal(ansatzAbgang({ nr: 'ST255', ansaetze: [{ id: 'A' }] }, 0, rest, bilder), null)
})

test('Notiz ohne den zweiten Ansatz: Kopf, Bilder und Sicherung', () => {
  const r = ohneAnsatz(notiz('ST255'), 'b', bilder, WANN, 'ST255')
  if ('fehler' in r) assert.fail(r.fehler)
  assert.equal(r.id, 'B')
  assert.equal(r.name, 'ST255-B')
  assert.equal(r.stoffe, 2)
  assert.equal(r.produkte, 1)
  assert.equal(r.beschreibung, true)
  assert.deepEqual(r.bilderWeg, [
    { pfad: 'Dateien/b_dc.png', name: 'b_dc.png', ziel: `${WANN}_b_dc.png` },
    { pfad: 'Dateien/b_foto.png', name: 'b_foto.png', ziel: `${WANN}_b_foto.png` }
  ])
  assert.deepEqual(r.bilderBleiben, ['b_karte.png'])
  assert.deepEqual(r.verwaist, ['NMR/ST255_B'])

  const n = zerlegeNotiz(r.text)
  const f = kopfWerte(n.kopf)
  // nur noch ein Ansatz: sein Produkt und seine Daten heißen wieder wie der Eintrag; die Daten des entfernten bleiben
  assert.deepEqual(f.ansaetze, [{ id: 'A', stoffe: [{ name: 'Benzoesäure', rolle: 'edukt' }], produkte: [{ id: 'ST255' }] }])
  assert.deepEqual(f.daten, [
    { pfad: 'NMR/ST255_A', zu: 'ST255' },
    { pfad: 'NMR/ST255_B', zu: 'ST255-B' }
  ])
  // Angaben der Bilder im Papierkorb fallen weg; das bleibende Bild trug nur die Zuordnung
  assert.equal('bilder' in f, false)
  assert.deepEqual(f.bildfolge, ['Dateien/a_foto.png'])
  // der Text der Notiz bleibt Zeichen für Zeichen
  assert.equal(n.rest, zerlegeNotiz(notiz('ST255')).rest)

  // Sicherung: der Ansatz als YAML, seine Beschreibung, wohin die Bilder gingen
  assert.match(r.sicherung, /^# Ansatz ST255-B, entfernt aus ST255 am 2026-11-10 120000\n/)
  assert.match(r.sicherung, /```yaml\nansaetze:\n  - id: B\n/)
  assert.match(r.sicherung, /name: Methanol/)
  assert.match(r.sicherung, /unterschrift: "DC nach 2 h"/)
  assert.match(r.sicherung, /## Beschreibung\n\nZweiter Versuch bei 0 °C\.\n\n!\[\[b_dc\.png\]\]\n/)
  assert.match(r.sicherung, /- Dateien\/b_foto\.png → Laborbuch\/_Papierkorb\/ST255_Bilder\/2026-11-10_120000_b_foto\.png/)
  // die Beschreibung steht als Text darunter, nicht noch einmal im YAML
  assert.equal(/beschreibung:/.test(r.sicherung), false)
})

test('Notiz ohne den ersten Ansatz: der zweite rückt nach, auch mit Windows-Zeilenenden', () => {
  for (const crlf of [false, true]) {
    const text = crlf ? notiz('ST256').replace(/\n/g, '\r\n') : notiz('ST256')
    const r = ohneAnsatz(text, 'A', bilder, WANN, 'ST256')
    if ('fehler' in r) assert.fail(r.fehler)
    assert.equal(r.name, 'ST256-A')
    assert.deepEqual(r.bilderWeg.map((b) => b.name), ['a_foto.png'])
    assert.deepEqual(r.verwaist, ['NMR/ST256_A'])
    assert.equal(r.text.includes('\r\n'), crlf)
    assert.equal(/[^\r]\n/.test(r.text), !crlf) // Zeilenenden einheitlich wie vorher
    const n = zerlegeNotiz(r.text)
    const f = kopfWerte(n.kopf) as { ansaetze: Record<string, unknown>[]; bilder: unknown; bildfolge: unknown; daten: unknown }
    assert.equal(f.ansaetze.length, 1)
    assert.equal(f.ansaetze[0].id, 'B')
    assert.equal('beschreibung' in f.ansaetze[0], false)
    assert.deepEqual(f.ansaetze[0].produkte, [{ id: 'ST256' }])
    // die Bilder des zweiten Ansatzes behalten ihre Angaben
    assert.deepEqual(f.bilder, [
      { datei: 'Dateien/b_dc.png', ansatz: 'B', unterschrift: 'DC nach 2 h' },
      { datei: 'Dateien/b_foto.png', ansatz: 'B' },
      { datei: 'Dateien/b_karte.png', ansatz: 'B' }
    ])
    assert.deepEqual(f.bildfolge, ['Dateien/b_foto.png'])
    assert.deepEqual(f.daten, [
      { pfad: 'NMR/ST256_A', zu: 'ST256-A' },
      { pfad: 'NMR/ST256_B', zu: 'ST256' }
    ])
    // seine Beschreibung steht jetzt im Text der Notiz; Titel, Analytik und Karten bleiben
    const rest = n.rest.replace(/\r\n/g, '\n')
    assert.equal(beschreibungAus(rest.slice(rest.indexOf('# ST256'))), 'Zweiter Versuch bei 0 °C.\n\n![[b_dc.png]]')
    assert.equal(rest.includes('Erster Versuch bei RT.'), false)
    assert.match(rest, /## Analytik\n\nLCMS sauber\.\n\n## Claude\n\n> \[!note\] Auswertung\n> Das Spektrum steht in b_karte\.png\.\n$/)
    assert.match(r.sicherung, /## Beschreibung\n\nErster Versuch bei RT\.\n/)
  }
})

test('Notiz ohne Ansatz: Fehlerfälle', () => {
  const text = notiz('ST257')
  assert.deepEqual(ohneAnsatz(text, 'C', bilder, WANN, 'ST257'), { fehler: 'Den Ansatz gibt es nicht mehr.' })
  assert.deepEqual(ohneAnsatz(text, ' ', bilder, WANN, 'ST257'), { fehler: 'Den Ansatz gibt es nicht mehr.' })
  const einer = ohneAnsatz(text, 'B', bilder, WANN, 'ST257')
  if ('fehler' in einer) assert.fail(einer.fehler)
  assert.deepEqual(ohneAnsatz(einer.text, 'A', bilder, WANN, 'ST257'), { fehler: 'Das ist der einzige Ansatz; ein Eintrag braucht mindestens einen.' })
  const alt = ohneAnsatz(text.replace('format: 2\n', ''), 'B', bilder, WANN, 'ST257')
  assert.ok('fehler' in alt && /Format 2/.test(alt.fehler))
  const ohneKopf = ohneAnsatz('# ST257\n\nnur Text\n', 'B', bilder, WANN, 'ST257')
  assert.ok('fehler' in ohneKopf)
})

test('Eigene Ansatznummern: der verbleibende Ansatz heißt wieder wie der Eintrag', () => {
  const text = notiz('ST258')
    .replace('  - id: A\n', '  - id: A\n    nummer: ST258_1\n')
    .replace('  - id: B\n', '  - id: B\n    nummer: ST258_2\n')
    .replace('- id: ST258-A', '- id: ST258_1')
    .replace('- id: ST258-B', '- id: ST258_2')
    .replace('zu: ST258-A', 'zu: ST258_1')
    .replace('zu: ST258-B', 'zu: ST258_2')
  const r = ohneAnsatz(text, 'B', bilder, WANN, 'ST258')
  if ('fehler' in r) assert.fail(r.fehler)
  assert.equal(r.name, 'ST258_2')
  assert.match(r.sicherung, /^# Ansatz ST258_2, entfernt aus ST258 am /)
  const f = kopfWerte(zerlegeNotiz(r.text).kopf) as { ansaetze: Record<string, unknown>[]; daten: unknown }
  assert.equal('nummer' in f.ansaetze[0], false)
  assert.deepEqual(f.ansaetze[0].produkte, [{ id: 'ST258' }])
  assert.deepEqual(f.daten, [
    { pfad: 'NMR/ST258_A', zu: 'ST258' },
    { pfad: 'NMR/ST258_B', zu: 'ST258_2' }
  ])
})

// Schreiben: Wegwerf-Laborbuch wie in schreibzugriff.test.ts
let vault = ''
let s: Schreibzugriff
before(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'lbansatz-'))
  fs.mkdirSync(path.join(vault, 'Laborbuch'))
  fs.mkdirSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch'), { recursive: true })
  fs.writeFileSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch', 'data.json'), JSON.stringify({ projekte: [{ name: 'Projekt A', farbe: '#643779' }], letzteNummer: 259 }))
  s = new Schreibzugriff(vault)
})
after(() => fs.rmSync(vault, { recursive: true, force: true }))

function legeAn(nr: string): string {
  const ordner = path.join(vault, 'Laborbuch', nr)
  fs.mkdirSync(path.join(ordner, 'Dateien'), { recursive: true })
  fs.writeFileSync(path.join(ordner, `${nr}.md`), notiz(nr))
  for (const name of namen) fs.writeFileSync(path.join(ordner, 'Dateien', name), `Bild ${name}`)
  return ordner
}

test('Ansatz entfernen schreibt die Notiz und legt Beschreibung und Bilder in den Papierkorb', async () => {
  const ordner = legeAn('ST259')
  const korb = path.join(vault, 'Laborbuch', '_Papierkorb')
  const e = (await s.lade('ST259')) as Eintrag
  assert.equal((e.felder.ansaetze as unknown[]).length, 2)

  // ein Bild, das in der Beschreibung eines weiteren Ansatzes steht, lässt sich nicht einzeln entfernen
  const einzeln = await s.bildInPapierkorb('ST259', 'Dateien/b_dc.png')
  assert.ok('fehler' in einzeln && /steht in der Beschreibung/.test(einzeln.fehler))

  // veraltete Fassung: nichts geschieht
  const altStempel = { ...e.stempel, sha256: '0'.repeat(64) }
  const alt = await s.ansatzEntfernen('ST259', altStempel, 'B')
  assert.ok(!alt.ok && /inzwischen geändert/.test(alt.fehler) && alt.geschrieben === false)
  assert.equal(fs.existsSync(korb), false)
  assert.equal(fs.readFileSync(path.join(ordner, 'ST259.md'), 'utf8'), notiz('ST259'))

  // ungültige Anfragen
  for (const [o, st, a] of [['..', e.stempel, 'B'], ['_Papierkorb', e.stempel, 'B'], ['ST259', null, 'B'], ['ST259', e.stempel, 7]] as const) {
    const r = await s.ansatzEntfernen(o, st, a)
    assert.ok(!r.ok && r.fehler === 'Ungültige Anfrage.')
  }
  const fehlt = await s.ansatzEntfernen('ST259', e.stempel, 'C')
  assert.ok(!fehlt.ok && fehlt.fehler === 'Den Ansatz gibt es nicht mehr.')
  assert.equal(fs.existsSync(korb), false)

  const r = await s.ansatzEntfernen('ST259', e.stempel, 'B')
  if (!r.ok) assert.fail(r.fehler)
  assert.equal(r.name, 'ST259-B')
  assert.equal(r.stoffe, 2)
  assert.equal(r.beschreibung, true)
  assert.deepEqual(r.bilderWeg, ['b_dc.png', 'b_foto.png'])
  assert.deepEqual(r.bilderBleiben, ['b_karte.png'])
  assert.deepEqual(r.verwaist, ['NMR/ST259_B'])
  assert.equal(r.hinweis, undefined)
  assert.equal((r.eintrag.felder.ansaetze as unknown[]).length, 1)
  assert.ok(r.liste.some((x) => x.ordner === 'ST259' && !x.ansaetze))

  // Bilder: verschoben, nicht gelöscht; die übrigen liegen weiter unter Dateien
  assert.deepEqual(fs.readdirSync(path.join(ordner, 'Dateien')).sort(), ['Originalfolie_012.png', 'a_foto.png', 'b_karte.png'])
  const imKorb = fs.readdirSync(path.join(korb, 'ST259_Bilder')).sort()
  assert.equal(imKorb.length, 2)
  assert.match(imKorb[0], /^\d{4}-\d\d-\d\d_\d{6}_b_dc\.png$/)
  assert.equal(fs.readFileSync(path.join(korb, 'ST259_Bilder', imKorb[1]), 'utf8'), 'Bild b_foto.png')

  // Sicherung: liegt dort, wo die Antwort sagt
  assert.match(r.sicherung, /^Laborbuch\/_Papierkorb\/ST259_Ansaetze\/\d{4}-\d\d-\d\d_\d{6}_ST259-B\.md$/)
  const sicherung = fs.readFileSync(path.join(vault, ...r.sicherung.split('/')), 'utf8')
  assert.match(sicherung, /Zweiter Versuch bei 0 °C\./)
  assert.match(sicherung, /name: Methanol/)

  // der letzte Ansatz bleibt
  const letzter = await s.ansatzEntfernen('ST259', r.eintrag.stempel, 'A')
  assert.ok(!letzter.ok && /einzige Ansatz/.test(letzter.fehler))
  assert.deepEqual(fs.readdirSync(path.join(korb, 'ST259_Ansaetze')).length, 1)
})

test('Ansatz entfernen: der erste geht, die Beschreibung des zweiten steht danach im Text', async () => {
  const ordner = legeAn('ST260')
  const e = (await s.lade('ST260')) as Eintrag
  const r = await s.ansatzEntfernen('ST260', e.stempel, 'A')
  if (!r.ok) assert.fail(r.fehler)
  assert.deepEqual(r.bilderWeg, ['a_foto.png'])
  assert.equal(beschreibungAus(r.eintrag.text), 'Zweiter Versuch bei 0 °C.\n\n![[b_dc.png]]')
  assert.deepEqual(fs.readdirSync(path.join(ordner, 'Dateien')).sort(), ['Originalfolie_012.png', 'b_dc.png', 'b_foto.png', 'b_karte.png'])
  const sicherung = fs.readFileSync(path.join(vault, ...r.sicherung.split('/')), 'utf8')
  assert.match(sicherung, /## Beschreibung\n\nErster Versuch bei RT\.\n/)
})
