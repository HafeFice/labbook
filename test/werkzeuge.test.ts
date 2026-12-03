import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fuegeKarteEin, karteText, pruefeKarte } from '../src/shared/karten.ts'
import { pruefeEintrag } from '../src/shared/pruefeEintrag.ts'
import { starteMcp, type McpServer } from '../src/main/mcp.ts'
import { laborbuchWerkzeuge } from '../src/main/werkzeuge.ts'
import { appWissen, setzeAppWissenOrte } from '../src/main/appWissen.ts'
import { Schreibzugriff } from '../src/main/schreibzugriff.ts'
import { istLeererAnsatz, kopiereAnsatz } from '../src/shared/kopie.ts'
import { VORGABEN as PEPTID_VORGABEN_TEST } from '../src/shared/peptid.ts'

const KARTE = { titel: 'Ausbeute A', art: 'Rechnung', datum: '2026-10-22', herkunft: 'berechnet aus der Einwaage', text: '183,8 mg / 211,26 g/mol = 0,870 mmol.' }

test('Karte: Text, Prüfung, Literatur nur mit DOI oder ausdrücklich ohne Quelle', () => {
  assert.equal(karteText(KARTE), '### Ausbeute A\n*Rechnung · 22.10.2026 · berechnet aus der Einwaage*\n\n183,8 mg / 211,26 g/mol = 0,870 mmol.\n')
  assert.equal(pruefeKarte(KARTE), null)
  assert.match(String(pruefeKarte({ ...KARTE, art: 'Literatur', text: 'Laut einem Review geht das.' })), /DOI/)
  assert.equal(pruefeKarte({ ...KARTE, art: 'Literatur', text: 'Smith et al., doi 10.1021/jo00001a001' }), null)
  assert.equal(pruefeKarte({ ...KARTE, art: 'Literatur', text: 'Erinnerung an eine Vorschrift, Quelle fehlt.' }), null)
  // seit 19.11.2026 auch in anderer Wortfolge und in der Herkunft (Auswertung der Chats: zwei Fehlversuche)
  assert.equal(pruefeKarte({ ...KARTE, art: 'Literatur', text: 'Zu beidem fehlt eine Quelle mit DOI.' }), null)
  assert.equal(pruefeKarte({ ...KARTE, art: 'Literatur', text: 'Aus einem Konferenzbeitrag.', herkunft: 'keine DOI gefunden' }), null)
  assert.match(String(pruefeKarte({ ...KARTE, art: 'Meinung' })), /Art/)
  assert.match(String(pruefeKarte({ ...KARTE, text: '## Abschnitt' })), /Überschriften/)
})

test('Karte einfügen: ans Ende von ## Claude, sonst vor ## Dateien, Codeblöcke zählen nicht, CRLF bleibt', () => {
  const k = karteText(KARTE)
  const mit = '---\nnr: ST301\n---\n# ST301\n\n## Claude\n\n### Alt\n*Frage · 01.10.2026 · x*\n\nText\n\n## Dateien\n\n- a.png\n'
  assert.equal(fuegeKarteEin(mit, k), '---\nnr: ST301\n---\n# ST301\n\n## Claude\n\n### Alt\n*Frage · 01.10.2026 · x*\n\nText\n\n' + k + '\n## Dateien\n\n- a.png\n')
  const ohne = '---\nnr: ST301\n---\n# ST301\n\n## Durchführung\n\n```\n## Claude\n```\n\n## Dateien\n'
  assert.equal(fuegeKarteEin(ohne, k), '---\nnr: ST301\n---\n# ST301\n\n## Durchführung\n\n```\n## Claude\n```\n\n## Claude\n\n' + k + '\n## Dateien\n')
  assert.equal(fuegeKarteEin('# ST301\n\n## Claude\n', k), '# ST301\n\n## Claude\n\n' + k)
  const crlf = fuegeKarteEin('---\r\nnr: ST301\r\n---\r\n# ST301\r\n\r\n## Claude\r\n', k)
  assert.ok(!/[^\r]\n/.test(crlf))
  assert.ok(crlf.endsWith('0,870 mmol.\r\n'))
})

let wurzel = ''
let mcp: McpServer
const geaendert: string[] = []

