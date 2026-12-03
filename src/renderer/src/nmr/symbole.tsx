// Symbole von Laborbuch NMR (neu gezeichnet am 17.11.2026, Rückmeldung: „die Symbole sind nicht wirklich eindeutig“).
// Zweifarbig: die Grundform (Spektrum, Achse) in der Schriftfarbe, das, was der Knopf tut, in einer Akzentfarbe
// (blau: rechnen und ansehen, rot: Peaks, grün: Integrale, orange: zweites Spektrum). Automatische Funktionen tragen
// oben rechts ein kleines „A“. Alle im Raster 24 × 24; die Farben setzt nmr.css (.nmr-sym).
import type { ReactNode } from 'react'

const s = (d: ReactNode) => (
  <svg className="nmr-sym" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
)
// Marke „A“ oben rechts: automatisch
const auto = (
  <>
    <rect className="fa" x="15.5" y="0.5" width="8" height="8" rx="2.2" />
    <text className="tw" x="19.5" y="6.9" textAnchor="middle">
      A
    </text>
  </>
)
// drei Peaks mit den Spitzen bei (6,5 | 10), (12,5 | 7) und (18,5 | 15)
const DREI = 'M2 20h2c1.2 0 1.4-10 2.5-10S7.8 20 9 20c1.3 0 1.9-13 3.5-13S14.7 20 16 20c1 0 1.6-5 2.5-5s1.5 5 2.5 5h1'
const PEAK = 'M3 18h4.5c1.7 0 2.1-9 4.5-9s2.8 9 4.5 9H21'
const STUFE = 'M3 14.5h4.5c2.8 0 3.2-9 6.6-9H21'
const LUPE = 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.8-4.8'

