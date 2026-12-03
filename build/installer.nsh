; Eigene Zusätze zum Installer (electron-builder bindet build/installer.nsh von selbst ein, vor seiner Vorlage).

; scharf auf skalierten Bildschirmen (125 %, 150 %): Windows vergrößert sonst Fenster und Bild unscharf
ManifestDPIAware true

; Sprache vor der Installation wählen (Wunsch vom 28.10.2026): das kleine Auswahlfenster von NSIS mit Deutsch
; und English (installerLanguages in package.json), vorgewählt die Sprache von Windows. Nur bei der ersten
; Installation, nicht bei Updates (--updated) und nicht still (/S). Die Wahl bestimmt das Startbild und geht über
; sprache.txt im Programmordner an die App (customInstall unten, src/main/installerSprache.ts).
!macro preInit
  ${ifNot} ${isUpdated}
  ${andIfNot} ${Silent}
    !insertmacro MUI_LANGDLL_DISPLAY
  ${endIf}
!macroend

; Das Installationsfenster sieht aus wie das Startbild (Wunsch, wie bei einem Spiel): rahmenlos mit runden
; Ecken, das Bild (build/installer-splash.bmp, 800 x 450, aus npm run installer-bild) als Hintergrund, darauf nur der
; Fortschrittsbalken an der Stelle der Linie im Bild. Vorher erschien erst das Bild, dann das alte Fenster.
!define LB_B 800
!define LB_H 450
!define MUI_CUSTOMFUNCTION_GUIINIT laborbuchFensterVorbereiten
; gilt für die erste Seite, das ist im Ein-Klick-Installer die Fortschrittsseite
!define MUI_PAGE_CUSTOMFUNCTION_SHOW laborbuchFortschrittZeigen

; Der Ein-Klick-Installer von electron-builder zeigt beim Start der Installation ein eigenes Fenster (SpiderBanner:
; grau, grüner Balken, als zweite Seite im Fenster) und versteckt darunter die Fortschrittsseite; so erschien am
; 25.10.2026 wieder das alte Fenster. Direkt danach prüft er, ob die App läuft. An dieser Stelle (customCheckAppRunning)
; kommt das eigene Fenster zurück, danach folgt die Prüfung wie bei electron-builder. Der Deinstaller läuft still.
; Mit eigenem customCheckAppRunning bindet electron-builder seine Prozessabfrage nicht selbst ein; die normale
; Prüfung (_CHECK_APP_RUNNING) braucht sie aber
!include "getProcessInfo.nsh"
Var pid
!macro customCheckAppRunning
  !ifndef BUILD_UNINSTALLER
    Call laborbuchBannerWeg
  !endif
  !insertmacro IS_POWERSHELL_AVAILABLE
  !insertmacro _CHECK_APP_RUNNING
!macroend

; Verknüpfung „Laborbuch“ mit dem Symbol der App neben dem Installer (Wunsch vom 25.10.2026): wer ihn aus dem
; Ordner Desktop-App in der Nextcloud startet, findet die App danach gleich daneben. Ziel, Symbol und Arbeitsordner
; stehen mit %LOCALAPPDATA% darin; so findet die Verknüpfung die App auch auf dem anderen Rechner mit anderem
; Benutzernamen, wenn die Nextcloud sie dorthin bringt (geprüft mit einer Probe: fehlt das ursprüngliche Ziel, nimmt
; Windows den Pfad mit der Variablen). Beim Update (läuft aus dem Temp-Ordner, --updated) nicht.
!macro customInstall
  ${ifNot} ${isUpdated}
    Push $R0
    Push $R1
    Push $R2
    ; gewählte Sprache für den ersten Start der App (src/main/installerSprache.ts)
    ${if} $LANGUAGE == 1031
      StrCpy $R0 "de"
    ${else}
      StrCpy $R0 "en"
    ${endIf}
    FileOpen $R1 "$INSTDIR\sprache.txt" w
    FileWrite $R1 $R0
    FileClose $R1
    StrLen $R0 $LOCALAPPDATA
    StrCpy $R1 $INSTDIR $R0
    StrCpy $R2 $INSTDIR "" $R0
    ${if} $R1 == $LOCALAPPDATA
      StrCpy $R2 "%LOCALAPPDATA%$R2"
    ${else}
      StrCpy $R2 $INSTDIR
    ${endIf}
    ; der Arbeitsordner der Verknüpfung ist $OUTDIR
    Push $OUTDIR
    StrCpy $OUTDIR $R2
    CreateShortCut "$EXEDIR\${SHORTCUT_NAME}.lnk" "$R2\${APP_EXECUTABLE_FILENAME}" "" "$R2\${APP_EXECUTABLE_FILENAME}" 0 "" "" "${APP_DESCRIPTION}"
    Pop $OUTDIR
    Pop $R2
    Pop $R1
    Pop $R0
  ${endIf}
