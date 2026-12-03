// Englisch: Meldungen des Hauptprozesses und gemeinsame Prüfungen
// Schon in anderen Bereichen und hier mitbenutzt: 'Kein Laborbuch gefunden.', 'Den Eintrag gibt es nicht mehr.', 'Edukt',
// 'Produkt', 'Beschreibung', 'Ansatz {id}', 'Das Bild ließ sich nicht lesen.', 'Die Daten liegen nicht (mehr) an diesem Ort im Rohdaten-Ordner.'
export const hauptprozess: Record<string, string> = {
  // Fenster, Dialoge, Zwischenablage (index.ts)
  'In der Zwischenablage ist keine Struktur aus ChemDraw. In ChemDraw markieren und kopieren (Strg+C).':
    'There is no ChemDraw structure on the clipboard. Select it in ChemDraw and copy (Ctrl+C).',
  'Die Zwischenablage ließ sich nicht lesen: {grund}': 'Could not read the clipboard: {grund}',
  'Ungültige Anfrage.': 'Invalid request.',
  'Der Laborbuch-Ordner wurde nicht gefunden.': 'The lab book folder was not found.',
  'Ungültige Daten.': 'Invalid data.',
  'Kopieren ging nicht: {grund}': 'Copying failed: {grund}',
  'In der Zwischenablage ist kein Bild.': 'There is no image on the clipboard.',
  'Paper (PDF) wählen': 'Choose paper (PDF)',
  'Bitte ein PDF aus dem Rohdaten-Ordner wählen, sonst stimmt der Pfad auf einem anderen Rechner nicht.': 'Please choose a PDF from the raw data folder, otherwise the path will be wrong on another computer.',
  'Das PDF ist im Rohdaten-Ordner nicht zu finden.': 'The PDF cannot be found in the raw data folder.',
  'Kein Link.': 'No link.',
  'Der Pfad enthält " oder %, so lässt er sich nicht an {app} geben.': 'The path contains " or %, so it cannot be passed to {app}.',
  'Die ChemDraw-Datei gibt es nicht.': 'The ChemDraw file does not exist.',
  'Als Struktur zeichnen geht nur mit ChemDraw, nicht mit {app}.': 'Drawing as a structure only works with ChemDraw, not with {app}.',
  'ChemDraw ist auf diesem Rechner nicht zu finden. Bitte unter „Apps verbinden“ verbinden.':
    'ChemDraw was not found on this computer. Please connect it under “Connect apps”.',
  '{app} liest keine Agilent-Messungen (.D)': '{app} does not read Agilent measurements (.D)',
  '{app} liest keine {format}-Dateien': '{app} does not read {format} files',
  'Dateien zum Eintrag verknüpfen': 'Link files to entry',
  'Diese Dateiart öffnet die App nicht selbst; bitte im Explorer öffnen.': 'The app does not open this file type itself; please open it in Explorer.',
  'Unbekannte Datei.': 'Unknown file.',

  // Schreiben auf Anfrage der Oberfläche und von Claude (schreibzugriff.ts)
  'Der Eintrag wurde inzwischen geändert. Bitte neu laden und die Änderungen noch einmal eintragen.':
    'The entry has been changed in the meantime. Please reload and enter the changes again.',
  'Der Eintrag ließ sich nach dem Speichern nicht lesen.': 'Could not read the entry after saving.',
  '{name} gibt es schon.': '{name} already exists.',
  'Die Vorlage gibt es nicht mehr.': 'The template no longer exists.',
  'Nur Einträge im Datenformat 2 lassen sich als Vorlage nehmen.': 'Only entries in data format 2 can be used as a template.',
  'Den Eintrag gibt es nicht.': 'This entry does not exist.',
  'Der Eintrag wurde seit der Vorschau geändert. Bitte die Vorschau neu öffnen.': 'The entry has been changed since the preview. Please open the preview again.',
  'Der Eintrag ließ sich nach dem Umstellen nicht lesen.': 'Could not read the entry after converting.',
  'Im Papierkorb liegt schon ein Ordner mit diesem Namen. Bitte gleich noch einmal.':
    'There is already a folder with this name in the trash. Please try again in a moment.',
  'Ein Programm hat noch eine Datei aus dem Eintrag offen (z. B. ChemDraw). Bitte schließen und noch einmal.':
    'A program still has a file from the entry open (e.g. ChemDraw). Please close it and try again.',
  'Die Nummer darf Buchstaben, Ziffern, _ - und . enthalten, ohne Leerzeichen, z. B. ST201.':
    'The number may contain letters, digits, _ - and ., without spaces, e.g. ST201.',
  'Der Eintrag wurde inzwischen geändert. Bitte noch einmal versuchen.': 'The entry has been changed in the meantime. Please try again.',
  'Nur Einträge im Datenformat 2 lassen sich umbenennen.': 'Only entries in data format 2 can be renamed.',
  '{nr} ist schon die Nummer.': '{nr} is already the number.',
  'Die Datei ist größer als 50 MB.': 'The file is larger than 50 MB.',
  'Nur Bilder und PDF lassen sich hier ablegen.': 'Only images and PDF can be added here.',
  'Kein freier Dateiname gefunden.': 'No free file name found.',
  'Die Struktur ist größer als 20 MB.': 'The structure is larger than 20 MB.',
  'ChemDraw hat kein gültiges Bild geliefert.': 'ChemDraw did not return a valid image.',
  'Die Struktur ließ sich nicht einfügen: {grund}': 'Could not insert the structure: {grund}',
  'Die Struktur ließ sich nicht kopieren: {grund}': 'Could not copy the structure: {grund}',
  'Zu diesem Bild gibt es keine ChemDraw-Datei.': 'There is no ChemDraw file for this image.',
  'Das Bild ließ sich nicht neu zeichnen: {grund}': 'Could not redraw the image: {grund}',
  'Die Auswertung ist größer als 1 MB.': 'The analysis is larger than 1 MB.',
  'Die Auswertung wurde inzwischen anderswo gespeichert (anderer Rechner). Bitte das Fenster schließen und neu öffnen.':
    'The analysis has been saved elsewhere in the meantime (other computer). Please close the window and open it again.',
  'Die Notiz gehört zu einem anderen Eintrag.': 'The note belongs to another entry.',
  'Die Notiz ist zu lang (über 64 KB).': 'The note is too long (over 64 KB).',
  'Dateien mit {endung} werden hier nicht abgelegt (nur Bilder, PDF und Strukturdateien).':
    'Files with {endung} are not added here (only images, PDF and structure files).',
  'dieser Endung': 'this extension',
  'Das ist keine Datei.': 'This is not a file.',
  'Dieses Dateiformat wird hier nicht gelesen.': 'This file format is not read here.',
  'Datei nicht gefunden.': 'File not found.',
  'Die Datei ist zu groß.': 'The file is too large.',
  'Kein Bild.': 'Not an image.',
  'Bild nicht gefunden.': 'Image not found.',
  'Das Bild ist größer als 50 MB.': 'The image is larger than 50 MB.',
  'Das Schema ist kein gültiges KET.': 'The scheme is not valid KET.',
  'Das Schema wurde inzwischen anderswo geändert. Bitte den Zeichner schließen und neu öffnen.':
    'The scheme has been changed elsewhere in the meantime. Please close the drawing editor and open it again.',
  'Bitte einen Namen mit höchstens 40 Zeichen angeben, ohne Zeichen wie < > # * oder Klammern.':
    'Please enter a name with at most 40 characters, without characters such as < > # * or brackets.',
  'Bitte einen Namen mit höchstens 40 Zeichen angeben.': 'Please enter a name with at most 40 characters.',
  'Die Farbe braucht die Form #RRGGBB.': 'The color needs the form #RRGGBB.',
  'Das Projekt {name} gibt es schon.': 'The project {name} already exists.',
  'Das Projekt {name} gibt es nicht (mehr).': 'The project {name} does not exist (anymore).',
  'Zu {name} gehört noch ein Eintrag ({nummern}). Erst einem anderen Projekt zuordnen.':
    '{name} still has one entry ({nummern}). Assign it to another project first.',
  'Zu {name} gehören noch {anzahl} Einträge ({nummern}). Erst einem anderen Projekt zuordnen.':
    '{name} still has {anzahl} entries ({nummern}). Assign them to another project first.',

  // Kopf einer Notiz ändern (kopfAendern.ts)
  'Die Notiz hat keinen Kopfbereich (--- in der ersten Zeile).': 'The note has no header (--- in the first line).',
  'Der Kopfbereich ist nicht mit --- abgeschlossen.': 'The header is not closed with ---.',
  'Der Kopfbereich ist kein gültiges YAML: {fehler}': 'The header is not valid YAML: {fehler}',
  'Der Kopfbereich enthält keine Felder.': 'The header contains no fields.',
  'Diese Listenschreibweise wird beim Ändern nicht unterstützt.': 'This list notation is not supported when editing.',
  'Leerer Pfad.': 'Empty path.',
  'In einer Liste braucht der Pfad eine Zahl, nicht "{teil}".': 'In a list the path needs a number, not "{teil}".',
  'Die Liste {liste} gibt es nicht.': 'The list {liste} does not exist.',
  'Zeile {zeile} gibt es in {liste} nicht.': 'Row {zeile} does not exist in {liste}.',
  '{pfad} lässt sich nicht setzen.': '{pfad} cannot be set.',
  '{pfad} lässt sich nicht entfernen.': '{pfad} cannot be removed.',
  '{pfad} ist keine Liste.': '{pfad} is not a list.',
  'Das Feld {feld} wird hier nicht geändert.': 'The field {feld} is not changed here.',
  'Die Änderung ergab nicht die erwarteten Werte. Es wurde nichts geschrieben.': 'The change did not give the expected values. Nothing was written.',

  // Umbenennen (umbenennen.ts)
  '{name} liegt im Weg.': '{name} is in the way.',
  'Windows hat den Ordner nicht freigegeben, vermutlich ist eine Datei darin noch geöffnet (z. B. in ChemDraw, im Explorer oder in Obsidian). Bitte schließen und noch einmal versuchen.':
    'Windows did not release the folder; a file in it is probably still open (e.g. in ChemDraw, Explorer or Obsidian). Please close it and try again.',
  'Nicht umbenannt. {grund}': 'Not renamed. {grund}',
  'Umbenennen abgebrochen und nicht ganz zurückgenommen, bitte den Ordner Laborbuch\\{alt} bzw. {neu} ansehen. {grund}':
    'Renaming stopped and not fully undone, please check the folder Laborbuch\\{alt} or {neu}. {grund}',

  // Umstellen auf Format 2 (main/umstellen.ts, shared/umstellen.ts)
  'Der Eintrag ist schon im Format 2.': 'The entry is already in format 2.',
  'Unbekanntes Format {format}. Umgestellt wird nur das alte Format ohne Feld format.':
    'Unknown format {format}. Only the old format without a format field is converted.',
  'Der Eintrag hat schon ein Feld ansaetze, aber kein format: 2. Bitte von Hand prüfen.':
    'The entry already has an ansaetze field but no format: 2. Please check by hand.',
  'Fehler: {meldung}': 'Error: {meldung}',
  'Hinweis: {meldung}': 'Note: {meldung}',
  '{name} nach der Reihenfolge Ansatz {ansatz} zugeordnet.': '{name} assigned to Run {ansatz} by order.',
  'Edukt {n}': 'Starting material {n}',
  '{name} ließ sich keinem Ansatz sicher zuordnen und steht in Ansatz {ansatz}.':
    '{name} could not be assigned to a run with certainty and is in Run {ansatz}.',
  '{name}: Bezugssubstanz, weil die Tabelle dort 1,0 eq. angibt.': '{name}: reference substance, because the table gives 1.0 eq. there.',
  '{name}: Bezugssubstanz, weil es das einzige Edukt ist.': '{name}: reference substance, because it is the only starting material.',
  '{name} (Ansatz {ansatz}) aus der Tabelle als Base übernommen; Rolle bitte prüfen.':
    '{name} (Run {ansatz}) taken from the table as base; please check the role.',
  '{name} (Ansatz {ansatz}) aus der Tabelle als Edukt übernommen; Rolle bitte prüfen.':
    '{name} (Run {ansatz}) taken from the table as starting material; please check the role.',
  '{name} (Ansatz {ansatz}) aus der Tabelle als Reagenz übernommen; Rolle bitte prüfen.':
    '{name} (Run {ansatz}) taken from the table as reagent; please check the role.',
  'Produkt {id} steht in Ansatz {ansatz}.': 'Product {id} is in Run {ansatz}.',
  'Ansatz {id}: keine Bezugssubstanz erkennbar. Nach dem Umstellen über den Kreis vor dem Namen setzen.':
    'Run {id}: no reference substance recognizable. After converting, set it with the circle in front of the name.',

  // Neuer Eintrag (neuerEintrag.ts)
  'Die Nummer darf Buchstaben, Ziffern, _ - und . enthalten, ohne Leerzeichen, z. B. ST201 oder TEST.':
    'The number may contain letters, digits, _ - and ., without spaces, e.g. ST201 or TEST.',
  'Das Datum braucht die Form JJJJ-MM-TT.': 'The date needs the form YYYY-MM-DD.',
  'Bitte ein Projekt wählen.': 'Please choose a project.',

  // Volltextsuche: wo die Fundstelle liegt (volltext.ts)
  Kopf: 'Header',
  'aus {quelle}': 'from {quelle}',
  'Stoff in {ansatz}': 'Substance in {ansatz}',
  Stoff: 'Substance',

  // Sicheres Schreiben und Speichern (sicherSchreiben.ts, eintragSpeichern.ts)
  '{name} wurde seit dem Laden geändert (anderer Rechner oder ein anderes Programm).': '{name} has been changed since loading (another computer or another program).',
  '{name} gibt es nicht mehr.': '{name} no longer exists.',
  '{name} ist gerade in einem anderen Programm offen. Nichts geändert, bitte gleich noch einmal speichern.':
    '{name} is open in another program right now. Nothing changed, please save again in a moment.',
  'Dieser Eintrag ist noch im alten Format. Er lässt sich erst nach der Umstellung auf Format 2 bearbeiten.':
    'This entry is still in the old format. It can only be edited after converting to format 2.',
  'Der Eintrag ist inzwischen nicht mehr im Format 2. Nichts geschrieben.': 'The entry is no longer in format 2. Nothing written.',

  // Prüfung gegen das Datenformat (shared/pruefeEintrag.ts); Feldnamen und Werte des Formats bleiben deutsch
  'Eintrag im alten Format, wird nur gelesen.': 'Entry in the old format, read only.',
  'Nummer fehlt.': 'Number missing.',
  'Datum fehlt oder hat nicht die Form JJJJ-MM-TT.': 'Date missing or not in the form YYYY-MM-DD.',
  'Kein Projekt eingetragen.': 'No project entered.',
  'Keine Ansätze (ansaetze) eingetragen.': 'No runs (ansaetze) entered.',
  'Ein Ansatz braucht einen Buchstaben als id (A, B, …).': 'A run needs a letter as id (A, B, …).',
  'Ansatz {id} gibt es zweimal.': 'Run {id} exists twice.',
  'Keine Bezugssubstanz (bezug: true).': 'No reference substance (bezug: true).',
  'Mehr als eine Bezugssubstanz.': 'More than one reference substance.',
  'Zeile ist leer.': 'Row is empty.',
  'Zeile {n} hat noch keinen Namen.': 'Row {n} has no name yet.',
  'Unbekannte Rolle "{rolle}".': 'Unknown role "{rolle}".',
  '"{wert}" ist keine Zahl.': '"{wert}" is not a number.',
  '{name} steht in der Beschreibung oder unter Daten; dort zuerst herausnehmen.': '{name} is used in the description or under data; take it out there first.',
  'Das Bild gibt es nicht mehr.': 'The image no longer exists.',
  '{name} ist kein Bild unter Dateien.': '{name} is not an image under Files.',
  'Die neue Fassung braucht dieselbe Endung wie {name}.': 'The new version needs the same file extension as {name}.',
  '{name} gibt es unter Dateien nicht.': '{name} does not exist under Files.',
  'Das ist schon {name} selbst.': 'That already is {name} itself.',
  'Das geht nur in der installierten App.': 'This only works in the installed app.',
  'Die Verknüpfung ließ sich nicht anlegen.': 'The shortcut could not be created.',
  'Ein Programm hat das Bild noch offen. Bitte schließen und noch einmal.': 'A program still has the image open. Please close it and try again.',
  'Gehalt muss über 0 und höchstens 100 % sein.': 'Purity must be above 0 and at most 100 %.',
  'stufe sollte eine ganze Zahl ab 1 sein.': 'stufe should be a whole number from 1.',
  'Masse steht in mg und in g.': 'Mass is given in mg and in g.',
  'Volumen steht in µL und in mL.': 'Volume is given in µL and in mL.',
  'Zeile von Claude braucht status vorschlag oder uebernommen.': 'Row from Claude needs status vorschlag or uebernommen.',
  'Zeile von Claude braucht ein Datum.': 'Row from Claude needs a date.',
  'Produkt ohne ID': 'Product without ID',
  'Produkt-ID {id} doppelt': 'Product ID {id} duplicated',
  'nachgewogen braucht { datum: JJJJ-MM-TT, mg: "…" }.': 'nachgewogen needs { datum: YYYY-MM-DD, mg: "…" }.',
  'Unbekannte Art "{art}".': 'Unknown type "{art}".',
  'Kein Pfad.': 'No path.',
  'Pfad ab dem Rohdaten-Ordner mit / angeben, damit er auf jedem Rechner stimmt.': 'Give the path from the raw data folder with /, so it is correct on every computer.',
  '"{z}" ist weder Produkt noch Ansatz dieses Eintrags.': '"{z}" is neither a product nor a run of this entry.',
  'herkunft braucht die Form { feld: quelle }.': 'herkunft needs the form { feld: quelle }.',
  'Unbekannte Herkunft "{quelle}".': 'Unknown source "{quelle}".',
  'Nicht erlaubt.': 'Not allowed.',
  'Schreib kurz, was dir aufgefallen ist, oder schick das Bild mit.': 'Briefly write what you noticed, or include the image.',
  'Der Text ist zu lang.': 'The text is too long.',
  'Den Ordner für Rückmeldungen gibt es nicht mehr.': 'The feedback folder no longer exists.',
  'Die Rückmeldung ließ sich nicht ablegen: {fehler}': 'Could not save the feedback: {fehler}',
  'Höchstens {n} Bilder.': 'At most {n} images.',
  // Sicherung (08.11.2026)
  'Den Eintrag {ordner} gibt es nicht mehr; gelöschte Einträge liegen im Papierkorb.': 'The entry {ordner} no longer exists; deleted entries are in the bin.',
  'Den Stand vom {tag} gibt es nicht.': 'There is no backup from {tag}.',
  'Im Laborbuch-Ordner gibt es keinen Ordner Laborbuch.': 'The lab book folder has no folder named Laborbuch.',
  'Im Stand vom {tag} gibt es {ordner} nicht.': 'The backup from {tag} does not contain {ordner}.',
  'Ungültiges Datum.': 'Invalid date.',
  'Bitte einen ganzen Pfad wählen.': 'Please choose a full path.',
  'Der Ordner liegt im Laborbuch-Ordner; die Sicherung muss außerhalb liegen.': 'The folder is inside the lab book folder; the backup must be outside it.',
  'Der Ordner liegt in einem Cloud-Ordner; die Sicherung soll außerhalb liegen (z. B. auf einer externen Platte).': 'The folder is inside a cloud folder; the backup should be outside it (for example on an external drive).',
  'Externe Platte: {fehler}': 'External drive: {fehler}',
  'Ordner für die zweite Sicherung (externe Platte)': 'Folder for the second backup (external drive)',
  'Bitte einen Ordner auf einem Laufwerk wählen, keinen Netzwerkpfad.': 'Please choose a folder on a drive, not a network path.',
  'Der Ordner liegt bei der lokalen Sicherung; bitte eine andere Platte wählen.': 'The folder is part of the local backup; please choose another drive.',
  'Verknüpfung (Junction) übersprungen': 'link (junction) skipped',
  'Das Laborbuch wurde gewechselt; die Sicherung gilt nach dem Neustart.': 'The lab book was changed; the backup applies after restarting.',
  'Eine andere Sicherung läuft gerade (zweites App-Fenster?).': 'Another backup is running (second app window?).',
  'Ohne Laborbuch gibt es nichts zu sichern.': 'Without a lab book there is nothing to back up.',
  'Unter {platte} steckt eine andere Platte oder der Sicherungsordner fehlt; die zweite Sicherung wurde übersprungen. Bitte die Platte in der Einrichtung neu wählen.': '{platte} is a different drive or the backup folder is missing; the second backup was skipped. Please choose the drive again in the setup.',
  '{n} Dateien oder Ordner nicht gesichert, z. B. {erste}': '{n} files or folders not backed up, e.g. {erste}',
  'Die Fassung in der Sicherung passt nicht mehr zur Liste; bitte „Ältere Fassung …“ neu öffnen.': 'The version in the backup no longer matches the list; please open “Earlier version …” again.',
  'Im Testlauf (LABORBUCH_VAULT) gibt es keine externe Platte.': 'Test runs (LABORBUCH_VAULT) have no external drive.',
  'Es gibt einen Stand mit einem Datum nach heute ({tag}); bitte die Uhr des Rechners prüfen.': 'There is a backup dated after today ({tag}); please check the computer’s clock.',
  'Heute gibt es schon 99 Stände.': 'There are already 99 backups today.',
  // Ansatz entfernen (10.11.2026)
  'Den Ansatz gibt es nicht mehr.': 'The batch no longer exists.',
  'Das ist der einzige Ansatz; ein Eintrag braucht mindestens einen.': 'This is the only batch; an entry needs at least one.',
  'Ansatz {name}, entfernt aus {nr} am {wann}': 'Batch {name}, removed from {nr} on {wann}',
  'Zum Zurückholen: den Block unter „Ansatz“ im Kopf der Notiz unter ansaetze wieder einfügen (die Angaben unter bilder ebenso), die Beschreibung in den Eintrag kopieren und die Bilder aus dem Papierkorb zurück nach Dateien schieben.':
    'To restore: paste the block under “Batch” back into the note header under ansaetze (and the details under bilder), copy the description into the entry and move the images from the bin back to Dateien.',
  '(keine)': '(none)',
  '{n} Bilder ließen sich nicht in den Papierkorb verschieben (in einem anderen Programm offen?): {namen}. Sie liegen weiter unter Dateien und gehören jetzt zum ersten Ansatz.':
    '{n} images could not be moved to the bin (open in another program?): {namen}. They are still under Dateien and now belong to the first batch.'
}
