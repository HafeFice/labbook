import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leseZahl, rechneAnsatz, verschiebeKomma, weichtAb, passendeEinheit } from '../src/shared/stoechiometrie.ts'
import { kopfWerte } from '../src/main/kopfAendern.ts'
import { BEISPIEL_KOPF } from './beispiel.ts'

const nahe = (a: number | undefined | null, b: number, toleranz = 1e-3) => {
  assert.ok(a !== null && a !== undefined && Math.abs(a - b) <= toleranz, `${a} statt ${b}`)
}

test('Zahlen mit Punkt oder Komma, alles andere ist keine Zahl', () => {
  assert.equal(leseZahl('25,8'), 25.8)
  assert.equal(leseZahl('13.50'), 13.5)
  assert.equal(leseZahl('.5'), 0.5)
  assert.equal(leseZahl(15), 15)
  for (const x of ['> 95', '1e3', '12 mg', '', null, undefined, '1.2.3']) assert.equal(leseZahl(x), null, String(x))
})

test('Rundung auf die eingetragenen Stellen ist keine Abweichung', () => {
  assert.equal(weichtAb('120', 120.14), false)
  assert.equal(weichtAb('2,4', 2.43), false)
  assert.equal(weichtAb('2,4', 2.46), true)
  assert.equal(weichtAb('600', 534.8), true)
  assert.equal(weichtAb('13.50', 13.504), false)
  assert.equal(weichtAb('13.50', 13.51), true)
})

test('Beispiel aus dem Datenformat, Ansatz A', () => {
  const a = rechneAnsatz((kopfWerte(BEISPIEL_KOPF).ansaetze as any[])[0])
  assert.deepEqual(a.hinweise, [])
  nahe(a.bezug_mmol, 122.1 / 122.12, 1e-9)
  const [saeure, amin, edc] = a.zeilen
  // Bezug: eingetragene Masse, 1 Äq. berechnet
  assert.equal(saeure.mg?.quelle, 'eingetragen')
  assert.equal(saeure.mg?.text, '122.1')
  assert.deepEqual(saeure.aequiv, { zahl: 1, quelle: 'berechnet' })
  // Benzylamin: 120 µL eingetragen, passt zu 1,1 Äq. (berechnet 1,0987), Masse berechnet
  assert.equal(amin.uL?.text, '120')
  assert.equal(amin.uL?.berechnet, undefined)
  assert.equal(amin.aequiv?.berechnet, undefined)
  assert.equal(amin.mg?.quelle, 'berechnet')
  nahe(amin.mg?.zahl, 120 * 0.981)
  // EDC·HCl: nur Äquivalente, Menge berechnet
  assert.equal(edc.mg?.quelle, 'berechnet')
  nahe(edc.mg?.zahl, 1.2 * (122.1 / 122.12) * 191.71)
  assert.equal(edc.uL, null)
  // Produkt: 87 % wie in der Karte von Claude im Beispiel
  const p = a.produkte[0]
  nahe(p.theoretisch_mg?.zahl, (122.1 / 122.12) * 211.26)
  nahe(p.ausbeute_prozent?.zahl, (183.8 / ((122.1 / 122.12) * 211.26)) * 100)
  assert.equal(Math.round(p.ausbeute_prozent!.zahl), 87)
  assert.equal(p.ausbeute_prozent?.quelle, 'berechnet')
})

