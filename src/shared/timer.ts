// Zeit für den Timer (unten in der Seitenleiste, Wunsch vom 30.10.2026): Eingabe lesen und Rest anzeigen.
// Eine Zahl allein sind Minuten (10, 1,5), mit Einheit h, min, s (2 h, 90 s, 1 h 30); eine Zahl nach einer Einheit
// zählt in der nächstkleineren (2 h 30 = 2 h 30 min). 1:30 sind 1 min 30 s, 1:30:00 sind 1 h 30 min. Bis 48 h.

const EINHEIT: Record<string, number> = { h: 3600, std: 3600, stunde: 3600, stunden: 3600, m: 60, min: 60, minute: 60, minuten: 60, s: 1, sek: 1, sekunde: 1, sekunden: 1, sec: 1 }
const MAX_MS = 48 * 3600_000

// Dauer in Millisekunden oder null, wenn die Eingabe keine Dauer ist
export function leseDauer(eingabe: string): number | null {
  const s = eingabe.trim().toLowerCase().replace(/,/g, '.')
  if (!s) return null
  let sek = 0
  const uhr = /^(\d+):(\d{1,2})(?::(\d{1,2}))?$/.exec(s)
  if (uhr) {
    const [a, b, c] = [uhr[1], uhr[2], uhr[3]].map((x) => Number(x ?? 0))
    sek = uhr[3] !== undefined ? a * 3600 + b * 60 + c : a * 60 + b
  } else {
    const teile = [...s.matchAll(/(\d+(?:\.\d+)?)\s*([a-zäöü]*)/g)]
    if (!teile.length || teile.map((m) => m[0]).join('').replace(/\s/g, '') !== s.replace(/\s/g, '')) return null
    let zuletzt = 0 // Sekunden je Einheit des vorigen Teils
    for (const [, zahl, einheit] of teile) {
      const je = einheit ? EINHEIT[einheit] : zuletzt === 3600 ? 60 : zuletzt === 60 ? 1 : zuletzt ? null : 60
      if (!je) return null
      sek += Number(zahl) * je
      zuletzt = je
    }
  }
  const ms = Math.round(sek * 1000)
  return ms > 0 && ms <= MAX_MS ? ms : null
}

// Rest als m:ss bzw. h:mm:ss, auf volle Sekunden aufgerundet
export function zeigeRest(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const z = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${z(m)}:${z(s % 60)}` : `${m}:${z(s % 60)}`
}
