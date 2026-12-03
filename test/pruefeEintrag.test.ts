import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pruefeEintrag } from '../src/shared/pruefeEintrag.ts'
import { kopfWerte } from '../src/main/kopfAendern.ts'
import { BEISPIEL_KOPF } from './beispiel.ts'

const beispiel = (): any => kopfWerte(BEISPIEL_KOPF)
const meldungen = (w: any) => pruefeEintrag(w).map((b) => `${b.art} ${b.pfad.join('.')}: ${b.meldung}`)

test('Das Beispiel aus dem Datenformat ist ohne Befund', () => {
  assert.deepEqual(meldungen(beispiel()), [])
})

test('Altes Format: nur ein Hinweis, keine weitere Prüfung', () => {
  assert.deepEqual(pruefeEintrag({ typ: 'ansatz', nr: 'ST300', edukte: [] }).map((b) => b.art), ['hinweis'])
})

test('Bezugssubstanz fehlt oder doppelt', () => {
  const w = beispiel()
  w.ansaetze[0].stoffe[0].bezug = false
  w.ansaetze[1].stoffe[1].bezug = true
  const m = meldungen(w)
  assert.ok(m.includes('fehler ansaetze.0.stoffe: Keine Bezugssubstanz (bezug: true).'))
  assert.ok(m.includes('fehler ansaetze.1.stoffe: Mehr als eine Bezugssubstanz.'))
})

test('Text in einem Zahlenfeld, unbekannte Rolle und Herkunft', () => {
  const w = beispiel()
  w.ansaetze[0].stoffe[1].aequiv = 'ca. 1,1'
  w.ansaetze[0].stoffe[1].rolle = 'Edukt'
  w.ansaetze[0].stoffe[0].herkunft = { mw: 'pubchem' }
  const m = meldungen(w)
  assert.ok(m.includes('fehler ansaetze.0.stoffe.1.aequiv: "ca. 1,1" ist keine Zahl.'))
  assert.ok(m.includes('fehler ansaetze.0.stoffe.1.rolle: Unbekannte Rolle "Edukt".'))
  assert.ok(m.includes('fehler ansaetze.0.stoffe.0.herkunft.mw: Unbekannte Herkunft "pubchem".'))
})

test('Zeile von Claude ohne Status, Produkt-ID frei, Windows-Pfad in daten', () => {
  const w = beispiel()
  delete w.ansaetze[0].stoffe[2].status
  w.ansaetze[1].produkte[0].id = 'ST201'
  w.daten[0].pfad = 'C:\\Users\\x\\NMR\\ST201'
  const m = meldungen(w)
  assert.ok(m.includes('fehler ansaetze.0.stoffe.2.status: Zeile von Claude braucht status vorschlag oder uebernommen.'))
  // Produkt-IDs sind frei (Varianten, Zwischenstufen): kein Hinweis mehr (Wunsch vom 25.10.2026, weniger Meldungen)
  assert.ok(!m.some((x) => x.includes('Produkt-ID')))
  assert.ok(m.some((x) => x.startsWith('fehler daten.0.pfad:')))
  // daten.0.zu verweist auf ST201-A, das gibt es weiter
  assert.ok(!m.some((x) => x.startsWith('hinweis daten.0.zu')))
})

test('Neuer Eintrag aus der Vorlage ist ohne Befund', async () => {
  const { vorlageEintrag } = await import('../src/main/neuerEintrag.ts')
  const { zerlegeNotiz } = await import('../src/main/kopfAendern.ts')
  const text = vorlageEintrag({ nr: 'ST201', datum: '2026-10-22', projekt: 'Projekt A', titel: 'x' })
  assert.deepEqual(meldungen(kopfWerte(zerlegeNotiz(text).kopf)), [])
})

test('Gehalt: Zahl über 0 und höchstens 100', () => {
  const w = beispiel()
  w.ansaetze[0].stoffe[1].gehalt_prozent = '60'
  assert.deepEqual(meldungen(w), [])
  w.ansaetze[0].stoffe[1].gehalt_prozent = '160'
  w.ansaetze[0].stoffe[2].gehalt_prozent = '60 %'
  const m = meldungen(w)
  assert.ok(m.includes('fehler ansaetze.0.stoffe.1.gehalt_prozent: Gehalt muss über 0 und höchstens 100 % sein.'))
  assert.ok(m.includes('fehler ansaetze.0.stoffe.2.gehalt_prozent: "60 %" ist keine Zahl.'))
})

test('Bezugssubstanz: eine je Stufe ist erlaubt, zwei in derselben Stufe nicht', () => {
  const eintrag = (stoffe: unknown[]) => ({ format: 2, nr: 'ST900', datum: '2026-10-28', projekt: 'Projekt A', ansaetze: [{ id: 'A', stoffe, produkte: [{ id: 'ST900' }] }] })
  const a = { name: 'Amin', rolle: 'edukt', bezug: true, mw: '200', menge_mg: '100' }
  const b = { name: 'Ester', rolle: 'edukt', bezug: true, stufe: 2, mw: '440', menge_mg: '110' }
  const meldungen = (w: unknown) => pruefeEintrag(w as never).filter((x) => x.art === 'fehler').map((x) => x.meldung)
  assert.ok(!meldungen(eintrag([a, b])).some((m) => m.includes('Bezugssubstanz')))
  assert.ok(meldungen(eintrag([a, { ...a, name: 'Zweites' }])).some((m) => m.includes('Mehr als eine Bezugssubstanz')))
  assert.ok(meldungen(eintrag([a, b, { ...b, name: 'Zweiter Ester' }])).some((m) => m.includes('Mehr als eine Bezugssubstanz')))
})

test('Gleiche Produkt-ID: im selben Ansatz gewollt (weitere Produkte, 07.11.2026), in zwei Ansätzen ein Fehler', () => {
  const w: any = { format: 2, typ: 'ansatz', nr: 'AB201', datum: '2026-11-07', projekt: 'X', titel: 'x', ansaetze: [{ id: 'A', stoffe: [{ name: 'S', rolle: 'edukt', bezug: true }], produkte: [{ id: 'AB201', name: 'Amid' }, { id: 'AB201', name: 'Nebenprodukt' }] }] }
  assert.deepEqual(meldungen(w), [])
  w.ansaetze.push({ id: 'B', stoffe: [{ name: 'S', rolle: 'edukt', bezug: true }], produkte: [{ id: 'AB201' }] })
  assert.deepEqual(meldungen(w), ['fehler ansaetze.1.produkte.0.id: Produkt-ID AB201 doppelt'])
})
