// Gespräche, in denen Claude gerade arbeitet (Ordner des Eintrags oder das allgemeine), für den Punkt in der Seitenleiste.
// Dazu die mit einer fertigen Antwort, die noch nicht zu sehen war (Wunsch vom 02.11.2026: der Punkt bleibt, bis
// man alles gelesen hat). Gelesen ist ein Gespräch, sobald der Chat es zeigt; gemerkt wird es auf diesem Rechner.
import { useSyncExternalStore } from 'react'
import { api } from './api'
import { basisVon } from '../../shared/chatSchluessel'

const SPEICHER = 'laborbuch.chatUngelesen'

function lade(): Set<string> {
  try {
    const x = JSON.parse(localStorage.getItem(SPEICHER) || '[]')
    return new Set(Array.isArray(x) ? x.filter((k) => typeof k === 'string') : [])
  } catch {
    return new Set()
  }
}

let laufend = new Set<string>()
let ungelesen = lade()
let gezeigt: string | null = null // Gespräch, das der Chat gerade zeigt
let gestartet = false
const hoerer = new Set<() => void>()
const abo = (f: () => void) => {
  hoerer.add(f)
  return () => void hoerer.delete(f)
}
// für die Seitenleiste zählt jedes Gespräch eines Eintrags, auch ein weiterer Reiter (ST201~2 zählt für ST201)
const mitBasis = (s: Set<string>) => new Set([...s, ...[...s].map(basisVon)])
let sicht = { laufend: mitBasis(laufend), ungelesen: mitBasis(ungelesen) }
const melde = () => {
  sicht = { laufend: mitBasis(laufend), ungelesen: mitBasis(ungelesen) }
  hoerer.forEach((h) => h())
}
function setzeUngelesen(neu: Set<string>) {
  ungelesen = neu
  try {
    localStorage.setItem(SPEICHER, JSON.stringify([...neu]))
  } catch {
    /* nur bis zum Neustart */
  }
  melde()
}

// einmal in der App den Ereignissen des Chats zuhören
function starte() {
  const chat = api.chat
  if (gestartet || !chat) return
  gestartet = true
  void chat.laufende().then((l) => {
    laufend = new Set(l)
    melde()
  })
  chat.beiEreignis((e) => {
    if (e.art !== 'zustand' || laufend.has(e.gespraech) === e.zustand.laeuft) return
    laufend = new Set(laufend)
    if (e.zustand.laeuft) laufend.add(e.gespraech)
    else {
      laufend.delete(e.gespraech)
      if (e.gespraech !== gezeigt) return setzeUngelesen(new Set(ungelesen).add(e.gespraech))
    }
    melde()
  })
}

// roh: nur die Gespräche selbst, ohne Eintrag dazu (für die Reiter im Chat)
export function useLaufendeGespraeche(): { laufend: Set<string>; ungelesen: Set<string>; laufendRoh: Set<string>; ungelesenRoh: Set<string> } {
  starte()
  return {
    laufend: useSyncExternalStore(abo, () => sicht.laufend),
    ungelesen: useSyncExternalStore(abo, () => sicht.ungelesen),
    laufendRoh: useSyncExternalStore(abo, () => laufend),
    ungelesenRoh: useSyncExternalStore(abo, () => ungelesen)
  }
}

// der Chat zeigt dieses Gespräch (null: keins, z. B. Terminal oder ein früheres Gespräch)
export function zeigeGespraech(k: string | null): void {
  gezeigt = k
  if (k && ungelesen.has(k)) {
    const neu = new Set(ungelesen)
    neu.delete(k)
    setzeUngelesen(neu)
  }
}
