// Eingetragene Zahlen in der Tabelle: einheitlich mit dem Dezimaltrenner der Oberfläche gezeigt, getippt werden darf
// Punkt oder Komma, gespeichert wird mit Punkt (renderer/src/format.ts, benutzt von Bearbeitbar und der Stofftabelle).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { zahl, zahlAnzeige, zahlSpeichern } from '../src/renderer/src/format.ts'
import { setzeSprache } from '../src/shared/sprache.ts'

test('Anzeige: Komma auf Deutsch, Punkt auf Englisch, nichts gerundet, anderes bleibt', () => {
  setzeSprache('de')
  try {
    assert.equal(zahlAnzeige('1.5'), '1,5')
    assert.equal(zahlAnzeige('253.30'), '253,30') // Nullen am Ende bleiben
    assert.equal(zahlAnzeige('4,59'), '4,59')
    assert.equal(zahlAnzeige('-0.045'), '-0,045')
    assert.equal(zahlAnzeige('10'), '10')
    assert.equal(zahlAnzeige(''), '')
    assert.equal(zahlAnzeige(undefined), '')
    // keine einfache Dezimalzahl: bleibt, wie es dasteht
    for (const x of ['0.2 M', '> 95 %', '1.5-2', '1.000.000', '12.11.2026', 'ca. 3']) assert.equal(zahlAnzeige(x), x)
    setzeSprache('en')
    assert.equal(zahlAnzeige('4,59'), '4.59')
    assert.equal(zahlAnzeige('1.5'), '1.5')
  } finally {
    setzeSprache('de')
  }
})

test('Speichern: Komma oder Punkt getippt, gespeichert mit Punkt; der Wert bleibt derselbe', () => {
  assert.equal(zahlSpeichern('1,5'), '1.5')
  assert.equal(zahlSpeichern('1.5'), '1.5')
  assert.equal(zahlSpeichern('253,30'), '253.30')
  assert.equal(zahlSpeichern('−0,5'), '-0.5')
  assert.equal(zahlSpeichern('10'), '10')
  assert.equal(zahlSpeichern(''), '')
  for (const x of ['0,2 M', '> 95 %', '1,5-2', 'ca. 3']) assert.equal(zahlSpeichern(x), x)
  for (const x of ['1,5', '0,045', '253,30']) assert.equal(zahl(zahlSpeichern(x)), zahl(x))
})

test('Reinheit: in der Spalte mit [%] ohne Prozentzeichen, auf der Folie bekommt eine bloße Zahl eines', async () => {
  const { reinheitMitProzent, reinheitOhneProzent } = await import('../src/shared/stoechiometrie.ts')
  assert.equal(reinheitOhneProzent('96'), '96')
  assert.equal(reinheitOhneProzent('> 95 % (LCMS)'), '> 95 (LCMS)')
  assert.equal(reinheitOhneProzent('96%'), '96')
  assert.equal(reinheitOhneProzent('roh'), 'roh')
  assert.equal(reinheitMitProzent('96'), '96 %')
  assert.equal(reinheitMitProzent('> 95'), '> 95 %')
  assert.equal(reinheitMitProzent('92,5'), '92,5 %')
  assert.equal(reinheitMitProzent('> 95 % (LCMS)'), '> 95 % (LCMS)')
  assert.equal(reinheitMitProzent('roh'), 'roh')
})

test('Zahlen im Text (Export, Vorschläge): Dezimalpunkte werden Kommas, Datum und Versionen bleiben', async () => {
  const { zahlenImText } = await import('../src/shared/zahlformat.ts')
  setzeSprache('de')
  try {
    assert.equal(zahlenImText('4.09 mmol'), '4,09 mmol')
    assert.equal(zahlenImText('122.12'), '122,12')
    assert.equal(zahlenImText('am 12.11.2026, Version 0.91.2'), 'am 12.11.2026, Version 0.91.2')
    assert.equal(zahlenImText('250'), '250')
    setzeSprache('en')
    assert.equal(zahlenImText('4,09 mmol'), '4.09 mmol')
  } finally {
    setzeSprache('de')
  }
})
