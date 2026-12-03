import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { leseFolientabelle, stelleUm } from '../src/shared/umstellen.ts'
import { umgestellt } from '../src/main/umstellen.ts'
import { Schreibzugriff } from '../src/main/schreibzugriff.ts'

// Erfundener alter Eintrag wie von einer Folie übertragen: zwei parallele Ansätze, Tabelle unter ## Ansatz
const KOPF = `typ: ansatz
nr: ST210
datum: 2026-09-01
projekt: Projekt A
titel: Acetylierung zweier Amine
bedingungen: "Ac₂O, DIPEA, RT"
quelle_original: "Folien 3 und 4"
edukte:
  - name: Benzylamin
    quelle: ST200-A
    mw: "107.16"
    menge_mg: 15
  - name: Anilin
    quelle: ST200-B
    mw: "93.13"
    menge_mg: 20
produkte:
  - id: ST210-A
    name: N-Benzylacetamid
    mw: "149.19"
    ausbeute_mg: "13.50"
    ausbeute_prozent: 65
    bild: Dateien/ST210_Produkt_A.png
  - id: ST210-B
    name: Acetanilid
    mw: "135.17"
`
const TEXT = `# ST210 · Acetylierung

## Ansatz

| | | |
|---|---|---|
| **A) Amin** | 1.0 eq. [107.16] | = **15 mg**, 140 µmol |
| &emsp;&emsp;in DMF (0.2 M) | | = 700 µL |
| **Ac₂O** | 1.1 eq. [102.09, 1.08] | = 154 µmol, **14,6 µL** |
| **DIPEA** | 2.2 eq. [129.25, 0.742] | = 308 µmol, **53,6 µL** |
| | | |
| **B) Amin** | 1.0 eq. [93.13] | = **20 mg**, 215 µmol |
| &emsp;&emsp;in DMSO | | |
| **Ac₂O** | 1.1 eq. [102.09, 1.08] | = 236 µmol, **22,3 µL** |
| Bemerkung ohne Zahlen | | |
| | siehe Folie 4 | |

## Durchführung

- Amin vorgelegt
`
const ROH = `---\n${KOPF}---\n${TEXT}`

test('Folientabelle: nur Fettes als eingesetzte Menge, Gerechnetes nicht', () => {
  const nicht: string[] = []
  const z = leseFolientabelle(TEXT, nicht)
  assert.deepEqual(z[0], { gruppe: 'A', kopf: true, zeile: { name: 'Amin', rolle: 'edukt', aequiv: '1.0', mw: '107.16', menge_mg: '15' }, roh: z[0].roh })
  assert.deepEqual(z[1].zeile, { name: 'DMF', rolle: 'loesungsmittel', konz_M: '0.2' })
  assert.deepEqual(z[2].zeile, { name: 'Ac₂O', rolle: 'reagenz', aequiv: '1.1', mw: '102.09', dichte: '1.08', volumen_uL: '14,6' })
  assert.equal(z[3].zeile.rolle, 'base')
  assert.deepEqual(z[5].zeile, { name: 'DMSO', rolle: 'loesungsmittel' })
  assert.deepEqual(nicht, ['| Bemerkung ohne Zahlen | | |', '| | siehe Folie 4 | |'])
})

