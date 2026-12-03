import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dauer, leseStoppuhr, MIT_ZEITZONE, neueZeit, zeigeDatum, zeigeDauer, zeigeUhrzeit, zeitAendern, zeitstempel, zeitTeile } from '../src/shared/stoppuhr.ts'

test('Stoppuhr: Uhrzeiten nachträglich ändern, aufgezeichnete bleibt als vorher, Ende und Reaktionsende zusammen', () => {
  const z = (h: number, m: number, s = 0, tag = 13) => zeitstempel(new Date(2026, 10, tag, h, m, s))
  const start = z(20, 14, 20)
  const ende = z(22, 35, 3)
  // neue Zeit aus Datum und/oder Uhrzeit; mit und ohne Sekunden; ungültige Tage und Zeiten nicht
  assert.deepEqual(zeitTeile(ende), { datum: '2026-11-13', uhrzeit: '22:35:03' })
  assert.equal(neueZeit(ende, { uhrzeit: '20:54:20' }), z(20, 54, 20))
  assert.equal(neueZeit(ende, { uhrzeit: '20:54' }), z(20, 54))
  assert.equal(neueZeit(ende, { datum: '2026-11-14' }), z(22, 35, 3, 14))
  assert.equal(neueZeit(ende, { datum: '2026-02-31' }), null)
  assert.equal(neueZeit(ende, { uhrzeit: '25:00' }), null)
  assert.equal(neueZeit(ende, { uhrzeit: '' }), null)
  const uhr = { start, ende, beendet: true, marken: [{ zeit: z(20, 50, 6), text: 'Probe' }, { zeit: ende, text: 'Reaktionsende' }] }
  // Reaktionsende in der Tabelle geändert: Ende oben mit, beide behalten die aufgezeichnete Uhrzeit
  const neu = z(20, 54, 20)
  assert.deepEqual(zeitAendern(uhr, 1, neu), {
    schritte: [
      { art: 'setze', pfad: ['ende'], wert: neu },
      { art: 'setze', pfad: ['endeVorher'], wert: ende },
      { art: 'setze', pfad: ['marken', 1, 'zeit'], wert: neu },
      { art: 'setze', pfad: ['marken', 1, 'vorher'], wert: ende }
    ]
  })
  // dasselbe über das Ende oben
  assert.deepEqual(zeitAendern(uhr, 'ende', neu), zeitAendern(uhr, 1, neu))
  // ein anderer Zeitstempel allein
  assert.deepEqual(zeitAendern(uhr, 0, z(20, 51)), {
    schritte: [
      { art: 'setze', pfad: ['marken', 0, 'zeit'], wert: z(20, 51) },
      { art: 'setze', pfad: ['marken', 0, 'vorher'], wert: z(20, 50, 6) }
    ]
  })
  // zweites Ändern: die aufgezeichnete bleibt die erste; zurück auf sie nimmt die Markierung weg
  const geaendert = { ...uhr, ende: neu, endeVorher: ende, marken: [uhr.marken[0], { zeit: neu, text: 'Reaktionsende', vorher: ende }] }
  assert.deepEqual(zeitAendern(geaendert, 'ende', z(20, 55)), {
    schritte: [
      { art: 'setze', pfad: ['ende'], wert: z(20, 55) },
      { art: 'setze', pfad: ['marken', 1, 'zeit'], wert: z(20, 55) }
    ]
  })
  assert.deepEqual(zeitAendern(geaendert, 'ende', ende), {
    schritte: [
      { art: 'setze', pfad: ['ende'], wert: ende },
      { art: 'entferne', pfad: ['endeVorher'] },
      { art: 'setze', pfad: ['marken', 1, 'zeit'], wert: ende },
      { art: 'entferne', pfad: ['marken', 1, 'vorher'] }
    ]
  })
  const gelesen = leseStoppuhr(geaendert)
  assert.equal(gelesen.endeVorher, ende)
  assert.equal(gelesen.startVorher, null)
  assert.equal(gelesen.marken[1].vorher, ende)
  assert.equal('vorher' in gelesen.marken[0], false)
  // Start; unmögliche Reihenfolgen werden abgelehnt, nichts wird geschrieben
  assert.deepEqual(zeitAendern(uhr, 'start', z(20, 10)), {
    schritte: [
      { art: 'setze', pfad: ['start'], wert: z(20, 10) },
      { art: 'setze', pfad: ['startVorher'], wert: start }
    ]
  })
  assert.deepEqual(zeitAendern(uhr, 'start', z(23, 0)), { fehler: 'Der Start liegt nach dem Ende.' })
  assert.deepEqual(zeitAendern(uhr, 'ende', z(20, 0)), { fehler: 'Das Ende liegt vor dem Start.' })
  assert.deepEqual(zeitAendern({ start, marken: [] }, 'start', z(21, 0), Date.parse(z(20, 30))), { fehler: 'Der Start liegt in der Zukunft.' })
  assert.deepEqual(zeitAendern({ start, marken: [] }, 'ende', z(21, 0)), { fehler: 'Die Uhr ist nicht angehalten.' })
  assert.deepEqual(zeitAendern(uhr, 0, uhr.marken[0].zeit), { schritte: [] })
})

