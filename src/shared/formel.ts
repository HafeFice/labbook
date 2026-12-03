// Zahlen in Summenformeln tiefstellen wie ChemDraw: H2O → H₂O, Ac2O → Ac₂O, Pd(PPh3)4 → Pd(PPh₃)₄. Tiefgestellt wird
// nur in Wörtern, die ganz aus Elementsymbolen und üblichen Kürzeln mit Anzahlen bestehen; Namen wie 2,6-Lutidin,
// 4-Fluorphenyl, Nummern wie ST201-A oder Angaben wie 1M HCl bleiben, wie sie sind.

const ELEMENTE =
  'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr D'
// gängige Kürzel in Formeln (Et3N, Boc2O, B2pin2, Pd2(dba)3)
const KUERZEL = 'Me Et Pr Bu Ph Bn Bz Boc Cbz Fmoc Ts Tf Ms Ns Py Cp Tol Mes TMS TBS TES TIPS Piv Ar iPr nPr nBu tBu sBu iBu dba cod acac pin dppf dppe dppp OAc OTf'
const SYMBOLE = new Set([...ELEMENTE.split(' '), ...KUERZEL.split(' ')])
const LAENGSTES = Math.max(...[...SYMBOLE].map((s) => s.length))

export type FormelTeil = { text: string; tief: boolean }

// Wort als Formel lesen: Gruppen aus Symbol oder Klammer, je mit Anzahl; null, wenn es keine Formel ist
function leseFormel(wort: string): FormelTeil[] | null {
  const teile: FormelTeil[] = []
  let i = 0
  let tief = 0
  const zahl = () => {
    const m = /^\d{1,3}/.exec(wort.slice(i))
    if (!m) return
    teile.push({ text: m[0], tief: true })
    tief++
    i += m[0].length
  }
  const gruppe = (ende: string | null): boolean => {
    while (i < wort.length) {
      const c = wort[i]
      if (ende && c === ende) return true
      if (c === '(' || c === '[') {
        teile.push({ text: c, tief: false })
        i++
        if (!gruppe(c === '(' ? ')' : ']')) return false
        teile.push({ text: wort[i], tief: false })
        i++
        zahl()
        continue
      }
      let symbol = ''
      for (let n = Math.min(LAENGSTES, wort.length - i); n >= 1 && !symbol; n--) if (SYMBOLE.has(wort.slice(i, i + n))) symbol = wort.slice(i, i + n)
      if (!symbol) return false
      teile.push({ text: symbol, tief: false })
      i += symbol.length
      zahl()
    }
    return ende === null
  }
  // Koeffizient vorn (5H2O) bleibt normal, deuteriertes Lösungsmittel hinten (DMSO-d6) wird tiefgestellt
  const vorn = /^\d+/.exec(wort)?.[0] ?? ''
  const hinten = /-d(\d{1,2})$/.exec(wort)
  const kern = wort.slice(vorn.length, hinten ? wort.length - hinten[0].length : wort.length)
  // DMSO-d6, THF-d8, Toluol-d8: der Name muss keine Formel sein
  if (hinten && !vorn && /^[A-Za-zäöüÄÖÜ]{2,12}$/.test(kern) && !leseFormel(kern)) return [{ text: `${kern}-d`, tief: false }, { text: hinten[1], tief: true }]
  if (!kern || !/^[A-Z([]/.test(kern)) return null
  wort = kern
  if (!gruppe(null)) return null
  if (hinten) {
    teile.push({ text: '-d', tief: false }, { text: hinten[1], tief: true })
    tief++
  }
  if (!tief) return null
  return vorn ? [{ text: vorn, tief: false }, ...teile] : teile
}

// Text in normale und tiefgestellte Stücke teilen; Wörter trennen Leerzeichen, / und ·
// bezeichnung: Name eines Produkts statt eines Stoffs (Rückmeldung vom 10.11.2026: Fraktionen F1, F2, F3 sollen nicht tiefgestellt
// werden, Chemikalien schon): ein Buchstabe mit Zahl (F3, P2) bleibt dann, wie er ist, auch H2O im Namen wird weiter tiefgestellt
export function formelTeile(text: string, bezeichnung = false): FormelTeil[] {
  const aus: FormelTeil[] = []
  const dazu = (t: FormelTeil) => {
    const letztes = aus[aus.length - 1]
    if (letztes && letztes.tief === t.tief) letztes.text += t.text
    else aus.push({ ...t })
  }
  for (const stueck of text.split(/(\s+|\/|·)/)) {
    if (!stueck) continue
    const formel = bezeichnung && /^[A-Z]\d+$/.test(stueck) ? null : leseFormel(stueck)
    if (formel) formel.forEach(dazu)
    else dazu({ text: stueck, tief: false })
  }
  return aus
}
