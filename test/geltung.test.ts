// Module für alle Ansätze oder je Ansatz (Wunsch vom 18.11.2026)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { geltungVon, inhaltBei, modulVonFeld, schaltbar, umschaltFrage, umschalten } from '../src/shared/geltung.ts'
import { wendeAufWerteAn } from '../src/shared/aenderungen.ts'

const NAMEN = ['Ansatz A', 'Ansatz B', 'Ansatz C']
const eintrag = (extra: Record<string, unknown> = {}, ansaetze: Record<string, unknown>[] = [{ id: 'A' }, { id: 'B' }, { id: 'C' }]) => ({ nr: 'AB201', ansaetze, ...extra })

test('Vorgabe: Beschreibung und Bilder je Ansatz, die übrigen für alle, die Reaktion immer je Ansatz', () => {
  const f = eintrag()
  assert.equal(geltungVon(f, 'beschreibung'), 'je')
  assert.equal(geltungVon(f, 'beschreibung:2'), 'je')
  assert.equal(geltungVon(f, 'bilder'), 'je')
  assert.equal(geltungVon(f, 'stoppuhr'), 'alle')
  assert.equal(geltungVon(f, 'literatur:2'), 'alle')
  assert.equal(geltungVon({ ...f, geltung: { stoppuhr: 'je', reaktion: 'alle' } }, 'stoppuhr'), 'je')
  assert.equal(geltungVon({ ...f, geltung: { reaktion: 'alle' } }, 'reaktion'), 'je')
  assert.ok(schaltbar('material:3') && !schaltbar('daten') && !schaltbar('ablauf') && !schaltbar('reaktion'))
})

test('Nach „für alle“: Rückfrage nur, wenn weitere Ansätze eigene Inhalte haben; zusammenführen mit Überschriften', () => {
  const f = eintrag({ beschreibung_2: 'Säule A' }, [{ id: 'A' }, { id: 'B', beschreibung_2: 'Säule B' }, { id: 'C' }])
  assert.deepEqual(umschaltFrage(f, 'beschreibung:2'), { ziel: 'alle', andere: [1], leere: [2] })
  assert.equal(umschaltFrage(eintrag({ beschreibung_2: 'nur A' }), 'beschreibung:2'), null)
  const r = umschalten(f, 'beschreibung:2', 'zusammen', NAMEN)
  const nach = wendeAufWerteAn(f, r.aenderungen) as Record<string, unknown>
  assert.equal(nach.beschreibung_2, '### Ansatz A\n\nSäule A\n\n### Ansatz B\n\nSäule B')
  assert.equal((nach.ansaetze as Record<string, unknown>[])[1].beschreibung_2, undefined)
  assert.deepEqual(nach.geltung, { 'beschreibung:2': 'alle' })
  // nur A: die Texte von B bleiben gespeichert und kommen beim Zurückschalten wieder
  const nurA = wendeAufWerteAn(f, umschalten(f, 'beschreibung:2', 'nurA', NAMEN).aenderungen) as Record<string, unknown>
  assert.equal((nurA.ansaetze as Record<string, unknown>[])[1].beschreibung_2, 'Säule B')
  assert.equal(nurA.beschreibung_2, 'Säule A')
  const zurueck = wendeAufWerteAn(nurA, umschalten(nurA, 'beschreibung:2', 'lassen', NAMEN).aenderungen) as Record<string, unknown>
  assert.equal(geltungVon(zurueck, 'beschreibung:2'), 'je')
  assert.equal(inhaltBei(zurueck, 'beschreibung:2', 1).beschreibung_2, 'Säule B')
})

