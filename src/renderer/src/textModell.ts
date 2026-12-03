// Die Beschreibung als Dokument für den Editor (ProseMirror) und zurück als Markdown wie in Obsidian.
// Was beim Bearbeiten unverändert bleibt (Absatz, Liste, Tabelle …), wird Zeichen für Zeichen aus dem alten Text
// übernommen; nur geänderte Blöcke schreibt der Editor neu. Einen Block, den der Editor nicht ohne Verlust darstellen
// kann, zeigt er als Markdown-Text (Knoten "roh"), der sich weiter bearbeiten lässt und so gespeichert wird.
// Läuft ohne Fenster (für die Tests unter Node).
import MarkdownIt, { type Token } from 'markdown-it'
import { Schema, type Node as PMNode, type Mark } from 'prosemirror-model'
import { MarkdownParser, MarkdownSerializerState, type MarkdownSerializer } from 'prosemirror-markdown'
import { tableNodes } from 'prosemirror-tables'
import type { EditorState, Transaction } from 'prosemirror-state'
// mit Endung, weil die Tests diese Datei direkt in Node laden
import { t } from '../../shared/sprache.ts'
import { FARBE_AUF, FARBWERT, farbeAuf } from '../../shared/schriftfarbe.ts'

/* ---------- Schema ---------- */

const BILD_ENDUNG = /\.(png|jpe?g|gif|webp|bmp|svg)$/i

const tabelle = tableNodes({
  tableGroup: 'block',
  cellContent: 'inline*',
  cellAttributes: {
    ausrichtung: {
      default: null,
      getFromDOM: (d) => (d as HTMLElement).style.textAlign || null,
      setDOMAttr: (wert, attrs) => {
        if (wert) attrs.style = `text-align: ${wert}`
      }
    }
  }
})

