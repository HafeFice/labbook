import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setzeSprache, sprache, spracheAus, t } from '../src/shared/sprache.ts'
import { EN } from '../src/shared/uebersetzung/index.ts'

// Englische Oberfläche: t() und das Wörterbuch

test('t: Deutsch ist der Schlüssel, Englisch aus dem Wörterbuch, ohne Eintrag bleibt Deutsch; Platzhalter', () => {
  setzeSprache('de')
  assert.equal(t('Sprache'), 'Sprache')
  setzeSprache('en')
  assert.equal(sprache(), 'en')
  assert.equal(t('Sprache'), 'Language')
  assert.equal(t('Gibt es nicht im Wörterbuch'), 'Gibt es nicht im Wörterbuch')
  assert.equal(t('Probe {n} zu {m} ohne Eintrag', { n: 2, m: 5 }), 'Probe 2 zu 5 ohne Eintrag')
  assert.equal(t('{x} bleibt', {}), '{x} bleibt')
  setzeSprache('fr')
  assert.equal(sprache(), 'de')
  assert.equal(spracheAus('de-DE'), 'de')
  assert.equal(spracheAus('en-US'), 'en')
  assert.equal(spracheAus(undefined), 'en')
})

// alle Quelldateien der App
function dateien(ordner: string): string[] {
  return readdirSync(ordner).flatMap((n) => {
    const p = join(ordner, n)
    if (statSync(p).isDirectory()) return n === 'uebersetzung' ? [] : dateien(p)
    return /\.(ts|tsx)$/.test(n) ? [p] : []
  })
}
const platzhalter = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

test('Wörterbuch: jeder Text in t(…) ist übersetzt, mit denselben Platzhaltern', () => {
  const fehlen: string[] = []
  const falsch: string[] = []
  for (const datei of dateien('src')) {
    // ohne Kommentarzeilen (dort stehen Beispiele)
    const text = readFileSync(datei, 'utf8')
      .split(/\r?\n/)
      .filter((z) => !/^\s*(\/\/|\*|\/\*)/.test(z))
      .join('\n')
    for (const m of text.matchAll(/\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) {
      const schluessel = m[2].replace(/\\(['"\\])/g, '$1')
      const en = EN[schluessel]
      if (en === undefined) fehlen.push(`${datei}: ${schluessel}`)
      else if (platzhalter(en).join() !== platzhalter(schluessel).join()) falsch.push(`${datei}: ${schluessel} → ${en}`)
    }
    // Vorlagen ohne ${…} wären Schlüssel, mit ${…} nicht übersetzbar
    for (const m of text.matchAll(/\bt\(\s*`[^`]*\$\{/g)) falsch.push(`${datei}: Vorlage mit \${} in t(): ${m[0]}`)
  }
  assert.deepEqual(fehlen, [], `ohne Übersetzung:\n${fehlen.join('\n')}`)
  assert.deepEqual(falsch, [], `Platzhalter passen nicht:\n${falsch.join('\n')}`)
})

test('Wörterbuch: kein leerer Eintrag, kein deutscher Text in zwei Bereichen mit verschiedener Übersetzung', async () => {
  const ordner = join('src', 'shared', 'uebersetzung')
  const gesehen = new Map<string, { datei: string; en: string }>()
  const doppelt: string[] = []
  for (const n of readdirSync(ordner).filter((x) => x.endsWith('.ts') && x !== 'index.ts')) {
    const modul = (await import(pathToFileURL(join(process.cwd(), ordner, n)).href)) as Record<string, Record<string, string>>
    for (const teil of Object.values(modul)) {
      for (const [de, en] of Object.entries(teil)) {
        assert.ok(typeof en === 'string' && en.trim(), `${n}: leer bei ${de}`)
        const vorher = gesehen.get(de)
        if (vorher && vorher.en !== en) doppelt.push(`${de}: ${vorher.datei} „${vorher.en}“, ${n} „${en}“`)
        gesehen.set(de, { datei: n, en })
      }
    }
  }
  assert.deepEqual(doppelt, [])
  // jeder Bereich ist in index.ts eingebunden
  for (const [de, { en }] of gesehen) assert.equal(EN[de], en, `nicht in index.ts: ${de}`)
})

test('Sprache vom Installer: sprache.txt neben der exe, sonst nichts', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { spracheVomInstaller } = await import('../src/main/installerSprache.ts')
  const ordner = mkdtempSync(join(tmpdir(), 'lbsprache-'))
  const exe = join(ordner, 'Laborbuch.exe')
  assert.equal(spracheVomInstaller(exe), null)
  writeFileSync(join(ordner, 'sprache.txt'), 'en')
  assert.equal(spracheVomInstaller(exe), 'en')
  writeFileSync(join(ordner, 'sprache.txt'), 'fr\r\n')
  assert.equal(spracheVomInstaller(exe), null)
  rmSync(ordner, { recursive: true, force: true })
})
