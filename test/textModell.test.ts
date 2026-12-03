import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, TextSelection } from 'prosemirror-state'
import { ladeText, schreibeText, blockAlsMarkdown, schema } from '../src/renderer/src/textModell.ts'

// erfundener Beispieltext in der Schreibweise des Laborbuchs
const BEISPIEL = [
  '## Durchführung',
  '- Benzoesäure (1.0 eq.) in DCM gelöst',
  '- + 1.2 eq. EDC [191.70] und H<sub>2</sub>O',
  '**Δm = 120 mg**',
  '- über Nacht bei r.t.',
  '',
  '- danach Säule',
  '',
  '![[Foto_DC.png|400]]',
  'Notiz mit [[Laborbuch/ST201/ST201|ST201]] und ![[Schema.cdx]]',
  '',
  '### Ergebnis',
  '| Fraktion | Masse |',
  '|---|---|',
  '| 1 | 12 mg |',
  '',
  'Siehe https://example.org/a_b%20c und *kursiv*',
  '1. erstens',
  '2. zweitens'
].join('\n')

test('Unveränderter Text bleibt Zeichen für Zeichen gleich', () => {
  const g = ladeText(BEISPIEL)
  assert.equal(schreibeText(g.doc, g), BEISPIEL)
  assert.ok(g.bloecke.every((b) => b.knoten.type.name !== 'roh'))
  // jeder Block würde auch neu geschrieben genauso aussehen
  for (const b of g.bloecke) assert.equal(blockAlsMarkdown(b.knoten), b.quelle)
})

test('Nur der geänderte Block wird neu geschrieben', () => {
  const g = ladeText(BEISPIEL)
  let st = EditorState.create({ doc: g.doc })
  // "danach Säule" → "danach Säule (Hex/EA)"
  let ziel = -1
  st.doc.descendants((n, pos) => {
    if (n.isText && n.text === 'danach Säule') ziel = pos + n.nodeSize
    return ziel < 0
  })
  st = st.apply(st.tr.insertText(' (Hex/EA)', ziel))
  const neu = schreibeText(st.doc, g)
  assert.equal(neu, BEISPIEL.replace('- danach Säule', '- danach Säule (Hex/EA)'))
})

test('Fett mit Leerzeichen am Rand: das Leerzeichen kommt nach draußen', () => {
  const fett = schema.marks.strong.create()
  const p = schema.nodes.paragraph.create(null, [schema.text('Benzylamin ', [fett]), schema.text('und DIPEA')])
  assert.equal(blockAlsMarkdown(p), '**Benzylamin** und DIPEA')
})

test('Maskiert nur, was nötig ist', () => {
  const p = (t: string) => blockAlsMarkdown(schema.nodes.paragraph.create(null, schema.text(t)))
  assert.equal(p('Amin [178.24; 1.05] = 0.5 mmol'), 'Amin [178.24; 1.05] = 0.5 mmol')
  assert.equal(p('90 min* gerührt'), '90 min\\* gerührt')
  assert.equal(p('5 * 3'), '5 * 3')
  assert.equal(p('1. Fraktion'), '1\\. Fraktion')
  assert.equal(p('<5 mg'), '<5 mg')
  assert.equal(p('a<b>c'), 'a\\<b>c')
  assert.equal(p('Fmoc_Lys und _x_'), 'Fmoc_Lys und \\_x\\_')
  // nach einem Umbruch ist die neue Zeile ein Zeilenanfang
  const mitUmbruch = schema.nodes.paragraph.create(null, [schema.text('Text'), schema.nodes.hard_break.create(), schema.text('- kein Punkt')])
  assert.equal(blockAlsMarkdown(mitUmbruch), 'Text\n\\- kein Punkt')
  assert.equal(p('weit weg'), 'weit&emsp;weg')
})

