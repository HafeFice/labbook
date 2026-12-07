import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aenderungenAusSchema, alsTeil, zerlegeRxn } from '../src/shared/schemaTeile.ts'
import { wendeAufWerteAn } from '../src/shared/aenderungen.ts'
import { pruefeEintrag } from '../src/shared/pruefeEintrag.ts'

// Lehrbuchreaktion, erfunden: Benzoesäure + Benzylamin → N-Benzylbenzamid (Molblöcke gekürzt)
const RXN = '$RXN\n\n  -INDIGO-\n\n  2  1\n$MOL\nBenzoesaeure\n\n  0  0\nM  END\n$MOL\nBenzylamin\n\n  0  0\nM  END\n$MOL\nAmid\n\n  0  0\nM  END\n'

const BENZOESAEURE = alsTeil('edukt', 'OC(=O)c1ccccc1', '122.1213', 'C7 H6 O2')
const BENZYLAMIN = alsTeil('edukt', 'NCc1ccccc1', '107.1531', 'C7 H9 N')
const AMID = alsTeil('produkt', 'O=C(NCc1ccccc1)c1ccccc1', '211.2601', 'C14 H13 N O')

test('RXN in Edukte und Produkte teilen', () => {
  const r = zerlegeRxn(RXN.replace(/\n/g, '\r\n'))
  assert.equal(r.edukte.length, 2)
  assert.equal(r.produkte.length, 1)
  assert.match(r.edukte[1], /^Benzylamin/)
  assert.match(r.produkte[0], /^Amid/)
  assert.throws(() => zerlegeRxn('kein rxn'))
})

test('Molmasse auf zwei Stellen, Summenformel ohne Leerzeichen', () => {
  assert.deepEqual(BENZOESAEURE, { seite: 'edukt', smiles: 'OC(=O)c1ccccc1', formel: 'C7H6O2', mw: '122.12' })
  assert.equal(alsTeil('edukt', 'C', 'kaputt', '').mw, '')
})

test('Neuer Ansatz: Zeilen anlegen, erste Zeile ist Bezug, Platzhalter-Produkt wird gefüllt', () => {
  const felder = { format: 2, nr: 'ST201', datum: '2026-10-22', projekt: 'Projekt A', ansaetze: [{ id: 'A', stoffe: [], produkte: [{ id: 'ST201' }] }] }
  const ops = aenderungenAusSchema(['ansaetze', 0], felder.ansaetze[0], [BENZOESAEURE, BENZYLAMIN, AMID], 'ST201')
  const neu = wendeAufWerteAn(felder, ops) as any
  assert.deepEqual(neu.ansaetze[0].stoffe, [
    { name: 'C7H6O2', rolle: 'edukt', bezug: true, smiles: 'OC(=O)c1ccccc1', mw: '122.12', herkunft: { mw: 'ketcher' } },
    { name: 'C7H9N', rolle: 'edukt', smiles: 'NCc1ccccc1', mw: '107.15', herkunft: { mw: 'ketcher' } }
  ])
  assert.deepEqual(neu.ansaetze[0].produkte, [{ id: 'ST201', name: 'C14H13NO', smiles: 'O=C(NCc1ccccc1)c1ccccc1', mw: '211.26', herkunft: { mw: 'ketcher' } }])
  // die Herkunft "ketcher" ist im Datenformat erlaubt
  assert.deepEqual(pruefeEintrag(neu).filter((b) => b.art === 'fehler'), [])
})

test('Vorhandene Zeilen: eingetragene Molmasse bleibt, fehlende wird nachgetragen, nichts doppelt', () => {
  const ansatz = {
    id: 'A',
    stoffe: [
      { name: 'Benzoesäure', rolle: 'edukt', bezug: true, smiles: 'OC(=O)c1ccccc1', mw: '122.1' },
      { name: 'Benzylamin', rolle: 'edukt', smiles: 'NCc1ccccc1' }
    ],
    produkte: [{ id: 'ST201-A', name: 'N-Benzylbenzamid', smiles: 'O=C(NCc1ccccc1)c1ccccc1', mw: '211.3' }]
  }
  const ops = aenderungenAusSchema(['ansaetze', 0], ansatz, [BENZOESAEURE, BENZYLAMIN, AMID], 'ST201-A')
  assert.deepEqual(ops, [
    { art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 1, 'mw'], wert: '107.15' },
    { art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 1, 'herkunft', 'mw'], wert: 'ketcher' }
  ])
})

