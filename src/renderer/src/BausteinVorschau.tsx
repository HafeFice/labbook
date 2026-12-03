// Vorschau eines Bausteins beim Darüberfahren (Rückmeldung vom 07.11.2026: „Was viel besser wäre, ist, wenn man eine
// Vorschau des jeweiligen Moduls angezeigt bekommt, damit man versteht, worum es sich bei diesem Modul handelt“;
// vorher stand dort nur „Dazunehmen“ bzw. „Weglassen“). Eine kleine, gezeichnete Ansicht mit erfundenen
// Beispielwerten und ein Satz dazu; gebraucht im Dialog „Neuer Eintrag“ und beim Dazunehmen im Eintrag.
import { Fragment } from 'react'
import type { ReactNode } from 'react'
import type { Baustein } from '../../shared/bausteine'
import { sprache, t } from '../../shared/sprache'

// erfundene Beispielzahlen im Zahlformat der Oberfläche (Komma im Deutschen, Punkt im Englischen)
const z = (de: string) => (sprache() === 'en' ? de.replace(',', '.') : de)

const TEXT: Record<Baustein, string> = {
  schema: 'Reaktionsschema, gezeichnet in ChemDraw oder Ketcher; Edukte und Produkte kommen von selbst in die Tabellen.',
  stoffe: 'Stofftabelle mit Äquivalenten, Molmassen und Mengen, darunter die Produkte mit isolierter Menge, Ausbeute und Reinheit; was fehlt, rechnet die App aus der Bezugssubstanz.',
  stufen: 'Je Stufe eine Karte mit Tabelle und Produkten, die Beschreibung der Stufe als eigene Karte; alle Karten lassen sich an den drei Punkten links frei verschieben. Statt der Stofftabelle, mit denselben Werten.',
  stufenkarte: 'Je Stufe eine Karte mit Tabelle, Beschreibung und Produkten untereinander; die Karten lassen sich frei verschieben. Statt der Stofftabelle, mit denselben Werten.',
  peptid: 'Peptidsynthese: Sequenz, Bausteine und Bedingungen; Einwaage und Ausbeute auf das TFA-Salz rechnet die App.',
  peptidplan: 'Einwaage je Kupplung oder aus Stammlösungen und die SPPS-Checkliste zum Abhaken; gehört zur Peptidsynthese und lässt sich frei verschieben, z. B. unter die Stoppuhr.',
  peptidprodukt: 'Produkt mit Formel, Molmasse, TFA-Salz, Ausbeute und Reinheit, darunter Eigenschaften und Aggrescan-Profil; gehört zur Peptidsynthese und lässt sich frei verschieben.',
  material: 'Material als Liste „Name: Wert“, z. B. Zelllinie, Passage, Medium, Charge.',
  ablauf: 'Ablauf mit Zeiten, dazu Lösungen nach c₁V₁ = c₂V₂ und eine Verdünnungsreihe.',
  stoppuhr: 'Stoppuhr mit Zeitstempeln wie „Analyse entnommen“ oder „Zugabe“; die Zeit seit dem Start rechnet die App.',
  platte: 'Platte mit 96 oder 384 Wells: Proben, Konzentrationen und Replikate verteilen.',
  beschreibung: 'Freier Text wie in Word, mit Listen, Fett, Farben und Bildern.',
  bilder: 'Fotos und Abbildungen des Eintrags, z. B. DC-Platten.',
  daten: 'Messdaten aus dem Rohdaten-Ordner; ein Klick öffnet sie in Laborbuch NMR oder LC-MS.',
  literatur: 'Literatur mit DOI oder PDF, aus der Vorschrift oder Werte stammen.'
}

