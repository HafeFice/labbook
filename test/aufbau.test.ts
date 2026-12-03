import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aufbauMitFolge, aufbauOhneSchema, neuerTextfeldSchluessel, ordneTeile, schiebeTeil, standardKarten, standardTeile, textfeldSchluessel, verschiebeTeil } from '../src/shared/aufbau.ts'
import { stufeEinfuegen, stufeEntfernen } from '../src/shared/stufeEntfernen.ts'
import { wendeAufWerteAn } from '../src/shared/aenderungen.ts'
import { bereinigt, fehlendeBausteine, mitBaustein } from '../src/shared/bausteine.ts'
import { istLeererAnsatz } from '../src/shared/kopie.ts'
import { stufenMitText, stufenText } from '../src/shared/stoechiometrie.ts'
import { aendereKopf, kopfWerte } from '../src/main/kopfAendern.ts'

type Roh = Record<string, unknown>

test('Teile: Standardfolge, gespeicherte Folge, neue Teile hinter ihrem Vorgänger, Fehlendes fällt weg', () => {
  const std = standardTeile([1, 2], [1, 2])
  assert.deepEqual(std, ['schema:1', 'schema:2', 'stoffe:1', 'text:1', 'produkte:1', 'stoffe:2', 'text:2', 'produkte:2'])
  assert.deepEqual(ordneTeile(std, undefined), std)
  // Fall: Schema 2 hinter Stufe 1 und ihre Ausbeute gezogen, dann eine neue Stufe angelegt
  const gezogen = verschiebeTeil(standardTeile([1, 2], [1]), 'schema:2', 'produkte:1', true)
  assert.deepEqual(gezogen, ['schema:1', 'stoffe:1', 'text:1', 'produkte:1', 'schema:2'])
  assert.deepEqual(ordneTeile(std, gezogen), ['schema:1', 'stoffe:1', 'text:1', 'produkte:1', 'stoffe:2', 'text:2', 'produkte:2', 'schema:2'])
  // die neue Tabelle hinter das Schema ziehen
  const danach = verschiebeTeil(ordneTeile(std, gezogen), 'stoffe:2', 'schema:2', true)
  assert.deepEqual(ordneTeile(std, danach), ['schema:1', 'stoffe:1', 'text:1', 'produkte:1', 'text:2', 'produkte:2', 'schema:2', 'stoffe:2'])
  // neues Zeichenfeld 3: hinter Feld 2, wo es auch steht; was es nicht gibt, fällt weg; Doppeltes einmal
  assert.deepEqual(ordneTeile(standardTeile([1, 2, 3], [1]), ['schema:2', 'stoffe:1', 'stoffe:9', 'schema:2', 7]), ['schema:1', 'schema:2', 'schema:3', 'stoffe:1', 'text:1', 'produkte:1'])
  // freie Textfelder: am Ende, Schlüssel nach Zahl, ein neues bekommt die nächste freie Zahl (auch nach Lücken)
  assert.deepEqual(standardTeile([1], [1], ['1', '3']).slice(-2), ['textfeld:1', 'textfeld:3'])
  assert.deepEqual(textfeldSchluessel({ textfelder: { '10': '', '2': 'b', '1': 'a' } }), ['1', '2', '10'])
  assert.equal(neuerTextfeldSchluessel({ textfelder: { '1': '', '3': 'x' } }), '4')
  assert.equal(neuerTextfeldSchluessel({}), '1')
  // ein Textfeld, das jemand nach oben gezogen hat, bleibt dort; ein neues kommt hinter das letzte
  assert.deepEqual(ordneTeile(standardTeile([1], [1], ['1', '2']), ['textfeld:1', 'schema:1', 'stoffe:1', 'text:1', 'produkte:1']), ['textfeld:1', 'textfeld:2', 'schema:1', 'stoffe:1', 'text:1', 'produkte:1'])
  assert.equal(istLeererAnsatz({ id: 'A', stoffe: [], produkte: [{ id: 'ST300' }], textfelder: { '1': '' } }, 'ST300'), true)
  assert.equal(istLeererAnsatz({ id: 'A', stoffe: [], produkte: [{ id: 'ST300' }], textfelder: { '1': 'Aufarbeitung' } }, 'ST300'), false)
  // Pfeiltasten
  assert.deepEqual(schiebeTeil(['a', 'b', 'c'], 'b', -1), ['b', 'a', 'c'])
  assert.deepEqual(schiebeTeil(['a', 'b', 'c'], 'c', 1), ['a', 'b', 'c'])
  assert.deepEqual(verschiebeTeil(['a', 'b'], 'a', 'a', true), ['a', 'b'])
})

