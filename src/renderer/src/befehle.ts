// Befehle in der Suche (Strg+K), Plan P9 vom 07.11.2026 („muss man nur schauen wie praktisch das wirklich
// ist“): zum Ausprobieren eine kleine Liste. Gefunden wird über den Namen und Stichwörter, jeweils am Wortanfang.
export type BefehlId = 'neu' | 'laborbuch' | 'notizbuch' | 'uebersicht' | 'export' | 'timer' | 'einrichtung'
export const BEFEHLE: { id: BefehlId; name: string; woerter: string[] }[] = [
  { id: 'neu', name: 'Neuer Eintrag', woerter: ['neu', 'anlegen', 'eintrag', 'new', 'entry'] },
  { id: 'laborbuch', name: 'Laborbuch', woerter: ['laborbuch', 'einträge', 'liste', 'lab', 'book'] },
  { id: 'notizbuch', name: 'Notizbuch', woerter: ['notizbuch', 'notizblock', 'skizze', 'zeichnen', 'whiteboard', 'notebook', 'sketch'] },
  { id: 'uebersicht', name: 'Übersicht: Stammbaum und Gedächtnis', woerter: ['übersicht', 'stammbaum', 'gedächtnis', 'netz', 'baum', 'overview', 'tree', 'memory'] },
  { id: 'export', name: 'Export (PDF, PowerPoint)', woerter: ['export', 'pdf', 'powerpoint', 'ppt', 'drucken', 'print'] },
  { id: 'timer', name: 'Timer und Stoppuhr', woerter: ['timer', 'stoppuhr', 'wecker', 'uhr', 'stopwatch'] },
  { id: 'einrichtung', name: 'Einrichtung', woerter: ['einrichtung', 'einstellungen', 'zahnrad', 'ordner', 'settings', 'setup'] }
]

// passende Befehle: jedes Wort der Suche ist der Anfang eines Stichworts oder eines Worts im Namen (ab 2 Zeichen)
export function findeBefehle(suche: string, verfuegbar: (id: BefehlId) => boolean = () => true): typeof BEFEHLE {
  const teile = suche.toLowerCase().split(/\s+/).filter(Boolean)
  if (!teile.length || teile.join('').length < 2) return []
  return BEFEHLE.filter((b) => {
    if (!verfuegbar(b.id)) return false
    const woerter = [...b.woerter, ...b.name.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean)]
    return teile.every((t) => woerter.some((w) => w.startsWith(t)))
  }).slice(0, 4)
}
