import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aeussere, angleiche, fragmentAusVorbild, fragmente, kekuleBindungen, kekulisiere, mwText, neueIds, textLaeufe, verschiebe } from '../src/main/schemaZeichnen.ts'
import { indigo, inchiSchluessel } from '../src/main/strukturIndex.ts'

// kleines CDXML wie von ChemDraw: Atome (Element fehlt bei C), Bindungen (Order fehlt bei Einfachbindungen)
function ring(atome: { el?: number; h?: number; ladung?: number }[], bindungen: [number, number, number?][]): string {
  const n = atome.map((a, i) => `<n id="${i + 1}" p="${i} 0"${a.el ? ` Element="${a.el}"` : ''}${a.h !== undefined ? ` NumHydrogens="${a.h}"` : ''}${a.ladung ? ` Charge="${a.ladung}"` : ''}/>`).join('')
  const b = bindungen.map(([x, y, o], i) => `<b id="${100 + i}" B="${x}" E="${y}"${o ? ` Order="${o}"` : ''}/>`).join('')
  return `<fragment id="50" BoundingBox="0 0 5 5">${n}${b}<graphic id="90" GraphicType="Oval" Center3D="0 0 0"/></fragment>`
}
const sechsring = (o = 1.5): [number, number, number][] => [[1, 2, o], [2, 3, o], [3, 4, o], [4, 5, o], [5, 6, o], [6, 1, o]]
const doppelte = (m: Map<string, 1 | 2> | null) => (m ? [...m.values()].filter((x) => x === 2).length : -1)

test('Kekulé: Benzol und Pyridin drei Doppelbindungen, jedes Atom höchstens eine', () => {
  const benzol = ring(Array(6).fill({}), sechsring())
  const m = kekuleBindungen(benzol)!
  assert.equal(doppelte(m), 3)
  // keine zwei Doppelbindungen am selben Atom
  const k = kekulisiere(benzol)!
  assert.doesNotMatch(k, /Order="1\.5"/)
  assert.doesNotMatch(k, /GraphicType="Oval"/) // Kreis weg
  const pyridin = ring([{ el: 7, h: 0 }, {}, {}, {}, {}, {}], sechsring())
  assert.equal(doppelte(kekuleBindungen(pyridin)), 3)
})

test('Kekulé: Pyrrol-N mit H und Thiophen-S bekommen keine Doppelbindung, Pyridon mit C=O außen auch nicht', () => {
  const funf: [number, number, number][] = [[1, 2, 1.5], [2, 3, 1.5], [3, 4, 1.5], [4, 5, 1.5], [5, 1, 1.5]]
  const pyrrol = kekuleBindungen(ring([{ el: 7, h: 1 }, {}, {}, {}, {}], funf))!
  assert.equal(doppelte(pyrrol), 2)
  assert.equal(pyrrol.get('100'), 1) // N–C einfach
  assert.equal(pyrrol.get('104'), 1)
  assert.equal(doppelte(kekuleBindungen(ring([{ el: 16 }, {}, {}, {}, {}], funf))), 2)
  // 2-Pyridon: N-H, C mit =O außen
  const pyridon = kekuleBindungen(ring([{ el: 7, h: 1 }, {}, {}, {}, {}, {}, { el: 8 }], [...sechsring(), [2, 7, 2]]))!
  assert.equal(doppelte(pyridon), 2)
})

test('Kekulé: ohne mögliche Verteilung null (lieber Meldung als falsches Bild)', () => {
  // fünf Kohlenstoffe im Ring, alle aromatisch: ungerade, geht nicht auf
  const funf: [number, number, number][] = [[1, 2, 1.5], [2, 3, 1.5], [3, 4, 1.5], [4, 5, 1.5], [5, 1, 1.5]]
  assert.equal(kekuleBindungen(ring(Array(5).fill({}), funf)), null)
  assert.equal(kekulisiere(ring(Array(5).fill({}), funf)), null)
  // ohne Aromaten bleibt alles
  const kette = ring([{}, {}], [[1, 2]])
  assert.equal(kekulisiere(kette)!.includes('<b id="100" B="1" E="2"/>'), true)
})

