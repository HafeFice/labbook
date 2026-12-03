import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bloeckeAus, eintragInhalt, laeufeAus, reinerText, stoffTabelle, verteile, FOLIE, type Block } from '../src/shared/pptAufbau.ts'

test('Läufe: fett, kursiv, tief, Verweise, Escapes; ein einzelnes * bleibt Text', () => {
  assert.deepEqual(laeufeAus('**NaN<sub>3</sub>** in DMF'), [{ text: 'NaN', fett: true }, { text: '3', fett: true, tief: true }, { text: ' in DMF' }])
  assert.deepEqual(laeufeAus('***D*-Wert**'), [{ text: 'D', fett: true, kursiv: true }, { text: '-Wert', fett: true }])
  assert.equal(reinerText(laeufeAus('90 min* gerührt')), '90 min* gerührt')
  assert.equal(reinerText(laeufeAus('siehe [[Projekt/Notiz|die Notiz]] und [[ST201]]')), 'siehe die Notiz und ST201')
  assert.equal(reinerText(laeufeAus('\\+ 2 eq. &emsp;x')), '+ 2 eq.   x')
  assert.deepEqual(laeufeAus('a<br>b'), [{ text: 'a\nb' }])
})

test('Läufe: Schriftfarbe aus <span style="color:…">, ein fremdes </span> bleibt Text', () => {
  assert.deepEqual(laeufeAus('Stufe 1: <span style="color:#c62828">**Boc** dazu</span> fertig'), [
    { text: 'Stufe 1: ' },
    { text: 'Boc', fett: true, farbe: '#c62828' },
    { text: ' dazu', farbe: '#c62828' },
    { text: ' fertig' }
  ])
  assert.equal(reinerText(laeufeAus('a</span>')), 'a</span>')
})

test('Blöcke: Bild mit Beschriftung, Tabelle ohne leere Kopfzeile, Liste, Codeblock der App fällt weg', () => {
  const md = [
    'Erste Zeile',
    'zweite Zeile',
    '',
    '![[foto.png|300]]',
    '**DC nach 1 h**',
    '',
    '|  |  |  |',
    '|---|---|---|',
    '| **Amin** | 1.0 eq. | = 1 mmol |',
    '',
    '- Punkt',
    '  - Unterpunkt',
    '```laborbuch-rohdaten',
    '```'
  ].join('\n')
  const b = bloeckeAus(md, 'ST201')
  assert.deepEqual(
    b.map((x) => x.art),
    ['text', 'bild', 'tabelle', 'text']
  )
  const bild = b[1] as Extract<Block, { art: 'bild' }>
  assert.equal(bild.pfad, 'Laborbuch/ST201/Dateien/foto.png')
  assert.equal(bild.breitePx, 300)
  assert.equal(reinerText(bild.unter), 'DC nach 1 h')
  const tab = b[2] as Extract<Block, { art: 'tabelle' }>
  assert.equal(tab.kopf, false)
  assert.equal(tab.zeilen.length, 1)
  assert.equal(reinerText(tab.zeilen[0][0]), 'Amin')
  const liste = b[3] as Extract<Block, { art: 'text' }>
  assert.deepEqual(
    liste.absaetze.map((a) => [a.art, a.ebene, a.abstand]),
    [
      ['punkt', 0, false],
      ['punkt', 1, false]
    ]
  )
})

