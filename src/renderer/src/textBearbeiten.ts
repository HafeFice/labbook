// Bausteine für den Editor der Beschreibung (ProseMirror): Tastenkürzel wie in Word, Listen, Überschriften,
// Tabellen, Fotos mit Griff zum Vergrößern und Knopf zum Zuschneiden. Man sieht nur den formatierten Text, nie
// Markdown-Zeichen; gespeichert wird über textModell.ts weiter Markdown.
import { EditorState, Plugin, TextSelection, type Command, type Transaction } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView, type NodeView } from 'prosemirror-view'
import { keymap } from 'prosemirror-keymap'
import { history, redo, undo } from 'prosemirror-history'
import { baseKeymap, chainCommands, exitCode, setBlockType, toggleMark } from 'prosemirror-commands'
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list'
import { InputRule, inputRules, textblockTypeInputRule, undoInputRule, wrappingInputRule } from 'prosemirror-inputrules'
import { dropCursor } from 'prosemirror-dropcursor'
import { gapCursor } from 'prosemirror-gapcursor'
import { addColumnAfter, addRowAfter, deleteColumn, deleteRow, deleteTable, goToNextCell, isInTable, tableEditing } from 'prosemirror-tables'
import { Fragment, Slice, type MarkType, type Node as PMNode, type NodeType } from 'prosemirror-model'
import { schema, textAlsAbsatz } from './textModell'
import { STRUKTUR_BILD } from './strukturKopie'
import { dateiAdresse } from './markdown'
import { umgebendeListe, zurueckInListe } from './listenTasten'
import { formatKuerzel } from './kuerzel'
import { t } from '../../shared/sprache'

const N = schema.nodes
const M = schema.marks

/* ---------- Befehle für Leiste und Tastatur ---------- */

export function markeAn(state: EditorState, art: MarkType): boolean {
  const { from, $from, to, empty } = state.selection
  if (empty) return Boolean(art.isInSet(state.storedMarks || $from.marks()))
  return state.doc.rangeHasMark(from, to, art)
}

export const marke = (art: MarkType): Command => toggleMark(art)

// Schriftfarbe am Cursor bzw. am Anfang der Markierung (null: keine)
export function farbeAn(state: EditorState): string | null {
  const { $from, empty } = state.selection
  const marken = empty ? state.storedMarks || $from.marks() : (($from.nodeAfter ?? $from.nodeBefore)?.marks ?? [])
  return (marken.find((m) => m.type === M.farbe)?.attrs.farbe as string | undefined) ?? null
}

// Markiertes in dieser Farbe; null nimmt die Farbe weg. Ohne Markierung gilt sie für das, was als Nächstes getippt wird.
export function setzeFarbe(farbe: string | null): Command {
  return (state, dispatch) => {
    if (!dispatch) return true
    const tr = state.tr
    if (state.selection.empty) {
      if (farbe) tr.addStoredMark(M.farbe.create({ farbe }))
      else tr.removeStoredMark(M.farbe)
    } else {
      for (const { $from, $to } of state.selection.ranges) {
        tr.removeMark($from.pos, $to.pos, M.farbe)
        if (farbe) tr.addMark($from.pos, $to.pos, M.farbe.create({ farbe }))
      }
    }
    dispatch(tr.scrollIntoView())
    return true
  }
}

export function listeArt(state: EditorState): 'punkte' | 'nummern' | null {
  const l = umgebendeListe(state)
  return !l ? null : l.node.type === N.bullet_list ? 'punkte' : 'nummern'
}

// Stichpunkte bzw. Nummern an oder aus; in der jeweils anderen Liste wird die Liste umgestellt
export function listeUmschalten(art: NodeType): Command {
  return (state, dispatch) => {
    const l = umgebendeListe(state)
    if (l && l.node.type === art) return liftListItem(N.list_item)(state, dispatch)
    if (l) {
      const attrs = art === N.ordered_list ? { order: 1, tight: l.node.attrs.tight } : { tight: l.node.attrs.tight, zeichen: '-' }
      dispatch?.(state.tr.setNodeMarkup(l.pos, art, attrs))
      return true
    }
    return wrapInList(art)(state, dispatch)
  }
}

export type Absatzart = 'text' | 'ueberschrift' | 'unterueberschrift'

export function absatzArt(state: EditorState): Absatzart {
  const p = state.selection.$from.parent
  if (p.type !== N.heading) return 'text'
  return p.attrs.level <= 2 ? 'ueberschrift' : 'unterueberschrift'
}

