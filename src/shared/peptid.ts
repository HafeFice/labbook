// Peptidsynthese (Fmoc-SPPS): Bausteine, Einwaage je Kupplung und Eigenschaften des fertigen Peptids.
// Bausteintabellen, Standardbedingungen und Rechenweg der Einwaage stammen aus dem SPPS Planner einer zweiten Nutzerin
// (spps_planner.py); die Molmassen der Bausteine und Reagenzien sind dort tabellierte Werte (vor wichtigen Ansätzen
// mit dem Analysenzertifikat des Herstellers vergleichen). Die Summenformeln der Reste nach der Abspaltung sind aus
// den Strukturen mit Indigo berechnet (Aminosäure minus H2O). Skalen der Eigenschaften mit Quelle weiter unten.
import { elemente, molmasse } from './summenformel.ts'
import { t } from './sprache.ts'

export type Baustein = { name: string; mw: number }

// Standard-Fmoc-Bausteine je Einbuchstabencode (Seitenketten mit den üblichen säurelabilen Schutzgruppen)
export const STANDARD: Record<string, Baustein & { drei: string }> = {
  A: { name: 'Fmoc-Ala-OH', mw: 311.3, drei: 'Ala' },
  R: { name: 'Fmoc-Arg(Pbf)-OH', mw: 648.8, drei: 'Arg' },
  N: { name: 'Fmoc-Asn(Trt)-OH', mw: 596.7, drei: 'Asn' },
  D: { name: 'Fmoc-Asp(OtBu)-OH', mw: 411.5, drei: 'Asp' },
  C: { name: 'Fmoc-Cys(Trt)-OH', mw: 585.7, drei: 'Cys' },
  E: { name: 'Fmoc-Glu(tBu)-OH', mw: 425.5, drei: 'Glu' },
  Q: { name: 'Fmoc-Gln(Trt)-OH', mw: 610.7, drei: 'Gln' },
  G: { name: 'Fmoc-Gly-OH', mw: 297.3, drei: 'Gly' },
  H: { name: 'Fmoc-His(Trt)-OH', mw: 619.7, drei: 'His' },
  I: { name: 'Fmoc-Ile-OH', mw: 353.4, drei: 'Ile' },
  L: { name: 'Fmoc-Leu-OH', mw: 353.4, drei: 'Leu' },
  K: { name: 'Fmoc-Lys(Boc)-OH', mw: 468.5, drei: 'Lys' },
  M: { name: 'Fmoc-Met-OH', mw: 371.5, drei: 'Met' },
  F: { name: 'Fmoc-Phe-OH', mw: 387.4, drei: 'Phe' },
  P: { name: 'Fmoc-Pro-OH', mw: 337.4, drei: 'Pro' },
  S: { name: 'Fmoc-Ser(tBu)-OH', mw: 383.4, drei: 'Ser' },
  T: { name: 'Fmoc-Thr(tBu)-OH', mw: 397.5, drei: 'Thr' },
  W: { name: 'Fmoc-Trp(Boc)-OH', mw: 526.6, drei: 'Trp' },
  Y: { name: 'Fmoc-Tyr(tBu)-OH', mw: 459.6, drei: 'Tyr' },
  V: { name: 'Fmoc-Val-OH', mw: 339.4, drei: 'Val' }
}

// andere Schutzgruppen je Aminosäure. Ergänzt am 26.10.2026 nach einer Chemikalienliste aus der Arbeitsgruppe (Wunsch:
// die dort vorrätigen Bausteine) und Fmoc-(Dmb)Gly-OH; die Molmassen dieser Ergänzungen sind aus den Strukturen
// berechnet (RDKit, mittlere Atommassen), nicht aus einem Katalog: Dmb-Gly, Hmb-Ala, Ser, Thr ohne Schutzgruppe,
// Cys(Dpm), Glu(O-2-PhiPr), Lys(N3), Tyr(PO3H2), Tyr(PO(OBzl)OH).
// Weiter ergänzt am 27.10.2026 nach Veröffentlichungen einer Arbeitsgruppe (Auftrag; nur Bausteine, die im frei
// lesbaren Text einer Arbeit ausdrücklich genannt sind, die meisten Listen stehen im Supporting Information und blieben
// unlesbar): Lys(Dns) (Sci. Rep. 2023, DOI 10.1038/s41598-023-39841-9, selbst hergestellt), Tyr(Propargyl) und
// Lys(Biotin) (Chembiochem 2022, DOI 10.1002/cbic.202200345, gekauft bei Iris Biotech), Trp(4-OMe) (Chem. Sci. 2026,
// DOI 10.1039/d6sc02205g, nicht käuflich, selbst hergestellt). D oder L stand im Volltext nicht lesbar; hier wie bei
// den anderen die L-Form (D-Form mit dem Haken in der Auswahl). Molmassen berechnet (RDKit)
export const ALTERNATIVEN: Record<string, Baustein[]> = {
  R: [{ name: 'Fmoc-Arg(Pbf)-OH', mw: 648.8 }, { name: 'Fmoc-Arg(Pmc)-OH', mw: 662.8 }, { name: 'Fmoc-Arg(Mtr)-OH', mw: 610.7 }],
  K: [
    { name: 'Fmoc-Lys(Boc)-OH', mw: 468.5 },
    { name: 'Fmoc-Lys(Mmt)-OH', mw: 640.8 },
    { name: 'Fmoc-Lys(Mtt)-OH', mw: 654.8 },
    { name: 'Fmoc-Lys(ivDde)-OH', mw: 626.8 },
    { name: 'Fmoc-Lys(Dde)-OH', mw: 598.7 },
    { name: 'Fmoc-Lys(Alloc)-OH', mw: 452.5 },
    { name: 'Fmoc-Lys(Ac)-OH', mw: 410.5 },
    { name: 'Fmoc-Lys(N3)-OH', mw: 394.4 },
    { name: 'Fmoc-Lys(Biotin)-OH', mw: 594.7 },
    { name: 'Fmoc-Lys(Dns)-OH', mw: 601.7 }
  ],
  C: [
    { name: 'Fmoc-Cys(Trt)-OH', mw: 585.7 },
    { name: 'Fmoc-Cys(Acm)-OH', mw: 414.5 },
    { name: 'Fmoc-Cys(StBu)-OH', mw: 431.6 },
    { name: 'Fmoc-Cys(Mmt)-OH', mw: 616.8 },
    { name: 'Fmoc-Cys(tBu)-OH', mw: 399.5 },
    { name: 'Fmoc-Cys(Dpm)-OH', mw: 509.6 }
  ],
  D: [{ name: 'Fmoc-Asp(OtBu)-OH', mw: 411.5 }, { name: 'Fmoc-Asp(OAll)-OH', mw: 395.4 }, { name: 'Fmoc-Asp(OMpe)-OH', mw: 439.5 }],
  E: [{ name: 'Fmoc-Glu(tBu)-OH', mw: 425.5 }, { name: 'Fmoc-Glu(OAll)-OH', mw: 409.4 }, { name: 'Fmoc-Glu(O-2-PhiPr)-OH', mw: 487.6 }],
  H: [{ name: 'Fmoc-His(Trt)-OH', mw: 619.7 }, { name: 'Fmoc-His(Boc)-OH', mw: 473.5 }, { name: 'Fmoc-His(Mtt)-OH', mw: 627.7 }],
  N: [{ name: 'Fmoc-Asn(Trt)-OH', mw: 596.7 }, { name: 'Fmoc-Asn-OH', mw: 354.4 }],
  Q: [{ name: 'Fmoc-Gln(Trt)-OH', mw: 610.7 }, { name: 'Fmoc-Gln-OH', mw: 368.4 }],
  S: [{ name: 'Fmoc-Ser(tBu)-OH', mw: 383.4 }, { name: 'Fmoc-Ser(Trt)-OH', mw: 569.7 }, { name: 'Fmoc-Ser-OH', mw: 327.3 }],
  T: [{ name: 'Fmoc-Thr(tBu)-OH', mw: 397.5 }, { name: 'Fmoc-Thr(Trt)-OH', mw: 583.7 }, { name: 'Fmoc-Thr-OH', mw: 341.4 }],
  Y: [{ name: 'Fmoc-Tyr(tBu)-OH', mw: 459.6 }, { name: 'Fmoc-Tyr(Boc)-OH', mw: 447.5 }, { name: 'Fmoc-Tyr(PO3H2)-OH', mw: 483.4 }, { name: 'Fmoc-Tyr(PO(OBzl)OH)-OH', mw: 573.5 }, { name: 'Fmoc-Tyr(Propargyl)-OH', mw: 441.5 }],
  W: [{ name: 'Fmoc-Trp(Boc)-OH', mw: 526.6 }, { name: 'Fmoc-Trp-OH', mw: 426.5 }, { name: 'Fmoc-Trp(4-OMe)-OH', mw: 456.5 }],
  M: [{ name: 'Fmoc-Met-OH', mw: 371.5 }, { name: 'Fmoc-Met(O)-OH', mw: 387.5 }],
  // Rückgratschutz gegen Aggregation (Dmb, Hmb), fällt bei der Abspaltung weg
  G: [{ name: 'Fmoc-Gly-OH', mw: 297.3 }, { name: 'Fmoc-(Dmb)Gly-OH', mw: 447.5 }],
  A: [{ name: 'Fmoc-Ala-OH', mw: 311.3 }, { name: 'Fmoc-(FmocHmb)Ala-OH', mw: 669.7 }]
}

