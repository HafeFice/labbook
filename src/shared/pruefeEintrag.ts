// Prüft die Felder eines Eintrags gegen das Datenformat v2. Fehler: so lässt sich nicht richtig rechnen
// oder zuordnen. Hinweis: auffällig, aber erlaubt. Geändert wird hier nichts.
import { leseZahl, stufeVon } from './stoechiometrie.ts'
import { t } from './sprache.ts'
import { istPerson } from './person.ts'
import type { Pfad } from './typen'

export type Befund = { pfad: Pfad; art: 'fehler' | 'hinweis'; meldung: string }

const ROLLEN = ['edukt', 'reagenz', 'katalysator', 'base', 'additiv', 'loesungsmittel']
const HERKUNFT = ['etikett', 'kataster', 'rdkit', 'ketcher', 'literatur', 'claude', 'stoffliste', 'eintrag']
const DATENARTEN = ['NMR', 'LCMS', 'HRMS', 'IR', 'DC', 'Rechnung', 'sonstiges']
const ZAHLFELDER_STOFF = ['mw', 'dichte', 'gehalt_prozent', 'konz_M', 'aequiv','menge_mg', 'menge_g', 'volumen_uL', 'volumen_mL', 'stoffmenge_umol', 'stoffmenge_mmol', 'stoffmenge_mol']
const ZAHLFELDER_PRODUKT = ['mw', 'ausbeute_mg', 'ausbeute_g', 'ausbeute_prozent']
const DATUM = /^\d{4}-\d{2}-\d{2}$/

type Roh = Record<string, unknown>

function liste(x: unknown): Roh[] {
  return Array.isArray(x) ? (x as Roh[]) : []
}

export function istFormat2(werte: Roh): boolean {
  return werte.format === 2 || werte.format === '2'
}

