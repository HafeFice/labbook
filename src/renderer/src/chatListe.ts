// Aufzählungen im Eingabefeld des Chats (Wunsch vom 04.11.2026, „so wie hier“ in der Claude-App): „- “ oder
// „* “ am Zeilenanfang wird gleich ein Punkt, Umschalt+Enter setzt die Aufzählung fort (auch 1., 2., …), auf einem
// leeren Punkt endet sie, die Rücktaste direkt hinter dem Punkt nimmt ihn weg, Tab und Umschalt+Tab rücken ein und
// aus. Enter sendet wie bisher. An Claude und in die Ablage geht Markdown („- “), so wie vorher.
// Alles hier rechnet nur auf dem Text; das Eingabefeld setzt die Änderung um (ClaudeChat.tsx).

// von bis: was ersetzt wird; cursor: wohin danach (sonst hinter den neuen Text)
export type ListenAenderung = { von: number; bis: number; text: string; cursor?: number }

export const PUNKT = '•'
export const UNTERPUNKT = '◦'
const EINZUG = '    ' // je Ebene; in Markdown unter „- “ eine Ebene tiefer
const TIEFSTE = 3 // Ebenen 0 bis 3

// eine Zeile mit Punkt in der Ausgabe oder im Feld: Einzug, Zeichen, Inhalt
export const PUNKT_ZEILE = /^( *)([-*•◦]) (.*)$/

const zeileVon = (text: string, pos: number) => {
  const anfang = text.lastIndexOf('\n', pos - 1) + 1
  const e = text.indexOf('\n', pos)
  const ende = e < 0 ? text.length : e
  return { anfang, ende, vor: text.slice(anfang, pos), zeile: text.slice(anfang, ende) }
}

const punktFuer = (einzug: string) => (einzug.length ? UNTERPUNKT : PUNKT)

// Leertaste nach „-“ oder „*“ allein am Zeilenanfang (auch eingerückt, auch vor schon geschriebenem Text): das
// Zeichen wird zum Punkt
export function beiLeertaste(text: string, pos: number): ListenAenderung | null {
  const z = zeileVon(text, pos)
  const m = /^( *)[-*]$/.exec(z.vor)
  if (!m) return null
  return { von: z.anfang + m[1].length, bis: pos, text: punktFuer(m[1]) + ' ' }
}

// Umschalt+Enter auf einem Punkt oder einer Nummer: der nächste Punkt (die nächste Nummer); ist der Punkt leer, endet
// die Aufzählung dort und die Zeile ist wieder eine gewöhnliche
export function beiNeuerZeile(text: string, pos: number): ListenAenderung | null {
  const z = zeileVon(text, pos)
  const p = /^( *)([•◦]) (.*)$/.exec(z.zeile)
  const n = p ? null : /^( *)(\d{1,3})([.)]) (.*)$/.exec(z.zeile)
  if (!p && !n) return null
  const inhalt = p ? p[3] : n![4]
  if (z.vor.length < z.zeile.length - inhalt.length) return null // Cursor im Einzug oder vor dem Punkt
  if (!inhalt.trim()) return { von: z.anfang, bis: z.ende, text: '' }
  return { von: pos, bis: pos, text: '\n' + (p ? `${p[1]}${p[2]} ` : `${n![1]}${Number(n![2]) + 1}${n![3]} `) }
}

// Rücktaste direkt hinter dem Punkt (oder der Nummer): der Punkt kommt weg, der Einzug bleibt
export function beiRuecktaste(text: string, pos: number): ListenAenderung | null {
  const z = zeileVon(text, pos)
  const m = /^( *)(?:[•◦]|\d{1,3}[.)]) $/.exec(z.vor)
  return m ? { von: z.anfang + m[1].length, bis: pos, text: '' } : null
}

// Tab auf einem Punkt: eine Ebene tiefer (◦), Umschalt+Tab eine höher; null, wenn die Zeile kein Punkt ist (dann tut
// Tab, was es sonst tut)
export function beiTab(text: string, pos: number, zurueck: boolean): ListenAenderung | null {
  const z = zeileVon(text, pos)
  const m = /^( *)([•◦]) /.exec(z.zeile)
  if (!m) return null
  const ebene = Math.round(m[1].length / EINZUG.length)
  const neu = Math.max(0, Math.min(TIEFSTE, ebene + (zurueck ? -1 : 1)))
  const einzug = EINZUG.repeat(neu)
  const kopf = einzug + punktFuer(einzug) + ' '
  const cursor = Math.max(z.anfang + kopf.length, pos + kopf.length - m[0].length)
  return { von: z.anfang, bis: z.anfang + m[0].length, text: kopf, cursor }
}

// so geht es an Claude: Punkte als Markdown-Liste
export function alsMarkdown(text: string): string {
  return text.replace(/^( *)[•◦] /gm, '$1- ')
}

// eine eigene Nachricht für die Anzeige in Zeilen: Punkte mit Ebene, dazwischen gewöhnlicher Text
export type DuTeil = { art: 'text'; text: string } | { art: 'punkt'; ebene: number; text: string }
export function duTeile(text: string): DuTeil[] | null {
  const zeilen = text.split('\n')
  if (!zeilen.some((z) => PUNKT_ZEILE.test(z))) return null
  const aus: DuTeil[] = []
  for (const z of zeilen) {
    const m = PUNKT_ZEILE.exec(z)
    // eingerückt ist mindestens eine Ebene tiefer (vom Handy oder von Hand auch mit zwei Leerzeichen)
    if (m) aus.push({ art: 'punkt', ebene: m[1].length ? Math.min(TIEFSTE, Math.max(1, Math.round(m[1].length / EINZUG.length))) : 0, text: m[3] })
    else {
      const letzter = aus[aus.length - 1]
      if (letzter?.art === 'text') letzter.text += '\n' + z
      else aus.push({ art: 'text', text: z })
    }
  }
  return aus
}