// D-Form eines Bausteins: Fmoc-D-…; gleiche Molmasse, im Einbuchstabencode klein geschrieben
export const istD = (name: string) => /^Fmoc-D-/.test(name)
export const alsD = (name: string, d: boolean) => (d ? (istD(name) ? name : name.replace(/^Fmoc-/, 'Fmoc-D-')) : name.replace(/^Fmoc-D-/, 'Fmoc-'))

// nicht-proteinogene Bausteine; kurz: so steht der Rest im Einbuchstabencode in eckigen Klammern, z. B. [Aib]
export const SONDER: (Baustein & { kurz: string; beschreibung: string })[] = [
  { name: 'Fmoc-β-Ala-OH', mw: 311.3, kurz: 'βAla', beschreibung: 'β-Ala' },
  { name: 'Fmoc-Gaba-OH', mw: 325.4, kurz: 'Gaba', beschreibung: 'γ-Aminobuttersäure' },
  { name: 'Fmoc-Ahx-OH', mw: 353.4, kurz: 'Ahx', beschreibung: '6-Aminohexansäure' },
  { name: 'Fmoc-Aib-OH', mw: 325.4, kurz: 'Aib', beschreibung: 'α-Aminoisobuttersäure' },
  { name: 'Fmoc-Sar-OH', mw: 311.3, kurz: 'Sar', beschreibung: 'N-Methylglycin' },
  { name: 'Fmoc-Abu-OH', mw: 325.4, kurz: 'Abu', beschreibung: '2-Aminobuttersäure' },
  { name: 'Fmoc-Dab(Boc)-OH', mw: 440.5, kurz: 'Dab', beschreibung: '2,4-Diaminobuttersäure' },
  { name: 'Fmoc-Dap(Boc)-OH', mw: 426.5, kurz: 'Dap', beschreibung: '2,3-Diaminopropionsäure' },
  { name: 'Fmoc-Orn(Boc)-OH', mw: 454.5, kurz: 'Orn', beschreibung: 'Ornithin' },
  { name: 'Fmoc-Cit-OH', mw: 397.4, kurz: 'Cit', beschreibung: 'Citrullin' },
  { name: 'Fmoc-Nle-OH', mw: 353.4, kurz: 'Nle', beschreibung: 'Norleucin' },
  { name: 'Fmoc-Nva-OH', mw: 339.4, kurz: 'Nva', beschreibung: 'Norvalin' },
  { name: 'Fmoc-Hyp(tBu)-OH', mw: 423.5, kurz: 'Hyp', beschreibung: '4-Hydroxyprolin' },
  { name: 'Fmoc-1Nal-OH', mw: 437.5, kurz: '1Nal', beschreibung: '1-Naphthylalanin' },
  { name: 'Fmoc-2Nal-OH', mw: 437.5, kurz: '2Nal', beschreibung: '2-Naphthylalanin' },
  { name: 'Fmoc-Phg-OH', mw: 373.4, kurz: 'Phg', beschreibung: 'Phenylglycin' },
  { name: 'Fmoc-hPhe-OH', mw: 401.5, kurz: 'hPhe', beschreibung: 'Homophenylalanin' },
  { name: 'Fmoc-Cha-OH', mw: 393.5, kurz: 'Cha', beschreibung: 'Cyclohexylalanin' },
  { name: 'Fmoc-Pen(Trt)-OH', mw: 613.8, kurz: 'Pen', beschreibung: 'Penicillamin' },
  { name: 'Fmoc-AEEA-OH', mw: 385.4, kurz: 'AEEA', beschreibung: 'PEG-Abstandshalter' },
  { name: 'Fmoc-N-Me-Ala-OH', mw: 325.4, kurz: 'MeAla', beschreibung: 'N-Methyl-Ala' },
  { name: 'Fmoc-N-Me-Phe-OH', mw: 401.5, kurz: 'MePhe', beschreibung: 'N-Methyl-Phe' },
  // N-methylierte Aminosäuren aus der eigenen Syntheseplanung (Hinweis vom 27.10.2026; Val und Ile sind in
  // Laborbuch-Einträgen als Boc-Bausteine belegt, Leu ist der dritte Baustein dieser Stoffklasse und nicht belegt);
  // Molmassen berechnet (RDKit, Kontrolle: N-Me-Ala 325,4)
  { name: 'Fmoc-N-Me-Val-OH', mw: 353.4, kurz: 'MeVal', beschreibung: 'N-Methyl-Val' },
  { name: 'Fmoc-N-Me-Ile-OH', mw: 367.4, kurz: 'MeIle', beschreibung: 'N-Methyl-Ile' },
  { name: 'Fmoc-N-Me-Leu-OH', mw: 367.4, kurz: 'MeLeu', beschreibung: 'N-Methyl-Leu' },
  // in veröffentlichten Arbeiten als Reste genannt (Homocystein, Homoarginin, Norarginin), die Schutzgruppen stehen dort
  // nicht im frei lesbaren Text: die üblichen gewählt (Trt, Pbf), Entscheidung vom 27.10.2026; Molmassen berechnet
  // (RDKit, Kontrolle: Cys(Trt) 585,7 und Arg(Pbf) 648,8). D-Cys: Haken D-Form bei Cys(Trt).
  { name: 'Fmoc-hCys(Trt)-OH', mw: 599.7, kurz: 'hCys', beschreibung: 'Homocystein' },
  { name: 'Fmoc-hArg(Pbf)-OH', mw: 662.8, kurz: 'hArg', beschreibung: 'Homoarginin' },
  { name: 'Fmoc-norArg(Pbf)-OH', mw: 634.8, kurz: 'norArg', beschreibung: 'Norarginin (2-Amino-4-guanidinobuttersäure)' },
  { name: 'Fmoc-D-Ala-OH', mw: 311.3, kurz: 'D-Ala', beschreibung: 'D-Alanin' },
  // ergänzt am 26.10.2026 aus einer Chemikalienliste der Arbeitsgruppe; Molmassen aus den Strukturen berechnet (RDKit)
  { name: 'Fmoc-Orn(Alloc)-OH', mw: 438.5, kurz: 'Orn(Alloc)', beschreibung: 'Ornithin, Alloc bleibt' },
  { name: 'Fmoc-Orn(N3)-OH', mw: 380.4, kurz: 'Orn(N3)', beschreibung: 'Azidonorvalin' },
  { name: 'Fmoc-Ser(Prg)-OH', mw: 365.4, kurz: 'Ser(Prg)', beschreibung: 'O-Propargylserin' },
  { name: 'Fmoc-Phe(4-NO2)-OH', mw: 432.4, kurz: 'Phe(NO2)', beschreibung: '4-Nitrophenylalanin' },
  { name: 'Fmoc-Dip-OH', mw: 463.5, kurz: 'Dip', beschreibung: '3,3-Diphenylalanin' },
  { name: 'Fmoc-Chg-OH', mw: 379.5, kurz: 'Chg', beschreibung: 'Cyclohexylglycin' },
  { name: 'Fmoc-Tic-OH', mw: 399.4, kurz: 'Tic', beschreibung: 'Tetrahydroisochinolin-3-carbonsäure' },
  { name: 'Fmoc-Thz-OH', mw: 355.4, kurz: 'Thz', beschreibung: 'Thiazolidin-4-carbonsäure' },
  { name: 'Fmoc-4-Abz-OH', mw: 359.4, kurz: 'Abz', beschreibung: '4-Aminobenzoesäure' }
]