test('Lösungsmittel: Volumen aus der Konzentration, Abweichung wird gezeigt', () => {
  const ansatz = {
    stoffe: [
      { name: 'Amin X', rolle: 'edukt', bezug: true, mw: '500.00', menge_mg: '50' },
      { name: 'DMSO', rolle: 'loesungsmittel', konz_M: '0.2', volumen_uL: '600' }
    ]
  }
  const z = rechneAnsatz(ansatz).zeilen[1]
  // 0,1 mmol bei 0,2 M sind 500 µL; eingetragen 600 µL
  assert.equal(z.uL?.text, '600')
  nahe(z.uL?.berechnet, 500)
  const ohneVolumen = rechneAnsatz({ stoffe: [ansatz.stoffe[0], { name: 'DMF', rolle: 'loesungsmittel', konz_M: '0.2' }] }).zeilen[1]
  assert.equal(ohneVolumen.uL?.quelle, 'berechnet')
  nahe(ohneVolumen.uL?.zahl, 500)
  const nurVolumen = rechneAnsatz({ stoffe: [ansatz.stoffe[0], { name: 'DCM', rolle: 'loesungsmittel', volumen_mL: '2' }] }).zeilen[1]
  assert.equal(nurVolumen.konz_M?.quelle, 'berechnet')
  nahe(nurVolumen.konz_M?.zahl, 0.05)
})

test('Eingetragene Menge und Äquivalente passen nicht zusammen: beides zeigen', () => {
  const a = rechneAnsatz({
    stoffe: [
      { name: 'A', bezug: true, mw: '100', menge_mg: '100' },
      { name: 'B', mw: '50', aequiv: '1.5', menge_mg: '100' }
    ]
  })
  const b = a.zeilen[1]
  assert.equal(b.mg?.text, '100')
  assert.equal(b.aequiv?.text, '1.5')
  nahe(b.aequiv?.berechnet, 2)
  nahe(b.mmol?.zahl, 2)
})

test('Einheiten g, mL und µmol', () => {
  const a = rechneAnsatz({
    stoffe: [
      { name: 'A', bezug: true, mw: '200', menge_g: '1.000' },
      { name: 'B', mw: '100', dichte: '0.800', aequiv: '2', volumen_mL: '0.25' },
      { name: 'C', aequiv: '0.1', stoffmenge_umol: '500' }
    ]
  })
  nahe(a.bezug_mmol, 5)
  const [, b, c] = a.zeilen
  // 0,25 mL · 0,8 g/mL = 200 mg = 2 mmol, also 0,4 Äq. statt eingetragen 2
  nahe(b.mmol?.zahl, 2)
  nahe(b.aequiv?.berechnet, 0.4)
  // 500 µmol eingetragen = 0,5 mmol = 0,1 Äq.: passt
  assert.equal(c.mmol?.text, '500')
  assert.equal(c.mmol?.berechnet, undefined)
  assert.equal(c.aequiv?.berechnet, undefined)
})

test('Einheiten mol und g beim Produkt', () => {
  const a = rechneAnsatz({
    stoffe: [
      { name: 'A', bezug: true, mw: '200', stoffmenge_mol: '0.005' },
      { name: 'B', mw: '100', aequiv: '2' }
    ],
    produkte: [{ id: 'P', mw: '250', ausbeute_g: '1.0' }]
  })
  nahe(a.bezug_mmol, 5)
  assert.equal(a.zeilen[0].mmol?.text, '0.005')
  nahe(a.zeilen[1].mg?.zahl, 1000)
  // 1,0 g / 250 g/mol = 4 mmol von 5 mmol theoretisch
  nahe(a.produkte[0].ausbeute_mmol?.zahl, 4)
  nahe(a.produkte[0].ausbeute_prozent?.zahl, 80)
})

test('Umrechnen als Text: nur das Komma wandert', () => {
  assert.equal(verschiebeKomma('122,1', -3), '0,1221')
  assert.equal(verschiebeKomma('122.10', -3), '0.12210')
  assert.equal(verschiebeKomma('1200', -3), '1.2')
  assert.equal(verschiebeKomma('1.5', 3), '1500')
  assert.equal(verschiebeKomma('0.0025', 6), '2500')
  assert.equal(verschiebeKomma('5', -6), '0.000005')
  assert.equal(verschiebeKomma(',5', 1), '5')
  assert.equal(verschiebeKomma('abc', 3), null)
  assert.equal(verschiebeKomma('', 3), null)
})

