// Verwandte Reaktionen für die Seitenleiste: kurz nach dem Start, nach Änderungen an der Liste und beim Wechsel des
// Eintrags im Hintergrund aus dem Stammbaum gelesen. Seit 07.11.2026 abends keine festen Gruppen „Weg zu …“ mehr (Rückmeldung:
// „etwas umständlich/unintuitiv“), sondern per Rechtsklick „Stammbaum für … anzeigen“; dafür reichen die Beziehungen. Gelesene Schemata sind auf diesem Rechner gespeichert
// (strukturen.ts), danach geht es schnell; die Strukturbilder im Eintrag warten dabei höchstens auf eine Datei.
import { useEffect, useState } from 'react'
import { api } from './api'
import { leseReaktionen } from './strukturen'
import { baueStammbaum, type Verweis } from '../../shared/stammbaum'
import { beziehungenAus } from '../../shared/synthesewege'
import type { EintragKurz } from '../../shared/typen'

export function useBeziehungen(liste: EintragKurz[], an: boolean, ausloeser: string): [string, string][] {
  const [beziehungen, setBeziehungen] = useState<[string, string][]>([])
  const signatur = liste.map((e) => `${e.nr}:${e.projekt}:${e.datum}`).join('|')
  useEffect(() => {
    if (!an || !liste.length) return
    let ab = false
    const uhr = window.setTimeout(async () => {
      try {
        const q = await api.uebersicht.stammbaum()
        const r = await leseReaktionen(q, () => undefined)
        const verweise: Verweis[] = q.flatMap((x) => x.verweise.map((v) => ({ nr: x.nr, ziel: v.ziel, art: v.art, ...(v.ansatz ? { ansatz: v.ansatz } : {}), ...(v.mw ? { mw: v.mw } : {}) })))
        const baum = baueStammbaum(r, verweise)
        if (!ab) setBeziehungen(beziehungenAus(baum.knoten))
      } catch {
        /* ohne Gruppen weiter */
      }
    }, 2000)
    return () => {
      ab = true
      window.clearTimeout(uhr)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signatur, an, ausloeser])
  return beziehungen
}