function Bild({ id }: { id: Baustein }): ReactNode {
  switch (id) {
    case 'schema':
      return (
        <svg viewBox="0 0 240 70" className="vs-bild" aria-hidden="true">
          <g fill="none" stroke="#3a3f47" strokeWidth="1.6">
            <polygon points="40,14 58,24 58,44 40,54 22,44 22,24" />
            <line x1="58" y1="24" x2="74" y2="14" />
            <polygon points="176,14 194,24 194,44 176,54 158,44 158,24" />
            <line x1="194" y1="24" x2="210" y2="14" />
            <line x1="210" y1="14" x2="224" y2="22" />
            <line x1="92" y1="34" x2="136" y2="34" />
            <polyline points="130,29 137,34 130,39" />
          </g>
          <text x="114" y="27" textAnchor="middle" fontSize="9" fill="#5b6270">
            {t('DMF, RT')}
          </text>
        </svg>
      )
    case 'stoffe':
      return (
        <table className="vs-tabelle">
          <thead>
            <tr>
              <th>{t('Substanz')}</th>
              <th>{t('Äq.')}</th>
              <th>n</th>
              <th>m</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>● {t('Edukt')}</td>
              <td>{z('1,00')}</td>
              <td>{z('0,50')} mmol</td>
              <td>
                <b>61 mg</b>
              </td>
            </tr>
            <tr>
              <td>{t('Reagenz')}</td>
              <td>{z('1,2')}</td>
              <td className="ber">{z('0,60')} mmol</td>
              <td className="ber">73 mg</td>
            </tr>
          </tbody>
          <thead>
            <tr>
              <th>{t('Produkt')}</th>
              <th>m</th>
              <th>{t('Ausbeute')}</th>
              <th>{t('Reinheit')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>AB201 {t('Amid')}</td>
              <td>98 mg</td>
              <td className="ber">78 %</td>
              <td>&gt; 95 %</td>
            </tr>
          </tbody>
        </table>
      )
    case 'peptid':
      return (
        <div className="vs-peptid">
          {['Ac', 'A', 'C', 'D', 'Aib', 'E', 'F', 'NH₂'].map((x) => (
            <span key={x}>{x}</span>
          ))}
        </div>
      )
    case 'peptidplan':
      return (
        <table className="vs-tabelle vs-liste">
          <tbody>
            {[
              ['1', 'Fmoc-Val-OH', '✓ ✓ ✓'],
              ['2', 'Fmoc-Thr(tBu)-OH', '✓ ✓ ☐'],
              ['3', 'Fmoc-Met-OH', '☐ ☐ ☐']
            ].map(([n, as, haken]) => (
              <tr key={n}>
                <td>
                  {n} {as}
                </td>
                <td>{haken}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )
    case 'peptidprodukt':
      return (
        <table className="vs-tabelle vs-liste">
          <tbody>
            <tr>
              <td>{t('M als TFA-Salz')}</td>
              <td>{z('2.871,2')}</td>
            </tr>
            <tr>
              <td>{t('Ausbeute')}</td>
              <td>{z('38 %')}</td>
            </tr>
          </tbody>
        </table>
      )
    case 'material':
      return (
        <table className="vs-tabelle vs-liste">
          <tbody>
            <tr>
              <td>{t('Zelllinie')}</td>
              <td>HEK293</td>
            </tr>
            <tr>
              <td>{t('Passage')}</td>
              <td>12</td>
            </tr>
            <tr>
              <td>{t('Medium')}</td>
              <td>{t('DMEM, 10 % FKS')}</td>
            </tr>
          </tbody>
        </table>
      )
    case 'ablauf':
      return (
        <table className="vs-tabelle vs-liste">
          <tbody>
            <tr>
              <td>08:30</td>
              <td>{t('Zellen aussäen')}</td>
            </tr>
            <tr>
              <td>+24 h</td>
              <td>{t('Behandeln')}</td>
            </tr>
            <tr>
              <td>+48 h</td>
              <td>{t('Auswerten')}</td>
            </tr>
          </tbody>
        </table>
      )
    case 'stoppuhr':
      return (
        <table className="vs-tabelle">
          <thead>
            <tr>
              <th>{t('Uhrzeit')}</th>
              <th>{t('seit Start')}</th>
              <th>{t('Was')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>10:15:03</td>
              <td className="ber">0:00:00</td>
              <td>{t('Start')}</td>
            </tr>
            <tr>
              <td>10:47:20</td>
              <td className="ber">0:32:17</td>
              <td>{t('Analyse entnommen')}</td>
            </tr>
            <tr>
              <td>11:02:41</td>
              <td className="ber">0:47:38</td>
              <td>{t('Zugabe')}</td>
            </tr>
          </tbody>
        </table>
      )
    case 'platte':
      return (
        <svg viewBox="0 0 240 92" className="vs-bild" aria-hidden="true">
          {Array.from({ length: 8 }, (_, z) =>
            Array.from({ length: 12 }, (_, s) => {
              const farbe = s < 2 ? '#888780' : s < 10 && z < 3 ? '#1D9E75' : s < 10 && z < 6 ? '#7F77DD' : null
              const deckung = farbe && s >= 2 ? 1 - (s - 2) * 0.09 : 1
              return <circle key={`${z}-${s}`} cx={14 + s * 19} cy={10 + z * 10.5} r="4" fill={farbe ?? '#fff'} fillOpacity={deckung} stroke={farbe ?? '#c3c9d2'} strokeWidth="0.8" />
            })
          )}
        </svg>
      )
    // Tabelle mit Beschreibung: je Stufe eine Karte mit Tabelle und Produkten, der Text als eigene Karte; Stufenkarte:
    // alles in einer Karte (seit 09.11.2026 abends)
    case 'stufen':
    case 'stufenkarte':
      return (
        <div className="vs-stufen">
          {[1, 2].map((n) => (
            <Fragment key={n}>
            <div className="vs-stufe vs-karte">
              <table className="vs-tabelle">
                <thead>
                  <tr>
                    <th colSpan={3}>{t('Stufe {n}', { n })}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>● {t('Edukt')}</td>
                    <td>{z('1,00')}</td>
                    <td>{n === 1 ? '61 mg' : '45 mg'}</td>
                  </tr>
                  <tr>
                    <td>{t('Reagenz')}</td>
                    <td>{z('1,2')}</td>
                    <td className="ber">{n === 1 ? '73 mg' : '28 mg'}</td>
                  </tr>
                </tbody>
              </table>
              {id === 'stufenkarte' && (
                <div className="vs-text">
                  <div style={{ width: '88%' }} />
                  <div style={{ width: '55%' }} />
                </div>
              )}
              <table className="vs-tabelle vs-produkt">
                <tbody>
                  <tr>
                    <td>AB201{n === 2 ? '-2' : ''}</td>
                    <td>{n === 1 ? '98 mg' : '–'}</td>
                    <td className="ber">{n === 1 ? '78 %' : ''}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {id === 'stufen' && (
              <div className="vs-karte vs-text">
                <div style={{ width: '88%' }} />
                <div style={{ width: '55%' }} />
              </div>
            )}
            </Fragment>
          ))}
        </div>
      )
    case 'beschreibung':
      return (
        <div className="vs-text">
          <div style={{ width: '92%' }} />
          <div style={{ width: '78%' }} />
          <div style={{ width: '85%' }} />
          <div style={{ width: '40%' }} />
        </div>
      )
    case 'bilder':
      return (
        <div className="vs-bilder">
          <span />
          <span />
          <span />
        </div>
      )
    case 'daten':
      return (
        <table className="vs-tabelle vs-liste">
          <tbody>
            <tr>
              <td>NMR</td>
              <td>AB201_1H.zip</td>
            </tr>
            <tr>
              <td>LCMS</td>
              <td>AB201_{t('Rohprodukt')}.raw</td>
            </tr>
          </tbody>
        </table>
      )
    case 'literatur':
      return (
        <div className="vs-literatur">
          <span>PDF</span> {t('Autor et al., Zeitschrift 2024')}
        </div>
      )
  }
}

export function BausteinVorschau({ id, name }: { id: Baustein; name: string }) {
  return (
    <span className="vs">
      <span className="vs-titel">{t(name)}</span>
      <span className="vs-ansicht">
        <Bild id={id} />
      </span>
      <span className="vs-satz">{t(TEXT[id])}</span>
    </span>
  )
}
