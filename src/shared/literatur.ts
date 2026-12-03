// Literatur eines Eintrags (Feld literatur): Paper mit DOI, Link oder PDF in der Nextcloud. Nur Regeln, ohne Dateien,
// damit App, Claude-Werkzeug und Tests dasselbe prüfen. Erfunden wird nichts: eine DOI muss wie eine DOI aussehen,
// ein Link ist http(s), eine Datei ein PDF; ob es sie gibt, prüft der Hauptprozess.

export type LiteraturZeile = { titel?: string; doi?: string; url?: string; datei?: string; notiz?: string; verknuepft?: string; datum?: string }

// DOI ohne Vorsatz ("https://doi.org/", "doi:"), sonst null
export function normDoi(x: string): string | null {
  const t = x
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
  return /^10\.\d{4,9}\/\S+$/.test(t) ? t : null
}

export function istLink(x: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(x.trim())
}

// Eingabe "DOI oder Link" aus dem Formular
export function liesQuelle(eingabe: string): { doi: string } | { url: string } | null {
  const doi = normDoi(eingabe)
  if (doi) return { doi }
  return istLink(eingabe) ? { url: eingabe.trim() } : null
}

export function gleicheQuelle(a: LiteraturZeile, b: LiteraturZeile): boolean {
  if (a.doi && b.doi) return a.doi.toLowerCase() === b.doi.toLowerCase()
  if (a.datei && b.datei) return a.datei.replace(/\\/g, '/').toLowerCase() === b.datei.replace(/\\/g, '/').toLowerCase()
  if (a.url && b.url) return a.url === b.url
  return false
}

export function anzeigeTitel(z: LiteraturZeile): string {
  return z.titel?.trim() || (z.datei ? z.datei.split(/[\\/]/).pop()!.replace(/\.pdf$/i, '') : '') || (z.doi ? `doi:${z.doi}` : '') || z.url || 'ohne Angabe'
}

// Zeile aus Angaben bauen und prüfen (Formular und Claude-Werkzeug); datei: Pfad ab dem Nextcloud-Hauptordner mit /
export function baueLiteratur(a: { titel?: unknown; doi?: unknown; url?: unknown; datei?: unknown; notiz?: unknown }): { zeile: LiteraturZeile } | { fehler: string } {
  const t = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const zeile: LiteraturZeile = {}
  if (t(a.titel)) zeile.titel = t(a.titel).slice(0, 300)
  if (t(a.doi)) {
    const d = normDoi(t(a.doi))
    if (!d) return { fehler: `„${t(a.doi)}“ ist keine DOI (Form 10.xxxx/…).` }
    zeile.doi = d
  }
  if (t(a.url)) {
    if (!istLink(t(a.url))) return { fehler: 'Ein Link beginnt mit http:// oder https://.' }
    zeile.url = t(a.url)
  }
  if (t(a.datei)) {
    const p = t(a.datei).replace(/\\/g, '/').replace(/^\/+/, '')
    if (!/\.pdf$/i.test(p) || p.split('/').includes('..')) return { fehler: 'Als Datei geht ein PDF im Rohdaten-Ordner.' }
    zeile.datei = p
  }
  if (!zeile.doi && !zeile.url && !zeile.datei) return { fehler: 'Bitte eine DOI, einen Link oder ein PDF angeben.' }
  if (t(a.notiz)) zeile.notiz = t(a.notiz).slice(0, 500)
  return { zeile }
}
