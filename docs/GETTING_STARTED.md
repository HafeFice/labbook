# Getting started

*Draft, 17 November 2026. Written for a future public release; not yet reviewed by the project owner. German version:
[ANLEITUNG.md](ANLEITUNG.md).*

Laborbuch is an electronic lab notebook for synthetic chemistry on Windows. Each experiment is one entry with a
reaction scheme, a stoichiometry table that calculates amounts, a free-text description, linked measurement data
(NMR, LC-MS), images and literature. Entries are plain files in a folder you choose, so they stay readable without the
app.

An AI assistant (Claude, by Anthropic) can be connected. It is optional. Everything else works without it.

## Requirements

| | |
|---|---|
| Operating system | Windows 10 or 11, 64 bit. macOS and Linux are not supported. |
| Disk space | About 450 MB for the app. |
| Rights | No administrator rights are needed; the app installs per user. |
| Optional programs | See [Optional programs](#optional-programs). |

## Installation

1. Download `Laborbuch-Setup-<version>.exe` from the [releases](https://github.com/HafeFice/labbook/releases) and run
   it. It installs for the current user and starts the app.
2. On the first start a setup assistant opens. Its first step is the language (German or English).

The installer is currently not code-signed. Windows may show a SmartScreen warning; choose "More info" and "Run
anyway".

## The setup assistant

The assistant has seven steps. Every step except the lab book folder can be skipped and done later in the setup
dialog (gear icon at the bottom left).

| Step | What happens |
|---|---|
| Language | German or English. Can be changed later. |
| Your lab book | Choose where the entries are stored. "Create new lab book" uses `Documents\Laborbuch`. Choose a folder inside OneDrive, Nextcloud or a similar sync folder if you want the same lab book on several computers. Then enter your name and a prefix for entry numbers (for example `AB` gives `AB001`). |
| Your projects | Projects are the folders in the left sidebar. Give each a name and a colour. More can be added later. |
| Measurement data | Add the folders that contain your NMR and MS data. The app only reads there. It finds the measurements of an entry by name: everything whose name starts with the entry number. |
| Programs | Shows which optional programs were found on this computer and what is missing without them. |
| Claude | Optional. Installs Claude Code and signs in with your own Claude account. |
| Done | A summary of what is set up. |

The setup (gear at the bottom left) has further items, for example the **inventory lists**: "Add list …" picks an
Excel (`.xlsx`) or CSV list of your chemical stock. The app suggests the header row and the columns (name, CAS,
molecular formula, amount, unit, storage location, purity, manufacturer, hazard symbols), shows the first rows and a
sample of the substances it reads. Afterwards it suggests storage location and amount when you type a substance. The
list is only read. Save older `.xls` files as `.xlsx` in Excel first.

![Assigning the columns of an inventory list (German interface)](bilder/bestandsliste.png)

An empty lab book offers "Show an example entry". The example is an invented amide coupling; it does not use one of
your entry numbers and can be deleted with a right-click.

## Optional programs

| Program | Used for | Without it |
|---|---|---|
| Claude Code (Anthropic, paid account) | The chat on the right: Claude reads entries, checks calculations, fills in rows on request, evaluates NMR and LC-MS. | No chat. Everything else works. |
| Python 3 with `numpy`, `scipy`, `matplotlib`, `rainbow-api`, `fisher-py` | The evaluation figures Claude produces (NMR figure, LC-MS traces). The setup can install the packages. | The built-in NMR window and previews still work; Claude cannot produce evaluation figures. |
| ChemDraw | Reaction schemes drawn from SMILES, opening structures in ChemDraw. | Structures and schemes are drawn in the built-in editor (Ketcher); a double-click opens them there. |
| MestReNova | Opening NMR data in MestReNova. | NMR data open in the built-in NMR window. |
| ProteoWizard (free) | Converting vendor MS formats to mzML. | Only the formats the app reads itself (see below). |

## Where your data lives

- **Entries**: `<your folder>\Laborbuch\<number>\<number>.md` plus a `Dateien` subfolder with images, schemes and
  structure files. The `.md` file has a YAML header (stoichiometry, products) and Markdown text; the fields are
  described in [DATA_FORMAT.md](DATA_FORMAT.md).
- **Lab book settings** (name, projects and colours, raw data folders, LC-MS delay): `<your folder>\Laborbuch\einstellungen.json`.
  They apply on every computer that uses this lab book.
- **Notebook pages**: `<your folder>\Laborbuch\_Notizbuch\`, in the JSON Canvas format.
- **Measurement data**: stays where it is. Entries only store the relative path.
- **Deleted entries and images**: moved to `Laborbuch\_Papierkorb`, not erased. Right after deleting an entry, "Undo" at
  the bottom brings it back.
- **Daily backup**: a copy on this computer, outside the synced folder. The last 14 days, 8 weeks and 12 months are
  kept. Right-click an entry to restore an earlier version.

The lab book folder can be shared between computers with any file sync. If two computers change the same entry, the
app merges changes field by field and reports conflicts it cannot merge.

## Measurement formats

"Read" means the app can show or evaluate the measurement itself. Every other file is still found by its name, linked
to the entry and opened with the program Windows knows for it.

| Kind | Format | Status |
|---|---|---|
| NMR | Bruker TopSpin (folder or ZIP; 1D raw and processed, 2D) | read |
| NMR | Varian/Agilent VnmrJ (folder with `fid` and `procpar`) | read, 1D; of an arrayed experiment the first trace |
| NMR | JEOL Delta (`.jdf`) | read, 1D FID |
| NMR | JCAMP-DX (`.jdx`, `.dx`), FID or processed spectrum | read, 1D |
| LC-MS | Agilent ChemStation (`.D`, also in a ZIP): UV and MS | read |
| MS | Thermo (`.raw` file): MS only | read, needs `fisher-py` |
| MS | mzML, mzXML: MS1 scans | read; UV traces from diode-array spectra are tested with synthetic files only |
| MS | Waters, SCIEX, Bruker, Shimadzu, Agilent MassHunter | converted with ProteoWizard if installed; not yet tested with real vendor data |
| NMR | Magritek Spinsolve, nmrML, processed JEOL spectra, 2D from JCAMP-DX | not read; export as JCAMP-DX |

For a JCAMP-DX file that contains only a processed spectrum, the app calculates an FID from it so that integration and
peak picking work. The title of the measurement says so.

If the signals of a measurement from another vendor appear mirrored (for example the solvent at the wrong position),
the NMR window offers "Mirror spectrum" on the "Processing" tab, under the "Reset" button (arrow below it). It is shown only for formats other
than Bruker.

The delay between the UV detector and the MS of your LC-MS system is set in the setup dialog ("LC-MS system", in
minutes). Without a value the app uses 0.045 min for Agilent `.D` and 0 for mzML. Each LC-MS evaluation also reports
an estimate from the measurement itself; it scatters by about 0.01 min and is a hint, not a calibration.

## Language

The interface is German or English (setup dialog, first row). File and folder names inside the lab book are German
(`Laborbuch`, `Dateien`, `_Papierkorb`); they are part of the data format and are not translated.

## Updates

The installed app checks the latest release on GitHub at most once an hour. If it is newer, the app downloads the
installer in the background, checks its size and SHA-512 checksum, and then shows "Update x.y.z" at the bottom left;
one click installs it and restarts the app. No data from your lab book is sent. Switch it off in the setup (gear
icon, "Updates") if you prefer to install releases by hand. A lab can also share a folder with the installer and
`aktualisierung.json` (`npm run veroeffentlichen` with `LB_UPDATE_ORDNER`); the app looks there as well.

## Removing the app

Uninstall it from Windows settings. Your lab book folder is not touched.
