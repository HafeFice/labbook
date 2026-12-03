import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { bildEndung, legeRueckmeldungAb, rueckmeldungName } from '../src/main/rueckmeldungDaten.ts'
import { teileFrontmatter } from '../src/main/laborbuch.ts'
import { fuerOrt } from '../src/shared/person.ts'
import { chatAnleitung } from '../src/main/gedaechtnis.ts'

test('Einstieg für Claude: Ort nur in den festen Texten, INDEX.md bleibt wörtlich', () => {
  const v = fs.mkdtempSync(path.join(os.tmpdir(), 'lbort-'))
  fs.mkdirSync(path.join(v, 'Laborbuch'))
  fs.writeFileSync(path.join(v, 'INDEX.md'), '# INDEX\nAlt: Nextcloud\\Claude\n')
  const a = chatAnleitung(v, 'Hinweis: Nextcloud\\Claude')
  assert.ok(a.includes('Alt: Nextcloud\\Claude'))
  assert.ok(!a.startsWith('Hinweis: Nextcloud\\Claude'))
  assert.ok(a.startsWith('Hinweis: '))
})

const kontext = { version: '0.37.0', person: 'Anna: "Test"', eintrag: 'AB012', ansicht: ['NMR AB012_1H (sichtbar)'], fenster: '1400 × 900, Zoom 100 %', sprache: 'de', system: 'Windows 10.0.26200' }

test('Rückmeldung: Ordner mit Text und Bild, erst unter Zwischennamen, dann umbenannt', () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'lbrueck-'))
  const jetzt = new Date(2026, 10, 3, 14, 5, 12)
  const name = legeRueckmeldungAb(ordner, '  Das Datum springt.  ', Buffer.from([137, 80, 78, 71]), kontext, jetzt)
  assert.equal(name, '2026-11-03_14-05-12_Anna_Test')
  assert.deepEqual(fs.readdirSync(ordner), [name])
  assert.deepEqual(fs.readdirSync(path.join(ordner, name)).sort(), ['Fenster.png', 'Rückmeldung.md'])
  const { felder, text } = teileFrontmatter(fs.readFileSync(path.join(ordner, name, 'Rückmeldung.md'), 'utf8'))
  assert.equal(felder.person, 'Anna: "Test"')
  assert.equal(felder.eintrag, 'AB012')
  assert.equal(felder.datum, '2026-11-03 14:05')
  assert.equal(felder.bild, 'Fenster.png')
  assert.equal(text.trim(), 'Das Datum springt.')
  // zur selben Sekunde ein zweiter Ordner, ohne Bild
  const zwei = legeRueckmeldungAb(ordner, 'Noch etwas.', null, kontext, jetzt)
  assert.equal(zwei, `${name}-2`)
  assert.deepEqual(fs.readdirSync(path.join(ordner, zwei)), ['Rückmeldung.md'])
  assert.throws(() => legeRueckmeldungAb(ordner, '   ', null, kontext, jetzt), /leer/)
  assert.throws(() => legeRueckmeldungAb(path.join(ordner, 'fehlt'), 'x', null, kontext, jetzt), /kein Ordner/)
  assert.equal(rueckmeldungName(jetzt, null), '2026-11-03_14-05-12')
})

test('Rückmeldung: eigene Bilder als Bild_1 … mit Endung nach dem Dateianfang, sonst nichts abgelegt', () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'lbrueck-'))
  const jetzt = new Date(2026, 10, 3, 19, 30, 0)
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 3])
  assert.equal(bildEndung(png), 'png')
  assert.equal(bildEndung(jpg), 'jpg')
  assert.equal(bildEndung(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])), 'webp')
  assert.equal(bildEndung(new TextEncoder().encode('<svg>')), null)
  // nur Bilder, ohne Text und ohne Bild vom Fenster
  const name = legeRueckmeldungAb(ordner, '', null, kontext, jetzt, [png, jpg])
  assert.deepEqual(fs.readdirSync(path.join(ordner, name)).sort(), ['Bild_1.png', 'Bild_2.jpg', 'Rückmeldung.md'])
  assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(ordner, name, 'Bild_2.jpg'))), jpg)
  const { felder } = teileFrontmatter(fs.readFileSync(path.join(ordner, name, 'Rückmeldung.md'), 'utf8'))
  assert.equal(felder.bilder, 'Bild_1.png, Bild_2.jpg')
  assert.equal(felder.bild, '')
  // ein Nicht-Bild: Fehler, und es bleibt kein Ordner zurück
  assert.throws(() => legeRueckmeldungAb(ordner, 'x', null, kontext, jetzt, [png, new TextEncoder().encode('kein Bild')]), /Bild 2/)
  assert.deepEqual(fs.readdirSync(ordner), [name])
})

test('Texte für Claude: Ort des Laborbuchs statt Nextcloud\\Claude', () => {
  const t = 'Notizen in Nextcloud\\Claude, Laborbuch in Nextcloud\\Claude\\Laborbuch, Pfade ab dem Nextcloud-Hauptordner.'
  assert.equal(fuerOrt(t, 'C:\\Users\\b\\Nextcloud\\Claude', 'C:\\Users\\b'), t)
  assert.equal(fuerOrt(t, null, 'C:\\Users\\b'), t)
  assert.equal(
    fuerOrt(t, 'C:\\Users\\a\\OneDrive\\Claude\\', 'C:\\Users\\a'),
    'Notizen in OneDrive\\Claude, Laborbuch in OneDrive\\Claude\\Laborbuch, Pfade ab dem Hauptordner.'
  )
  assert.equal(fuerOrt('in Nextcloud\\Claude', 'D:\\Daten\\Laborbuch-Ordner', 'C:\\Users\\a'), 'in D:\\Daten\\Laborbuch-Ordner')
  // Benutzerordner nur als ganzer Ordnername, nicht als Anfang eines anderen Namens
  assert.equal(fuerOrt('in Nextcloud\\Claude', 'C:\\Users\\anna2\\Claude', 'C:\\Users\\anna'), 'in C:\\Users\\anna2\\Claude')
})
