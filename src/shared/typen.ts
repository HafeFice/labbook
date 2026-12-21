export type Projekt = { name: string; farbe: string; gedaechtnis?: string } // gedaechtnis: Startseite im Vault, z. B. Projekt/AKTUELL.md

export type EintragKurz = {
  ordner: string
  nr: string
  titel: string
  datum: string
  projekt: string
  konflikt?: boolean // die Nextcloud hat im Eintragsordner eine Konfliktkopie angelegt (z. B. der Notiz)
  angepinnt?: boolean // oben in der Seitenleiste (reihenfolge.json, für beide Rechner)
  // nur bei mehr als einem Ansatz: je Ansatz Kennung (A, B …), eigener Name, Kurztext; Unterpunkte in der Seitenleiste
  // nummer: eigene Nummer des Ansatzes (z. B. ST201_1); ohne sie heißt er Nummer-Buchstabe
  ansaetze?: { id: string; name?: string; titel?: string; nummer?: string }[]
}

// Programme: Zu jeder Aufgabe gibt es ein eingebautes Werkzeug, das mit der App kommt (Ketcher, Sequenz-Zeichner,
// NMR-Ansicht, LC-MS-Fenster); dazu lassen sich beliebige Programme dieses Rechners verbinden (ChemDraw, MestReNova …).
// art: wofür ein Programm verbunden ist; ort: wo in der App gewählt wird (Peptide wählen unter den Zeichenprogrammen)
export type AppArt = 'struktur' | 'nmr' | 'lcms'
export type AppOrt = 'struktur' | 'peptid' | 'nmr' | 'lcms'
// Dateiformat, in dem ein Zeichenprogramm das Schema bekommt und zurückspeichert (ChemDraw: eigener Weg über CDX)
export type StrukturFormat = 'cdxml' | 'cdx' | 'rxn' | 'mol'
export type VerbundeneApp = { id: string; name: string; exe: string; art: AppArt; format?: StrukturFormat; chemdraw?: boolean }
export type AppsStand = {
  apps: (VerbundeneApp & { da: boolean; symbol?: string })[] // da: liegt noch am gespeicherten Ort; symbol: Bild-URL
  standard: Partial<Record<AppOrt, string>> // id eines verbundenen Programms; fehlt: das eingebaute Werkzeug
}
export type AppVorschlag = { name: string; exe: string; art: AppArt; quelle: string; symbol?: string } // quelle: woher der Vorschlag kommt

// Was die Einrichtung auf diesem Rechner findet
export type EinrichtungStand = {
  version: string
  // vorschlag: Ordner, den „Hier anlegen“ im Willkommensfenster nimmt (Dokumente\Laborbuch)
  laborbuch: { pfad: string | null; quelle: 'umgebung' | 'einstellung' | 'nextcloud' | null; eintraege: number; gewaehlt: string | null; vorschlag?: string }
  // unterordner: alle Ordner im Rohdaten-Ordner zum Ankreuzen (beliebige Namen)
  // funde: welche Messdaten in dem Ordner erkannt wurden, z. B. „NMR (Bruker): 12“ (an den Dateien, nicht am Namen)
  rohdaten: { wurzel: string | null; quelle: 'einstellung' | 'laborbuch'; ordner: { name: string; da: boolean; funde?: string[]; fremd?: string[] }[]; unterordner: string[] }
  // gedaechtnis: ~/.claude/CLAUDE.md verweist auf das Gedächtnis dieses Laborbuchs (null ohne Laborbuch)
  claude: { pfad: string | null; gedaechtnis: boolean | null }
  // zugeordnet: Listen mit fester Spaltenzuordnung (P11, seit 0.98.0 auch in der Einrichtung); gefunden: von selbst gefunden
  kataster: { datei: string | null; dateien?: string[]; zugeordnet?: string[]; gefunden?: string[] }
  // eingebaut: mit der App geliefert; imOrdner: Fassung einer Datei im Rohdaten-Ordner; ausOrdner: diese darf vorgehen
  chrompotato: { datei: string | null; version?: string; eingebaut?: boolean; imOrdner?: string; ausOrdner?: boolean }
  eingang: { da: boolean; fotos: number; claude: boolean; zustaendig: string | null } // Laborbuch\Eingang für Fotos vom Handy; claude: Fragen vom Handy hier beantworten, zustaendig: Rechner, der gerade antwortet
  eingerichtet: boolean
  updatesGithub: boolean // bei GitHub nach neuen Fassungen sehen
  nummer: { kuerzel: string; ausEintraegen: boolean; naechste: string }
  zeigen: boolean // beim Start von selbst öffnen: noch nie eingerichtet oder seitdem neue Schritte
  person: string | null // Name aus der Einrichtung (data.json), so nennt Claude die Person
  lcms: { verzoegerung: number | null } // LC-MS-Anlage: MS nach UV in min (data.json); null: Vorgabe des Auswerteskripts
  // Claude-App: da, Laborbuch-Anschluss darin (Fassung, an, gewählter Ordner), Fassung des mitgelieferten Anschlusses
  claudeApp: { da: boolean; anschluss: { version: string; aktiv: boolean; ordner: string | null } | null; mitgeliefert: string | null }
  // Gedächtnis im Laborbuch-Ordner: Anweisungen, INDEX.md, Gemeinsam/, Startseiten der Projekte
  gedaechtnis: { anweisung: string | null; index: boolean; gemeinsam: boolean; projekte: { name: string; seite: string | null }[] } | null
  coworkZeile: string // Zeile für die Anweisungen eines Cowork-Projekts
  verknuepfung: { da: boolean; moeglich: boolean } // Laborbuch.lnk auf dem Desktop; moeglich: nur in der installierten App
}

export type GedaechtnisAnlegen = { name: string; gebiet: string; projekte: string; sprache: 'Deutsch' | 'Englisch'; wuensche: string; farben?: Record<string, string> }

export type OrdnerWahl = { abgebrochen: true } | { leer: string } | { vault: string; neustart: boolean } | { fehler: string }

