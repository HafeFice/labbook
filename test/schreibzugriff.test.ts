import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { alsAenderungen, dateiname, eingangNummer, entferneProjektAus, fuegeProjektEin, ordneProjekteIn, setzeProjektFarbe, Schreibzugriff } from '../src/main/schreibzugriff.ts'
import { gleich } from '../src/shared/aenderungen.ts'
import type { Aenderung, Eintrag } from '../src/shared/typen'

// Wegwerf-Laborbuch mit erfundener Projektliste, wie sie das Obsidian-Modul anlegt
let vault = ''
let s: Schreibzugriff
before(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'lbvault-'))
  fs.mkdirSync(path.join(vault, 'Laborbuch'))
  fs.mkdirSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch'), { recursive: true })
  fs.writeFileSync(
    path.join(vault, '.obsidian', 'plugins', 'laborbuch', 'data.json'),
    JSON.stringify({ projekte: [{ name: 'Projekt A', farbe: '#643779' }], letzteNummer: 199 })
  )
  // mit eingestelltem Kürzel wie nach der Einrichtung (ohne gibt es seit 19.11.2026 keinen Vorschlag)
  s = new Schreibzugriff(vault, () => 'ST')
})
after(() => fs.rmSync(vault, { recursive: true, force: true }))

const datei = (nr: string) => path.join(vault, 'Laborbuch', nr, `${nr}.md`)
const stoff = (name: string, rest: Record<string, unknown> = {}) => ({ name, rolle: 'edukt', ...rest })

async function speichereOk(nr: string, e: Eintrag, ops: Aenderung[]) {
  const r = await s.speichere(nr, e.stempel, ops)
  if (!r.ok) assert.fail(JSON.stringify(r))
  return r
}

test('Vergleich von YAML-Werten', () => {
  assert.ok(gleich({ a: [1, '2', { b: null }] }, { a: [1, '2', { b: null }] }))
  assert.ok(!gleich({ a: 1 }, { a: 1, b: undefined }))
  assert.ok(!gleich([1], { 0: 1 }))
  assert.ok(!gleich('1', 1))
})

test('Nummernvorschlag, neuer Eintrag, doppelte Nummer abgelehnt', async () => {
  assert.equal(s.naechsteNummer(), 'ST200')
  assert.deepEqual(await s.neu({ nr: 'ST200', datum: '2026-10-22', projekt: 'Projekt A', titel: 'Testansatz' }), { ordner: 'ST200' })
  assert.ok(fs.existsSync(path.join(vault, 'Laborbuch', 'ST200', 'Dateien')))
  assert.equal(s.naechsteNummer(), 'ST201')
  assert.match(String((await s.neu({ nr: 'ST200', datum: '2026-10-22', projekt: 'Projekt A', titel: 'x' }) as { fehler: string }).fehler), /gibt es schon/)
  // auch in anderer Schreibweise doppelt (Windows unterscheidet nicht)
  assert.match(String((await s.neu({ nr: 'st200', datum: '2026-10-22', projekt: 'Projekt A', titel: 'x' }) as { fehler: string }).fehler), /gibt es schon/)
  // Nummern sind frei, aber gültige Ordnernamen
  const { gueltigeNummer } = await import('../src/main/laborbuch.ts')
  for (const ja of ['TEST', 'ST201', 'STY_001', 'Probe-3', 'Übung1']) assert.ok(gueltigeNummer(ja), ja)
  for (const nein of ['ST 201', 'a/b', '..', '.versteckt', 'CON', 'nul.txt', 'ende.', '']) assert.ok(!gueltigeNummer(nein), nein)
  assert.match(String((await s.neu({ nr: 'AB2 01', datum: '22.10.2026', projekt: '', titel: 'x' }) as { fehler: string }).fehler), /Nummer.*Datum.*Projekt/)
})

test('Laden, Speichern, Zusammenführen und Konflikt mit "meine Werte übernehmen"', async () => {
  const e = (await s.lade('ST200')) as Eintrag
  assert.equal(e.nr, 'ST200')
  assert.equal(e.felder.format, 2)
  assert.deepEqual(e.konfliktkopien, [])

  // erste Zeile eintragen
  const r1 = await speichereOk('ST200', e, [{ art: 'haengeAn', pfad: ['ansaetze', 0, 'stoffe'], wert: stoff('Benzoesäure', { bezug: true, mw: '122.12', menge_mg: '122.1' }) }])
  assert.ok(r1.ok)
  const e1 = r1.eintrag

  // am anderen Rechner wird der Titel geändert; hier die Menge: wird zusammengeführt
  fs.writeFileSync(datei('ST200'), fs.readFileSync(datei('ST200'), 'utf8').replace('titel: "Testansatz"', 'titel: "Testansatz, Desktop"'))
  const r2 = await speichereOk('ST200', e1, [{ art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 0, 'menge_mg'], wert: '120.0' }])
  assert.ok(r2.ok && r2.zusammengefuehrt)
  assert.equal(r2.eintrag.titel, 'Testansatz, Desktop')

  // am anderen Rechner wird dieselbe Menge geändert: Konflikt, nichts geschrieben
  fs.writeFileSync(datei('ST200'), fs.readFileSync(datei('ST200'), 'utf8').replace('menge_mg: "120.0"', 'menge_mg: "119.5"'))
  const ops: Aenderung[] = [{ art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 0, 'menge_mg'], wert: '121.0' }]
  const r3 = await s.speichere('ST200', r2.eintrag.stempel, ops)
  assert.equal(r3.ok, false)
  assert.ok(!r3.ok && 'konflikte' in r3)
  if (!r3.ok && 'konflikte' in r3) {
    assert.deepEqual(r3.konflikte, [{ pfad: ['ansaetze', 0, 'stoffe', 0, 'menge_mg'], art: 'wert', vorher: '120.0', jetzt: '119.5', meins: '121.0' }])
    assert.match(fs.readFileSync(datei('ST200'), 'utf8'), /menge_mg: "119.5"/)
    // Der Nutzer entscheidet sich für seine Werte: dieselben Änderungen auf die jetzige Fassung
    const r4 = await s.speichere('ST200', r3.eintrag.stempel, ops)
    assert.ok(r4.ok)
    assert.match(fs.readFileSync(datei('ST200'), 'utf8'), /menge_mg: "121.0"/)
  }
})

test('Ungültige Anfragen werden abgelehnt, ohne etwas zu ändern', async () => {
  const e = (await s.lade('ST200')) as Eintrag
  const vorher = fs.readFileSync(datei('ST200'), 'utf8')
  for (const [ordner, stempel, ops] of [
    ['..\\Laborbuch', e.stempel, []],
    ['ST200', { sha256: 'kaputt' }, []],
    ['ST200', e.stempel, [{ art: 'setze', pfad: ['__proto__', 'x'], wert: 1 }]],
    ['ST200', e.stempel, [{ art: 'loesche', pfad: ['titel'] }]],
    ['ST200', e.stempel, 'keine Liste']
  ] as [unknown, unknown, unknown][]) {
    const r = await s.speichere(ordner, stempel, ops)
    assert.ok(!r.ok && 'fehler' in r, JSON.stringify(ordner))
  }
  assert.equal(alsAenderungen([{ art: 'setze', pfad: ['a', -1], wert: 1 }]), null)
  assert.equal(fs.readFileSync(datei('ST200'), 'utf8'), vorher)
})

