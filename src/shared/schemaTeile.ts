// Aus einer gezeichneten Reaktion Zeilen für Stöchiometrie und Produkte machen. Molmassen kommen lokal aus dem
// Molekülzeichner (Indigo) und tragen herkunft: { mw: ketcher }. Eingetragene Werte werden nie überschrieben.
import type { Aenderung, Pfad } from './typen'
import { t } from './sprache.ts'
import { istPlatzhalter } from './pruefeEintrag.ts'

// schritt: Nummer des Reaktionsschritts im Schema (fehlt bei einem Schritt oder wenn er sich nicht sicher bestimmen ließ)
export type SchemaTeil = { seite: 'edukt' | 'produkt'; smiles: string; formel: string; mw: string; schritt?: number }

type Roh = Record<string, unknown>

function liste(v: unknown): Roh[] {
  return Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : []
}

// RXN-Datei (V2000) in die Molblöcke der Edukte und Produkte teilen
export function zerlegeRxn(rxn: string): { edukte: string[]; produkte: string[] } {
  const text = rxn.replace(/\r\n/g, '\n')
  const zeilen = text.split('\n')
  if (!zeilen[0]?.startsWith('$RXN')) throw new Error(t('Keine RXN-Datei.'))
  // Zeile 5: Anzahl Edukte und Produkte, je drei Zeichen breit
  const edukte = parseInt(zeilen[4]?.slice(0, 3) ?? '', 10) || 0
  const produkte = parseInt(zeilen[4]?.slice(3, 6) ?? '', 10) || 0
  const bloecke = text.split(/^\$MOL\n/m).slice(1)
  return { edukte: bloecke.slice(0, edukte), produkte: bloecke.slice(edukte, edukte + produkte) }
}

// Indigo liefert z. B. "122.1213" und "C7 H6 O2"
export function alsTeil(seite: SchemaTeil['seite'], smiles: string, mw: unknown, formel: unknown): SchemaTeil {
  const zahl = Number(mw)
  return { seite, smiles: smiles.trim(), formel: String(formel ?? '').replace(/\s+/g, ''), mw: Number.isFinite(zahl) && zahl > 0 ? zahl.toFixed(2) : '' }
}

// Vorhandene Zeile zu einem gezeichneten Stoff: gleiche SMILES, sonst die einzige Zeile ohne SMILES mit gleicher
// Molmasse (±0,05; so werden Zeilen erkannt, die vor dem Zeichnen von Hand eingetragen wurden)
// schluessel: SMILES → InChIKey (aus Indigo); derselbe Stoff in anderer Schreibweise (aromatisch aus ChemDraw,
// Kekulé aus Ketcher) gilt so als gleich. Ohne Schlüssel zählt das SMILES selbst.
function findeZeile(zeilen: Roh[], t: SchemaTeil, belegt: Set<number>, schluessel?: Map<string, string>): { index: number; perMasse: boolean } | null {
  const k = (s: unknown) => (typeof s === 'string' ? (schluessel?.get(s) ?? s) : s)
  const gleich = zeilen.findIndex((z, i) => !belegt.has(i) && z.smiles !== undefined && k(z.smiles) === k(t.smiles))
  if (gleich >= 0) return { index: gleich, perMasse: false }
  const mw = Number(t.mw)
  // Strukturvergleich unvollständig (für das Schema oder für eine Zeile fehlt der InChIKey, etwa weil Indigo kurz nach
  // dem Start noch lädt): dann zählt eine Zeile mit Struktur und gleicher Molmasse als derselbe Stoff. Fehler vom
  // 18.11.2026: nach einem Neustart waren alle Teile von vier Schemata ein zweites Mal angehängt, obwohl dieselben Stoffe
  // in anderer Schreibweise schon in der Tabelle standen. Lieber eine Zeile zu wenig als eine doppelte.
  if (schluessel) {
    const ohneSchluessel = !schluessel.has(t.smiles)
    const unsicher = zeilen.findIndex((z, i) => {
      if (belegt.has(i) || typeof z.smiles !== 'string' || !z.smiles || (!ohneSchluessel && schluessel.has(z.smiles))) return false
      const m = Number(String(z.mw ?? '').replace(',', '.'))
      return Number.isFinite(m) && Math.abs(m - mw) <= 0.05
    })
    if (unsicher >= 0) return { index: unsicher, perMasse: false }
  }
  const kandidaten = zeilen.flatMap((z, i) => {
    const m = Number(String(z.mw ?? '').replace(',', '.'))
    return !belegt.has(i) && !z.smiles && Number.isFinite(m) && Math.abs(m - mw) <= 0.05 ? [i] : []
  })
  return kandidaten.length === 1 ? { index: kandidaten[0], perMasse: true } : null
}

