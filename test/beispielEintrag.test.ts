import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beispielEintrag } from '../src/shared/beispielEintrag.ts'
import { Schreibzugriff } from '../src/main/schreibzugriff.ts'
import { ladeListe, ladeProjekte } from '../src/main/laborbuch.ts'
import { kuerzelAus, naechsteNummer } from '../src/main/neuerEintrag.ts'

test('Beispieleintrag: die Nummer berührt Kürzel und Zählung der eigenen Einträge nicht', () => {
  for (const sprache of ['de', 'en'] as const) {
    const b = beispielEintrag(sprache, true)
    assert.equal(kuerzelAus([b.nr], 'AX'), 'AX')
    assert.equal(naechsteNummer([b.nr], 0, 'AX'), 'AX001')
    assert.equal(naechsteNummer([b.nr, 'AX250'], 0, 'AX'), 'AX251')
    const f = b.felder('2026-01-02')
    const ansatz = (f.ansaetze as { stoffe: { bezug?: boolean }[]; produkte: { id: string }[]; schema?: string }[])[0]
    assert.equal(ansatz.stoffe.filter((s) => s.bezug).length, 1)
    assert.equal(ansatz.produkte[0].id, b.nr)
    assert.equal(ansatz.schema, `Dateien/${b.nr}-A_Schema.svg`)
    assert.equal('schema' in (beispielEintrag(sprache, false).felder('2026-01-02').ansaetze as Record<string, unknown>[])[0], false)
  }
  assert.match(beispielEintrag('de', true).beschreibung, /erfundenen Mengen/)
  assert.match(beispielEintrag('en', true).beschreibung, /invented amounts/)
})

test('Beispieleintrag anlegen: eigenes Projekt, Beschreibung, Schema; zweimal ergibt denselben Eintrag', async () => {
  const vault = mkdtempSync(join(tmpdir(), 'lb-bsp-'))
  try {
    mkdirSync(join(vault, 'Laborbuch'))
    const s = new Schreibzugriff(vault)
    const schema = { svg: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), cdx: new Uint8Array([1, 2, 3]) }
    const r = await s.beispiel('de', schema)
    assert.deepEqual(r, { ordner: 'BEISPIEL' })
    const text = readFileSync(join(vault, 'Laborbuch', 'BEISPIEL', 'BEISPIEL.md'), 'utf8')
    assert.match(text, /^nr: BEISPIEL$/m)
    assert.match(text, /Dieser Eintrag ist ein Beispiel mit erfundenen Mengen/)
    assert.doesNotMatch(text, /BEISPIELTEXT|Nach Vorlage/)
    assert.match(text, /## Analytik/)
    assert.ok(existsSync(join(vault, 'Laborbuch', 'BEISPIEL', 'Dateien', 'BEISPIEL-A_Schema.svg')))
    assert.ok(existsSync(join(vault, 'Laborbuch', 'BEISPIEL', 'Dateien', 'BEISPIEL-A_Schema.cdx')))
    assert.ok(ladeProjekte(vault).some((p) => p.name === 'Beispiel'))
    assert.deepEqual(
      ladeListe(vault).map((e) => e.nr),
      ['BEISPIEL']
    )
    // ohne eingestelltes Kürzel kein Vorschlag (Pflicht seit 19.11.2026); der Beispieleintrag zählt nicht als Kürzel
    assert.equal(s.naechsteNummer(), '')
    // mit Kürzel bekommt der erste eigene Eintrag trotzdem die erste Nummer
    assert.equal(new Schreibzugriff(vault, () => 'AX').naechsteNummer(), 'AX001')
    // noch einmal: kein zweiter Eintrag, kein Fehler
    assert.deepEqual(await s.beispiel('de', schema), { ordner: 'BEISPIEL' })
    assert.equal(ladeListe(vault).length, 1)
    // ohne die mitgelieferten Dateien: Eintrag ohne Schema
    const en = await s.beispiel('en', null)
    assert.deepEqual(en, { ordner: 'EXAMPLE' })
    assert.doesNotMatch(readFileSync(join(vault, 'Laborbuch', 'EXAMPLE', 'EXAMPLE.md'), 'utf8'), /schema:/)
  } finally {
    rmSync(vault, { recursive: true, force: true })
  }
})

test('Kürzel ist Pflicht: ohne Kürzel kein Vorschlag, der erste Eintrag legt es fest', async () => {
  const vault = mkdtempSync(join(tmpdir(), 'lb-kuerzel-'))
  try {
    mkdirSync(join(vault, 'Laborbuch'))
    let gemerkt = ''
    const s = new Schreibzugriff(vault, () => gemerkt || undefined, (k) => (gemerkt = k))
    assert.equal(s.naechsteNummer(), '')
    const r = await s.neu({ nr: 'QW001', datum: '2026-11-19', projekt: 'Projekt A', titel: '' })
    assert.ok('ordner' in r, JSON.stringify(r))
    assert.equal(gemerkt, 'QW')
    assert.equal(s.naechsteNummer(), 'QW002')
    // ein vorhandenes Kürzel wird nicht überschrieben
    await s.neu({ nr: 'ZZ001', datum: '2026-11-19', projekt: 'Projekt A', titel: '' })
    assert.equal(gemerkt, 'QW')
  } finally {
    rmSync(vault, { recursive: true, force: true })
  }
})