test('Unbekannte Ausgangsfassung und geänderte Datei: bitte neu laden', async () => {
  const e = (await s.lade('ST200')) as Eintrag
  const fremd = new Schreibzugriff(vault) // wie nach einem Neustart: nichts gemerkt
  fs.writeFileSync(datei('ST200'), fs.readFileSync(datei('ST200'), 'utf8').replace('Testansatz, Desktop', 'Testansatz, Laptop'))
  const r = await fremd.speichere('ST200', e.stempel, [{ art: 'setze', pfad: ['bedingungen'], wert: 'RT' }])
  assert.ok(!r.ok && 'fehler' in r && /neu laden/.test(r.fehler))
})

test('Konfliktkopien werden beim Laden gemeldet, alte Einträge nicht bearbeitet', async () => {
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'ST200', 'ST200 (conflicted copy 2026-10-22 120000).md'), 'x')
  const e = (await s.lade('ST200')) as Eintrag
  assert.deepEqual(e.konfliktkopien, ['ST200 (conflicted copy 2026-10-22 120000).md'])

  fs.mkdirSync(path.join(vault, 'Laborbuch', 'ST350'))
  fs.writeFileSync(datei('ST350'), '---\ntyp: ansatz\nnr: ST350\nedukte:\n  - name: X\n---\n# ST350\n')
  const alt = (await s.lade('ST350')) as Eintrag
  const r = await s.speichere('ST350', alt.stempel, [{ art: 'setze', pfad: ['titel'], wert: 'neu' }])
  assert.ok(!r.ok && 'fehler' in r && /alten Format/.test(r.fehler))
})

test('Beschreibung speichern, zusammenführen und Konflikt melden', async () => {
  const e = (await s.lade('ST200')) as Eintrag
  const alt = ''
  const r1 = await s.speichereBeschreibung('ST200', e.stempel, alt, '- Edukt vorgelegt\n- über Nacht gerührt')
  assert.ok(r1.ok)
  const text = fs.readFileSync(datei('ST200'), 'utf8')
  assert.match(text, /# ST200 · [^\n]*\n\n- Edukt vorgelegt\n- über Nacht gerührt\n\n## Analytik\n/)
  assert.match(text, /\n---\n/, 'Kopf bleibt erhalten')
  // anderswo ein Feld geändert: Text wird trotzdem gespeichert
  const e1 = r1.ok ? r1.eintrag : e
  fs.writeFileSync(datei('ST200'), text.replace('bedingungen: ""', 'bedingungen: "RT"'))
  const r2 = await s.speichereBeschreibung('ST200', e1.stempel, '- Edukt vorgelegt\n- über Nacht gerührt', '- Edukt vorgelegt\n- 16 h gerührt')
  assert.ok(r2.ok && r2.zusammengefuehrt)
  assert.match(fs.readFileSync(datei('ST200'), 'utf8'), /bedingungen: "RT"[\s\S]*- 16 h gerührt/)
  // anderswo dieselbe Beschreibung geändert: nichts geschrieben, jetziger Text kommt zurück
  const vorher = fs.readFileSync(datei('ST200'), 'utf8')
  fs.writeFileSync(datei('ST200'), vorher.replace('- 16 h gerührt', '- 18 h gerührt'))
  const r3 = await s.speichereBeschreibung('ST200', r2.ok ? r2.eintrag.stempel : e.stempel, '- Edukt vorgelegt\n- 16 h gerührt', '- Edukt vorgelegt\n- 20 h gerührt')
  assert.ok(!r3.ok && 'textKonflikt' in r3 && r3.textKonflikt.includes('18 h'))
  assert.match(fs.readFileSync(datei('ST200'), 'utf8'), /18 h gerührt/)
  // anderswo eine andere Zeile geändert: beide Änderungen kommen hinein
  const e4 = (await s.lade('ST200')) as Eintrag
  const basis = '- Edukt vorgelegt\n- 18 h gerührt\n- DC nach 1 h'
  const r4 = await s.speichereBeschreibung('ST200', e4.stempel, '- Edukt vorgelegt\n- 18 h gerührt', basis)
  assert.ok(r4.ok)
  const t4 = fs.readFileSync(datei('ST200'), 'utf8')
  fs.writeFileSync(datei('ST200'), t4.replace('- Edukt vorgelegt', '- Edukt (1.0 g) vorgelegt'))
  const r5 = await s.speichereBeschreibung('ST200', r4.ok ? r4.eintrag.stempel : e.stempel, basis, '- Edukt vorgelegt\n- 18 h gerührt\n- DC nach 1 h und 2 h')
  assert.ok(r5.ok && r5.zusammengefuehrt)
  assert.match(fs.readFileSync(datei('ST200'), 'utf8'), /- Edukt \(1\.0 g\) vorgelegt\n- 18 h gerührt\n- DC nach 1 h und 2 h\n/)
})

test('Text je Zeile zusammenführen: verschiedene Stellen ja, dieselbe Stelle nein', async () => {
  const { fuehreZusammen } = await import('../src/shared/zusammenfuehren.ts')
  const basis = 'a\nb\nc\nd\ne'
  assert.equal(fuehreZusammen(basis, 'a\nB\nc\nd\ne', 'a\nb\nc\nd\nE'), 'a\nB\nc\nd\nE')
  assert.equal(fuehreZusammen(basis, 'a\nb\nc\nd\ne\nf', 'x\na\nb\nc\nd\ne'), 'x\na\nb\nc\nd\ne\nf')
  assert.equal(fuehreZusammen(basis, 'a\nc\nd\ne', 'a\nb\nc\nd\ne'), 'a\nc\nd\ne') // nur hier gelöscht
  assert.equal(fuehreZusammen(basis, 'a\nB\nc\nd\ne', 'a\nB\nc\nd\ne'), 'a\nB\nc\nd\ne') // beide gleich
  assert.equal(fuehreZusammen(basis, 'a\nB\nc\nd\ne', 'a\nX\nc\nd\ne'), null) // dieselbe Zeile
  assert.equal(fuehreZusammen(basis, 'a\nB\nc\nd\ne', 'a\nb\nC\nd\ne'), null) // direkt benachbart: nicht raten
})

test('Liste: Konfliktkopie der Nextcloud im Eintragsordner wird markiert', async () => {
  const { ladeListe } = await import('../src/main/laborbuch.ts')
  // eigener erfundener Eintrag; ST200 hat im Test oben schon eine Kopie bekommen
  fs.mkdirSync(path.join(vault, 'Laborbuch', 'ST260'))
  fs.writeFileSync(datei('ST260'), '---\nformat: 2\ntyp: ansatz\nnr: ST260\n---\n# ST260\n')
  assert.equal(ladeListe(vault).find((e) => e.ordner === 'ST260')?.konflikt, undefined)
  assert.equal(ladeListe(vault).find((e) => e.ordner === 'ST200')?.konflikt, true)
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'ST260', 'ST260 (conflicted copy 2026-10-25 101500).md'), 'andere Fassung')
  assert.equal(ladeListe(vault).find((e) => e.ordner === 'ST260')?.konflikt, true)
  fs.rmSync(path.join(vault, 'Laborbuch', 'ST260'), { recursive: true })
})

