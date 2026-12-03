// Einträge aus Bausteinen (Plan vom 07.11.2026, P5/P6): Ein Eintrag zeigt eine Auswahl von Bausteinen in
// einer Reihenfolge, gespeichert im Kopf als bausteine: [...]. Fehlt das Feld, gilt wie bisher die Art des Eintrags
// (organische Synthese oder Peptid), alte Einträge bleiben also unverändert. Organische Synthese, Peptidsynthese und
// Biologie sind fertige Vorlagen; eigene Vorlagen (Laborbuch\_Vorlagen\Eintragsarten.json) sind andere
// Zusammenstellungen derselben Bausteine, auf beiden Rechnern gleich.
// Stofftabelle und Produkte sind seit 07.11.2026 ein Baustein (Rückmeldung: „Zur Stofftabelle gehört eigentlich auch immer
// ein Produkt. Also bräuchten wir hier keine zwei Buttons.“). Ältere Einträge und Vorlagen mit „produkte“ in der Liste
// lesen sich als „stoffe“; geschrieben wird „produkte“ nicht mehr.

export type Baustein = 'schema' | 'stoffe' | 'stufen' | 'stufenkarte' | 'peptid' | 'peptidplan' | 'peptidprodukt' | 'material' | 'ablauf' | 'stoppuhr' | 'platte' | 'beschreibung' | 'bilder' | 'daten' | 'literatur'

export const BAUSTEINE: { id: Baustein; name: string }[] = [
  { id: 'schema', name: 'Reaktionsschema' },
  { id: 'stoffe', name: 'Stofftabelle' },
  // seit 09.11.2026 (Rückmeldung: „Tabelle mit eingebundener Beschreibung -> z.B. Stufe1 > Beschreibung für Stufe 1 > Produkt 1
  // -> Stufe2 …“): dieselben Stoffe und Produkte wie die Stofftabelle, je Stufe mit ihrem Text dazwischen. Ein Eintrag
  // hat entweder die Stofftabelle oder diese Ansicht; der Text steht im Ansatz unter stufentexte
  { id: 'stufen', name: 'Tabelle mit Beschreibung' },
  // seit 09.11.2026 abends (Rückmeldung: Text der Stufe „Seperat. Nur Stufe und Produkt liegen auf einer Karte … Lege zusätzlich
  // ein neues Modul an, bei dem es so wie du beschrieben hast funktioniert. So kann man auswählen, ob man es getrennt oder
  // vereint mag“): stufen hat seitdem je Stufe eine Karte mit Tabelle und Produkten und eine eigene Karte mit dem Text,
  // stufenkarte alles drei in einer Karte. Dieselben Daten (stoffe, produkte, stufentexte)
  { id: 'stufenkarte', name: 'Stufenkarte' },
  { id: 'peptid', name: 'Peptidsynthese' },
  // seit 12.11.2026 (zweite Nutzerin: „seppariere die Checkliste/Einwaage vom Modul und mach das zu einem eigenen“, damit die
  // Stoppuhr direkt über der Checkliste stehen kann): Einwaage und SPPS-Checkliste des gewählten Ansatzes als eigenes
  // Modul. Gehört immer zur Peptidsynthese: fehlt es in der Liste, steht es direkt hinter ihr (ältere Einträge sehen
  // also aus wie vorher), ohne Peptidsynthese fällt es weg; herausnehmen lässt es sich nicht, nur verschieben und
  // einklappen
  { id: 'peptidplan', name: 'Einwaage und Checkliste' },
  // seit 13.11.2026 ebenso (zweite Nutzerin: „mach jetzt den Teil mit dem Molekulargewicht, Aggrescan usw. auch zum separaten
  // Modul“; Rückmeldung: „das untere Panel (Formel, M, TFA-Gegenionen …) sollte oben rechts einklappbar sein“)
  { id: 'peptidprodukt', name: 'Produkt und Eigenschaften' },
  { id: 'material', name: 'Material' },
  { id: 'ablauf', name: 'Ablauf' },
  { id: 'stoppuhr', name: 'Stoppuhr' }, // seit 08.11.2026, Zeitstempel im Eintrag (shared/stoppuhr.ts)
  { id: 'platte', name: 'Platte' },
  { id: 'beschreibung', name: 'Beschreibung' },
  { id: 'bilder', name: 'Bilder' },
  { id: 'daten', name: 'Daten' },
  { id: 'literatur', name: 'Literatur' }
]
const ALLE = new Set<string>(BAUSTEINE.map((b) => b.id))