test('Ohne oder mit zwei Bezugssubstanzen: Hinweis statt Äquivalente', () => {
  const ohne = rechneAnsatz({ stoffe: [{ name: 'A', mw: '100', menge_mg: '10' }, { name: 'B', mw: '50', aequiv: '2' }] })
  assert.equal(ohne.bezug_mmol, null)
  assert.equal(ohne.hinweise.length, 1)
  assert.equal(ohne.zeilen[1].mg, null)
  const zwei = rechneAnsatz({ stoffe: [{ name: 'A', bezug: true, mw: '100', menge_mg: '10' }, { name: 'B', bezug: true, mw: '50', menge_mg: '5' }] })
  assert.equal(zwei.bezug_mmol, null)
  assert.match(zwei.hinweise[0], /Mehr als eine/)
})

test('Eingetragene Ausbeute in % wird gegen die Rechnung geprüft', () => {
  const a = rechneAnsatz({
    stoffe: [{ name: 'A', bezug: true, mw: '100', menge_mg: '100' }],
    produkte: [
      { id: 'P1', mw: '150', ausbeute_mg: '120', ausbeute_prozent: '80' },
      { id: 'P2', mw: '150', ausbeute_mg: '120', ausbeute_prozent: '89' }
    ]
  })
  assert.equal(a.produkte[0].ausbeute_prozent?.berechnet, undefined)
  nahe(a.produkte[1].ausbeute_prozent?.berechnet, 80)
})

test('Eintragen: Äquivalente sind die Referenz, eingetippte Mengen werden zu Äquivalenten', async () => {
  const { trageEin, rechneAnsatz } = await import('../src/shared/stoechiometrie.ts')
  const { wendeAufWerteAn } = await import('../src/shared/aenderungen.ts')
  const ap = ['ansaetze', 0]
  // erfundene Zahlen: Bezug 100 mg bei 250 g/mol = 0,4 mmol
  const ansatz = {
    stoffe: [
      { name: 'Amin', rolle: 'edukt', bezug: true, mw: '250.00', menge_mg: '100' },
      { name: 'Säurechlorid', rolle: 'edukt', mw: '400.00', aequiv: '1.2' },
      { name: 'DIPEA', rolle: 'base', mw: '129.25', dichte: '0.742', aequiv: '1.2', volumen_uL: '63' },
      { name: 'Pyridin', rolle: 'loesungsmittel', konz_M: '0.2' }
    ]
  }
  const nach = (zeile: number, feld: string, wert: unknown) => {
    const t = trageEin(ansatz, ap, zeile, feld, wert)
    return { t, a: (wendeAufWerteAn({ ansaetze: [ansatz] }, t.aenderungen) as any).ansaetze[0] }
  }
  // Masse beim Säurechlorid: 200 mg = 0,5 mmol = 1,25 Äq.; gespeichert werden nur die Äquivalente
  let r = nach(1, 'menge_mg', '200')
  assert.deepEqual(r.a.stoffe[1], { name: 'Säurechlorid', rolle: 'edukt', mw: '400.00', aequiv: '1.25' })
  assert.equal(r.t.hinweis, 'als 1.25 Äq. gespeichert')
  assert.deepEqual(r.t.gesetzt, ['aequiv'])
  // so genau wie nötig, damit die Rückrechnung die eingetippte Zahl ergibt: 172 mg → 1.075 Äq. → 172,0 mg
  r = nach(1, 'menge_mg', '172')
  assert.equal(r.a.stoffe[1].aequiv, '1.075')
  nahe(rechneAnsatz(r.a).zeilen[1].mg!.zahl, 172, 0.05)
  // Volumen bei DIPEA: Äquivalente neu, das gespeicherte Volumen fällt weg
  r = nach(2, 'volumen_uL', '100')
  assert.equal(r.a.stoffe[2].volumen_uL, undefined)
  nahe(rechneAnsatz(r.a).zeilen[2].uL!.zahl, 100, 0.05)
  // Äquivalente eintragen: die Menge der Zeile wird gerechnet
  r = nach(2, 'aequiv', '2')
  assert.deepEqual(r.a.stoffe[2], { name: 'DIPEA', rolle: 'base', mw: '129.25', dichte: '0.742', aequiv: '2' })
  // Lösungsmittel: Volumen wird zur Konzentration (0,4 mmol in 2 mL = 0,2 M)
  r = nach(3, 'volumen_mL', '4')
  assert.deepEqual(r.a.stoffe[3], { name: 'Pyridin', rolle: 'loesungsmittel', konz_M: '0.1' })
})

