// Preload für das Chrompotato-Fenster: holt einmal die Messung ab, die die App dort öffnen will
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('laborbuchDateien', {
  lade: () => ipcRenderer.invoke('chrompotato:dateien')
})

// Chrompotato zeigt den TIC erst, wenn man ihn unter "Overlay MS trace" wählt (Vorgabe "none"), und merkt sich das im
// Speicher des Browsers. Das Fenster der App hat einen eigenen Speicher, dort beginnt es beim allerersten Öffnen mit
// TIC wie in Chrompotato im Browser und mit neutralem Akzent wie die App (statt Lila); danach gilt, was man in Chrompotato
// einstellt. Chrompotato selbst bleibt unverändert.
try {
  if (!localStorage.getItem('chrompotato.settings.v1'))
    localStorage.setItem('chrompotato.settings.v1', JSON.stringify({ msTrace: 'TIC', style: { accent: '#2b2f36' } }))
} catch {
  /* ohne Speicher: dann eben die Vorgabe von Chrompotato */
}

// Unten im Hauptfenster (main/andock.ts, Wunsch vom 03.11.2026: eine Zeile statt zwei): Reiter gleich hinter
// „Laborbuch LC-MS“ und rechts die Fensterknöpfe (eigenes Fenster, vergrößern, schließen), als eigene Elemente in
// Chrompotatos Kopfzeile; der Name der Messung steht dann im Reiter statt hinter dem Namen. Im eigenen Fenster nichts.
type Stand = { teile: { id: number; art: string; titel: string; kurz: string }[]; gross: boolean; ich?: number; angedockt?: boolean }
const englisch = ipcRenderer.sendSync('app:sprache') === 'en'
const TEXT = englisch
  ? { zu: 'Close', andere: 'Close others', mini: 'Minimise to a tab', zuVon: 'Close ', eigenes: 'As a separate window', gross: 'Maximise to the whole app', klein: 'Restore', linksZu: 'Hide left panel', linksAuf: 'Show left panel', rechtsZu: 'Hide right panel', rechtsAuf: 'Show right panel' }
  : { zu: 'Schließen', andere: 'Andere schließen', mini: 'Zu einem Reiter verkleinern', zuVon: ' schließen', eigenes: 'Als eigenes Fenster', gross: 'Auf die ganze App vergrößern', klein: 'Wieder verkleinern', linksZu: 'Linke Spalte einklappen', linksAuf: 'Linke Spalte zeigen', rechtsZu: 'Rechte Spalte einklappen', rechtsAuf: 'Rechte Spalte zeigen' }
const SYMBOL = {
  eigenes: '<path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  gross: '<rect x="4" y="4" width="16" height="16" rx="1"/>',
  klein: '<rect x="4" y="8" width="12" height="12" rx="1"/><path d="M8 8V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-3"/>',
  zu: '<path d="M6 6l12 12M18 6L6 18"/>',
  mini: '<path d="M6 12h12"/>',
  links: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  rechts: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>'
}
const STIL = `
.lb-reiter { display: flex; align-items: center; gap: 3px; min-width: 0; max-width: 45%; flex: 0 1 auto; overflow: hidden; padding: 1px; }
html.lb-angedockt header .brand { flex: none; }
html.lb-angedockt header .hint { flex: 0 1 auto; }
.lb-teil { display: flex; align-items: center; min-width: 0; max-width: 270px; height: 28px; padding-right: 3px; box-sizing: border-box; border: 1px solid transparent; border-radius: 8px; color: var(--muted); }
.lb-teil:hover { background: #eef0f3; }
.lb-teil.an { background: #fff; border-color: #cbd2db; box-shadow: 0 1px 2px rgb(20 24 32 / 0.08); color: var(--text); font-weight: 600; }
.lb-teil > .lb-titel { display: flex; align-items: center; gap: 7px; min-width: 0; height: 100%; padding: 0 5px 0 7px; border: 0; background: transparent; color: inherit; font: inherit; font-size: 12.5px; line-height: 1; cursor: pointer; }
.lb-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 18px; }
.lb-art { flex: none; padding: 0 5px; border-radius: 4px; font-size: 9.5px; font-weight: 700; letter-spacing: 0.05em; line-height: 15px; background: #e1ebfb; color: #1b4ea0; }
.lb-art.lb-art-lcms { background: #dcf1ec; color: #0b6b62; }
.lb-teil-zu { flex: none; display: grid; place-items: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 5px; background: transparent; color: var(--dim); cursor: pointer; opacity: 0.6; }
.lb-teil:hover .lb-teil-zu, .lb-teil.an .lb-teil-zu { opacity: 1; }
.lb-teil-zu:hover { background: #dfe3e8; color: var(--text); }
.lb-menue { position: fixed; z-index: 200; min-width: 210px; padding: 4px; display: flex; flex-direction: column; background: #fff; border: 1px solid #d3d9e0; border-radius: 9px; box-shadow: 0 8px 24px rgba(20, 30, 45, 0.16); }
.lb-menue button { display: flex; align-items: center; gap: 9px; text-align: left; border: 0; background: transparent; padding: 6px 12px 6px 8px; border-radius: 6px; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; }
.lb-menue button:hover:not(:disabled) { background: #eef0f3; }
.lb-menue button:disabled { opacity: 0.4; cursor: default; }
.lb-fenster { position: fixed; top: 9px; right: 8px; z-index: 50; display: flex; gap: 2px; padding-left: 6px; background: var(--panel); }
html.lb-angedockt header { padding-right: 148px; }
.lb-fenster button { display: grid; place-items: center; width: 30px; height: 26px; border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer; }
.lb-fenster button:hover { background: #eef0f3; color: var(--text); }
html.lb-angedockt header .brand > span:last-child { display: none; }
.lb-spalten { display: flex; gap: 2px; flex: none; }
.lb-spalten button { display: grid; place-items: center; width: 30px; height: 26px; border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer; }
.lb-spalten button:hover { background: #eef0f3; color: var(--text); }
.lb-spalten button.zu { color: var(--dim); }
html #main { --lb-l: 250px; --lb-r: 330px; grid-template-columns: var(--lb-l) minmax(0, 1fr) var(--lb-r); }
@media (max-width: 1280px) { html #main { --lb-l: 212px; --lb-r: 292px; } }
html.lb-ohne-links #main { --lb-l: 0px; }
html.lb-ohne-rechts #main { --lb-r: 0px; }
html.lb-ohne-links #left, html.lb-ohne-rechts #right { min-width: 0; padding: 0; border: 0; overflow: hidden; }
`
let stand: Stand | null = null

