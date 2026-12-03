// Peptidsynthese im Eintrag (synthese: peptid): Sequenz als Bausteine wie im SPPS Planner (oder ein Schema aus
// einem verbundenen Zeichenprogramm wie ChemDraw für stark veränderte Peptide), Bedingungen, Einwaage je Kupplung von C nach N, Produkt mit TFA-Salz und
// Ausbeute, Eigenschaften. Gerechnet wird in shared/peptid.ts; im Eintrag stehen nur die Eingaben.
// 26.10.2026 (Wünsche): ohne erklärende Anmerkungen, Einwaage wahlweise je Kupplung oder aus Stammlösungen, mit
// 0 bis 2 Nachkommastellen, als PDF; daneben per Umschalter eine SPPS-Checkliste zum Abhaken; D-Form je Baustein.
// Was Claude eingetragen hat, trägt das kleine Claude-Zeichen (herkunft im Feld peptid, von: claude je Position).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ADDITIVE,
  AKTIVATOREN,
  ALTERNATIVEN,
  BASEN,
  HARZE,
  LOESUNGSMITTEL,
  PROTON,
  SONDER,
  STAMM_VORGABEN,
  STANDARD,
  TFA_MW,
  VORGABEN,
  abgehakt,
  alsD,
  checkliste,
  einbuchstaben,
  einheiten,
  ende,
  epsilon280,
  globaleBedingungen,
  gravy,
  harz_mg,
  istD,
  kupplungen,
  ladung,
  leseSequenz,
  massstab_mmol,
  mitNeuerSequenz,
  nEnde,
  ohnePosition,
  peptid,
  pI,
  pseudoprolin,
  stammKonz,
  stammloesungen,
  stellen,
  tfaGruppen,
  vorlage,
  zahl,
  type Einheit,
  type Kupplung,
  type StammArt
} from '../../shared/peptid'
import { felderAusStruktur, peptidAusSmiles, peptidSmiles, resteSchluessel } from '../../shared/peptidSmiles'
import type { Aenderung, Pfad } from '../../shared/typen'
import { reinheitOhneProzent } from '../../shared/stoechiometrie'
import { api } from './api'
import { Bearbeitbar, Hinweise } from './Bearbeitbar'
import { setzeOderEntferne, type Aendern } from './bearbeiten'
import { ClaudeZeichen, claudeText } from './ClaudeZeichen'
import { deutsch, dezimal } from './format'
import { Formel } from './Formel'
import { appsGeladen, gewaehlt, useApps } from './appWahl'
import { aggrescanPeptid, hotSpots, HST } from '../../shared/aggrescan'
import { istEingeklappt, KlappSymbol, merkeEingeklappt } from './Kasten'
import { ProgrammWahl } from './Programme'
import { t } from '../../shared/sprache'

type Roh = Record<string, unknown>
const text = (v: unknown) => (v === undefined || v === null ? '' : String(v))
const liste = (v: unknown): Roh[] => (Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : [])
const ml = (x: number | null) => (x !== null && Number.isFinite(x) ? deutsch(x, 2) : '–')

const ENDEN = [
  { wert: 'amid', text: '-NH₂ (Amid)' },
  { wert: 'saeure', text: '-OH (Säure)' },
  { wert: 'hydrazid', text: '-NHNH₂ (Hydrazid)' }
]

// Ansicht unter den Bedingungen: Einwaage oder Checkliste (je Rechner gemerkt)
type Ansicht = 'einwaage' | 'checkliste'
const ANSICHT_SPEICHER = 'laborbuch.peptidAnsicht'
function gemerkteAnsicht(): Ansicht {
  try {
    return localStorage.getItem(ANSICHT_SPEICHER) === 'checkliste' ? 'checkliste' : 'einwaage'
  } catch {
    return 'einwaage'
  }
}

// Verbindung zwischen Sequenz und Struktur für den Schema-Kasten (ChemDraw): SMILES des Peptids (oder warum es keine
// gibt), ein Zähler, der beim Umschalten auf ChemDraw steigt, ob eine Struktur zur Sequenz passt, und was mit einer
// in ChemDraw gespeicherten Struktur geschieht
export type PeptidVerbindung = { smiles: string | null; fehlt: string | null; wechsel: number; passt: (smiles: string) => boolean; beiStruktur: (smiles: string) => void }

type Props = {
  ansatz: Roh
  ap: Pfad
  nr: string
  ansatzName: string
  aendern: Aendern | null
  schema: (peptid: PeptidVerbindung) => ReactNode // Schema-Kasten mit dem gewählten Zeichenprogramm
  ohneAblauf?: boolean // Einwaage und Checkliste stehen im eigenen Modul (PeptidPlan, seit 12.11.2026)
  ohneProdukt?: boolean // Produkt und Eigenschaften stehen im eigenen Modul (PeptidProdukt, seit 13.11.2026)
}

