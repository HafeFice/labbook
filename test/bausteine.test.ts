import { test } from 'node:test'
import assert from 'node:assert/strict'
import { basisVon, bausteineVon, bereich, bereinigt, feldVon, fehlendeBausteine, istStandard, leseVorlagen, mitBaustein, moeglicheBausteine, nummerVon, reiheEintragen, replikate, verduennungsplan, wellPos, type BausteinId } from '../src/shared/bausteine.ts'

test('Bausteine: leere Liste gilt, Einfügen in fester Reihenfolge, fehlende je Art', () => {
  assert.deepEqual(bausteineVon({ bausteine: [] }), [])
  assert.deepEqual(bausteineVon({}), ['schema', 'stoffe', 'beschreibung', 'bilder', 'daten', 'literatur'])
  assert.deepEqual(mitBaustein(['material', 'beschreibung'], 'platte'), ['material', 'platte', 'beschreibung'])
  assert.deepEqual(mitBaustein(['beschreibung', 'bilder'], 'schema'), ['schema', 'beschreibung', 'bilder'])
  // seit 18.11.2026 darf die Beschreibung mehrmals vorkommen (vorher blieb die Liste gleich)
  assert.deepEqual(mitBaustein(['beschreibung'], 'beschreibung'), ['beschreibung', 'beschreibung:2'])
  assert.deepEqual(mitBaustein(['bilder'], 'bilder'), ['bilder'])
  assert.ok(!fehlendeBausteine(['beschreibung'], true).includes('stoffe'))
  assert.ok(!fehlendeBausteine(['beschreibung'], false).includes('peptid'))
  // Material und Beschreibung sind da, lassen sich aber ein weiteres Mal dazunehmen (seit 18.11.2026)
  assert.deepEqual(fehlendeBausteine(['schema', 'stoffe', 'material', 'ablauf', 'platte', 'beschreibung', 'bilder', 'daten'], false), ['stufen', 'stufenkarte', 'material', 'stoppuhr', 'beschreibung', 'literatur'])
})

test('Bausteine: „produkte“ aus älteren Einträgen und Vorlagen steht für die Stofftabelle', () => {
  // alter Standard mit beiden: gleich dem neuen Standard
  const alt = bausteineVon({ bausteine: ['schema', 'stoffe', 'produkte', 'beschreibung', 'bilder', 'daten', 'literatur'] })
  assert.deepEqual(alt, ['schema', 'stoffe', 'beschreibung', 'bilder', 'daten', 'literatur'])
  assert.equal(istStandard(alt, false), true)
  // nur Produkte (Stofftabelle herausgenommen): jetzt die Stofftabelle an derselben Stelle
  assert.deepEqual(bereinigt(['schema', 'produkte', 'beschreibung'], false), ['schema', 'stoffe', 'beschreibung'])
  // Produkte vor Stoffen: einmal, an der ersten Stelle
  assert.deepEqual(bereinigt(['produkte', 'beschreibung', 'stoffe'], false), ['stoffe', 'beschreibung'])
  // Peptid: weder Stofftabelle noch Produkte
  assert.deepEqual(bereinigt(['peptid', 'produkte', 'beschreibung'], true), ['peptid', 'peptidplan', 'peptidprodukt', 'beschreibung'])
  // eigene Vorlage aus der Datei
  assert.deepEqual(leseVorlagen([{ name: 'Kupplung', bausteine: ['stoffe', 'produkte', 'daten'] }])[0].bausteine, ['stoffe', 'daten'])
  assert.ok(!moeglicheBausteine(false).includes('produkte' as never))
  assert.deepEqual(moeglicheBausteine(true), ['peptid', 'peptidplan', 'peptidprodukt', 'material', 'ablauf', 'stoppuhr', 'platte', 'beschreibung', 'bilder', 'daten', 'literatur'])
})

test('Einwaage und Checkliste: eigenes Modul, kommt mit der Peptidsynthese, sonst nie', () => {
  // ältere Liste ohne das Modul: direkt hinter der Peptidsynthese, wie vorher im selben Kasten
  assert.deepEqual(bereinigt(['peptid', 'stoppuhr', 'beschreibung'], true), ['peptid', 'peptidplan', 'peptidprodukt', 'stoppuhr', 'beschreibung'])
  assert.deepEqual(bausteineVon({ synthese: 'peptid' }).slice(0, 3), ['peptid', 'peptidplan', 'peptidprodukt'])
  // verschoben (Stoppuhr dazwischen): bleibt so
  assert.deepEqual(bereinigt(['peptid', 'stoppuhr', 'peptidplan', 'beschreibung'], true), ['peptid', 'stoppuhr', 'peptidplan', 'peptidprodukt', 'beschreibung'])
  // Produkt und Eigenschaften weiter unten: bleibt dort
  assert.deepEqual(bereinigt(['peptid', 'peptidplan', 'beschreibung', 'peptidprodukt'], true), ['peptid', 'peptidplan', 'beschreibung', 'peptidprodukt'])
  // ohne Peptidsynthese oder im organischen Eintrag: weg
  assert.deepEqual(bereinigt(['peptidplan', 'peptidprodukt', 'beschreibung'], true), ['beschreibung'])
  assert.deepEqual(bereinigt(['schema', 'peptidplan', 'stoffe'], false), ['schema', 'stoffe'])
  // lässt sich nicht allein dazunehmen; in der Auswahl für neue Einträge der Peptidsynthese steht es
  assert.ok(!fehlendeBausteine(['beschreibung'], true).includes('peptidplan'))
  assert.ok(!fehlendeBausteine(['beschreibung'], true).includes('peptidprodukt'))
  assert.ok(!moeglicheBausteine(false).includes('peptidplan'))
  assert.deepEqual(leseVorlagen([{ name: 'SPPS', synthese: 'peptid', bausteine: ['peptid', 'stoppuhr'] }])[0].bausteine, ['peptid', 'peptidplan', 'peptidprodukt', 'stoppuhr'])
})