test('ChemDraw-Datei eines Ansatzes: vorhandene, neue, nie überschreiben', async () => {
  const dateien = path.join(vault, 'Laborbuch', 'ST200', 'Dateien')
  fs.mkdirSync(dateien, { recursive: true })
  for (const n of fs.readdirSync(dateien)) if (/_Schema/.test(n)) fs.rmSync(path.join(dateien, n))
  // nichts da, Zeichnung als cdx mitgegeben: neue Datei
  const r1 = await s.strukturDatei('ST200', 'A', Buffer.from('CDX-erfunden').toString('base64'), 'chemdraw')
  assert.ok(!('fehler' in r1) && r1.datei === 'Dateien/ST200-A_Schema.cdx' && r1.neu)
  assert.equal(fs.readFileSync(path.join(dateien, 'ST200-A_Schema.cdx'), 'utf8'), 'CDX-erfunden')
  // noch einmal: dieselbe Datei, nichts überschrieben
  const r2 = await s.strukturDatei('ST200', 'A', Buffer.from('anders').toString('base64'), 'chemdraw')
  assert.ok(!('fehler' in r2) && r2.datei === 'Dateien/ST200-A_Schema.cdx' && !r2.neu)
  assert.equal(fs.readFileSync(path.join(dateien, 'ST200-A_Schema.cdx'), 'utf8'), 'CDX-erfunden')
  // inzwischen in Ketcher gezeichnet (.ket neuer): neue Datei daneben, die alte bleibt
  fs.writeFileSync(path.join(dateien, 'ST200-A_Schema.ket'), '{}')
  const r3 = await s.strukturDatei('ST200', 'A', Buffer.from('aus Ketcher').toString('base64'), 'chemdraw')
  assert.ok(!('fehler' in r3) && r3.datei === 'Dateien/ST200-A_Schema_2.cdx' && r3.neu)
  assert.equal(fs.readFileSync(path.join(dateien, 'ST200-A_Schema.cdx'), 'utf8'), 'CDX-erfunden')
  // gleich noch einmal öffnen: dieselbe neue Datei, keine dritte
  const r3b = await s.strukturDatei('ST200', 'A', Buffer.from('aus Ketcher').toString('base64'), 'chemdraw')
  assert.ok(!('fehler' in r3b) && r3b.datei === 'Dateien/ST200-A_Schema_2.cdx' && !r3b.neu)
  // ohne Zeichnung: leeres ChemDraw-Dokument
  fs.rmSync(path.join(dateien, 'ST200-A_Schema_2.cdx'))
  fs.rmSync(path.join(dateien, 'ST200-A_Schema.cdx'))
  const r4 = await s.strukturDatei('ST200', 'A', null, 'chemdraw')
  assert.ok(!('fehler' in r4) && r4.datei === 'Dateien/ST200-A_Schema.cdxml')
  assert.match(fs.readFileSync(path.join(dateien, 'ST200-A_Schema.cdxml'), 'utf8'), /<CDXML>/)
  assert.ok('fehler' in (await s.strukturDatei('ST200', '../A', null, 'chemdraw')))
  // mit Vorlage in Laborbuch\_Vorlagen: neues leeres Dokument aus der Vorlage (Angewandte geht vor)
  for (const n of fs.readdirSync(dateien)) if (/_Schema/.test(n)) fs.rmSync(path.join(dateien, n))
  const vorlagen = path.join(vault, 'Laborbuch', '_Vorlagen')
  fs.mkdirSync(vorlagen, { recursive: true })
  fs.writeFileSync(path.join(vorlagen, 'ACS.cds'), 'VjCD0100-acs')
  fs.writeFileSync(path.join(vorlagen, 'Angewandte Chemie.cds'), 'VjCD0100-angewandte')
  fs.writeFileSync(path.join(vorlagen, 'kaputt.cds'), 'kein CDX')
  const r5 = await s.strukturDatei('ST200', 'A', null, 'chemdraw')
  assert.ok(!('fehler' in r5) && r5.datei === 'Dateien/ST200-A_Schema.cdx')
  assert.equal(fs.readFileSync(path.join(dateien, 'ST200-A_Schema.cdx'), 'utf8'), 'VjCD0100-angewandte')
  fs.rmSync(vorlagen, { recursive: true })
  for (const n of fs.readdirSync(dateien)) if (/_Schema/.test(n)) fs.rmSync(path.join(dateien, n))
})

test('Datei für ein anderes Zeichenprogramm: im Format des Programms, ChemDraw-Dateien zählen nicht', async () => {
  const dateien = path.join(vault, 'Laborbuch', 'ST200', 'Dateien')
  fs.mkdirSync(dateien, { recursive: true })
  for (const n of fs.readdirSync(dateien)) if (/_Schema/.test(n)) fs.rmSync(path.join(dateien, n))
  fs.writeFileSync(path.join(dateien, 'ST200-A_Schema.cdx'), 'CDX-erfunden')
  // ohne Zeichnung: leeres RXN, die CDX bleibt unberührt
  const r1 = await s.strukturDatei('ST200', 'A', null, 'rxn')
  assert.ok(!('fehler' in r1) && r1.datei === 'Dateien/ST200-A_Schema.rxn' && r1.neu)
  assert.match(fs.readFileSync(path.join(dateien, 'ST200-A_Schema.rxn'), 'utf8'), /^\$RXN\n/)
  assert.equal(fs.readFileSync(path.join(dateien, 'ST200-A_Schema.cdx'), 'utf8'), 'CDX-erfunden')
  // noch einmal: dieselbe Datei, auch wenn jetzt eine Zeichnung mitkommt
  const r2 = await s.strukturDatei('ST200', 'A', '$RXN\nanders\n', 'rxn')
  assert.ok(!('fehler' in r2) && r2.datei === 'Dateien/ST200-A_Schema.rxn' && !r2.neu)
  // nach einer Zeichnung in der App (.ket neuer): neue Datei mit der Zeichnung als Text
  fs.writeFileSync(path.join(dateien, 'ST200-A_Schema.ket'), '{}')
  const r3 = await s.strukturDatei('ST200', 'A', '$RXN\naus der App\n', 'rxn')
  assert.ok(!('fehler' in r3) && r3.datei === 'Dateien/ST200-A_Schema_2.rxn' && r3.neu)
  assert.equal(fs.readFileSync(path.join(dateien, 'ST200-A_Schema_2.rxn'), 'utf8'), '$RXN\naus der App\n')
  // MOL ohne Zeichnung, CDX als base64
  const r4 = await s.strukturDatei('ST200', 'A', null, 'mol')
  assert.ok(!('fehler' in r4) && r4.datei === 'Dateien/ST200-A_Schema.mol')
  assert.match(fs.readFileSync(path.join(dateien, 'ST200-A_Schema.mol'), 'utf8'), /V2000\nM {2}END\n$/)
  const r5 = await s.strukturDatei('ST200', 'B', Buffer.from('binaer').toString('base64'), 'cdx')
  assert.ok(!('fehler' in r5) && r5.datei === 'Dateien/ST200-B_Schema.cdx')
  assert.equal(fs.readFileSync(path.join(dateien, 'ST200-B_Schema.cdx'), 'utf8'), 'binaer')
  for (const n of fs.readdirSync(dateien)) if (/_Schema/.test(n)) fs.rmSync(path.join(dateien, n))
})