test('Bedingungen: Ziffern hinter Buchstaben und Klammern tiefgestellt, Zahlen am Wortanfang nicht', () => {
  const tief = (z: string) => textLaeufe(z).filter((l) => l.tief).map((l) => l.text)
  assert.deepEqual(tief('K2CO3, Pd(PPh3)4'), ['2', '3', '3', '4'])
  assert.deepEqual(tief('Dioxan/H2O, 90 °C, 16 h'), ['2'])
  assert.deepEqual(tief('2% TFA (1.2 Äq.)'), [])
  assert.equal(textLaeufe('Boc2O').map((l) => l.text).join(''), 'Boc2O') // nichts geht verloren
})

test('Kennungen neu, Verweise gehen mit; Verschieben trifft Punkte und Kästen', () => {
  const x = '<fragment id="7" BoundingBox="0 0 10 10"><n id="1" p="1 2"/><n id="2" p="3 4"/><b id="3" B="1" E="2"/></fragment>'
  const r = neueIds(x, 500)
  assert.deepEqual(r.fragmente, [500])
  assert.match(r.xml, /<n id="501" p="1 2"\/><n id="502" p="3 4"\/><b id="503" B="501" E="502"\/>/)
  assert.equal(r.naechste, 504)
  assert.match(verschiebe(x, 10, -1), /BoundingBox="10 -1 20 9".*p="11 1".*p="13 3"/)
  assert.equal(mwText(211.256), 'Molecular Weight: 211,26')
})

test('Bedingungen: Zeilen als Liste oder Text, auch ein als Zeichen geschicktes \n trennt', async () => {
  const { zeilenAus } = await import('../src/main/schemaZeichnen.ts')
  assert.deepEqual(zeilenAus(['H2SO4', 'MeOH']), ['H2SO4', 'MeOH'])
  assert.deepEqual(zeilenAus('H2SO4\nMeOH'), ['H2SO4', 'MeOH'])
  assert.deepEqual(zeilenAus('H2SO4' + String.fromCharCode(92) + 'nMeOH'), ['H2SO4', 'MeOH'])
  assert.deepEqual(zeilenAus(undefined), [])
})

// Ausrichtung aus früheren Zeichnungen (Rückmeldung vom 08.11.2026: „Erst das genau gleiche Molekül.“)

test('Fragmente: Abkürzung mit innerem Fragment zählt als eines, Kasten auch ohne BoundingBox aus den Atomen', () => {
  const innen = '<fragment id="1"><n id="2" p="10 10" NodeType="Nickname"><fragment id="3"><n id="4" p="0 0"/><n id="5" p="1 1"/><b id="6" B="4" E="5"/></fragment><t id="7" p="10 10"><s font="3" size="10">NHBoc</s></t></n><n id="8" p="24.4 10"/><b id="9" B="2" E="8"/></fragment>'
  const zweites = '<fragment id="20"><n id="21" p="50 50"/></fragment>'
  const teile = aeussere(`<page>${innen}${zweites}</page>`, 'fragment')
  assert.deepEqual(teile, [innen, zweites])
  const k = fragmente(`<page>${innen}</page>`).kasten
  assert.deepEqual([k.x0, k.y0, k.x1, k.y1], [0, 0, 24.4, 10])
})

test('Angleichen: auf die Bindungslänge der Vorlage skaliert, Beschriftung in Schrift und Größe der Vorlage, ohne Farben', () => {
  const quelle = '<CDXML BondLength="14.40" LabelSize="10"><fonttable><font id="7" charset="x" name="Arial"/></fonttable>'
  const ziel = '<CDXML BondLength="17" LabelSize="12"><fonttable><font id="3" charset="x" name="Arial"/></fonttable>'
  const f = '<fragment id="1" BoundingBox="0 0 14.4 0"><n id="2" p="0 0"/><n id="3" p="14.4 0" Element="7" color="4"><t id="4" p="14.4 0"><s font="7" size="10" color="4">N</s></t></n><b id="5" B="2" E="3"/></fragment>'
  const neu = angleiche(f, quelle, ziel)
  assert.match(neu, /<n id="3" p="17 0"/)
  assert.match(neu, /BoundingBox="0 0 17 0"/)
  assert.match(neu, /<s font="3" size="12">N<\/s>/)
  assert.doesNotMatch(neu, /color=/)
})

