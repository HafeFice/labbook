// Alten Eintrag (ohne format: 2) auf Datenformat 2 umstellen, nach den Regeln im Datenformat: Kopffelder bleiben,
// edukte und produkte wandern in die passenden Ansätze, Werte wörtlich. Zeilen, die nur in der Tabelle unter
// ## Ansatz stehen (Folienformat: "**Ac₂O** | 1.1 eq. [102.09, 1.08] | = 25,8 µmol, **2,4 µL**"), kommen als Zeilen
// dazu, mit Äquivalenten, Molmasse, Dichte, Konzentration und dem, was dort fett steht (eingesetzt). Was die Folie
// daraus gerechnet hat (nicht fett), wird nicht übernommen. Der Text bleibt unverändert. Was die Umstellung nur
// ableitet (Zuordnung, Rolle, Bezug), steht in den Hinweisen für die Vorschau.
import { t } from './sprache.ts'

type Roh = Record<string, unknown>

export type Umstellung = { ansaetze: Roh[]; hinweise: string[]; nichtErkannt: string[] }

// häufige Basen; alles andere ohne eigene Rolle wird Reagenz (in der Vorschau zu prüfen)
const BASEN = new Set(['dipea', 'diea', 'hünig-base', 'tea', 'et3n', 'net3', 'triethylamin', 'pyridin', 'dbu', 'nmm', 'k2co3', 'cs2co3', 'na2co3', 'nahco3', 'koh', 'naoh', 'lioh', 'nah', 'kotbu', 'lda', 'dmap', '2,6-lutidin', 'lutidin', 'collidin'])

const EINHEITEN: Record<string, string> = { mg: 'menge_mg', g: 'menge_g', µl: 'volumen_uL', ul: 'volumen_uL', ml: 'volumen_mL', µmol: 'stoffmenge_umol', umol: 'stoffmenge_umol', mmol: 'stoffmenge_mmol' }

function liste(v: unknown): Roh[] {
  return Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : []
}

function sauber(zelle: string): string {
  return zelle
    .replace(/&(emsp|ensp|nbsp|thinsp);/g, ' ')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function zahl(t: string): number {
  return parseFloat(t.replace(',', '.'))
}

// Abschnitt ## Ansatz aus dem Text
function ansatzAbschnitt(text: string): string {
  const m = /^##[ \t]+Ansatz[ \t]*\r?\n([\s\S]*?)(?=^##[ \t]|(?![\s\S]))/m.exec(text)
  return m ? m[1] : ''
}

type TabellenZeile = { gruppe: string | null; kopf: boolean; zeile: Roh; roh: string }

// Zeilen der Folientabelle; nicht Erkanntes kommt in nichtErkannt
export function leseFolientabelle(text: string, nichtErkannt: string[]): TabellenZeile[] {
  const aus: TabellenZeile[] = []
  let gruppe: string | null = null
  for (const roh of ansatzAbschnitt(text).split(/\r?\n/)) {
    if (!roh.trim().startsWith('|')) continue
    const zellen = roh.trim().replace(/^\||\|$/g, '').split('|')
    if (zellen.every((z) => /^\s*:?-{3,}:?\s*$/.test(z) || !z.trim())) continue
    const name = sauber(zellen[0] ?? '')
    const angabe = sauber(zellen[1] ?? '')
    const ergebnis = zellen[2] ?? ''
    if (!name && !angabe && !sauber(ergebnis)) continue
    const zeile: Roh = {}
    let kopf = false
    const g = /^([A-Z])\)\s*(.*)$/.exec(name)
    if (g) {
      gruppe = g[1]
      kopf = true
      zeile.name = g[2]
      zeile.rolle = 'edukt'
    } else {
      const lm = /^in\s+(.+?)(?:\s*\(\s*([\d.,]+)\s*M\s*\))?$/i.exec(name)
      if (lm) {
        zeile.name = lm[1]
        zeile.rolle = 'loesungsmittel'
        if (lm[2]) zeile.konz_M = lm[2]
      } else if (name) {
        zeile.name = name
        zeile.rolle = BASEN.has(name.toLowerCase().replace(/\s+/g, '')) ? 'base' : 'reagenz'
      }
    }
    const eq = /([\d.,]+)\s*eq\b/i.exec(angabe)
    if (eq) zeile.aequiv = eq[1]
    const klammer = /\[([^\]]+)\]/.exec(angabe)
    if (klammer) {
      const [mw, dichte] = klammer[1].split(/[;]\s*|,\s+/).map((x) => x.trim())
      if (mw && /^[\d.,]+$/.test(mw)) zeile.mw = mw
      if (dichte && /^[\d.,]+$/.test(dichte)) zeile.dichte = dichte
    }
    // nur Fettes ist eingesetzt; der Rest ist auf der Folie gerechnet
    for (const f of ergebnis.matchAll(/\*\*\s*([\d.,]+)\s*(µl|ul|ml|mg|g|µmol|umol|mmol)\s*\*\*/gi)) {
      const feld = EINHEITEN[f[2].toLowerCase()]
      if (feld && zeile[feld] === undefined) zeile[feld] = f[1]
    }
    // eine Zeile ohne Name oder, außer Kopf und Lösungsmittel, ohne jede Angabe ist kein Stoff (z. B. eine Bemerkung)
    const angaben = ['aequiv', 'mw', 'dichte', ...Object.values(EINHEITEN)].some((f) => zeile[f] !== undefined)
    if (!zeile.name || (!kopf && zeile.rolle !== 'loesungsmittel' && !angaben)) {
      nichtErkannt.push(roh.trim())
      continue
    }
    aus.push({ gruppe, kopf, zeile, roh: roh.trim() })
  }
  return aus
}

