import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aendereKopf, kopfWerte, KopfFehler, setzeNotiz, zerlegeNotiz } from '../src/main/kopfAendern.ts'
import type { Aenderung } from '../src/shared/typen'
import { BEISPIEL_KOPF, BEISPIEL_NOTIZ, BEISPIEL_TEXT } from './beispiel.ts'

// Zeilen, die sich zwischen alt und neu unterscheiden (gemeinsamer Anfang und gemeinsames Ende abgeschnitten)
function unterschied(alt: string, neu: string): { weg: string[]; dazu: string[] } {
  const a = alt.split('\n')
  const b = neu.split('\n')
  let anfang = 0
  while (anfang < a.length && anfang < b.length && a[anfang] === b[anfang]) anfang++
  let ende = 0
  while (ende < a.length - anfang && ende < b.length - anfang && a[a.length - 1 - ende] === b[b.length - 1 - ende]) ende++
  return { weg: a.slice(anfang, a.length - ende), dazu: b.slice(anfang, b.length - ende) }
}

const setze = (pfad: Aenderung['pfad'], wert: unknown): Aenderung => ({ art: 'setze', pfad, wert })
// Für Tests: verschachtelte Werte ohne Typangabe lesen
const werte = (kopf: string): any => kopfWerte(kopf)

test('Notiz zerlegen und zusammensetzen ergibt dieselben Zeichen', () => {
  for (const text of [BEISPIEL_NOTIZ, BEISPIEL_NOTIZ.replace(/\n/g, '\r\n'), '﻿' + BEISPIEL_NOTIZ]) {
    const n = zerlegeNotiz(text)
    assert.equal(n.kopf, BEISPIEL_KOPF)
    assert.equal(setzeNotiz(n, n.kopf), text)
  }
})

test('Notiz ohne Kopf wird abgelehnt', () => {
  assert.throws(() => zerlegeNotiz('# Nur Text\n'), KopfFehler)
  assert.throws(() => zerlegeNotiz('---\nnr: ST301\n# kein Abschluss\n'), KopfFehler)
})

test('Wert ersetzen ändert nur diesen Wert', () => {
  const neu = aendereKopf(BEISPIEL_KOPF, [setze(['ansaetze', 0, 'stoffe', 0, 'menge_mg'], '13.50')])
  assert.deepEqual(unterschied(BEISPIEL_KOPF, neu), { weg: ['        menge_mg: "122.1"'], dazu: ['        menge_mg: "13.50"'] })
  assert.equal(werte(neu).ansaetze[0].stoffe[0].menge_mg, '13.50')
})

test('Komma und Nullen am Ende bleiben, Messwerte stehen in Anführungszeichen', () => {
  const neu = aendereKopf(BEISPIEL_KOPF, [setze(['ansaetze', 1, 'stoffe', 0, 'menge_mg'], '61,00')])
  assert.deepEqual(unterschied(BEISPIEL_KOPF, neu).dazu, ['        menge_mg: "61,00"'])
})

test('Neues Feld in einer Zeile der Stöchiometrie', () => {
  const neu = aendereKopf(BEISPIEL_KOPF, [setze(['ansaetze', 0, 'stoffe', 1, 'menge_mg'], '107.9')])
  assert.deepEqual(unterschied(BEISPIEL_KOPF, neu), { weg: [], dazu: ['        menge_mg: "107.9"'] })
  // steht hinter dem letzten Feld dieser Zeile
  assert.match(neu, /volumen_uL: "120"\n {8}menge_mg: "107.9"\n {6}- name: "EDC·HCl"/)
})

test('Änderung in einer Inline-Klammer behält deren Schreibweise', () => {
  const neu = aendereKopf(BEISPIEL_KOPF, [setze(['ansaetze', 0, 'stoffe', 0, 'herkunft', 'menge_mg'], 'claude')])
  assert.deepEqual(unterschied(BEISPIEL_KOPF, neu), {
    weg: ['        herkunft: { mw: rdkit }'],
    dazu: ['        herkunft: { mw: rdkit, menge_mg: claude }']
  })
  const zu = aendereKopf(BEISPIEL_KOPF, [{ art: 'haengeAn', pfad: ['daten', 1, 'zu'], wert: 'ST201-C' }])
  assert.deepEqual(unterschied(BEISPIEL_KOPF, zu).dazu, ['    zu: [ST201-A, ST201-B, ST201-C]'])
})

test('Fehlendes Elternfeld wird angelegt', () => {
  const neu = aendereKopf(BEISPIEL_KOPF, [setze(['ansaetze', 1, 'stoffe', 0, 'herkunft', 'mw'], 'etikett')])
  assert.deepEqual(unterschied(BEISPIEL_KOPF, neu), { weg: [], dazu: ['        herkunft: { mw: etikett }'] })
})

test('Feld entfernen nimmt nur seine Zeile weg', () => {
  const neu = aendereKopf(BEISPIEL_KOPF, [{ art: 'entferne', pfad: ['ansaetze', 0, 'stoffe', 0, 'cas'] }])
  assert.deepEqual(unterschied(BEISPIEL_KOPF, neu), { weg: ['        cas: "65-85-0"'], dazu: [] })
  // Entfernen von etwas, das es nicht gibt, ändert nichts
  assert.equal(aendereKopf(BEISPIEL_KOPF, [{ art: 'entferne', pfad: ['gibtsnicht'] }]), BEISPIEL_KOPF)
})