export function pruefeEintrag(werte: Roh): Befund[] {
  const b: Befund[] = []
  const fehler = (pfad: Pfad, meldung: string) => b.push({ pfad, art: 'fehler', meldung })
  const hinweis = (pfad: Pfad, meldung: string) => b.push({ pfad, art: 'hinweis', meldung })

  if (!istFormat2(werte)) {
    hinweis(['format'], t('Eintrag im alten Format, wird nur gelesen.'))
    return b
  }
  const nr = String(werte.nr ?? '')
  if (!nr.trim()) fehler(['nr'], t('Nummer fehlt.'))
  if (!DATUM.test(String(werte.datum ?? ''))) fehler(['datum'], t('Datum fehlt oder hat nicht die Form JJJJ-MM-TT.'))
  if (!String(werte.projekt ?? '').trim()) hinweis(['projekt'], t('Kein Projekt eingetragen.'))

  const ansaetze = liste(werte.ansaetze)
  if (ansaetze.length === 0) fehler(['ansaetze'], t('Keine Ansätze (ansaetze) eingetragen.'))
  const ids = ansaetze.map((a) => String(a?.id ?? ''))
  const produktIds = new Set<string>()
  // Ansatz je Produkt-ID: dieselbe ID für mehrere Produkte eines Ansatzes ist gewollt (Rückmeldung vom 07.11.2026: weitere
  // Produkte bekommen die Nummer des Eintrags), in zwei Ansätzen aber ein Fehler
  const idAnsatz = new Map<string, number>()

  ansaetze.forEach((a, ai) => {
    const ap: Pfad = ['ansaetze', ai]
    const id = ids[ai]
    if (!/^[A-Z]$/.test(id)) fehler([...ap, 'id'], t('Ein Ansatz braucht einen Buchstaben als id (A, B, …).'))
    else if (ids.indexOf(id) !== ai) fehler([...ap, 'id'], t('Ansatz {id} gibt es zweimal.', { id }))

    const stoffe = liste(a?.stoffe)
    // eine Bezugssubstanz für den Ansatz und höchstens eine je weiterer Stufe (seit 28.10.2026) und je Variante (das
    // Datenformat erlaubt seit 0.71.0 eine eigene Bezugssubstanz einer Variante; geprüft erst seit 0.99.0, vorher kam
    // dann fälschlich „Mehr als eine Bezugssubstanz“, Auswertung der Chats vom 19.11.2026)
    const bezug = stoffe.filter((s) => s?.bezug === true)
    if (stoffe.length && bezug.length === 0) fehler([...ap, 'stoffe'], t('Keine Bezugssubstanz (bezug: true).'))
    const jeStufe = new Map<string, number>()
    for (const s of bezug) {
      const k = `${stufeVon(s)}|${String(s.variante ?? '').trim()}`
      jeStufe.set(k, (jeStufe.get(k) ?? 0) + 1)
    }
    if ([...jeStufe.values()].some((n) => n > 1)) fehler([...ap, 'stoffe'], t('Mehr als eine Bezugssubstanz.'))
    stoffe.forEach((s, si) => {
      const sp: Pfad = [...ap, 'stoffe', si]
      if (!s || typeof s !== 'object') return fehler(sp, t('Zeile ist leer.'))
      // die leere erste Zeile eines neuen Eintrags (nur Rolle und Bezug, seit 07.11.2026) ist ein Platzhalter, kein Befund
      if (!String(s.name ?? '').trim() && !istPlatzhalter(s)) hinweis([...sp, 'name'], t('Zeile {n} hat noch keinen Namen.', { n: si + 1 }))
      if (s.rolle !== undefined && !ROLLEN.includes(String(s.rolle))) fehler([...sp, 'rolle'], t('Unbekannte Rolle "{rolle}".', { rolle: String(s.rolle) }))
      for (const f of ZAHLFELDER_STOFF) {
        if (s[f] !== undefined && s[f] !== null && leseZahl(s[f]) === null) fehler([...sp, f], t('"{wert}" ist keine Zahl.', { wert: String(s[f]) }))
      }
      const gehalt = leseZahl(s.gehalt_prozent)
      if (gehalt !== null && !(gehalt > 0 && gehalt <= 100)) fehler([...sp, 'gehalt_prozent'], t('Gehalt muss über 0 und höchstens 100 % sein.'))
      if (s.stufe !== undefined && !(Number.isInteger(s.stufe) && (s.stufe as number) >= 1)) hinweis([...sp, 'stufe'], t('stufe sollte eine ganze Zahl ab 1 sein.'))
      if (s.menge_mg !== undefined && s.menge_g !== undefined) hinweis(sp, t('Masse steht in mg und in g.'))
      if (s.volumen_uL !== undefined && s.volumen_mL !== undefined) hinweis(sp, t('Volumen steht in µL und in mL.'))
      pruefeHerkunft(s.herkunft, [...sp, 'herkunft'], fehler)
      if (s.von === 'claude') {
        if (s.status !== 'vorschlag' && s.status !== 'uebernommen') fehler([...sp, 'status'], t('Zeile von Claude braucht status vorschlag oder uebernommen.'))
        if (!DATUM.test(String(s.datum ?? ''))) fehler([...sp, 'datum'], t('Zeile von Claude braucht ein Datum.'))
      }
    })

    liste(a?.produkte).forEach((p, pi) => {
      const pp: Pfad = [...ap, 'produkte', pi]
      const pid = String(p?.id ?? '')
      // Produkt-IDs sind frei (STxxx, STxxx-A, Varianten, Zwischenstufen); gemeldet wird nur, was nicht geht
      if (!pid) fehler([...pp, 'id'], t('Produkt ohne ID'))
      else if (idAnsatz.has(pid) && idAnsatz.get(pid) !== ai) fehler([...pp, 'id'], t('Produkt-ID {id} doppelt', { id: pid }))
      if (pid) {
        produktIds.add(pid)
        if (!idAnsatz.has(pid)) idAnsatz.set(pid, ai)
      }
      if (p?.stufe !== undefined && !(Number.isInteger(p.stufe) && (p.stufe as number) >= 1)) hinweis([...pp, 'stufe'], t('stufe sollte eine ganze Zahl ab 1 sein.'))
      for (const f of ZAHLFELDER_PRODUKT) {
        if (p?.[f] !== undefined && p?.[f] !== null && leseZahl(p[f]) === null) fehler([...pp, f], t('"{wert}" ist keine Zahl.', { wert: String(p[f]) }))
      }
      const nw = p?.nachgewogen as Roh | undefined
      if (nw !== undefined && (typeof nw !== 'object' || leseZahl(nw?.mg) === null || !DATUM.test(String(nw?.datum ?? '')))) {
        fehler([...pp, 'nachgewogen'], t('nachgewogen braucht { datum: JJJJ-MM-TT, mg: "…" }.'))
      }
    })
  })

  liste(werte.daten).forEach((d, di) => {
    const dp: Pfad = ['daten', di]
    if (!DATENARTEN.includes(String(d?.art))) fehler([...dp, 'art'], t('Unbekannte Art "{art}".', { art: String(d?.art) }))
    const pfad = String(d?.pfad ?? '')
    if (!pfad) fehler([...dp, 'pfad'], t('Kein Pfad.'))
    else if (pfad.includes('\\') || /^[A-Za-z]:/.test(pfad)) fehler([...dp, 'pfad'], t('Pfad ab dem Rohdaten-Ordner mit / angeben, damit er auf jedem Rechner stimmt.'))
    // 'person' (bis 0.91.2 'basti', wird weiter gelesen) oder 'claude' (shared/person.ts)
    if (!istPerson(d?.verknuepft) && d?.verknuepft !== 'claude') fehler([...dp, 'verknuepft'], t('verknuepft muss person oder claude sein.'))
    const zu = Array.isArray(d?.zu) ? d.zu : d?.zu === undefined ? [] : [d.zu]
    for (const z of zu as unknown[]) {
      if (!produktIds.has(String(z)) && !ids.includes(String(z))) hinweis([...dp, 'zu'], t('"{z}" ist weder Produkt noch Ansatz dieses Eintrags.', { z: String(z) }))
    }
  })

  return b
}

function pruefeHerkunft(h: unknown, pfad: Pfad, fehler: (p: Pfad, m: string) => void): void {
  if (h === undefined) return
  if (!h || typeof h !== 'object' || Array.isArray(h)) return fehler(pfad, t('herkunft braucht die Form { feld: quelle }.'))
  for (const [feld, quelle] of Object.entries(h as Roh)) {
    if (!HERKUNFT.includes(String(quelle))) fehler([...pfad, feld], t('Unbekannte Herkunft "{quelle}".', { quelle: String(quelle) }))
  }
}

// leere Stoffzeile ohne Namen und ohne Werte (nur Rolle, Bezug, Stufe): Platzhalter, den ein neuer Eintrag mitbringt
export function istPlatzhalter(z: unknown): boolean {
  if (!z || typeof z !== 'object') return false
  const r = z as Record<string, unknown>
  return !String(r.name ?? '').trim() && Object.keys(r).every((k) => ['name', 'rolle', 'bezug', 'stufe'].includes(k))
}
