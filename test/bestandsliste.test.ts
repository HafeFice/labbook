// Beliebige Bestandslisten (seit 0.98.0): CSV lesen, Kopfzeile und Spalten vorschlagen, Zuordnung mit .csv
// Alle Zeilen erfunden, keine echten Bestände.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { katasterNachZuordnung, kopfFelder, leseCsv, pruefeKatasterZuordnung, spaltenBuchstabe, sucheImBestand, zuordnungVorschlag } from '../src/main/kataster.ts'

test('Spaltenbuchstaben wie in Excel', () => {
  assert.deepEqual([0, 1, 25, 26, 27, 51, 52, 701, 702].map(spaltenBuchstabe), ['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA'])
})

test('CSV: Semikolon, Anführungszeichen mit Trenner und Zeilenumbruch, verdoppelte Anführungszeichen, BOM', () => {
  const text = '\uFEFFName;CAS;Menge\r\n"Erfundenes Salz; wasserfrei";7647-14-5;500 g\r\n"Stoff mit ""Spitzname""";64-17-5;"1\nl"\r\nLetzter;;\r\n'
  const [b] = leseCsv(Buffer.from(text, 'utf8'), 'Bestand')
  assert.equal(b.blatt, 'Bestand')
  assert.deepEqual(b.zeilen, [
    ['Name', 'CAS', 'Menge'],
    ['Erfundenes Salz; wasserfrei', '7647-14-5', '500 g'],
    ['Stoff mit "Spitzname"', '64-17-5', '1\nl'],
    ['Letzter', '', '']
  ])
})

test('CSV: Komma und Tabulator erkannt; Windows-1252 (Umlaute aus Excel unter deutschem Windows)', () => {
  assert.deepEqual(leseCsv(Buffer.from('Name,CAS\nA,1-1-1\nB,2-2-2\n'))[0].zeilen, [['Name', 'CAS'], ['A', '1-1-1'], ['B', '2-2-2']])
  assert.deepEqual(leseCsv(Buffer.from('Name\tCAS\tOrt\nA\t1-1-1\tRegal 2, Fach 1\n'))[0].zeilen, [['Name', 'CAS', 'Ort'], ['A', '1-1-1', 'Regal 2, Fach 1']])
  // „Säure;Kühlschrank“ in Windows-1252: ä = E4, ü = FC
  const roh = Buffer.concat([Buffer.from('S'), Buffer.from([0xe4]), Buffer.from('ure;K'), Buffer.from([0xfc]), Buffer.from('hlschrank\n')])
  assert.deepEqual(leseCsv(roh)[0].zeilen, [['Säure', 'Kühlschrank']])
})

test('Kopfzeile: deutsche und englische Spaltenköpfe, Einheiten in Klammern, je Feld nur eine Spalte', () => {
  assert.deepEqual(kopfFelder(['Nr.', 'Substanz', 'CAS-Nr.', 'Summenformel', 'Menge', 'Einheit', 'Lagerort', 'Reinheit (%)', 'Lieferant', 'GHS-Symbole']), {
    name: 1,
    cas: 2,
    formel: 3,
    menge: 4,
    einheit: 5,
    ort: 6,
    reinheit: 7,
    hersteller: 8,
    ghs: 9
  })
  assert.deepEqual(kopfFelder(['Chemical name', 'CAS No.', 'Quantity [g]', 'Storage location', 'Supplier', 'Purity']), { name: 0, cas: 1, menge: 2, ort: 3, hersteller: 4, reinheit: 5 })
  // zwei Namensspalten: die erste zählt
  assert.deepEqual(kopfFelder(['Name', 'Bezeichnung']), { name: 0 })
  assert.deepEqual(kopfFelder(['', 'irgendwas', '42']), {})
})