// Module, die ein Eintrag mehrmals haben kann (Wunsch vom 18.11.2026: „Unten kann man keine weitere Stoppuhr, Literatur und
// Beschreibungsmodul hinzufügen. Ich will es so flexibel wie möglich machen, Daten hingegen 2x anzuzeigen macht keinen
// Sinn“). Die weiteren heißen in der Liste bausteine „stoppuhr:2“, „beschreibung:3“ …; ihre Inhalte stehen im Kopf
// unter eigenen Feldern mit angehängter Nummer (stoppuhr_2, stoppuhren_2, literatur_2, material_2, beschreibung_2).
// Je Modul die Felder, die eine weitere Kopie unter eigenem Namen bekommt; die Beschreibung ist ein eigenes Textfeld.
// Nicht mehrfach: Bilder und Daten (zeigten dasselbe zweimal), Ablauf und Platte (teilen sich die Verdünnungsreihe), die
// Module der Reaktion und der Peptidsynthese.
export const MEHRFACH_FELDER = {
  beschreibung: [] as string[],
  stoppuhr: ['stoppuhr', 'stoppuhren'],
  literatur: ['literatur'],
  material: ['material']
} as const
export type MehrfachBaustein = keyof typeof MEHRFACH_FELDER
export const MEHRFACH = Object.keys(MEHRFACH_FELDER) as MehrfachBaustein[]
// Eintrag in der Liste bausteine: ein Modul oder eine weitere Kopie davon
export type BausteinId = Baustein | `${MehrfachBaustein}:${number}`
const WEITERE = new RegExp(`^(${MEHRFACH.join('|')}):([2-9]|[1-9][0-9])$`)
export function istBausteinId(x: unknown): x is BausteinId {
  return typeof x === 'string' && (ALLE.has(x) || WEITERE.test(x))
}
// Modul einer Kopie („stoppuhr:2“ → stoppuhr) und ihre Nummer (das Modul selbst hat 1)
export function basisVon(id: BausteinId): Baustein {
  return id.split(':')[0] as Baustein
}
export function nummerVon(id: BausteinId): number {
  const n = Number(id.split(':')[1])
  return Number.isInteger(n) && n >= 2 ? n : 1
}
// Feld einer Kopie: stoppuhr mit Nummer 2 → stoppuhr_2; Nummer 1 ist das Feld selbst
export function feldVon(feld: string, n: number): string {
  return n >= 2 ? `${feld}_${n}` : feld
}

// Material: Zeilen „Name: Wert“; die Vorlage gibt die Namen vor, die Werte trägt man im Eintrag ein
export type MaterialZeile = { name: string; wert?: string }
export type EintragsVorlage = {
  id: string
  name: string
  bausteine: BausteinId[]
  synthese?: 'peptid'
  material?: MaterialZeile[]
  fest?: boolean
}

export const VORLAGEN_FEST: EintragsVorlage[] = [
  {
    id: 'organisch',
    name: 'Organische Synthese',
    // seit 12.11.2026 mit Stoppuhr nach der Stöchiometrie (Rückmeldung mit Bild eines Eintrags: „Das hätte ich gerne als
    // Standardlayout von den Modulen her für die Organische Synthese“)
    bausteine: ['schema', 'stoffe', 'stoppuhr', 'beschreibung', 'bilder', 'daten', 'literatur'],
    fest: true
  },
  {
    id: 'peptid',
    name: 'Peptidsynthese',
    synthese: 'peptid',
    bausteine: ['peptid', 'peptidplan', 'peptidprodukt', 'beschreibung', 'bilder', 'daten', 'literatur'],
    fest: true
  },
  {
    id: 'bio',
    name: 'Biologie',
    bausteine: ['material', 'ablauf', 'platte', 'beschreibung', 'bilder', 'daten', 'literatur'],
    material: [{ name: 'Zelllinie' }, { name: 'Passage' }, { name: 'Medium' }, { name: 'Charge' }, { name: 'Zelldichte' }],
    fest: true
  }
]

// Leerer Eintrag, im Formular ganz links (Rückmeldung vom 09.11.2026: „oben links gerne noch die Möglichkeit für einen leeren
// Eintrag: dort kann man sich dann nach dem erstellen alle Module zufügen, die man möchte“); Art organisch
// „Ohne Vorlage“: hieß bis 12.11.2026 „Leer“ (Rückmeldung: „Vielleicht anderen Begriff als ‚Leer‘?“)
export const VORLAGE_LEER: EintragsVorlage = { id: 'leer', name: 'Ohne Vorlage', bausteine: [], fest: true }