export const SYM = {
  kolben: s(
    <>
      <path d="M9 3h6" />
      <path d="M10 3v6.5L4.6 18.4A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.4-2.6L14 9.5V3" />
      <path d="M7.5 15h9" />
    </>
  ),
  buch: s(<path d="M5 5.6A1.6 1.6 0 0 1 6.6 4H19v13.5H6.6A1.6 1.6 0 0 0 5 19.1zM5 19.1c0 .9.7 1.6 1.6 1.6H19M9 8h6" />),

  // Verarbeitung
  // abklingendes Messsignal mit seiner Hüllkurve: gewichtet die Messung (Rauschen gegen Schärfe)
  gewichtung: s(
    <>
      <path d="M3 12c.7-9 1.7-9 2.4 0s1.7 7.2 2.4 0 1.6-5.6 2.3 0 1.5 4.2 2.2 0 1.4-3 2.1 0 1.3 2 2 0 1.2 1.2 1.8 0 1.1.6 1.8 0" />
      <path className="a" d="M3 3.6c4.5 2.6 10 6.6 18 7.6M3 20.4c4.5-2.6 10-6.6 18-7.6" />
    </>
  ),
  // die Linie als Punkte: mehr Punkte im Spektrum
  punkte: s(
    <>
      <path className="leise" d="M3 19h4c1.9 0 2.4-12 5-12s3.1 12 5 12h4" />
      {[
        [3.4, 19],
        [7, 18.6],
        [8.9, 15],
        [10.2, 10.2],
        [12, 7],
        [13.8, 10.2],
        [15.1, 15],
        [17, 18.6],
        [20.6, 19]
      ].map(([x, y]) => (
        <circle key={x} className="fa" cx={x} cy={y} r="1.25" />
      ))}
    </>
  ),
  // schiefes Signal (eine Seite taucht unter die Grundlinie): Phase
  phaseAuto: s(
    <>
      <path d="M2.5 15c3.4 0 4.4-8.5 6.8-8.5 2.2 0 2.3 13 4.6 13 1.6 0 2-4.5 5.6-4.5" />
      <path className="leise" d="M2.5 15h19" />
      {auto}
    </>
  ),
  phaseHand: s(
    <>
      <path d="M2.5 15c3.4 0 4.4-8.5 6.8-8.5 2.2 0 2.3 13 4.6 13 1.6 0 2-4.5 5.6-4.5" />
      <path className="leise" d="M2.5 15h14" />
      <path className="a" d="M19.5 2.5v9M17.2 4.8l2.3-2.3 2.3 2.3M17.2 9.2l2.3 2.3 2.3-2.3" />
    </>
  ),
  phaseGeraet: s(
    <>
      <path d="M2.5 15c3.4 0 4.4-8.5 6.8-8.5 2.2 0 2.3 13 4.6 13 1.6 0 2-4.5 5.6-4.5" />
      <path className="leise" d="M2.5 15h19" />
      <path className="a" d="M19 1.8v6M16.6 5.6 19 8l2.4-2.4M15.8 10.4h6.4" />
    </>
  ),
  // gebogene Grundlinie unter einem Signal, darunter die angepasste Linie
  basis: s(
    <>
      <path d="M2.5 13.5c2.4-1 4-1.6 5.6-2 1.2-.3 1.5-6.5 2.9-6.5s1.9 7.3 3.1 7.9c2.4 1.2 4.7 3 7.4 4.6" />
      <path className="a" d="M2.5 16.5c5.5-2.2 12.5-.2 19 4" strokeDasharray="2.6 2.4" />
    </>
  ),
  glatt: s(
    <>
      <path className="leise" d="M2.5 13.5 4 10l1.5 4.5L7 8l1.5 5.5L10 6.5l1.5 6 1.5-4 1.5 6L16 9.5l1.5 5 1.5-3.5 1.5 3 1-1.5" />
      <path className="a" d="M2.5 12.6c3-3.6 6-4.6 9-2.9s6.2 3.4 10 1.3" />
    </>
  ),
  // Achse mit Strichen, darüber ein Signal mit einer Marke an der Spitze: hier liegt der Bezug der Achse
  referenz: s(
    <>
      <path d="M3 19h18M6 19v2M12 19v2M18 19v2" />
      <path className="leise" d="M4 16h4.5c1.5 0 1.9-7 3.5-7s2 7 3.5 7H20" />
      <path className="a" d="M12 2.5v13" strokeDasharray="2.4 2.2" />
      <path className="fa" d="M9.6 2 14.4 2 12 5.6z" />
    </>
  ),
  zurueck: s(<path d="M4 4v6h6M4 10a8 8 0 1 1 2 6" />),

  // Analyse: Peaks
  peaksAuto: s(
    <>
      <path d="M1.5 20h2c1.2 0 1.4-9 2.5-9s1.3 9 2.5 9c1.3 0 1.9-11 3.5-11s2.2 11 3.5 11c1 0 1.6-5 2.5-5s1.5 5 2.5 5h2" />
      <path className="r" d="M6 8.5V6M12 6.5V4M18 12.5V10" />
      {auto}
    </>
  ),
  // Linie der Schwelle quer durch: nur was darüber hinausragt, bekommt einen Strich
  peakSchwelle: s(
    <>
      <path d={DREI} />
      <path className="r" d="M1.5 12.5h21" strokeDasharray="2.4 2.2" />
      <path className="r" d="M6.5 7.5V5M12.5 4.5V2" />
    </>
  ),
  // Zielkreis auf einer Spitze: genau dieser eine Peak
  peakEinzeln: s(
    <>
      <path d={DREI} />
      <circle className="r" cx="12.5" cy="7" r="3" />
      <path className="r" d="M12.5 1.5v2M12.5 10.5v2M7 7h2M16 7h2" />
    </>
  ),
  peaksWeg: s(
    <>
      <path d={DREI} />
      <path className="r" d="M16.5 2.5l5 5M21.5 2.5l-5 5" />
    </>
  ),

  // Analyse: Integrale (Signal mit der aufsteigenden Integralkurve)
  integralAuto: s(
    <>
      <path d={PEAK} />
      <path className="g" d="M3 14.5h4.5c2.8 0 3.2-9 6.6-9" />
      {auto}
    </>
  ),
  // Doppelpfeil unter dem Signal: Bereich mit der Maus aufziehen
  integralHand: s(
    <>
      <path d="M3 16h4.5c1.7 0 2.1-8 4.5-8s2.8 8 4.5 8H21" />
      <path className="g" d="M3 12.5h4.5c2.8 0 3.2-9 6.6-9H21" />
      <path className="a" d="M5.5 20.8h13M7.6 18.8l-2.1 2 2.1 2M16.4 18.8l2.1 2-2.1 2" />
    </>
  ),
  integraleWeg: s(
    <>
      <path d={PEAK} />
      <path className="g" d="M3 14.5h4.5c2.8 0 3.2-9 6.6-9" />
      <path className="r" d="M16.5 2.5l5 5M21.5 2.5l-5 5" />
    </>
  ),
  // zwei Linien eines Dubletts, dazwischen das Maß: Abstand in Hz
  kopplung: s(
    <>
      <path d="M2.5 20h3c1.3 0 1.7-9 3.2-9s1.9 9 3.3 9 1.8-9 3.3-9 1.9 9 3.2 9h3" />
      <path className="a" d="M8.7 6h6.6M10.6 4.2 8.7 6l1.9 1.8M13.4 4.2 15.3 6l-1.9 1.8M8.7 3v6M15.3 3v6" />
    </>
  ),

  // Ansicht und Zoom
  lupe: s(<path d={LUPE} />),
  lupePlus: s(
    <>
      <path d={LUPE} />
      <path className="a" d="M8 10.5h5M10.5 8v5" />
    </>
  ),
  lupeMinus: s(
    <>
      <path d={LUPE} />
      <path className="a" d="M8 10.5h5" />
    </>
  ),
  alles: s(
    <>
      <path d="M3 5v14M21 5v14" />
      <path className="a" d="M6.5 12h11M9 9.5 6.5 12 9 14.5M15 9.5l2.5 2.5-2.5 2.5" />
    </>
  ),
  hoehe: s(
    <>
      <path d="M5 3h14M5 21h14" />
      <path className="a" d="M12 6.5v11M9.5 9 12 6.5 14.5 9M9.5 15l2.5 2.5 2.5-2.5" />
    </>
  ),
  rasterAus: s(<path className="leise" d="M4 4h16v16H4zM9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16" />),
  rasterSenkrecht: s(
    <>
      <path d="M4 4h16v16H4z" />
      <path className="a" d="M9.3 4v16M14.7 4v16" />
    </>
  ),
  rasterWaagrecht: s(
    <>
      <path d="M4 4h16v16H4z" />
      <path className="a" d="M4 9.3h16M4 14.7h16" />
    </>
  ),
  rasterBeide: s(
    <>
      <path d="M4 4h16v16H4z" />
      <path className="a" d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16" />
    </>
  ),
  // Schild über einem Dublett: Beschriftung der Multipletts
  schild: s(
    <>
      <path d="M2.5 20.5h3.5c1.2 0 1.6-7 3-7s1.8 7 3 7 1.6-7 3-7 1.8 7 3 7h3.5" />
      <path className="a" d="M6.5 3h11a2.75 2.75 0 0 1 0 5.5h-11a2.75 2.75 0 0 1 0-5.5zM9 5.75h6" />
    </>
  ),
  kurven: s(
    <>
      <path className="leise" d={PEAK} />
      <path className="g" d={STUFE} />
    </>
  ),
  rueck: s(<path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />),
  vor: s(<path d="M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />),

  // Datei
  hinzu: s(
    <>
      <path d="M2.5 19h3c1.4 0 1.8-9 3.5-9s2.1 9 3.5 9h3" />
      <path className="a" d="M18 3.5v9M13.5 8h9" />
    </>
  ),
  ueberlagert: s(
    <>
      <path className="o" d="M3 19h6.5c1.6 0 2-6 4-6s2.4 6 4 6H21" />
      <path d="M3 19h3.5c1.8 0 2.2-12 4.5-12s2.7 12 4.5 12H21" />
    </>
  ),
  gestapelt: s(
    <>
      <path className="o" d="M3 10h6.5c1.4 0 1.8-6 3.5-6s2.1 6 3.5 6H21" />
      <path d="M3 20h3.5c1.4 0 1.8-6 3.5-6s2.1 6 3.5 6H21" />
    </>
  ),
  kopieren: s(<path d="M9 9h11v11H9zM5.5 15H4V4h11v1.5" />),
  bild: s(
    <>
      <path d="M3.5 5h17v14h-17z" />
      <path className="a" d="M3.5 16l4.6-4.6 3.6 3.6 2.6-2.6 6.2 5.2M15.2 9h.01" />
    </>
  ),
  vektor: s(
    <>
      <path className="a" d="M5 18c1.5-9 12.5-9 14 0" />
      <path d="M3.5 16.5h3v3h-3zM17.5 16.5h3v3h-3zM10.5 3.5h3v3h-3zM5 5h5.5M13.5 5H19" />
    </>
  ),
  tabelle: s(<path d="M3.5 5h17v14h-17zM3.5 10h17M3.5 14.5h17M9.5 5v14" />),
  peakliste: s(
    <>
      <path d="M9 6h11.5M9 12h11.5M9 18h11.5" />
      <path className="r" d="M4.5 4v4M4.5 10v4M4.5 16v4" />
    </>
  ),
  bericht: s(<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 15.5h6" />),
  // Buch mit Pfeil hinein: ins Laborbuch übernehmen
  eintrag: s(
    <>
      <path d="M11 4H6.6A1.6 1.6 0 0 0 5 5.6v13.5c0 .9.7 1.6 1.6 1.6H19V13" />
      <path d="M5 19.1a1.6 1.6 0 0 1 1.6-1.6H19" />
      <path className="a" d="M21 3.5 13.5 11M13.5 6v5h5" />
    </>
  ),

  // Seitenleiste und Kleines
  integralZeichen: s(<path d="M16 4.6c-2.2-1.4-3.9-.4-3.9 2.7v9.4c0 3.1-1.7 4.1-3.9 2.7" />),
  multiplett: s(<path d="M3 20h18M6 20v-6M12 20V6M18 20v-6" />),
  peaks: s(
    <>
      <path d="M1.5 20h2c1.2 0 1.4-9 2.5-9s1.3 9 2.5 9c1.3 0 1.9-11 3.5-11s2.2 11 3.5 11c1 0 1.6-5 2.5-5s1.5 5 2.5 5h2" />
      <path className="r" d="M6 8.5V6M12 6.5V4M18 12.5V10" />
    </>
  ),
  tasten: s(<path d="M3 7h18v10H3zM6.5 10.5h.01M10 10.5h.01M13.5 10.5h.01M17 10.5h.01M7.5 14h9" />),
  // Kreis mit „i“: Hinweise zur Bedienung
  info: s(
    <>
      <circle cx="12" cy="12" r="8.6" />
      <path className="a" d="M12 11.2v5.2" strokeWidth="1.9" />
      <path className="a" d="M12 7.9h.01" strokeWidth="2.3" />
    </>
  ),
  // Klammer eines Integrals, in der Mitte durchgetrennt
  teilen: s(
    <>
      <path className="leise" d="M3 11h4.5c1.5 0 2-5 4.5-5s3 5 4.5 5H21" />
      <path d="M3 15v3h6.5v-3M14.5 15v3H21v-3" />
      <path className="a" d="M12 3v18" strokeDasharray="2.4 2.2" />
    </>
  ),
  // zwei Reiter hintereinander, der vordere bleibt: die anderen schließen
  andere: s(
    <>
      <path d="M4 9h11v10H4z" />
      <path className="r" d="M18 4l3.5 3.5M21.5 4 18 7.5" />
      <path className="leise" d="M8 9V5.5h7M19 11v4h-4" />
    </>
  ),
  haken: s(<path d="M5 12.5l4.5 4.5L19 7.5" />),
  weg: s(<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v6M14 11v6" />),
  mal: s(<path d="M6 6l12 12M18 6 6 18" />),
  pfeil: s(<path d="M7 10l5 5 5-5" />),
  suche: s(<path d={LUPE} />),
  fenster: s(<path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />)
}