test('Eintragen: neue Bezugsmenge, alle Mengen folgen; ohne Bezug zählt die Menge', async () => {
  const { trageEin, rechneAnsatz } = await import('../src/shared/stoechiometrie.ts')
  const { wendeAufWerteAn } = await import('../src/shared/aenderungen.ts')
  const ap = ['ansaetze', 0]
  // wie von einer Folie übertragen (erfunden): Bezug ohne Menge, Mengen und Äquivalente gemischt
  const ansatz = {
    stoffe: [
      { name: 'Amin', rolle: 'edukt', bezug: true, mw: '250.00' },
      { name: 'Säurechlorid', rolle: 'edukt', mw: '400.00', aequiv: '1.2', menge_mg: '170' },
      { name: 'DIPEA', rolle: 'base', mw: '129.25', dichte: '0.742', aequiv: '1.2', volumen_uL: '63' },
      { name: 'Ac2O', rolle: 'reagenz', mw: '102.09', menge_mg: '51.0' },
      { name: 'Pyridin', rolle: 'loesungsmittel', volumen_uL: '2000' }
    ]
  }
  const t = trageEin(ansatz, ap, 0, 'menge_mg', '100')
  const a = (wendeAufWerteAn({ ansaetze: [ansatz] }, t.aenderungen) as any).ansaetze[0]
  assert.equal(t.hinweis, 'Säurechlorid, DIPEA, Ac2O, Pyridin folgen den Äquivalenten')
  // die Äquivalente bleiben, die Mengen sind jetzt gerechnet
  assert.deepEqual(a.stoffe[1], { name: 'Säurechlorid', rolle: 'edukt', mw: '400.00', aequiv: '1.2' })
  // nur eine Menge gespeichert: in Äquivalente zum (neuen) Bezug umgerechnet, 51,0 mg = 0,4996 mmol = 1,249 Äq.
  assert.equal(a.stoffe[3].aequiv, '1.249')
  assert.equal(a.stoffe[3].menge_mg, undefined)
  assert.equal(a.stoffe[4].konz_M, '0.2')
  const z = rechneAnsatz(a).zeilen
  nahe(z[1].mg!.zahl, 192, 0.01)
  // zweite Änderung: verdoppeln, alles verdoppelt sich
  const t2 = trageEin(a, ap, 0, 'menge_mg', '200')
  const a2 = (wendeAufWerteAn({ ansaetze: [a] }, t2.aenderungen) as any).ansaetze[0]
  const z2 = rechneAnsatz(a2).zeilen
  nahe(z2[1].mg!.zahl, 384, 0.01)
  nahe(z2[3].mg!.zahl, 102, 0.05)
  nahe(z2[4].uL!.zahl, 4000, 0.1)
  // ohne Bezugsmenge lässt sich nicht umrechnen: die Menge wird gespeichert, die Äquivalente fallen weg
  const ohne = { stoffe: [{ name: 'Amin', rolle: 'edukt', bezug: true, mw: '250.00' }, { name: 'X', rolle: 'reagenz', mw: '100', aequiv: '2' }] }
  const t3 = trageEin(ohne, ap, 1, 'menge_mg', '80')
  assert.deepEqual(
    t3.aenderungen.map((x) => `${x.art} ${x.pfad.slice(2).join('.')}`),
    ['setze stoffe.1.menge_mg', 'entferne stoffe.1.aequiv']
  )
})