export function PeptidAnsatz({ ansatz, ap, nr, ansatzName, aendern, schema, ohneAblauf, ohneProdukt }: Props) {
  // Bedingungen oben rechts einklappbar (Rückmeldung vom 13.11.2026), gemerkt pro Rechner wie die Kästen
  const [bedZu, setBedZu] = useState(() => istEingeklappt('peptid-bedingungen'))
  const p = (ansatz.peptid && typeof ansatz.peptid === 'object' ? ansatz.peptid : {}) as Roh
  const pp: Pfad = [...ap, 'peptid']
  const a = aendern
  // Sequenz (eingebaut) oder ein verbundenes Zeichenprogramm, oben rechts wählbar
  const programm = gewaehlt(useApps(), 'peptid')
  const [offen, setOffen] = useState<number | null>(null) // Position, deren Bausteinauswahl offen ist

  const aendere = (ae: Aenderung[], was: string) => a?.(ae, `${ansatzName} › ${was}`)
  // von Hand geändert: das Claude-Zeichen an diesem Feld fällt weg
  const herkunft = p.herkunft && typeof p.herkunft === 'object' ? (p.herkunft as Roh) : null
  const ohneMarke = (feld: string): Aenderung[] =>
    herkunft && feld in herkunft ? [Object.keys(herkunft).length === 1 ? { art: 'entferne', pfad: [...pp, 'herkunft'] } : { art: 'entferne', pfad: [...pp, 'herkunft', feld] }] : []
  const vonClaude = (feld: string) => herkunft?.[feld] === 'claude'
  const setzeP = (feld: string, wert: unknown, was: string) => aendere([setzeOderEntferne([...pp, feld], wert), ...ohneMarke(feld)], was)
  const setzeFelder = (neu: Record<string, unknown>, was: string) => aendere(Object.entries(neu).map(([k, v]) => setzeOderEntferne([...pp, k], v)), was)
  const wert = (feld: keyof typeof VORGABEN) => (p[feld] !== undefined && p[feld] !== '' ? p[feld] : VORGABEN[feld])

  const sequenz = leseSequenz(text(p.sequenz)).sequenz
  const units = einheiten(p)
  const bausteine = liste(p.bausteine)
  const doppelt = (Array.isArray(p.doppelt) ? p.doppelt : []).map((x) => zahl(x))
  const eigene = liste(p.bedingungen)

  // Sequenz neu: Abweichungen bleiben, wo dieselben Buchstaben an derselben Stelle stehen, sonst fallen sie weg
  const neueSequenz = (eingabe: string) => {
    const neu = mitNeuerSequenz(p, eingabe)
    if (neu) aendere([...Object.entries(neu).map(([k, v]) => setzeOderEntferne([...pp, k], v)), ...ohneMarke('sequenz')], t('Sequenz'))
  }

  // Baustein an einer Position (alt, sonder, eigen, psi) oder zurück zum Standard (null)
  const setzeBaustein = (e: Einheit, b: { name: string; mw: number; art: string; bis?: number } | null, was: string) => {
    const rest = bausteine.filter((x) => zahl(x.pos) !== e.pos && !(b?.bis && zahl(x.pos) === b.bis))
    const neu = b ? [...rest, { pos: e.pos, ...(b.bis ? { bis: b.bis } : {}), name: b.name, mw: String(b.mw), art: b.art }] : rest
    neu.sort((x, y) => zahl(x.pos) - zahl(y.pos))
    aendere([setzeOderEntferne([...pp, 'bausteine'], neu.length ? neu : undefined)], was)
  }
  const setzeDoppelt = (positionen: number[], an: boolean, was: string) => {
    const s = new Set(doppelt)
    for (const x of positionen) if (an) s.add(x)
    else s.delete(x)
    const neu = [...s].sort((x, y) => x - y)
    aendere([setzeOderEntferne([...pp, 'doppelt'], neu.length ? neu : undefined)], was)
  }
  const setzeEigene = (pos: number, b: Roh | null, was: string) => {
    const rest = eigene.filter((x) => zahl(x.pos) !== pos)
    const ohneVon = b ? Object.fromEntries(Object.entries(b).filter(([k]) => k !== 'von' && k !== 'pos')) : null
    const neu = ohneVon ? [...rest, { pos, ...ohneVon }].sort((x, y) => zahl(x.pos) - zahl(y.pos)) : rest
    aendere([setzeOderEntferne([...pp, 'bedingungen'], neu.length ? neu : undefined)], was)
  }
  const entfernePosition = (e: Einheit) => {
    setOffen(null)
    setzeFelder(ohnePosition(p, e.pos), t('Position {pos} entfernt', { pos: e.pos }))
  }

  const wahl = <ProgrammWahl orte={['peptid']} className="schema-wahl peptid-wahl" titel={t('Zeichnen mit')} />

  // Sequenz ↔ Struktur (Wunsch vom 26.10.2026): beim Umschalten von der Sequenz auf ChemDraw zeichnet ChemDraw
  // die Sequenz; eine dort gespeicherte Struktur kommt als Sequenz zurück (wo ein Rest gleich bleibt, bleibt auch der
  // Baustein des Eintrags, z. B. Asp(OMpe) oder ein Pseudoprolin)
  // vorher: undefined, solange der Programmstand noch nicht geladen ist (sein Eintreffen ist kein Umschalten)
  const geladen = appsGeladen()
  const vorher = useRef<string | null | undefined>(geladen ? (programm?.id ?? null) : undefined)
  const [wechsel, setWechsel] = useState(0)
  const [strukturMeldung, setStrukturMeldung] = useState('')
  useEffect(() => {
    if (!geladen) return
    const jetzt = programm?.id ?? null
    if (vorher.current === null && jetzt && programm?.chemdraw) setWechsel((w) => w + 1)
    if (vorher.current !== jetzt) setStrukturMeldung('')
    vorher.current = jetzt
  }, [programm?.id, geladen])
  const ps = peptidSmiles(p)
  const verbindung: PeptidVerbindung = {
    smiles: 'smiles' in ps ? ps.smiles : null,
    fehlt: 'fehler' in ps ? ps.fehler : null,
    wechsel,
    passt: (s) => {
      const e = peptidAusSmiles(s)
      return !('fehler' in e) && felderAusStruktur(p, e) === null
    },
    beiStruktur: (s) => {
      const e = peptidAusSmiles(s)
      if ('fehler' in e) return setStrukturMeldung(t('{fehler} Die Sequenz bleibt, wie sie ist.', { fehler: e.fehler }))
      if ('fehlt' in resteSchluessel(p)) return setStrukturMeldung(t('Ein eigener Baustein ohne Struktur ist dabei; die Sequenz bleibt, wie sie ist.'))
      const f = felderAusStruktur(p, e)
      if (!f) return setStrukturMeldung('')
      aendere([...Object.entries(f).map(([k, v]) => setzeOderEntferne([...pp, k], v)), ...ohneMarke('sequenz')], t('Sequenz aus ChemDraw'))
      setStrukturMeldung(t('Sequenz aus ChemDraw übernommen: {sequenz}', { sequenz: einbuchstaben({ ...p, ...f }) }))
    }
  }

  const offeneEinheit = offen !== null ? units.find((u) => u.pos === offen) : undefined
  const kupp = kupplungen(p)
  const harz = harz_mg(p)
  // Feld der Bedingungen mit Claude-Zeichen, wenn Claude es eingetragen hat
  const F = (label: string, feld: string, inhalt: ReactNode) => (
    <Feld label={label} claude={vonClaude(feld) || vonClaude(`aequiv_${feld}`)}>
      {inhalt}
    </Feld>
  )

  return (
    <div className="peptid">
      {programm ? (
        <div className="peptid-schema">
          {wahl}
          {schema(verbindung)}
          {strukturMeldung && (
            <p className="schema-meldung" role="status">
              {strukturMeldung}
            </p>
          )}
        </div>
      ) : (
        <div className="peptid-kasten">
          {wahl}
          <div className="peptid-sequenz-zeile">
            <span className="peptid-ende">
              <Bearbeitbar
                art="auswahl"
                wert={nEnde(p)}
                optionen={[
                  { wert: 'frei', text: 'H-' },
                  { wert: 'Ac', text: 'Ac-' }
                ]}
                anzeige={nEnde(p) === 'Ac' ? 'Ac-' : 'H-'}
                label={t('N-Terminus')}
                speichern={a ? (w) => setzeP('n_terminus', w === 'frei' ? undefined : w, t('N-Terminus')) : null}
              />
            </span>
            <span className="peptid-sequenz">
              <Bearbeitbar wert={sequenz} label={t('Sequenz (Einbuchstabencode, N → C)')} platzhalter={t('Sequenz')} speichern={a ? neueSequenz : null} />
              {vonClaude('sequenz') && <ClaudeZeichen klein titel={claudeText('Sequenz eingetragen')} />}
            </span>
            <span className="peptid-ende">
              <Bearbeitbar
                art="auswahl"
                wert={ende(p)}
                optionen={ENDEN.map((x) => ({ ...x, text: t(x.text) }))}
                anzeige={{ amid: '-NH₂', saeure: '-OH', hydrazid: '-NHNH₂' }[ende(p)]}
                label={t('C-Terminus')}
                speichern={a ? (w) => setzeP('c_terminus', w, t('C-Terminus')) : null}
              />
            </span>
          </div>
          {units.length > 0 && (
            <div className="peptid-chips">
              {units.map((u) => {
                const claude = bausteine.some((b) => zahl(b.pos) === u.pos && b.von === 'claude') || eigene.some((b) => zahl(b.pos) === u.pos && b.von === 'claude')
                return (
                  <button
                    key={u.pos}
                    type="button"
                    className={`peptid-chip ${u.art}` + (offen === u.pos ? ' offen' : '')}
                    onClick={() => setOffen(offen === u.pos ? null : u.pos)}
                    title={`${u.name} · ${deutsch(u.mw, 1)} g/mol`}
                    disabled={!a}
                  >
                    <span className="peptid-chip-kopf">
                      <span className="peptid-chip-nr">{u.pos}</span>
                      <strong>{istD(u.name) ? u.codes.map((c) => c.toLowerCase()).join('·') : u.codes.join('·')}</strong>
                      {u.doppelt && <span className="peptid-marke">2×</span>}
                      {u.bedingungen && <span className="peptid-marke">★</span>}
                      {claude && <ClaudeZeichen klein titel={claudeText('an dieser Position eingetragen')} />}
                    </span>
                    <span className="peptid-chip-name">{u.name.replace(/^Fmoc-/, '').replace(/-OH$/, '')}</span>
                  </button>
                )
              })}
            </div>
          )}
          {offeneEinheit && a && (
            <BausteinWahl
              e={offeneEinheit}
              links={units[units.indexOf(offeneEinheit) - 1]}
              p={p}
              doppelt={doppelt}
              eigene={eigene.find((b) => zahl(b.pos) === offeneEinheit.pos) ?? null}
              setzeBaustein={setzeBaustein}
              setzeDoppelt={setzeDoppelt}
              setzeEigene={setzeEigene}
              entferne={entfernePosition}
              schliessen={() => setOffen(null)}
            />
          )}
        </div>
      )}

      <div className={'peptid-bedingungen-huelle' + (bedZu ? ' zu' : '')}>
      <button
        type="button"
        className="peptid-klappe"
        onClick={() => {
          merkeEingeklappt('peptid-bedingungen', !bedZu)
          setBedZu(!bedZu)
        }}
        aria-expanded={!bedZu}
        title={bedZu ? t('Aufklappen') : t('Einklappen')}
        aria-label={bedZu ? t('{titel} aufklappen', { titel: t('Bedingungen') }) : t('{titel} einklappen', { titel: t('Bedingungen') })}
      >
        <KlappSymbol />
      </button>
      {bedZu ? (
        <div className="peptid-bedingungen peptid-bedingungen-kurz">
          <b>{t('Bedingungen')}</b>
          <span>
            {[`${text(wert('massstab_umol'))} µmol`, text(wert('harz')), `${text(wert('aktivator'))} ${text(wert('aequiv_aktivator'))} ${t('Äq.')}`, text(wert('base')), text(wert('loesungsmittel'))].filter((x) => x.trim()).join(' · ')}
          </span>
        </div>
      ) : (
      <div className="peptid-bedingungen">
        {F(t('Maßstab (µmol)'), 'massstab_umol', (
          <Bearbeitbar art="zahl" wert={text(wert('massstab_umol'))} label={t('Maßstab in µmol')} speichern={a ? (w) => setzeP('massstab_umol', w, t('Maßstab')) : null} />
        ))}
        {F(t('Harz'), 'harz', (
          <Bearbeitbar art="auswahl" wert={text(wert('harz'))} optionen={HARZE.map((h) => ({ wert: h.name, text: t(h.name) }))} label={t('Harz')} speichern={a ? (w) => setzeP('harz', w, t('Harz')) : null} />
        ))}
        {F(t('Beladung (mmol/g)'), 'beladung_mmol_g', (
          <Bearbeitbar art="zahl" wert={text(wert('beladung_mmol_g'))} label={t('Beladung in mmol/g')} speichern={a ? (w) => setzeP('beladung_mmol_g', w, t('Beladung')) : null} />
        ))}
        <Feld label={t('Harz einwiegen')}>
          <span className="peptid-gerechnet">{harz !== null ? `${deutsch(harz, 1)} mg` : '–'}</span>
        </Feld>
        {F(t('AS (Äq.)'), 'aequiv_as', (
          <Bearbeitbar art="zahl" wert={text(wert('aequiv_as'))} label={t('Äquivalente Aminosäure')} speichern={a ? (w) => setzeP('aequiv_as', w, t('Äq. Aminosäure')) : null} />
        ))}
        {F(t('Endkonz. AS (M)'), 'konz_M', (
          <Bearbeitbar art="zahl" wert={text(wert('konz_M'))} label={t('Endkonzentration der Aminosäure in mol/L')} speichern={a ? (w) => setzeP('konz_M', w, t('Endkonzentration')) : null} />
        ))}
        {F(t('Aktivator'), 'aktivator', (
          <span className="peptid-paar">
            <Bearbeitbar art="auswahl" wert={text(wert('aktivator'))} optionen={AKTIVATOREN.map((x) => ({ wert: x.name, text: t(x.name) }))} label={t('Aktivator')} speichern={a ? (w) => setzeP('aktivator', w, t('Aktivator')) : null} />
            <Bearbeitbar art="zahl" wert={text(wert('aequiv_aktivator'))} anzeige={t('{n} Äq.', { n: text(wert('aequiv_aktivator')) })} label={t('Äquivalente Aktivator')} speichern={a ? (w) => setzeP('aequiv_aktivator', w, t('Äq. Aktivator')) : null} />
          </span>
        ))}
        {F(t('Additiv'), 'additiv', (
          <span className="peptid-paar">
            <Bearbeitbar art="auswahl" wert={text(wert('additiv'))} optionen={ADDITIVE.map((x) => ({ wert: x.name, text: t(x.name) }))} label={t('Additiv')} speichern={a ? (w) => setzeP('additiv', w, t('Additiv')) : null} />
            <Bearbeitbar art="zahl" wert={text(wert('aequiv_additiv'))} anzeige={t('{n} Äq.', { n: text(wert('aequiv_additiv')) })} label={t('Äquivalente Additiv')} speichern={a ? (w) => setzeP('aequiv_additiv', w, t('Äq. Additiv')) : null} />
          </span>
        ))}
        {F(t('Base'), 'base', (
          <span className="peptid-paar">
            <Bearbeitbar art="auswahl" wert={text(wert('base'))} optionen={BASEN.map((x) => ({ wert: x.name, text: t(x.name) }))} label={t('Base')} speichern={a ? (w) => setzeP('base', w, t('Base')) : null} />
            <Bearbeitbar art="zahl" wert={text(wert('aequiv_base'))} anzeige={t('{n} Äq.', { n: text(wert('aequiv_base')) })} label={t('Äquivalente Base')} speichern={a ? (w) => setzeP('aequiv_base', w, t('Äq. Base')) : null} />
          </span>
        ))}
        {F(t('Lösungsmittel'), 'loesungsmittel', (
          <Bearbeitbar art="auswahl" wert={text(wert('loesungsmittel'))} optionen={LOESUNGSMITTEL.map((x) => ({ wert: x, text: t(x) }))} label={t('Lösungsmittel zum Auffüllen')} speichern={a ? (w) => setzeP('loesungsmittel', w, t('Lösungsmittel')) : null} />
        ))}
        {F(t('Feststoffvolumen'), 'feststoffvolumen', (
          <label className="peptid-haken">
            <input
              type="checkbox"
              checked={(p.feststoffvolumen ?? VORGABEN.feststoffvolumen) !== false}
              disabled={!a}
              onChange={(ev) => setzeP('feststoffvolumen', ev.target.checked, t('Feststoffvolumen'))}
            />
            {t('abziehen (Dichte')} <Bearbeitbar art="zahl" wert={text(wert('feststoff_dichte'))} label={t('Dichte der Feststoffe in g/mL')} speichern={a ? (w) => setzeP('feststoff_dichte', w, t('Dichte der Feststoffe')) : null} /> g/mL)
          </label>
        ))}
      </div>
      )}
      </div>

      {kupp.length > 0 && !ohneAblauf && <Ablauf p={p} pp={pp} kupp={kupp} nr={nr} ansatzName={ansatzName} aendere={aendere} setzeP={setzeP} kann={!!a} />}
      {!ohneProdukt && (
        <>
          <Produkt ansatz={ansatz} ap={ap} p={p} nr={nr} aendere={aendere} kann={!!a} />
          <Eigenschaften p={p} />
        </>
      )}
    </div>
  )
}

