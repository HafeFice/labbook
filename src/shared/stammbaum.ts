// Stammbaum der Synthesen: Verbindungen sind Knoten, Reaktionen (Einträge) Pfeile vom Edukt zum Produkt. Eine
// Verbindung erkennt man über ihren Schlüssel (InChIKey-Gerüst), so wird das Produkt eines Eintrags zum Edukt eines
// späteren. Dazu kommen Verweise, die im Eintrag stehen (Feld quelle, Nummer im Stoffnamen). Angeordnet wird in
// Ebenen von links nach rechts (Edukte links, Produkte rechts), jede zusammenhängende Gruppe für sich.
// Rein rechnerisch, ohne Fenster (für die Tests unter Node).
import { molmasse } from './summenformel.ts'

// text: Peptid im Einbuchstabencode, wird statt einer Struktur gezeigt
export type Teil = { schluessel: string; smiles: string; formel?: string; text?: string }
// schritte: je Schema bzw. je Stufe eines mehrstufigen Schemas die Schlüssel der Edukte und Produkte; Pfeile gibt es nur
// innerhalb eines Schritts (ohne: alle Edukte zu allen Produkten); ansatz: Schema dieses Ansatzes. je: Ansatz →
// Schlüssel seiner Ausgangsstoffe und Endprodukte, für jeden Ansatz des Eintrags (leer, wenn zu ihm keine Struktur
// gelesen ist)
type Schritt = { edukte: string[]; produkte: string[]; ansatz?: string }
// nummern: eigene Nummern der Ansätze (ST201_1, seit 10.11.2026) → Ansatz, damit Verweise darauf den Ansatz finden
// tabelle: Produkte aus der Tabelle des Eintrags (Zeilen mit Struktur), mit Ansatz, Produkt-ID, Stufe (ohne: 1) und
// Variante; dazu die Edukte (rolle 'edukt'), die zeigen, woraus ein Produkt in seiner Stufe entstand
export type TabellenTeil = Teil & { ansatz?: string; id?: string; stufe?: number; variante?: string; rolle?: 'edukt' }
export type Reaktion = {
  nr: string
  edukte: Teil[]
  produkte: Teil[]
  schritte?: Schritt[]
  je?: Record<string, Schritt>
  nummern?: Record<string, string>
  tabelle?: TabellenTeil[]
}
// Eintrag nr verwendet ziel (STxxx oder STxxx-A) in seinem Ansatz ansatz; mw: Molmasse aus der Zeile
// stufe: Stufe der Zeile (ohne: 1)
export type Verweis = { nr: string; ziel: string; art: 'quelle' | 'name'; ansatz?: string; mw?: number; stufe?: number }

export type Knoten = {
  id: string
  smiles: string | null // null: Platzhalter für das Produkt eines Eintrags ohne gelesene Struktur
  formel?: string
  text?: string // Peptid im Einbuchstabencode statt Struktur
  erzeugtIn: string[] // Einträge, die diese Verbindung herstellen
  verwendetIn: string[] // Einträge, die sie einsetzen
  x: number
  y: number
  gruppe: number
}
// punkte: Wegpunkte eines Pfeils über mehrere Ebenen (linke Kante der Ebene, Mitte der Linie); der Pfeil läuft dort
// waagerecht über die Breite eines Kastens. ansatz: Eintrag → Ansatz, wenn der Pfeil bei einem Eintrag mit mehreren
// Ansätzen nur aus einem davon kommt (Schild „ST219 E“ statt „ST219“)
export type Kante = { von: string; nach: string; nr: string[]; art: 'struktur' | 'verweis'; punkte?: { x: number; y: number }[]; ansatz?: Record<string, string> }
export type Stammbaum = { knoten: Knoten[]; kanten: Kante[]; breite: number; hoehe: number; gruppen: number }

export const KNOTEN_B = 168
export const KNOTEN_H = 132
const ABSTAND_X = 96
const ABSTAND_Y = 40
const GRUPPEN_ABSTAND = 70
const WEG_ABSTAND = 24 // Platz eines Wegpunkts in seiner Ebene

const nrZahl = (nr: string) => Number(/\d+/.exec(nr)?.[0] ?? 0) + (nr.startsWith('TR') ? 0.5 : 0)