// Reagenzien: Molmasse, Dichte (null: fest); "keine" hat Molmasse 0
export const BASEN = [
  { name: 'DIPEA (DIEA)', mw: 129.24, dichte: 0.742 },
  { name: 'NMM', mw: 101.15, dichte: 0.92 },
  { name: '2,4,6-Collidin (TMP)', mw: 121.18, dichte: 0.917 },
  { name: '2,6-Lutidin', mw: 107.15, dichte: 0.92 },
  { name: 'TEA', mw: 101.19, dichte: 0.726 },
  { name: 'DBU', mw: 152.24, dichte: 1.018 },
  { name: 'keine', mw: 0, dichte: 0 }
]
export const AKTIVATOREN: { name: string; mw: number; dichte: number | null }[] = [
  { name: 'HATU', mw: 380.23, dichte: null },
  { name: 'HBTU', mw: 379.24, dichte: null },
  { name: 'TBTU', mw: 321.08, dichte: null },
  { name: 'HCTU', mw: 413.69, dichte: null },
  { name: 'COMU', mw: 428.29, dichte: null },
  { name: 'PyBOP', mw: 520.38, dichte: null },
  { name: 'PyAOP', mw: 521.37, dichte: null },
  { name: 'DIC', mw: 126.2, dichte: 0.806 },
  { name: 'DCC', mw: 206.33, dichte: null },
  { name: 'EDC·HCl', mw: 191.7, dichte: null }
]
export const ADDITIVE = [
  { name: 'Oxyma Pure', mw: 142.11 },
  { name: 'HOBt (wasserfrei)', mw: 135.12 },
  { name: 'HOBt·H₂O', mw: 153.14 },
  { name: 'HOAt', mw: 136.11 },
  { name: '6-Cl-HOBt', mw: 169.57 },
  { name: 'keines', mw: 0 }
]
// Harz und das C-terminale Ende, das es nach der Abspaltung ergibt (null: unbestimmt, von Hand wählen)
export const HARZE: { name: string; ende: Ende | null }[] = [
  { name: 'Rink Amide MBHA', ende: 'amid' },
  { name: 'Rink Amide AM', ende: 'amid' },
  { name: 'Sieber Amide', ende: 'amid' },
  { name: 'Wang', ende: 'saeure' },
  { name: '2-Chlortrityl (CTC)', ende: 'saeure' },
  { name: 'Fmoc-Hydrazino-TentaGel TRT', ende: 'hydrazid' },
  { name: 'Wang, vorbeladen', ende: 'saeure' },
  { name: 'TentaGel', ende: null },
  { name: 'anderes', ende: null }
]
export const LOESUNGSMITTEL = ['DMF', 'NMP', '2-Me-THF', '1,3-Dioxolan (DOL)']

// Pseudoprolin: Masse aus dem Baustein links, dem Rest von Ser bzw. Thr und dem Acetonid (wie im SPPS Planner)
const ACETONID = 40.05
const RESTMASSE: Record<string, number> = { S: 87.08, T: 101.1 }

export type Ende = 'amid' | 'saeure' | 'hydrazid'
export type NEnde = 'frei' | 'Ac'

// Kupplungsbedingungen (global oder je Position)
export type Bedingungen = {
  aequiv_as: number
  aktivator: string
  aequiv_aktivator: number
  additiv: string
  aequiv_additiv: number
  base: string
  aequiv_base: number
  konz_M: number
  loesungsmittel: string
}

// so steht ein Peptid-Ansatz im Eintrag (Feld peptid eines Ansatzes); Zahlen wie überall als Text
export type PeptidRoh = Record<string, unknown>

export const VORGABEN = {
  massstab_umol: '100',
  harz: 'Rink Amide MBHA',
  beladung_mmol_g: '0.4',
  loesungsmittel: 'DMF',
  aequiv_as: '4',
  aktivator: 'HATU',
  aequiv_aktivator: '4',
  additiv: 'Oxyma Pure',
  aequiv_additiv: '4',
  base: 'DIPEA (DIEA)',
  aequiv_base: '8',
  konz_M: '0.2',
  feststoffvolumen: true,
  feststoff_dichte: '1.2',
  n_terminus: 'frei'
}

export function zahl(v: unknown, sonst = 0): number {
  const n = Number(String(v ?? '').replace(',', '.'))
  return v === undefined || v === null || v === '' || !Number.isFinite(n) ? sonst : n
}
const text = (v: unknown) => (v === undefined || v === null ? '' : String(v))
const liste = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [])

// Sequenz aus der Eingabe: nur Einbuchstabencodes der 20 proteinogenen Aminosäuren, groß
export function leseSequenz(eingabe: string): { sequenz: string; unbekannt: string[] } {
  const roh = [...eingabe.toUpperCase()].filter((c) => /[A-Z]/.test(c))
  return { sequenz: roh.filter((c) => c in STANDARD).join(''), unbekannt: [...new Set(roh.filter((c) => !(c in STANDARD)))] }
}