// Schritt je Molekül eines gezeichneten Schemas (KET): das Molekül, das der Spitze eines Pfeils am nächsten liegt, ist
// Produkt dieses Schritts; jedes andere Molekül ist Edukt des Pfeils, dessen Schwanz ihm am nächsten liegt. Die Pfeile
// werden als Kette geordnet (der nächste beginnt beim Produkt des vorigen). Ist die Kette nicht eindeutig, oder gibt es
// nur einen Pfeil, kommt eine leere Liste zurück (dann bleibt alles in Stufe 1, wie bisher).
type Punkt = { x: number; y: number }
type Kasten = { x0: number; x1: number; y0: number; y1: number }
const abstand = (p: Punkt, k: Kasten) => Math.hypot(Math.max(k.x0 - p.x, 0, p.x - k.x1), Math.max(k.y0 - p.y, 0, p.y - k.y1))
export function schritteAusKet(ket: string): Map<string, { seite: 'edukt' | 'produkt'; schritt: number }> {
  const aus = new Map<string, { seite: 'edukt' | 'produkt'; schritt: number }>()
  let k: Roh
  try {
    k = JSON.parse(ket) as Roh
  } catch {
    return aus
  }
  const knoten = liste((k.root as Roh | undefined)?.nodes)
  if (knoten.some((n) => n.type === 'multi-tailed-arrow')) return aus
  const molekuele: { ref: string; kasten: Kasten }[] = []
  for (const n of knoten) {
    const ref = typeof n.$ref === 'string' ? n.$ref : null
    const m = ref ? (k[ref] as Roh | undefined) : undefined
    const orte = liste(m?.atoms).map((a) => a.location).filter((l): l is number[] => Array.isArray(l) && typeof l[0] === 'number' && typeof l[1] === 'number')
    if (!ref || m?.type !== 'molecule' || !orte.length) continue
    const xs = orte.map((l) => l[0])
    const ys = orte.map((l) => l[1])
    molekuele.push({ ref, kasten: { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) } })
  }
  const pfeile = knoten.flatMap((n) => {
    const pos = liste((n.data as Roh | undefined)?.pos)
    if (n.type !== 'arrow' || pos.length !== 2 || !pos.every((p) => typeof p.x === 'number' && typeof p.y === 'number')) return []
    return [{ schwanz: { x: pos[0].x as number, y: pos[0].y as number }, spitze: { x: pos[1].x as number, y: pos[1].y as number } }]
  })
  if (pfeile.length < 2 || molekuele.length < 2) return aus
  const naechstes = (p: Punkt, ohne?: string) => molekuele.filter((m) => m.ref !== ohne).reduce((a, b) => (abstand(p, b.kasten) < abstand(p, a.kasten) ? b : a)).ref
  const mitEnden = pfeile.map((p) => {
    const kopf = naechstes(p.spitze)
    return { ...p, kopf, fuss: naechstes(p.schwanz, kopf) }
  })
  const koepfe = new Set(mitEnden.map((p) => p.kopf))
  if (koepfe.size !== mitEnden.length) return aus
  const anfaenge = mitEnden.filter((p) => !koepfe.has(p.fuss))
  if (anfaenge.length !== 1) return aus
  const folge = [anfaenge[0]]
  while (folge.length < mitEnden.length) {
    const weiter = mitEnden.filter((p) => p.fuss === folge[folge.length - 1].kopf)
    if (weiter.length !== 1) return aus
    folge.push(weiter[0])
  }
  folge.forEach((p, i) => aus.set(p.kopf, { seite: 'produkt', schritt: i + 1 }))
  for (const m of molekuele) {
    if (koepfe.has(m.ref)) continue
    const i = folge.reduce((best, p, j) => (abstand(p.schwanz, m.kasten) < abstand(folge[best].schwanz, m.kasten) ? j : best), 0)
    aus.set(m.ref, { seite: 'edukt', schritt: i + 1 })
  }
  return aus
}

