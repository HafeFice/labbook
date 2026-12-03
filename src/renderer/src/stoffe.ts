// Stoff-Vorschläge für die Tabelle: eingebaute Stoffliste plus Chemikalienkataster (einmal geladen, dann gemerkt)
import { useEffect, useState } from 'react'
import { STOFFLISTE } from '../../shared/stoffliste'
import { mitEintraegen, vereine, type StoffVorschlag } from '../../shared/stoffsuche'
import { api } from './api'

let laden: Promise<StoffVorschlag[]> | null = null
// Bestandslisten, die sich beim Laden nicht lesen ließen (dann sagt der Hinweis nicht „Nicht im Chemikalienkataster“)
let fehlend: string[] = []
export const nichtGeleseneListen = () => fehlend
// stellt Claude in der Einrichtung eine Bestandsliste ein (P11), gilt sie beim nächsten Öffnen einer Tabelle, ohne Neustart
api.einrichtung.beiAenderung(() => {
  laden = null
})
// ein gespeicherter Eintrag kann neue Stoffe bringen: beim nächsten Öffnen einer Tabelle neu laden
api.beiAenderung?.(() => {
  laden = null
})

function stoffVorschlaege(): Promise<StoffVorschlag[]> {
  laden ??= Promise.all([api.kataster(), api.stoffeAusEintraegen().catch(() => [])])
    .then(([k, eigene]) => {
      fehlend = k?.fehler ?? []
      // beim nächsten Öffnen neu versuchen, wenn etwas fehlte
      if (fehlend.length) laden = null
      return mitEintraegen(vereine(STOFFLISTE, k?.stoffe ?? []), eigene)
    })
    .catch(() => vereine(STOFFLISTE, []))
  return laden
}

export function useStoffe(): StoffVorschlag[] {
  const [stoffe, setStoffe] = useState<StoffVorschlag[]>(() => vereine(STOFFLISTE, []))
  useEffect(() => {
    let ab = false
    stoffVorschlaege().then((s) => !ab && setStoffe(s))
    return () => {
      ab = true
    }
  }, [])
  return stoffe
}
