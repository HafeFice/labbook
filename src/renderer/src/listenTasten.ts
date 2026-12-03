// Listen im Editor der Beschreibung: welche Liste die Auswahl umgibt, und die Rücktaste am Anfang eines Stichpunkts.
// Eigene Datei, damit die Tests sie ohne den übrigen Editor laden können.
import { Selection, TextSelection, type Command, type EditorState } from 'prosemirror-state'
import { liftListItem } from 'prosemirror-schema-list'
import type { Node as PMNode } from 'prosemirror-model'
import { canJoin } from 'prosemirror-transform'
import { schema } from './textModell.ts'

const N = schema.nodes

export function umgebendeListe(state: EditorState): { node: PMNode; pos: number } | null {
  const $f = state.selection.$from
  for (let d = $f.depth; d > 0; d--) {
    const n = $f.node(d)
    if (n.type === N.bullet_list || n.type === N.ordered_list) return { node: n, pos: $f.before(d) }
  }
  return null
}

// Rücktaste wie in Word: am Anfang eines Stichpunkts nimmt sie den Punkt weg, die Zeile ist dann gewöhnlicher Text
// (ein eingerückter Punkt rückt erst eine Ebene heraus); am Anfang einer gewöhnlichen Zeile direkt unter einer Liste
// rückt der Text ans Ende der Zeile darüber, eine leere Zeile verschwindet. Wünsche vom 28.10.2026 (nicht
// zwischen Punkt und kein Punkt hin und her springen, sondern an die Zeile davor) und vom 04.11.2026 („Die Punkte
// sollte man auch mit <-- entfernen können“). Bis 0.41.0 hängte schon die erste Rücktaste den Punkt an die Zeile davor.
export const zurueckInListe: Command = (state, dispatch) => {
  const { $from, empty } = state.selection
  if (!empty || $from.parentOffset > 0 || $from.depth < 1) return false
  const d = $from.depth - 1 // was den Textblock enthält
  if ($from.node(d).type === N.list_item) {
    if ($from.index(d) !== 0) return false // zweiter Absatz in einem Punkt: wie sonst
    return liftListItem(N.list_item)(state, dispatch)
  }
  return anListeDavor(state, dispatch)
}

const istListe = (n: PMNode | null | undefined) => !!n && (n.type === N.bullet_list || n.type === N.ordered_list)

// gewöhnliche Zeile direkt unter einer Liste: Text ans Ende des letzten Punkts (sonst würde die Zeile wieder ein Punkt)
const anListeDavor: Command = (state, dispatch) => {
  const { $from } = state.selection
  if ($from.parent.type !== N.paragraph) return false
  const d = $from.depth - 1
  const i = $from.index(d)
  const liste = i > 0 ? $from.node(d).child(i - 1) : null
  if (!istListe(liste)) return false
  const listeAb = $from.before() - liste!.nodeSize
  // Ende des letzten Textblocks in der Liste, auch in einer Unterliste
  const vorher = Selection.findFrom(state.doc.resolve($from.before()), -1, true)
  if (!vorher || vorher.from <= listeAb) return false
  if (dispatch) {
    const tr = state.tr.delete(vorher.from, $from.pos)
    const cursor = tr.mapping.map(vorher.from, -1)
    // stand die Zeile zwischen zwei Listen, werden sie wieder eine
    const ab = tr.mapping.map(listeAb)
    const oben = tr.doc.nodeAt(ab)
    const grenze = oben ? ab + oben.nodeSize : -1
    const unten = grenze > 0 ? tr.doc.resolve(grenze).nodeAfter : null
    if (oben && unten && oben.type === unten.type && canJoin(tr.doc, grenze)) tr.join(grenze)
    dispatch(tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(cursor, -1))).scrollIntoView())
  }
  return true
}