// Vorgabe für Einträge ohne Feld bausteine: bleibt die Liste von vorher, damit ältere Einträge nicht auf einmal eine
// Stoppuhr zeigen; neue Einträge nach der Vorlage oben bekommen ihre Liste deshalb ausdrücklich mit
export const STANDARD_ORGANISCH: Baustein[] = ['schema', 'stoffe', 'beschreibung', 'bilder', 'daten', 'literatur']
export const STANDARD_PEPTID = VORLAGEN_FEST[1].bausteine

// Peptid und Stoffe schließen sich aus (ein Ansatz ist entweder Peptid oder Stöchiometrie); „produkte“ aus älteren
// Listen steht für die Stofftabelle (an der Stelle, an der es zuerst vorkommt)
const NUR_ORGANISCH = ['schema', 'stoffe', 'stufen', 'stufenkarte']
const NUR_PEPTID = ['peptid', 'peptidplan', 'peptidprodukt']
// Teilmodule der Peptidsynthese: kommen und gehen mit ihr, lassen sich nicht einzeln herausnehmen
export const PEPTID_TEILE: Baustein[] = ['peptidplan', 'peptidprodukt']
// Stofftabelle und Tabelle mit Beschreibung zeigen dieselben Daten: ein Eintrag hat höchstens eine der beiden
export const TABELLEN: Baustein[] = ['stoffe', 'stufen', 'stufenkarte']
export function bereinigt(liste: unknown, peptid: boolean): BausteinId[] {
  const roh = Array.isArray(liste) ? liste.map((x) => (x === 'produkte' ? 'stoffe' : x)).filter(istBausteinId) : []
  const ohneDoppel = [...new Set(roh)]
  const tabelle = ohneDoppel.find((b) => TABELLEN.includes(b as Baustein))
  const aus = ohneDoppel
    .filter((b) => !TABELLEN.includes(b as Baustein) || b === tabelle)
    .filter((b) => (peptid ? !NUR_ORGANISCH.includes(basisVon(b)) : !NUR_PEPTID.includes(basisVon(b))))
  return mitPeptidplan(aus)
}

// Einwaage und Checkliste, Produkt und Eigenschaften gehören zur Peptidsynthese: ohne sie weg, mit ihr immer da (fehlt
// eins, steht es hinter dem vorigen der Folge Peptidsynthese, Einwaage und Checkliste, Produkt)
function mitPeptidplan(liste: BausteinId[]): BausteinId[] {
  if (!liste.includes('peptid')) return liste.filter((b) => !PEPTID_TEILE.includes(b as Baustein))
  let aus = liste
  const folge: Baustein[] = ['peptid', ...PEPTID_TEILE]
  for (let k = 1; k < folge.length; k++) {
    if (aus.includes(folge[k])) continue
    const i = aus.indexOf(folge[k - 1])
    aus = [...aus.slice(0, i + 1), folge[k], ...aus.slice(i + 1)]
  }
  return aus
}

// welche Bausteine ein Eintrag zeigt
export function bausteineVon(felder: Record<string, unknown>): BausteinId[] {
  const peptid = felder.synthese === 'peptid'
  // auch eine leere Liste gilt (alle Bausteine herausgenommen, Rückmeldung vom 07.11.2026: „Alle Module sollten auch auf
  // Nachfrage wieder löschbar sein“); nur ohne Feld gilt die Vorgabe der Art
  if (Array.isArray(felder.bausteine)) return bereinigt(felder.bausteine, peptid)
  return peptid ? STANDARD_PEPTID : STANDARD_ORGANISCH
}

// gleich der Vorgabe? Dann braucht der Eintrag kein Feld bausteine
export function istStandard(bausteine: BausteinId[], peptid: boolean): boolean {
  const s = peptid ? STANDARD_PEPTID : STANDARD_ORGANISCH
  return bausteine.length === s.length && bausteine.every((b, i) => b === s[i])
}