test('Stöchiometrie: die Menge zum Auswiegen oder Abmessen fett (Wunsch vom 30.10.2026), sonst normal', () => {
  const ansatz = {
    stoffe: [
      { name: 'Amin', rolle: 'edukt', bezug: true, mw: '250.00', menge_g: '1' },
      { name: 'Base', rolle: 'base', mw: '20', gehalt_prozent: '50', aequiv: '2' },
      { name: 'DIPEA', rolle: 'base', mw: '129.25', dichte: '0.742', aequiv: '1.5' },
      { name: 'DCM', rolle: 'loesungsmittel', konz_M: '0.2' }
    ]
  }
  // Tabelle wie in Entwurf 4: Kopfzeile, dann Substanz | Äq. | M | ρ | n | Menge
  const { zeilen: z, arten } = stoffTabelle(ansatz)
  const zeile = (i: number) => z[i].map((c) => reinerText(c))
  assert.deepEqual(arten, ['kopf', 'stoff', 'stoff', 'stoff', 'lm'])
  assert.deepEqual(zeile(0), ['Substanz', 'Äq.', 'M [g/mol]', 'ρ', 'n', 'Menge'])
  assert.deepEqual(zeile(1), ['Amin', '1', '250,00', '', '4 mmol', '1 g'])
  assert.equal(z[1][5][0].fett, true)
  assert.deepEqual(zeile(2), ['Base (50 %)', '2', '20', '', '8 mmol', '320 mg'])
  // auch die gerechnete Masse eines Feststoffs ist das, was man auswiegt: fett; Äq., M und n nicht
  assert.equal(z[2][5][0].fett, true)
  assert.equal(z[2].slice(1, 5).some((c) => c.some((l) => l.fett)), false)
  assert.equal(z[3][5][0].fett, true) // Flüssigkeit: das Volumen
  assert.deepEqual(zeile(3), ['DIPEA', '1,5', '129,25', '0,742', '6 mmol', '1,05 mL'])
  assert.deepEqual(zeile(4), ['in DCM', '0,2 M', '', '', '', '20 mL'])
  // eben angelegte, leere Zeilen fallen weg; ohne Stoffe gar keine Tabelle
  assert.equal(stoffTabelle({ stoffe: [...ansatz.stoffe, { name: '', rolle: 'reagenz' }] }).zeilen.length, 5)
  assert.deepEqual(stoffTabelle({ stoffe: [] }), { zeilen: [], arten: [] })
})

test('Eintrag: Abschnitte wie in der App, Claude und Dateien in den Notizen, Datum deutsch', () => {
  const felder = { nr: 'ST201', titel: 'Amidkupplung', datum: '2026-10-20', projekt: 'Projekt 1', ansaetze: [{ id: 'A', schema: 'Dateien/ST201_Schema.png', stoffe: [], produkte: [{ id: 'ST201', ausbeute_mg: '12' }] }] }
  const text = ['# ST201', '', '## Durchführung', '', 'Gelöst und gerührt.', '', '## Analytik', '', '```laborbuch-rohdaten', '```', '', '## Claude', '', '### Karte', 'Etwas von Claude.', '', '## Dateien', '', '- a.cdx'].join('\n')
  const f = eintragInhalt('ST201', felder, text)
  assert.equal(f.datum, '20.10.2026')
  // Entwurf 5: nummerierte Abschnitte, das Schema mit Unterschrift
  assert.deepEqual(
    f.bloecke.map((b) => (b.art === 'abschnitt' ? `# ${b.nr} ${b.text}` : b.art)),
    ['# 1 Reaktion', 'bild', 'text', '# 2 Durchführung', 'text']
  )
  const schema = f.bloecke[1] as Extract<Block, { art: 'bild' }>
  assert.equal(schema.pfad, 'Laborbuch/ST201/Dateien/ST201_Schema.png')
  assert.equal(reinerText(schema.unter), 'Schema 1')
  assert.ok(f.notizen.includes('Etwas von Claude.'))
  assert.ok(f.notizen.includes('a.cdx'))
})

test('Verteilen: langer Text geht auf eine zweite Folie, kleine Bilder stehen nebeneinander', () => {
  const absaetze = Array.from({ length: 80 }, (_x, i) => ({ laeufe: [{ text: `Zeile ${i} mit etwas Text` }], art: 'text' as const, ebene: 0, abstand: false }))
  const bloecke: Block[] = [
    { art: 'bild', pfad: 'a.png', breitePx: 140, unter: [] },
    { art: 'bild', pfad: 'b.png', breitePx: 140, unter: [] },
    { art: 'text', absaetze }
  ]
  const folien = verteile(bloecke, () => ({ breitePx: 400, hoehePx: 600 }))
  assert.equal(folien.length, 2)
  const [a, b] = folien[0]
  assert.equal(a.y, b.y)
  assert.ok(b.x > a.x + a.b)
  for (const f of folien) for (const p of f) assert.ok(p.y + p.h <= FOLIE.hoehe - FOLIE.unten + 1e-9, `${p.art} ragt über die Folie`)
  // ein fehlendes Bild wird ein Hinweis
  const ohne = verteile([{ art: 'bild', pfad: 'Laborbuch/X/Dateien/weg.png', breitePx: null, unter: [] }], () => null)
  assert.equal(ohne[0][0].art, 'text')
})

