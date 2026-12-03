// Baut das Startbild des Installers (Wunsch: wie bei einem Spiel oder einer hochwertigen App):
// build/installer-splash.bmp (deutsch) und build/installer-splash-en.bmp (englisch; der Installer nimmt es, wenn
// Windows nicht deutsch eingestellt ist, Wunsch vom 28.10.2026), 800 × 450 (Entwurf 640 × 360, 1,25-fach für 125 % Skalierung), in den Farben der App
// mit Symbol, Name und Version. Gezeichnet wird es
// wie das Symbol mit Electron aus HTML; die runden Ecken sind magenta (#FF00FF), das blendet der Installer aus
// (build/installer.nsh, NSIS-Erweiterung AdvSplash). Läuft mit:
//   npm run installer-bild
// und bei jedem "npm run installer" vorweg, damit die Versionsnummer im Bild stimmt (stand vorher bis 0.10.6 auf
// 0.10.3, Hinweis). Fehler nur in die Konsole, nie als Fenster.
import { app, BrowserWindow } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const wurzel = join(dirname(fileURLToPath(import.meta.url)), '..')
const ordner = join(wurzel, 'build')
const version = JSON.parse(readFileSync(join(wurzel, 'package.json'), 'utf8')).version
const symbol = readFileSync(join(ordner, 'icon.svg'), 'utf8').replace(/<!--[\s\S]*?-->/g, '')
const B = 640
const H = 360
// der Installer zeigt das Bild in Bildschirmpunkten (DPI-fähig); 1,25-fach passt zu 125 % Skalierung und ist bei
// 100 % noch gut groß
const FAKTOR = 1.25
const PB = Math.round(B * FAKTOR)
const PH = Math.round(H * FAKTOR)

// Zartes Muster rechts: eine echte Struktur statt freier Sechsecke (Rückmeldung vom 25.10.2026: das alte Muster, zwei
// Benzolringe an einem Cyclohexan mit losen Strichen, war chemisch Unsinn). Das Dipeptid L-Phe-Gly passt zur
// Peptidsynthese. Koordinaten, Kekulé-Bindungen und Keil von Indigo (lokal, layout, markStereobonds, dearomatize aus
// N[C@@H](Cc1ccccc1)C(=O)NCC(=O)O; zurückgelesen ergibt die Zeichnung wieder L-Phe-Gly). y zeigt nach oben.
// Atom: [Element, x, y, H]; Bindung: [von, nach, Ordnung, Keil (5 = nach vorn)]
const PHE_GLY = {
  atome: [
    ['N', 1.732, -1.0, 2], ['C', 1.732, 0, 1], ['C', 0.866, 0.5, 2], ['C', 0, 0, 0], ['C', 0, -1.0, 1], ['C', -0.866, -1.5, 1],
    ['C', -1.732, -1.0, 1], ['C', -1.732, 0, 1], ['C', -0.866, 0.5, 1], ['C', 2.598, 0.5, 0], ['O', 2.598, 1.5, 0],
    ['N', 3.464, 0, 1], ['C', 4.33, 0.5, 2], ['C', 5.196, 0, 0], ['O', 5.196, -1.0, 0], ['O', 6.062, 0.5, 1]
  ],
  bindungen: [
    [1, 0, 1, 5], [1, 2, 1, 0], [2, 3, 1, 0], [3, 4, 2, 0], [4, 5, 1, 0], [5, 6, 2, 0], [6, 7, 1, 0], [7, 8, 2, 0],
    [8, 3, 1, 0], [1, 9, 1, 0], [9, 10, 2, 0], [9, 11, 1, 0], [11, 12, 1, 0], [12, 13, 1, 0], [13, 14, 2, 0], [13, 15, 1, 0]
  ],
  ring: [3, 4, 5, 6, 7, 8]
}

