// Symbole für die Bausteine (Kacheln im Dialog „Neuer Eintrag“) und die Knöpfe unter der Stofftabelle (
// Wunsch vom 07.11.2026: Kacheln mit Symbol und Unterschrift, Tabellenknöpfe nur als Symbol mit Tooltip). Formen
// nach Lucide (lucide.dev, ISC-Lizenz), wie die übrigen Symbole der App (symbole.tsx).
import type { ReactNode } from 'react'
import type { Baustein } from '../../shared/bausteine'

export function Linien({ groesse = 20, children }: { groesse?: number; children: ReactNode }) {
  return (
    <svg width={groesse} height={groesse} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

const kolben = (
  <>
    <path d="M10 2v7.5a2 2 0 0 1-.2.9L4.7 20.6a1 1 0 0 0 .9 1.4h12.8a1 1 0 0 0 .9-1.4l-5.1-10.2a2 2 0 0 1-.2-.9V2" />
    <path d="M8.5 2h7" />
    <path d="M7 16h10" />
  </>
)
const kiste = (
  <>
    <path d="M21 8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7Z" />
    <path d="m3.3 7 8.7 5 8.7-5" />
    <path d="M12 22V12" />
  </>
)

export const BAUSTEIN_SYMBOL: Record<Baustein, ReactNode> = {
  schema: <path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z" />,
  stoffe: (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M3 9h18M3 15h18M12 3v18" />
    </>
  ),
  // Tabelle, darunter Textzeilen, darunter wieder eine Tabelle (Tabelle mit Beschreibung)
  stufen: (
    <>
      <rect width="18" height="6" x="3" y="2" rx="1.5" />
      <path d="M12 2v6M6 12h12M6 15h8" />
      <rect width="18" height="4" x="3" y="18" rx="1.5" />
    </>
  ),
  // Karte mit Tabelle, Text und Produkten (Stufenkarte)
  stufenkarte: (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2.5" />
      <path d="M7 7.5h10M7 11h6M7 16.5h10" />
    </>
  ),
  peptid: (
    <>
      <circle cx="5" cy="12" r="2.5" />
      <circle cx="12" cy="12" r="2.5" />
      <circle cx="19" cy="12" r="2.5" />
      <path d="M7.5 12h2M14.5 12h2" />
    </>
  ),
  // Klemmbrett mit Haken (Einwaage und Checkliste)
  peptidplan: (
    <>
      <rect width="14" height="17" x="5" y="4" rx="2" />
      <path d="M9 4V3h6v1" />
      <path d="M8.5 10l1.5 1.5 2.5-2.5M8.5 15.5l1.5 1.5 2.5-2.5M15 10.5h1.5M15 16h1.5" />
    </>
  ),
  // Kolben mit Waage-Strich (Produkt und Eigenschaften)
  peptidprodukt: (
    <>
      <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3" />
      <path d="M7.5 15h9" />
    </>
  ),
  material: <path d="M3 6h.01M3 12h.01M3 18h.01M8 6h13M8 12h13M8 18h13" />,
  ablauf: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  stoppuhr: (
    <>
      <circle cx="12" cy="14" r="8" />
      <path d="M12 14V10M10 2h4M12 2v4M19 7l1.5-1.5" />
    </>
  ),
  platte: (
    <>
      {[5, 12, 19].flatMap((y) => [5, 12, 19].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2" />))}
    </>
  ),
  beschreibung: <path d="M21 6H3M17 12H3M15 18H3" />,
  bilder: (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
    </>
  ),
  daten: <path d="M22 12h-2.5a2 2 0 0 0-1.9 1.5l-2.4 8.3a.3.3 0 0 1-.5 0L9.2 2.2a.3.3 0 0 0-.5 0l-2.3 8.3A2 2 0 0 1 4.5 12H2" />,
  literatur: (
    <>
      <path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z" />
      <path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z" />
    </>
  )
}

// Knöpfe unter der Stofftabelle
export const TABELLE_SYMBOL = {
  stoff: kolben,
  parallel: (
    <>
      <path d="M16 3h5v5M8 3H3v5" />
      <path d="M12 22v-8.3a4 4 0 0 0-1.2-2.9L3 3" />
      <path d="m15 9 6-6" />
    </>
  ),
  stufe: <path d="m15 10 5 5-5 5M4 4v7a4 4 0 0 0 4 4h12" />,
  ansatz: (
    <>
      <rect width="14" height="14" x="8" y="8" rx="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </>
  ),
  produkt: kiste
}