async function rufe(method: string, params: Record<string, unknown> = {}, kopf: Record<string, string> = {}) {
  const r = await fetch(mcp.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${mcp.schluessel}`, ...kopf },
    body: JSON.stringify({ jsonrpc: '2.0', id: 7, method, params })
  })
  return { status: r.status, antwort: r.status === 200 ? ((await r.json()) as Record<string, any>) : null }
}
const werkzeug = async (name: string, args: Record<string, unknown>) => (await rufe('tools/call', { name, arguments: args })).antwort!.result as { content: { text: string }[]; isError?: boolean }

before(async () => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbmcp-'))
  const vault = path.join(wurzel, 'Claude')
  fs.mkdirSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch'), { recursive: true })
  fs.writeFileSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch', 'data.json'), JSON.stringify({ projekte: [{ name: 'Projekt A', farbe: '#643779' }] }))
  fs.mkdirSync(path.join(vault, 'Laborbuch'))
  fs.mkdirSync(path.join(wurzel, 'NMR', 'ST200_1H'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'alt.txt'), '')
  fs.mkdirSync(path.join(vault, 'Laborbuch', 'ST250'))
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'ST250', 'ST250.md'), '---\ntyp: ansatz\nnr: ST250\nedukte: []\n---\n# ST250\n')
  const s = new Schreibzugriff(vault)
  assert.deepEqual(await s.neu({ nr: 'ST200', datum: '2026-10-22', projekt: 'Projekt A', titel: 'Test' }), { ordner: 'ST200' })
  setzeAppWissenOrte([path.join('resources', 'anleitung', 'Anleitung_fuer_Claude.md')])
  mcp = await starteMcp(laborbuchWerkzeuge(vault, s, (o) => geaendert.push(o)), appWissen().kern, '0.0.0')
})
after(async () => {
  await mcp.beenden()
  fs.rmSync(wurzel, { recursive: true, force: true })
})

test('MCP: Anmeldung, Werkzeugliste, Schutz gegen fremde Anfragen', async () => {
  const init = await rufe('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } })
  assert.equal(init.antwort!.result.protocolVersion, '2025-06-18')
  assert.match(init.antwort!.result.instructions, /nur über diese Werkzeuge/)
  // die mitgelieferte Anleitung, nicht der Notfalltext
  assert.match(init.antwort!.result.instructions, /^# Laborbuch-App/)
  const liste = await rufe('tools/list')
  assert.deepEqual(
    liste.antwort!.result.tools.map((t: { name: string }) => t.name),
    ['eintraege_liste', 'eintrag_anlegen', 'eintrag_lesen', 'zeile_hinzufuegen', 'wert_setzen', 'zeile_entfernen', 'produkt_hinzufuegen', 'produkt_entfernen', 'ansatz_hinzufuegen', 'ansatz_uebernehmen', 'ansatz_entfernen', 'peptid_aendern', 'beschreibung_ergaenzen', 'beschreibung_aendern', 'datei_ablegen', 'schema_zeichnen', 'baustein_setzen', 'karte_schreiben', 'karte_berichtigen', 'gedaechtnis_suchen', 'notiz_lesen', 'anleitung_lesen', 'gedaechtnis_eintragen', 'gedaechtnis_korrigieren', 'konfliktkopie_erledigt', 'rohdaten_suchen', 'bestand_suchen', 'auf_rohdaten_warten', 'nmr_auswerten', 'lcms_auswerten', 'daten_verknuepfen', 'literatur_verknuepfen', 'notizbuch_lesen', 'notizbuch_zeichnen', 'notizbuch_aendern']
  )
  assert.equal((await rufe('gibt/es/nicht')).antwort!.error.code, -32601)
  // Benachrichtigung ohne id: angenommen, keine Antwort
  const n = await fetch(mcp.url, { method: 'POST', headers: { Authorization: `Bearer ${mcp.schluessel}`, 'Content-Type': 'application/json' }, body: '{"jsonrpc":"2.0","method":"notifications/initialized"}' })
  assert.equal(n.status, 202)
  assert.equal((await fetch(mcp.url, { method: 'POST', body: '{}' })).status, 401)
  assert.equal((await rufe('ping', {}, { Authorization: 'Bearer falsch' })).status, 401)
  assert.equal((await rufe('ping', {}, { Origin: 'https://example.org' })).status, 403)
  assert.equal((await fetch(mcp.url, { headers: { Authorization: `Bearer ${mcp.schluessel}` } })).status, 405)
})

test('Werkzeuge: Zeile direkt, Karte, Verknüpfung; Fehler schreiben nichts', async () => {
  const v = await werkzeug('zeile_hinzufuegen', { ordner: 'ST200', name: 'DIPEA', rolle: 'base', mw: '129.25', dichte: '0.742', aequiv: '2.5' })
  assert.ok(!v.isError, v.content[0].text)
  const k = await werkzeug('karte_schreiben', { ordner: 'ST200', ...KARTE, datum: undefined })
  assert.ok(!k.isError, k.content[0].text)
  const d = await werkzeug('daten_verknuepfen', { ordner: 'ST200', pfad: 'NMR/ST200_1H', art: 'NMR', zu: 'ST200', notiz: '1H, CDCl3' })
  assert.ok(!d.isError, d.content[0].text)
  assert.match((await werkzeug('daten_verknuepfen', { ordner: 'ST200', pfad: 'nmr/st200_1h', art: 'NMR' })).content[0].text, /schon verknüpft/)
  // Literatur: DOI mit Vorsatz wird bereinigt, doppelt nicht, PDF nur, wenn es in der Nextcloud liegt
  fs.mkdirSync(path.join(wurzel, 'Literatur'), { recursive: true })
  fs.writeFileSync(path.join(wurzel, 'Literatur', 'Beispiel_2019.pdf'), '%PDF-erfunden')
  const l1 = await werkzeug('literatur_verknuepfen', { ordner: 'ST200', titel: 'Beispiel et al. 2019', doi: 'https://doi.org/10.1021/jo00001a001', notiz: 'Vorschrift' })
  assert.ok(!l1.isError, l1.content[0].text)
  assert.match((await werkzeug('literatur_verknuepfen', { ordner: 'ST200', doi: '10.1021/JO00001A001' })).content[0].text, /schon verknüpft/)
  assert.ok(!(await werkzeug('literatur_verknuepfen', { ordner: 'ST200', datei: 'Literatur/Beispiel_2019.pdf' })).isError)

  const gelesen = JSON.parse((await werkzeug('eintrag_lesen', { ordner: 'ST200' })).content[0].text)
  const stoff = gelesen.felder.ansaetze[0].stoffe[0]
  assert.deepEqual({ ...stoff, datum: 'heute' }, { name: 'DIPEA', rolle: 'base', mw: '129.25', dichte: '0.742', aequiv: '2.5', von: 'claude', status: 'uebernommen', datum: 'heute' })
  assert.equal(gelesen.felder.daten[0].verknuepft, 'claude')
  assert.deepEqual({ ...gelesen.felder.literatur[0], datum: 'heute' }, { titel: 'Beispiel et al. 2019', doi: '10.1021/jo00001a001', notiz: 'Vorschrift', verknuepft: 'claude', datum: 'heute' })
  assert.equal(gelesen.felder.literatur[1].datei, 'Literatur/Beispiel_2019.pdf')
  assert.match(gelesen.text, /## Claude\n\n### Ausbeute A\n\*Rechnung · \d\d\.\d\d\.\d{4} · berechnet aus der Einwaage\*/)
  const anzahl = geaendert.length

  for (const [name, args, muster] of [
    ['zeile_hinzufuegen', { ordner: 'ST200', name: 'X', rolle: 'zauber' }, /Rolle/],
    ['zeile_hinzufuegen', { ordner: 'ST200', name: 'X', rolle: 'reagenz', aequiv: 'viel' }, /keine Zahl/],
    ['zeile_hinzufuegen', { ordner: 'ST200', ansatz: 'Q', name: 'X', rolle: 'reagenz' }, /Ansatz Q/],
    ['zeile_hinzufuegen', { ordner: 'ST250', name: 'X', rolle: 'reagenz' }, /alten Format/],
    // derselbe Stoff noch einmal (Rückmeldung vom 27.11.2026): abgelehnt, mit der vorhandenen Zeile
    ['zeile_hinzufuegen', { ordner: 'ST200', name: 'dipea ', rolle: 'base', aequiv: '1' }, /steht schon in Ansatz A, Zeile 1: DIPEA \(gleicher Name\)/],
    ['wert_setzen', { ordner: 'ST200', bereich: 'kopf', feld: 'nr', wert: 'ST999' }, /Im Kopf geht nur/],
    ['wert_setzen', { ordner: 'ST200', bereich: 'kopf', feld: 'datum', wert: '17.10.2026' }, /JJJJ-MM-TT/],
    ['wert_setzen', { ordner: 'ST200', bereich: 'stoff', zeile: '7', feld: 'mw', wert: '1' }, /Zeile 7 gibt es nicht/],
    ['wert_setzen', { ordner: 'ST200', bereich: 'stoff', zeile: '1', feld: 'von', wert: 'basti' }, /geht hier nicht/],
    ['daten_verknuepfen', { ordner: 'ST200', pfad: '../geheim', art: 'NMR' }, /gibt es in der Nextcloud nicht/],
    ['literatur_verknuepfen', { ordner: 'ST200', doi: 'irgendwas' }, /keine DOI/],
    ['literatur_verknuepfen', { ordner: 'ST200', titel: 'nur ein Titel' }, /DOI, einen Link oder ein PDF/],
    ['literatur_verknuepfen', { ordner: 'ST200', datei: 'Literatur/fehlt.pdf' }, /gibt es in der Nextcloud nicht/],
    ['literatur_verknuepfen', { ordner: 'ST200', datei: '../geheim.pdf' }, /PDF im Rohdaten-Ordner/],
    ['karte_schreiben', { ordner: 'ST200', titel: 'Quelle', art: 'Literatur', herkunft: 'Gedächtnis', text: 'Das steht so in der Literatur.' }, /DOI/],
    ['datei_ablegen', { ordner: 'ST200', quelle: path.join(wurzel, 'Claude', '.obsidian', 'plugins', 'laborbuch', 'data.json') }, /nicht abgelegt/],
    ['eintrag_lesen', { ordner: '../ST200' }, /gibt es nicht/]
  ] as const) {
    const r = await werkzeug(name, args)
    assert.ok(r.isError, `${name} hätte scheitern sollen`)
    assert.match(r.content[0].text, muster)
  }
  assert.equal(geaendert.length, anzahl)
  // eine Karte geht auch bei einem alten Eintrag
  assert.ok(!(await werkzeug('karte_schreiben', { ordner: 'ST250', titel: 'Frage', art: 'Frage', herkunft: 'Durchsicht', text: 'Welche Base?' })).isError)
  assert.match(fs.readFileSync(path.join(wurzel, 'Claude', 'Laborbuch', 'ST250', 'ST250.md'), 'utf8'), /^---\ntyp: ansatz\nnr: ST250\nedukte: \[\]\n---\n# ST250\n\n## Claude\n\n### Frage\n/)
})

test('Werkzeuge: Werte ändern mit Herkunft, Tabelle rechnet mit, Zeilen entfernen, Beschreibung, Dateien', async () => {
  const ordner = 'ST201'
  const s = new Schreibzugriff(path.join(wurzel, 'Claude'))
  await s.neu({ nr: ordner, datum: '2026-10-22', projekt: 'Projekt A', titel: 'Werte' })
  // Der Nutzer hat den Bezug in die leere erste Zeile eingetragen, Claude überträgt eine Folie (erfundene Zahlen)
  const e = (await s.lade(ordner))!
  await s.speichere(ordner, e.stempel, [{ art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 0], wert: { name: 'Amin', rolle: 'edukt', bezug: true, mw: '250.00' } }])
  assert.match((await werkzeug('zeile_hinzufuegen', { ordner, name: 'Säurechlorid', rolle: 'edukt', mw: '400.00', aequiv: '1.2', menge_mg: '192' })).content[0].text, /rechnet die App aus den Äquivalenten/)
  assert.ok(!(await werkzeug('zeile_hinzufuegen', { ordner, name: 'TFA', rolle: 'reagenz', stufe: 2, mw: '114.02', volumen_mL: '1', dichte: '1.48' })).isError)
  const m = await werkzeug('wert_setzen', { ordner, bereich: 'stoff', zeile: 'Amin', feld: 'menge_mg', wert: '100' })
  assert.match(m.content[0].text, /TFA folgt den Äquivalenten/)
  // das Datum hat der Nutzer eingetragen: ersetzen nur mit ueberschreiben (Auswertung der Chats vom 19.11.2026, Fund A 1)
  const geschuetzt = await werkzeug('wert_setzen', { ordner, bereich: 'kopf', feld: 'datum', wert: '2026-10-17' })
  assert.ok(geschuetzt.isError)
  assert.match(geschuetzt.content[0].text, /datum ist "2026-10-22" \(von .*ueberschreiben: true/)
  assert.ok(!(await werkzeug('wert_setzen', { ordner, bereich: 'kopf', feld: 'datum', wert: '2026-10-17', ueberschreiben: true })).isError)
  const f = (await s.lade(ordner))!.felder as any
  assert.deepEqual(f.ansaetze[0].stoffe[0], { name: 'Amin', rolle: 'edukt', bezug: true, mw: '250.00', menge_mg: '100', herkunft: { menge_mg: 'claude' } })
  assert.equal(f.ansaetze[0].stoffe[1].menge_mg, undefined)
  assert.equal(f.ansaetze[0].stoffe[2].stufe, 2)
  assert.equal(f.datum, '2026-10-17')
  assert.deepEqual(f.herkunft, { datum: 'claude' })

  // Überschrift einer Stufe (seit 03.11.2026): wie in der App unter stufennamen; nur vorhandene Stufen, leer entfernt
  const st = await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'stufenname', stufe: 2, wert: 'Stufe 2 - Boc-Abspaltung' })
  assert.match(st.content[0].text, /Stufe 2 in ST201: "" → "Stufe 2 - Boc-Abspaltung"/)
  assert.deepEqual(((await s.lade(ordner))!.felder as any).ansaetze[0].stufennamen, { '2': 'Stufe 2 - Boc-Abspaltung' })
  assert.match((await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'stufenname', stufe: 3, wert: 'x' })).content[0].text, /Stufe 3 gibt es/)
  assert.match((await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'stufenname', wert: 'x' })).content[0].text, /Nummer der Stufe/)
  assert.ok(!(await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'stufenname', stufe: 2, wert: '' })).isError)
  assert.equal(((await s.lade(ordner))!.felder as any).ansaetze[0].stufennamen, undefined)

  // Text einer Stufe (Tabelle mit Beschreibung, seit 09.11.2026): mehrzeilig, als Block im Kopf; leer entfernt das Feld
  const tx = await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'stufentext', stufe: 2, wert: 'In DCM gelöst.\n\n- 2 h bei RT gerührt' })
  assert.match(tx.content[0].text, /Text zu Stufe 2 in ST201 eingetragen/)
  assert.deepEqual(((await s.lade(ordner))!.felder as any).ansaetze[0].stufentexte, { '2': 'In DCM gelöst.\n\n- 2 h bei RT gerührt' })
  assert.match(fs.readFileSync(path.join(wurzel, 'Claude', 'Laborbuch', ordner, `${ordner}.md`), 'utf8').replace(/\r\n/g, '\n'), /stufentexte:\n\s+"2": \|-?\n\s+In DCM gelöst\./)
  assert.match((await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'stufentext', stufe: 3, wert: 'x' })).content[0].text, /Stufe 3 gibt es/)
  assert.match((await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'stufentext', stufe: 2, wert: 'Neu' })).content[0].text, /ersetzt \(vorher: "In DCM gelöst\./)
  assert.ok(!(await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'stufentext', stufe: 2, wert: '' })).isError)
  assert.equal(((await s.lade(ordner))!.felder as any).ansaetze[0].stufentexte, undefined)

  // freie Textfelder (seit 10.11.2026): anlegen, ersetzen, entfernen
  assert.match((await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'textfeld', stufe: 1, wert: 'Aufarbeitung: 3x mit DCM extrahiert' })).content[0].text, /Textfeld 1 in ST201 angelegt/)
  assert.match((await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'textfeld', stufe: 2, wert: 'Zweites' })).content[0].text, /Textfeld 2 in ST201 angelegt/)
  assert.match((await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'textfeld', stufe: 1, wert: 'Neu' })).content[0].text, /ersetzt \(vorher: "Aufarbeitung/)
  assert.deepEqual(((await s.lade(ordner))!.felder as any).ansaetze[0].textfelder, { '1': 'Neu', '2': 'Zweites' })
  assert.ok(!(await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'textfeld', stufe: 1, wert: '' })).isError)
  assert.deepEqual(((await s.lade(ordner))!.felder as any).ansaetze[0].textfelder, { '2': 'Zweites' })
  assert.ok(!(await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'textfeld', stufe: 2, wert: '' })).isError)
  assert.equal(((await s.lade(ordner))!.felder as any).ansaetze[0].textfelder, undefined)

  // Zeilen entfernen, auch eine vom Nutzer (seit 25.10.2026, Wunsch: Claude bearbeitet alles); die Antwort sagt es
  assert.ok(!(await werkzeug('zeile_entfernen', { ordner, zeile: 'TFA' })).isError)
  assert.equal(((await s.lade(ordner))!.felder as any).ansaetze[0].stoffe.length, 2)

  // Beschreibung ergänzen, vorhandener Text bleibt
  assert.ok(!(await werkzeug('beschreibung_ergaenzen', { ordner, text: '- Amin in Pyridin vorgelegt' })).isError)
  assert.ok(!(await werkzeug('beschreibung_ergaenzen', { ordner, text: '- Säurechlorid zugegeben' })).isError)
  assert.match((await s.lade(ordner))!.text, /# ST201 · Werte\n\n- Amin in Pyridin vorgelegt\n\n- Säurechlorid zugegeben\n\n## Analytik/)

  // Datei als Schema ablegen
  const bild = path.join(wurzel, 'Folie_Schema.png')
  fs.writeFileSync(bild, Buffer.from([137, 80, 78, 71]))
  const d = await werkzeug('datei_ablegen', { ordner, quelle: bild, name: 'ST201-A_Schema', als_schema: 'A' })
  assert.ok(!d.isError, d.content[0].text)
  assert.ok(fs.existsSync(path.join(wurzel, 'Claude', 'Laborbuch', ordner, 'Dateien', 'ST201-A_Schema.png')))
  assert.equal(((await s.lade(ordner))!.felder as any).ansaetze[0].schema, 'Dateien/ST201-A_Schema.png')

  // neue Fassung eines Bilds (seit 02.11.2026): die alte in den Papierkorb, die neue unter ihrem Namen
  const dateien = path.join(wurzel, 'Claude', 'Laborbuch', ordner, 'Dateien')
  fs.writeFileSync(path.join(dateien, 'Spektrum.png'), 'alte Fassung')
  const damals = new Date('2026-10-20T10:00:00Z')
  fs.utimesSync(path.join(dateien, 'Spektrum.png'), damals, damals)
  const neu = path.join(wurzel, 'Spektrum_v2.png')
  fs.writeFileSync(neu, 'neue Fassung')
  const ers = await werkzeug('datei_ablegen', { ordner, quelle: neu, ersetzt: 'Spektrum.png' })
  assert.ok(!ers.isError, ers.content[0].text)
  assert.equal(fs.readFileSync(path.join(dateien, 'Spektrum.png'), 'utf8'), 'neue Fassung')
  // Zeit der alten Fassung + 1 s: bleibt unter „Bilder“ an ihrem Platz, die Nextcloud sieht trotzdem die Änderung
  assert.equal(fs.statSync(path.join(dateien, 'Spektrum.png')).mtimeMs, damals.getTime() + 1000)
  assert.ok(!fs.existsSync(path.join(dateien, 'Spektrum_v2.png')))
  const korb = path.join(wurzel, 'Claude', 'Laborbuch', '_Papierkorb', `${ordner}_Bilder`)
  assert.deepEqual(fs.readdirSync(korb).map((n) => fs.readFileSync(path.join(korb, n), 'utf8')), ['alte Fassung'])
  // andere Endung, fehlendes Bild: nichts geändert
  fs.writeFileSync(path.join(wurzel, 'Spektrum.jpg'), 'jpg')
  assert.ok((await werkzeug('datei_ablegen', { ordner, quelle: path.join(wurzel, 'Spektrum.jpg'), ersetzt: 'Spektrum.png' })).isError)
  assert.ok((await werkzeug('datei_ablegen', { ordner, quelle: neu, ersetzt: 'Gibtsnicht.png' })).isError)
  assert.equal(fs.readFileSync(path.join(dateien, 'Spektrum.png'), 'utf8'), 'neue Fassung')
})

test('Literatur: DOI erkennen, Quelle aus der Eingabe, Anzeige', async () => {
  const { anzeigeTitel, liesQuelle, normDoi } = await import('../src/shared/literatur.ts')
  assert.equal(normDoi('doi: 10.1002/anie.201912345'), '10.1002/anie.201912345')
  assert.equal(normDoi('https://dx.doi.org/10.1039/C9SC01234A'), '10.1039/C9SC01234A')
  assert.equal(normDoi('Smith 2019'), null)
  assert.deepEqual(liesQuelle('https://example.org/paper'), { url: 'https://example.org/paper' })
  assert.equal(liesQuelle('irgendwo'), null)
  assert.equal(anzeigeTitel({ datei: 'Literatur/Beispiel_2019.pdf' }), 'Beispiel_2019')
  assert.equal(anzeigeTitel({ doi: '10.1021/jo00001a001' }), 'doi:10.1021/jo00001a001')
})

test('Werkzeuge: alles bearbeiten wie in der App (Produkte, Ansätze, Bezug, Ansatz-Felder, Beschreibung ändern)', async () => {
  const ordner = 'ST202'
  const s = new Schreibzugriff(path.join(wurzel, 'Claude'))
  await s.neu({ nr: ordner, datum: '2026-10-25', projekt: 'Projekt A', titel: 'Alles' })
  const e = (await s.lade(ordner))!
  await s.speichere(ordner, e.stempel, [
    { art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 0], wert: { name: 'Amin', rolle: 'edukt', bezug: true, mw: '250.00', menge_mg: '100' } },
    { art: 'haengeAn', pfad: ['ansaetze', 0, 'stoffe'], wert: { name: 'Säure', rolle: 'edukt', mw: '300.00', aequiv: '1.1' } },
    // das erste Produkt hat einen Namen, ist also kein leerer Platzhalter mehr (den füllt produkt_hinzufuegen seit 0.99.0)
    { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'name'], wert: 'Hauptprodukt' }
  ])
  const lies = async () => ((await s.lade(ordner))!.felder as any)
  const vorher = (await lies()).ansaetze[0].produkte.map((p: any) => p.id)

  // zweites Produkt: seit 07.11.2026 dieselbe Nummer wie das erste (Wunsch, keine -2), mit Werten, markiert
  assert.equal(vorher[0], ordner)
  const p2 = await werkzeug('produkt_hinzufuegen', { ordner, name: 'Nebenprodukt', ausbeute_mg: '52', ausbeute_prozent: '42' })
  assert.ok(!p2.isError, p2.content[0].text)
  let f = await lies()
  const neu = f.ansaetze[0].produkte[f.ansaetze[0].produkte.length - 1]
  assert.equal(neu.id, vorher[0])
  assert.deepEqual({ ...neu, datum: 'heute' }, { id: vorher[0], name: 'Nebenprodukt', ausbeute_mg: '52', ausbeute_prozent: '42', von: 'claude', datum: 'heute' })
  // dieselbe ID ausdrücklich geht auch; eine ID, die mehrere Zeilen haben, ist mehrdeutig: das Werkzeug fragt nach
  assert.ok(!(await werkzeug('produkt_hinzufuegen', { ordner, id: vorher[0], name: 'Drittes' })).isError)
  assert.match((await werkzeug('wert_setzen', { ordner, bereich: 'produkt', zeile: vorher[0], feld: 'reinheit', wert: '95' })).content[0].text, /mehrere Zeilen/)
  assert.ok(!(await werkzeug('produkt_entfernen', { ordner, zeile: 'Drittes' })).isError)
  // ein Produkt, das schon dasteht (Rückmeldung vom 27.11.2026): nicht noch einmal, auch nicht als Summenformel mit
  // gleicher Molmasse; mit trotzdem: true geht es
  assert.ok(!(await werkzeug('wert_setzen', { ordner, bereich: 'produkt', zeile: 'Nebenprodukt', feld: 'mw', wert: '211.26' })).isError)
  assert.match((await werkzeug('produkt_hinzufuegen', { ordner, name: 'Nebenprodukt' })).content[0].text, /steht schon .*gleicher Name/)
  assert.match((await werkzeug('produkt_hinzufuegen', { ordner, name: 'C14H13NO', mw: '211.27' })).content[0].text, /steht schon .*gleiche Molmasse 211.26/)
  const extra = await werkzeug('produkt_hinzufuegen', { ordner, name: 'C14H13NO', mw: '211.27', trotzdem: true })
  assert.ok(!extra.isError, extra.content[0].text)
  assert.ok(!(await werkzeug('produkt_entfernen', { ordner, zeile: 'C14H13NO' })).isError)
  assert.ok(!(await werkzeug('wert_setzen', { ordner, bereich: 'produkt', zeile: 'Nebenprodukt', feld: 'mw', wert: '' })).isError)
  assert.match((await werkzeug('produkt_hinzufuegen', { ordner, ausbeute_mg: 'viel' })).content[0].text, /keine Zahl/)
  assert.ok(!(await werkzeug('wert_setzen', { ordner, bereich: 'produkt', zeile: 'Nebenprodukt', feld: 'id', wert: `${ordner}-X` })).isError)
  // zurück auf dieselbe Nummer wie das erste Produkt geht auch (wie in der App)
  const zurueck = await werkzeug('wert_setzen', { ordner, bereich: 'produkt', zeile: `${ordner}-X`, feld: 'id', wert: ordner })
  assert.ok(!zurueck.isError, zurueck.content[0].text)
  assert.ok(!(await werkzeug('produkt_entfernen', { ordner, zeile: 'Nebenprodukt' })).isError)
  assert.deepEqual((await lies()).ansaetze[0].produkte.map((p: any) => p.id), vorher)

  // Bezugssubstanz wechseln: genau eine
  assert.ok(!(await werkzeug('wert_setzen', { ordner, bereich: 'stoff', zeile: 'Säure', feld: 'bezug', wert: 'ja' })).isError)
  f = await lies()
  assert.equal(f.ansaetze[0].stoffe[0].bezug, undefined)
  assert.equal(f.ansaetze[0].stoffe[1].bezug, true)
  assert.match((await werkzeug('wert_setzen', { ordner, bereich: 'stoff', zeile: 'Säure', feld: 'bezug', wert: '' })).content[0].text, /genau eine/)

  // Ansatz: Kurztext, zweiter Ansatz als Kopie (Produkt des ersten heißt dann STxxx-A), wieder entfernen
  assert.ok(!(await werkzeug('wert_setzen', { ordner, bereich: 'ansatz', feld: 'titel', wert: 'in DMF' })).isError)
  const b = await werkzeug('ansatz_hinzufuegen', { ordner, kopie_von: 'A', titel: 'in THF' })
  assert.ok(!b.isError, b.content[0].text)
  f = await lies()
  assert.equal(f.ansaetze.length, 2)
  assert.equal(f.ansaetze[0].titel, 'in DMF')
  assert.deepEqual([f.ansaetze[1].id, f.ansaetze[1].titel, f.ansaetze[1].von, f.ansaetze[1].stoffe.length], ['B', 'in THF', 'claude', 2])
  assert.ok(!(await werkzeug('ansatz_entfernen', { ordner, ansatz: 'B' })).isError)
  assert.match((await werkzeug('ansatz_entfernen', { ordner, ansatz: 'A' })).content[0].text, /einzige Ansatz/)

  // Beschreibung: eine Stelle ändern, nur eindeutig, Rest bleibt
  await werkzeug('beschreibung_ergaenzen', { ordner, text: '- 3 h gerührt\n- Produkt als Öl' })
  assert.ok(!(await werkzeug('beschreibung_aendern', { ordner, alt: '3 h', neu: '5 h' })).isError)
  assert.match((await werkzeug('beschreibung_aendern', { ordner, alt: 'gibt es nicht', neu: 'x' })).content[0].text, /steht so nicht/)
  assert.ok(!(await werkzeug('beschreibung_aendern', { ordner, alt: '\n- Produkt als Öl', neu: '' })).isError)
  assert.match((await s.lade(ordner))!.text, /# ST202 · Alles\n\n- 5 h gerührt\n\n## Analytik/)
})

test('Werkzeuge: Peptid-Ansatz direkt ändern (Wunsch vom 26.10.2026), mit Claude-Zeichen, Fehler schreiben nichts', async () => {
  const ordner = 'ST203'
  const s = new Schreibzugriff(path.join(wurzel, 'Claude'))
  assert.deepEqual(await s.neu({ nr: ordner, datum: '2026-10-26', projekt: 'Projekt A', titel: 'Peptid', synthese: 'peptid' }), { ordner })
  const lies = async () => ((await s.lade(ordner))!.felder as any).ansaetze[0].peptid
  // Sequenz und Bedingungen
  let r = await werkzeug('peptid_aendern', { ordner, felder: { sequenz: 'AGK', aequiv_as: '5', aktivator: 'HBTU', vorlage: 'stamm', stamm_base_M: 'pur', stellen: '1' } })
  assert.ok(!r.isError, r.content[0].text)
  let p = await lies()
  assert.deepEqual([p.sequenz, p.aequiv_as, p.aktivator, p.vorlage, p.stamm_base_M, p.stellen], ['AGK', '5', 'HBTU', 'stamm', 'pur', '1'])
  assert.deepEqual(p.herkunft, { sequenz: 'claude', aequiv_as: 'claude', aktivator: 'claude', vorlage: 'claude', stamm_base_M: 'claude', stellen: 'claude' })
  assert.match(r.content[0].text, /aequiv_as: "4" → "5"/)
  // Position: Dmb-Gly, Doppelkupplung, eigene Bedingungen; dann wieder Standard
  r = await werkzeug('peptid_aendern', { ordner, position: 2, baustein: 'Fmoc-(Dmb)Gly-OH', doppelt: 'ja', bedingungen: { aktivator: 'DIC', aequiv_aktivator: '4', base: 'keine' } })
  assert.ok(!r.isError, r.content[0].text)
  p = await lies()
  assert.deepEqual(p.bausteine, [{ pos: 2, name: 'Fmoc-(Dmb)Gly-OH', mw: '447.5', art: 'alt', von: 'claude' }])
  assert.deepEqual(p.doppelt, [2])
  assert.deepEqual(p.bedingungen, [{ pos: 2, aktivator: 'DIC', aequiv_aktivator: '4', base: 'keine', von: 'claude' }])
  // eigener Baustein nur mit Molmasse; D-Form aus dem Namen
  assert.match((await werkzeug('peptid_aendern', { ordner, position: 3, baustein: 'Fmoc-Lys(Xyz)-OH' })).content[0].text, /mw vom Analysenzertifikat/)
  assert.ok(!(await werkzeug('peptid_aendern', { ordner, position: 1, baustein: 'Fmoc-D-Ala-OH' })).isError)
  assert.ok(!(await werkzeug('peptid_aendern', { ordner, position: 3, baustein: 'Fmoc-Lys(Xyz)-OH', mw: '500.1' })).isError)
  p = await lies()
  assert.deepEqual(
    p.bausteine.map((b: any) => [b.pos, b.name, b.art]),
    [
      [1, 'Fmoc-D-Ala-OH', 'alt'],
      [2, 'Fmoc-(Dmb)Gly-OH', 'alt'],
      [3, 'Fmoc-Lys(Xyz)-OH', 'eigen']
    ]
  )
  assert.ok(!(await werkzeug('peptid_aendern', { ordner, position: 2, baustein: 'standard', doppelt: 'nein', bedingungen: 'standard' })).isError)
  p = await lies()
  assert.equal(p.doppelt, undefined)
  assert.equal(p.bedingungen, undefined)
  assert.deepEqual(p.bausteine.map((b: any) => b.pos), [1, 3])
  // Fehler: unbekanntes Feld, falsche Auswahl, keine Zahl, falsche Position, Sonderbuchstabe in der Sequenz; nichts geschrieben
  const vorher = JSON.stringify(await lies())
  for (const [args, muster] of [
    [{ felder: { farbe: 'blau' } }, /gibt es im Peptid-Ansatz nicht/],
    [{ felder: { aktivator: 'XYZ' } }, /Möglich: HATU/],
    [{ felder: { aequiv_as: 'viel' } }, /keine Zahl/],
    [{ position: 9, doppelt: 'ja' }, /Position 9 gibt es nicht/],
    [{ felder: { sequenz: 'AGBK' } }, /Unbekannte Buchstaben in der Sequenz: B/],
    [{ position: 1, bedingungen: { harz: 'Wang' } }, /nicht harz/]
  ] as [Record<string, unknown>, RegExp][]) {
    const x = await werkzeug('peptid_aendern', { ordner, ...args })
    assert.ok(x.isError, JSON.stringify(args))
    assert.match(x.content[0].text, muster)
  }
  assert.equal(JSON.stringify(await lies()), vorher)
  // nur für Peptid-Einträge
  assert.match((await werkzeug('peptid_aendern', { ordner: 'ST200', felder: { aequiv_as: '5' } })).content[0].text, /kein Peptid-Eintrag/)
})

test('Werkzeuge: neuen Eintrag anlegen (seit 03.11.2026), Projekt muss es geben, Nummer nur einmal', async () => {
  assert.match((await werkzeug('eintraege_liste', {})).content[0].text, /\n\nProjekte: Projekt A$/)
  const falsch = await werkzeug('eintrag_anlegen', { nr: 'ST270', projekt: 'Projekt Z', datum: '2026-09-01' })
  assert.ok(falsch.isError)
  assert.match(falsch.content[0].text, /Projekt Z" gibt es nicht \(vorhanden: Projekt A\)/)
  assert.ok((await werkzeug('eintrag_anlegen', { nr: 'ST270', projekt: 'Projekt A', datum: '01.09.2026' })).isError)
  const r = await werkzeug('eintrag_anlegen', { nr: 'ST270', projekt: 'Projekt A', datum: '2026-09-01', titel: 'Übertrag aus dem Heft' })
  assert.ok(!r.isError, r.content[0].text)
  assert.match(r.content[0].text, /Eintrag ST270 angelegt \(Projekt A, 2026-09-01, „Übertrag aus dem Heft“\)/)
  const s = new Schreibzugriff(path.join(wurzel, 'Claude'))
  const f = (await s.lade('ST270'))!.felder as any
  assert.equal(f.format, 2)
  assert.equal(f.datum, '2026-09-01')
  assert.equal(f.titel, 'Übertrag aus dem Heft')
  assert.deepEqual(f.herkunft, { datum: 'claude', titel: 'claude' })
  assert.match((await werkzeug('eintrag_anlegen', { nr: 'st270', projekt: 'Projekt A', datum: '2026-09-02' })).content[0].text, /gibt es schon/)
  // ohne Nummer die nächste freie
  const frei = await werkzeug('eintrag_anlegen', { projekt: 'Projekt A', datum: '2026-09-03' })
  assert.match(frei.content[0].text, /^Eintrag ST271 angelegt/)
})

test('baustein_setzen: Angaben je Well, Volumen und Stammlösung bleiben, wenn nicht mitgeschickt (Prüfung vom 07.11.2026)', async () => {
  const ordner = 'ST206'
  const s = new Schreibzugriff(path.join(wurzel, 'Claude'))
  await s.neu({ nr: ordner, datum: '2026-10-25', projekt: 'Projekt A', titel: 'Platte' })
  const e = (await s.lade(ordner))!
  await s.speichere(ordner, e.stempel, [
    { art: 'setze', pfad: ['platte'], wert: { format: 96, proben: [{ name: 'X' }], wells: { A1: 0 }, info: { A1: { c: '10', einheit: 'µM', rep: 1, notiz: 'Luftblase' }, A2: { c: '5', herkunft: 'reihe' } } } },
    { art: 'setze', pfad: ['verduennung'], wert: { start: '10', einheit: 'µM', faktor: '2', stufen: '8', volumen_uL: '100', stamm: '1000' } }
  ])
  const lies = async () => ((await s.lade(ordner))!.felder as any)
  // eine Probe dazu, ohne info: die Angaben je Well bleiben
  const r = await werkzeug('baustein_setzen', { ordner, feld: 'platte', wert: { format: 96, proben: [{ name: 'X' }, { name: 'Y' }], wells: { A1: 0, B1: 1 } } })
  assert.ok(!r.isError, r.content[0].text)
  let f = await lies()
  assert.deepEqual(f.platte.info, { A1: { c: '10', einheit: 'µM', rep: 1, notiz: 'Luftblase' }, A2: { c: '5', herkunft: 'reihe' } })
  assert.deepEqual(f.platte.wells, { A1: 0, B1: 1 })
  // mitgeschickte info wird geprüft: Wells außerhalb der Platte, unbekannte Felder und ein Replikat ohne Zahl fallen weg
  assert.ok(!(await werkzeug('baustein_setzen', { ordner, feld: 'platte', wert: { format: 96, proben: [{ name: 'X' }], wells: {}, info: { A1: { c: '2', rep: 'zwei', foo: 1 }, Z9: { c: '1' } } } })).isError)
  f = await lies()
  assert.deepEqual(f.platte.info, { A1: { c: '2' } })
  // Verdünnung: Volumen und Stammlösung bleiben, wenn nicht genannt
  assert.ok(!(await werkzeug('baustein_setzen', { ordner, feld: 'verduennung', wert: { start: '20', einheit: 'µM', faktor: '3', stufen: '6' } })).isError)
  assert.deepEqual((await lies()).verduennung, { start: '20', einheit: 'µM', faktor: '3', stufen: '6', volumen_uL: '100', stamm: '1000' })
})

test('baustein_setzen stoppuhr: Zeitzone nötig, nicht genannte Teile bleiben, ende: null läuft weiter (Prüfung vom 08.11.2026)', async () => {
  const ordner = 'ST298'
  const s = new Schreibzugriff(path.join(wurzel, 'Claude'))
  await s.neu({ nr: ordner, datum: '2026-11-08', projekt: 'Projekt A', titel: 'Stoppuhr' })
  const lies = async () => ((await s.lade(ordner))!.felder as any).stoppuhr
  const start = '2026-11-08T10:00:00+01:00'
  const m1 = { zeit: '2026-11-08T10:05:00+01:00', text: 'Analyse entnommen' }
  assert.ok((await werkzeug('baustein_setzen', { ordner, feld: 'stoppuhr', wert: { start: '2026-11-08T10:00:00' } })).isError)
  assert.ok(!(await werkzeug('baustein_setzen', { ordner, feld: 'stoppuhr', wert: { start, marken: [m1] } })).isError)
  // nur ende: Zeitstempel bleiben
  assert.ok(!(await werkzeug('baustein_setzen', { ordner, feld: 'stoppuhr', wert: { ende: '2026-11-08T11:00:00+01:00' } })).isError)
  assert.deepEqual(await lies(), { start, ende: '2026-11-08T11:00:00+01:00', marken: [m1] })
  // nur marken: ende bleibt
  const m2 = { zeit: '2026-11-08T10:30:00+01:00', text: 'Zugabe' }
  assert.ok(!(await werkzeug('baustein_setzen', { ordner, feld: 'stoppuhr', wert: { marken: [m1, m2] } })).isError)
  assert.equal((await lies()).ende, '2026-11-08T11:00:00+01:00')
  // ende: null läuft weiter
  assert.ok(!(await werkzeug('baustein_setzen', { ordner, feld: 'stoppuhr', wert: { ende: null } })).isError)
  assert.deepEqual(await lies(), { start, marken: [m1, m2] })
  assert.ok((await werkzeug('baustein_setzen', { ordner, feld: 'stoppuhr', wert: { marken: [{ zeit: '10:47', text: 'x' }] } })).isError)
})

test('ansatz_uebernehmen: Ansatz aus einem anderen Eintrag, Faktor 2, Schema mit, Ansatz A gefüllt, dann B (08.11.2026)', async () => {
  const vault = path.join(wurzel, 'Claude')
  const s = new Schreibzugriff(vault)
  await s.neu({ nr: 'ST296', datum: '2026-11-01', projekt: 'Projekt A', titel: 'Vorlage' })
  const v = (await s.lade('ST296'))!
  const r1 = await s.speichere('ST296', v.stempel, [
    {
      art: 'setze',
      pfad: ['ansaetze'],
      wert: [
        {
          id: 'A',
          schema: 'Dateien/ST296-A_Schema.svg',
          chemdraw: 'Dateien/ST296-A_Schema.cdx',
          stufennamen: { '2': 'Cleavage' },
          stoffe: [
            { name: 'Amin', rolle: 'edukt', bezug: true, mw: '150', menge_mg: '200' },
            { name: 'Base', rolle: 'base', aequiv: '2', mw: '101', menge_mg: '269' },
            { name: 'NaH', rolle: 'reagenz', aequiv: '1.2', mw: '24', gehalt_prozent: '60' },
            { name: 'DMF', rolle: 'loesungsmittel', konz_M: '0,5' },
            { name: 'Edukt 2', rolle: 'edukt', bezug: true, stufe: 2, quelle: 'ST296' },
            { name: 'Säure', rolle: 'reagenz', stufe: 2, quelle: 'ST299', aequiv: '1' },
            { name: 'TFA', rolle: 'reagenz', stufe: 2, aequiv: '10' }
          ],
          produkte: [
            { id: 'ST296', name: 'Zwischen', mw: '250', ausbeute_mg: '180' },
            { id: 'ST296', name: 'End', stufe: 2, reinheit: '95' }
          ]
        }
      ]
    }
  ])
  assert.ok(r1.ok, JSON.stringify(r1))
  const dateien = path.join(vault, 'Laborbuch', 'ST296', 'Dateien')
  fs.mkdirSync(dateien, { recursive: true })
  for (const e of ['svg', 'cdx', 'ket']) fs.writeFileSync(path.join(dateien, `ST296-A_Schema.${e}`), `schema ${e}`)
  await s.neu({ nr: 'ST297', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Wiederholung' })
  const lies = async () => ((await s.lade('ST297'))!.felder as any)

  const r = await werkzeug('ansatz_uebernehmen', { ordner: 'ST297', aus: 'ST296', faktor: 2 })
  assert.ok(!r.isError, r.content[0].text)
  let f = await lies()
  assert.equal(f.ansaetze.length, 1)
  const a = f.ansaetze[0]
  assert.equal(a.id, 'A')
  const st = Object.fromEntries(a.stoffe.map((x: any) => [x.name, x]))
  assert.equal(st.Amin.menge_mg, '400')
  assert.equal(st.Amin.herkunft?.menge_mg, 'claude')
  assert.equal(st.Base.aequiv, '2')
  assert.equal(st.Base.menge_mg, undefined)
  assert.equal(st.NaH.gehalt_prozent, '60')
  assert.equal(st.DMF.konz_M, '0,5')
  assert.equal(st['Edukt 2'].quelle, 'ST297')
  assert.equal(st['Säure'].quelle, 'ST299')
  assert.ok(a.stoffe.every((x: any) => x.von === 'claude'))
  assert.deepEqual(a.produkte.map((p: any) => [p.id, p.name, p.ausbeute_mg, p.reinheit]), [
    ['ST297', 'Zwischen', undefined, undefined],
    ['ST297', 'End', undefined, undefined]
  ])
  assert.deepEqual(a.stufennamen, { '2': 'Cleavage' })
  assert.equal(a.schema, 'Dateien/ST297-A_Schema.svg')
  assert.equal(a.chemdraw, 'Dateien/ST297-A_Schema.cdx')
  for (const e of ['svg', 'cdx', 'ket']) assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST297', 'Dateien', `ST297-A_Schema.${e}`), 'utf8'), `schema ${e}`)
  assert.match(r.content[0].text, /Bezug Stufe 1: Amin 200 → 400/)
  assert.match(r.content[0].text, /ST296-A_Schema\.cdx → ST297-A_Schema\.cdx/)
  assert.match(r.content[0].text, /Verweise umgehängt: Edukt 2 ST296 → ST297/)
  assert.match(r.content[0].text, /Säure aus ST299/)
  // die Vorlage bleibt unverändert
  assert.equal(((await s.lade('ST296'))!.felder as any).ansaetze[0].produkte[0].ausbeute_mg, '180')

  // Ziel-Ansatz A hat jetzt Einträge: ablehnen, nichts ändern
  const nein = await werkzeug('ansatz_uebernehmen', { ordner: 'ST297', aus: 'ST296', ziel_ansatz: 'A' })
  assert.ok(nein.isError)
  assert.match(nein.content[0].text, /hat schon Einträge \(7 Stoffe/)
  // ohne ziel_ansatz: neuer Ansatz B, das bisherige Produkt heißt ST297-A, Schema unter ST297-B
  const b = await werkzeug('ansatz_uebernehmen', { ordner: 'ST297', aus: 'ST296' })
  assert.ok(!b.isError, b.content[0].text)
  f = await lies()
  assert.deepEqual(f.ansaetze.map((x: any) => x.id), ['A', 'B'])
  assert.equal(f.ansaetze[0].produkte[0].id, 'ST297-A')
  assert.equal(f.ansaetze[1].produkte[0].id, 'ST297-B')
  assert.equal(f.ansaetze[1].stoffe.find((x: any) => x.name === 'Amin').menge_mg, '200')
  assert.equal(f.ansaetze[1].stoffe.find((x: any) => x.name === 'Edukt 2').quelle, 'ST297-B')
  assert.equal(f.ansaetze[1].chemdraw, 'Dateien/ST297-B_Schema.cdx')
  // derselbe Eintrag als Vorlage und Ziel: ablehnen
  assert.ok((await werkzeug('ansatz_uebernehmen', { ordner: 'ST297', aus: 'ST297' })).isError)
})

// Befunde der Prüfung vom 08.11.2026, je einer mit Probe
test('ansatz_uebernehmen: Mengen, die die App nicht rechnet, bleiben; Verweise auf die Vorlage; Groß- und Kleinschreibung; Varianten (08.11.2026)', async () => {
  const vault = path.join(wurzel, 'Claude')
  const s = new Schreibzugriff(vault)
  await s.neu({ nr: 'ST310', datum: '2026-11-01', projekt: 'Projekt A', titel: 'Vorlage' })
  const v = (await s.lade('ST310'))!
  const r1 = await s.speichere('ST310', v.stempel, [
    {
      art: 'setze',
      pfad: ['ansaetze'],
      wert: [
        {
          id: 'A',
          stoffe: [
            { name: 'Boc-Amin', rolle: 'edukt', bezug: true, mw: '200', menge_g: '8' },
            { name: 'HCl/Dioxan', rolle: 'loesungsmittel', aequiv: '5', volumen_mL: '43' },
            { name: 'nBuLi', rolle: 'reagenz', aequiv: '1.8', volumen_uL: '460' },
            { name: 'TEA', rolle: 'base', aequiv: '3', mw: '101', volumen_uL: '109' },
            { name: 'Base', rolle: 'base', aequiv: '2', mw: '101', menge_mg: '8080' },
            { name: 'Zwischen', rolle: 'edukt', bezug: true, stufe: 2, quelle: 'ST310-A1' },
            { name: 'Säure', rolle: 'reagenz', stufe: 2, aequiv: '1', mw: '100', menge_mg: '4000', quelle: 'ST310-B' }
          ],
          produkte: [{ id: 'ST310-A', name: 'P' }]
        },
        { id: 'B', stoffe: [], produkte: [{ id: 'ST310-B' }] }
      ]
    }
  ])
  assert.ok(r1.ok, JSON.stringify(r1))
  await s.neu({ nr: 'ST311', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Wiederholung' })
  const r = await werkzeug('ansatz_uebernehmen', { ordner: 'ST311', aus: 'ST310', faktor: 2 })
  assert.ok(!r.isError, r.content[0].text)
  const a = ((await s.lade('ST311'))!.felder as any).ansaetze[0]
  const st = Object.fromEntries(a.stoffe.map((x: any) => [x.name, x]))
  // Lösungsmittel mit Äquivalenten ohne Konzentration, Flüssigkeit ohne Molmasse, Volumen ohne Dichte: bleiben, mal 2
  assert.equal(st['HCl/Dioxan'].volumen_mL, '86')
  assert.equal(st['HCl/Dioxan'].herkunft?.volumen_mL, 'claude')
  assert.equal(st.nBuLi.volumen_uL, '920')
  assert.equal(st.TEA.volumen_uL, '218')
  // was die App rechnet, fällt weg
  assert.equal(st.Base.menge_mg, undefined)
  assert.match(r.content[0].text, /nicht rechnen kann[^.]*HCl\/Dioxan 43 → 86 \(volumen_mL\)/)
  // Bezug der Stufe 2 hat keine Menge, Stufe 2 rechnet mit der theoretischen Ausbeute: die Säure-Masse fällt weg
  assert.equal(st['Säure'].menge_mg, undefined)
  // ST310-A1 (Zwischenprodukt dieses Ansatzes) zeigt danach auf den neuen Eintrag; ST310-B ist ein anderer Ansatz
  assert.equal(st.Zwischen.quelle, 'ST311-A1')
  assert.equal(st['Säure'].quelle, 'ST310-B')
  assert.match(r.content[0].text, /anderen Ansatz der Vorlage[^.]*Säure aus ST310-B/)
  assert.doesNotMatch(r.content[0].text, /andere Einträge/)

  // Groß- und Kleinschreibung: dieselbe Vorlage, nichts geändert
  const vorher = fs.readFileSync(path.join(vault, 'Laborbuch', 'ST310', 'ST310.md'), 'utf8')
  const gleich = await werkzeug('ansatz_uebernehmen', { ordner: 'ST310', aus: 'st310', ziel_ansatz: 'A', ersetzen: true, faktor: 2 })
  assert.ok(gleich.isError)
  assert.match(gleich.content[0].text, /derselbe Eintrag/)
  assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST310', 'ST310.md'), 'utf8'), vorher)

  // Screening: ein Ansatz mit Varianten-Produkten ST312-A, ST312-B: der neue Ansatz bekommt C
  await s.neu({ nr: 'ST312', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Screening' })
  const sc = (await s.lade('ST312'))!
  const r2 = await s.speichere('ST312', sc.stempel, [
    { art: 'setze', pfad: ['ansaetze', 0, 'stoffe'], wert: [{ name: 'X', rolle: 'edukt', bezug: true }] },
    { art: 'setze', pfad: ['ansaetze', 0, 'produkte'], wert: [{ id: 'ST312-A', variante: 'A' }, { id: 'ST312-B', variante: 'B' }] }
  ])
  assert.ok(r2.ok, JSON.stringify(r2))
  const v3 = await werkzeug('ansatz_uebernehmen', { ordner: 'ST312', aus: 'ST310' })
  assert.ok(!v3.isError, v3.content[0].text)
  const f3 = (await s.lade('ST312'))!.felder as any
  assert.deepEqual(f3.ansaetze.map((x: any) => x.id), ['A', 'C'])
  assert.equal(f3.ansaetze[1].produkte[0].id, 'ST312-C')
})

test('ansatz_uebernehmen: frischer Peptid-Eintrag wird gefüllt, Maßstab markiert und gemeldet (08.11.2026)', async () => {
  const vault = path.join(wurzel, 'Claude')
  const s = new Schreibzugriff(vault)
  await s.neu({ nr: 'PT320', datum: '2026-11-01', projekt: 'Projekt A', titel: 'Peptid', synthese: 'peptid' } as any)
  const v = (await s.lade('PT320'))!
  const r1 = await s.speichere('PT320', v.stempel, [
    { art: 'setze', pfad: ['ansaetze', 0, 'peptid', 'sequenz'], wert: 'GLY' },
    { art: 'entferne', pfad: ['ansaetze', 0, 'peptid', 'massstab_umol'] }
  ])
  assert.ok(r1.ok, JSON.stringify(r1))
  await s.neu({ nr: 'PT321', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Peptid neu', synthese: 'peptid' } as any)
  const r = await werkzeug('ansatz_uebernehmen', { ordner: 'PT321', aus: 'PT320', faktor: 2 })
  assert.ok(!r.isError, r.content[0].text)
  const f = (await s.lade('PT321'))!.felder as any
  assert.equal(f.ansaetze.length, 1)
  assert.equal(f.ansaetze[0].peptid.sequenz, 'GLY')
  // ohne eigenen Maßstab rechnete die Vorlage mit 100 µmol (Vorgabe): danach 200, als von Claude markiert
  assert.equal(f.ansaetze[0].peptid.massstab_umol, '200')
  assert.equal(f.ansaetze[0].peptid.herkunft?.massstab_umol, 'claude')
  assert.equal(f.ansaetze[0].produkte[0].id, 'PT321')
  assert.match(r.content[0].text, /Maßstab 100 → 200 µmol/)
})

test('ansatz_uebernehmen: Schema unter dem Namen des Felds, Reste in den Papierkorb, geteilte Datei bleibt, fehlende Datei gemeldet, leere Felder bleiben an ihrer Stelle (08.11.2026)', async () => {
  const vault = path.join(wurzel, 'Claude')
  const s = new Schreibzugriff(vault)
  await s.neu({ nr: 'ST330', datum: '2026-11-01', projekt: 'Projekt A', titel: 'Vorlage' })
  const v = (await s.lade('ST330'))!
  const r0 = await s.speichere('ST330', v.stempel, [
    {
      art: 'setze',
      pfad: ['ansaetze', 0],
      wert: {
        id: 'A',
        schema: 'Dateien/ST330-A_Schema.svg',
        schemata: [{ marke: 'B' }, { schema: 'Dateien/ST330-A-3_Schema.svg', marke: 'C' }],
        stoffe: [{ name: 'Amin', rolle: 'edukt', bezug: true, mw: '150', menge_mg: '200' }],
        produkte: [{ id: 'ST330' }]
      }
    }
  ])
  assert.ok(r0.ok, JSON.stringify(r0))
  const qd = path.join(vault, 'Laborbuch', 'ST330', 'Dateien')
  fs.mkdirSync(qd, { recursive: true })
  fs.writeFileSync(path.join(qd, 'ST330-A_Schema.svg'), '<svg>neu</svg>')
  fs.writeFileSync(path.join(qd, 'ST330-A-3_Schema.svg'), '<svg>drei</svg>')
  // Ziel mit liegengebliebenen Dateien unter ST331-A_Schema (z. B. nach einem entfernten Schema)
  await s.neu({ nr: 'ST331', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Wiederholung' })
  const zd = path.join(vault, 'Laborbuch', 'ST331', 'Dateien')
  fs.mkdirSync(zd, { recursive: true })
  fs.writeFileSync(path.join(zd, 'ST331-A_Schema.svg'), '<svg>alt</svg>')
  fs.writeFileSync(path.join(zd, 'ST331-A_Schema.ket'), '{"alt":1}')
  const r = await werkzeug('ansatz_uebernehmen', { ordner: 'ST331', aus: 'ST330' })
  assert.ok(!r.isError, r.content[0].text)
  const a = ((await s.lade('ST331'))!.felder as any).ansaetze[0]
  assert.equal(a.schema, 'Dateien/ST331-A_Schema.svg')
  assert.equal(fs.readFileSync(path.join(zd, 'ST331-A_Schema.svg'), 'utf8'), '<svg>neu</svg>')
  // die alte .ket gehörte zum Namen und liegt jetzt im Papierkorb, nicht mehr neben dem neuen Bild
  assert.ok(!fs.existsSync(path.join(zd, 'ST331-A_Schema.ket')))
  const korb = path.join(vault, 'Laborbuch', '_Papierkorb', 'ST331_Bilder')
  assert.deepEqual(
    fs
      .readdirSync(korb)
      .map((n) => n.slice(n.indexOf('ST331')))
      .sort(),
    ['ST331-A_Schema.ket', 'ST331-A_Schema.svg']
  )
  assert.match(r.content[0].text, /in den Papierkorb/)
  // leeres Feld 2 bleibt an seiner Stelle, Feld 3 heißt -3
  assert.deepEqual(a.schemata, [{ marke: 'B' }, { schema: 'Dateien/ST331-A-3_Schema.svg', marke: 'C' }])

  // fehlende Datei der Vorlage: gemeldet, nicht „kein Reaktionsschema“ (neuer Ansatz B)
  fs.unlinkSync(path.join(qd, 'ST330-A_Schema.svg'))
  const r2 = await werkzeug('ansatz_uebernehmen', { ordner: 'ST331', aus: 'ST330' })
  assert.ok(!r2.isError, r2.content[0].text)
  assert.match(r2.content[0].text, /fehlen auf diesem Rechner[^.]*ST330-A_Schema\.svg/)
  assert.doesNotMatch(r2.content[0].text, /kein Reaktionsschema/)

  // der nächste neue Ansatz wäre C mit ST331-C_Schema; benutzt Ansatz A schon eine Datei dieses Namens, bleibt alles
  fs.writeFileSync(path.join(qd, 'ST330-A_Schema.svg'), '<svg>neu</svg>')
  const z = (await s.lade('ST331'))!
  const r4 = await s.speichere('ST331', z.stempel, [{ art: 'setze', pfad: ['ansaetze', 0, 'chemdraw'], wert: 'Dateien/ST331-C_Schema.cdx' }])
  assert.ok(r4.ok, JSON.stringify(r4))
  fs.writeFileSync(path.join(zd, 'ST331-C_Schema.cdx'), 'cdx')
  const vorher = fs.readFileSync(path.join(vault, 'Laborbuch', 'ST331', 'ST331.md'), 'utf8')
  const r3 = await werkzeug('ansatz_uebernehmen', { ordner: 'ST331', aus: 'ST330' })
  assert.ok(r3.isError)
  assert.match(r3.content[0].text, /gehört auch zu Ansatz A/)
  assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST331', 'ST331.md'), 'utf8'), vorher)
  assert.equal(fs.readFileSync(path.join(zd, 'ST331-C_Schema.cdx'), 'utf8'), 'cdx')
  // nichts halb kopiert
  assert.deepEqual(
    fs.readdirSync(zd).filter((n) => n.startsWith('ST331-C')),
    ['ST331-C_Schema.cdx']
  )
})

test('ansatz_uebernehmen: eigene Stufennamen und Produkt-ID machen einen Ansatz nicht leer; der erste leere wird gefüllt (08.11.2026)', async () => {
  const vault = path.join(wurzel, 'Claude')
  const s = new Schreibzugriff(vault)
  await s.neu({ nr: 'ST340', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Geplant' })
  const v = (await s.lade('ST340'))!
  const r1 = await s.speichere('ST340', v.stempel, [
    { art: 'setze', pfad: ['ansaetze', 0, 'stufennamen'], wert: { '1': 'Boc-Schützung' } },
    { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'id'], wert: 'ST340-Boc' }
  ])
  assert.ok(r1.ok, JSON.stringify(r1))
  const nein = await werkzeug('ansatz_uebernehmen', { ordner: 'ST340', aus: 'ST310', ziel_ansatz: 'A' })
  assert.ok(nein.isError)
  assert.match(nein.content[0].text, /Produkt-ID ST340-Boc/)
  assert.match(nein.content[0].text, /Stufennamen „Boc-Schützung“/)
  // ohne ziel_ansatz: A ist nicht leer, also neuer Ansatz B; Namen des Nutzers bleiben
  const ja = await werkzeug('ansatz_uebernehmen', { ordner: 'ST340', aus: 'ST310' })
  assert.ok(!ja.isError, ja.content[0].text)
  let f = (await s.lade('ST340'))!.felder as any
  assert.deepEqual(f.ansaetze[0].stufennamen, { '1': 'Boc-Schützung' })
  assert.equal(f.ansaetze[0].produkte[0].id, 'ST340-Boc')
  assert.equal(f.ansaetze[1].id, 'B')
  // ein leerer Ansatz C, den der Nutzer angelegt hat, wird beim nächsten Mal gefüllt (nicht D)
  const z = (await s.lade('ST340'))!
  const r2 = await s.speichere('ST340', z.stempel, [{ art: 'haengeAn', pfad: ['ansaetze'], wert: { id: 'C', stoffe: [], produkte: [{ id: 'ST340-C' }] } }])
  assert.ok(r2.ok, JSON.stringify(r2))
  const c = await werkzeug('ansatz_uebernehmen', { ordner: 'ST340', aus: 'ST310' })
  assert.ok(!c.isError, c.content[0].text)
  f = (await s.lade('ST340'))!.felder as any
  assert.deepEqual(f.ansaetze.map((x: any) => x.id), ['A', 'B', 'C'])
  assert.equal(f.ansaetze[2].stoffe.length, 7)
})

// Zweite Prüfrunde vom 08.11.2026
test('ansatz_uebernehmen, Runde 2: abweichende Mengen bleiben, Peptid markiert, Varianten beim Kopieren, Messungen gemeldet, Verweis ohne Buchstaben (08.11.2026)', async () => {
  const vault = path.join(wurzel, 'Claude')
  const s = new Schreibzugriff(vault)
  await s.neu({ nr: 'ST350', datum: '2026-11-01', projekt: 'Projekt A', titel: 'Vorlage' })
  const v = (await s.lade('ST350'))!
  assert.ok(
    (
      await s.speichere('ST350', v.stempel, [
        {
          art: 'setze',
          pfad: ['ansaetze', 0],
          wert: {
            id: 'A',
            stoffe: [
              { name: 'Amin', rolle: 'edukt', bezug: true, mw: '150', menge_mg: '200' },
              // gerundete Äquivalente, die Menge ist das, was eingesetzt wurde: gerechnet wären 223 µL
              { name: 'TEA', rolle: 'base', aequiv: '1.2', mw: '101.19', dichte: '0.726', volumen_uL: '400' },
              { name: 'Kat', rolle: 'katalysator', aequiv: '0', mw: '100', menge_mg: '5' },
              { name: 'Zwischen', rolle: 'edukt', bezug: true, stufe: 2, quelle: 'ST350-1' }
            ],
            produkte: [{ id: 'ST350', name: 'P' }]
          }
        }
      ])
    ).ok
  )
  // Ziel hat schon Ansatz A: neuer Ansatz B
  await s.neu({ nr: 'ST351', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Wiederholung' })
  const z0 = (await s.lade('ST351'))!
  assert.ok((await s.speichere('ST351', z0.stempel, [{ art: 'setze', pfad: ['ansaetze', 0, 'stoffe'], wert: [{ name: 'Eigen', rolle: 'edukt', bezug: true }] }])).ok)
  const r = await werkzeug('ansatz_uebernehmen', { ordner: 'ST351', aus: 'ST350' })
  assert.ok(!r.isError, r.content[0].text)
  const b = ((await s.lade('ST351'))!.felder as any).ansaetze[1]
  const st = Object.fromEntries(b.stoffe.map((x: any) => [x.name, x]))
  assert.equal(st.TEA.volumen_uL, '400')
  assert.match(r.content[0].text, /nicht zu den Äquivalenten passen[^.]*TEA 400 → 400 \(volumen_uL; aus den Äquivalenten wären es 223\)/)
  assert.equal(st.Kat.menge_mg, '5')
  // ST350-1 (ohne Ansatz-Buchstaben) zeigt in den neuen Ansatz B, nicht in A
  assert.equal(st.Zwischen.quelle, 'ST351-B1')

  // ansatz_hinzufuegen mit kopie_von in einem Screening: Varianten bekommen den neuen Buchstaben
  await s.neu({ nr: 'ST352', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Screening' })
  const sc = (await s.lade('ST352'))!
  assert.ok(
    (
      await s.speichere('ST352', sc.stempel, [
        { art: 'setze', pfad: ['ansaetze', 0, 'stoffe'], wert: [{ name: 'X', rolle: 'edukt', bezug: true }] },
        { art: 'setze', pfad: ['ansaetze', 0, 'produkte'], wert: [{ id: 'ST352-A', variante: 'A' }, { id: 'ST352-B', variante: 'B' }] }
      ])
    ).ok
  )
  const k = await werkzeug('ansatz_hinzufuegen', { ordner: 'ST352', kopie_von: 'A' })
  assert.ok(!k.isError, k.content[0].text)
  const f2 = (await s.lade('ST352'))!.felder as any
  assert.deepEqual(f2.ansaetze.map((x: any) => x.id), ['A', 'C'])
  assert.deepEqual(f2.ansaetze[1].produkte.map((p: any) => p.id), ['ST352-C-A', 'ST352-C-B'])

  // ein leerer Ansatz behält seine ID, Messungen daran bleiben verknüpft
  await s.neu({ nr: 'ST353', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Leer mit Daten' })
  const l = (await s.lade('ST353'))!
  assert.ok(
    (
      await s.speichere('ST353', l.stempel, [
        { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'id'], wert: 'ST353-A' },
        { art: 'setze', pfad: ['daten'], wert: [{ pfad: 'NMR/ST353_1H', zu: 'ST353-A' }] }
      ])
    ).ok
  )
  const r3 = await werkzeug('ansatz_uebernehmen', { ordner: 'ST353', aus: 'ST350' })
  assert.ok(!r3.isError, r3.content[0].text)
  const f3 = (await s.lade('ST353'))!.felder as any
  assert.equal(f3.ansaetze[0].produkte[0].id, 'ST353-A')
  assert.doesNotMatch(r3.content[0].text, /nicht mehr gibt/)

  // ersetzen: eigene Produkt-ID mit Messung; die Ablehnung nennt die Messung, danach meldet die Antwort sie
  await s.neu({ nr: 'ST354', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Ersetzen' })
  const e4 = (await s.lade('ST354'))!
  assert.ok(
    (
      await s.speichere('ST354', e4.stempel, [
        { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0], wert: { id: 'ST354-Boc', ausbeute_mg: '40' } },
        { art: 'setze', pfad: ['daten'], wert: [{ pfad: 'NMR/ST354_1H', zu: 'ST354-Boc' }] }
      ])
    ).ok
  )
  const nein = await werkzeug('ansatz_uebernehmen', { ordner: 'ST354', aus: 'ST350', ziel_ansatz: 'A' })
  assert.ok(nein.isError)
  assert.match(nein.content[0].text, /1 verknüpfte Messung \(NMR\/ST354_1H\)/)
  assert.match(nein.content[0].text, /Ohne ziel_ansatz kommt ein neuer Ansatz dazu/)
  const ja = await werkzeug('ansatz_uebernehmen', { ordner: 'ST354', aus: 'ST350', ziel_ansatz: 'A', ersetzen: true })
  assert.ok(!ja.isError, ja.content[0].text)
  assert.match(ja.content[0].text, /Produkt-ID, die es nicht mehr gibt: NMR\/ST354_1H \(zu ST354-Boc\)/)

  // nur eine Marke am Schema: die Ablehnung sagt genau das
  await s.neu({ nr: 'ST355', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Marke' })
  const m = (await s.lade('ST355'))!
  assert.ok((await s.speichere('ST355', m.stempel, [{ art: 'setze', pfad: ['ansaetze', 0, 'schema_marke'], wert: '1' }])).ok)
  const mk = await werkzeug('ansatz_uebernehmen', { ordner: 'ST355', aus: 'ST350', ziel_ansatz: 'A' })
  assert.ok(mk.isError)
  assert.match(mk.content[0].text, /eine Marke am Schema \(„1“\)/)
})

test('ansatz_uebernehmen, Runde 2: Peptidwerte markiert, Maßstab unlesbar ehrlich gemeldet, „+ Ansatz“-Peptid gilt als leer (08.11.2026)', async () => {
  const vault = path.join(wurzel, 'Claude')
  const s = new Schreibzugriff(vault)
  await s.neu({ nr: 'PT360', datum: '2026-11-01', projekt: 'Projekt A', titel: 'Peptid', synthese: 'peptid' } as any)
  const v = (await s.lade('PT360'))!
  assert.ok(
    (
      await s.speichere('PT360', v.stempel, [
        { art: 'setze', pfad: ['ansaetze', 0, 'peptid', 'sequenz'], wert: 'GLYK' },
        { art: 'setze', pfad: ['ansaetze', 0, 'peptid', 'harz'], wert: '2-CTC' },
        { art: 'setze', pfad: ['ansaetze', 0, 'peptid', 'massstab_umol'], wert: '100 µmol' },
        { art: 'setze', pfad: ['ansaetze', 0, 'peptid', 'bausteine'], wert: [{ pos: 4, name: 'Fmoc-Lys(Mtt)-OH', mw: '624.8', art: 'eigen' }] }
      ])
    ).ok
  )
  // Ziel: Ansatz A mit Einstellungen des Nutzers, dazu B wie „+ Ansatz“ in der App ihn anlegt (Einstellungen von A, leer)
  await s.neu({ nr: 'PT361', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Peptid neu', synthese: 'peptid' } as any)
  const z = (await s.lade('PT361'))!
  const pa = { ...((z.felder as any).ansaetze[0].peptid as object), sequenz: 'AAA', harz: 'Wang' }
  assert.ok(
    (
      await s.speichere('PT361', z.stempel, [
        { art: 'setze', pfad: ['ansaetze', 0, 'peptid'], wert: pa },
        { art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'id'], wert: 'PT361-A' },
        { art: 'haengeAn', pfad: ['ansaetze'], wert: { id: 'B', peptid: { ...pa, sequenz: '' }, produkte: [{ id: 'PT361-B' }] } }
      ])
    ).ok
  )
  const r = await werkzeug('ansatz_uebernehmen', { ordner: 'PT361', aus: 'PT360', faktor: 2 })
  assert.ok(!r.isError, r.content[0].text)
  const f = (await s.lade('PT361'))!.felder as any
  assert.deepEqual(f.ansaetze.map((x: any) => x.id), ['A', 'B'])
  const p = f.ansaetze[1].peptid
  assert.equal(p.sequenz, 'GLYK')
  assert.equal(p.harz, '2-CTC')
  assert.equal(p.herkunft?.sequenz, 'claude')
  assert.equal(p.herkunft?.harz, 'claude')
  assert.equal(p.bausteine[0].von, 'claude')
  assert.equal(p.massstab_umol, '100 µmol')
  assert.match(r.content[0].text, /Maßstab des Peptids „100 µmol“ nicht lesbar: unverändert übernommen, nicht skaliert/)
  assert.doesNotMatch(r.content[0].text, /weggelassen/)
  // Ansatz A des Nutzers bleibt
  assert.equal(f.ansaetze[0].peptid.harz, 'Wang')
})

test('Schema-Dateien, Runde 2: ersetzen räumt alle Feldplätze, Feld kopieren ohne Zusatz, Ordner Dateien wird angelegt, Bild jünger als die ChemDraw-Datei (08.11.2026)', async () => {
  const vault = path.join(wurzel, 'Claude')
  const s = new Schreibzugriff(vault)
  // Vorlage: Feld 1 mit Bild und ChemDraw, kein weiteres Feld
  await s.neu({ nr: 'ST370', datum: '2026-11-01', projekt: 'Projekt A', titel: 'Vorlage' })
  const v = (await s.lade('ST370'))!
  assert.ok(
    (
      await s.speichere('ST370', v.stempel, [
        { art: 'setze', pfad: ['ansaetze', 0, 'schema'], wert: 'Dateien/ST370-A_Schema.svg' },
        { art: 'setze', pfad: ['ansaetze', 0, 'chemdraw'], wert: 'Dateien/ST370-A_Schema.cdx' },
        { art: 'setze', pfad: ['ansaetze', 0, 'stoffe'], wert: [{ name: 'Amin', rolle: 'edukt', bezug: true, mw: '150', menge_mg: '200' }] }
      ])
    ).ok
  )
  const qd = path.join(vault, 'Laborbuch', 'ST370', 'Dateien')
  fs.mkdirSync(qd, { recursive: true })
  fs.writeFileSync(path.join(qd, 'ST370-A_Schema.cdx'), 'cdx')
  fs.writeFileSync(path.join(qd, 'ST370-A_Schema.svg'), '<svg>v</svg>')
  // in der Vorlage ist die ChemDraw-Datei jünger als das Bild (in ChemDraw gespeichert, Bild noch nicht neu gezeichnet)
  fs.utimesSync(path.join(qd, 'ST370-A_Schema.svg'), new Date('2026-11-01T10:00:00Z'), new Date('2026-11-01T10:00:00Z'))
  fs.utimesSync(path.join(qd, 'ST370-A_Schema.cdx'), new Date('2026-11-01T11:00:00Z'), new Date('2026-11-01T11:00:00Z'))
  // Ziel ohne Ordner Dateien: wird angelegt
  await s.neu({ nr: 'ST371', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Neu' })
  fs.rmSync(path.join(vault, 'Laborbuch', 'ST371', 'Dateien'), { recursive: true, force: true })
  const r = await werkzeug('ansatz_uebernehmen', { ordner: 'ST371', aus: 'ST370' })
  assert.ok(!r.isError, r.content[0].text)
  const zd = path.join(vault, 'Laborbuch', 'ST371', 'Dateien')
  // die Kopien tragen die Zeiten der Vorlage: die App sieht dasselbe Verhältnis (Bild älter, wird neu gezeichnet)
  assert.equal(fs.statSync(path.join(zd, 'ST371-A_Schema.svg')).mtime.toISOString(), '2026-11-01T10:00:00.000Z')
  assert.equal(fs.statSync(path.join(zd, 'ST371-A_Schema.cdx')).mtime.toISOString(), '2026-11-01T11:00:00.000Z')

  // Ziel ST372: Ansatz A mit Feld 1 und Feld 2 des Nutzers; ersetzen mit einer Vorlage ohne Feld 2
  await s.neu({ nr: 'ST372', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Vorhanden' })
  const z = (await s.lade('ST372'))!
  assert.ok(
    (
      await s.speichere('ST372', z.stempel, [
        { art: 'setze', pfad: ['ansaetze', 0, 'schema'], wert: 'Dateien/ST372-A_Schema.svg' },
        { art: 'setze', pfad: ['ansaetze', 0, 'schemata'], wert: [{ schema: 'Dateien/ST372-A-2_Schema.svg' }] },
        { art: 'setze', pfad: ['ansaetze', 0, 'stoffe'], wert: [{ name: 'Eigen', rolle: 'edukt', bezug: true }] }
      ])
    ).ok
  )
  const zd2 = path.join(vault, 'Laborbuch', 'ST372', 'Dateien')
  fs.mkdirSync(zd2, { recursive: true })
  for (const n of ['ST372-A_Schema.svg', 'ST372-A_Schema.ket', 'ST372-A-2_Schema.svg', 'ST372-A-2_Schema.ket']) fs.writeFileSync(path.join(zd2, n), `Original ${n}`)
  const r2 = await werkzeug('ansatz_uebernehmen', { ordner: 'ST372', aus: 'ST370', ziel_ansatz: 'A', ersetzen: true })
  assert.ok(!r2.isError, r2.content[0].text)
  // unter den Feldnamen liegen nur noch kopierte Dateien; die vier des Nutzers im Papierkorb, nichts gelöscht
  assert.deepEqual(fs.readdirSync(zd2).sort(), ['ST372-A_Schema.cdx', 'ST372-A_Schema.svg'])
  assert.equal(fs.readFileSync(path.join(zd2, 'ST372-A_Schema.svg'), 'utf8'), '<svg>v</svg>')
  const korb = fs.readdirSync(path.join(vault, 'Laborbuch', '_Papierkorb', 'ST372_Bilder')).map((n) => n.slice(n.indexOf('ST372')))
  assert.deepEqual(korb.sort(), ['ST372-A-2_Schema.ket', 'ST372-A-2_Schema.svg', 'ST372-A_Schema.ket', 'ST372-A_Schema.svg'])

  // weitere Fassungen unter demselben Feld (…_Schema_2.cdx, wie ChemDraw sie anlegt) gehören dazu: beim Ersetzen in den
  // Papierkorb, sonst öffnete ChemDraw im neuen Ansatz die alte Zeichnung des Nutzers
  const z3 = (await s.lade('ST372'))!
  assert.ok((await s.speichere('ST372', z3.stempel, [{ art: 'setze', pfad: ['ansaetze', 0, 'chemdraw'], wert: 'Dateien/ST372-A_Schema_2.cdx' }])).ok)
  fs.writeFileSync(path.join(zd2, 'ST372-A_Schema_2.cdx'), 'Original cdx 2')
  const r3 = await werkzeug('ansatz_uebernehmen', { ordner: 'ST372', aus: 'ST370', ziel_ansatz: 'A', ersetzen: true })
  assert.ok(!r3.isError, r3.content[0].text)
  assert.ok(!fs.existsSync(path.join(zd2, 'ST372-A_Schema_2.cdx')))
  assert.ok(fs.readdirSync(path.join(vault, 'Laborbuch', '_Papierkorb', 'ST372_Bilder')).some((n) => n.endsWith('_ST372-A_Schema_2.cdx')))

  // Zurücknehmen meldet, was nicht ging, statt es zu verschlucken
  const nicht = await s.schemaZuruecknehmen('ST372', [], [{ von: 'Dateien/ST372-A_Schema.svg', nach: 'Laborbuch/_Papierkorb/ST372_Bilder/gibt-es-nicht.svg' }])
  assert.equal(nicht.length, 1)
  assert.match(nicht[0], /liegt noch im Papierkorb/)
})

test('istLeererAnsatz: Peptid mit Einstellungen eines anderen Ansatzes ist leer, mit eigenen nicht (08.11.2026)', () => {
  const a = { id: 'A', peptid: { ...PEPTID_VORGABEN_TEST, sequenz: 'AAA', harz: 'Wang' }, produkte: [{ id: 'PT9-A' }] }
  const b = { id: 'B', peptid: { ...PEPTID_VORGABEN_TEST, sequenz: '', harz: 'Wang' }, produkte: [{ id: 'PT9-B' }] }
  assert.equal(istLeererAnsatz(b, 'PT9', { andere: [a] }), true)
  assert.equal(istLeererAnsatz(b, 'PT9'), false)
  assert.equal(istLeererAnsatz({ ...b, peptid: { ...b.peptid, checkliste: { '1': true } } }, 'PT9', { andere: [a] }), false)
  assert.equal(istLeererAnsatz({ ...b, peptid: { ...b.peptid, checkliste: { '1': false } } }, 'PT9', { andere: [a] }), true)
})

// Dritte Prüfrunde vom 08.11.2026
test('Runde 3: Zwischenprodukte behalten ihre ID, Bedingungen markiert, unlesbare Menge gemeldet, Kopie ohne Checkliste, Ablehnung genau (08.11.2026)', async () => {
  const vault = path.join(wurzel, 'Claude')
  const s = new Schreibzugriff(vault)
  // Vorlage mit Zwischenprodukt der Variante M (ST380-M1, Stufe 1) und Endprodukt ST380-M (Stufe 2)
  await s.neu({ nr: 'ST380', datum: '2026-11-01', projekt: 'Projekt A', titel: 'Vorlage' })
  const v = (await s.lade('ST380'))!
  assert.ok(
    (
      await s.speichere('ST380', v.stempel, [
        {
          art: 'setze',
          pfad: ['ansaetze', 0],
          wert: {
            id: 'A',
            stoffe: [
              { name: 'Amin', rolle: 'edukt', bezug: true, mw: '100', menge_mg: '100' },
              { name: 'Y', rolle: 'reagenz', aequiv: '1.5', mw: '50', menge_mg: 'ca. 75' },
              { name: 'Zwischen', rolle: 'edukt', bezug: true, stufe: 2, quelle: 'ST380-M1' }
            ],
            produkte: [
              { id: 'ST380-M1', variante: 'M', name: 'Zwischen', stufe: 1 },
              { id: 'ST380-M', variante: 'M', name: 'End', stufe: 2 }
            ]
          }
        }
      ])
    ).ok
  )
  await s.neu({ nr: 'ST381', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Wiederholung' })
  const r = await werkzeug('ansatz_uebernehmen', { ordner: 'ST381', aus: 'ST380' })
  assert.ok(!r.isError, r.content[0].text)
  const a = ((await s.lade('ST381'))!.felder as any).ansaetze[0]
  assert.deepEqual(a.produkte.map((p: any) => p.id), ['ST381-M1', 'ST381-M'])
  assert.equal(a.stoffe.find((x: any) => x.name === 'Zwischen').quelle, 'ST381-M1')
  // „ca. 75“ bleibt wörtlich und wird genannt
  assert.equal(a.stoffe.find((x: any) => x.name === 'Y').menge_mg, 'ca. 75')
  assert.match(r.content[0].text, /nicht lesbar, wörtlich übernommen[^.]*Y „ca\. 75“/)

  // Ansatz kopieren (ansatz_hinzufuegen mit kopie_von): Zwischenprodukt der Variante bleibt unterscheidbar
  const k = await werkzeug('ansatz_hinzufuegen', { ordner: 'ST380', kopie_von: 'A' })
  assert.ok(!k.isError, k.content[0].text)
  const f = (await s.lade('ST380'))!.felder as any
  assert.deepEqual(f.ansaetze[1].produkte.map((p: any) => p.id), ['ST380-B-M1', 'ST380-B-M'])

  // Peptid: eigene Bedingungen je Position tragen von: claude; eine Kopie in der App nimmt die Checkliste nicht mit
  await s.neu({ nr: 'PT382', datum: '2026-11-01', projekt: 'Projekt A', titel: 'Peptid', synthese: 'peptid' } as any)
  const p = (await s.lade('PT382'))!
  assert.ok(
    (
      await s.speichere('PT382', p.stempel, [
        { art: 'setze', pfad: ['ansaetze', 0, 'peptid', 'sequenz'], wert: 'GLY' },
        { art: 'setze', pfad: ['ansaetze', 0, 'peptid', 'bedingungen'], wert: [{ pos: 2, aktivator: 'HBTU' }] },
        { art: 'setze', pfad: ['ansaetze', 0, 'peptid', 'checkliste'], wert: { '1:kupplung': '2026-11-01 10:00' } }
      ])
    ).ok
  )
  await s.neu({ nr: 'PT383', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Peptid neu', synthese: 'peptid' } as any)
  // nur ein Produktname: die Ablehnung nennt kein „Peptid mit eigenen Angaben“
  const z = (await s.lade('PT383'))!
  assert.ok((await s.speichere('PT383', z.stempel, [{ art: 'setze', pfad: ['ansaetze', 0, 'produkte', 0, 'name'], wert: 'Mein Peptid' }])).ok)
  const nein = await werkzeug('ansatz_uebernehmen', { ordner: 'PT383', aus: 'PT382', ziel_ansatz: 'A' })
  assert.ok(nein.isError)
  assert.match(nein.content[0].text, /Angaben bei den Produkten \(name\)/)
  assert.doesNotMatch(nein.content[0].text, /Peptid mit eigenen Angaben/)
  const ja = await werkzeug('ansatz_uebernehmen', { ordner: 'PT383', aus: 'PT382' })
  assert.ok(!ja.isError, ja.content[0].text)
  const pb = ((await s.lade('PT383'))!.felder as any).ansaetze[1].peptid
  assert.equal(pb.bedingungen[0].von, 'claude')
  assert.equal(pb.checkliste, undefined)
  assert.equal(pb.herkunft?.bedingungen, undefined)
  assert.equal(pb.herkunft?.sequenz, 'claude')
  // kopiereAnsatz (Ansatz kopieren in der App) ohne Checkliste und ohne alte Markierungen
  const kopie = kopiereAnsatz({ id: 'A', peptid: { sequenz: 'GLY', checkliste: { '1:kupplung': 'x' }, herkunft: { sequenz: 'claude' } }, produkte: [{ id: 'PT382' }] }, 'PT382', 'B')
  assert.deepEqual(kopie.peptid, { sequenz: 'GLY' })
})

test('Speichern meldet, ob geschrieben wurde; unveraendert erkennt die alte Fassung (08.11.2026)', async () => {
  const vault = path.join(wurzel, 'Claude')
  const s = new Schreibzugriff(vault)
  await s.neu({ nr: 'ST390', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Speichern' })
  const e = (await s.lade('ST390'))!
  assert.equal(await s.unveraendert('ST390', e.stempel), true)
  const ok = await s.speichere('ST390', e.stempel, [{ art: 'setze', pfad: ['titel'], wert: 'Neu' }])
  assert.ok(ok.ok)
  assert.equal(await s.unveraendert('ST390', e.stempel), false)
  // ein Stempel, den es nicht mehr gibt und der nicht gemerkt ist: sicher nichts geschrieben
  const alt = { ...e.stempel, sha256: '0'.repeat(64) }
  const r = await s.speichere('ST390', alt, [{ art: 'setze', pfad: ['titel'], wert: 'Anders' }])
  assert.ok(!r.ok && 'fehler' in r && r.geschrieben === false)
  // Eintrag gibt es nicht: sicher nichts geschrieben
  const n = await s.speichere('ST399', e.stempel, [{ art: 'setze', pfad: ['titel'], wert: 'x' }])
  assert.ok(!n.ok && 'fehler' in n && n.geschrieben === false)
})

// Vierte Prüfrunde vom 08.11.2026
test('Runde 4: gleichzeitige Übernahmen nacheinander, ersetzen nach entferntem Feld, Bericht nennt die echte Quelle, Verweis ohne Datei, Zurücknehmen nur der eigenen Kopie (08.11.2026)', async () => {
  const vault = path.join(wurzel, 'Claude')
  const s = new Schreibzugriff(vault)
  const vorlage = async (nr: string, felder: Record<string, unknown>, dateien: Record<string, string>) => {
    await s.neu({ nr, datum: '2026-11-01', projekt: 'Projekt A', titel: 'Vorlage' })
    const v = (await s.lade(nr))!
    assert.ok((await s.speichere(nr, v.stempel, [{ art: 'setze', pfad: ['ansaetze', 0], wert: { id: 'A', stoffe: [{ name: 'Amin', rolle: 'edukt', bezug: true, mw: '150', menge_mg: '200' }], produkte: [{ id: nr }], ...felder } }])).ok)
    const d = path.join(vault, 'Laborbuch', nr, 'Dateien')
    fs.mkdirSync(d, { recursive: true })
    for (const [n, t] of Object.entries(dateien)) fs.writeFileSync(path.join(d, n), t)
  }
  await vorlage('ST400', { schema: 'Dateien/ST400-A_Schema.svg' }, { 'ST400-A_Schema.svg': '<svg>400</svg>' })
  await vorlage('ST401', { schema: 'Dateien/ST401-A_Schema.svg' }, { 'ST401-A_Schema.svg': '<svg>401</svg>' })
  // zwei Übernahmen gleichzeitig in denselben Eintrag: beide kommen an, je mit eigenem Ansatz und eigener Datei
  await s.neu({ nr: 'ST402', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Ziel' })
  const z0 = (await s.lade('ST402'))!
  assert.ok((await s.speichere('ST402', z0.stempel, [{ art: 'setze', pfad: ['ansaetze', 0, 'stoffe'], wert: [{ name: 'Eigen', rolle: 'edukt', bezug: true }] }])).ok)
  const [x, y] = await Promise.all([werkzeug('ansatz_uebernehmen', { ordner: 'ST402', aus: 'ST400' }), werkzeug('ansatz_uebernehmen', { ordner: 'ST402', aus: 'ST401' })])
  assert.ok(!x.isError, x.content[0].text)
  assert.ok(!y.isError, y.content[0].text)
  const f = (await s.lade('ST402'))!.felder as any
  assert.deepEqual(f.ansaetze.map((a: any) => a.id), ['A', 'B', 'C'])
  const zd = path.join(vault, 'Laborbuch', 'ST402', 'Dateien')
  assert.equal(fs.readFileSync(path.join(zd, 'ST402-B_Schema.svg'), 'utf8'), '<svg>400</svg>')
  assert.equal(fs.readFileSync(path.join(zd, 'ST402-C_Schema.svg'), 'utf8'), '<svg>401</svg>')

  // ersetzen, nachdem in Ansatz A ein mittleres Feld entfernt wurde (das alte Feld 3 steht an Stelle 2)
  await vorlage('ST403', { schema: 'Dateien/ST403-A_Schema.svg', schemata: [{ schema: 'Dateien/ST403-A-2_Schema.svg' }, { schema: 'Dateien/ST403-A-3_Schema.svg' }] }, {
    'ST403-A_Schema.svg': '<svg>1</svg>',
    'ST403-A-2_Schema.svg': '<svg>2</svg>',
    'ST403-A-3_Schema.svg': '<svg>3</svg>'
  })
  await s.neu({ nr: 'ST404', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Ziel' })
  const z1 = (await s.lade('ST404'))!
  assert.ok(
    (
      await s.speichere('ST404', z1.stempel, [
        { art: 'setze', pfad: ['ansaetze', 0, 'stoffe'], wert: [{ name: 'Eigen', rolle: 'edukt', bezug: true }] },
        { art: 'setze', pfad: ['ansaetze', 0, 'schemata'], wert: [{ schema: 'Dateien/ST404-A-3_Schema.svg' }] }
      ])
    ).ok
  )
  fs.mkdirSync(path.join(vault, 'Laborbuch', 'ST404', 'Dateien'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'ST404', 'Dateien', 'ST404-A-3_Schema.svg'), '<svg>Original</svg>')
  const r1 = await werkzeug('ansatz_uebernehmen', { ordner: 'ST404', aus: 'ST403', ziel_ansatz: 'A', ersetzen: true })
  assert.ok(!r1.isError, r1.content[0].text)
  assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST404', 'Dateien', 'ST404-A-3_Schema.svg'), 'utf8'), '<svg>3</svg>')
  assert.ok(fs.readdirSync(path.join(vault, 'Laborbuch', '_Papierkorb', 'ST404_Bilder')).some((n) => n.endsWith('_ST404-A-3_Schema.svg')))

  // Bericht: fehlt die ChemDraw-Datei, steht als Quelle das Bild, nicht die fehlende .cdx
  await vorlage('ST405', { schema: 'Dateien/ST405-A_Schema.svg', chemdraw: 'Dateien/ST405-A_Schema.cdx' }, { 'ST405-A_Schema.svg': '<svg>405</svg>' })
  await s.neu({ nr: 'ST406', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Ziel' })
  const r2 = await werkzeug('ansatz_uebernehmen', { ordner: 'ST406', aus: 'ST405' })
  assert.ok(!r2.isError, r2.content[0].text)
  assert.match(r2.content[0].text, /Reaktionsschema kopiert: ST405-A_Schema\.svg → ST406-A_Schema\.svg/)
  assert.match(r2.content[0].text, /nicht kopiert: Dateien\/ST405-A_Schema\.cdx/)

  // ein anderer Ansatz verweist auf denselben Namen, die Datei fehlt gerade: trotzdem ablehnen
  await s.neu({ nr: 'ST407', datum: '2026-11-08', projekt: 'Projekt A', titel: 'Ziel' })
  const z2 = (await s.lade('ST407'))!
  assert.ok(
    (
      await s.speichere('ST407', z2.stempel, [
        { art: 'setze', pfad: ['ansaetze', 0, 'stoffe'], wert: [{ name: 'Eigen', rolle: 'edukt', bezug: true }] },
        { art: 'setze', pfad: ['ansaetze', 0, 'schema'], wert: 'Dateien/ST407-A_Schema.svg' },
        { art: 'haengeAn', pfad: ['ansaetze'], wert: { id: 'B', schema: 'Dateien/ST407-A_Schema.svg', stoffe: [{ name: 'Eigen', rolle: 'edukt', bezug: true }], produkte: [{ id: 'ST407-B' }] } }
      ])
    ).ok
  )
  const r3 = await werkzeug('ansatz_uebernehmen', { ordner: 'ST407', aus: 'ST400', ziel_ansatz: 'A', ersetzen: true })
  assert.ok(r3.isError)
  assert.match(r3.content[0].text, /gehört auch zu Ansatz B/)
  assert.ok(!fs.existsSync(path.join(vault, 'Laborbuch', 'ST407', 'Dateien', 'ST407-A_Schema.svg')))

  // Zurücknehmen löscht nur, was noch genau die eigene Kopie ist
  const k = await s.uebernehmeSchema('ST400', 'ST406', 'Z', 1, 'Dateien/ST400-A_Schema.svg', undefined)
  assert.ok(!('fehler' in k))
  if ('fehler' in k) return
  fs.writeFileSync(path.join(vault, 'Laborbuch', 'ST406', 'Dateien', 'ST406-Z_Schema.svg'), '<svg>anderer Aufruf</svg>')
  const nicht = await s.schemaZuruecknehmen('ST406', k.geschrieben, [])
  assert.equal(fs.readFileSync(path.join(vault, 'Laborbuch', 'ST406', 'Dateien', 'ST406-Z_Schema.svg'), 'utf8'), '<svg>anderer Aufruf</svg>')
  assert.match(nicht[0], /bleibt liegen/)
})

test('Aus der Auswertung der Chats (11.11.2026): gerechnete Tabelle und Ausschnitte in eintrag_lesen, Karte als überholt, Verknüpfung lösen', async () => {
  const s = new Schreibzugriff(path.join(wurzel, 'Claude'))
  await s.neu({ nr: 'ST320', datum: '2026-11-11', projekt: 'Projekt A', titel: 'Chat-Auswertung' })
  const ordner = 'ST320'
  assert.ok(!(await werkzeug('zeile_hinzufuegen', { ordner, name: 'Edukt', rolle: 'edukt', mw: '100', menge_mg: '100', bezug: true })).isError)
  assert.ok(!(await werkzeug('zeile_hinzufuegen', { ordner, name: 'Base', rolle: 'base', mw: '50', aequiv: '2' })).isError)
  // gerechnet: wie die App rechnet, ohne dass es in der Notiz steht
  const tab = JSON.parse((await werkzeug('eintrag_lesen', { ordner, teil: 'tabelle' })).content[0].text)
  const base = tab.gerechnet[0].zeilen.find((z: { name: string }) => z.name === 'Base')
  assert.equal(base.n_mmol, 2)
  assert.equal(base.m_mg, 100)
  assert.equal(tab.text, undefined)
  const alles = JSON.parse((await werkzeug('eintrag_lesen', { ordner })).content[0].text)
  assert.ok(Array.isArray(alles.gerechnet) && Array.isArray(alles.dateien) && typeof alles.text === 'string')
  assert.match((await werkzeug('eintrag_lesen', { ordner, teil: 'kopf' })).content[0].text, /teil ist alles/)
  // Karte als überholt kennzeichnen: der alte Wortlaut bleibt, zweimal geht nicht, unbekannter Titel auch nicht
  assert.ok(!(await werkzeug('karte_schreiben', { ordner, titel: 'Erste Lesung', art: 'Auswertung', herkunft: 'vermutet', text: '**Der Peak ist das Produkt.**' })).isError)
  const b = await werkzeug('karte_berichtigen', { ordner, titel: 'Erste Lesung', grund: 'Der Peak ist ein Addukt, siehe Karte Korrektur.' })
  assert.ok(!b.isError, b.content[0].text)
  const karten = JSON.parse((await werkzeug('eintrag_lesen', { ordner, teil: 'karten' })).content[0].text).karten as string
  assert.match(karten, /### Erste Lesung\n\*Auswertung · .*\*\n\n\*\*Überholt \(\d\d\.\d\d\.\d{4}\):\*\* Der Peak ist ein Addukt, siehe Karte Korrektur\.\n\n\*\*Der Peak ist das Produkt\.\*\*/)
  assert.match((await werkzeug('karte_berichtigen', { ordner, titel: 'Erste Lesung', grund: 'noch einmal' })).content[0].text, /schon als überholt/)
  assert.ok((await werkzeug('karte_berichtigen', { ordner, titel: 'Gibt es nicht', grund: 'x' })).isError)
  // Verknüpfung anlegen und wieder lösen
  assert.ok(!(await werkzeug('daten_verknuepfen', { ordner, pfad: 'NMR/ST200_1H', art: 'NMR', notiz: '1H' })).isError)
  const l = await werkzeug('daten_verknuepfen', { ordner, pfad: 'NMR/ST200_1H', loesen: true })
  assert.match(l.content[0].text, /gelöst \(war: NMR, 1H, verknüpft von claude\)/)
  assert.match((await werkzeug('daten_verknuepfen', { ordner, pfad: 'NMR/ST200_1H', loesen: true })).content[0].text, /nicht verknüpft/)
  const dat = JSON.parse((await werkzeug('eintrag_lesen', { ordner, teil: 'dateien' })).content[0].text)
  assert.deepEqual(dat.daten, [])
  assert.ok(Array.isArray(dat.dateien))
})

test('auf_rohdaten_warten: trägt ein, nennt was schon da ist, abbrechen beendet', async () => {
  process.env.LABORBUCH_WARTEN_DATEI = path.join(wurzel, 'home', 'warten.json')
  try {
    const r = await werkzeug('auf_rohdaten_warten', { ordner: 'ST200', auftrag: 'LC-MS auswerten', stunden: 2 })
    assert.ok(!r.isError, r.content[0].text)
    assert.match(r.content[0].text, /^Eingetragen: Warten auf neue Rohdaten zu ST200/)
    assert.match(r.content[0].text, /Schon da \(zählt nicht als neu\): NMR\/ST200_1H/)
    assert.match((await werkzeug('auf_rohdaten_warten', { ordner: 'ST200' })).content[0].text, /auftrag fehlt/)
    const b = await werkzeug('auf_rohdaten_warten', { ordner: 'ST200', abbrechen: true })
    assert.match(b.content[0].text, /^Warten beendet: neue Rohdaten zu ST200/)
    assert.match((await werkzeug('auf_rohdaten_warten', { ordner: 'ST200', abbrechen: true })).content[0].text, /auf nichts gewartet/)
  } finally {
    delete process.env.LABORBUCH_WARTEN_DATEI
  }
})

test('Aus der Auswertung der Chats (19.11.2026): leere Produktzeile wird gefüllt, eigene Bezugssubstanz je Variante, Herkunft beim Entfernen', async () => {
  const r = await werkzeug('eintrag_anlegen', { nr: 'ST280', projekt: 'Projekt A', datum: '2026-11-19', titel: 'Probe' })
  assert.ok(!r.isError, r.content[0].text)
  const s = new Schreibzugriff(path.join(wurzel, 'Claude'))
  // das erste Produkt kommt in die leere Produktzeile des neuen Eintrags, kein zweites daneben
  const p = await werkzeug('produkt_hinzufuegen', { ordner: 'ST280', name: 'Produkt X', mw: '100.0' })
  assert.match(p.content[0].text, /in die leere Produktzeile eingetragen/)
  let f = (await s.lade('ST280'))!.felder as any
  assert.equal(f.ansaetze[0].produkte.length, 1)
  assert.deepEqual([f.ansaetze[0].produkte[0].id, f.ansaetze[0].produkte[0].name], ['ST280', 'Produkt X'])
  assert.match((await werkzeug('produkt_hinzufuegen', { ordner: 'ST280', name: 'Produkt Y' })).content[0].text, /2\. Produkt/)
  // Bezugssubstanz der Grundmischung und eine eigene der Variante B; eine zweite ohne Variante wird abgelehnt
  assert.ok(!(await werkzeug('zeile_hinzufuegen', { ordner: 'ST280', name: 'Edukt', rolle: 'edukt', bezug: true, mw: '100', menge_mg: '100' })).isError)
  const v = await werkzeug('zeile_hinzufuegen', { ordner: 'ST280', name: 'Edukt B', rolle: 'edukt', bezug: true, variante: 'B', mw: '120', menge_mg: '60' })
  assert.ok(!v.isError, v.content[0].text)
  assert.ok((await werkzeug('zeile_hinzufuegen', { ordner: 'ST280', name: 'Noch eins', rolle: 'edukt', bezug: true, mw: '50' })).isError)
  f = (await s.lade('ST280'))!.felder as any
  assert.ok(!pruefeEintrag(f).some((b: { meldung: string }) => /Mehr als eine Bezugssubstanz/.test(b.meldung)))
  // eine Zeile, wie sie die Übernahme eines Schemas schreibt (Summenformel als Name, herkunft ketcher, ohne von)
  await s.speichere('ST280', (await s.lade('ST280'))!.stempel, [{ art: 'haengeAn', pfad: ['ansaetze', 0, 'produkte'], wert: { id: 'ST280', name: 'C7H6O2', smiles: 'OC(=O)c1ccccc1', mw: '122.12', herkunft: { mw: 'ketcher' } } }])
  assert.match((await werkzeug('produkt_entfernen', { ordner: 'ST280', zeile: 3 })).content[0].text, /aus der Übernahme eines Schemas/)
})

// Auswertung der Chats vom 19.11.2026, Fund A 1: der Nutzer trägt parallel ein. Werte des Nutzers ersetzt wert_setzen nur
// mit ueberschreiben; der nächste Aufruf nennt, was sich seit Claudes letztem Zugriff geändert hat.
test('Werkzeuge: Werte des Nutzers geschützt, Änderungen seit dem letzten Zugriff gemeldet', async () => {
  const s = new Schreibzugriff(path.join(wurzel, 'Claude'))
  await s.neu({ nr: 'ST285', datum: '2026-11-19', projekt: 'Projekt A', titel: 'Parallel' })
  let e = (await s.lade('ST285'))!
  await s.speichere('ST285', e.stempel, [{ art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 0], wert: { name: 'Amin', rolle: 'edukt', bezug: true, mw: '250.00', aequiv: '1.0' } }])
  assert.ok(!(await werkzeug('eintrag_lesen', { ordner: 'ST285' })).isError)
  // Wert des Nutzers: abgelehnt, mit dem alten Wert in der Meldung
  const abgelehnt = await werkzeug('wert_setzen', { ordner: 'ST285', bereich: 'stoff', zeile: 'Amin', feld: 'mw', wert: '251.3' })
  assert.ok(abgelehnt.isError)
  assert.match(abgelehnt.content[0].text, /Zeile 1 \(Amin\): mw ist "250.00"/)
  // eine eigene Zeile von Claude ändern geht
  assert.ok(!(await werkzeug('zeile_hinzufuegen', { ordner: 'ST285', name: 'THF', rolle: 'loesungsmittel' })).isError)
  const eigen = await werkzeug('wert_setzen', { ordner: 'ST285', bereich: 'stoff', zeile: 'THF', feld: 'name', wert: 'THF, trocken' })
  assert.ok(!eigen.isError, eigen.content[0].text)
  assert.doesNotMatch(eigen.content[0].text, /Seit deinem letzten Zugriff/)
  // der Nutzer ändert inzwischen den Titel und trägt eine Zeile ein
  e = (await s.lade('ST285'))!
  await s.speichere('ST285', e.stempel, [
    { art: 'setze', pfad: ['titel'], wert: 'Parallel, geändert' },
    { art: 'haengeAn', pfad: ['ansaetze', 0, 'stoffe'], wert: { name: 'NaH (60 %)', rolle: 'base', aequiv: '1.5' } }
  ])
  const danach = await werkzeug('wert_setzen', { ordner: 'ST285', bereich: 'stoff', zeile: 'THF, trocken', feld: 'konz_M', wert: '0.2' })
  assert.ok(!danach.isError, danach.content[0].text)
  assert.match(danach.content[0].text, /^Hinweis: Seit deinem letzten Zugriff hat sich ST285 geändert/)
  assert.match(danach.content[0].text, /Kopf/)
  assert.match(danach.content[0].text, /neu: Ansatz A, Stoff „NaH \(60 %\)“/)
  // einmal gemeldet, beim nächsten Aufruf nicht mehr
  assert.doesNotMatch((await werkzeug('wert_setzen', { ordner: 'ST285', bereich: 'stoff', zeile: 'THF, trocken', feld: 'konz_M', wert: '0.25' })).content[0].text, /Seit deinem letzten Zugriff/)
  // Text einer Stufe vom Nutzer: ergänzen geht, kürzen nur mit ueberschreiben
  e = (await s.lade('ST285'))!
  await s.speichere('ST285', e.stempel, [{ art: 'setze', pfad: ['ansaetze', 0, 'stufentexte'], wert: { '1': 'In THF gelöst.' } }])
  assert.ok(!(await werkzeug('wert_setzen', { ordner: 'ST285', bereich: 'ansatz', feld: 'stufentext', stufe: 1, wert: 'In THF gelöst.\n- 2 h bei RT' })).isError)
  const kuerzer = await werkzeug('wert_setzen', { ordner: 'ST285', bereich: 'ansatz', feld: 'stufentext', stufe: 1, wert: 'Anders' })
  assert.ok(kuerzer.isError)
  assert.match(kuerzer.content[0].text, /fiele ganz oder zum Teil weg/)
})
