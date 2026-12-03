// Karte zu einer Verbindung, im Stammbaum und in der Stoffdatenbank gleich (seit 07.11.2026 eigene Datei): Weg
// hierher mit Gesamtausbeute, ähnliche Reaktionen, Lagerorte (eigene und aus dem Kataster), hergestellt, eingesetzt,
// theoretisch übrig. Alles Gerechnete ist berechnet und wird nicht gespeichert; Lagerorte speichert die App in
// Laborbuch\_Lagerorte.json.
import { useEffect, useState, type FormEvent } from 'react'
import type { LagerEintrag, StammbaumQuelle } from '../../shared/typen'
import type { Kante, Knoten, Reaktion } from '../../shared/stammbaum'
import { mengenbilanz, type Bilanz, type BilanzZeile, type Zuordnung } from '../../shared/mengenbilanz'
import { gesamtausbeute, kantenSchluessel } from '../../shared/weg'
import { imBestand } from '../../shared/stoffsuche'
import { useStoffe } from './stoffe'
import { deutsch, heute } from './format'
import { inchiSchluessel } from './strukturen'
import { api } from './api'
import { t } from '../../shared/sprache'
import { Hinweise } from './Bearbeitbar'

export const tief = (s: string) => s.replace(/\d/g, (c) => '₀₁₂₃₄₅₆₇₈₉'[Number(c)])

type Roh = Record<string, unknown>
const liste = (v: unknown): Roh[] => (Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : [])
export const masseText = (mg: number) => (Math.abs(mg) >= 1000 ? `${deutsch(mg / 1000, 2)} g` : `${deutsch(mg, Math.abs(mg) >= 10 ? 0 : 1)} mg`)
export const mengeText = (mmol: number) => (Math.abs(mmol) >= 1 ? `${deutsch(mmol, 2)} mmol` : `${deutsch(mmol * 1000, 0)} µmol`)

// Daten der Mengenbilanz (für die Karte und die Spalte „übrig“ der Stoffdatenbank): Felder der Einträge und die
// InChIKeys aller SMILES in Stoff- und Produktzeilen. Gelesen wird nur, nichts gespeichert.
export type BilanzDaten = { eintraege: Map<string, Roh>; schluessel: Map<string, string>; nichtGelesen: Set<string> }
export async function ladeBilanzDaten(nummern: Iterable<string>, info: Map<string, StammbaumQuelle>): Promise<BilanzDaten> {
  const eintraege = new Map<string, Roh>()
  // einzeln abgesichert: ein Eintrag, der sich gerade nicht lesen lässt (z. B. während Nextcloud ihn ersetzt), fehlt nur
  // selbst und steht dann in der Bilanz unter „nicht mitgerechnet“
  const gelesen = await Promise.all(
    [...new Set(nummern)].map(async (nr) => {
      const q = info.get(nr)
      return [nr, q ? await api.eintrag(q.ordner).catch(() => null) : null] as const
    })
  )
  const nichtGelesen = new Set<string>()
  for (const [nr, e] of gelesen) {
    if (e) eintraege.set(nr, e.felder)
    else if (info.has(nr)) nichtGelesen.add(nr)
  }
  const smiles = [...eintraege.values()]
    .flatMap((f) => liste(f.ansaetze).flatMap((a) => [...liste(a.stoffe), ...liste(a.produkte)]))
    .map((r) => (typeof r.smiles === 'string' ? r.smiles : ''))
    .filter(Boolean)
  const schluessel = smiles.length ? await inchiSchluessel(smiles).catch(() => new Map<string, string>()) : new Map<string, string>()
  return { eintraege, schluessel, nichtGelesen }
}
// Mengenbilanz einer Verbindung; „einziges Produkt“ laut den Schemata der Einträge
export function bilanzVon(k: { id: string; formel?: string; erzeugtIn: string[]; verwendetIn: string[] }, d: BilanzDaten, reaktionen: Reaktion[]): Bilanz {
  const einziges = (nr: string) => {
    const r = reaktionen.find((x) => x.nr === nr)
    return !!r && r.produkte.length === 1 && r.produkte[0].schluessel === k.id
  }
  const b = mengenbilanz({ schluessel: k.id, formel: k.formel, erzeugtIn: k.erzeugtIn, verwendetIn: k.verwendetIn }, d.eintraege, (x) => d.schluessel.get(x)?.split('-')[0], einziges)
  // nicht gelesen ist nicht „keine passende Zeile“: getrennt nennen (Prüfung vom 08.11.2026)
  const ng = [...new Set([...k.erzeugtIn, ...k.verwendetIn])].filter((nr) => d.nichtGelesen.has(nr))
  return ng.length ? { ...b, ohneZeile: b.ohneZeile.filter((nr) => !d.nichtGelesen.has(nr)), nichtGelesen: ng } : b
}
const ZUORDNUNG: Record<Zuordnung, string> = {
  struktur: 'über die Struktur zugeordnet',
  verweis: 'über den Verweis auf das Produkt zugeordnet',
  molmasse: 'über die Molmasse zugeordnet',
  einziges: 'einziges Produkt des Eintrags laut Schema'
}

