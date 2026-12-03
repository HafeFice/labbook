// Notizbuch (Wunsch vom 12.11.2026, „genau so will ich es haben“ zum Entwurf): freie Fläche mit Handschrift,
// Text, Haftnotizen, Pfeilen, Formen, Rahmen, Bildern, Strukturen, Eintragskarten, Messungen und Antworten von Claude.
// Gespeichert je Notizbuch als JSON Canvas (offenes Format von Obsidian): nodes und edges für das, was Obsidian zeigen
// kann (Text, Bilder, Einträge, Rahmen, Verbinder), dazu unter "laborbuch" das vollständige Modell der App. Die App liest
// "laborbuch", wenn es da ist; eine in Obsidian angelegte Fläche ohne diesen Teil wird aus nodes und edges übernommen.

export type NbFarbe = string // CSS-Farbe
// drehung in Grad im Uhrzeigersinn um die Mitte des Kastens (13.11.2026, Wunsch: drehen wie in PowerPoint);
// claude: von Claude hinzugefügt (Werkzeug notizbuch_zeichnen, 16.11.2026)
type Grund = { id: string; x: number; y: number; b: number; h: number; drehung?: number; claude?: true }
export type NbStrichart = 'gestrichelt' | 'gepunktet'
// Formen wie in PowerPoint (13.11.2026); 'rechteck' ist das abgerundete von früher, 'eckig' das mit spitzen Ecken
export const NB_FORMEN = ['eckig', 'rechteck', 'ellipse', 'dreieck', 'raute', 'fuenfeck', 'sechseck', 'stern', 'sprechblase', 'wolke', 'zylinder', 'klammer-eckig', 'klammer-geschweift', 'plus', 'blockpfeil', 'doppelblockpfeil', 'gleichgewicht', 'retro'] as const
export type NbForm = (typeof NB_FORMEN)[number]
// Ausschnitt eines Bilds: weggeschnittener Anteil links, oben, rechts, unten (0 … 1 des ganzen Bilds)
export type NbAusschnitt = { l: number; o: number; r: number; u: number }
// html: formatierter Text (fett, kursiv, Farbe, Größe …); text bleibt die reine Fassung für Suche, Obsidian und Claude
export type NbObjekt =
  | (Grund & { art: 'text'; text: string; html?: string; farbe?: NbFarbe; groesse?: number })
  | (Grund & { art: 'notiz'; text: string; html?: string; farbe?: NbFarbe; groesse?: number })
  | (Grund & { art: 'claude'; text: string; frage?: string })
  | (Grund & { art: 'bild'; datei: string; unterschrift?: string; ausschnitt?: NbAusschnitt })
  | (Grund & { art: 'struktur'; datei: string; cdx?: string; smiles?: string })
  | (Grund & { art: 'eintrag'; ordner: string })
  | (Grund & { art: 'messung'; pfad: string; titel?: string; messart?: string; ordner?: string }) // messart: NMR, LCMS …; ordner: Eintrag dazu
  | (Grund & { art: 'rahmen'; titel: string; farbe?: NbFarbe; fuellung?: boolean; linie?: 'durchgezogen' })
  | (Grund & { art: 'form'; form: NbForm; farbe?: NbFarbe; breite?: number; strichart?: NbStrichart; fuellung?: 'hell' | 'voll' })
  | (Grund & { art: 'reaktion'; ueber: string; unter: string; farbe?: NbFarbe })
  | { id: string; art: 'strich'; punkte: number[]; farbe: NbFarbe; breite: number; marker?: boolean }
  | { id: string; art: 'pfeil'; punkte: [number, number, number, number]; von?: string; nach?: string; farbe: NbFarbe; text?: string; breite?: number; strichart?: NbStrichart; spitze?: 'keine' | 'beide'; claude?: true }
export type NbArt = NbObjekt['art']
export type Notizbuch = { version: 1; objekte: NbObjekt[]; projekt?: string }
export type NotizbuchKurz = { name: string; datei: string; geaendert: string; projekt?: string }