export function baueStammbaum(reaktionen: Reaktion[], verweise: Verweis[] = []): Stammbaum {
  const knoten = new Map<string, Knoten>()
  const neu = (id: string, smiles: string | null, formel?: string, text?: string): Knoten => {
    let k = knoten.get(id)
    if (!k) {
      k = { id, smiles, formel, ...(text ? { text } : {}), erzeugtIn: [], verwendetIn: [], x: 0, y: 0, gruppe: 0 }
      knoten.set(id, k)
    }
    if (!k.formel && formel) k.formel = formel
    return k
  }
  const kanten = new Map<string, Kante>()
  const ausAnsatz = new Map<string, Set<string>>() // Pfeil|Eintrag → Ansätze, aus denen er kommt ('' ganzer Eintrag)
  const kante = (von: string, nach: string, nr: string, art: Kante['art'], ansatz?: string) => {
    if (von === nach) return
    const id = `${von}→${nach}`
    const k = kanten.get(id) ?? { von, nach, nr: [], art }
    if (!k.nr.includes(nr)) k.nr.push(nr)
    if (art === 'struktur') k.art = 'struktur'
    kanten.set(id, k)
    const a = ausAnsatz.get(`${id}|${nr}`) ?? new Set<string>()
    a.add(ansatz ?? '')
    ausAnsatz.set(`${id}|${nr}`, a)
  }
  const produkteVon = new Map<string, string[]>() // Eintrag → Schlüssel seiner Produkte
  const eingesetzt = new Set<string>() // Schlüssel|Eintrag: steht als Edukt im Schema des Eintrags
  const tabelleJe = new Map<string, string[]>() // Eintrag|Ansatz → Produkte aus der Tabelle, die das Schema nicht zeigt
  const tabTeil = new Map<string, TabellenTeil>() // Schlüssel → Produkt aus einer Tabelle (Struktur für den Knoten)
  // Produkt-ID (GROSS) → Produkte mit dieser ID (mehrere Zeilen können dieselbe tragen, z. B. die Nummer des Eintrags)
  const produktNr = new Map<string, { nr: string; schluessel: string[]; ansatz?: string }>()
  const ansaetzeVon = new Map<string, Set<string>>() // Eintrag → seine Ansätze (aus je und aus der Tabelle)
  for (const r of reaktionen) {
    for (const p of r.produkte) {
      const k = neu(p.schluessel, p.smiles, p.formel, p.text)
      if (!k.erzeugtIn.includes(r.nr)) k.erzeugtIn.push(r.nr)
      produkteVon.set(r.nr, [...new Set([...(produkteVon.get(r.nr) ?? []), p.schluessel])])
    }
    for (const e of r.edukte) {
      const k = neu(e.schluessel, e.smiles, e.formel)
      if (!k.verwendetIn.includes(r.nr)) k.verwendetIn.push(r.nr)
      eingesetzt.add(`${e.schluessel}|${r.nr}`)
    }
    // genau eine Zwischenstufe (zweistufiges Schema A → B → C, als ein Schritt gelesen): A zeigt nur auf B, nicht auch
    // direkt auf C. Bei mehreren ist ihre Reihenfolge aus den Listen nicht bekannt, dann bleiben alle Pfeile.
    for (const s of r.schritte ?? [{ edukte: r.edukte.map((e) => e.schluessel), produkte: r.produkte.map((p) => p.schluessel) }]) {
      const zwischen = s.edukte.filter((e) => s.produkte.includes(e))
      const ueber = zwischen.length === 1 ? zwischen[0] : null
      for (const e of s.edukte) {
        for (const p of s.produkte) {
          if (ueber && e !== ueber && p !== ueber) continue
          kante(e, p, r.nr, 'struktur', s.ansatz)
        }
      }
    }
    // Produkte aus der Tabelle, die das Schema nicht zeigt, z. B. die übrigen Varianten eines Screenings, von dem nur
    // eine gezeichnet ist (Rückmeldung vom 23.11.2026: die Ansätze wurden in der Übersicht nicht aufgefächert), oder
    // eine Zwischenstufe, die das Schema in einem Pfeil überspringt. Pfeile kommen von den Edukten ihrer Stufe (und
    // Variante) aus der Tabelle, die schon im Stammbaum stehen; sonst steht das Produkt neben dem gezeichneten
    // Endprodukt seines Ansatzes, mit Pfeilen von denselben Stoffen. Ohne Schema kommen die Produkte nur über Verweise
    // in den Stammbaum (mit Struktur statt eines Platzhalters).
    const ansaetze = new Set([...Object.keys(r.je ?? {}), ...(r.tabelle ?? []).flatMap((p) => (p.ansatz && p.rolle !== 'edukt' ? [p.ansatz] : []))])
    if (ansaetze.size) ansaetzeVon.set(r.nr, ansaetze)
    const imSchema = new Set([...r.produkte, ...r.edukte].map((x) => x.schluessel))
    const zugeordnet = (r.schritte ?? []).some((s) => s.ansatz)
    const alsEdukt = new Set((r.schritte ?? []).flatMap((s) => s.edukte))
    const edukteT = (r.tabelle ?? []).filter((p) => p.rolle === 'edukt')
    const vorhanden = new Set(imSchema) // Schema und schon gestellte Produkte der Tabelle (frühere Stufen)
    for (const p of (r.tabelle ?? []).filter((x) => x.rolle !== 'edukt').sort((a, b) => (a.stufe ?? 1) - (b.stufe ?? 1))) {
      if (p.id) {
        const alt = produktNr.get(p.id.toUpperCase())
        if (alt) {
          if (!alt.schluessel.includes(p.schluessel)) alt.schluessel.push(p.schluessel)
        } else produktNr.set(p.id.toUpperCase(), { nr: r.nr, schluessel: [p.schluessel], ...(p.ansatz ? { ansatz: p.ansatz } : {}) })
      }
      if (!tabTeil.has(p.schluessel)) tabTeil.set(p.schluessel, p)
      if (imSchema.has(p.schluessel)) continue
      const sj = `${r.nr}|${p.ansatz ?? ''}`
      tabelleJe.set(sj, [...new Set([...(tabelleJe.get(sj) ?? []), p.schluessel])])
      if (!imSchema.size) continue
      const ansatz = zugeordnet ? p.ansatz : undefined
      const ende =
        ansatz !== undefined && r.je?.[ansatz]?.produkte.length ? r.je[ansatz].produkte : r.produkte.map((x) => x.schluessel).filter((x) => !alsEdukt.has(x))
      const ausDem = (id: string) => {
        const a = ausAnsatz.get(`${id}|${r.nr}`)
        return !!a && (ansatz === undefined || a.has(ansatz) || a.has(''))
      }
      const ausStufe = edukteT.filter(
        (e) =>
          (e.ansatz ?? '') === (p.ansatz ?? '') &&
          (e.stufe ?? 1) === (p.stufe ?? 1) &&
          (!e.variante || !p.variante || e.variante === p.variante) &&
          e.schluessel !== p.schluessel &&
          vorhanden.has(e.schluessel)
      )
      const von = ausStufe.length
        ? [...new Set(ausStufe.map((e) => e.schluessel))]
        : [...new Set([...kanten.values()].filter((k) => ende.includes(k.nach) && k.nr.includes(r.nr) && ausDem(`${k.von}→${k.nach}`)).map((k) => k.von))]
      vorhanden.add(p.schluessel)
      const kp = neu(p.schluessel, p.smiles, p.formel)
      if (!kp.erzeugtIn.includes(r.nr)) kp.erzeugtIn.push(r.nr)
      produkteVon.set(r.nr, [...new Set([...(produkteVon.get(r.nr) ?? []), p.schluessel])])
      for (const e of von) kante(e, p.schluessel, r.nr, 'struktur', ansatz)
    }
  }
  // Verweise: Eintrag nr setzt das Produkt von ziel ein. Ohne gelesene Struktur stehen die Einträge als Platzhalter da.
  // Ziel ist die Nummer eines bekannten Eintrags (auch frei gewählte wie STY_001) oder sonst STxxx/TRxxx
  const bekannt = [...new Set([...reaktionen.map((r) => r.nr), ...verweise.map((v) => v.nr)])]
  const nrVon = (ziel: string) => {
    const z = ziel.toUpperCase()
    // genau die Nummer, sonst die längste bekannte, an die mit - _ oder . etwas anschließt (ST201-B, ST201_1)
    const genau = bekannt.find((n) => z === n.toUpperCase())
    if (genau) return genau
    const vorn = bekannt.filter((n) => z.startsWith(n.toUpperCase()) && '-_.'.includes(z.charAt(n.length))).sort((a, b) => b.length - a.length)[0]
    return vorn ?? /^((?:ST|TR|NR)\d{3})/.exec(ziel)?.[1]
  }
  // Ansatz zu einem Zusatz wie -B, -A1 oder -A-2 (nur Ansätze, die der Eintrag hat; -M einer Screening-Variante nicht)
  const jeVon = new Map(reaktionen.filter((r) => r.je).map((r) => [r.nr, r.je!]))
  const nummernVon = new Map(reaktionen.filter((r) => r.nummern).map((r) => [r.nr, r.nummern!]))
  const ansatzIn = (nr: string, zusatz: string, ziel = '') => {
    // eigene Nummer des Ansatzes (ST201_1, auch mit angehängtem -2): die längste, die der Verweis nennt
    const eigene = nummernVon.get(nr)
    const zu = ziel.toUpperCase()
    const eigen = eigene && Object.keys(eigene).filter((k) => zu === k || (zu.startsWith(k) && /[0-9-]/.test(zu.charAt(k.length)))).sort((a, b) => b.length - a.length)[0]
    if (eigen) return eigene[eigen]
    const z = zusatz.toUpperCase()
    return [...(ansaetzeVon.get(nr) ?? [])]
      .sort((a, b) => b.length - a.length)
      .find((a) => z.startsWith(a.toUpperCase()) && (z.length === a.length || /[0-9-]/.test(z[a.length])))
  }
  // Produkte eines Ansatzes (aus dem Schema und aus der Tabelle), Platzhalter für einen Ansatz ohne Struktur, sonst alle
  // Produkte des Eintrags
  const produkteAus = (nr: string, ansatz: string | undefined) => {
    const je = jeVon.get(nr)
    const tab = ansatz !== undefined ? (tabelleJe.get(`${nr}|${ansatz}`) ?? []) : []
    if (je && ansatz !== undefined && ansatz in je) {
      const alle = [...new Set([...je[ansatz].produkte, ...tab])]
      return alle.length ? alle : [`nr:${nr}-${ansatz}`]
    }
    if (tab.length) return tab
    const alle = produkteVon.get(nr) ?? [...new Set([...tabelleJe].filter(([k]) => k.startsWith(`${nr}|`)).flatMap(([, v]) => v))]
    return alle.length ? alle : [`nr:${nr}`]
  }
  const reaktionVon = new Map(reaktionen.map((r) => [r.nr, r]))
  // Verweis auf eine Produkt-ID aus der Tabelle (quelle: ST201-B1): genau dieses Produkt
  const ziele = verweise.flatMap((v) => {
    const zielNr = nrVon(v.ziel)
    if (!zielNr || zielNr === v.nr) return []
    const pr = produktNr.get(v.ziel.trim().toUpperCase().replace(/\s+/g, '-'))
    if (pr && pr.nr === zielNr) return [{ v, zielNr, zielAnsatz: pr.ansatz ?? ansatzIn(zielNr, v.ziel.slice(zielNr.length + 1), v.ziel), zielProdukt: pr.schluessel }]
    return [{ v, zielNr, zielAnsatz: ansatzIn(zielNr, v.ziel.slice(zielNr.length + 1), v.ziel), zielProdukt: undefined as string[] | undefined }]
  })
  // Produkt ohne lesbare Struktur (z. B. allgemein mit R gezeichnet): steht unter den Edukten des Eintrags, der es
  // einsetzt, genau eine Verbindung mit der Molmasse aus der Zeile mit quelle (±0,05), dann ist sie es, auch für die
  // übrigen Verweise darauf. Pfeil von den Ausgangsstoffen des Quell-Ansatzes dorthin, gestrichelt wie ein Verweis.
  const gefunden = new Map<string, string>() // Eintrag|Ansatz → Schlüssel
  for (const { v, zielNr, zielAnsatz, zielProdukt } of ziele) {
    const von = zielProdukt ?? produkteAus(zielNr, zielAnsatz)
    if (von.length !== 1 || !von[0].startsWith('nr:') || !v.mw || gefunden.has(`${zielNr}|${zielAnsatz ?? ''}`)) continue
    const passend = (reaktionVon.get(v.nr)?.edukte ?? []).filter((e) => {
      const m = e.formel ? molmasse(e.formel) : null
      return m !== null && Math.abs(m - v.mw!) <= 0.05
    })
    if (passend.length !== 1) continue
    const p = passend[0].schluessel
    gefunden.set(`${zielNr}|${zielAnsatz ?? ''}`, p)
    const kp = knoten.get(p)!
    if (!kp.erzeugtIn.includes(zielNr)) kp.erzeugtIn.push(zielNr)
    const quelle = jeVon.get(zielNr)
    const edukte = zielAnsatz && quelle?.[zielAnsatz] ? quelle[zielAnsatz].edukte : (reaktionVon.get(zielNr)?.edukte ?? []).map((e) => e.schluessel)
    for (const e of edukte) if (!kanten.has(`${e}→${p}`)) kante(e, p, zielNr, 'verweis', zielAnsatz)
  }
  // Knoten zu einem Schlüssel: Produkte aus einer Tabelle mit ihrer Struktur, sonst ein Platzhalter
  const knotenZu = (id: string) => knoten.get(id) ?? neu(id, tabTeil.get(id)?.smiles ?? null, tabTeil.get(id)?.formel)
  for (const { v, zielNr, zielAnsatz, zielProdukt } of ziele) {
    const g = gefunden.get(`${zielNr}|${zielAnsatz ?? ''}`)
    let von = zielProdukt ?? (g ? [g] : produkteAus(zielNr, zielAnsatz))
    // Ein Verweis meint einen Stoff: bei mehreren Kandidaten die mit der Molmasse der Zeile (±0,05), wenn es solche gibt;
    // steht einer davon schon als Edukt im Schema, ist er es, und der Pfeil ist da (sonst kamen gestrichelte Pfeile von
    // allen übrigen Produkten des Eintrags dazu)
    if (von.length > 1 && v.mw) {
      const passend = von.filter((a) => {
        const f = knoten.get(a)?.formel ?? tabTeil.get(a)?.formel
        const m = f ? molmasse(f) : null
        return m !== null && Math.abs(m - v.mw!) <= 0.05
      })
      if (passend.length) von = passend
    }
    if (von.some((a) => eingesetzt.has(`${a}|${v.nr}`))) continue
    let nach = produkteAus(v.nr, v.ansatz)
    // Der Stoff steht nicht als Edukt im Schema (z. B. über dem Pfeil): der Pfeil geht zu dem, was die anderen Edukte
    // seiner Stufe laut Schema in diesem Eintrag ergeben, nicht zu allen Produkten des Ansatzes (sonst zeigte er auch auf
    // die Produkte späterer Stufen)
    if (v.ansatz !== undefined) {
      const mit = (reaktionVon.get(v.nr)?.tabelle ?? []).filter((e) => e.rolle === 'edukt' && e.ansatz === v.ansatz && (e.stufe ?? 1) === (v.stufe ?? 1) && !von.includes(e.schluessel))
      const ziel = [...new Set(mit.flatMap((e) => [...kanten.values()].filter((k) => k.von === e.schluessel && k.art === 'struktur' && k.nr.includes(v.nr)).map((k) => k.nach)))].filter((x) => !von.includes(x))
      if (ziel.length) nach = ziel
    }
    for (const a of von) {
      if (eingesetzt.has(`${a}|${v.nr}`)) continue // steht schon als Edukt im Schema, der Pfeil ist da
      const ka = knotenZu(a)
      if (!ka.erzeugtIn.includes(zielNr)) ka.erzeugtIn.push(zielNr)
      if (!ka.verwendetIn.includes(v.nr)) ka.verwendetIn.push(v.nr)
      for (const b of nach) {
        const kb = knotenZu(b)
        if (!kb.erzeugtIn.includes(v.nr)) kb.erzeugtIn.push(v.nr)
        // auch wenn es den Pfeil schon gibt (ein anderer Eintrag macht dasselbe): dieser Eintrag gehört mit aufs Schild
        kante(a, b, v.nr, 'verweis', v.ansatz)
      }
    }
  }
  for (const k of knoten.values()) {
    k.erzeugtIn.sort((a, b) => nrZahl(a) - nrZahl(b))
    k.verwendetIn.sort((a, b) => nrZahl(a) - nrZahl(b))
  }
  // Pfeil aus genau einem Ansatz eines Eintrags mit mehreren (z. B. eine Testreaktion in Ansatz E): dieser Ansatz
  for (const k of kanten.values()) {
    for (const nr of k.nr) {
      const a = [...(ausAnsatz.get(`${k.von}→${k.nach}|${nr}`) ?? [])]
      if (a.length === 1 && a[0] && (ansaetzeVon.get(nr)?.size ?? 0) > 1) k.ansatz = { ...k.ansatz, [nr]: a[0] }
    }
  }
  return ordne([...knoten.values()], [...kanten.values()])
}

