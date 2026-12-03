// Sucht sichtbare deutsche Texte, die noch nicht über t('…') laufen (für die englische Oberfläche). Grob, aber
// vorsichtig: JSX-Text, title/placeholder/aria-label/alt und Zeichenketten, die nach Deutsch aussehen. Kommentare,
// Importe und Konsolenausgaben zählen nicht. Aufruf: node scripts/deutsch-suchen.mjs <datei> […]
// Gibt Datei:Zeile: Text aus; ohne Treffer nichts. Mit --anzahl nur die Zahl je Datei.
import { readFileSync } from 'node:fs'

const dateien = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const nurAnzahl = process.argv.includes('--anzahl')
const WOERTER = /\b(der|die|das|den|dem|des|und|nicht|mit|für|ein|eine|einen|zu|zum|zur|im|ist|sind|wird|kein|keine|oder|auf|bei|nach|von|aus|noch|nur|alle|neu|neue|neues|hier|erst|dann|wenn|schon|wie|was|wo|gibt|lässt|sich|Eintrag|Einträge|Datei|Dateien|Ordner|Ansatz|Stoff|Produkt|Messung|Bild|Bilder|Fehler|öffnen|speichern|löschen|entfernen|Rohdaten|Gespräch|Laborbuch)\b/
const deutsch = (s) => /[äöüßÄÖÜ„“]/.test(s) || WOERTER.test(s)
const sichtbar = /\b(title|placeholder|aria-label|alt|label|titel|tipp)=\s*$/

function pruefe(datei) {
  const text = readFileSync(datei, 'utf8')
  const zeilen = text.split(/\r?\n/)
  const funde = []
  let blockKommentar = false
  zeilen.forEach((roh, i) => {
    let z = roh
    if (blockKommentar) {
      const e = z.indexOf('*/')
      if (e < 0) return
      z = z.slice(e + 2)
      blockKommentar = false
    }
    z = z.replace(/\/\*.*?\*\//g, '')
    const b = z.indexOf('/*')
    if (b >= 0) {
      blockKommentar = true
      z = z.slice(0, b)
    }
    const k = z.search(/(^|[^:'"`])\/\/(?![^'"`]*['"`]\s*[,)\]}])/)
    if (k >= 0) z = z.slice(0, k + 1)
    const t = z.trim()
    if (!t || /^(import|export \* from)\b/.test(t) || /console\.(log|warn|error|debug)\(/.test(t)) return
    // Zeichenketten in '…' oder "…" (Vorlagen `…` ohne ${} genauso)
    for (const m of z.matchAll(/(['"`])((?:\\.|(?!\1).)*?)\1/g)) {
      const s = m[2]
      if (s.length < 2 || !/[A-Za-zÄÖÜäöü]/.test(s)) continue
      const davor = z.slice(0, m.index)
      if (/\bt\(\s*$/.test(davor)) continue
      if (/(import|from|require)\s*\(?\s*$/.test(davor)) continue
      if (/className=\s*$/.test(davor) || /\b(art|rolle|typ|feld|kanal|id|key|wert)\s*[:=]\s*$/.test(davor)) continue
      if (sichtbar.test(davor) || deutsch(s)) funde.push([i + 1, s])
    }
    // JSX-Text zwischen > und < oder eine Zeile, die nur aus Text besteht (innerhalb von JSX)
    for (const m of z.matchAll(/>([^<>{}]*[A-Za-zÄÖÜäöü][^<>{}]*)</g)) if (deutsch(m[1]) || /^\s*[A-ZÄÖÜ][a-zäöüß]/.test(m[1])) funde.push([i + 1, m[1].trim()])
    if (/^[A-ZÄÖÜa-zäöüß0-9][A-ZÄÖÜa-zäöüß0-9 ,.:;!?„“()…%/+–-]*$/.test(t) && t.includes(' ') && deutsch(t) && !/[;=]$/.test(t)) funde.push([i + 1, t])
  })
  return funde
}

let gesamt = 0
for (const d of dateien) {
  const f = pruefe(d)
  gesamt += f.length
  if (nurAnzahl) {
    if (f.length) console.log(`${f.length}\t${d}`)
  } else for (const [n, s] of f) console.log(`${d}:${n}: ${s}`)
}
if (nurAnzahl) console.log(`${gesamt}\tgesamt`)
