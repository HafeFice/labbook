import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { indigo, inchiSchluessel, rangfolge, schluesselDerDatei, StrukturIndex, zeichnungen, type Zeichnung } from '../src/main/strukturIndex.ts'

// Zeichnungen erzeugt Indigo aus erfundenen Beispielen (Alanin, Ethanol), keine Laborbuchdaten
async function cdxml(smiles: string): Promise<string> {
  const ind = await indigo()
  // mit Koordinaten (ohne Layout liest Indigo das Stereozentrum aus der eigenen CDXML falsch zurück)
  return (ind as unknown as { layout(s: string, f: string, o: unknown): string }).layout(smiles, 'cdxml', new ind.MapStringString())
}


// schema: Datei, auf die Ansatz A zeigt; vonClaude: von schema_zeichnen in claude_gezeichnet vermerkt
function eintrag(vault: string, nr: string, datum: string, dateien: Record<string, string>, schema?: string, vonClaude: string[] = []) {
  const ordner = join(vault, 'Laborbuch', nr)
  mkdirSync(join(ordner, 'Dateien'), { recursive: true })
  const claude = vonClaude.length ? `    claude_gezeichnet: [${vonClaude.map((d) => `"Dateien/${d}"`).join(', ')}]\n` : ''
  const ansatz = schema ? `ansaetze:\n  - id: A\n    chemdraw: "Dateien/${schema}"\n${claude}` : ''
  writeFileSync(join(ordner, `${nr}.md`), `---\nformat: 2\ntyp: ansatz\nnr: ${nr}\ndatum: ${datum}\ntitel: "Test"\n${ansatz}---\n\n# ${nr}\n`)
  for (const [name, inhalt] of Object.entries(dateien)) writeFileSync(join(ordner, 'Dateien', name), inhalt)
}

test('Strukturen: Schlüssel je Molekül einer Zeichnung, Text fällt weg; fester Schlüssel trennt Tautomere (08.11.2026)', async () => {
  const ala = (await inchiSchluessel('C[C@H](N)C(=O)O'))!
  assert.equal(ala, 'QNAYBMKLOCPYGJ-REOHCLBHSA-N')
  assert.equal(await inchiSchluessel('kein SMILES'), null)
  const k = await schluesselDerDatei(Buffer.from(await cdxml('C[C@H](N)C(=O)O')), 'cdxml')
  assert.deepEqual(k, [ala])
  // eine Datei, die Indigo nicht lesen kann: null (wird nicht gemerkt)
  assert.equal(await schluesselDerDatei(Buffer.from('kaputt'), 'cdx'), null)
  // 2-Pyridon und 2-Hydroxypyridin: gleicher Standard-Schlüssel, verschiedener fester
  assert.equal(await inchiSchluessel('O=C1C=CC=CN1'), await inchiSchluessel('OC1=CC=CC=N1'))
  assert.notEqual(await inchiSchluessel('O=C1C=CC=CN1', true), await inchiSchluessel('OC1=CC=CC=N1', true))
})

test('Strukturen: Rangfolge Nutzer, dann ersetzte Fassungen und TEST-Einträge, dann Claude; je Stufe neueres Datum, dann höhere Nummer', () => {
  const z = (nr: string, datum: string, stufe: 0 | 1 | 2 = 0): Zeichnung => ({ datei: nr, rel: `${nr}/Dateien/a.cdx`, nr, datum, stufe })
  const liste = [z('ST201', '2026-01-01'), z('ST203', '2026-03-01', 2), z('ST202', '2026-02-01'), z('ST204', '2026-02-01'), z('ST205', ''), z('ST206', '2026-04-01', 1)]
  assert.deepEqual(liste.sort(rangfolge).map((x) => x.nr), ['ST204', 'ST202', 'ST201', 'ST205', 'ST206', 'ST203'])
})