test('Umstellung: Edukte nach Molmasse in ihre Ansätze, Bezug aus 1,0 eq., Produkte nach ID, Werte wörtlich', () => {
  const u = stelleUm({ nr: 'ST210', edukte: [{ name: 'Benzylamin', quelle: 'ST200-A', mw: '107.16', menge_mg: 15 }, { name: 'Anilin', quelle: 'ST200-B', mw: '93.13', menge_mg: 20 }], produkte: [{ id: 'ST210-A', ausbeute_mg: '13.50' }, { id: 'ST210-B' }] }, TEXT)
  assert.deepEqual(
    u.ansaetze.map((a) => a.id),
    ['A', 'B']
  )
  const a = u.ansaetze[0] as { stoffe: Record<string, unknown>[]; produkte: Record<string, unknown>[] }
  assert.deepEqual(a.stoffe[0], { name: 'Benzylamin', rolle: 'edukt', quelle: 'ST200-A', mw: '107.16', menge_mg: 15, bezug: true })
  assert.deepEqual(
    a.stoffe.map((s) => s.name),
    ['Benzylamin', 'DMF', 'Ac₂O', 'DIPEA']
  )
  assert.deepEqual(a.produkte, [{ id: 'ST210-A', ausbeute_mg: '13.50' }])
  const b = u.ansaetze[1] as { stoffe: Record<string, unknown>[] }
  assert.deepEqual(
    b.stoffe.map((s) => s.name),
    ['Anilin', 'DMSO', 'Ac₂O']
  )
  assert.ok(u.hinweise.some((h) => /Benzylamin: Bezugssubstanz/.test(h)))
  assert.ok(u.hinweise.some((h) => /DIPEA \(Ansatz A\).*Base/.test(h)))
})

test('Ohne Tabelle: ein Ansatz, einziges Edukt ist Bezug', () => {
  const u = stelleUm({ nr: 'ST211', edukte: [{ name: 'X', menge_mg: '5' }], produkte: [{ id: 'ST211', name: 'Y' }] }, '# ST211\n')
  assert.deepEqual(u.ansaetze, [{ id: 'A', stoffe: [{ name: 'X', rolle: 'edukt', menge_mg: '5', bezug: true }], produkte: [{ id: 'ST211', name: 'Y' }] }])
})

test('In der Datei: format vorn, Kopffelder und Text unverändert, Formatprüfung ohne Fehler', () => {
  const u = umgestellt(ROH)
  assert.ok(u.text.startsWith('---\nformat: 2\ntyp: ansatz\nnr: ST210\ndatum: 2026-09-01\nprojekt: Projekt A\ntitel: Acetylierung zweier Amine\nbedingungen: "Ac₂O, DIPEA, RT"\nquelle_original: "Folien 3 und 4"\nansaetze:\n'))
  assert.ok(!/^edukte:|^produkte:/m.test(u.kopfNeu))
  assert.ok(u.text.endsWith(`---\n${TEXT}`))
  assert.match(u.kopfNeu, /menge_mg: 15\n/)
  assert.match(u.kopfNeu, /ausbeute_mg: "13.50"/)
  assert.deepEqual(
    u.befunde.filter((b) => b.startsWith('Fehler')),
    []
  )
  assert.throws(() => umgestellt(u.text), /schon im Format 2/)
})

test('Umstellen nur mit dem Stempel der Vorschau', async () => {
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'lbum-'))
  try {
    fs.mkdirSync(path.join(vault, 'Laborbuch', 'ST210'), { recursive: true })
    const datei = path.join(vault, 'Laborbuch', 'ST210', 'ST210.md')
    fs.writeFileSync(datei, ROH)
    const s = new Schreibzugriff(vault)
    const v = await s.umstellenVorschau('ST210')
    assert.ok(!('fehler' in v))
    // inzwischen anderswo geändert: nichts schreiben
    fs.writeFileSync(datei, ROH.replace('Amin vorgelegt', 'Amin vorgelegt, gerührt'))
    const r1 = await s.umstellen('ST210', v.stempel)
    assert.ok(!r1.ok && 'fehler' in r1 && /seit der Vorschau/.test(r1.fehler))
    assert.ok(!fs.readFileSync(datei, 'utf8').includes('format: 2'))
    const v2 = await s.umstellenVorschau('ST210')
    assert.ok(!('fehler' in v2))
    const r2 = await s.umstellen('ST210', v2.stempel)
    assert.ok(r2.ok)
    assert.equal(r2.eintrag.felder.format, 2)
    assert.ok(fs.readFileSync(datei, 'utf8').includes('Amin vorgelegt, gerührt'))
  } finally {
    fs.rmSync(vault, { recursive: true, force: true })
  }
})
