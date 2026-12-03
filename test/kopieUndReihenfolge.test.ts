import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ansatzProduktId, idsFuerZweitenAnsatz, kopieFelder, kopiereAnsatz, naechsteProduktId, neueProduktId, neuerSchemaName, produktIdAendern } from '../src/shared/kopie.ts'
import { leseReihenfolge, ordne, reihenfolgeText, verschiebe } from '../src/shared/reihenfolge.ts'
import { pruefeEintrag } from '../src/shared/pruefeEintrag.ts'
import { Schreibzugriff } from '../src/main/schreibzugriff.ts'
import type { Eintrag } from '../src/shared/typen'

// Erfundene Vorlage: zwei Ansätze, eingesetzte Mengen, Ausbeute, Daten und ein offener Vorschlag von Claude
const VORLAGE = {
  format: 2,
  typ: 'ansatz',
  nr: 'ST201',
  datum: '2026-10-14',
  projekt: 'Projekt A',
  titel: 'Amidkupplung',
  ansaetze: [
    {
      id: 'A',
      titel: 'in DCM',
      schema: 'Dateien/ST201-A_Schema.svg',
      stoffe: [
        { name: 'Benzoesäure', rolle: 'edukt', bezug: true, smiles: 'OC(=O)c1ccccc1', mw: '122.12', menge_mg: '122.1', quelle: 'ST350', herkunft: { mw: 'ketcher' } },
        { name: 'Benzylamin', rolle: 'edukt', mw: '107.15', dichte: '0.981', aequiv: '1.1', volumen_uL: '120' },
        { name: 'EDC·HCl', rolle: 'reagenz', mw: '191.71', aequiv: '1.2', von: 'claude', status: 'uebernommen', datum: '2026-10-14' },
        { name: 'DIPEA', rolle: 'base', aequiv: '2.5', von: 'claude', status: 'vorschlag', datum: '2026-10-14' },
        { name: 'DCM', rolle: 'loesungsmittel', konz_M: '0.2', volumen_mL: '5' }
      ],
      produkte: [{ id: 'ST201-A', name: 'N-Benzylbenzamid', mw: '211.26', ausbeute_mg: '183.8', reinheit: '> 95 %', herkunft: { mw: 'ketcher', ausbeute_mg: 'claude' } }]
    },
    { id: 'B', stoffe: [], produkte: [{ id: 'ST201-B' }] }
  ],
  daten: [{ art: 'NMR', pfad: 'NMR/ST201-A_1H', verknuepft: 'basti', datum: '2026-10-15' }]
}

test('Kopie: Stoffe mit Äquivalenten, ohne Mengen, Ausbeuten, Daten und offene Vorschläge', () => {
  const k = kopieFelder(VORLAGE, { nr: 'ST305', datum: '2026-10-22', projekt: 'Projekt B', titel: 'Amidkupplung, Wiederholung' })
  assert.deepEqual(k, {
    format: 2,
    typ: 'ansatz',
    nr: 'ST305',
    datum: '2026-10-22',
    projekt: 'Projekt B',
    titel: 'Amidkupplung, Wiederholung',
    ansaetze: [
      {
        id: 'A',
        titel: 'in DCM',
        schema: 'Dateien/ST305-A_Schema.svg',
        stoffe: [
          { name: 'Benzoesäure', rolle: 'edukt', bezug: true, smiles: 'OC(=O)c1ccccc1', mw: '122.12', herkunft: { mw: 'ketcher' } },
          { name: 'Benzylamin', rolle: 'edukt', mw: '107.15', dichte: '0.981', aequiv: '1.1' },
          { name: 'EDC·HCl', rolle: 'reagenz', mw: '191.71', aequiv: '1.2', von: 'claude', status: 'uebernommen', datum: '2026-10-14' },
          { name: 'DCM', rolle: 'loesungsmittel', konz_M: '0.2' }
        ],
        produkte: [{ id: 'ST305-A', name: 'N-Benzylbenzamid', mw: '211.26', herkunft: { mw: 'ketcher' } }]
      },
      { id: 'B', stoffe: [], produkte: [{ id: 'ST305-B' }] }
    ]
  })
  assert.deepEqual(pruefeEintrag(k).filter((b) => b.art === 'fehler'), [])
  // die Vorlage bleibt unverändert
  assert.equal(VORLAGE.ansaetze[0].stoffe[0].menge_mg, '122.1')
})

