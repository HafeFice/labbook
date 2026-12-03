// Moleküle, die schon in einer früheren ChemDraw-Zeichnung stehen (gleicher InChIKey), kommen so ausgerichtet wie dort
// (Rückmeldung vom 08.11.2026: „Erst das genau gleiche Molekül.“). Gesucht wird höchstens 25 s, der Rest der Suche läuft danach
// weiter und ist beim nächsten Mal fertig. Setzt bei jedem gefundenen Stoff vorbild und gibt Hinweise für Claude zurück.
// Aus schema_zeichnen herausgelöst, damit das Notizbuch (Werkzeug notizbuch_zeichnen, 16.11.2026) dasselbe nutzt.
import type { SchemaStoff } from './schemaZeichnen.ts'
import { inchiSchluessel, strukturIndex } from './strukturIndex.ts'

export async function vorbilderSuchen(vault: string, stoffe: SchemaStoff[]): Promise<string[]> {
  const hinweise: string[] = []
  try {
    const schluessel = await Promise.all(stoffe.map((x) => inchiSchluessel(x.smiles)))
    const index = strukturIndex(vault)
    const such = await index.suche(schluessel.filter((k): k is string => !!k), 25000)
    stoffe.forEach((x, i) => {
      const k = schluessel[i]
      const z = k ? such.treffer.get(k) : undefined
      if (k && z?.length) x.vorbild = { dateien: z.map((d) => d.datei), schluessel: k }
      const g = k && !z ? such.geruest.get(k) : undefined
      if (g) hinweise.push(`${x.smiles}: in ${g.rel} gibt es dasselbe Gerüst mit anderer Stereochemie oder Ladung; hier neu angeordnet. Stimmen die SMILES?`)
    })
    if (!such.fertig) {
      hinweise.push(`Die Suche nach früheren Zeichnungen kam nur durch ${such.gelesen} von ${such.gesamt} Dateien; sie läuft im Hintergrund weiter.`)
      void index.aufwaermen().catch(() => undefined)
    }
  } catch (err) {
    hinweise.push(`Frühere Zeichnungen nicht durchsucht: ${(err as Error).message}`)
  }
  return hinweise
}