// Übersicht: Stammbaum (Strukturdateien der Schemata und Verweise je Eintrag) und Gedächtnis-Netz (Notizen im Vault)
export type StammbaumQuelle = {
  ordner: string
  nr: string
  titel: string
  datum: string
  projekt: string
  schemata: { pfad: string; zeit: number; groesse: number; ansatz?: string }[] // ansatz: zu dessen Zeichenfeld die Datei gehört
  verweise: { art: 'quelle' | 'name'; ziel: string; stoff: string; ansatz?: string; mw?: number; stufe?: number }[] // stufe: ab 2
  ansaetze?: string[] // ids der Ansätze (A, B …)
  nummern?: Record<string, string> // eigene Nummer eines Ansatzes (GROSS, z. B. ST201_1) → id; nur Ansätze mit eigener Nummer
  peptide?: { text: string; formel?: string }[] // Peptidsynthese: Produkt im Einbuchstabencode, z. B. Ac-ACD[Aib]EF-NH2
  // für die Suche im Stammbaum (P3): Stoffnamen, Bedingungen (Kopf und Kurztexte der Ansätze), Ausbeuten der Produkte
  stoffe?: string[]
  bedingungen?: string
  ausbeuten?: number[]
  // Zeilen mit Struktur (Stoffdatenbank, 07.11.2026): daraus Name und CAS je Verbindung; bei Produkten Ansatz und
  // Produkt-ID (Stammbaum: Produkte aus der Tabelle, Verweise auf eine Produkt-ID, 23.11.2026)
  // Stufe und Variante, edukt: Stoffzeile mit der Rolle Edukt
  zeilen?: { smiles: string; name: string; cas?: string; art: 'stoff' | 'produkt'; ansatz?: string; id?: string; stufe?: number; variante?: string; edukt?: boolean }[]
}
// eigene Lagerorte einer Verbindung (Laborbuch\_Lagerorte.json)
export type Lagerort = { ort: string; menge?: string; notiz?: string; datum?: string }
export type LagerEintrag = { name?: string; formel?: string; orte: Lagerort[] }
export type GedaechtnisNetz = {
  knoten: { pfad: string; ordner: string; zeichen: number; anzahl?: number }[]
  kanten: { von: string; nach: string }[]
  start: string | null
}

// Fund der Volltextsuche: wo im Eintrag, Ausschnitt und die Stelle darin zum Hervorheben
export type Fundstelle = { ordner: string; wo: string; ausschnitt: string; markiert: [number, number] }

export type Eintrag = EintragKurz & {
  felder: Record<string, unknown>
  text: string
  stempel: Stempel
  konfliktkopien: string[] // von der Nextcloud angelegt, relativ zum Eintragsordner
  kopfFehler?: string // Kopf (YAML) nicht lesbar: Stelle und Meldung; der Eintrag wird dann nur gelesen
}

// Pfad zu einem Feld im Kopf, z. B. ['ansaetze', 0, 'stoffe', 1, 'aequiv']
export type Pfad = (string | number)[]

export type Aenderung =
  | { art: 'setze'; pfad: Pfad; wert: unknown }
  | { art: 'entferne'; pfad: Pfad }
  | { art: 'haengeAn'; pfad: Pfad; wert: unknown }

// Fassung einer Datei beim Lesen; entscheidend ist der Inhalt (sha256)
export type Stempel = { sha256: string; groesse: number; mtimeMs: number }

// wert: dasselbe Feld wurde auch anderswo geändert. zeile: die Zeilen haben sich verschoben, eine Änderung
// nach Position träfe womöglich die falsche Zeile.
export type Konflikt = { pfad: Pfad; art: 'wert' | 'zeile'; vorher: unknown; jetzt: unknown; meins: unknown }

// Sicherung (src/main/sicherung.ts): Stände je Tag (JJJJ-MM-TT), der letzte mit Zahlen
export type SicherungsProtokoll = { tag: string; fertig: string; verknuepft: number; kopiert: number; bytesKopiert: number; ohneVerknuepfung: boolean; fehler: string[] }
export type SicherungsOrt = { ordner: string; staende: string[]; letzter: SicherungsProtokoll | null }
// neustart: in der Einrichtung wurde ein anderes Laborbuch gewählt; die Sicherung gilt nach dem Neustart
// fehler: was schiefging (die Zeile ist dann nicht grün); hinweise: zur Kenntnis (z. B. eine andere Sicherung lief)
export type SicherungStand = { lokal: SicherungsOrt | null; extern: (SicherungsOrt & { platte: string; da: boolean }) | null; laeuft: boolean; fehler: string | null; hinweise?: string | null; neustart?: boolean }
// eine Fassung eines Eintrags in den Ständen: tage, an denen die Notiz so war (neuester zuerst)
// titel, datum: aus dem Kopf der Fassung; andererTitel: anders als jetzt (vielleicht ein anderer Versuch unter derselben Nummer)
export type Fassung = { tage: string[]; gleichWieJetzt: boolean; zeichen: number; dateien: number; titel: string; datum: string; andererTitel: boolean; sha: string }

// Antwort auf das Entfernen eines Ansatzes (seit 10.11.2026). Bei ok steht der Ansatz als Text im Papierkorb (sicherung:
// Pfad ab dem Vault), seine Bilder liegen dort unter <Nummer>_Bilder.
export type AnsatzWegAntwort =
  | {
      ok: true
      eintrag: Eintrag
      liste: EintragKurz[]
      id: string // Buchstabe des entfernten Ansatzes
      name: string // seine Nummer, z. B. ST201-B
      stoffe: number
      produkte: number
      beschreibung: boolean // er hatte eine Beschreibung
      bilderWeg: string[] // Namen der Bilder, die jetzt im Papierkorb liegen
      bilderBleiben: string[] // Namen seiner Bilder, die bleiben, weil sie anderswo im Eintrag genannt sind
      verwaist: string[] // Daten, die an einem Produkt des Ansatzes hingen
      sicherung: string
      hinweis?: string // z. B. Bilder, die sich nicht verschieben ließen
    }
  | { ok: false; fehler: string; geschrieben?: boolean }

export type SpeicherAntwort =
  | { ok: true; eintrag: Eintrag; zusammengefuehrt: boolean }
  | { ok: false; konflikte: Konflikt[]; eintrag: Eintrag }
  // die Beschreibung wurde anderswo geändert; textKonflikt ist ihr jetziger Text
  | { ok: false; textKonflikt: string; eintrag: Eintrag }
  // geschrieben: true, wenn die Notiz geschrieben ist und erst danach etwas scheiterte (z. B. das Neulesen); false,
  // wenn sicher nichts geschrieben wurde; fehlt: unbekannt
  | { ok: false; fehler: string; geschrieben?: boolean }

