// Ist Claude Code angemeldet? Für Einrichtung und Willkommen (zweite Nutzerin, 03.11.2026: ohne Anmeldung antwortet der Chat
// nicht, und die Einrichtung zeigte das nicht). Prüft neu, wenn man ins Fenster zurückkommt, also nach der Anmeldung
// im Browser von selbst.
import { useEffect, useState } from 'react'
import { api } from './api'

export function useClaudeAngemeldet(pfad: string | null | undefined): boolean | null {
  const [an, setAn] = useState<boolean | null>(null)
  useEffect(() => {
    if (!pfad) {
      setAn(null)
      return
    }
    let aus = false
    const pruefe = () =>
      void api.einrichtung
        .claudeAngemeldet?.()
        .then((x) => !aus && setAn(x))
        .catch(() => undefined)
    pruefe()
    window.addEventListener('focus', pruefe)
    return () => {
      aus = true
      window.removeEventListener('focus', pruefe)
    }
  }, [pfad])
  return an
}