// eigene Vorlagen aus der Datei prüfen; Unbekanntes fällt weg
export function leseVorlagen(roh: unknown): EintragsVorlage[] {
  const liste = Array.isArray(roh) ? roh : Array.isArray((roh as { vorlagen?: unknown })?.vorlagen) ? (roh as { vorlagen: unknown[] }).vorlagen : []
  const aus: EintragsVorlage[] = []
  for (const x of liste) {
    if (!x || typeof x !== 'object') continue
    const v = x as Record<string, unknown>
    const name = typeof v.name === 'string' ? v.name.trim().slice(0, 60) : ''
    if (!name) continue
    const peptid = v.synthese === 'peptid'
    const bausteine = bereinigt(v.bausteine, peptid)
    if (!bausteine.length) continue
    const material = Array.isArray(v.material)
      ? v.material.flatMap((m) =>
          m && typeof m === 'object' && typeof (m as MaterialZeile).name === 'string' && (m as MaterialZeile).name.trim() ? [{ name: (m as MaterialZeile).name.trim().slice(0, 60) }] : []
        )
      : []
    aus.push({
      id: `eigen:${name}`,
      name,
      bausteine,
      ...(peptid ? { synthese: 'peptid' as const } : {}),
      ...(material.length ? { material } : {})
    })
  }
  return aus
}

// Platte: Formate und Brunnen-Namen (A1 … H12 bzw. A1 … P24)
export const PLATTEN = {
  96: { zeilen: 8, spalten: 12 },
  384: { zeilen: 16, spalten: 24 }
} as const
export type PlattenFormat = keyof typeof PLATTEN
export function wellName(zeile: number, spalte: number): string {
  return String.fromCharCode(65 + zeile) + String(spalte + 1)
}

// Verdünnungsreihe: Konzentrationen von der höchsten aus, je Stufe durch den Faktor (gerechnet, nicht gemessen)
export function verduennungsreihe(start: number, faktor: number, stufen: number): number[] {
  if (!(start > 0) || !(faktor > 1) || !Number.isInteger(stufen) || stufen < 1 || stufen > 48) return []
  return Array.from({ length: stufen }, (_, i) => start / faktor ** i)
}

// Baustein in eine vorhandene Reihenfolge einfügen: vor den ersten, der in der festen Liste später kommt. Ist er schon da
// und darf mehrmals vorkommen, kommt eine weitere Kopie hinter die letzte desselben Moduls (mit der kleinsten freien
// Nummer; was eine früher herausgenommene Kopie dieser Nummer enthielt, ist dann wieder da)
export function mitBaustein(liste: BausteinId[], neu: Baustein): BausteinId[] {
  if (liste.includes(neu) && (MEHRFACH as Baustein[]).includes(neu)) {
    let n = 2
    while (liste.includes(`${neu}:${n}` as BausteinId)) n++
    const letzte = liste.reduce((p, b, i) => (basisVon(b) === neu ? i : p), -1)
    return [...liste.slice(0, letzte + 1), `${neu}:${n}` as BausteinId, ...liste.slice(letzte + 1)]
  }
  if (liste.includes(neu)) return liste
  // Stofftabelle statt Tabelle mit Beschreibung und umgekehrt: an derselben Stelle tauschen
  const andere = TABELLEN.includes(neu) ? liste.findIndex((b) => TABELLEN.includes(b as Baustein)) : -1
  if (andere >= 0) return liste.map((b, i) => (i === andere ? neu : b))
  const rang = (b: BausteinId) => BAUSTEINE.findIndex((x) => x.id === basisVon(b))
  const i = liste.findIndex((b) => rang(b) > rang(neu))
  return i < 0 ? [...liste, neu] : [...liste.slice(0, i), neu, ...liste.slice(i)]
}

// Bausteine, die ein Eintrag dieser Art haben kann (Neuer Eintrag, Vorlagen)
export function moeglicheBausteine(peptid: boolean): Baustein[] {
  return BAUSTEINE.map((b) => b.id).filter((b) => (peptid ? !NUR_ORGANISCH.includes(b) : !NUR_PEPTID.includes(b)))
}

// Bausteine, die sich in einen Eintrag dieser Art noch dazunehmen lassen (Einwaage und Checkliste kommen mit der
// Peptidsynthese, nie allein); die mehrfachen auch, wenn sie schon da sind (höchstens 20 Kopien)
export function fehlendeBausteine(liste: BausteinId[], peptid: boolean): Baustein[] {
  return moeglicheBausteine(peptid).filter(
    (b) => !PEPTID_TEILE.includes(b) && (!liste.includes(b) || ((MEHRFACH as Baustein[]).includes(b) && liste.filter((x) => basisVon(x) === b).length < 20))
  )
}

