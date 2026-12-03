import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  DateiBesetztFehler,
  DateiExistiertFehler,
  DateiGeaendertFehler,
  findeKonfliktkopien,
  leseMitStempel,
  schreibeSicher
} from '../src/main/sicherSchreiben.ts'
import { speichereAenderungen } from '../src/main/eintragSpeichern.ts'
import { findeKonflikte } from '../src/shared/aenderungen.ts'
import { kopfWerte, KopfFehler, zerlegeNotiz } from '../src/main/kopfAendern.ts'
import { legeEintragAn, naechsteNummer, vorlageEintrag } from '../src/main/neuerEintrag.ts'
import { BEISPIEL_KOPF, BEISPIEL_NOTIZ } from './beispiel.ts'

let ordner = ''
before(() => {
  ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'lbschreiben-'))
})
after(() => {
  fs.rmSync(ordner, { recursive: true, force: true })
})

function neueDatei(name: string, text: string): string {
  const p = path.join(ordner, name)
  fs.writeFileSync(p, text)
  return p
}

function werte(text: string): Record<string, any> {
  return kopfWerte(zerlegeNotiz(text).kopf)
}

/* ---------- sicher schreiben ---------- */

test('Schreiben ersetzt die Datei und hinterlässt keine Zwischendatei', async () => {
  const p = neueDatei('a.md', 'alt\n')
  const { stempel } = await leseMitStempel(p)
  const neu = await schreibeSicher(p, 'neu\n', stempel)
  assert.equal(fs.readFileSync(p, 'utf8'), 'neu\n')
  assert.notEqual(neu.sha256, stempel.sha256)
  assert.deepEqual(fs.readdirSync(ordner).filter((n) => n.includes('.~lb-')), [])
})

test('Geänderte Datei wird nicht überschrieben', async () => {
  const p = neueDatei('b.md', 'alt\n')
  const { stempel } = await leseMitStempel(p)
  fs.writeFileSync(p, 'vom anderen Rechner\n')
  await assert.rejects(schreibeSicher(p, 'meins\n', stempel), DateiGeaendertFehler)
  assert.equal(fs.readFileSync(p, 'utf8'), 'vom anderen Rechner\n')
})

test('Nur neue Zeitangabe bei gleichem Inhalt gilt nicht als Änderung', async () => {
  const p = neueDatei('c.md', 'gleich\n')
  const { stempel } = await leseMitStempel(p)
  fs.utimesSync(p, new Date(), new Date(Date.now() + 60_000))
  await schreibeSicher(p, 'neu\n', stempel)
  assert.equal(fs.readFileSync(p, 'utf8'), 'neu\n')
})

test('Neue Datei: vorhandene wird nicht überschrieben', async () => {
  const p = neueDatei('d.md', 'da\n')
  await assert.rejects(schreibeSicher(p, 'neu\n', null), DateiExistiertFehler)
  assert.equal(fs.readFileSync(p, 'utf8'), 'da\n')
  const q = path.join(ordner, 'e.md')
  await schreibeSicher(q, 'neu\n', null)
  assert.equal(fs.readFileSync(q, 'utf8'), 'neu\n')
})

test('Datei in anderem Programm offen: wiederholen, dann sauber abbrechen', { skip: process.platform !== 'win32', timeout: 30_000 }, async () => {
  const p = neueDatei('f.md', 'alt\n')
  const { stempel } = await leseMitStempel(p)
  // zweiter Prozess hält die Datei 1,5 s offen (wie Excel oder ein Virenscanner)
  // ohne geschlossene Standardeingabe wartet PowerShell auf Eingaben
  const halter = spawn(
    'powershell',
    ['-NoProfile', '-Command', `$f=[System.IO.File]::Open('${p}','Open','Read','ReadWrite'); Write-Output offen; Start-Sleep -Milliseconds 1500; $f.Close()`],
    { stdio: ['ignore', 'pipe', 'inherit'] }
  )
  // gleich beim Start auf das Ende hören, sonst ist der Prozess womöglich schon fertig
  const beendet = new Promise((r) => halter.once('exit', r))
  await new Promise<void>((r, f) => {
    halter.stdout.once('data', () => r())
    halter.once('error', f)
  })
  // kurze Wiederholung reicht nicht: abbrechen, alte Datei heil, keine Zwischendatei
  await assert.rejects(schreibeSicher(p, 'neu\n', stempel, { versuche: 2, pauseMs: 50 }), DateiBesetztFehler)
  assert.equal(fs.readFileSync(p, 'utf8'), 'alt\n')
  assert.deepEqual(fs.readdirSync(ordner).filter((n) => n.includes('.~lb-')), [])
  // mit genug Wiederholungen klappt es, sobald die Datei wieder frei ist
  await schreibeSicher(p, 'neu\n', stempel, { versuche: 8, pauseMs: 200 })
  assert.equal(fs.readFileSync(p, 'utf8'), 'neu\n')
  await beendet
})

