// Erfundenes Beispiel aus LABORBUCH_DATENFORMAT.md (Abschnitt „Beispiel“), keine echten Labordaten.
export const BEISPIEL_KOPF = `format: 2
typ: ansatz
nr: ST201
datum: 2026-10-14
projekt: Projekt A
titel: "Amidkupplung Benzoesäure mit Benzylamin, DCM und DMF"
bedingungen: "EDC·HCl, HOBt, DIPEA, RT, über Nacht"
ansaetze:
  - id: A
    titel: "in DCM"
    schema: Dateien/ST201_Schema.png
    stoffe:
      - name: Benzoesäure
        rolle: edukt
        bezug: true
        cas: "65-85-0"
        mw: "122.12"
        herkunft: { mw: rdkit }
        menge_mg: "122.1"
      - name: Benzylamin
        rolle: edukt
        mw: "107.16"
        dichte: "0.981"
        aequiv: "1.1"
        volumen_uL: "120"
      - name: "EDC·HCl"
        rolle: reagenz
        mw: "191.71"
        aequiv: "1.2"
        von: claude
        status: uebernommen
        datum: 2026-10-14
    produkte:
      - id: ST201-A
        name: N-Benzylbenzamid
        mw: "211.26"
        ausbeute_mg: "183.8"
        reinheit: "> 95 % (LCMS, 254 nm)"
        bild: Dateien/ST201_Produkt.png
  - id: B
    titel: "in DMF"
    stoffe:
      - name: Benzoesäure
        rolle: edukt
        bezug: true
        mw: "122.12"
        menge_mg: "61.0"
      - name: DMF
        rolle: loesungsmittel
        konz_M: "0.2"
    produkte:
      - id: ST201-B
        name: N-Benzylbenzamid
        mw: "211.26"
daten:
  - art: NMR
    pfad: "NMR/ST201-A_1H/10"
    zu: ST201-A
    notiz: "1H, CDCl3"
    verknuepft: claude
    datum: 2026-10-15
  - art: LCMS
    pfad: "MS Data/ST201.D"
    zu: [ST201-A, ST201-B]
    verknuepft: basti
    datum: 2026-10-15
`

export const BEISPIEL_TEXT = `# ST201 · Amidkupplung Benzoesäure mit Benzylamin

## Durchführung

- Beide Ansätze parallel, Benzoesäure vorgelegt, Reagenzien nacheinander zugegeben
- **DC nach 2 h:** A fast vollständig, B noch Edukt

## Claude

### Ausbeute A
*Rechnung · 15.10.2026 · berechnet aus der Einwaage*
`

export const BEISPIEL_NOTIZ = `---\n${BEISPIEL_KOPF}---\n${BEISPIEL_TEXT}`
