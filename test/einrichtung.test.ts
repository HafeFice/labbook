import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { anweisungsMarke, fuerPerson, gueltigerName } from '../src/shared/person.ts'
import { aelter, anweisungenVorlage, claudeMdBlock, claudeMdMitGedaechtnis, claudeMdPfad, claudeMdVerbunden, coworkZeile, CLAUDE_MD_ANFANG, gleicherOrdner, indexVorlage, projekteAusText, projektOrdner } from '../src/shared/einrichtung.ts'
import { gedaechtnisStand, legeGedaechtnisAn } from '../src/main/gedaechtnisAnlegen.ts'
import { anschlussMitOrdner, claudeAppDa, claudeDatenordner, laborbuchAnschluss } from '../src/main/claudeApp.ts'
import { zipLies, zipSchreiben, zipVerzeichnis } from '../src/main/zip.ts'
import { setzeFeld } from '../src/main/schreibzugriff.ts'
import { chatAnleitung } from '../src/main/gedaechtnis.ts'
import { gueltigeVerzoegerung, ladeLcmsVerzoegerung, modulDatenPfad, personAus } from '../src/main/laborbuch.ts'
import { istPerson } from '../src/shared/person.ts'
import { laborbuchWerkzeuge } from '../src/main/werkzeuge.ts'
import { Schreibzugriff } from '../src/main/schreibzugriff.ts'

const ordner = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lb-einrichtung-'))

test('Name der Person statt des Platzhalters [Name]: Nominativ und Genitiv, ohne Namen bleibt alles', () => {
  const t = 'Was [Name] eingetragen hat, nur ändern, wenn [Name] das will. [Name]s Anweisungen gelten. Der Name bleibt.'
  assert.equal(fuerPerson(t, null), t)
  assert.equal(fuerPerson(t, '  '), t)
  assert.equal(fuerPerson(t, 'Anna'), 'Was Anna eingetragen hat, nur ändern, wenn Anna das will. Annas Anweisungen gelten. Der Name bleibt.')
  assert.equal(fuerPerson('[Name]s Wunsch', 'Klaus'), 'Klaus’ Wunsch')
  assert.equal(fuerPerson('[Name]s Wunsch', 'Max'), 'Max’ Wunsch')
  // Marke um die persönlichen Anweisungen: mit dem Namen, ohne ihn neutral
  assert.equal(anweisungsMarke('Anna'), 'anweisungen-von-anna')
  assert.equal(anweisungsMarke('Anna Muster'), 'anweisungen-von-anna-muster')
  assert.equal(anweisungsMarke(null), 'anweisungen-der-person')
  assert.equal(anweisungsMarke(' '), 'anweisungen-der-person')
  assert.equal(gueltigerName('  Anna  Muster '), 'Anna Muster')
  assert.equal(gueltigerName(''), null)
  assert.equal(gueltigerName('<b>'), null)
  assert.equal(gueltigerName('x'.repeat(41)), null)
})

test('Einrichtung: Projektordner, Projektliste aus Text, Fassungen, gleiche Ordner', () => {
  assert.equal(projektOrdner('Alpha/Beta: neu?'), 'Alpha_Beta_ neu_')
  assert.equal(projektOrdner('Gemeinsam'), 'Gemeinsam_Projekt')
  assert.equal(projektOrdner(' Makrozyklen. '), 'Makrozyklen')
  assert.deepEqual(projekteAusText('- Alpha\n• Beta; alpha\n\nGamma, Delta'), ['Alpha', 'Beta', 'Gamma', 'Delta'])
  assert.equal(aelter('0.13.1', '0.14.0'), true)
  assert.equal(aelter('0.14.0', '0.14.0'), false)
  assert.equal(aelter('1.0', '0.99.9'), false)
  assert.equal(gleicherOrdner('C:\\Users\\a\\Nextcloud\\Claude\\', 'c:/users/a/nextcloud/claude'), true)
  assert.equal(gleicherOrdner('C:\\a', 'C:\\b'), false)
})