test('Gehalt: Masse und Volumen der Ware, Äquivalente des reinen Stoffs', async () => {
  const { trageEin, rechneAnsatz } = await import('../src/shared/stoechiometrie.ts')
  const { wendeAufWerteAn } = await import('../src/shared/aenderungen.ts')
  const ap = ['ansaetze', 0]
  // erfundene Zahlen: Bezug 1 mmol; Base mit 50 % Gehalt, Säure als 40%ige Lösung mit Dichte 1.2
  const ansatz = {
    stoffe: [
      { name: 'Amin', rolle: 'edukt', bezug: true, mw: '200', menge_mg: '200' },
      { name: 'Base', rolle: 'base', mw: '20', gehalt_prozent: '50', aequiv: '2' },
      { name: 'Säure', rolle: 'reagenz', mw: '30', dichte: '1.2', gehalt_prozent: '40', aequiv: '3' },
      { name: 'Ohne Angabe', rolle: 'reagenz', mw: '20', gehalt_prozent: '0', aequiv: '1' }
    ]
  }
  const z = rechneAnsatz(ansatz).zeilen
  // 2 mmol reiner Stoff = 40 mg, also 80 mg Ware
  nahe(z[1].mmol!.zahl, 2)
  nahe(z[1].mg!.zahl, 80)
  // 3 mmol = 90 mg reiner Stoff = 225 mg Lösung = 187,5 µL
  nahe(z[2].mg!.zahl, 225)
  nahe(z[2].uL!.zahl, 187.5)
  // ein Gehalt von 0 (oder über 100) zählt nicht: wie rein
  nahe(z[3].mg!.zahl, 20)
  // eingetragene Masse der Ware ergibt die Äquivalente des reinen Stoffs, ohne Abweichung
  const mitMasse = { stoffe: [ansatz.stoffe[0], { ...ansatz.stoffe[1], aequiv: '2.0', menge_mg: '80' }] }
  const zm = rechneAnsatz(mitMasse).zeilen[1]
  assert.equal(zm.aequiv?.berechnet, undefined)
  assert.equal(zm.mg?.berechnet, undefined)
  // eingetippte Masse wird über den Gehalt zu Äquivalenten
  const t = trageEin(ansatz, ap, 1, 'menge_mg', '120')
  const a = (wendeAufWerteAn({ ansaetze: [ansatz] }, t.aenderungen) as any).ansaetze[0]
  assert.equal(a.stoffe[1].aequiv, '3')
  // ändert sich der Gehalt der Bezugssubstanz, ändert sich ihre Stoffmenge und die anderen folgen
  const mitBezugsgehalt = { stoffe: [ansatz.stoffe[0], { name: 'X', rolle: 'reagenz', mw: '100', menge_mg: '100' }] }
  const t2 = trageEin(mitBezugsgehalt, ap, 0, 'gehalt_prozent', '50')
  const a2 = (wendeAufWerteAn({ ansaetze: [mitBezugsgehalt] }, t2.aenderungen) as any).ansaetze[0]
  assert.equal(a2.stoffe[0].gehalt_prozent, '50')
  assert.equal(a2.stoffe[1].aequiv, '1')
  nahe(rechneAnsatz(a2).bezug_mmol, 0.5)
})

test('Einheit von selbst: nach dem mittleren Wert der Spalte', () => {
  // Masse in mg: 1000, 1773, 488.8 → g
  assert.equal(passendeEinheit([1000, 1773, 488.8], [1000]), 1)
  // ein großes Lösungsmittel stellt die Spalte nicht um
  assert.equal(passendeEinheit([12, 30, 45, 5000], [1000]), 0)
  // Stoffmenge in mmol: 3,15 mmol bleibt mmol, 0,39 mmol wird µmol, leer ist die kleinste Einheit
  assert.equal(passendeEinheit([3.151, 3.782, 3.782, 10.5], [1, 1000]), 1)
  assert.equal(passendeEinheit([0.39, 0.63], [1, 1000]), 0)
  assert.equal(passendeEinheit([null, undefined, 0], [1000]), 0)
})