// Strichformel wie in ChemDraw: Kohlenstoff ohne Beschriftung, Heteroatome mit H, Doppelbindungen im Ring innen,
// sonst mittig, Keil als Dreieck. lage: Bindungslänge in px, Drehung in Grad, Mitte (x, y) der Zeichnung
function strichformel(m, lage) {
  const w = (lage.drehung * Math.PI) / 180
  const xs = m.atome.map((a) => a[1])
  const ys = m.atome.map((a) => a[2])
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2
  const my = (Math.min(...ys) + Math.max(...ys)) / 2
  const p = m.atome.map(([, x, y]) => {
    const u = x - mx
    const v = -(y - my) // y nach unten
    return [lage.x + lage.l * (u * Math.cos(w) - v * Math.sin(w)), lage.y + lage.l * (u * Math.sin(w) + v * Math.cos(w))]
  })
  const beschriftet = (i) => m.atome[i][0] !== 'C'
  const zahl = (v) => v.toFixed(1)
  const strich = (a, b) => `<line x1="${zahl(a[0])}" y1="${zahl(a[1])}" x2="${zahl(b[0])}" y2="${zahl(b[1])}" />`
  // Ende einer Bindung vor einer Beschriftung kürzen
  const ende = (i, j) => {
    const [a, b] = [p[i], p[j]]
    const t = beschriftet(i) ? 0.3 : 0
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  }
  const ringMitte = [m.ring.reduce((s, i) => s + p[i][0], 0) / m.ring.length, m.ring.reduce((s, i) => s + p[i][1], 0) / m.ring.length]
  let s = ''
  for (const [i, j, ordnung, keil] of m.bindungen) {
    const a = ende(i, j)
    const b = ende(j, i)
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    const n = [-dy / len, dx / len]
    if (keil === 5) {
      const h = lage.l * 0.09
      s += `<polygon class="keil" points="${zahl(a[0])},${zahl(a[1])} ${zahl(b[0] + n[0] * h)},${zahl(b[1] + n[1] * h)} ${zahl(b[0] - n[0] * h)},${zahl(b[1] - n[1] * h)}" />`
    } else if (ordnung === 2 && m.ring.includes(i) && m.ring.includes(j)) {
      // zweiter Strich zur Ringmitte hin, etwas kürzer
      const seite = Math.sign((ringMitte[0] - a[0]) * n[0] + (ringMitte[1] - a[1]) * n[1]) || 1
      const d = lage.l * 0.17 * seite
      const k = 0.14
      s += strich(a, b) + strich([a[0] + n[0] * d + dx * k, a[1] + n[1] * d + dy * k], [b[0] + n[0] * d - dx * k, b[1] + n[1] * d - dy * k])
    } else if (ordnung === 2) {
      const d = lage.l * 0.075
      s += strich([a[0] + n[0] * d, a[1] + n[1] * d], [b[0] + n[0] * d, b[1] + n[1] * d]) + strich([a[0] - n[0] * d, a[1] - n[1] * d], [b[0] - n[0] * d, b[1] - n[1] * d])
    } else s += strich(a, b)
  }
  // Beschriftungen: H auf die Seite ohne Bindung (NH₂ oder H₂N)
  m.atome.forEach(([el, , , h], i) => {
    if (el === 'C') return
    const nachbar = m.bindungen.filter((b) => b[0] === i || b[1] === i).map((b) => p[b[0] === i ? b[1] : b[0]])
    const rechts = nachbar.every((q) => q[0] > p[i][0] + 2)
    const hText = h === 0 ? '' : h === 1 ? 'H' : 'H₂'
    const text = !hText ? el : rechts ? hText + el : el + hText
    // die Mitte liegt auf dem Element, nicht auf der ganzen Beschriftung
    const ruck = !hText ? 0 : (rechts ? -1 : 1) * lage.l * (h === 1 ? 0.2 : 0.27)
    s += `<text x="${zahl(p[i][0] + ruck)}" y="${zahl(p[i][1] + lage.l * 0.17)}">${text}</text>`
  })
  return s
}
const muster = strichformel(PHE_GLY, { l: 27, drehung: -80, x: 586, y: 166 })

// Spruch unter dem Namen; zum Vergleichen von außen setzbar (LB_SPRUCH), ebenso der Ablageort (LB_AUS, nur PNG)
const SPRUCH = process.env.LB_SPRUCH || 'Dein Labor, mit Claude an deiner Seite' // Wahl vom 25.10.2026
const SPRUCH_EN = process.env.LB_SPRUCH_EN || 'Your lab, with Claude at your side'
const FASSUNGEN = [
  { endung: '', name: 'Laborbuch', spruch: SPRUCH, stand: 'wird installiert …' },
  { endung: '-en', name: 'Labbook', spruch: SPRUCH_EN, stand: 'installing …' } // englischer Name seit 17.11.2026
]