test('Einrichtung: Vorlagen nennen Person, Sprache, Projekte und die Datei mit den Anweisungen', () => {
  const a = anweisungenVorlage({ name: 'Anna', gebiet: 'Doktorandin in der Peptidchemie', projekte: ['Alpha'], sprache: 'Englisch', wuensche: '- Mengen in mmol\n\nKurz antworten' }, { Alpha: 'Alpha/AKTUELL.md' })
  assert.match(a, /^# Anweisungen für Claude/)
  assert.match(a, /Anna, Doktorandin in der Peptidchemie\./)
  assert.match(a, /- Alpha \(Startseite: `Alpha\/AKTUELL.md`\)/)
  assert.match(a, /Antworten auf Englisch/)
  assert.match(a, /- Mengen in mmol\n- Kurz antworten\n$/)
  const i = indexVorlage('26.10.2026', 'ANWEISUNGEN.md', [{ name: 'Alpha', seite: 'Alpha/AKTUELL.md' }])
  assert.match(i, /1\. `ANWEISUNGEN.md`/)
  assert.match(i, /\| Alpha \| `Alpha\/` \| `AKTUELL.md` \|/)
  assert.match(coworkZeile('Kontext.md'), /notiz_lesen Kontext\.md und INDEX\.md/)
  assert.match(coworkZeile('Kontext.md', true), /read Kontext\.md and INDEX\.md with notiz_lesen/)
})

test('Einrichtung: Gedächtnis anlegen legt nur an, was fehlt, und lässt Vorhandenes unberührt', () => {
  const vault = ordner()
  try {
    fs.mkdirSync(path.join(vault, 'Laborbuch'))
    fs.mkdirSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch'), { recursive: true })
    fs.writeFileSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch', 'data.json'), JSON.stringify({ person: 'Anna', projekte: [{ name: 'Alpha', farbe: '#1F6F78' }] }))
    // vorhandene Startseite von Alpha (Ordner mit Zusatz) und eigener INDEX
    fs.mkdirSync(path.join(vault, 'Alpha_Notizen'))
    fs.writeFileSync(path.join(vault, 'Alpha_Notizen', 'AKTUELL.md'), '# Alpha eigen\n')
    fs.writeFileSync(path.join(vault, 'INDEX.md'), '# Mein INDEX\n')
    const vorher = gedaechtnisStand(vault)
    assert.deepEqual(vorher, { anweisung: null, index: true, gemeinsam: false, projekte: [{ name: 'Alpha', seite: 'Alpha_Notizen/AKTUELL.md' }] })

    const r = legeGedaechtnisAn(vault, { name: 'Anna', gebiet: '', projekte: ['Beta', 'alpha'], sprache: 'Deutsch', wuensche: '' }, 'AB', new Date(2026, 9, 26))
    // neue Projekte bekommen eine Projektübersicht PROJECT_STATE.md (Aufbau: INDEX.md, dann PROJECT_STATE.md);
    // vorhandene Startseiten (hier AKTUELL.md) bleiben
    assert.deepEqual(r.angelegt.sort(), ['ANWEISUNGEN.md', 'Beta/PROJECT_STATE.md', 'Gemeinsam/Methoden.md'])
    assert.deepEqual(r.neueProjekte, ['Beta'])
    assert.equal(fs.readFileSync(path.join(vault, 'INDEX.md'), 'utf8'), '# Mein INDEX\n')
    assert.equal(fs.readFileSync(path.join(vault, 'Alpha_Notizen', 'AKTUELL.md'), 'utf8'), '# Alpha eigen\n')
    const anw = fs.readFileSync(path.join(vault, 'ANWEISUNGEN.md'), 'utf8')
    assert.match(anw, /- Alpha \(Startseite: `Alpha_Notizen\/AKTUELL.md`\)\n- Beta \(Startseite: `Beta\/PROJECT_STATE.md`\)/)
    assert.match(fs.readFileSync(path.join(vault, 'Beta', 'PROJECT_STATE.md'), 'utf8'), /^# Beta: Projektübersicht\n\nStand: 26\.10\.2026\./)
    assert.match(fs.readFileSync(path.join(vault, 'Gemeinsam', 'Methoden.md'), 'utf8'), /\[\[AB001\]\]/)

    // zweites Mal: nichts mehr anzulegen, nichts überschrieben
    const zweit = legeGedaechtnisAn(vault, { name: 'Anna', gebiet: 'anders', projekte: [], sprache: 'Englisch', wuensche: '' }, 'AB')
    assert.deepEqual(zweit.angelegt, [])
    assert.equal(fs.readFileSync(path.join(vault, 'ANWEISUNGEN.md'), 'utf8'), anw)

    // Chat und Anschluss nennen die Person beim Namen
    assert.equal(personAus(vault), 'Anna')
    const anl = chatAnleitung(vault, '[Name] sieht deine Antworten als Chat.')
    assert.match(anl, /^Anna sieht deine Antworten als Chat\./)
    assert.ok(!anl.includes('[Name]'))
    const werkzeuge = laborbuchWerkzeuge(vault, new Schreibzugriff(vault), () => undefined)
    assert.ok(werkzeuge.some((w) => /\bAnna\b/.test(w.beschreibung)))
    // auch nicht in den Beschreibungen der Parameter
    assert.ok(!werkzeuge.some((w) => w.beschreibung.includes('[Name]') || JSON.stringify(w.schema).includes('[Name]')))
    assert.ok(werkzeuge.some((w) => /\bAnnas?\b/.test(JSON.stringify(w.schema))))
  } finally {
    fs.rmSync(vault, { recursive: true, force: true })
  }
})

test('Einrichtung: Name in data.json setzen, Formatierung bleibt', () => {
  const text = '{\n    "projekte": [\n        { "name": "Alpha", "farbe": "#1F6F78" }\n    ],\n    "letzteNummer": 12\n}\n'
  const neu = setzeFeld(text, 'person', 'Anna')
  assert.equal(neu, '{\n    "person": "Anna",\n    "projekte": [\n        { "name": "Alpha", "farbe": "#1F6F78" }\n    ],\n    "letzteNummer": 12\n}\n')
  assert.equal(setzeFeld(neu, 'person', 'Anna "B"'), neu.replace('"Anna"', '"Anna \\"B\\""'))
  assert.deepEqual(JSON.parse(setzeFeld('{}', 'person', 'Anna')), { person: 'Anna' })
  assert.deepEqual(JSON.parse(setzeFeld('{"a":1}', 'person', 'Anna')), { a: 1, person: 'Anna' })
})

test('Einrichtung: Verzögerung der LC-MS-Anlage als Zahl in data.json, Formatierung bleibt', async () => {
  const text = '{\n    "person": "Anna",\n    "letzteNummer": 12\n}\n'
  const neu = setzeFeld(text, 'lcmsVerzoegerung', 0.06)
  assert.equal(neu, '{\n    "lcmsVerzoegerung": 0.06,\n    "person": "Anna",\n    "letzteNummer": 12\n}\n')
  // eine vorhandene Zahl wird an Ort und Stelle ersetzt, auch eine negative; andere Zahlen bleiben
  assert.equal(setzeFeld(neu, 'lcmsVerzoegerung', -0.02), neu.replace('0.06', '-0.02'))
  assert.equal(setzeFeld(setzeFeld(neu, 'lcmsVerzoegerung', -0.02), 'lcmsVerzoegerung', 0), neu.replace('0.06', '0'))
  assert.equal(gueltigeVerzoegerung(0.0454), 0.045)
  assert.equal(gueltigeVerzoegerung(0), 0)
  for (const falsch of [1.5, -2, NaN, '0.05', null, undefined]) assert.equal(gueltigeVerzoegerung(falsch), null)
  // über den Schreibzugriff in ein Laborbuch, das noch keine data.json hat
  const vault = ordner()
  try {
    fs.mkdirSync(path.join(vault, 'Laborbuch'))
    assert.equal(ladeLcmsVerzoegerung(vault), null)
    const s = new Schreibzugriff(vault)
    assert.ok('fehler' in (await s.setzeLcmsVerzoegerung(3)))
    assert.deepEqual(await s.setzeLcmsVerzoegerung(0.052), { lcmsVerzoegerung: 0.052 })
    assert.equal(ladeLcmsVerzoegerung(vault), 0.052)
    assert.deepEqual(await s.setzePerson('Anna'), { person: 'Anna' })
    assert.equal(ladeLcmsVerzoegerung(vault), 0.052)
  } finally {
    fs.rmSync(vault, { recursive: true, force: true })
  }
})

test('Einstellungen des Laborbuchs: neue Datei im Laborbuch, die alte des Obsidian-Moduls wird kopiert und bleibt', () => {
  const vault = ordner()
  try {
    fs.mkdirSync(path.join(vault, 'Laborbuch'))
    // ohne alte Datei: gleich die neue
    assert.equal(modulDatenPfad(vault), path.join(vault, 'Laborbuch', 'einstellungen.json'))
    assert.equal(fs.existsSync(path.join(vault, '.obsidian')), false)
    // mit alter Datei: beim ersten Zugriff kopiert, Inhalt gleich, die alte bleibt
    const alt = path.join(vault, '.obsidian', 'plugins', 'laborbuch', 'data.json')
    fs.mkdirSync(path.dirname(alt), { recursive: true })
    fs.writeFileSync(alt, '{\n  "person": "Anna"\n}\n')
    assert.equal(modulDatenPfad(vault), path.join(vault, 'Laborbuch', 'einstellungen.json'))
    assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'einstellungen.json'), 'utf8'), '{\n  "person": "Anna"\n}\n')
    assert.equal(personAus(vault), 'Anna')
    assert.ok(fs.existsSync(alt))
    // eine schon vorhandene neue Datei wird nie überschrieben
    fs.writeFileSync(alt, '{"person": "Alt"}')
    assert.equal(personAus(vault), 'Anna')
  } finally {
    fs.rmSync(vault, { recursive: true, force: true })
  }
  // das Kennzeichen der Person: neu 'person', das alte 'basti' wird weiter gelesen
  assert.equal(istPerson('person'), true)
  assert.equal(istPerson('basti'), true)
  assert.equal(istPerson('claude'), false)
  assert.equal(istPerson(undefined), false)
})

