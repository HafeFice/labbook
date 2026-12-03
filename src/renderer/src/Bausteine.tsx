// Neue Bausteine eines Eintrags (Plan vom 07.11.2026, Biologie als erste Vorlage aus Bausteinen): Material,
// Ablauf mit Zeiten (dazu Lösungen nach c₁V₁ = c₂V₂ und eine Verdünnungsreihe) und Platte mit 96 oder 384 Wells.
// Alles steht im Kopf des Eintrags (material, ablauf, loesungen, verduennung, platte) und wird wie die Stofftabelle
// sofort gespeichert. Gerechnetes (Volumen der Stammlösung, Konzentrationen der Reihe, Pipettierplan) ist grau und
// kursiv wie in der Stofftabelle und wird nicht gespeichert; ausgenommen die Konzentrationen, die man mit „Reihe
// eintragen“ ausdrücklich in Wells schreibt.
// Rückmeldung vom 07.11.2026 abends: Knöpfe als Symbole wie unter der Stofftabelle, das ✕ der Verdünnungsreihe unauffällig,
// mehr für Verdünnungsreihe und Platte (Pipettierplan; Wells auswählen, Infos je Well, Reihe, Replikate).
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Aenderung } from '../../shared/typen'
import { bereich, PLATTEN, reiheEintragen, replikate, verduennungsplan, verduennungsreihe, wellName, type PlattenFormat } from '../../shared/bausteine'
import type { Aendern } from './bearbeiten'
import { Bearbeitbar, EntfernenKnopf } from './Bearbeitbar'
import { Linien } from './bausteinSymbole'
import { sprache, t } from '../../shared/sprache'

type Roh = Record<string, unknown>
const text = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const liste = (v: unknown): Roh[] => (Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : [])
const zahl = (v: unknown): number | null => {
  const n = Number(text(v).replace(',', '.'))
  return text(v).trim() && Number.isFinite(n) ? n : null
}
const deutsch = (v: number, stellen = 2) =>
  v.toLocaleString(sprache() === 'en' ? 'en-US' : 'de-DE', {
    maximumSignificantDigits: 3,
    maximumFractionDigits: stellen
  })
// Zahl zum Speichern (Punkt, höchstens vier gültige Ziffern), z. B. aus der Reihe 0.3125 → "0.3125", 0.15625 → "0.1563"
const speicherZahl = (v: number) => String(Number(v.toPrecision(4)))

// Knopf nur mit Symbol und kleinem Plus, Name im Tooltip (wie unter der Stofftabelle)
function SymbolKnopf({ titel, onClick, children }: { titel: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="knopf-symbol" onClick={onClick} title={titel} aria-label={titel}>
      <Linien groesse={13}>{children}</Linien>
    </button>
  )
}
const SYMBOL = {
  zeile: <path d="M3 6h12M3 12h12M3 18h8" />,
  schritt: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  loesung: <path d="M4.5 3h15M6 3v16a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V3M6 14h12" />,
  reihe: <path d="M5 20V6M10 20v-9M15 20v-6M20 20v-3" />,
  probe: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  )
}

// ---------------------------------------------------------------------------------------------------------------

