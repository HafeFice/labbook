// Rechnungen für die Bilder im Kasten "Daten" (Bilder.tsx), ohne Oberfläche, damit sie sich prüfen lassen:
// Drehung in Viertelschritten, Ausschnitt mitdrehen, Text mit Formatierung wie in PowerPoint (fett, hoch-, tiefgestellt,
// Zeilen) zerlegen und säubern, Blickfeld aus Ausschnitt und Beschriftungen.
// Koordinaten: "Bildraum" ist das gedrehte ganze Bild (Breite w, Höhe h in Pixeln). Ausschnitt und Lage der
// Beschriftungen beziehen sich darauf (0 bis 1); Beschriftungen dürfen auch außerhalb stehen (z. B. über einer DC).

export type Drehung = 0 | 90 | 180 | 270 // im Uhrzeigersinn
export type Rechteck = { x: number; y: number; b: number; h: number }
export type Lauf = { t: string; fett?: boolean; tief?: boolean; hoch?: boolean }

export function normDrehung(v: unknown): Drehung {
  const n = typeof v === 'number' && Number.isFinite(v) ? (((Math.round(v / 90) * 90) % 360) + 360) % 360 : 0
  return n as Drehung
}

// Größe des Bildraums nach der Drehung
export function gedreht(m: { w: number; h: number }, d: Drehung): { w: number; h: number } {
  return d === 90 || d === 270 ? { w: m.h, h: m.w } : m
}

// SVG-Transform, die das ungedrehte Bild (Breite w, Höhe h) in den Bildraum legt
export function bildTransform(d: Drehung, w: number, h: number): string | undefined {
  if (d === 90) return `translate(${h} 0) rotate(90)`
  if (d === 180) return `translate(${w} ${h}) rotate(180)`
  if (d === 270) return `translate(0 ${w}) rotate(270)`
  return undefined
}

// Ausschnitt (relativ) beim Drehen um 90° (rechts = im Uhrzeigersinn) mitnehmen, damit dieselbe Stelle gezeigt bleibt
export function dreheAusschnitt(a: Rechteck, rechts: boolean): Rechteck {
  return rechts ? { x: 1 - (a.y + a.h), y: a.x, b: a.h, h: a.b } : { x: a.y, y: 1 - (a.x + a.b), b: a.h, h: a.b }
}

// kleinstes Rechteck um alle (in Pixeln)
export function umfasse(r: Rechteck[]): Rechteck {
  const x0 = Math.min(...r.map((q) => q.x))
  const y0 = Math.min(...r.map((q) => q.y))
  const x1 = Math.max(...r.map((q) => q.x + q.b))
  const y1 = Math.max(...r.map((q) => q.y + q.h))
  return { x: x0, y: y0, b: x1 - x0, h: y1 - y0 }
}

const ENTITAETEN: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' }
const entschluesseln = (t: string) => t.replace(/&(lt|gt|amp|quot|#39|nbsp);/g, (m) => ENTITAETEN[m])
export const verschluesseln = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Text einer Beschriftung in Zeilen aus Läufen: erlaubt sind <b>, <sub>, <sup> und Zeilenwechsel; alles andere ist Text
export function zerlegeText(text: string): Lauf[][] {
  const zeilen: Lauf[][] = [[]]
  let fett = 0
  let tief = 0
  let hoch = 0
  for (const teil of text.split(/(<\/?(?:b|sub|sup)>|\n)/i)) {
    if (!teil) continue
    const tag = /^<(\/?)(b|sub|sup)>$/i.exec(teil)
    if (tag) {
      const d = tag[1] ? -1 : 1
      const n = tag[2].toLowerCase()
      if (n === 'b') fett = Math.max(0, fett + d)
      else if (n === 'sub') tief = Math.max(0, tief + d)
      else hoch = Math.max(0, hoch + d)
      continue
    }
    if (teil === '\n') {
      zeilen.push([])
      continue
    }
    zeilen[zeilen.length - 1].push({ t: entschluesseln(teil), ...(fett ? { fett: true } : {}), ...(tief ? { tief: true } : hoch ? { hoch: true } : {}) })
  }
  return zeilen
}

// reiner Text ohne Formatierung (zum Prüfen, ob eine Beschriftung leer ist, und für Namen)
export function nurText(text: string): string {
  return zerlegeText(text)
    .map((z) => z.map((l) => l.t).join(''))
    .join('\n')
}

// Knoten wie im DOM, nur was das Säubern braucht (so geht es im Test auch ohne Browser)
export type Knoten = { nodeType: number; nodeName: string; textContent: string | null; childNodes: ArrayLike<Knoten> }

// Inhalt des Textfelds (contenteditable) in die gespeicherte Form: nur <b>, <sub>, <sup>, Zeilen als \n
export function saeubere(wurzel: Knoten): string {
  let aus = ''
  const gehe = (k: Knoten, erste: boolean) => {
    if (k.nodeType === 3) {
      aus += verschluesseln(k.textContent ?? '')
      return
    }
    if (k.nodeType !== 1) return
    const n = k.nodeName.toLowerCase()
    if (n === 'br') {
      aus += '\n'
      return
    }
    // Absätze, die der Browser beim Enter anlegt, sind Zeilen
    if ((n === 'div' || n === 'p') && !erste && !aus.endsWith('\n')) aus += '\n'
    const tag = n === 'b' || n === 'strong' ? 'b' : n === 'sub' || n === 'sup' ? n : null
    if (tag) aus += `<${tag}>`
    Array.from(k.childNodes).forEach((c, i) => gehe(c, erste && i === 0))
    if (tag) aus += `</${tag}>`
  }
  Array.from(wurzel.childNodes).forEach((c, i) => gehe(c, i === 0))
  // leere Formatierung weg, ein abschließender Zeilenwechsel ist nur der Cursor
  return aus.replace(/<(b|sub|sup)><\/\1>/g, '').replace(/\n$/, '')
}

// Reihenfolge der Bilder (Wunsch vom 02.11.2026: per Ziehen ändern). Im Eintrag steht sie als bildfolge, eine
// Liste der Pfade ab dem Eintragsordner; Bilder, die dort fehlen (neu dazugekommen), folgen dahinter in der
// gelieferten Reihenfolge (wie aufgenommen). Pfade von Bildern, die es nicht mehr gibt, zählen nicht.
export function ordneBilder<T extends { pfad: string }>(bilder: T[], folge: unknown): T[] {
  const liste = Array.isArray(folge) ? folge.filter((x): x is string => typeof x === 'string') : []
  const stelle = new Map<string, number>()
  liste.forEach((p, i) => !stelle.has(p) && stelle.set(p, i))
  const vorn = bilder.filter((b) => stelle.has(b.pfad)).sort((a, b) => stelle.get(a.pfad)! - stelle.get(b.pfad)!)
  return [...vorn, ...bilder.filter((b) => !stelle.has(b.pfad))]
}

// pfad vor bzw. hinter ziel setzen; die übrigen behalten ihre Reihenfolge
export function verschiebeBild(pfade: string[], pfad: string, ziel: string, dahinter: boolean): string[] {
  if (pfad === ziel || !pfade.includes(pfad) || !pfade.includes(ziel)) return pfade
  const ohne = pfade.filter((p) => p !== pfad)
  const i = ohne.indexOf(ziel) + (dahinter ? 1 : 0)
  return [...ohne.slice(0, i), pfad, ...ohne.slice(i)]
}
