// Notizbuch mit Claude (16.11.2026): eigenes Gespräch je Seite, Zusammenführen bei Änderungen von außen, Speichern mit
// Prüfsumme, Werkzeuge notizbuch_lesen, notizbuch_zeichnen, notizbuch_aendern
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { basisVon, gueltigerSchluessel, nbAusSchluessel, nbSchluessel, reiterSchluessel } from '../src/shared/chatSchluessel.ts'
import { fuehreZusammen, kasten, type NbObjekt, type Notizbuch } from '../src/shared/notizbuch.ts'
import { NotizbuchAblage, standVon } from '../src/main/notizbuchAblage.ts'
import { notizbuchAusPfad } from '../src/main/beobachter.ts'
import { bildGroesse, notizbuchWerkzeuge, svgGroesse } from '../src/main/notizbuchWerkzeuge.ts'
import { antwortText } from '../src/main/werkzeuge.ts'

test('Notizbuch-Gespräch: Schlüssel aus dem Namen, eindeutig zurück, als Dateiname brauchbar', () => {
  assert.equal(nbSchluessel('Projekt X - Sektion D'), '_nb_Projekt_X_-_Sektion_D')
  for (const n of ['Projekt X - Sektion D', 'A_B', 'A B', 'Ideen~2', 'Größe (neu) & 50%', 'x.']) {
    const k = nbSchluessel(n)
    assert.equal(nbAusSchluessel(k), n, n)
    assert.ok(gueltigerSchluessel(k), k)
    assert.ok(!/[\\/:*?"<>|\s]/.test(k), k)
    // weiterer Reiter: Basis bleibt die Seite
    assert.equal(basisVon(reiterSchluessel(k, 2)), k)
  }
  assert.notEqual(nbSchluessel('A_B'), nbSchluessel('A B'))
  assert.equal(nbAusSchluessel('ST201'), null)
  assert.equal(nbAusSchluessel('_nb_a b'), null)
  assert.equal(nbAusSchluessel('_nb_%ZZ'), null)
  assert.ok(!gueltigerSchluessel('_nb_a/b'))
  assert.equal(notizbuchAusPfad('_Notizbuch\\Projekt X - Sektion D.canvas'), 'Projekt X - Sektion D')
  assert.equal(notizbuchAusPfad('_Notizbuch/Seite/Bild.png'), undefined)
  assert.equal(notizbuchAusPfad('_Notizbuch/Seite.canvas.12.tmp'), undefined)
  assert.equal(notizbuchAusPfad('ST201/ST201.md'), undefined)
})

const z = (id: string, text: string, x = 0): NbObjekt => ({ id, art: 'notiz', x, y: 0, b: 200, h: 100, text })
const nb = (...objekte: NbObjekt[]): Notizbuch => ({ version: 1, objekte })

test('Zusammenführen: je Objekt die Seite, die geändert hat; beide geändert: die Oberfläche', () => {
  const basis = nb(z('a', 'A'), z('b', 'B'), z('c', 'C'), z('d', 'D'))
  // hier: a geändert, d gelöscht, e neu; dort (Claude): b geändert, c gelöscht, f neu, a auch geändert
  const lokal = nb(z('a', 'A hier'), z('b', 'B'), z('c', 'C'), z('e', 'E'))
  const fremd = nb(z('a', 'A dort'), z('b', 'B dort'), z('d', 'D'), z('f', 'F'))
  const r = fuehreZusammen(basis, lokal, fremd)
  assert.deepEqual(
    r.objekte.map((o) => [o.id, o.art === 'notiz' ? o.text : '']),
    [
      ['a', 'A hier'],
      ['b', 'B dort'],
      ['e', 'E'],
      ['f', 'F']
    ]
  )
  // hier gelöscht, dort geändert: bleibt mit der Änderung; dort gelöscht, hier geändert: bleibt
  assert.deepEqual(fuehreZusammen(nb(z('a', 'A')), nb(), nb(z('a', 'A dort'))).objekte, [z('a', 'A dort')])
  assert.deepEqual(fuehreZusammen(nb(z('a', 'A')), nb(z('a', 'A hier')), nb()).objekte, [z('a', 'A hier')])
  // nichts hier geändert: genau die fremde Fassung (auch Projekt)
  const f2 = { ...nb(z('a', 'neu'), z('x', 'X')), projekt: 'P' }
  assert.deepEqual(fuehreZusammen(basis, basis, f2), f2)
  // Schlüsselreihenfolge spielt keine Rolle
  const umgestellt = { text: 'A', h: 100, b: 200, y: 0, x: 0, art: 'notiz', id: 'a' } as NbObjekt
  assert.deepEqual(fuehreZusammen(nb(z('a', 'A')), nb(umgestellt), nb(z('a', 'A dort'))).objekte, [z('a', 'A dort')])
})

let wurzel = ''
const vault = () => wurzel
test.before(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbnb-'))
  fs.mkdirSync(path.join(wurzel, 'Laborbuch', 'ST250'), { recursive: true })
  fs.writeFileSync(path.join(wurzel, 'Laborbuch', 'ST250', 'ST250.md'), '---\nnr: ST250\n---\n')
})
test.after(() => fs.rmSync(wurzel, { recursive: true, force: true }))

test('Ablage: schreiben mit Prüfsumme, bei fremder Änderung die neue Fassung zurück; Umbenennen nimmt das Gespräch mit', async () => {
  const a = new NotizbuchAblage(vault())
  assert.ok('name' in (await a.neu('Seite A')))
  const r = await a.lies('Seite A')
  assert.ok(!('fehler' in r))
  const stand = r.stand
  const w1 = await a.schreibe('Seite A', nb(z('a', 'eins')), stand)
  assert.ok('ok' in w1)
  // mit dem alten Stand: nicht geschrieben, die Datei kommt zurück
  const w2 = await a.schreibe('Seite A', nb(z('b', 'zwei')), stand)
  assert.ok('konflikt' in w2 && w2.nb.objekte[0].id === 'a' && w2.stand === (w1 as { stand: string }).stand)
  // ohne Stand wie bisher
  assert.ok('ok' in (await a.schreibe('Seite A', nb(z('b', 'zwei')))))
  assert.equal(standVon('x'), standVon('x'))
  // Gespräch mit zwei Reitern geht beim Umbenennen mit
  const gespraeche = path.join(vault(), 'Laborbuch', 'Eingang', 'Claude')
  fs.mkdirSync(gespraeche, { recursive: true })
  fs.writeFileSync(path.join(gespraeche, `${nbSchluessel('Seite A')}.jsonl`), '{}\n')
  fs.writeFileSync(path.join(gespraeche, `${nbSchluessel('Seite A')}~2.jsonl`), '{}\n')
  fs.writeFileSync(path.join(gespraeche, `${nbSchluessel('Seite AB')}.jsonl`), '{"fremd":1}\n')
  assert.ok('name' in (await a.umbenennen('Seite A', 'Seite C')))
  const da = fs.readdirSync(gespraeche).sort()
  assert.deepEqual(da, [`${nbSchluessel('Seite AB')}.jsonl`, `${nbSchluessel('Seite C')}.jsonl`, `${nbSchluessel('Seite C')}~2.jsonl`].sort())
})

test('Bildgrößen aus SVG von ChemDraw und PNG', () => {
  assert.deepEqual(svgGroesse('<?xml?><svg width="86px" height="65px" viewBox="0 0 86 65">'), { b: 86, h: 65 })
  assert.deepEqual(svgGroesse('<svg viewBox="0 0 120 40">'), { b: 120, h: 40 })
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000001f4000000c8', 'hex')
  assert.deepEqual(bildGroesse(png), { b: 500, h: 200 })
})

test('Werkzeuge: lesen, zeichnen (Lage, ref, Pfeil, Rahmen, Eintragskarte), ändern, löschen', async () => {
  const w = notizbuchWerkzeuge(vault(), () => null)
  const wz = (n: string) => w.find((x) => x.name === n)!
  const a = new NotizbuchAblage(vault())
  await a.neu('Ideen')
  await a.schreibe('Ideen', nb(z('alt', 'von Hand', 100)))

  const liste = antwortText(await wz('notizbuch_lesen').ausfuehren({}))
  assert.match(liste, /„Ideen“/)
  await assert.rejects(wz('notizbuch_lesen').ausfuehren({ name: 'gibts nicht' }), /gibt es nicht.*„Ideen“/)

  const r = antwortText(
    await wz('notizbuch_zeichnen').ausfuehren({
      name: 'ideen', // Groß- und Kleinschreibung egal
      objekte: [
        { art: 'zettel', ref: 'z1', text: 'Route A', farbe: 'blau' },
        { art: 'text', ref: 't1', text: 'Idee', neben: 'z1' },
        { art: 'pfeil', von: 'z1', nach: 't1', text: 'dann' },
        { art: 'form', form: 'ellipse', x: 500, y: 600, fuellung: 'hell' },
        { art: 'rahmen', titel: 'Plan', um: ['z1', 't1'] },
        { art: 'eintrag', ordner: 'ST250', unterhalb: 'alt' }
      ]
    })
  )
  assert.match(r, /hinzugefügt \(6\)/)
  assert.match(r, /Kein Bild/) // ohne App
  let s = await a.lies('Ideen')
  assert.ok(!('fehler' in s))
  const o = s.objekte
  assert.equal(o.length, 7)
  assert.equal(o[0].art, 'rahmen') // hinter allem
  const zettel = o.find((x) => x.art === 'notiz' && x.text === 'Route A')!
  const txt = o.find((x) => x.art === 'text')!
  const alt = o.find((x) => x.id === 'alt')!
  // ohne Lage: in einer Reihe unter dem Vorhandenen; neben: rechts daneben; unterhalb: darunter
  assert.ok(kasten(zettel).y >= kasten(alt).y + kasten(alt).h)
  assert.equal(kasten(txt).x, kasten(zettel).x + kasten(zettel).b + 40)
  // unterhalb: links bündig darunter; liegt dort schon etwas (hier der neue Zettel), weiter nach unten
  const karte = o.find((x) => x.art === 'eintrag')!
  assert.equal(kasten(karte).x, kasten(alt).x)
  assert.equal(kasten(karte).y, kasten(zettel).y + kasten(zettel).h + 30)
  assert.ok(o.every((x) => x.id === 'alt' || ('claude' in x && x.claude === true)))
  assert.equal(zettel.art === 'notiz' && zettel.farbe, '#dfe7ff')
  const pfeil = o.find((x) => x.art === 'pfeil')!
  assert.ok(pfeil.art === 'pfeil' && pfeil.von === zettel.id && pfeil.nach === txt.id && pfeil.punkte.some((p) => p !== 0))
  const rahmen = o[0]
  assert.ok(kasten(rahmen).x < kasten(zettel).x && kasten(rahmen).x + kasten(rahmen).b > kasten(txt).x + kasten(txt).b)

  // Fehler ändern nichts
  await assert.rejects(wz('notizbuch_zeichnen').ausfuehren({ name: 'Ideen', objekte: [{ art: 'text', text: 'x' }, { art: 'pfeil', von: 'gibts', nach: 'alt' }] }), /von: gibts/)
  await assert.rejects(wz('notizbuch_zeichnen').ausfuehren({ name: 'Ideen', objekte: [{ art: 'eintrag', ordner: 'ST299' }] }), /ST299 gibt es nicht/)
  await assert.rejects(wz('notizbuch_zeichnen').ausfuehren({ name: 'Ideen', objekte: [{ art: 'kreis' }] }), /art kreis/)
  s = await a.lies('Ideen')
  assert.ok(!('fehler' in s) && s.objekte.length === 7)

  // lesen: eine Zeile je Objekt, Rahmen mit Inhalt
  const gelesen = antwortText(await wz('notizbuch_lesen').ausfuehren({ name: 'Ideen' }))
  assert.match(gelesen, new RegExp(`${zettel.id} zettel x=\\d+ y=\\d+ b=220 h=130 blau: „Route A“ · von Claude`))
  assert.match(gelesen, new RegExp(`rahmen .*„Plan“, darin .*${zettel.id}`))
  assert.match(gelesen, new RegExp(`${pfeil.id} pfeil von ${zettel.id} nach ${txt.id} „dann“`))

  // ändern: verschieben (Pfeil dockt neu an), Text, Farbe; löschen
  const vorher = pfeil.art === 'pfeil' ? pfeil.punkte : null
  const g = antwortText(
    await wz('notizbuch_aendern').ausfuehren({
      name: 'Ideen',
      aenderungen: [
        { id: txt.id, dx: 300, text: 'Idee 2' },
        { id: zettel.id, farbe: 'gelb' },
        { id: 'alt', loeschen: true }
      ]
    })
  )
  assert.match(g, /gelöscht: alt zettel/)
  s = await a.lies('Ideen')
  assert.ok(!('fehler' in s))
  const t2 = s.objekte.find((x) => x.id === txt.id)!
  assert.ok(t2.art === 'text' && t2.text === 'Idee 2' && kasten(t2).x === kasten(txt).x + 300)
  const p2 = s.objekte.find((x) => x.id === pfeil.id)!
  assert.ok(p2.art === 'pfeil' && JSON.stringify(p2.punkte) !== JSON.stringify(vorher))
  assert.ok(!s.objekte.some((x) => x.id === 'alt'))
  await assert.rejects(wz('notizbuch_aendern').ausfuehren({ name: 'Ideen', aenderungen: [{ id: rahmen.id, groesse: 20 }] }), /groesse gibt es nur/)
  await assert.rejects(wz('notizbuch_aendern').ausfuehren({ name: 'Ideen', aenderungen: [{ id: 'weg', x: 1 }] }), /weg gibt es auf der Seite nicht/)
})