test('Eingang: Fotos auflisten, in den Eintrag verschieben, nie überschreiben', async () => {
  assert.deepEqual(await s.eingang(), []) // ohne Ordner Eingang
  const eingang = path.join(vault, 'Laborbuch', 'Eingang')
  fs.mkdirSync(eingang)
  fs.writeFileSync(path.join(eingang, 'IMG_1.jpg'), 'erstes')
  fs.writeFileSync(path.join(eingang, '.IMG_2.jpg.~ab12'), 'lädt noch')
  fs.writeFileSync(path.join(eingang, 'Notiz.txt'), 'kein Bild')
  const liste = await s.eingang()
  assert.deepEqual(liste.map((d) => d.name), ['IMG_1.jpg'])
  assert.equal(liste[0].pfad, 'Laborbuch/Eingang/IMG_1.jpg')
  // gleicher Name liegt schon im Eintrag: neuer Name, das Vorhandene bleibt
  fs.mkdirSync(path.join(vault, 'Laborbuch', 'ST200', 'Dateien'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'ST200', 'Dateien', 'IMG_1.jpg'), 'schon da')
  const r = await s.ausEingang('ST200', 'IMG_1.jpg')
  assert.deepEqual(r, { pfad: 'Laborbuch/ST200/Dateien/IMG_1_2.jpg' })
  assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST200', 'Dateien', 'IMG_1.jpg'), 'utf8'), 'schon da')
  assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST200', 'Dateien', 'IMG_1_2.jpg'), 'utf8'), 'erstes')
  assert.equal(fs.existsSync(path.join(eingang, 'IMG_1.jpg')), false)
  // nur Namen im Eingang, keine Pfade
  assert.ok('fehler' in (await s.ausEingang('ST200', '..\\ST200\\ST200.md')))
  assert.ok('fehler' in (await s.ausEingang('ST200', 'Notiz.txt')))
  assert.ok('fehler' in (await s.ausEingang('ST999', 'IMG_9.jpg')))
  fs.rmSync(eingang, { recursive: true })
})

test('Eingang: Nummer vorn im Namen (Handy-App)', () => {
  assert.equal(eingangNummer('ST200_2026-10-25_143012.jpg'), 'ST200')
  assert.equal(eingangNummer('ST200_2026-10-25_143012_2.jpg'), 'ST200')
  assert.equal(eingangNummer('IMG_20261025_151500.jpg'), null) // Kamera-Apps: keine Ziffer, keine Nummer
  assert.equal(eingangNummer('20261025_151500.jpg'), '20261025') // sieht aus wie eine; eingang() prüft, ob es den Eintrag gibt
  assert.equal(eingangNummer('Foto.jpg'), null)
  assert.equal(eingangNummer('_ST200.jpg'), null)
  assert.equal(eingangNummer('a b1_x.jpg'), null)
})

test('Eingang: Fotos mit Nummer nur im passenden Eintrag, ohne Nummer überall', async () => {
  const eingang = path.join(vault, 'Laborbuch', 'Eingang')
  fs.mkdirSync(eingang)
  fs.mkdirSync(path.join(vault, 'Laborbuch', 'AB012'))
  fs.writeFileSync(datei('AB012'), '---\nnr: AB012\n---\n')
  // erfundene Fotos, minuten: wie alt
  const lege = (name: string, minuten: number) => {
    const p = path.join(eingang, name)
    fs.writeFileSync(p, name)
    const t = new Date(Date.now() - minuten * 60000)
    fs.utimesSync(p, t, t)
  }
  lege('ST200_2026-10-25_143012.jpg', 5)
  lege('ST200_2026-10-25_143012_2.jpg', 4)
  lege('AB012_2026-10-25_150000.jpg', 3)
  lege('PXL_20261025_151600.jpg', 2)
  lege('IMG_20261025_151500.jpg', 1)
  lege('XY999_2026-10-25_090000.jpg', 6) // Nummer ohne Eintrag (z. B. vertippt): wie ohne Nummer
  const namen = async (fuer?: string) => (await s.eingang(fuer)).map((d) => d.name)
  // eigene Fotos vorn, dann die ohne Nummer, jeweils neueste zuerst; die von AB012 fehlen
  assert.deepEqual(await namen('ST200'), [
    'ST200_2026-10-25_143012_2.jpg',
    'ST200_2026-10-25_143012.jpg',
    'IMG_20261025_151500.jpg',
    'PXL_20261025_151600.jpg',
    'XY999_2026-10-25_090000.jpg'
  ])
  assert.deepEqual(await namen('AB012'), ['AB012_2026-10-25_150000.jpg', 'IMG_20261025_151500.jpg', 'PXL_20261025_151600.jpg', 'XY999_2026-10-25_090000.jpg'])
  const st200 = await s.eingang('ST200')
  assert.equal(st200[0].eintrag, 'ST200')
  assert.equal(st200[2].eintrag, undefined)
  assert.equal(st200[4].eintrag, undefined)
  // ohne Eintrag (Einrichtung zählt): alle, neueste zuerst
  assert.deepEqual(await namen(), [
    'IMG_20261025_151500.jpg',
    'PXL_20261025_151600.jpg',
    'AB012_2026-10-25_150000.jpg',
    'ST200_2026-10-25_143012_2.jpg',
    'ST200_2026-10-25_143012.jpg',
    'XY999_2026-10-25_090000.jpg'
  ])
  // Verschieben behält den Namen mit Nummer und Zeit
  assert.deepEqual(await s.ausEingang('ST200', 'ST200_2026-10-25_143012.jpg'), { pfad: 'Laborbuch/ST200/Dateien/ST200_2026-10-25_143012.jpg' })
  assert.deepEqual((await namen('ST200')).slice(0, 2), ['ST200_2026-10-25_143012_2.jpg', 'IMG_20261025_151500.jpg'])
  fs.rmSync(eingang, { recursive: true })
  fs.rmSync(path.join(vault, 'Laborbuch', 'AB012'), { recursive: true })
})

