# Erste Schritte

*Entwurf vom 17.11.2026, deutsche Fassung von [GETTING_STARTED.md](GETTING_STARTED.md). Für eine spätere öffentliche
Fassung geschrieben; noch nicht vom Projektinhaber durchgesehen.*

Das Laborbuch ist ein elektronisches Laborbuch für die Synthesechemie unter Windows. Jeder Versuch ist ein Eintrag mit
Reaktionsschema, einer Stofftabelle, die die Mengen rechnet, freiem Text, verknüpften Messdaten (NMR, LC-MS), Bildern
und Literatur. Die Einträge sind einfache Dateien in einem Ordner Ihrer Wahl und bleiben auch ohne die App lesbar.

Ein Sprachmodell (Claude von Anthropic) lässt sich anschließen. Das ist freiwillig, alles andere geht auch ohne.

## Voraussetzungen

| | |
|---|---|
| Betriebssystem | Windows 10 oder 11, 64 Bit. macOS und Linux werden nicht unterstützt. |
| Platz | Rund 450 MB für die App. |
| Rechte | Keine Administratorrechte nötig; die App wird je Benutzer installiert. |
| Weitere Programme | Freiwillig, siehe [Weitere Programme](#weitere-programme). |

## Installation

1. `Laborbuch-Setup-<Version>.exe` unter [Releases](https://github.com/HafeFice/labbook/releases) herunterladen und
   starten. Der Installer richtet die App für den angemeldeten Benutzer ein und startet sie.
2. Beim ersten Start öffnet sich ein Einrichtungsassistent. Sein erster Schritt ist die Sprache (Deutsch oder Englisch).

Der Installer ist zurzeit nicht signiert. Windows kann deshalb eine SmartScreen-Warnung zeigen; dann „Weitere
Informationen“ und „Trotzdem ausführen“.

## Der Einrichtungsassistent

Der Assistent hat sieben Schritte. Bis auf den Laborbuch-Ordner lässt sich jeder überspringen und später in der
Einrichtung nachholen (Zahnrad unten links).

| Schritt | Was passiert |
|---|---|
| Sprache | Deutsch oder Englisch, später änderbar. |
| Ihr Laborbuch | Wählen, wo die Einträge liegen. „Neues Laborbuch anlegen“ nimmt `Dokumente\Laborbuch`. Für dasselbe Laborbuch auf mehreren Rechnern einen Ordner in OneDrive, Nextcloud oder einem ähnlichen Abgleich wählen. Danach Name und Kürzel für die Nummern (zum Beispiel `AB` ergibt `AB001`). |
| Ihre Projekte | Projekte sind die Ordner in der Seitenleiste, jedes mit Namen und Farbe. Weitere lassen sich später anlegen. |
| Messdaten | Die Ordner mit NMR- und MS-Daten angeben. Die App liest dort nur. Sie findet die Messungen eines Eintrags am Namen: alles, was mit der Nummer des Eintrags beginnt. |
| Programme | Zeigt, welche weiteren Programme auf dem Rechner gefunden wurden und was ohne sie fehlt. |
| Claude | Freiwillig. Installiert Claude Code und meldet mit Ihrem eigenen Claude-Konto an. |
| Fertig | Übersicht über das Eingerichtete. |

In der Einrichtung (Zahnrad unten links) stehen weitere Punkte, zum Beispiel die **Bestandslisten**: Mit „Liste
hinzufügen …“ eine Excel- (`.xlsx`) oder CSV-Liste des Chemikalienbestands wählen. Die App schlägt die Kopfzeile und
die Spalten vor (Name, CAS, Summenformel, Menge, Einheit, Lagerort, Reinheit, Hersteller, Gefahrensymbole), zeigt die
ersten Zeilen und eine Probe der gelesenen Stoffe. Danach schlägt sie beim Eintippen eines Stoffs Lagerort und Menge
vor. Die Liste wird nur gelesen. Ältere `.xls`-Dateien zuerst in Excel als `.xlsx` speichern.

![Spalten einer Bestandsliste zuordnen](bilder/bestandsliste.png)

Ein leeres Laborbuch bietet „Beispieleintrag ansehen“ an. Das Beispiel ist eine erfundene Amidkupplung; es verbraucht
keine Ihrer Nummern und lässt sich mit Rechtsklick löschen.

## Weitere Programme

| Programm | Wofür | Ohne |
|---|---|---|
| Claude Code (Anthropic, kostenpflichtiges Konto) | Der Chat rechts: Claude liest Einträge, prüft Rechnungen, trägt auf Wunsch Zeilen ein, wertet NMR und LC-MS aus. | Kein Chat. Alles andere geht. |
| Python 3 mit `numpy`, `scipy`, `matplotlib`, `rainbow-api`, `fisher-py` | Die Auswertungsbilder, die Claude erzeugt (NMR-Bild, LC-MS-Spuren). Die Einrichtung kann die Pakete installieren. | Das eingebaute NMR-Fenster und die Vorschauen gehen weiter; Claude kann keine Auswertungsbilder erzeugen. |
| ChemDraw | Schemata aus SMILES, Strukturen in ChemDraw öffnen. | Strukturen und Schemata entstehen im eingebauten Zeichner (Ketcher); ein Doppelklick öffnet sie dort. |
| MestReNova | NMR-Daten in MestReNova öffnen. | NMR-Daten öffnen im eingebauten NMR-Fenster. |
| ProteoWizard (kostenlos) | Herstellerformate der Massenspektrometrie nach mzML umwandeln. | Nur die Formate, die die App selbst liest (siehe unten). |

## Wo die Daten liegen

- **Einträge**: `<Ihr Ordner>\Laborbuch\<Nummer>\<Nummer>.md` und ein Unterordner `Dateien` mit Bildern, Schemata und
  Strukturdateien. Die `.md`-Datei hat einen YAML-Kopf (Stöchiometrie, Produkte) und Markdown-Text.
- **Einstellungen des Laborbuchs** (Name, Projekte und Farben, Rohdaten-Ordner, Verzögerung der LC-MS-Anlage):
  `<Ihr Ordner>\Laborbuch\einstellungen.json`. Sie gelten auf jedem Rechner mit diesem Laborbuch.
- **Notizbuchseiten**: `<Ihr Ordner>\Laborbuch\_Notizbuch\`, im Format JSON Canvas.
- **Messdaten**: bleiben, wo sie sind. Einträge speichern nur den Pfad.
- **Gelöschte Einträge und Bilder**: kommen nach `Laborbuch\_Papierkorb`, nichts wird endgültig gelöscht. Direkt nach
  dem Löschen holt „Rückgängig“ unten einen Eintrag zurück.
- **Tägliche Sicherung**: eine Kopie auf diesem Rechner, außerhalb des abgeglichenen Ordners. Behalten werden die
  letzten 14 Tage, 8 Wochen und 12 Monate. Rechtsklick auf einen Eintrag holt eine ältere Fassung zurück.

Der Laborbuch-Ordner lässt sich mit jedem Dateiabgleich zwischen Rechnern teilen. Ändern zwei Rechner denselben
Eintrag, führt die App die Änderungen Feld für Feld zusammen und meldet, was sich nicht zusammenführen lässt.

## Messformate

„Gelesen“ heißt, die App kann die Messung selbst zeigen oder auswerten. Jede andere Datei wird trotzdem am Namen
gefunden, mit dem Eintrag verknüpft und mit dem Programm geöffnet, das Windows dafür kennt.

| Art | Format | Stand |
|---|---|---|
| NMR | Bruker TopSpin (Ordner oder ZIP; 1D roh und verarbeitet, 2D) | gelesen |
| NMR | Varian/Agilent VnmrJ (Ordner mit `fid` und `procpar`) | gelesen, 1D; bei einem Array die erste Spur |
| NMR | JEOL Delta (`.jdf`) | gelesen, 1D-FID |
| NMR | JCAMP-DX (`.jdx`, `.dx`), FID oder verarbeitetes Spektrum | gelesen, 1D |
| LC-MS | Agilent ChemStation (`.D`, auch in einer ZIP): UV und MS | gelesen |
| MS | Thermo (`.raw`): nur MS | gelesen, braucht `fisher-py` |
| MS | mzML, mzXML: MS1-Spektren | gelesen; UV-Spuren aus Diodenarray-Spektren nur an erzeugten Testdateien geprüft |
| MS | Waters, SCIEX, Bruker, Shimadzu, Agilent MassHunter | mit ProteoWizard umgewandelt, wenn installiert; mit echten Herstellerdaten noch nicht geprüft |
| NMR | Magritek Spinsolve, nmrML, verarbeitete JEOL-Spektren, 2D aus JCAMP-DX | nicht gelesen; als JCAMP-DX exportieren |

Enthält eine JCAMP-DX-Datei nur ein verarbeitetes Spektrum, rechnet die App daraus eine FID, damit Integration und
Peaksuche gehen. Der Titel der Messung sagt das.

Liegen die Signale einer Messung eines anderen Herstellers spiegelverkehrt (zum Beispiel das Lösungsmittel an der
falschen Stelle), bietet das NMR-Fenster „Spektrum spiegeln“ an: im Reiter „Verarbeitung“ unter dem Knopf
„Zurücksetzen“ (Pfeil darunter). Bei Bruker-Daten erscheint das nicht.

Im NMR-Fenster lassen sich weitere Spektren zum Vergleich dazunehmen (Reiter „Datei“, „Hinzufügen“): die Messungen
desselben Eintrags, die in anderen Reitern offenen und über die Suche jede Messung aus den NMR-Ordnern der Rohdaten,
auch die eines anderen Eintrags. Überlagern lassen sich Spektren desselben Kerns.

Die Verzögerung zwischen UV-Detektor und MS der eigenen LC-MS-Anlage steht in der Einrichtung („LC-MS-Anlage“, in
Minuten). Ohne Angabe nimmt die App 0,045 min für Agilent `.D` und 0 für mzML. Jede LC-MS-Auswertung nennt dazu eine
Schätzung aus der Messung selbst; sie streut um etwa 0,01 min und ist ein Anhaltspunkt, keine Eichung.

## Sprache

Die Oberfläche ist deutsch oder englisch (Einrichtung, erste Zeile). Datei- und Ordnernamen im Laborbuch sind deutsch
(`Laborbuch`, `Dateien`, `_Papierkorb`); sie gehören zum Datenformat und werden nicht übersetzt.

## Updates

Die installierte App sieht höchstens einmal je Stunde bei GitHub nach dem neuesten Release. Ist es neuer, lädt sie den
Installer im Hintergrund, prüft Größe und Prüfsumme (SHA-512) und zeigt dann unten links „Update x.y.z“; ein Klick
installiert und startet die App neu. Aus dem Laborbuch geht dabei nichts hinaus. Abschalten in der Einrichtung
(Zahnrad, „Updates“), wer Releases lieber von Hand installiert. Eine Arbeitsgruppe kann außerdem einen Ordner mit dem
Installer und `aktualisierung.json` teilen (`npm run veroeffentlichen` mit `LB_UPDATE_ORDNER`); dort sieht die App
ebenfalls nach.

## App entfernen

Über die Einstellungen von Windows deinstallieren. Der Laborbuch-Ordner bleibt unberührt.
