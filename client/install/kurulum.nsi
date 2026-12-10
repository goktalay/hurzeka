; Hürzeka Code Windows kurulum sihirbazı. Derleme: makensis -DVERSION=x.y.z -DSRC=<derlenen dosyaların klasörü> -DOUT=<çıktı> kurulum.nsi
; Yalnızca oturum açan kullanıcı için kurar (yönetici izni istemez): %LOCALAPPDATA%\Hurzeka
Unicode true
SetCompressor /SOLID lzma
RequestExecutionLevel user
!include "MUI2.nsh"
!include "FileFunc.nsh"

!define APP "Hürzeka Code"
!define REG "Software\Microsoft\Windows\CurrentVersion\Uninstall\HurzekaCode"
!define RUN "Software\Microsoft\Windows\CurrentVersion\Run"

Name "${APP}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Hurzeka"
InstallDirRegKey HKCU "${REG}" "InstallLocation"
BrandingText "${APP} ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "FileDescription" "${APP} kurulumu"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "hurzeka.com"

!define MUI_ICON "..\hurzeka.ico"
!define MUI_UNICON "..\hurzeka.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\Hurzeka-Code.exe"
!define MUI_FINISHPAGE_RUN_TEXT "$(RunNow)"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Turkish"
!insertmacro MUI_LANGUAGE "English"

LangString RunNow ${LANG_TURKISH} "Hürzeka Code'u şimdi aç"
LangString RunNow ${LANG_ENGLISH} "Open Hürzeka Code now"
LangString SecApp ${LANG_TURKISH} "Hürzeka Code (gerekli)"
LangString SecApp ${LANG_ENGLISH} "Hürzeka Code (required)"
LangString SecDesk ${LANG_TURKISH} "Masaüstü kısayolu"
LangString SecDesk ${LANG_ENGLISH} "Desktop shortcut"
LangString SecAuto ${LANG_TURKISH} "Windows ile birlikte başlat (bildirim alanında)"
LangString SecAuto ${LANG_ENGLISH} "Start with Windows (in the notification area)"
LangString SecPath ${LANG_TURKISH} "Terminalde 'hurzeka' komutu (PATH'e ekle)"
LangString SecPath ${LANG_ENGLISH} "'hurzeka' command in the terminal (add to PATH)"
LangString DescApp ${LANG_TURKISH} "Pencereli uygulama, terminal programı ve Başlat menüsü kısayolu."
LangString DescApp ${LANG_ENGLISH} "The windowed app, the terminal program and a Start menu shortcut."
LangString DescDesk ${LANG_TURKISH} "Masaüstüne Hürzeka Code kısayolu koyar."
LangString DescDesk ${LANG_ENGLISH} "Puts a Hürzeka Code shortcut on the desktop."
LangString DescAuto ${LANG_TURKISH} "Bilgisayar açılınca uygulama bildirim alanında başlar. Sonradan simgenin menüsünden ya da sitedeki ayarlardan değiştirilebilir."
LangString DescAuto ${LANG_ENGLISH} "The app starts in the notification area when the computer starts. You can change this later from the icon's menu or the site settings."
LangString DescPath ${LANG_TURKISH} "Proje klasöründe 'hurzeka' yazarak terminalden kullanmak için."
LangString DescPath ${LANG_ENGLISH} "Lets you run 'hurzeka' in a project folder from the terminal."
LangString Running ${LANG_TURKISH} "Hürzeka Code açık. Kuruluma devam etmek için önce kapat (bildirim alanındaki simge > Çıkış)."
LangString Running ${LANG_ENGLISH} "Hürzeka Code is running. Quit it first (notification area icon > Quit) to continue."

; Açık uygulama dosyası değiştirilemez: uygulamanın tek-kopya kapısı (127.0.0.1:47613) dinleniyorsa kullanıcı uyarılır.
!macro CheckRunning
  retry:
  ClearErrors
  FileOpen $0 "$INSTDIR\Hurzeka-Code.exe" a
  IfErrors 0 free
  IfFileExists "$INSTDIR\Hurzeka-Code.exe" 0 done
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(Running)" IDRETRY retry
  Abort
  free:
  FileClose $0
  done:
!macroend