test('Ansatz kopieren: gleiche Stoffe mit Äquivalenten und Schema, ohne Mengen, Ausbeuten und Kurzbeschreibung', () => {
  const a = { ...VORLAGE.ansaetze[0], stoffe: [...VORLAGE.ansaetze[0].stoffe, { name: 'TFA', rolle: 'reagenz', aequiv: '10', stufe: 2, volumen_uL: '50' }] }
  assert.deepEqual(kopiereAnsatz(a, 'ST201', 'C'), {
    id: 'C',
    schema: 'Dateien/ST201-A_Schema.svg',
    stoffe: [
      { name: 'Benzoesäure', rolle: 'edukt', bezug: true, smiles: 'OC(=O)c1ccccc1', mw: '122.12', herkunft: { mw: 'ketcher' } },
      { name: 'Benzylamin', rolle: 'edukt', mw: '107.15', dichte: '0.981', aequiv: '1.1' },
      { name: 'EDC·HCl', rolle: 'reagenz', mw: '191.71', aequiv: '1.2', von: 'claude', status: 'uebernommen', datum: '2026-10-14' },
      { name: 'DCM', rolle: 'loesungsmittel', konz_M: '0.2' },
      { name: 'TFA', rolle: 'reagenz', aequiv: '10', stufe: 2 }
    ],
    produkte: [{ id: 'ST201-C', name: 'N-Benzylbenzamid', mw: '211.26', herkunft: { mw: 'ketcher' } }]
  })
  assert.deepEqual(kopiereAnsatz({ id: 'A', stoffe: [] }, 'ST201', 'B'), { id: 'B', stoffe: [], produkte: [{ id: 'ST201-B' }] })
  assert.equal(ansatzProduktId('ST201', 'ST201', 'A', 'B'), 'ST201-B')
  assert.equal(ansatzProduktId('st201-a2', 'ST201', 'A', 'C'), 'ST201-C2')
  assert.equal(ansatzProduktId('Probe 1', 'ST201', 'A', 'C'), 'Probe 1')
})

test('Zweiter Ansatz: Produkt STxxx wird STxxx-A, Verweise unter Daten ziehen mit', () => {
  const felder = {
    nr: 'ST210',
    ansaetze: [{ id: 'A', stoffe: [], produkte: [{ id: 'ST210', name: 'X' }, { id: 'Nebenprodukt' }] }],
    daten: [{ pfad: 'NMR/ST210_1H.zip', zu: 'ST210' }, { pfad: 'MS Data/ST210.zip', zu: ['st210', 'Nebenprodukt'] }, { pfad: 'NMR/ST210_13C.zip' }]
  }
  assert.deepEqual(idsFuerZweitenAnsatz(felder), {
    alt: 'ST210',
    neu: 'ST210-A',
    aenderungen: [
      { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'id'], wert: 'ST210-A' },
      { art: 'setze', pfad: ['daten', 0, 'zu'], wert: 'ST210-A' },
      { art: 'setze', pfad: ['daten', 1, 'zu'], wert: ['ST210-A', 'Nebenprodukt'] }
    ]
  })
  // schon zwei Ansätze oder schon STxxx-A: nichts zu tun
  assert.equal(idsFuerZweitenAnsatz({ ...felder, ansaetze: [...felder.ansaetze, { id: 'B' }] }), null)
  assert.equal(idsFuerZweitenAnsatz({ nr: 'ST210', ansaetze: [{ id: 'A', produkte: [{ id: 'ST210-A' }] }] }), null)
})

test('Weiteres Produkt bekommt die Nummer (ohne -2), ein zweites STxxx-2 zieht beim zweiten Ansatz mit', () => {
  // seit 07.11.2026 (Rückmeldung): nur die Nummer, auch wenn sie schon vergeben ist; bei mehreren Ansätzen Nummer-Ansatz
  const st230 = { nr: 'ST230', ansaetze: [{ id: 'A', produkte: [{ id: 'ST230' }] }, { id: 'C', produkte: [] }] }
  assert.equal(naechsteProduktId(st230, 0), 'ST230-A')
  st230.ansaetze[0].produkte.push({ id: 'ST230-A' })
  assert.equal(naechsteProduktId(st230, 0), 'ST230-A')
  assert.equal(naechsteProduktId(st230, 1), 'ST230-C')
  const einer = { nr: 'ST210', ansaetze: [{ id: 'A', produkte: [{ id: 'ST210' }, { id: 'st210-2' }] }] }
  assert.equal(naechsteProduktId(einer, 0), 'ST210')
  assert.equal(naechsteProduktId({ nr: 'ST211', ansaetze: [{ id: 'A', produkte: [] }] }, 0), 'ST211')
  const z = idsFuerZweitenAnsatz({ ...einer, daten: [{ pfad: 'NMR/x.zip', zu: 'ST210-2' }] })!
  assert.deepEqual(z.aenderungen, [
    { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'id'], wert: 'ST210-A' },
    { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 1, 'id'], wert: 'ST210-A2' },
    { art: 'setze', pfad: ['daten', 0, 'zu'], wert: 'ST210-A2' }
  ])
})

