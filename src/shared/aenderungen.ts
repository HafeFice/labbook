// Änderungen an den Feldern eines Eintrags auf einfache Werte anwenden und Konflikte finden. Die Oberfläche zeigt
// damit den bearbeiteten Stand an, der Hauptprozess prüft damit, ob die Änderung im Text das Erwartete ergab.
import type { Aenderung, Konflikt, Pfad } from './typen'

// Vergleich für Werte aus YAML (Text, Zahl, Wahrheitswert, null, Listen, Felder)
export function gleich(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const x = a as Record<string, unknown>
  const y = b as Record<string, unknown>
  const schluessel = Object.keys(x)
  return schluessel.length === Object.keys(y).length && schluessel.every((k) => Object.prototype.hasOwnProperty.call(y, k) && gleich(x[k], y[k]))
}

export function holeWert(wurzel: unknown, pfad: Pfad): unknown {
  let k = wurzel
  for (const teil of pfad) {
    if (k === null || typeof k !== 'object') return undefined
    k = (k as Record<string | number, unknown>)[teil]
  }
  return k
}

function setzeWert(w: Record<string, unknown>, pfad: Pfad, wert: unknown): void {
  let k: Record<string | number, unknown> = w
  for (const teil of pfad.slice(0, -1)) {
    const n = k[teil]
    if (n === null || typeof n !== 'object') k[teil] = {}
    k = k[teil] as Record<string | number, unknown>
  }
  k[pfad[pfad.length - 1]] = wert
}

export function wendeAufWerteAn(werte: Record<string, unknown>, aenderungen: Aenderung[]): Record<string, unknown> {
  const w = structuredClone(werte)
  for (const a of aenderungen) {
    const letzt = a.pfad[a.pfad.length - 1]
    if (a.art === 'entferne' || (a.art === 'setze' && a.wert === undefined)) {
      const e = holeWert(w, a.pfad.slice(0, -1))
      if (Array.isArray(e) && typeof letzt === 'number') e.splice(letzt, 1)
      else if (e && typeof e === 'object') delete (e as Record<string, unknown>)[String(letzt)]
    } else if (a.art === 'haengeAn') {
      const l = holeWert(w, a.pfad)
      if (Array.isArray(l)) l.push(structuredClone(a.wert))
      else setzeWert(w, a.pfad, [structuredClone(a.wert)])
    } else {
      setzeWert(w, a.pfad, structuredClone(a.wert))
    }
  }
  return w
}

function zeilenKennung(x: unknown): string | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null
  const o = x as Record<string, unknown>
  if (o.id !== undefined) return `id:${String(o.id)}`
  if (o.name !== undefined) return `name:${String(o.name)}`
  return null
}

function kennungMitName(x: unknown): string | null {
  const k = zeilenKennung(x)
  return k === null ? null : `${k}|${String((x as Record<string, unknown>).name ?? '')}`
}
function mehrfach(liste: unknown, k: string | null, kennung: (x: unknown) => string | null = zeilenKennung): boolean {
  return Array.isArray(liste) && liste.filter((x) => kennung(x) === k).length > 1
}

// Zeigt jede Listenposition im Pfad auf beiden Seiten noch auf dieselbe Zeile (gleiche id oder name)?
function gleicheZeilen(vorher: unknown, jetzt: unknown, pfad: Pfad): boolean {
  for (let i = 0; i < pfad.length; i++) {
    if (typeof pfad[i] !== 'number') continue
    const a = holeWert(vorher, pfad.slice(0, i + 1))
    const b = holeWert(jetzt, pfad.slice(0, i + 1))
    if (a === undefined || b === undefined) {
      if (a !== b) return false
      continue
    }
    const ka = zeilenKennung(a)
    if (ka !== zeilenKennung(b)) return false
    const la = holeWert(vorher, pfad.slice(0, i))
    const lb = holeWert(jetzt, pfad.slice(0, i))
    const gleichLang = Array.isArray(la) && Array.isArray(lb) && la.length === lb.length
    if (ka === null) {
      // Zeile ohne id und name: nur sicher, wenn die Liste gleich lang geblieben ist
      if (!gleichLang) return false
    } else if (mehrfach(la, ka) || mehrfach(lb, ka)) {
      // dieselbe id in mehreren Zeilen (z. B. weitere Produkte mit der Nummer des Eintrags): dann zählt id und Name;
      // ist auch das nicht eindeutig, nur sicher bei gleich langer Liste
      const na = kennungMitName(a)
      if (na !== kennungMitName(b)) return false
      if ((mehrfach(la, na, kennungMitName) || mehrfach(lb, na, kennungMitName)) && !gleichLang) return false
    }
  }
  return true
}

// Welche Änderungen treffen Felder, die seit dem Laden (vorher) auch anderswo geändert wurden (jetzt)?
export function findeKonflikte(vorher: Record<string, unknown>, jetzt: Record<string, unknown>, aenderungen: Aenderung[]): Konflikt[] {
  const konflikte: Konflikt[] = []
  let v = vorher
  let j = jetzt
  for (const a of aenderungen) {
    const vNach = wendeAufWerteAn(v, [a])
    const meins = holeWert(vNach, a.pfad)
    let art: Konflikt['art'] | null = gleicheZeilen(v, j, a.pfad) ? null : 'zeile'
    if (!art && a.art === 'haengeAn') {
      // Anhängen verträgt sich mit Änderungen in anderen Zeilen; die Liste muss nur noch da sein
      if (holeWert(v, a.pfad) !== undefined && !Array.isArray(holeWert(j, a.pfad))) art = 'zeile'
    } else if (!art) {
      const alt = holeWert(v, a.pfad)
      const neu = holeWert(j, a.pfad)
      // dort auch geändert, und nicht zufällig auf denselben Wert
      if (!gleich(alt, neu) && !gleich(neu, meins)) art = 'wert'
    }
    if (art) konflikte.push({ pfad: a.pfad, art, vorher: holeWert(v, a.pfad), jetzt: holeWert(j, a.pfad), meins })
    v = vNach
    if (!art) j = wendeAufWerteAn(j, [a])
  }
  return konflikte
}
