// Auswahl eines Projekts mit farbigem Punkt (statt der Auswahlliste von Windows, die keine Farben zeigen kann)
import { useEffect, useRef, useState } from 'react'
import type { Projekt } from '../../shared/typen'
import { punktFarbe } from './farben'
import { t } from '../../shared/sprache'

// alle: zuerst „Alle Projekte“ (Wert '') anbieten
export function ProjektAuswahl({ projekte, wert, setze, label = t('Projekt'), alle = false }: { projekte: Projekt[]; wert: string; setze: (name: string) => void; label?: string; alle?: boolean }) {
  const [offen, setOffen] = useState(false)
  const huelle = useRef<HTMLSpanElement>(null)
  const farbe = (name: string) => punktFarbe(projekte.find((p) => p.name === name)?.farbe ?? '#9aa3ad')
  useEffect(() => {
    if (!offen) return
    const klick = (e: MouseEvent) => {
      if (!huelle.current?.contains(e.target as Node)) setOffen(false)
    }
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOffen(false)
    }
    document.addEventListener('mousedown', klick)
    document.addEventListener('keydown', taste)
    return () => {
      document.removeEventListener('mousedown', klick)
      document.removeEventListener('keydown', taste)
    }
  }, [offen])
  return (
    <span className="projekt-auswahl" ref={huelle}>
      <button type="button" className="projekt-auswahl-knopf" aria-haspopup="listbox" aria-expanded={offen} aria-label={label} onClick={() => setOffen((o) => !o)}>
        {wert && <span className="punkt" style={{ background: farbe(wert) }} />}
        <span className="projekt-auswahl-text">{wert || (alle ? t('Alle Projekte') : t('Projekt wählen'))}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {offen && (
        <span className="projekt-auswahl-menue" role="listbox" aria-label={label}>
          {alle && (
            <button
              type="button"
              role="option"
              aria-selected={!wert}
              className={!wert ? 'an' : undefined}
              onClick={() => {
                setze('')
                setOffen(false)
              }}
            >
              {t('Alle Projekte')}
            </button>
          )}
          {projekte.map((p) => (
            <button
              key={p.name}
              type="button"
              role="option"
              aria-selected={p.name === wert}
              className={p.name === wert ? 'an' : undefined}
              onClick={() => {
                setze(p.name)
                setOffen(false)
              }}
            >
              <span className="punkt" style={{ background: punktFarbe(p.farbe) }} />
              {p.name}
            </button>
          ))}
        </span>
      )}
    </span>
  )
}