test('Bezugssubstanz je Stufe: Äquivalente, Lösungsmittel und Ausbeute der Stufe rechnen zu ihrer eigenen', async () => {
  const { trageEin } = await import('../src/shared/stoechiometrie.ts')
  const { wendeAufWerteAn } = await import('../src/shared/aenderungen.ts')
  // erfundene Zahlen: Stufe 1 Amin 100 mg / 200 g/mol = 0,5 mmol; Stufe 2 Ester 110 mg / 440 g/mol = 0,25 mmol
  const ansatz = {
    stoffe: [
      { name: 'Amin', rolle: 'edukt', bezug: true, mw: '200', menge_mg: '100' },
      { name: 'Chlorid', rolle: 'reagenz', mw: '100', aequiv: '1.1' },
      { name: 'Ester', rolle: 'edukt', bezug: true, stufe: 2, mw: '440', menge_mg: '110' },
      { name: 'NaOH', rolle: 'reagenz', stufe: 2, mw: '40', aequiv: '5' },
      { name: 'MeOH', rolle: 'loesungsmittel', stufe: 2, konz_M: '0.05' },
      { name: 'HATU', rolle: 'reagenz', stufe: 3, mw: '380', aequiv: '2' }
    ],
    produkte: [
      { id: 'X1', mw: '440', ausbeute_mg: '176' },
      { id: 'X2', stufe: 2, mw: '420', ausbeute_mg: '63' }
    ]
  }
  const r = rechneAnsatz(ansatz)
  assert.deepEqual(r.hinweise, [])
  nahe(r.bezug_mmol, 0.5)
  nahe(r.bezug_stufe[2], 0.25)
  nahe(r.zeilen[1].mg?.zahl, 55) // 1,1 × 0,5 mmol × 100
  nahe(r.zeilen[3].mg?.zahl, 50) // 5 × 0,25 mmol × 40, nicht 5 × 0,5
  nahe(r.zeilen[4].uL?.zahl, 5000) // 0,25 mmol in 0,05 M
  nahe(r.zeilen[5].mmol?.zahl, 1) // Stufe 3 ohne eigene: zur Bezugssubstanz des Ansatzes
  assert.equal(r.zeilen[2].aequiv?.zahl, 1)
  nahe(r.produkte[0].ausbeute_prozent?.zahl, 80) // 0,4 / 0,5
  nahe(r.produkte[1].ausbeute_prozent?.zahl, 60) // 0,15 / 0,25
  // neue Menge der Bezugssubstanz von Stufe 2: nur ihre Stufe folgt
  const mitMengen = { ...ansatz, stoffe: ansatz.stoffe.map((s, i) => (i === 1 ? { ...s, aequiv: undefined, menge_mg: '55' } : i === 3 ? { ...s, aequiv: undefined, menge_mg: '50' } : s)) }
  const e = trageEin(mitMengen, ['ansaetze', 0], 2, 'menge_mg', '220')
  const pfade = e.aenderungen.map((x) => x.pfad.join('.'))
  assert.ok(pfade.includes('ansaetze.0.stoffe.3.aequiv'), pfade.join(' '))
  assert.ok(!pfade.some((p) => p.startsWith('ansaetze.0.stoffe.1.')), pfade.join(' '))
  const nach = (wendeAufWerteAn({ ansaetze: [mitMengen] }, e.aenderungen) as any).ansaetze[0]
  assert.equal(nach.stoffe[3].aequiv, '5')
  nahe(rechneAnsatz(nach).zeilen[3].mg?.zahl, 100)
  // zwei Bezugssubstanzen in derselben Stufe: diese Stufe rechnet keine Äquivalente
  const doppelt = rechneAnsatz({ stoffe: [...ansatz.stoffe, { name: 'Y', rolle: 'edukt', bezug: true, stufe: 2, mw: '1', menge_mg: '1' }] })
  assert.ok(doppelt.hinweise.some((h) => h.includes('Stufe 2')), doppelt.hinweise.join(' | '))
  assert.equal(doppelt.zeilen[3].mmol, null)
  // älterer Eintrag mit der einzigen Bezugssubstanz in Stufe 2: gilt für alles
  const alt = rechneAnsatz({ stoffe: [{ name: 'A', rolle: 'reagenz', mw: '100', aequiv: '2' }, { name: 'B', rolle: 'edukt', bezug: true, stufe: 2, mw: '100', menge_mg: '100' }] })
  nahe(alt.bezug_mmol, 1)
  nahe(alt.zeilen[0].mmol?.zahl, 2)
})