export function Material({ felder, aendern }: { felder: Roh; aendern: Aendern | null }) {
  const zeilen = liste(felder.material)
  const setze = (i: number, feld: string, was: string) => (w: string) => aendern?.([{ art: 'setze', pfad: ['material', i, feld], wert: w.trim() }], was)
  return (
    <div className="baustein">
      <table className="tabelle baustein-tabelle">
        <tbody>
          {zeilen.map((z, i) => (
            <tr key={i}>
              <td className="baustein-name">
                <Bearbeitbar wert={text(z.name)} label={t('Material, Name')} platzhalter={t('z. B. Zelllinie')} speichern={aendern && setze(i, 'name', t('Material'))} />
              </td>
              <td>
                <Bearbeitbar wert={text(z.wert)} label={text(z.name) || t('Material')} platzhalter="–" speichern={aendern && setze(i, 'wert', text(z.name) || t('Material'))} />
              </td>
              {aendern && (
                <td className="aktionen">
                  <EntfernenKnopf
                    label={text(z.name) || t('Zeile')}
                    entfernen={() =>
                      aendern(
                        [{ art: 'entferne', pfad: ['material', i] }],
                        t('{name} entfernt', {
                          name: text(z.name) || t('Zeile')
                        })
                      )
                    }
                  />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {!zeilen.length && !aendern && <p className="klein">{t('Noch kein Material eingetragen.')}</p>}
      {aendern && (
        <div className="baustein-knoepfe">
          <SymbolKnopf
            titel={t('Zeile hinzufügen')}
            onClick={() => aendern([zeilen.length ? { art: 'haengeAn', pfad: ['material'], wert: { name: '', wert: '' } } : { art: 'setze', pfad: ['material'], wert: [{ name: '', wert: '' }] }], t('Material'))}
          >
            {SYMBOL.zeile}
          </SymbolKnopf>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------

export function Ablauf({ felder, aendern }: { felder: Roh; aendern: Aendern | null }) {
  const schritte = liste(felder.ablauf)
  const loesungen = liste(felder.loesungen)
  const v = felder.verduennung && typeof felder.verduennung === 'object' ? (felder.verduennung as Roh) : null
  const neu = (feld: string, zeilen: Roh[], wert: Roh): Aenderung[] => [zeilen.length ? { art: 'haengeAn', pfad: [feld], wert } : { art: 'setze', pfad: [feld], wert: [wert] }]
  const setze = (pfad: (string | number)[], was: string) => (w: string) => aendern?.([{ art: 'setze', pfad, wert: w.trim() }], was)

  return (
    <div className="baustein">
      {schritte.length > 0 && (
        <table className="tabelle baustein-tabelle">
          <tbody>
            {schritte.map((s, i) => (
              <tr key={i}>
                <td className="baustein-zeit">
                  <Bearbeitbar wert={text(s.zeit)} label={t('Zeit')} platzhalter={t('08:30 oder +24 h')} speichern={aendern && setze(['ablauf', i, 'zeit'], t('Ablauf, Zeit'))} />
                </td>
                <td>
                  <Bearbeitbar wert={text(s.schritt)} label={t('Schritt')} platzhalter={t('z. B. Zellen aussäen')} speichern={aendern && setze(['ablauf', i, 'schritt'], t('Ablauf'))} />
                </td>
                {aendern && (
                  <td className="aktionen">
                    <EntfernenKnopf label={text(s.schritt) || t('Schritt')} entfernen={() => aendern([{ art: 'entferne', pfad: ['ablauf', i] }], t('Schritt entfernt'))} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!schritte.length && !aendern && <p className="klein">{t('Noch kein Ablauf eingetragen.')}</p>}

      {/* Lösungen: welches Volumen der Stammlösung für die gewünschte Konzentration (c₁V₁ = c₂V₂) */}
      {loesungen.length > 0 && (
        <table className="tabelle baustein-tabelle loesungen">
          <thead>
            <tr>
              <th>{t('Lösung')}</th>
              <th className="r" title={t('Konzentration der Stammlösung')}>
                c₁
              </th>
              <th className="r" title={t('gewünschte Konzentration, gleiche Einheit wie c₁')}>
                c₂
              </th>
              <th className="r" title={t('Endvolumen in mL')}>
                V [mL]
              </th>
              <th className="r" title={t('Volumen der Stammlösung, berechnet aus c₁V₁ = c₂V₂')}>
                V₁ [µL]
              </th>
              {aendern && <th />}
            </tr>
          </thead>
          <tbody>
            {loesungen.map((l, i) => {
              const c1 = zahl(l.c1)
              const c2 = zahl(l.c2)
              const vol = zahl(l.v_mL)
              const v1 = c1 && c2 !== null && vol !== null && c1 > 0 ? ((c2 * vol) / c1) * 1000 : null
              return (
                <tr key={i}>
                  <td>
                    <Bearbeitbar wert={text(l.name)} label={t('Lösung')} platzhalter={t('z. B. PBS')} speichern={aendern && setze(['loesungen', i, 'name'], t('Lösung'))} />
                  </td>
                  {(['c1', 'c2', 'v_mL'] as const).map((f) => (
                    <td key={f} className="r">
                      <Bearbeitbar art="zahl" wert={text(l[f])} label={f} speichern={aendern && setze(['loesungen', i, f], text(l.name) || t('Lösung'))} />
                    </td>
                  ))}
                  <td className="r ber" title={t('berechnet aus c₁V₁ = c₂V₂')}>
                    {v1 !== null ? deutsch(v1, 1) : '–'}
                  </td>
                  {aendern && (
                    <td className="aktionen">
                      <EntfernenKnopf label={text(l.name) || t('Lösung')} entfernen={() => aendern([{ art: 'entferne', pfad: ['loesungen', i] }], t('Lösung entfernt'))} />
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {/* Verdünnungsreihe: von der höchsten Konzentration aus je Stufe durch den Faktor */}
      {v && <Verduennung v={v} aendern={aendern} />}

      {aendern && (
        <div className="baustein-knoepfe">
          <SymbolKnopf titel={t('Schritt hinzufügen')} onClick={() => aendern(neu('ablauf', schritte, { zeit: '', schritt: '' }), t('Schritt'))}>
            {SYMBOL.schritt}
          </SymbolKnopf>
          <SymbolKnopf titel={t('Lösung hinzufügen: Volumen für eine Zielkonzentration (c₁V₁ = c₂V₂)')} onClick={() => aendern(neu('loesungen', loesungen, { name: '', c1: '', c2: '', v_mL: '' }), t('Lösung'))}>
            {SYMBOL.loesung}
          </SymbolKnopf>
          {!v && (
            <SymbolKnopf
              titel={t('Verdünnungsreihe hinzufügen')}
              onClick={() => aendern([{ art: 'setze', pfad: ['verduennung'], wert: { start: '10', einheit: 'µM', faktor: '2', stufen: '8' } }], t('Verdünnungsreihe'))}
            >
              {SYMBOL.reihe}
            </SymbolKnopf>
          )}
        </div>
      )}
    </div>
  )
}

function Verduennung({ v, aendern }: { v: Roh; aendern: Aendern | null }) {
  const start = zahl(v.start) ?? 0
  const faktor = zahl(v.faktor) ?? 0
  const reihe = verduennungsreihe(start, faktor, Math.round(zahl(v.stufen) ?? 0))
  const volumen = zahl(v.volumen_uL)
  const stamm = zahl(v.stamm)
  const plan = volumen !== null ? verduennungsplan(start, faktor, volumen, stamm) : null
  const einheit = text(v.einheit)
  const setze = (f: string) => (w: string) => aendern?.([w.trim() ? { art: 'setze', pfad: ['verduennung', f], wert: w.trim() } : { art: 'entferne', pfad: ['verduennung', f] }], t('Verdünnungsreihe'))
  const ul = (x: number) => `${deutsch(x, 1)} µL`
  return (
    <div className="verduennung">
      <span className="verduennung-satz">
        <span className="verduennung-titel">{t('Verdünnungsreihe')}</span> {t('ab')} <Bearbeitbar art="zahl" wert={text(v.start)} label={t('Startkonzentration')} speichern={aendern && setze('start')} />{' '}
        <Bearbeitbar wert={einheit} label={t('Einheit')} speichern={aendern && setze('einheit')} />, 1:
        <Bearbeitbar art="zahl" wert={text(v.faktor)} label={t('Faktor')} speichern={aendern && setze('faktor')} />, <Bearbeitbar art="zahl" wert={text(v.stufen)} label={t('Stufen')} speichern={aendern && setze('stufen')} />{' '}
        {t('Stufen')}, {t('je')} <Bearbeitbar art="zahl" wert={text(v.volumen_uL)} platzhalter="–" label={t('Volumen je Stufe in µL')} speichern={aendern && setze('volumen_uL')} /> µL; {t('Stammlösung')}{' '}
        <Bearbeitbar art="zahl" wert={text(v.stamm)} platzhalter="–" label={t('Konzentration der Stammlösung, gleiche Einheit')} speichern={aendern && setze('stamm')} /> {einheit}
      </span>
      {aendern && <EntfernenKnopf label={t('Verdünnungsreihe')} entfernen={() => aendern([{ art: 'entferne', pfad: ['verduennung'] }], t('Verdünnungsreihe entfernt'))} />}
      <span className="verduennung-werte ber" title={t('Berechneter Wert')}>
        {reihe.map((c) => deutsch(c, 3)).join(' · ')}
        {reihe.length > 0 && einheit ? ` ${einheit}` : ''}
      </span>
      {plan && (
        <span className="verduennung-plan ber" title={t('berechnet aus Volumen und Faktor')}>
          {plan.stammZuNiedrig
            ? t('Die Stammlösung ist schwächer als die Startkonzentration.')
            : plan.stamm
              ? t('Stufe 1: {loesung} Stammlösung und {verduenner} Verdünnungsmittel.', { loesung: ul(plan.stamm.loesung), verduenner: ul(plan.stamm.verduenner) }) + ' '
              : ''}
          {t('Ab Stufe 2 je {vorlegen} Verdünnungsmittel vorlegen, {uebertrag} aus der Stufe davor dazugeben und mischen; aus der letzten Stufe {uebertrag} verwerfen, dann je {danach}.', {
            vorlegen: ul(plan.vorlegen),
            uebertrag: ul(plan.uebertrag),
            danach: ul(plan.danach)
          })}
        </span>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------
// Platte. Zuordnen: Probe wählen, dann Wells anklicken oder mit gedrückter Maustaste überstreichen; ein Well mit
// derselben Probe noch einmal anklicken leert es. Auswählen: ein Well anklicken oder ein Rechteck aufziehen; darunter
// stehen dann die Angaben des Wells (Probe, Konzentration, Replikat, Notiz) oder Aktionen für die Auswahl: Probe
// zuordnen, Verdünnungsreihe eintragen, Replikate darunter, leeren. Gespeichert wird in einem Schritt.

const FARBEN = ['#888780', '#1D9E75', '#7F77DD', '#D85A30', '#378ADD', '#BA7517', '#D4537E', '#639922', '#5F5E5A', '#0F6E56', '#534AB7', '#993C1D']
// herkunft 'reihe': Konzentration aus „Reihe eintragen“ gerechnet (wird grau und kursiv gezeigt); fällt weg, sobald
// jemand die Konzentration von Hand ändert
type WellInfo = { c?: string; einheit?: string; rep?: number; notiz?: string; herkunft?: 'reihe' }
// ein Well hat Angaben, wenn Probe, Konzentration, Replikat oder Notiz drinstehen
const belegt = (w: string, wells: Record<string, number>, info: Record<string, WellInfo>) =>
  wells[w] !== undefined || !!(info[w] && (text(info[w].c) || info[w].rep || text(info[w].notiz)))

export function Platte({ felder, aendern }: { felder: Roh; aendern: Aendern | null }) {
  const p = felder.platte && typeof felder.platte === 'object' ? (felder.platte as Roh) : {}
  const format: PlattenFormat = p.format === 384 ? 384 : 96
  const { zeilen, spalten } = PLATTEN[format]
  const proben = liste(p.proben)
  const gespeichert = p.wells && typeof p.wells === 'object' ? (p.wells as Record<string, unknown>) : {}
  const info: Record<string, WellInfo> = p.info && typeof p.info === 'object' ? (p.info as Record<string, WellInfo>) : {}
  const [modus, setModus] = useState<'zuordnen' | 'auswaehlen'>('zuordnen')
  const [wahl, setWahl] = useState(0)
  const [entwurf, setEntwurf] = useState<Record<string, number> | null>(null)
  const [auswahl, setAuswahl] = useState<string[]>([])
  const zieht = useRef<string | null>(null)
  const malt = useRef<{ wert: number | null } | null>(null)
  const wells: Record<string, number> = entwurf ?? (Object.fromEntries(Object.entries(gespeichert).filter(([, v]) => typeof v === 'number' && v >= 0 && v < proben.length)) as Record<string, number>)
  const speichern = (teil: Roh, was: string) => aendern?.([{ art: 'setze', pfad: ['platte'], wert: { ...p, format, proben, wells, ...teil } }], was)

  useEffect(() => {
    const los = () => {
      zieht.current = null
      if (!malt.current) return
      malt.current = null
      setEntwurf((e) => {
        if (e) speichern({ wells: e }, t('Platte'))
        return null
      })
    }
    window.addEventListener('pointerup', los)
    return () => window.removeEventListener('pointerup', los)
  })

  const male = (name: string, start: boolean) => {
    if (!aendern || !proben.length) return
    const basis = entwurf ?? wells
    if (start) malt.current = { wert: basis[name] === wahl ? null : wahl }
    if (!malt.current) return
    const neu = { ...basis }
    if (malt.current.wert === null) delete neu[name]
    else neu[name] = malt.current.wert
    setEntwurf(neu)
  }
  const waehle = (name: string, start: boolean) => {
    if (start) {
      // ein offenes Feld der bisherigen Auswahl erst abschließen, solange es noch zum alten Well gehört
      ;(document.activeElement as HTMLElement | null)?.blur()
      zieht.current = name
      setAuswahl([name])
    } else if (zieht.current) setAuswahl(bereich(zieht.current, name, format))
  }
  const zaehle = (i: number) => Object.values(wells).filter((v) => v === i).length

  const probeWeg = (i: number) => {
    const neuWells: Record<string, number> = {}
    for (const [k, v] of Object.entries(wells)) if (v !== i) neuWells[k] = v > i ? v - 1 : v
    speichern({ proben: proben.filter((_, j) => j !== i), wells: neuWells }, t('{name} entfernt', { name: text(proben[i]?.name) || t('Probe') }))
    setWahl(0)
  }

  // Deckung nach der Konzentration: je Probe die höchste kräftig, kleinere heller (logarithmisch), sonst voll
  const deckung = (name: string): number => {
    const i = wells[name] ?? -1
    const c = zahl(info[name]?.c)
    if (c === null || c <= 0) return 1
    // Vergleich innerhalb derselben Probe (Wells ohne Probe untereinander)
    const gleich = Object.keys(info).filter((k) => (wells[k] ?? -1) === i && (zahl(info[k]?.c) ?? 0) > 0)
    const werte = gleich.map((k) => zahl(info[k]?.c) as number)
    const hoch = Math.max(...werte)
    const tief = Math.min(...werte)
    if (!(hoch > tief)) return 1
    return 0.3 + (0.7 * (Math.log(c) - Math.log(tief))) / (Math.log(hoch) - Math.log(tief))
  }
  const beschreibung = (name: string) => {
    const i = wells[name]
    const x = info[name] ?? {}
    const c = text(x.c)
    return [
      name,
      i !== undefined ? text(proben[i]?.name) : '',
      c ? `${c.replace('.', ',')} ${text(x.einheit)}`.trim() + (x.herkunft === 'reihe' ? ` (${t('berechnet')})` : '') : '',
      x.rep ? t('Replikat {n}', { n: x.rep }) : '',
      text(x.notiz)
    ]
      .filter(Boolean)
      .join(' · ')
  }

  return (
    <div className="baustein platte">
      <div className="platte-kopf">
        {([96, 384] as const).map((f) => (
          <button
            key={f}
            type="button"
            className={'platte-format' + (f === format ? ' an' : '')}
            disabled={!aendern}
            onClick={() =>
{
              if (f === format) return
              const drin = ([k]: [string, unknown]) => k.charCodeAt(0) - 65 < PLATTEN[f].zeilen && Number(k.slice(1)) <= PLATTEN[f].spalten
              speichern({ format: f, wells: Object.fromEntries(Object.entries(wells).filter(drin)), info: Object.fromEntries(Object.entries(info).filter(drin)) }, t('Platte'))
              setAuswahl([])
            }}
            title={f === 384 && format === 96 ? t('384 Wells') : f === 96 && format === 384 ? t('96 Wells; Wells außerhalb fallen weg') : undefined}
          >
            {f}
          </button>
        ))}
        {aendern && (
          <span className="platte-modus" role="radiogroup" aria-label={t('Was ein Klick auf ein Well tut')}>
            <button type="button" role="radio" aria-checked={modus === 'zuordnen'} className={modus === 'zuordnen' ? 'an' : ''} onClick={() => setModus('zuordnen')} title={t('Zuordnen: Probe wählen, dann Wells anklicken')}>
              <Linien groesse={13}>
                <path d="M18.4 2.6a2 2 0 0 1 3 3L12 15l-4-4z" />
                <path d="M8 11c-2 0-4 1.5-4 4 0 1.5-1 2.5-2 3 3 1 7 0 8-3" />
              </Linien>
              {t('Zuordnen')}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={modus === 'auswaehlen'}
              className={modus === 'auswaehlen' ? 'an' : ''}
              onClick={() => setModus('auswaehlen')}
              title={t('Auswählen: Well anklicken oder Rechteck aufziehen')}
            >
              <Linien groesse={13}>
                <path d="M5 3h3M11 3h2M16 3h3v3M21 11v2M21 16v3h-3M13 21h-2M8 21H5v-3M3 13v-2M3 8V5" />
              </Linien>
              {t('Auswählen')}
            </button>
          </span>
        )}
      </div>
      <div className={'platte-raster' + (format === 384 ? ' klein' : '')} style={{ gridTemplateColumns: `1.2em repeat(${spalten}, minmax(0, 1fr))` }}>
        <span />
        {Array.from({ length: spalten }, (_, s) => (
          <span key={s} className="platte-achse">
            {s + 1}
          </span>
        ))}
        {Array.from({ length: zeilen }, (_, z) => [
          <span key={`z${z}`} className="platte-achse">
            {String.fromCharCode(65 + z)}
          </span>,
          ...Array.from({ length: spalten }, (_, s) => {
            const name = wellName(z, s)
            const i = wells[name]
            const probe = i !== undefined ? proben[i] : null
            // ohne Probe, aber mit Angaben (Konzentration, Replikat, Notiz): neutral grau, damit man es sieht
            const farbe = probe ? FARBEN[i % FARBEN.length] : info[name] && (info[name].c || info[name].rep || info[name].notiz) ? '#b4b2a9' : null
            return (
              <button
                key={name}
                type="button"
                className={'well' + (farbe ? ' voll' : '') + (auswahl.includes(name) && modus === 'auswaehlen' ? ' gewaehlt' : '') + (info[name]?.notiz ? ' mit-notiz' : '')}
                style={farbe ? ({ '--well': farbe, '--deckung': deckung(name) } as CSSProperties) : undefined}
                title={beschreibung(name)}
                aria-label={beschreibung(name)}
                disabled={!aendern}
                onPointerDown={(e) => {
                  e.preventDefault()
                  if (modus === 'zuordnen') male(name, true)
                  else waehle(name, true)
                }}
                onPointerEnter={() => (modus === 'zuordnen' ? male(name, false) : waehle(name, false))}
              />
            )
          })
        ])}
      </div>
      {aendern && modus === 'auswaehlen' && auswahl.length > 0 && (
        <WellAngaben
          auswahl={auswahl}
          format={format}
          proben={proben}
          wells={wells}
          info={info}
          verduennung={felder.verduennung && typeof felder.verduennung === 'object' ? (felder.verduennung as Roh) : null}
          speichern={speichern}
          schliessen={() => setAuswahl([])}
        />
      )}
      <div className="platte-proben">
        {proben.map((pr, i) => (
          <span key={i} className={'platte-probe' + (i === wahl && modus === 'zuordnen' ? ' an' : '')} onClick={() => setWahl(i)} title={t('Wählen, dann Wells anklicken')}>
            <span className="platte-punkt" style={{ background: FARBEN[i % FARBEN.length] }} />
            <Bearbeitbar wert={text(pr.name)} label={t('Probe')} platzhalter={t('Probe')} speichern={aendern && ((w: string) => aendern([{ art: 'setze', pfad: ['platte', 'proben', i, 'name'], wert: w.trim() }], t('Probe')))} />
            <span className="platte-zahl">{zaehle(i) || ''}</span>
            {aendern && i === wahl && <EntfernenKnopf label={text(pr.name) || t('Probe')} entfernen={() => probeWeg(i)} />}
          </span>
        ))}
        {aendern && (
          <SymbolKnopf
            titel={t('Probe hinzufügen')}
            onClick={() => {
              speichern({ proben: [...proben, { name: t('Probe {n}', { n: proben.length + 1 }) }] }, t('Probe'))
              setWahl(proben.length)
              setModus('zuordnen')
            }}
          >
            {SYMBOL.probe}
          </SymbolKnopf>
        )}
      </div>
    </div>
  )
}

// Angaben zur Auswahl: ein Well einzeln bearbeiten oder mehrere auf einmal (Probe, Reihe, Replikate, leeren)
function WellAngaben(props: {
  auswahl: string[]
  format: PlattenFormat
  proben: Roh[]
  wells: Record<string, number>
  info: Record<string, WellInfo>
  verduennung: Roh | null
  speichern: (teil: Roh, was: string) => void
  schliessen: () => void
}) {
  const { auswahl, format, proben, wells, info, verduennung, speichern, schliessen } = props
  const einzeln = auswahl.length === 1 ? auswahl[0] : null
  const [start, setStart] = useState(text(verduennung?.start) || '10')
  const [einheit, setEinheit] = useState(text(verduennung?.einheit) || 'µM')
  const [faktor, setFaktor] = useState(text(verduennung?.faktor) || '2')
  const [frage, setFrage] = useState<{ n: number; belegt: string[] } | null>(null)
  const auswahlText = auswahl.join(',')
  useEffect(() => setFrage(null), [auswahlText])
  const setzeInfo = (name: string, feld: keyof WellInfo, wert: string) => {
    const alt = { ...(info[name] ?? {}) } as Record<string, unknown>
    // Replikat nur als ganze Zahl ab 1 (sonst bleibt der alte Wert)
    const rep = Number(wert.trim().replace(',', '.'))
    if (feld === 'rep' && wert.trim() && !(Number.isInteger(rep) && rep >= 1)) return
    if (wert.trim()) alt[feld] = feld === 'rep' ? rep : wert.trim()
    else delete alt[feld]
    // von Hand geändert: nicht mehr gerechnet
    if (feld === 'c') delete alt.herkunft
    const neu = { ...info, [name]: alt as WellInfo }
    if (!Object.keys(alt).length) delete neu[name]
    speichern({ info: neu }, t('Well {name}', { name }))
  }
  const ordneZu = (i: number | null) => {
    const neu = { ...wells }
    for (const w of auswahl) {
      if (i === null) delete neu[w]
      else neu[w] = i
    }
    speichern({ wells: neu }, i === null ? t('Probe entfernt') : t('Probe zugeordnet'))
  }
  const reihe = () => {
    const werte = reiheEintragen(auswahl, zahl(start) ?? 0, zahl(faktor) ?? 0)
    if (!Object.keys(werte).length) return
    const neu = { ...info }
    for (const [w, c] of Object.entries(werte)) neu[w] = { ...(neu[w] ?? {}), c: speicherZahl(c), einheit: einheit.trim(), herkunft: 'reihe' }
    speichern({ info: neu }, t('Verdünnungsreihe in der Platte'))
  }
  // belegte Wells unter der Auswahl: erst fragen, ob überschrieben oder ausgelassen werden soll
  const wiederhole = (n: number, belegteLassen?: boolean) => {
    const paare = replikate(auswahl, n, format)
    if (!paare.length) return
    const belegteZiele = paare.map((x) => x.nach).filter((w) => belegt(w, wells, info))
    if (belegteLassen === undefined && belegteZiele.length) return setFrage({ n, belegt: belegteZiele })
    setFrage(null)
    const neuWells = { ...wells }
    const neuInfo = { ...info }
    for (const w of auswahl) neuInfo[w] = { ...(neuInfo[w] ?? {}), rep: 1 }
    for (const { von, nach, nr } of paare) {
      if (belegteLassen && belegteZiele.includes(nach)) continue
      if (wells[von] !== undefined) neuWells[nach] = wells[von]
      else delete neuWells[nach]
      const { notiz: _notiz, ...ohneNotiz } = info[von] ?? {}
      neuInfo[nach] = { ...ohneNotiz, rep: nr }
    }
    speichern({ wells: neuWells, info: neuInfo }, t('Replikate'))
  }
  const leeren = () => {
    const neuWells = { ...wells }
    const neuInfo = { ...info }
    for (const w of auswahl) {
      delete neuWells[w]
      delete neuInfo[w]
    }
    speichern({ wells: neuWells, info: neuInfo }, t('Wells geleert'))
  }
  // bei mehreren Wells steht oben „wählen …“, damit auch „keine“ (Probe entfernen) eine Auswahl ist
  const probeWahl = (wert: number | null, aendern: (i: number | null) => void, mehrere = false) => (
    <select value={mehrere ? '' : wert === null ? '-' : String(wert)} onChange={(e) => e.target.value !== '' && aendern(e.target.value === '-' ? null : Number(e.target.value))} aria-label={t('Probe')}>
      {mehrere && (
        <option value="" disabled>
          {t('wählen …')}
        </option>
      )}
      <option value="-">{mehrere ? t('keine (Probe entfernen)') : t('keine')}</option>
      {proben.map((pr, i) => (
        <option key={i} value={i}>
          {text(pr.name) || t('Probe {n}', { n: i + 1 })}
        </option>
      ))}
    </select>
  )
  // ×n nur, wenn alle n − 1 Kopien ganz auf die Platte passen
  const passt = (n: number) => replikate(auswahl, n, format).length === auswahl.length * (n - 1)
  const c = einzeln ? text(info[einzeln]?.c) : ''
  return (
    <div className="well-angaben">
      <div className="well-angaben-kopf">
        <strong>{einzeln ?? `${auswahl[0]}–${auswahl[auswahl.length - 1]}`}</strong>
        {!einzeln && <span className="klein">{t('{n} Wells', { n: auswahl.length })}</span>}
        <button type="button" className="well-angaben-zu" onClick={schliessen} aria-label={t('Auswahl aufheben')} title={t('Auswahl aufheben')}>
          ✕
        </button>
      </div>
      {einzeln ? (
        // je Well eigene Felder (key), damit ein offener Entwurf nicht zum nächsten Well wandert; kein <label> um
        // mehrere Felder, sonst öffnet ein Klick auf die Einheit die Konzentration
        <div className="well-felder" key={einzeln}>
          <div className="well-feld">
            {t('Probe')} {probeWahl(wells[einzeln] ?? null, ordneZu)}
          </div>
          <div className="well-feld">
            {t('Konzentration')}
            <Bearbeitbar
              art="zahl"
              wert={c}
              anzeige={
                c && info[einzeln]?.herkunft === 'reihe' ? (
                  <span className="ber" title={t('berechnet aus der Verdünnungsreihe')}>
                    {c.replace('.', ',')}
                  </span>
                ) : undefined
              }
              platzhalter="–"
              label={t('Konzentration')}
              speichern={(w) => setzeInfo(einzeln, 'c', w)}
            />
            <Bearbeitbar wert={text(info[einzeln]?.einheit)} platzhalter={t('Einheit')} label={t('Einheit')} speichern={(w) => setzeInfo(einzeln, 'einheit', w)} />
          </div>
          <div className="well-feld">
            {t('Replikat')}
            <Bearbeitbar art="zahl" wert={text(info[einzeln]?.rep)} platzhalter="–" label={t('Replikat')} speichern={(w) => setzeInfo(einzeln, 'rep', w)} />
          </div>
          <div className="well-feld well-notiz">
            {t('Notiz')}
            <Bearbeitbar wert={text(info[einzeln]?.notiz)} platzhalter={t('z. B. Luftblase, ausgelassen')} label={t('Notiz')} speichern={(w) => setzeInfo(einzeln, 'notiz', w)} />
          </div>
        </div>
      ) : (
        <div className="well-aktionen">
          <span className="well-aktion">
            {t('Probe')} {probeWahl(null, ordneZu, true)}
          </span>
          <span className="well-aktion" title={t('Zeilenweise von links nach rechts, eine Spalte von oben nach unten')}>
            {t('Reihe ab')} <input value={start} onChange={(e) => setStart(e.target.value)} inputMode="decimal" aria-label={t('Startkonzentration')} />
            <input value={einheit} onChange={(e) => setEinheit(e.target.value)} className="schmal" aria-label={t('Einheit')} />, 1:
            <input value={faktor} onChange={(e) => setFaktor(e.target.value)} inputMode="decimal" className="schmal" aria-label={t('Faktor')} />
            <button type="button" className="well-symbol" onClick={reihe} title={t('Reihe eintragen')} aria-label={t('Reihe eintragen')}>
              <Linien groesse={13}>
                <path d="M5 12h12M13 7l5 5-5 5" />
              </Linien>
            </button>
          </span>
          <span className="well-aktion" title={t('Auswahl darunter wiederholen (Replikate)')}>
            {t('Replikate')}
            {[2, 3, 4].map((n) => (
              <button key={n} type="button" className="knopf zweit" disabled={!passt(n)} title={passt(n) ? undefined : t('Darunter ist für {n} Replikate kein Platz', { n })} onClick={() => wiederhole(n)}>
                ×{n}
              </button>
            ))}
          </span>
          {frage && (
            <span className="well-frage" role="alert">
              {frage.belegt.length === 1
                ? t('Das Well {well} darunter ist schon belegt.', { well: frage.belegt[0] })
                : t('{n} Wells darunter sind schon belegt ({wells}).', { n: frage.belegt.length, wells: frage.belegt.length > 4 ? `${frage.belegt.slice(0, 4).join(', ')} …` : frage.belegt.join(', ') })}
              <button type="button" className="knopf zweit" onClick={() => wiederhole(frage.n, true)}>
                {t('Auslassen')}
              </button>
              <button type="button" className="knopf zweit" onClick={() => wiederhole(frage.n, false)}>
                {t('Überschreiben')}
              </button>
              <button type="button" className="knopf zweit" onClick={() => setFrage(null)}>
                {t('Abbrechen')}
              </button>
            </span>
          )}
          <button type="button" className="well-symbol" onClick={leeren} title={t('Ausgewählte Wells leeren (Probe und Angaben)')} aria-label={t('Ausgewählte Wells leeren (Probe und Angaben)')}>
            <Linien groesse={13}>
              <path d="M7 21h10M5.5 13.5l6-6 6 6-5 5h-2z" />
              <path d="M11.5 7.5l3-3 6 6-3 3" />
            </Linien>
          </button>
        </div>
      )}
    </div>
  )
}
