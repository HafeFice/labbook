// Notizbuch: Speicherformat (JSON Canvas mit vollständigem Modell), Kästen, Pfeile, Ablage
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { alsCanvas, andocken, ausCanvas, formPfad, gueltigerName, kasten, mitFormat, NB_FORMEN, saubereHtml, verschoben, type Notizbuch } from '../src/shared/notizbuch.ts'
import { NotizbuchAblage } from '../src/main/notizbuchAblage.ts'
import { Schreibzugriff } from '../src/main/schreibzugriff.ts'

const nb: Notizbuch = {
  version: 1,
  objekte: [
    { id: 'a', art: 'notiz', x: 0, y: 0, b: 200, h: 100, text: 'Idee' },
    { id: 'b', art: 'eintrag', x: 400, y: 0, b: 250, h: 150, ordner: 'ST250' },
    { id: 'c', art: 'strich', punkte: [10, 10, 20, 30, 40, 20], farbe: '#2b4fd6', breite: 2 },
    { id: 'd', art: 'pfeil', punkte: [0, 0, 0, 0], von: 'a', nach: 'b', farbe: '#16202c' },
    { id: 'e', art: 'rahmen', x: -20, y: -40, b: 700, h: 300, titel: 'Route A' }
  ]
}

test('JSON Canvas: Obsidian sieht Text, Einträge, Rahmen und Verbinder; die App liest ihr ganzes Modell zurück', () => {
  const d = JSON.parse(alsCanvas(nb))
  assert.deepEqual(d.nodes.map((n: { type: string }) => n.type), ['text', 'file', 'group'])
  assert.equal(d.nodes[1].file, 'Laborbuch/ST250/ST250.md')
  assert.deepEqual(d.edges, [{ id: 'd', fromNode: 'a', toNode: 'b', toEnd: 'arrow' }])
  assert.deepEqual(ausCanvas(alsCanvas(nb)), nb)
  // in Obsidian angelegt (ohne laborbuch): aus nodes und edges
  const o = ausCanvas(JSON.stringify({ nodes: [{ id: 'x', type: 'text', x: 1, y: 2, width: 3, height: 4, text: 'Hallo' }, { id: 'y', type: 'file', x: 0, y: 0, width: 10, height: 10, file: 'Laborbuch/ST251/ST251.md' }], edges: [{ id: 'k', fromNode: 'x', toNode: 'y' }] }))
  assert.deepEqual(o.objekte.map((x) => x.art), ['text', 'eintrag', 'pfeil'])
  assert.deepEqual(ausCanvas('kaputt').objekte, [])
})

test('Kästen, Verschieben, Pfeil am Rand der Objekte, Namen', () => {
  assert.deepEqual(kasten(nb.objekte[2]), { x: 9, y: 9, b: 32, h: 22 })
  assert.deepEqual((verschoben(nb.objekte[2], 5, -5) as { punkte: number[] }).punkte, [15, 5, 25, 25, 45, 15])
  const [x1, , x2] = andocken(nb.objekte[3] as never, nb.objekte)
  assert.ok(x1 > 200 && x1 < 210, String(x1)) // rechter Rand der Notiz
  assert.ok(x2 > 390 && x2 < 400, String(x2)) // linker Rand der Karte
  assert.equal(gueltigerName(' Ideen  A '), 'Ideen A')
  assert.equal(gueltigerName('a/b'), null)
  assert.equal(gueltigerName('.x'), null)
})