// erste Erwähnung (für eine ruhige Reihenfolge: ältere Synthesen oben bzw. links)
function erstesAuftreten(k: Knoten): number {
  return Math.min(...[...k.erzeugtIn, ...k.verwendetIn].map(nrZahl), 1e9)
}

function ordne(knoten: Knoten[], kanten: Kante[]): Stammbaum {
  const nachbarn = new Map<string, string[]>(knoten.map((k) => [k.id, []]))
  for (const k of kanten) {
    nachbarn.get(k.von)!.push(k.nach)
    nachbarn.get(k.nach)!.push(k.von)
  }
  // zusammenhängende Gruppen (ohne Richtung)
  const gruppeVon = new Map<string, number>()
  const gruppen: Knoten[][] = []
  const nachId = new Map(knoten.map((k) => [k.id, k]))
  const pos = new Map(knoten.map((k, i) => [k.id, i]))
  for (const k of [...knoten].sort((a, b) => erstesAuftreten(a) - erstesAuftreten(b))) {
    if (gruppeVon.has(k.id)) continue
    const g: Knoten[] = []
    const stapel = [k.id]
    gruppeVon.set(k.id, gruppen.length)
    while (stapel.length) {
      const id = stapel.pop()!
      g.push(nachId.get(id)!)
      for (const n of nachbarn.get(id)!) {
        if (!gruppeVon.has(n)) {
          gruppeVon.set(n, gruppen.length)
          stapel.push(n)
        }
      }
    }
    // bei gleichem Alter in der Reihenfolge, in der die Verbindungen im Laborbuch vorkommen (Varianten A, B, C, D von
    // oben nach unten; die Suche oben über den Stapel drehte sie um)
    g.sort((a, b) => pos.get(a.id)! - pos.get(b.id)!)
    gruppen.push(g)
  }
  const kantenVon = gruppen.map(() => [] as Kante[])
  for (const k of kanten) kantenVon[gruppeVon.get(k.von)!].push(k)
  // große Gruppen zuerst, bei gleicher Größe die ältere
  const reihenfolge = gruppen
    .map((g, i) => ({ g, i }))
    .sort((a, b) => b.g.length - a.g.length || Math.min(...a.g.map(erstesAuftreten)) - Math.min(...b.g.map(erstesAuftreten)))
  // Gruppen in Reihen nebeneinander wie in einem Regal (große zuerst), damit das Ganze eher breit als hoch ist
  const masse = reihenfolge.map(({ g, i }) => ordneGruppe(g, kantenVon[i]))
  const flaeche = masse.reduce((a, m) => a + (m.b + GRUPPEN_ABSTAND) * (m.h + GRUPPEN_ABSTAND), 0)
  const ziel = Math.max(...masse.map((m) => m.b), Math.sqrt(flaeche * 1.6))
  let x = 0
  let y = 0
  let reiheH = 0
  let breite = 0
  reihenfolge.forEach(({ g, i }, gi) => {
    const m = masse[gi]
    if (x > 0 && x + m.b > ziel) {
      x = 0
      y += reiheH + GRUPPEN_ABSTAND
      reiheH = 0
    }
    for (const k of g) {
      k.x += x
      k.y += y
      k.gruppe = gi
    }
    for (const k of kantenVon[i]) for (const p of k.punkte ?? []) ((p.x += x), (p.y += y))
    x += m.b + GRUPPEN_ABSTAND
    reiheH = Math.max(reiheH, m.h)
    breite = Math.max(breite, x - GRUPPEN_ABSTAND)
  })
  return { knoten, kanten, breite, hoehe: y + reiheH, gruppen: gruppen.length }
}