test('Übersichtlich: keine doppelte Ansatztabelle, Schema nur einmal, „Im Schema“ und „Neben der Folie“ nicht auf der Seite', () => {
  const felder = {
    nr: 'ST202',
    ansaetze: [
      { id: 'A', schema: 'Dateien/ST202-A_Schema.png', stoffe: [], produkte: [] },
      { id: 'B', schema: 'Dateien/ST202-A_Schema.png', stoffe: [], produkte: [] }
    ]
  }
  const text = ['## Ansatz', '', '| a | b |', '', '## Durchführung', '', '*Im Schema:* DCM · r.t.', 'Gerührt.', '', '## Neben der Folie', '', 'Notiz daneben'].join('\n')
  const f = eintragInhalt('ST202', felder, text)
  assert.equal(f.bloecke.filter((b) => b.art === 'bild').length, 1)
  assert.ok(!f.bloecke.some((b) => b.art === 'abschnitt' && (b.text === 'Ansatz' || b.text === 'Neben der Folie')))
  assert.ok(!f.bloecke.some((b) => b.art === 'text' && b.absaetze.some((a) => reinerText(a.laeufe).includes('Im Schema'))))
  assert.ok(f.notizen.includes('Notiz daneben'))
  // fürs PDF steht „Neben der Folie“ am Ende
  const pdf = eintragInhalt('ST202', felder, text, { nebenAlsSeite: true })
  assert.equal(pdf.bloecke.filter((b) => b.art === 'abschnitt').at(-1)?.art === 'abschnitt' && (pdf.bloecke.filter((b) => b.art === 'abschnitt').at(-1) as { text: string }).text, 'Neben der Folie')
})

test('Verteilen: Abschnitt mit Text und Bildern steht zweispaltig, Text links, Bilder rechts', () => {
  const absaetze = Array.from({ length: 6 }, (_x, i) => ({ laeufe: [{ text: `Schritt ${i}` }], art: 'punkt' as const, ebene: 0, abstand: false }))
  const bloecke: Block[] = [
    { art: 'abschnitt', text: 'Durchführung' },
    { art: 'text', absaetze },
    { art: 'bild', pfad: 'a.png', breitePx: 140, unter: [{ text: 'DC 1 h' }] },
    { art: 'bild', pfad: 'b.png', breitePx: 140, unter: [] }
  ]
  const [seite] = verteile(bloecke, () => ({ breitePx: 300, hoehePx: 500 }))
  const text = seite.find((p) => p.art === 'text')!
  const bilder = seite.filter((p) => p.art === 'bild')
  assert.equal(bilder.length, 2)
  // rechts vom Text, das erste oben bündig; zwei 4,1 cm breite Bilder passen nicht nebeneinander in die rechte Spalte
  for (const b of bilder) assert.ok(b.x >= text.x + text.b, 'Bild rechts vom Text')
  assert.equal(bilder[0].y, text.y)
  assert.ok(bilder[1].y > bilder[0].y + bilder[0].h)
})