// Weg zur Verbindung (P3): je Stufe der längsten Folge die Ausbeuten aus den Tabellen der Einträge und daraus die
// Gesamtausbeute. Fehlt in einer Stufe jede Ausbeute, gibt es keine Gesamtausbeute (nichts geschätzt). Alles berechnet.
type StufeAusbeute = { kante: Kante; werte: { nr: string; ansatz: string; prozent: number }[]; ohne: string[] }
const prozentText = (p: number) => `${deutsch(p, p < 10 ? 1 : 0)} %`
function WegAusbeute({ kette, nachId, info, reaktionen, oeffne, farbe }: { kette: Kante[]; nachId: Map<string, Knoten>; info: Map<string, StammbaumQuelle>; reaktionen: Reaktion[]; oeffne: (ordner: string) => void; farbe?: (nr: string) => string }) {
  const [stufen, setStufen] = useState<StufeAusbeute[] | null>(null)
  const schluesselKette = kette.map(kantenSchluessel).join('|')
  useEffect(() => {
    let ab = false
    setStufen(null)
    ;(async () => {
      const eintraege = new Map<string, Roh>()
      for (const nr of new Set(kette.flatMap((k) => k.nr))) {
        const q = info.get(nr)
        const e = q ? await api.eintrag(q.ordner) : null
        if (e) eintraege.set(nr, e.felder)
      }
      const smiles = [...eintraege.values()]
        .flatMap((f) => liste(f.ansaetze).flatMap((a) => liste(a.produkte)))
        .map((r) => (typeof r.smiles === 'string' ? r.smiles : ''))
        .filter(Boolean)
      const schluessel = smiles.length ? await inchiSchluessel(smiles).catch(() => new Map<string, string>()) : new Map<string, string>()
      const aus = kette.map((kante): StufeAusbeute => {
        const z = nachId.get(kante.nach)
        if (!z) return { kante, werte: [], ohne: kante.nr }
        const einziges = (nr: string) => {
          const r = reaktionen.find((x) => x.nr === nr)
          return !!r && r.produkte.length === 1 && r.produkte[0].schluessel === z.id
        }
        const b = mengenbilanz({ schluessel: z.id, formel: z.formel, erzeugtIn: kante.nr, verwendetIn: [] }, eintraege, (x) => schluessel.get(x)?.split('-')[0], einziges)
        const werte = b.hergestellt.filter((x) => typeof x.prozent === 'number').map((x) => ({ nr: x.nr, ansatz: x.ansatz, prozent: x.prozent as number }))
        return { kante, werte, ohne: kante.nr.filter((nr) => !werte.some((w) => w.nr === nr)) }
      })
      if (!ab) setStufen(aus)
    })().catch(() => !ab && setStufen([]))
    return () => {
      ab = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schluesselKette, info, reaktionen])
  if (!kette.length) return null
  if (!stufen) return <p className="klein">{t('Weg wird gelesen …')}</p>
  const g = gesamtausbeute(stufen.map((s) => s.werte.map((w) => w.prozent)))
  const fehlt = stufen.findIndex((s) => !s.werte.length)
  return (
    <div className="weg-karte">
      <h4>{t('Weg hierher')}</h4>
      <ol className="weg-stufen">
        {stufen.map((s, i) => (
          <li key={i}>
            <span className="weg-nr" style={farbe ? { background: farbe(s.kante.nr[0]) } : undefined}>
              {i + 1}
            </span>
            <span className="weg-werte">
              {s.werte.map((w, j) => (
                <span key={j} className="weg-wert">
                  <button type="button" className="mengen-nr" onClick={() => oeffne(info.get(w.nr)?.ordner ?? w.nr)}>
                    {w.nr}
                  </button>{' '}
                  <span className="ber">{prozentText(w.prozent)}</span>
                </span>
              ))}
              {s.ohne.map((nr) => (
                <span key={nr} className="weg-wert">
                  <button type="button" className="mengen-nr" onClick={() => oeffne(info.get(nr)?.ordner ?? nr)}>
                    {nr}
                  </button>{' '}
                  <span className="klein">{t('ohne Ausbeute')}</span>
                </span>
              ))}
            </span>
          </li>
        ))}
      </ol>
      {stufen.length === 1 && g ? null : g ? (
        <div className="mengen-summe" title={t('Gesamtausbeute über alle Stufen (berechnet)')}>
          <span>{t('Gesamtausbeute über {n} Stufen', { n: stufen.length })}</span>
          <span className="mengen-wert ber">{Math.abs(g.max - g.min) < 0.05 ? prozentText(g.max) : `${deutsch(g.min, g.min < 10 ? 1 : 0)}–${prozentText(g.max)}`}</span>
        </div>
      ) : (
        <p className="klein">{t('Keine Gesamtausbeute, weil in Stufe {n} keine Ausbeute steht.', { n: fehlt + 1 })}</p>
      )}
    </div>
  )
}

// Mengen einer Verbindung (Klick auf eine Struktur): hergestellt, in Folgereaktionen eingesetzt, theoretisch übrig.
// Gerechnet in shared/mengenbilanz.ts mit derselben Rechnung wie die Tabelle; alles hier ist berechnet.
export function MengenKarte({
  k,
  info,
  reaktionen,
  oeffne,
  schliessen,
  kette,
  nachId,
  aehnlich,
  zeigen,
  farbe,
  lager,
  name: nameAusZeilen,
  cas,
  lagerSetzen
}: {
  k: Knoten
  info: Map<string, StammbaumQuelle>
  reaktionen: Reaktion[]
  oeffne: (ordner: string) => void
  schliessen: () => void
  kette: Kante[]
  nachId: Map<string, Knoten>
  aehnlich: { aenderung: string; nr: string[] }[]
  zeigen: (text: string, nrn: string[]) => void
  farbe?: (nr: string) => string
  lager?: LagerEintrag
  name?: string
  cas?: string
  lagerSetzen?: (schluessel: string, eintrag: LagerEintrag) => Promise<string | null>
}) {
  const [b, setB] = useState<Bilanz | null>(null)
  const [fehler, setFehler] = useState('')
  useEffect(() => {
    let ab = false
    setB(null)
    setFehler('')
    ;(async () => {
      const d = await ladeBilanzDaten([...k.erzeugtIn, ...k.verwendetIn], info)
      if (!ab) setB(bilanzVon(k, d, reaktionen))
    })().catch((x) => !ab && setFehler(String(x)))
    return () => {
      ab = true
    }
  }, [k.id, k.formel, k.erzeugtIn, k.verwendetIn, info, reaktionen])
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'Escape') schliessen()
    }
    document.addEventListener('keydown', taste)
    return () => document.removeEventListener('keydown', taste)
  }, [schliessen])

  const name = b ? (b.hergestellt.find((x) => x.name)?.name ?? b.eingesetzt.find((x) => x.name)?.name ?? '') : ''
  const zeile = (x: BilanzZeile, i: number) => (
    <li key={i} title={t(ZUORDNUNG[x.zuordnung]) + (x.quelle === 'berechnet' ? '; ' + t('Menge aus den Äquivalenten berechnet') : x.quelle === 'eingetragen' ? '; ' + t('Menge eingetragen') : '')}>
      <button type="button" className="mengen-nr" onClick={() => oeffne(info.get(x.nr)?.ordner ?? x.nr)}>
        {x.nr}
      </button>
      <span className="mengen-ansatz">{x.ansatz}</span>
      <span className={'mengen-wert' + (x.quelle === 'berechnet' ? ' ber' : '')}>
        {x.mg !== null ? masseText(x.mg) : x.mmol !== null ? '' : t('ohne Menge')}
        {x.mmol !== null && <small>{mengeText(x.mmol)}</small>}
      </span>
      <span className="mengen-wie">{x.zuordnung === 'molmasse' ? 'M' : x.zuordnung === 'einziges' ? '1' : ''}</span>
    </li>
  )
  return (
    <div className="mengen-karte" data-klick role="dialog" aria-label={t('Mengen der Verbindung')}>
      <div className="mengen-kopf">
        <span>
          <strong>{name || (k.formel ? tief(k.formel.replace(/\s+/g, '')) : t('Mengen'))}</strong>
          {name && k.formel && <span className="mengen-formel">{tief(k.formel.replace(/\s+/g, ''))}</span>}
        </span>
        <button type="button" className="mengen-zu" onClick={schliessen} aria-label={t('Schließen')} title={t('Schließen')}>
          ✕
        </button>
      </div>
      <WegAusbeute kette={kette} nachId={nachId} info={info} reaktionen={reaktionen} oeffne={oeffne} farbe={farbe} />
      {aehnlich.length > 0 && (
        <div className="weg-karte" title={t('Gleiche Änderung der Summenformel (kein Strukturvergleich)')}>
          <h4>{t('Ähnliche Reaktionen')}</h4>
          {aehnlich.map((a, i) => (
            <p key={i} className="aehnlich-zeile">
              <span className="aehnlich-formel">{tief(a.aenderung)}</span>{' '}
              {a.nr.length ? (
                <>
                  {t('auch in')}{' '}
                  {a.nr.slice(0, 6).map((nr) => (
                    <button key={nr} type="button" className="mengen-nr" onClick={() => oeffne(info.get(nr)?.ordner ?? nr)}>
                      {nr}
                    </button>
                  ))}
                  {a.nr.length > 6 ? ' …' : ''}{' '}
                  <button type="button" className="aehnlich-zeigen" onClick={() => zeigen(a.aenderung, a.nr)}>
                    {t('im Stammbaum zeigen')}
                  </button>
                </>
              ) : (
                <span className="klein">{t('sonst nirgends')}</span>
              )}
            </p>
          ))}
        </div>
      )}
      <LagerAbschnitt k={k} lager={lager} name={nameAusZeilen} cas={cas} lagerSetzen={lagerSetzen} />
      {fehler ? (
        <p className="fehler-text">{fehler}</p>
      ) : !b ? (
        <p className="klein">{t('Mengen werden gelesen …')}</p>
      ) : (
        <>
          <h4>{t('Hergestellt')}</h4>
          {b.hergestellt.length ? <ul className="mengen-liste">{b.hergestellt.map(zeile)}</ul> : <p className="klein">{k.erzeugtIn.length ? t('Keine passende Produktzeile.') : t('Ausgangsstoff, in keinem Eintrag hergestellt.')}</p>}
          <h4>{t('Eingesetzt')}</h4>
          {b.eingesetzt.length ? <ul className="mengen-liste">{b.eingesetzt.map(zeile)}</ul> : <p className="klein">{k.verwendetIn.length ? t('Keine passende Zeile in den Folgereaktionen.') : t('In keinem späteren Eintrag eingesetzt.')}</p>}
          {b.uebrig_mmol !== null && (
            // die Erklärung als Tooltip statt als Absatz darunter (Wunsch vom 28.10.2026)
            <div
              className={'mengen-summe' + (b.uebrig_mmol < 0 ? ' minus' : '')}
              title={t('Berechnet aus den Tabellen der Einträge')}
            >
              <span>
                {t('Theoretisch übrig')}
                {/* was kursiv, M und 1 bedeuten, im ⓘ statt im Tooltip (Rückmeldung 08.11.2026) */}
                <Hinweise warnungen={[]} hinweise={[]} info={<p className="info-text">{t('Berechnet aus den Tabellen der Einträge, kursiv aus den Äquivalenten. M: über die Molmasse zugeordnet, 1: einziges Produkt laut Schema.')}</p>} />
              </span>
              <span className="mengen-wert ber">
                {b.uebrig_mg !== null ? masseText(b.uebrig_mg) : ''}
                <small>{mengeText(b.uebrig_mmol)}</small>
              </span>
            </div>
          )}
          {b.uebrig_mmol !== null && b.uebrig_mmol < 0 && <p className="klein">{t('Mehr eingesetzt als hier hergestellt, z. B. aus einem weiteren Ansatz oder gekauft.')}</p>}
          {b.ohneMenge.length > 0 && <p className="klein">{t('Ohne Menge: {nummern}.', { nummern: b.ohneMenge.join(', ') })}</p>}
          {b.ohneZeile.length > 0 && <p className="klein">{t('Keine passende Zeile in {nummern}; dort nicht mitgerechnet.', { nummern: b.ohneZeile.join(', ') })}</p>}
          {!!b.nichtGelesen?.length && <p className="fehler-text">{t('{nummern} ließ sich gerade nicht lesen; dort nicht mitgerechnet.', { nummern: b.nichtGelesen.join(', ') })}</p>}
        </>
      )}
    </div>
  )
}