test('Strukturen: Suche nimmt die Zeichnung des Nutzers vor TEST-Eintrag, ersetzter Fassung und Claude, bis zu drei je Molekül, merkt sich die Dateien', async () => {
  const wurzel = mkdtempSync(join(tmpdir(), 'lb-struktur-'))
  try {
    const vault = join(wurzel, 'vault')
    const ala = await cdxml('C[C@H](N)C(=O)O')
    eintrag(vault, 'ST201', '2026-01-10', { 'ST201-A_Schema.cdxml': ala, 'notiz.txt': 'x' }, 'ST201-A_Schema.cdxml')
    // Claudes Schema, dazu eine ersetzte Fassung, auf die kein Ansatz mehr zeigt
    eintrag(vault, 'ST202', '2026-02-10', { 'ST202-A_Schema_2.cdxml': ala, 'ST202-A_Schema.cdxml': ala }, 'ST202-A_Schema_2.cdxml', ['ST202-A_Schema_2.cdxml'])
    eintrag(vault, 'ST203', '2026-03-10', { 'Ethanol.cdxml': await cdxml('CCO') })
    // TEST-Eintrag, neuer als alle: zählt trotzdem nach den Einträgen des Nutzers
    eintrag(vault, 'TEST201', '2026-04-10', { 'TEST201-A_Schema.cdxml': ala }, 'TEST201-A_Schema.cdxml')
    mkdirSync(join(vault, 'Laborbuch', '_Papierkorb', 'Dateien'), { recursive: true })
    writeFileSync(join(vault, 'Laborbuch', '_Papierkorb', 'Dateien', 'alt.cdxml'), ala)

    const z = await zeichnungen(vault)
    assert.deepEqual(z.map((x) => [x.rel, x.stufe]), [
      ['ST203/Dateien/Ethanol.cdxml', 0],
      ['ST201/Dateien/ST201-A_Schema.cdxml', 0],
      ['TEST201/Dateien/TEST201-A_Schema.cdxml', 1],
      ['ST202/Dateien/ST202-A_Schema.cdxml', 1],
      ['ST202/Dateien/ST202-A_Schema_2.cdxml', 2]
    ])

    const ort = join(wurzel, 'speicher', 'index.json')
    const index = new StrukturIndex(vault, ort)
    const lAla = 'QNAYBMKLOCPYGJ-REOHCLBHSA-N'
    const dAla = (await inchiSchluessel('C[C@@H](N)C(=O)O'))!
    const r = await index.suche([lAla, dAla, 'LFQSCWFLJHTTHZ-UHFFFAOYSA-N', 'XXXXXXXXXXXXXX-XXXXXXXXXX-X'])
    assert.deepEqual(r.treffer.get(lAla)?.map((x) => x.rel), ['ST201/Dateien/ST201-A_Schema.cdxml', 'TEST201/Dateien/TEST201-A_Schema.cdxml', 'ST202/Dateien/ST202-A_Schema.cdxml'])
    assert.equal(r.treffer.get('LFQSCWFLJHTTHZ-UHFFFAOYSA-N')?.[0].nr, 'ST203')
    assert.equal(r.treffer.has(dAla), false)
    assert.equal(r.geruest.get(dAla)?.nr, 'ST201')
    assert.equal(r.fertig, true)
    assert.equal(r.gesamt, 5)
    assert.ok(existsSync(ort))
    const gemerkt = JSON.parse(readFileSync(ort, 'utf8'))
    assert.deepEqual(gemerkt.dateien['ST201/Dateien/ST201-A_Schema.cdxml'].schluessel, [lAla])
    assert.equal(gemerkt.version, 2)
    assert.ok(gemerkt.indigo)

    // ein zweiter Index liest aus dem Speicher; eine geänderte Datei wird neu gelesen
    const f = join(vault, 'Laborbuch', 'ST203', 'Dateien', 'Ethanol.cdxml')
    writeFileSync(f, ala)
    utimesSync(f, new Date(), new Date(Date.now() + 5000))
    const r2 = await new StrukturIndex(vault, ort).suche([lAla])
    assert.equal(r2.treffer.get(lAla)?.[0].nr, 'ST203')

    // eine unlesbare Datei wird nicht gemerkt
    writeFileSync(join(vault, 'Laborbuch', 'ST201', 'Dateien', 'kaputt.cdx'), 'kaputt')
    await new StrukturIndex(vault, ort).aufwaermen()
    assert.equal(JSON.parse(readFileSync(ort, 'utf8')).dateien['ST201/Dateien/kaputt.cdx'], undefined)

    // Frist 0: hört sofort auf und sagt es
    const r3 = await new StrukturIndex(vault, join(wurzel, 'leer.json')).suche([lAla], 0)
    assert.equal(r3.fertig, false)
  } finally {
    rmSync(wurzel, { recursive: true, force: true })
  }
})