test('Konfliktkopien der Nextcloud werden gefunden', async () => {
  const e = path.join(ordner, 'ST201')
  fs.mkdirSync(path.join(e, 'Dateien'), { recursive: true })
  fs.writeFileSync(path.join(e, 'ST201.md'), 'x')
  fs.writeFileSync(path.join(e, 'ST201 (conflicted copy 2026-10-22 101500).md'), 'x')
  fs.writeFileSync(path.join(e, 'Dateien', 'Schema (conflicted copy 2026-10-22 101501).png'), 'x')
  assert.deepEqual(await findeKonfliktkopien(e), [
    'Dateien/Schema (conflicted copy 2026-10-22 101501).png',
    'ST201 (conflicted copy 2026-10-22 101500).md'
  ])
  assert.deepEqual(await findeKonfliktkopien(path.join(ordner, 'gibtsnicht')), [])
})

/* ---------- speichern mit Zusammenführen ---------- */

test('Speichern ohne fremde Änderung', async () => {
  const p = neueDatei('ST201a.md', BEISPIEL_NOTIZ)
  const geladen = await leseMitStempel(p)
  const r = await speichereAenderungen(p, geladen, [{ art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'ausbeute_mg'], wert: '190.2' }])
  assert.ok(r.ok)
  assert.equal(r.zusammengefuehrt, false)
  assert.equal(werte(fs.readFileSync(p, 'utf8')).ansaetze[0].produkte[0].ausbeute_mg, '190.2')
  assert.equal(r.geladen.text, fs.readFileSync(p, 'utf8'))
})

test('Fremde Änderung an anderem Feld wird zusammengeführt', async () => {
  const p = neueDatei('ST201b.md', BEISPIEL_NOTIZ)
  const geladen = await leseMitStempel(p)
  // am anderen Rechner: Titel geändert und Text ergänzt
  fs.writeFileSync(p, BEISPIEL_NOTIZ.replace('titel: "Amidkupplung', 'titel: "Kupplung').replace('## Claude', '## Ergebnis\n\nNoch nicht gewogen.\n\n## Claude'))
  const r = await speichereAenderungen(p, geladen, [
    { art: 'setze', pfad: ['ansaetze', 1, 'stoffe', 0, 'menge_mg'], wert: '60.8' },
    { art: 'haengeAn', pfad: ['ansaetze', 1, 'stoffe'], wert: { name: 'Benzylamin', rolle: 'edukt', aequiv: '1.1' } }
  ])
  assert.ok(r.ok)
  assert.equal(r.zusammengefuehrt, true)
  const text = fs.readFileSync(p, 'utf8')
  assert.match(text, /Noch nicht gewogen\./)
  const w = werte(text)
  assert.match(w.titel, /^Kupplung/)
  assert.equal(w.ansaetze[1].stoffe[0].menge_mg, '60.8')
  assert.equal(w.ansaetze[1].stoffe[2].name, 'Benzylamin')
})

test('Fremde Änderung am selben Feld: nichts schreiben, Konflikt melden', async () => {
  const p = neueDatei('ST201c.md', BEISPIEL_NOTIZ)
  const geladen = await leseMitStempel(p)
  const fremd = BEISPIEL_NOTIZ.replace('ausbeute_mg: "183.8"', 'ausbeute_mg: "184.0"')
  fs.writeFileSync(p, fremd)
  const r = await speichereAenderungen(p, geladen, [{ art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'ausbeute_mg'], wert: '190.2' }])
  assert.equal(r.ok, false)
  if (!r.ok) {
    assert.deepEqual(r.konflikte, [{ pfad: ['ansaetze', 0, 'produkte', 0, 'ausbeute_mg'], art: 'wert', vorher: '183.8', jetzt: '184.0', meins: '190.2' }])
    assert.equal(r.jetzt.text, fremd)
  }
  assert.equal(fs.readFileSync(p, 'utf8'), fremd)
})