Section "$(SecApp)" SApp
  SectionIn RO
  !insertmacro CheckRunning
  SetOutPath "$INSTDIR"
  File "/oname=Hurzeka-Code.exe" "${SRC}\hurzeka-code-windows-amd64.exe"
  File "/oname=hurzeka.exe" "${SRC}\hurzeka-windows-amd64.exe"
  File "..\hurzeka.ico"
  WriteUninstaller "$INSTDIR\Kaldir.exe"
  CreateShortcut "$SMPROGRAMS\Hurzeka Code.lnk" "$INSTDIR\Hurzeka-Code.exe" "" "$INSTDIR\Hurzeka-Code.exe" 0
  WriteRegStr HKCU "${REG}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${REG}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REG}" "Publisher" "hurzeka.com"
  WriteRegStr HKCU "${REG}" "URLInfoAbout" "https://hurzeka.com"
  WriteRegStr HKCU "${REG}" "DisplayIcon" "$INSTDIR\Hurzeka-Code.exe"
  WriteRegStr HKCU "${REG}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REG}" "UninstallString" '"$INSTDIR\Kaldir.exe"'
  WriteRegDWORD HKCU "${REG}" "NoModify" 1
  WriteRegDWORD HKCU "${REG}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${REG}" "EstimatedSize" "$0"
SectionEnd

Section "$(SecDesk)" SDesk
  CreateShortcut "$DESKTOP\Hurzeka Code.lnk" "$INSTDIR\Hurzeka-Code.exe" "" "$INSTDIR\Hurzeka-Code.exe" 0
SectionEnd

Section /o "$(SecAuto)" SAuto
  WriteRegStr HKCU "${RUN}" "HurzekaCode" '"$INSTDIR\Hurzeka-Code.exe" --tray'
SectionEnd

Section "$(SecPath)" SPath
  ; Kullanıcının PATH değişkenine kurulum klasörü eklenir (zaten varsa dokunulmaz). Klasör adı ortam değişkeniyle verilir: tırnak sorunu olmaz.
  System::Call 'Kernel32::SetEnvironmentVariable(t "HURZEKA_DIR", t "$INSTDIR")'
  nsExec::Exec `powershell -NoProfile -NonInteractive -Command "$$d=$$env:HURZEKA_DIR; $$p=[Environment]::GetEnvironmentVariable('Path','User'); if (($$p -split ';') -notcontains $$d) { [Environment]::SetEnvironmentVariable('Path', ($$p.TrimEnd(';') + ';' + $$d).TrimStart(';'), 'User') }"`
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SApp} "$(DescApp)"
  !insertmacro MUI_DESCRIPTION_TEXT ${SDesk} "$(DescDesk)"
  !insertmacro MUI_DESCRIPTION_TEXT ${SAuto} "$(DescAuto)"
  !insertmacro MUI_DESCRIPTION_TEXT ${SPath} "$(DescPath)"
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Function .onInit
  ; Sistem dili Türkçe değilse İngilizce kurulum
  System::Call 'kernel32::GetUserDefaultUILanguage() i .r0'
  IntOp $0 $0 & 0x3FF
  StrCmp $0 31 0 +3
    StrCpy $LANGUAGE ${LANG_TURKISH}
    Goto +2
    StrCpy $LANGUAGE ${LANG_ENGLISH}
FunctionEnd

Function un.onInit
  System::Call 'kernel32::GetUserDefaultUILanguage() i .r0'
  IntOp $0 $0 & 0x3FF
  StrCmp $0 31 0 +3
    StrCpy $LANGUAGE ${LANG_TURKISH}
    Goto +2
    StrCpy $LANGUAGE ${LANG_ENGLISH}
FunctionEnd

Section "Uninstall"
  !insertmacro CheckRunning
  Delete "$INSTDIR\Hurzeka-Code.exe"
  Delete "$INSTDIR\hurzeka.exe"
  Delete "$INSTDIR\hurzeka.ico"
  Delete "$INSTDIR\Kaldir.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Hurzeka Code.lnk"
  Delete "$DESKTOP\Hurzeka Code.lnk"
  DeleteRegValue HKCU "${RUN}" "HurzekaCode"
  DeleteRegKey HKCU "${REG}"
  System::Call 'Kernel32::SetEnvironmentVariable(t "HURZEKA_DIR", t "$INSTDIR")'
  nsExec::Exec `powershell -NoProfile -NonInteractive -Command "$$d=$$env:HURZEKA_DIR; $$p=[Environment]::GetEnvironmentVariable('Path','User'); [Environment]::SetEnvironmentVariable('Path', (($$p -split ';' | Where-Object { $$_ -and $$_ -ne $$d }) -join ';'), 'User')"`
  ; Bağlantı anahtarı ve ayarlar (%APPDATA%\hurzeka) bilerek bırakılır: yeniden kurunca giriş gerekmez.
SectionEnd
