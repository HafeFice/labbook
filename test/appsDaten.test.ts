import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appName, artFuer, besterName, lcmsFormate, messformat, exeAusBefehl, istFachprogramm, neueId, pruefeApps, pruefeStandard, regWert } from '../src/main/appsDaten.ts'

test('Registry: Wert aus reg query, Programm aus dem Öffnen-Befehl', () => {
  const ausgabe = '\r\nHKEY_CLASSES_ROOT\\Erfunden.Dokument\\shell\\open\\command\r\n    (Standard)    REG_SZ    "C:\\Programme\\Erfunden\\Zeichner.exe" "%1"\r\n\r\n'
  assert.equal(regWert(ausgabe), '"C:\\Programme\\Erfunden\\Zeichner.exe" "%1"')
  assert.equal(regWert('    ProgId    REG_EXPAND_SZ    Erfunden.Spektrum\r\n'), 'Erfunden.Spektrum')
  assert.equal(regWert('FEHLER: Der Schlüssel wurde nicht gefunden.'), null)
  assert.equal(exeAusBefehl('"C:\\Programme\\Erfunden\\Zeichner.exe" "%1"'), 'C:\\Programme\\Erfunden\\Zeichner.exe')
  assert.equal(exeAusBefehl('C:\\Werkzeuge\\nmr.exe /open "%1"'), 'C:\\Werkzeuge\\nmr.exe')
  assert.equal(exeAusBefehl('"%ProgramFiles%\\Erfunden\\ms.exe" %1', { PROGRAMFILES: 'C:\\Program Files' }), 'C:\\Program Files\\Erfunden\\ms.exe')
  assert.equal(exeAusBefehl('rundll32.exe shell32.dll,OpenAs_RunDLL %1'), 'rundll32.exe')
  assert.equal(exeAusBefehl('"C:\\Skripte\\start.bat" "%1"'), null)
})

test('Vorschläge: Texteditoren und Browser sind keine Fachprogramme', () => {
  assert.ok(istFachprogramm('C:\\Programme\\Erfunden\\Zeichner.exe'))
  assert.ok(!istFachprogramm('C:\\Windows\\notepad.exe'))
  assert.ok(!istFachprogramm('C:\\Programme\\Notepad++\\notepad++.exe'))
  assert.ok(!istFachprogramm('C:\\Windows\\System32\\rundll32.exe'))
  assert.ok(!istFachprogramm('C:\\Programme\\Erfunden\\start.bat'))
  assert.equal(appName('C:\\Programme\\Erfunden\\ChemZeichner.exe'), 'ChemZeichner')
})

test('Programmname aus den Versionsangaben, sonst aus dem Dateinamen', () => {
  assert.equal(besterName('FreeStyle', 'FreeStyle™ 1.8', 'C:\\X\\ThermoFisher.FreeStyle.App.exe'), 'FreeStyle')
  assert.equal(besterName('', 'Zeichner® 3', 'C:\\X\\z.exe'), 'Zeichner 3')
  assert.equal(besterName('Betriebssystem Microsoft® Windows®', 'Editor', 'C:\\Windows\\notepad.exe'), 'Editor')
  assert.equal(besterName(null, null, 'C:\\X\\Spektren.exe'), 'Spektren')
  assert.equal(besterName('Ein sehr langer Produktname, der nicht in ein Menü passt', '', 'C:\\X\\Lang.exe'), 'Lang')
})

test('Gespeicherte Programme: nur vollständige, Standard nur für passende Art', () => {
  const apps = pruefeApps([
    { id: 'zeichner', name: 'Zeichner', exe: 'C:\\X\\Zeichner.exe', art: 'struktur', format: 'rxn' },
    { id: 'zeichner', name: 'doppelt', exe: 'C:\\X\\Y.exe', art: 'struktur' },
    { id: 'nmr', exe: 'C:\\X\\Spektren.exe', art: 'nmr', format: 'svg', chemdraw: 'ja' },
    { id: 'Böse Id', exe: 'C:\\X\\Z.exe', art: 'nmr' },
    { id: 'skript', exe: 'C:\\X\\start.bat', art: 'lcms' },
    { id: 'falsch', exe: 'C:\\X\\Z.exe', art: 'kaffee' },
    null
  ])
  assert.deepEqual(apps, [
    { id: 'zeichner', name: 'Zeichner', exe: 'C:\\X\\Zeichner.exe', art: 'struktur', format: 'rxn' },
    { id: 'nmr', name: 'Spektren', exe: 'C:\\X\\Spektren.exe', art: 'nmr' }
  ])
  assert.deepEqual(pruefeApps('kaputt'), [])
  // Peptide wählen unter den Zeichenprogrammen; ein NMR-Programm passt nicht zum Zeichnen
  assert.equal(artFuer('peptid'), 'struktur')
  assert.deepEqual(pruefeStandard({ struktur: 'zeichner', peptid: 'zeichner', nmr: 'zeichner', lcms: 'gibtsnicht' }, apps), { struktur: 'zeichner', peptid: 'zeichner' })
  assert.deepEqual(pruefeStandard({ nmr: 'nmr' }, apps), { nmr: 'nmr' })
  assert.deepEqual(pruefeStandard(null, apps), {})
})

test('Neue id aus dem Namen, eindeutig', () => {
  assert.equal(neueId('ChemDraw', []), 'chemdraw')
  assert.equal(neueId('ChemDraw', ['chemdraw']), 'chemdraw-2')
  assert.equal(neueId('ChemDraw', ['chemdraw', 'chemdraw-2']), 'chemdraw-3')
  assert.equal(neueId('Spektren Übersicht 3', []), 'spektren-ubersicht-3')
  assert.equal(neueId('***', []), 'programm')
})

test('LC-MS-Programme: bekannte Formate je Hersteller, Format einer Messung', () => {
  assert.deepEqual(lcmsFormate('FreeStyle', 'C:\\Program Files\\Thermo\\FreeStyle\\ThermoFisher.FreeStyle.App.exe'), ['.raw'])
  assert.deepEqual(lcmsFormate('Qualitative Analysis', 'C:\\Program Files\\Agilent\\MassHunter\\Qual.exe'), ['.d'])
  assert.equal(lcmsFormate('Spektren', 'C:\\X\\Spektren.exe'), null)
  assert.equal(messformat('C:\\Temp\\laborbuch-lcms\\Lauf\\002-P1-D1-AB100 A 1h.D'), '.d')
  assert.equal(messformat('C:\\MS Data\\AB100.raw'), '.raw')
  assert.equal(messformat('C:\\MS Data\\AB100.D\\'), '.d')
})
