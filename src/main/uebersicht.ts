// Daten für die Übersicht (nur lesen): je Eintrag die Strukturdateien der Reaktionsschemata und die Verweise auf
// frühere Einträge (Feld quelle, Nummer im Stoffnamen) für den Stammbaum; dazu Claudes Notizen im Vault mit ihren
// Verweisen für das Gedächtnis-Netz.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, extname, join, relative, sep } from 'node:path'
import type { GedaechtnisNetz, StammbaumQuelle } from '../shared/typen'
import { eintragsDatei, ladeListe, sichererPfad, teileFrontmatter } from './laborbuch.ts'
import { einbuchstaben, peptid } from '../shared/peptid.ts'
import { rechneAnsatz } from '../shared/stoechiometrie.ts'

type Roh = Record<string, unknown>
const liste = (v: unknown): Roh[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Roh[]) : [])
const text = (v: unknown) => (v === undefined || v === null ? '' : String(v))

export function stammbaumQuellen(vault: string): StammbaumQuelle[] {
  const aus: StammbaumQuelle[] = []
  const frueher = new Map<string, string>() // frühere Nummer (klein) → jetzige, nach einer Umbenennung
  for (const e of ladeListe(vault)) {
    const datei = eintragsDatei(vault, e.ordner)
    if (!datei) continue
    const basis = join(vault, 'Laborbuch', e.ordner)
    const ordner = join(basis, 'Dateien')
    const schemata: StammbaumQuelle['schemata'] = []
    const verweise: StammbaumQuelle['verweise'] = []
    const peptide: NonNullable<StammbaumQuelle['peptide']> = []
    const ansaetze: string[] = []
    const nummern: Record<string, string> = {}
    const stoffe: string[] = []
    const bedingungen: string[] = []
    const ausbeuten: number[] = []
    const zeilen: NonNullable<StammbaumQuelle['zeilen']> = []
    let felder: Roh = {}
    try {
      felder = teileFrontmatter(readFileSync(datei, 'utf8')).felder
    } catch {
      /* Eintrag nicht lesbar: nur die Dateien im Ordner, ohne Verweise */
    }
    const vorhanden = (rel: string) => {
      if (!/^Dateien\/[^/\\]+$/.test(rel)) return null
      try {
        const st = statSync(join(basis, ...rel.split('/')))
        return st.isFile() ? { rel, zeit: st.mtimeMs, groesse: st.size } : null
      } catch {
        return null
      }
    }
    // je Zeichenfeld (Schema des Ansatzes, weitere unter schemata) die Zeichnung, die das Bild zeigt: die .ket zum Bild
    // (in der App gezeichnet) oder die ChemDraw-Datei, die neuere von beiden, bei gleicher Zeit die .ket. Ältere
    // Fassungen im Ordner (…_Schema.cdx neben …_Schema_2.cdx) zählen so nicht mit.
    for (const a of liste(felder.ansaetze)) {
      const id = text(a.id)
      if (id && !ansaetze.includes(id)) ansaetze.push(id)
      if (id && text(a.nummer).trim()) nummern[text(a.nummer).trim().toUpperCase()] = id
      for (const f of [a, ...liste(a.schemata)]) {
        const stamm = text(f.schema).replace(/\.[^./]+$/, '')
        const kandidaten = [stamm && `${stamm}.ket`, /\.cdx(ml)?$/i.test(text(f.chemdraw)) ? text(f.chemdraw) : '', stamm && `${stamm}.cdx`]
        let beste: ReturnType<typeof vorhanden> = null
        for (const k of kandidaten) {
          const d = k ? vorhanden(k) : null
          if (d && (!beste || d.zeit > beste.zeit)) beste = d
        }
        if (beste && !schemata.some((s) => s.pfad.endsWith(`/${beste!.rel}`)))
          schemata.push({ pfad: `Laborbuch/${e.ordner}/${beste.rel}`, zeit: beste.zeit, groesse: beste.groesse, ...(id ? { ansatz: id } : {}) })
      }
    }
    // ohne solche Felder: alle …_Schema.cdx/.ket im Ordner, bei gleichem Namen die .ket (in der App gezeichnet) vor der
    // .cdx (übertragen)
    if (!schemata.length && existsSync(ordner)) {
      for (const n of readdirSync(ordner)) {
        if (!/_Schema\.(cdx|ket)$/i.test(n)) continue
        const st = statSync(join(ordner, n))
        schemata.push({ pfad: `Laborbuch/${e.ordner}/Dateien/${n}`, zeit: st.mtimeMs, groesse: st.size })
      }
      const ket = new Set(schemata.filter((s) => s.pfad.endsWith('.ket')).map((s) => s.pfad.replace(/\.ket$/i, '')))
      for (let i = schemata.length - 1; i >= 0; i--) if (schemata[i].pfad.endsWith('.cdx') && ket.has(schemata[i].pfad.replace(/\.cdx$/i, ''))) schemata.splice(i, 1)
    }
    try {
      // Peptidsynthese: je Ansatz das Peptid im Einbuchstabencode (statt einer Struktur)
      if (felder.synthese === 'peptid') {
        for (const a of liste(felder.ansaetze)) {
          const p = a.peptid && typeof a.peptid === 'object' ? (a.peptid as Roh) : null
          const t = p ? einbuchstaben(p) : ''
          if (!t) continue
          const pe = peptid(p!)
          if (!peptide.some((x) => x.text === t)) peptide.push({ text: t, ...(pe && 'formel' in pe ? { formel: pe.formel } : {}) })
        }
      }
      if (Array.isArray(felder.nr_frueher)) for (const f of felder.nr_frueher) frueher.set(text(f).toLowerCase(), e.nr)
      if (text(felder.bedingungen)) bedingungen.push(text(felder.bedingungen))
      for (const a of liste(felder.ansaetze)) {
        const ansatz = text(a.id) ? { ansatz: text(a.id) } : {}
        // Stufe (ohne Angabe 1) und Variante einer Zeile, für den Stammbaum
        const lage = (z: Roh) => {
          const st = Number(text(z.stufe))
          return { ...(Number.isInteger(st) && st > 1 ? { stufe: st } : {}), ...(text(z.variante).trim() ? { variante: text(z.variante).trim() } : {}) }
        }
        if (text(a.titel)) bedingungen.push(text(a.titel))
        try {
          for (const p of rechneAnsatz(a).produkte) if (typeof p?.ausbeute_prozent?.zahl === 'number' && Number.isFinite(p.ausbeute_prozent.zahl)) ausbeuten.push(p.ausbeute_prozent.zahl)
        } catch {
          /* ohne Ausbeuten */
        }
        for (const p of liste(a.produkte))
          if (text(p.smiles)) zeilen.push({ smiles: text(p.smiles), name: text(p.name), art: 'produkt', ...ansatz, ...lage(p), ...(text(p.id).trim() ? { id: text(p.id).trim() } : {}) })
        for (const s of liste(a.stoffe)) {
          const name = text(s.name)
          if (text(s.smiles))
            zeilen.push({ smiles: text(s.smiles), name, ...(text(s.cas) ? { cas: text(s.cas) } : {}), art: 'stoff', ...ansatz, ...lage(s), ...(s.rolle === 'edukt' ? { edukt: true } : {}) })
          if (name && !stoffe.includes(name)) stoffe.push(name)
          const mw = Number(text(s.mw).replace(',', '.'))
          const stufe = lage(s).stufe
          if (text(s.quelle)) verweise.push({ art: 'quelle', ziel: text(s.quelle), stoff: name, ...ansatz, ...(mw > 0 ? { mw } : {}), ...(stufe ? { stufe } : {}) })
          else {
            const m = /\b((?:ST|TR)\d{3})(?:-([A-Z]\d?))?\b/.exec(name)
            if (m) verweise.push({ art: 'name', ziel: m[0], stoff: name, ...ansatz, ...(stufe ? { stufe } : {}) })
          }
        }
      }
    } catch {
      /* unerwartete Felder: nur ohne Verweise */
    }
    aus.push({
      ordner: e.ordner,
      nr: e.nr,
      titel: e.titel,
      datum: e.datum,
      projekt: e.projekt,
      schemata,
      verweise,
      ...(ansaetze.length ? { ansaetze } : {}),
      ...(Object.keys(nummern).length ? { nummern } : {}),
      ...(peptide.length ? { peptide } : {}),
      ...(stoffe.length ? { stoffe } : {}),
      ...(bedingungen.length ? { bedingungen: bedingungen.join(' · ') } : {}),
      ...(ausbeuten.length ? { ausbeuten } : {}),
      ...(zeilen.length ? { zeilen } : {})
    })
  }
  // Verweise auf eine frühere Nummer (ST240-A) zeigen auf den umbenannten Eintrag (ST205-A)
  if (frueher.size) {
    for (const q of aus) {
      for (const v of q.verweise) {
        // die längste frühere Nummer, mit der der Verweis beginnt (ST240-A, ST240_1, auch frei gewählte wie STY_001)
        const z = v.ziel.toLowerCase()
        const alt = [...frueher.keys()].filter((k) => z.startsWith(k) && (z.length === k.length || '-_.'.includes(z.charAt(k.length)))).sort((x, y) => y.length - x.length)[0]
        if (alt) v.ziel = frueher.get(alt)! + v.ziel.slice(alt.length)
      }
    }
  }
  return aus
}

