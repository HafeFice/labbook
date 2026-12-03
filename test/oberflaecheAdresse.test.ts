// Eigene Adresse der Oberfläche (W3 der Prüfung vom 16.11.2026): lbapp://app liefert nur Dateien aus dem Ordner der
// gebauten Oberfläche, auch nicht über .. oder kodierte Trenner
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { eigeneHerkunft, oberflaechenAdresse, oberflaechenDatei } from '../src/main/oberflaecheAdresse.ts'

const ordner = path.join('C:', 'Programme', 'Laborbuch', 'resources', 'app.asar', 'out', 'renderer')

test('Adresse der Seiten mit Abfrage', () => {
  assert.equal(oberflaechenAdresse('index.html'), 'lbapp://app/index.html')
  assert.equal(oberflaechenAdresse('index.html', { ansicht: 'willkommen' }), 'lbapp://app/index.html?ansicht=willkommen')
  assert.equal(oberflaechenAdresse('nmr.html'), 'lbapp://app/nmr.html')
})

test('Dateien nur aus dem Ordner der Oberfläche', () => {
  assert.equal(oberflaechenDatei('lbapp://app/index.html', ordner), path.join(ordner, 'index.html'))
  assert.equal(oberflaechenDatei('lbapp://app/assets/index-abc.js?x=1#y', ordner), path.join(ordner, 'assets', 'index-abc.js'))
  assert.equal(oberflaechenDatei('lbapp://app/assets/Schrift%20A.woff2', ordner), path.join(ordner, 'assets', 'Schrift A.woff2'))
  // .. im Pfad löst schon die Adresse auf: es bleibt im Ordner (dort gibt es main/ nicht)
  assert.equal(oberflaechenDatei('lbapp://app/../main/index.js', ordner), path.join(ordner, 'main', 'index.js'))
  assert.equal(oberflaechenDatei('lbapp://app/%2e%2e/main/index.js', ordner), path.join(ordner, 'main', 'index.js'))
  // heraus aus dem Ordner: kodierte Trenner, Rückstrich, absoluter Pfad
  assert.equal(oberflaechenDatei('lbapp://app/assets/%2e%2e%2f%2e%2e%2fmain%2findex.js', ordner), null)
  assert.equal(oberflaechenDatei('lbapp://app/..%5c..%5cmain%5cindex.js', ordner), null)
  assert.equal(oberflaechenDatei('lbapp://app/C:%5cWindows%5cwin.ini', ordner), null)
  assert.equal(oberflaechenDatei('lbapp://app/%00', ordner), null)
  assert.equal(oberflaechenDatei('lbapp://app/%E0%A4%A', ordner), null)
  // der Ordner selbst, ein anderer Host, ein anderes Schema
  assert.equal(oberflaechenDatei('lbapp://app/', ordner), null)
  assert.equal(oberflaechenDatei('lbapp://fremd/index.html', ordner), null)
  assert.equal(oberflaechenDatei('file:///C:/Windows/win.ini', ordner), null)
  assert.equal(oberflaechenDatei('kaputt', ordner), null)
})

test('Eigene Herkunft: lbapp://app und im Entwicklungsstand der Server', () => {
  assert.equal(eigeneHerkunft('lbapp://app'), true)
  assert.equal(eigeneHerkunft('lbapp://app/index.html'), true)
  assert.equal(eigeneHerkunft('lbapp://fremd'), false)
  assert.equal(eigeneHerkunft('file:///C:/x.html'), false)
  assert.equal(eigeneHerkunft('null'), false)
  assert.equal(eigeneHerkunft(''), false)
  assert.equal(eigeneHerkunft(undefined), false)
  assert.equal(eigeneHerkunft('http://localhost:5173', 'http://localhost:5173/'), true)
  assert.equal(eigeneHerkunft('http://localhost:5173'), false)
  assert.equal(eigeneHerkunft('https://example.org', 'http://localhost:5173'), false)
})