test('Erstes Feld eines Listeneintrags entfernen behält den Strich', () => {
  const neu = aendereKopf(BEISPIEL_KOPF, [{ art: 'entferne', pfad: ['ansaetze', 1, 'id'] }])
  assert.deepEqual(unterschied(BEISPIEL_KOPF, neu), { weg: ['  - id: B', '    titel: "in DMF"'], dazu: ['  - titel: "in DMF"'] })
})

test('Zeile anhängen und wieder entfernen', () => {
  const zeile = { name: 'DIPEA', rolle: 'base', mw: '129.25', dichte: '0.742', aequiv: '2.5', von: 'claude', status: 'vorschlag', datum: '2026-10-20' }
  const neu = aendereKopf(BEISPIEL_KOPF, [{ art: 'haengeAn', pfad: ['ansaetze', 1, 'stoffe'], wert: zeile }])
  assert.deepEqual(unterschied(BEISPIEL_KOPF, neu), {
    weg: [],
    dazu: [
      '      - name: DIPEA',
      '        rolle: base',
      '        mw: "129.25"',
      '        dichte: "0.742"',
      '        aequiv: "2.5"',
      '        von: claude',
      '        status: vorschlag',
      '        datum: 2026-10-20'
    ]
  })
  assert.deepEqual(werte(neu).ansaetze[1].stoffe[2], zeile)
  const zurueck = aendereKopf(neu, [{ art: 'entferne', pfad: ['ansaetze', 1, 'stoffe', 2] }])
  assert.equal(zurueck, BEISPIEL_KOPF)
})

test('Ganze Zeile ersetzen rückt richtig ein', () => {
  const zeile = { name: 'DMSO', rolle: 'loesungsmittel', konz_M: '0.2' }
  const neu = aendereKopf(BEISPIEL_KOPF, [setze(['ansaetze', 1, 'stoffe', 1], zeile)])
  assert.deepEqual(unterschied(BEISPIEL_KOPF, neu), { weg: ['      - name: DMF'], dazu: ['      - name: DMSO'] })
})

test('Leere Liste [] wird beim ersten Eintrag zur Liste untereinander, letzte Zeile entfernen ergibt wieder []', () => {
  const kopf = 'nr: ST300\nansaetze:\n  - id: A\n    stoffe: []\n    produkte:\n      - id: ST300\n'
  const eins = aendereKopf(kopf, [{ art: 'haengeAn', pfad: ['ansaetze', 0, 'stoffe'], wert: { name: 'Benzoesäure', rolle: 'edukt', bezug: true } }])
  assert.equal(eins, 'nr: ST300\nansaetze:\n  - id: A\n    stoffe:\n      - name: Benzoesäure\n        rolle: edukt\n        bezug: true\n    produkte:\n      - id: ST300\n')
  assert.equal(aendereKopf(eins, [{ art: 'entferne', pfad: ['ansaetze', 0, 'stoffe', 0] }]), kopf)
})

test('Liste anlegen, wenn das Feld fehlt', () => {
  const kopf = 'nr: ST300\nansaetze:\n  - id: A\n'
  const neu = aendereKopf(kopf, [{ art: 'haengeAn', pfad: ['ansaetze', 0, 'stoffe'], wert: { name: 'Benzylamin', aequiv: '1.1' } }])
  assert.equal(neu, 'nr: ST300\nansaetze:\n  - id: A\n    stoffe:\n      - name: Benzylamin\n        aequiv: "1.1"\n')
})

test('Leeres Feld (mw:) bekommt einen Wert', () => {
  const kopf = 'nr: ST300\nprodukte:\n  - id: ST300\n    mw:\n    ausbeute_mg:\n'
  const neu = aendereKopf(kopf, [setze(['produkte', 0, 'mw'], '211.26')])
  assert.equal(neu, 'nr: ST300\nprodukte:\n  - id: ST300\n    mw: "211.26"\n    ausbeute_mg:\n')
})

test('Kommentare und unbekannte Felder bleiben stehen', () => {
  const kopf = 'nr: ST300\n# Kommentar von Hand\neigenes_feld: { a: 1 }\ntitel: "alt"   # dahinter\n'
  const neu = aendereKopf(kopf, [setze(['titel'], 'neu')])
  assert.equal(neu, 'nr: ST300\n# Kommentar von Hand\neigenes_feld: { a: 1 }\ntitel: "neu"   # dahinter\n')
})

test('Mehrzeiliger Block wird als ganzes Feld ersetzt', () => {
  const kopf = 'nr: ST300\nbedingungen: |\n  Zeile eins\n  Zeile zwei\ntitel: x\n'
  const neu = aendereKopf(kopf, [setze(['bedingungen'], 'RT, 2 h')])
  assert.equal(neu, 'nr: ST300\nbedingungen: "RT, 2 h"\ntitel: x\n')
})