test('Einrichtung: Anschluss mit dem eigenen Ordner als Vorgabe, alles andere gleich', () => {
  const manifest = { name: 'laborbuch', version: '0.14.0', user_config: { vault: { type: 'directory', default: '${HOME}/Nextcloud/Claude' } } }
  const code = Buffer.from('console.log("server")\n')
  const mcpb = zipSchreiben([
    { name: 'manifest.json', daten: Buffer.from(JSON.stringify(manifest)) },
    { name: 'server/index.js', daten: code }
  ])
  const neu = anschlussMitOrdner(mcpb, 'D:\\Daten\\Laborbuch-Ordner')
  const liste = zipVerzeichnis(neu)
  assert.deepEqual(liste.map((e) => e.name), ['manifest.json', 'server/index.js'])
  const m = JSON.parse(zipLies(neu, liste[0]).toString('utf8'))
  assert.equal(m.user_config.vault.default, 'D:\\Daten\\Laborbuch-Ordner')
  assert.equal(m.version, '0.14.0')
  assert.deepEqual(zipLies(neu, liste[1]), code)
})

test('Einrichtung: Claude-App und Laborbuch-Anschluss erkennen (nur lesen)', () => {
  const wurzel = ordner()
  try {
    const lokal = path.join(wurzel, 'Local')
    const roaming = path.join(wurzel, 'Roaming')
    fs.mkdirSync(roaming, { recursive: true })
    assert.deepEqual(claudeDatenordner({ LOCALAPPDATA: lokal, APPDATA: roaming }), [])
    assert.equal(claudeAppDa({ LOCALAPPDATA: lokal, APPDATA: roaming }), false)
    const d = path.join(lokal, 'Claude-Data', 'claude_test')
    fs.mkdirSync(path.join(d, 'Claude Extensions Settings'), { recursive: true })
    fs.writeFileSync(path.join(d, 'config.json'), '{}')
    assert.deepEqual(claudeDatenordner({ LOCALAPPDATA: lokal, APPDATA: roaming }), [d])
    assert.equal(claudeAppDa({ LOCALAPPDATA: lokal, APPDATA: roaming }), true)
    assert.equal(laborbuchAnschluss([d]), null)
    const id = 'local.mcpb.jemand.laborbuch'
    fs.writeFileSync(path.join(d, 'extensions-installations.json'), JSON.stringify({ extensions: { andere: { manifest: { name: 'x' } }, [id]: { id, version: '0.12.1', manifest: { name: 'laborbuch', version: '0.12.1' } } } }))
    assert.deepEqual(laborbuchAnschluss([d]), { version: '0.12.1', aktiv: true, ordner: null })
    fs.writeFileSync(path.join(d, 'Claude Extensions Settings', `${id}.json`), JSON.stringify({ isEnabled: false, userConfig: { vault: 'C:\\Daten\\Claude' } }))
    assert.deepEqual(laborbuchAnschluss([d]), { version: '0.12.1', aktiv: false, ordner: 'C:\\Daten\\Claude' })
    // älteres Store-Paket: Daten im umgeleiteten AppData des Pakets; ein leerer Paketordner zählt nicht
    const alt = path.join(lokal, 'Packages', 'Claude_test', 'LocalCache', 'Roaming', 'Claude')
    fs.mkdirSync(alt, { recursive: true })
    assert.deepEqual(claudeDatenordner({ LOCALAPPDATA: lokal, APPDATA: roaming }), [d])
    fs.writeFileSync(path.join(alt, 'extensions-installations.json'), JSON.stringify({ extensions: { [id]: { id, version: '0.37.0', manifest: { name: 'laborbuch' } } } }))
    assert.deepEqual(claudeDatenordner({ LOCALAPPDATA: lokal, APPDATA: roaming }), [d, alt])
    fs.rmSync(path.join(lokal, 'Claude-Data'), { recursive: true })
    assert.deepEqual(laborbuchAnschluss(claudeDatenordner({ LOCALAPPDATA: lokal, APPDATA: roaming })), { version: '0.37.0', aktiv: true, ordner: null })
  } finally {
    fs.rmSync(wurzel, { recursive: true, force: true })
  }
})

