import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Schreibzugriff } from '../src/main/schreibzugriff.ts'
import { umbenannteId, umbenannterText } from '../src/main/umbenennen.ts'
import { teileFrontmatter } from '../src/main/laborbuch.ts'
import { sucheRohdaten } from '../src/main/rohdaten.ts'
import { baueStammbaum } from '../src/shared/stammbaum.ts'

// Wegwerf-Laborbuch mit erfundenen Einträgen
let vault = ''
let s: Schreibzugriff
const lb = () => path.join(vault, 'Laborbuch')
const notiz = (nr: string, kopf: string, text: string) => {
  fs.mkdirSync(path.join(lb(), nr, 'Dateien'), { recursive: true })
  fs.writeFileSync(path.join(lb(), nr, `${nr}.md`), `---\nformat: 2\ntyp: ansatz\nnr: ${nr}\ndatum: 2026-10-25\nprojekt: Projekt A\ntitel: Test\n${kopf}---\n\n${text}`)
}
const felder = (ordner: string) => teileFrontmatter(fs.readFileSync(path.join(lb(), ordner, `${ordner}.md`), 'utf8')).felder

before(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'lbumbenennen-'))
  fs.mkdirSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch'), { recursive: true })
  fs.writeFileSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch', 'data.json'), JSON.stringify({ projekte: [{ name: 'Projekt A', farbe: '#643779' }] }))
  notiz(
    'ST261',
    'ansaetze:\n  - id: A\n    produkte:\n      - id: ST261-A\n      - id: ST2610\n  - id: B\n    produkte:\n      - id: st261-B\ndaten:\n  - datei: x.pdf\n    zu: [ST261-A, ST230]\n  - datei: y.pdf\n    zu: ST261-B\n',
    '# ST261 · Test\n\nFoto: ![[ST261_foto.png]]\n'
  )
  fs.writeFileSync(path.join(lb(), 'ST261', 'Dateien', 'ST261_foto.png'), 'x')
  notiz('ST262', 'ansaetze:\n  - id: A\n    stoffe:\n      - name: Vorstufe\n        quelle: ST261-A\n      - name: Fremd\n        quelle: ST2610\n    produkte:\n      - id: ST262\n', '# ST262 · Weiter\n\nAus ST261-A.\n')
  notiz('ST263', 'ansaetze:\n  - id: A\n    produkte:\n      - id: ST263\n', '# ST263\n\nNichts mit ST2610 oder XST261.\n')
  fs.writeFileSync(path.join(lb(), 'reihenfolge.json'), JSON.stringify({ reihenfolge: ['ST262', 'ST261', 'ST263'] }))
  s = new Schreibzugriff(vault)
})
after(() => fs.rmSync(vault, { recursive: true, force: true }))

