import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  dateienZumSichern,
  externerOrtFehler,
  fassungenVon,
  gehoertDazu,
  laborbuchSchluessel,
  plattenMarke,
  raeumeAuf,
  setzePlattenMarke,
  sichere,
  staende,
  stelleWiederHer,
  zuEntfernen
} from '../src/main/sicherung.ts'

const schreibe = (p: string, text: string) => {
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, text)
}
const beschreibbar = (p: string) => (fs.statSync(p).mode & 0o200) !== 0

// Entscheidung vom 08.11.2026: täglich beim Start, lokal außerhalb der Nextcloud, feste Verknüpfungen,
// 14 Tage, 8 Wochen, 12 Monate, Wiederherstellen je Eintrag
test('Sicherung: was dazugehört (Laborbuch ohne _Werkzeuge, Notizen, Dateien bis 20 MB, keine ORCA-Rohdaten, keine Installer) (08.11.2026)', () => {
  assert.equal(gehoertDazu('Laborbuch/ST250/ST250.md'), true)
  assert.equal(gehoertDazu('Laborbuch/ST250/Dateien/Bild.png'), true)
  assert.equal(gehoertDazu('Laborbuch/_Papierkorb/ST249_x/ST249.md'), true)
  assert.equal(gehoertDazu('Laborbuch/_Werkzeuge/Desktop-App/Laborbuch-Setup.exe'), false)
  assert.equal(gehoertDazu('INDEX.md'), true)
  assert.equal(gehoertDazu('Projekt/Fachdatei.md'), true)
  // außerhalb des Laborbuchs: Dateien bis 20 MB (Skripte, Tabellen), ohne Größe nicht
  assert.equal(gehoertDazu('Projekt/liste.xlsx', 1000), true)
  assert.equal(gehoertDazu('Projekt/liste.xlsx', 25 * 1024 * 1024), false)
  assert.equal(gehoertDazu('Projekt/liste.xlsx'), false)
  assert.equal(gehoertDazu('Projekt/ORCA_Screen/rechnung.out', 1000), false)
  assert.equal(gehoertDazu('Projekt/ORCA_Screen/README.md'), true)
  assert.equal(gehoertDazu('Laborbuch-Updates/Laborbuch-Setup.exe', 1000), false)
  assert.equal(gehoertDazu('.obsidian/plugins/laborbuch/data.json'), true)
  assert.equal(gehoertDazu('.obsidian/workspace.json'), false)
  assert.equal(gehoertDazu('.git/HEAD.md'), false)
})

