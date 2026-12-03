import { test } from 'node:test'
import assert from 'node:assert/strict'
import { elemente, molmasseText } from '../src/shared/summenformel.ts'

test('Molmasse aus der Summenformel, verglichen mit Herstellerangaben', () => {
  assert.equal(molmasseText('C8H19N'), '129.25') // DIPEA
  assert.equal(molmasseText('C4H6O3'), '102.09') // Essigsäureanhydrid
  assert.equal(molmasseText('C7H6O2'), '122.12') // Benzoesäure
  assert.equal(molmasseText('CH2Cl2'), '84.93') // Dichlormethan
  assert.equal(molmasseText('CuO4S·5H2O'), '249.68') // Kupfersulfat-Pentahydrat
  assert.equal(molmasseText('LiOH·H2O'), '41.96')
  assert.equal(molmasseText('(CH3CO)2O'), '102.09')
  assert.equal(molmasseText('C10H15F6N6OP'), '380.23') // HATU
})

test('Unlesbare Formeln ergeben keine Molmasse', () => {
  assert.equal(molmasseText(''), null)
  assert.equal(molmasseText('C8H19X'), null)
  assert.equal(molmasseText('C8(H19'), null)
  assert.equal(molmasseText('Pd/C'), null)
  assert.deepEqual([...(elemente('C2H4O2')?.entries() ?? [])], [['C', 2], ['H', 4], ['O', 2]])
})