export const NB_FARBEN = ['#16202c', '#2b4fd6', '#c0392b', '#2b8a6e', '#f4c430']
export const NOTIZ_FARBE = '#fff6c8'
// Zettel zur Farbe Schwarz: sehr helles Grau (Wunsch vom 13.11.2026; vorher gab Schwarz dasselbe Gelb wie Gelb)
export const NOTIZ_GRAU = '#eef0f2'
// Zettel zu den fünf Stiftfarben (gespeichert wird die helle Farbe des Zettels)
export const NB_PASTELL: Record<string, string> = { '#16202c': NOTIZ_GRAU, '#2b4fd6': '#dfe7ff', '#c0392b': '#fde2df', '#2b8a6e': '#dcf3ea', '#f4c430': NOTIZ_FARBE }

export const neueId = () => Math.random().toString(36).slice(2, 10)

// Kasten eines gedrehten Rechtecks (achsenparallel, um alles herum)
export function gedrehterKasten(x: number, y: number, b: number, h: number, grad?: number): { x: number; y: number; b: number; h: number } {
  if (!grad) return { x, y, b, h }
  const w = (grad * Math.PI) / 180
  const c = Math.abs(Math.cos(w))
  const s = Math.abs(Math.sin(w))
  const B = b * c + h * s
  const H = b * s + h * c
  return { x: x + b / 2 - B / 2, y: y + h / 2 - H / 2, b: B, h: H }
}

// Kasten eines Objekts (Striche und Pfeile aus ihren Punkten, gedrehte Objekte mit ihrer Drehung)
export function kasten(o: NbObjekt): { x: number; y: number; b: number; h: number } {
  if (o.art === 'strich' || o.art === 'pfeil') {
    const xs = o.punkte.filter((_, i) => i % 2 === 0)
    const ys = o.punkte.filter((_, i) => i % 2 === 1)
    const x = Math.min(...xs)
    const y = Math.min(...ys)
    const rand = o.art === 'strich' ? o.breite / 2 : Math.max(4, (o.breite ?? 2.2) * 2)
    return { x: x - rand, y: y - rand, b: Math.max(...xs) - x + 2 * rand, h: Math.max(...ys) - y + 2 * rand }
  }
  return gedrehterKasten(o.x, o.y, o.b, o.h, o.drehung)
}

export function gesamtKasten(l: NbObjekt[]): { x: number; y: number; b: number; h: number } | null {
  if (!l.length) return null
  const k = l.map(kasten)
  const x = Math.min(...k.map((q) => q.x))
  const y = Math.min(...k.map((q) => q.y))
  return { x, y, b: Math.max(...k.map((q) => q.x + q.b)) - x, h: Math.max(...k.map((q) => q.y + q.h)) - y }
}

// verschieben (Striche und Pfeile punktweise)
export function verschoben<T extends NbObjekt>(o: T, dx: number, dy: number): T {
  if (o.art === 'strich') return { ...o, punkte: o.punkte.map((v, i) => v + (i % 2 ? dy : dx)) }
  if (o.art === 'pfeil') return { ...o, punkte: o.punkte.map((v, i) => v + (i % 2 ? dy : dx)) as [number, number, number, number] }
  return { ...o, x: (o as Grund).x + dx, y: (o as Grund).y + dy }
}

