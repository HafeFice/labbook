import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'
// mit Endung wie in format.ts (handy/web/eintrag.ts bindet diese Datei auch ein)
import { t } from '../../shared/sprache.ts'

// HTML im Text ist erlaubt, damit <sup>, <sub> und <u> aus der Formatierleiste wie in Obsidian erscheinen. Was
// davon angezeigt wird, entscheidet DOMPurify mit der festen Liste unten. Ein Zeilenwechsel ist wie in Obsidian
// (ohne „strenge Zeilenumbrüche“) ein Umbruch; so bleiben z. B. übertragene Folienzeilen untereinander.
const md = new MarkdownIt({ html: true, linkify: true, breaks: true })

// Fotos aus ![[foto.png|300]] kommen als Markdown-Bild mit dem Titel "lb-foto:300" an. Als fertiges <img> am
// Zeilenanfang würde Markdown alles bis zur nächsten Leerzeile als rohes HTML lesen (Beschriftung mit ** bliebe roh).
const bildStandard = md.renderer.rules.image!
md.renderer.rules.image = (tokens, idx, options, env, self) => {
  const t = tokens[idx]
  const m = /^lb-foto(?::(\d+))?$/.exec(String(t.attrGet('title') ?? ''))
  if (m) {
    t.attrs = (t.attrs ?? []).filter(([k]) => k !== 'title')
    t.attrSet('class', 'foto')
    if (m[1]) t.attrSet('width', m[1])
  }
  return bildStandard(tokens, idx, options, env, self)
}

const ERLAUBTE_TAGS = [
  'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'b', 'i', 'u', 's', 'del', 'sup', 'sub', 'mark',
  'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'a', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td'
]
const ERLAUBTE_ATTRIBUTE = ['href', 'src', 'alt', 'title', 'colspan', 'rowspan', 'start', 'width', 'class']

// Einträge dürfen zusätzlich Schriftfarbe haben: <span style="color:#c62828"> aus der Leiste. Eigener Reiniger, damit
// der Chat davon nichts abbekommt; ein style bleibt nur, wenn er genau eine Farbe ist.
const eintragReiniger = DOMPurify()
eintragReiniger.addHook?.('uponSanitizeAttribute', (_knoten, a) => {
  if (a.attrName === 'style') a.keepAttr = /^color:\s*#(?:[0-9a-f]{3}|[0-9a-f]{6})\s*;?$/i.test(a.attrValue.trim())
})
const EINTRAG_TAGS = [...ERLAUBTE_TAGS, 'span']
const EINTRAG_ATTRIBUTE = [...ERLAUBTE_ATTRIBUTE, 'style']

export type Abschnitt = { titel: string; inhalt: string }