// synthese: Peptidsynthese statt organischer Synthese (Feld synthese: peptid im Eintrag)
// bausteine, material: Eintrag aus einer Vorlage mit Bausteinen (shared/bausteine.ts); fehlen sie, wie bisher
export type NeuerEintragDaten = { nr: string; datum: string; projekt: string; titel: string; synthese?: 'peptid'; bausteine?: string[]; material?: { name: string }[] }

export type DateiInhalt = { inhalt: string; base64: boolean; stempel: Stempel }
// Foto oder Notiz in Laborbuch\Eingang\ (z. B. vom Handy); pfad ab dem Vault, zeit in ms; eintrag: Nummer am Anfang
// des Namens, wenn es den Eintrag gibt (ST201_2026-10-25_143012.jpg von der Handy-App); text: Inhalt einer Notiz (.txt)
export type EingangDatei = { name: string; pfad: string; groesse: number; zeit: number; eintrag?: string; text?: string }

// Rohdaten in der Nextcloud (NMR\, MS Data\); pfad ab dem Nextcloud-Hauptordner mit /
// art: Analytik nach der Zuordnung des Ordners (Einrichtung) oder nach dem Namen
export type RohdatenFund = { pfad: string; ordner: string; name: string; istOrdner: boolean; geaendert: string; art?: string }
export type RohdatenSuche = { funde: RohdatenFund[]; hinweise: string[] }
// kleine Vorschau einer LC-MS-Messung: Spuren (UV, TIC) auf derselben Zeitachse, Werte 0 bis 1
export type MsVorschau = { kopf: string; tStart: number; tEnde: number; spuren: { name: string; punkte: number[] }[] }

// Verarbeitetes NMR-Spektrum aus TopSpin, Werte wie gespeichert. experiment: Unterordner im Ordner oder in der
// ZIP-Datei ('' wenn die Messung direkt darin liegt); experimente: alle Messungen darin.
// Was auf diesem Rechner da ist (Willkommensfenster, Schritt „Programme“)
export type RechnerStand = {
  claude: boolean
  chemdraw: boolean
  mestrenova: boolean
  proteowizard: boolean
  winget: boolean
  // fehlt: Pakete der Auswertung, die diesem Python fehlen (Namen bei pip); unklar: Python antwortet nicht
  python: { da: boolean; fehlt: string[]; unklar: boolean }
}

export type NmrSpektrum = {
  pfad: string
  experiment: string
  experimente: string[]
  titel: string
  kern: string
  loesungsmittel: string
  frequenz_MHz: number | null
  pulsprogramm: string
  scans: number | null
  datum: string
  ppmLinks: number
  ppmRechts: number
  werte: Float32Array
  peaks: { ppm: number; intensitaet: number }[] // in TopSpin gepickt (peaklist.xml), sonst leer
}

// Vorschau der Umstellung eines alten Eintrags auf Format 2; stempel: Fassung, auf die sie sich bezieht
export type UmstellungsVorschau = {
  ansaetze: Record<string, unknown>[]
  hinweise: string[] // was die Umstellung nur abgeleitet hat (Zuordnung, Rolle, Bezug)
  nichtErkannt: string[] // Tabellenzeilen unter ## Ansatz, die nicht als Zeile übernommen werden
  befunde: string[] // Formatprüfung des Ergebnisses
  kopfAlt: string
  kopfNeu: string
  stempel: Stempel
}

// Chat mit Claude: Claude Code läuft unsichtbar im Hintergrund (siehe src/main/chat.ts)
export type ChatBlock =
  | { art: 'text'; text: string }
  // bild: Bild im Ergebnis (z. B. Read auf ein PNG): data:-Adresse, solange Claude arbeitet, danach Pfad im Vault
  | { art: 'werkzeug'; id: string; name: string; eingabe: unknown; ergebnis?: string; fehler?: boolean; bild?: string }
// quelle: 'handy', wenn die Frage vom Handy kam
// wartet: geschickt, während Claude arbeitete, und von Claude noch nicht gelesen
// bildDateien: mitgeschickte Bilder als Pfad im Vault (bilder: ihre Zahl, vom Handy nur die)
export type ChatNachricht = { id: string; rolle: 'du' | 'claude'; bloecke: ChatBlock[]; bilder?: number; bildDateien?: string[]; quelle?: 'handy'; wartet?: boolean }
export type ChatErlaubnis = { anfrage: string; werkzeug: string; anzeige: string; eingabe: unknown; immerMoeglich: boolean }
// Jeder Eintrag hat sein eigenes Gespräch (Schlüssel = Ordner des Eintrags), dazu das allgemeine ('_allgemein',
// siehe chatSchluessel.ts).
// teil: laufende Antwort bis hierher; kennungen: genaue Modellkennung je Kurzname, wie Claude Code sie zuletzt gemeldet
// hat (haiku → claude-haiku-5-5), je Wahl die neueste; antwort: Modell der letzten Antwort in diesem Gespräch (nach einem
// Herunterstufen älter als die gewählte Version)
// warten: worauf Claude in diesem Gespräch mit auf_rohdaten_warten wartet (warten.ts)
export type ChatZustand = { gespraech: string; verfuegbar: boolean; ohneLaborbuch?: boolean; sitzung: string | null; laeuft: boolean; teil?: string; modell: string; denken: string; berechtigung: string; kennungen: Record<string, string>; modelle?: { vorn: string[]; weitere: string[] }; antwort?: string; warten?: { id: string; text: string }[]; nachrichten: ChatNachricht[]; erlaubnisse: ChatErlaubnis[] }
export type ChatEreignis = { gespraech: string } & (
  | { art: 'zustand'; zustand: Omit<ChatZustand, 'nachrichten' | 'erlaubnisse'> }
  | { art: 'teiltext'; text: string } // die laufende Antwort, Stück für Stück
  | { art: 'nachricht'; nachricht: ChatNachricht }
  | { art: 'ergebnis'; werkzeugId: string; text: string; fehler: boolean; bild?: string }
  | { art: 'erlaubnis'; erlaubnis: ChatErlaubnis }
  | { art: 'erlaubnisErledigt'; anfrage: string }
  | { art: 'fertig'; fehler?: string; anmelden?: boolean } // anmelden: Claude Code ist nicht angemeldet
  | { art: 'geladen'; nachrichten: ChatNachricht[] } // anderswo weitergeführt (Handy, anderer Rechner): neu gelesen
  | { art: 'kontingent'; kontingent: Kontingent } // gilt für die Anmeldung, nicht für das Gespräch (main/kontingent.ts)
)
// Kontingent von Claude (main/kontingent.ts): prozent verbraucht (kann über 100 gehen), zurueck = ab wann das Fenster
// neu beginnt (ISO); stand = wann Claude Code das gemeldet hat; abo: Art des Abos (z. B. team, pro, max)
// stufe: wie Claude Code den Stand einordnet (severity); fehlt sie, entscheidet die App nach dem Anteil
export type KontingentFenster = { prozent: number; zurueck: string | null; stufe?: 'normal' | 'warnung' | 'kritisch' }
// modelle: Wochenlimits einzelner Modelle (z. B. Fable), so wie die Claude-App sie zeigt
export type Kontingent = { fuenfStunden: KontingentFenster | null; woche: KontingentFenster | null; modelle?: (KontingentFenster & { name: string })[]; stand: string; abo?: string }
// art: 'frueher' = früheres Gespräch dieses Eintrags (vor „Neues Gespräch“), 'claude-code' = Gespräch aus der Zeit vor
// den Gesprächen je Eintrag, nur bei Claude Code auf diesem Rechner; eintraege: welche Einträge dabei offen waren
export type ChatGespraech = { id: string; titel: string; zeit: string; eintraege: string[]; art?: 'frueher' | 'claude-code' }
export type ChatAnsicht = { titel: string; zeit: string; nachrichten: ChatNachricht[] } // früheres Gespräch, nur zum Lesen
export type ChatBild = { typ: string; base64: string }
// Laborbuch NMR und LC-MS unten im Hauptfenster (main/andock.ts); ich und angedockt nur für eine Ansicht selbst
export type AndockStand = { teile: { id: number; art: 'nmr' | 'lcms'; titel: string; kurz: string }[]; aktiv: number | null; gross: boolean; klein?: boolean; ich?: number; angedockt?: boolean }