test('Vorschlag: Kopfzeile unter Titelzeilen gefunden, Blätter mit gleichem Kopf', () => {
  const blatt = (name: string) => ({
    blatt: name,
    zeilen: [
      ['Chemikalien Arbeitskreis (erfunden)'],
      [],
      ['Nr', 'Name', 'CAS', 'Menge', 'Ort'],
      ['1', 'Erfundenes Reagenz', '64-17-5', '1 l', 'Schrank 1']
    ]
  })
  const v = zuordnungVorschlag([blatt('Box 1'), blatt('Box 2'), { blatt: 'Notizen', zeilen: [['frei'], ['Text']] }], 'C:/Daten/Bestand.xlsx')
  assert.deepEqual(v, { datei: 'C:/Daten/Bestand.xlsx', blaetter: ['Box 1', 'Box 2'], kopfzeile: 3, spalten: { name: 'B', cas: 'C', menge: 'D', ort: 'E' } })
  // mit dem Vorschlag gelesen: Stoffe aus beiden Blättern, Blatt und Ort im Lagerort
  const z = pruefeKatasterZuordnung([v])[0]
  const st = katasterNachZuordnung([blatt('Box 1'), blatt('Box 2')], z)
  assert.equal(st.length, 2)
  assert.deepEqual(st[0], { name: 'Erfundenes Reagenz', cas: '64-17-5', ort: 'Box 1 · Schrank 1 · Bestand', menge: '1 l' })
})

test('Vorschlag ohne Kopfzeile: Spalten am Inhalt (CAS, links davon der Name, Menge)', () => {
  const zeilen = [
    ['Erfundenes Reagenz A', '24424-99-5', 'C10H18O5', '100 g', 'Hersteller X'],
    ['Erfundenes Reagenz B', '7803-57-8', '', '5 g', 'Hersteller Y'],
    ['Erfundenes Lösungsmittel', '64-17-5', 'C2H6O', '1 l', 'Hersteller Z']
  ]
  const v = zuordnungVorschlag([{ blatt: 'CSV', zeilen }], 'C:/Daten/liste.csv')
  assert.equal(v.kopfzeile, undefined)
  assert.deepEqual(v.spalten, { cas: 'B', name: 'A', formel: 'C', menge: 'D', hersteller: 'E' })
})

test('Zuordnung: .csv erlaubt, andere Endungen und Netzwerkpfade nicht', () => {
  const ok = pruefeKatasterZuordnung([
    { datei: 'C:\\Daten\\bestand.csv', spalten: { name: 'a' } },
    { datei: 'C:\\Daten\\bestand.xls', spalten: { name: 'A' } },
    { datei: '\\\\server\\freigabe\\bestand.csv', spalten: { name: 'A' } }
  ])
  assert.deepEqual(ok, [{ datei: 'C:\\Daten\\bestand.csv', spalten: { name: 'A' } }])
})

test('Suche im Bestand für Claude: Name, CAS ohne Bindestriche, Summenformel mit tiefgestellten Ziffern, Teilwörter', () => {
  const stoffe = [
    { name: 'Natriumhydrid (60 % in Mineralöl)', cas: '7646-69-7', formel: 'HNa', ort: 'Schrank 1 · Testliste' },
    { name: 'Erfundenes Reagenz', cas: '64-17-5', formel: 'C2H6O', ort: 'Box 2 · Testliste' },
    { name: 'Benzoesäure', formel: 'C7H6O2', ort: 'Regal · Testliste' }
  ]
  assert.deepEqual(sucheImBestand(stoffe, 'natriumhydrid').map((s) => s.ort), ['Schrank 1 · Testliste'])
  assert.deepEqual(sucheImBestand(stoffe, '7646697').map((s) => s.name), ['Natriumhydrid (60 % in Mineralöl)'])
  assert.deepEqual(sucheImBestand(stoffe, '64-17-5').map((s) => s.name), ['Erfundenes Reagenz'])
  assert.deepEqual(sucheImBestand(stoffe, 'C₇H₆O₂').map((s) => s.name), ['Benzoesäure'])
  assert.deepEqual(sucheImBestand(stoffe, 'reagenz').length, 1)
  assert.deepEqual(sucheImBestand(stoffe, 'x'), [])
  assert.deepEqual(sucheImBestand(stoffe, 'Schwefeltrioxid'), [])
})
