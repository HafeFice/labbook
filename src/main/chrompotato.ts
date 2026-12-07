// MS-Daten in Chrompotato öffnen: das Auswerteprogramm (eine HTML-Datei) läuft in einem eigenen Fenster ohne
// Netz; die Messung wird über ein eigenes Preload hineingereicht, so als hätte man sie hineingezogen. Die mitgelieferte
// Fassung hat seit 2.3.3 eigene Änderungen für die App (Runs umsortieren, resources/chrompotato/LIESMICH.md). Es kommt mit der App (resources/chrompotato, Vorgabe vom 25.10.2026: die
// Standard-Programme kommen mit der Installation); liegt im Nextcloud-Hauptordner eine neuere Fassung, gilt die.
import { app, BrowserWindow, ipcMain, session } from 'electron'
import { andocken, benenne, letzteAnsicht, zeigeAngedockt } from './andock.ts'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import { appName, t } from '../shared/sprache.ts'
import { leseEinstellungen } from './einstellungen.ts'

const DATEI_MAX = 300 * 1024 * 1024
const GESAMT_MAX = 1024 * 1024 * 1024
// dauerhaft (persist:), damit Chrompotato seine Einstellungen (TIC, Peak-Suche, Export …) über einen Neustart behält;
// vorher war die Sitzung nur im Speicher und alles stand nach jedem Start wieder auf den Vorgaben (Frage zum TIC)
const SITZUNG = 'persist:chrompotato'

type Paket = { ordner: boolean; dateien: { name: string; relativ: string; pfad: string }[] }
// quelle: Pfad der Messung ab dem Hauptordner, daran erkennt die Seite einen schon geladenen Lauf; name: für den Reiter
// ionen: erwartete Ionen der Produkte des Eintrags (P4), als Ionenspuren für die neuen Läufe
type Auftrag = Paket & { quelle: string; name: string; ionen?: { label: string; mz: number }[] }

// je Fenster (webContents.id) die Messungen, die es der Reihe nach abholen darf, und die Namen seiner Läufe
const pakete = new Map<number, Auftrag[]>()
const namen = new Map<number, Map<string, string>>()
let eingerichtet = false

function vergleiche(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0)
  return 0
}

// Ordner mit der mitgelieferten Fassung: in der installierten App neben app.asar, beim Entwickeln im Projekt
export function eingebauterOrdner(): string {
  return app.isPackaged ? join(process.resourcesPath, 'chrompotato') : join(app.getAppPath(), 'resources', 'chrompotato')
}

export type ChrompotatoFund = { datei: string; version: string; eingebaut: boolean }

// die neueste Fassung, z. B. Chrompotato_v2.3.3.html, aus der mitgelieferten und dem Nextcloud-Hauptordner (wurzel);
// bei gleicher Nummer die mitgelieferte
export function findeChrompotato(wurzel: string | null, eingebaut: string | null = eingebauterOrdner()): ChrompotatoFund | null {
  let beste: (ChrompotatoFund & { teile: number[] }) | null = null
  for (const [ordner, mit] of [
    [eingebaut, true],
    [wurzel, false]
  ] as const) {
    if (!ordner) continue
    let namen: string[] = []
    try {
      namen = readdirSync(ordner)
    } catch {
      continue
    }
    for (const name of namen) {
      const m = /^Chrompotato_v(\d+(?:\.\d+)*)\.html$/i.exec(name)
      if (!m) continue
      const teile = m[1].split('.').map(Number)
      if (!beste || vergleiche(teile, beste.teile) > 0) beste = { datei: join(ordner, name), version: m[1], eingebaut: mit, teile }
    }
  }
  return beste ? { datei: beste.datei, version: beste.version, eingebaut: beste.eingebaut } : null
}

function richteEin(): void {
  if (eingerichtet) return
  eingerichtet = true
  const s = session.fromPartition(SITZUNG)
  // kein Netz: nur die HTML-Datei selbst und was Chrompotato im Fenster erzeugt
  s.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|blob|devtools):/i.test(d.url) }))
  s.setPermissionRequestHandler((_w, _p, cb) => cb(false))
  ipcMain.handle('chrompotato:dateien', (e) => {
    const p = pakete.get(e.sender.id)?.shift()
    if (!p) return null
    return { ordner: p.ordner, quelle: p.quelle, ionen: p.ionen ?? [], dateien: p.dateien.map((d) => ({ name: d.name, relativ: d.relativ, bytes: new Uint8Array(readFileSync(d.pfad)) })) }
  })
}