test('Ablage: anlegen, schreiben, lesen, Datei ablegen, umbenennen (Pfade gehen mit), löschen in den Papierkorb', async () => {
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'lbnb-'))
  try {
    const a = new NotizbuchAblage(vault)
    assert.deepEqual(await a.neu('Ideen', 'Projekt A'), { name: 'Ideen' })
    assert.match(String((await a.neu('Ideen') as { fehler: string }).fehler), /gibt es schon/)
    const d = await a.legeAb('Ideen', 'Foto.png', new Uint8Array([1, 2, 3]))
    assert.ok(!('fehler' in d))
    if ('fehler' in d) return
    assert.equal(d.pfad, 'Laborbuch/_Notizbuch/Ideen/Foto.png')
    assert.equal((await a.legeAb('Ideen', 'Foto.png', new Uint8Array([1])) as { pfad: string }).pfad, 'Laborbuch/_Notizbuch/Ideen/Foto_1.png')
    assert.ok('ok' in (await a.schreibe('Ideen', { version: 1, objekte: [{ id: 'f', art: 'bild', x: 0, y: 0, b: 10, h: 10, datei: d.pfad }], projekt: 'Projekt A' })))
    const l = await a.liste()
    assert.deepEqual(l.map((x) => [x.name, x.projekt]), [['Ideen', 'Projekt A']])
    assert.deepEqual(await a.umbenennen('Ideen', 'Route B'), { name: 'Route B' })
    const nach = await a.lies('Route B')
    assert.ok(!('fehler' in nach))
    if ('fehler' in nach) return
    assert.equal((nach.objekte[0] as { datei: string }).datei, 'Laborbuch/_Notizbuch/Route B/Foto.png')
    assert.ok(fs.existsSync(path.join(vault, 'Laborbuch', '_Notizbuch', 'Route B', 'Foto.png')))
    const weg = await a.loeschen('Route B')
    assert.ok('ok' in weg)
    assert.deepEqual(await a.liste(), [])
    assert.ok(fs.existsSync(path.join(vault, ...(weg as { ziel: string }).ziel.split('/'), 'Route B.canvas')))
  } finally {
    fs.rmSync(vault, { recursive: true, force: true })
  }
})

test('ChemDraw im Notizbuch: zum Bild der Struktur gehört die .cdx im Ordner des Notizbuchs; fremde Pfade nicht', () => {
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'lbnbcd-'))
  try {
    const ordner = path.join(vault, 'Laborbuch', '_Notizbuch', 'Route B')
    fs.mkdirSync(ordner, { recursive: true })
    fs.writeFileSync(path.join(ordner, 'Struktur_1.cdx'), 'x')
    const s = new Schreibzugriff(vault)
    const r = s.strukturZuBild('Laborbuch/_Notizbuch/Route B/Struktur_1.svg')
    assert.ok(r)
    assert.equal(r.cdx, path.join(ordner, 'Struktur_1.cdx'))
    assert.equal(r.svgPfad, 'Laborbuch/_Notizbuch/Route B/Struktur_1.svg')
    assert.equal(s.strukturZuBild('Laborbuch/_Notizbuch/Route B/Bild.svg'), null) // ohne .cdx
    assert.equal(s.strukturZuBild('Laborbuch/_Notizbuch/../Struktur_1.svg'), null)
    assert.equal(s.strukturZuBild('Laborbuch/_Notizbuch/Route B/x/Struktur_1.svg'), null)
  } finally {
    fs.rmSync(vault, { recursive: true, force: true })
  }
})

test('Drehung, Ausschnitt, Linien und formatierter Text: Kasten gedreht, alles kommt aus der Datei zurück', () => {
  const g = kasten({ id: 'g', art: 'bild', x: 0, y: 0, b: 100, h: 50, datei: 'x.png', drehung: 90 })
  assert.deepEqual([g.x, g.y, g.b, g.h].map((v) => Math.round(v)), [25, -25, 50, 100])
  const n: Notizbuch = {
    version: 1,
    objekte: [
      { id: 'a', art: 'notiz', x: 0, y: 0, b: 200, h: 100, text: 'fett', html: '<b>fett</b>', groesse: 18, drehung: -12 },
      { id: 'b', art: 'bild', x: 0, y: 0, b: 80, h: 60, datei: 'x.png', ausschnitt: { l: 0.1, o: 0, r: 0.2, u: 0.05 } },
      { id: 'c', art: 'pfeil', punkte: [0, 0, 50, 0], farbe: '#16202c', breite: 5, strichart: 'gestrichelt', spitze: 'beide' },
      { id: 'd', art: 'form', form: 'gleichgewicht', x: 0, y: 0, b: 60, h: 20, breite: 1.5, fuellung: 'hell' },
      { id: 'e', art: 'rahmen', x: -20, y: -40, b: 400, h: 300, titel: 'Route A', fuellung: true, linie: 'durchgezogen' }
    ]
  }
  assert.deepEqual(ausCanvas(alsCanvas(n)), n)
  // Obsidian bekommt den reinen Text
  assert.equal(JSON.parse(alsCanvas(n)).nodes[0].text, 'fett')
})