function gleicheZahl(a: unknown, b: unknown): boolean {
  if (a === undefined || b === undefined || a === null || b === null) return false
  const x = zahl(String(a))
  const y = zahl(String(b))
  return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) < 1e-9
}

export function stelleUm(felder: Roh, text: string): Umstellung {
  const nr = String(felder.nr ?? '')
  const hinweise: string[] = []
  const nichtErkannt: string[] = []
  const edukte = liste(felder.edukte)
  const produkte = liste(felder.produkte)
  const tabelle = leseFolientabelle(text, nichtErkannt)

  // Ansätze: Buchstaben aus den Produkt-IDs (STxxx-A) und den Gruppen der Tabelle (A) …)
  const buchstaben = new Set<string>()
  for (const p of produkte) {
    const m = new RegExp(`^${nr}-([A-Z])$`, 'i').exec(String(p.id ?? ''))
    if (m) buchstaben.add(m[1].toUpperCase())
  }
  for (const t of tabelle) if (t.gruppe) buchstaben.add(t.gruppe)
  const ids = [...buchstaben].sort()
  if (!ids.length) ids.push('A')
  const ansaetze = new Map<string, { stoffe: Roh[]; produkte: Roh[] }>(ids.map((id) => [id, { stoffe: [], produkte: [] }]))

  // Edukte aus dem Kopf: zur Gruppe der Tabelle, deren Kopfzeile dieselbe Molmasse oder eingesetzte Menge hat
  const kopfzeilen = tabelle.filter((t) => t.kopf)
  edukte.forEach((e, i) => {
    let ziel: string | undefined
    let ueberTabelle: TabellenZeile | undefined
    if (ids.length === 1) ziel = ids[0]
    else {
      const passend = kopfzeilen.filter((t) => gleicheZahl(t.zeile.mw, e.mw) || gleicheZahl(t.zeile.menge_mg, e.menge_mg))
      if (passend.length === 1) {
        ueberTabelle = passend[0]
        ziel = passend[0].gruppe!
      } else if (edukte.length === ids.length) {
        ziel = ids[i]
        hinweise.push(t('{name} nach der Reihenfolge Ansatz {ansatz} zugeordnet.', { name: String(e.name ?? t('Edukt {n}', { n: i + 1 })), ansatz: ziel }))
      } else {
        ziel = ids[0]
        hinweise.push(t('{name} ließ sich keinem Ansatz sicher zuordnen und steht in Ansatz {ansatz}.', { name: String(e.name ?? t('Edukt {n}', { n: i + 1 })), ansatz: ziel }))
      }
    }
    // Name und Rolle vorn, dann die Felder wie im alten Eintrag
    const zeile: Roh = { name: e.name, rolle: e.rolle ?? 'edukt', ...structuredClone(e) }
    if (zeile.name === undefined) delete zeile.name
    const kopf = ueberTabelle ?? (ids.length === 1 && kopfzeilen.length === 1 ? kopfzeilen[0] : undefined)
    if (kopf && gleicheZahl(kopf.zeile.aequiv, 1) && ansaetze.get(ziel)!.stoffe.every((s) => s.bezug !== true)) {
      zeile.bezug = true
      hinweise.push(t('{name}: Bezugssubstanz, weil die Tabelle dort 1,0 eq. angibt.', { name: String(e.name ?? t('Edukt')) }))
    }
    ansaetze.get(ziel)!.stoffe.push(zeile)
  })
  if (edukte.length === 1 && ids.length === 1 && ansaetze.get(ids[0])!.stoffe.every((s) => s.bezug !== true)) {
    ansaetze.get(ids[0])!.stoffe[0].bezug = true
    hinweise.push(t('{name}: Bezugssubstanz, weil es das einzige Edukt ist.', { name: String(edukte[0].name ?? t('Edukt')) }))
  }

  // weitere Zeilen nur aus der Tabelle; Kopfzeilen, die schon als Edukt da sind, nicht doppelt
  for (const tz of tabelle) {
    const ziel = tz.gruppe ?? ids[0]
    const a = ansaetze.get(ziel)!
    if (tz.kopf && a.stoffe.some((s) => gleicheZahl(s.mw, tz.zeile.mw) || gleicheZahl(s.menge_mg, tz.zeile.menge_mg))) continue
    if (a.stoffe.some((s) => String(s.name ?? '').toLowerCase() === String(tz.zeile.name).toLowerCase())) continue
    a.stoffe.push({ ...tz.zeile })
    if (tz.zeile.rolle !== 'loesungsmittel') {
      const w = { name: String(tz.zeile.name), ansatz: ziel }
      hinweise.push(
        tz.zeile.rolle === 'base'
          ? t('{name} (Ansatz {ansatz}) aus der Tabelle als Base übernommen; Rolle bitte prüfen.', w)
          : tz.zeile.rolle === 'edukt'
            ? t('{name} (Ansatz {ansatz}) aus der Tabelle als Edukt übernommen; Rolle bitte prüfen.', w)
            : t('{name} (Ansatz {ansatz}) aus der Tabelle als Reagenz übernommen; Rolle bitte prüfen.', w)
      )
    }
  }

  // Produkte nach ihrer ID
  for (const p of produkte) {
    const m = new RegExp(`^${nr}-([A-Z])$`, 'i').exec(String(p.id ?? ''))
    const ziel = m && ansaetze.has(m[1].toUpperCase()) ? m[1].toUpperCase() : ids[0]
    if (!m && ids.length > 1) hinweise.push(t('Produkt {id} steht in Ansatz {ansatz}.', { id: String(p.id ?? ''), ansatz: ziel }))
    ansaetze.get(ziel)!.produkte.push(structuredClone(p))
  }

  for (const [id, a] of ansaetze) {
    if (a.stoffe.length && a.stoffe.every((s) => s.bezug !== true)) {
      hinweise.push(t('Ansatz {id}: keine Bezugssubstanz erkennbar. Nach dem Umstellen über den Kreis vor dem Namen setzen.', { id }))
    }
  }

  return {
    ansaetze: ids.map((id) => ({ id, stoffe: ansaetze.get(id)!.stoffe, produkte: ansaetze.get(id)!.produkte })),
    hinweise,
    nichtErkannt
  }
}
