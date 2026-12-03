import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { githubAdresse, githubErlaubt, istNeuer, neuesteAnkuendigung, nextcloudUpdateOrte, nextcloudWurzeln, pruefeAnkuendigung, rueckmeldungOrdner, updateOrte } from '../src/main/aktualisierungDaten.ts'

const gut = { version: '0.10.2', datei: 'Laborbuch-Setup-0.10.2.exe', groesse: 121_000_000, sha512: 'ab'.repeat(64) }

test('Ankündigung eines Updates: nur vollständig und mit passendem Dateinamen', () => {
  assert.deepEqual(pruefeAnkuendigung(gut), gut)
  assert.equal(pruefeAnkuendigung({ ...gut, datei: 'Laborbuch-Setup-0.10.3.exe' }), null)
  assert.equal(pruefeAnkuendigung({ ...gut, datei: '..\\\\boese.exe' }), null)
  assert.equal(pruefeAnkuendigung({ ...gut, version: '0.10' }), null)
  assert.equal(pruefeAnkuendigung({ ...gut, sha512: 'AB'.repeat(64) }), null)
  assert.equal(pruefeAnkuendigung({ ...gut, groesse: 12 }), null)
  assert.equal(pruefeAnkuendigung(null), null)
  assert.equal(pruefeAnkuendigung('kaputt'), null)
})

test('Versionen vergleichen', () => {
  assert.ok(istNeuer('0.10.2', '0.10.1'))
  assert.ok(istNeuer('0.10.0', '0.9.9'))
  assert.ok(istNeuer('1.0.0', '0.99.99'))
  assert.ok(!istNeuer('0.10.1', '0.10.1'))
  assert.ok(!istNeuer('0.9.0', '0.10.0'))
})

test('Orte der Updates: eigenes Laborbuch, dann OneDrive\\Laborbuch-Updates; im Test nur der angegebene Ordner', () => {
  const v = path.join('C:', 'Nutzer', 'Claude')
  const od = path.join('C:', 'Nutzer', 'OneDrive')
  assert.deepEqual(updateOrte(v, { OneDrive: od, OneDriveConsumer: od.toUpperCase() }), [path.join(v, 'Laborbuch', '_Werkzeuge', 'Desktop-App'), path.join(od, 'Laborbuch-Updates')])
  assert.deepEqual(updateOrte(null, {}), [])
  assert.deepEqual(updateOrte(v, { LABORBUCH_UPDATE_ORDNER: path.join('X:', 'test'), OneDrive: od }), [path.join('X:', 'test')])
})

test('Nextcloud: abgeglichene Ordner aus nextcloud.cfg, darin Laborbuch-Updates direkt oder eine Ebene tiefer', () => {
  const cfg = ['[Accounts]', '0\\url=https://cloud.example.org', '0\\Folders\\1\\localPath=C:/Nutzer/Nextcloud/', '0\\FoldersWithPlaceholders\\2\\localPath=D:/Wolke/', '0\\Folders\\1\\targetPath=/'].join('\r\n')
  assert.deepEqual(nextcloudWurzeln(cfg), ['C:\\Nutzer\\Nextcloud', 'D:\\Wolke'])
  const w = path.join('C:', 'Nutzer', 'Nextcloud')
  const inhalt: Record<string, string[]> = { [w]: ['Claude', 'Shared', '.sync', 'Laborbuch-Updates'] }
  const da = new Set([path.join(w, 'Shared', 'Laborbuch-Updates'), path.join(w, 'Laborbuch-Updates')])
  const liste = (o: string) => {
    if (!inhalt[o]) throw new Error('gibt es nicht')
    return inhalt[o]
  }
  assert.deepEqual(nextcloudUpdateOrte([w, path.join('D:', 'Wolke')], liste, (p) => da.has(p)), [path.join(w, 'Laborbuch-Updates'), path.join(w, 'Shared', 'Laborbuch-Updates')])
  // nach OneDrive, doppelte nur einmal
  const od = path.join('C:', 'Nutzer', 'OneDrive')
  assert.deepEqual(updateOrte(null, { OneDrive: od }, [path.join(w, 'Laborbuch-Updates'), path.join(w, 'laborbuch-updates')]), [path.join(od, 'Laborbuch-Updates'), path.join(w, 'Laborbuch-Updates')])
})

test('Neueste Ankündigung aus mehreren Orten; bei gleicher Version der erste', () => {
  const a = (version: string) => ({ ...gut, version, datei: `Laborbuch-Setup-${version}.exe` })
  const je: Record<string, ReturnType<typeof a> | null> = { nc: a('0.36.0'), od: a('0.37.0'), leer: null }
  assert.equal(neuesteAnkuendigung(['nc', 'od', 'leer'], (o) => je[o])?.ort, 'od')
  je.od = a('0.36.0')
  assert.equal(neuesteAnkuendigung(['nc', 'od'], (o) => je[o])?.ort, 'nc')
  assert.equal(neuesteAnkuendigung(['leer'], (o) => je[o]), null)
})

test('Rückmeldungen nur mit Ordner Rückmeldungen und nicht, wer selbst veröffentlicht', () => {
  const v = path.join('C:', 'Nutzer', 'Claude')
  const od = path.join('C:', 'Nutzer', 'OneDrive', 'Laborbuch-Updates')
  const da = new Set([path.join(od, 'Rückmeldungen')])
  assert.equal(rueckmeldungOrdner(v, [path.join(v, 'Laborbuch', '_Werkzeuge', 'Desktop-App'), od], (p) => da.has(p)), path.join(od, 'Rückmeldungen'))
  // Entwickler: Ankündigung im eigenen Laborbuch, also kein Knopf, auch wenn der geteilte Ordner da ist
  da.add(path.join(v, 'Laborbuch', '_Werkzeuge', 'Desktop-App', 'aktualisierung.json'))
  assert.equal(rueckmeldungOrdner(v, [od], (p) => da.has(p)), null)
  assert.equal(rueckmeldungOrdner(null, [path.join('C:', 'leer')], () => false), null)
})

test('Updates von GitHub: feste Adressen, nur in der installierten App, abschaltbar (02.12.2026)', () => {
  assert.equal(githubAdresse({ ankuendigung: true }, 'jemand/labbook'), 'https://github.com/jemand/labbook/releases/latest/download/aktualisierung.json')
  assert.equal(githubAdresse({ version: '1.0.0', datei: 'Laborbuch-Setup-1.0.0.exe' }, 'jemand/labbook'), 'https://github.com/jemand/labbook/releases/download/v1.0.0/Laborbuch-Setup-1.0.0.exe')
  assert.equal(githubErlaubt(true, {}, undefined), true)
  assert.equal(githubErlaubt(true, {}, false), false)
  assert.equal(githubErlaubt(false, {}, undefined), false)
  assert.equal(githubErlaubt(true, { LABORBUCH_VAULT: 'C:\\Test' }, undefined), false)
  assert.equal(githubErlaubt(true, { LABORBUCH_UPDATE_ORDNER: 'C:\\Updates' }, undefined), false)
  // Test gegen einen lokalen Server
  assert.equal(githubAdresse({ ankuendigung: true }, 'jemand/labbook', 'http://127.0.0.1:8123/'), 'http://127.0.0.1:8123/releases/latest/download/aktualisierung.json')
  assert.equal(githubErlaubt(false, { LABORBUCH_UPDATE_QUELLE: 'http://127.0.0.1:8123', LABORBUCH_VAULT: 'C:\\Test' }, undefined), true)
})