test('Varianten eines Screenings stehen mit Buchstaben in der Tabelle und bei den Produkten', () => {
  const ansatz = {
    id: 'A',
    stoffe: [
      { name: 'Amin', rolle: 'edukt', bezug: true, mw: '100.0', menge_mg: '100' },
      { name: 'Benzoesäure', rolle: 'reagenz', variante: 'B', aequiv: '1.2', mw: '122.12' },
      { name: 'Toluylsäure', rolle: 'reagenz', variante: 'C', aequiv: '1.2', mw: '136.15' }
    ],
    produkte: [{ id: 'ST201-B', variante: 'B', ausbeute_mg: '50' }]
  }
  const z = stoffTabelle(ansatz).zeilen
  assert.equal(reinerText(z[2][0]), '(B) Benzoesäure')
  assert.equal(reinerText(z[3][0]), '(C) Toluylsäure')
  assert.equal(reinerText(z[1][0]), 'Amin')
  // 1.2 eq. zu 1 mmol Amin
  assert.deepEqual([reinerText(z[2][4]), reinerText(z[2][5])], ['1,2 mmol', '147 mg'])
})

test('Produkte aus zwei Stufen: je Stufe eine Zeile davor, Reihenfolge nach Stufe', () => {
  const felder = {
    nr: 'ST203',
    ansaetze: [
      {
        id: 'A',
        stoffe: [{ name: 'Edukt', rolle: 'edukt', bezug: true }, { name: 'H₂', rolle: 'reagenz', stufe: 2 }],
        produkte: [
          { id: 'ST203-A1', ausbeute_mg: '10' },
          { id: 'ST203-A2', ausbeute_mg: '8', stufe: 2 },
          { id: 'ST203-B1', ausbeute_mg: '9' }
        ]
      }
    ]
  }
  // ohne die Fußnote unter der Stofftabelle
  const zeilenText = (bl: Block[]) => bl.flatMap((b) => (b.art === 'text' && !b.klein ? b.absaetze.map((a) => reinerText(a.laeufe)) : []))
  const f = eintragInhalt('ST203', felder, '')
  assert.deepEqual(zeilenText(f.bloecke), ['Stufe 1', 'PRODUKT   ST203-A1   10 mg', 'PRODUKT   ST203-B1   9 mg', 'Stufe 2', 'PRODUKT   ST203-A2   8 mg'])
  // ohne zweite Stufe bei den Produkten: keine Stufenzeilen
  const eins = eintragInhalt('ST203', { ...felder, ansaetze: [{ ...felder.ansaetze[0], produkte: [{ id: 'ST203', ausbeute_mg: '10' }] }] }, '')
  assert.deepEqual(zeilenText(eins.bloecke), ['PRODUKT   ST203   10 mg'])
  // die Stofftabelle trennt die Stufen mit einer Lücke
  const tabelle = f.bloecke.find((b) => b.art === 'tabelle') as Extract<Block, { art: 'tabelle' }>
  assert.deepEqual(tabelle.arten, ['kopf', 'stufe', 'stoff', 'luecke', 'stufe', 'stoff'])
  // eigener Name einer Stufe (stufennamen) in Tabelle und Produkten
  const benannt = { ...felder, ansaetze: [{ ...felder.ansaetze[0], stufennamen: { '2': 'Stufe 1, 2. Versuch' } }] }
  const g = eintragInhalt('ST203', benannt, '')
  assert.deepEqual(zeilenText(g.bloecke), ['Stufe 1', 'PRODUKT   ST203-A1   10 mg', 'PRODUKT   ST203-B1   9 mg', 'Stufe 1, 2. Versuch', 'PRODUKT   ST203-A2   8 mg'])
  const t2 = g.bloecke.find((b) => b.art === 'tabelle') as Extract<Block, { art: 'tabelle' }>
  assert.deepEqual(t2.zeilen.filter((_z, i) => t2.arten?.[i] === 'stufe').map((z) => reinerText(z[0])), ['Stufe 1', 'Stufe 1, 2. Versuch'])
})