test('Allgemeine Struktur mit Rest R kommt weder in die Tabelle noch in die Produkte (Rückmeldung vom 07.12.2026)', () => {
  // erfundene Reihe: R-CH2-NH2 + Benzoesäure → R-CH2-NH-CO-Ph; das Schema zeigt die allgemeine Form mit R
  const ansatz = { id: 'B', stoffe: [{ name: 'Benzoesäure', rolle: 'edukt', bezug: true, smiles: 'OC(=O)c1ccccc1', mw: '122.12' }], produkte: [{ id: 'ST201-B', name: 'Methylamid', smiles: 'CNC(=O)c1ccccc1', mw: '135.16' }] }
  const teile = [
    BENZOESAEURE,
    alsTeil('edukt', 'NC%91.[*]%91', '16.0', 'C H4 N'),
    alsTeil('produkt', 'O=C(NC%91)c1ccccc1.[*:1]%91', '120.1', 'C7 H6 N O'),
    alsTeil('produkt', 'O=C(N[*])c1ccccc1', '120.1', 'C7 H6 N O')
  ]
  assert.deepEqual(aenderungenAusSchema(['ansaetze', 1], ansatz, teile, 'ST201-B'), [])
})

test('Weiteres Produkt bekommt dieselbe Nummer, ohne -2', () => {
  const ansatz = { id: 'B', stoffe: [], produkte: [{ id: 'ST201-B', name: 'Amid', smiles: 'X' }] }
  const ops = aenderungenAusSchema(['ansaetze', 1], ansatz, [alsTeil('produkt', 'Y', '50', 'C')], 'ST201-B')
  assert.deepEqual(ops, [{ art: 'haengeAn', pfad: ['ansaetze', 1, 'produkte'], wert: { id: 'ST201-B', name: 'C', smiles: 'Y', mw: '50.00', herkunft: { mw: 'ketcher' } } }])
})

test('Von Hand eingetragene Zeilen ohne SMILES werden über die Molmasse erkannt, nicht verdoppelt', () => {
  const ansatz = {
    id: 'A',
    stoffe: [
      { name: 'Benzoesäure', rolle: 'edukt', bezug: true, mw: '122.12', menge_mg: '122.1' },
      { name: 'Benzylamin', rolle: 'edukt', mw: '107.16' },
      { name: 'EDC·HCl', rolle: 'reagenz', mw: '191.71' }
    ],
    produkte: [{ id: 'ST201-A', name: 'N-Benzylbenzamid', mw: '211.26' }]
  }
  const ops = aenderungenAusSchema(['ansaetze', 0], ansatz, [BENZOESAEURE, alsTeil('edukt', 'NCc1ccccc1', '107.156', 'C7 H9 N'), AMID], 'ST201-A')
  assert.deepEqual(ops, [
    { art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 0, 'smiles'], wert: 'OC(=O)c1ccccc1' },
    { art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 1, 'smiles'], wert: 'NCc1ccccc1' },
    { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'smiles'], wert: 'O=C(NCc1ccccc1)c1ccccc1' }
  ])
  // zwei Zeilen mit passender Masse: unklar, welche es ist, also nichts setzen; eine neue Zeile kommt seit 27.11.2026
  // auch nicht dazu (vorher: neue Zeile statt Raten, das ergab doppelte Zeilen)
  const zwei = { id: 'A', stoffe: [{ name: 'X', mw: '122.12' }, { name: 'Y', mw: '122.10' }], produkte: [] }
  assert.deepEqual(aenderungenAusSchema(['ansaetze', 0], zwei, [BENZOESAEURE], 'ST301'), [])
})

test('Gleicher Stoff in anderer SMILES-Schreibweise: über den Schlüssel erkannt, keine zweite Zeile', () => {
  const ansatz = { id: 'A', stoffe: [{ name: 'C7H6O2', rolle: 'edukt', smiles: 'OC(c1ccccc1)=O', mw: '122.12' }], produkte: [] }
  const kekule = alsTeil('edukt', 'OC(C1C=CC=CC=1)=O', '122.1213', 'C7 H6 O2')
  // ohne Schlüssel: seit 27.11.2026 keine neue Zeile mehr, die gleiche Masse in derselben Stufe reicht
  assert.deepEqual(aenderungenAusSchema(['ansaetze', 0], ansatz, [kekule], 'ST201'), [])
  const schluessel = new Map([
    ['OC(c1ccccc1)=O', 'WPYMKLBDIGXBTP-UHFFFAOYSA-N'],
    ['OC(C1C=CC=CC=1)=O', 'WPYMKLBDIGXBTP-UHFFFAOYSA-N']
  ])
  assert.deepEqual(aenderungenAusSchema(['ansaetze', 0], ansatz, [kekule], 'ST201', schluessel), [])
})