/* ---------- Gedächtnis-Netz ---------- */

const AUSGELASSEN = /(^|[\\/])(\.obsidian|\.git|node_modules|_Werkzeuge|_Folien ohne Eintrag|Dateien)([\\/]|$)/

export function alleNotizen(vault: string): string[] {
  const aus: string[] = []
  const gehe = (d: string) => {
    let namen: string[] = []
    try {
      namen = readdirSync(d)
    } catch {
      return
    }
    for (const n of namen) {
      const p = join(d, n)
      const rel = relative(vault, p)
      if (AUSGELASSEN.test(rel)) continue
      let st
      try {
        st = statSync(p)
      } catch {
        continue
      }
      if (st.isDirectory()) gehe(p)
      else if (extname(n).toLowerCase() === '.md') aus.push(rel.split(sep).join('/'))
    }
  }
  gehe(vault)
  return aus
}

// Verweise in einer Notiz: [[Ziel]], [[Ziel|Anzeige]], [Text](pfad.md) und Dateinamen in `…`
export function verweiseIn(text: string): string[] {
  const z: string[] = []
  for (const m of text.matchAll(/!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) z.push(m[1].trim())
  for (const m of text.matchAll(/\]\(([^)\s]+\.md)\)/g)) z.push(decodeURIComponent(m[1]))
  for (const m of text.matchAll(/`([^`\n]*?[\w)-]\.md)`/g)) z.push(m[1].trim())
  return z
}

export function gedaechtnisNetz(vault: string): GedaechtnisNetz {
  const notizen = alleNotizen(vault)
  // Einträge des Laborbuchs bilden einen eigenen Knoten, sonst wären es über hundert gleichartige; dazu zählt jeder
  // Eintrag der Liste, auch einer ohne Nummer im üblichen Muster (z. B. ein Testeintrag, vorher allein und unverbunden)
  const ordnerDerEintraege = new Set(ladeListe(vault).map((e) => `Laborbuch/${e.ordner}/${e.ordner}.md`.toLowerCase()))
  const istEintrag = (rel: string) => /^Laborbuch\/(ST|TR|NR)\d{3}[^/]*\/[^/]+\.md$/.test(rel) || ordnerDerEintraege.has(rel.toLowerCase())
  const knoten = notizen.filter((n) => !istEintrag(n))
  const nachName = new Map<string, string>()
  const nachPfad = new Map<string, string>()
  for (const n of knoten) {
    nachPfad.set(n.toLowerCase(), n)
    nachPfad.set(n.toLowerCase().replace(/\.md$/, ''), n)
    const b = basename(n).toLowerCase()
    if (!nachName.has(b)) nachName.set(b, n)
    if (!nachName.has(b.replace(/\.md$/, ''))) nachName.set(b.replace(/\.md$/, ''), n)
  }
  const finde = (ziel: string): string | null => {
    const z = ziel.replace(/\\/g, '/').replace(/^\.?\//, '').replace(/^Nextcloud\/Claude\//i, '').replace(/^Claude\//, '').toLowerCase()
    return nachPfad.get(z) ?? nachPfad.get(z + '.md') ?? nachName.get(basename(z)) ?? nachName.get(basename(z) + '.md') ?? null
  }
  const kanten: GedaechtnisNetz['kanten'] = []
  const groesse: Record<string, number> = {}
  for (const n of knoten) {
    let t = ''
    try {
      t = readFileSync(join(vault, n), 'utf8')
    } catch {
      continue
    }
    groesse[n] = t.length
    const gesehen = new Set<string>()
    for (const v of verweiseIn(t)) {
      const ziel = /^(?:Laborbuch\/)?(ST|TR|NR)\d{3}\b/i.test(v) || ordnerDerEintraege.has(`laborbuch/${v.split('/').pop()}/${v.split('/').pop()}.md`.toLowerCase()) ? 'Laborbuch/Einträge' : finde(v)
      if (!ziel || ziel === n || gesehen.has(ziel)) continue
      gesehen.add(ziel)
      kanten.push({ von: n, nach: ziel })
    }
  }
  const eintraege = notizen.filter(istEintrag).length
  const liste_: GedaechtnisNetz['knoten'] = knoten.map((n) => ({ pfad: n, ordner: n.includes('/') ? n.split('/')[0] : '', zeichen: groesse[n] ?? 0 }))
  if (eintraege) liste_.push({ pfad: 'Laborbuch/Einträge', ordner: 'Laborbuch', zeichen: 0, anzahl: eintraege })
  return { knoten: liste_, kanten, start: knoten.includes('INDEX.md') ? 'INDEX.md' : null }
}

export function notizLesen(vault: string, rel: unknown): string | null {
  if (typeof rel !== 'string' || !rel.endsWith('.md') || AUSGELASSEN.test(rel)) return null
  const p = sichererPfad(vault, rel)
  if (!p || !existsSync(p)) return null
  try {
    return readFileSync(p, 'utf8')
  } catch {
    return null
  }
}