// eine Datei (.raw, .zip, …) oder alle Dateien eines Ordners (Agilent-Sequenz mit .D-Ordnern)
function sammle(voll: string): Paket | { fehler: string } {
  const st = statSync(voll)
  if (!st.isDirectory()) {
    if (st.size > DATEI_MAX) return { fehler: t('Die Datei ist größer als 300 MB.') }
    return { ordner: false, dateien: [{ name: basename(voll), relativ: basename(voll), pfad: voll }] }
  }
  const dateien: Paket['dateien'] = []
  let summe = 0
  const lauf = (ordner: string) => {
    for (const d of readdirSync(ordner, { withFileTypes: true })) {
      const p = join(ordner, d.name)
      if (d.isDirectory()) lauf(p)
      else if (d.isFile()) {
        const g = statSync(p).size
        summe += g
        if (g <= DATEI_MAX) dateien.push({ name: d.name, relativ: relative(dirname(voll), p).replace(/\\/g, '/'), pfad: p })
      }
    }
  }
  lauf(voll)
  if (summe > GESAMT_MAX) return { fehler: t('Der Ordner ist größer als 1 GB.') }
  if (!dateien.length) return { fehler: t('Der Ordner ist leer.') }
  return { ordner: true, dateien }
}

// Wie Ziehen und Loslassen in Chrompotato: handleFiles für Dateien, ingestFileList für einen ausgewählten Ordner. Beide
// hängen an, jede Messung wird ein weiterer Lauf (Wunsch vom 03.11.2026: übereinanderlegen). Holt der Reihe
// nach alles ab, was ansteht, und läuft nur einmal gleichzeitig; neue Läufe bekommen ihre Quelle angeheftet, damit
// dieselbe Messung nicht zweimal kommt (auch wenn man in Chrompotato einen Lauf entfernt hat, zählt, was noch da ist).
// Ergebnis: die Quellen der Läufe, die jetzt da sind (für den Reiter).
const laden = () => `(async () => {
  const hatS = typeof S !== 'undefined' && Array.isArray(S.samples)
  const quellen = () => (hatS ? [...new Set(S.samples.map((s) => s.__lbQuelle).filter(Boolean))] : [])
  if (window.__lbLaedt) return null
  window.__lbLaedt = true
  try {
    for (;;) {
      const p = await window.laborbuchDateien?.lade()
      if (!p) break
      if (hatS && S.samples.some((s) => s.__lbQuelle === p.quelle)) continue
      const vorher = hatS ? S.nextId : 0
      if (p.ordner && typeof ingestFileList === 'function') {
        await ingestFileList(p.dateien.map((d) => ({ name: d.name, webkitRelativePath: d.relativ, arrayBuffer: async () => d.bytes.slice().buffer })))
      } else if (!p.ordner && typeof handleFiles === 'function') {
        await handleFiles(p.dateien.map((d) => new File([d.bytes], d.name)))
      } else {
        alert(${JSON.stringify(t('Diese Fassung des LC-MS-Programms lässt sich nicht automatisch füttern. Bitte die Messung hineinziehen.'))})
        break
      }
      if (hatS) for (const s of S.samples) if (s.id >= vorher && !s.__lbQuelle) s.__lbQuelle = p.quelle
      // erwartete Ionen der Produkte (P4): je neuem Lauf mit MS-Daten eine Ionenspur je Ion, mit dem Fenster, das in
      // Chrompotato gerade eingestellt ist (wie über „Add EIC“); schon vorhandene Spuren nicht doppelt. Seit 08.11.2026
      // nur in der Liste und ausgeschaltet, ein Haken zeigt sie (Rückmeldung: „das Eintragen von den SIC war keine gute Idee,
      // jetzt ist alles im Chromatogramm voll“; vorher waren alle gleich eingeschaltet)
      const ionen = Array.isArray(p.ionen) ? p.ionen : []
      if (hatS && ionen.length && Array.isArray(S.eics)) {
        const tol = parseFloat((document.querySelector('#eicTol') || {}).value) || 0.5
        const mode = (document.querySelector('#eicMode') || {}).value || 'Da'
        for (const s of S.samples.filter((x) => x.id >= vorher && x.ms))
          for (const ion of ionen) {
            if (S.eics.some((e) => e.sampleId === s.id && Math.abs(e.mz - ion.mz) < 1e-4)) continue
            const farben = typeof PEAKCOLORS !== 'undefined' && Array.isArray(PEAKCOLORS) ? PEAKCOLORS : ['#1f5fbf']
            S.eics.push({ mz: ion.mz, label: 'EIC ' + ion.label, tol: tol, mode: mode, color: farben[(S.eics.length + 2) % farben.length], enabled: false, sampleId: s.id })
          }
        if (typeof renderEicList === 'function') renderEicList()
        if (typeof drawUV === 'function') drawUV()
      }
    }
  } finally {
    window.__lbLaedt = false
  }
  return quellen()
})()`