test('Sicherung: erster Stand kopiert schreibgeschützt, zweiter verknüpft Unverändertes; heute nur einmal, erneut ersetzt den Stand von heute (08.11.2026)', async () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbsich-'))
  try {
    const vault = path.join(wurzel, 'Claude')
    const basis = path.join(wurzel, 'Sicherungen')
    schreibe(path.join(vault, 'Laborbuch', 'ST250', 'ST250.md'), '---\nnr: ST250\n---\n# ST250\n')
    schreibe(path.join(vault, 'Laborbuch', 'ST250', 'Dateien', 'Bild.png'), 'png')
    schreibe(path.join(vault, 'Laborbuch', '_Werkzeuge', 'gross.exe'), 'exe')
    schreibe(path.join(vault, 'Laborbuch-Updates', 'Setup.exe'), 'exe')
    schreibe(path.join(vault, 'INDEX.md'), '# INDEX\n')
    schreibe(path.join(vault, 'Projekt', 'liste.xlsx'), 'x')
    schreibe(path.join(vault, 'Projekt', 'ORCA_Screen', 'a.out'), 'orca')
    assert.deepEqual(await dateienZumSichern(vault), ['INDEX.md', 'Laborbuch/ST250/Dateien/Bild.png', 'Laborbuch/ST250/ST250.md', 'Projekt/liste.xlsx'])

    const a = await sichere(vault, basis, '2026-11-01')
    assert.equal(a.neu, true)
    assert.equal(a.protokoll!.kopiert, 4)
    assert.equal(a.protokoll!.verknuepft, 0)
    assert.deepEqual(a.protokoll!.fehler, [])
    const kopie = path.join(basis, '2026-11-01', 'INDEX.md')
    assert.equal(fs.readFileSync(kopie, 'utf8'), '# INDEX\n')
    // schreibgeschützt: wer im Stand etwas öffnet und speichert, ändert nicht alle verknüpften Stände
    assert.equal(beschreibbar(kopie), false)
    assert.ok(!fs.existsSync(path.join(basis, '2026-11-01', 'Laborbuch', '_Werkzeuge')))
    // derselbe Tag: nichts Neues
    assert.equal((await sichere(vault, basis, '2026-11-01')).neu, false)

    // Notiz geändert (andere Größe), Bild gleich
    schreibe(path.join(vault, 'Laborbuch', 'ST250', 'ST250.md'), '---\nnr: ST250\n---\n# ST250\n\n- neu\n')
    const b = await sichere(vault, basis, '2026-11-02')
    assert.equal(b.protokoll!.kopiert, 1)
    assert.equal(b.protokoll!.verknuepft, 3)
    const bild1 = fs.statSync(path.join(basis, '2026-11-01', 'Laborbuch', 'ST250', 'Dateien', 'Bild.png'))
    const bild2 = fs.statSync(path.join(basis, '2026-11-02', 'Laborbuch', 'ST250', 'Dateien', 'Bild.png'))
    assert.equal(bild2.ino, bild1.ino)
    assert.ok(bild2.nlink >= 2)
    assert.match(fs.readFileSync(path.join(basis, '2026-11-02', 'Laborbuch', 'ST250', 'ST250.md'), 'utf8'), /- neu/)
    assert.doesNotMatch(fs.readFileSync(path.join(basis, '2026-11-01', 'Laborbuch', 'ST250', 'ST250.md'), 'utf8'), /- neu/)
    // die Sicherung ist nie mit dem Laborbuch selbst verknüpft
    assert.equal(fs.statSync(path.join(vault, 'Laborbuch', 'ST250', 'Dateien', 'Bild.png')).nlink, 1)

    // „Jetzt sichern“ am selben Tag: ein weiterer Stand kommt dazu, der von heute früh bleibt (nicht ersetzen)
    schreibe(path.join(vault, 'INDEX.md'), '# INDEX\n\nNachmittags.\n')
    const c = await sichere(vault, basis, '2026-11-02', { erneut: true })
    assert.equal(c.neu, true)
    assert.match(fs.readFileSync(path.join(basis, '2026-11-02_02', 'INDEX.md'), 'utf8'), /Nachmittags/)
    assert.doesNotMatch(fs.readFileSync(path.join(basis, '2026-11-02', 'INDEX.md'), 'utf8'), /Nachmittags/)
    assert.deepEqual((await staende(basis)).map((s) => s.tag), ['2026-11-01', '2026-11-02', '2026-11-02_02'])
    // ohne erneut: nichts Neues am selben Tag
    assert.equal((await sichere(vault, basis, '2026-11-02')).neu, false)

    // ein halber Stand (abgebrochen) zählt nicht und wird beim Aufräumen entfernt, auch mit schreibgeschützten Dateien;
    // von einem früheren Tag bleibt nur der neueste Stand
    fs.mkdirSync(path.join(basis, '2026-11-02.unfertig-123'))
    assert.deepEqual((await staende(basis)).map((s) => s.tag), ['2026-11-01', '2026-11-02', '2026-11-02_02'])
    const r = await raeumeAuf(basis, '2026-11-03')
    assert.deepEqual(r?.fehler, [])
    assert.deepEqual(r?.weg, ['2026-11-02'])
    assert.ok(!fs.existsSync(path.join(basis, '2026-11-02.unfertig-123')))
    assert.deepEqual((await staende(basis)).map((s) => s.tag), ['2026-11-01', '2026-11-02_02'])
  } finally {
    fs.rmSync(wurzel, { recursive: true, force: true })
  }
})