// Pipettierplan einer seriellen Verdünnung (gerechnet, Rückmeldung vom 07.11.2026: „da könnten wir doch sicher ein paar
// Features hinzufügen“): jede Stufe hat nach dem Mischen das Volumen v. In jede Stufe ab der zweiten kommen v − v/f
// Verdünnungsmittel und v/f aus der Stufe davor; aus der letzten Stufe v/f verwerfen, dann haben alle Stufen
// v − v/f. Mit Stammlösung c₀ (gleiche Einheit wie der Start): die erste Stufe aus c₀ und Verdünnungsmittel.
export type VerduennungsPlan = { uebertrag: number; vorlegen: number; danach: number; stamm: { loesung: number; verduenner: number } | null; stammZuNiedrig: boolean }
export function verduennungsplan(start: number, faktor: number, volumen: number, stamm?: number | null): VerduennungsPlan | null {
  if (!(start > 0) || !(faktor > 1) || !(volumen > 0)) return null
  const uebertrag = volumen / faktor
  const mitStamm = typeof stamm === 'number' && stamm > 0
  const zuNiedrig = mitStamm && stamm < start
  const loesung = mitStamm && !zuNiedrig ? (start * volumen) / stamm : null
  return {
    uebertrag,
    vorlegen: volumen - uebertrag,
    danach: volumen - uebertrag,
    stamm: loesung !== null ? { loesung, verduenner: volumen - loesung } : null,
    stammZuNiedrig: zuNiedrig
  }
}

// Platte: Lage eines Wells (B7 → Zeile 1, Spalte 6)
export function wellPos(name: string): { z: number; s: number } | null {
  const m = /^([A-P])(\d{1,2})$/.exec(name)
  return m ? { z: m[1].charCodeAt(0) - 65, s: Number(m[2]) - 1 } : null
}

// alle Wells im Rechteck zwischen zwei Wells, zeilenweise (A1 → C3: A1 A2 A3 B1 …)
export function bereich(von: string, bis: string, format: PlattenFormat): string[] {
  const a = wellPos(von)
  const b = wellPos(bis)
  if (!a || !b) return []
  const { zeilen, spalten } = PLATTEN[format]
  const aus: string[] = []
  for (let z = Math.min(a.z, b.z); z <= Math.max(a.z, b.z); z++)
    for (let s = Math.min(a.s, b.s); s <= Math.max(a.s, b.s); s++) if (z < zeilen && s < spalten) aus.push(wellName(z, s))
  return aus
}

// Verdünnungsreihe in die Auswahl: jede Zeile von links nach rechts; ist die Auswahl eine einzige Spalte, von oben
// nach unten. Ergebnis: Well → Konzentration (gerechnet)
export function reiheEintragen(auswahl: string[], start: number, faktor: number): Record<string, number> {
  const pos = auswahl.map((w) => ({ w, p: wellPos(w) })).filter((x): x is { w: string; p: { z: number; s: number } } => !!x.p)
  if (!(start > 0) || !(faktor > 1) || !pos.length) return {}
  const eineSpalte = new Set(pos.map((x) => x.p.s)).size === 1
  const gruppen = new Map<number, { w: string; p: { z: number; s: number } }[]>()
  for (const x of pos) {
    const k = eineSpalte ? 0 : x.p.z
    gruppen.set(k, [...(gruppen.get(k) ?? []), x])
  }
  const aus: Record<string, number> = {}
  for (const g of gruppen.values()) {
    g.sort((a, b) => (eineSpalte ? a.p.z - b.p.z : a.p.s - b.p.s))
    g.forEach((x, i) => (aus[x.w] = start / faktor ** i))
  }
  return aus
}

// Replikate: den ausgewählten Block (anzahl − 1)-mal direkt darunter wiederholen; was nicht mehr auf die Platte
// passt, fällt weg (fehlt dann in der Liste). Ergebnis: Paare von → nach
export function replikate(auswahl: string[], anzahl: number, format: PlattenFormat): { von: string; nach: string; nr: number }[] {
  const pos = auswahl.map(wellPos).filter((p): p is { z: number; s: number } => !!p)
  if (!pos.length || !Number.isInteger(anzahl) || anzahl < 2) return []
  const oben = Math.min(...pos.map((p) => p.z))
  const hoehe = Math.max(...pos.map((p) => p.z)) - oben + 1
  const { zeilen } = PLATTEN[format]
  const aus: { von: string; nach: string; nr: number }[] = []
  for (let k = 1; k < anzahl; k++)
    for (const p of pos) {
      const z = p.z + k * hoehe
      if (z < zeilen) aus.push({ von: wellName(p.z, p.s), nach: wellName(z, p.s), nr: k + 1 })
    }
  return aus
}