test('Eingang: Notizen vom Handy mit Text, nur beim passenden Eintrag, Datei bleibt als Beleg', async () => {
  const eingang = path.join(vault, 'Laborbuch', 'Eingang')
  fs.mkdirSync(eingang)
  fs.mkdirSync(path.join(vault, 'Laborbuch', 'AB012'))
  fs.writeFileSync(datei('AB012'), '---\nnr: AB012\n---\n')
  const notiz = 'Lösung färbt sich gelb.\nDC: Rf 0,4 (erfunden)'
  fs.writeFileSync(path.join(eingang, 'ST200_2026-10-25_150500.txt'), notiz)
  fs.writeFileSync(path.join(eingang, 'AB012_2026-10-25_150600.txt'), 'andere Notiz')
  fs.writeFileSync(path.join(eingang, 'ST200_2026-10-25_150700.txt'), 'x'.repeat(70 * 1024)) // zu lang, bleibt weg
  const l = await s.eingang('ST200')
  assert.deepEqual(l.map((d) => [d.name, d.text]), [['ST200_2026-10-25_150500.txt', notiz]])
  assert.equal((await s.eingang('AB012'))[0].text, 'andere Notiz')
  // Einsetzen: Text zurück, Datei nach Dateien\, im Eingang weg
  const r = await s.ausEingang('ST200', 'ST200_2026-10-25_150500.txt')
  assert.deepEqual(r, { pfad: 'Laborbuch/ST200/Dateien/ST200_2026-10-25_150500.txt', text: notiz })
  assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST200', 'Dateien', 'ST200_2026-10-25_150500.txt'), 'utf8'), notiz)
  assert.equal(fs.existsSync(path.join(eingang, 'ST200_2026-10-25_150500.txt')), false)
  // eine Notiz mit fremder Nummer geht nicht in diesen Eintrag
  assert.ok('fehler' in (await s.ausEingang('ST200', 'AB012_2026-10-25_150600.txt')))
  assert.ok(fs.existsSync(path.join(eingang, 'AB012_2026-10-25_150600.txt')))
  const lang = await s.ausEingang('ST200', 'ST200_2026-10-25_150700.txt')
  assert.ok('fehler' in lang && /zu lang/.test(lang.fehler))
  // Text ablegen geht nur für Notizen aus dem Eingang, nicht über die normale Ablage
  assert.ok('fehler' in (await s.legeDateiAb('ST200', 'liesmich.txt', new Uint8Array([65]))))
  fs.rmSync(eingang, { recursive: true })
  fs.rmSync(path.join(vault, 'Laborbuch', 'AB012'), { recursive: true })
})

test('Dateien ablegen: eigener oder Fotoname, nie überschreiben, nur Bilder und PDF', async () => {
  const bild = new Uint8Array([137, 80, 78, 71])
  const r1 = await s.legeDateiAb('ST200', 'DC-Platte.png', bild)
  const r2 = await s.legeDateiAb('ST200', 'DC-Platte.png', bild)
  assert.deepEqual(r1, { pfad: 'Laborbuch/ST200/Dateien/DC-Platte.png' })
  assert.deepEqual(r2, { pfad: 'Laborbuch/ST200/Dateien/DC-Platte_2.png' })
  const r3 = await s.legeDateiAb('ST200', 'image.png', bild)
  assert.match((r3 as { pfad: string }).pfad, /Dateien\/Foto_\d{4}-\d\d-\d\d_\d{6}\.png$/)
  assert.ok('fehler' in (await s.legeDateiAb('ST200', 'programm.exe', bild)))
  assert.ok('fehler' in (await s.legeDateiAb('..', 'a.png', bild)))
  assert.deepEqual([...fs.readFileSync(path.join(vault, 'Laborbuch', 'ST200', 'Dateien', 'DC-Platte.png'))], [...bild])
  assert.equal(dateiname('Spektrum: 1H?.PDF'), 'Spektrum_ 1H_.pdf')
})

test('Neues Projekt: als Zeile eingefügt, Formatierung der data.json bleibt', async () => {
  const vorlage =
    '{\n  "ordner": "Laborbuch",\n  "letzteNummer": 99,\n  "projekte": [\n    { "name": "Projekt A", "farbe": "#643779" },\n    { "name": "Projekt B", "farbe": "#0E2841" }\n  ],\n  "filter": "Alle"\n}\n'
  assert.equal(
    fuegeProjektEin(vorlage, { name: 'Methoden', farbe: '#1F6F78' }),
    '{\n  "ordner": "Laborbuch",\n  "letzteNummer": 99,\n  "projekte": [\n    { "name": "Projekt A", "farbe": "#643779" },\n    { "name": "Projekt B", "farbe": "#0E2841" },\n    { "name": "Methoden", "farbe": "#1F6F78" }\n  ],\n  "filter": "Alle"\n}\n'
  )
  // im Wegwerf-Laborbuch
  const r = await s.neuesProjekt({ name: 'Methoden', farbe: '#1F6F78' })
  assert.ok('projekte' in r && r.projekte.some((p) => p.name === 'Methoden'))
  assert.match(String((await s.neuesProjekt({ name: 'methoden', farbe: '#000000' }) as { fehler: string }).fehler), /gibt es schon/)
  assert.ok('fehler' in (await s.neuesProjekt({ name: 'X', farbe: 'rot' })))
  assert.ok('fehler' in (await s.neuesProjekt({ name: '', farbe: '#000000' })))
  const daten = JSON.parse(fs.readFileSync(path.join(vault, 'Laborbuch', 'einstellungen.json'), 'utf8'))
  assert.equal(daten.letzteNummer, 199)
  assert.deepEqual(daten.projekte.map((p: { name: string }) => p.name), ['Projekt A', 'Methoden'])
})

test('Projekt entfernen: nur die eine Zeile, nur ohne Einträge, Filter zurück auf Alle', async () => {
  const vorlage =
    '{\n  "ordner": "Laborbuch",\n  "projekte": [\n    { "name": "Projekt A", "farbe": "#643779" },\n    { "name": "Projekt B", "farbe": "#0E2841" },\n    { "name": "Methoden", "farbe": "#1F6F78" }\n  ],\n  "filter": "Projekt B"\n}\n'
  assert.equal(
    entferneProjektAus(vorlage, 'Projekt B'),
    '{\n  "ordner": "Laborbuch",\n  "projekte": [\n    { "name": "Projekt A", "farbe": "#643779" },\n    { "name": "Methoden", "farbe": "#1F6F78" }\n  ],\n  "filter": "Alle"\n}\n'
  )
  assert.equal(
    entferneProjektAus(vorlage, 'Projekt A'),
    '{\n  "ordner": "Laborbuch",\n  "projekte": [\n    { "name": "Projekt B", "farbe": "#0E2841" },\n    { "name": "Methoden", "farbe": "#1F6F78" }\n  ],\n  "filter": "Projekt B"\n}\n'
  )
  assert.deepEqual(JSON.parse(entferneProjektAus(vorlage, 'Methoden')).projekte.length, 2)
  // im Wegwerf-Laborbuch: zu Projekt A gehört ST200, Methoden ist leer
  assert.match(String(((await s.entferneProjekt('Projekt A')) as { fehler: string }).fehler), /gehört noch ein Eintrag \(ST200\)/)
  const r = await s.entferneProjekt('Methoden')
  assert.ok('projekte' in r && !r.projekte.some((p) => p.name === 'Methoden'))
  assert.match(String(((await s.entferneProjekt('Methoden')) as { fehler: string }).fehler), /gibt es nicht/)
  assert.ok('fehler' in (await s.entferneProjekt(42)))
  const daten = JSON.parse(fs.readFileSync(path.join(vault, 'Laborbuch', 'einstellungen.json'), 'utf8'))
  assert.deepEqual(daten.projekte.map((p: { name: string }) => p.name), ['Projekt A'])
  assert.equal(daten.letzteNummer, 199)
})