// Teilt den Notiztext an den Überschriften der zweiten Ebene. Was davor steht, kommt in "vorspann".
export function teileAbschnitte(text: string): { vorspann: string; abschnitte: Abschnitt[] } {
  const zeilen = text.split(/\r?\n/)
  const abschnitte: Abschnitt[] = []
  const vorspann: string[] = []
  let aktuell: { titel: string; zeilen: string[] } | null = null
  let imCode = false
  for (const z of zeilen) {
    if (/^```/.test(z)) imCode = !imCode
    const m = !imCode ? /^##\s+(.+?)\s*$/.exec(z) : null
    if (m) {
      if (aktuell) abschnitte.push({ titel: aktuell.titel, inhalt: aktuell.zeilen.join('\n') })
      aktuell = { titel: m[1], zeilen: [] }
    } else if (aktuell) aktuell.zeilen.push(z)
    else vorspann.push(z)
  }
  if (aktuell) abschnitte.push({ titel: aktuell.titel, inhalt: aktuell.zeilen.join('\n') })
  // Die erste Überschrift wiederholt nur den Kopf
  const v = vorspann.join('\n').replace(/^\s*#\s+.*$/m, '').trim()
  return { vorspann: v, abschnitte }
}

// Bilder aus dem Vault kommen über das eigene Schema lbdatei (siehe src/main/index.ts), nie über file://
const ERLAUBTE_ADRESSEN = /^(?:(?:https?|mailto|lbdatei):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i

// Adresse einer Datei im Vault; ordner ist der Eintragsordner ab dem Vault (z. B. Laborbuch/ST201), dort wird
// ein Name ohne Pfad in Dateien/ gesucht wie bei Obsidian
export function dateiAdresse(pfad: string, ordner?: string): string {
  const voll = pfad.includes('/') || !ordner ? pfad : `${ordner}/Dateien/${pfad}`
  return 'lbdatei://vault/' + voll.split('/').map(encodeURIComponent).join('/')
}

// Antworten von Claude im Chat: Markdown ohne eigenes HTML, Bilder nur aus dem Vault
const mdChat = new MarkdownIt({ html: false, linkify: true, breaks: true })
export function chatHtml(text: string): string {
  return DOMPurify.sanitize(mdChat.render(text), { ALLOWED_URI_REGEXP: ERLAUBTE_ADRESSEN, ALLOWED_TAGS: ERLAUBTE_TAGS, ALLOWED_ATTR: ERLAUBTE_ATTRIBUTE })
}

// Obsidian-Schreibweisen vereinfachen, dann sicher in HTML umwandeln
export function alsHtml(text: string, ordner?: string): string {
  let h = text
  h = h.replace(/```laborbuch-[\w-]+[^\n]*\n[\s\S]*?```/g, '')
  // Bilder als Kasten in fester Höhe (Klick vergrößert); ![[foto.png|300]] gibt wie in Obsidian die Breite an
  h = h.replace(/!\[\[([^\]|]+)(\|[^\]]*)?\]\]/g, (_m, name: string, groesse?: string) => {
    const n = name.trim()
    if (!/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(n)) return `*${t('Datei: {name}', { name })}*`
    const breite = /^\|\s*(\d{2,4})/.exec(groesse ?? '')?.[1]
    const alt = n.replace(/[<>&"[\]\\]/g, '')
    return `![${alt}](<${dateiAdresse(n, ordner)}> "lb-foto${breite ? ':' + breite : ''}")`
  })
  h = h.replace(/\[\[([^\]|]*)\|([^\]]+)\]\]/g, (_m, _ziel: string, anzeige: string) => anzeige)
  h = h.replace(/\[\[([^\]]+)\]\]/g, (_m, ziel: string) => ziel.replace(/^#/, ''))
  h = h.replace(/^>\s*\[!(\w+)\][+-]?\s*(.*)$/gm, (_m, _art: string, titel: string) => `> **${titel || t('Hinweis')}**`)
  // "- + 1 mL TFA" heißt im Laborbuch "Zugabe von", nicht Unterpunkt: das Plus bleibt als Text stehen
  h = h.replace(/^(\s*[-*]\s+)\+(?=\s)/gm, '$1\\+')
  return eintragReiniger.sanitize(md.render(h), { ALLOWED_URI_REGEXP: ERLAUBTE_ADRESSEN, ALLOWED_TAGS: EINTRAG_TAGS, ALLOWED_ATTR: EINTRAG_ATTRIBUTE })
}

// Karten unter „## Claude“ (Unterabschnitte „### …“) für die einklappbare Ansicht (P7): Titel, Kopfzeile
// (*Art · Datum · Herkunft*), Kernaussage (das erste fett Gesetzte, sonst der erste Satz) und der ganze Rumpf
export function karten(inhalt: string): { vorspann: string; karten: { titel: string; meta: string; kern: string; fett: boolean; rumpf: string }[] } {
  const zeilen = inhalt.split(/\r?\n/)
  const vorspann: string[] = []
  const aus: { titel: string; zeilen: string[] }[] = []
  let imCode = false
  for (const z of zeilen) {
    if (/^```/.test(z)) imCode = !imCode
    const m = !imCode ? /^###\s+(.+?)\s*$/.exec(z) : null
    if (m) aus.push({ titel: m[1], zeilen: [] })
    else if (aus.length) aus[aus.length - 1].zeilen.push(z)
    else vorspann.push(z)
  }
  return {
    vorspann: vorspann.join('\n').trim(),
    karten: aus.map((k) => {
      const rumpf = k.zeilen.join('\n').trim()
      const erste = rumpf.split('\n')[0] ?? ''
      const meta = /^\*([^*\n][^\n]*?)\*\s*$/.exec(erste)?.[1] ?? ''
      const nachMeta = meta ? rumpf.slice(erste.length).trim() : rumpf
      const fettesTeil = /\*\*([^*][\s\S]*?)\*\*/.exec(nachMeta)?.[1]?.trim() ?? ''
      if (fettesTeil) return { titel: k.titel, meta, kern: fettesTeil, fett: true, rumpf }
      const zeile = nachMeta.split('\n').find((z) => z.trim() && !/^[|!#>]/.test(z.trim())) ?? ''
      const klar = zeile.replace(/^[-*]\s+/, '').replace(/[*_`]/g, '').trim()
      const satz = /^.*?[.!?](?=\s|$)/.exec(klar)?.[0] ?? klar
      return { titel: k.titel, meta, kern: satz.length > 160 ? satz.slice(0, 157) + ' …' : satz, fett: false, rumpf }
    })
  }
}