// Lagerorte einer Verbindung (Rückmeldung vom 07.11.2026: „Zudem soll man hier und auch im Stammbaum neue Lagerorte
// hinzufügen können“): eigene aus Laborbuch\_Lagerorte.json, darunter, was das Chemikalienkataster zum Namen oder zur
// CAS kennt
function LagerAbschnitt({ k, lager, name, cas, lagerSetzen }: { k: Knoten; lager?: LagerEintrag; name?: string; cas?: string; lagerSetzen?: (schluessel: string, eintrag: LagerEintrag) => Promise<string | null> }) {
  const stoffe = useStoffe()
  const [form, setForm] = useState(false)
  const [ort, setOrt] = useState('')
  const [menge, setMenge] = useState('')
  const [notiz, setNotiz] = useState('')
  const [meldung, setMeldung] = useState('')
  useEffect(() => {
    setForm(false)
    setMeldung('')
  }, [k.id])
  const orte = lager?.orte ?? []
  const kataster = name || cas ? imBestand(name ?? '', cas ?? '', stoffe).lager : []
  const speichere = async (neu: LagerEintrag['orte']) => {
    if (!lagerSetzen) return
    const f = await lagerSetzen(k.id, { name: name || lager?.name || '', formel: (k.formel ?? '').replace(/\s+/g, ''), orte: neu })
    setMeldung(f ?? '')
  }
  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    if (!ort.trim()) return
    await speichere([...orte, { ort: ort.trim(), ...(menge.trim() ? { menge: menge.trim() } : {}), ...(notiz.trim() ? { notiz: notiz.trim() } : {}), datum: heute() }])
    setOrt('')
    setMenge('')
    setNotiz('')
    setForm(false)
  }
  if (!lagerSetzen && !orte.length && !kataster.length) return null
  return (
    <div className="weg-karte">
      <h4>{t('Lagerorte')}</h4>
      {orte.length > 0 && (
        <ul className="lager-liste">
          {orte.map((o, i) => (
            <li key={i} title={o.datum ? t('eingetragen am {datum}', { datum: o.datum.split('-').reverse().join('.') }) : undefined}>
              <span className="lager-ort">{o.ort}</span>
              {o.menge && <span>{o.menge}</span>}
              {o.notiz && <span className="klein">{o.notiz}</span>}
              {lagerSetzen && (
                <button type="button" className="lager-weg" aria-label={t('{ort} entfernen', { ort: o.ort })} title={t('{ort} entfernen', { ort: o.ort })} onClick={() => void speichere(orte.filter((_, j) => j !== i))}>
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {kataster.map((o, i) => (
        <p key={'k' + i} className="klein" title={t('aus dem Chemikalienkataster')}>
          {t('Kataster')}: {o.ort}
          {o.menge ? ` · ${o.menge}` : ''}
        </p>
      ))}
      {!orte.length && !kataster.length && <p className="klein">{t('Noch kein Lagerort eingetragen.')}</p>}
      {lagerSetzen &&
        (form ? (
          <form className="lager-form" onSubmit={absenden} onKeyDown={(e) => e.key === 'Escape' && setForm(false)}>
            <input value={ort} onChange={(e) => setOrt(e.target.value)} placeholder={t('Ort, z. B. Box 3, Fach 2')} aria-label={t('Lagerort')} autoFocus required />
            <input value={menge} onChange={(e) => setMenge(e.target.value)} placeholder={t('Menge, z. B. 120 mg')} aria-label={t('Menge')} />
            <input className="lager-notiz" value={notiz} onChange={(e) => setNotiz(e.target.value)} placeholder={t('Notiz, z. B. unter Argon')} aria-label={t('Notiz')} />
            <div className="lager-knoepfe">
              <button type="submit" className="knopf">
                {t('Speichern')}
              </button>
              <button type="button" className="knopf zweit" onClick={() => setForm(false)}>
                {t('Abbrechen')}
              </button>
            </div>
          </form>
        ) : (
          <button type="button" className="lager-dazu" onClick={() => setForm(true)}>
            + {t('Lagerort dazu')}
          </button>
        ))}
      {meldung && <p className="fehler-text">{meldung}</p>}
    </div>
  )
}
