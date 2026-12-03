import { test } from 'node:test'
import assert from 'node:assert/strict'
import { antwortenAus } from '../src/shared/antwortKnoepfe.ts'

test('Antwortknöpfe: aus dem Text genommen, höchstens vier, doppelte einmal, Wiki-Verweise bleiben (08.11.2026)', () => {
  const r = antwortenAus('Ich sehe den Ordner NMR und MS Data. Passt das?\n\n[[antwort:Ja, so übernehmen]]\n[[antwort: Nein, anderer Ordner ]]\n[[antwort:ja, so übernehmen]]\n[[antwort:Überspringen]]\n[[antwort:Später]]\n[[antwort:Fünfte]]')
  assert.deepEqual(r.antworten, ['Ja, so übernehmen', 'Nein, anderer Ordner', 'Überspringen', 'Später'])
  assert.equal(r.text, 'Ich sehe den Ordner NMR und MS Data. Passt das?')
  const w = antwortenAus('Siehe [[ST201]] und [[Projekt/AKTUELL|Startseite]].')
  assert.deepEqual(w.antworten, [])
  assert.equal(w.text, 'Siehe [[ST201]] und [[Projekt/AKTUELL|Startseite]].')
  // im Satz: der Knopf fällt aus dem Text, der Satz bleibt
  assert.deepEqual(antwortenAus('Weiter mit [[antwort:Schritt 4]] oder frag.').antworten, ['Schritt 4'])
})