test('Neue Liste, Foto, Tabelle und Verweis werden wie in Obsidian geschrieben', () => {
  const { bullet_list, list_item, paragraph, bild, table, table_row, table_header, table_cell, verweis, hard_break } = schema.nodes
  const liste = bullet_list.create(null, [
    list_item.create(null, paragraph.create(null, [schema.text('eins'), hard_break.create(), schema.text('Folgezeile')])),
    list_item.create(null, paragraph.create(null, schema.text('+ 2 eq. Base')))
  ])
  assert.equal(blockAlsMarkdown(liste), '- eins\nFolgezeile\n- + 2 eq. Base')
  assert.equal(blockAlsMarkdown(paragraph.create(null, bild.create({ name: 'a.png', breite: 320 }))), '![[a.png|320]]')
  assert.equal(blockAlsMarkdown(paragraph.create(null, verweis.create({ ziel: 'Laborbuch/ST201/ST201', anzeige: 'ST201' }))), '[[Laborbuch/ST201/ST201|ST201]]')
  const t = table.create(null, [
    table_row.create(null, [table_header.create(null, schema.text('A')), table_header.create(null, schema.text('B|C'))]),
    table_row.create(null, [table_cell.create(null, schema.text('1')), table_cell.create()])
  ])
  assert.equal(blockAlsMarkdown(t), '| A | B\\|C |\n|---|---|\n| 1 |  |')
  // und beim Lesen kommt dasselbe heraus
  for (const k of [liste, t]) assert.ok(ladeText(blockAlsMarkdown(k)).doc.firstChild!.eq(k))
})

test('Leere Beschreibung und neuer Text ohne Vorlage', () => {
  const g = ladeText('')
  assert.equal(schreibeText(g.doc, g), '')
  let st = EditorState.create({ doc: g.doc })
  st = st.apply(st.tr.setSelection(TextSelection.create(st.doc, 1)).insertText('Erste Zeile'))
  assert.equal(schreibeText(st.doc, g), 'Erste Zeile')
})

test('Was der Editor nicht darstellen kann, bleibt als Markdown-Block erhalten', () => {
  const text = 'Absatz\n\n<div class="x">eigenes HTML</div>\n\nnoch ein Absatz'
  const g = ladeText(text)
  assert.deepEqual(
    g.bloecke.map((b) => b.knoten.type.name),
    ['paragraph', 'roh', 'paragraph']
  )
  assert.equal(schreibeText(g.doc, g), text)
  assert.equal(blockAlsMarkdown(g.bloecke[1].knoten), '<div class="x">eigenes HTML</div>')
})

test('Schriftfarbe: als <span style="color:…"> wie in Obsidian, außen um fett', () => {
  const rot = schema.marks.farbe.create({ farbe: '#c62828' })
  const fett = schema.marks.strong.create()
  const p = schema.nodes.paragraph.create(null, [
    schema.text('Stufe 1: '),
    schema.text('Bocylierung', [rot, fett]),
    schema.text(' (wie ST201)', [rot]),
    schema.text(' danach')
  ])
  const md = blockAlsMarkdown(p)
  assert.equal(md, 'Stufe 1: <span style="color:#c62828">**Bocylierung** (wie ST201)</span> danach')
  // beim Lesen kommt dasselbe heraus, als Text und nicht als Markdown-Block
  const g = ladeText(md)
  assert.equal(g.bloecke[0].knoten.type.name, 'paragraph')
  assert.ok(g.doc.firstChild!.eq(p))
  assert.equal(schreibeText(g.doc, g), md)
  // Farbe mitten im Wort und in einer Überschrift
  const h = '### Ergebnis: <span style="color:#2e7d32">sauber</span>'
  assert.equal(ladeText(h).bloecke[0].knoten.type.name, 'heading')
  const wort = 'H<span style="color:#1565c0">**2**</span>O'
  assert.equal(blockAlsMarkdown(ladeText(wort).doc.firstChild!), wort)
})

test('Schriftfarbe in anderer Schreibweise oder fremdes <span> bleibt wörtlich', () => {
  for (const text of ['<span style="color: red">rot</span>', '<span class="x">a</span>', 'a</span>']) {
    const g = ladeText(text)
    assert.equal(schreibeText(g.doc, g), text)
    let farbig = false
    g.doc.descendants((n) => {
      if (n.marks.some((m) => m.type === schema.marks.farbe)) farbig = true
    })
    assert.equal(farbig, false, text)
  }
})