test('Kennungen ohne Anführungszeichen, außer wenn nötig', () => {
  const neu = aendereKopf(BEISPIEL_KOPF, [setze(['projekt'], 'Projekt B'), setze(['ansaetze', 0, 'stoffe', 2, 'status'], 'true')])
  assert.match(neu, /\nprojekt: Projekt B\n/)
  // "true" als Text muss in Anführungszeichen, sonst würde es als Wahrheitswert gelesen
  assert.equal(werte(neu).ansaetze[0].stoffe[2].status, 'true')
  // Namen, die mit einer Klammer beginnen oder ": " enthalten, ebenso
  for (const name of ['[Pd(PPh3)4]', 'Lösung A: 0,1 M', '-', '1.5']) {
    const k = aendereKopf(BEISPIEL_KOPF, [setze(['ansaetze', 1, 'stoffe', 1, 'name'], name)])
    assert.equal(werte(k).ansaetze[1].stoffe[1].name, name)
  }
})

test('Haken der Peptid-Checkliste entfernen, auch den letzten (Rückmeldung vom 11.11.2026)', () => {
  const kopf = 'format: 2\nansaetze:\n  - id: A\n    peptid:\n      sequenz: VT\n      checkliste:\n        "1:e1": 2026-11-11 14:15\n        "1:e2": 2026-11-11 15:31\n        "1:k1": 2026-11-11 15:41\n'
  const pfad = (k: string) => ['ansaetze', 0, 'peptid', 'checkliste', k]
  let t = aendereKopf(kopf, [{ art: 'entferne', pfad: pfad('1:e2') }])
  assert.deepEqual(Object.keys((kopfWerte(t) as any).ansaetze[0].peptid.checkliste), ['1:e1', '1:k1'])
  t = aendereKopf(t, [{ art: 'entferne', pfad: pfad('1:k1') }])
  t = aendereKopf(t, [{ art: 'entferne', pfad: pfad('1:e1') }])
  assert.deepEqual((kopfWerte(t) as any).ansaetze[0].peptid.checkliste, {})
  assert.equal((kopfWerte(t) as any).ansaetze[0].peptid.sequenz, 'VT')
  // und wieder abhaken
  t = aendereKopf(t, [{ art: 'setze', pfad: pfad('2:e1'), wert: '2026-11-11 18:00' }])
  assert.deepEqual((kopfWerte(t) as any).ansaetze[0].peptid.checkliste, { '2:e1': '2026-11-11 18:00' })
})

test('Nummer und Format lassen sich so nicht ändern', () => {
  assert.throws(() => aendereKopf(BEISPIEL_KOPF, [setze(['nr'], 'ST999')]), KopfFehler)
  assert.throws(() => aendereKopf(BEISPIEL_KOPF, [setze(['format'], 3)]), KopfFehler)
})

test('Jeden einzelnen Wert ändern betrifft genau eine Zeile', () => {
  const blaetter: Aenderung['pfad'][] = []
  const sammle = (w: unknown, pfad: Aenderung['pfad']): void => {
    if (Array.isArray(w)) w.forEach((x, i) => sammle(x, [...pfad, i]))
    else if (w && typeof w === 'object') for (const [k, x] of Object.entries(w)) sammle(x, [...pfad, k])
    else blaetter.push(pfad)
  }
  sammle(kopfWerte(BEISPIEL_KOPF), [])
  assert.ok(blaetter.length > 60)
  for (const pfad of blaetter) {
    if (pfad[0] === 'nr' || pfad[0] === 'format') continue
    const neu = aendereKopf(BEISPIEL_KOPF, [setze(pfad, 'x1')])
    const u = unterschied(BEISPIEL_KOPF, neu)
    assert.equal(u.weg.length, 1, pfad.join('.'))
    assert.equal(u.dazu.length, 1, pfad.join('.'))
  }
})

test('Mehrere Änderungen nacheinander, Text unter dem Kopf bleibt unberührt', () => {
  const n = zerlegeNotiz(BEISPIEL_NOTIZ.replace(/\n/g, '\r\n'))
  const kopf = aendereKopf(n.kopf, [
    setze(['titel'], 'Amidkupplung, zweiter Versuch'),
    setze(['ansaetze', 0, 'produkte', 0, 'ausbeute_mg'], '190.2'),
    { art: 'haengeAn', pfad: ['ansaetze', 0, 'stoffe'], wert: { name: 'DCM', rolle: 'loesungsmittel', volumen_mL: '5' } },
    { art: 'entferne', pfad: ['daten', 0] }
  ])
  const text = setzeNotiz(n, kopf)
  assert.ok(text.endsWith(BEISPIEL_TEXT.replace(/\n/g, '\r\n')))
  assert.ok(!/[^\r]\n/.test(text), 'nur \\r\\n als Zeilenende')
  const w = werte(zerlegeNotiz(text).kopf)
  assert.equal(w.titel, 'Amidkupplung, zweiter Versuch')
  assert.equal(w.ansaetze[0].produkte[0].ausbeute_mg, '190.2')
  assert.equal(w.ansaetze[0].stoffe.length, 4)
  assert.equal(w.daten.length, 1)
})
