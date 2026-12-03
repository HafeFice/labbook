// Dateinamen im Chat anklickbar (Wunsch vom 18.11.2026): Erkennen, Finden nur innerhalb der Nextcloud, Öffnen nur
// ungefährlicher Dateiarten
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { siehtAusWieDatei } from '../src/shared/chatDatei.ts'
import { chatDateiFinden, chatDateiOeffenbar } from '../src/main/chatDatei.ts'

test('Vorauswahl: Dateinamen und Pfade ja, Formeln und Wörter nein', () => {
  for (const ja of ['AB201_Uebersicht.png', 'Projekt/Notiz_Routen.md', 'Dateien/Schema.cdx', 'C:\\Users\\x\\Nextcloud\\NMR', 'MS Data/AB201_1.raw', 'Laborbuch/AB201'])
    assert.ok(siehtAusWieDatei(ja), ja)
  for (const nein of ['H2O/EA', 'TBAI', '1 M HCl', 'https://doi.org/10.1000/x.pdf', 'a/b', '', 'name<script>.png', 'zeile\nzwei.png'])
    assert.ok(!siehtAusWieDatei(nein), nein)
})

test('Finden: Eintragsordner, dessen Dateien, Laborbuch und Nextcloud; nichts außerhalb', () => {
  const nc = mkdtempSync(join(tmpdir(), 'chatdatei-'))
  try {
    const vault = join(nc, 'Claude')
    mkdirSync(join(vault, 'Laborbuch', 'AB201', 'Dateien'), { recursive: true })
    mkdirSync(join(vault, 'Projekt'), { recursive: true })
    mkdirSync(join(nc, 'NMR'), { recursive: true })
    writeFileSync(join(vault, 'Laborbuch', 'AB201', 'Dateien', 'Bild.png'), 'x')
    writeFileSync(join(vault, 'Projekt', 'Notiz.md'), 'x')
    writeFileSync(join(nc, 'NMR', 'AB201.zip'), 'x')
    writeFileSync(join(nc, '..', 'aussen-chatdatei.txt'), 'x')
    assert.equal(chatDateiFinden('Bild.png', 'AB201', vault, nc), join(vault, 'Laborbuch', 'AB201', 'Dateien', 'Bild.png'))
    assert.equal(chatDateiFinden('Dateien/Bild.png', 'AB201', vault, nc), join(vault, 'Laborbuch', 'AB201', 'Dateien', 'Bild.png'))
    assert.equal(chatDateiFinden('Projekt\\Notiz.md', null, vault, nc), join(vault, 'Projekt', 'Notiz.md'))
    assert.equal(chatDateiFinden('`NMR/AB201.zip`'.replace(/`/g, ''), null, vault, nc), join(nc, 'NMR', 'AB201.zip'))
    assert.equal(chatDateiFinden(join(nc, 'NMR', 'AB201.zip'), null, vault, nc), join(nc, 'NMR', 'AB201.zip'))
    // außerhalb der Nextcloud: weder relativ noch absolut
    assert.equal(chatDateiFinden('../aussen-chatdatei.txt', null, vault, nc), null)
    assert.equal(chatDateiFinden(join(nc, '..', 'aussen-chatdatei.txt'), null, vault, nc), null)
    // ungültiger Eintragsordner wird nicht benutzt
    assert.equal(chatDateiFinden('Bild.png', '../AB201', vault, nc), null)
    assert.equal(chatDateiFinden('Fehlt.png', 'AB201', vault, nc), null)
    // Öffnen: Bilder, Notizen und Ordner ja, Programme nein
    writeFileSync(join(nc, 'NMR', 'start.bat'), 'x')
    assert.ok(chatDateiOeffenbar(join(vault, 'Laborbuch', 'AB201', 'Dateien', 'Bild.png')))
    assert.ok(chatDateiOeffenbar(join(vault, 'Projekt', 'Notiz.md')))
    assert.ok(chatDateiOeffenbar(join(nc, 'NMR')))
    assert.ok(!chatDateiOeffenbar(join(nc, 'NMR', 'start.bat')))
  } finally {
    rmSync(join(nc, '..', 'aussen-chatdatei.txt'), { force: true })
    rmSync(nc, { recursive: true, force: true })
  }
})