test('Produkt-IDs und Überschrift beim Umbenennen', () => {
  assert.equal(umbenannteId('ST261', 'ST261', 'ST300'), 'ST300')
  assert.equal(umbenannteId('st261-B', 'ST261', 'ST300'), 'ST300-B')
  assert.equal(umbenannteId('ST2610', 'ST261', 'ST300'), 'ST2610')
  assert.equal(umbenannteId('ST230', 'ST261', 'ST300'), 'ST230')
  assert.equal(umbenannteId('ST261_1', 'ST261', 'ST300'), 'ST300_1')
  // Überschrift nur, wenn sie mit der Nummer beginnt; Zeilenenden bleiben
  const t = umbenannterText('---\r\nformat: 2\r\nnr: ST261\r\n---\r\n\r\n# ST261 · Test\r\n# ST2610\r\n', 'ST261', 'ST300')
  assert.match(t, /\r\nnr: ST300\r\n/)
  assert.match(t, /\r\n# ST300 · Test\r\n# ST2610\r\n/)
  assert.match(t, /nr_frueher:/)
  // eigene Ansatznummern gehen mit
  const t2 = umbenannterText('---\nformat: 2\nnr: ST261\nansaetze:\n  - id: A\n    nummer: ST261_1\n    produkte:\n      - id: ST261_1\n  - id: B\n    produkte:\n      - id: ST261-B\n---\n\n# ST261\n', 'ST261', 'ST300')
  assert.match(t2, /nummer: ST300_1/)
  assert.match(t2, /id: ST300_1/)
  assert.match(t2, /id: ST300-B/)
})

test('Eintrag umbenennen: Ordner, Notiz, Kopf, Produkte, Daten, Überschrift, Reihenfolge', async () => {
  const e = await s.lade('ST261')
  assert.ok(e)
  assert.deepEqual(await s.umbenennen('ST261', e.stempel, 'ST262'), { fehler: 'ST262 gibt es schon.' })
  assert.deepEqual(await s.umbenennen('ST261', e.stempel, 'ST 300'), { fehler: 'Die Nummer darf Buchstaben, Ziffern, _ - und . enthalten, ohne Leerzeichen, z. B. ST201.' })
  assert.deepEqual(await s.umbenennen('ST261', e.stempel, ' STY_001 '), { ordner: 'STY_001' })
  assert.ok(!fs.existsSync(path.join(lb(), 'ST261')))
  assert.ok(fs.existsSync(path.join(lb(), 'STY_001', 'Dateien', 'ST261_foto.png')), 'Dateinamen bleiben')
  const f = felder('STY_001')
  assert.equal(f.nr, 'STY_001')
  assert.deepEqual(f.nr_frueher, ['ST261'])
  const ansaetze = f.ansaetze as { produkte: { id: string }[] }[]
  assert.deepEqual(ansaetze.map((a) => a.produkte.map((p) => p.id)), [['STY_001-A', 'ST2610'], ['STY_001-B']])
  assert.deepEqual((f.daten as { zu: unknown }[]).map((d) => d.zu), [['STY_001-A', 'ST230'], 'STY_001-B'])
  const text = fs.readFileSync(path.join(lb(), 'STY_001', 'STY_001.md'), 'utf8')
  assert.match(text, /\n# STY_001 · Test\n/)
  assert.match(text, /!\[\[ST261_foto\.png\]\]/)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(lb(), 'reihenfolge.json'), 'utf8')).reihenfolge, ['ST262', 'STY_001', 'ST263'])
  // der andere Eintrag bleibt, wie er ist
  assert.match(fs.readFileSync(path.join(lb(), 'ST262', 'ST262.md'), 'utf8'), /Aus ST261-A\./)
  // aber ihr Verweis (quelle) zeigt auf die neue Nummer, ein ähnlicher fremder bleibt
  const q = (felder('ST262').ansaetze as { stoffe: { quelle: string }[] }[])[0].stoffe.map((z) => z.quelle)
  assert.deepEqual(q, ['STY_001-A', 'ST2610'])
  // alter Stempel gilt nicht mehr
  const r = await s.umbenennen('STY_001', e.stempel, 'ST300')
  assert.ok('fehler' in r)
})

test('Nur Groß- und Kleinschreibung ändern, dann zurück', async () => {
  let e = await s.lade('STY_001')
  assert.ok(e)
  assert.deepEqual(await s.umbenennen('STY_001', e.stempel, 'sty_001'), { ordner: 'sty_001' })
  assert.ok(fs.readdirSync(lb()).includes('sty_001'))
  assert.ok(fs.readdirSync(path.join(lb(), 'sty_001')).includes('sty_001.md'))
  e = await s.lade('sty_001')
  assert.ok(e)
  assert.deepEqual(await s.umbenennen('sty_001', e.stempel, 'ST261'), { ordner: 'ST261' })
  const f = felder('ST261')
  assert.equal(f.nr, 'ST261')
  assert.deepEqual(f.nr_frueher, ['STY_001'])
  assert.deepEqual((f.ansaetze as { produkte: { id: string }[] }[])[0].produkte[0].id, 'ST261-A')
})

test('Rohdaten auch unter früheren Nummern, Stammbaum auch mit freien Nummern', () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbroh-'))
  try {
    fs.mkdirSync(path.join(wurzel, 'NMR'))
    for (const n of ['ST261_1H', 'STY_001_13C', 'ST2610_1H']) fs.writeFileSync(path.join(wurzel, 'NMR', n), 'x')
    const r = sucheRohdaten({ wurzel, ordner: ['NMR'] }, ['ST300', 'ST261', 'STY_001'])
    assert.deepEqual(r.funde.map((x) => x.name), ['ST261_1H', 'STY_001_13C'])
  } finally {
    fs.rmSync(wurzel, { recursive: true, force: true })
  }
  const t = (k: string) => ({ schluessel: k, smiles: k.toLowerCase() })
  const b = baueStammbaum([{ nr: 'STY_001', edukte: [t('A')], produkte: [t('B')] }], [{ nr: 'ST300', ziel: 'STY_001-A', art: 'name' }])
  assert.ok(b.kanten.some((k) => k.von === 'B' && k.nach === 'nr:ST300'))
})
