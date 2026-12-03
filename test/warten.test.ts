// Auf Messdaten warten (warten.ts): Eintragen, was schon da ist, neu und fertig erkennen, abgelaufen melden
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { aktuelleTreffer, beendeWarten, leseWarten, musterRegex, neuInDerWartezeit, trageWartenEin, Waechter, wartenFuer, wartenText, type Warten } from '../src/main/warten.ts'

let wurzel = ''
let vault = ''
const orte = () => ({ wurzel, ordner: ['NMR', 'MS Data'] })
before(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbwarten-'))
  vault = path.join(wurzel, 'Claude')
  fs.mkdirSync(path.join(wurzel, 'NMR', 'ST250_1H'), { recursive: true })
  fs.mkdirSync(path.join(wurzel, 'MS Data'), { recursive: true })
  fs.writeFileSync(path.join(wurzel, 'MS Data', 'ST250_LCMS_1.zip'), 'alt')
  process.env.LABORBUCH_WARTEN_DATEI = path.join(wurzel, 'home', 'warten.json')
})
after(() => {
  delete process.env.LABORBUCH_WARTEN_DATEI
  fs.rmSync(wurzel, { recursive: true, force: true })
})

test('Muster: Teil des Namens oder mit * und ?, Groß und klein egal', () => {
  assert.ok(musterRegex('lcms_2').test('ST250_LCMS_2.zip'))
  assert.ok(!musterRegex('ST250*LCMS').test('ST250_LCMS_2.zip'))
  assert.ok(musterRegex('ST250*LCMS*').test('ST250_LCMS_2.zip'))
  assert.ok(musterRegex('st25?_1h').test('ST250_1H'))
  assert.ok(!musterRegex('a.b').test('aXb'))
})

test('Eintragen merkt, was schon da ist; neu und fertig wird gemeldet, dann endet das Warten', async () => {
  const w = trageWartenEin({ vault, orte: orte(), ordner: 'ST250', nummern: ['ST250'], muster: null, auftrag: 'LC-MS auswerten', stunden: 24 })
  assert.deepEqual(w.bekannt.sort(), ['MS Data/ST250_LCMS_1.zip', 'NMR/ST250_1H'])
  assert.equal(wartenFuer(vault, 'ST250').length, 1)
  assert.equal(wartenFuer(vault, 'ST251').length, 0)
  const gemeldet: [Warten, string[] | null][] = []
  let laeuft = false
  const waechter = new Waechter(vault, orte, () => laeuft, async (x, neu) => (gemeldet.push([x, neu]), true), 0)
  await waechter.pruefe()
  assert.equal(gemeldet.length, 0) // nichts Neues
  fs.writeFileSync(path.join(wurzel, 'MS Data', 'ST250_LCMS_2.zip'), 'neu')
  await waechter.pruefe()
  assert.equal(gemeldet.length, 0) // erst einmal gesehen: vielleicht wird noch geschrieben
  laeuft = true
  await waechter.pruefe()
  assert.equal(gemeldet.length, 0) // Claude arbeitet gerade in diesem Gespräch: später
  laeuft = false
  await waechter.pruefe()
  assert.equal(gemeldet.length, 1)
  assert.deepEqual(gemeldet[0][1], ['MS Data/ST250_LCMS_2.zip'])
  assert.equal(gemeldet[0][0].auftrag, 'LC-MS auswerten')
  assert.equal(wartenFuer(vault, 'ST250').length, 0)
})

test('Wird noch geschrieben (Größe ändert sich), wartet der Wächter; mit Muster nur, was dazu passt', async () => {
  trageWartenEin({ vault, orte: orte(), ordner: 'ST250', nummern: ['ST250'], muster: 'ST250*13C*', auftrag: '13C auswerten', stunden: 24 })
  const gemeldet: string[][] = []
  const waechter = new Waechter(vault, orte, () => false, async (_x, neu) => (gemeldet.push(neu ?? []), true), 0)
  fs.writeFileSync(path.join(wurzel, 'NMR', 'ST250_19F.zip'), 'passt nicht')
  fs.writeFileSync(path.join(wurzel, 'NMR', 'ST250_13C.zip'), 'a')
  await waechter.pruefe()
  fs.appendFileSync(path.join(wurzel, 'NMR', 'ST250_13C.zip'), 'bb')
  await waechter.pruefe()
  assert.equal(gemeldet.length, 0)
  await waechter.pruefe()
  assert.deepEqual(gemeldet, [['NMR/ST250_13C.zip']])
  assert.deepEqual(aktuelleTreffer(orte(), { nummern: ['ST250'], muster: 'ST250*13C*' }).map((f) => f.pfad), ['NMR/ST250_13C.zip'])
})

