// Baut aus build/icon.svg das Symbol der App: build/icon.png (512 px, für Fenster und Installer) und build/icon.ico
// (16 bis 256 px, je Größe eigens gezeichnet, damit es klein scharf bleibt). Läuft mit Electron, das SVG rendert:
//   npm run icon
import { app, BrowserWindow } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ordner = join(dirname(fileURLToPath(import.meta.url)), '..', 'build')
const svg = readFileSync(join(ordner, 'icon.svg'), 'utf8')
const GROESSEN = [16, 20, 24, 32, 40, 48, 64, 128, 256]

// ein Fenster für alle Größen; das SVG wird oben links in der jeweiligen Größe gezeichnet und abfotografiert
let fenster = null
async function zeichne(groesse) {
  if (!fenster) {
    fenster = new BrowserWindow({ show: false, width: 600, height: 600, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } })
    const seite = `<!doctype html><html><body style="margin:0;background:transparent;overflow:hidden"><div id="b">${svg}</div></body></html>`
    await fenster.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(seite))
  }
  await fenster.webContents.executeJavaScript(`(() => { const s = document.querySelector('svg'); s.setAttribute('width', ${groesse}); s.setAttribute('height', ${groesse}); s.style.display = 'block'; return true })()`)
  await new Promise((r) => setTimeout(r, 200))
  const bild = await fenster.webContents.capturePage({ x: 0, y: 0, width: groesse, height: groesse })
  return bild.getSize().width === groesse ? bild.toPNG() : bild.resize({ width: groesse, height: groesse, quality: 'best' }).toPNG()
}

// ICO mit PNG-Einträgen (geht ab Windows Vista)
function ico(bilder) {
  const kopf = Buffer.alloc(6)
  kopf.writeUInt16LE(0, 0)
  kopf.writeUInt16LE(1, 2)
  kopf.writeUInt16LE(bilder.length, 4)
  const eintraege = []
  let versatz = 6 + 16 * bilder.length
  for (const { groesse, png } of bilder) {
    const e = Buffer.alloc(16)
    e.writeUInt8(groesse >= 256 ? 0 : groesse, 0)
    e.writeUInt8(groesse >= 256 ? 0 : groesse, 1)
    e.writeUInt8(0, 2)
    e.writeUInt8(0, 3)
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(png.length, 8)
    e.writeUInt32LE(versatz, 12)
    versatz += png.length
    eintraege.push(e)
  }
  return Buffer.concat([kopf, ...eintraege, ...bilder.map((b) => b.png)])
}

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const bilder = []
  for (const g of GROESSEN) bilder.push({ groesse: g, png: await zeichne(g) })
  writeFileSync(join(ordner, 'icon.ico'), ico(bilder))
  writeFileSync(join(ordner, 'icon.png'), await zeichne(512))
  console.log('icon.ico und icon.png geschrieben:', GROESSEN.join(', '), 'und 512 px')
  app.quit()
})
