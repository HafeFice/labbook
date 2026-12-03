// Teile und Kästen frei verschieben (Rückmeldung vom 09.11.2026: „links an den Modulen einfach 3 vertikal angeordnete Punkte,
// mit denen man die ganze Tabelle/Beschreibungsfeld oder Reaktionsschema verschieben kann“; zur Art des Ziehens: „Ich
// finde B sehr gut“, also wie in Trello: das gezogene Teil hebt sich mit Schatten leicht schräg ab und hängt an der
// Maus, die anderen gleiten zur Seite und machen Platz). Mit der Maus statt mit dem Ziehen von Windows, das weder
// Schatten noch Gleiten kann. Mit dem Griff im Fokus gehen auch die Pfeiltasten.
// Ablauf: Beim Ziehen bewegen sich nur Verschiebungen (transform); beim Loslassen gleitet das Teil auf seinen Platz,
// dann kommt die neue Reihenfolge (fertig). Sobald die Liste in der neuen Reihenfolge da ist, fallen die Verschiebungen
// weg, bevor der Bildschirm neu gezeichnet wird; so springt nichts.
import { useCallback, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { t } from '../../shared/sprache'

// drei Punkte übereinander, für Teile und Kästen
export function GriffPunkte() {
  return (
    <svg width="12" height="16" viewBox="0 0 12 24" fill="currentColor" aria-hidden="true">
      <circle cx="6" cy="5" r="2" />
      <circle cx="6" cy="12" r="2" />
      <circle cx="6" cy="19" r="2" />
    </svg>
  )
}

export type Griff = {
  ref: (el: HTMLElement | null) => void // das ganze Teil
  start: (e: ReactPointerEvent) => void // am Griff gedrückt
  schritt: (richtung: -1 | 1) => void // Pfeiltasten
}

const GLEITEN = 'transform 200ms cubic-bezier(0.2, 0.7, 0.3, 1)'
const FALLEN = 180

// nächster Vorfahre, der scrollt (die Mitte der App); dort scrollt es beim Ziehen am Rand von selbst
function scrollt(el: HTMLElement): HTMLElement | null {
  for (let x = el.parentElement; x; x = x.parentElement) {
    const o = getComputedStyle(x).overflowY
    if ((o === 'auto' || o === 'scroll') && x.scrollHeight > x.clientHeight) return x
  }
  return null
}

function zurueck(els: Iterable<HTMLElement>) {
  for (const el of els) {
    el.style.transition = 'none'
    el.style.transform = ''
    el.classList.remove('wird-gezogen', 'faellt')
  }
  for (const el of els) {
    void el.offsetHeight
    el.style.transition = ''
  }
}

// Ziehen in einer Reihe von Elementen (Karten, Kästen, Tabellenzeilen) nach Wahl „B“: das gezogene hebt sich mit
// Schatten leicht schräg ab und hängt an der Maus, die anderen gleiten zur Seite, am Rand der Mitte scrollt es.
// ende(j) kommt nach dem Loslassen mit dem neuen Platz j (j === i: unverändert); die Verschiebungen nimmt der
// Aufrufer zurück (zurueck), sobald die neue Reihenfolge da ist
export function zieheElement(y0: number, els: HTMLElement[], i: number, ende: (j: number) => void): void {
  const scroller = scrollt(els[i])
  const s0 = scroller?.scrollTop ?? 0
  // Lage im Inhalt (unabhängig vom Scrollen), gleichmäßiger Abstand wie zwischen den ersten beiden
  const lage = els.map((el) => {
    const r = el.getBoundingClientRect()
    return { top: r.top + s0, h: r.height }
  })
  const abstand = Math.max(0, lage[1].top - (lage[0].top + lage[0].h))
  const tops = (j: number) => {
    const folge = els.map((_x, m) => m).filter((m) => m !== i)
    folge.splice(j, 0, i)
    const aus = new Map<number, number>()
    let y = lage[0].top
    for (const m of folge) {
      aus.set(m, y)
      y += lage[m].h + abstand
    }
    return aus
  }
  let y = y0
  let j = i
  els[i].classList.add('wird-gezogen')
  els.forEach((el, m) => (el.style.transition = m === i ? 'box-shadow 150ms, transform 120ms' : GLEITEN))
  const auswahl = document.body.style.userSelect
  document.body.style.userSelect = 'none'
  document.body.classList.add('zieht-teil')
  const bewege = () => {
    const dy = y - y0 + ((scroller?.scrollTop ?? 0) - s0)
    els[i].style.transition = 'box-shadow 150ms'
    els[i].style.transform = `translateY(${dy}px) rotate(-0.6deg) scale(1.01)`
    // Platz tauschen, sobald die vordere Kante (nach oben die obere, nach unten die untere) die Mitte des Nachbarn
    // überquert; mit der Mitte des gezogenen Teils kam ein hoher Kasten (die Reaktion als Gruppe von Karten) kaum
    // an einem kurzen vorbei (09.11.2026)
    const oben = lage[i].top + dy
    const unten = oben + lage[i].h
    const neuJ = els.reduce((n, _x, m) => (m !== i && lage[m].top + lage[m].h / 2 < (m < i ? oben : unten) ? n + 1 : n), 0)
    if (neuJ === j) return
    j = neuJ
    const aus = tops(j)
    els.forEach((el, m) => {
      if (m !== i) el.style.transform = `translateY(${aus.get(m)! - lage[m].top}px)`
    })
  }
  // am Rand der Mitte scrollen, solange die Maus dort steht
  let rahmen = 0
  const randScroll = () => {
    if (scroller) {
      const r = scroller.getBoundingClientRect()
      const rand = 56
      const v = y < r.top + rand ? -Math.ceil((r.top + rand - y) / 4) : y > r.bottom - rand ? Math.ceil((y - (r.bottom - rand)) / 4) : 0
      if (v) {
        scroller.scrollTop += v
        bewege()
      }
    }
    rahmen = requestAnimationFrame(randScroll)
  }
  rahmen = requestAnimationFrame(randScroll)
  const zug = (ev: PointerEvent) => {
    y = ev.clientY
    bewege()
  }
  const los = () => {
    window.removeEventListener('pointermove', zug)
    window.removeEventListener('pointerup', los)
    window.removeEventListener('pointercancel', los)
    cancelAnimationFrame(rahmen)
    document.body.style.userSelect = auswahl
    document.body.classList.remove('zieht-teil')
    const aus = tops(j)
    els[i].classList.remove('wird-gezogen')
    els[i].classList.add('faellt')
    els[i].style.transition = `transform ${FALLEN}ms ease, box-shadow ${FALLEN}ms`
    els[i].style.transform = `translateY(${aus.get(i)! - lage[i].top}px)`
    setTimeout(() => ende(j), FALLEN)
  }
  window.addEventListener('pointermove', zug)
  window.addEventListener('pointerup', los)
  window.addEventListener('pointercancel', los)
}

export { zurueck as ziehenZurueck }

export function useSortieren(liste: string[], fertig: (neu: string[]) => void): (k: string) => Griff {
  const elemente = useRef(new Map<string, HTMLElement>())
  const refs = useRef(new Map<string, (el: HTMLElement | null) => void>())
  const aktuell = useRef({ liste, fertig })
  aktuell.current = { liste, fertig }
  const wartet = useRef<ReturnType<typeof setTimeout> | null>(null)
  const zieht = useRef(false)

  // neue Reihenfolge da (oder eine andere Änderung): Verschiebungen ohne Übergang weg
  const kennung = liste.join('|')
  useLayoutEffect(() => {
    if (zieht.current) return
    if (wartet.current) clearTimeout(wartet.current)
    wartet.current = null
    zurueck(elemente.current.values())
  }, [kennung])

  const start = useCallback((k: string, e: ReactPointerEvent) => {
    if (e.button !== 0 || zieht.current) return
    const reihe = aktuell.current.liste.filter((x) => elemente.current.has(x))
    const i = reihe.indexOf(k)
    if (i < 0 || reihe.length < 2) return
    e.preventDefault()
    const els = reihe.map((x) => elemente.current.get(x)!)
    zieht.current = true
    zieheElement(e.clientY, els, i, (j) => {
      zieht.current = false
      if (j === i) return zurueck(els)
      const folge = reihe.filter((x) => x !== k)
      folge.splice(j, 0, k)
      // nicht gezeigte Teile behalten ihren Platz in der Liste
      let n = 0
      aktuell.current.fertig(aktuell.current.liste.map((x) => (reihe.includes(x) ? folge[n++] : x)))
      // kommt die neue Reihenfolge nicht (z. B. nicht gespeichert), trotzdem zurück an den alten Platz
      wartet.current = setTimeout(() => zurueck(els), 2500)
    })
  }, [])

  return useCallback(
    (k: string): Griff => {
      let ref = refs.current.get(k)
      if (!ref) {
        ref = (el) => {
          if (el) elemente.current.set(k, el)
          else elemente.current.delete(k)
        }
        refs.current.set(k, ref)
      }
      return {
        ref,
        start: (e) => start(k, e),
        schritt: (richtung) => {
          const l = aktuell.current.liste
          const a = l.indexOf(k)
          const b = a + richtung
          if (a < 0 || b < 0 || b >= l.length) return
          const neu = [...l]
          ;[neu[a], neu[b]] = [neu[b], neu[a]]
          aktuell.current.fertig(neu)
        }
      }
    },
    [start]
  )
}

// der Griff selbst: drei Punkte, Ziehen mit der Maus, Pfeiltasten
export function GriffKnopf({ griff, titel, className }: { griff: Griff; titel: string; className: string }) {
  return (
    <button
      type="button"
      className={className}
      aria-label={t('{titel} verschieben', { titel })}
      title={t('{titel} verschieben: ziehen · ↑/↓', { titel })}
      onPointerDown={griff.start}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          griff.schritt(e.key === 'ArrowUp' ? -1 : 1)
        }
      }}
    >
      <GriffPunkte />
    </button>
  )
}

// Liste verschiebbarer Teile (Tabelle mit Beschreibung); ohne fertig nur zum Lesen
export function SortierListe({
  liste,
  fertig,
  titel,
  inhalt,
  className
}: {
  liste: string[]
  fertig: ((neu: string[]) => void) | null
  titel: (k: string) => string
  inhalt: (k: string) => ReactNode
  className?: string
}) {
  const griff = useSortieren(liste, (neu) => fertig?.(neu))
  return (
    <div className={'sortier-liste' + (className ? ' ' + className : '')}>
      {liste.map((k) => {
        const i = inhalt(k)
        if (i === null || i === undefined || i === false) return null
        const g = griff(k)
        return (
          <div key={k} ref={g.ref} className={'teil teil-' + k.split(':')[0] + (fertig ? ' mit-griff' : '')} data-teil={k}>
            {fertig && <GriffKnopf griff={g} titel={titel(k)} className="teil-griff" />}
            {i}
          </div>
        )
      })}
    </div>
  )
}