export type Art = 'std' | 'alt' | 'sonder' | 'psi' | 'eigen'
export type Einheit = { pos: number; codes: string[]; name: string; mw: number; art: Art; doppelt: boolean; bedingungen: Partial<Bedingungen> | null }

// Bausteine in Schreibrichtung (N → C): Standard je Buchstabe, darüber die vermerkten Abweichungen; ein Pseudoprolin
// umfasst zwei Positionen (pos und bis)
export function einheiten(p: PeptidRoh): Einheit[] {
  const seq = leseSequenz(text(p.sequenz)).sequenz
  const abweichung = new Map(liste(p.bausteine).map((b) => [zahl(b.pos), b]))
  const doppelt = new Set((Array.isArray(p.doppelt) ? p.doppelt : []).map((x) => zahl(x)))
  const eigene = new Map(liste(p.bedingungen).map((b) => [zahl(b.pos), b]))
  const aus: Einheit[] = []
  for (let i = 0; i < seq.length; i++) {
    const pos = i + 1
    const a = abweichung.get(pos)
    const std = STANDARD[seq[i]]
    const art = (['alt', 'sonder', 'psi', 'eigen'].includes(text(a?.art)) ? text(a?.art) : 'std') as Art
    const bis = art === 'psi' ? Math.min(seq.length, Math.max(pos, zahl(a?.bis, pos + 1))) : pos
    const b = eigene.get(pos)
    aus.push({
      pos,
      codes: [...seq.slice(i, bis)],
      name: a ? text(a.name) || std.name : std.name,
      mw: a ? zahl(a.mw, std.mw) : std.mw,
      art,
      doppelt: doppelt.has(pos),
      bedingungen: b ? bedingungenAus(b) : null
    })
    i = bis - 1
  }
  return aus
}

function bedingungenAus(b: Record<string, unknown>): Partial<Bedingungen> {
  const aus: Partial<Bedingungen> = {}
  for (const k of ['aequiv_as', 'aequiv_aktivator', 'aequiv_additiv', 'aequiv_base', 'konz_M'] as const) if (b[k] !== undefined && b[k] !== '') aus[k] = zahl(b[k])
  for (const k of ['aktivator', 'additiv', 'base', 'loesungsmittel'] as const) if (b[k]) aus[k] = text(b[k])
  return aus
}

export function globaleBedingungen(p: PeptidRoh): Bedingungen {
  const v = (k: keyof typeof VORGABEN) => (p[k] !== undefined && p[k] !== '' ? p[k] : VORGABEN[k])
  return {
    aequiv_as: zahl(v('aequiv_as')),
    aktivator: text(v('aktivator')),
    aequiv_aktivator: zahl(v('aequiv_aktivator')),
    additiv: text(v('additiv')),
    aequiv_additiv: zahl(v('aequiv_additiv')),
    base: text(v('base')),
    aequiv_base: zahl(v('aequiv_base')),
    konz_M: zahl(v('konz_M')),
    loesungsmittel: text(v('loesungsmittel'))
  }
}

export const massstab_mmol = (p: PeptidRoh) => zahl(p.massstab_umol ?? VORGABEN.massstab_umol) / 1000

// Harzmenge in mg für den Maßstab bei der angegebenen Beladung
export function harz_mg(p: PeptidRoh): number | null {
  const l = zahl(p.beladung_mmol_g ?? VORGABEN.beladung_mmol_g)
  return l > 0 ? (massstab_mmol(p) / l) * 1000 : null
}

export type Kupplung = {
  einheit: Einheit
  bed: Bedingungen
  as_mg: number
  aktivator: { name: string; mg: number; uL: number | null }
  additiv: { name: string; mg: number } | null
  base: { name: string; uL: number } | null
  gesamt_mL: number | null
  loesungsmittel_mL: number | null
}

// Einwaage einer Kupplung (Rechenweg wie compute_row im SPPS Planner): Mengen aus Maßstab und Äquivalenten, das
// Gesamtvolumen aus der Endkonzentration der Aminosäure; davon gehen die flüssigen Reagenzien und auf Wunsch das
// Volumen der Feststoffe (Dichte, Vorgabe 1,2 g/mL) ab, der Rest ist Lösungsmittel
export function kupplung(p: PeptidRoh, e: Einheit): Kupplung {
  const bed = { ...globaleBedingungen(p), ...(e.bedingungen ?? {}) }
  const sc = massstab_mmol(p)
  const nAS = sc * bed.aequiv_as
  const as_mg = nAS * e.mw
  const akt = AKTIVATOREN.find((a) => a.name === bed.aktivator) ?? AKTIVATOREN[0]
  const akt_mg = sc * bed.aequiv_aktivator * akt.mw
  const akt_uL = akt.dichte ? akt_mg / akt.dichte : null
  const add = ADDITIVE.find((a) => a.name === bed.additiv) ?? ADDITIVE[0]
  const add_mg = add.mw > 0 ? sc * bed.aequiv_additiv * add.mw : 0
  const base = BASEN.find((b) => b.name === bed.base) ?? BASEN[0]
  const base_uL = base.mw > 0 && base.dichte > 0 ? (sc * bed.aequiv_base * base.mw) / base.dichte : 0
  const gesamt = bed.konz_M > 0 ? nAS / bed.konz_M : null
  let fest = 0
  if (p.feststoffvolumen ?? VORGABEN.feststoffvolumen) {
    const dichte = zahl(p.feststoff_dichte, 1.2) || 1.2
    fest = (as_mg + (akt_uL === null ? akt_mg : 0) + add_mg) / (dichte * 1000)
  }
  return {
    einheit: e,
    bed,
    as_mg,
    aktivator: { name: akt.name, mg: akt_mg, uL: akt_uL },
    additiv: add.mw > 0 ? { name: add.name, mg: add_mg } : null,
    base: base.mw > 0 ? { name: base.name, uL: base_uL } : null,
    gesamt_mL: gesamt,
    loesungsmittel_mL: gesamt === null ? null : gesamt - (base_uL + (akt_uL ?? 0)) / 1000 - fest
  }
}

// alle Kupplungen in Syntheserichtung (C → N)
export const kupplungen = (p: PeptidRoh): Kupplung[] => einheiten(p).reverse().map((e) => kupplung(p, e))

/* ---------- Einwaage als Stammlösungen, Rundung, Checkliste (Wünsche vom 26.10.2026) ---------- */

// Nachkommastellen der Einwaagen in mg und µL (Feld stellen: 0, 1 oder 2; Vorgabe ganze mg)
export function stellen(p: PeptidRoh): 0 | 1 | 2 {
  const n = zahl(p.stellen, 0)
  return n >= 2 ? 2 : n >= 1 ? 1 : 0
}
// Einwaage je Kupplung (einzeln) oder aus Stammlösungen (stamm)
export const vorlage = (p: PeptidRoh): 'einzeln' | 'stamm' => (text(p.vorlage) === 'stamm' ? 'stamm' : 'einzeln')