export type ChatApi = {
  zustand(gespraech: string): Promise<ChatZustand>
  // kontext: was in der App gerade offen ist; Claude bekommt es mit jeder Nachricht
  sende(gespraech: string, text: string, kontext: string, bilder: ChatBild[], ordner?: string): Promise<{ fehler: string } | null> // ordner: offener Eintrag, für das Gedächtnis seines Projekts
  umformulieren(gespraech: string, alteId: string, text: string, kontext: string, ordner?: string): Promise<{ fehler: string } | null> // nach einer Sperre: Frage alteId ersetzen
  erlaube(anfrage: string, erlauben: boolean, immer: boolean): void
  stopp(gespraech: string): void
  neu(gespraech: string): Promise<void>
  verlauf(gespraech: string): Promise<ChatGespraech[]>
  // früheres Gespräch dieses Eintrags: nur zum Lesen; Gespräch aus Claude Code: wird hier fortgesetzt (Zustand)
  oeffne(gespraech: string, id: string): Promise<ChatZustand | ChatAnsicht | { fehler: string }>
  laufende(): Promise<string[]> // Gespräche, in denen Claude gerade arbeitet (Punkt in der Seitenleiste)
  // Dateinamen in Antworten (seit 18.11.2026): welche es gibt (eintrag: Ordner des offenen Eintrags, dort zuerst), und
  // öffnen bzw. im Explorer zeigen
  dateienFinden(texte: string[], eintrag?: string): Promise<Record<string, { ordner: boolean }>>
  dateiOeffnen(text: string, eintrag: string | undefined, wie: 'oeffnen' | 'explorer'): Promise<{ fehler: string } | null>
  modell(modell: string): Promise<void>
  denken(stufe: string): Promise<void> // Effort von Claude Code: low, medium, high, xhigh, max
  berechtigung(stufe: string): Promise<void> // --permission-mode von Claude Code: auto, manual, acceptEdits, plan
  // letzter Stand des Kontingents; fragt bei Claude Code nach, wenn er älter ist (immer: auf jeden Fall), der neue
  // kommt dann als Ereignis
  kontingent(immer?: boolean): Promise<Kontingent | null>
  wartenBeenden(gespraech: string, id: string): Promise<void>
  beiEreignis(fn: (e: ChatEreignis) => void): () => void
}

export type Info = {
  vault: string | null
  nurLesen: boolean
  fehler?: string
  testordner?: boolean // Testkopie (Datei .laborbuch-testvault im Ordner), steht im Fenstertitel
}

export type TerminalInfo = {
  laeuft: boolean
  programm: 'claude' | 'powershell'
  arbeitsordner: string
}

export type TerminalApi = {
  start(cols: number, rows: number): Promise<TerminalInfo | null>
  neustart(cols: number, rows: number): Promise<TerminalInfo | null>
  eingabe(daten: string): void
  groesse(cols: number, rows: number): void
  // Gibt eine Funktion zurück, die das Abo wieder beendet
  beiAusgabe(fn: (daten: string) => void): () => void
  beiEnde(fn: (code: number) => void): () => void
}

// art: Art der Messung nach der Ordner-Zuordnung der Einrichtung (seit 10.11.2026)
export type DatenPfade = { pfade: { pfad: string; ordner: boolean; art?: string }[]; ausserhalb: string[] }