// Gewichtete Ausgleichung mit Mindestabständen: y[i+1] − y[i] ≥ d[i] und Σ w·(y − z)² so klein wie möglich (Blöcke
// zusammenlegen, solange einer über seinem Nachfolger liegen will)
function ausgleich(z: number[], w: number[], d: number[]): number[] {
  const o = [0]
  for (let i = 1; i < z.length; i++) o.push(o[i - 1] + d[i - 1])
  const bloecke: { m: number; w: number; n: number }[] = []
  z.forEach((zi, i) => {
    let b = { m: zi - o[i], w: w[i], n: 1 }
    while (bloecke.length && bloecke[bloecke.length - 1].m > b.m) {
      const a = bloecke.pop()!
      b = { m: (a.m * a.w + b.m * b.w) / (a.w + b.w), w: a.w + b.w, n: a.n + b.n }
    }
    bloecke.push(b)
  })
  const y: number[] = []
  for (const b of bloecke) for (let k = 0; k < b.n; k++) y.push(b.m + o[y.length])
  return y
}

// Eine Gruppe in Ebenen von links nach rechts (Edukte links, Produkte rechts). Pfeile über mehrere Ebenen laufen über
// Wegpunkte, die in jeder Ebene dazwischen einen schmalen Platz bekommen (sonst gingen sie quer durch andere Kästen,
// Rückmeldung vom 30.10.2026); die Reihenfolge in den Ebenen wird gegen Kreuzungen sortiert und die Höhe so
// gewählt, dass Pfeile möglichst waagerecht laufen. Setzt x, y der Knoten und die Wegpunkte der Kanten.
function ordneGruppe(g: Knoten[], kanten: Kante[]): { b: number; h: number } {
  const nach = new Map<string, string[]>(g.map((k) => [k.id, []]))
  const vor = new Map<string, string[]>(g.map((k) => [k.id, []]))
  for (const k of kanten) {
    nach.get(k.von)!.push(k.nach)
    vor.get(k.nach)!.push(k.von)
  }
  const reihe = [...g].sort((a, b) => erstesAuftreten(a) - erstesAuftreten(b))
  // Kreise (z. B. Schützen und wieder Entschützen) brechen: Rückwärtskanten aus der Tiefensuche zählen nicht
  const zustand = new Map<string, 0 | 1 | 2>()
  const rueck = new Set<string>()
  const tiefe = (id: string) => {
    zustand.set(id, 1)
    for (const n of nach.get(id)!) {
      const z = zustand.get(n) ?? 0
      if (z === 1) rueck.add(`${id}→${n}`)
      else if (z === 0) tiefe(n)
    }
    zustand.set(id, 2)
  }
  for (const k of reihe) if (!zustand.get(k.id)) tiefe(k.id)
  const vorw = (id: string) => vor.get(id)!.filter((v) => !rueck.has(`${v}→${id}`))
  const nachw = (id: string) => nach.get(id)!.filter((n) => !rueck.has(`${id}→${n}`))
  // Ebene: längster Weg von den Ausgangsstoffen
  const ebene = new Map<string, number>()
  const rechne = (id: string): number => {
    const e = ebene.get(id)
    if (e !== undefined) return e
    ebene.set(id, 0)
    const w = Math.max(0, ...vorw(id).map((v) => rechne(v) + 1))
    ebene.set(id, w)
    return w
  }
  for (const k of g) rechne(k.id)
  // Ausgleichen: Wer mehr Pfeile hinaus als hinein hat, rückt direkt vor seine erste Verwendung (Ausgangsstoffe nicht
  // ganz links), wer mehr hinein hat, direkt hinter sein letztes Edukt; das kürzt die Pfeile insgesamt
  for (let runde = 0; runde < 20; runde++) {
    let anders = false
    for (const k of reihe) {
      const v = vorw(k.id)
      const n = nachw(k.id)
      if (v.length === n.length) continue
      const lo = v.length ? Math.max(...v.map((x) => ebene.get(x)!)) + 1 : 0
      const hi = n.length ? Math.min(...n.map((x) => ebene.get(x)!)) - 1 : lo
      const e = n.length > v.length ? hi : lo
      if (e !== ebene.get(k.id) && e >= lo && e <= hi) {
        ebene.set(k.id, e)
        anders = true
      }
    }
    if (!anders) break
  }
  const kleinste = Math.min(...g.map((k) => ebene.get(k.id)!))
  for (const k of g) ebene.set(k.id, ebene.get(k.id)! - kleinste)
  const anzahl = Math.max(...g.map((k) => ebene.get(k.id)!)) + 1

  // Ebenen mit Wegpunkten für lange Pfeile; echt: Kasten, sonst Wegpunkt
  const echt = new Set(g.map((k) => k.id))
  const oben = new Map<string, string[]>() // Nachbarn eine Ebene weiter links
  const unten = new Map<string, string[]>() // eine Ebene weiter rechts
  const schichten: string[][] = Array.from({ length: anzahl }, () => [])
  const stelle = (id: string, e: number) => {
    schichten[e].push(id)
    oben.set(id, [])
    unten.set(id, [])
  }
  for (const k of reihe) stelle(k.id, ebene.get(k.id)!)
  const verbinde = (a: string, b: string) => {
    unten.get(a)!.push(b)
    oben.get(b)!.push(a)
  }
  const wege = new Map<Kante, string[]>()
  let zaehler = 0
  const knotenVon = new Map(g.map((k) => [k.id, k]))
  for (const k of [...kanten].sort((a, b) => erstesAuftreten(knotenVon.get(a.von)!) - erstesAuftreten(knotenVon.get(b.von)!))) {
    if (rueck.has(`${k.von}→${k.nach}`)) continue
    const a = ebene.get(k.von)!
    const b = ebene.get(k.nach)!
    if (b <= a) continue
    const weg: string[] = []
    let davor = k.von
    for (let e = a + 1; e < b; e++) {
      const id = `\u0000${zaehler++}`
      stelle(id, e)
      verbinde(davor, id)
      weg.push(id)
      davor = id
    }
    verbinde(davor, k.nach)
    wege.set(k, weg)
    weg.forEach((id, i) => ebene.set(id, a + 1 + i))
  }

  // Reihenfolge in jeder Ebene: abwechselnd nach dem Mittel der Nachbarn links bzw. rechts sortieren, dann benachbarte
  // tauschen, solange das Kreuzungen spart; die beste Runde gilt
  const platz = new Map<string, number>()
  const merke = () => schichten.forEach((s) => s.forEach((id, i) => platz.set(id, i)))
  merke()
  const kreuzungen = () => {
    let c = 0
    for (let e = 0; e + 1 < anzahl; e++) {
      const paare: [number, number][] = []
      for (const id of schichten[e]) for (const n of unten.get(id)!) paare.push([platz.get(id)!, platz.get(n)!])
      for (let i = 0; i < paare.length; i++) for (let j = i + 1; j < paare.length; j++) if ((paare[i][0] - paare[j][0]) * (paare[i][1] - paare[j][1]) < 0) c++
    }
    return c
  }
  const sortiere = (e: number, nb: Map<string, string[]>) => {
    const s = schichten[e]
    const wert = (id: string) => nb.get(id)!.reduce((a, n) => a + platz.get(n)!, 0) / nb.get(id)!.length
    const mit = s.filter((id) => nb.get(id)!.length).sort((a, b) => wert(a) - wert(b))
    let j = 0
    schichten[e] = s.map((id) => (nb.get(id)!.length ? mit[j++] : id))
    schichten[e].forEach((id, i) => platz.set(id, i))
  }
  // Kreuzungen der Pfeile von u und v, wenn u vor v steht
  const paar = (u: string, v: string) => {
    let c = 0
    for (const nb of [oben, unten]) for (const a of nb.get(u)!) for (const b of nb.get(v)!) if (platz.get(a)! > platz.get(b)!) c++
    return c
  }
  const tausche = () => {
    for (let runde = 0, besser = true; besser && runde < 12; runde++) {
      besser = false
      for (const s of schichten)
        for (let i = 0; i + 1 < s.length; i++)
          if (paar(s[i], s[i + 1]) > paar(s[i + 1], s[i])) {
            ;[s[i], s[i + 1]] = [s[i + 1], s[i]]
            platz.set(s[i], i)
            platz.set(s[i + 1], i + 1)
            besser = true
          }
    }
  }
  let beste = schichten.map((s) => [...s])
  let wenigste = kreuzungen()
  for (let runde = 0; runde < 24 && wenigste > 0; runde++) {
    if (runde % 2 === 0) for (let e = 1; e < anzahl; e++) sortiere(e, oben)
    else for (let e = anzahl - 2; e >= 0; e--) sortiere(e, unten)
    tausche()
    const c = kreuzungen()
    if (c < wenigste) {
      wenigste = c
      beste = schichten.map((s) => [...s])
    }
  }
  beste.forEach((s, e) => (schichten[e] = s))
  merke()

  // Höhe: jeder Kasten bzw. Wegpunkt zum gewichteten Mittel seiner Nachbarn, ohne Überlappung (Wegpunkte brauchen
  // nur einen schmalen Platz); Stücke langer Pfeile zählen mehr, damit sie gerade laufen. Abwechselnd Ebene für Ebene,
  // bis es sich kaum noch ändert
  const halb = (id: string) => (echt.has(id) ? (KNOTEN_H + ABSTAND_Y) / 2 : WEG_ABSTAND / 2)
  const gewicht = (a: string, b: string) => [1, 2, 8][Number(!echt.has(a)) + Number(!echt.has(b))]
  const yVon = new Map<string, number>()
  for (const s of schichten) {
    let y = 0
    s.forEach((id, i) => {
      if (i) y += halb(s[i - 1]) + halb(id)
      yVon.set(id, y)
    })
    s.forEach((id) => yVon.set(id, yVon.get(id)! - y / 2))
  }
  for (let runde = 0; runde < 80; runde++) {
    for (const s of runde % 2 ? [...schichten].reverse() : schichten) {
      if (!s.length) continue
      const z: number[] = []
      const w: number[] = []
      for (const id of s) {
        let summe = 0
        let gw = 0
        for (const n of [...oben.get(id)!, ...unten.get(id)!]) {
          const x = gewicht(id, n)
          summe += x * yVon.get(n)!
          gw += x
        }
        z.push(gw ? summe / gw : yVon.get(id)!)
        w.push(gw || 0.1)
      }
      const y = ausgleich(
        z,
        w,
        s.slice(1).map((id, i) => halb(s[i]) + halb(id))
      )
      s.forEach((id, i) => yVon.set(id, y[i]))
    }
  }

  // Lage: x nach Ebene, der Abstand zur nächsten Ebene wächst mit der Zahl der Pfeile dazwischen (sonst liegen Linien
  // und Nummern übereinander, wenn ein Stoff zu vielen Produkten führt)
  const pfeileNach = Array.from({ length: anzahl }, () => 0)
  for (const s of schichten) for (const id of s) pfeileNach[ebene.get(id)!] += unten.get(id)!.length
  const spalteX: number[] = []
  for (let e = 0, x = 0; e < anzahl; e++) {
    spalteX.push(x)
    x += KNOTEN_B + ABSTAND_X + Math.min(220, Math.max(0, pfeileNach[e] - 3) * 12)
  }
  const oberkante = Math.min(...[...yVon].map(([id, y]) => y - (echt.has(id) ? KNOTEN_H / 2 : WEG_ABSTAND / 2)))
  let h = 0
  for (const k of g) {
    k.x = spalteX[ebene.get(k.id)!]
    k.y = yVon.get(k.id)! - KNOTEN_H / 2 - oberkante
    h = Math.max(h, k.y + KNOTEN_H)
  }
  for (const [k, weg] of wege) {
    if (weg.length) k.punkte = weg.map((id) => ({ x: spalteX[ebene.get(id)!], y: yVon.get(id)! - oberkante }))
    else delete k.punkte
  }
  return { b: spalteX[anzahl - 1] + KNOTEN_B, h }
}