// Mehrere gewählte Objekte gemeinsam vergrößern und drehen, wie in PowerPoint (Wunsch vom 27.11.2026: „Wenn man
// mehrere Objekte markiert im Notizbuch soll man gleichzeitig alle gleichermaßen vergrößern können und alle
// gleichzeitig drehen“). Lage und Größe jedes Objekts gehen mit, bei Text und Notiz auch die Schrift; Striche und
// Pfeile über ihre Punkte, ihre Linienstärke bleibt.
const r1n = (v: number) => Math.round(v * 10) / 10
export function gemeinsamSkaliert<T extends NbObjekt>(o: T, ax: number, ay: number, f: number): T {
  if (o.art === 'strich' || o.art === 'pfeil') return { ...o, punkte: o.punkte.map((v, i) => r1n((i % 2 ? ay : ax) + (v - (i % 2 ? ay : ax)) * f)) } as T
  const g = o as T & Grund
  const b = g.b * f
  const h = g.h * f
  const cx = ax + (g.x + g.b / 2 - ax) * f
  const cy = ay + (g.y + g.h / 2 - ay) * f
  const neu = { ...g, x: r1n(cx - b / 2), y: r1n(cy - h / 2), b: r1n(b), h: r1n(h) } as T & Grund & { groesse?: number }
  if (o.art === 'text' || o.art === 'notiz') neu.groesse = Math.max(6, Math.round((o.groesse ?? (o.art === 'text' ? 18 : 14.5)) * f * 2) / 2)
  return neu as T
}
// um den Punkt (cx, cy); drehbar: das Objekt selbst dreht mit (sonst wandert nur seine Lage, z. B. ein Rahmen)
export function gemeinsamGedreht<T extends NbObjekt>(o: T, cx: number, cy: number, grad: number, drehbar: boolean): T {
  const w = (grad * Math.PI) / 180
  const [c, s] = [Math.cos(w), Math.sin(w)]
  const um = (x: number, y: number): [number, number] => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]
  if (o.art === 'strich' || o.art === 'pfeil') {
    const p: number[] = []
    for (let i = 0; i + 1 < o.punkte.length; i += 2) p.push(...um(o.punkte[i], o.punkte[i + 1]).map(r1n))
    return { ...o, punkte: p } as T
  }
  const g = o as T & Grund
  const [mx, my] = um(g.x + g.b / 2, g.y + g.h / 2)
  const { drehung: alt, ...rest } = g
  const neu = { ...rest, x: r1n(mx - g.b / 2), y: r1n(my - g.h / 2) } as T & Grund
  if (!drehbar) return (alt ? { ...neu, drehung: alt } : neu) as T
  const d = r1n((((((alt ?? 0) + grad) % 360) + 540) % 360) - 180)
  return (d ? { ...neu, drehung: d === -180 ? 180 : d } : neu) as T
}

// Pfeil an Objekten: Ende auf dem Rand des Kastens, Richtung zur Mitte des anderen
export function andocken(p: Extract<NbObjekt, { art: 'pfeil' }>, alle: NbObjekt[]): [number, number, number, number] {
  const finde = (id?: string) => (id ? alle.find((o) => o.id === id) : undefined)
  const von = finde(p.von)
  const nach = finde(p.nach)
  let [x1, y1, x2, y2] = p.punkte
  const mitte = (o: NbObjekt) => {
    const k = kasten(o)
    return [k.x + k.b / 2, k.y + k.h / 2]
  }
  const rand = (o: NbObjekt, zx: number, zy: number) => {
    const k = kasten(o)
    const [mx, my] = [k.x + k.b / 2, k.y + k.h / 2]
    const dx = zx - mx
    const dy = zy - my
    if (!dx && !dy) return [mx, my]
    const s = Math.min(Math.abs((k.b / 2 + 6) / (dx || 1e-9)), Math.abs((k.h / 2 + 6) / (dy || 1e-9)))
    return [mx + dx * s, my + dy * s]
  }
  if (von) [x1, y1] = mitte(von)
  if (nach) [x2, y2] = mitte(nach)
  if (von) [x1, y1] = rand(von, x2, y2)
  if (nach) [x2, y2] = rand(nach, x1, y1)
  return [x1, y1, x2, y2]
}

// ---------------------------------------------------------------------------------------------------------------
// Formatierter Text: nur, was die Formatleiste erzeugt (fett, kursiv, unterstrichen, durchgestrichen, hoch, tief,
// Farbe, Schriftgröße, Zeilen). Alles andere fällt weg; die Datei kann ja auch außerhalb der App bearbeitet werden.

