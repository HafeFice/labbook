import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ALLGEMEINE_BILDER, bildPfad, legeChatBildAb } from '../src/main/chatBilder.ts'

// erfundene Einträge AB301, AB302 in einem Testordner; „Bilder“ sind ein paar Bytes
test('Bilder aus dem Chat: im Laborbuch nur zeigen, sonst einmal für den Chat aufheben (nicht im Eintrag), nichts überschreiben', async () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbbild-'))
  const vault = path.join(wurzel, 'vault')
  for (const nr of ['AB301', 'AB302']) fs.mkdirSync(path.join(vault, 'Laborbuch', nr, 'Dateien'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'AB302', 'Dateien', 'Foto.jpg'), 'foto')
  const aussen = path.join(wurzel, 'temp')
  fs.mkdirSync(aussen)
  const spektrum = path.join(aussen, 'AB301_1H.png')
  fs.writeFileSync(spektrum, 'erste Fassung')
  const chat = `${ALLGEMEINE_BILDER}/AB301`

  // schon im Laborbuch (auch in einem anderen Eintrag): bleibt, wo es ist
  assert.equal(await legeChatBildAb(vault, 'AB301', path.join(vault, 'Laborbuch', 'AB302', 'Dateien', 'Foto.jpg'), null), 'Laborbuch/AB302/Dateien/Foto.jpg')
  // neu: für den Chat aufgehoben, mit dem Namen der Datei; unter Dateien des Eintrags (also „Bilder“) kommt nichts
  assert.equal(await legeChatBildAb(vault, 'AB301', spektrum, null), `${chat}/AB301_1H.png`)
  assert.deepEqual(fs.readdirSync(path.join(vault, 'Laborbuch', 'AB301', 'Dateien')), [])
  // gleicher Inhalt noch einmal: kein zweites Bild
  assert.equal(await legeChatBildAb(vault, 'AB301', spektrum, null), `${chat}/AB301_1H.png`)
  // neu gezeichnet: das alte bleibt, das neue bekommt _2
  fs.writeFileSync(spektrum, 'zweite Fassung')
  assert.equal(await legeChatBildAb(vault, 'AB301', spektrum, null), `${chat}/AB301_1H_2.png`)
  assert.equal(fs.readFileSync(path.join(vault, ...chat.split('/'), 'AB301_1H.png'), 'utf8'), 'erste Fassung')
  // hat Claude es selbst in den Eintrag gelegt (datei_ablegen), zeigt der Chat dieses
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'AB301', 'Dateien', 'Auswertung.png'), 'dritte Fassung')
  fs.writeFileSync(spektrum, 'dritte Fassung')
  assert.equal(await legeChatBildAb(vault, 'AB301', spektrum, null), 'Laborbuch/AB301/Dateien/Auswertung.png')
  // Datei inzwischen weg: das Bild aus dem Ergebnis
  const ersatz = { base64: Buffer.from('aus dem Ergebnis').toString('base64'), typ: 'image/png' }
  assert.equal(await legeChatBildAb(vault, 'AB301', path.join(aussen, 'weg.png'), ersatz), `${chat}/weg.png`)
  assert.equal(await legeChatBildAb(vault, 'AB301', null, { ...ersatz, base64: Buffer.from('ohne Datei').toString('base64') }), `${chat}/Claude_Bild.png`)
  // allgemeines Gespräch bzw. Eintrag, den es nicht gibt: eigener Ordner, der nicht als Eintrag zählt
  fs.writeFileSync(spektrum, 'vierte Fassung')
  assert.equal(await legeChatBildAb(vault, '_allgemein', spektrum, null), `${ALLGEMEINE_BILDER}/AB301_1H.png`)
  assert.equal(await legeChatBildAb(vault, 'AB399', spektrum, null), `${ALLGEMEINE_BILDER}/AB301_1H.png`)
  // keine Bilddatei und kein Ersatz: nichts
  fs.writeFileSync(path.join(aussen, 'notiz.txt'), 'text')
  assert.equal(await legeChatBildAb(vault, 'AB301', path.join(aussen, 'notiz.txt'), null), null)
  fs.rmSync(wurzel, { recursive: true, force: true })
})

test('Pfad aus Read: Windows und Git-Bash', () => {
  assert.equal(bildPfad({ file_path: 'C:\\Users\\x\\a.png' }), 'C:\\Users\\x\\a.png')
  assert.equal(bildPfad({ file_path: '/c/Users/x/a.png' }), 'C:\\Users\\x\\a.png')
  assert.equal(bildPfad({ pattern: 'x' }), null)
  assert.equal(bildPfad(null), null)
})