test('Teile: Stufe entfernen oder einfügen und Zeichenfeld entfernen ziehen den gespeicherten Aufbau mit, Text der Stufen auch', () => {
  const ansatz: Roh = {
    stoffe: [{ name: 'E1', bezug: true }, { name: 'E2', bezug: true, stufe: 2 }, { name: 'E3', bezug: true, stufe: 3 }],
    produkte: [{ id: 'P1' }, { id: 'P2', stufe: 2 }, { id: 'P3', stufe: 3 }],
    stufentexte: { '1': 'eins', '2': 'zwei', '3': 'drei' },
    aufbau: ['stoffe:1', 'schema:2', 'text:1', 'produkte:1', 'stoffe:2', 'text:2', 'produkte:2', 'stoffe:3', 'text:3', 'produkte:3', 'schema:1']
  }
  const k = { ansaetze: [ansatz] }
  const weg = (wendeAufWerteAn(k, stufeEntfernen(ansatz, ['ansaetze', 0], 2)).ansaetze as Roh[])[0]
  assert.deepEqual(weg.stufentexte, { '1': 'eins', '2': 'drei' })
  assert.deepEqual(weg.aufbau, ['stoffe:1', 'schema:2', 'text:1', 'produkte:1', 'stoffe:2', 'text:2', 'produkte:2', 'schema:1'])
  const dazu = (wendeAufWerteAn(k, stufeEinfuegen(ansatz, ['ansaetze', 0], 1)).ansaetze as Roh[])[0]
  assert.deepEqual(dazu.stufentexte, { '1': 'eins', '3': 'zwei', '4': 'drei' })
  assert.deepEqual((dazu.aufbau as string[]).slice(4), ['stoffe:3', 'text:3', 'produkte:3', 'stoffe:4', 'text:4', 'produkte:4', 'schema:1'])
  assert.deepEqual(aufbauOhneSchema(ansatz, ['ansaetze', 0], 1), [{ art: 'setze', pfad: ['ansaetze', 0, 'aufbau'], wert: ['stoffe:1', 'schema:1', 'text:1', 'produkte:1', 'stoffe:2', 'text:2', 'produkte:2', 'stoffe:3', 'text:3', 'produkte:3'] }])
  // ohne aufbau keine Änderung daran
  assert.deepEqual(aufbauOhneSchema({}, ['ansaetze', 0], 2), [])
  // nur der Text einer Stufe: Feld ganz weg
  const nur: Roh = { stoffe: [{ name: 'x' }, { name: 'y', stufe: 2 }], stufentexte: { '2': 'nur der' } }
  assert.deepEqual(stufeEntfernen(nur, ['ansaetze', 0], 2), [{ art: 'entferne', pfad: ['ansaetze', 0, 'stufentexte'] }, { art: 'entferne', pfad: ['ansaetze', 0, 'stoffe', 1] }])
})

test('Tabelle mit Beschreibung: statt der Stofftabelle, an ihrer Stelle; nie beide; Text zählt beim leeren Ansatz', () => {
  assert.deepEqual(mitBaustein(['schema', 'stoffe', 'beschreibung'], 'stufen'), ['schema', 'stufen', 'beschreibung'])
  assert.deepEqual(mitBaustein(['stufen', 'schema'], 'stoffe'), ['stoffe', 'schema'])
  assert.deepEqual(mitBaustein(['schema', 'beschreibung'], 'stufen'), ['schema', 'stufen', 'beschreibung'])
  assert.deepEqual(bereinigt(['stufen', 'beschreibung', 'stoffe'], false), ['stufen', 'beschreibung'])
  assert.deepEqual(bereinigt(['peptid', 'stufen'], true), ['peptid', 'peptidplan', 'peptidprodukt'])
  assert.ok(fehlendeBausteine(['stoffe'], false).includes('stufen'))
  assert.ok(!fehlendeBausteine([], true).includes('stufen'))
  assert.equal(istLeererAnsatz({ id: 'A', stoffe: [], produkte: [{ id: 'ST300' }] }, 'ST300'), true)
  assert.equal(istLeererAnsatz({ id: 'A', stoffe: [], produkte: [{ id: 'ST300' }], stufentexte: { '1': 'Text' } }, 'ST300'), false)
  assert.equal(stufenText({ stufentexte: { '2': 'b' } }, 2), 'b')
  assert.equal(stufenText({ stufentexte: { '2': 'b' } }, 1), '')
  assert.deepEqual(stufenMitText({ stufentexte: { '3': 'c', '1': 'a', '2': ' ', x: 'y' } }), [1, 3])
})