const seite = (name, spruch, stand) => `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; background: transparent; overflow: hidden; }
  #b { position: relative; width: ${B}px; height: ${H}px; border-radius: 22px; overflow: hidden; color: #fff;
       font-family: 'Segoe UI Variable Display', 'Segoe UI', sans-serif;
       background: radial-gradient(120% 140% at 0% 0%, #8b57a8 0%, transparent 55%),
                   radial-gradient(90% 120% at 100% 100%, rgba(242, 166, 90, 0.35) 0%, transparent 60%),
                   linear-gradient(125deg, #2b1238 0%, #4a2560 48%, #6b3b85 100%); }
  #muster { position: absolute; inset: 0; }
  #muster text { fill: rgba(255,255,255,0.16); stroke: none; font-size: 15px; font-weight: 600; text-anchor: middle; }
  #muster .keil { fill: rgba(255,255,255,0.13); stroke: none; }
  #symbol { position: absolute; left: 58px; top: 104px; width: 132px; height: 132px; filter: drop-shadow(0 10px 22px rgba(0,0,0,0.35)); }
  #symbol svg { width: 100%; height: 100%; display: block; }
  #name { position: absolute; left: 222px; top: 112px; font-size: 60px; font-weight: 700; letter-spacing: -0.02em; line-height: 1; }
  #zeile { position: absolute; left: 225px; top: 186px; font-size: 19px; font-weight: 400; color: rgba(255,255,255,0.84); }
  #fuss { position: absolute; left: 32px; right: 32px; bottom: 26px; display: flex; justify-content: space-between; font-size: 13px; color: rgba(255,255,255,0.7); }
  #linie { position: absolute; left: 32px; right: 32px; bottom: 54px; height: 2px; border-radius: 1px; background: rgba(255,255,255,0.14); overflow: hidden; }
  #linie i { position: absolute; left: 0; top: 0; bottom: 0; width: 38%; background: linear-gradient(90deg, rgba(242,166,90,0), #f2a65a); }
</style></head><body><div id="b">
  <svg id="muster" viewBox="0 0 ${B} ${H}" fill="none" stroke="rgba(255,255,255,0.13)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${muster}</svg>
  <div id="symbol">${symbol}</div>
  <div id="name">${name}</div>
  <div id="zeile">${spruch}</div>
  <div id="linie"><i></i></div>
  <div id="fuss"><span>${stand}</span><span>Version ${version}</span></div>
</div></body></html>`

// 24-Bit-BMP, Zeilen von unten nach oben; halb durchsichtige Randpunkte werden magenta (unsichtbar) oder voll
function alsBmp(bgra, breite, hoehe) {
  const zeile = Math.ceil((breite * 3) / 4) * 4
  const kopf = Buffer.alloc(54)
  kopf.write('BM', 0)
  kopf.writeUInt32LE(54 + zeile * hoehe, 2)
  kopf.writeUInt32LE(54, 10)
  kopf.writeUInt32LE(40, 14)
  kopf.writeInt32LE(breite, 18)
  kopf.writeInt32LE(hoehe, 22)
  kopf.writeUInt16LE(1, 26)
  kopf.writeUInt16LE(24, 28)
  kopf.writeUInt32LE(zeile * hoehe, 34)
  const daten = Buffer.alloc(zeile * hoehe)
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      const q = (y * breite + x) * 4
      const z = (hoehe - 1 - y) * zeile + x * 3
      const a = bgra[q + 3]
      if (a < 128) {
        daten[z] = 0xff
        daten[z + 1] = 0x00
        daten[z + 2] = 0xff
      } else {
        // capturePage liefert vormultipliziertes BGRA
        const f = 255 / a
        daten[z] = Math.min(255, Math.round(bgra[q] * f))
        daten[z + 1] = Math.min(255, Math.round(bgra[q + 1] * f))
        daten[z + 2] = Math.min(255, Math.round(bgra[q + 2] * f))
      }
    }
  }
  return Buffer.concat([kopf, daten])
}

process.on('uncaughtException', (e) => {
  console.error(e)
  app.exit(1)
})
app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const fenster = new BrowserWindow({ show: false, width: PB, height: PH, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } })
  for (const f of FASSUNGEN) {
    await fenster.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(seite(f.name, f.spruch, f.stand)))
    fenster.webContents.setZoomFactor(FAKTOR)
    await new Promise((r) => setTimeout(r, 800))
    let bild = await fenster.webContents.capturePage({ x: 0, y: 0, width: PB, height: PH })
    if (bild.getSize().width !== PB) bild = bild.resize({ width: PB, height: PH, quality: 'best' })
    if (process.env.LB_AUS) {
      // Vorschau: LB_AUS ist der Name des deutschen Bilds, das englische bekommt -en davor
      const aus = process.env.LB_AUS.replace(/(\.png)?$/i, `${f.endung}.png`)
      writeFileSync(aus, bild.toPNG())
      console.log(`Vorschau geschrieben: ${aus}`)
      continue
    }
    writeFileSync(join(ordner, `installer-splash${f.endung}.bmp`), alsBmp(bild.toBitmap(), PB, PH))
    writeFileSync(join(ordner, `installer-splash${f.endung}.png`), bild.toPNG())
    console.log(`installer-splash${f.endung}.bmp geschrieben (${PB} × ${PH}, Version ${version})`)
  }
  app.quit()
})