test('Produkt-ID von Hand ändern: Daten ziehen bei einer eindeutigen ID mit, bei einer doppelten hängen sie an beiden', () => {
  const felder = {
    nr: 'ST230',
    ansaetze: [{ id: 'A', produkte: [{ id: 'ST230' }, { id: 'ST230-A' }, { id: 'ST230-A' }] }],
    daten: [{ pfad: 'NMR/a.zip', zu: 'ST230' }, { pfad: 'NMR/b.zip', zu: 'ST230-A' }]
  }
  assert.deepEqual(produktIdAendern(felder, 0, 0, 'ST230-A1'), [
    { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'id'], wert: 'ST230-A1' },
    { art: 'setze', pfad: ['daten', 0, 'zu'], wert: 'ST230-A1' }
  ])
  // ST230-A gibt es zweimal: welches Produkt mit b.zip gemeint war, ist offen; die Verknüpfung galt für beide und
  // bleibt deshalb an ST230-A und kommt an ST230-C dazu, statt still nur beim anderen Produkt zu hängen
  assert.deepEqual(produktIdAendern(felder, 0, 2, 'ST230-C'), [
    { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 2, 'id'], wert: 'ST230-C' },
    { art: 'setze', pfad: ['daten', 1, 'zu'], wert: ['ST230-A', 'ST230-C'] }
  ])
  assert.deepEqual(produktIdAendern(felder, 0, 1, ''), [{ art: 'entferne', pfad: ['ansaetze', 0, 'produkte', 1, 'id'] }])
})

test('Neue Namen für Produkt-IDs und Schema', () => {
  assert.equal(neueProduktId('ST201', 'ST201', 'ST305'), 'ST305')
  assert.equal(neueProduktId('st201-B', 'ST201', 'ST305'), 'ST305-B')
  assert.equal(neueProduktId('Probe 1', 'ST201', 'ST305'), 'Probe 1')
  assert.equal(neuerSchemaName('Dateien/ST201-A_Schema.svg', 'ST201', 'ST305'), 'Dateien/ST305-A_Schema.svg')
  assert.equal(neuerSchemaName('Dateien/Vorlage_Schema.png', 'ST201', 'ST305'), 'Dateien/Vorlage_Schema.png')
})

test('Reihenfolge: Fehlende oben nach Nummer, Gezogenes in der gespeicherten Folge', () => {
  const liste = ['ST201', 'ST202', 'ST203', 'ST204'].map((nr) => ({ ordner: nr, nr }))
  assert.deepEqual(
    ordne(liste, []).map((e) => e.nr),
    ['ST204', 'ST203', 'ST202', 'ST201']
  )
  assert.deepEqual(
    ordne(liste, ['ST201', 'ST203', 'weg', 'ST202']).map((e) => e.nr),
    ['ST204', 'ST201', 'ST203', 'ST202']
  )
  assert.deepEqual(verschiebe(['a', 'b', 'c'], 'c', 'a'), ['c', 'a', 'b'])
  assert.deepEqual(verschiebe(['a', 'b', 'c'], 'a', null), ['b', 'c', 'a'])
  assert.deepEqual(verschiebe(['a', 'b', 'c'], 'a', 'x'), ['a', 'b', 'c'])
  assert.deepEqual(leseReihenfolge(reihenfolgeText(['a', 'b'])), ['a', 'b'])
  assert.deepEqual(leseReihenfolge('kaputt'), [])
})

let vault = ''
let s: Schreibzugriff
before(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'lbkopie-'))
  fs.mkdirSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch'), { recursive: true })
  fs.writeFileSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch', 'data.json'), JSON.stringify({ projekte: [{ name: 'Projekt A', farbe: '#643779' }] }))
  s = new Schreibzugriff(vault)
})
after(() => fs.rmSync(vault, { recursive: true, force: true }))

