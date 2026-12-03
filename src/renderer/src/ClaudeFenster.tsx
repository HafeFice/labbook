import { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import type { Eintrag, TerminalInfo } from '../../shared/typen'
import { api } from './api'
import { ClaudeChat } from './ClaudeChat'
import { EINRICHTUNG_CHAT } from './einrichtungChat'
import { NB_FRAGE } from './nbFrage'
import { t } from '../../shared/sprache'

type Props = { eintrag: Eintrag | null; notizbuch?: { name: string; projekt?: string } | null; breite: number }
type Ansicht = 'chat' | 'terminal'

function gemerkteAnsicht(): Ansicht {
  try {
    return localStorage.getItem('claude-ansicht') === 'terminal' ? 'terminal' : 'chat'
  } catch {
    return 'chat'
  }
}

// Claude Code im Terminal, falls man es so lieber hat oder der Chat etwas nicht kann. Startet erst, wenn man das
// Terminal zum ersten Mal öffnet, und läuft dann im Hintergrund weiter.
function TerminalAnsicht({ eintrag, sichtbar, melde }: { eintrag: Eintrag | null; sichtbar: boolean; melde: (s: string) => void }) {
  const behaelter = useRef<HTMLDivElement>(null)
  const term = useRef<Terminal | null>(null)
  const [info, setInfo] = useState<TerminalInfo | null>(null)
  const [beendet, setBeendet] = useState<number | null>(null)
  const terminal = api.terminal

  useEffect(() => {
    if (!terminal || !behaelter.current) return
    const xterm = new Terminal({
      fontFamily: "'Cascadia Mono', Consolas, monospace",
      fontSize: 13,
      lineHeight: 1.15,
      cursorBlink: true,
      scrollback: 5000,
      theme: { background: '#121821', foreground: '#e3e8ef', cursor: '#f4a06b', selectionBackground: '#3a4a63' }
    })
    const anpassen = new FitAddon()
    xterm.loadAddon(anpassen)
    xterm.open(behaelter.current)
    anpassen.fit()
    term.current = xterm

    const abAusgabe = terminal.beiAusgabe((d) => xterm.write(d))
    const abEnde = terminal.beiEnde((code) => setBeendet(code))
    const abEingabe = xterm.onData((d) => terminal.eingabe(d))
    terminal.start(xterm.cols, xterm.rows).then((i) => {
      setInfo(i)
      setBeendet(null)
    })

    const beobachter = new ResizeObserver(() => {
      try {
        anpassen.fit()
        terminal.groesse(xterm.cols, xterm.rows)
      } catch {
        /* Fenster gerade unsichtbar */
      }
    })
    beobachter.observe(behaelter.current)

    return () => {
      beobachter.disconnect()
      abAusgabe()
      abEnde()
      abEingabe.dispose()
      xterm.dispose()
      term.current = null
    }
  }, [terminal])

  useEffect(() => {
    if (sichtbar) melde((info ? (info.programm === 'claude' ? 'Claude Code' : 'PowerShell') : terminal ? t('startet …') : '') + (beendet !== null ? ' · ' + t('beendet') : ''))
  }, [sichtbar, info, beendet, terminal, melde])

  useEffect(() => {
    if (sichtbar) term.current?.focus()
  }, [sichtbar])

  // Den geöffneten Eintrag als @-Verweis in die Eingabe von Claude Code schreiben (ohne Enter)
  const eintragErwaehnen = () => {
    if (!terminal || !eintrag) return
    terminal.eingabe(`@Laborbuch/${eintrag.ordner}/${eintrag.ordner}.md `)
    term.current?.focus()
  }

  const neustarten = () => {
    if (!terminal || !term.current) return
    term.current.reset()
    terminal.neustart(term.current.cols, term.current.rows).then((i) => {
      setInfo(i)
      setBeendet(null)
    })
  }

  if (!terminal) {
    return (
      <div className="rechts-inhalt" hidden={!sichtbar}>
        <p>{t('Das Terminal mit Claude Code gibt es nur in der App, nicht in der Browser-Vorschau.')}</p>
      </div>
    )
  }
  return (
    <div className="terminal-ansicht" hidden={!sichtbar}>
      <div className="rechts-leiste">
        <button type="button" onClick={eintragErwaehnen} disabled={!eintrag} title={t('Eintrag als @-Verweis einfügen')}>
          {eintrag ? t('{nr} erwähnen', { nr: eintrag.nr }) : t('Eintrag erwähnen')}
        </button>
        <button type="button" onClick={neustarten}>
          {t('Neu starten')}
        </button>
      </div>
      {info?.programm === 'powershell' && <p className="rechts-hinweis">{t('Claude Code ist noch nicht installiert. Danach hier auf „Neu starten“.')}</p>}
      <div className="terminal-behaelter" ref={behaelter} />
    </div>
  )
}

export function ClaudeFenster({ eintrag, notizbuch, breite }: Props) {
  const [ansicht, setAnsicht] = useState<Ansicht>(gemerkteAnsicht)
  const [terminalOffen, setTerminalOffen] = useState(ansicht === 'terminal')
  const [status, setStatus] = useState('')

  // Einrichtung mit Claude (P11): das Gespräch läuft im Chat, nicht im Terminal
  useEffect(() => {
    const an = (e: Event) => (e as CustomEvent<{ an: boolean }>).detail?.an && setAnsicht('chat')
    window.addEventListener(EINRICHTUNG_CHAT, an)
    return () => window.removeEventListener(EINRICHTUNG_CHAT, an)
  }, [])
  // „Claude fragen …“ im Notizbuch: die Antwort kommt im Chat
  useEffect(() => {
    const zumChat = () => setAnsicht('chat')
    window.addEventListener(NB_FRAGE, zumChat)
    return () => window.removeEventListener(NB_FRAGE, zumChat)
  }, [])

  const wechsle = (a: Ansicht) => {
    setAnsicht(a)
    if (a === 'terminal') setTerminalOffen(true)
    else setStatus('')
    try {
      localStorage.setItem('claude-ansicht', a)
    } catch {
      /* egal */
    }
  }

  return (
    <aside className="rechts" style={{ flexBasis: breite, width: breite }} aria-label="Claude">
      <div className="rechts-kopf">
        {/* ohne Überschrift „Claude“ (Rückmeldung vom 08.11.2026: „die Schrift „Claude“ da oben brauchen wir nicht“); Symbole
            wie in der Claude-App: Sprechblase für den Chat, </> für Claude Code im Terminal */}
        <div className="ansicht-wahl" role="tablist" aria-label={t('Ansicht')}>
          <button type="button" role="tab" aria-selected={ansicht === 'chat'} aria-label="Chat" title="Chat" onClick={() => wechsle('chat')}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 12.5a7.5 7.5 0 0 1-11.2 6.5L4 20l1.1-4.3A7.5 7.5 0 1 1 20 12.5Z" />
            </svg>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={ansicht === 'terminal'}
            aria-label="Terminal"
            title={t('Terminal mit Claude Code')}
            onClick={() => wechsle('terminal')}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 4l-3 16" />
            </svg>
          </button>
        </div>
        <span className="rechts-status">{ansicht === 'terminal' ? status : ''}</span>
      </div>
      <ClaudeChat eintrag={eintrag} notizbuch={notizbuch} sichtbar={ansicht === 'chat'} />
      {terminalOffen && <TerminalAnsicht eintrag={eintrag} sichtbar={ansicht === 'terminal'} melde={setStatus} />}
    </aside>
  )
}