test('Sicherung: zwei gleichzeitige Läufe zerschießen den Stand nicht; einer wartet nicht, sondern meldet belegt (08.11.2026)', async () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbsich-'))
  try {
    const vault = path.join(wurzel, 'Claude')
    const basis = path.join(wurzel, 'Sicherungen')
    for (let i = 0; i < 300; i++) schreibe(path.join(vault, 'Laborbuch', `ST${200 + (i % 50)}`, 'Dateien', `d${i}.txt`), `Datei ${i}`)
    const [x, y] = await Promise.all([sichere(vault, basis, '2026-11-01'), sichere(vault, basis, '2026-11-01')])
    assert.equal([x, y].filter((r) => r.belegt).length, 1)
    const fertig = [x, y].find((r) => r.neu)!
    assert.equal(fertig.protokoll!.kopiert, 300)
    // alles, was das Protokoll nennt, liegt auch im Stand
    for (const rel of Object.keys(fertig.protokoll!.dateien)) assert.ok(fs.existsSync(path.join(basis, '2026-11-01', ...rel.split('/'))), rel)
    assert.ok(!fs.existsSync(path.join(basis, '.sperre')))
  } finally {
    fs.rmSync(wurzel, { recursive: true, force: true })
  }
})

test('Sicherung: aufbewahrt werden 14 Tage, je Woche einer für 8 Wochen, je Monat einer für 12 Monate (08.11.2026)', () => {
  const tage: string[] = []
  for (let d = new Date(Date.UTC(2025, 0, 1)); d <= new Date(Date.UTC(2026, 10, 8)); d = new Date(d.getTime() + 86_400_000)) tage.push(d.toISOString().slice(0, 10))
  const weg = new Set(zuEntfernen(tage, '2026-11-08'))
  const bleibt = tage.filter((t) => !weg.has(t))
  // die letzten 14 Tage
  for (let i = 0; i < 14; i++) assert.ok(bleibt.includes(new Date(Date.UTC(2026, 10, 8 - i)).toISOString().slice(0, 10)))
  // jede der letzten 8 Wochen (Montag bis Sonntag) hat einen Stand, ältere Wochen nur noch über den Monat
  const woche = (t: string) => Math.floor((Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10)) / 86_400_000 + 3) / 7)
  for (let w = 0; w < 8; w++) {
    const tag = new Date(Date.UTC(2026, 10, 8 - 7 * w)).toISOString().slice(0, 10)
    assert.ok(bleibt.some((t) => woche(t) === woche(tag)), tag)
  }
  const zwischen = bleibt.filter((t) => t < '2026-10-26' && t > '2026-09-13')
  assert.ok(zwischen.length <= 8 + 2, zwischen.join(', '))
  // Monate vor einem Jahr: keiner
  assert.ok(bleibt.every((t) => t >= '2025-12-01'))
  assert.ok(bleibt.length <= 14 + 8 + 12)
  assert.ok(bleibt.includes('2026-01-31')) // neuester im Januar
  assert.ok(!bleibt.includes('2026-01-30'))
  // der neueste bleibt immer, auch wenn er alt ist
  assert.deepEqual(zuEntfernen(['2020-01-01'], '2026-11-08'), [])
})

test('Sicherung: falsche Uhr löscht keine Geschichte, auch nicht über mehrere Tage; Stand in der Zukunft wird genannt (08.11.2026)', async () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbsich-'))
  try {
    const vault = path.join(wurzel, 'Claude')
    const basis = path.join(wurzel, 'Sicherungen')
    schreibe(path.join(vault, 'Laborbuch', 'ST250', 'ST250.md'), 'x')
    const echt: string[] = []
    for (let d = 20; d <= 31; d++) echt.push(`2026-10-${d}`)
    for (let d = 1; d <= 8; d++) echt.push(`2026-11-0${d}`)
    for (const tag of echt) await sichere(vault, basis, tag, { aufraeumen: true })
    const vorher = (await staende(basis)).map((s) => s.tag)
    // die Uhr springt ein Jahr nach vorn und bleibt drei Tage so: gezählt wird über die Stände, nicht ab „heute“, also
    // bleiben 14 Tage, 8 Wochen und 12 Monate der echten Geschichte (abzüglich der falschen Tage) stehen
    for (const tag of ['2027-11-08', '2027-11-09', '2027-11-10']) await sichere(vault, basis, tag, { aufraeumen: true })
    const nachher = (await staende(basis)).map((s) => s.tag)
    const echteUebrig = nachher.filter((x) => x < '2027')
    assert.ok(echteUebrig.length >= 11, echteUebrig.join(', '))
    // die elf neuesten echten Tage sind alle noch da (dazu der Wochenstand davor)
    for (const x of vorher.slice(-11)) assert.ok(echteUebrig.includes(x), x)
    // wieder richtig gestellt: die Stände in der Zukunft bleiben und werden genannt
    const r = await raeumeAuf(basis, '2026-11-09')
    assert.match(String(r?.hinweise[0]), /Datum nach heute \(2027-11-10\)/)
    assert.deepEqual(r?.fehler, [])
    // heute bleiben alle, früher je Tag der neueste
    assert.deepEqual(zuEntfernen(['2026-11-07', '2026-11-07_02', '2026-11-08', '2026-11-08_02'], '2026-11-08'), ['2026-11-07'])
  } finally {
    fs.rmSync(wurzel, { recursive: true, force: true })
  }
})