test('Schema in einen neuen Eintrag: das erste Edukt füllt die leere Zeile und übernimmt ihren Bezug', () => {
  const ansatz = { id: 'A', stoffe: [{ name: '', rolle: 'edukt', bezug: true }], produkte: [{ id: 'AB300' }] }
  const teile = [
    { seite: 'edukt', smiles: 'OC(=O)c1ccccc1', mw: '122.12', formel: 'C7H6O2' },
    { seite: 'edukt', smiles: 'NCc1ccccc1', mw: '107.15', formel: 'C7H9N' },
    { seite: 'produkt', smiles: 'O=C(NCc1ccccc1)c1ccccc1', mw: '211.26', formel: 'C14H13NO' }
  ] as Parameters<typeof aenderungenAusSchema>[2]
  const a = aenderungenAusSchema(['ansaetze', 0], ansatz, teile, 'AB300')
  const stoffe = a.filter((x) => JSON.stringify(x.pfad).includes('stoffe'))
  assert.deepEqual(stoffe[0], { art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 0], wert: { name: 'C7H6O2', rolle: 'edukt', bezug: true, smiles: 'OC(=O)c1ccccc1', mw: '122.12', herkunft: { mw: 'ketcher' } } })
  assert.equal(stoffe[1].art, 'haengeAn')
  assert.equal((stoffe[1] as { wert: { bezug?: boolean } }).wert.bezug, undefined)
})

test('Dasselbe Produkt kommt nicht mehrfach dazu, auch nicht in anderer Schreibweise (Fehler vom 18.11.2026)', () => {
  const ansatz = { id: 'C', stoffe: [], produkte: [{ id: 'AB201-C', name: 'Amid', smiles: 'O=C(NCc1ccccc1)c1ccccc1', mw: '211.26' }] }
  const kekule = 'O=C(NCC1C=CC=CC=1)C1C=CC=CC=1'
  const schluessel = new Map([
    ['O=C(NCc1ccccc1)c1ccccc1', 'KEY-AMID'],
    [kekule, 'KEY-AMID'],
    ['Y', 'KEY-Y']
  ])
  // zweimal dasselbe neue Produkt und einmal das vorhandene in Kekulé-Schreibweise: nur Y kommt einmal dazu
  const teile = [alsTeil('produkt', 'Y', '50', 'C'), alsTeil('produkt', 'Y', '50', 'C'), alsTeil('produkt', kekule, '211.26', 'C14H13NO'), alsTeil('produkt', kekule, '211.26', 'C14H13NO')]
  const ops = aenderungenAusSchema(['ansaetze', 2], ansatz, teile, 'AB201-C', schluessel)
  assert.equal(ops.filter((o) => o.art === 'haengeAn').length, 1)
  // ohne Schlüssel zählt die Schreibweise selbst: ein zweiter Lauf mit dem Ergebnis des ersten hängt nichts mehr an
  const nachher = { ...ansatz, produkte: [...ansatz.produkte, { id: 'AB201-C', name: 'C', smiles: 'Y', mw: '50.00' }] }
  assert.equal(aenderungenAusSchema(['ansaetze', 2], nachher, teile.slice(0, 2), 'AB201-C').filter((o) => o.art === 'haengeAn').length, 0)
})