export function setzeAbsatzArt(art: Absatzart): Command {
  if (art === 'text') return setBlockType(N.paragraph)
  const ueberschrift = setBlockType(N.heading, { level: art === 'ueberschrift' ? 2 : 3 })
  return (state, dispatch) => {
    if (ueberschrift(state, dispatch)) return true
    // Ein Stichpunkt beginnt immer mit einem Absatz, dort ist keine Überschrift erlaubt (vorher passierte still
    // nichts). Wie in Word: die Zeile erst aus der Liste holen, dann zur Überschrift machen, in einem Schritt.
    if (!umgebendeListe(state)) return false
    const tr = state.tr
    let s = state
    const nimm = (befehl: Command): boolean => {
      let neu: Transaction | null = null
      if (!befehl(s, (t) => (neu = t)) || !neu) return false
      const t: Transaction = neu
      for (const schritt of t.steps) tr.step(schritt)
      tr.setSelection(TextSelection.create(tr.doc, t.selection.from, t.selection.to))
      s = s.apply(t)
      return true
    }
    for (let i = 0; i < 8 && umgebendeListe(s); i++) if (!nimm(liftListItem(N.list_item))) return false
    if (!nimm(ueberschrift)) return false
    dispatch?.(tr.scrollIntoView())
    return true
  }
}

export function inTabelle(state: EditorState): boolean {
  return isInTable(state)
}

// Neue Tabelle hinter dem Absatz (bzw. der ganzen Liste), in dem der Cursor steht; ersetzt nichts. In Listen und
// Tabellen gibt es keine Tabelle (Markdown kann das nicht sauber).
export function tabelleEinfuegen(zeilen = 3, spalten = 3): Command {
  return (state, dispatch) => {
    const { $to } = state.selection
    if (isInTable(state) || $to.depth < 1) return false
    if (dispatch) {
      const kopf = N.table_row.create(null, Array.from({ length: spalten }, () => N.table_header.createAndFill()!))
      const reihen = Array.from({ length: zeilen - 1 }, () => N.table_row.create(null, Array.from({ length: spalten }, () => N.table_cell.createAndFill()!)))
      const stelle = $to.after(1)
      const tr = state.tr.insert(stelle, N.table.create(null, [kopf, ...reihen]))
      dispatch(tr.setSelection(TextSelection.create(tr.doc, stelle + 3)).scrollIntoView())
    }
    return true
  }
}

export const tabellenBefehle = { addRowAfter, addColumnAfter, deleteRow, deleteColumn, deleteTable }

export const rueckgaengig = undo
export const wiederholen = redo

/* ---------- Fotos ---------- */

// Foto an der Cursorstelle einsetzen, in einer eigenen Zeile
export function setzeFotoEin(view: EditorView, pfad: string, breite: number | null = 400): void {
  const { state } = view
  const bild = N.bild.create({ name: pfad, breite })
  const { $from } = state.selection
  const teile: PMNode[] = [bild]
  // in Überschriften gibt es keinen Umbruch
  if ($from.parent.type.contentMatch.matchType(N.hard_break)) {
    const umbruch = N.hard_break.create()
    if ($from.parentOffset > 0 && $from.nodeBefore?.type !== N.hard_break) teile.unshift(umbruch)
    if ($from.parentOffset < $from.parent.content.size && $from.nodeAfter?.type !== N.hard_break) teile.push(umbruch)
  }
  view.dispatch(state.tr.replaceSelection(new Slice(Fragment.from(teile), 0, 0)).scrollIntoView())
  view.focus()
}

// Text (Notiz vom Handy) als eigenen Absatz hinter dem Absatz mit dem Cursor einsetzen; Zeilenwechsel bleiben
// Zeilenwechsel wie mit Umschalt+Enter. Steht der Cursor in einem leeren Absatz, kommt der Text dorthin.
export function setzeTextEin(view: EditorView, text: string): void {
  const tr = textAlsAbsatz(view.state, text)
  if (!tr) return
  view.dispatch(tr.scrollIntoView())
  view.focus()
}

export type FotoAktionen = {
  ordner: string // Eintragsordner ab dem Vault, z. B. Laborbuch/ST201
  zuschneiden: (name: string, ersetzen: (neu: string) => void) => void
  vergroessern: (src: string, name: string) => void
  struktur: (name: string) => void // ChemDraw-Datei zum Bild in ChemDraw öffnen
}

// Bild einer Struktur aus ChemDraw (eingefügt oder aus der Übertragung): daneben liegt die .cdx gleichen Namens
export { STRUKTUR_BILD }

// neu gezeichnete Bilder: Zähler je Name, damit das Bild nicht aus dem Zwischenspeicher kommt
const bildStand = new Map<string, number>()
export function bildNeu(name: string): void {
  bildStand.set(name, (bildStand.get(name) ?? 0) + 1)
}
export function bildAdresse(name: string, ordner: string): string {
  const stand = bildStand.get(name)
  return dateiAdresse(name, ordner) + (stand ? `?v=${stand}` : '')
}