// Reiter und Kopf nach den Läufen, die gerade da sind: „erste Messung +2“, im Tooltip alle
function beschrifte(wc: Electron.WebContents, quellen: unknown): void {
  if (!Array.isArray(quellen) || !quellen.length || wc.isDestroyed()) return
  const je = namen.get(wc.id)
  const liste = quellen.map((q) => je?.get(String(q)) ?? String(q))
  benenne(wc, `${appName()} LC-MS · ${liste.join(', ')}`, liste.length > 1 ? `${liste[0]} +${liste.length - 1}` : liste[0])
  wc.executeJavaScript(`(() => { const b = document.querySelector('header .brand'); if (b && b.lastChild) b.lastChild.textContent = '· ' + ${JSON.stringify(liste.join(', '))} })()`).catch(() => undefined)
}

function fuettere(wc: Electron.WebContents): void {
  wc.executeJavaScript(laden())
    .then((q) => beschrifte(wc, q))
    .catch(() => undefined)
}

function stelleAn(wc: Electron.WebContents, auftrag: Auftrag): void {
  pakete.set(wc.id, [...(pakete.get(wc.id) ?? []), auftrag])
  const je = namen.get(wc.id) ?? new Map<string, string>()
  je.set(auftrag.quelle, auftrag.name)
  namen.set(wc.id, je)
}

