# Data format (version 2)

*Reference for the files the app reads and writes. Written 19 November 2026 from the German working document of the
project, without its history notes. Field names are German and part of the format; they are not translated. All
examples are invented.*

## Goals

1. An entry can hold several parallel runs of a reaction (A, B, C …), each with its own amounts and products.
2. For every stored value it is clear where it comes from: typed in by the user, measured, taken from a source, or
   entered by Claude.
3. Every entry stays readable as ordinary Markdown without the app.
4. Claude finds everything about an experiment in one file.

## Ground rules

- **Values are stored as typed**, as quoted text (`"13.50"`, `"25,8"`), so trailing zeros and the decimal comma are
  kept. The app reads both point and comma.
- **The unit is part of the field name** (`menge_mg`, `volumen_uL`), never of the value.
- **Calculated values are not stored.** Amounts, masses, volumes, equivalents, theoretical yield and yield in % are
  calculated when shown and appear in italics. If a stored value disagrees with the calculation, the app shows both;
  rounding to the stored digits counts as agreement (`"120"` µL against 120.1 µL calculated is no deviation).
- **Unknown fields are kept.** The app writes only the fields it changes and leaves the text below the header alone
  when only fields change.
- **Claude never changes values silently.** Everything Claude enters is marked (see [Provenance](#provenance-of-values));
  longer texts from Claude stand under `## Claude`.

## Files of an entry

```
Laborbuch/AB201/
  AB201.md      header (YAML) and text (Markdown)
  Dateien/      photos, screenshots, schemes, structure files (.cdx, .ket, .svg, .png)
```

Other files in the lab book folder:

| File or folder | Content |
|---|---|
| `Laborbuch/einstellungen.json` | Lab book settings: name, projects and colours, raw data folders, device values. Older lab books had them in `.obsidian/plugins/laborbuch/data.json`; that file is copied on first start and left in place. |
| `Laborbuch/reihenfolge.json` | Order of the entry list (drag and drop), shared by all computers |
| `Laborbuch/_Notizbuch/` | Notebook pages (JSON Canvas) |
| `Laborbuch/_Papierkorb/` | Deleted entries, images and runs; nothing is erased |
| `Laborbuch/_Vorlagen/Eintragsarten.json` | Own entry templates (selections of modules) |

## Header fields

### Head

| Field | Meaning |
|---|---|
| `format` | `2`. Without it the entry is in the older format, which the app reads and can convert (with a preview). |
| `typ` | `ansatz` |
| `nr` | Entry number, e.g. `AB201` |
| `nr_frueher` | Earlier numbers after renaming, e.g. `["AB200"]` (optional). Raw data and references under an earlier number are still found. Renaming also changes the folder, the file name, product IDs that start with the number, links under `daten` and the heading; file names under `Dateien/` stay. |
| `datum` | Day of the experiment, `YYYY-MM-DD` |
| `projekt` | Project name as in the project list |
| `titel` | Short title |
| `bedingungen` | Short text on conditions for the whole entry (optional) |
| `synthese` | `peptid` for a solid-phase peptide synthesis (see below); otherwise absent |
| `bausteine` | Modules shown and their order (see [Modules](#modules-bausteine)); absent means the default set of the entry type |
| `geltung` | Which modules are shared by all runs and which are per run (see [Shared or per run](#shared-or-per-run-geltung)) |
| `anordnung` | Order of all cards in the middle after the user moved one (see [Order](#order-of-cards-anordnung)) |
| `quelle_original` | Only for entries transferred from an older notebook: where from. Then all values count as transferred verbatim. |

### Runs: `ansaetze`

A list. A single run also stands in this list; the app shows tabs only with two or more.

| Field | Meaning |
|---|---|
| `id` | Letter of the run: `A`, `B`, … Product IDs and scheme files depend on it. |
| `name` | Own name of the tab instead of "Ansatz A" (optional) |
| `titel` | What distinguishes this run (optional), e.g. `in DMF` |
| `nummer` | Own number of the run, e.g. `AB201_1` (optional). Must start with the entry number not followed by a digit. Without it the run is `<nr>-<id>` (AB201-A) while there are several; a single run is named like the entry. Product IDs follow the run number. |
| `schema` | Image of the reaction scheme in `Dateien/` (optional) |
| `chemdraw` | ChemDraw file the scheme comes from, e.g. `Dateien/AB201-A_Schema.cdx` (optional). Saving in ChemDraw renews the image; editing in the built-in editor removes the field (the file stays). |
| `schema_marke` | Label in a circle at the left of the scheme, e.g. `"A"` (optional) |
| `schemata` | Further drawing fields below the scheme: `{ schema, chemdraw, marke }` each; files `AB201-A-2_Schema.svg`, `-3` … Only the first field feeds the table. |
| `claude_gezeichnet` | Scheme files of this run drawn by Claude (optional) |
| `stoffe` | Rows of the stoichiometry table (below) |
| `produkte` | Products (below) |
| `stufennamen` | Names of steps, key = step number: `{ "2": "Deprotection" }`. Without a name a step is "Stufe n". |
| `stufentexte` | Text per step (Markdown), key = step number |
| `stufenohnetext` | Steps shown without a text field: `{ "2": true }`; an existing text stays stored |
| `textfelder` | Free text fields without a step, keys `"1"`, `"2"` … |
| `aufbau` | Order of the reaction cards of this run after the user moved one: `schema:k`, `stoffe:n`, `text:n`, `tabelle`, `textfeld:k` |
| `varianten` | Per variant letter `name`, `titel`, optionally `von`, `herkunft`, `ansatz` (see variants below) |
| `beschreibung` | Description of this run (Markdown), from the second run on; the first run's description is the text of the note. More per-run fields under [Shared or per run](#shared-or-per-run-geltung). |
| `von` | `claude` if Claude created the run |

### Stoichiometry rows: `stoffe`

| Field | Meaning |
|---|---|
| `name` | Name as the user writes it |
| `rolle` | `edukt` (starting material), `reagenz`, `katalysator`, `base`, `additiv`, `loesungsmittel` (solvent) |
| `bezug` | `true` for the reference substance (1 equiv.). Exactly one per run; at most one more per further step or variant. |
| `quelle` | Product ID of an earlier entry this substance comes from, e.g. `AB189-A`; links entries in the synthesis tree and the stock calculation |
| `cas` | CAS number (optional); used to look up the storage location in inventory lists (looked up each time, not stored) |
| `smiles` | Structure (optional) |
| `mw` | Molar mass in g/mol |
| `dichte` | Density in g/mL; for goods with a content, the density of the goods |
| `gehalt_prozent` | Content of the goods in %, e.g. `"60"` for NaH (60 % in mineral oil). Mass and volume then refer to the goods, amount and equivalents to the pure substance. Empty means pure. |
| `konz_M` | Concentration in mol/L (solutions, solvents) |
| `aequiv` | Equivalents |
| `menge_mg` / `menge_g` | Mass used |
| `volumen_uL` / `volumen_mL` | Volume used |
| `stoffmenge_umol` / `stoffmenge_mmol` / `stoffmenge_mol` | Only if noted that way; otherwise calculated |
| `stufe` | Step within the same run: `2`, `3` …; without it step 1. A step can have its own reference substance (`bezug: true` in one of its rows, usually the product of the step before with `quelle`); otherwise its equivalents refer to the run's reference. |
| `variante` | Screening variant letter, e.g. `"B"`. Rows without `variante` are the common mixture for every variant. A variant with its own `bezug: true` row calculates from that one. |
| `herkunft` | Only if a value was not typed by the user (see [Provenance](#provenance-of-values)) |
| `von`, `status`, `datum` | Only on rows entered by Claude |

**Equivalents are the reference.** For every substance except the reference substance the app stores `aequiv` (for
the solvent `konz_M`) and calculates mass, volume and amount from it and from the reference amount. A mass or volume
typed for such a substance is converted into equivalents precisely enough that the back-calculation gives the typed
number, and only the equivalents are stored. Changing the reference amount changes all amounts. As long as the
reference substance has no amount, a typed amount is stored as such.

**Units.** The unit is chosen in the column header (mg or g, µL or mL, µmol, mmol or mol); values are typed and stored
in that unit, each row keeps one amount field. A value stored in another unit is shown as stored, with its unit.

### Products: `produkte`

| Field | Meaning |
|---|---|
| `id` | Product ID: `AB201` for a single run, `AB201-A`, `AB201-B` for several; in a screening `AB201-<variant>`, an intermediate of an earlier step `AB201-<variant>1` |
| `variante` | Variant letter (see above) |
| `stufe` | Step the product comes from; yields refer to that step's reference substance if it has one |
| `name` | Name |
| `smiles` | Structure (optional) |
| `mw` | Molar mass in g/mol |
| `ausbeute_mg` / `ausbeute_g` | Isolated mass, weighed |
| `ausbeute_prozent` | Only if noted that way; otherwise calculated |
| `reinheit` | Text, e.g. `> 95 % (LCMS, 254 nm)` |
| `bild` | Structure image in `Dateien/` |
| `hinweis` | Short note |
| `nachgewogen` | Re-weighing for the stock: `{ datum: 2026-10-20, mg: "12.1" }` |
| `tfa` | Peptides only: number of TFA counter-ions if entered by hand; otherwise suggested from the sequence (free amino groups) |

### Peptide synthesis: `synthese: peptid` and `peptid`

An entry with `synthese: peptid` is an Fmoc solid-phase synthesis. Instead of `stoffe` a run has a field `peptid`; the
app calculates the amounts per coupling from it. On creation the standard conditions are written into the entry so
that calculated amounts do not change later.

| Field in `peptid` | Meaning |
|---|---|
| `sequenz` | One-letter code of the 20 proteinogenic amino acids, N → C |
| `bausteine` | Only deviations from the standard building block: `{ pos, name, mw, art }` with `art` `alt` (other protecting group; D-amino acids as `Fmoc-D-…`), `sonder` (e.g. Aib), `psi` (pseudoproline, with `bis`: second position) or `eigen` (own building block, molar mass from the certificate) |
| `doppelt` | Positions with double coupling, e.g. `[3, 4]` |
| `bedingungen` | Own coupling conditions per position: `{ pos, aequiv_as, aktivator, … }` |
| `massstab_umol`, `harz`, `beladung_mmol_g`, `loesungsmittel` | Scale, resin, loading, solvent |
| `aequiv_as`, `aktivator`, `aequiv_aktivator`, `additiv`, `aequiv_additiv`, `base`, `aequiv_base`, `konz_M` | Standard conditions of each coupling (`konz_M`: final concentration of the amino acid) |
| `feststoffvolumen`, `feststoff_dichte` | Subtract the volume of the solids when filling up |
| `n_terminus`, `c_terminus` | `frei` or `Ac`; `amid`, `saeure` or `hydrazid` (default from the resin) |
| `stellen` | Decimal places of the weighed amounts: `1` or `2`; default whole mg |
| `vorlage` | `stamm`: amounts from stock solutions (`stamm_as_M`, `stamm_aktivator_M`, `stamm_additiv_M`, `stamm_base_M` in mol/L or `pur`, `stamm_ueberschuss` in %); default: weigh per coupling |
| `checkliste` | Ticked steps: key `position:step` (`e1`, `e2` deprotection, `k1`, `k2` coupling, `c` capping; final `n:e1`, `n:e2`, `n:ac` acetylation, `n:ab` cleavage), value date and time |
| `herkunft` | What Claude set: `{ aequiv_as: claude, … }` |

The mass of the final peptide is calculated from the residues after TFA cleavage; acid-labile protecting groups are
removed, Ac, Acm, StBu, Cys(tBu), Dde, ivDde, Alloc, OAll and Met(O) stay. In the synthesis tree the peptide appears
in one-letter code with special building blocks in brackets: `Ac-AC[Aib]EF-NH2`.

### Linked raw data: `daten`

The app finds raw data automatically by entry number (file or folder names starting with the number, e.g. `AB201`,
`AB-201`, `AB 201`). `daten` holds only links someone confirmed, or data with another name or place.

| Field | Meaning |
|---|---|
| `art` | `NMR`, `LCMS`, `HRMS`, `IR`, `DC` (TLC), `Rechnung` (calculation files), `sonstiges` |
| `pfad` | Path relative to the raw data root, with `/`, e.g. `NMR/AB201-A_1H/10` |
| `zu` | Product ID or run, also several: `[AB201-A, AB201-B]` |
| `notiz` | Short note, e.g. `1H, CDCl3` |
| `verknuepft` | `person` or `claude` (older entries may have a person's name instead of `person`; read the same) |
| `datum` | When linked |

### Literature: `literatur`

| Field | Meaning |
|---|---|
| `titel` | Short citation, e.g. `Smith et al., J. Org. Chem. 2019, 84, 1234` |
| `doi` | DOI without prefix |
| `url` | Link, only if there is no DOI |
| `datei` | PDF relative to the raw data root, with `/` |
| `notiz` | What was taken from it |
| `verknuepft`, `datum` | As under `daten` |

At least one of `doi`, `url`, `datei`.

### Labelled images: `bilder`

The images of an entry are the files in `Dateien/` (without schemes and structure images). Labels, crop and rotation
are stored here; the image file stays unchanged. Only images with such information have a row.

```yaml
bilder:
  - datei: "Dateien/AB201_2026-10-25_143012.jpg"
    ansatz: B
    beschriftungen:
      - { x: 0.42, y: 0.18, text: "30 % EA in cHex" }
    ausschnitt: { x: 0.1, y: 0.05, b: 0.6, h: 0.8 }
    unterschrift: "TLC after 2 h"
```

| Field | Meaning |
|---|---|
| `datei` | Image relative to the entry folder |
| `ansatz` | Run letter the image belongs to (if images are per run); default the first run |
| `drehung` | Clockwise rotation 90, 180 or 270 |
| `beschriftungen[].x`, `.y` | Centre of the text relative to the rotated image, 0 to 1; outside 0…1 means next to the image |
| `beschriftungen[].text` | Text; line breaks, `<b>`, `<sup>`, `<sub>`; `&lt;`, `&gt;`, `&amp;` for these characters |
| `beschriftungen[].farbe`, `.kasten`, `.groesse` | Colour `#RRGGBB`, white box behind the text, text height relative to image width (default 0.035) |
| `unterschrift` | Caption below the image |
| `ausschnitt` | Visible part: top left `x`, `y`, width `b`, height `h` (0 to 1) |

`bildfolge` (header) lists all images in the order the user dragged them; without it images are ordered by file time.

## Modules: `bausteine`

`bausteine` lists the modules of an entry in order: `schema`, `stoffe` (stoichiometry table with products), `stufen`
(table with a text per step, text as its own card), `stufenkarte` (table, text and products of a step in one card),
`peptid`, `peptidplan` (weighing and checklist), `peptidprodukt` (product and properties), `material`, `ablauf`,
`stoppuhr`, `platte`, `beschreibung`, `bilder`, `daten`, `literatur`. `stoffe`, `stufen` and `stufenkarte` exclude
each other and show the same data.

`beschreibung`, `stoppuhr`, `literatur` and `material` can appear several times: further copies are `name:n` (n from
2) with their own fields `<field>_n`:

| Module | In `bausteine` | Fields of the copy |
|---|---|---|
| Description | `beschreibung:2` | `beschreibung_2` (Markdown) |
| Timer | `stoppuhr:2` | `stoppuhr_2`, `stoppuhren_2` |
| Literature | `literatur:2` | `literatur_2` |
| Material | `material:2` | `material_2` |

Removing a copy keeps its fields. Contents of the other modules:

- `material`: list of strings, e.g. `["Argon balloon", "Ice bath"]`.
- `stoppuhr`: `{ start: "2026-11-08T10:15:03+01:00", ende: "…", marken: [{ zeit, text }] }`; only clock times with
  time zone are stored, the elapsed time is calculated. Times changed by hand keep the recorded one next to it.
- `ablauf` and `platte` share a dilution series; their structure is defined in the source code and not yet described
  here.

## Shared or per run: `geltung`

`geltung: { "<module>": "je" | "alle" }`, keys as in `bausteine`. `je` = per run, `alle` = one content for all runs.
Defaults: description (with copies) and images per run; literature, timer and material for all. Switchable:
description, images, literature, timer, material and their copies. Always per run: the reaction and the peptide
modules. Always for all: data (linked to products), procedure and plate.

Where contents are stored: per run, the first run's content is in the header (its description is the text of the note)
and further runs' contents are on the run under the same field name (`ansaetze[i].stoppuhr`,
`ansaetze[i].literatur_2`, `ansaetze[i].beschreibung` …). For all runs only the header counts; what further runs had
stays stored on the run and returns when switching back. Images: per run via `bilder[].ansatz`; for all runs every
run shows all images.

```yaml
geltung:
  beschreibung: "alle"
  "beschreibung:2": "je"
  stoppuhr: "je"
ansaetze:
  - id: A
  - id: B
    stoppuhr: { start: "2026-11-18T09:12:00+01:00", marken: [] }
    beschreibung_2: |-
      Column: 25 g silica
```

## Order of cards: `anordnung`

Order of all cards in the middle, written once the user moved a card: modules by name (`beschreibung`, `bilder` …),
reaction cards with `r:` in front (`r:schema:1`, `r:stoffe:2`, `r:tabelle`, `r:textfeld:1`). Missing cards follow
their predecessor in the default order. Values are not affected. Moving table rows reorders `stoffe` or `produkte`
within one step.

## Provenance of values

| Origin | How to recognise it |
|---|---|
| Typed by the user | Default, no mark |
| Transferred verbatim | The entry has `quelle_original` |
| Measured | By meaning of the field: `ausbeute_mg`, `reinheit`, `nachgewogen` |
| From a source | `herkunft: { mw: etikett }` with `etikett` (label), `kataster` (inventory list), `rdkit` or `ketcher` (calculated locally), `literatur`, `stoffliste` (built-in substance list), `eintrag` (an earlier own entry) |
| Calculated by the app | Not stored, shown in italics |
| Entered by Claude | Row with `von: claude`, `status: uebernommen` and `datum`; a single changed value `herkunft: { aequiv: claude }`; a changed head field `herkunft: { datum: claude }` in the head; products and runs with `von: claude`; a stage text or text field Claude wrote in the batch's `herkunft` as `stufentext_2: claude` or `textfeld_1: claude` |

When the user changes a value or such a text by hand, the app removes its `herkunft`. Claude's tool `wert_setzen` replaces a value without `herkunft` (entered by the user) only with `ueberschreiben: true`. Older rows with `status: vorschlag` are
suggestions the user can accept or discard.

## The text below the header

Ordinary Markdown. The app assigns sections to fixed areas:

| Heading | Area in the app |
|---|---|
| `## Ansatz` | Below the stoichiometry table (verbatim tables from older notebooks) |
| `## Durchführung`, `## Ergebnis` and all others | Description |
| `## Analytik` | Data |
| `## Claude` | From Claude: each `###` heading is a card, followed by an italic line with kind, date and origin (kinds: evaluation, calculation, literature, image, suggestion, question) |
| `## Dateien` | Files |

## Example (invented)

```yaml
---
format: 2
typ: ansatz
nr: AB201
datum: 2026-10-14
projekt: Project A
titel: "Amide coupling of benzoic acid with benzylamine, DCM and DMF"
bedingungen: "EDC·HCl, HOBt, DIPEA, RT, overnight"
ansaetze:
  - id: A
    titel: "in DCM"
    schema: Dateien/AB201-A_Schema.svg
    stoffe:
      - name: Benzoic acid
        rolle: edukt
        bezug: true
        cas: "65-85-0"
        mw: "122.12"
        herkunft: { mw: rdkit }
        menge_mg: "122.1"
      - name: Benzylamine
        rolle: edukt
        mw: "107.16"
        dichte: "0.981"
        aequiv: "1.1"
      - name: "EDC·HCl"
        rolle: reagenz
        mw: "191.71"
        aequiv: "1.2"
        von: claude
        status: uebernommen
        datum: 2026-10-14
      - name: DCM
        rolle: loesungsmittel
        konz_M: "0.2"
    produkte:
      - id: AB201-A
        name: N-Benzylbenzamide
        mw: "211.26"
        ausbeute_mg: "183.8"
        reinheit: "> 95 % (LCMS, 254 nm)"
  - id: B
    titel: "in DMF"
    stoffe:
      - name: Benzoic acid
        rolle: edukt
        bezug: true
        mw: "122.12"
        menge_mg: "61.0"
      - name: Benzylamine
        rolle: edukt
        mw: "107.16"
        dichte: "0.981"
        aequiv: "1.1"
      - name: DMF
        rolle: loesungsmittel
        konz_M: "0.2"
    produkte:
      - id: AB201-B
        name: N-Benzylbenzamide
        mw: "211.26"
daten:
  - art: NMR
    pfad: "NMR/AB201-A_1H/10"
    zu: AB201-A
    notiz: "1H, CDCl3"
    verknuepft: claude
    datum: 2026-10-15
---

# AB201 · Amide coupling

## Durchführung

- Both runs in parallel, reagents added one after the other
- **TLC after 2 h:** A almost complete, B starting material left

## Claude

### Yield A
*Calculation · 15.10.2026 · from the weighed amounts*

183.8 mg / 211.26 g/mol = 0.870 mmol; reference 122.1 mg / 122.12 g/mol = 1.00 mmol; yield 87 %.
```

## Rules for writing (app and Claude)

1. Before writing, check that the file has not changed since it was read (other computer, file sync). If it has:
   read again, merge field by field, or ask.
2. Write to a temporary file first, then rename, so that a sync never uploads half a file.
3. Write only changed fields; leave unknown fields and the text unchanged.
4. Never write calculated values.
5. Claude writes only through the app's lab book tools, and everything is marked: rows, products and runs with
   `von: claude`, changed values with `herkunft: … claude`, cards under `## Claude`, links with
   `verknuepft: claude`. Values the user entered are changed or removed only on the user's request, and Claude says
   afterwards what was changed.