// Foto als Kasten mit Griff unten rechts (Größe) und Knöpfen beim Darüberfahren
class FotoAnsicht implements NodeView {
  dom: HTMLElement
  private img: HTMLImageElement
  private leiste: HTMLElement
  private beobachter: ResizeObserver

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
    private aktionen: FotoAktionen
  ) {
    this.dom = document.createElement('span')
    this.dom.className = 'wort-foto'
    this.img = document.createElement('img')
    this.img.draggable = false
    this.dom.append(this.img)
    this.leiste = document.createElement('span')
    this.leiste.className = 'wort-foto-leiste'
    this.dom.append(this.leiste)
    const griff = document.createElement('span')
    griff.className = 'wort-foto-griff'
    griff.title = t('Ziehen ändert die Größe')
    griff.addEventListener('pointerdown', (e) => this.ziehen(e, griff))
    this.dom.append(griff)
    // kleine Struktur (z. B. Ethanol): die Knöpfe würden sie ganz verdecken, dann nur Doppelklick
    this.beobachter = new ResizeObserver(() => this.groesse())
    this.beobachter.observe(this.img)
    this.zeichne()
  }

  private groesse(): void {
    const klein = STRUKTUR_BILD.test(this.node.attrs.name) && (this.img.clientWidth < 180 || this.img.clientHeight < 40)
    this.dom.classList.toggle('klein', klein)
  }

  private setze(attrs: Record<string, unknown>): void {
    const pos = this.getPos()
    if (pos === undefined) return
    this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, ...attrs }))
  }

  private zeichne(): void {
    const { name, breite } = this.node.attrs
    this.img.src = bildAdresse(name, this.aktionen.ordner)
    this.img.alt = name
    const struktur = STRUKTUR_BILD.test(name)
    this.img.title = struktur ? `${name}\n${t('Doppelklick öffnet ChemDraw')}` : name
    this.dom.classList.toggle('struktur', struktur)
    this.groesse()
    if (breite) {
      this.img.style.width = `${breite}px`
      this.img.classList.remove('ohne-breite')
    } else {
      this.img.style.width = ''
      this.img.classList.add('ohne-breite')
    }
    this.leiste.replaceChildren()
    const knopf = (text: string, titel: string, tun: () => void) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = text
      b.title = titel
      b.addEventListener('mousedown', (e) => e.preventDefault())
      b.addEventListener('click', (e) => {
        e.preventDefault()
        tun()
      })
      this.leiste.append(b)
    }
    if (STRUKTUR_BILD.test(name)) {
      knopf('In ChemDraw', t('Struktur in ChemDraw öffnen (auch Doppelklick); nach dem Speichern dort zeichnet sich das Bild neu'), () => this.aktionen.struktur(name))
      knopf(t('Vergrößern'), t('Bild groß ansehen'), () => this.aktionen.vergroessern(this.img.src, name))
    } else knopf(t('Vergrößern'), t('Foto groß ansehen (auch Doppelklick)'), () => this.aktionen.vergroessern(this.img.src, name))
    if (this.view.editable) {
      // eine Struktur ändert man in ChemDraw, nicht mit der Schere
      if (!STRUKTUR_BILD.test(name)) knopf(t('Zuschneiden'), t('Ausschnitt wählen; das Original bleibt erhalten'), () =>
        this.aktionen.zuschneiden(name, (neu) => this.setze({ name: neu }))
      )
      if (breite) knopf(t('Automatisch'), t('Größe wieder automatisch'), () => this.setze({ breite: null, rest: '' }))
    }
  }

  // Griff: ziehen ändert die Breite, beim Loslassen wird sie übernommen
  private ziehen(e: PointerEvent, griff: HTMLElement): void {
    if (!this.view.editable) return
    e.preventDefault()
    e.stopPropagation()
    griff.setPointerCapture(e.pointerId)
    const start = e.clientX
    const breite0 = this.img.getBoundingClientRect().width
    const max = Math.max(120, (this.view.dom.getBoundingClientRect().width ?? 800) - 24)
    let neu = breite0
    const bewege = (ev: PointerEvent) => {
      neu = Math.round(Math.min(max, Math.max(80, breite0 + ev.clientX - start)))
      this.img.classList.remove('ohne-breite')
      this.img.style.width = `${neu}px`
    }
    const los = () => {
      griff.removeEventListener('pointermove', bewege)
      griff.removeEventListener('pointerup', los)
      if (Math.abs(neu - breite0) >= 4) this.setze({ breite: neu, rest: '' })
      else this.zeichne()
    }
    griff.addEventListener('pointermove', bewege)
    griff.addEventListener('pointerup', los)
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false
    this.node = node
    this.zeichne()
    return true
  }

  selectNode(): void {
    this.dom.classList.add('gewaehlt')
  }

  deselectNode(): void {
    this.dom.classList.remove('gewaehlt')
  }

  // Klicks auf Knöpfe und Griff gehören dem Foto, nicht dem Editor
  stopEvent(e: Event): boolean {
    const ziel = e.target as HTMLElement | null
    return Boolean(ziel?.closest?.('.wort-foto-leiste, .wort-foto-griff'))
  }

  ignoreMutation(): boolean {
    return true
  }

  destroy(): void {
    this.beobachter.disconnect()
  }
}

