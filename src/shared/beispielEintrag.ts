// Beispieleintrag für ein leeres Laborbuch (Vorschlag zum Onboarding vom 16.11.2026: nach dem Willkommensfenster
// landet ein neuer Nutzer sonst in einem leeren Fenster und sieht nicht, wie ein Eintrag aussieht). Eine erfundene,
// einfache Amidkupplung mit käuflichen Stoffen, ohne Bezug zu einem Projekt. Die Mengen sind erfunden und so im
// Eintrag benannt. Molmassen, Dichten und CAS-Nummern sind die der Stoffe.
// Die Nummer hat absichtlich keine Ziffer: so zählt der Eintrag weder beim Kürzel noch bei der nächsten Nummer mit
// (kuerzelAus, naechsteNummer in main/neuerEintrag.ts), der erste eigene Eintrag bekommt die erste Nummer.
export type BeispielSprache = 'de' | 'en'

export function beispielEintrag(sprache: BeispielSprache, mitSchema: boolean): { nr: string; projekt: string; farbe: string; titel: string; beschreibung: string; felder: (datum: string) => Record<string, unknown> } {
  const en = sprache === 'en'
  const nr = en ? 'EXAMPLE' : 'BEISPIEL'
  const projekt = en ? 'Example' : 'Beispiel'
  const titel = en ? 'Example: amide coupling to N-benzylbenzamide' : 'Beispiel: Amidkupplung zu N-Benzylbenzamid'
  const beschreibung = (
    en
      ? [
          'This entry is an example with invented amounts, to look at and try things out. Change anything you like; a right-click on the entry in the list deletes it.',
          '',
          '- Benzoic acid and HATU dissolved in DMF, DIPEA added, stirred for 5 min.',
          '- Benzylamine added dropwise, stirred for 2 h at rt (TLC: complete conversion).',
          '- Diluted with EtOAc, washed with 1 M HCl, sat. NaHCO₃ and brine, dried over Na₂SO₄, concentrated.',
          '- Colourless solid.'
        ]
      : [
          'Dieser Eintrag ist ein Beispiel mit erfundenen Mengen, zum Ansehen und Ausprobieren. Ändere, was du willst; ein Rechtsklick auf den Eintrag in der Liste löscht ihn.',
          '',
          '- Benzoesäure und HATU in DMF vorgelegt, DIPEA zugegeben, 5 min gerührt.',
          '- Benzylamin zugetropft, 2 h bei RT gerührt (DC: vollständiger Umsatz).',
          '- Mit EtOAc verdünnt, mit 1 M HCl, ges. NaHCO₃ und ges. NaCl gewaschen, über Na₂SO₄ getrocknet, eingeengt.',
          '- Farbloser Feststoff.'
        ]
  ).join('\n')
  const felder = (datum: string): Record<string, unknown> => ({
    format: 2,
    typ: 'ansatz',
    nr,
    datum,
    projekt,
    titel,
    bedingungen: '',
    ansaetze: [
      {
        id: 'A',
        stoffe: [
          { name: en ? 'Benzoic acid' : 'Benzoesäure', rolle: 'edukt', bezug: true, cas: '65-85-0', smiles: 'OC(=O)c1ccccc1', mw: '122.12', menge_mg: '122' },
          { name: en ? 'Benzylamine' : 'Benzylamin', rolle: 'edukt', cas: '100-46-9', smiles: 'NCc1ccccc1', mw: '107.15', dichte: '0.981', aequiv: '1.1' },
          { name: 'HATU', rolle: 'reagenz', cas: '148893-10-1', mw: '380.23', aequiv: '1.1' },
          { name: 'DIPEA', rolle: 'base', cas: '7087-68-5', mw: '129.24', dichte: '0.742', aequiv: '2.0' },
          { name: 'DMF', rolle: 'loesungsmittel', cas: '68-12-2', volumen_mL: '5' }
        ],
        produkte: [{ id: nr, name: en ? 'N-Benzylbenzamide' : 'N-Benzylbenzamid', smiles: 'O=C(NCc1ccccc1)c1ccccc1', mw: '211.26', ausbeute_mg: '190' }],
        ...(mitSchema ? { schema: `Dateien/${nr}-A_Schema.svg`, chemdraw: `Dateien/${nr}-A_Schema.cdx` } : {})
      }
    ]
  })
  return { nr, projekt, farbe: '#2F6FED', titel, beschreibung, felder }
}