test('Export: Literatur als eigener Abschnitt, Bilder des Eintrags nur, wenn übergeben', () => {
  const felder = {
    nr: 'ST204',
    ansaetze: [{ id: 'A', stoffe: [], produkte: [] }],
    literatur: [{ titel: 'Muster et al., Erfundenes Journal 2001, 1', doi: '10.0000/erfunden' }, { datei: 'Literatur/nur_datei.pdf' }]
  }
  const f = eintragInhalt('ST204', felder, '## Durchführung\n- gerührt\n')
  const titel = f.bloecke.filter((b) => b.art === 'abschnitt').map((b) => (b.art === 'abschnitt' ? b.text : ''))
  assert.deepEqual(titel, ['Durchführung', 'Literatur'])
  const lit = f.bloecke.at(-1)
  assert.ok(lit?.art === 'text')
  assert.deepEqual(lit.absaetze.map((a) => reinerText(a.laeufe)), ['Muster et al., Erfundenes Journal 2001, 1, doi:10.0000/erfunden', 'nur_datei.pdf'])
  assert.ok(!f.bloecke.some((b) => b.art === 'bild'))
  const mit = eintragInhalt('ST204', felder, '## Durchführung\n- gerührt\n', { bilder: [{ pfad: 'data:image/jpeg;base64,AA', breitePx: 140 }] })
  const t2 = mit.bloecke.filter((b) => b.art === 'abschnitt').map((b) => (b.art === 'abschnitt' ? b.text : ''))
  assert.deepEqual(t2, ['Durchführung', 'Bilder', 'Literatur'])
  // vier Bilder zu je 140 px passen in eine Reihe
  const vier = Array.from({ length: 4 }, (_x, i) => ({ art: 'bild' as const, pfad: `b${i}`, breitePx: 140, unter: [] }))
  const folien = verteile(vier, () => ({ breitePx: 800, hoehePx: 600 }))
  const ys = new Set(folien[0].map((p) => p.y))
  assert.equal(ys.size, 1)
})

test('Export: ein leerer Stichpunkt wird eine Leerzeile, kein einzelner Strich', () => {
  const b = bloeckeAus('- eins\n-\n- zwei', 'ST205')
  assert.equal(b.length, 1)
  assert.ok(b[0].art === 'text')
  assert.deepEqual(b[0].absaetze.map((a) => [reinerText(a.laeufe), a.abstand]), [['eins', false], ['zwei', true]])
})

test('Bilder im Export: die Unterschrift steht hinter „Abb. n“', () => {
  const felder = { nr: 'ST204', titel: 'Test', ansaetze: [{ id: 'A', stoffe: [], produkte: [] }] }
  const f = eintragInhalt('ST204', felder, '', { bilder: [{ pfad: 'data:image/png;base64,AA', breitePx: 400, unterschrift: '30 % EA/cHex' }, { pfad: 'data:image/png;base64,AA', breitePx: 400 }] })
  const bilder = f.bloecke.filter((b): b is Extract<Block, { art: 'bild' }> => b.art === 'bild')
  assert.equal(reinerText(bilder[0].unter ?? []), 'Abb. 1  30 % EA/cHex')
  assert.equal(reinerText(bilder[1].unter ?? []), 'Abb. 2')
})