// Teile einer Reaktions-SMILES "A.B>C>D.E": Edukte, Mittel über dem Pfeil, Produkte
export function teileReaktion(smiles: string): { edukte: string[]; produkte: string[] } | null {
  const teile = smiles.split(' ')[0].split('>')
  if (teile.length !== 3) return null
  const zerlege = (t: string) => t.split('.').map((x) => x.trim()).filter(Boolean)
  return { edukte: zerlege(teile[0]), produkte: zerlege(teile[2]) }
}

// Ausweg für Schemata, deren Reaktions-SMILES Indigo nicht schreiben kann: Beschriftungen wie „Toluol↵80 °C“ stehen
// dort als Pseudoatome im Bild, und Zeilenumbrüche darin lässt der SMILES-Export nicht zu. Dann wird das Schema als
// KET (JSON von Ketcher) gelesen und hier selbst zerlegt: links vom ersten Pfeil Edukte, rechts vom letzten Produkte,
// dazwischen Zwischenstufen (beides); was über oder unter einem Pfeil steht, gilt wie bei Indigo als Mittel und zählt
// nicht. Teile mit Text oder R-Resten statt Elementen fallen weg. Ergebnis: je Struktur ein eigenes kleines KET, das
// Indigo dann einzeln als SMILES schreibt. Nur Pfeile von links nach rechts (so sind die Schemata gezeichnet); bei
// anderen wird nicht geraten.
// Bei mehreren Pfeilen in einer Reihe (A → B → C) dazu stufen: die Strukturen vor dem ersten Pfeil, zwischen je zwei
// Pfeilen und hinter dem letzten, in dieser Reihenfolge. Damit wird daraus eine Kette, auch wenn Indigos
// Reaktions-SMILES die Zwischenstufe nur als Produkt kennt. Bei Pfeilen in mehreren Reihen keine stufen.
const ELEMENTE = new Set(
  ('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo ' +
    'Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl ' +
    'Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr').split(' ')
)
type KetAtom = { label?: string; type?: string; location?: number[] }
type KetPunkt = { x: number; y: number }
export function teileKet(ket: string): { edukte: string[]; produkte: string[]; stufen?: string[][] } | null {
  let k: Record<string, { type?: string; atoms?: KetAtom[]; nodes?: { $ref?: string; type?: string; data?: { pos?: KetPunkt[] } }[] }>
  try {
    k = JSON.parse(ket)
  } catch {
    return null
  }
  const knoten = k.root?.nodes ?? []
  const pfeile = knoten.filter((n) => n.type === 'arrow' && n.data?.pos?.length === 2).map((n) => n.data!.pos!)
  if (!pfeile.length || pfeile.some(([a, b]) => b.x - a.x <= Math.abs(b.y - a.y))) return null
  const anfang = Math.min(...pfeile.map(([a]) => a.x))
  const ende = Math.max(...pfeile.map(([, b]) => b.x))
  const edukte: string[] = []
  const produkte: string[] = []
  const reihe = pfeile.length > 1 && Math.max(...pfeile.map(([a]) => a.y)) - Math.min(...pfeile.map(([a]) => a.y)) < 2
  const stufen: string[][] = Array.from({ length: pfeile.length + 1 }, () => [])
  for (const n of knoten) {
    const m = n.$ref ? k[n.$ref] : undefined
    if (!m || m.type !== 'molecule' || !m.atoms?.length) continue
    if (m.atoms.some((a) => (a.type && a.type !== 'atom') || !ELEMENTE.has(a.label ?? ''))) continue
    const x = m.atoms.reduce((s, a) => s + (a.location?.[0] ?? 0), 0) / m.atoms.length
    if (pfeile.some(([a, b]) => x >= a.x && x <= b.x)) continue // über oder unter dem Pfeil
    const einzeln = JSON.stringify({ root: { nodes: [{ $ref: 'mol0' }] }, mol0: m })
    if (x < ende) edukte.push(einzeln) // vor dem letzten Pfeil
    if (x > anfang) produkte.push(einzeln) // hinter dem ersten Pfeil
    stufen[pfeile.filter(([, b]) => b.x < x).length].push(einzeln)
  }
  if (!edukte.length && !produkte.length) return null
  return reihe && stufen.every((s) => s.length) ? { edukte, produkte, stufen } : { edukte, produkte }
}

