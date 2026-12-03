// Bilder im Notizbuch behalten ihr Seitenverhältnis, wenn Claude Breite und Höhe angibt (main/notizbuchWerkzeuge.ts).
// Bis 0.91.0 galten beide einzeln; das Bild stand dann mit weißen Streifen in einem zu großen Kasten.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { imVerhaeltnis } from '../src/main/notizbuchWerkzeuge.ts'

test('Bild im Notizbuch: Breite und Höhe sind der Platz, das Seitenverhältnis bleibt', () => {
  const bild = { b: 850, h: 185 }
  // ohne Wunsch: wie es ist
  assert.deepEqual(imVerhaeltnis(bild), { b: 850, h: 185 })
  // nur eine Angabe: die andere folgt
  assert.deepEqual(imVerhaeltnis(bild, 425), { b: 425, h: 93 })
  assert.deepEqual(imVerhaeltnis(bild, undefined, 370), { b: 1700, h: 370 })
  // beide: das Bild passt hinein, der Kasten ist nicht höher als das Bild (der Fall vom 17.11.2026: 860 × 385 gewünscht)
  const m = imVerhaeltnis(bild, 860, 385)
  assert.equal(m.b, 860)
  assert.ok(Math.abs(m.h - 187) <= 1, String(m.h))
  assert.ok(Math.abs(m.b / m.h - bild.b / bild.h) < 0.05)
  // hoch statt breit
  assert.deepEqual(imVerhaeltnis({ b: 100, h: 400 }, 300, 300), { b: 75, h: 300 })
  // Unsinn bleibt ohne Wirkung, nichts wird kleiner als 8
  assert.deepEqual(imVerhaeltnis(bild, 0, -5), { b: 850, h: 185 })
  assert.deepEqual(imVerhaeltnis({ b: 0, h: 0 }, 100, 100), { b: 8, h: 8 })
  assert.deepEqual(imVerhaeltnis(bild, 10), { b: 10, h: 8 })
})
