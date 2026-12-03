// Eine ganze Stufe eines Ansatzes entfernen (Wunsch vom 05.11.2026: ✕ in der Kopfzeile der Stufe). Weg sind
// die Stoffe und Produkte der Stufe, ihr eigener Name und ihr Text (stufentexte, seit 09.11.2026); die Stufen danach
// rücken eine Nummer vor (Stufe 3 wird Stufe 2), samt Namen und Text. Erst die übrigen Zeilen umnummerieren, dann die
// Zeilen der Stufe von hinten entfernen, damit die Positionen beim Anwenden der Reihe nach stimmen.
import type { Aenderung, Pfad } from './typen'
import { aufbauMitStufe, aufbauOhneStufe } from './aufbau.ts'

type Roh = Record<string, unknown>

const stufeVon = (z: Roh) => (typeof z.stufe === 'number' && z.stufe >= 1 ? Math.floor(z.stufe) : 1)

// Felder des Ansatzes, die je Stufe etwas speichern (Schlüssel ist die Nummer der Stufe); stufenohnetext seit 18.11.2026:
// Stufen ohne Feld für die Beschreibung („nur Tabelle“)
const JE_STUFE = ['stufennamen', 'stufentexte', 'stufenohnetext'] as const

// Schlüssel eines solchen Felds neu zählen; neu gibt die neue Nummer oder null (weg)
function zaehleNeu(ansatz: Roh, ap: Pfad, neu: (s: number) => number | null): Aenderung[] {
  const aus: Aenderung[] = []
  for (const feld of JE_STUFE) {
    const alt = ansatz[feld] && typeof ansatz[feld] === 'object' && !Array.isArray(ansatz[feld]) ? (ansatz[feld] as Roh) : null
    if (!alt) continue
    const jetzt: Roh = {}
    for (const [k, v] of Object.entries(alt)) {
      const s = Number(k)
      if (!Number.isInteger(s)) jetzt[k] = v
      else {
        const n = neu(s)
        if (n !== null) jetzt[String(n)] = v
      }
    }
    if (JSON.stringify(jetzt) === JSON.stringify(alt)) continue
    aus.push(Object.keys(jetzt).length ? { art: 'setze', pfad: [...ap, feld], wert: jetzt } : { art: 'entferne', pfad: [...ap, feld] })
  }
  return aus
}

export function stufeEntfernen(ansatz: Roh, ap: Pfad, n: number): Aenderung[] {
  const aus: Aenderung[] = []
  const weg: Aenderung[] = []
  for (const liste of ['stoffe', 'produkte'] as const) {
    const zeilen = Array.isArray(ansatz[liste]) ? (ansatz[liste] as unknown[]) : []
    zeilen.forEach((z, i) => {
      if (!z || typeof z !== 'object') return
      const s = stufeVon(z as Roh)
      if (s === n) weg.push({ art: 'entferne', pfad: [...ap, liste, i] })
      else if (s > n) aus.push(s - 1 > 1 ? { art: 'setze', pfad: [...ap, liste, i, 'stufe'], wert: s - 1 } : { art: 'entferne', pfad: [...ap, liste, i, 'stufe'] })
    })
  }
  aus.push(...zaehleNeu(ansatz, ap, (s) => (s < n ? s : s > n ? s - 1 : null)), ...aufbauOhneStufe(ansatz, ap, n))
  // von hinten: in jeder Liste die höchste Position zuerst
  return [...aus, ...weg.reverse()]
}

// Neue Stufe nach Stufe n (Rückmeldung vom 08.11.2026: Symbolleiste unter einer Stufe über den Stift im Stufenkopf): die
// Stufen danach rücken eine Nummer weiter (Stufe 3 wird Stufe 4), samt Namen und Text; die neue Stufe n + 1 beginnt
// mit einer leeren Edukt-Zeile als Bezugssubstanz, wie „+ Stufe“ unter der Tabelle.
export function stufeEinfuegen(ansatz: Roh, ap: Pfad, n: number): Aenderung[] {
  const aus: Aenderung[] = []
  for (const liste of ['stoffe', 'produkte'] as const) {
    const zeilen = Array.isArray(ansatz[liste]) ? (ansatz[liste] as unknown[]) : []
    zeilen.forEach((z, i) => {
      if (!z || typeof z !== 'object') return
      const s = stufeVon(z as Roh)
      if (s > n) aus.push({ art: 'setze', pfad: [...ap, liste, i, 'stufe'], wert: s + 1 })
    })
  }
  aus.push(...zaehleNeu(ansatz, ap, (s) => (s > n ? s + 1 : s)), ...aufbauMitStufe(ansatz, ap, n))
  aus.push({ art: 'haengeAn', pfad: [...ap, 'stoffe'], wert: { name: '', rolle: 'edukt', bezug: true, stufe: n + 1 } })
  return aus
}