test('Beide Seiten haben dasselbe eingetragen: kein Konflikt', async () => {
  const p = neueDatei('ST201d.md', BEISPIEL_NOTIZ)
  const geladen = await leseMitStempel(p)
  fs.writeFileSync(p, BEISPIEL_NOTIZ.replace('ausbeute_mg: "183.8"', 'ausbeute_mg: "190.2"'))
  const r = await speichereAenderungen(p, geladen, [{ art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'ausbeute_mg'], wert: '190.2' }])
  assert.ok(r.ok)
})

test('Zeilen verschoben: Änderung per Position wäre falsch, also Konflikt', () => {
  const vorher = kopfWerte(BEISPIEL_KOPF)
  const jetzt = structuredClone(vorher) as any
  jetzt.ansaetze[0].stoffe.reverse()
  const k = findeKonflikte(vorher, jetzt, [{ art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 0, 'aequiv'], wert: '1.0' }])
  assert.equal(k.length, 1)
  assert.equal(k[0].art, 'zeile')
})

test('Zeile löschen, die anderswo geändert wurde: Konflikt', () => {
  const vorher = kopfWerte(BEISPIEL_KOPF)
  const jetzt = structuredClone(vorher) as any
  jetzt.ansaetze[1].stoffe[1].konz_M = '0.25'
  const k = findeKonflikte(vorher, jetzt, [{ art: 'entferne', pfad: ['ansaetze', 1, 'stoffe', 1] }])
  assert.equal(k.length, 1)
  assert.equal(k[0].art, 'wert')
})

test('Eintrag im alten Format wird nicht bearbeitet', async () => {
  const p = neueDatei('alt.md', '---\ntyp: ansatz\nnr: ST300\nedukte:\n  - name: X\n    menge_mg: 15\n---\n# ST300\n')
  const geladen = await leseMitStempel(p)
  await assert.rejects(speichereAenderungen(p, geladen, [{ art: 'setze', pfad: ['titel'], wert: 'neu' }]), KopfFehler)
})

test('Gelöschte Datei wird nicht neu angelegt', async () => {
  const p = neueDatei('weg.md', BEISPIEL_NOTIZ)
  const geladen = await leseMitStempel(p)
  fs.rmSync(p)
  await assert.rejects(speichereAenderungen(p, geladen, [{ art: 'setze', pfad: ['titel'], wert: 'neu' }]), DateiGeaendertFehler)
  assert.equal(fs.existsSync(p), false)
})

/* ---------- neuer Eintrag ---------- */

test('Nummernvorschlag wie im Obsidian-Modul', () => {
  assert.equal(naechsteNummer(['AB250', 'AB-255', 'NR12'], 299, 'AB'), 'AB300')
  assert.equal(naechsteNummer(['AB250', 'AB320'], 299, 'AB'), 'AB321')
  assert.equal(naechsteNummer([], 0, 'AB'), 'AB001')
})

test('Vorlage für einen neuen Eintrag ist Format 2 und lässt sich gleich bearbeiten', async () => {
  const lb = path.join(ordner, 'Laborbuch')
  fs.mkdirSync(lb)
  const e = { nr: 'ST201', datum: '2026-10-22', projekt: 'Projekt A', titel: 'Amidkupplung: Test' }
  const { datei, geladen } = await legeEintragAn(lb, e)
  assert.ok(fs.existsSync(path.join(lb, 'ST201', 'Dateien')))
  const text = fs.readFileSync(datei, 'utf8')
  assert.equal(text, vorlageEintrag(e))
  assert.match(text, /^---\nformat: 2\ntyp: ansatz\nnr: ST201\ndatum: 2026-10-22\nprojekt: Projekt A\ntitel: "Amidkupplung: Test"\nbedingungen: ""\nansaetze:\n  - id: A\n    stoffe:\n      - name: ""\n        rolle: edukt\n        bezug: true\n    produkte:\n      - id: ST201\n---\n# ST201 · Amidkupplung: Test\n/)
  const w = werte(text)
  assert.deepEqual(w.ansaetze, [{ id: 'A', stoffe: [{ name: '', rolle: 'edukt', bezug: true }], produkte: [{ id: 'ST201' }] }])
  // erste Zeile der Stöchiometrie eintragen (in die leere Zeile, wie in der App)
  const r = await speichereAenderungen(datei, geladen, [
    { art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 0], wert: { name: 'Benzoesäure', rolle: 'edukt', bezug: true, mw: '122.12', menge_mg: '122.1' } }
  ])
  assert.ok(r.ok)
  assert.equal(werte(fs.readFileSync(datei, 'utf8')).ansaetze[0].stoffe[0].menge_mg, '122.1')
  // dieselbe Nummer noch einmal: abgelehnt, nichts geändert
  await assert.rejects(legeEintragAn(lb, e), DateiExistiertFehler)
  await assert.rejects(legeEintragAn(lb, { ...e, nr: 'ST 202' }), /Nummer/)
})