// Stammlösungen: Konzentration in mol/L je Art; "pur" nur bei Flüssigkeiten (DIPEA, DIC …): unverdünnt pipettieren.
// Überschuss in % für Verluste beim Pipettieren.
export const STAMM_VORGABEN = { stamm_as_M: '0.5', stamm_aktivator_M: '0.5', stamm_additiv_M: '0.5', stamm_base_M: 'pur', stamm_ueberschuss: '10' }
export type StammArt = 'as' | 'aktivator' | 'additiv' | 'base'
const STAMM_FELD: Record<StammArt, keyof typeof STAMM_VORGABEN> = { as: 'stamm_as_M', aktivator: 'stamm_aktivator_M', additiv: 'stamm_additiv_M', base: 'stamm_base_M' }
// Konzentration der Stammlösung; null: pur (nur bei einer Flüssigkeit, sonst die Vorgabe)
export function stammKonz(p: PeptidRoh, art: StammArt, fluessig: boolean): number | null {
  const roh = text(p[STAMM_FELD[art]] ?? STAMM_VORGABEN[STAMM_FELD[art]]).trim()
  if (/^pur$/i.test(roh)) return fluessig ? null : zahl(STAMM_VORGABEN[STAMM_FELD[art]], 0.5) || 0.5
  const c = zahl(roh, 0)
  return c > 0 ? c : fluessig ? null : 0.5
}

// eine Stammlösung zum Ansetzen: Stoffmenge für alle Kupplungen samt Überschuss, Einwaage und Volumen
export type Stamm = { art: StammArt; name: string; mw: number; konz: number | null; dichte: number | null; kupplungen: number; mmol: number; mg: number; uL_pur: number | null; mL: number | null }
// eine Kupplung aus Stammlösungen: Volumina in µL, Auffüllen bis zur Endkonzentration (wenn sie erreichbar ist)
export type StammKupplung = { k: Kupplung; as_uL: number; aktivator_uL: number; additiv_uL: number | null; base_uL: number | null; lm_uL: number; gesamt_uL: number; konz_M: number }

export function stammloesungen(p: PeptidRoh): { stamm: Stamm[]; je: StammKupplung[] } {
  const sc = massstab_mmol(p)
  const plus = 1 + Math.max(0, zahl(p.stamm_ueberschuss ?? STAMM_VORGABEN.stamm_ueberschuss, 10)) / 100
  const stamm = new Map<string, Stamm>()
  // Volumen (mL) einer Menge aus der Stammlösung; pur: aus Masse und Dichte
  const volumen = (mmol: number, mw: number, konz: number | null, dichte: number | null) => (konz ? mmol / konz : dichte ? (mmol * mw) / dichte / 1000 : 0)
  const merke = (art: StammArt, name: string, mw: number, dichte: number | null, mmol: number, mal: number) => {
    const konz = stammKonz(p, art, dichte !== null)
    const schluessel = `${art}|${name}|${konz}`
    const s = stamm.get(schluessel) ?? { art, name, mw, konz, dichte, kupplungen: 0, mmol: 0, mg: 0, uL_pur: null, mL: null }
    s.kupplungen += mal
    s.mmol += mmol * mal * plus
    s.mg = s.mmol * mw
    s.uL_pur = dichte ? s.mg / dichte : null
    s.mL = konz ? s.mmol / konz : null
    stamm.set(schluessel, s)
    return konz
  }
  const je = kupplungen(p).map((k) => {
    const mal = k.einheit.doppelt ? 2 : 1
    const nAs = sc * k.bed.aequiv_as
    const cAs = merke('as', k.einheit.name, k.einheit.mw, null, nAs, mal)
    const as_uL = volumen(nAs, k.einheit.mw, cAs, null) * 1000
    const akt = AKTIVATOREN.find((a) => a.name === k.aktivator.name) ?? AKTIVATOREN[0]
    const nAkt = sc * k.bed.aequiv_aktivator
    const cAkt = merke('aktivator', akt.name, akt.mw, akt.dichte, nAkt, mal)
    const aktivator_uL = volumen(nAkt, akt.mw, cAkt, akt.dichte) * 1000
    let additiv_uL: number | null = null
    if (k.additiv) {
      const add = ADDITIVE.find((a) => a.name === k.additiv!.name)!
      const nAdd = sc * k.bed.aequiv_additiv
      additiv_uL = volumen(nAdd, add.mw, merke('additiv', add.name, add.mw, null, nAdd, mal), null) * 1000
    }
    let base_uL: number | null = null
    if (k.base) {
      const b = BASEN.find((x) => x.name === k.base!.name)!
      const nBase = sc * k.bed.aequiv_base
      base_uL = volumen(nBase, b.mw, merke('base', b.name, b.mw, b.dichte, nBase, mal), b.dichte) * 1000
    }
    const summe = as_uL + aktivator_uL + (additiv_uL ?? 0) + (base_uL ?? 0)
    const ziel = k.bed.konz_M > 0 ? (nAs / k.bed.konz_M) * 1000 : summe
    const lm_uL = Math.max(0, ziel - summe)
    const gesamt_uL = summe + lm_uL
    return { k, as_uL, aktivator_uL, additiv_uL, base_uL, lm_uL, gesamt_uL, konz_M: gesamt_uL > 0 ? (nAs / gesamt_uL) * 1000 : 0 }
  })
  const reihe: StammArt[] = ['as', 'aktivator', 'additiv', 'base']
  return { stamm: [...stamm.values()].sort((a, b) => reihe.indexOf(a.art) - reihe.indexOf(b.art)), je }
}

// SPPS-Checkliste: je Zyklus (in Syntheserichtung) Entschützung zweimal, Kupplung (bei Doppelkupplung zweimal) und
// Capping; zum Schluss die letzte Entschützung, bei Ac-N-Terminus die Acetylierung und die Abspaltung. Abgehakt wird
// im Eintrag (Feld checkliste: Schlüssel "Position:Schritt", Wert Datum und Uhrzeit)
export type Schritt = { key: string; text: string; kurz: string } // kurz: Beschriftung neben dem Kästchen (meist keine, Wunsch)
export type Zyklus = { nr: number; einheit: Einheit | null; schritte: Schritt[] }
export function checkliste(p: PeptidRoh): Zyklus[] {
  const kk = einheiten(p).reverse()
  const zyklen: Zyklus[] = kk.map((e, i) => ({
    nr: i + 1,
    einheit: e,
    schritte: [
      { key: `${e.pos}:e1`, text: t('Entschützung 1'), kurz: '' },
      { key: `${e.pos}:e2`, text: t('Entschützung 2'), kurz: '' },
      { key: `${e.pos}:k1`, text: t('Kupplung'), kurz: '' },
      ...(e.doppelt ? [{ key: `${e.pos}:k2`, text: t('2. Kupplung'), kurz: '' }] : []),
      { key: `${e.pos}:c`, text: t('Capping'), kurz: '' }
    ]
  }))
  if (kk.length)
    zyklen.push({
      nr: kk.length + 1,
      einheit: null,
      schritte: [
        { key: 'n:e1', text: t('Entschützung 1'), kurz: '' },
        { key: 'n:e2', text: t('Entschützung 2'), kurz: '' },
        ...(nEnde(p) === 'Ac' ? [{ key: 'n:ac', text: t('Acetylierung'), kurz: t('Acetylierung') }] : []),
        { key: 'n:ab', text: t('Abspaltung'), kurz: t('Abspaltung') }
      ]
    })
  return zyklen
}
export const abgehakt = (p: PeptidRoh): Record<string, string> =>
  p.checkliste && typeof p.checkliste === 'object' && !Array.isArray(p.checkliste) ? Object.fromEntries(Object.entries(p.checkliste as Record<string, unknown>).map(([k, v]) => [k, text(v)])) : {}

