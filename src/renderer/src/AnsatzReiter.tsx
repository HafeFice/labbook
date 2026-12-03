// Ansätze als Reiter, die unter dem Banner hängen (Wunsch vom 18.11.2026: „Die Ansätze sind zurzeit etwas versteckt im
// Header“, Entwurf a: „Reiter so wie a … Proportionen und Farbe des aktiven Reiters noch etwas anpassen“). Der gewählte
// Reiter ist ein Verlauf aus der Projektfarbe (oben wie das Banner, nach unten heller); die anderen sind zart in
// der Projektfarbe getönt. Rechtsklick: umbenennen, kopieren, löschen; „+“: neuer Ansatz.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { t } from '../../shared/sprache'

export type ReiterAnsatz = { name: string; titel: string }

export function AnsatzReiter(props: {
  ansaetze: ReiterAnsatz[]
  index: number
  waehlen: (i: number) => void
  umbenennen: number | null
  bearbeitenFeld: (i: number) => ReactNode
  starteUmbenennen: ((i: number) => void) | null
  neu: (() => void) | null
  kopieren: (() => void) | null
  weg: ((i: number) => void) | null
}) {
  const { ansaetze, index, waehlen, umbenennen } = props
  // Der gewählte Reiter ist ein Stück des Banners selbst (Wahl vom 19.11.2026, Entwurf „aus einem Guss“): das Banner
  // zeichnet seine Fläche so hoch wie Banner und Reiter zusammen und zeigt unten an der Stelle des gewählten Reiters
  // ein Stück davon (.kopf.reiter-flaeche::after, styles.css); der Knopf darüber ist durchsichtig. So gibt es an der
  // Kante keinen Farbsprung. Vorher (bis 0.99.3) trug der Reiter eine eigene Fläche; deren Schatten fiel nach oben ins
  // Banner, und an der halben Bildpunktkante schien der Hintergrund durch.
  const leiste = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const l = leiste.current
    const banner = l?.closest('.eintrag-ansicht')?.querySelector<HTMLElement>(':scope > .kopf')
    if (!l || !banner) return
    const WERTE = ['--ar-l', '--ar-w', '--ar-h', '--ar-bw', '--ar-gh', '--ar-bh']
    const messen = () => {
      const tab = l.querySelector<HTMLElement>('.ar-tab.an')
      if (!tab) {
        // nur entfernen, wenn sie da ist: classList.remove setzt das Attribut auch ohne die Klasse neu, der Beobachter
        // unten meldet das und misst wieder. Beim Umbenennen (kein Reiter mit .an) fror das Fenster so ein
        // (Rückmeldung vom 19.11.2026 zu 0.99.4: „Hab versucht den Ansatz B umzubennen, danach hat das Fenster gefroren“)
        if (banner.classList.contains('reiter-flaeche')) banner.classList.remove('reiter-flaeche')
        return
      }
      const b = banner.getBoundingClientRect()
      const r = tab.getBoundingClientRect()
      const neu: Record<string, string> = {
        '--ar-l': `${r.left - b.left}px`,
        '--ar-w': `${r.width}px`,
        '--ar-h': `${Math.max(0, r.bottom - b.bottom)}px`,
        '--ar-bw': `${b.width}px`,
        '--ar-gh': `${Math.max(b.height, r.bottom - b.top)}px`,
        '--ar-bh': `${b.height}px`
      }
      // nur schreiben, was sich ändert: der Beobachter unten sieht sonst die eigene Änderung und misst endlos
      for (const [k, v] of Object.entries(neu)) if (banner.style.getPropertyValue(k) !== v) banner.style.setProperty(k, v)
      if (!banner.classList.contains('reiter-flaeche')) banner.classList.add('reiter-flaeche')
    }
    messen()
    const ro = new ResizeObserver(messen)
    ro.observe(banner)
    ro.observe(l)
    // anderes Projekt gewählt: die Farben des Banners ändern sich über style und class
    const mo = new MutationObserver(messen)
    mo.observe(banner, { attributes: true, attributeFilter: ['style', 'class'] })
    return () => {
      ro.disconnect()
      mo.disconnect()
      banner.classList.remove('reiter-flaeche')
      for (const k of WERTE) banner.style.removeProperty(k)
    }
  }, [index, ansaetze.length, umbenennen])

  // Name des gewählten Ansatzes für das Schild an den Karten „je Ansatz“ (styles.css, Wahl vom 23.11.2026)
  const gewaehlterName = ansaetze[index]?.name ?? ''
  useLayoutEffect(() => {
    const ansicht = leiste.current?.closest<HTMLElement>('.eintrag-ansicht')
    if (!ansicht || !gewaehlterName) return
    ansicht.style.setProperty('--ansatz-name', JSON.stringify(gewaehlterName))
    return () => {
      ansicht.style.removeProperty('--ansatz-name')
    }
  }, [gewaehlterName])

  // Kontextmenü eines Reiters und Menü am „+“
  const [menue, setMenue] = useState<{ x: number; y: number; art: 'reiter' | 'neu' } | null>(null)
  useEffect(() => {
    if (!menue) return
    const zu = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return
      if (e.type === 'mousedown' && (e.target as HTMLElement | null)?.closest?.('.ar-menue')) return
      setMenue(null)
    }
    document.addEventListener('mousedown', zu)
    document.addEventListener('keydown', zu)
    window.addEventListener('blur', zu)
    return () => {
      document.removeEventListener('mousedown', zu)
      document.removeEventListener('keydown', zu)
      window.removeEventListener('blur', zu)
    }
  }, [menue])
  const name = ansaetze[index]?.name ?? ''
  const punkt = (fn: (() => void) | null, text: string, gefahr = false) =>
    fn && (
      <button
        type="button"
        role="menuitem"
        className={gefahr ? 'kontext-gefahr' : undefined}
        onClick={() => {
          setMenue(null)
          fn()
        }}
      >
        {text}
      </button>
    )

  return (
    <div className="ansatz-reiter" ref={leiste} role="tablist" aria-label={t('Ansätze')}>
      {ansaetze.map((x, i) =>
        umbenennen === i ? (
          <div key={i} className="ar-tab ar-bearbeiten">
            {props.bearbeitenFeld(i)}
          </div>
        ) : (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={i === index}
            className={'ar-tab' + (i === index ? ' an' : '')}
            onClick={() => waehlen(i)}
            onDoubleClick={() => props.starteUmbenennen?.(i)}
            onKeyDown={(e) => e.key === 'F2' && props.starteUmbenennen?.(i)}
            onContextMenu={(e) => {
              e.preventDefault()
              waehlen(i)
              setMenue({ x: Math.min(e.clientX, window.innerWidth - 240), y: e.clientY, art: 'reiter' })
            }}
            title={[x.name + (x.titel ? ` · ${x.titel}` : ''), props.starteUmbenennen ? t('Doppelklick: umbenennen · Rechtsklick: Menü') : ''].filter(Boolean).join('\n')}
          >
            <b>{x.name}</b>
            {x.titel && <small>{x.titel}</small>}
          </button>
        )
      )}
      {props.neu && (
        <button
          type="button"
          className="ar-plus"
          aria-haspopup="menu"
          aria-label={t('Weiteren Ansatz anlegen')}
          title={t('Weiteren Ansatz anlegen (B, C …)')}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            setMenue({ x: Math.min(r.left, window.innerWidth - 240), y: r.bottom + 4, art: 'neu' })
          }}
        >
          +
        </button>
      )}
      {menue && (
        <div className="kontext-menue ar-menue" role="menu" style={{ left: menue.x, top: menue.y }}>
          {menue.art === 'reiter' ? (
            <>
              {punkt(props.starteUmbenennen && (() => props.starteUmbenennen!(index)), t('{name} umbenennen', { name }))}
              {punkt(props.kopieren, t('{name} kopieren', { name }))}
              {props.weg && <hr />}
              {punkt(props.weg && (() => props.weg!(index)), t('{name} löschen', { name }), true)}
            </>
          ) : (
            <>
              {punkt(props.neu, t('Leerer Ansatz'))}
              {punkt(props.kopieren, t('{name} kopieren', { name }))}
            </>
          )}
        </div>
      )}
    </div>
  )
}