test('Die erste Beschreibung zusammenführen: neuer Text der Notiz, die der Ansätze entfallen', () => {
  const f = eintrag({}, [{ id: 'A' }, { id: 'B', beschreibung: 'Text B' }, { id: 'C', beschreibung: 'Text C' }])
  assert.deepEqual(umschaltFrage(f, 'beschreibung', 'Text A')?.andere, [1, 2])
  const r = umschalten(f, 'beschreibung', 'zusammen', NAMEN, 'Text A')
  assert.equal(r.textNeu, '### Ansatz A\n\nText A\n\n### Ansatz B\n\nText B\n\n### Ansatz C\n\nText C')
  const nach = wendeAufWerteAn(f, r.aenderungen) as Record<string, unknown>
  assert.ok((nach.ansaetze as Record<string, unknown>[]).every((a) => a.beschreibung === undefined))
})

test('Listen zusammenführen ohne doppelte Zeilen', () => {
  const q1 = { titel: 'Quelle 1' }
  const f = eintrag({ literatur: [q1] }, [{ id: 'A' }, { id: 'B', literatur: [q1, { titel: 'Quelle 2' }] }, { id: 'C' }])
  const nach = wendeAufWerteAn({ ...f, geltung: {} }, umschalten({ ...f, geltung: { literatur: 'je' } }, 'literatur', 'zusammen', NAMEN).aenderungen) as Record<string, unknown>
  assert.deepEqual(nach.literatur, [q1, { titel: 'Quelle 2' }])
})

test('Nach „je Ansatz“: in leere Ansätze kopieren, eigene Inhalte bleiben', () => {
  const uhr = { name: 'Rühren', marken: [1, 2] }
  const f = eintrag({ stoppuhr: uhr }, [{ id: 'A' }, { id: 'B', stoppuhr: { name: 'eigene' } }, { id: 'C' }])
  assert.deepEqual(umschaltFrage(f, 'stoppuhr'), { ziel: 'je', andere: [1], leere: [2] })
  const nach = wendeAufWerteAn(f, umschalten(f, 'stoppuhr', 'kopieren', NAMEN).aenderungen) as Record<string, unknown>
  const an = nach.ansaetze as Record<string, unknown>[]
  assert.deepEqual(an[1].stoppuhr, { name: 'eigene' })
  assert.deepEqual(an[2].stoppuhr, uhr)
  assert.equal(geltungVon(nach, 'stoppuhr'), 'je')
  // ohne Inhalt bei A keine Rückfrage
  assert.equal(umschaltFrage(eintrag(), 'stoppuhr'), null)
  // Bilder nie
  assert.equal(umschaltFrage(eintrag(), 'bilder'), null)
})

test('Modul eines Felds', () => {
  assert.equal(modulVonFeld('beschreibung_2'), 'beschreibung:2')
  assert.equal(modulVonFeld('stoppuhren_3'), 'stoppuhr:3')
  assert.equal(modulVonFeld('literatur'), 'literatur')
  assert.equal(modulVonFeld('beschreibung'), null)
  assert.equal(modulVonFeld('stoffe'), null)
})

test('Ansatz A entfernen: Module je Ansatz rücken nach, Module für alle bleiben', async () => {
  const { ansatzEntfernenAenderungen, ansatzAbgang } = await import('../src/shared/ansatzInhalt.ts')
  const f = {
    nr: 'AB204',
    geltung: { stoppuhr: 'je', literatur: 'alle' },
    stoppuhr: { name: 'A' },
    literatur: [{ titel: 'für alle' }],
    ansaetze: [{ id: 'A' }, { id: 'B', stoppuhr: { name: 'B' }, literatur: [{ titel: 'versteckt' }] }]
  }
  const nach = wendeAufWerteAn(f, ansatzEntfernenAenderungen(f, 0, [])) as Record<string, unknown>
  assert.deepEqual(nach.stoppuhr, { name: 'B' })
  assert.deepEqual(nach.literatur, [{ titel: 'für alle' }])
  // erste Beschreibung für alle: der Text der Notiz bleibt
  const g = { nr: 'AB204', geltung: { beschreibung: 'alle' }, ansaetze: [{ id: 'A' }, { id: 'B', beschreibung: 'alt B' }] }
  assert.equal(ansatzAbgang(g, 0, '# AB204\n\n## Beschreibung\n\nfür alle\n', [])?.text, '# AB204\n\n## Beschreibung\n\nfür alle\n')
})