// Schritte an die Teile aus der RXN-Datei hängen: verglichen wird über die Summenformel des einzelnen Moleküls (formel
// rechnet sie, z. B. mit Indigo). Nur eindeutige Zuordnungen; Schritt 1 bleibt ohne Angabe.
export async function teileMitSchritten(ket: string, teile: SchemaTeil[], formel: (molekuel: string) => Promise<string>): Promise<SchemaTeil[]> {
  const schritte = schritteAusKet(ket)
  if (!schritte.size || !teile.length) return teile
  const k = JSON.parse(ket) as Roh
  const formeln = new Map<string, string>()
  for (const ref of schritte.keys()) {
    try {
      formeln.set(ref, (await formel(JSON.stringify({ root: { nodes: [{ $ref: ref }] }, [ref]: k[ref] }))).replace(/\s+/g, ''))
    } catch {
      /* ohne Formel kein Schritt für dieses Molekül */
    }
  }
  return teile.map((t) => {
    const s = new Set([...schritte].filter(([ref, x]) => x.seite === t.seite && formeln.get(ref) === t.formel).map(([, x]) => x.schritt))
    const schritt = s.size === 1 ? [...s][0] : 1
    return schritt > 1 ? { ...t, schritt } : t
  })
}

// Struktur mit Rest R, Pseudoatom oder Anknüpfungspunkt (Ketcher und Indigo schreiben dafür * oder [*:1])
export const istAllgemein = (smiles: string) => smiles.includes('*')