test('Projektfarbe ändern: nur der Farbwert, Rest der data.json bleibt', async () => {
  const vorlage = '{\n  "projekte": [\n    { "name": "Projekt A", "farbe": "#643779" },\n    { "name": "Projekt B", "farbe": "#0E2841" }\n  ],\n  "filter": "Alle"\n}\n'
  assert.equal(
    setzeProjektFarbe(vorlage, 'Projekt B', '#2e7d32'),
    '{\n  "projekte": [\n    { "name": "Projekt A", "farbe": "#643779" },\n    { "name": "Projekt B", "farbe": "#2e7d32" }\n  ],\n  "filter": "Alle"\n}\n'
  )
  const r = await s.aendereProjektFarbe('Projekt A', '#B23A48')
  assert.ok('projekte' in r && r.projekte.find((p) => p.name === 'Projekt A')?.farbe === '#B23A48')
  assert.ok('fehler' in (await s.aendereProjektFarbe('Projekt A', 'rot')))
  assert.ok('fehler' in (await s.aendereProjektFarbe('Gibt es nicht', '#000000')))
})

test('Schema-Bild von ChemDraw (mit DOCTYPE) wird angenommen, anderes nicht', async () => {
  assert.deepEqual(await s.neu({ nr: 'ST270', datum: '2026-10-25', projekt: 'Projekt A', titel: 'Schema aus ChemDraw' }), { ordner: 'ST270' })
  const svg = '<?xml version="1.0" standalone="no" ?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg width="10px" height="10px" viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"></svg>\n'
  const ket = JSON.stringify({ root: { nodes: [] } })
  assert.deepEqual(await s.speichereSchema('ST270', 'A', ket, svg, null), { schema: 'Dateien/ST270-A_Schema.svg' })
  assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST270', 'Dateien', 'ST270-A_Schema.svg'), 'utf8'), svg)
  assert.deepEqual(await s.speichereSchema('ST270', 'A', ket, '<html><svg></svg></html>', null), { fehler: 'Ungültige Anfrage.' })
})