// Neue Sequenz: Abweichungen (Bausteine, Doppelkupplung, eigene Bedingungen, Haken der Checkliste) bleiben, wo dieselben
// Buchstaben an derselben Stelle stehen, sonst fallen sie weg. Gibt die neuen Werte der Felder zurück (undefined: weg).
export function mitNeuerSequenz(p: PeptidRoh, eingabe: string): Record<string, unknown> | null {
  const alt = leseSequenz(text(p.sequenz)).sequenz
  const neu = leseSequenz(eingabe).sequenz
  if (neu === alt) return null
  const gleich = (von: number, bis: number) => bis <= neu.length && neu.slice(von - 1, bis) === alt.slice(von - 1, bis)
  const bb = liste(p.bausteine).filter((b) => gleich(zahl(b.pos), zahl(b.bis, zahl(b.pos))))
  const dd = (Array.isArray(p.doppelt) ? p.doppelt : []).map((x) => zahl(x)).filter((x) => gleich(x, x))
  const ee = liste(p.bedingungen).filter((b) => gleich(zahl(b.pos), zahl(b.pos)))
  const cc = Object.entries(abgehakt(p)).filter(([k]) => k.startsWith('n:') || gleich(zahl(k.split(':')[0]), zahl(k.split(':')[0])))
  return {
    sequenz: neu,
    bausteine: bb.length ? bb : undefined,
    doppelt: dd.length ? dd : undefined,
    bedingungen: ee.length ? ee : undefined,
    checkliste: cc.length ? Object.fromEntries(cc) : undefined
  }
}

// Eine Position (Baustein, bei Pseudoprolinen zwei Buchstaben) entfernen; dahinter rückt alles auf
export function ohnePosition(p: PeptidRoh, pos: number): Record<string, unknown> {
  const seq = leseSequenz(text(p.sequenz)).sequenz
  const e = einheiten(p).find((x) => x.pos === pos)
  const n = e ? e.codes.length : 1
  const verschiebe = (x: number) => (x > pos ? x - n : x)
  const bb = liste(p.bausteine).filter((b) => zahl(b.pos) !== pos).map((b) => ({ ...b, pos: verschiebe(zahl(b.pos)), ...(b.bis !== undefined ? { bis: verschiebe(zahl(b.bis)) } : {}) }))
  const dd = (Array.isArray(p.doppelt) ? p.doppelt : []).map((x) => zahl(x)).filter((x) => x !== pos).map(verschiebe)
  const ee = liste(p.bedingungen).filter((b) => zahl(b.pos) !== pos).map((b) => ({ ...b, pos: verschiebe(zahl(b.pos)) }))
  const cc = Object.entries(abgehakt(p))
    .filter(([k]) => k.startsWith('n:') || zahl(k.split(':')[0]) !== pos)
    .map(([k, v]) => (k.startsWith('n:') ? [k, v] : [`${verschiebe(zahl(k.split(':')[0]))}:${k.split(':')[1]}`, v]))
  return {
    sequenz: seq.slice(0, pos - 1) + seq.slice(pos - 1 + n),
    bausteine: bb.length ? bb : undefined,
    doppelt: dd.length ? dd : undefined,
    bedingungen: ee.length ? ee : undefined,
    checkliste: cc.length ? Object.fromEntries(cc) : undefined
  }
}

// alle Bausteine, die die App kennt (Standard, andere Schutzgruppen, Sonderbausteine), mit ihrer Art für bausteine
export function bekannterBaustein(name: string, code: string): { name: string; mw: number; art: 'std' | 'alt' | 'sonder' } | null {
  const d = istD(name)
  const basis = alsD(name, false)
  if (STANDARD[code]?.name === basis) return { name, mw: STANDARD[code].mw, art: d ? 'alt' : 'std' }
  const alt = (ALTERNATIVEN[code] ?? []).find((b) => b.name === basis)
  if (alt) return { name, mw: alt.mw, art: 'alt' }
  const s = SONDER.find((b) => b.name === name)
  return s ? { name: s.name, mw: s.mw, art: 'sonder' } : null
}

// Name und Masse eines Pseudoprolins aus dem Baustein links und Ser bzw. Thr
export function pseudoprolin(links: Einheit, code: 'S' | 'T'): Baustein {
  const drei = (c: string) => STANDARD[c]?.drei ?? c
  return { name: `Fmoc-${drei(links.codes[0])}-${drei(code)}(ψMe,Mepro)-OH`, mw: Math.round((links.mw + RESTMASSE[code] + ACETONID) * 10) / 10 }
}

/* ---------- das fertige Peptid ---------- */