test('Kopf: mehrzeiliger Text als Block mit |, einzeilig wieder in Anführungszeichen; die Werte stimmen genau', () => {
  const yaml = ['nr: ST900', 'ansaetze:', '  - id: A', '    stoffe:', '      - name: Edukt', '    stufentexte:', '      "1": "kurz"', ''].join('\n')
  const text = 'Erste Zeile\n\n- Punkt mit **fett**\n  eingerückt: ja # kein Kommentar'
  const neu = aendereKopf(yaml, [{ art: 'setze', pfad: ['ansaetze', 0, 'stufentexte', '1'], wert: text }])
  assert.match(neu, /"1": \|/)
  assert.equal(((kopfWerte(neu).ansaetze as Roh[])[0].stufentexte as Roh)['1'], text)
  // neues Feld mit mehreren Stufen
  const zwei = aendereKopf(neu, [{ art: 'setze', pfad: ['ansaetze', 0, 'stufentexte', '2'], wert: 'a\nb' }])
  assert.deepEqual((kopfWerte(zwei).ansaetze as Roh[])[0].stufentexte, { '1': text, '2': 'a\nb' })
  // zurück auf eine Zeile
  const eins = aendereKopf(zwei, [{ art: 'setze', pfad: ['ansaetze', 0, 'stufentexte', '1'], wert: 'wieder kurz' }])
  assert.deepEqual((kopfWerte(eins).ansaetze as Roh[])[0].stufentexte, { '1': 'wieder kurz', '2': 'a\nb' })
  assert.match(eins, /"1": "wieder kurz"/)
  // das ganze Feld neu (wie beim Umnummerieren der Stufen)
  const ganz = aendereKopf(yaml, [{ art: 'setze', pfad: ['ansaetze', 0, 'stufentexte'], wert: { '1': 'x\ny', '3': 'z' } }])
  assert.deepEqual((kopfWerte(ganz).ansaetze as Roh[])[0].stufentexte, { '1': 'x\ny', '3': 'z' })
})

test('Karten der Reaktion: Zeichenfelder, je Stufe eine Karte oder eine für die Stofftabelle, Textfelder; 0.64-Teile fallen weg', () => {
  assert.deepEqual(standardKarten([1, 2], [1, 2], ['1']), ['schema:1', 'schema:2', 'stoffe:1', 'stoffe:2', 'textfeld:1'])
  assert.deepEqual(standardKarten([1], null), ['schema:1', 'tabelle'])
  assert.deepEqual(standardKarten([], []), [])
  // Ziel: Reaktion 1, Stufe 1, Reaktion 2, Stufe 2; Text und Produkte aus 0.64.0 gehören zur Karte ihrer Stufe
  const alt = ['schema:1', 'stoffe:1', 'text:1', 'produkte:1', 'schema:2', 'stoffe:2', 'text:2', 'produkte:2']
  assert.deepEqual(ordneTeile(standardKarten([1, 2], [1, 2]), alt), ['schema:1', 'stoffe:1', 'schema:2', 'stoffe:2'])
})