test('Struktur aus ChemDraw in der Beschreibung: .cdx und .svg, nach dem Speichern neu gezeichnet, .png bleibt', async () => {
  assert.deepEqual(await s.neu({ nr: 'ST271', datum: '2026-10-25', projekt: 'Projekt A', titel: 'Struktur einfügen' }), { ordner: 'ST271' })
  const dateien = path.join(vault, 'Laborbuch', 'ST271', 'Dateien')
  const svg = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="10"></svg>`
  let zaehler = 0
  const zeichne = async (d: string) => (assert.ok(fs.existsSync(d)), svg(++zaehler))
  // erste und zweite Struktur bekommen fortlaufende Namen
  assert.deepEqual(await s.legeStrukturAb('ST271', Buffer.from('CDX-erfunden-1'), zeichne), { pfad: 'Laborbuch/ST271/Dateien/ST271_ChemDraw1.svg' })
  assert.deepEqual(await s.legeStrukturAb('ST271', Buffer.from('CDX-erfunden-2'), zeichne), { pfad: 'Laborbuch/ST271/Dateien/ST271_ChemDraw2.svg' })
  assert.equal(fs.readFileSync(path.join(dateien, 'ST271_ChemDraw1.cdx'), 'utf8'), 'CDX-erfunden-1')
  assert.equal(fs.readFileSync(path.join(dateien, 'ST271_ChemDraw2.svg'), 'utf8'), svg(2))
  // kein Bild von ChemDraw: die eben angelegte .cdx wird wieder entfernt
  const r = await s.legeStrukturAb('ST271', Buffer.from('x'), async () => '<html></html>')
  assert.ok('fehler' in r)
  assert.ok(!fs.existsSync(path.join(dateien, 'ST271_ChemDraw3.cdx')))
  assert.ok('fehler' in (await s.legeStrukturAb('../ST271', Buffer.from('x'), zeichne)))

  // ChemDraw-Datei zum Bild; ohne .cdx daneben keine
  assert.ok(s.strukturZuBild('Laborbuch/ST271/Dateien/ST271_ChemDraw1.svg'))
  assert.equal(s.strukturZuBild('Laborbuch/ST271/Dateien/Foto.png'), null)
  assert.equal(s.strukturZuBild('Laborbuch/../ST271/Dateien/ST271_ChemDraw1.svg'), null)

  // unverändert: nichts neu gezeichnet; nach dem Speichern in ChemDraw (.cdx jünger) schon
  const bild1 = 'Laborbuch/ST271/Dateien/ST271_ChemDraw1.svg'
  assert.deepEqual(await s.strukturBildAuffrischen(bild1, null, zeichne), { bild: bild1, neu: false })
  const spaeter = new Date(Date.now() + 5000)
  fs.utimesSync(path.join(dateien, 'ST271_ChemDraw1.cdx'), spaeter, spaeter)
  assert.deepEqual(await s.strukturBildAuffrischen(bild1, null, zeichne), { bild: bild1, neu: true })
  assert.equal(fs.readFileSync(path.join(dateien, 'ST271_ChemDraw1.svg'), 'utf8'), svg(3))

  // aus der Übertragung (.png und .cdx): erst nach dem Öffnen und Speichern; das .png bleibt, das Bild wird .svg
  fs.writeFileSync(path.join(dateien, 'ST271_F001_ChemDraw1.png'), 'PNG-erfunden')
  fs.writeFileSync(path.join(dateien, 'ST271_F001_ChemDraw1.cdx'), 'CDX-alt')
  const png = 'Laborbuch/ST271/Dateien/ST271_F001_ChemDraw1.png'
  assert.deepEqual(await s.strukturBildAuffrischen(png, null, zeichne), { bild: png, neu: false })
  const seit = fs.statSync(path.join(dateien, 'ST271_F001_ChemDraw1.cdx')).mtimeMs
  assert.deepEqual(await s.strukturBildAuffrischen(png, seit, zeichne), { bild: png, neu: false })
  fs.utimesSync(path.join(dateien, 'ST271_F001_ChemDraw1.cdx'), spaeter, spaeter)
  assert.deepEqual(await s.strukturBildAuffrischen(png, seit, zeichne), { bild: 'Laborbuch/ST271/Dateien/ST271_F001_ChemDraw1.svg', neu: true })
  assert.equal(fs.readFileSync(path.join(dateien, 'ST271_F001_ChemDraw1.png'), 'utf8'), 'PNG-erfunden')
})

test('Struktur kopiert und eingefügt: eigene .cdx und eigenes Bild, auch aus einem anderen Eintrag', async () => {
  assert.deepEqual(await s.neu({ nr: 'ST276', datum: '2026-11-04', projekt: 'Projekt A', titel: 'Struktur kopieren' }), { ordner: 'ST276' })
  assert.deepEqual(await s.neu({ nr: 'ST277', datum: '2026-11-04', projekt: 'Projekt A', titel: 'Struktur woandershin' }), { ordner: 'ST277' })
  const dateien = path.join(vault, 'Laborbuch', 'ST276', 'Dateien')
  fs.mkdirSync(dateien, { recursive: true })
  fs.writeFileSync(path.join(dateien, 'ST276_ChemDraw1.cdx'), 'CDX-erfunden')
  fs.writeFileSync(path.join(dateien, 'ST276_ChemDraw1.svg'), '<svg>erfunden</svg>')
  // im selben Eintrag: nächster freier Name, Inhalt gleich, das Original bleibt
  assert.deepEqual(await s.kopiereStruktur('Laborbuch/ST276/Dateien/ST276_ChemDraw1.svg', 'ST276'), { pfad: 'Laborbuch/ST276/Dateien/ST276_ChemDraw2.svg' })
  assert.equal(fs.readFileSync(path.join(dateien, 'ST276_ChemDraw2.cdx'), 'utf8'), 'CDX-erfunden')
  assert.equal(fs.readFileSync(path.join(dateien, 'ST276_ChemDraw2.svg'), 'utf8'), '<svg>erfunden</svg>')
  assert.equal(fs.readFileSync(path.join(dateien, 'ST276_ChemDraw1.cdx'), 'utf8'), 'CDX-erfunden')
  // in einen anderen Eintrag: dort unter dessen Namen
  assert.deepEqual(await s.kopiereStruktur('Laborbuch/ST276/Dateien/ST276_ChemDraw1.svg', 'ST277'), { pfad: 'Laborbuch/ST277/Dateien/ST277_ChemDraw1.svg' })
  assert.ok(fs.existsSync(path.join(vault, 'Laborbuch', 'ST277', 'Dateien', 'ST277_ChemDraw1.cdx')))
  // aus der Übertragung, nur .png und .cdx: das .png wird mitkopiert
  fs.writeFileSync(path.join(dateien, 'ST276_F001_ChemDraw1.png'), 'PNG-erfunden')
  fs.writeFileSync(path.join(dateien, 'ST276_F001_ChemDraw1.cdx'), 'CDX-alt')
  assert.deepEqual(await s.kopiereStruktur('Laborbuch/ST276/Dateien/ST276_F001_ChemDraw1.png', 'ST276'), { pfad: 'Laborbuch/ST276/Dateien/ST276_ChemDraw3.png' })
  assert.equal(fs.readFileSync(path.join(dateien, 'ST276_ChemDraw3.cdx'), 'utf8'), 'CDX-alt')
  // Foto ohne ChemDraw-Datei: nichts zu kopieren; ungültige Angaben: Fehler
  fs.writeFileSync(path.join(dateien, 'Foto.png'), 'erfunden')
  assert.deepEqual(await s.kopiereStruktur('Laborbuch/ST276/Dateien/Foto.png', 'ST276'), { keine: true })
  assert.ok('fehler' in (await s.kopiereStruktur('Laborbuch/ST276/Dateien/ST276_ChemDraw1.svg', '../ST276')))
  assert.deepEqual(await s.kopiereStruktur('Laborbuch/../ST276/Dateien/ST276_ChemDraw1.svg', 'ST276'), { keine: true })
})

test('Kasten Bilder: Fotos ja, Reaktionsschemata und ChemDraw-Strukturen nein', async () => {
  assert.deepEqual(await s.neu({ nr: 'ST272', datum: '2026-10-25', projekt: 'Projekt A', titel: 'Bilder' }), { ordner: 'ST272' })
  const dateien = path.join(vault, 'Laborbuch', 'ST272', 'Dateien')
  fs.mkdirSync(dateien, { recursive: true })
  for (const n of ['Foto_1.jpg', 'ST272_F001_Bild1.png', 'ST272-A_Schema.svg', 'ST272_F002_Schema.png', 'ST272_ChemDraw1.svg', 'ST272_F001_ChemDraw2.png', 'ST272_ChemDraw1.cdx', 'notiz.pdf'])
    fs.writeFileSync(path.join(dateien, n), 'erfunden')
  const r = await s.bilder('ST272')
  assert.ok(!('fehler' in r))
  assert.deepEqual(r.map((b) => b.name).sort(), ['Foto_1.jpg', 'ST272_F001_Bild1.png'])
  // Reihenfolge wie aufgenommen: das älteste zuerst (links), Wunsch vom 30.10.2026
  const zeit = Date.now() / 1000
  fs.utimesSync(path.join(dateien, 'Foto_1.jpg'), zeit, zeit)
  fs.utimesSync(path.join(dateien, 'ST272_F001_Bild1.png'), zeit - 600, zeit - 600)
  const r2 = await s.bilder('ST272')
  assert.ok(!('fehler' in r2))
  assert.deepEqual(r2.map((b) => b.name), ['ST272_F001_Bild1.png', 'Foto_1.jpg'])
})

test('Seitenleiste: anpinnen (bleibt beim Verschieben), Projekte ordnen ohne Zeilen zu ändern, Papierkorb statt Löschen', async () => {
  for (const nr of ['ST273', 'ST274']) assert.deepEqual(await s.neu({ nr, datum: '2026-10-25', projekt: 'Projekt A', titel: 'Leiste' }), { ordner: nr })
  const r1 = await s.pinne('ST273', true)
  assert.ok(!('fehler' in r1) && r1.liste.find((e) => e.ordner === 'ST273')?.angepinnt && !r1.liste.find((e) => e.ordner === 'ST274')?.angepinnt)
  const r2 = await s.verschiebe('ST274', null)
  assert.ok(!('fehler' in r2) && r2.liste.find((e) => e.ordner === 'ST273')?.angepinnt)
  const r3 = await s.pinne('ST273', false)
  assert.ok(!('fehler' in r3) && !r3.liste.some((e) => e.angepinnt))
  assert.ok('fehler' in (await s.pinne('../ST273', true)))

  // Projekte: nur die Reihenfolge der Zeilen ändert sich
  const text = '{\n  "projekte": [\n    { "name": "Projekt A", "farbe": "#643779" },\n    { "name": "B", "farbe": "#2E7D32" },\n    { "name": "C", "farbe": "#B23A48" }\n  ],\n  "letzteNummer": 199\n}\n'
  assert.equal(ordneProjekteIn(text, ['C', 'Projekt A']), '{\n  "projekte": [\n    { "name": "C", "farbe": "#B23A48" },\n    { "name": "Projekt A", "farbe": "#643779" },\n    { "name": "B", "farbe": "#2E7D32" }\n  ],\n  "letzteNummer": 199\n}\n')

  // Papierkorb: Ordner wandert nach Laborbuch\_Papierkorb, nichts wird gelöscht
  const r4 = await s.inPapierkorb('ST274')
  assert.ok(!('fehler' in r4) && !r4.liste.some((e) => e.ordner === 'ST274'))
  assert.ok(!('fehler' in r4) && fs.existsSync(path.join(vault, ...r4.ziel.split('/'), 'ST274.md')))
  assert.ok(!fs.existsSync(path.join(vault, 'Laborbuch', 'ST274')))
  assert.ok('fehler' in (await s.inPapierkorb('_Papierkorb')))
})

test('Weitere Zeichenfelder: eigene Dateinamen je Feld, Kopie mit eigenen Dateien, nichts überschrieben', async () => {
  const dateien = path.join(vault, 'Laborbuch', 'ST200', 'Dateien')
  fs.mkdirSync(dateien, { recursive: true })
  for (const n of fs.readdirSync(dateien)) if (/_Schema/.test(n)) fs.rmSync(path.join(dateien, n))
  fs.writeFileSync(path.join(dateien, 'ST200-A_Schema.svg'), '<svg/>')
  fs.writeFileSync(path.join(dateien, 'ST200-A_Schema.cdx'), 'CDX-erfunden')
  fs.writeFileSync(path.join(dateien, 'ST200-A_Schema.ket'), '{}')
  const k = await s.kopiereSchemaFeld('ST200', 'A', 2, 'Dateien/ST200-A_Schema.svg', 'Dateien/ST200-A_Schema.cdx')
  assert.deepEqual(k, { schema: 'Dateien/ST200-A-2_Schema.svg', chemdraw: 'Dateien/ST200-A-2_Schema.cdx' })
  assert.equal(fs.readFileSync(path.join(dateien, 'ST200-A-2_Schema.cdx'), 'utf8'), 'CDX-erfunden')
  assert.ok(fs.existsSync(path.join(dateien, 'ST200-A-2_Schema.ket')))
  // noch einmal Feld 2 nach dem Entfernen (seit 10.11.2026): die Reste unter dem Namen nennt nichts im Eintrag, sie
  // kommen in den Papierkorb und die Kopie bekommt den Namen, den auch der Zeichner für Feld 2 öffnet
  fs.writeFileSync(path.join(dateien, 'ST200-A-2_Schema.cdx'), 'REST')
  const k2 = await s.kopiereSchemaFeld('ST200', 'A', 2, 'Dateien/ST200-A_Schema.svg', undefined)
  assert.deepEqual(k2, { schema: 'Dateien/ST200-A-2_Schema.svg' })
  assert.ok(!fs.existsSync(path.join(dateien, 'ST200-A-2_Schema.cdx')), 'Rest nicht mehr unter dem Namen des Felds')
  const korb = path.join(vault, 'Laborbuch', '_Papierkorb')
  const imKorb = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? imKorb(path.join(d, x.name)) : [path.join(d, x.name)]))
  assert.ok(imKorb(korb).some((f) => /ST200-A-2_Schema.*\.cdx$/.test(f) && fs.readFileSync(f, 'utf8') === 'REST'), 'Rest liegt im Papierkorb')
  // Feld 1 und Pfade außerhalb von Dateien gehen nicht
  assert.ok('fehler' in (await s.kopiereSchemaFeld('ST200', 'A', 1, 'Dateien/ST200-A_Schema.svg', undefined)))
  assert.ok('fehler' in (await s.kopiereSchemaFeld('ST200', 'A', 2, '../x.svg', undefined)))
  // ChemDraw und Ketcher für Feld 3: eigene Dateien
  const c = await s.strukturDatei('ST200', 'A', Buffer.from('neu').toString('base64'), 'chemdraw', 3)
  assert.ok(!('fehler' in c) && c.datei === 'Dateien/ST200-A-3_Schema.cdx')
  assert.deepEqual(await s.speichereSchema('ST200', 'A', '{}', '<svg></svg>', null, 3), { schema: 'Dateien/ST200-A-3_Schema.svg' })
  assert.equal(fs.readFileSync(path.join(dateien, 'ST200-A_Schema.cdx'), 'utf8'), 'CDX-erfunden')
})

test('Bild entfernen: kommt in den Papierkorb des Laborbuchs, nicht wenn es in der Beschreibung steht', async () => {
  const dateien = path.join(vault, 'Laborbuch', 'ST200', 'Dateien')
  fs.mkdirSync(dateien, { recursive: true })
  fs.writeFileSync(path.join(dateien, 'Foto_weg.png'), 'PNG-erfunden')
  const r = await s.bildInPapierkorb('ST200', 'Dateien/Foto_weg.png')
  assert.ok(!('fehler' in r), JSON.stringify(r))
  assert.ok(!fs.existsSync(path.join(dateien, 'Foto_weg.png')))
  assert.match(r.ziel, /^Laborbuch\/_Papierkorb\/ST200_Bilder\/.+_Foto_weg\.png$/)
  assert.equal(fs.readFileSync(path.join(vault, ...r.ziel.split('/')), 'utf8'), 'PNG-erfunden')
  // in der Beschreibung verwendet: bleibt liegen
  const notiz = path.join(vault, 'Laborbuch', 'ST200', 'ST200.md')
  const vorher = fs.readFileSync(notiz, 'utf8')
  fs.writeFileSync(path.join(dateien, 'Foto_drin.png'), 'PNG-erfunden')
  fs.writeFileSync(notiz, vorher + '\n![[Foto_drin.png|300]]\n')
  const r2 = await s.bildInPapierkorb('ST200', 'Dateien/Foto_drin.png')
  assert.ok('fehler' in r2)
  assert.ok(fs.existsSync(path.join(dateien, 'Foto_drin.png')))
  fs.writeFileSync(notiz, vorher)
  // nur Bilder in Dateien, keine Wege nach draußen
  assert.ok('fehler' in (await s.bildInPapierkorb('ST200', 'Dateien/../ST200.md')))
  assert.ok('fehler' in (await s.bildInPapierkorb('ST200', 'ST200.md')))
  assert.ok('fehler' in (await s.bildInPapierkorb('ST200', 'Dateien/fehlt.png')))
})

test('Synthesewege benennen: nur synthesewege in der data.json ändert sich, leerer Name nimmt ihn weg', async () => {
  const datei = path.join(vault, '.obsidian', 'plugins', 'laborbuch', 'data.json')
  const vorherText = fs.readFileSync(datei, 'utf8')
  const vorher = JSON.parse(vorherText)
  const r = await s.benenneWeg('AB260', '  Weg zum Sulfonamid ')
  assert.ok('namen' in r && r.namen.AB260 === 'Weg zum Sulfonamid')
  const mitteText = fs.readFileSync(datei, 'utf8')
  // der Rest der Datei bleibt Zeichen für Zeichen
  assert.ok(mitteText.startsWith(vorherText.slice(0, vorherText.lastIndexOf('}')).replace(/\s*$/, '')))
  const mitte = JSON.parse(mitteText)
  assert.deepEqual({ ...mitte, synthesewege: undefined }, { ...vorher, synthesewege: undefined })
  const weg = await s.benenneWeg('AB260', '')
  assert.ok('namen' in weg && !('AB260' in weg.namen))
  assert.ok('fehler' in (await s.benenneWeg(42, 'x')))
})

test('Synthesewege benennen ohne data.json: Datei wird angelegt', async () => {
  const leer = fs.mkdtempSync(path.join(os.tmpdir(), 'lbweg-'))
  fs.mkdirSync(path.join(leer, 'Laborbuch'))
  const s2 = new Schreibzugriff(leer)
  const r = await s2.benenneWeg('AB290', 'Erster Weg')
  assert.ok('namen' in r && r.namen.AB290 === 'Erster Weg')
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(leer, 'Laborbuch', 'einstellungen.json'), 'utf8')), { synthesewege: { AB290: 'Erster Weg' } })
  fs.rmSync(leer, { recursive: true, force: true })
})
