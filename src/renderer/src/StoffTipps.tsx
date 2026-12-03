// Hinweise beim Darüberfahren in der Stöchiometrie (P4, Plan vom 07.11.2026, „nur im Tooltip“, die Tabelle
// bleibt unverändert): beim Stoff Formel, Molmasse, Lagerort, Menge, Reinheit und Gefahrensymbole aus dem
// Chemikalienkataster; beim Produkt die erwarteten Massen für die LC-MS, aus der Struktur berechnet. H-Sätze stehen
// nicht im Kataster und werden deshalb nicht gezeigt.
import { useEffect, useState } from 'react'
import { GHS_NAMEN, ghsCodes, imBestand, type StoffVorschlag } from '../../shared/stoffsuche'
import { erwarteteMassen, type Massen } from '../../shared/massen'
import { summenformelVon } from './strukturen'
import { Formel } from './Formel'
import { t } from '../../shared/sprache'
import { nichtGeleseneListen } from './stoffe'
import { zahlenImText } from './format'

// Raute wie das GHS-Piktogramm, mit der Nummer statt des Bildes
function GhsMarke({ code }: { code: string }) {
  return (
    <span className="ghs-marke">
      <span className="ghs-raute" aria-hidden="true">
        <span>{code.slice(4)}</span>
      </span>
      {t(GHS_NAMEN[code] ?? code)}
    </span>
  )
}

// true, wenn es zum Stoff etwas zu zeigen gibt (sonst bleibt der Hinweis aus)
export function hatStoffInfo(name: string, cas: string, mw: string, stoffe: StoffVorschlag[]): boolean {
  if (!name && !cas) return false
  const b = imBestand(name, cas, stoffe)
  return !!(mw || b.liste?.formel || b.lager.length)
}

export function StoffInfo({ name, cas, mw, stoffe }: { name: string; cas: string; mw: string; stoffe: StoffVorschlag[] }) {
  const b = imBestand(name, cas, stoffe)
  const formel = b.liste?.formel
  const molmasse = mw || b.liste?.mw
  const casText = cas || b.liste?.cas
  const kataster = stoffe.some((s) => s.ort)
  const codes = ghsCodes(b.lager.map((l) => l.ghs ?? '').join(' '))
  const ohneEinstufung = !codes.length && b.lager.some((l) => /keine/i.test(l.ghs ?? ''))
  return (
    <span className="stoff-info">
      <span className="stoff-info-kopf">
        <strong>{name || b.liste?.name}</strong>
        {casText && <span className="stoff-info-leise">CAS {casText}</span>}
      </span>
      {(formel || molmasse) && (
        <span className="stoff-info-zeile">
          {formel && <Formel text={formel} />}
          {formel && molmasse && ' · '}
          {molmasse && `${zahlenImText(String(molmasse))} g/mol`}
        </span>
      )}
      {b.lager.map((l, i) => (
        <span key={i} className="stoff-info-zeile">
          <span className="stoff-info-leise">{t('Lager')}</span> {l.ort}
          {[l.menge, l.reinheit ? `${l.reinheit} %` : '', l.hersteller].filter(Boolean).length > 0 && (
            <span className="stoff-info-leise"> · {[l.menge, l.reinheit ? `${l.reinheit} %` : '', l.hersteller].filter(Boolean).join(' · ')}</span>
          )}
        </span>
      ))}
      {kataster && !b.lager.length && (
        <span className="stoff-info-zeile stoff-info-leise">
          {nichtGeleseneListen().length ? t('Nicht in den lesbaren Bestandslisten; {n} Liste(n) ließen sich nicht lesen', { n: nichtGeleseneListen().length }) : t('Nicht im Chemikalienkataster')}
        </span>
      )}
      {codes.length > 0 && (
        <span className="ghs-zeile">
          {codes.map((c) => (
            <GhsMarke key={c} code={c} />
          ))}
        </span>
      )}
      {ohneEinstufung && <span className="stoff-info-zeile stoff-info-leise">{t('GHS: keine Einstufung')}</span>}
    </span>
  )
}

const vier = (x: number) => x.toFixed(4)

// erwartete Massen aus den SMILES des Produkts (aus der Zeichnung); gerechnet wird erst, wenn der Hinweis aufgeht
export function ProduktMassen({ smiles }: { smiles: string }) {
  const [m, setM] = useState<Massen | null | undefined>(undefined)
  useEffect(() => {
    let ab = false
    summenformelVon(smiles).then((f) => !ab && setM(f ? erwarteteMassen(f) : null))
    return () => {
      ab = true
    }
  }, [smiles])
  if (m === undefined) return <span className="stoff-info-leise">{t('Rechnet …')}</span>
  if (!m) return <span className="stoff-info-leise">{t('Aus dieser Struktur lassen sich keine Massen berechnen.')}</span>
  return (
    <span className="stoff-info">
      <span className="stoff-info-kopf">
        <strong>{t('Erwartete Massen')}</strong>
        <span className="stoff-info-leise">{t('berechnet aus der Struktur')}</span>
      </span>
      <span className="stoff-info-zeile">
        <Formel text={m.formel} /> · {t('monoisotopisch')} {vier(m.mono)}
      </span>
      <span className="massen-tabelle">
        <span>[M+H]⁺</span>
        <span>{vier(m.mh)}</span>
        <span>[M+Na]⁺</span>
        <span>{vier(m.mna)}</span>
        <span>[M−H]⁻</span>
        <span>{vier(m.mMinusH)}</span>
      </span>
      {m.muster.length > 1 && (
        <span className="stoff-info-zeile">
          <span className="stoff-info-leise">{t('Cl/Br-Muster [M+H]⁺')}</span>{' '}
          {m.muster.map((p, i) => (
            <span key={i} className="ohne-umbruch">
              {i > 0 && ' · '}
              {(m.mh + p.plus).toFixed(2)} ({Math.round(p.anteil)})
            </span>
          ))}
        </span>
      )}
    </span>
  )
}
