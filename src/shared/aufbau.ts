// Freie Reihenfolge der Teile im Baustein „Tabelle mit Beschreibung“ (Rückmeldung vom 09.11.2026: „dass die Module bzw.
// Untermodule frei beweglich per Drag and Drop sind … ein Reaktionsschema hinzufügen, dieses dann nach unten hinter
// Stufe1 und Ausbeute1 ziehen und dann eine neue Tabelle kreieren, die ich dann ebenfalls frei platzieren kann“;
// Griff: drei Punkte links am Teil). Teile eines Ansatzes:
//   schema:k     Zeichenfeld k (1 = Hauptschema, 2 … = schemata[k-2])
//   stoffe:n     Tabelle der Stufe n
//   text:n       Text der Stufe n (stufentexte)
//   produkte:n   Produkte der Stufe n
// Gespeichert wird die Reihenfolge im Ansatz als aufbau: [...], erst wenn man etwas verschiebt. Was dort fehlt (eine
// neue Stufe, ein neues Zeichenfeld), kommt hinter seinen Vorgänger in der Standardfolge; was es nicht mehr gibt, fällt
// beim Zeigen weg. Verschieben ändert nur diese Liste, nie die Stoffe, Produkte oder Texte selbst.
import type { Aenderung, Pfad } from './typen'

export type Teil = string

// Standardfolge: alle Zeichenfelder oben, dann je Stufe Tabelle, Text, Produkte, am Ende die freien Textfelder
// (textfeld:k, Feld textfelder im Ansatz, Schlüssel bleiben beim Entfernen anderer gleich; Wunsch vom
// 09.11.2026: „da fehlt das Beschreibungsfenster“)
export function standardTeile(schemata: number[], stufen: number[], textfelder: string[] = []): Teil[] {
  return [...schemata.map((k) => `schema:${k}`), ...stufen.flatMap((n) => [`stoffe:${n}`, `text:${n}`, `produkte:${n}`]), ...textfelder.map((k) => `textfeld:${k}`)]
}

// Karten der Reaktion (Rückmeldung vom 09.11.2026 abends: „Stöchiometrie von Reaktionsgleichung trennen, somit ist z.B.
// möglich … Reaktion1 (Karte 1) -> Reaktionstabelle1+Produkttabelle1 (-> Karte 2) und als nächste Karte Reaktion2
// (Karte 3) -> Reaktionstabelle2+Produkttabelle2 (-> Karte 4)“): je Zeichenfeld eine Karte (schema:k), je Stufe eine
// Karte mit Tabelle, Text und Produkten (stoffe:n), mit der Stofftabelle eine Karte für alle Stufen (tabelle), dazu die
// freien Textfelder. text:n und produkte:n aus 0.64.0 gehören seitdem zur Karte ihrer Stufe und fallen beim Zeigen weg.
// tabellen: null = Stofftabelle, sonst die Stufen der Tabelle mit Beschreibung ([] = keine Tabelle im Eintrag)
// texte: Stufen, deren Text eine eigene Karte hinter ihrer Stufe hat (text:n; Baustein stufen seit 09.11.2026 abends)
export function standardKarten(schemata: number[], tabellen: number[] | null, textfelder: string[] = [], texte: number[] = []): Teil[] {
  return [
    ...schemata.map((k) => `schema:${k}`),
    ...(tabellen === null ? ['tabelle'] : tabellen.flatMap((n) => (texte.includes(n) ? [`stoffe:${n}`, `text:${n}`] : [`stoffe:${n}`]))),
    ...textfelder.map((k) => `textfeld:${k}`)
  ]
}

// Neue Reihenfolge der gezeigten Karten speichern, ohne die Plätze der übrigen zu verlieren (etwa die Stufen der
// Tabelle mit Beschreibung, solange die Stofftabelle gewählt ist): die gezeigten Karten kommen in ihrer neuen Folge auf
// die Plätze, die gezeigte Karten bisher hatten, was neu ist, ans Ende
export function aufbauMitFolge(gespeichert: unknown, neu: Teil[]): Teil[] {
  const alt = Array.isArray(gespeichert) ? gespeichert.filter((x): x is string => typeof x === 'string') : []
  const gezeigt = new Set(neu)
  const rest = [...neu]
  const aus: Teil[] = []
  for (const x of alt) {
    if (!gezeigt.has(x)) {
      if (!aus.includes(x)) aus.push(x)
      continue
    }
    const naechste = rest.shift()
    if (naechste !== undefined) aus.push(naechste)
  }
  return [...aus, ...rest]
}

