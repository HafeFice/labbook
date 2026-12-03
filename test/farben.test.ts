import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alsHex, kontrastZuWeiss, kopfGrundfarbe, kopfStil, punktFarbe } from '../src/renderer/src/farben.ts'

test('Kopffarbe: sehr dunkles Blau wird wie im PowerPoint-Laborbuch aufgehellt, mittlere Farben bleiben', () => {
  // PowerPoint: Designfarbe Dunkelblau mit Helligkeit · 0,9 + 0,1
  assert.equal(alsHex(kopfGrundfarbe('#0E2841')), '#163E64')
  assert.equal(alsHex(kopfGrundfarbe('#643779')), '#643779')
  // helles Orange wird für weiße Schrift abgedunkelt
  const orange = kopfGrundfarbe('#D07A1F')
  assert.ok(kontrastZuWeiss(orange) >= 4.5)
  for (const f of ['#0E2841', '#643779', '#D07A1F', '#000000', '#FFFFFF', 'kaputt']) assert.ok(kontrastZuWeiss(kopfGrundfarbe(f)) >= 4.5, f)
})

test('Kopfverlauf: der dunkle Anfang bleibt bei Dunkelblau blau', () => {
  const s = kopfStil('#0E2841') as Record<string, string>
  const [r, g, b] = s['--kopf-dunkel'].match(/\d+/g)!.map(Number)
  assert.ok(b > r + 40 && b > 60, s['--kopf-dunkel'])
  // Lila unverändert kräftig
  assert.equal((kopfStil('#643779') as Record<string, string>)['--kopf-mitte'], 'rgb(100 55 121)')
})

test('Farbpunkte: dunkle Projektfarben werden heller, helle bleiben', () => {
  const blau = punktFarbe('#0E2841')
  const lila = punktFarbe('#643779')
  assert.notEqual(blau, '#0E2841')
  // Blau bleibt blau (Blauanteil vorn), Lila bleibt lila
  const [r, g, b] = blau.match(/[0-9A-F]{2}/g)!.map((x) => parseInt(x, 16))
  assert.ok(b > g && g > r && b > 150, blau)
  const [lr, lg, lb] = lila.match(/[0-9A-F]{2}/g)!.map((x) => parseInt(x, 16))
  assert.ok(lr > lg && lb > lg && lb > 140, lila)
  assert.equal(punktFarbe('#D07A1F'), '#D07A1F')
  assert.equal(punktFarbe('#66BB6A'), '#66BB6A')
})