export type Api = {
  sprache: 'de' | 'en' // Sprache der Oberfläche (shared/sprache.ts)
  spracheSetzen(s: 'de' | 'en'): Promise<void> // speichert sie für diesen Rechner und lädt alle Fenster neu
  zoom(f?: number): Promise<number> // Größe der Oberfläche auf diesem Rechner lesen bzw. setzen (main/fenstergroesse.ts)
  beiZoom(fn: (f: number) => void): () => void // geändert, z. B. mit Strg+Plus
  aufmerksam?(): void // Taskleistensymbol blinken lassen, bis das Fenster wieder vorn ist (Timer abgelaufen)
  info(): Promise<Info>
  liste(): Promise<EintragKurz[]>
  volltext(frage: string): Promise<Fundstelle[]>
  uebersicht: {
    stammbaum(): Promise<StammbaumQuelle[]>
    gedaechtnis(): Promise<GedaechtnisNetz>
    notiz(pfad: string): Promise<string | null>
  }
  // tägliche Sicherung (src/main/sicherung.ts, sicherungApp.ts)
  sicherung: {
    stand(): Promise<SicherungStand>
    jetzt(): Promise<SicherungStand>
    fassungen(ordner: string): Promise<Fassung[]>
    wiederherstellen(ordner: string, tag: string, sha?: string): Promise<{ papierkorb: string; zurueck: string[]; nichtZurueck: string[] } | { fehler: string }>
    oeffnen(): Promise<void>
    externWaehlen(): Promise<{ stand: SicherungStand; fehler?: string }>
    externEntfernen(): Promise<SicherungStand>
  }
  einrichtung: {
    stand(): Promise<EinrichtungStand>
    laborbuchWaehlen(): Promise<OrdnerWahl>
    laborbuchAnlegen(ordner: string): Promise<OrdnerWahl>
    rohdatenWaehlen(): Promise<{ abgebrochen: true } | { wurzel: string; ordner: string[] }>
    rohdatenZuruecksetzen(): Promise<boolean>
    rohdatenOrdner(namen: string[]): Promise<EinrichtungStand | { fehler: string }>
    claudeCodeGedaechtnis(): Promise<EinrichtungStand | { fehler: string }>
    kuerzel(k: string): Promise<EinrichtungStand | { fehler: string }>
    eingangAnlegen(): Promise<EinrichtungStand | { fehler: string }>
    handyClaude(an: boolean): Promise<EinrichtungStand | { fehler: string }>
    lcmsAusRohdaten(an: boolean): Promise<EinrichtungStand | { fehler: string }>
    updatesGithub(an: boolean): Promise<EinrichtungStand | { fehler: string }>
    fertig(): Promise<boolean>
    willkommenFertig(): Promise<void> // Willkommensfenster fertig oder übersprungen: weiter ins Laborbuch
    gesehen(): Promise<boolean> // geschlossen ohne Fertig: neue Schritte gelten als gesehen
    neuStarten(): Promise<void>
    person(name: string): Promise<EinrichtungStand | { fehler: string }>
    lcmsVerzoegerung(v: number): Promise<EinrichtungStand | { fehler: string }>
    gedaechtnis(antworten: GedaechtnisAnlegen): Promise<{ angelegt: string[]; hinweis?: string; stand: EinrichtungStand } | { fehler: string }>
    anschluss(): Promise<{ datei: string; geoeffnet: boolean; probe?: boolean } | { fehler: string }>
    laborbuchStandard(): Promise<OrdnerWahl>
    messordnerDazu(): Promise<EinrichtungStand | { abgebrochen: true } | { fehler: string }>
    messordnerWeg(name: string): Promise<EinrichtungStand | { fehler: string }>
    claudeAnmeldeStand(): Promise<{ laeuft: boolean; url: string | null; code: boolean }>
    claudeAnmeldeOeffnen(): Promise<boolean>
    claudeAnmeldeCode(code: string): Promise<boolean>
    claudeCode(): Promise<boolean>
    rechner(): Promise<RechnerStand>
    // ohne Fenster über winget installieren bzw. die Python-Pakete der Auswertung einrichten; probe: im Probelauf
    // des Onboardings wird nichts installiert
    installiere(was: 'claude' | 'python' | 'pakete'): Promise<{ ok: true } | { fehler: string } | { probe: true }>
    proteowizardSeite(): Promise<void>
    claudeAngemeldet(): Promise<boolean | null> // null: nicht festzustellen (kein Claude Code, keine Antwort)
    claudeAnmelden(): Promise<boolean> // öffnet ein Fenster mit der Anmeldung im Browser
    claudeAppLaden(): Promise<void>
    verknuepfung(): Promise<EinrichtungStand | { fehler: string }> // Verknüpfung auf dem Desktop anlegen
    beiAenderung(fn: () => void): () => void // Claude hat in der Einrichtung etwas eingestellt (P11)
    mitClaudeWeiter(): Promise<void> // Willkommensfenster: den Rest mit Claude einrichten (schließt es, die App öffnet die Einrichtung mit Claude)
    mitClaudeAbholen(): Promise<boolean> // einmalig: soll die Einrichtung gleich mit Claude starten?
    // Bestandsliste wählen und Spalten zuordnen (seit 0.98.0, main/bestandsliste.ts)
    bestandWaehlen(): Promise<{ datei: string } | { abgebrochen: true } | { fehler: string }>
    bestandAnsehen(datei: string): Promise<BestandsAnsicht | { fehler: string }>
    bestandProbe(z: BestandsZuordnung): Promise<BestandsProbe | { fehler: string }>
    bestandSpeichern(z: BestandsZuordnung): Promise<EinrichtungStand | { fehler: string }>
    bestandEntfernen(datei: string): Promise<EinrichtungStand>
  }
  eintrag(ordner: string): Promise<Eintrag | null>
  projekte(): Promise<Projekt[]>
  // stempel: Fassung, auf die sich die Änderungen beziehen
  speichern(ordner: string, stempel: Stempel, aenderungen: Aenderung[]): Promise<SpeicherAntwort>
  // alt: Beschreibung, wie sie beim Bearbeiten im Feld stand; neu: wie sie jetzt sein soll
  speichernBeschreibung(ordner: string, stempel: Stempel, alt: string, neu: string): Promise<SpeicherAntwort>
  // legt z. B. ein Foto in Laborbuch\<ordner>\Dateien ab; pfad ab dem Vault mit /
  dateiAblegen(ordner: string, name: string, daten: Uint8Array): Promise<{ pfad: string } | { fehler: string }>
  // Bilder in Dateien\ (ohne Reaktionsschemata), neueste zuerst; pfad ab dem Eintragsordner
  bilder(ordner: string): Promise<{ pfad: string; name: string; groesse: number; zeit: number }[] | { fehler: string }>
  // Bild (Dateien/…) in den Papierkorb des Laborbuchs; ziel: wo es jetzt liegt
  bildInPapierkorb(ordner: string, pfad: string): Promise<{ ziel: string } | { fehler: string }>
  // Ansatz (Buchstabe) mit seiner Beschreibung und seinen Bildern entfernen; beides kommt in den Papierkorb des Laborbuchs
  ansatzEntfernen(ordner: string, stempel: Stempel, ansatz: string): Promise<AnsatzWegAntwort>
  bildKopieren(daten: Uint8Array): Promise<{ fehler: string } | null> // PNG in die Zwischenablage
  // Rechtsklick auf ein Bild im Eintrag: Menü, gibt die Wahl zurück; mitOriginal bietet zusätzlich die unveränderte Datei
  bildMenue(mitOriginal: boolean): Promise<'kopieren' | 'speichern' | 'original' | null>
  bildSpeichernUnter(name: string, daten: Uint8Array): Promise<{ gespeichert: string } | { fehler: string } | null> // Dialog „Speichern unter“
  // Bild im Chat (Adresse lbdatei: oder data:): in die Zwischenablage; Rechtsklick-Menü mit Kopieren und Speichern unter
  chatBildKopieren(src: string): Promise<{ fehler: string } | null>
  chatBildMenue(src: string): Promise<{ kopiert: true } | { gespeichert: string } | { fehler: string } | null>
  bildAusZwischenablage(): Promise<{ daten: Uint8Array } | { fehler: string }>
  eingang(fuer?: string): Promise<EingangDatei[]> // fuer: Eintragsordner, dann ohne die Fotos anderer Einträge
  ausEingang(ordner: string, name: string): Promise<{ pfad: string; text?: string } | { fehler: string }> // verschiebt nach Dateien\ des Eintrags; bei einer Notiz mit Text
  neuerEintrag(daten: NeuerEintragDaten): Promise<{ ordner: string } | { fehler: string }>
  beispielEintrag(): Promise<{ ordner: string } | { fehler: string }> // Beispiel für ein leeres Laborbuch
  // eigene Eintragsarten aus Bausteinen (shared/bausteine.ts), in Laborbuch/_Vorlagen/Eintragsarten.json
  eintragsVorlagen(): Promise<import('./bausteine').EintragsVorlage[]>
  eintragsVorlageSpeichern(v: { name: string; bausteine: string[]; synthese?: 'peptid'; material?: { name: string }[] }): Promise<{ vorlagen: import('./bausteine').EintragsVorlage[] } | { fehler: string }>
  // neuer Eintrag nach Vorlage: Ansätze, Stoffe und Äquivalente, Produkte, Schema; keine Mengen, Ausbeuten, Daten
  eintragKopieren(vorlage: string, daten: NeuerEintragDaten): Promise<{ ordner: string } | { fehler: string }>
  // alten Eintrag auf Format 2 umstellen: erst die Vorschau, dann mit deren Stempel umstellen
  umstellenVorschau(ordner: string): Promise<UmstellungsVorschau | { fehler: string }>
  // Laborbuchnummer ändern (gibt den neuen Ordner zurück)
  umbenennen(ordner: string, stempel: Stempel, nr: string): Promise<{ ordner: string } | { fehler: string }>
  umstellen(ordner: string, stempel: Stempel): Promise<SpeicherAntwort>
  // in der Liste vor einen anderen Eintrag schieben (vor = null: ans Ende); gemeinsam in Laborbuch/reihenfolge.json
  verschieben(ordner: string, vor: string | null): Promise<{ liste: EintragKurz[] } | { fehler: string }>
  anpinnen(ordner: string, an: boolean): Promise<{ liste: EintragKurz[] } | { fehler: string }>
  // Eintrag in Laborbuch\_Papierkorb verschieben (nichts wird gelöscht; zurückholen durch Zurückschieben)
  inPapierkorb(ordner: string): Promise<{ liste: EintragKurz[]; ziel: string } | { fehler: string }>
  ausPapierkorb(ziel: string): Promise<{ liste: EintragKurz[]; ordner: string } | { fehler: string }>
  // Reihenfolge der Projekte (Namen von oben nach unten), gespeichert in der Projektliste
  ordneProjekte(namen: string[]): Promise<{ projekte: Projekt[] } | { fehler: string }>
  naechsteNummer(projekt?: string): Promise<string> // Kürzel wie im Projekt (Testreaktionen: TR)
  neuesProjekt(projekt: Projekt): Promise<{ projekte: Projekt[] } | { fehler: string }>
  entferneProjekt(name: string): Promise<{ projekte: Projekt[] } | { fehler: string }> // nur ohne Einträge
  projektFarbe(name: string, farbe: string): Promise<{ projekte: Projekt[] } | { fehler: string }>
  // Namen der Synthesewege in der Seitenleiste (erster Eintrag des Wegs → Name); leerer Name: wieder „Weg zu …“
  wegNamen(): Promise<Record<string, string>>
  // eigene Lagerorte je Verbindung (Schlüssel wie im Stammbaum); setzen ersetzt die Orte einer Verbindung
  lagerorte(): Promise<Record<string, LagerEintrag>>
  claudeNamen(): Promise<Record<string, import('./namen').ClaudeName>>
  lagerorteSetzen(schluessel: string, eintrag: LagerEintrag): Promise<{ lagerorte: Record<string, LagerEintrag> } | { fehler: string }>
  wegBenennen(schluessel: string, name: string): Promise<{ namen: Record<string, string> } | { fehler: string }>
  // Strukturdatei oder Bild aus dem Vault lesen (pfad ab dem Vault mit /); .cdx kommt als base64
  dateiLesen(pfad: string): Promise<DateiInhalt | { fehler: string }>
  bildLesen(pfad: string): Promise<{ daten: Uint8Array; typ: string } | { fehler: string }> // pfad ab dem Vault
  // Reaktionsschema eines Ansatzes als .ket und .svg in Dateien\ ablegen; stempelKet: Fassung beim Öffnen
  // feld: weiteres Zeichenfeld des Ansatzes (2, 3 …, im Ansatz unter schemata); ohne: das Schema des Ansatzes
  schemaSpeichern(ordner: string, ansatz: string, ket: string, svg: string, stempelKet: Stempel | null, feld?: number): Promise<{ schema: string } | { fehler: string }>
  // Kopie eines Zeichenfelds als Feld feld: eigene Dateien für Bild und ChemDraw-Datei
  schemaFeldKopieren(ordner: string, ansatz: string, feld: number, schema?: string, chemdraw?: string): Promise<{ schema?: string; chemdraw?: string } | { fehler: string }>
  // Struktur, die ChemDraw in die Zwischenablage gelegt hat, als base64-CDX
  chemdrawLesen(): Promise<{ base64: string } | { fehler: string }>
  // Daten aus anderen Programmen: Datei in der Nextcloud wählen (pfad ab dem Hauptordner) und mit ihrem Programm öffnen
  // gewählte bzw. hineingezogene Dateien und Ordner: Pfade ab dem Nextcloud-Hauptordner; ausserhalb: Namen der übrigen
  datenWaehlen(): Promise<DatenPfade | { fehler: string } | { abgebrochen: true }>
  datenPfade(pfade: string[]): Promise<DatenPfade | { fehler: string }>
  pfadVon?(datei: File): string // Pfad einer hineingezogenen Datei (Electron)
  datenMitProgramm(pfad: string): Promise<{ fehler: string } | null>
  // Literatur: PDF aus der Nextcloud wählen (pfad ab dem Hauptordner) und ein Paper öffnen
  literaturWaehlen(): Promise<{ pfad: string } | { fehler: string } | { abgebrochen: true }>
  literaturOeffnen(z: { doi?: string; url?: string; datei?: string }): Promise<{ fehler: string } | null>
  // ChemDraw-Datei des Ansatzes in ChemDraw öffnen (cdx: jetzige Zeichnung als base64, falls eine neue Datei nötig ist)
  chemdrawBild(ordner: string, rel: string): Promise<{ svg: string } | { fehler: string }> // von ChemDraw gezeichnet
  // Struktur einer ChemDraw-Datei des Eintrags als SMILES (Peptid aus ChemDraw zurück in die Sequenz)
  peptidLesen(ordner: string, rel: string): Promise<{ smiles: string } | { fehler: string }>
  // Struktur aus ChemDraw in der Beschreibung: .cdx und Bild (.svg) nach Dateien\ (pfad ab dem Vault); keine: nichts aus ChemDraw da
  strukturEinfuegen(ordner: string): Promise<{ pfad: string } | { fehler: string } | { keine: true }>
  notizbuch: NotizbuchApi
  // ChemDraw-Datei zu einem Bild (Pfad ab dem Vault) in ChemDraw öffnen; seit = Zeit der Datei beim Öffnen
  strukturOeffnen(bild: string): Promise<{ seit: number } | { fehler: string; ohneChemDraw?: true } | { keine: true }>
  // Bild neu zeichnen, wenn die ChemDraw-Datei seitdem gespeichert wurde; bild ist danach immer das .svg
  strukturBild(bild: string, seit: number | null): Promise<{ bild: string; neu: boolean } | { fehler: string }>
  // Struktur kopiert und eingefügt: eigene ChemDraw-Datei im Eintrag ordner (ohne Laborbuch/); keine: Bild ohne .cdx
  strukturKopieren(bild: string, ordner: string): Promise<{ pfad: string } | { fehler: string } | { keine: true }>
  // Rohdaten zur Nummer in den Ordnern, die im Obsidian-Modul eingestellt sind (NMR, MS Data)
  rohdatenSuchen(nr: string | string[]): Promise<RohdatenSuche> // mehrere: auch frühere Nummern (nr_frueher)
  msVorschau(pfad: string): Promise<MsVorschau | { fehler: string }>
  kataster(): Promise<{ datei: string; dateien?: string[]; fehler?: string[]; stoffe: KatasterStoff[] } | null> // null: kein Kataster gefunden
  // Stoffe aus den eigenen Einträgen (nur mit einheitlicher Molmasse, in zwei Einträgen oder mit CAS), für die Vorschläge
  stoffeAusEintraegen(): Promise<{ name: string; mw?: string; dichte?: string; cas?: string; nr: string; datum: string; anzahl: number }[]>
  nmrLesen(pfad: string, experiment?: string): Promise<NmrSpektrum | { fehler: string }>
  // Laborbuch NMR im eigenen Fenster öffnen (ordner: Eintrag, zu dem die Messung gehört)
  nmrFenster(pfad: string, ordner: string | null, experiment?: string): Promise<{ fehler: string } | null>
  // im Explorer zeigen: Ordner öffnen, Dateien markieren; ausgeführt wird nichts
  rohdatenZeigen(pfad: string): Promise<{ fehler: string } | null>
  // MS-Daten in Chrompotato (HTML-Datei im Nextcloud-Hauptordner) öffnen, ohne Netz
  // ionen: erwartete Ionen der Produkte (P4), werden nach dem Laden als Ionenspuren angelegt
  chrompotatoOeffnen(pfad: string, ionen?: { label: string; mz: number }[]): Promise<{ fehler: string } | null>
  // Laborbuch NMR und LC-MS unten im Hauptfenster (main/andock.ts): Reiter, Fläche in CSS-Pixeln, Standbild, wenn
  // etwas darüber liegt
  andock: {
    stand(): Promise<AndockStand>
    beiStand(f: (s: AndockStand) => void): () => void
    beiBild(f: (bild: string) => void): () => void
    flaeche(r: { x: number; y: number; width: number; height: number } | null): void
    verdeckt(ja: boolean): void
    waehlen(id: number): void
    schliessen(id: number): void
    loesen(id: number): void
    gross(ja: boolean): void
  }
  // Updates aus Laborbuch\_Werkzeuge\Desktop-App oder OneDrive\Laborbuch-Updates: bereit, wenn der Installer ganz angekommen ist
  update: {
    pruefen(): Promise<{ neu: false } | { neu: true; version: string; bereit: boolean }>
    installieren(): Promise<{ fehler: string } | null> // null: die App schließt sich, der Installer startet
  }
  // Rückmeldung zur App in den geteilten Ordner Rückmeldungen (nur in der Testphase, main/rueckmeldung.ts)
  rueckmeldung: {
    moeglich(): Promise<boolean>
    bild(): Promise<string | null> // Vorschau des Bilds vom Fenster, das mitgeschickt werden kann
    senden(x: { text: string; mitBild: boolean; eintrag: string | null; bilder?: Uint8Array[] }): Promise<{ name: string } | { fehler: string }> // bilder: eigene Bildschirmfotos
  }
  apps: {
    stand(): Promise<AppsStand>
    vorschlaege(art: AppArt): Promise<AppVorschlag[]>
    waehlen(art: AppArt): Promise<AppVorschlag | { abgebrochen: true } | { fehler: string }> // Programm per Dateidialog
    verbinden(art: AppArt, exe: string, ort?: AppOrt): Promise<AppsStand | { fehler: string }> // mit ort: gleich als Standard dort
    trennen(id: string): Promise<AppsStand>
    standard(ort: AppOrt, id: string | null): Promise<AppsStand | { fehler: string }> // null: eingebautes Werkzeug
    // Schema eines Ansatzes im Zeichenprogramm öffnen; inhalt: die Zeichnung der App im Format des Programms
    // (base64 bei CDX), falls es noch keine passende Datei gibt
    strukturBearbeiten(app: string, ordner: string, id: string, inhalt: string | null, feld?: number): Promise<{ datei: string; neu: boolean; chemdraw: boolean } | { fehler: string }>
    // Peptid aus der Sequenz (SMILES) als neue ChemDraw-Datei des Schemas zeichnen und in ChemDraw öffnen
    peptidZeichnen(app: string, ordner: string, id: string, smiles: string): Promise<{ datei: string } | { fehler: string }>
    nmrOeffnen(app: string, pfad: string, experiment?: string): Promise<{ fehler: string } | { dokument: string } | null> // null: geöffnet; dokument: in MestReNova gespeicherte Fassung geöffnet
    // LC-MS: Datei oder Ordner der Messung; eingebaut: das Programm liest dieses Format nicht (Grund), dann das eigene Fenster
    datenOeffnen(app: string, pfad: string): Promise<{ fehler: string } | { eingebaut: string } | null>
    beiAenderung(fn: (stand: AppsStand) => void): () => void
  }
  // Export speichern: fragt nach dem Ort (Vorschlag: name im Nextcloud-Hauptordner); PDF aus HTML-Seiten
  pptSpeichern(daten: Uint8Array, name: string): Promise<{ pfad: string } | { abgebrochen: true } | { fehler: string }>
  pdfSpeichern(html: string, name: string): Promise<{ pfad: string } | { abgebrochen: true } | { fehler: string }>
  csvSpeichern(text: string, name: string): Promise<{ pfad: string } | { abgebrochen: true } | { fehler: string }>
  exportOeffnen(pfad: string): Promise<{ fehler: string } | null> // nur eine Datei, die gerade exportiert wurde
  // Claude hat über die Werkzeuge der App einen Eintrag geändert; gibt eine Funktion zum Abmelden zurück
  beiAenderung?: (fn: (ordner: string | null) => void) => () => void // null: nur die Liste
  zeichnerOffen?: (offen: boolean) => void // der Zeichner füllt das Fenster: das X des Fensters schließt dann ihn
  textfeld?: (an: boolean) => void // Fokus in einem Textfeld: Strg+Plus/Minus gehören dann dem Feld (zoomTasten.ts)
  beiZeichnerSchliessen?: (fn: () => void) => () => void
  chat?: ChatApi
  terminal?: TerminalApi
}

