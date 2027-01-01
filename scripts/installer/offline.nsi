Unicode true
!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!ifdef SIGN_COMMAND
  !uninstfinalize '${SIGN_COMMAND} "%1"'
!endif
Name "DevPulse ${VERSION}"
OutFile "${OFFLINE_OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\DevPulse"
InstallDirRegKey HKCU "Software\DevPulse" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 32
Icon "${ICON}"
VIProductVersion "${WIN_VERSION}"
VIAddVersionKey /LANG=1033 "ProductName" "DevPulse"
VIAddVersionKey /LANG=1033 "CompanyName" "Cayn"
VIAddVersionKey /LANG=1033 "FileDescription" "DevPulse Windows installer"
VIAddVersionKey /LANG=1033 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1033 "LegalCopyright" "Copyright 2026 Cayn"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_BGCOLOR "080808"
!define MUI_TEXTCOLOR "FFFFFF"
!define MUI_ABORTWARNING
!define MUI_WELCOMEFINISHPAGE_BITMAP "${ART}\welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${ART}\welcome.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "${ART}\header.bmp"
!define MUI_WELCOMEPAGE_TITLE "Your workspace starts here."
!define MUI_WELCOMEPAGE_TEXT "DevPulse ${VERSION}$\r$\n$\r$\nCode, agents and deployments. One place to get back to work.$\r$\n$\r$\nChoose your installation folder and shortcuts. Existing projects, connected accounts and preferences are preserved during upgrades.$\r$\n$\r$\nClose DevPulse before continuing."
!define MUI_FINISHPAGE_TITLE "Ready for your next idea."
!define MUI_FINISHPAGE_TEXT "DevPulse ${VERSION} is installed.$\r$\n$\r$\nOpen a project, connect your tools and start building."
!define MUI_INSTFILESPAGE_COLORS "EEEEEE 080808"
Var TestInstall
Function .onInit
  StrCpy $TestInstall "0"
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/TESTINSTALL" $1
  IfErrors +2
  StrCpy $TestInstall "1"
FunctionEnd
Function ThemePage
  SetCtlColors $HWNDPARENT FFFFFF 080808
  GetDlgItem $0 $HWNDPARENT 1037
  SetCtlColors $0 FFFFFF 080808
FunctionEnd
!define MUI_PAGE_CUSTOMFUNCTION_SHOW ThemePage
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_SHOW ThemePage
!insertmacro MUI_PAGE_DIRECTORY
!define MUI_PAGE_CUSTOMFUNCTION_SHOW ThemePage
!insertmacro MUI_PAGE_COMPONENTS
!define MUI_PAGE_CUSTOMFUNCTION_SHOW ThemePage
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\app\DevPulse.exe"
!define MUI_PAGE_CUSTOMFUNCTION_SHOW ThemePage
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Function .onVerifyInstDir
  IfFileExists "$INSTDIR\app\*.*" 0 done
  IfFileExists "$INSTDIR\app\.devpulse-install" done
  Abort
  done:
FunctionEnd
Section "DevPulse workspace (required)"
  SectionIn RO
  SetShellVarContext current
  IfFileExists "$INSTDIR\app\DevPulse.exe" check_running ready
  check_running:
  ClearErrors
  FileOpen $0 "$INSTDIR\app\DevPulse.exe" a
  IfErrors in_use
  FileClose $0
  Goto ready
  in_use:
  IfSilent failed
  MessageBox MB_RETRYCANCEL|MB_ICONINFORMATION "Close DevPulse before updating. Your workspace will be available after installation." IDRETRY check_running
  failed:
  SetErrorLevel 2
  Quit
  ready:
  SetOutPath "$INSTDIR\app"
  ClearErrors
  ; NSIS treats the extensionless `*` pattern inconsistently on some Windows
  ; systems during extraction. Use the complete-file pattern so Electron's
  ; root runtime files and every nested resource are unpacked.
  File /r "${APP_DIR}\*.*"
  IfErrors copy_failed
  FileOpen $0 "$INSTDIR\app\.devpulse-install" w
  FileWrite $0 "DevPulse ${VERSION}"
  FileClose $0
  WriteUninstaller "$INSTDIR\Uninstall DevPulse.exe"
  StrCmp $TestInstall "1" isolated
  CreateShortCut "$SMPROGRAMS\DevPulse.lnk" "$INSTDIR\app\DevPulse.exe"
  WriteRegStr HKCU "Software\DevPulse" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\DevPulse" "DisplayName" "DevPulse"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\DevPulse" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\DevPulse" "DisplayIcon" "$INSTDIR\app\DevPulse.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\DevPulse" "UninstallString" '"$INSTDIR\Uninstall DevPulse.exe"'
  Goto finished
  isolated:
  FileOpen $0 "$INSTDIR\.devpulse-test-install" w
  FileWrite $0 "Isolated installer verification"
  FileClose $0
  Goto finished
  copy_failed:
  IfSilent +2
  MessageBox MB_ICONSTOP "Some files could not be installed. Check free disk space and folder permissions, then run this installer again. Your personal workspace data has not been removed."
  SetErrorLevel 3
  Quit
  finished:
SectionEnd
Section "Desktop shortcut"
  StrCmp $TestInstall "1" skip_shortcut
  CreateShortCut "$DESKTOP\DevPulse.lnk" "$INSTDIR\app\DevPulse.exe"
  skip_shortcut:
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  IfFileExists "$INSTDIR\app\.devpulse-install" 0 end
  ; Remove only packaged files, leaving user additions and profiles.
  !include "${UNINSTALL_LIST}"
  Delete "$INSTDIR\app\.devpulse-install"
  RMDir "$INSTDIR\app"
  IfFileExists "$INSTDIR\.devpulse-test-install" isolated_uninstall
  Delete "$SMPROGRAMS\DevPulse.lnk"
  Delete "$DESKTOP\DevPulse.lnk"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\DevPulse"
  DeleteRegKey HKCU "Software\DevPulse"
  Goto remove_uninstaller
  isolated_uninstall:
  Delete "$INSTDIR\.devpulse-test-install"
  remove_uninstaller:
  Delete "$INSTDIR\Uninstall DevPulse.exe"
  RMDir "$INSTDIR"
  end:
SectionEnd