export function fotoAnsicht(aktionen: FotoAktionen) {
  return (node: PMNode, view: EditorView, getPos: () => number | undefined) => new FotoAnsicht(node, view, getPos, aktionen)
}

/* ---------- Tastatur und Eingaberegeln ---------- */

const tab: Command = (state, dispatch) => {
  if (goToNextCell(1)(state, dispatch)) return true
  if (umgebendeListe(state)) {
    sinkListItem(N.list_item)(state, dispatch)
    return true // auch beim ersten Punkt: kein Tabulator im Text
  }
  dispatch?.(state.tr.insertText(' ').scrollIntoView())
  return true
}

const tabZurueck: Command = (state, dispatch) => {
  if (goToNextCell(-1)(state, dispatch)) return true
  if (umgebendeListe(state)) {
    liftListItem(N.list_item)(state, dispatch)
    return true
  }
  return true
}

const umbruch: Command = (state, dispatch) => {
  if (!state.selection.$from.parent.type.contentMatch.matchType(N.hard_break)) return false
  dispatch?.(state.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView())
  return true
}

function regeln(): Plugin {
  return inputRules({
    rules: [
      // "- " oder "* " am Zeilenanfang macht Stichpunkte, "1. " eine nummerierte Liste (wie die Autokorrektur in Word)
      wrappingInputRule(/^\s*([-*])\s$/, N.bullet_list),
      wrappingInputRule(
        /^(\d+)\.\s$/,
        N.ordered_list,
        (m) => ({ order: Number(m[1]) }),
        (m, node) => node.childCount + node.attrs.order === Number(m[1])
      ),
      textblockTypeInputRule(/^(#{2,3})\s$/, N.heading, (m) => ({ level: m[1].length })),
      new InputRule(/->$/, '→'),
      new InputRule(/<-$/, '←')
    ]
  })
}

function platzhalter(text: string): Plugin {
  return new Plugin({
    props: {
      decorations(state) {
        const d = state.doc
        const erster = d.firstChild
        if (d.childCount !== 1 || !erster || !erster.isTextblock || erster.content.size) return null
        return DecorationSet.create(d, [Decoration.node(0, erster.nodeSize, { class: 'leer', 'data-platzhalter': text })])
      }
    }
  })
}

export function zustand(doc: PMNode, leerText: string): EditorState {
  return EditorState.create({
    doc,
    plugins: [
      regeln(),
      keymap({
        'Mod-z': undo,
        'Mod-y': redo,
        'Mod-Shift-z': redo,
        'Mod-b': toggleMark(M.strong),
        'Mod-i': toggleMark(M.em),
        'Mod-u': toggleMark(M.u),
        'Mod-Shift-x': toggleMark(M.s),
        Enter: splitListItem(N.list_item),
        'Shift-Enter': chainCommands(exitCode, umbruch),
        Tab: tab,
        'Shift-Tab': tabZurueck,
        Backspace: chainCommands(undoInputRule, zurueckInListe)
      }),
      keymap(baseKeymap),
      history(),
      dropCursor({ color: '#2b2f36', width: 2 }),
      gapCursor(),
      tableEditing(),
      platzhalter(leerText)
    ]
  })
}

// Strg+Leertaste: Zeichenformate weg (in der Auswahl bzw. für das, was als Nächstes getippt wird); Verweise bleiben
const ohneFormat: Command = (state, dispatch) => {
  if (dispatch) {
    const { from, to, empty } = state.selection
    dispatch(empty ? state.tr.setStoredMarks([]) : [M.strong, M.em, M.u, M.s, M.sup, M.sub].reduce((tr, m) => tr.removeMark(from, to, m), state.tr))
  }
  return true
}

// Zeichenformate wie in PowerPoint und Word (siehe kuerzel.ts); vor den übrigen Tasten, damit Strg++ nicht das
// Fenster vergrößert
export function sonderKuerzel(e: KeyboardEvent): Command | null {
  const f = formatKuerzel(e)
  if (!f) return null
  return f === 'ohne' ? ohneFormat : toggleMark({ fett: M.strong, kursiv: M.em, unterstrichen: M.u, hoch: M.sup, tief: M.sub }[f])
}