// Modul „Einwaage und Checkliste“ (zweite Nutzerin am 12.11.2026: „seppariere die Checkliste/Einwaage vom Modul und mach das
// zu einem eigenen“): dieselbe Ansicht wie unter den Bedingungen, für den gewählten Ansatz
export function PeptidPlan({ ansatz, ap, nr, ansatzName, aendern }: { ansatz: Roh; ap: Pfad; nr: string; ansatzName: string; aendern: Aendern | null }) {
  const p = (ansatz.peptid && typeof ansatz.peptid === 'object' ? ansatz.peptid : {}) as Roh
  const pp: Pfad = [...ap, 'peptid']
  const aendere = (ae: Aenderung[], was: string) => aendern?.(ae, `${ansatzName} › ${was}`)
  const herkunft = p.herkunft && typeof p.herkunft === 'object' ? (p.herkunft as Roh) : null
  const ohneMarke = (feld: string): Aenderung[] =>
    herkunft && feld in herkunft ? [Object.keys(herkunft).length === 1 ? { art: 'entferne', pfad: [...pp, 'herkunft'] } : { art: 'entferne', pfad: [...pp, 'herkunft', feld] }] : []
  const setzeP = (feld: string, wert: unknown, was: string) => aendere([setzeOderEntferne([...pp, feld], wert), ...ohneMarke(feld)], was)
  const kupp = kupplungen(p)
  if (!kupp.length) return <p className="klein">{t('Einwaage und Checkliste erscheinen, sobald die Sequenz eingetragen ist.')}</p>
  return <Ablauf p={p} pp={pp} kupp={kupp} nr={nr} ansatzName={ansatzName} aendere={aendere} setzeP={setzeP} kann={!!aendern} />
}

// Modul „Produkt und Eigenschaften“ (13.11.2026): Formel, Molmasse, TFA-Salz, Ausbeute, Reinheit und die Eigenschaften
// mit Aggrescan-Profil, für den gewählten Ansatz
export function PeptidProdukt({ ansatz, ap, nr, ansatzName, aendern }: { ansatz: Roh; ap: Pfad; nr: string; ansatzName: string; aendern: Aendern | null }) {
  const p = (ansatz.peptid && typeof ansatz.peptid === 'object' ? ansatz.peptid : {}) as Roh
  const aendere = (ae: Aenderung[], was: string) => aendern?.(ae, `${ansatzName} › ${was}`)
  return (
    <div className="peptid">
      <Produkt ansatz={ansatz} ap={ap} p={p} nr={nr} aendere={aendere} kann={!!aendern} />
      <Eigenschaften p={p} />
    </div>
  )
}

function Feld({ label, children, claude }: { label: string; children: ReactNode; claude?: boolean }) {
  return (
    <div className="peptid-feld">
      <span>
        {label}
        {claude && <ClaudeZeichen klein titel={claudeText(`${label} eingetragen`)} />}
      </span>
      {children}
    </div>
  )
}