// Rest nach der Abspaltung mit TFA (Summenformel; aus der Struktur mit Indigo berechnet). Säurelabile Schutzgruppen
// (Boc, tBu, Trt, Pbf, Pmc, Mtr, Mmt, Mtt, OMpe) fallen weg; Ac, Acm, StBu, Cys(tBu), Dde, ivDde, Alloc, OAll und
// Met(O) bleiben. Pseudoproline öffnen sich zu Ser bzw. Thr.
const REST_STANDARD: Record<string, string> = {
  A: 'C3H5NO', R: 'C6H12N4O', N: 'C4H6N2O2', D: 'C4H5NO3', C: 'C3H5NOS', E: 'C5H7NO3', Q: 'C5H8N2O2', G: 'C2H3NO',
  H: 'C6H7N3O', I: 'C6H11NO', L: 'C6H11NO', K: 'C6H12N2O', M: 'C5H9NOS', F: 'C9H9NO', P: 'C5H7NO', S: 'C3H5NO2',
  T: 'C4H7NO2', W: 'C11H10N2O', Y: 'C9H9NO2', V: 'C5H9NO'
}
const REST_BAUSTEIN: Record<string, { formel: string; kurz?: string }> = {
  'Fmoc-Lys(Ac)-OH': { formel: 'C8H14N2O2', kurz: 'K(Ac)' },
  'Fmoc-Lys(Dde)-OH': { formel: 'C16H24N2O3', kurz: 'K(Dde)' },
  'Fmoc-Lys(ivDde)-OH': { formel: 'C19H30N2O3', kurz: 'K(ivDde)' },
  'Fmoc-Lys(Alloc)-OH': { formel: 'C10H16N2O3', kurz: 'K(Alloc)' },
  'Fmoc-Cys(Acm)-OH': { formel: 'C6H10N2O2S', kurz: 'C(Acm)' },
  'Fmoc-Cys(StBu)-OH': { formel: 'C7H13NOS2', kurz: 'C(StBu)' },
  'Fmoc-Cys(tBu)-OH': { formel: 'C7H13NOS', kurz: 'C(tBu)' },
  'Fmoc-Asp(OAll)-OH': { formel: 'C7H9NO3', kurz: 'D(OAll)' },
  'Fmoc-Glu(OAll)-OH': { formel: 'C8H11NO3', kurz: 'E(OAll)' },
  'Fmoc-Met(O)-OH': { formel: 'C5H9NO2S', kurz: 'M(O)' },
  'Fmoc-β-Ala-OH': { formel: 'C3H5NO' },
  'Fmoc-Gaba-OH': { formel: 'C4H7NO' },
  'Fmoc-Ahx-OH': { formel: 'C6H11NO' },
  'Fmoc-Aib-OH': { formel: 'C4H7NO' },
  'Fmoc-Sar-OH': { formel: 'C3H5NO' },
  'Fmoc-Abu-OH': { formel: 'C4H7NO' },
  'Fmoc-Dab(Boc)-OH': { formel: 'C4H8N2O' },
  'Fmoc-Dap(Boc)-OH': { formel: 'C3H6N2O' },
  'Fmoc-Orn(Boc)-OH': { formel: 'C5H10N2O' },
  'Fmoc-Cit-OH': { formel: 'C6H11N3O2' },
  'Fmoc-Nle-OH': { formel: 'C6H11NO' },
  'Fmoc-Nva-OH': { formel: 'C5H9NO' },
  'Fmoc-Hyp(tBu)-OH': { formel: 'C5H7NO2' },
  'Fmoc-1Nal-OH': { formel: 'C13H11NO' },
  'Fmoc-2Nal-OH': { formel: 'C13H11NO' },
  'Fmoc-Phg-OH': { formel: 'C8H7NO' },
  'Fmoc-hPhe-OH': { formel: 'C10H11NO' },
  'Fmoc-Cha-OH': { formel: 'C9H15NO' },
  'Fmoc-Pen(Trt)-OH': { formel: 'C5H9NOS' },
  'Fmoc-AEEA-OH': { formel: 'C6H11NO3' },
  'Fmoc-N-Me-Ala-OH': { formel: 'C4H7NO' },
  'Fmoc-N-Me-Phe-OH': { formel: 'C10H11NO' },
  'Fmoc-N-Me-Val-OH': { formel: 'C6H11NO' },
  'Fmoc-N-Me-Ile-OH': { formel: 'C7H13NO' },
  'Fmoc-N-Me-Leu-OH': { formel: 'C7H13NO' },
  'Fmoc-hCys(Trt)-OH': { formel: 'C4H7NOS' },
  'Fmoc-hArg(Pbf)-OH': { formel: 'C7H14N4O' },
  'Fmoc-norArg(Pbf)-OH': { formel: 'C5H10N4O' },
  'Fmoc-D-Ala-OH': { formel: 'C3H5NO' },
  // Ergänzungen vom 26.10.2026 (Summenformeln mit RDKit aus der Struktur, Aminosäure nach TFA minus H2O)
  'Fmoc-Lys(N3)-OH': { formel: 'C6H10N4O', kurz: 'K(N3)' },
  'Fmoc-Tyr(PO3H2)-OH': { formel: 'C9H10NO5P', kurz: 'pY' },
  'Fmoc-Tyr(PO(OBzl)OH)-OH': { formel: 'C9H10NO5P', kurz: 'pY' },
  // aus der Literatur (siehe oben): die Seitenkette bleibt bei der Abspaltung mit TFA
  'Fmoc-Tyr(Propargyl)-OH': { formel: 'C12H11NO2', kurz: 'Y(Propargyl)' },
  'Fmoc-Trp(4-OMe)-OH': { formel: 'C12H12N2O2', kurz: 'W(4-OMe)' },
  'Fmoc-Lys(Biotin)-OH': { formel: 'C16H26N4O3S', kurz: 'K(Biotin)' },
  'Fmoc-Lys(Dns)-OH': { formel: 'C18H23N3O3S', kurz: 'K(Dns)' },
  'Fmoc-Orn(Alloc)-OH': { formel: 'C9H14N2O3' },
  'Fmoc-Orn(N3)-OH': { formel: 'C5H8N4O' },
  'Fmoc-Ser(Prg)-OH': { formel: 'C6H7NO2' },
  'Fmoc-Phe(4-NO2)-OH': { formel: 'C9H8N2O3' },
  'Fmoc-Dip-OH': { formel: 'C15H13NO' },
  'Fmoc-Chg-OH': { formel: 'C8H13NO' },
  'Fmoc-Tic-OH': { formel: 'C10H9NO' },
  'Fmoc-Thz-OH': { formel: 'C4H5NOS' },
  'Fmoc-4-Abz-OH': { formel: 'C7H5NO' }
}
// Seitenketten mit Ladung bei der Abspaltung frei; Reste, die so bleiben (Ac, Dde …) zählen nicht
const BLEIBT_GESCHUETZT = new Set(Object.keys(REST_BAUSTEIN).filter((n) => !!REST_BAUSTEIN[n].kurz))

export type Rest = { code: string | null; formel: string | null; kurz: string; frei: boolean } // code: Einbuchstabencode, wenn proteinogen und frei

// Reste des fertigen Peptids (N → C); formel null bei eigenen Bausteinen (unbekannt)
export function reste(p: PeptidRoh): Rest[] {
  const aus: Rest[] = []
  for (const e of einheiten(p)) {
    if (e.art === 'psi' || e.art === 'std') {
      for (const c of e.codes) aus.push({ code: c, formel: REST_STANDARD[c], kurz: c, frei: true })
      continue
    }
    // D-Form: gleicher Rest wie die L-Form; im Einbuchstabencode klein, mit Klammer mit vorangestelltem D-
    const d = istD(e.name)
    const basis = alsD(e.name, false)
    // Sonder- und eigene Bausteine nach ihrem Namen, andere Schutzgruppen nach der L-Form (D-Ala als D-Form ist "a")
    const r = REST_BAUSTEIN[e.art === 'sonder' || e.art === 'eigen' ? e.name : basis]
    if (r) {
      const sonder = SONDER.find((s) => s.name === e.name)
      aus.push({ code: null, formel: r.formel, kurz: sonder ? `[${sonder.kurz}]` : `[${d && !REST_BAUSTEIN[e.name] ? 'D-' : ''}${r.kurz}]`, frei: false })
    } else if (e.art === 'alt' && !BLEIBT_GESCHUETZT.has(basis)) {
      // andere säurelabile Schutzgruppe: nach der Abspaltung der gewöhnliche Rest
      for (const c of e.codes) aus.push({ code: c, formel: REST_STANDARD[c], kurz: d ? c.toLowerCase() : c, frei: true })
    } else {
      aus.push({ code: null, formel: null, kurz: `[${e.name.replace(/^Fmoc-/, '').replace(/-OH$/, '')}]`, frei: false })
    }
  }
  return aus
}

export const ende = (p: PeptidRoh): Ende => {
  const c = text(p.c_terminus)
  if (c === 'amid' || c === 'saeure' || c === 'hydrazid') return c
  return HARZE.find((h) => h.name === text(p.harz ?? VORGABEN.harz))?.ende ?? 'saeure'
}
export const nEnde = (p: PeptidRoh): NEnde => (text(p.n_terminus) === 'Ac' ? 'Ac' : 'frei')