test('Export in der Reihenfolge des Eintrags: Karten der Reaktion einzeln, Module dazwischen, je Stufe eine Tabelle', () => {
  const ansatz = {
    id: 'A',
    schema: 'Dateien/S1.png',
    schemata: [{ schema: 'Dateien/S2.png' }],
    stoffe: [
      { name: 'Edukt', rolle: 'edukt', bezug: true, mw: '100', stoffmenge_mmol: '1' },
      // Bezugssubstanz der zweiten Stufe ohne Menge: gerechnet mit 100 % aus Stufe 1 (Regel vom 28.10.2026)
      { name: 'Zwischenstufe', rolle: 'edukt', stufe: 2, bezug: true, mw: '120' },
      { name: 'Reagenz 2', rolle: 'reagenz', stufe: 2, mw: '50', aequiv: '2' }
    ],
    produkte: [{ id: 'ST204-A1', ausbeute_mg: '10' }, { id: 'ST204-A2', ausbeute_mg: '8', stufe: 2 }],
    stufentexte: { '1': 'Text eins.', '2': 'Text zwei.' },
    aufbau: ['schema:1', 'stoffe:1', 'text:1', 'schema:2', 'stoffe:2', 'text:2']
  }
  const felder = {
    nr: 'ST204',
    bausteine: ['schema', 'stufen', 'beschreibung', 'literatur'],
    // Beschreibung zwischen der ersten Stufe und dem zweiten Schema
    anordnung: ['r:schema:1', 'r:stoffe:1', 'r:text:1', 'beschreibung', 'r:schema:2', 'r:stoffe:2', 'r:text:2', 'literatur'],
    literatur: [{ titel: 'Ein Paper', doi: '10.1000/xyz' }],
    ansaetze: [ansatz]
  }
  const kurz = (bl: Block[]) =>
    bl.map((b) =>
      b.art === 'abschnitt' ? `# ${b.text}` : b.art === 'bild' ? `bild ${b.pfad.split('/').pop()}` : b.art === 'tabelle' ? `tabelle ${b.arten?.filter((x) => x === 'stoff').length}` : b.klein ? 'fett' : `text ${b.absaetze.map((a) => reinerText(a.laeufe)).join(' | ')}`
    )
  const f = eintragInhalt('ST204', felder, '# ST204\n\nGelöst und gerührt.\n')
  assert.deepEqual(kurz(f.bloecke), [
    '# Reaktion',
    'bild S1.png',
    'text Stufe 1',
    'tabelle 1',
    'fett',
    'text PRODUKT   ST204-A1   10 mg',
    'text Text zu Stufe 1',
    'text Text eins.',
    'text Gelöst und gerührt.',
    '# Reaktion 2',
    'bild S2.png',
    'text Stufe 2',
    'tabelle 2',
    'fett',
    'text PRODUKT   ST204-A2   8 mg',
    'text Text zu Stufe 2',
    'text Text zwei.',
    '# Literatur',
    'text Ein Paper, doi:10.1000/xyz'
  ])
  // Stufenkarte: der Text steht in der Karte der Stufe zwischen Tabelle und Produkt, ohne eigene Überschrift
  const karte = eintragInhalt('ST204', { ...felder, bausteine: ['schema', 'stufenkarte'], anordnung: undefined, ansaetze: [{ ...ansatz, aufbau: undefined }] }, '')
  assert.deepEqual(kurz(karte.bloecke).slice(1, 8), ['bild S1.png', 'bild S2.png', 'text Stufe 1', 'tabelle 1', 'fett', 'text Text eins.', 'text PRODUKT   ST204-A1   10 mg'])
  // in der zweiten Stufe ist das Reagenz aus dem ganzen Ansatz gerechnet (2 mmol, 100 mg), nicht aus der Stufe allein
  const tabelle2 = karte.bloecke.filter((b) => b.art === 'tabelle')[1] as Extract<Block, { art: 'tabelle' }>
  assert.deepEqual(tabelle2.zeilen[2].map((z) => reinerText(z)), ['Reagenz 2', '2', '50', '', '2 mmol', '100 mg'])
  // ohne gespeicherte Reihenfolge: wie bisher Reaktion, dann Beschreibung und Literatur
  const ohne = eintragInhalt('ST204', { ...felder, anordnung: undefined, ansaetze: [{ ...ansatz, aufbau: undefined }] }, '# ST204\n\nGelöst.\n')
  assert.deepEqual(
    ohne.bloecke.filter((b) => b.art === 'abschnitt').map((b) => (b as Extract<Block, { art: 'abschnitt' }>).text),
    ['Reaktion', 'Literatur']
  )
  // mehrere Ansätze: die Reaktion bleibt zusammen und steht an der Stelle ihrer ersten Karte
  const zwei = eintragInhalt('ST204', { ...felder, anordnung: ['beschreibung', 'r:schema:1', 'literatur'], ansaetze: [ansatz, { ...ansatz, id: 'B', schema: 'Dateien/S3.png' }] }, '# ST204\n\nGelöst.\n')
  assert.deepEqual(
    kurz(zwei.bloecke).filter((x) => x.startsWith('# ') || x === 'text Gelöst.'),
    ['text Gelöst.', '# Ansatz A', '# Ansatz B', '# Literatur']
  )
})

