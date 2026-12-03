// Stoffe aus den eigenen Einträgen für die Vorschläge (Durchsicht vom 17.11.2026, Befund 9): nur, was sich verlässlich
// übernehmen lässt
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { stoffeAusEintraegen } from '../src/main/laborbuch.ts'
import { mitEintraegen, type StoffVorschlag } from '../src/shared/stoffsuche.ts'

function eintrag(vault: string, nr: string, datum: string, stoffe: Record<string, string>[]): void {
  const d = path.join(vault, 'Laborbuch', nr)
  fs.mkdirSync(d, { recursive: true })
  const zeilen = stoffe.map((s) => '      - ' + Object.entries(s).map(([k, v]) => `${k}: "${v}"`).join('\n        ')).join('\n')
  fs.writeFileSync(path.join(d, `${nr}.md`), `---\nformat: 2\nnr: ${nr}\ndatum: "${datum}"\nansaetze:\n  - id: A\n    stoffe:\n${zeilen}\n---\n`)
}

test('Stoffe aus Einträgen: einheitliche Molmasse, zwei Einträge oder CAS; Sammelnamen und Abweichler fallen weg', () => {
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'lb-stoffe-'))
  try {
    eintrag(vault, 'AB201', '2026-10-01', [{ name: 'Phthalimid', mw: '147.13' }, { name: 'Amin', mw: '221.3' }, { name: 'Einzelstoff', mw: '300.1' }])
    eintrag(vault, 'AB202', '2026-10-05', [{ name: 'Phthalimid', mw: '147,1' }, { name: 'Amin', mw: '181.2' }, { name: 'Mit CAS', mw: '88.1', cas: '123-45-6' }])
    eintrag(vault, 'AB203', '2026-10-09', [{ name: 'Kurzname', mw: '122.12' }, { name: 'Phthalimid', mw: '147.13', dichte: '1.2' }])
    eintrag(vault, 'AB204', '2026-10-10', [{ name: 'Kurzname', mw: '166.18' }])
    const l = stoffeAusEintraegen(vault)
    const name = (n: string) => l.find((s) => s.name === n)
    // in drei Einträgen mit (fast) gleicher Molmasse: angeboten, Werte aus dem jüngsten
    assert.deepEqual(name('Phthalimid'), { name: 'Phthalimid', nr: 'AB203', datum: '2026-10-09', mw: '147.13', dichte: '1.2', anzahl: 3 })
    // Sammelname mit verschiedenen Molmassen: nicht
    assert.equal(name('Amin'), undefined)
    // derselbe Kurzname mit zwei Molmassen: nicht
    assert.equal(name('Kurzname'), undefined)
    // nur einmal und ohne CAS: nicht; einmal mit CAS: ja
    assert.equal(name('Einzelstoff'), undefined)
    assert.equal(name('Mit CAS')?.cas, '123-45-6')
  } finally {
    fs.rmSync(vault, { recursive: true, force: true })
  }
})

test('Vorschläge: eigene Stoffe nur dazu, wo Liste und Kataster den Stoff nicht schon haben', () => {
  const liste: StoffVorschlag[] = [{ schluessel: 'liste:64-17-5:Ethanol', name: 'Ethanol', kuerzel: ['EtOH'], cas: '64-17-5', mw: '46.07', quelle: 'liste' }]
  const v = mitEintraegen(liste, [
    { name: 'EtOH', mw: '46.1', nr: 'AB201' },
    { name: 'Ethanol (abs.)', cas: '64-17-5', nr: 'AB202' },
    { name: 'Phthalimid', mw: '147.13', nr: 'AB203', anzahl: 3 }
  ])
  assert.deepEqual(v.map((s) => [s.name, s.quelle]), [['Ethanol', 'liste'], ['Phthalimid', 'eintrag']])
  assert.equal(v[1].anzahl, 3)
})