test('Sicherung: eine selten angesteckte Platte wird trotzdem aufgeräumt; weitere Stände bekommen den nächsten freien Namen (08.11.2026)', () => {
  // ein Stand alle 21 Tage über zwei Jahre: es bleiben höchstens 14 Tage, 8 Wochen und 12 Monate, also nie alle
  const tage: string[] = []
  for (let d = new Date(Date.UTC(2025, 0, 1)); d <= new Date(Date.UTC(2026, 11, 31)); d = new Date(d.getTime() + 21 * 86_400_000)) tage.push(d.toISOString().slice(0, 10))
  const weg = zuEntfernen(tage, tage[tage.length - 1])
  const bleibt = tage.filter((x) => !weg.includes(x))
  assert.ok(weg.length > 0)
  assert.ok(bleibt.length <= 14 + 8 + 12)
  assert.ok(bleibt.includes(tage[tage.length - 1]))
})

test('Sicherung: nächster freier Name auch nach einer Lücke (z. B. ein Stand im Explorer gelöscht) (08.11.2026)', async () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbsich-'))
  try {
    const vault = path.join(wurzel, 'Claude')
    const basis = path.join(wurzel, 'Sicherungen')
    schreibe(path.join(vault, 'Laborbuch', 'ST250', 'ST250.md'), 'x')
    await sichere(vault, basis, '2026-11-08')
    await sichere(vault, basis, '2026-11-08', { erneut: true })
    await sichere(vault, basis, '2026-11-08', { erneut: true })
    fs.rmSync(path.join(basis, '2026-11-08_02'), { recursive: true, force: true })
    const r = await sichere(vault, basis, '2026-11-08', { erneut: true })
    assert.equal(r.neu, true, JSON.stringify(r))
    assert.deepEqual((await staende(basis)).map((s) => s.tag), ['2026-11-08', '2026-11-08_03', '2026-11-08_04'])
  } finally {
    fs.rmSync(wurzel, { recursive: true, force: true })
  }
})

test('Sicherung: Sperre: eine eben angelegte (noch leere) gilt als belegt, eine alte leere und eine eigene aus einem früheren Lauf nicht (08.11.2026)', async () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbsich-'))
  try {
    const vault = path.join(wurzel, 'Claude')
    const basis = path.join(wurzel, 'Sicherungen')
    schreibe(path.join(vault, 'Laborbuch', 'ST250', 'ST250.md'), 'x')
    fs.mkdirSync(basis, { recursive: true })
    const sperre = path.join(basis, '.sperre')
    fs.writeFileSync(sperre, '')
    assert.equal((await sichere(vault, basis, '2026-11-01')).belegt, true)
    // eine Minute später gilt sie als verwaist
    const alt = new Date(Date.now() - 120_000)
    fs.utimesSync(sperre, alt, alt)
    assert.equal((await sichere(vault, basis, '2026-11-01')).neu, true)
    // eine Sperre dieses Prozesses aus einem früheren Lauf (z. B. Platte abgezogen): verwaist
    fs.writeFileSync(sperre, JSON.stringify({ rechner: os.hostname(), pid: process.pid, kennung: 'frueher', seit: Date.now() }))
    assert.equal((await sichere(vault, basis, '2026-11-02')).neu, true)
    // eine fremde, lebende Sperre auf diesem Rechner (der Elternprozess der Tests lebt): belegt, und sie bleibt
    fs.writeFileSync(sperre, JSON.stringify({ rechner: os.hostname(), pid: process.ppid, kennung: 'fremd', seit: Date.now() }))
    assert.equal((await sichere(vault, basis, '2026-11-03')).belegt, true)
    assert.match(fs.readFileSync(sperre, 'utf8'), /fremd/)
  } finally {
    fs.rmSync(wurzel, { recursive: true, force: true })
  }
})