// Zuordnung einer Bestandsliste (wie KatasterZuordnung in main/kataster.ts): Spalten als Buchstaben wie in Excel,
// kopfzeile 1 = erste Zeile (fehlt: keine Kopfzeile), blaetter fehlt: alle Blätter
export type BestandsFeld = 'name' | 'formel' | 'cas' | 'menge' | 'einheit' | 'ort' | 'reinheit' | 'hersteller' | 'ghs'
export type BestandsZuordnung = { datei: string; blaetter?: string[]; kopfzeile?: number; spalten: Partial<Record<BestandsFeld, string>>; quelle?: string }
// die ersten Zeilen je Blatt (anzahl: alle Zeilen), dazu der Vorschlag oder die gespeicherte Zuordnung
export type BestandsAnsicht = { datei: string; blaetter: { blatt: string; anzahl: number; zeilen: string[][] }[]; vorschlag: BestandsZuordnung; gespeichert: boolean; quelle: string }
export type BestandsProbe = { anzahl: number; beispiele: KatasterStoff[] }

// Zeile aus dem Chemikalienkataster (Excel im Nextcloud-Hauptordner); ort: Blatt und Abschnitt
// ghs: Text der Spalte Gefahrensymbole wie in der Excel, z. B. „GHS05 · GHS07“ oder „keine Einstufung“
export type KatasterStoff = { name: string; formel?: string; cas?: string; ort: string; menge?: string; reinheit?: string; hersteller?: string; ghs?: string }

