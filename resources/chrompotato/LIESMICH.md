# Chrompotato (LC-MS-Fenster)

Das Auswerteprogramm Chrompotato für HPLC-MS als eine HTML-Datei (`Chrompotato_v2.3.2.html`), vom selben Autor wie die App und unter derselben Lizenz (MIT). Es kommt mit der Installation (electron-builder `extraResources`, Ordner `chrompotato` neben `app.asar`), damit das LC-MS-Fenster auch bei anderen ohne diese Datei läuft.

Die App öffnet es in einem eigenen Fenster ohne Netz (`src/main/chrompotato.ts`). Liegt im Rohdaten-Ordner eine neuere Fassung (`Chrompotato_v<Nummer>.html`), nimmt die App diese nur, wenn das in der Einrichtung erlaubt ist. Eine neue Fassung hier: Datei mit der Nummer im Namen in diesen Ordner legen, die alte entfernen.

Name und Aussehen sollen später zur Laborbuch-App passen (Plan vom 25.10.2026).