// Auswahl für eine Position: Doppelkupplung, eigene Bedingungen, Schutzgruppe, D-Form, Pseudoprolin, Sonderbaustein,
// eigener Baustein
function BausteinWahl(props: {
  e: Einheit
  links: Einheit | undefined
  p: Roh
  doppelt: number[]
  eigene: Roh | null
  setzeBaustein: (e: Einheit, b: { name: string; mw: number; art: string; bis?: number } | null, was: string) => void
  setzeDoppelt: (positionen: number[], an: boolean, was: string) => void
  setzeEigene: (pos: number, b: Roh | null, was: string) => void
  entferne: (e: Einheit) => void
  schliessen: () => void
}) {
  const { e, links, p, doppelt, eigene, setzeBaustein, setzeDoppelt, setzeEigene, entferne, schliessen } = props
  const [eigenName, setEigenName] = useState('')
  const [eigenMw, setEigenMw] = useState('')
  const code = e.codes[0]
  const drei = e.codes.map((c) => STANDARD[c]?.drei ?? c).join('–')
  const d = istD(e.name)
  // Standard in der L-Form ist kein Eintrag; alles andere (auch die D-Form des Standards) ist eine Abweichung
  const nimm = (name: string, mw: number, mitD: boolean) => {
    const n = alsD(name, mitD)
    setzeBaustein(e, STANDARD[code]?.name === n ? null : { name: n, mw, art: 'alt' }, `Position ${e.pos} ${n}`)
  }
  const option = (name: string, mw: number, an: boolean, beschreibung: string | null, tun: () => void) => (
    <button key={name} type="button" className={'peptid-option' + (an ? ' an' : '')} onClick={tun}>
      <span>
        {name}
        {beschreibung && <small>{beschreibung}</small>}
      </span>
      <span className="peptid-option-mw">{deutsch(mw, 1)}</span>
    </button>
  )
  const g = globaleBedingungen(p)
  const eigenWert = (k: string) => text(eigene?.[k] ?? (g as unknown as Roh)[k])
  const mitSchutzgruppe = e.art === 'std' || e.art === 'alt'
  const chiral = mitSchutzgruppe && code !== 'G' // Glycin hat keine D-Form
  return (
    <div className="peptid-wahl-kasten" role="dialog" aria-label={t('Baustein an Position {pos}', { pos: e.pos })}>
      <div className="peptid-wahl-kopf">
        <strong>
          Position {e.pos} · {drei}
        </strong>
        <button type="button" className="knopf-klein" onClick={schliessen}>
          {t('Fertig')}
        </button>
      </div>
      <div className="peptid-wahl-zeile">
        <label className="peptid-haken">
          <input type="checkbox" checked={e.doppelt} onChange={(ev) => setzeDoppelt([e.pos], ev.target.checked, t('Position {pos} Doppelkupplung', { pos: e.pos }))} /> {t('Doppelkupplung')}
        </label>
        <button
          type="button"
          className="knopf-klein"
          title={t('Doppelkupplung ab hier zum N-Terminus hin')}
          onClick={() => setzeDoppelt(Array.from({ length: e.pos }, (_x, i) => i + 1), true, t('Doppelkupplung bis Position {pos}', { pos: e.pos }))}
        >
          {t('auch alle links')}
        </button>
        {doppelt.length > 0 && (
          <button type="button" className="knopf-klein" onClick={() => setzeDoppelt(doppelt, false, t('keine Doppelkupplung mehr'))}>
            {t('alle aus')}
          </button>
        )}
        {chiral && (
          <label className="peptid-haken" title={t('D-Aminosäure (im Einbuchstabencode klein)')}>
            <input type="checkbox" checked={d} onChange={(ev) => nimm(e.name, e.mw, ev.target.checked)} /> {t('D-Form')}
          </label>
        )}
      </div>
      <div className="peptid-wahl-zeile">
        <label className="peptid-haken">
          <input type="checkbox" checked={!!eigene} onChange={(ev) => setzeEigene(e.pos, ev.target.checked ? {} : null, t('Position {pos} eigene Bedingungen', { pos: e.pos }))} /> {t('eigene Kupplungsbedingungen')}
        </label>
      </div>
      {eigene && (
        <div className="peptid-eigene">
          {(
            [
              ['aequiv_as', t('AS (Äq.)'), 'zahl'],
              ['konz_M', t('Endkonz. (M)'), 'zahl'],
              ['aktivator', t('Aktivator'), AKTIVATOREN.map((x) => x.name)],
              ['aequiv_aktivator', t('Aktivator (Äq.)'), 'zahl'],
              ['additiv', t('Additiv'), ADDITIVE.map((x) => x.name)],
              ['aequiv_additiv', t('Additiv (Äq.)'), 'zahl'],
              ['base', t('Base'), BASEN.map((x) => x.name)],
              ['aequiv_base', t('Base (Äq.)'), 'zahl'],
              ['loesungsmittel', t('Lösungsmittel'), LOESUNGSMITTEL]
            ] as const
          ).map(([k, label, art]) => (
            <Feld key={k} label={label}>
              <Bearbeitbar
                art={art === 'zahl' ? 'zahl' : 'auswahl'}
                optionen={art === 'zahl' ? undefined : art.map((x) => ({ wert: x, text: t(x) }))}
                wert={eigenWert(k)}
                label={t('{feld} an Position {pos}', { feld: label, pos: e.pos })}
                speichern={(w) => setzeEigene(e.pos, { ...eigene, [k]: w }, `Position ${e.pos} ${label}`)}
              />
            </Feld>
          ))}
        </div>
      )}
      {e.art === 'psi' ? (
        <div className="peptid-wahl-teil">
          <h4>{t('Pseudoprolin')}</h4>
          <p className="klein">
            {e.name} · {deutsch(e.mw, 1)} g/mol · {t('umfasst {codes}', { codes: e.codes.join('+') })}
          </p>
          <button type="button" className="knopf-klein" onClick={() => setzeBaustein(e, null, t('Pseudoprolin an Position {pos} aufgelöst', { pos: e.pos }))}>
            {t('wieder zwei Bausteine')}
          </button>
        </div>
      ) : (
        <>
          <div className="peptid-wahl-teil">
            <h4>{t('Schutzgruppe')}</h4>
            {(ALTERNATIVEN[code] ?? [STANDARD[code]]).map((b) => option(alsD(b.name, d), b.mw, e.name === alsD(b.name, d), null, () => nimm(b.name, b.mw, d)))}
          </div>
          {(code === 'S' || code === 'T') && links && links.codes.length === 1 && links.art !== 'psi' && (
            <div className="peptid-wahl-teil">
              <h4>{t('Pseudoprolin')}</h4>
              {(() => {
                const b = pseudoprolin(links, code)
                return option(b.name, b.mw, false, t('mit {rest} links davon', { rest: STANDARD[links.codes[0]]?.drei ?? links.codes[0] }), () =>
                  setzeBaustein(links, { ...b, art: 'psi', bis: e.pos }, t('Pseudoprolin an Position {pos}', { pos: links.pos }))
                )
              })()}
            </div>
          )}
          <div className="peptid-wahl-teil">
            <h4>{t('Sonderbaustein statt {rest}', { rest: STANDARD[code]?.drei ?? code })}</h4>
            <div className="peptid-optionen-raster">
              {SONDER.map((b) => option(b.name, b.mw, e.name === b.name, t(b.beschreibung), () => setzeBaustein(e, { name: b.name, mw: b.mw, art: 'sonder' }, `Position ${e.pos} ${b.name}`)))}
            </div>
          </div>
          <div className="peptid-wahl-teil">
            <h4>{t('Eigener Baustein')}</h4>
            <div className="peptid-wahl-zeile">
              <input value={eigenName} onChange={(ev) => setEigenName(ev.target.value)} placeholder="Fmoc-Xaa(PG)-OH" />
              <input value={eigenMw} onChange={(ev) => setEigenMw(ev.target.value)} placeholder="MW (g/mol)" className="kurz" />
              <button
                type="button"
                className="knopf-klein"
                disabled={!eigenName.trim() || !(zahl(eigenMw) > 0)}
                onClick={() => setzeBaustein(e, { name: eigenName.trim(), mw: zahl(eigenMw), art: 'eigen' }, `Position ${e.pos} ${eigenName.trim()}`)}
              >
                {t('nehmen')}
              </button>
            </div>
          </div>
        </>
      )}
      <div className="peptid-wahl-fuss">
        <button type="button" className="knopf-klein gefahr" onClick={() => entferne(e)}>
          {t('Position entfernen')}
        </button>
      </div>
    </div>
  )
}

// Unter den Bedingungen per Umschalter: Einwaage (je Kupplung oder aus Stammlösungen, 0 bis 2 Nachkommastellen, als
// PDF) oder die SPPS-Checkliste zum Abhaken
function Ablauf(props: {
  p: Roh
  pp: Pfad
  kupp: Kupplung[]
  nr: string
  ansatzName: string
  aendere: (ae: Aenderung[], was: string) => void
  setzeP: (feld: string, wert: unknown, was: string) => void
  kann: boolean
}) {
  const { p, pp, kupp, nr, ansatzName, aendere, setzeP, kann } = props
  const [ansicht, setAnsicht] = useState<Ansicht>(gemerkteAnsicht)
  const [meldung, setMeldung] = useState<{ text: string; pfad?: string } | null>(null)
  const waehle = (x: Ansicht) => {
    setAnsicht(x)
    setMeldung(null)
    try {
      localStorage.setItem(ANSICHT_SPEICHER, x)
    } catch {
      /* dann nur bis zum Neustart */
    }
  }
  const st = stellen(p)
  const art = vorlage(p)
  const exportiere = async () => {
    setMeldung({ text: t('PDF wird erstellt …') })
    const html = ablaufHtml(p, kupp, nr, ansatzName, ansicht)
    const r = await api.pdfSpeichern(html, `${nr}${ansatzName ? `_${ansatzName}` : ''}_${ansicht === 'checkliste' ? 'Checkliste' : 'Einwaage'}`)
    if ('abgebrochen' in r) setMeldung(null)
    else if ('fehler' in r) setMeldung({ text: r.fehler })
    else setMeldung({ text: t('Gespeichert: {datei}', { datei: r.pfad.split(/[\\/]/).pop() ?? '' }), pfad: r.pfad })
  }
  return (
    <div className="peptid-ablauf">
      <div className="peptid-ablauf-kopf">
        <div className="peptid-umschalter" role="tablist" aria-label={t('Ansicht')}>
          {(['einwaage', 'checkliste'] as const).map((x) => (
            <button key={x} type="button" role="tab" aria-selected={ansicht === x} className={ansicht === x ? 'an' : ''} onClick={() => waehle(x)}>
              {x === 'einwaage' ? t('Einwaage') : t('Checkliste')}
            </button>
          ))}
        </div>
        {ansicht === 'einwaage' && (
          <>
            <div className="peptid-umschalter klein" role="group" aria-label={t('Einwaage')}>
              {(['einzeln', 'stamm'] as const).map((x) => (
                <button key={x} type="button" className={art === x ? 'an' : ''} disabled={!kann} onClick={() => setzeP('vorlage', x === 'einzeln' ? undefined : x, x === 'stamm' ? t('Einwaage aus Stammlösungen') : t('Einwaage je Kupplung'))}>
                  {x === 'einzeln' ? t('Je Kupplung') : t('Stammlösungen')}
                </button>
              ))}
            </div>
            <div className="peptid-umschalter klein" role="group" aria-label={t('Nachkommastellen')}>
              {([0, 1, 2] as const).map((x) => (
                <button key={x} type="button" className={st === x ? 'an' : ''} disabled={!kann} onClick={() => setzeP('stellen', x === 0 ? undefined : String(x), t('Nachkommastellen der Einwaage'))} title={x === 0 ? t('auf ganze mg gerundet') : x === 2 ? t('{n} Nachkommastellen', { n: x }) : t('{n} Nachkommastelle', { n: x })}>
                  {x === 0 ? '1 mg' : x === 1 ? '0,1 mg' : '0,01 mg'}
                </button>
              ))}
            </div>
          </>
        )}
        <span className="peptid-ablauf-rechts">
          {meldung && (
            <span className="peptid-ablauf-meldung">
              {meldung.text}
              {meldung.pfad && (
                <button type="button" className="knopf-klein" onClick={() => void api.exportOeffnen(meldung.pfad!)}>
                  {t('Öffnen')}
                </button>
              )}
            </span>
          )}
          <button type="button" className="knopf-klein" onClick={() => void exportiere()} title={ansicht === 'checkliste' ? t('Checkliste als PDF speichern (zum Ausdrucken)') : t('Einwaage als PDF speichern')}>
            {t('Als PDF')}
          </button>
        </span>
      </div>
      {ansicht === 'checkliste' ? (
        <Checkliste p={p} pp={pp} aendere={aendere} kann={kann} />
      ) : art === 'stamm' ? (
        <Stammloesungen p={p} st={st} setzeP={setzeP} kann={kann} />
      ) : (
        <Einwaage kupp={kupp} global={globaleBedingungen(p)} st={st} />
      )}
    </div>
  )
}

