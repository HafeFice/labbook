// Strukturen aus ChemDraw in der Beschreibung kopieren (Wunsch vom 04.11.2026: „Wenn ich eine Struktur im
// Fenster direkt kopiere und diese dann verändere, verändert sich auch die obere Struktur“). Eine Struktur ist ein
// Bild …_ChemDraw1.svg mit der .cdx gleichen Namens daneben; kopiert man sie, zeigt die Kopie zunächst auf dieselbe
// Datei. Beim Einfügen bekommt sie deshalb eine eigene ChemDraw-Datei, wenn das Original im Eintrag noch steht oder
// aus einem anderen Eintrag kommt. Ausgeschnitten und wieder eingefügt (verschoben) bleibt es dieselbe Datei.
// Hier nur die Rechnung auf dem Dokument; das Kopieren der Dateien macht der Hauptprozess (kopiereStruktur).
import { Fragment, Slice, type Node as PMNode } from 'prosemirror-model'
import { schema } from './textModell.ts'

// Bild einer Struktur aus ChemDraw (eingefügt oder aus der Übertragung): daneben liegt die .cdx gleichen Namens
export const STRUKTUR_BILD = /_ChemDraw\d+\.(svg|png)$/i

// Pfad ab dem Vault zu einem eingebetteten Bild (ohne / liegt es in Dateien\ des Eintrags, ordner z. B. Laborbuch/ST201)
export function bildPfad(name: string, ordner: string): string {
  return name.includes('/') ? name : `${ordner}/Dateien/${name}`
}

// Strukturen im eingefügten Stück, die eine eigene Datei brauchen: aus einem anderen Eintrag (quelle) oder im Eintrag
// noch vorhanden, außerhalb dessen, was das Einfügen ersetzt (von bis). Namen so, wie sie im Stück stehen.
export function strukturenZumKopieren(doc: PMNode, stueck: Slice, von: number, bis: number, ordner: string, quelle: string): string[] {
  const da = new Set<string>()
  doc.descendants((n, pos) => {
    if (n.type === schema.nodes.bild && (pos < von || pos >= bis)) da.add(bildPfad(String(n.attrs.name), ordner).toLowerCase())
  })
  const eigene = `${ordner}/Dateien/`.toLowerCase()
  const aus = new Set<string>()
  stueck.content.descendants((n) => {
    const name = String(n.attrs.name ?? '')
    if (n.type !== schema.nodes.bild || !STRUKTUR_BILD.test(name)) return
    const pfad = bildPfad(name, quelle).toLowerCase()
    if (!pfad.startsWith(eigene) || da.has(pfad)) aus.add(name)
  })
  return [...aus]
}

// Namen der Bilder im Stück umschreiben (null: bleibt)
export function bildNamen(stueck: Slice, neu: (name: string) => string | null): Slice {
  const tausche = (f: Fragment): Fragment => {
    const kinder: PMNode[] = []
    f.forEach((n) => {
      const name = n.type === schema.nodes.bild ? neu(String(n.attrs.name)) : null
      if (name !== null) kinder.push(schema.nodes.bild.create({ ...n.attrs, name }, null, n.marks))
      else kinder.push(n.isLeaf ? n : n.copy(tausche(n.content)))
    })
    return Fragment.fromArray(kinder)
  }
  return new Slice(tausche(stueck.content), stueck.openStart, stueck.openEnd)
}