const ERLAUBT: Record<string, string> = { b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', s: 's', strike: 's', del: 's', sub: 'sub', sup: 'sup', span: 'span', font: 'span', div: 'div', p: 'div', br: 'br' }
const STIL_ERLAUBT = new Set(['color', 'font-size', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line'])

function sichererStil(stil: string): string {
  const teile: string[] = []
  for (const decl of stil.split(';')) {
    const i = decl.indexOf(':')
    if (i < 0) continue
    const name = decl.slice(0, i).trim().toLowerCase()
    const wert = decl.slice(i + 1).trim()
    if (!STIL_ERLAUBT.has(name) || !/^[#\w\s.,()%-]{1,60}$/.test(wert) || /url|expression|var\(/i.test(wert)) continue
    teile.push(`${name}: ${wert}`)
  }
  return teile.join('; ')
}

// Erlaubte Tags schreibt der Filter zuerst mit einem Platzhalter statt „<“; am Ende wird jedes übrige „<“ zu Text.
// So kann aus Resten entfernter Tags kein neues entstehen (16.11.2026: „<<x>img src=x onerror=…>“ ergab vorher
// „<img …>“, gefunden bei der Prüfung vor der Veröffentlichung; mein Fehler aus 0.81.0).
const AUF = String.fromCharCode(0xe000)
export function saubereHtml(html: string): string {
  let s = String(html ?? '').split(AUF).join('').replace(/<!--[\s\S]*?-->/g, '')
  s = s.replace(/<(script|style|iframe|object|svg|math|template)[\s\S]*?<\/\1\s*>/gi, '')
  const offen: string[] = []
  s = s.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g, (_m, zu: string, name: string, attr: string) => {
    const tag = ERLAUBT[name.toLowerCase()]
    if (!tag) return ''
    if (tag === 'br') return AUF + 'br>'
    if (zu) {
      const i = offen.lastIndexOf(tag)
      if (i < 0) return ''
      const zuMachen = offen.splice(i)
      return zuMachen.reverse().map((x) => `${AUF}/${x}>`).join('')
    }
    let stil = ''
    const st = /\sstyle\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attr)
    if (st && tag !== 'div') stil = sichererStil(st[2] ?? st[3] ?? '') // Farbe kann auch am <b> hängen (execCommand)
    const farbe = /\scolor\s*=\s*("([^"]*)"|'([^']*)'|([#\w]+))/i.exec(attr)
    if (name.toLowerCase() === 'font' && farbe) stil = [sichererStil(`color: ${farbe[2] ?? farbe[3] ?? farbe[4] ?? ''}`), stil].filter(Boolean).join('; ')
    offen.push(tag)
    return stil ? `${AUF}${tag} style="${stil.replace(/["<>]/g, '')}">` : `${AUF}${tag}>`
  })
  // übrig gebliebene spitze Klammern sind Text
  s = s.replace(/</g, '&lt;').split(AUF).join('<')
  return s + offen.reverse().map((x) => `</${x}>`).join('')
}

// Hat der Text eine Formatierung, die sich nicht als reiner Text halten lässt?
export const mitFormat = (html: string) => /<(b|i|u|s|sub|sup|span)[\s>]/.test(html)

// Umriss einer Form im Kasten b × h (SVG-Pfad); offen: nur Linie, keine Füllung
export function formPfad(form: NbForm, b: number, h: number): { d: string; offen?: boolean } {
  const f = (v: number) => Math.round(v * 10) / 10
  const P = (pkt: [number, number][]) => 'M' + pkt.map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + 'Z'
  // regelmäßiges Vieleck (oder Stern), auf den Kasten gestreckt
  const vieleck = (n: number, start: number, innen?: number) => {
    const roh: [number, number][] = []
    const m = innen ? 2 * n : n
    for (let i = 0; i < m; i++) {
      const w = ((start + (360 / m) * i) * Math.PI) / 180
      const r = innen && i % 2 ? innen : 1
      roh.push([r * Math.cos(w), r * Math.sin(w)])
    }
    const xs = roh.map((p) => p[0])
    const ys = roh.map((p) => p[1])
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    return P(roh.map(([x, y]) => [((x - x0) / (x1 - x0)) * b, ((y - y0) / (y1 - y0)) * h]))
  }
  switch (form) {
    case 'eckig':
      return { d: `M0 0H${f(b)}V${f(h)}H0Z` }
    case 'rechteck': {
      const r = f(Math.min(8, b / 2, h / 2))
      return { d: `M${r} 0H${f(b - r)}A${r} ${r} 0 0 1 ${f(b)} ${r}V${f(h - r)}A${r} ${r} 0 0 1 ${f(b - r)} ${f(h)}H${r}A${r} ${r} 0 0 1 0 ${f(h - r)}V${r}A${r} ${r} 0 0 1 ${r} 0Z` }
    }
    case 'ellipse':
      return { d: `M0 ${f(h / 2)}A${f(b / 2)} ${f(h / 2)} 0 1 0 ${f(b)} ${f(h / 2)}A${f(b / 2)} ${f(h / 2)} 0 1 0 0 ${f(h / 2)}Z` }
    case 'dreieck':
      return { d: P([[b / 2, 0], [b, h], [0, h]]) }
    case 'raute':
      return { d: P([[b / 2, 0], [b, h / 2], [b / 2, h], [0, h / 2]]) }
    case 'fuenfeck':
      return { d: vieleck(5, -90) }
    case 'sechseck':
      return { d: vieleck(6, 0) }
    case 'stern':
      return { d: vieleck(5, -90, 0.4) }
    case 'sprechblase': {
      const k = h * 0.78
      const r = f(Math.min(10, b / 2, k / 2))
      return { d: `M${r} 0H${f(b - r)}A${r} ${r} 0 0 1 ${f(b)} ${r}V${f(k - r)}A${r} ${r} 0 0 1 ${f(b - r)} ${f(k)}H${f(b * 0.38)}L${f(b * 0.14)} ${f(h)}L${f(b * 0.22)} ${f(k)}H${r}A${r} ${r} 0 0 1 0 ${f(k - r)}V${r}A${r} ${r} 0 0 1 ${r} 0Z` }
    }
    case 'wolke': {
      // Bögen nach außen zwischen Punkten auf einer Ellipse
      const n = 10
      const pk: [number, number][] = []
      for (let i = 0; i < n; i++) {
        const w = ((i / n) * 360 - 90) * (Math.PI / 180)
        pk.push([b / 2 + (b / 2) * 0.84 * Math.cos(w), h / 2 + (h / 2) * 0.8 * Math.sin(w)])
      }
      let d = `M${f(pk[0][0])} ${f(pk[0][1])}`
      for (let i = 0; i < n; i++) {
        const [a, c] = [pk[i], pk[(i + 1) % n]]
        const r = f(Math.hypot(c[0] - a[0], c[1] - a[1]) * 0.6)
        d += `A${r} ${r} 0 0 1 ${f(c[0])} ${f(c[1])}`
      }
      return { d: d + 'Z' }
    }
    case 'zylinder': {
      const e = f(Math.min(h * 0.14, b * 0.25))
      return { d: `M0 ${e}V${f(h - e)}A${f(b / 2)} ${e} 0 0 0 ${f(b)} ${f(h - e)}V${e}Z M0 ${e}A${f(b / 2)} ${e} 0 1 0 ${f(b)} ${e}A${f(b / 2)} ${e} 0 1 0 0 ${e}Z` }
    }
    case 'klammer-eckig': {
      const w = f(Math.min(b * 0.15, 14))
      return { d: `M${w} 0H0V${f(h)}H${w} M${f(b - w)} 0H${f(b)}V${f(h)}H${f(b - w)}`, offen: true }
    }
    case 'klammer-geschweift': {
      const c = f(Math.min(h * 0.1, b))
      const m = f(b / 2)
      return { d: `M${f(b)} 0Q${m} 0 ${m} ${c}V${f(h / 2 - c)}Q${m} ${f(h / 2)} 0 ${f(h / 2)}Q${m} ${f(h / 2)} ${m} ${f(h / 2 + c)}V${f(h - c)}Q${m} ${f(h)} ${f(b)} ${f(h)}`, offen: true }
    }
    case 'plus':
      return { d: `M${f(b / 2)} 0V${f(h)}M0 ${f(h / 2)}H${f(b)}`, offen: true }
    case 'blockpfeil': {
      const k = Math.min(b * 0.45, h * 0.8)
      return { d: P([[0, h * 0.27], [b - k, h * 0.27], [b - k, 0], [b, h / 2], [b - k, h], [b - k, h * 0.73], [0, h * 0.73]]) }
    }
    case 'doppelblockpfeil': {
      const k = Math.min(b * 0.3, h * 0.8)
      return { d: P([[0, h / 2], [k, 0], [k, h * 0.27], [b - k, h * 0.27], [b - k, 0], [b, h / 2], [b - k, h], [b - k, h * 0.73], [k, h * 0.73], [k, h]]) }
    }
    case 'gleichgewicht': {
      // Gleichgewichtspfeil wie in Reaktionsschemata: oben nach rechts, unten nach links, je mit halber Spitze
      const g = Math.min(h * 0.3, 5)
      const L = Math.min(11, b * 0.3)
      const [y1, y2] = [h / 2 - g, h / 2 + g]
      return { d: `M0 ${f(y1)}H${f(b)}L${f(b - L)} ${f(y1 - L * 0.5)}M${f(b)} ${f(y2)}H0L${f(L)} ${f(y2 + L * 0.5)}`, offen: true }
    }
    case 'retro': {
      // Retrosynthesepfeil: Doppellinie mit offener Spitze
      const g = Math.min(h * 0.25, 4)
      const L = Math.min(12, b * 0.3)
      return { d: `M0 ${f(h / 2 - g)}H${f(b - L * 0.55)}M0 ${f(h / 2 + g)}H${f(b - L * 0.55)}M${f(b - L)} ${f(h / 2 - L * 0.85)}L${f(b)} ${f(h / 2)}L${f(b - L)} ${f(h / 2 + L * 0.85)}`, offen: true }
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// JSON Canvas

type CanvasKnoten = { id: string; type: string; x: number; y: number; width: number; height: number; color?: string; text?: string; file?: string; label?: string }
type CanvasKante = { id: string; fromNode: string; toNode: string; toEnd?: string; color?: string; label?: string }

const r = (v: number) => Math.round(v)

export function alsCanvas(nb: Notizbuch): string {
  const nodes: CanvasKnoten[] = []
  const edges: CanvasKante[] = []
  for (const o of nb.objekte) {
    if (o.art === 'strich' || o.art === 'pfeil') {
      if (o.art === 'pfeil' && o.von && o.nach) edges.push({ id: o.id, fromNode: o.von, toNode: o.nach, toEnd: 'arrow', ...(o.text ? { label: o.text } : {}) })
      continue
    }
    const g = { id: o.id, x: r(o.x), y: r(o.y), width: r(o.b), height: r(o.h) }
    if (o.art === 'text' || o.art === 'notiz' || o.art === 'claude') nodes.push({ ...g, type: 'text', text: o.art === 'claude' ? `**Claude:** ${o.text}` : o.text, ...(o.art === 'notiz' ? { color: '3' } : {}) })
    else if (o.art === 'bild' || o.art === 'struktur') nodes.push({ ...g, type: 'file', file: o.datei })
    else if (o.art === 'eintrag') nodes.push({ ...g, type: 'file', file: `Laborbuch/${o.ordner}/${o.ordner}.md` })
    else if (o.art === 'rahmen') nodes.push({ ...g, type: 'group', label: o.titel })
    else if (o.art === 'messung') nodes.push({ ...g, type: 'text', text: `Messung: ${o.titel || o.pfad}` })
    else if (o.art === 'reaktion') nodes.push({ ...g, type: 'text', text: `→ ${[o.ueber, o.unter].filter(Boolean).join(' / ')}` })
  }
  return JSON.stringify({ nodes, edges, laborbuch: nb }, null, 1) + '\n'
}

export function ausCanvas(text: string): Notizbuch {
  let d: Record<string, unknown> = {}
  try {
    d = JSON.parse(text) as Record<string, unknown>
  } catch {
    return { version: 1, objekte: [] }
  }
  const lb = d.laborbuch as Notizbuch | undefined
  if (lb && Array.isArray(lb.objekte)) return { version: 1, objekte: lb.objekte.filter((o) => o && typeof o.id === 'string' && typeof o.art === 'string'), ...(lb.projekt ? { projekt: lb.projekt } : {}) }
  // aus Obsidian: Text, Dateien, Gruppen, Kanten
  const objekte: NbObjekt[] = []
  for (const n of (Array.isArray(d.nodes) ? d.nodes : []) as CanvasKnoten[]) {
    const g = { id: String(n.id), x: Number(n.x) || 0, y: Number(n.y) || 0, b: Number(n.width) || 200, h: Number(n.height) || 80 }
    if (n.type === 'text') objekte.push({ ...g, art: n.color ? 'notiz' : 'text', text: String(n.text ?? '') })
    else if (n.type === 'group') objekte.push({ ...g, art: 'rahmen', titel: String(n.label ?? '') })
    else if (n.type === 'file') {
      const f = String(n.file ?? '')
      const m = /^Laborbuch\/([^/]+)\/\1\.md$/.exec(f)
      if (m) objekte.push({ ...g, art: 'eintrag', ordner: m[1] })
      else if (/\.(png|jpe?g|gif|webp|svg)$/i.test(f)) objekte.push({ ...g, art: 'bild', datei: f })
      else objekte.push({ ...g, art: 'text', text: f })
    }
  }
  for (const e of (Array.isArray(d.edges) ? d.edges : []) as CanvasKante[]) {
    if (!objekte.some((o) => o.id === e.fromNode) || !objekte.some((o) => o.id === e.toNode)) continue
    objekte.push({ id: String(e.id), art: 'pfeil', punkte: [0, 0, 0, 0], von: e.fromNode, nach: e.toNode, farbe: NB_FARBEN[0], ...(e.label ? { text: e.label } : {}) })
  }
  return { version: 1, objekte }
}

// Name eines Notizbuchs als Dateiname (ohne Zeichen, die Windows nicht mag)
export function gueltigerName(name: unknown): string | null {
  if (typeof name !== 'string') return null
  const n = name.trim().replace(/\s+/g, ' ')
  if (!n || n.length > 80 || /[\\/:*?"<>|]/.test(n) || n.startsWith('.')) return null
  return n
}

// ---------------------------------------------------------------------------------------------------------------
// Zusammenführen (16.11.2026, seit Claude auf einer offenen Seite zeichnen kann): basis ist die Fassung der Datei, von
// der die Oberfläche ausging, lokal ihr jetziger Stand, fremd die Datei jetzt (Claude, der andere Rechner). Je Objekt
// (über die id): nur auf einer Seite geändert → diese Änderung; auf beiden → die Oberfläche, denn was der Nutzer gerade tut,
// geht vor. Neu auf einer Seite → dazu; auf einer Seite gelöscht und auf der anderen unverändert → weg; gelöscht und
// auf der anderen Seite geändert → bleibt mit der Änderung. Die Reihenfolge (was oben liegt) ist die der Oberfläche,
// fremd Neues kommt obendrauf.
function stabil(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(stabil).join(',') + ']'
  if (v && typeof v === 'object')
    return (
      '{' +
      Object.keys(v as Record<string, unknown>)
        .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + stabil((v as Record<string, unknown>)[k]))
        .join(',') +
      '}'
    )
  return JSON.stringify(v) ?? 'null'
}
export const gleicheObjekte = (a: unknown, b: unknown): boolean => stabil(a) === stabil(b)

export function fuehreZusammen(basis: Notizbuch, lokal: Notizbuch, fremd: Notizbuch): Notizbuch {
  const B = new Map(basis.objekte.map((o) => [o.id, o]))
  const F = new Map(fremd.objekte.map((o) => [o.id, o]))
  const L = new Set(lokal.objekte.map((o) => o.id))
  const aus: NbObjekt[] = []
  for (const l of lokal.objekte) {
    const b = B.get(l.id)
    const f = F.get(l.id)
    if (!b) aus.push(l) // hier neu
    else if (!f) {
      if (!gleicheObjekte(l, b)) aus.push(l) // dort gelöscht, hier geändert: bleibt
    } else aus.push(gleicheObjekte(l, b) ? f : l)
  }
  for (const f of fremd.objekte) {
    if (L.has(f.id)) continue
    const b = B.get(f.id)
    if (!b || !gleicheObjekte(f, b)) aus.push(f) // dort neu, oder hier gelöscht und dort geändert
  }
  const projekt = lokal.projekt !== basis.projekt ? lokal.projekt : fremd.projekt
  return { version: 1, objekte: aus, ...(projekt ? { projekt } : {}) }
}