function knopf(klasse: string, titel: string, symbol: string, tun: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  if (klasse) b.className = klasse
  b.title = titel
  b.setAttribute('aria-label', titel)
  b.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbol}</svg>`
  b.addEventListener('click', tun)
  return b
}

// Menü am Reiter: Schließen, Andere schließen, Als eigenes Fenster; schließt bei Klick daneben, Esc oder Fensterwechsel
function zeigeMenue(x: number, y: number, id: number, s: Stand): void {
  document.querySelector('.lb-menue')?.remove()
  const menue = document.createElement('div')
  menue.className = 'lb-menue'
  menue.setAttribute('role', 'menu')
  menue.style.left = `${Math.min(x, window.innerWidth - 230)}px`
  menue.style.top = `${y + 4}px`
  const zu = (): void => {
    menue.remove()
    document.removeEventListener('pointerdown', daneben, true)
    document.removeEventListener('keydown', taste, true)
    window.removeEventListener('blur', zu)
  }
  const daneben = (e: Event): void => {
    if (!menue.contains(e.target as Node | null)) zu()
  }
  const taste = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') zu()
  }
  // jede Zeile mit Symbol davor, wie in den Menüs des NMR-Fensters
  const punkt = (text: string, symbol: string, tun: () => void, aus = false): void => {
    const b = document.createElement('button')
    b.type = 'button'
    b.setAttribute('role', 'menuitem')
    b.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbol}</svg>`
    b.append(document.createTextNode(text))
    b.disabled = aus
    b.addEventListener('click', () => {
      zu()
      tun()
    })
    menue.append(b)
  }
  punkt(TEXT.zu, SYMBOL.zu, () => ipcRenderer.send('andock:schliessen', id))
  punkt(
    TEXT.andere,
    '<path d="M4 9h11v10H4zM8 9V5.5h7M19 11v4h-4M18 4l3.5 3.5M21.5 4 18 7.5"/>',
    () => {
      for (const t of s.teile) if (t.id !== id) ipcRenderer.send('andock:schliessen', t.id)
    },
    s.teile.length < 2
  )
  punkt(TEXT.eigenes, SYMBOL.eigenes, () => ipcRenderer.send('andock:loesen', id))
  document.body.append(menue)
  document.addEventListener('pointerdown', daneben, true)
  document.addEventListener('keydown', taste, true)
  window.addEventListener('blur', zu)
}