test('Vorbild: das Fragment mit demselben InChIKey kommt angeglichen als eigenes Dokument, sonst ein Grund', async () => {
  const ind = await indigo()
  const lay = (s: string) => (ind as unknown as { layout(s: string, f: string, o: unknown): string }).layout(s, 'cdxml', new ind.MapStringString())
  // eine Zeichnung mit zwei Molekülen (erfundenes Beispiel: L-Alanin und Ethanol)
  const a = lay('C[C@H](N)C(=O)O')
  const b = lay('CCO')
  const seiteB = b.slice(b.indexOf('<page'))
  const fragB = aeussere(seiteB, 'fragment')[0]
  const zwei = a.replace('</page>', `${fragB}</page>`)
  const zielKopf = '<?xml version="1.0"?><CDXML BondLength="17" LabelSize="12"><fonttable><font id="3" charset="x" name="Arial"/></fonttable>'
  const ala = (await inchiSchluessel('C[C@H](N)C(=O)O'))!
  const r = await fragmentAusVorbild(zwei, ala, zielKopf, inchiSchluessel)
  assert.ok('xml' in r)
  if ('xml' in r) {
    assert.equal(await inchiSchluessel(r.xml), ala)
    assert.ok(r.xml.startsWith(zielKopf))
    assert.equal(aeussere(r.xml, 'fragment').length, 1)
  }
  const d = await fragmentAusVorbild(zwei, (await inchiSchluessel('C[C@@H](N)C(=O)O'))!, zielKopf, inchiSchluessel)
  assert.ok('grund' in d)
})

// ---------------------------------------------------------------------------------------------------------------
// mehrere Schritte, Anhängen, Ausrichten wie die Vorstufe (11.11.2026)
const KOPF = '<?xml version="1.0"?><CDXML BondLength="17" LabelSize="12" CaptionSize="12"><colortable><color r="1" g="1" b="1"/><color r="0" g="0" b="0"/></colortable><fonttable><font id="3" charset="x" name="Arial"/></fonttable>'
const stoff = (breite = 40) => ({ xml: `<fragment id="50" BoundingBox="0 0 ${breite} 30"><n id="1" p="0 0"/><n id="2" p="${breite} 30" Element="8"/><b id="3" B="1" E="2"/></fragment>`, mw: 100, exakt: 100, formel: 'CO' })
const pfeile = (xml: string) => [...xml.matchAll(/<arrow\b[^>]*Head3D="([-\d.]+) ([-\d.]+) 0" Tail3D="([-\d.]+) ([-\d.]+) 0"/g)].map((m) => (m[1] === m[3] ? 'senkrecht' : 'waagerecht'))

test('Schrittkreise: A, B, … nur bei mehreren Schritten, eigene Beschriftungen, Farbe in die Tabelle', async () => {
  const { kreisTexte, mitFarbe } = await import('../src/main/schemaZeichnen.ts')
  assert.deepEqual(kreisTexte(undefined, 1), [null])
  assert.deepEqual(kreisTexte(undefined, 3), ['A', 'B', 'C'])
  assert.deepEqual(kreisTexte(false, 2), [null, null])
  assert.deepEqual(kreisTexte(['B', ''], 2), ['B', null])
  assert.deepEqual(kreisTexte(true, 2, 'D'), ['D', 'E'])
  const f = mitFarbe(KOPF)
  assert.equal(f.index, 4)
  assert.match(f.kopf, /<color r="0.749" g="0.3059" b="0.0824"\/><\/colortable>/)
  assert.equal(mitFarbe(f.kopf).index, 4) // schon da: nicht doppelt
})

