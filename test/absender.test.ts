// Absender der Aufrufe an den Hauptprozess (W3 der Prüfung vom 16.11.2026): nur die eigenen Seiten der App, das
// LC-MS-Programm nur für seine Kanäle, keine eingebetteten Rahmen; seit 0.97.0 kommen die Seiten von lbapp://app
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { vertrauteHerkunft } from '../src/main/absenderPruefung.ts'

const ordner = path.join('C:', 'Programme', 'Laborbuch', 'resources', 'app.asar', 'out', 'renderer')
const url = (datei: string) => pathToFileURL(datei).href

test('Absender: eigene Seiten ja, Dateien, Rahmen und Netz nein; LC-MS nur für seine Kanäle', () => {
  assert.equal(vertrauteHerkunft('lbapp://app/index.html?ansicht=willkommen', true, 'laborbuch:liste'), true)
  assert.equal(vertrauteHerkunft('lbapp://app/nmr.html', true, 'nmr:laden'), true)
  // eingebetteter Rahmen, auch mit eigener Adresse
  assert.equal(vertrauteHerkunft('lbapp://app/index.html', false, 'laborbuch:liste'), false)
  // andere Seiten unter der eigenen Adresse: die leere Seite für den Umzug, Bausteine, ein anderer Host
  assert.equal(vertrauteHerkunft('lbapp://app/umzug.html', true, 'laborbuch:liste'), false)
  assert.equal(vertrauteHerkunft('lbapp://app/assets/x.js', true, 'laborbuch:liste'), false)
  assert.equal(vertrauteHerkunft('lbapp://fremd/index.html', true, 'laborbuch:liste'), false)
  // die Seiten unter file:// gelten nicht mehr, auch nicht aus dem Ordner der Oberfläche; fremde Dateien ohnehin nicht
  assert.equal(vertrauteHerkunft(url(path.join(ordner, 'index.html')), true, 'laborbuch:liste'), false)
  assert.equal(vertrauteHerkunft(url(path.join('C:', 'Temp', 'boese.html')), true, 'laborbuch:liste'), false)
  // Netz und Unsinn
  assert.equal(vertrauteHerkunft('https://example.org/', true, 'laborbuch:liste'), false)
  assert.equal(vertrauteHerkunft(undefined, true, 'laborbuch:liste'), false)
  assert.equal(vertrauteHerkunft('kaputt', true, 'laborbuch:liste'), false)
  // LC-MS-Programm: seine Kanäle ja, alles andere nein
  const lcms = url(path.join('D:', 'Daten', 'Chrompotato_v2.3.2.html'))
  assert.equal(vertrauteHerkunft(lcms, true, 'chrompotato:dateien'), true)
  assert.equal(vertrauteHerkunft(lcms, true, 'andock:schliessen'), true)
  assert.equal(vertrauteHerkunft(lcms, true, 'app:sprache'), true)
  assert.equal(vertrauteHerkunft(lcms, true, 'terminal:start'), false)
  assert.equal(vertrauteHerkunft(lcms, true, 'laborbuch:inPapierkorb'), false)
  // Entwicklungsstand: der Server von electron-vite
  assert.equal(vertrauteHerkunft('http://localhost:5173/nmr.html', true, 'nmr:laden', 'http://localhost:5173'), true)
  assert.equal(vertrauteHerkunft('http://localhost:5174/', true, 'nmr:laden', 'http://localhost:5173'), false)
  assert.equal(vertrauteHerkunft('http://localhost:5173/', true, 'nmr:laden'), false)
})