// ap: Pfad des Ansatzes; produktBasis: STxxx bei einem Ansatz, sonst STxxx-A usw.
export function aenderungenAusSchema(ap: Pfad, ansatz: Roh, teile: SchemaTeil[], produktBasis: string, schluessel?: Map<string, string>): Aenderung[] {
  const aenderungen: Aenderung[] = []
  const stoffe = liste(ansatz.stoffe)
  const produkte = liste(ansatz.produkte)
  // leere Zeile eines neuen Eintrags (Platzhalter, seit 07.11.2026): das erste Edukt aus dem Schema kommt dort hinein
  // und übernimmt ihren Bezug, statt dahinter zu stehen (sonst wäre die leere Zeile die Bezugssubstanz)
  const stoffPlatz = stoffe.flatMap((s, i) => (istPlatzhalter(s) && (s.stufe === undefined || s.stufe === 1) ? [i] : []))
  // nur Stufe 1 zählt: eine weitere Stufe mit eigener Bezugssubstanz nimmt der ersten ihren Bezug nicht
  let hatBezug = stoffe.some((s, i) => s.bezug === true && !stoffPlatz.includes(i) && (s.stufe === undefined || s.stufe === 1))
  // Produktzeilen, die nur aus der Vorlage stammen (nur id), werden zuerst gefüllt
  const platzhalter = produkte.flatMap((p, i) => (Object.keys(p).every((k) => k === 'id') ? [i] : []))
  const belegtStoffe = new Set<number>()
  const belegtProdukte = new Set<number>()
  // Produkte, die schon in der Liste stehen oder in diesem Lauf angehängt wurden (Schlüssel wie in findeZeile): kein
  // zweites Mal anhängen (Fehler vom 18.11.2026: dieselben Produkte dreifach)
  const sk = (s: unknown) => (typeof s === 'string' ? (schluessel?.get(s) ?? s) : '')
  const produktDa = new Set(produkte.map((p) => sk(p.smiles)).filter(Boolean))
  // Eine Zeile derselben Seite und Stufe mit derselben Molmasse (±0,05) stand schon vorher da: dann kommt keine neue
  // dazu, auch wenn der Strukturvergleich etwas anderes sagt. Rückmeldung vom 27.11.2026: in einem Eintrag standen
  // dieselben Produkte und Edukte drei- und viermal, jedes Mal mit der Summenformel als Namen. Bis dahin blieb ein
  // Isomer gleicher Masse eine eigene Zeile (Test vom 18.11.2026); das trägt jetzt [Name] von Hand ein.
  const masse = (z: Roh) => Number(String(z.mw ?? '').replace(',', '.'))
  const stufe = (z: Roh) => (typeof z.stufe === 'number' && z.stufe > 1 ? z.stufe : 1)
  const gleicheMasseDa = (zeilen: Roh[], t: SchemaTeil) =>
    zeilen.some((z) => !istPlatzhalter(z) && stufe(z) === (t.schritt ?? 1) && Number.isFinite(masse(z)) && masse(z) > 0 && Math.abs(masse(z) - Number(t.mw)) <= 0.05)
  // vorhandene Zeile: SMILES nachtragen, wenn sie per Masse erkannt wurde; Molmasse nur, wenn keine eingetragen ist
  const ergaenze = (pfad: Pfad, zeile: Roh, t: SchemaTeil, perMasse: boolean) => {
    if (perMasse) aenderungen.push({ art: 'setze', pfad: [...pfad, 'smiles'], wert: t.smiles })
    if (zeile.mw !== undefined && zeile.mw !== '') return
    aenderungen.push({ art: 'setze', pfad: [...pfad, 'mw'], wert: t.mw }, { art: 'setze', pfad: [...pfad, 'herkunft', 'mw'], wert: 'ketcher' })
  }
  // Allgemeine Strukturen mit Rest R oder Anknüpfungspunkt (im SMILES ein *) sind kein Stoff: Formel und Molmasse
  // gehören nur zum Grundgerüst. Rückmeldung vom 07.12.2026: das allgemeine Produkt einer Reihe stand als eigenes
  // Produkt mit der Teilformel als Namen in der Liste, das allgemeine Edukt ebenso in der Tabelle.
  for (const t of teile.filter((x) => x.smiles && x.mw && !istAllgemein(x.smiles))) {
    if (t.seite === 'edukt') {
      const f = findeZeile(stoffe, t, belegtStoffe, schluessel)
      if (f) {
        belegtStoffe.add(f.index)
        ergaenze([...ap, 'stoffe', f.index], stoffe[f.index], t, f.perMasse)
        continue
      }
      if (gleicheMasseDa(stoffe, t)) continue
      const zeile: Roh = { name: t.formel, rolle: 'edukt' }
      const spaeter = (t.schritt ?? 1) > 1
      if (spaeter) zeile.stufe = t.schritt
      else {
        if (!hatBezug) zeile.bezug = true
        hatBezug = true
      }
      Object.assign(zeile, { smiles: t.smiles, mw: t.mw, herkunft: { mw: 'ketcher' } })
      const frei = spaeter ? undefined : stoffPlatz.shift()
      aenderungen.push(frei !== undefined ? { art: 'setze', pfad: [...ap, 'stoffe', frei], wert: zeile } : { art: 'haengeAn', pfad: [...ap, 'stoffe'], wert: zeile })
    } else {
      const f = findeZeile(produkte, t, belegtProdukte, schluessel)
      if (f) {
        belegtProdukte.add(f.index)
        ergaenze([...ap, 'produkte', f.index], produkte[f.index], t, f.perMasse)
        continue
      }
      if (produktDa.has(sk(t.smiles)) || gleicheMasseDa(produkte, t)) continue
      produktDa.add(sk(t.smiles))
      const frei = platzhalter.shift()
      if (frei !== undefined) {
        const pp = [...ap, 'produkte', frei]
        aenderungen.push(
          { art: 'setze', pfad: [...pp, 'name'], wert: t.formel },
          { art: 'setze', pfad: [...pp, 'smiles'], wert: t.smiles },
          { art: 'setze', pfad: [...pp, 'mw'], wert: t.mw },
          { art: 'setze', pfad: [...pp, 'herkunft'], wert: { mw: 'ketcher' } },
          ...((t.schritt ?? 1) > 1 ? [{ art: 'setze' as const, pfad: [...pp, 'stufe'], wert: t.schritt }] : [])
        )
      } else {
        // weitere Produkte bekommen dieselbe Nummer, ohne -2, -3 (Rückmeldung vom 07.11.2026, wie „+ Produkt“);
        // Produkte späterer Schritte kommen in ihre Stufe
        aenderungen.push({ art: 'haengeAn', pfad: [...ap, 'produkte'], wert: { id: produktBasis, name: t.formel, smiles: t.smiles, mw: t.mw, ...((t.schritt ?? 1) > 1 ? { stufe: t.schritt } : {}), herkunft: { mw: 'ketcher' } } })
      }
    }
  }
  return aenderungen
}