// Einbuchstabencode mit Enden, z. B. Ac-ACD[Aib]EF-NH2 (für Stammbaum und Produktname)
export function einbuchstaben(p: PeptidRoh): string {
  const r = reste(p)
  if (!r.length) return ''
  const vorn = nEnde(p) === 'Ac' ? 'Ac-' : 'H-'
  const hinten = { amid: '-NH2', saeure: '-OH', hydrazid: '-NHNH2' }[ende(p)]
  return vorn + r.map((x) => x.kurz).join('') + hinten
}

function addiere(summe: Map<string, number>, formel: string, faktor = 1): boolean {
  const e = elemente(formel)
  if (!e) return false
  for (const [el, n] of e) summe.set(el, (summe.get(el) ?? 0) + n * faktor)
  return true
}

const REIHE = ['C', 'H', 'N', 'O', 'P', 'S']
function formelText(summe: Map<string, number>): string {
  const els = [...summe.keys()].filter((e) => (summe.get(e) ?? 0) > 0)
  els.sort((a, b) => (REIHE.indexOf(a) < 0 ? 99 : REIHE.indexOf(a)) - (REIHE.indexOf(b) < 0 ? 99 : REIHE.indexOf(b)) || a.localeCompare(b))
  return els.map((e) => e + (summe.get(e) === 1 ? '' : summe.get(e))).join('')
}

// Monoisotopische Massen der häufigsten Isotope und des Protons (IUPAC/NIST); P für Phosphotyrosin (31P, NIST)
const MONO: Record<string, number> = { C: 12, H: 1.00782503207, N: 14.0030740048, O: 15.99491461956, P: 30.97376163, S: 31.972071 }
export const PROTON = 1.007276466812

export type Peptid = { formel: string; mw: number; mono: number | null } | { fehlt: string[] }

// Summenformel und Massen des fertigen Peptids (ohne Gegenionen); fehlt: Bausteine ohne bekannte Formel
export function peptid(p: PeptidRoh): Peptid | null {
  const r = reste(p)
  if (!r.length) return null
  const fehlt = r.filter((x) => !x.formel).map((x) => x.kurz)
  if (fehlt.length) return { fehlt }
  const summe = new Map<string, number>()
  for (const x of r) addiere(summe, x.formel!)
  // Enden: H am N-Terminus (Acetyl: C2H3O statt H), am C-Terminus OH, NH2 oder NHNH2
  addiere(summe, nEnde(p) === 'Ac' ? 'C2H3O' : 'H')
  addiere(summe, { saeure: 'OH', amid: 'NH2', hydrazid: 'N2H3' }[ende(p)])
  const formel = formelText(summe)
  let mono: number | null = 0
  for (const [el, n] of summe) mono = mono !== null && MONO[el] !== undefined ? mono + MONO[el] * n : null
  return { formel, mw: molmasse(formel) ?? NaN, mono }
}

// TFA-Gegenionen nach der Abspaltung: je freie Aminogruppe bzw. basische Seitenkette eines (N-Terminus, K, R, H,
// dazu Orn, Dab, Dap); als Vorschlag, im Eintrag änderbar. tfaGruppen nennt sie mit Position (für die Anzeige).
export function tfaGruppen(p: PeptidRoh): string[] {
  const aus = nEnde(p) === 'frei' ? [t('N-Terminus')] : []
  reste(p).forEach((x, i) => {
    if (x.frei && x.code && 'KRH'.includes(x.code)) aus.push(`${STANDARD[x.code].drei} ${i + 1}`)
    if (!x.frei && ['[Orn]', '[Dab]', '[Dap]', '[hArg]', '[norArg]'].includes(x.kurz)) aus.push(`${x.kurz.slice(1, -1)} ${i + 1}`)
  })
  return aus
}
export const tfaVorschlag = (p: PeptidRoh): number => tfaGruppen(p).length
export const TFA_MW = molmasse('C2HF3O2')!

/* ---------- Eigenschaften (nur aus der Sequenz, ohne Gegenionen) ---------- */

// pK-Werte von EMBOSS (Datei Epk.dat, Programm iep); Sonderbausteine haben dort keinen Wert und zählen nicht
const PK = { nterm: 8.6, cterm: 3.6, C: 8.5, D: 3.9, E: 4.1, H: 6.5, K: 10.8, R: 12.5, Y: 10.1 }

// Nettoladung bei einem pH (Henderson-Hasselbalch über alle ionisierbaren Gruppen)
export function ladung(p: PeptidRoh, ph: number): number {
  const r = reste(p).filter((x) => x.frei && x.code)
  const zahlVon = (c: string) => r.filter((x) => x.code === c).length
  const plus = (pk: number) => 1 / (1 + 10 ** (ph - pk))
  const minus = (pk: number) => -1 / (1 + 10 ** (pk - ph))
  let q = 0
  if (nEnde(p) === 'frei') q += plus(PK.nterm)
  if (ende(p) === 'saeure') q += minus(PK.cterm)
  q += zahlVon('K') * plus(PK.K) + zahlVon('R') * plus(PK.R) + zahlVon('H') * plus(PK.H)
  q += zahlVon('D') * minus(PK.D) + zahlVon('E') * minus(PK.E) + zahlVon('C') * minus(PK.C) + zahlVon('Y') * minus(PK.Y)
  return q
}

// isoelektrischer Punkt: pH mit Ladung 0 (Intervallhalbierung zwischen 0 und 14); null, wenn die Ladung nie
// das Vorzeichen wechselt (z. B. ganz ohne ionisierbare Gruppen)
export function pI(p: PeptidRoh): number | null {
  let lo = 0
  let hi = 14
  if (!(ladung(p, lo) > 0 && ladung(p, hi) < 0)) return null
  for (let i = 0; i < 60; i++) {
    const mitte = (lo + hi) / 2
    if (ladung(p, mitte) > 0) lo = mitte
    else hi = mitte
  }
  return (lo + hi) / 2
}

// Hydropathie nach Kyte und Doolittle (J. Mol. Biol. 157, 105–132, 1982; Werte wie bei ExPASy ProtScale)
const KD: Record<string, number> = {
  A: 1.8, R: -4.5, N: -3.5, D: -3.5, C: 2.5, Q: -3.5, E: -3.5, G: -0.4, H: -3.2, I: 4.5, L: 3.8, K: -3.9, M: 1.9, F: 2.8,
  P: -1.6, S: -0.8, T: -0.7, W: -0.9, Y: -1.3, V: 4.2
}

// GRAVY: mittlere Hydropathie; nur, wenn alle Reste proteinogen und frei sind (die Skala kennt nur die 20)
export function gravy(p: PeptidRoh): number | null {
  const r = reste(p)
  if (!r.length || r.some((x) => !x.frei || !x.code)) return null
  return r.reduce((s, x) => s + KD[x.code!], 0) / r.length
}

// Extinktionskoeffizient bei 280 nm in M⁻¹cm⁻¹ (Pace et al., Protein Sci. 1995; wie ExPASy ProtParam): Trp 5500,
// Tyr 1490, Cystin 125; einmal mit allen freien Cys als Cystin, einmal reduziert
export function epsilon280(p: PeptidRoh): { cystin: number; reduziert: number } {
  const r = reste(p).filter((x) => x.frei && x.code)
  const n = (c: string) => r.filter((x) => x.code === c).length
  const ohne = n('W') * 5500 + n('Y') * 1490
  return { cystin: ohne + Math.floor(n('C') / 2) * 125, reduziert: ohne }
}