export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { content: 'inline*', group: 'block', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
    heading: {
      attrs: { level: { default: 2 } },
      // eine Überschrift ist in Markdown eine Zeile: kein Umbruch darin
      content: '(text | bild | datei | verweis)*',
      group: 'block',
      defining: true,
      parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({ tag: 'h' + level, attrs: { level } })),
      toDOM: (n) => ['h' + n.attrs.level, 0]
    },
    blockquote: { content: 'block+', group: 'block', defining: true, parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0] },
    horizontal_rule: { group: 'block', parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr'] },
    code_block: {
      content: 'text*',
      marks: '',
      group: 'block',
      code: true,
      defining: true,
      attrs: { params: { default: '' } },
      parseDOM: [{ tag: 'pre', preserveWhitespace: 'full' }],
      toDOM: () => ['pre', ['code', 0]]
    },
    // Markdown, das der Editor nicht als Text darstellen kann: bleibt wörtlich und lässt sich als Text bearbeiten
    roh: {
      content: 'text*',
      marks: '',
      group: 'block',
      code: true,
      defining: true,
      toDOM: () => ['pre', { class: 'roh-block', title: t('Markdown, das der Editor nicht als Text zeigen kann; wird so gespeichert') }, 0]
    },
    bullet_list: {
      content: 'list_item+',
      group: 'block',
      attrs: { tight: { default: true }, zeichen: { default: '-' } },
      parseDOM: [{ tag: 'ul' }],
      toDOM: () => ['ul', 0]
    },
    ordered_list: {
      content: 'list_item+',
      group: 'block',
      attrs: { order: { default: 1 }, tight: { default: true } },
      parseDOM: [{ tag: 'ol', getAttrs: (d) => ({ order: (d as HTMLElement).hasAttribute('start') ? Number((d as HTMLElement).getAttribute('start')) : 1 }) }],
      toDOM: (n) => ['ol', n.attrs.order === 1 ? {} : { start: n.attrs.order }, 0]
    },
    // abstand: Leerzeile vor diesem Punkt (wie im Text, damit er beim Neuschreiben gleich bleibt)
    list_item: {
      content: 'paragraph block*',
      defining: true,
      attrs: { abstand: { default: false } },
      parseDOM: [{ tag: 'li' }],
      toDOM: () => ['li', 0]
    },
    ...tabelle,
    text: { group: 'inline' },
    // ![[foto.png|400]]: Foto mit Breite in Pixeln; rest hält eine andere Angabe hinter dem | unverändert fest
    bild: {
      inline: true,
      group: 'inline',
      atom: true,
      draggable: true,
      attrs: { name: {}, breite: { default: null }, rest: { default: '' } },
      parseDOM: [
        {
          tag: 'img[data-name]',
          getAttrs: (d) => ({ name: (d as HTMLElement).getAttribute('data-name'), breite: Number((d as HTMLElement).getAttribute('data-breite')) || null })
        }
      ],
      toDOM: (n) => ['img', { class: 'wort-foto', alt: n.attrs.name, 'data-name': n.attrs.name, 'data-breite': n.attrs.breite ?? '' }]
    },
    // ![[datei.cdx]]: eingebettete Datei, die kein Bild ist
    datei: {
      inline: true,
      group: 'inline',
      atom: true,
      attrs: { name: {}, rest: { default: '' } },
      parseDOM: [{ tag: 'span[data-datei]', getAttrs: (d) => ({ name: (d as HTMLElement).getAttribute('data-datei') }) }],
      toDOM: (n) => ['span', { class: 'wort-datei', 'data-datei': n.attrs.name, contenteditable: 'false' }, String(n.attrs.name)]
    },
    // [[Ziel|Anzeige]]: Verweis wie in Obsidian
    verweis: {
      inline: true,
      group: 'inline',
      atom: true,
      attrs: { ziel: {}, anzeige: { default: null } },
      parseDOM: [
        {
          tag: 'span[data-ziel]',
          getAttrs: (d) => ({ ziel: (d as HTMLElement).getAttribute('data-ziel'), anzeige: (d as HTMLElement).getAttribute('data-anzeige') || null })
        }
      ],
      toDOM: (n) => [
        'span',
        { class: 'wort-verweis', 'data-ziel': n.attrs.ziel, 'data-anzeige': n.attrs.anzeige ?? '', contenteditable: 'false', title: n.attrs.ziel },
        verweisText(n)
      ]
    },
    hard_break: { inline: true, group: 'inline', selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'] }
  },
  // Reihenfolge = Verschachtelung beim Schreiben (außen zuerst)
  marks: {
    link: {
      attrs: { href: {}, title: { default: null } },
      inclusive: false,
      parseDOM: [{ tag: 'a[href]', getAttrs: (d) => ({ href: (d as HTMLElement).getAttribute('href'), title: (d as HTMLElement).getAttribute('title') }) }],
      toDOM: (m) => ['a', { href: m.attrs.href, title: m.attrs.title }, 0]
    },
    // Schriftfarbe, außen um fett usw., damit ** neben dem <span> gültig bleibt. Beim Einfügen zählt nur Farbe aus
    // dem Editor selbst (data-farbe), nicht das Schwarz, das Word oder Webseiten an jeden Text hängen.
    farbe: {
      attrs: { farbe: {} },
      parseDOM: [
        {
          tag: 'span[data-farbe]',
          getAttrs: (d) => {
            const f = (d as HTMLElement).getAttribute('data-farbe') ?? ''
            return FARBWERT.test(f) ? { farbe: f } : false
          }
        }
      ],
      toDOM: (m) => ['span', { 'data-farbe': m.attrs.farbe, style: `color:${m.attrs.farbe}` }, 0]
    },
    strong: {
      parseDOM: [
        { tag: 'strong' },
        { tag: 'b', getAttrs: (d) => (d as HTMLElement).style.fontWeight !== 'normal' && null },
        { style: 'font-weight', getAttrs: (v) => /^(bold(er)?|[5-9]\d{2,})$/.test(v as string) && null }
      ],
      toDOM: () => ['strong', 0]
    },
    em: { parseDOM: [{ tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' }], toDOM: () => ['em', 0] },
    s: { parseDOM: [{ tag: 's' }, { tag: 'del' }, { tag: 'strike' }, { style: 'text-decoration=line-through' }], toDOM: () => ['s', 0] },
    u: { parseDOM: [{ tag: 'u' }, { style: 'text-decoration=underline' }], toDOM: () => ['u', 0] },
    sup: { excludes: 'sup sub', parseDOM: [{ tag: 'sup' }, { style: 'vertical-align=super' }], toDOM: () => ['sup', 0] },
    sub: { excludes: 'sup sub', parseDOM: [{ tag: 'sub' }, { style: 'vertical-align=sub' }], toDOM: () => ['sub', 0] },
    code: { parseDOM: [{ tag: 'code' }], toDOM: () => ['code', 0] }
  }
})

export function verweisText(n: PMNode): string {
  return String(n.attrs.anzeige ?? n.attrs.ziel).replace(/^#/, '')
}

/* ---------- Markdown lesen ---------- */

// Wie die Anzeige (markdown.ts): HTML erlaubt, ein Zeilenwechsel ist ein Umbruch wie in Obsidian
const md = new MarkdownIt({ html: true, linkify: true, breaks: true })

// ![[…]] und [[…]] als eigene Zeichen, nicht als Text
md.inline.ruler.before('link', 'wiki', (state, silent) => {
  const src = state.src
  let pos = state.pos
  const eingebettet = src.charCodeAt(pos) === 0x21
  if (eingebettet) pos++
  if (src.charCodeAt(pos) !== 0x5b || src.charCodeAt(pos + 1) !== 0x5b) return false
  const ende = src.indexOf(']]', pos + 2)
  if (ende < 0) return false
  const inhalt = src.slice(pos + 2, ende)
  if (!inhalt.trim() || /[\n[\]]/.test(inhalt)) return false
  if (!silent) {
    const strich = inhalt.indexOf('|')
    const name = strich < 0 ? inhalt : inhalt.slice(0, strich)
    const zusatz = strich < 0 ? null : inhalt.slice(strich + 1)
    let t: Token
    // meta trägt die Angaben für den Leser unten (wiki_bild, wiki_datei, wiki_verweis)
    if (eingebettet && BILD_ENDUNG.test(name.trim())) {
      const breite = zusatz !== null && /^\s*\d{2,4}\s*$/.test(zusatz) ? Number(zusatz) : null
      t = state.push('wiki_bild', '', 0)
      t.meta = { name, breite, rest: zusatz !== null && breite === null ? '|' + zusatz : '' }
    } else if (eingebettet) {
      t = state.push('wiki_datei', '', 0)
      t.meta = { name, rest: zusatz !== null ? '|' + zusatz : '' }
    } else {
      t = state.push('wiki_verweis', '', 0)
      t.meta = { ziel: name, anzeige: zusatz }
    }
  }
  state.pos = ende + 2
  return true
})

// Für den Vergleich beim Prüfen: dieselben Zeichen als HTML mit allen Angaben
const meta = (t: Token, k: string) => md.utils.escapeHtml(String(t.meta?.[k] ?? ''))
md.renderer.rules.wiki_bild = (t, i) => `<img data-name="${meta(t[i], 'name')}" data-b="${meta(t[i], 'breite')}" data-r="${meta(t[i], 'rest')}">`
md.renderer.rules.wiki_datei = (t, i) => `<span data-datei="${meta(t[i], 'name')}" data-r="${meta(t[i], 'rest')}"></span>`
md.renderer.rules.wiki_verweis = (t, i) => `<span data-ziel="${meta(t[i], 'ziel')}" data-a="${meta(t[i], 'anzeige')}"></span>`

const HTML_MARKEN: Record<string, string> = { u: 'u', sup: 'sup', sub: 'sub', b: 'strong', strong: 'strong', i: 'em', em: 'em', s: 's', del: 's' }

// <sub>, <sup>, <u> … im Text werden zu Auszeichnungen, <br> zum Umbruch, <span style="color:#…"> zur Schriftfarbe
// (ein </span> nur, wenn vorher eine Farbe aufging); anderes HTML bleibt Text (der Block fällt dann bei der Prüfung
// auf und wird als Markdown gezeigt)
function htmlZuMarken(tokens: Token[]): void {
  let farben = 0
  for (const t of tokens) {
    if (t.children) htmlZuMarken(t.children)
    if (t.type !== 'html_inline') continue
    const inhalt = t.content.trim()
    const f = FARBE_AUF.exec(inhalt)
    if (f && f[0].length === inhalt.length) {
      t.type = 'farbe_open'
      t.meta = { farbe: f[1] }
      farben++
      continue
    }
    if (/^<\/span>$/i.test(inhalt) && farben > 0) {
      t.type = 'farbe_close'
      farben--
      continue
    }
    const m = /^<(\/?)([a-z]+)\s*(\/?)>$/i.exec(inhalt)
    const tag = m?.[2].toLowerCase()
    if (m && tag === 'br') t.type = 'hardbreak'
    else if (m && tag && HTML_MARKEN[tag] && !m[3]) t.type = `${HTML_MARKEN[tag]}_${m[1] ? 'close' : 'open'}`
    else t.type = 'text'
  }
}

// "- + 1 mL TFA" heißt im Laborbuch "Zugabe von", nicht Unterpunkt (wie in markdown.ts)
function vorbereiten(text: string): string {
  return text.replace(/^(\s*[-*]\s+)\+(?=\s)/gm, '$1\\+')
}

function listeEng(tokens: Token[], i: number): boolean {
  while (++i < tokens.length) if (tokens[i].type !== 'list_item_open') return tokens[i].hidden
  return false
}

// Steht vor einem Listenpunkt (nicht dem ersten) eine Leerzeile?
function merkeAbstaende(tokens: Token[], text: string): void {
  const zeilen = text.split('\n')
  const erster: boolean[] = []
  for (const t of tokens) {
    if (t.type === 'bullet_list_open' || t.type === 'ordered_list_open') erster.push(true)
    else if (t.type === 'bullet_list_close' || t.type === 'ordered_list_close') erster.pop()
    else if (t.type === 'list_item_open') {
      const z = t.map?.[0] ?? 0
      t.meta = { abstand: !erster[erster.length - 1] && z > 0 && !zeilen[z - 1].trim() }
      erster[erster.length - 1] = false
    }
  }
}

const zerleger = {
  parse(text: string, env: Record<string, unknown>): Token[] {
    const t = md.parse(vorbereiten(text), env)
    htmlZuMarken(t)
    merkeAbstaende(t, text)
    return t
  }
}

const zelle = (tok: { attrGet: (n: string) => string | null }) => ({ ausrichtung: /text-align:\s*(\w+)/.exec(tok.attrGet('style') ?? '')?.[1] ?? null })

// prosemirror-markdown erwartet den Typ von markdown-it 14; zerleger liefert dieselben Tokens
const leser = new MarkdownParser(schema, zerleger as unknown as ConstructorParameters<typeof MarkdownParser>[1], {
  blockquote: { block: 'blockquote' },
  paragraph: { block: 'paragraph' },
  list_item: { block: 'list_item', getAttrs: (tok) => ({ abstand: Boolean(tok.meta?.abstand) }) },
  bullet_list: { block: 'bullet_list', getAttrs: (tok, tokens, i) => ({ tight: listeEng(tokens, i), zeichen: tok.markup || '-' }) },
  ordered_list: { block: 'ordered_list', getAttrs: (tok, tokens, i) => ({ order: Number(tok.attrGet('start')) || 1, tight: listeEng(tokens, i) }) },
  heading: { block: 'heading', getAttrs: (tok) => ({ level: Number(tok.tag.slice(1)) }) },
  code_block: { block: 'code_block', noCloseToken: true },
  fence: { block: 'code_block', getAttrs: (tok) => ({ params: tok.info || '' }), noCloseToken: true },
  hr: { node: 'horizontal_rule' },
  hardbreak: { node: 'hard_break' },
  softbreak: { node: 'hard_break' },
  table: { block: 'table' },
  thead: { ignore: true },
  tbody: { ignore: true },
  tr: { block: 'table_row' },
  th: { block: 'table_header', getAttrs: zelle },
  td: { block: 'table_cell', getAttrs: zelle },
  em: { mark: 'em' },
  strong: { mark: 'strong' },
  s: { mark: 's' },
  u: { mark: 'u' },
  sup: { mark: 'sup' },
  sub: { mark: 'sub' },
  farbe: { mark: 'farbe', getAttrs: (tok) => ({ farbe: tok.meta.farbe }) },
  link: { mark: 'link', getAttrs: (tok) => ({ href: tok.attrGet('href'), title: tok.attrGet('title') || null }) },
  code_inline: { mark: 'code', noCloseToken: true },
  wiki_bild: { node: 'bild', getAttrs: (tok) => ({ ...tok.meta }) },
  wiki_datei: { node: 'datei', getAttrs: (tok) => ({ ...tok.meta }) },
  wiki_verweis: { node: 'verweis', getAttrs: (tok) => ({ ...tok.meta }) }
})

/* ---------- Markdown schreiben ---------- */

// Nur so viel maskieren, wie nötig ist, damit der Text beim Lesen wieder genau so herauskommt. Eckige Klammern wie
// in "[102.09; 1.08]" bleiben so, wie sie sind.
function maskiere(str: string, zeilenAnfang: boolean): string {
  let aus = ''
  const leer = (c: string | undefined) => c === undefined || /\s/.test(c)
  for (let i = 0; i < str.length; i++) {
    const c = str[i]
    const vor = str[i - 1]
    const nach = str[i + 1]
    if (c === '\\' && nach !== undefined && /[!-/:-@[-`{-~]/.test(nach)) aus += '\\\\'
    else if (c === '*' && !(leer(vor) && leer(nach))) aus += '\\*'
    else if (c === '_' && !(vor && nach && /[\p{L}\p{N}]/u.test(vor) && /[\p{L}\p{N}]/u.test(nach))) aus += '\\_'
    else if (c === '`') aus += '\\`'
    else if (c === '~' && (nach === '~' || vor === '~')) aus += '\\~'
    else if (c === '[' && nach === '[') aus += '\\['
    else if (c === ']' && (nach === '(' || nach === '[')) aus += '\\]'
    else if (c === '!' && nach === '[') aus += '\\!'
    else if (c === '<' && nach !== undefined && /[A-Za-z/!?]/.test(nach)) aus += '\\<'
    else if (c === '&' && /^&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/i.test(str.slice(i))) aus += '\\&'
    else if (c === '\u2003') aus += '&emsp;'
    else if (c === '\u2002') aus += '&ensp;'
    else if (c === '\u00a0') aus += '&nbsp;'
    else aus += c
  }
  if (zeilenAnfang) {
    aus = aus
      .replace(/^([-+*])(?=\s|$)/, '\\$1')
      .replace(/^>/, '\\>')
      .replace(/^(-{3,}|_{3,}|={2,})\s*$/, (m) => '\\' + m)
      .replace(/^(\s*)(#{1,6})(\s|$)/, '$1\\$2$3')
      .replace(/^(\s*\d+)([.)])(\s|$)/, '$1\\$2$3')
      .replace(/^\[(?=[^\]]*\]:)/, '\\[')
  }
  return aus
}

// Zustand beim Schreiben mit den Teilen, die prosemirror-markdown nicht nach außen beschreibt
type ZustandIntern = MarkdownSerializerState & {
  out: string
  delim: string
  closed: PMNode | null
  inTightList: boolean
  flushClose: (n?: number) => void
}
const Zustandsklasse = MarkdownSerializerState as unknown as new (
  nodes: MarkdownSerializer['nodes'],
  marks: MarkdownSerializer['marks'],
  options: { tightLists?: boolean; strict?: boolean }
) => ZustandIntern

class Schreiber extends Zustandsklasse {
  // nach einem Umbruch geht es in der nächsten Zeile ohne Einrückung weiter (so steht es im Laborbuch; Markdown
  // liest die Zeile trotzdem als Fortsetzung desselben Absatzes)
  ohneEinzug = false
  nackteAdresse = false

  write(content?: string): void {
    // nur Einrückung von Listen fällt weg; in Zitaten bleibt das ">" vorn
    if (!this.ohneEinzug || /[^ ]/.test(this.delim)) {
      this.ohneEinzug = false
      return super.write(content)
    }
    this.ohneEinzug = false
    const d = this.delim
    this.delim = ''
    super.write(content)
    this.delim = d
  }

  esc(str: string, startOfLine = false): string {
    // nach einem Umbruch (neue Zeile im selben Absatz) gilt die Zeile auch als Anfang
    return maskiere(str, startOfLine || this.out === this.delim || this.out.endsWith('\n' + this.delim) || this.out.endsWith('\n'))
  }
}

type Zustand = Schreiber

// Link, dessen Text die Adresse selbst ist (wie aus linkify): als nackte Adresse schreiben
function nackterLink(mark: Mark, eltern: PMNode, index: number, vorwaerts: boolean): boolean {
  let text = ''
  let i = index
  if (!vorwaerts) {
    // Anfang des Links suchen
    while (i > 0 && mark.isInSet(eltern.child(i - 1).marks)) i--
  }
  for (; i < eltern.childCount && mark.isInSet(eltern.child(i).marks); i++) {
    const k = eltern.child(i)
    if (!k.isText) return false
    text += k.text
  }
  const href = String(mark.attrs.href)
  const passt = (u: string) => md.normalizeLink(u) === href || u === href
  return !mark.attrs.title && (passt(text) || passt('http://' + text) || passt('mailto:' + text) || md.normalizeLinkText(href) === text)
}

// Liste wie MarkdownSerializerState.renderList, aber mit Leerzeilen nur dort, wo sie im Text standen
function schreibeListe(state: Zustand, node: PMNode, einzug: string, erste: (i: number) => string): void {
  if (state.closed && state.closed.type === node.type) state.flushClose(3)
  else if (state.inTightList) state.flushClose(1)
  const vorher = state.inTightList
  state.inTightList = node.attrs.tight
  node.forEach((punkt, _o, i) => {
    if (i) state.flushClose(punkt.attrs.abstand ? 2 : 1)
    state.wrapBlock(einzug, erste(i), node, () => state.render(punkt, node, i))
  })
  state.inTightList = vorher
}

const knotenSchreiber: MarkdownSerializer['nodes'] = {
  paragraph(state, node) {
    state.renderInline(node)
    state.closeBlock(node)
  },
  heading(state, node) {
    state.write(state.repeat('#', node.attrs.level) + ' ')
    state.renderInline(node, false)
    state.closeBlock(node)
  },
  blockquote(state, node) {
    state.wrapBlock('> ', null, node, () => state.renderContent(node))
  },
  horizontal_rule(state, node) {
    state.write('---')
    state.closeBlock(node)
  },
  code_block(state, node) {
    const zaun = /`{3,}/gm.test(node.textContent) ? '~~~' : '```'
    state.write(zaun + (node.attrs.params || '') + '\n')
    state.text(node.textContent, false)
    state.write('\n')
    state.write(zaun)
    state.closeBlock(node)
  },
  roh(state, node) {
    state.text(node.textContent, false)
    state.closeBlock(node)
  },
  bullet_list(state, node) {
    schreibeListe(state as Zustand, node, '  ', () => (node.attrs.zeichen || '-') + ' ')
  },
  ordered_list(state, node) {
    const start = node.attrs.order || 1
    const breite = String(start + node.childCount - 1).length
    schreibeListe(state as Zustand, node, state.repeat(' ', breite + 2), (i) => {
      const n = String(start + i)
      return state.repeat(' ', breite - n.length) + n + '. '
    })
  },
  list_item(state, node) {
    state.renderContent(node)
  },
  table(state, node) {
    const zeilen: string[][] = []
    const ausrichtung: (string | null)[] = []
    node.forEach((reihe, _o, r) => {
      const z: string[] = []
      reihe.forEach((zelle) => {
        if (r === 0) ausrichtung.push(zelle.attrs.ausrichtung)
        z.push(inlineAlsMarkdown(zelle).replace(/\|/g, '\\|').replace(/\n/g, '<br>'))
      })
      zeilen.push(z)
    })
    const spalten = Math.max(...zeilen.map((z) => z.length))
    const reihe = (z: string[]) => '| ' + Array.from({ length: spalten }, (_x, i) => z[i] ?? '').join(' | ') + ' |'
    const trenner = Array.from({ length: spalten }, (_x, i) => {
      const a = ausrichtung[i]
      return a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---'
    })
    const text = [reihe(zeilen[0] ?? []), '|' + trenner.join('|') + '|', ...zeilen.slice(1).map(reihe)].join('\n')
    state.text(text, false)
    state.closeBlock(node)
  },
  table_row() {},
  table_cell() {},
  table_header() {},
  bild(state, node) {
    state.write(`![[${node.attrs.name}${node.attrs.breite ? '|' + node.attrs.breite : node.attrs.rest}]]`)
  },
  datei(state, node) {
    state.write(`![[${node.attrs.name}${node.attrs.rest}]]`)
  },
  verweis(state, node) {
    state.write(`[[${node.attrs.ziel}${node.attrs.anzeige !== null ? '|' + node.attrs.anzeige : ''}]]`)
  },
  hard_break(state) {
    state.write('\n')
    ;(state as Zustand).ohneEinzug = true
  },
  text(state, node) {
    // im nackten Link steht statt des Texts die Adresse (siehe link)
    if ((state as Zustand).nackteAdresse) return
    state.text(node.text ?? '', true)
  }
}

const html = (tag: string) => ({ open: `<${tag}>`, close: `</${tag}>` })

const markenSchreiber: MarkdownSerializer['marks'] = {
  link: {
    open: (state, mark, eltern, index) => {
      const z = state as Zustand
      z.nackteAdresse = nackterLink(mark, eltern, index, true)
      if (!z.nackteAdresse) return '['
      // die Adresse so, wie linkify sie wieder findet (ohne http://, wenn der Text es nicht hatte)
      const href = String(mark.attrs.href)
      const text = eltern.child(index).text ?? ''
      return /^[a-z][a-z0-9+.-]*:/i.test(text) ? href : href.replace(/^(http:\/\/|mailto:)/, '')
    },
    close: (state, mark) => {
      const z = state as Zustand
      if (z.nackteAdresse) {
        z.nackteAdresse = false
        return ''
      }
      const titel = mark.attrs.title ? ` "${String(mark.attrs.title).replace(/"/g, '\\"')}"` : ''
      return `](${String(mark.attrs.href).replace(/[()]/g, '\\$&')}${titel})`
    }
  },
  farbe: { open: (_s, mark) => farbeAuf(String(mark.attrs.farbe)), close: '</span>' },
  strong: { open: '**', close: '**', mixable: true, expelEnclosingWhitespace: true },
  em: { open: '*', close: '*', mixable: true, expelEnclosingWhitespace: true },
  s: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
  u: html('u'),
  sup: html('sup'),
  sub: html('sub'),
  code: {
    open: (_s, _m, eltern, index) => '`'.repeat(laengsteBacktickFolge(eltern.child(index).text ?? '') + 1),
    close: (_s, _m, eltern, index) => '`'.repeat(laengsteBacktickFolge(eltern.child(index - 1).text ?? '') + 1),
    escape: false
  }
}

function laengsteBacktickFolge(t: string): number {
  return Math.max(0, ...(t.match(/`+/g) ?? []).map((x) => x.length))
}

function neuerSchreiber(): Schreiber {
  return new Schreiber(knotenSchreiber, markenSchreiber, { tightLists: true, strict: true })
}

function inlineAlsMarkdown(knoten: PMNode): string {
  const s = neuerSchreiber()
  s.renderInline(knoten)
  return s.out
}

// Ein Block als Markdown, ohne Leerzeile am Ende
export function blockAlsMarkdown(knoten: PMNode): string {
  const s = neuerSchreiber()
  s.render(knoten, schema.topNodeType.create(null, [knoten]), 0)
  // "- + 1 mL" wie im übrigen Laborbuch (die App liest das Plus als Text, siehe vorbereiten)
  return s.out.replace(/\n+$/, '').replace(/^(\s*[-*] )\\\+ /gm, '$1+ ')
}

/* ---------- Text in Blöcke teilen und prüfen ---------- */

export type QuellBlock = { knoten: PMNode; quelle: string; luecke: string } // luecke: Text vor dem Block

export type Geladen = { doc: PMNode; bloecke: QuellBlock[]; ende: string }

function htmlVon(text: string): string {
  return md.render(vorbereiten(text))
}

// Liest einen Block; null, wenn der Editor ihn nicht genau so wieder schreiben würde
function liesBlock(quelle: string): PMNode | null {
  let doc: PMNode
  try {
    doc = leser.parse(quelle)
  } catch {
    return null
  }
  if (doc.childCount !== 1) return null
  const k = doc.firstChild!
  let neu: string
  try {
    neu = blockAlsMarkdown(k)
  } catch {
    return null
  }
  if (neu === quelle) return k
  let wieder: PMNode
  try {
    wieder = leser.parse(neu)
  } catch {
    return null
  }
  if (wieder.childCount !== 1 || !wieder.firstChild!.eq(k)) return null
  return htmlVon(neu) === htmlVon(quelle) ? k : null
}

export function rohBlock(text: string): PMNode {
  return schema.nodes.roh.create(null, text ? schema.text(text) : null)
}

// Text der Beschreibung → Dokument mit der Herkunft jedes Blocks
export function ladeText(text: string): Geladen {
  const t = text.replace(/\r\n/g, '\n')
  const tokens = md.parse(vorbereiten(t), {})
  // Anfang jeder Zeile im Text
  const anfang = [0]
  for (let i = 0; i < t.length; i++) if (t[i] === '\n') anfang.push(i + 1)
  const zeilenEnde = (z: number) => (z + 1 < anfang.length ? anfang[z + 1] - 1 : t.length)
  const bloecke: QuellBlock[] = []
  let pos = 0
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    if (tok.level !== 0 || tok.nesting === -1 || !tok.map) continue
    let [von, bis] = tok.map
    // Leerzeilen am Ende gehören zur Lücke
    while (bis - 1 > von && !t.slice(anfang[bis - 1], zeilenEnde(bis - 1)).trim()) bis--
    const a = anfang[von]
    const e = zeilenEnde(bis - 1)
    if (a < pos) continue
    const quelle = t.slice(a, e)
    bloecke.push({ knoten: liesBlock(quelle) ?? rohBlock(quelle), quelle, luecke: t.slice(pos, a) })
    pos = e
  }
  const ende = t.slice(pos)
  const knoten = bloecke.map((b) => b.knoten)
  const doc = schema.topNodeType.create(null, knoten.length ? knoten : [schema.nodes.paragraph.create()])
  return { doc, bloecke, ende }
}

// Dokument → Text. Blöcke, die es im geladenen Text genau so gab, kommen wörtlich von dort (mit ihrem Abstand),
// neue und geänderte schreibt der Editor.
export function schreibeText(doc: PMNode, geladen: Geladen | null): string {
  const alt = geladen?.bloecke ?? []
  const neu: PMNode[] = []
  doc.forEach((k) => neu.push(k))
  // Längste gemeinsame Folge gleicher Blöcke (alt und neu in derselben Reihenfolge)
  const n = neu.length
  const m = alt.length
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) lcs[i][j] = neu[i].eq(alt[j].knoten) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
  const zuordnung: (number | null)[] = new Array(n).fill(null)
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (neu[i].eq(alt[j].knoten)) {
      zuordnung[i] = j
      i++
      j++
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++
    else j++
  }
  // ein leerer letzter Absatz (Platz zum Weiterschreiben) zählt nicht
  const leer = (k: PMNode) => k.type === schema.nodes.paragraph && k.childCount === 0
  let aus = ''
  let vorher: { k: PMNode; j: number | null } | null = null
  neu.forEach((k, i) => {
    const j = zuordnung[i]
    if (j === null && leer(k)) return
    const text = j !== null ? alt[j].quelle : blockAlsMarkdown(k)
    if (!vorher) aus += j === 0 ? alt[0].luecke : ''
    else if (j !== null && vorher.j === j - 1) aus += alt[j].luecke
    else aus += vorher.k.type === schema.nodes.heading ? '\n' : '\n\n'
    aus += text
    vorher = { k, j }
  })
  const letzter = vorher as { k: PMNode; j: number | null } | null
  if (letzter && letzter.j !== null && letzter.j === m - 1 && geladen) aus += geladen.ende
  return aus
}

/* ---------- Notiz vom Handy ---------- */

// Text als eigenen Absatz hinter dem Absatz mit dem Cursor; Zeilenwechsel bleiben Zeilenwechsel wie mit
// Umschalt+Enter. Steht der Cursor in einem leeren Absatz, kommt der Text dorthin. null bei leerem Text.
export function textAlsAbsatz(state: EditorState, text: string): Transaction | null {
  const N = schema.nodes
  const inhalt: PMNode[] = []
  text
    .replace(/\r\n?/g, '\n')
    .trim()
    .split('\n')
    .forEach((z, i) => {
      if (i) inhalt.push(N.hard_break.create())
      if (z) inhalt.push(schema.text(z))
    })
  if (!inhalt.length) return null
  const absatz = N.paragraph.create(null, inhalt)
  const { $from } = state.selection
  let tr = state.tr
  if ($from.depth >= 1) {
    const block = $from.node(1)
    const start = $from.before(1)
    tr = block.type === N.paragraph && block.content.size === 0 ? tr.replaceWith(start, start + block.nodeSize, absatz) : tr.insert($from.after(1), absatz)
  } else tr = tr.insert(state.doc.content.size, absatz)
  return tr
}