// Schlüssel der freien Textfelder eines Ansatzes, nach Zahl geordnet
export function textfeldSchluessel(ansatz: Record<string, unknown> | undefined): string[] {
  const f = ansatz?.textfelder
  if (!f || typeof f !== 'object' || Array.isArray(f)) return []
  return Object.keys(f).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b))
}

// nächster freier Schlüssel für ein neues Textfeld
export function neuerTextfeldSchluessel(ansatz: Record<string, unknown> | undefined): string {
  return String(Math.max(0, ...textfeldSchluessel(ansatz).map(Number).filter(Number.isFinite)) + 1)
}

// Reihenfolge zum Zeigen: die gespeicherte, soweit es die Teile gibt, dazu die übrigen hinter ihrem Vorgänger
export function ordneTeile(standard: Teil[], gespeichert: unknown): Teil[] {
  const aus = Array.isArray(gespeichert) ? [...new Set(gespeichert.filter((x): x is string => typeof x === 'string' && standard.includes(x)))] : []
  standard.forEach((teil, i) => {
    if (aus.includes(teil)) return
    let pos = -1
    for (let j = i - 1; j >= 0 && pos < 0; j--) pos = aus.indexOf(standard[j])
    aus.splice(pos + 1, 0, teil)
  })
  return aus
}

// von vor (nachher = false) oder hinter ein anderes Teil legen
export function verschiebeTeil(liste: Teil[], von: Teil, zu: Teil, nachher: boolean): Teil[] {
  if (von === zu || !liste.includes(von) || !liste.includes(zu)) return liste
  const ohne = liste.filter((x) => x !== von)
  const i = ohne.indexOf(zu) + (nachher ? 1 : 0)
  return [...ohne.slice(0, i), von, ...ohne.slice(i)]
}

// mit den Pfeiltasten einen Platz nach oben oder unten
export function schiebeTeil(liste: Teil[], teil: Teil, richtung: -1 | 1): Teil[] {
  const i = liste.indexOf(teil)
  const j = i + richtung
  if (i < 0 || j < 0 || j >= liste.length) return liste
  const neu = [...liste]
  ;[neu[i], neu[j]] = [neu[j], neu[i]]
  return neu
}

// Teile im gespeicherten aufbau umbenennen oder weglassen (neu gibt den neuen Namen oder null); ohne aufbau nichts
function benenneUm(ansatz: Record<string, unknown>, ap: Pfad, neu: (teil: Teil) => Teil | null): Aenderung[] {
  if (!Array.isArray(ansatz.aufbau)) return []
  const alt = ansatz.aufbau as unknown[]
  const jetzt = alt.flatMap((x) => {
    if (typeof x !== 'string') return [x]
    const n = neu(x)
    return n === null ? [] : [n]
  })
  if (JSON.stringify(jetzt) === JSON.stringify(alt)) return []
  return [jetzt.length ? { art: 'setze', pfad: [...ap, 'aufbau'], wert: jetzt } : { art: 'entferne', pfad: [...ap, 'aufbau'] }]
}

const STUFEN_TEIL = /^(stoffe|text|produkte):(\d+)$/
const SCHEMA_TEIL = /^schema:(\d+)$/

// Stufe n entfernt: ihre Teile weg, die späteren rücken vor
export function aufbauOhneStufe(ansatz: Record<string, unknown>, ap: Pfad, n: number): Aenderung[] {
  return benenneUm(ansatz, ap, (x) => {
    const m = STUFEN_TEIL.exec(x)
    if (!m) return x
    const s = Number(m[2])
    return s === n ? null : s > n ? `${m[1]}:${s - 1}` : x
  })
}

// neue Stufe nach Stufe n: die späteren rücken eine Nummer weiter
export function aufbauMitStufe(ansatz: Record<string, unknown>, ap: Pfad, n: number): Aenderung[] {
  return benenneUm(ansatz, ap, (x) => {
    const m = STUFEN_TEIL.exec(x)
    return m && Number(m[2]) > n ? `${m[1]}:${Number(m[2]) + 1}` : x
  })
}

// Zeichenfeld k entfernt: die späteren rücken vor
export function aufbauOhneSchema(ansatz: Record<string, unknown>, ap: Pfad, k: number): Aenderung[] {
  return benenneUm(ansatz, ap, (x) => {
    const m = SCHEMA_TEIL.exec(x)
    if (!m) return x
    const s = Number(m[1])
    return s === k ? null : s > k ? `schema:${s - 1}` : x
  })
}
