// Oberflächentest (seit 0.99.0; Prüfung vor der Veröffentlichung vom 16.11.2026, W5: „keine Tests der Oberfläche“).
// Startet die gebaute App (out/) mit einem erfundenen Laborbuch aus test/oberflaeche/vorlage und frischem Profil in
// einem Temp-Ordner, steuert sie über das Entwicklerprotokoll (ohne zusätzliche Pakete) und prüft die wichtigsten
// Abläufe: Liste, Eintrag, Wert ändern und speichern, Rückgängig, Reiter der Ansätze, gemeinsam oder je Ansatz, neuer
// Eintrag, Suche, Strukturbilder, Bestandsliste, Einrichtung, NMR-Fenster, Sicherheit der Seite, englische Oberfläche.
//
//   npm run oberflaechentest            baut vorher (electron-vite build)
//   node scripts/oberflaechentest.mjs   ohne Bauen; --offen lässt Fenster und Temp-Ordner zum Nachsehen stehen
//   --bilder docs/bilder                 dazu Bildschirmfotos in fester Größe (1440 × 900) für die Dokumentation
//
// Nichts davon berührt das echte Laborbuch, die Einstellungen oder die Sicherungen dieses Rechners: Laborbuch, Profil,
// Wartedatei, CLAUDE.md, Exportziel und Update-Ordner liegen im Temp-Ordner, statt Claude Code läuft ein Platzhalter.
// Das Fenster erscheint kurz auf dem Bildschirm. Ende mit Exitcode 0 nur, wenn alle Prüfungen bestanden sind.
import { spawn, execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const offen = process.argv.includes('--offen')
const bilderI = process.argv.indexOf('--bilder')
const bilder = bilderI >= 0 && process.argv[bilderI + 1] ? resolve(process.argv[bilderI + 1]) : null
const electron = join(repo, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron')
if (!existsSync(join(repo, 'out', 'main', 'index.js'))) {
  console.error('Keine gebaute App in out/. Erst bauen: npm run build (oder npm run oberflaechentest).')
  process.exit(2)
}

// ---------- Testordner ----------
const ordner = mkdtempSync(join(tmpdir(), 'laborbuch-oberflaeche-'))
const vault = join(ordner, 'laborbuch')
const rohdaten = join(ordner, 'rohdaten')
const profil = join(ordner, 'profil')
const vorlage = join(repo, 'test', 'oberflaeche', 'vorlage')
for (const nr of ['AB201', 'AB202']) {
  mkdirSync(join(vault, 'Laborbuch', nr), { recursive: true })
  cpSync(join(vorlage, 'eintraege', `${nr}.md`), join(vault, 'Laborbuch', nr, `${nr}.md`))
}
// Reaktionsschema für AB201: das erfundene Beispielschema der App, Bild und ChemDraw-Datei (der Eintrag zeigt das Bild;
// aus der .cdx entstehen die Stoffliste der Übersicht und ihre Strukturbilder)
mkdirSync(join(vault, 'Laborbuch', 'AB201', 'Dateien'), { recursive: true })
for (const endung of ['svg', 'cdx']) cpSync(join(repo, 'resources', 'beispiel', `Schema.${endung}`), join(vault, 'Laborbuch', 'AB201', 'Dateien', `AB201-A_Schema.${endung}`))
mkdirSync(join(vault, '.obsidian', 'plugins', 'laborbuch'), { recursive: true })
cpSync(join(vorlage, 'projekte.json'), join(vault, '.obsidian', 'plugins', 'laborbuch', 'data.json'))
writeFileSync(join(vault, '.laborbuch-testvault'), '')
cpSync(join(vorlage, 'rohdaten'), rohdaten, { recursive: true })
mkdirSync(join(rohdaten, 'NMR'), { recursive: true })
writeFileSync(join(rohdaten, 'NMR', 'AB201_1H.jdx'), jcamp())
mkdirSync(profil, { recursive: true })
writeFileSync(
  join(profil, 'einstellungen.json'),
  JSON.stringify(
    {
      sprache: 'de',
      eingerichtet: true,
      einrichtungStufe: 99,
      rohdatenWurzel: rohdaten,
      rohdatenOrdner: ['NMR'],
      kataster: [{ datei: join(rohdaten, 'Bestand', 'bestand.csv'), kopfzeile: 2, spalten: { ort: 'A', name: 'B', cas: 'C', menge: 'D', hersteller: 'E' }, quelle: 'Testbestand' }]
    },
    null,
    1
  )
)
// Platzhalter statt Claude Code: meldet „nicht angemeldet“ und tut sonst nichts
const claude = join(ordner, 'claude.cmd')
writeFileSync(claude, '@echo off\r\nif "%1 %2"=="auth status" (\r\n  echo {"loggedIn": false}\r\n  exit /b 0\r\n)\r\necho Oberflaechentest ohne Claude\r\n')

// erfundenes ¹H-Spektrum (JCAMP-DX, verarbeitet, ppm-Achse): Singulett bei 7,3 und 4,5 ppm, Lösungsmittel bei 7,26
function jcamp() {
  const n = 8192
  const links = 12
  const rechts = -1
  const peaks = [
    [7.32, 5, 0.004],
    [7.26, 1, 0.002],
    [4.52, 2, 0.004],
    [1.56, 0.6, 0.006]
  ]
  const y = Array.from({ length: n }, (_, i) => {
    const ppm = links + ((rechts - links) * i) / (n - 1)
    return Math.round(1e6 * peaks.reduce((s, [p, h, w]) => s + (h * w * w) / ((ppm - p) ** 2 + w * w), 0) + 200 * Math.sin(i / 7))
  })
  const z = ['##TITLE=Erfundenes Spektrum fuer den Oberflaechentest', '##JCAMP-DX=5.01', '##DATA TYPE=NMR SPECTRUM', '##.OBSERVE FREQUENCY=400.13', '##.OBSERVE NUCLEUS=^1H', '##.SOLVENT NAME=CDCl3', '##.AVERAGES=16', '##XUNITS=PPM', '##YUNITS=ARBITRARY UNITS', `##FIRSTX=${links}`, `##LASTX=${rechts}`, '##XFACTOR=1', '##YFACTOR=1', `##NPOINTS=${n}`, `##FIRSTY=${y[0]}`, '##XYDATA=(X++(Y..Y))']
  for (let i = 0; i < n; i += 10) z.push([(links + ((rechts - links) * i) / (n - 1)).toFixed(6), ...y.slice(i, i + 10)].join(' '))
  z.push('##END=')
  return z.join('\n') + '\n'
}

// ---------- App starten ----------
const env = {
  ...process.env,
  LABORBUCH_VAULT: vault,
  // Fenster außerhalb des Bildschirms (seit 23.11.2026): ein sichtbares Testfenster wurde für die echte App gehalten
  LABORBUCH_FENSTER: process.env.LABORBUCH_FENSTER ?? 'versteckt',
  LABORBUCH_CLAUDE: claude,
  LABORBUCH_CLAUDE_MD: join(ordner, 'CLAUDE.md'),
  LABORBUCH_WARTEN_DATEI: join(ordner, 'warten.json'),
  LABORBUCH_PPT_ZIEL: join(ordner, 'export'),
  LABORBUCH_UPDATE_ORDNER: join(ordner, 'updates'),
  CLAUDE_CONFIG_DIR: join(ordner, 'claude')
}
delete env.ELECTRON_RENDERER_URL
delete env.ELECTRON_RUN_AS_NODE
const prozess = spawn(electron, ['.', '--remote-debugging-port=0', `--user-data-dir=${profil}`, '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], {
  cwd: repo,
  env,
  stdio: ['ignore', 'pipe', 'pipe']
})
let protokoll = ''
prozess.stdout.on('data', (d) => (protokoll += d))
prozess.stderr.on('data', (d) => (protokoll += d))
let beendet = false
prozess.on('exit', () => (beendet = true))

const pause = (ms) => new Promise((r) => setTimeout(r, ms))
async function warteAuf(fn, ms = 15000, was = 'Bedingung') {
  const bis = Date.now() + ms
  let letzter
  while (Date.now() < bis) {
    try {
      const r = await fn()
      if (r) return r
    } catch (x) {
      letzter = x
    }
    await pause(200)
  }
  throw new Error(`${was} nach ${ms / 1000} s nicht erfüllt${letzter ? ` (${letzter.message ?? letzter})` : ''}`)
}

// ---------- Entwicklerprotokoll ----------
let port = 0
const konsole = []
class Seite {
  static async oeffne(muster, ms = 20000) {
    const s = await warteAuf(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page' && x.url.includes(muster)), ms, `Seite ${muster}`)
    const seite = new Seite(s.webSocketDebuggerUrl, s.url)
    await seite.bereit
    return seite
  }
  constructor(adresse, url) {
    this.url = url
    this.n = 0
    this.offen = new Map()
    this.ws = new WebSocket(adresse)
    this.ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data)
      if (m.id && this.offen.has(m.id)) {
        this.offen.get(m.id)(m)
        this.offen.delete(m.id)
      } else if (m.method === 'Runtime.exceptionThrown') konsole.push(`[${this.url.split('/').pop()}] Ausnahme: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`)
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') konsole.push(`[${this.url.split('/').pop()}] ${m.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`)
    })
    this.bereit = new Promise((r) => this.ws.addEventListener('open', r)).then(() => Promise.all([this.senden('Runtime.enable'), this.senden('Page.enable')]))
  }
  senden(method, params = {}) {
    const id = ++this.n
    return new Promise((r) => {
      this.offen.set(id, r)
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
  async ev(ausdruck) {
    const m = await this.senden('Runtime.evaluate', { expression: ausdruck, returnByValue: true, awaitPromise: true })
    if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description?.split('\n')[0] ?? m.result.exceptionDetails.text)
    return m.result?.result?.value
  }
  async taste(key, { strg = false, umschalt = false } = {}) {
    const codes = { Enter: [13, 'Enter', '\r'], Escape: [27, 'Escape'], Tab: [9, 'Tab'] }
    const [vk, code, text] = codes[key] ?? [key.toUpperCase().charCodeAt(0), `Key${key.toUpperCase()}`]
    const modifiers = (strg ? 2 : 0) | (umschalt ? 8 : 0)
    await this.senden('Input.dispatchKeyEvent', { type: text && !modifiers ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, modifiers, ...(text && !modifiers ? { text } : {}) })
    await this.senden('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers })
  }
  async tippe(text) {
    await this.senden('Input.insertText', { text })
  }
  schliessen() {
    this.ws.close()
  }
}

// Text eines Elements als JS-Ausdruck; klick(text, auswahl): erstes passendes Element mit genau diesem Text anklicken
const js = (x) => JSON.stringify(x)
const klickText = (auswahl, text) =>
  `(() => { const e = [...document.querySelectorAll(${js(auswahl)})].find((x) => x.textContent.trim() === ${js(text)} || x.getAttribute('aria-label') === ${js(text)}); if (!e) throw new Error('nicht gefunden: ' + ${js(text)}); e.click(); return true })()`
const klickAnfang = (auswahl, text) =>
  `(() => { const e = [...document.querySelectorAll(${js(auswahl)})].find((x) => x.textContent.trim().startsWith(${js(text)})); if (!e) throw new Error('nicht gefunden: ' + ${js(text)}); e.click(); return true })()`
const datei = (nr) => readFileSync(join(vault, 'Laborbuch', nr, `${nr}.md`), 'utf8').replace(/\r\n/g, '\n')
const stoffBlock = (text, name) => text.split(/\n\s+- name: /).find((b) => b.startsWith(name)) ?? ''

// Bildschirmfoto des Hauptfensters für die Dokumentation (nur mit --bilder)
async function foto(name) {
  if (!bilder || !seite) return
  mkdirSync(bilder, { recursive: true })
  await pause(800)
  const m = await seite.senden('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(bilder, name), Buffer.from(m.result.data, 'base64'))
  console.log(`    Bild ${name}`)
}

// ---------- Prüfungen ----------
const ergebnisse = []
// braucht: Name einer früheren Prüfung, auf der diese aufbaut; ist jene nicht bestanden, wird diese übersprungen (und
// zählt als nicht bestanden), statt zufällig zu bestehen
async function pruefe(name, fn, braucht) {
  const start = Date.now()
  const vorher = braucht && ergebnisse.find((e) => e.name === braucht)
  if (braucht && !vorher?.ok) {
    ergebnisse.push({ name, ok: false, ms: 0, fehler: `übersprungen, weil „${braucht}“ nicht bestanden ist` })
    console.log(`  – ${name}: übersprungen (braucht „${braucht}“)`)
    return
  }
  try {
    const hinweis = await fn()
    ergebnisse.push({ name, ok: true, ms: Date.now() - start, hinweis })
    console.log(`  ✓ ${name}${hinweis ? ` (${hinweis})` : ''} · ${((Date.now() - start) / 1000).toFixed(1)} s`)
  } catch (x) {
    ergebnisse.push({ name, ok: false, ms: Date.now() - start, fehler: x.message ?? String(x) })
    console.log(`  ✗ ${name}: ${x.message ?? x}`)
  }
}

let seite
try {
  console.log(`Oberflächentest in ${ordner}`)
  port = await warteAuf(() => {
    if (beendet) throw new Error('die App hat sich beendet:\n' + protokoll.slice(-800))
    const f = join(profil, 'DevToolsActivePort')
    return existsSync(f) ? Number(readFileSync(f, 'utf8').split('\n')[0]) : 0
  }, 40000, 'Entwicklerprotokoll')

  await pruefe('Start unter lbapp://app', async () => {
    seite = await Seite.oeffne('lbapp://app/index.html', 40000)
    await warteAuf(() => seite.ev(`!!document.querySelector('nav.liste')`), 20000, 'Liste der Einträge')
    if (bilder) await seite.senden('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    return seite.url
  })
  if (!seite) throw new Error('Ohne Hauptfenster keine weiteren Prüfungen.')

  await pruefe('Einträge in der Seitenleiste', async () => {
    await warteAuf(() => seite.ev(`/AB201/.test(document.querySelector('nav.liste').innerText) && /AB202/.test(document.querySelector('nav.liste').innerText)`), 15000, 'AB201 und AB202 in der Liste')
  }, 'Start unter lbapp://app')

  await pruefe('Eintrag öffnen, Stöchiometrie gerechnet', async () => {
    await seite.ev(klickText('nav.liste *', 'AB201'))
    await warteAuf(() => seite.ev(`document.title.startsWith('AB201')`), 10000, 'Titel AB201')
    const zeile = await warteAuf(() => seite.ev(`[...document.querySelectorAll('tr')].find((r) => /Benzylamin/.test(r.textContent))?.innerText`), 10000, 'Zeile Benzylamin')
    // 122 mg Benzoesäure (122,12 g/mol) → 0,999 mmol; 1,2 Äq. Benzylamin (107,15 g/mol) → 128,5 mg
    if (!/128[,.]?\d?/.test(zeile)) throw new Error(`Masse für Benzylamin fehlt: ${zeile.replace(/\s+/g, ' ')}`)
    // das Schema zeigt die App als eingebettetes Bild (data:) aus AB201-A_Schema.svg
    await warteAuf(() => seite.ev(`(document.querySelector('.teil-schema img')?.naturalWidth ?? 0) > 0`), 8000, 'Bild des Reaktionsschemas')
    await foto('eintrag.png')
    return 'Benzylamin 128 mg, Schema zu sehen'
  }, 'Einträge in der Seitenleiste')

  await pruefe('Wert ändern und in die Datei schreiben', async () => {
    await seite.ev(klickText('button', 'Benzylamin, Äq. bearbeiten'))
    await warteAuf(() => seite.ev(`document.activeElement?.tagName === 'INPUT'`), 5000, 'Eingabefeld')
    await seite.ev(`document.activeElement.select()`)
    await seite.tippe('1,5')
    await seite.taste('Enter')
    await warteAuf(() => /aequiv: "1\.5"/.test(stoffBlock(datei('AB201'), 'Benzylamin')), 8000, 'aequiv 1.5 in AB201.md')
    await warteAuf(() => seite.ev(`/160[,.]?\\d?/.test([...document.querySelectorAll('tr')].find((r) => /Benzylamin/.test(r.textContent))?.innerText ?? '')`), 5000, 'neue Masse 160 mg')
    return '1,2 → 1,5 Äq., 160 mg'
  }, 'Eintrag öffnen, Stöchiometrie gerechnet')

  await pruefe('Rückgängig (Strg+Z)', async () => {
    if (!/aequiv: "1\.5"/.test(stoffBlock(datei('AB201'), 'Benzylamin'))) throw new Error('vorher steht nicht 1.5 in der Datei')
    await seite.ev(`document.activeElement?.blur?.(); document.body.focus(); true`)
    await seite.taste('z', { strg: true })
    await warteAuf(() => /aequiv: "1\.2"/.test(stoffBlock(datei('AB201'), 'Benzylamin')), 8000, 'aequiv wieder 1.2 in AB201.md')
  }, 'Wert ändern und in die Datei schreiben')

  await pruefe('Ansätze als Reiter', async () => {
    await seite.ev(klickText('nav.liste *', 'AB202'))
    await warteAuf(() => seite.ev(`document.querySelectorAll('.ar-tab').length === 2`), 10000, 'zwei Reiter')
    await seite.ev(`document.querySelectorAll('.ar-tab')[1].click(); true`)
    await warteAuf(() => seite.ev(`/B/.test(document.querySelector('.ar-tab.an')?.textContent ?? '') && [...document.querySelectorAll('tr')].some((r) => /Ethanol/.test(r.textContent))`), 5000, 'Reiter B mit Ethanol')
    await foto('ansaetze.png')
  }, 'Einträge in der Seitenleiste')

  // In 0.99.4 fror das Fenster beim Umbenennen eines Reiters ein (Endlosschleife zwischen Messen und Beobachter am
  // Banner). Geprüft wird, dass die Seite mit offenem Feld weiter antwortet; Esc verwirft, die Datei bleibt.
  await pruefe('Reiter umbenennen, Fenster bleibt bedienbar', async () => {
    const antwortet = () => Promise.race([seite.ev('1 + 1').then((x) => x === 2), pause(3000).then(() => false)])
    const vorher = datei('AB202')
    await seite.ev(`document.querySelectorAll('.ar-tab')[1].dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); true`)
    await pause(800)
    if (!(await antwortet())) throw new Error('die Seite antwortet nicht mehr, wenn das Feld zum Umbenennen offen ist')
    if (!(await seite.ev(`!!document.querySelector('.ar-bearbeiten input[name=text]')`))) throw new Error('kein Feld zum Umbenennen')
    await seite.ev(`(() => { const f = document.querySelector('.ar-bearbeiten input[name=text]'); f.focus(); f.select(); return true })()`)
    await seite.tippe('wird verworfen')
    await seite.taste('Escape')
    await pause(600)
    if (!(await antwortet())) throw new Error('die Seite antwortet nach Esc nicht mehr')
    if (await seite.ev(`!!document.querySelector('.ar-bearbeiten')`)) throw new Error('das Feld ist nach Esc noch offen')
    if (datei('AB202') !== vorher) throw new Error('Esc hat die Datei geändert')
  }, 'Ansätze als Reiter')

  await pruefe('Beschreibung: je Ansatz → für alle → zurück', async () => {
    const panel = `[...document.querySelectorAll('.panel')].find((x) => (x.querySelector('h2')?.textContent || '').trim().startsWith('Beschreibung'))`
    await warteAuf(() => seite.ev(`/Ansatz B: 4 h/.test(${panel}?.innerText ?? '')`), 5000, 'Beschreibung von B')
    await seite.ev(`${panel}.querySelector('.geltung-schalter button:last-child').click(); true`)
    await warteAuf(() => seite.ev(`!!document.querySelector('.geltung-frage')`), 5000, 'Rückfrage')
    await seite.ev(klickAnfang('.geltung-frage button', 'Nur den Inhalt des ersten Ansatzes'))
    await warteAuf(() => /geltung:\s*\n\s+beschreibung: "?alle"?/.test(datei('AB202')), 8000, 'geltung beschreibung alle in AB202.md')
    if (!/Ansatz B: 4 h/.test(datei('AB202'))) throw new Error('der Text von Ansatz B ist aus der Datei verschwunden')
    await seite.ev(`${panel}.querySelector('.geltung-schalter button:first-child').click(); true`)
    await pause(600)
    // ohne Rückfrage (B hat seinen Text noch) oder mit: dann beim ersten lassen
    if (await seite.ev(`!!document.querySelector('.geltung-frage')`)) await seite.ev(klickAnfang('.geltung-frage button', 'Beim ersten Ansatz lassen'))
    await warteAuf(() => /geltung:\s*\n\s+beschreibung: "?je"?/.test(datei('AB202')), 8000, 'geltung beschreibung je in AB202.md')
    await warteAuf(() => seite.ev(`/Ansatz B: 4 h/.test(${panel}?.innerText ?? '')`), 5000, 'Text von B wieder da')
  }, 'Ansätze als Reiter')

  await pruefe('Neuer Eintrag (Strg+N)', async () => {
    await seite.taste('n', { strg: true })
    await warteAuf(() => seite.ev(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Anlegen' && b.offsetParent)`), 5000, 'Ansicht Neuer Eintrag')
    // der Vorschlag kommt einen Moment nach der Ansicht (im ersten Lauf der Veröffentlichung 0.98.1 noch leer gelesen)
    const nummer = await warteAuf(() => seite.ev(`[...document.querySelectorAll('input')].find((x) => x.closest('label')?.textContent?.startsWith('Nummer'))?.value`), 5000, 'Nummernvorschlag')
    if (nummer !== 'AB203') throw new Error(`Nummernvorschlag ${nummer} statt AB203`)
    await seite.ev(`[...document.querySelectorAll('input')].find((x) => x.closest('label')?.textContent?.startsWith('Kurzbezeichnung')).focus(); true`)
    await seite.tippe('Oberflächentest')
    await seite.ev(klickText('button', 'Anlegen'))
    await warteAuf(() => existsSync(join(vault, 'Laborbuch', 'AB203', 'AB203.md')), 8000, 'AB203 angelegt')
    await warteAuf(() => seite.ev(`document.title.startsWith('AB203')`), 8000, 'AB203 geöffnet')
    if (!/titel: "?Oberflächentest"?/.test(datei('AB203'))) throw new Error('Kurzbezeichnung fehlt in AB203.md')
  }, 'Einträge in der Seitenleiste')

  await pruefe('Suche (Strg+K)', async () => {
    await seite.taste('k', { strg: true })
    await warteAuf(() => seite.ev(`document.activeElement?.tagName === 'INPUT'`), 5000, 'Suchfeld')
    await seite.tippe('Veresterung')
    // die Liste links zeigt nur noch den Treffer
    await warteAuf(() => seite.ev(`(() => { const t = document.querySelector('nav.liste').innerText; return /AB202/.test(t) && !/AB201/.test(t) && /1 von [0-9]+/.test(t) })()`), 8000, 'nur AB202 in der Liste')
    await seite.ev(`(() => { const f = document.activeElement; const setze = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setze.call(f, ''); f.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
    await warteAuf(() => seite.ev(`/AB201/.test(document.querySelector('nav.liste').innerText)`), 5000, 'Liste wieder vollständig')
  })

  await pruefe('Übersicht: Stoffe mit Strukturbildern (Indigo)', async () => {
    await seite.ev(klickText('button', 'Übersicht'))
    await warteAuf(() => seite.ev(klickText('button', 'Stoffe')), 5000, 'Reiter Stoffe')
    const n = await warteAuf(async () => {
      const k = await seite.ev(`[...document.querySelectorAll('img')].filter((i) => i.src.startsWith('data:') && i.naturalWidth > 0).length`)
      return k >= 3 ? k : 0
    }, 30000, 'mindestens drei Strukturbilder')
    // Lagerort aus der Bestandsliste in der Spalte Lager
    await warteAuf(() => seite.ev(`/Schrank 1 · Testbestand/.test(document.querySelector('table')?.innerText ?? '')`), 5000, 'Lagerort aus der Bestandsliste')
    if (bilder) {
      // für die Bilder der Übersicht ohne Claude rechts, damit die Spalte Lager zu sehen ist
      await seite.ev(`[...document.querySelectorAll('button')].find((b) => b.title === 'Claude schließen')?.click(); true`)
      await foto('stoffe.png')
      await seite.ev(klickText('button', 'Stammbaum'))
      await pause(2500)
      await foto('stammbaum.png')
      await seite.ev(`[...document.querySelectorAll('button')].find((b) => b.title === 'Claude öffnen')?.click(); true`)
      await seite.ev(klickText('button', 'Stoffe'))
    }
    await seite.ev(klickText('button', 'Laborbuch'))
    return `${n} Bilder, Lagerort aus der Liste`
  }, 'Start unter lbapp://app')

  await pruefe('Bestandsliste (CSV) in den Stoffvorschlägen', async () => {
    const k = await seite.ev(`window.laborbuch.kataster()`)
    const benzylamin = k?.stoffe?.find((s) => s.name === 'Benzylamin')
    if (!benzylamin || benzylamin.ort !== 'Schrank 1 · Testbestand' || benzylamin.menge !== '250 ml') throw new Error(`Benzylamin: ${JSON.stringify(benzylamin)}`)
    if (!k.stoffe.some((s) => s.name === 'DIPEA; über KOH')) throw new Error('Feld mit Semikolon in Anführungszeichen falsch gelesen')
    return `${k.stoffe.length} Stoffe`
  })

  await pruefe('Einrichtung und Dialog „Bestandsliste einrichten“', async () => {
    await seite.ev(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /Einrichtung/.test((x.title || '') + (x.getAttribute('aria-label') || ''))); if (!b) throw new Error('kein Zahnrad'); b.click(); return true })()`)
    await warteAuf(() => seite.ev(`/bestand\\.csv/.test([...document.querySelectorAll('.einrichtung-zeile')].find((x) => /Bestandslisten/.test(x.textContent))?.textContent ?? '')`), 8000, 'Zeile Bestandslisten mit bestand.csv')
    await seite.ev(klickText('.bestand-zeile button', 'Spalten zuordnen'))
    await warteAuf(() => seite.ev(`document.querySelector('.bestand-probe strong')?.textContent === '4 Stoffe'`), 8000, 'Probe 4 Stoffe')
    await foto('bestandsliste.png')
    await seite.taste('Escape')
    await warteAuf(() => seite.ev(`!document.querySelector('.bestand-dialog') && !!document.querySelector('.einrichtung')`), 3000, 'nur der Dialog zu')
    await seite.taste('Escape')
    await warteAuf(() => seite.ev(`!document.querySelector('.einrichtung')`), 3000, 'Einrichtung zu')
  })

  await pruefe('NMR-Fenster mit erfundenem Spektrum', async () => {
    await seite.ev(`window.laborbuch.nmrFenster('NMR/AB201_1H.jdx', 'AB201', '')`)
    const nmr = await Seite.oeffne('lbapp://app/nmr.html', 15000)
    // der Dateiname enthält schon „1H“; gewartet wird auf die Kopfzeile mit Messfrequenz aus der Datei
    const kopf = await warteAuf(() => nmr.ev(String.raw`document.body.innerText.split('\n').find((z) => /\d+ MHz/.test(z))`), 15000, 'Kopfzeile mit MHz')
    nmr.schliessen()
    if (!/1H/.test(kopf) || !/400 MHz/.test(kopf)) throw new Error(`Kopf: ${kopf}`)
    return kopf.trim()
  })

  await pruefe('Sicherheit der Seite (Adresse, file://, lbdatei)', async () => {
    const r = await seite.ev(`(async () => {
      let datei = 'gelesen'
      try { await fetch('file:///C:/Windows/win.ini') } catch { datei = 'abgewiesen' }
      const heraus = (await fetch('lbdatei://vault/../../Windows/win.ini')).status
      const drin = (await fetch('lbdatei://vault/Laborbuch/AB201/AB201.md')).status
      return { protokoll: location.protocol, datei, heraus, drin }
    })()`)
    if (r.protokoll !== 'lbapp:' || r.datei !== 'abgewiesen' || r.heraus !== 403 || r.drin !== 200) throw new Error(JSON.stringify(r))
  })

  await pruefe('Englische Oberfläche', async () => {
    await seite.ev(`window.laborbuch.spracheSetzen('en')`)
    await pause(1500)
    seite.schliessen()
    seite = await Seite.oeffne('lbapp://app/index.html', 15000)
    await warteAuf(() => seite.ev(`/New entry/.test(document.body.innerText) && /Search/.test(document.body.innerText)`), 15000, 'New entry und Search')
    await seite.ev(`window.laborbuch.spracheSetzen('de')`)
    await pause(1500)
    seite.schliessen()
    seite = await Seite.oeffne('lbapp://app/index.html', 15000)
    await warteAuf(() => seite.ev(`/Neuer Eintrag/.test(document.body.innerText)`), 15000, 'wieder deutsch')
  })

  await pruefe('Keine Fehler in Konsole und Protokoll', async () => {
    const abgewiesen = protokoll.split('\n').filter((z) => /abgewiesen|Uncaught|UnhandledPromiseRejection/i.test(z))
    const alle = [...konsole, ...abgewiesen]
    if (alle.length) throw new Error('\n    ' + alle.slice(0, 12).join('\n    '))
  })
} catch (x) {
  console.log(`  ✗ Abbruch: ${x.message ?? x}`)
  ergebnisse.push({ name: 'Ablauf', ok: false, fehler: x.message ?? String(x) })
} finally {
  const fehler = ergebnisse.filter((e) => !e.ok)
  console.log(`\n${ergebnisse.length - fehler.length} von ${ergebnisse.length} Prüfungen bestanden.`)
  if (offen) {
    // das Skript wartet, bis man es beendet (Strg+C); sonst ginge mit ihm auch die App zu
    console.log(`Fenster und Temp-Ordner bleiben offen, Entwicklerprotokoll auf Port ${port}: ${ordner}`)
    await new Promise(() => undefined)
  } else {
    try {
      seite?.schliessen()
    } catch {
      /* schon zu */
    }
    try {
      if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(prozess.pid), '/T', '/F'], { stdio: 'ignore' })
      else prozess.kill()
    } catch {
      /* schon beendet */
    }
    for (let i = 0; i < 10; i++) {
      try {
        rmSync(ordner, { recursive: true, force: true })
        break
      } catch {
        await pause(500)
      }
    }
  }
  process.exit(fehler.length ? 1 : 0)
}