test('Mehrere Schritte: nebeneinander, wenn schmal; untereinander mit senkrechten Pfeilen, Kreise über ihrem Text', async () => {
  const { setzeZusammen } = await import('../src/main/schemaZeichnen.ts')
  const s = { smiles: 'CO' }
  const e = { edukte: [s], produkte: [s], ueber: ['A'], weitere: [{ ueber: ['B'], produkte: [s] }, { unter: ['C'], produkte: [s] }] }
  const g = { edukte: [stoff()], reagenzien: [], produkte: [stoff()], weitere: [{ reagenzien: [], produkte: [stoff()] }, { reagenzien: [], produkte: [stoff()] }] }
  const neben = setzeZusammen({ ...e, molmasse: false }, KOPF, g)
  assert.deepEqual(pfeile(neben), ['waagerecht', 'waagerecht', 'waagerecht'])
  const unter = setzeZusammen({ ...e, molmasse: false, anordnung: 'untereinander' }, KOPF, g)
  assert.deepEqual(pfeile(unter), ['waagerecht', 'senkrecht', 'senkrecht'])
  // drei Schritte, drei <step>, jeder weitere geht vom Produkt des vorigen aus
  const steps = [...unter.matchAll(/<step\b[^>]*ReactionStepReactants="([^"]*)" ReactionStepProducts="([^"]*)"/g)]
  assert.equal(steps.length, 3)
  assert.equal(steps[1][1], steps[0][2])
  assert.equal(steps[2][1], steps[1][2])
  // Kreise A, B, C: gefüllt, orange, Buchstabe mit höherem Z als sein Kreis
  const kreise = [...unter.matchAll(/<graphic\b[^>]*Z="(\d+)"[^>]*OvalType="Circle Filled"/g)].map((m) => Number(m[1]))
  const buchstaben = [...unter.matchAll(/<t\b[^>]*Z="(\d+)"[^>]*><s[^>]*face="1">([A-C])<\/s>/g)].map((m) => [Number(m[1]), m[2]] as const)
  assert.equal(kreise.length, 3)
  assert.deepEqual(buchstaben.map((b) => b[1]), ['A', 'B', 'C'])
  buchstaben.forEach((b, i) => assert.ok(b[0] > kreise[i]))
  // alles im Positiven
  assert.ok(![...unter.matchAll(/\sp="([-\d.]+) ([-\d.]+)"/g)].some((m) => Number(m[1]) < 0 || Number(m[2]) < 0))
  // automatisch: sehr breite Stoffe kommen ab dem zweiten Schritt untereinander
  const breit = { edukte: [stoff(400)], reagenzien: [], produkte: [stoff(400)], weitere: [{ reagenzien: [], produkte: [stoff(400)] }] }
  assert.deepEqual(pfeile(setzeZusammen({ edukte: [s], produkte: [s], weitere: [{ produkte: [s] }] }, KOPF, breit)), ['waagerecht', 'senkrecht'])
  // ein Schritt: keine Kreise
  assert.doesNotMatch(setzeZusammen({ edukte: [s], produkte: [s] }, KOPF, { edukte: [stoff()], reagenzien: [], produkte: [stoff()] }), /Circle Filled/)
})

