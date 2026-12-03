// Kleine Symbole für Umschalter und Reiter. Formen nach Lucide (lucide.dev, ISC-Lizenz); der Stammbaum wie im Kopf
// eines Eintrags ("Im Stammbaum zeigen").
import type { ReactNode } from 'react'

function Symbol({ children }: { children: ReactNode }) {
  return (
    <svg className="ui-symbol" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

export const PlusSymbol = () => (
  <Symbol>
    <path d="M12 5v14M5 12h14" />
  </Symbol>
)

export const BuchSymbol = () => (
  <Symbol>
    <path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z" />
    <path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z" />
  </Symbol>
)

// Notizbuch (12.11.2026): Stift über einer Linie
export const NotizbuchSymbol = () => (
  <Symbol>
    <path d="M4 20h7" />
    <path d="M14.5 4.5l5 5L10 19l-5.5 1 1-5.5z" />
  </Symbol>
)

export const NetzSymbol = () => (
  <Symbol>
    <circle cx="18" cy="5" r="3" />
    <circle cx="6" cy="12" r="3" />
    <circle cx="18" cy="19" r="3" />
    <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
  </Symbol>
)

export const BaumSymbol = () => (
  <Symbol>
    <rect x="2" y="3" width="6" height="5" rx="1" />
    <rect x="2" y="16" width="6" height="5" rx="1" />
    <rect x="16" y="9.5" width="6" height="5" rx="1" />
    <path d="M8 5.5h3a2 2 0 0 1 2 2V10a2 2 0 0 0 2 2h1M8 18.5h3a2 2 0 0 0 2-2V14a2 2 0 0 1 2-2" />
  </Symbol>
)

export const GehirnSymbol = () => (
  <Symbol>
    <path d="M12 5a3 3 0 1 0-6 .1 4 4 0 0 0-2.5 5.8 4 4 0 0 0 .5 6.6A4 4 0 1 0 12 18Z" />
    <path d="M12 5a3 3 0 1 1 6 .1 4 4 0 0 1 2.5 5.8 4 4 0 0 1-.5 6.6A4 4 0 1 1 12 18Z" />
    <path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4" />
  </Symbol>
)