test('Nummernvorschlag: Kürzel aus den vorhandenen Einträgen, sonst aus der Einrichtung', () => {
  assert.equal(naechsteNummer(['ST250', 'ST251', 'TR901', 'TR902'], 0), 'ST252')
  assert.equal(naechsteNummer(['AB007', 'AB008'], 0, 'ST'), 'AB009')
  assert.equal(naechsteNummer([], 0, 'XY'), 'XY001')
  // ohne Kürzel und ohne Einträge kein Vorschlag (Kürzel ist Pflicht); mit Einträgen gilt deren Kürzel
  assert.equal(naechsteNummer([], 0, ''), '')
  assert.equal(naechsteNummer(['AB007'], 0, ''), 'AB008')
  // im Projekt der Testreaktionen: deren Kürzel; der Zähler des Obsidian-Moduls gilt dort nicht
  assert.equal(naechsteNummer(['ST250', 'ST251', 'TR901', 'TR902'], 260, 'ST', ['TR901', 'TR902']), 'TR903')
  assert.equal(naechsteNummer(['ST250', 'ST251', 'TR901'], 260, 'ST', ['ST250']), 'ST261')
  // Projekt ohne Einträge: allgemeines Kürzel; STA… zählt nicht als ST
  assert.equal(naechsteNummer(['ST250', 'STA900'], 0, 'ST', []), 'ST251')
})

test('Konflikt: Produkte mit derselben ID werden über den Namen unterschieden (Prüfung vom 07.11.2026)', () => {
  const vorher = { ansaetze: [{ id: 'A', produkte: [{ id: 'AB201', name: 'Amid' }, { id: 'AB201', name: 'Nebenprodukt' }] }] }
  // anderswo wurde das erste Produkt entfernt; hier, mit dem alten Stand, eine Ausbeute beim ersten eingetragen
  const jetzt = { ansaetze: [{ id: 'A', produkte: [{ id: 'AB201', name: 'Nebenprodukt' }] }] }
  const k = findeKonflikte(vorher, jetzt, [{ art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'ausbeute_mg'], wert: '50' }])
  assert.deepEqual(k.map((x) => x.art), ['zeile'])
  // beide Seiten entfernen Zeile 0: das Nebenprodukt darf nicht mit verschwinden
  assert.deepEqual(findeKonflikte(vorher, jetzt, [{ art: 'entferne', pfad: ['ansaetze', 0, 'produkte', 0] }]).map((x) => x.art), ['zeile'])
  // zwei Produkte ohne Namen: nur bei gleich langer Liste sicher
  const leer = { ansaetze: [{ id: 'A', produkte: [{ id: 'AB201' }, { id: 'AB201' }] }] }
  assert.deepEqual(findeKonflikte(leer, { ansaetze: [{ id: 'A', produkte: [{ id: 'AB201' }] }] }, [{ art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'reinheit'], wert: '95' }]).map((x) => x.art), ['zeile'])
  assert.deepEqual(findeKonflikte(leer, structuredClone(leer), [{ art: 'setze', pfad: ['ansaetze', 0, 'produkte', 1, 'reinheit'], wert: '95' }]), [])
  // ein weiteres Produkt dazugekommen, eigener Name: Änderung am ersten bleibt eindeutig
  const mehr = { ansaetze: [{ id: 'A', produkte: [{ id: 'AB201', name: 'Amid' }, { id: 'AB201', name: 'Nebenprodukt' }, { id: 'AB201', name: 'Dimer' }] }] }
  assert.deepEqual(findeKonflikte(vorher, mehr, [{ art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'reinheit'], wert: '95' }]), [])
})