// Aussehen wie Laborbuch NMR (Wunsch vom 25.10.2026: Stil und Name wie die eigene NMR-App): Systemschrift von
// Windows auch dort, wo Chrompotato Schreibmaschinenschrift nimmt (Zahlen gleich breit), Seitenleisten grau wie in
// Laborbuch NMR, Abschnittstitel in Großbuchstaben, Tasten der Hilfe als graue Felder, Akzent neutral statt Lila. Nur
// zusätzliche Regeln für Chrompotatos eigene Farbvariablen und Klassen; Aufbau und Funktionen bleiben, die dunkle
// Darstellung ebenso. Den Akzent setzt Chrompotato aus seinen Einstellungen (Vorgabe neutral über das Preload), er
// bleibt dort änderbar. Die Regeln beginnen mit html, damit sie vor Chrompotatos gleichrangigen Regeln gelten.
// Unten im Hauptfenster kann die Fläche schmal sein (Hinweis vom 03.11.2026: rechts fehlte das Chromatogramm):
// die Seite bleibt mindestens 1000 × 420 groß und rollt, statt rechts abzuschneiden. Die Spalte des Gitters darf
// schmaler werden als der lange Tastenhinweis in der Kopfzeile (sonst hielt er die Seite auf 1905 px), er wird gekürzt.
export const THEMA = `
html:not([data-theme=dark]) {
  --bg: #f4f6f9; --panel: #ffffff; --panel2: #f7f8fa; --raise: #ffffff;
  --line: #e1e5eb; --line2: #d3d8df; --shadow: 0 1px 2px rgba(20, 30, 45, 0.05);
  --text: #16202c; --muted: #4b5664; --dim: #5e6977; --sel: #eef0f3; --uv-soft: #eef0f3;
  --grid: #e9ecf0; --axis: #9aa3ad; --axtext: #5e6977; --axlabel: #2c3440;
}
html:not([data-theme=dark]) aside { background: #f6f6f7; }
html:not([data-theme=dark]) .tabs { background: #f6f6f7; }
html:root {
  --sans: 'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif;
  --mono: 'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif;
}
html body { font-size: 13px; font-variant-numeric: tabular-nums; }
html header { height: 44px; gap: 14px; }
html .brand { align-items: center; gap: 8px; white-space: nowrap; min-width: 0; }
html .brand .lb-logo { display: inline-grid; place-items: center; width: 26px; height: 26px; border-radius: 7px; background: #2b2f36; color: #fff; flex: none; }
html .brand b { font-size: 14px; font-weight: 650; letter-spacing: 0; }
html .brand span { font-family: var(--sans); font-size: 12.5px; letter-spacing: 0; text-transform: none; color: var(--muted); overflow: hidden; text-overflow: ellipsis; }
html .eyebrow, html .chartbar .title, html label.field > span { font-family: var(--sans); font-size: 11px; font-weight: 600; letter-spacing: 0.06em; color: var(--dim); }
/* Tastenbelegung als „i“ im Kreis, beim Darüberfahren steht darunter ein Menü mit allen Abkürzungen (Rückmeldung vom 10.11.2026) */
html .hint { position: relative; flex: none; display: grid; place-items: center; width: 22px; height: 22px; border: 1.5px solid var(--dim); border-radius: 50%; color: var(--dim); font-family: var(--sans); font-size: 12px; font-weight: 700; cursor: help; user-select: none; }
html .hint:hover, html .hint:focus { color: var(--muted); border-color: var(--muted); outline: none; }
html .hint .lb-i { font-family: Georgia, 'Times New Roman', serif; font-style: italic; font-size: 13px; line-height: 1; }
html .hint .lb-info-pop { display: none; position: absolute; top: 100%; right: -6px; margin-top: 6px; padding: 8px 12px; min-width: 230px; background: #fff; color: var(--text); border: 1px solid var(--line, #dfe3e8); border-radius: 9px; box-shadow: 0 8px 24px rgba(20, 24, 32, 0.16); font-size: 12px; font-weight: 400; cursor: default; z-index: 200; }
html .hint:hover .lb-info-pop, html .hint:focus .lb-info-pop, html .hint:focus-within .lb-info-pop { display: block; }
html .hint .lb-info-pop div { display: block; white-space: nowrap; padding: 3px 0; }
html .hint kbd { font-family: var(--sans); font-size: 10.5px; background: #eef0f3; border: none; border-radius: 4px; padding: 1px 5px; color: var(--muted); }
html .btn { border-radius: 7px; }
html .btn.primary { font-weight: 600; }
html .group { border-radius: 8px; }
html .tab { font-weight: 500; font-size: 12.5px; }
html .tab.on { font-weight: 600; }
::-webkit-scrollbar { width: 12px; height: 12px; background: transparent; }
::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent; }
html body { overflow: auto; }
html #app { min-width: 1000px; min-height: 420px; grid-template-columns: minmax(0, 1fr); }
::-webkit-scrollbar-button { display: none; }
::-webkit-scrollbar-thumb { background-color: #d3d7dd; background-clip: padding-box; border: 3px solid transparent; border-radius: 12px; min-height: 36px; }
::-webkit-scrollbar-thumb:hover { background-color: #b4bac2; }
`