test('Sicherung: Fassungen eines Eintrags und Wiederherstellen Byte für Byte mit Papierkorb, fehlende Dateien zurück, nichts überschrieben (08.11.2026)', async () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbsich-'))
  try {
    const vault = path.join(wurzel, 'Claude')
    const basis = path.join(wurzel, 'Sicherungen')
    const notiz = path.join(vault, 'Laborbuch', 'ST250', 'ST250.md')
    schreibe(notiz, '---\ntitel: Kupplung\n---\nFassung 1\n')
    schreibe(path.join(vault, 'Laborbuch', 'ST250', 'Dateien', 'A.png'), 'A alt')
    schreibe(path.join(vault, 'Laborbuch', 'ST250', 'Dateien', 'B.png'), 'B')
    await sichere(vault, basis, '2026-11-01')
    await sichere(vault, basis, '2026-11-02')
    schreibe(notiz, '---\ntitel: Kupplung\n---\nFassung 2, länger\n')
    await sichere(vault, basis, '2026-11-03')
    // jetzt mit einem Byte, das kein UTF-8 ist (aus einem alten Werkzeug): muss genau so in den Papierkorb
    fs.writeFileSync(notiz, Buffer.concat([Buffer.from('---\ntitel: Neuer Versuch\n---\nFassung 3, 60 '), Buffer.from([0xb0]), Buffer.from('C\n')]))
    const jetztBytes = fs.readFileSync(notiz)
    fs.unlinkSync(path.join(vault, 'Laborbuch', 'ST250', 'Dateien', 'B.png'))
    schreibe(path.join(vault, 'Laborbuch', 'ST250', 'Dateien', 'A.png'), 'A neu')

    const f = await fassungenVon(vault, basis, 'ST250')
    assert.deepEqual(f.map((x) => x.tage), [['2026-11-03'], ['2026-11-02', '2026-11-01']])
    assert.equal(f[0].gleichWieJetzt, false)
    // anderer Titel als jetzt: fällt in der Liste auf
    assert.equal(f[0].titel, 'Kupplung')
    assert.equal(f[0].andererTitel, true)
    assert.deepEqual(await fassungenVon(vault, basis, '../x'), [])

    const r = await stelleWiederHer(vault, basis, '2026-11-01', 'ST250', new Date(2026, 10, 8, 7, 0, 0))
    assert.ok(!('fehler' in r), JSON.stringify(r))
    if ('fehler' in r) return
    assert.equal(fs.readFileSync(notiz, 'utf8'), '---\ntitel: Kupplung\n---\nFassung 1\n')
    assert.equal(r.papierkorb, 'Laborbuch/_Papierkorb/ST250_Fassung_20261108-070000')
    assert.ok(fs.readFileSync(path.join(vault, r.papierkorb, 'ST250.md')).equals(jetztBytes))
    assert.deepEqual(r.zurueck, ['B.png'])
    assert.deepEqual(r.nichtZurueck, [])
    assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST250', 'Dateien', 'A.png'), 'utf8'), 'A neu')
    // die zurückgeholten Dateien sind eigene, beschreibbare Dateien, keine Verknüpfungen in die Sicherung: ändert man
    // sie im Laborbuch, bleiben die Stände, wie sie waren
    const b = path.join(vault, 'Laborbuch', 'ST250', 'Dateien', 'B.png')
    assert.equal(fs.statSync(b).nlink, 1)
    assert.equal(beschreibbar(b), true)
    fs.writeFileSync(b, 'B geändert')
    fs.writeFileSync(notiz, 'geändert')
    assert.equal(fs.readFileSync(path.join(basis, '2026-11-01', 'Laborbuch', 'ST250', 'Dateien', 'B.png'), 'utf8'), 'B')
    assert.equal(fs.readFileSync(path.join(basis, '2026-11-01', 'Laborbuch', 'ST250', 'ST250.md'), 'utf8'), '---\ntitel: Kupplung\n---\nFassung 1\n')
    // passt die Prüfsumme aus der Liste nicht mehr zum Stand, wird nichts zurückgeholt
    const vorher = fs.readFileSync(notiz)
    const falsch = await stelleWiederHer(vault, basis, '2026-11-01', 'ST250', new Date(), '0'.repeat(64))
    assert.ok('fehler' in falsch && /passt nicht mehr zur Liste/.test(falsch.fehler))
    assert.ok(fs.readFileSync(notiz).equals(vorher))
    const richtig = (await fassungenVon(vault, basis, 'ST250')).find((x) => x.tage.includes('2026-11-01'))!
    assert.equal(richtig.sha.length, 64)
    // noch einmal in derselben Sekunde: eigener Ordner im Papierkorb
    const r2 = await stelleWiederHer(vault, basis, '2026-11-01', 'ST250', new Date(2026, 10, 8, 7, 0, 0))
    assert.ok(!('fehler' in r2) && r2.papierkorb.endsWith('-2'))
    // Fehlerfälle
    assert.ok('fehler' in (await stelleWiederHer(vault, basis, '2026-10-01', 'ST250')))
    assert.ok('fehler' in (await stelleWiederHer(vault, basis, '2026-11-01', 'ST999')))
    assert.ok('fehler' in (await stelleWiederHer(vault, basis, '2026-11-01', '..')))
  } finally {
    fs.rmSync(wurzel, { recursive: true, force: true })
  }
})