test('Stoppuhr: Zeitstempel mit Zeitzone, Dauer über die Sommerzeit hinweg, Anzeige', () => {
  const d = new Date(2026, 10, 8, 10, 15, 3)
  const s = zeitstempel(d)
  assert.match(s, /^2026-11-08T10:15:03[+-]\d{2}:\d{2}$/)
  assert.equal(Date.parse(s), d.getTime())
  // Ende Oktober springt die Uhr zurück: mit Zeitzone stimmt die Dauer trotzdem
  assert.equal(dauer('2026-10-25T01:30:00+02:00', '2026-10-25T02:30:00+01:00'), 2 * 3600_000)
  assert.equal(dauer(null, Date.now()), null)
  assert.equal(dauer('2026-11-08T10:00:00+01:00', Date.parse('2026-11-08T10:00:05+01:00')), 5000)
  assert.equal(zeigeDauer(0), '0:00:00')
  assert.equal(zeigeDauer(3_725_400), '1:02:05')
  assert.equal(zeigeDauer(-65_000), '−0:01:05')
  const start = zeitstempel(new Date(2026, 10, 8, 23, 50, 0))
  assert.equal(zeigeUhrzeit(zeitstempel(new Date(2026, 10, 8, 23, 59, 9)), start), '23:59:09')
  assert.equal(zeigeUhrzeit(zeitstempel(new Date(2026, 10, 9, 0, 5, 0)), start), '09.11. 00:05:00')
  // eigene Spalte Datum (09.11.2026)
  assert.equal(zeigeDatum(zeitstempel(new Date(2026, 10, 9, 0, 5, 0))), '09.11.2026')
  assert.equal(zeigeDatum('kaputt'), '–')
})

test('Stoppuhr: Lesen prüft die Zeiten, Ende nur mit Start, Vorschläge ohne Doppel', () => {
  assert.deepEqual(leseStoppuhr(undefined), { start: null, ende: null, marken: [], unlesbar: [], startUnlesbar: null, endeUnlesbar: null, angehalten: false, beendet: false, anzahl: 0, startVorher: null, endeVorher: null })
  const ohneStart = leseStoppuhr({ ende: '2026-11-08T10:00:00+01:00' })
  assert.equal(ohneStart.start, null)
  assert.equal(ohneStart.ende, null)
  const u = leseStoppuhr({
    start: '2026-11-08T10:00:00+01:00',
    ende: 'kaputt',
    marken: [{ zeit: '2026-11-08T10:05:00+01:00', text: 'Analyse entnommen' }, { zeit: 'nein', text: 'weg' }, { zeit: '2026-11-08T10:07:00+01:00' }, 'x']
  })
  assert.equal(u.start, '2026-11-08T10:00:00+01:00')
  assert.equal(u.ende, null)
  // ein unlesbares ende zählt trotzdem als angehalten und wird genannt
  assert.equal(u.angehalten, true)
  assert.equal(u.endeUnlesbar, 'kaputt')
  assert.deepEqual(u.marken, [
    { zeit: '2026-11-08T10:05:00+01:00', text: 'Analyse entnommen', i: 0 },
    { zeit: '2026-11-08T10:07:00+01:00', text: '', i: 2 }
  ])
  // unlesbare Zeiten bleiben sichtbar, die Zahl aller Einträge stimmt
  assert.deepEqual(u.unlesbar, [
    { roh: 'nein', text: 'weg', i: 1 },
    { roh: 'x', text: '', i: 3 }
  ])
  assert.equal(u.anzahl, 4)
  assert.equal(leseStoppuhr({ start: '10:15' }).startUnlesbar, '10:15')
  assert.ok(MIT_ZEITZONE.test('2026-11-08T10:15:03+01:00') && !MIT_ZEITZONE.test('2026-11-08T10:15:03') && !MIT_ZEITZONE.test('2026-11-08'))
})

test('Stoppuhr: Reaktionsende nur mit ende (Stopp nach dem Anhalten)', () => {
  const start = '2026-11-12T14:37:08+01:00'
  const ende = '2026-11-13T15:01:26+01:00'
  assert.equal(leseStoppuhr({ start, ende, beendet: true, marken: [] }).beendet, true)
  assert.equal(leseStoppuhr({ start, beendet: true, marken: [] }).beendet, false) // läuft noch: kein Ende
  assert.equal(leseStoppuhr({ start, ende, marken: [] }).beendet, false) // nur angehalten
})