test('Abgelaufen: gemeldet mit null, dann weg; Abbrechen löscht nur das genannte', async () => {
  const jetzt = new Date('2026-11-11T10:00:00Z')
  const a = trageWartenEin({ vault, orte: orte(), ordner: 'ST250', nummern: ['ST250'], muster: 'nie', auftrag: 'x', stunden: 1, jetzt })
  const b = trageWartenEin({ vault, orte: orte(), ordner: 'ST251', nummern: ['ST251'], muster: null, auftrag: 'y', stunden: 24 })
  const gemeldet: (string[] | null)[] = []
  const waechter = new Waechter(vault, orte, () => false, async (_x, neu) => (gemeldet.push(neu), true), 0)
  await waechter.pruefe(jetzt.getTime() + 2 * 3600_000)
  assert.deepEqual(gemeldet, [null])
  assert.deepEqual(leseWarten().map((w) => w.id), [b.id])
  beendeWarten([b.id])
  assert.equal(leseWarten().length, 0)
  assert.ok(a.bis < new Date(jetzt.getTime() + 2 * 3600_000).toISOString())
  // ohne Muster und ohne Nummer, aus der sich eins bilden lässt: Fehler statt Warten auf alles
  assert.throws(() => trageWartenEin({ vault, orte: orte(), ordner: 'X', nummern: ['Probe'], muster: null, auftrag: 'z', stunden: 1 }), /muster/)
})

// Auswertung der Chats vom 19.11.2026, Fund D 1 und 3: die Proben hießen anders als erwartet, eine Messung lag unter einer
// anderen Nummer des Stoffs
test('Alles Neue: jede neue Datei meldet sich; weitere Nummern zählen mit; was nicht passte, lässt sich nennen', async () => {
  const seit = new Date(Date.now() - 1000).toISOString()
  const w = trageWartenEin({ vault, orte: orte(), ordner: 'ST260', nummern: ['ST260'], muster: null, alles: true, auftrag: 'Fraktionen auswerten', stunden: 24 })
  assert.equal(w.alles, true)
  assert.match(wartenText(w), /alles Neue in den Rohdatenordnern/)
  const gemeldet: string[][] = []
  const waechter = new Waechter(vault, orte, () => false, async (_x, neu) => (gemeldet.push(neu ?? []), true), 0)
  fs.writeFileSync(path.join(wurzel, 'MS Data', 'ST-385_2Chloro_F1.zip'), 'x')
  await waechter.pruefe()
  await waechter.pruefe()
  assert.deepEqual(gemeldet, [['MS Data/ST-385_2Chloro_F1.zip']])
  // weitere Nummern: auch Rohdaten unter der Verbindungsnummer passen
  const v = trageWartenEin({ vault, orte: orte(), ordner: 'ST261', nummern: ['ST261', 'VB0850'], muster: null, auftrag: 'HRMS', stunden: 24 })
  fs.writeFileSync(path.join(wurzel, 'MS Data', 'VB0850.raw'), 'x')
  assert.ok(aktuelleTreffer(orte(), v).some((f) => f.pfad === 'MS Data/VB0850.raw'))
  beendeWarten([v.id])
  // neu in der Wartezeit, ohne die genannten Treffer; eine Datei von vor einer Stunde zählt nicht
  const vorher = new Date(Date.now() - 3600_000)
  fs.utimesSync(path.join(wurzel, 'MS Data', 'ST250_LCMS_1.zip'), vorher, vorher)
  const neu = neuInDerWartezeit(orte(), seit, ['MS Data/VB0850.raw'])
  assert.ok(neu.includes('MS Data/ST-385_2Chloro_F1.zip'), neu.join(', '))
  assert.ok(!neu.includes('MS Data/VB0850.raw'))
  assert.ok(!neu.includes('MS Data/ST250_LCMS_1.zip'))
})