test('Strukturvergleich unvollständig: gleiche Molmasse zählt als derselbe Stoff, keine doppelten Zeilen (Fehler vom 18.11.2026)', () => {
  // Tabelle mit Edukt und Produkt in aromatischer Schreibweise; das Schema bringt dieselben Stoffe in Kekulé-Schreibweise
  const ansatz = {
    id: 'A',
    stoffe: [{ name: 'Benzoesäure', rolle: 'edukt', bezug: true, smiles: 'OC(=O)c1ccccc1', mw: '122.12', menge_mg: '122' }],
    produkte: [{ id: 'AB201', name: 'N-Benzylbenzamid', smiles: 'O=C(NCc1ccccc1)c1ccccc1', mw: '211.26' }]
  }
  const teile = [alsTeil('edukt', 'OC(C1C=CC=CC=1)=O', '122.1213', 'C7 H6 O2'), alsTeil('produkt', 'O=C(NCC1C=CC=CC=1)C1C=CC=CC=1', '211.2601', 'C14 H13 N O')]
  // nur für die Schreibweisen des Schemas gibt es Schlüssel, für die Tabelle nicht (Indigo noch beim Laden)
  const teilweise = new Map([
    ['OC(C1C=CC=CC=1)=O', 'KEY-SAEURE'],
    ['O=C(NCC1C=CC=CC=1)C1C=CC=CC=1', 'KEY-AMID']
  ])
  assert.equal(aenderungenAusSchema(['ansaetze', 0], ansatz, teile, 'AB201', teilweise).filter((o) => o.art === 'haengeAn').length, 0)
  // umgekehrt: Schlüssel nur für die Tabelle
  const andersrum = new Map([
    ['OC(=O)c1ccccc1', 'KEY-SAEURE'],
    ['O=C(NCc1ccccc1)c1ccccc1', 'KEY-AMID']
  ])
  assert.equal(aenderungenAusSchema(['ansaetze', 0], ansatz, teile, 'AB201', andersrum).filter((o) => o.art === 'haengeAn').length, 0)
  // die vorhandenen Zeilen behalten ihre SMILES (nichts wird über die Masse überschrieben)
  assert.ok(!aenderungenAusSchema(['ansaetze', 0], ansatz, teile, 'AB201', teilweise).some((o) => JSON.stringify(o.pfad).includes('smiles')))
})

test('Isomer gleicher Masse in derselben Stufe: keine neue Zeile aus dem Schema (seit 27.11.2026), in einer anderen Stufe schon', () => {
  const ansatz = { id: 'A', stoffe: [{ name: 'Benzoesäure', rolle: 'edukt', bezug: true, smiles: 'OC(=O)c1ccccc1', mw: '122.12' }], produkte: [] }
  // erfundenes Isomer derselben Summenformel (Hydroxybenzaldehyd), Schlüssel für beide bekannt und verschieden
  const isomer = alsTeil('edukt', 'O=Cc1ccc(O)cc1', '122.1213', 'C7 H6 O2')
  const voll = new Map([
    ['OC(=O)c1ccccc1', 'KEY-SAEURE'],
    ['O=Cc1ccc(O)cc1', 'KEY-ALDEHYD']
  ])
  assert.equal(aenderungenAusSchema(['ansaetze', 0], ansatz, [isomer], 'AB201', voll).length, 0)
  // dieselbe Masse als Edukt einer späteren Stufe: eigene Zeile
  const spaeter = { ...isomer, schritt: 2 }
  assert.equal(aenderungenAusSchema(['ansaetze', 0], ansatz, [spaeter], 'AB201', voll)[0].art, 'haengeAn')
})

test('Produkt mit falschem Strukturschlüssel, aber gleicher Masse in derselben Stufe: keine zweite Zeile (Rückmeldung vom 27.11.2026)', () => {
  const ansatz = {
    id: 'A',
    stoffe: [{ name: 'Benzoesäure', rolle: 'edukt', bezug: true, smiles: 'OC(=O)c1ccccc1', mw: '122.12' }],
    produkte: [{ id: 'AB201', name: 'N-Benzylbenzamid', smiles: 'O=C(NCc1ccccc1)c1ccccc1', mw: '211.26' }]
  }
  // Schlüssel vorhanden, aber verschieden (so sah es bei den doppelten Zeilen aus)
  const falsch = new Map([
    ['O=C(NCc1ccccc1)c1ccccc1', 'KEY-EINS'],
    [AMID.smiles, 'KEY-ZWEI'],
    ['OC(=O)c1ccccc1', 'KEY-SAEURE']
  ])
  const amid = alsTeil('produkt', 'C1=CC=CC=C1CNC(=O)C1=CC=CC=C1', '211.2601', 'C14 H13 N O')
  falsch.set(amid.smiles, 'KEY-DREI')
  const aend = aenderungenAusSchema(['ansaetze', 0], ansatz, [amid], 'AB201', falsch)
  assert.ok(!aend.some((x) => x.art === 'haengeAn'), JSON.stringify(aend))
})