const zahlText = (x: number, st: number) => (Number.isFinite(x) ? deutsch(x, st) : '–')

// Summen der Einwaage je Kupplung; Doppelkupplungen zählen doppelt; Aktivatoren getrennt nach Name
function summen(kupp: Kupplung[]) {
  const s = { as: 0, akt: new Map<string, { menge: number; uL: boolean }>(), add: 0, base: 0, lm: 0 }
  for (const k of kupp) {
    const f = k.einheit.doppelt ? 2 : 1
    s.as += k.as_mg * f
    const a = s.akt.get(k.bed.aktivator) ?? { menge: 0, uL: k.aktivator.uL !== null }
    a.menge += (k.aktivator.uL ?? k.aktivator.mg) * f
    s.akt.set(k.bed.aktivator, a)
    s.add += (k.additiv?.mg ?? 0) * f
    s.base += (k.base?.uL ?? 0) * f
    s.lm += (k.loesungsmittel_mL ?? 0) * f
  }
  return s
}

// Menge des Aktivators; weicht er vom Standard ab (z. B. DIC bei der ersten Kupplung), steht sein Name dabei
function aktivatorText(k: Kupplung, global: ReturnType<typeof globaleBedingungen>, m: (x: number) => string): string {
  const menge = k.aktivator.uL !== null ? `${m(k.aktivator.uL)} µL` : m(k.aktivator.mg)
  return k.bed.aktivator !== global.aktivator ? `${menge} ${t(k.bed.aktivator)}` : menge
}

function aktivatorSumme(s: ReturnType<typeof summen>, global: ReturnType<typeof globaleBedingungen>, m: (x: number) => string): string {
  return [...s.akt.entries()]
    .sort(([a], [b]) => (a === global.aktivator ? -1 : b === global.aktivator ? 1 : 0))
    .map(([name, a]) => `${m(a.menge)}${a.uL ? ' µL' : ''}${name !== global.aktivator ? ` ${t(name)}` : ''}`)
    .join(' + ')
}

// was an einer Kupplung anders ist als die Standardbedingungen
function anders(k: Kupplung, global: ReturnType<typeof globaleBedingungen>): string {
  const teile: string[] = []
  if (k.bed.aequiv_as !== global.aequiv_as) teile.push(t('AS {n} Äq.', { n: k.bed.aequiv_as }))
  if (k.bed.aktivator !== global.aktivator) teile.push(t(k.bed.aktivator))
  if (k.bed.aequiv_aktivator !== global.aequiv_aktivator) teile.push(t('Akt. {n} Äq.', { n: k.bed.aequiv_aktivator }))
  if (k.bed.additiv !== global.additiv) teile.push(t(k.bed.additiv))
  if (k.bed.base !== global.base) teile.push(t(k.bed.base))
  if (k.bed.aequiv_base !== global.aequiv_base) teile.push(t('Base {n} Äq.', { n: k.bed.aequiv_base }))
  if (k.bed.konz_M !== global.konz_M) teile.push(`${k.bed.konz_M} M`)
  if (k.bed.loesungsmittel !== global.loesungsmittel) teile.push(t(k.bed.loesungsmittel))
  return teile.join(' · ')
}

const rest = (e: Einheit) => (istD(e.name) ? e.codes.map((c) => c.toLowerCase()) : e.codes).join('·')