test('Karten: neue Folge speichern, ohne die Plätze der nicht gezeigten Karten zu verlieren; Neues ans Ende', () => {
  // gezeigt in neuer Folge, Fremdes bleibt an seinem Platz
  assert.deepEqual(aufbauMitFolge(['schema:1', 'text:1', 'stoffe:1', 'schema:2'], ['schema:2', 'schema:1', 'stoffe:1']), ['schema:2', 'text:1', 'schema:1', 'stoffe:1'])
  // ohne gespeicherten Aufbau: einfach die neue Folge
  assert.deepEqual(aufbauMitFolge(undefined, ['schema:1', 'stoffe:1']), ['schema:1', 'stoffe:1'])
  // Knopf „+ Reaktion“ nach Stufe 1: die neue Karte kommt ans Ende (Reaktion 2 hinter Stufe 1)
  const folge = ordneTeile(standardKarten([1, 2], [1]), undefined)
  assert.deepEqual(folge, ['schema:1', 'schema:2', 'stoffe:1'])
  const amEnde = aufbauMitFolge(undefined, [...folge.filter((x) => x !== 'schema:2'), 'schema:2'])
  assert.deepEqual(amEnde, ['schema:1', 'stoffe:1', 'schema:2'])
  // danach „+ Stufe“: Stufe 2 hinter Reaktion 2
  assert.deepEqual(aufbauMitFolge(amEnde, [...ordneTeile(standardKarten([1, 2], [1, 2]), amEnde).filter((x) => x !== 'stoffe:2'), 'stoffe:2']), ['schema:1', 'stoffe:1', 'schema:2', 'stoffe:2'])
  // Stofftabelle gewählt: ihre Karte verschieben, die Stufen der Tabelle mit Beschreibung bleiben gespeichert
  const stufen = ['schema:1', 'stoffe:1', 'schema:2', 'stoffe:2']
  const mitTabelle = aufbauMitFolge(stufen, ['tabelle', 'schema:1', 'schema:2'])
  assert.deepEqual(ordneTeile(standardKarten([1, 2], null), mitTabelle), ['tabelle', 'schema:1', 'schema:2'])
  assert.ok(mitTabelle.includes('stoffe:1') && mitTabelle.includes('stoffe:2'))
})

test('Anordnung: Karten der Reaktion zwischen den Modulen; neue Karten hinter ihrem Vorgänger, Herausgenommenes fällt weg', () => {
  // Standard: die Reaktion an ihrer Stelle in den Bausteinen, ihre Karten in der Folge des Ansatzes
  const standard = ['r:schema:1', 'r:stoffe:1', 'r:schema:2', 'r:stoffe:2', 'beschreibung', 'stoppuhr', 'daten']
  // Video: die Stoppuhr zwischen Reaktion und Stöchiometrie
  const gezogen = verschiebeTeil(standard, 'stoppuhr', 'r:stoffe:1', false)
  assert.deepEqual(gezogen, ['r:schema:1', 'stoppuhr', 'r:stoffe:1', 'r:schema:2', 'r:stoffe:2', 'beschreibung', 'daten'])
  const gespeichert = aufbauMitFolge(undefined, gezogen)
  assert.deepEqual(ordneTeile(standard, gespeichert), gezogen)
  // neue Stufe 3 (im Ansatz hinter Stufe 2): kommt hinter Stufe 2, nicht ans Ende hinter die Daten
  const mitStufe3 = ['r:schema:1', 'r:stoffe:1', 'r:schema:2', 'r:stoffe:2', 'r:stoffe:3', 'beschreibung', 'stoppuhr', 'daten']
  assert.deepEqual(ordneTeile(mitStufe3, gespeichert), ['r:schema:1', 'stoppuhr', 'r:stoffe:1', 'r:schema:2', 'r:stoffe:2', 'r:stoffe:3', 'beschreibung', 'daten'])
  // Stoppuhr herausgenommen: fällt weg, wieder dazugenommen: wieder an ihrem Platz
  const ohne = standard.filter((x) => x !== 'stoppuhr')
  assert.deepEqual(ordneTeile(ohne, gespeichert), ['r:schema:1', 'r:stoffe:1', 'r:schema:2', 'r:stoffe:2', 'beschreibung', 'daten'])
  assert.deepEqual(ordneTeile(standard, gespeichert), gezogen)
})

test('Tabelle mit Beschreibung: Text jeder Stufe als eigene Karte hinter ihrer Stufe; Stufenkarte ohne eigene Textkarten', () => {
  assert.deepEqual(standardKarten([1], [1, 2], [], [1, 2]), ['schema:1', 'stoffe:1', 'text:1', 'stoffe:2', 'text:2'])
  assert.deepEqual(standardKarten([1], [1, 2], [], [2]), ['schema:1', 'stoffe:1', 'stoffe:2', 'text:2'])
  assert.deepEqual(standardKarten([1], [1, 2]), ['schema:1', 'stoffe:1', 'stoffe:2'])
  // gespeicherte Folge aus 0.64.0 mit text:n gilt wieder
  assert.deepEqual(ordneTeile(standardKarten([1, 2], [1], [], [1]), ['schema:1', 'stoffe:1', 'text:1', 'schema:2']), ['schema:1', 'stoffe:1', 'text:1', 'schema:2'])
})