test('Sicherung: externer Ort nicht im Laborbuch, nicht bei der lokalen Sicherung, nicht in der Cloud; Marke auf der Platte; je Laborbuch ein Ordner (08.11.2026)', async () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbsich-'))
  try {
    const vault = path.join(wurzel, 'Claude')
    const lokal = path.join(wurzel, 'Lokal', 'Laborbuch')
    fs.mkdirSync(vault, { recursive: true })
    assert.equal(externerOrtFehler(path.join(wurzel, 'Platte', 'Sicherung'), vault, lokal), null)
    assert.match(String(externerOrtFehler(path.join(vault, 'Sicherung'), vault)), /im Laborbuch-Ordner/)
    // „..Sicherung“ ist ein Ordner im Laborbuch, kein Weg nach oben
    assert.match(String(externerOrtFehler(path.join(vault, '..Sicherung'), vault)), /im Laborbuch-Ordner/)
    assert.match(String(externerOrtFehler(path.join(lokal, 'Sicherungen', 'x'), vault, lokal)), /lokalen Sicherung/)
    assert.match(String(externerOrtFehler('\\\\server\\freigabe\\Sicherung', vault)), /Netzwerkpfad/)
    assert.match(String(externerOrtFehler('C:\\Users\\x\\Nextcloud\\Sicherung', vault)), /Cloud-Ordner/)
    assert.match(String(externerOrtFehler('C:\\Users\\x\\OneDrive - TU Berlin\\Sicherung', vault)), /Cloud-Ordner/)
    assert.match(String(externerOrtFehler('G:\\Meine Ablage\\Sicherung', vault)), /Cloud-Ordner/)
    assert.match(String(externerOrtFehler('Sicherung', vault)), /ganzen Pfad/)
    // Marke: einmal gesetzt, bleibt sie; eine andere Platte hat keine oder eine andere
    const platte = path.join(wurzel, 'Platte')
    const id = await setzePlattenMarke(platte)
    assert.equal(await setzePlattenMarke(platte), id)
    assert.equal(await plattenMarke(platte), id)
    assert.equal(await plattenMarke(path.join(wurzel, 'Fremd')), null)
    // Schlüssel je Laborbuch, in jeder Schreibweise derselbe
    assert.notEqual(laborbuchSchluessel('C:\\a\\Claude'), laborbuchSchluessel('C:\\b\\Claude'))
    assert.equal(laborbuchSchluessel('C:\\a\\Claude\\'), laborbuchSchluessel('c:\\A\\claude'))
    assert.match(laborbuchSchluessel('C:\\a\\Claude'), /^claude_[0-9a-f]{8}$/)
  } finally {
    fs.rmSync(wurzel, { recursive: true, force: true })
  }
})
