import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lege3D } from '../src/shared/netz3d.ts'

// erfundenes Netz: ein Einstieg, eine Projektseite mit vielen Verweisen, eine lose Notiz
const knoten = [
  { id: 'INDEX.md', gruppe: 'Claude', gewicht: 500 },
  { id: 'Projekt/Stand.md', gruppe: 'Projekt', gewicht: 900 },
  ...Array.from({ length: 12 }, (_x, i) => ({ id: `Projekt/Notiz${i}.md`, gruppe: 'Projekt', gewicht: 100 })),
  { id: 'Gemeinsam/lose.md', gruppe: 'Gemeinsam', gewicht: 50 }
]
const kanten = [{ von: 'INDEX.md', nach: 'Projekt/Stand.md' }, ...Array.from({ length: 12 }, (_x, i) => ({ von: 'Projekt/Stand.md', nach: `Projekt/Notiz${i}.md` }))]

test('3D-Gedächtnis: alles in der Kugel, jedes Mal gleich, Hauptknoten und Einstieg hervorgehoben', () => {
  const a = lege3D(knoten, kanten, 'INDEX.md')
  const b = lege3D(knoten, kanten, 'INDEX.md')
  assert.deepEqual(a, b)
  assert.equal(a.length, knoten.length)
  for (const k of a) assert.ok(Math.hypot(k.x, k.y, k.z) <= 1 + 1e-9, k.id)
  const naben = a.filter((k) => k.nabe).map((k) => k.id)
  assert.ok(naben.includes('Projekt/Stand.md'))
  assert.ok(naben.includes('INDEX.md'))
  assert.ok(!naben.includes('Gemeinsam/lose.md'))
  assert.equal(a.find((k) => k.id === 'Projekt/Stand.md')!.grad, 13)
  assert.deepEqual(lege3D([], [], null), [])
})