function zeichne(): void {
  const kopf = document.querySelector('header')
  if (!kopf) return
  const da = !!stand?.angedockt && stand.ich !== undefined
  document.documentElement.classList.toggle('lb-angedockt', da)
  let reiter = kopf.querySelector<HTMLElement>('.lb-reiter')
  let fenster = kopf.querySelector<HTMLElement>('.lb-fenster')
  if (!da || !stand) {
    reiter?.remove()
    fenster?.remove()
    return
  }
  const s = stand
  const ich = s.ich!
  if (!reiter) {
    reiter = document.createElement('div')
    reiter.className = 'lb-reiter'
    reiter.setAttribute('role', 'tablist')
    const marke = kopf.querySelector('.brand')
    if (marke) marke.after(reiter)
    else kopf.prepend(reiter)
  }
  if (!fenster) {
    fenster = document.createElement('div')
    fenster.className = 'lb-fenster'
    kopf.append(fenster)
  }
  reiter.replaceChildren(
    ...s.teile.map((x) => {
      const teil = document.createElement('div')
      teil.className = 'lb-teil' + (x.id === ich ? ' an' : '')
      const titel = document.createElement('button')
      titel.type = 'button'
      titel.className = 'lb-titel'
      titel.title = x.titel
      titel.setAttribute('role', 'tab')
      titel.setAttribute('aria-selected', String(x.id === ich))
      const art = document.createElement('span')
      art.className = 'lb-art lb-art-' + (x.art === 'lcms' ? 'lcms' : 'nmr')
      art.textContent = x.art === 'lcms' ? 'LC-MS' : 'NMR'
      const name = document.createElement('span')
      name.className = 'lb-name'
      name.textContent = x.kurz
      titel.append(art, name)
      titel.addEventListener('click', () => x.id !== ich && ipcRenderer.send('andock:waehlen', x.id))
      teil.append(titel)
      // wie im Browser (Wunsch vom 17.11.2026): die mittlere Maustaste schließt, die rechte öffnet ein Menü
      teil.addEventListener('mousedown', (e) => e.button === 1 && e.preventDefault())
      teil.addEventListener('auxclick', (e) => {
        if (e.button !== 1) return
        e.preventDefault()
        ipcRenderer.send('andock:schliessen', x.id)
      })
      teil.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        e.stopPropagation()
        zeigeMenue(e.clientX, e.clientY, x.id, s)
      })
      if (s.teile.length > 1) {
        const zu = document.createElement('button')
        zu.type = 'button'
        zu.className = 'lb-teil-zu'
        zu.title = TEXT.zu
        zu.setAttribute('aria-label', englisch ? TEXT.zuVon + x.titel : x.titel + TEXT.zuVon)
        zu.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
        zu.addEventListener('click', () => ipcRenderer.send('andock:schliessen', x.id))
        teil.append(zu)
      }
      return teil
    })
  )
  fenster.replaceChildren(
    knopf('', TEXT.eigenes, SYMBOL.eigenes, () => ipcRenderer.send('andock:loesen', ich)),
    knopf('', TEXT.mini, SYMBOL.mini, () => ipcRenderer.send('andock:klein', true)),
    knopf('', s.gross ? TEXT.klein : TEXT.gross, s.gross ? SYMBOL.klein : SYMBOL.gross, () => ipcRenderer.send('andock:gross', !s.gross)),
    knopf('', TEXT.zu, SYMBOL.zu, () => ipcRenderer.send('andock:schliessen', ich))
  )
}

// linke Spalte (Läufe, Darstellung) und rechte (Peaks, EIC …) einklappen (Wunsch vom 03.11.2026), auch im eigenen
// Fenster; gemerkt in Chrompotatos Speicher der App. Die Spalte bleibt im Gitter, nur 0 px breit, damit Chrompotatos
// Aufbau unverändert bleibt; danach zeichnet es neu.
const SPALTEN = 'laborbuch.lcms.spalten'
function spalten(): { links: boolean; rechts: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(SPALTEN) ?? '{}') as Record<string, unknown>
    return { links: v.links === true, rechts: v.rechts === true }
  } catch {
    return { links: false, rechts: false }
  }
}
function setzeSpalten(z: { links: boolean; rechts: boolean }): void {
  try {
    localStorage.setItem(SPALTEN, JSON.stringify(z))
  } catch {
    /* ohne Speicher gilt es nur bis zum Schließen */
  }
  zeichneSpalten(z)
  window.dispatchEvent(new Event('resize'))
}
function zeichneSpalten(z = spalten()): void {
  document.documentElement.classList.toggle('lb-ohne-links', z.links)
  document.documentElement.classList.toggle('lb-ohne-rechts', z.rechts)
  const kopf = document.querySelector('header')
  if (!kopf) return
  let g = kopf.querySelector<HTMLElement>('.lb-spalten')
  if (!g) {
    g = document.createElement('div')
    g.className = 'lb-spalten'
    const ziel = kopf.querySelector('#btnSettings')
    if (ziel) ziel.before(g)
    else kopf.append(g)
  }
  g.replaceChildren(
    knopf(z.links ? 'zu' : '', z.links ? TEXT.linksAuf : TEXT.linksZu, SYMBOL.links, () => setzeSpalten({ ...z, links: !z.links })),
    knopf(z.rechts ? 'zu' : '', z.rechts ? TEXT.rechtsAuf : TEXT.rechtsZu, SYMBOL.rechts, () => setzeSpalten({ ...z, rechts: !z.rechts }))
  )
}

ipcRenderer.on('andock:stand', (_e, s: Stand) => {
  stand = s
  zeichne()
})
window.addEventListener('DOMContentLoaded', () => {
  const stil = document.createElement('style')
  stil.textContent = STIL
  document.head.append(stil)
  zeichneSpalten()
  void ipcRenderer.invoke('andock:stand').then((s: Stand) => {
    stand = s
    zeichne()
  })
})
