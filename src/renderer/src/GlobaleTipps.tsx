// Einheitliche Tooltips für alles mit title (Rückmeldung 08.11.2026: Tooltips kurz, das Tastenkürzel grau und rechtsbündig,
// z. B. „Fett · Strg+B“). Statt des Fensters von Windows ein eigener Tooltip im Aussehen der übrigen Hinweise (.tipp-text).
// Während die Maus auf dem Element steht, liegt der Text in data-lb-titel (sonst zeigte Windows ihn zusätzlich), danach
// kommt title wieder zurück; aria-label und Bedienung bleiben unberührt.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { teileKuerzel } from '../../shared/tippText'

type Stand = { text: string; kuerzel: string; x: number; y: number; oben: boolean }

// kopfFett: bei mehrzeiligen Hinweisen steht die erste Zeile fett (Laborbuch NMR: Name des Knopfs, darunter was er tut)
export function GlobaleTipps({ kopfFett }: { kopfFett?: boolean } = {}) {
  const [tipp, setTipp] = useState<Stand | null>(null)
  useEffect(() => {
    let ziel: HTMLElement | null = null
    // auch die title der umgebenden Elemente ruhen, sonst zeigt Windows deren Text zusätzlich (Bild vom
    // 09.11.2026: „Zeichenfeld kopieren“ und darunter „In ChemDraw bearbeiten“ vom Zeichenfeld)
    let ruhend: HTMLElement[] = []
    let uhr: ReturnType<typeof setTimeout> | undefined
    const verlassen = () => {
      clearTimeout(uhr)
      for (const el of ruhend) {
        const t = el.dataset.lbTitel
        // hat React title inzwischen neu gesetzt, gilt das
        if (t !== undefined && !el.hasAttribute('title')) el.setAttribute('title', t)
        delete el.dataset.lbTitel
      }
      ruhend = []
      ziel = null
      setTipp(null)
    }
    const ueber = (e: MouseEvent) => {
      const el = (e.target instanceof Element ? e.target.closest('[title], [data-lb-titel]') : null) as HTMLElement | null
      if (el === ziel) return
      verlassen()
      // nicht in Texteditoren: ProseMirror liest title von Links aus dem Dokument, ein entferntes title würde den Text
      // ändern (gefunden beim Prüfen am 09.11.2026); dort bleibt der Tooltip von Windows
      if (!el || el.closest('.tipp-text, .ProseMirror, .cm-editor, [contenteditable="true"]')) return
      const titel = el.getAttribute('title')
      if (titel === null || !titel.trim()) return
      for (let x: HTMLElement | null = el; x; x = x.parentElement) {
        const tx = x.getAttribute('title')
        if (tx === null) continue
        x.dataset.lbTitel = tx
        x.removeAttribute('title')
        ruhend.push(x)
      }
      ziel = el
      uhr = setTimeout(() => {
        // keine Hinweise über einer offenen Vorschlagsliste (Durchsicht vom 17.11.2026)
        if (!ziel || !ziel.isConnected || document.querySelector('.vorschlaege')) return
        const r = ziel.getBoundingClientRect()
        const oben = r.bottom + 60 > window.innerHeight
        setTipp({ ...teileKuerzel(titel), x: r.left + r.width / 2, y: oben ? r.top - 6 : r.bottom + 6, oben })
      }, 450)
    }
    const raus = (e: MouseEvent) => {
      if (!e.relatedTarget) verlassen()
    }
    document.addEventListener('mouseover', ueber)
    document.addEventListener('mouseout', raus)
    document.addEventListener('mousedown', verlassen, true)
    document.addEventListener('keydown', verlassen, true)
    document.addEventListener('scroll', verlassen, true)
    window.addEventListener('blur', verlassen)
    return () => {
      verlassen()
      document.removeEventListener('mouseover', ueber)
      document.removeEventListener('mouseout', raus)
      document.removeEventListener('mousedown', verlassen, true)
      document.removeEventListener('keydown', verlassen, true)
      document.removeEventListener('scroll', verlassen, true)
      window.removeEventListener('blur', verlassen)
    }
  }, [])
  return tipp ? <TippFenster tipp={tipp} kopfFett={kopfFett} /> : null
}

// mittig unter (oder über) dem Element, in den Bildschirm geschoben; die Breite steht erst nach dem Zeichnen fest
function TippFenster({ tipp, kopfFett }: { tipp: Stand; kopfFett?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [links, setLinks] = useState<number | null>(null)
  useLayoutEffect(() => {
    const w = ref.current?.offsetWidth ?? 0
    setLinks(Math.max(8, Math.min(window.innerWidth - w - 8, tipp.x - w / 2)))
  }, [tipp])
  return (
    <div
      ref={ref}
      className={'tipp-text lb-tipp' + (tipp.oben ? ' oben' : '')}
      role="tooltip"
      style={{ left: links ?? -9999, top: tipp.y, visibility: links === null ? 'hidden' : 'visible' }}
    >
      {kopfFett && tipp.text.includes('\n') ? (
        <span className="lb-tipp-text">
          <b>{tipp.text.slice(0, tipp.text.indexOf('\n'))}</b>
          {tipp.text.slice(tipp.text.indexOf('\n'))}
        </span>
      ) : (
        <span className="lb-tipp-text">{tipp.text}</span>
      )}
      {tipp.kuerzel && <span className="lb-tipp-kuerzel">{tipp.kuerzel}</span>}
    </div>
  )
}