// Einwaage je Kupplung in Syntheserichtung (C → N); Doppelkupplungen zählen in der Summe doppelt
function Einwaage({ kupp, global, st }: { kupp: Kupplung[]; global: ReturnType<typeof globaleBedingungen>; st: number }) {
  const s = summen(kupp)
  const m = (x: number) => zahlText(x, st)
  return (
    <div className="tabelle-rahmen peptid-einwaage">
      <table className="tabelle">
        <thead>
          <tr>
            <th className="r">#</th>
            <th>{t('Rest')}</th>
            <th>{t('Baustein')}</th>
            <th className="r">M [g/mol]</th>
            <th className="r">{t('AS [mg]')}</th>
            <th className="r">{t(global.aktivator)}</th>
            <th className="r">{t(global.additiv)}</th>
            <th className="r">{t(global.base)} [µL]</th>
            <th className="r">Vol. [mL]</th>
            <th className="r">{t(global.loesungsmittel)} [mL]</th>
          </tr>
        </thead>
        <tbody>
          {kupp.map((k, i) => {
            const besonders = anders(k, global)
            return (
              <tr key={k.einheit.pos} className={besonders ? 'peptid-eigen' : undefined} title={besonders || undefined}>
                <td className="r klein">{i + 1}</td>
                <td>
                  <strong>{rest(k.einheit)}</strong>
                  {k.einheit.doppelt && <span className="peptid-marke">2×</span>}
                  {besonders && <span className="peptid-marke">★</span>}
                </td>
                <td className="peptid-name">{k.einheit.name}</td>
                <td className="r">{deutsch(k.einheit.mw, 1)}</td>
                <td className="r peptid-as">{m(k.as_mg)}</td>
                <td className="r">{aktivatorText(k, global, m)}</td>
                <td className="r">{k.additiv ? m(k.additiv.mg) : '–'}</td>
                <td className="r">{k.base ? m(k.base.uL) : '–'}</td>
                <td className="r">{ml(k.gesamt_mL)}</td>
                <td className="r">{ml(k.loesungsmittel_mL)}</td>
              </tr>
            )
          })}
          <tr className="peptid-summe">
            <td />
            <td colSpan={3}>{t('Summe (mit Doppelkupplungen)')}</td>
            <td className="r">{m(s.as)}</td>
            <td className="r">{aktivatorSumme(s, global, m)}</td>
            <td className="r">{s.add > 0 ? m(s.add) : '–'}</td>
            <td className="r">{s.base > 0 ? m(s.base) : '–'}</td>
            <td />
            <td className="r">{deutsch(s.lm, 1)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

const STAMM_ARTEN: { art: StammArt; feld: keyof typeof STAMM_VORGABEN; label: string }[] = [
  { art: 'as', feld: 'stamm_as_M', label: 'Aminosäuren (M)' },
  { art: 'aktivator', feld: 'stamm_aktivator_M', label: 'Aktivator (M)' },
  { art: 'additiv', feld: 'stamm_additiv_M', label: 'Additiv (M)' },
  { art: 'base', feld: 'stamm_base_M', label: 'Base (M oder pur)' }
]
const stammWert = (p: Roh, feld: keyof typeof STAMM_VORGABEN) => text(p[feld] !== undefined && p[feld] !== '' ? p[feld] : STAMM_VORGABEN[feld])
const ART_TEXT: Record<StammArt, string> = { as: 'Aminosäure', aktivator: 'Aktivator', additiv: 'Additiv', base: 'Base' }

// Einwaage aus Stammlösungen: oben, was anzusetzen ist (für alle Kupplungen samt Überschuss), darunter je Kupplung,
// wie viel von jeder Lösung hineinkommt und wie viel Lösungsmittel bis zur Endkonzentration
function Stammloesungen({ p, st, setzeP, kann }: { p: Roh; st: number; setzeP: (feld: string, wert: unknown, was: string) => void; kann: boolean }) {
  const { stamm, je } = stammloesungen(p)
  const g = globaleBedingungen(p)
  const m = (x: number | null) => (x === null ? '–' : zahlText(x, st))
  const akt = AKTIVATOREN.find((x) => x.name === g.aktivator)
  const base = BASEN.find((x) => x.name === g.base)
  return (
    <>
      <div className="peptid-stamm-einstellung">
        {STAMM_ARTEN.map((x) => (
          <Feld key={x.feld} label={t(x.label)}>
            <Bearbeitbar
              wert={stammWert(p, x.feld)}
              anzeige={/^pur$/i.test(stammWert(p, x.feld)) && (x.art === 'base' ? !!base?.dichte : x.art === 'aktivator' ? !!akt?.dichte : false) ? t('pur') : `${deutsch(stammKonz(p, x.art, false) ?? 0, 2)} M`}
              label={t('Stammlösung {art}', { art: t(x.label) })}
              speichern={kann ? (w) => setzeP(x.feld, w.trim() === '' ? undefined : w.trim(), t('Stammlösung {art}', { art: t(x.label) })) : null}
            />
          </Feld>
        ))}
        <Feld label={t('Überschuss (%)')}>
          <Bearbeitbar art="zahl" wert={stammWert(p, 'stamm_ueberschuss')} label={t('Überschuss der Stammlösungen in %')} speichern={kann ? (w) => setzeP('stamm_ueberschuss', w, t('Überschuss der Stammlösungen')) : null} />
        </Feld>
      </div>
      <div className="tabelle-rahmen peptid-einwaage">
        <table className="tabelle">
          <thead>
            <tr>
              <th>{t('Stammlösung')}</th>
              <th>{t('Stoff')}</th>
              <th className="r">{t('Kupplungen')}</th>
              <th className="r">n [mmol]</th>
              <th className="r">{t('Einwaage')}</th>
              <th className="r">c [M]</th>
              <th className="r">{t('auf [mL]')}</th>
            </tr>
          </thead>
          <tbody>
            {stamm.map((s) => (
              <tr key={`${s.art}|${s.name}|${s.konz}`}>
                <td className="klein">{t(ART_TEXT[s.art])}</td>
                <td className="peptid-name">{t(s.name)}</td>
                <td className="r">{s.kupplungen}</td>
                <td className="r">{deutsch(s.mmol, 3)}</td>
                <td className="r peptid-as">{s.dichte ? `${m(s.uL_pur)} µL` : `${m(s.mg)} mg`}</td>
                <td className="r">{s.konz ? deutsch(s.konz, 2) : t('pur')}</td>
                <td className="r">{s.mL !== null ? deutsch(s.mL, 2) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="tabelle-rahmen peptid-einwaage">
        <table className="tabelle">
          <thead>
            <tr>
              <th className="r">#</th>
              <th>{t('Rest')}</th>
              <th>{t('Baustein')}</th>
              <th className="r">{t('AS [µL]')}</th>
              <th className="r">{t(g.aktivator)} [µL]</th>
              <th className="r">{t(g.additiv)} [µL]</th>
              <th className="r">{t(g.base)} [µL]</th>
              <th className="r">{t(g.loesungsmittel)} [µL]</th>
              <th className="r">{t('gesamt [mL]')}</th>
              <th className="r">{t('c(AS) [M]')}</th>
            </tr>
          </thead>
          <tbody>
            {je.map((x, i) => {
              const besonders = anders(x.k, g)
              const zuDuenn = x.k.bed.konz_M > 0 && x.konz_M < x.k.bed.konz_M * 0.98
              return (
                <tr key={x.k.einheit.pos} className={besonders ? 'peptid-eigen' : undefined} title={besonders || undefined}>
                  <td className="r klein">{i + 1}</td>
                  <td>
                    <strong>{rest(x.k.einheit)}</strong>
                    {x.k.einheit.doppelt && <span className="peptid-marke">2×</span>}
                    {besonders && <span className="peptid-marke">★</span>}
                  </td>
                  <td className="peptid-name">{x.k.einheit.name}</td>
                  <td className="r peptid-as">{m(x.as_uL)}</td>
                  <td className="r">{m(x.aktivator_uL)}</td>
                  <td className="r">{x.additiv_uL !== null ? m(x.additiv_uL) : '–'}</td>
                  <td className="r">{x.base_uL !== null ? m(x.base_uL) : '–'}</td>
                  <td className="r">{m(x.lm_uL)}</td>
                  <td className="r">{deutsch(x.gesamt_uL / 1000, 2)}</td>
                  <td className={'r' + (zuDuenn ? ' peptid-duenner' : '')} title={zuDuenn ? t('Nur {ist} M statt {soll} M; Stammlösungen konzentrierter ansetzen', { ist: deutsch(x.konz_M, 2), soll: deutsch(x.k.bed.konz_M, 2) }) : undefined}>
                    {deutsch(x.konz_M, 2)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

// SPPS-Checkliste: je Zyklus Entschützung (2×), Kupplung (bei Doppelkupplung 2×) und Capping zum Abhaken; der Haken
// steht mit Datum und Uhrzeit im Eintrag
const SPALTE: Record<string, number> = { e1: 3, e2: 4, k1: 5, ac: 5, k2: 6, c: 7, ab: 7 }
function jetzt(): string {
  const d = new Date()
  const z = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`
}
const wann = (t: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(t)
  return m ? `${m[3]}.${m[2]}.${m[4] ? ` ${m[4]}:${m[5]}` : ''}` : t
}
function Checkliste({ p, pp, aendere, kann }: { p: Roh; pp: Pfad; aendere: (ae: Aenderung[], was: string) => void; kann: boolean }) {
  const zyklen = checkliste(p)
  const h = abgehakt(p)
  const alle = zyklen.flatMap((z) => z.schritte)
  const fertig = alle.filter((s) => h[s.key]).length
  const setze = (key: string, an: boolean, was: string) => aendere([setzeOderEntferne([...pp, 'checkliste', key], an ? jetzt() : undefined)], was)
  return (
    <div className="peptid-check">
      <div className="peptid-check-stand">
        <span>{t('{fertig} von {alle} Schritten erledigt', { fertig, alle: alle.length })}</span>
        <span className="peptid-check-balken">
          <span style={{ width: `${alle.length ? (100 * fertig) / alle.length : 0}%` }} />
        </span>
      </div>
      <div className="peptid-check-raster">
        <span className="peptid-check-kopf" style={{ gridColumn: '1 / 3' }}>
          {t('Zyklus')}
        </span>
        <span className="peptid-check-kopf" style={{ gridColumn: '3 / 5' }}>
          {t('Entschützung')}
        </span>
        <span className="peptid-check-kopf" style={{ gridColumn: '5 / 7' }}>
          {t('Kupplung')}
        </span>
        <span className="peptid-check-kopf" style={{ gridColumn: '7' }}>
          {t('Capping')}
        </span>
        {zyklen.map((z) => (
          <div key={z.nr} className="peptid-check-zeile">
            <span className="peptid-check-nr">{z.nr}</span>
            <span className="peptid-check-baustein">
              {z.einheit ? (
                <>
                  <strong>{rest(z.einheit)}</strong> {z.einheit.name}
                </>
              ) : (
                <strong>{t('Abschluss')}</strong>
              )}
            </span>
            {z.schritte.map((s) => {
              const da = h[s.key]
              const teil = s.key.split(':')[1]
              return (
                <label key={s.key} className={'peptid-check-schritt' + (da ? ' an' : '')} style={{ gridColumn: String(SPALTE[teil] ?? 'auto') }} title={da ? t('erledigt {wann}', { wann: wann(da) }) : s.text}>
                  <input
                    type="checkbox"
                    checked={!!da}
                    disabled={!kann}
                    onChange={(ev) => {
                      const wo = z.einheit ? t('Zyklus {nr} ({rest})', { nr: z.nr, rest: rest(z.einheit) }) : t('Abschluss')
                      setze(s.key, ev.target.checked, ev.target.checked ? t('{wo}: {schritt} erledigt', { wo, schritt: s.text }) : t('{wo}: {schritt} nicht erledigt', { wo, schritt: s.text }))
                    }}
                  />
                  {s.kurz && <span>{s.kurz}</span>}
                  {da && <small>{wann(da)}</small>}
                </label>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

// PDF der Einwaage bzw. der Checkliste: schlichtes HTML im Querformat, gedruckt vom Hauptprozess (ohne JavaScript)
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function ablaufHtml(p: Roh, kupp: Kupplung[], nr: string, ansatzName: string, ansicht: Ansicht): string {
  const g = globaleBedingungen(p)
  const st = stellen(p)
  const m = (x: number | null) => (x === null ? '–' : zahlText(x, st))
  const harz = harz_mg(p)
  const kopf = [
    [t('Maßstab'), `${deutsch(massstab_mmol(p) * 1000, 0)} µmol`],
    [t('Harz'), `${t(text(p.harz ?? VORGABEN.harz))}, ${dezimal(text(p.beladung_mmol_g ?? VORGABEN.beladung_mmol_g))} mmol/g${harz !== null ? `, ${deutsch(harz, 1)} mg` : ''}`],
    [t('Aminosäure'), t('{n} Äq., Endkonz. {c} M', { n: g.aequiv_as, c: deutsch(g.konz_M, 2) })],
    [t('Aktivator'), t('{name}, {n} Äq.', { name: t(g.aktivator), n: g.aequiv_aktivator })],
    [t('Additiv'), g.additiv === 'keines' ? t('keines') : t('{name}, {n} Äq.', { name: t(g.additiv), n: g.aequiv_additiv })],
    [t('Base'), g.base === 'keine' ? t('keine') : t('{name}, {n} Äq.', { name: t(g.base), n: g.aequiv_base })],
    [t('Lösungsmittel'), t(g.loesungsmittel)]
  ]
  const tabelle = (spalten: string[], zeilen: string[][], rechts: number[], gelb = -1) =>
    `<table><thead><tr>${spalten.map((s, i) => `<th${rechts.includes(i) ? ' class="r"' : ''}>${esc(s)}</th>`).join('')}</tr></thead><tbody>${zeilen
      .map((z) => `<tr>${z.map((c, i) => `<td class="${[rechts.includes(i) ? 'r' : '', i === gelb ? 'gelb' : ''].join(' ').trim()}">${c}</td>`).join('')}</tr>`)
      .join('')}</tbody></table>`
  let inhalt = ''
  if (ansicht === 'checkliste') {
    const h = abgehakt(p)
    // nur Kästchen (Wunsch), beschriftet nur Acetylierung und Abspaltung; abgehakt mit Datum und Uhrzeit
    const kasten = (key: string | undefined, label: string) =>
      key === undefined ? '' : `<span class="kasten">${h[key] ? '☑' : '☐'}</span>${label ? ` ${esc(label)}` : ''}${h[key] ? `<br><small>${esc(wann(h[key]))}</small>` : ''}`
    const zeilen = checkliste(p).map((z) => {
      const s = Object.fromEntries(z.schritte.map((x) => [x.key.split(':')[1], x]))
      const zelle = (k: string) => (s[k] ? kasten(s[k].key, s[k].kurz) : '')
      return [String(z.nr), z.einheit ? `<b>${esc(rest(z.einheit))}</b> ${esc(z.einheit.name)}` : `<b>${esc(t('Abschluss'))}</b>`, zelle('e1'), zelle('e2'), zelle('k1') || zelle('ac'), zelle('k2'), zelle('c') || zelle('ab')]
    })
    inhalt = tabelle(['#', t('Baustein'), t('Entschützung'), '', t('Kupplung'), '', t('Capping')], zeilen, [0])
  } else if (vorlage(p) === 'stamm') {
    const { stamm, je } = stammloesungen(p)
    inhalt =
      `<h2>${esc(t('Stammlösungen ansetzen (mit {n} % Überschuss)', { n: stammWert(p, 'stamm_ueberschuss') }))}</h2>` +
      tabelle(
        [t('Stammlösung'), t('Stoff'), t('Kupplungen'), 'n [mmol]', t('Einwaage'), 'c [M]', t('auf [mL]')],
        stamm.map((s) => [t(ART_TEXT[s.art]), esc(t(s.name)), String(s.kupplungen), deutsch(s.mmol, 3), s.dichte ? `${m(s.uL_pur)} µL` : `${m(s.mg)} mg`, s.konz ? deutsch(s.konz, 2) : t('pur'), s.mL !== null ? deutsch(s.mL, 2) : '–']),
        [2, 3, 4, 5, 6],
        4
      ) +
      `<h2>${esc(t('Je Kupplung'))}</h2>` +
      tabelle(
        ['#', t('Rest'), t('Baustein'), t('AS [µL]'), `${t(g.aktivator)} [µL]`, `${t(g.additiv)} [µL]`, `${t(g.base)} [µL]`, `${t(g.loesungsmittel)} [µL]`, t('gesamt [mL]'), t('c(AS) [M]')],
        je.map((x, i) => [
          String(i + 1),
          `<b>${esc(rest(x.k.einheit))}</b>${x.k.einheit.doppelt ? ' 2×' : ''}`,
          esc(x.k.einheit.name),
          m(x.as_uL),
          m(x.aktivator_uL),
          x.additiv_uL !== null ? m(x.additiv_uL) : '–',
          x.base_uL !== null ? m(x.base_uL) : '–',
          m(x.lm_uL),
          deutsch(x.gesamt_uL / 1000, 2),
          deutsch(x.konz_M, 2)
        ]),
        [0, 3, 4, 5, 6, 7, 8, 9],
        3
      )
  } else {
    const s = summen(kupp)
    const zeilen = kupp.map((k, i) => [
      String(i + 1),
      `<b>${esc(rest(k.einheit))}</b>${k.einheit.doppelt ? ' 2×' : ''}${anders(k, g) ? ` ★ <small>${esc(anders(k, g))}</small>` : ''}`,
      esc(k.einheit.name),
      deutsch(k.einheit.mw, 1),
      m(k.as_mg),
      esc(aktivatorText(k, g, m)),
      k.additiv ? m(k.additiv.mg) : '–',
      k.base ? m(k.base.uL) : '–',
      ml(k.gesamt_mL),
      ml(k.loesungsmittel_mL)
    ])
    zeilen.push(['', `<b>${esc(t('Summe'))}</b>`, '', '', `<b>${m(s.as)}</b>`, `<b>${esc(aktivatorSumme(s, g, m))}</b>`, `<b>${s.add > 0 ? m(s.add) : '–'}</b>`, `<b>${s.base > 0 ? m(s.base) : '–'}</b>`, '', `<b>${deutsch(s.lm, 1)}</b>`])
    inhalt = tabelle(['#', t('Rest'), t('Baustein'), 'M [g/mol]', t('AS [mg]'), t(g.aktivator), t(g.additiv), `${t(g.base)} [µL]`, 'Vol. [mL]', `${t(g.loesungsmittel)} [mL]`], zeilen, [0, 3, 4, 5, 6, 7, 8, 9], 4)
  }
  const titel = `${nr}${ansatzName ? ` · ${ansatzName}` : ''} · ${ansicht === 'checkliste' ? t('SPPS-Checkliste') : t('Einwaage')}`
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${esc(titel)}</title><style>
@page { size: A4 landscape; margin: 12mm; }
body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 9.5pt; color: #16202c; margin: 0; }
h1 { font-size: 14pt; margin: 0 0 2mm; }
h2 { font-size: 10.5pt; margin: 5mm 0 2mm; }
.seq { font-family: Consolas, 'Cascadia Mono', monospace; font-size: 10.5pt; letter-spacing: 0.04em; margin-bottom: 3mm; overflow-wrap: anywhere; }
.bed { display: flex; flex-wrap: wrap; gap: 1mm 6mm; margin-bottom: 4mm; color: #4b5664; }
.bed b { color: #16202c; font-weight: 600; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 1.3mm 2mm; border-bottom: 0.25mm solid #dfe3e9; text-align: left; vertical-align: top; }
th { font-size: 8.5pt; color: #4b5664; border-bottom: 0.4mm solid #b9c0ca; }
td.r, th.r { text-align: right; font-variant-numeric: tabular-nums; }
td.gelb { background: #fff3c4; font-weight: 700; }
small { color: #5e6977; font-size: 7.5pt; }
.kasten { font-size: 14pt; line-height: 1; }
tr { break-inside: avoid; }
</style></head><body>
<h1>${esc(titel)}</h1>
<div class="seq">${esc(einbuchstaben(p))}</div>
<div class="bed">${kopf.map(([k, v]) => `<span>${esc(k)}: <b>${esc(v)}</b></span>`).join('')}</div>
${inhalt}
</body></html>`
}

// Produkt: Molmasse aus der Sequenz (oder eingetragen), TFA-Salz mit der Herkunft der Gegenionen, theoretische Masse
// und Ausbeute; als Raster aus Feldern, damit nichts seitlich scrollt. Kursiv: berechnet (steht im Hinweis beim Darüberfahren)
function Produkt({ ansatz, ap, p, nr, aendere, kann }: { ansatz: Roh; ap: Pfad; p: Roh; nr: string; aendere: (ae: Aenderung[], was: string) => void; kann: boolean }) {
  const produkte = liste(ansatz.produkte)
  const pr = produkte[0] ?? { id: nr }
  const prp: Pfad = [...ap, 'produkte', 0]
  const setze = (feld: string, w: unknown, was: string) =>
    aendere(produkte.length ? [setzeOderEntferne([...prp, feld], w)] : [{ art: 'haengeAn', pfad: [...ap, 'produkte'], wert: { id: nr, [feld]: w } }], was)
  const pe = peptid(p)
  const mwEingetragen = zahl(pr.mw, NaN)
  const eingetragen = Number.isFinite(mwEingetragen) && mwEingetragen > 0
  const mw = eingetragen ? mwEingetragen : pe && 'formel' in pe ? pe.mw : null
  const gruppen = tfaGruppen(p)
  const tfaEigen = pr.tfa !== undefined && pr.tfa !== ''
  const tfa = tfaEigen ? zahl(pr.tfa) : gruppen.length
  const salz = mw !== null ? mw + tfa * TFA_MW : null
  const theo = salz !== null ? massstab_mmol(p) * salz : null
  const iso = zahl(pr.ausbeute_mg, NaN)
  const ausbeute = theo && Number.isFinite(iso) ? (iso / theo) * 100 : null
  const name = einbuchstaben(p)
  return (
    <div
      className="peptid-produkt"
      title={t('Molmasse nach TFA-Abspaltung (berechnet)')}
    >
      <div className="peptid-produkt-kopf">
        <span className="klein">{text(pr.id) || nr}</span>
        {/* welche Schutzgruppen bleiben, vollständig im ⓘ statt im Tooltip (Rückmeldung 08.11.2026) */}
        <Hinweise warnungen={[]} hinweise={[]} info={<p className="info-text">{t('Molmasse nach der Abspaltung mit TFA: säurelabile Schutzgruppen fallen weg, Ac, Acm, StBu, Cys(tBu), Dde, ivDde, Alloc, OAll, N3, Phosphat und Met(O) bleiben. Kursiv: berechnet.')}</p>} />
        <span className="peptid-produkt-name">
          <Bearbeitbar wert={text(pr.name)} anzeige={text(pr.name) || undefined} platzhalter={name || t('Name')} label={t('Name des Produkts')} speichern={kann ? (w) => setze('name', w, t('Produktname')) : null} />
        </span>
      </div>
      <div className="peptid-eigenschaften">
        <div className="peptid-wert">
          <span>{t('Formel')}</span>
          <strong>{pe && 'formel' in pe ? <Formel text={pe.formel} /> : pe && 'fehlt' in pe ? <span title={t('Unbekannte Formel: {bausteine}', { bausteine: pe.fehlt.join(', ') })}>{t('unbekannt')}</span> : '–'}</strong>
        </div>
        <div className="peptid-wert">
          <span>{t('M [g/mol] ohne Gegenionen')}</span>
          <strong>
            <Bearbeitbar
              art="zahl"
              wert={eingetragen ? text(pr.mw) : ''}
              anzeige={mw !== null ? eingetragen ? deutsch(mw, 2) : <i>{deutsch(mw, 2)}</i> : undefined}
              platzhalter="–"
              label={t('Molmasse des Produkts (leer: aus der Sequenz)')}
              speichern={kann ? (w) => setze('mw', w, t('Molmasse Produkt')) : null}
            />
          </strong>
        </div>
        <div className="peptid-wert">
          <span>{t('TFA-Gegenionen')}</span>
          <strong>
            <Bearbeitbar
              art="zahl"
              wert={tfaEigen ? text(pr.tfa) : ''}
              anzeige={tfaEigen ? text(pr.tfa) : <i>{gruppen.length}</i>}
              label={t('Zahl der TFA-Gegenionen (leer: Vorschlag aus der Sequenz)')}
              speichern={kann ? (w) => setze('tfa', w, t('TFA-Gegenionen')) : null}
            />
          </strong>
          <small>{tfaEigen ? t('eingetragen; aus der Sequenz wären es {n}', { n: gruppen.length }) : gruppen.length ? gruppen.join(', ') : t('keine freie Aminogruppe')}</small>
        </div>
        <div className="peptid-wert">
          <span>{t('M als TFA-Salz')}</span>
          <strong>
            <i>{salz !== null ? deutsch(salz, 2) : '–'}</i>
          </strong>
          <small>{tfa > 0 ? `+ ${tfa} × ${deutsch(TFA_MW, 2)}` : ''}</small>
        </div>
        <div className="peptid-wert">
          <span>{t('theoretisch [mg]')}</span>
          <strong>
            <i>{theo !== null ? deutsch(theo, 1) : '–'}</i>
          </strong>
        </div>
        <div className="peptid-wert">
          <span>{t('isoliert [mg]')}</span>
          <strong>
            <Bearbeitbar art="zahl" wert={text(pr.ausbeute_mg)} platzhalter="–" label={t('Isolierte Masse in mg')} speichern={kann ? (w) => setze('ausbeute_mg', w, t('isolierte Masse')) : null} />
          </strong>
        </div>
        <div className="peptid-wert">
          <span>{t('Ausbeute [%]')}</span>
          <strong>
            <i>{ausbeute !== null ? deutsch(ausbeute, 1) : '–'}</i>
          </strong>
          <small>{t('bezogen auf das TFA-Salz')}</small>
        </div>
        <div className="peptid-wert">
          <span>{t('Reinheit [%]')}</span>
          <strong>
            <Bearbeitbar wert={text(pr.reinheit)} anzeige={text(pr.reinheit) ? reinheitOhneProzent(text(pr.reinheit)) : undefined} platzhalter={t('z. B. > 95 (HPLC)')} label={t('Reinheit')} speichern={kann ? (w) => setze('reinheit', w, t('Reinheit')) : null} />
          </strong>
        </div>
      </div>
    </div>
  )
}

// Eigenschaften aus der Sequenz: Massen fürs LC-MS, Ladung, pI, GRAVY, ε280 (Quellen in shared/peptid.ts),
// Aggregation nach AGGRESCAN (shared/aggrescan.ts)
function Eigenschaften({ p }: { p: Roh }) {
  const pe = peptid(p)
  if (!pe || !('formel' in pe)) return null
  const mono = pe.mono
  const q7 = ladung(p, 7)
  const ip = pI(p)
  const gr = gravy(p)
  const eps = epsilon280(p)
  const werte: [string, string, string?][] = [
    [t('monoisotopisch'), mono !== null ? deutsch(mono, 4) : '–'],
    ...(mono !== null ? ([1, 2, 3].map((z) => [`[M+${z === 1 ? '' : z}H]${z === 1 ? '⁺' : z === 2 ? '²⁺' : '³⁺'}`, deutsch((mono + z * PROTON) / z, 4)]) as [string, string][]) : []),
    [t('Ladung bei pH 7'), deutsch(q7, 1), t('pK-Werte von EMBOSS; Sonderbausteine ohne Beitrag')],
    ['pI', ip !== null ? deutsch(ip, 2) : '–', t('pK-Werte von EMBOSS')],
    ['GRAVY', gr !== null ? deutsch(gr, 2) : '–', t('Kyte-Doolittle; nur für die 20 proteinogenen Reste')],
    ['ε₂₈₀ [M⁻¹cm⁻¹]', eps.cystin === eps.reduziert ? String(eps.reduziert) : t('{reduziert} (Cys reduziert) · {cystin} (Cystin)', { reduziert: eps.reduziert, cystin: eps.cystin }), t('Pace et al. 1995: Trp 5500, Tyr 1490, Cystin 125')]
  ]
  const ag = aggrescanPeptid(p)
  const spots = ag && HST !== null ? hotSpots(ag.codes, ag.profil, HST) : []
  return (
    <div className="peptid-eigenschaften">
      {werte.map(([k, v, quelle]) => (
        <div key={k} className="peptid-wert" title={quelle}>
          <span>{k}</span>
          <strong>{v}</strong>
        </div>
      ))}
      <div
        className="peptid-wert peptid-aggrescan"
        title={t('Aggregationsneigung nach AGGRESCAN, über 0 eher aggregationsfreudig')}
      >
        <span>
          Aggregation (AGGRESCAN)
          {/* Quelle und Methode vollständig im ⓘ (Rückmeldung 08.11.2026: Hintergrund ins ⓘ, Quelle nicht streichen) */}
          <Hinweise
            warnungen={[]}
            hinweise={[]}
            info={<p className="info-text">{t('AGGRESCAN (Conchillo-Solé et al., BMC Bioinformatics 2007, DOI 10.1186/1471-2105-8-65): Mittel der a3v-Skala über {n} Reste je Rest; Na4vSS = Mittel × 100, über 0 eher aggregationsfreudig. Termini als geladen angenommen; Aggregation des Peptids, nicht am Harz. Nur für die 20 proteinogenen Reste.', { n: ag ? ag.fenster : 5 })}</p>}
          />
        </span>
        <strong>{ag ? `Na4vSS ${deutsch(ag.na4vSS, 1)}` : '–'}</strong>
        {ag && <AggrescanProfil profil={ag.profil} codes={ag.codes} spots={spots} />}
        {ag && HST !== null && <small>{spots.length ? t('Hot Spots: {bereiche}', { bereiche: spots.map((s) => `${s.von}–${s.bis}`).join(', ') }) : t('keine Hot Spots')}</small>}
      </div>
    </div>
  )
}

// Profil als kleine Linie: über der Nulllinie eher aggregationsfreudig; Hot Spots unterlegt
function AggrescanProfil({ profil, codes, spots }: { profil: number[]; codes: string[]; spots: { von: number; bis: number }[] }) {
  const B = 160
  const H = 34
  const max = Math.max(2, ...profil.map(Math.abs))
  const x = (i: number) => (profil.length === 1 ? B / 2 : (i / (profil.length - 1)) * B)
  const y = (v: number) => H / 2 - (v / max) * (H / 2 - 2)
  return (
    <svg className="aggrescan-profil" width={B} height={H} viewBox={`0 0 ${B} ${H}`} aria-label={t('Profil: {sequenz}', { sequenz: codes.join('') })}>
      {spots.map((s) => (
        <rect key={s.von} x={x(s.von - 1)} y={0} width={Math.max(2, x(s.bis - 1) - x(s.von - 1))} height={H} className="aggrescan-spot" />
      ))}
      <line x1={0} x2={B} y1={H / 2} y2={H / 2} className="aggrescan-null" />
      <polyline points={profil.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} className="aggrescan-linie" />
    </svg>
  )
}