!macroend

!ifndef BUILD_UNINSTALLER
Function laborbuchBannerWeg
  Push $0
  Push $1
  ; erste Seite im Fenster: die Fortschrittsseite; die zweite: das Fenster von SpiderBanner
  FindWindow $0 "#32770" "" $HWNDPARENT
  FindWindow $1 "#32770" "" $HWNDPARENT $0
  IntCmp $1 0 banner_fertig
    ShowWindow $1 0
  banner_fertig:
  Call laborbuchMitte
  ShowWindow $0 5
  ShowWindow $HWNDPARENT 5
  Pop $1
  Pop $0
FunctionEnd

; Fenster in der Größe des Startbilds mittig in den Arbeitsbereich (ohne Taskleiste); nur im Installer gebraucht
Function laborbuchMitte
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  System::Call "*(i, i, i, i) p .r1"
  System::Call "user32::SystemParametersInfoW(i 0x30, i 0, p r1, i 0)"
  System::Call "*$1(i .r2, i .r3, i .r4, i .r5)"
  System::Free $1
  IntOp $6 $4 - $2
  IntOp $6 $6 - ${LB_B}
  IntOp $6 $6 / 2
  IntOp $6 $6 + $2
  IntOp $7 $5 - $3
  IntOp $7 $7 - ${LB_H}
  IntOp $7 $7 / 2
  IntOp $7 $7 + $3
  ; nach vorn (HWND_TOP), sichtbar, Rahmen neu berechnen
  System::Call "user32::SetWindowPos(p $HWNDPARENT, p 0, i r6, i r7, i ${LB_B}, i ${LB_H}, i 0x0060)"
  ; runde Ecken wie im Bild (Radius 27,5 px); SpiderBanner setzt sonst seine eigene, kleine Form
  System::Call "gdi32::CreateRoundRectRgn(i 0, i 0, i 801, i 451, i 55, i 55) p .r1"
  System::Call "user32::SetWindowRgn(p $HWNDPARENT, p r1, i 1)"
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
FunctionEnd
!endif