// grobe Größe aus der SMILES (schwere Atome); kleine Teile wie Salze oder Wasser zählen nicht als Verbindung
export function schwereAtome(smiles: string): number {
  return (smiles.match(/Cl|Br|\[[^\]]+\]|[BCNOSPFI]|[cnosp]/g) ?? []).filter((a) => !/^\[H\]$|^\[2H\]$/.test(a)).length
}

// Schema lesen, indem man jedem Pfeil folgt (seit 24.11.2026). Der Leser oben (teileKet) ordnet Strukturen nur nach
// ihrer Lage links oder rechts der Pfeile ein; bei mehreren Reihen untereinander zeigte dann jedes Edukt auf jedes
// Produkt, die Legende der Varianten unter einem Schema stand als Edukt, Zwischenstufe und Produkt im Stammbaum, und
// Ketten über mehrere Reihen oder mit senkrechten Pfeilen wurden gar nicht als Kette gelesen (Prüfung der
// Strukturierung des Stammbaums, Auftrag vom 23.11.2026, an 163 Zeichnungen).
// Je Pfeil: Edukte sind die Strukturen hinter seinem Anfang, Produkte die vor seiner Spitze, jeweils auf seiner Achse
// (geht die Achse durch keine Struktur, die nächstgelegenen knapp daneben, mit allem, was dort gestapelt steht) und nur
// bis zum nächsten Pfeil derselben Reihe. Was über oder unter dem Schaft steht, ist ein Mittel und zählt nicht. Zwei
// Pfeile direkt hintereinander ohne Struktur dazwischen sind ein Schritt. Reihen ohne eigenen Pfeil sind parallele
// Reihen (Analoga A, B, C untereinander), wenn ihre Strukturen in den Spalten der Pfeilreihe stehen und ähnlich groß
// sind; sie bekommen die Schritte der Pfeilreihe, jede Reihe für sich. Alles andere (Legenden, Beschriftungen) zählt
// nicht. Ergebnis: je Schritt die Strukturen als eigenes kleines KET; pfeile: Zahl der Pfeile.
type PfeilMol = { n: number; x0: number; x1: number; y0: number; y1: number; cx: number; cy: number; einzeln: string }
export function folgePfeilen(ket: string): { schritte: { edukte: string[]; produkte: string[] }[]; pfeile: number } | null {
  let k: Record<string, { type?: string; atoms?: KetAtom[]; bonds?: { atoms?: number[] }[]; nodes?: { $ref?: string; type?: string; data?: { pos?: KetPunkt[] } }[] }>
  try {
    k = JSON.parse(ket)
  } catch {
    return null
  }
  const knoten = k.root?.nodes ?? []
  const pfeile = knoten
    .filter((n) => n.type === 'arrow' && n.data?.pos?.length === 2)
    .map((n) => ({ a: n.data!.pos![0], b: n.data!.pos![1] }))
    .filter((p) => Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) > 1e-6)
  if (!pfeile.length) return null
  const mole: PfeilMol[] = []
  const laengen: number[] = []
  for (const n of knoten) {
    const m = n.$ref ? k[n.$ref] : undefined
    if (!m || m.type !== 'molecule' || !m.atoms?.length) continue
    for (const b of m.bonds ?? []) {
      const p = m.atoms[b.atoms?.[0] ?? -1]?.location
      const q = m.atoms[b.atoms?.[1] ?? -1]?.location
      if (p && q) laengen.push(Math.hypot(p[0] - q[0], p[1] - q[1]))
    }
    // Teile mit Text oder R-Resten statt Elementen und einzelne Buchstaben (Beschriftungen) zählen nicht
    if (m.atoms.length < 2 || m.atoms.some((a) => (a.type && a.type !== 'atom') || !ELEMENTE.has(a.label ?? ''))) continue
    const xs = m.atoms.map((a) => a.location?.[0] ?? 0)
    const ys = m.atoms.map((a) => a.location?.[1] ?? 0)
    mole.push({
      n: m.atoms.length,
      x0: Math.min(...xs),
      x1: Math.max(...xs),
      y0: Math.min(...ys),
      y1: Math.max(...ys),
      cx: xs.reduce((s, v) => s + v, 0) / xs.length,
      cy: ys.reduce((s, v) => s + v, 0) / ys.length,
      einzeln: JSON.stringify({ root: { nodes: [{ $ref: 'mol0' }] }, mol0: m })
    })
  }
  laengen.sort((a, b) => a - b)
  const bindung = laengen.length ? laengen[Math.floor(laengen.length / 2)] : 0.5
  const RAND = 0.1 * bindung // die Achse darf den Rahmen einer Struktur knapp verfehlen
  const NAH = 2.5 * bindung // so weit darf eine Struktur neben der Achse liegen, wenn nichts auf ihr liegt
  const LINIE = 1.5 * bindung // so weit dürfen zwei Pfeile seitlich versetzt sein und noch eine Reihe bilden
  const richtung = (p: { a: KetPunkt; b: KetPunkt }) => {
    const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y)
    return { L, ux: (p.b.x - p.a.x) / L, uy: (p.b.y - p.a.y) / L }
  }
  // Lage zu einem Pfeil: t entlang der Achse (0 Anfang, L Spitze), neben: Abstand des Rahmens zur Achse (0: getroffen)
  const lage = (p: { a: KetPunkt; b: KetPunkt }, m: PfeilMol) => {
    const { L, ux, uy } = richtung(p)
    const ecken = [
      [m.x0, m.y0],
      [m.x0, m.y1],
      [m.x1, m.y0],
      [m.x1, m.y1]
    ]
    const ts = ecken.map(([x, y]) => (x - p.a.x) * ux + (y - p.a.y) * uy)
    const ss = ecken.map(([x, y]) => -(x - p.a.x) * uy + (y - p.a.y) * ux)
    const smin = Math.min(...ss)
    const smax = Math.max(...ss)
    return { L, t: (m.cx - p.a.x) * ux + (m.cy - p.a.y) * uy, t0: Math.min(...ts), t1: Math.max(...ts), neben: smin <= RAND && smax >= -RAND ? 0 : Math.min(Math.abs(smin), Math.abs(smax)) }
  }
  // andere Pfeile derselben Reihe (gleiche Richtung, kaum versetzt) begrenzen, wie weit ein Pfeil zurück und nach vorn
  // reicht; danach: der nächste Pfeil der Reihe
  const grenzen = pfeile.map((p, i) => {
    const { L, ux, uy } = richtung(p)
    let zurueck = -Infinity
    let vor = Infinity
    let danach = -1
    pfeile.forEach((q, j) => {
      if (j === i) return
      const r = richtung(q)
      if (r.ux * ux + r.uy * uy < 0.95) return
      const mx = (q.a.x + q.b.x) / 2 - p.a.x
      const my = (q.a.y + q.b.y) / 2 - p.a.y
      if (Math.abs(-mx * uy + my * ux) > LINIE) return
      const tKopf = (q.b.x - p.a.x) * ux + (q.b.y - p.a.y) * uy
      const tAnfang = (q.a.x - p.a.x) * ux + (q.a.y - p.a.y) * uy
      if (tKopf <= 0) zurueck = Math.max(zurueck, tKopf)
      if (tAnfang >= L && tAnfang < vor) {
        vor = tAnfang
        danach = j
      }
    })
    return { zurueck, vor, danach }
  })
  type Kandidat = { m: PfeilMol; neben: number; abstand: number; t0: number; t1: number }
  const waehle = (kandidaten: Kandidat[]): PfeilMol[] => {
    const getroffen = kandidaten.filter((x) => x.neben === 0)
    if (getroffen.length) return getroffen.map((x) => x.m)
    const nah = kandidaten.filter((x) => x.neben <= NAH).sort((a, b) => a.abstand - b.abstand)
    if (!nah.length) return []
    return nah.filter((x) => x.t0 <= nah[0].t1 && x.t1 >= nah[0].t0).map((x) => x.m)
  }
  const ueberPfeil = new Set<PfeilMol>()
  const jePfeil = pfeile.map((p, i) => {
    const hinten: Kandidat[] = []
    const vorn: Kandidat[] = []
    for (const m of mole) {
      const l = lage(p, m)
      if (l.t >= 0 && l.t <= l.L) {
        if (l.neben <= 6 * bindung) ueberPfeil.add(m)
        continue
      }
      if (l.t < 0 && l.t > grenzen[i].zurueck) hinten.push({ m, neben: l.neben, abstand: -l.t1, t0: l.t0, t1: l.t1 })
      if (l.t > l.L && l.t < grenzen[i].vor) vorn.push({ m, neben: l.neben, abstand: l.t0 - l.L, t0: l.t0, t1: l.t1 })
    }
    return { p, edukte: waehle(hinten), produkte: waehle(vorn) }
  })
  const genutzt = new Set<PfeilMol>()
  const schritte: { edukte: PfeilMol[]; produkte: PfeilMol[] }[] = []
  jePfeil.forEach((s, i) => {
    if (!s.edukte.length) return
    // Pfeile direkt hintereinander ohne Struktur dazwischen: ein Schritt, Produkte des letzten
    let j = i
    for (let runde = 0; runde < pfeile.length && !jePfeil[j].produkte.length && grenzen[j].danach >= 0 && !jePfeil[grenzen[j].danach].edukte.length; runde++) j = grenzen[j].danach
    const produkte = jePfeil[j].produkte.filter((m) => !s.edukte.includes(m))
    if (!produkte.length) return
    schritte.push({ edukte: s.edukte, produkte })
    for (const m of [...s.edukte, ...produkte]) genutzt.add(m)
  })
  // Parallele Reihen ohne eigenen Pfeil, je waagerechte Pfeilreihe (Pfeile von links nach rechts)
  const waag = jePfeil.filter((s) => s.p.b.x > s.p.a.x && s.p.b.x - s.p.a.x > 3 * Math.abs(s.p.b.y - s.p.a.y))
  const reihen: (typeof waag)[] = []
  for (const s of [...waag].sort((a, b) => a.p.a.x - b.p.a.x)) {
    const r = reihen.find((x) => Math.abs(x[0].p.a.y - s.p.a.y) <= LINIE)
    if (r) r.push(s)
    else reihen.push([s])
  }
  const buendel: PfeilMol[][] = []
  for (const m of mole.filter((x) => !genutzt.has(x) && !ueberPfeil.has(x) && x.n >= 6).sort((a, b) => b.cy - a.cy)) {
    const b = buendel.find((x) => x.some((o) => m.y0 <= o.y1 && m.y1 >= o.y0 && Math.abs(m.cy - o.cy) <= Math.max(m.y1 - m.y0, o.y1 - o.y0) / 2 + bindung))
    if (b) b.push(m)
    else buendel.push([m])
  }
  for (const b of buendel) {
    const y = b.reduce((s, m) => s + m.cy, 0) / b.length
    const reihe = [...reihen].sort((r1, r2) => Math.abs(r1[0].p.a.y - y) - Math.abs(r2[0].p.a.y - y))[0]
    if (!reihe) continue
    const stufe = (m: PfeilMol): number | null => (reihe.some((s) => m.cx >= s.p.a.x && m.cx <= s.p.b.x) ? null : reihe.filter((s) => s.p.b.x < m.cx).length)
    // Vorbild in der Pfeilreihe: Edukte des Pfeils dieser Stufe bzw. Produkte des Pfeils davor
    const vorbild = (st: number) => [...(reihe[st]?.edukte ?? []), ...(reihe[st - 1]?.produkte ?? [])]
    const mit = b.map((m) => ({ m, st: stufe(m) })).filter((x): x is { m: PfeilMol; st: number } => x.st !== null)
    const passt = mit.every(({ m, st }) => vorbild(st).some((v) => m.x0 <= v.x1 && m.x1 >= v.x0 && Math.min(m.n, v.n) / Math.max(m.n, v.n) >= 0.7))
    if (!passt || new Set(mit.map((x) => x.st)).size < 2) continue
    for (let st = 0; st < reihe.length; st++) {
      const e = mit.filter((x) => x.st === st).map((x) => x.m)
      const p = mit.filter((x) => x.st === st + 1).map((x) => x.m)
      if (e.length && p.length) schritte.push({ edukte: e, produkte: p })
    }
  }
  return { schritte: schritte.map((s) => ({ edukte: s.edukte.map((m) => m.einzeln), produkte: s.produkte.map((m) => m.einzeln) })), pfeile: pfeile.length }
}
