import { test } from 'node:test'
import assert from 'node:assert/strict'
import { englischerName, ghsCodes, imBestand, passenderName, sucheStoffe, vereine, type ListenStoff } from '../src/shared/stoffsuche.ts'
import { STOFFLISTE } from '../src/shared/stoffliste.ts'

// erfundene kleine Liste und ein erfundener Katasterauszug
const LISTE: ListenStoff[] = [
  { name: 'N,N-Diisopropylethylamin', kuerzel: ['DIPEA', 'DIEA', 'Hünig-Base'], formel: 'C8H19N', cas: '7087-68-5', rolle: 'base', dichte: '0.742', dichteQuelle: 'Beispiel' },
  { name: 'Triethylamin', kuerzel: ['TEA', 'NEt3'], formel: 'C6H15N', cas: '121-44-8', rolle: 'base' },
  { name: 'Dichlormethan', kuerzel: ['DCM'], formel: 'CH2Cl2', cas: '75-09-2', rolle: 'loesungsmittel' }
]
const KATASTER = [
  { name: 'N,N-Diisopropylethylamine', formel: 'C8H19N', cas: '7087-68-5', ort: 'Box 9 · Basen', menge: '100 mL' },
  { name: '4-Chlorbenzoylchlorid', formel: 'C7H4Cl2O', cas: '122-01-0', ort: 'Box 9 · Säurechloride', menge: '25 g' }
]

test('Liste und Kataster: gleiche CAS wird ein Vorschlag mit Lagerplatz, Molmasse aus der Formel', () => {
  const alle = vereine(LISTE, KATASTER)
  assert.equal(alle.length, 4)
  const dipea = alle.find((s) => s.cas === '7087-68-5')!
  assert.equal(dipea.quelle, 'beide')
  assert.equal(dipea.ort, 'Box 9 · Basen')
  assert.equal(dipea.mw, '129.25')
  assert.ok(dipea.kuerzel.includes('N,N-Diisopropylethylamine'))
  assert.equal(alle.find((s) => s.cas === '122-01-0')?.mw, '175.01')
})

test('Suche: Abkürzungen, Wortanfänge, Umlaute, CAS', () => {
  const alle = vereine(LISTE, KATASTER)
  assert.equal(sucheStoffe('DIP', alle)[0].name, 'N,N-Diisopropylethylamin')
  assert.equal(sucheStoffe('diea', alle)[0].name, 'N,N-Diisopropylethylamin')
  assert.equal(sucheStoffe('hunig', alle)[0].name, 'N,N-Diisopropylethylamin')
  assert.equal(sucheStoffe('TEA', alle)[0].name, 'Triethylamin')
  assert.equal(sucheStoffe('chlorbenz', alle)[0].name, '4-Chlorbenzoylchlorid')
  assert.equal(sucheStoffe('75-09-2', alle)[0].name, 'Dichlormethan')
  assert.deepEqual(sucheStoffe('', alle), [])
  assert.deepEqual(sucheStoffe('xyz', alle), [])
})

test('Gespeichert wird der Name, der zur Eingabe passt', () => {
  const [dipea] = vereine(LISTE, [])
  assert.equal(passenderName('DIP', dipea), 'DIPEA')
  assert.equal(passenderName('diea', dipea), 'DIEA')
  assert.equal(passenderName('N,N-Dii', dipea), 'N,N-Diisopropylethylamin')
  assert.equal(passenderName('hünig-base', dipea), 'Hünig-Base')
})

test('Eingebaute Stoffliste: jede Summenformel ergibt eine Molmasse, keine doppelte CAS', () => {
  const alle = vereine(STOFFLISTE, [])
  assert.deepEqual(alle.filter((s) => !s.mw).map((s) => s.name), [])
  const cas = STOFFLISTE.map((s) => s.cas)
  assert.deepEqual(cas.filter((c, i) => cas.indexOf(c) !== i), [])
})

test('Englische Namen: finden den Stoff, gespeichert wird weiter der deutsche Name', () => {
  const alle = vereine(STOFFLISTE, [])
  const dcm = sucheStoffe('dichlorometh', alle)[0]
  assert.equal(dcm.name, 'Dichlormethan')
  assert.equal(passenderName('dichlorometh', dcm), 'Dichlormethan')
  assert.equal(englischerName('dichlorometh', dcm), 'Dichloromethane')
  const essig = sucheStoffe('acetic acid', alle)[0]
  assert.equal(essig.name, 'Essigsäure')
  assert.equal(passenderName('acetic acid', essig), 'Essigsäure')
  // Wortanfang im englischen Namen
  assert.ok(sucheStoffe('anhydride', alle).some((s) => s.name === 'Essigsäureanhydrid'))
  // über den deutschen Namen oder ein Kürzel gefunden: kein englischer Hinweis
  assert.equal(englischerName('DCM', dcm), undefined)
  assert.equal(englischerName('Dichlorm', dcm), undefined)
  // jeder englische Name ist nicht leer und nicht gleich dem deutschen
  for (const s of STOFFLISTE) for (const e of s.en ?? []) assert.ok(e.trim() && e !== s.name, s.name)
})

test('Im Bestand: Fundorte über CAS oder genauen Namen, GHS-Codes aus dem Text', () => {
  const alle = vereine(LISTE, [
    { ...KATASTER[0], reinheit: '99', ghs: 'GHS02 · GHS05 · GHS07' },
    { ...KATASTER[0], ort: 'KS · Basen' },
    KATASTER[1]
  ])
  const d = imBestand('DIPEA', '', alle)
  assert.equal(d.liste?.name, 'N,N-Diisopropylethylamin')
  assert.deepEqual(d.lager.map((s) => s.ort), ['Box 9 · Basen', 'KS · Basen'])
  assert.equal(d.lager[0].ghs, 'GHS02 · GHS05 · GHS07')
  assert.equal(imBestand('irgendwas', '122-01-0', alle).lager[0].ort, 'Box 9 · Säurechloride')
  assert.deepEqual(imBestand('Triethylamin', '', alle).lager, [])
  assert.deepEqual(ghsCodes('GHS07 · GHS05 · GHS07'), ['GHS05', 'GHS07'])
  assert.deepEqual(ghsCodes('keine Einstufung'), [])
})