test('Bezugssubstanz einer späteren Stufe ohne Menge: 100 % aus der Stufe davor (Regel aus dem Labor)', () => {
  // erfundene Zahlen: Alkohol 250 mg / 125 g/mol = 2 mmol; Stufe 2 und 3 ohne Menge, Produkt der Stufe 3 0,5 mmol
  const r = rechneAnsatz({
    stoffe: [
      { name: 'Alkohol', rolle: 'edukt', bezug: true, mw: '125', menge_mg: '250' },
      { name: 'Bromid', rolle: 'reagenz', mw: '100', aequiv: '1.1' },
      { name: 'Azid', rolle: 'edukt', bezug: true, stufe: 2, mw: '200', aequiv: '1.0' },
      { name: 'LAH', rolle: 'reagenz', stufe: 2, mw: '38', aequiv: '2' },
      { name: 'Amin', rolle: 'edukt', bezug: true, stufe: 3, aequiv: '1.0' },
      { name: 'Ac2O', rolle: 'reagenz', stufe: 3, mw: '102', aequiv: '1.2' }
    ],
    produkte: [{ id: 'X', stufe: 3, mw: '100', ausbeute_mg: '50' }]
  })
  assert.deepEqual(r.hinweise, [])
  nahe(r.bezug_stufe[2], 2)
  nahe(r.bezug_stufe[3], 2)
  nahe(r.zeilen[2].mg?.zahl, 400) // Azid theoretisch: 2 mmol × 200
  nahe(r.zeilen[3].mmol?.zahl, 4)
  nahe(r.zeilen[5].mmol?.zahl, 2.4)
  nahe(r.produkte[0].ausbeute_prozent?.zahl, 25) // 0,5 / 2 über drei Stufen
})

test('Leere Bezugszeile: kein Hinweis, solange alles leer ist; sonst sagen, warum nichts gerechnet wird', () => {
  const leer = rechneAnsatz({ stoffe: [{ name: '', rolle: 'edukt', bezug: true }] })
  assert.deepEqual(leer.hinweise, [])
  const r = rechneAnsatz({ stoffe: [{ name: '', rolle: 'edukt', bezug: true }, { name: 'Säure', rolle: 'edukt', mw: '122.12', aequiv: '1.2' }] })
  assert.ok(r.hinweise.some((h) => /Bezugssubstanz \(Zeile 1\) ist noch leer/.test(h)), r.hinweise.join(' | '))
})

test('Varianten mit eigener Bezugssubstanz rechnen je für sich (zusammengeführte Ansätze)', () => {
  const r = rechneAnsatz({
    stoffe: [
      { name: 'Edukt', variante: 'A', bezug: true, mw: 100, menge_mg: 100 },
      { name: 'Base', variante: 'A', aequiv: 2, mw: 50 },
      { name: 'Edukt', variante: 'C', bezug: true, mw: 100, menge_mg: 300 },
      { name: 'Base', variante: 'C', aequiv: 2, mw: 50 }
    ],
    produkte: [
      { id: 'X-A', variante: 'A', mw: 200 },
      { id: 'X-C', variante: 'C', mw: 200 }
    ]
  })
  assert.deepEqual(r.hinweise, [])
  assert.equal(r.zeilen[1].mmol?.zahl, 2)
  assert.equal(r.zeilen[3].mmol?.zahl, 6)
  assert.equal(r.produkte[0].theoretisch_mg?.zahl, 200)
  assert.equal(r.produkte[1].theoretisch_mg?.zahl, 600)
})
