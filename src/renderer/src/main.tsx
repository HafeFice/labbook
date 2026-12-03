// Sprache zuerst (Umschalten lädt das Fenster neu)
import './spracheStart'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Willkommen } from './Willkommen'
import { Fehlergrenze } from './Fehlergrenze'
import './styles.css'
import { api } from './api'

// Fokus in einem Textfeld (Beschreibung, Chat, Eingabefelder): dem Hauptprozess sagen, damit Strg+Plus/Minus dort dem Feld
// gehören statt die ganze Oberfläche zu vergrößern (Rückmeldung vom 03.12.2026)
const istText = (el: Element | null) =>
  !!el && ((el as HTMLElement).isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|range|color|file)$/i.test((el as HTMLInputElement).type)))
let zuletztText = false
const meldeFokus = () => {
  const jetzt = istText(document.activeElement)
  if (jetzt !== zuletztText) {
    zuletztText = jetzt
    api.textfeld?.(jetzt)
  }
}
document.addEventListener('focusin', meldeFokus)
document.addEventListener('focusout', () => setTimeout(meldeFokus, 0))

// Haarlinie: genau ein Bildschirmpixel, auch bei Windows-Skalierung 125 % oder 150 % (dann ist 1 CSS-Pixel breiter)
const haarlinie = () => document.documentElement.style.setProperty('--haar', `${1 / (window.devicePixelRatio || 1)}px`)
haarlinie()
window.addEventListener('resize', haarlinie)

// das Willkommensfenster beim ersten Start lädt dieselbe Seite mit ?ansicht=willkommen
const willkommen = new URLSearchParams(location.search).get('ansicht') === 'willkommen'
createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <Fehlergrenze>{willkommen ? <Willkommen /> : <App />}</Fehlergrenze>
  </StrictMode>
)
