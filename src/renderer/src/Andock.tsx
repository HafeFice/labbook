// Unten im Fenster Laborbuch NMR und Laborbuch LC-MS (Wunsch vom 03.11.2026: drittes Fenster in der App, wie auf
// seinem Bild unter Eintrag und Claude). Die Messung selbst zeigt der Hauptprozess als eigene Ansicht über dieser
// Fläche (main/andock.ts); Reiter und Fensterknöpfe stehen in deren eigener Kopfzeile (eine Zeile, Wunsch).
// Hier sind nur die Grenze zum Ziehen (fein wie die zwischen Eintrag und Claude) und die Fläche. Liegt etwas über der
// Fläche (Bildansicht, ein Menü, das hineinragt) oder wird eine Grenze gezogen, steht dort ein Standbild, weil die
// Ansicht sonst darüber läge.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { AndockStand } from '../../shared/typen'
import { api } from './api'
import { t } from '../../shared/sprache'

const HOEHE_SCHLUESSEL = 'laborbuch.andockHoehe'
const HOEHE_MIN = 140
// was die ganze Seite bedeckt, und Menüs, die in die Fläche ragen können
const VOLLBILD = '.einrichtung-huelle, .apps-huelle, .zuschneiden, .lupe, .chat-bild-gross, .zeichner, .schema-gross, .bild-ansicht'
const AUFKLAPPER = '.ppt-menue, .timer-menue, .absatz-menue, .eingang-menue, .projekt-menue, .projekt-auswahl-menue, .kontext-menue, .modell-menue, .programm-menue, .vorschlaege, .daten-vorschau, [role="menu"], [role="listbox"]'

const vorgabeHoehe = () => Math.round(window.innerHeight * 0.45)
const begrenzt = (h: number) => Math.round(Math.max(HOEHE_MIN, Math.min(window.innerHeight - 160, h)))
function gemerkteHoehe(): number {
  try {
    const v = Number(localStorage.getItem(HOEHE_SCHLUESSEL))
    return Number.isFinite(v) && v >= HOEHE_MIN ? begrenzt(v) : vorgabeHoehe()
  } catch {
    return vorgabeHoehe()
  }
}

const schneidet = (a: DOMRect, b: DOMRect) => a.width > 0 && a.height > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

