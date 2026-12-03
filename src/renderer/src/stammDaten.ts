// Daten für Stammbaum und Stoffdatenbank (seit 07.11.2026 gemeinsam geladen, damit beide Ansichten dieselben
// Verbindungen zeigen und nur einmal gelesen wird): Quellen aus dem Hauptprozess, Reaktionen aus den Schemata (lokal mit
// Indigo, gespeichert) und je Verbindung ein Name und die CAS aus den Tabellenzeilen mit Struktur.
import { useEffect, useState } from 'react'
import type { StammbaumQuelle } from '../../shared/typen'
import type { Reaktion } from '../../shared/stammbaum'
import { api } from './api'
import { inchiSchluessel, leseReaktionen, ohneReaktion } from './strukturen'

export type StammDaten = {
  quellen: StammbaumQuelle[] | null
  reaktionen: Reaktion[] | null
  namen: Map<string, { name: string; cas?: string }>
  stand: [number, number]
  fehler: string
  unlesbar: number
}

// Name einer Verbindung: ein Name aus einer Produkt- oder Stoffzeile mit derselben Struktur; Namen, die nur eine
// Summenformel sind (so legt die App Zeilen aus dem Schema an), zählen nur, wenn es keinen anderen gibt
const istFormel = (s: string) => /^([A-Z][a-z]?\d*)+$/.test(s.replace(/\s+/g, ''))

export function useStammDaten(laden: number): StammDaten {
  const [quellen, setQuellen] = useState<StammbaumQuelle[] | null>(null)
  const [reaktionen, setReaktionen] = useState<Reaktion[] | null>(null)
  const [namen, setNamen] = useState<Map<string, { name: string; cas?: string }>>(new Map())
  const [stand, setStand] = useState<[number, number]>([0, 0])
  const [fehler, setFehler] = useState('')
  const [unlesbar, setUnlesbar] = useState(0)
  useEffect(() => {
    let ab = false
    ;(async () => {
      try {
        const q = await api.uebersicht.stammbaum()
        if (ab) return
        setQuellen(q)
        const r = await leseReaktionen(q, (f, a) => !ab && setStand([f, a]))
        if (ab) return
        setUnlesbar(ohneReaktion)
        setReaktionen(r)
        // Namen nach der Struktur zuordnen (InChIKey-Gerüst wie die Knoten des Stammbaums)
        const zeilen = q.flatMap((x) => x.zeilen ?? [])
        const schluessel = zeilen.length ? await inchiSchluessel(zeilen.map((z) => z.smiles)).catch(() => new Map<string, string>()) : new Map<string, string>()
        const m = new Map<string, { name: string; cas?: string }>()
        for (const z of zeilen) {
          const k = schluessel.get(z.smiles)?.split('-')[0]
          if (!k) continue
          const alt = m.get(k)
          const name = z.name.trim()
          const besser = name && (!alt?.name || (istFormel(alt.name) && !istFormel(name)))
          if (!alt) m.set(k, { name, ...(z.cas ? { cas: z.cas } : {}) })
          else if (besser || (!alt.cas && z.cas)) m.set(k, { name: besser ? name : alt.name, ...(alt.cas || z.cas ? { cas: alt.cas || z.cas } : {}) })
        }
        if (!ab) setNamen(m)
      } catch (x) {
        if (!ab) setFehler(String(x))
      }
    })()
    return () => {
      ab = true
    }
  }, [laden])
  return { quellen, reaktionen, namen, stand, fehler, unlesbar }
}
