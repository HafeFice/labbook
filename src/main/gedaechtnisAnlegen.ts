// Gerüst des gemeinsamen Gedächtnisses für die Einrichtung (Vorgabe vom 25.10.2026: wer die App neu einrichtet,
// bekommt das Gedächtnis gleich mit). Angelegt wird nur, was fehlt; vorhandene Dateien bleiben unberührt (Schreiben
// nur mit "wx", das schlägt fehl, wenn es die Datei schon gibt).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { anweisungenVorlage, indexVorlage, methodenVorlage, projektOrdner, projektVorlage, type GedaechtnisAntworten } from '../shared/einrichtung.ts'
import { anweisungsDatei, ANWEISUNG_NAMEN, projektSeite } from './gedaechtnis.ts'
import { ladeProjekteRoh } from './laborbuch.ts'

export type GedaechtnisStand = {
  anweisung: string | null // Datei mit den Anweisungen der Person (ANWEISUNGEN.md oder Claude_Science_Kontext.md)
  index: boolean
  gemeinsam: boolean // Gemeinsam/Methoden.md: Lehren für alle Projekte
  projekte: { name: string; seite: string | null }[] // Projekte des Laborbuchs mit ihrer Startseite im Gedächtnis
}

export function gedaechtnisStand(vault: string): GedaechtnisStand {
  return {
    anweisung: anweisungsDatei(vault),
    index: existsSync(join(vault, 'INDEX.md')),
    gemeinsam: existsSync(join(vault, 'Gemeinsam', 'Methoden.md')),
    projekte: ladeProjekteRoh(vault).map((p) => ({ name: p.name, seite: projektSeite(vault, p.name) }))
  }
}

const datumDe = (d: Date) => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`

// legt an, was fehlt, und sagt, was angelegt wurde (Pfade relativ zum Vault); neueProjekte: Projekte aus den
// Antworten, die es im Laborbuch noch nicht gibt (die trägt die Einrichtung danach in die Projektliste ein)
export function legeGedaechtnisAn(vault: string, a: GedaechtnisAntworten, kuerzel: string, jetzt = new Date()): { angelegt: string[]; neueProjekte: string[] } {
  const datum = datumDe(jetzt)
  const angelegt: string[] = []
  const neu = (rel: string, text: string) => {
    const voll = join(vault, ...rel.split('/'))
    mkdirSync(join(voll, '..'), { recursive: true })
    try {
      writeFileSync(voll, text, { encoding: 'utf8', flag: 'wx' })
      angelegt.push(rel)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
  }
  const liste = ladeProjekteRoh(vault)
  const vorhanden = liste.map((p) => p.name)
  const alle = [...vorhanden, ...a.projekte.filter((p) => !vorhanden.some((v) => v.toLowerCase() === p.toLowerCase()))]
  // Startseiten: vorhandene bleiben, für die übrigen Projekte ein eigener Ordner mit PROJECT_STATE.md (Projektübersicht;
  // Aufbau vom 28.10.2026: Claude liest erst INDEX.md, dann die Projektübersicht)
  const seiten: Record<string, string> = {}
  for (const p of alle) {
    const da = projektSeite(vault, p, liste)
    if (da) {
      seiten[p] = da
      continue
    }
    const rel = `${projektOrdner(p)}/PROJECT_STATE.md`
    neu(rel, projektVorlage(p, datum))
    seiten[p] = rel
  }
  const anweisung = anweisungsDatei(vault) ?? ANWEISUNG_NAMEN[0]
  if (!anweisungsDatei(vault)) neu(anweisung, anweisungenVorlage({ ...a, projekte: alle }, seiten))
  neu('INDEX.md', indexVorlage(datum, anweisung, alle.map((p) => ({ name: p, seite: seiten[p] }))))
  neu('Gemeinsam/Methoden.md', methodenVorlage(`${kuerzel}001`))
  return { angelegt, neueProjekte: a.projekte.filter((p) => !vorhanden.some((v) => v.toLowerCase() === p.toLowerCase())) }
}