test('Anhängen: die vorhandene Zeichnung bleibt Zeichen für Zeichen, neue Schritte darunter mit dem nächsten Buchstaben', async () => {
  const { haengeAn } = await import('../src/main/schemaZeichnen.ts')
  const anker = '<fragment id="20" BoundingBox="100 100 160 130"><n id="21" p="100 100"/><n id="22" p="160 130" Element="8"/><b id="23" B="21" E="22"/></fragment>'
  const seite =
    '<page id="1" BoundingBox="0 0 400 300" HeightPages="1" WidthPages="1">' +
    '<fragment id="10" BoundingBox="0 100 40 130"><n id="11" p="0 100"/><n id="12" p="40 130"/><b id="13" B="11" E="12"/></fragment>' +
    anker +
    '<t id="30" p="130 145" BoundingBox="90 137 170 148"><s font="3" size="10">Molecular Weight: 100,00</s></t>' +
    '<arrow id="40" Head3D="90 115 0" Tail3D="50 115 0"/>' +
    '<graphic id="41" BoundingBox="83 80 70 80" color="10" GraphicType="Oval" OvalType="Circle Filled" Center3D="70 80 0" MajorAxisEnd3D="83 80 0" MinorAxisEnd3D="70 93 0"/>' +
    '<t id="42" p="64 86" BoundingBox="64 72 76 86" color="1"><s font="3" size="17.8" color="1" face="1">A</s></t>' +
    '<scheme id="50"><step id="51" ReactionStepReactants="10" ReactionStepProducts="20" ReactionStepArrows="40"/></scheme></page></CDXML>'
  const doc = KOPF + seite
  const s = { smiles: 'CO' }
  const neu = haengeAn(doc, anker, [{ ueber: ['TFA'], produkte: [s] }], [{ reagenzien: [], produkte: [stoff()] }])
  // alles Alte steht unverändert da
  for (const teil of [anker, '<fragment id="10"', '<t id="30" p="130 145" BoundingBox="90 137 170 148">', '<arrow id="40" Head3D="90 115 0" Tail3D="50 115 0"/>', '<step id="51" ReactionStepReactants="10" ReactionStepProducts="20" ReactionStepArrows="40"/>']) assert.ok(neu.includes(teil), teil)
  // neuer Schritt vom Anker aus, senkrechter Pfeil unter seiner Unterschrift, Kreis B in der Farbe des vorhandenen
  assert.match(neu, /<step\b[^>]*ReactionStepReactants="20"[^>]*\/>/)
  assert.deepEqual(pfeile(neu), ['waagerecht', 'senkrecht'])
  const senk = [...neu.matchAll(/<arrow\b[^>]*Head3D="([-\d.]+) ([-\d.]+) 0" Tail3D="([-\d.]+) ([-\d.]+) 0"/g)][1]
  assert.equal(Number(senk[1]), 130)
  assert.ok(Number(senk[4]) > 148)
  assert.match(neu, /color="10" GraphicType="Oval" OvalType="Circle Filled"[^>]*\/><t\b[^>]*><s[^>]*face="1">B<\/s>/)
  // neue Kennungen über den alten
  assert.ok(Number(/<arrow id="(\d+)"[^>]*Head3D="130/.exec(neu)![1]) > 51)
  // steht schon etwas darunter: Fehler statt Überlappung
  const besetzt = doc.replace('</page>', '<t id="60" p="130 200" BoundingBox="100 190 160 210"><s font="3" size="10">x</s></t></page>')
  assert.throws(() => haengeAn(besetzt, anker, [{ produkte: [s] }], [{ reagenzien: [], produkte: [stoff()] }]), /schon etwas/)
})

test('Ausrichten wie die Vorstufe: gemeinsame Atome an den Platz des Ausgangsstoffs, gedreht oder gespiegelt', async () => {
  const { richteAus, atomGraph } = await import('../src/main/schemaZeichnen.ts')
  const ind = await indigo()
  const lay = (s: string) => (ind as unknown as { layout(s: string, f: string, o: unknown): string }).layout(s, 'cdxml', new ind.MapStringString())
  // Ausgangsstoff (erfundenes Beispiel: 4-Brombenzoesäuremethylester) gedreht und gespiegelt, Produkt die Säure
  const roh = lay('COC(=O)c1ccc(Br)cc1')
  const anker = aeussere(roh.slice(roh.indexOf('<page')), 'fragment')[0].replace(/\sp="([-\d.]+) ([-\d.]+)"/g, (_m, x: string, y: string) => ` p="${-Number(y)} ${-Number(x)}"`)
  const produkt = lay('OC(=O)c1ccc(Br)cc1')
  const r = richteAus(produkt, anker)
  assert.ok(r)
  assert.equal(r!.gemeinsam, 10) // Ring, Br, Carbonyl-C, beide O
  // jedes Atom des Produkts an der Stelle eines gleichen Atoms des Ankers
  const A = [...atomGraph(anker).values()]
  const P = [...atomGraph(r!.xml).values()]
  const getroffen = P.filter((p) => A.some((a) => a.el === p.el && Math.hypot(a.x - p.x, a.y - p.y) < 0.01))
  assert.equal(getroffen.length, P.length)
  // die Beschriftungen der verschobenen Atome sind weg (ChemDraw setzt sie neu)
  assert.doesNotMatch(r!.xml, /<n\b[^>]*>\s*<t\b/)
  // zu wenig gemeinsam: nichts
  assert.equal(richteAus(lay('CCCCCCCCCC'), anker), null)
})