// Name und Kopf wie in Laborbuch NMR: dunkles Feld mit dem Kolben, "Laborbuch LC-MS", dahinter die Messung. Dazu für
// die Zeichnungen (Achsen, Legende, Ablesung) die Systemschrift statt Schreibmaschinenschrift und Kurvenfarben wie in
// Laborbuch NMR (erste Spur dunkelgrau, dann Blau, Grün, Rot …; Orange bleibt dem MS-Signal). Chrompotato wählt die
// Farbe einer Spur, wenn sie entsteht; die Liste wird deshalb vor dem Laden der Messung getauscht (nur hell, im
// dunklen Aussehen bleiben Chrompotatos Farben). Danach einmal neu zeichnen.
export function marke(titel: string): string {
  return `(() => {
  const b = document.querySelector('header .brand')
  if (b) {
    b.innerHTML = '<span class="lb-logo"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6"/><path d="M10 3v6.5L4.6 18.4A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.4-2.6L14 9.5V3"/><path d="M7.5 15h9"/></svg></span><b>${appName()} LC-MS</b><span></span>'
    b.lastChild.textContent = '· ' + ${JSON.stringify(titel)}
    b.title = ${JSON.stringify(t('Laborbuch LC-MS, beruht auf Chrompotato'))}
  }
  const h = document.querySelector('header .hint')
  if (h && !h.querySelector('.lb-info-pop')) {
    // jede Abkürzung eine Zeile: Chrompotato trennt sie mit „ · “
    const zeilen = h.innerHTML.split(' · ').map((x) => '<div>' + x + '</div>').join('')
    h.innerHTML = '<span class="lb-i">i</span><div class="lb-info-pop">' + zeilen + '</div>'
    h.tabIndex = 0
    h.setAttribute('aria-label', ${JSON.stringify(t('Tastenbelegung'))})
  }
  const p = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'font')
  if (p && p.set && !window.__laborbuchSchrift) {
    window.__laborbuchSchrift = true
    Object.defineProperty(CanvasRenderingContext2D.prototype, 'font', {
      configurable: true,
      get() { return p.get.call(this) },
      set(v) { p.set.call(this, String(v).replace(/ui-monospace[^;]*?monospace/, '"Segoe UI Variable Text", "Segoe UI", sans-serif')) }
    })
  }
  if (typeof PALETTE !== 'undefined' && Array.isArray(PALETTE) && document.documentElement.dataset.theme !== 'dark')
    PALETTE.splice(0, PALETTE.length, '#2b2f36', '#1f5fbf', '#2e7d32', '#c62828', '#8e44ad', '#00838f', '#5d8a1f', '#c2185b', '#a1741a', '#5b4bd6')
  window.dispatchEvent(new Event('resize'))
})()`
}

export function oeffneInChrompotato(wurzel: string, voll: string, titel: string, ionen: { label: string; mz: number }[] = []): { fehler: string } | null {
  // eine Fassung aus dem Rohdaten-Ordner nur mit Erlaubnis in der Einrichtung (Prüfung vom 16.11.2026, W8)
  const html = findeChrompotato(leseEinstellungen().lcmsAusRohdaten ? wurzel : null)?.datei
  if (!html) return { fehler: t('Das LC-MS-Programm (Chrompotato) fehlt in dieser Installation und im Rohdaten-Ordner.') }
  const paket = sammle(voll)
  if ('fehler' in paket) return paket
  richteEin()
  // Name der Messung wie in Laborbuch NMR: ohne Ordner und ohne .zip
  const name = (titel.split('/').pop() ?? titel).replace(/(\.zip)+$/i, '')
  const auftrag: Auftrag = { ...paket, quelle: titel, name, ...(ionen.length ? { ionen } : {}) }
  // ist schon eine LC-MS-Ansicht offen, kommt die Messung dort als weiterer Lauf dazu (Wunsch vom 03.11.2026)
  const offen = letzteAnsicht('lcms')
  if (offen) {
    stelleAn(offen, auftrag)
    if (!offen.isLoading()) fuettere(offen)
    zeigeAngedockt(offen.id)
    return null
  }
  // unten im Hauptfenster (andock.ts, seit 03.11.2026); ohne Hauptfenster wie früher ein eigenes Fenster
  const einstellungen = { partition: SITZUNG, preload: join(__dirname, '../preload/chrompotato.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  let wc = andocken('lcms', `${appName()} LC-MS · ${name}`, name, einstellungen, '#FFFFFF')
  if (!wc) {
    const win = new BrowserWindow({ width: 1500, height: 950, title: `${appName()} LC-MS · ${name}`, autoHideMenuBar: true, backgroundColor: '#FFFFFF', webPreferences: einstellungen })
    // der Titel bleibt "Laborbuch LC-MS · …" (so heißt das Fenster in der App), Chrompotato setzt sonst seinen eigenen
    win.on('page-title-updated', (e) => e.preventDefault())
    wc = win.webContents
  }
  const inhalt = wc
  const id = inhalt.id
  stelleAn(inhalt, auftrag)
  inhalt.on('destroyed', () => {
    pakete.delete(id)
    namen.delete(id)
  })
  inhalt.setWindowOpenHandler(() => ({ action: 'deny' }))
  inhalt.on('will-navigate', (e) => e.preventDefault())
  inhalt.on('dom-ready', () => {
    inhalt.insertCSS(THEMA).catch(() => undefined)
    inhalt.executeJavaScript(marke(name)).catch(() => undefined)
  })
  inhalt.once('did-finish-load', () => fuettere(inhalt))
  void inhalt.loadFile(html)
  return null
}