test('Claude Code mit dem Gedächtnis verbinden: Block mit ~-Pfaden, erkannt auch bei Handeintrag, nur angehängt', () => {
  const heim = 'C:\\Users\\anna'
  const index = 'C:\\Users\\anna\\Nextcloud\\Labor\\INDEX.md'
  assert.equal(claudeMdPfad(index, heim), '~/Nextcloud/Labor/INDEX.md')
  assert.equal(claudeMdPfad('D:\\Daten\\INDEX.md', heim), 'D:/Daten/INDEX.md')
  const block = claudeMdBlock('C:\\Users\\anna\\Nextcloud\\Labor\\ANWEISUNGEN.md', index, heim)
  assert.match(block, /@~\/Nextcloud\/Labor\/ANWEISUNGEN\.md/)
  assert.match(block, /@~\/Nextcloud\/Labor\/INDEX\.md/)
  // leer: nur der Block; vorhanden: unverändert davor, Zeilenart bleibt
  assert.equal(claudeMdMitGedaechtnis('', block), block + '\n')
  const alt = '# Meine Hinweise\r\nimmer kurz antworten\r\n'
  const neu = claudeMdMitGedaechtnis(alt, block)
  assert.ok(neu.startsWith('# Meine Hinweise\r\nimmer kurz antworten\r\n\r\n' + CLAUDE_MD_ANFANG))
  assert.ok(!/[^\r]\n/.test(neu))
  // erkannt: eigener Block, Handeintrag mit ~ oder absolut; nicht: anderes Laborbuch
  assert.ok(claudeMdVerbunden(neu, index, heim))
  assert.ok(claudeMdVerbunden('@~/Nextcloud/Labor/INDEX.md', index, heim))
  assert.ok(claudeMdVerbunden('@C:/Users/anna/Nextcloud/Labor/INDEX.md', index, heim))
  assert.ok(!claudeMdVerbunden('@~/Nextcloud/Anderes/INDEX.md', index, heim))
  assert.ok(!claudeMdVerbunden('', index, heim))
})