test('Formatierter Text: nur Fett, Kursiv, Farbe, Größe und Zeilen bleiben, nichts Ausführbares', () => {
  assert.equal(saubereHtml('a<b>fett</b> <span style="color: #c0392b; background: url(x)">rot</span>'), 'a<b>fett</b> <span style="color: #c0392b">rot</span>')
  assert.equal(saubereHtml('<strong>x</strong><em>y</em><font color="red" size="7">z</font>'), '<b>x</b><i>y</i><span style="color: red">z</span>')
  assert.equal(saubereHtml('<img src=x onerror=alert(1)><script>alert(1)</script><a href="javascript:x">k</a>'), 'k')
  assert.equal(saubereHtml('<span style="font-size: 24px" onclick="x">g</span>'), '<span style="font-size: 24px">g</span>')
  assert.equal(saubereHtml('<div>z<br></div><b>offen'), '<div>z<br></div><b>offen</b>')
  assert.equal(saubereHtml('3 < 4'), '3 &lt; 4')
  assert.equal(saubereHtml('<b style="color: rgb(192, 57, 43);">x</b><div style="color: red">y</div>'), '<b style="color: rgb(192, 57, 43)">x</b><div>y</div>')
  // aus Resten entfernter Tags entsteht kein neues Tag (16.11.2026)
  assert.equal(saubereHtml('<<x>img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)>')
  assert.equal(saubereHtml('<<x>meta http-equiv=refresh>'), '&lt;meta http-equiv=refresh>')
  assert.equal(saubereHtml('<scr<script>x</script>ipt>alert(1)</script>'), 'alert(1)')
  assert.equal(saubereHtml('2 < 3 <i>k'), '2 &lt; 3 <i>k</i>')
  assert.ok(mitFormat('<b>x</b>'))
  assert.ok(!mitFormat('<div>x</div><br>'))
})

test('Formen: jeder Umriss hat einen Pfad, Klammern und Reaktionspfeile sind offen', () => {
  for (const f of NB_FORMEN) {
    const { d } = formPfad(f, 120, 80)
    assert.ok(/^M[-\d.]/.test(d) && !/NaN|undefined/.test(d), f + ': ' + d)
  }
  assert.ok(formPfad('gleichgewicht', 60, 20).offen)
  assert.ok(formPfad('klammer-eckig', 60, 20).offen)
  assert.ok(!formPfad('sechseck', 60, 20).offen)
})

test('Mehrere Objekte gemeinsam vergrößern und drehen (Wunsch vom 27.11.2026)', async () => {
  const { gemeinsamSkaliert, gemeinsamGedreht } = await import('../src/shared/notizbuch.ts')
  const struktur = { id: 's', art: 'struktur' as const, datei: 'a.svg', x: 0, y: 0, b: 40, h: 20 }
  const text = { id: 't', art: 'text' as const, text: 'Box 3', x: 60, y: 0, b: 40, h: 20, groesse: 12 }
  const strich = { id: 'k', art: 'strich' as const, punkte: [0, 40, 100, 40], farbe: '#000', breite: 2 }
  // doppelt so groß um die linke obere Ecke: Lage, Größe und Schrift gehen mit, die Linienstärke bleibt
  assert.deepEqual(gemeinsamSkaliert(struktur, 0, 0, 2), { ...struktur, x: 0, y: 0, b: 80, h: 40 })
  assert.deepEqual(gemeinsamSkaliert(text, 0, 0, 2), { ...text, x: 120, y: 0, b: 80, h: 40, groesse: 24 })
  assert.deepEqual(gemeinsamSkaliert(strich, 0, 0, 2), { ...strich, punkte: [0, 80, 200, 80] })
  // um 90° um (50, 10): die Mitte der Struktur (20, 10) wandert nach (50, -20), sie dreht selbst mit
  const g = gemeinsamGedreht(struktur, 50, 10, 90, true) as typeof struktur & { drehung?: number }
  assert.deepEqual({ x: g.x, y: g.y, d: g.drehung }, { x: 30, y: -30, d: 90 })
  // ein Rahmen (nicht drehbar) wandert nur; einmal ganz herum ist wieder ohne Drehung
  const rahmen = { id: 'r', art: 'rahmen' as const, titel: '', x: 0, y: 0, b: 40, h: 20 }
  assert.equal((gemeinsamGedreht(rahmen, 50, 10, 90, false) as { drehung?: number }).drehung, undefined)
  assert.equal((gemeinsamGedreht(gemeinsamGedreht(struktur, 50, 10, 180, true), 50, 10, 180, true) as { drehung?: number }).drehung, undefined)
  assert.deepEqual(gemeinsamGedreht(strich, 50, 40, 180, false).punkte, [100, 40, 0, 40])
})