test('Verdünnungsplan: 1:2 mit 200 µL, 1:10 mit 100 µL, Stammlösung', () => {
  const zwei = verduennungsplan(10, 2, 200)!
  assert.deepEqual([zwei.uebertrag, zwei.vorlegen, zwei.danach], [100, 100, 100])
  const zehn = verduennungsplan(1, 10, 100)!
  assert.deepEqual([zehn.uebertrag, zehn.vorlegen], [10, 90])
  const s = verduennungsplan(10, 2, 200, 1000)!
  assert.deepEqual(s.stamm, { loesung: 2, verduenner: 198 })
  assert.equal(verduennungsplan(10, 2, 200, 5)!.stammZuNiedrig, true)
  assert.equal(verduennungsplan(10, 1, 200), null)
})

test('Platte: Bereich, Reihe eintragen, Replikate', () => {
  assert.deepEqual(wellPos('B7'), { z: 1, s: 6 })
  assert.deepEqual(bereich('B3', 'A1', 96), ['A1', 'A2', 'A3', 'B1', 'B2', 'B3'])
  assert.deepEqual(bereich('H11', 'H13', 96), ['H11', 'H12'])
  assert.deepEqual(reiheEintragen(['A1', 'A2', 'A3'], 8, 2), { A1: 8, A2: 4, A3: 2 })
  assert.deepEqual(reiheEintragen(['A1', 'B1', 'C1'], 9, 3), { A1: 9, B1: 3, C1: 1 })
  assert.deepEqual(reiheEintragen(['A1', 'A2', 'B1', 'B2'], 4, 2), { A1: 4, A2: 2, B1: 4, B2: 2 })
  assert.deepEqual(replikate(['A1', 'A2'], 3, 96), [
    { von: 'A1', nach: 'B1', nr: 2 },
    { von: 'A2', nach: 'B2', nr: 2 },
    { von: 'A1', nach: 'C1', nr: 3 },
    { von: 'A2', nach: 'C2', nr: 3 }
  ])
  assert.deepEqual(replikate(['G1', 'H1'], 2, 96), [])
  assert.deepEqual(replikate(['A1'], 1, 96), [])
})

test('Leerer Eintrag: Wahl „Leer“ ganz vorn, der neue Eintrag hat keine Bausteine', async () => {
  const { VORLAGE_LEER } = await import('../src/shared/bausteine.ts')
  const { vorlageEintrag } = await import('../src/main/neuerEintrag.ts')
  assert.deepEqual(VORLAGE_LEER.bausteine, [])
  const text = vorlageEintrag({ nr: 'ST201', datum: '2026-10-22', projekt: 'Projekt A', titel: 'x', bausteine: [] })
  assert.match(text, /^bausteine: \[\]$/m)
})

test('Module mehrfach: weitere Stoppuhr, Beschreibung, Literatur als Kopie mit Nummer, Daten und Bilder nur einmal', () => {
  const liste: BausteinId[] = ['schema', 'stoffe', 'stoppuhr', 'beschreibung', 'bilder', 'daten', 'literatur']
  // schon da und mehrfach erlaubt: Kopie hinter der letzten desselben Moduls
  const zwei = mitBaustein(liste, 'stoppuhr')
  assert.deepEqual(zwei, ['schema', 'stoffe', 'stoppuhr', 'stoppuhr:2', 'beschreibung', 'bilder', 'daten', 'literatur'])
  assert.deepEqual(mitBaustein(zwei, 'stoppuhr').slice(2, 5), ['stoppuhr', 'stoppuhr:2', 'stoppuhr:3'])
  // die kleinste freie Nummer
  assert.ok(mitBaustein(['beschreibung', 'beschreibung:3'], 'beschreibung').includes('beschreibung:2'))
  // Daten und Bilder nicht doppelt
  assert.deepEqual(mitBaustein(liste, 'daten'), liste)
  assert.ok(fehlendeBausteine(liste, false).includes('stoppuhr'))
  assert.ok(fehlendeBausteine(liste, false).includes('beschreibung'))
  assert.ok(fehlendeBausteine(liste, false).includes('literatur'))
  assert.ok(!fehlendeBausteine(liste, false).includes('daten'))
  assert.ok(!fehlendeBausteine(liste, false).includes('bilder'))
  // Lesen: Kopien bleiben, Unsinn fällt weg (Nummer 1, 0, 100, unbekanntes Modul, Daten als Kopie)
  assert.deepEqual(bereinigt(['beschreibung', 'beschreibung:2', 'stoppuhr:1', 'stoppuhr:0', 'literatur:100', 'daten:2', 'foo:2', 'material:12'], false), ['beschreibung', 'beschreibung:2', 'material:12'])
  assert.equal(basisVon('literatur:4'), 'literatur')
  assert.equal(nummerVon('literatur:4'), 4)
  assert.equal(nummerVon('literatur'), 1)
  assert.equal(feldVon('stoppuhren', 3), 'stoppuhren_3')
  assert.equal(feldVon('stoppuhren', 1), 'stoppuhren')
})