test('Export bei mehreren Ansätzen: Beschreibung und Bilder je Ansatz mit dessen Nummer als Überschrift', () => {
  const felder = {
    nr: 'ST204',
    titel: 'Test',
    ansaetze: [
      { id: 'A', stoffe: [], produkte: [] },
      { id: 'B', nummer: 'ST204_2', beschreibung: 'Nur bei B', stoffe: [], produkte: [] }
    ]
  }
  const bild = (ansatz: number) => ({ pfad: 'data:image/png;base64,AA', breitePx: 400, ansatz })
  const f = eintragInhalt('ST204', felder, 'Text von A\n', { bilder: [bild(0), bild(1)] })
  const texte = f.bloecke.flatMap((b) => (b.art === 'abschnitt' ? [b.text] : b.art === 'text' ? b.absaetze.map((x) => reinerText(x.laeufe)) : []))
  assert.ok(texte.includes('ST204_2'), 'Überschrift des zweiten Ansatzes')
  assert.ok(texte.includes('ST204-A'), 'Überschrift der Bilder des ersten Ansatzes')
  assert.equal(f.bloecke.filter((b) => b.art === 'bild').length, 2)
  // mit einem Ansatz keine zusätzlichen Überschriften
  const eins = eintragInhalt('ST204', { nr: 'ST204', ansaetze: [{ id: 'A', stoffe: [], produkte: [] }] }, '', { bilder: [bild(0)] })
  assert.ok(!eins.bloecke.some((b) => b.art === 'abschnitt' && /^ST204/.test(b.text)))
})

test('Export: weitere Beschreibung und weitere Literatur (Module mehrfach, seit 18.11.2026) an ihrer Stelle', () => {
  const felder = {
    nr: 'AB201',
    titel: 'Parallel',
    datum: '2026-11-18',
    bausteine: ['beschreibung:2', 'stoffe', 'beschreibung', 'literatur', 'literatur:2'],
    beschreibung_2: 'Alles unter Argon gearbeitet.',
    literatur: [{ titel: 'Erste Quelle', doi: '10.1000/a' }],
    literatur_2: [{ titel: 'Zweite Quelle', doi: '10.1000/b' }],
    ansaetze: [{ id: 'A', stoffe: [], produkte: [] }]
  }
  const f = eintragInhalt('AB201', felder, '# AB201\n\nNur Ansatz A.\n')
  const abschnitte = f.bloecke.filter((b) => b.art === 'abschnitt').map((b) => (b as Extract<Block, { art: 'abschnitt' }>).text)
  assert.deepEqual(abschnitte, ['Beschreibung 2', 'Literatur', 'Literatur 2'])
  const alles = JSON.stringify(f.bloecke)
  assert.ok(alles.includes('unter Argon gearbeitet'))
  assert.ok(alles.includes('Zweite Quelle'))
  // die weitere Beschreibung steht vor dem Haupttext, wie im Eintrag
  assert.ok(alles.indexOf('unter Argon') < alles.indexOf('Nur Ansatz A'))
})

test('Export: weitere Beschreibung je Ansatz (Rückmeldung vom 18.11.2026), mit dem Namen des Ansatzes davor', () => {
  const felder = {
    nr: 'AB202',
    titel: 'Parallel',
    datum: '2026-11-18',
    bausteine: ['stoffe', 'beschreibung', 'beschreibung:2'],
    beschreibung_2: 'Säule für A: 10 g Kieselgel.',
    ansaetze: [
      { id: 'A', stoffe: [], produkte: [] },
      { id: 'B', stoffe: [], produkte: [], beschreibung_2: 'Säule für B: 25 g Kieselgel.' },
      { id: 'C', stoffe: [], produkte: [] }
    ]
  }
  const f = eintragInhalt('AB202', felder, '# AB202\n\nText von A.\n')
  const abschnitte = f.bloecke.filter((b) => b.art === 'abschnitt').map((b) => (b as Extract<Block, { art: 'abschnitt' }>).text)
  assert.deepEqual(abschnitte.slice(abschnitte.indexOf('Beschreibung 2')), ['Beschreibung 2', 'AB202-A', 'AB202-B'])
  const alles = JSON.stringify(f.bloecke)
  assert.ok(alles.includes('10 g Kieselgel') && alles.includes('25 g Kieselgel'))
})