Function laborbuchFensterVorbereiten
  InitPluginsDir
  ; Startbild in der Sprache des Installers: deutsch, wenn Windows deutsch eingestellt ist (auch Österreich, Schweiz),
  ; sonst englisch (Wunsch vom 28.10.2026); die Sprache wählt der Installer selbst nach Windows
  StrCmp $LANGUAGE 1031 0 startbild_englisch
    File "/oname=$PLUGINSDIR\startbild.bmp" "${BUILD_RESOURCES_DIR}\installer-splash.bmp"
    Goto startbild_fertig
  startbild_englisch:
    File "/oname=$PLUGINSDIR\startbild.bmp" "${BUILD_RESOURCES_DIR}\installer-splash-en.bmp"
  startbild_fertig:
  ; ohne Titelleiste und Rahmen (WS_CAPTION, WS_THICKFRAME, WS_SYSMENU, Minimieren, Maximieren; Randstile)
  System::Call "user32::GetWindowLongW(p $HWNDPARENT, i -16) i .r0"
  IntOp $0 $0 & 0xFF30FFFF
  System::Call "user32::SetWindowLongW(p $HWNDPARENT, i -16, i r0)"
  System::Call "user32::GetWindowLongW(p $HWNDPARENT, i -20) i .r0"
  IntOp $0 $0 & 0xFFFFFCFE
  System::Call "user32::SetWindowLongW(p $HWNDPARENT, i -20, i r0)"
  ; mittig im Arbeitsbereich (ohne Taskleiste)
  System::Call "*(i, i, i, i) p .r1"
  System::Call "user32::SystemParametersInfoW(i 0x30, i 0, p r1, i 0)"
  System::Call "*$1(i .r2, i .r3, i .r4, i .r5)"
  System::Free $1
  IntOp $6 $4 - $2
  IntOp $6 $6 - ${LB_B}
  IntOp $6 $6 / 2
  IntOp $6 $6 + $2
  IntOp $7 $5 - $3
  IntOp $7 $7 - ${LB_H}
  IntOp $7 $7 / 2
  IntOp $7 $7 + $3
  System::Call "user32::SetWindowPos(p $HWNDPARENT, p 0, i r6, i r7, i ${LB_B}, i ${LB_H}, i 0x0024)"
  ; runde Ecken wie im Bild (Radius 27,5 px)
  System::Call "gdi32::CreateRoundRectRgn(i 0, i 0, i 801, i 451, i 55, i 55) p .r0"
  System::Call "user32::SetWindowRgn(p $HWNDPARENT, p r0, i 1)"
  ; Knöpfe, Kopf und Linien des Rahmens ausblenden; die Seite selbst kommt später und wird in ...Zeigen eingerichtet
  System::Call "user32::GetWindow(p $HWNDPARENT, i 5) p .r1"
  rahmen_schleife:
    IntCmp $1 0 rahmen_fertig
    ShowWindow $1 0
    System::Call "user32::GetWindow(p r1, i 2) p .r1"
    Goto rahmen_schleife
  rahmen_fertig:
FunctionEnd

Function laborbuchFortschrittZeigen
  ; die Seite füllt das ganze Fenster
  FindWindow $0 "#32770" "" $HWNDPARENT
  ShowWindow $0 5
  System::Call "user32::SetWindowPos(p r0, p 0, i 0, i 0, i ${LB_B}, i ${LB_H}, i 0x0004)"
  ; auf der Seite nur den Balken (1004) lassen
  GetDlgItem $1 $0 1004
  System::Call "user32::GetWindow(p r0, i 5) p .r2"
  seite_schleife:
    IntCmp $2 0 seite_fertig
    StrCmp $2 $1 seite_weiter
    ShowWindow $2 0
  seite_weiter:
    System::Call "user32::GetWindow(p r2, i 2) p .r2"
    Goto seite_schleife
  seite_fertig:
  ; das Bild als Hintergrund (STATIC mit SS_BITMAP), ganz nach hinten
  System::Call 'user32::CreateWindowExW(i 0, w "STATIC", w "", i 0x5000000E, i 0, i 0, i ${LB_B}, i ${LB_H}, p r0, p 0, p 0, p 0) p .r3'
  System::Call 'user32::LoadImageW(p 0, w "$PLUGINSDIR\startbild.bmp", i 0, i 0, i 0, i 0x10) p .r4'
  SendMessage $3 0x172 0 $4
  System::Call "user32::SetWindowPos(p r3, p 1, i 0, i 0, i 0, i 0, i 0x0013)"
  ; Balken ohne Windows-Design, glatt, ohne Rand, in den Farben der App, über der Linie im Bild
  System::Call 'uxtheme::SetWindowTheme(p r1, w " ", w " ")'
  System::Call "user32::GetWindowLongW(p r1, i -16) i .r5"
  IntOp $5 $5 & 0xFF7FFFFF
  IntOp $5 $5 | 0x00000001
  System::Call "user32::SetWindowLongW(p r1, i -16, i r5)"
  System::Call "user32::GetWindowLongW(p r1, i -20) i .r5"
  IntOp $5 $5 & 0xFFFFFDFF
  System::Call "user32::SetWindowLongW(p r1, i -20, i r5)"
  SendMessage $1 0x2001 0 0x005E2A4A
  SendMessage $1 0x0409 0 0x005AA6F2
  System::Call "user32::SetWindowPos(p r1, p 0, i 40, i 377, i 720, i 8, i 0x0024)"
FunctionEnd