test('Kopieren in der Nextcloud: neue Notiz, Schema mit neuem Namen, Vorlage unverändert', async () => {
  fs.mkdirSync(path.join(vault, 'Laborbuch', 'ST201', 'Dateien'), { recursive: true })
  const { kopfAusWerten } = await import('../src/main/kopfAendern.ts')
  const alt = `---\n${kopfAusWerten(VORLAGE)}---\n# ST201 · Amidkupplung\n\n## Durchführung\n\n- Foto: ![](Dateien/Foto.png)\n`
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'ST201', 'ST201.md'), alt)
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'ST201', 'Dateien', 'ST201-A_Schema.svg'), '<svg/>')
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'ST201', 'Dateien', 'ST201-A_Schema.ket'), '{}')

  assert.deepEqual(await s.kopiere('ST201', { nr: 'ST305', datum: '2026-10-22', projekt: 'Projekt A', titel: 'Wiederholung' }), { ordner: 'ST305' })
  const neu = (await s.lade('ST305')) as Eintrag
  assert.equal((neu.felder.ansaetze as { stoffe: unknown[] }[])[0].stoffe.length, 4)
  assert.equal(neu.felder.daten, undefined)
  assert.match(neu.text, /^# ST305 · Wiederholung\n\nNach Vorlage ST201\.\n/)
  assert.ok(!neu.text.includes('Foto'))
  assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST305', 'Dateien', 'ST305-A_Schema.svg'), 'utf8'), '<svg/>')
  assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST305', 'Dateien', 'ST305-A_Schema.ket'), 'utf8'), '{}')
  assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST201', 'ST201.md'), 'utf8'), alt)

  assert.match(String(((await s.kopiere('ST201', { nr: 'ST305', datum: '2026-10-22', projekt: 'Projekt A', titel: 'x' })) as { fehler: string }).fehler), /gibt es schon/)
  assert.match(String(((await s.kopiere('../ST201', { nr: 'ST306', datum: '2026-10-22', projekt: 'Projekt A', titel: 'x' })) as { fehler: string }).fehler), /Ungültig/)
})

test('Verschieben schreibt die ganze Reihenfolge und übernimmt eine Fassung vom anderen Rechner', async () => {
  for (const nr of ['ST202', 'ST203']) await s.neu({ nr, datum: '2026-10-22', projekt: 'Projekt A', titel: nr })
  // Liste ohne Datei: ST305, ST203, ST202, ST201
  const r1 = await s.verschiebe('ST201', 'ST305')
  assert.ok('liste' in r1)
  assert.deepEqual(
    r1.liste.map((e) => e.ordner),
    ['ST201', 'ST305', 'ST203', 'ST202']
  )
  const datei = path.join(vault, 'Laborbuch', 'reihenfolge.json')
  assert.deepEqual(leseReihenfolge(fs.readFileSync(datei, 'utf8')), ['ST201', 'ST305', 'ST203', 'ST202'])
  // der andere Rechner hat inzwischen anders sortiert; die Verschiebung gilt für dessen Fassung
  fs.writeFileSync(datei, reihenfolgeText(['ST202', 'ST203', 'ST305', 'ST201']))
  const r2 = await s.verschiebe('ST201', null)
  assert.ok('liste' in r2)
  assert.deepEqual(
    r2.liste.map((e) => e.ordner),
    ['ST202', 'ST203', 'ST305', 'ST201']
  )
  const r3 = await s.verschiebe('ST201', 'ST202')
  assert.ok('liste' in r3)
  assert.deepEqual(
    r3.liste.map((e) => e.ordner),
    ['ST201', 'ST202', 'ST203', 'ST305']
  )
  assert.ok('fehler' in (await s.verschiebe('ST999', null)))
  assert.ok('fehler' in (await s.verschiebe('ST201', '../x')))
})

test('Kopie: der Gehalt (z. B. NaH 60 %) kommt mit (08.11.2026)', () => {
  const k = kopieFelder({ nr: 'ST210', ansaetze: [{ id: 'A', stoffe: [{ name: 'NaH', rolle: 'reagenz', aequiv: '1.2', mw: '24', gehalt_prozent: '60', menge_mg: '40' }], produkte: [{ id: 'ST210' }] }] }, { nr: 'ST211', datum: '2026-11-08', projekt: 'P', titel: 'T' })
  const z = (k.ansaetze as any)[0].stoffe[0]
  assert.equal(z.gehalt_prozent, '60')
  assert.equal(z.menge_mg, undefined)
  assert.equal((kopiereAnsatz({ id: 'A', stoffe: [{ name: 'NaH', gehalt_prozent: '60' }], produkte: [] }, 'ST210', 'B').stoffe as any)[0].gehalt_prozent, '60')
})