export function Andock() {
  const [stand, setStand] = useState<AndockStand>({ teile: [], aktiv: null, gross: false })
  const [hoehe, setHoehe] = useState(gemerkteHoehe)
  const [bild, setBild] = useState<string | null>(null)
  const [zieht, setZieht] = useState(false)
  // Rechtsklick auf einen Reiter der verkleinerten Leiste (Wunsch vom 17.11.2026, wie im Browser)
  const [menue, setMenue] = useState<{ x: number; y: number; id: number; name: string } | null>(null)
  const koerper = useRef<HTMLDivElement>(null)
  const offen = stand.teile.length > 0
  const gross = offen && stand.gross
  const klein = offen && !!stand.klein && !stand.gross

  useEffect(() => {
    void api.andock.stand().then(setStand)
    const ab1 = api.andock.beiStand(setStand)
    const ab2 = api.andock.beiBild(setBild)
    return () => {
      ab1()
      ab2()
    }
  }, [])

  // auch beim Ziehen der anderen Grenzen (Seitenleiste, Claude) ein Standbild: der Zeiger kommt dabei über die Fläche
  useEffect(() => {
    const runter = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.('[role="separator"]')) setZieht(true)
    }
    const hoch = () => setZieht(false)
    window.addEventListener('pointerdown', runter, true)
    window.addEventListener('pointerup', hoch, true)
    window.addEventListener('pointercancel', hoch, true)
    return () => {
      window.removeEventListener('pointerdown', runter, true)
      window.removeEventListener('pointerup', hoch, true)
      window.removeEventListener('pointercancel', hoch, true)
    }
  }, [])

  // Fläche und „verdeckt“ an den Hauptprozess, nur bei Änderung
  useLayoutEffect(() => {
    // verkleinert: keine Fläche, die Ansichten sind ausgeblendet und unten steht nur die Leiste mit den Reitern
    if (!offen || klein) {
      api.andock.flaeche(null)
      return
    }
    let letzteFlaeche = ''
    let letztesVerdeckt: boolean | null = null
    let geplant = 0
    const pruefe = () => {
      geplant = 0
      const k = koerper.current
      if (!k) return
      const r = k.getBoundingClientRect()
      const f = { x: r.left, y: r.top, width: r.width, height: r.height }
      const fs = JSON.stringify(f)
      if (fs !== letzteFlaeche) {
        letzteFlaeche = fs
        api.andock.flaeche(f)
      }
      const v = zieht || !!document.querySelector(VOLLBILD) || [...document.querySelectorAll(AUFKLAPPER)].some((el) => schneidet(el.getBoundingClientRect(), r))
      if (v !== letztesVerdeckt) {
        letztesVerdeckt = v
        api.andock.verdeckt(v)
      }
    }
    const bald = () => {
      if (!geplant) geplant = requestAnimationFrame(pruefe)
    }
    pruefe()
    const ro = new ResizeObserver(bald)
    if (koerper.current) ro.observe(koerper.current)
    const mo = new MutationObserver(bald)
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] })
    window.addEventListener('resize', bald)
    return () => {
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener('resize', bald)
      if (geplant) cancelAnimationFrame(geplant)
    }
  }, [offen, gross, klein, zieht, hoehe])

  // beim Schließen der letzten Messung die Fläche abmelden
  useEffect(() => () => api.andock.flaeche(null), [])

  useEffect(() => {
    if (!menue) return
    const zu = (ev: Event) => {
      if (ev.type === 'mousedown' && (ev.target as HTMLElement | null)?.closest?.('.kontext-menue')) return
      setMenue(null)
    }
    window.addEventListener('mousedown', zu)
    window.addEventListener('keydown', zu)
    window.addEventListener('blur', zu)
    return () => {
      window.removeEventListener('mousedown', zu)
      window.removeEventListener('keydown', zu)
      window.removeEventListener('blur', zu)
    }
  }, [menue])

  if (!offen) return null

  const setze = (h: number) => {
    const neu = begrenzt(h)
    setHoehe(neu)
    try {
      localStorage.setItem(HOEHE_SCHLUESSEL, String(neu))
    } catch {
      /* ohne Speicher geht es auch */
    }
  }
  const ziehen = (start: ReactPointerEvent<HTMLDivElement>) => {
    const griff = start.currentTarget
    griff.setPointerCapture(start.pointerId)
    const bewegen = (e: PointerEvent) => setze(window.innerHeight - e.clientY)
    const loslassen = () => {
      griff.removeEventListener('pointermove', bewegen)
      griff.removeEventListener('pointerup', loslassen)
    }
    griff.addEventListener('pointermove', bewegen)
    griff.addEventListener('pointerup', loslassen)
  }
  const aktiv = stand.teile.find((x) => x.id === stand.aktiv) ?? stand.teile[0]

  if (klein) {
    return (
      <div className="andock-leiste" role="tablist">
        {stand.teile.map((x) => (
          <div
            key={x.id}
            className={'andock-reiter' + (x.id === aktiv?.id ? ' an' : '')}
            // mittlere Maustaste schließt (und nicht der Rollkreis), die rechte öffnet das Menü
            onMouseDown={(e) => e.button === 1 && e.preventDefault()}
            onAuxClick={(e) => {
              if (e.button !== 1) return
              e.preventDefault()
              api.andock.schliessen(x.id)
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              setMenue({ x: e.clientX, y: e.clientY, id: x.id, name: x.kurz })
            }}
          >
            <button type="button" role="tab" aria-selected={x.id === aktiv?.id} title={x.titel} onClick={() => api.andock.waehlen(x.id)}>
              <span className={'andock-reiter-art art-' + x.art}>{x.art === 'nmr' ? 'NMR' : 'LC-MS'}</span>
              <span className="andock-reiter-name">{x.kurz}</span>
            </button>
            <button type="button" className="andock-reiter-zu" aria-label={t('Schließen')} title={t('Schließen')} onClick={() => api.andock.schliessen(x.id)}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        ))}
        {menue && (
          <div className="kontext-menue" role="menu" aria-label={menue.name} style={{ left: Math.min(menue.x, window.innerWidth - 230), top: Math.max(8, menue.y - 112) }}>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenue(null)
                api.andock.schliessen(menue.id)
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
              {t('Schließen')}
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={stand.teile.length < 2}
              onClick={() => {
                setMenue(null)
                for (const x of stand.teile) if (x.id !== menue.id) api.andock.schliessen(x.id)
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 9h11v10H4zM8 9V5.5h7M19 11v4h-4M18 4l3.5 3.5M21.5 4 18 7.5" />
              </svg>
              {t('Andere schließen')}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenue(null)
                api.andock.loesen(menue.id)
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
              </svg>
              {t('Als eigenes Fenster')}
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      {!gross && (
        <div
          className="andock-griff"
          role="separator"
          aria-orientation="horizontal"
          aria-label={t('Höhe des unteren Fensters')}
          aria-valuenow={hoehe}
          tabIndex={0}
          title={t('Ziehen: Höhe · Doppelklick: zurücksetzen')}
          onPointerDown={ziehen}
          onDoubleClick={() => setze(vorgabeHoehe())}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') setze(hoehe + 40)
            if (e.key === 'ArrowDown') setze(hoehe - 40)
          }}
        />
      )}
      <section className={'andock' + (gross ? ' gross' : '')} style={gross ? undefined : { height: hoehe }} aria-label={aktiv?.titel}>
        <div className="andock-koerper" ref={koerper}>
          {/* in Originalgröße, oben links: beim Ziehen der Grenze wurde es sonst gedehnt (Video vom 03.11.2026) */}
          {bild && <img src={bild} alt="" onLoad={(e) => (e.currentTarget.style.width = `${e.currentTarget.naturalWidth / window.devicePixelRatio}px`)} />}
        </div>
      </section>
    </>
  )
}