// Notizbuch (main/notizbuchAblage.ts)
export type NbEingefuegt =
  | { art: 'struktur'; datei: string; cdx: string; smiles?: string }
  | { art: 'bild'; datei: string; b?: number; h?: number }
  | { art: 'text'; text: string }
export type NotizbuchApi = {
  liste(): Promise<import('./notizbuch').NotizbuchKurz[]>
  // stand: Prüfsumme der Datei; schreibe mit stand schreibt nur, wenn die Datei noch so ist, sonst kommt sie zurück
  lies(name: string): Promise<(import('./notizbuch').Notizbuch & { stand: string }) | { fehler: string }>
  schreibe(name: string, nb: import('./notizbuch').Notizbuch, stand?: string): Promise<{ ok: true; stand: string } | { konflikt: true; nb: import('./notizbuch').Notizbuch; stand: string } | { fehler: string }>
  beiAenderung(fn: (name: string) => void): () => void // eine Seite wurde von außen geändert (Claude, anderer Rechner)
  beiBildAnfrage(fn: (anfrage: { id: string; name: string }) => void): () => void // Claude möchte die Seite sehen
  bildAntwort(id: string, daten: Uint8Array | null): Promise<void>
  neu(name: string, projekt?: string): Promise<{ name: string } | { fehler: string }>
  umbenennen(alt: string, neu: string): Promise<{ name: string } | { fehler: string }>
  loeschen(name: string): Promise<{ ok: true; ziel: string } | { fehler: string }>
  ablegen(name: string, dateiname: string, daten: Uint8Array): Promise<{ pfad: string; voll: string } | { fehler: string }>
  einfuegen(name: string): Promise<NbEingefuegt | { keine: true } | { fehler: string }>
  struktur(name: string, smiles: string): Promise<NbEingefuegt | { fehler: string }>
  // leere Zeichnung anlegen und in ChemDraw öffnen; bild: wo das Bild nach dem Speichern liegt
  strukturNeu(name: string): Promise<{ bild: string; cdx: string; seit: number } | { fehler: string }>
  // Fläche als PNG (HTML in Bildpunkten, Bilder über lbdatei:) und PNG speichern (Ort im Dialog)
  bild(html: string, b: number, h: number): Promise<{ daten: Uint8Array } | { fehler: string }>
  pngSpeichern(daten: Uint8Array, name: string): Promise<{ pfad: string } | { abgebrochen: true } | { fehler: string }>
}
