# Chrompotato (LC-MS-Fenster)

Das Auswerteprogramm Chrompotato für HPLC-MS als eine HTML-Datei (`Chrompotato_v2.3.3.html`), vom selben Autor wie die App und unter derselben Lizenz (MIT). Es kommt mit der Installation (electron-builder `extraResources`, Ordner `chrompotato` neben `app.asar`), damit das LC-MS-Fenster auch bei anderen ohne diese Datei läuft.

Die App öffnet es in einem eigenen Fenster ohne Netz (`src/main/chrompotato.ts`). Liegt im Rohdaten-Ordner eine neuere Fassung (`Chrompotato_v<Nummer>.html`), nimmt die App diese nur, wenn das in der Einrichtung erlaubt ist. Eine neue Fassung hier: Datei mit der Nummer im Namen in diesen Ordner legen, die alte entfernen.

Name und Aussehen sollen später zur Laborbuch-App passen (Plan vom 25.10.2026).

Änderungen für die App in 2.3.3 (07.12.2026): Runs lassen sich links und in der Legende per Ziehen umsortieren; die
Reihenfolge gilt für die Spuren, gestapelt von oben nach unten, und lässt sich rückgängig machen.

Seit 1.2.2 der App (07.12.2026): Das Ziehen in der Legende ist animiert (die übrigen Zeilen rutschen auf ihren neuen
Platz, Esc bricht ab), die Runs links gleiten nach dem Umsortieren an ihren neuen Platz.

Seit 1.2.3 (11.12.2026): Jeder Run hat links eine Zeile für seinen TIC (bzw. BPC) zum An- und Abwählen; ein Klick
auf den Kopf einer Kachel wählt den Run (das Massenspektrum kommt dann aus ihm), der Pfeil klappt auf und zu.
