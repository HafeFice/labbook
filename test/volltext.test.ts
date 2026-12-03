import { test } from 'node:test'
import assert from 'node:assert/strict'
import { durchsuche, quellenVon } from '../src/main/volltext.ts'

// erfundene Einträge
const A = `---
format: 2
typ: ansatz
nr: ST201
titel: "Amidkupplung Benzoesäure"
projekt: Projekt A
ansaetze:
  - id: A
    stoffe:
      - name: Benzoesäure
        rolle: edukt
        cas: "65-85-0"
        bezug: true
      - name: DIPEA
        rolle: base
    produkte:
      - id: ST201
        name: N-Benzylbenzamid
---
# ST201

## Durchführung
- in **DCM** gelöst, dann H<sub>2</sub>O zugegeben
- Säule mit 10 % EA in cHex

## Dateien
- DIPEA_Datenblatt.pdf
`
const B = `---
format: 2
typ: ansatz
nr: ST202
titel: "Veresterung"
ansaetze:
  - id: A
    stoffe:
      - name: Methanol
        rolle: loesungsmittel
---
# ST202

## Durchführung
Über Nacht bei r.t. gerührt.
`
const eintraege = [
  { ordner: 'ST201', quellen: quellenVon(A) },
  { ordner: 'ST202', quellen: quellenVon(B) }
]

test('Volltext findet Stoffe, CAS, Produkte und Text, nicht die Dateiliste', () => {
  assert.deepEqual(durchsuche(eintraege, 'dipea').map((f) => [f.ordner, f.wo]), [['ST201', 'Stoff in Ansatz A']])
  assert.equal(durchsuche(eintraege, '65-85-0')[0].ordner, 'ST201')
  assert.equal(durchsuche(eintraege, 'benzylbenzamid')[0].wo, 'Produkt')
  assert.equal(durchsuche(eintraege, 'Datenblatt').length, 0)
  assert.equal(durchsuche(eintraege, 'über nacht')[0].ordner, 'ST202')
})

test('Volltext: mehrere Wörter müssen alle vorkommen; H2O findet H₂O; Ausschnitt markiert die Stelle', () => {
  assert.equal(durchsuche(eintraege, 'DCM Säule').length, 1)
  assert.equal(durchsuche(eintraege, 'DCM Methanol').length, 0)
  const f = durchsuche(eintraege, 'h2o')[0]
  assert.equal(f.ordner, 'ST201')
  assert.equal(f.ausschnitt.slice(f.markiert[0], f.markiert[1]), 'H₂O')
  assert.ok(!f.ausschnitt.includes('**'))
})
