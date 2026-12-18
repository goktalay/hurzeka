; Hürzeka Code Windows kurulum sihirbazı. Derleme: makensis -DVERSION=x.y.z -DSRC=<derlenen dosyaların klasörü> -DOUT=<çıktı> kurulum.nsi
; Yalnızca oturum açan kullanıcı için kurar (yönetici izni istemez): %LOCALAPPDATA%\Hurzeka
; Tek tıkla kurulum: soru sormaz, kısa bir ilerleme penceresi gösterir, bitince uygulamayı açar.
; Başlat menüsüne ve masaüstüne kısayol koyar, 'hurzeka' komutunu PATH'e ekler. Windows ile birlikte başlatma
; uygulamanın bildirim alanı menüsünden ya da sitedeki ayarlardan açılır.
Unicode true
SetCompressor /SOLID lzma
RequestExecutionLevel user
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "x64.nsh" ; ARM64 Windows ayrımı için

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
AutoCloseWindow true
ShowInstDetails nevershow

!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Turkish"
!insertmacro MUI_LANGUAGE "English"

LangString Running ${LANG_TURKISH} "Hürzeka Code açık. Kuruluma devam etmek için önce kapat (bildirim alanındaki simge > Çıkış)."
LangString Running ${LANG_ENGLISH} "Hürzeka Code is running. Quit it first (notification area icon > Quit) to continue."

; Açık uygulama dosyası değiştirilemez: uygulamanın tek-kopya kapısı (127.0.0.1:47613) dinleniyorsa kullanıcı uyarılır.
!macro CheckRunning
  ; Açık uygulama kapatılır: yeniden kurulumda dosyası değiştirilebilsin.
  nsExec::Exec 'taskkill /F /IM Hurzeka-Code.exe'
  Pop $0
  Sleep 700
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

Section "Hürzeka Code"
  !insertmacro CheckRunning
  SetOutPath "$INSTDIR"
  ${If} ${IsNativeARM64} ; ARM işlemcili Windows: öykünme olmadan kendi dosyaları kurulur
    File "/oname=Hurzeka-Code.exe" "${SRC}\hurzeka-code-windows-arm64.exe"
    File "/oname=hurzeka.exe" "${SRC}\hurzeka-windows-arm64.exe"
  ${Else}
    File "/oname=Hurzeka-Code.exe" "${SRC}\hurzeka-code-windows-amd64.exe"
    File "/oname=hurzeka.exe" "${SRC}\hurzeka-windows-amd64.exe"
  ${EndIf}
  File "..\hurzeka.ico"
  WriteUninstaller "$INSTDIR\Kaldir.exe"
  ; Eski sürümlerin noktasız adlı kısayolları kaldırılır; Başlat menüsünde ve masaüstünde tek kısayol kalır.
  Delete "$SMPROGRAMS\Hurzeka Code.lnk"
  Delete "$DESKTOP\Hurzeka Code.lnk"
  CreateShortcut "$SMPROGRAMS\Hürzeka Code.lnk" "$INSTDIR\Hurzeka-Code.exe" "" "$INSTDIR\Hurzeka-Code.exe" 0
  CreateShortcut "$DESKTOP\Hürzeka Code.lnk" "$INSTDIR\Hurzeka-Code.exe" "" "$INSTDIR\Hurzeka-Code.exe" 0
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

Section "PATH"
  ; Kullanıcının PATH değişkenine kurulum klasörü eklenir (zaten varsa dokunulmaz). Klasör adı ortam değişkeniyle verilir: tırnak sorunu olmaz.
  System::Call 'Kernel32::SetEnvironmentVariable(t "HURZEKA_DIR", t "$INSTDIR")'
  nsExec::Exec `powershell -NoProfile -NonInteractive -Command "$$d=$$env:HURZEKA_DIR; $$p=[Environment]::GetEnvironmentVariable('Path','User'); if (($$p -split ';') -notcontains $$d) { [Environment]::SetEnvironmentVariable('Path', ($$p.TrimEnd(';') + ';' + $$d).TrimStart(';'), 'User') }"`
SectionEnd

Function .onInstSuccess
  IfSilent +2
  Exec '"$INSTDIR\Hurzeka-Code.exe"'
FunctionEnd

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
  Delete "$SMPROGRAMS\Hürzeka Code.lnk"
  Delete "$DESKTOP\Hürzeka Code.lnk"
  DeleteRegValue HKCU "${RUN}" "HurzekaCode"
  DeleteRegKey HKCU "${REG}"
  System::Call 'Kernel32::SetEnvironmentVariable(t "HURZEKA_DIR", t "$INSTDIR")'
  nsExec::Exec `powershell -NoProfile -NonInteractive -Command "$$d=$$env:HURZEKA_DIR; $$p=[Environment]::GetEnvironmentVariable('Path','User'); [Environment]::SetEnvironmentVariable('Path', (($$p -split ';' | Where-Object { $$_ -and $$_ -ne $$d }) -join ';'), 'User')"`
  ; Bağlantı anahtarı ve ayarlar (%APPDATA%\hurzeka) bilerek bırakılır: yeniden kurunca giriş gerekmez.
SectionEnd
