// Vorgaben für Ketcher, bevor es geladen wird (deshalb eigenes Modul, im Zeichner als erstes eingebunden): Ketcher
// liest seine Einstellungen beim Laden aus dem Speicher 'ketcher-opts' und schreibt dort von selbst alle Werte hinein,
// auch die eigenen Standards. Der Nutzer fand die Standardschrift zu klein (13 px für Atome und freien Text bei 40 px
// Bindung); deshalb einmalig 18 px, Indizes 14 px, wenn dort noch Ketchers 13 px stehen. Danach bleibt, was er in
// Ketchers Einstellungen wählt (Merker unten).
const SCHLUESSEL = 'ketcher-opts'
const MERKER = 'laborbuch.ketcherSchrift.v1'
try {
  if (localStorage.getItem(MERKER) !== '1') {
    const alt = (JSON.parse(localStorage.getItem(SCHLUESSEL) ?? '{}') ?? {}) as Record<string, unknown>
    if (alt.fontsz === undefined || alt.fontsz === 13) {
      localStorage.setItem(SCHLUESSEL, JSON.stringify({ ...alt, fontsz: 18, fontszUnit: 'px', fontszsub: 14, fontszsubUnit: 'px' }))
    }
    localStorage.setItem(MERKER, '1')
  }
} catch {
  /* ohne Speicher eben Ketchers eigene Größe */
}

export {}
