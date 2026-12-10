; Project-owned installer. Uses only the verified official NSIS core, no external plugin.
Unicode true
ManifestDPIAware true
ManifestDPIAwareness PerMonitorV2
!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include x64.nsh
!ifndef APP_KEY
  !define APP_KEY "com.youshengpu.desktop"
!endif
!ifndef PRODUCT_NAME
  !define PRODUCT_NAME "有声谱"
!endif
!ifndef APP_VERSION
  !define APP_VERSION "0.1.0"
!endif
!ifndef INPUT_EXE
  !error "INPUT_EXE must name the compiled Tauri executable"
!endif
!ifndef OUTPUT_INSTALLER
  !error "OUTPUT_INSTALLER must name a D-drive build artifact"
!endif
Name "${PRODUCT_NAME}"
OutFile "${OUTPUT_INSTALLER}"
InstallDir "D:\Apps\有声谱"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "${PRODUCT_NAME}"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"
Var RuntimeVersion
Var Marker

Function .onVerifyInstDir
  ClearErrors
  StrCpy $R9 $INSTDIR 3
  StrLen $R8 $INSTDIR
  ${If} $R9 != "D:\"
  ${OrIf} $R8 <= 3
    SetErrors
  ${EndIf}
FunctionEnd

Function .onInit
  ; NSIS silently normalizes some invalid /D= targets to InstallDir before .onInit.
  ; Validate the caller's original choice so a failed path cannot look like success.
  ClearErrors
  ; $CMDLINE also has /D= removed. Read the process command line through the core
  ; NSIS System plugin, which is part of the verified NSIS distribution.
  System::Call 'kernel32::GetCommandLineW() w.r0'
  ${GetOptions} $0 "/D=" $R9
  ${IfNot} ${Errors}
    StrCpy $INSTDIR $R9
  ${EndIf}
  Call .onVerifyInstDir
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONSTOP "请选择 D 盘内的独立安装文件夹。" /SD IDOK
    SetErrorLevel 2
    Abort
  ${EndIf}
  IfFileExists "$INSTDIR" 0 valid_initial_directory
  IfFileExists "$INSTDIR\." valid_initial_directory 0
  MessageBox MB_OK|MB_ICONSTOP "安装路径已被文件占用，请选择其他 D 盘文件夹。" /SD IDOK
  SetErrorLevel 4
  Abort
valid_initial_directory:
FunctionEnd

Section "有声谱" Main
  SetShellVarContext current
  Call .onVerifyInstDir
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONSTOP "请选择 D 盘内的独立安装文件夹。" /SD IDOK
    SetErrorLevel 2
    Abort
  ${EndIf}
  ; Same runtime registration checked by the pinned official Tauri WebView2 installer.
  ; No runtime is downloaded or installed by this package.
  SetRegView 32
  ReadRegStr $RuntimeVersion HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $RuntimeVersion == ""
    ReadRegStr $RuntimeVersion HKCU "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${EndIf}
  ${If} $RuntimeVersion == ""
  ${OrIf} $RuntimeVersion == "0.0.0.0"
    MessageBox MB_OK|MB_ICONSTOP "缺少 Microsoft Edge WebView2 Runtime。请先从微软官方网站安装运行时，再重新安装有声谱。此安装包不会自动向 C 盘安装运行时。" /SD IDOK
    SetErrorLevel 3
    Abort
  ${EndIf}
  ClearErrors
  CreateDirectory "$INSTDIR"
  SetOutPath "$INSTDIR"
  ${If} ${Errors}
    Goto write_failed
  ${EndIf}
  IfFileExists "$INSTDIR\youshengpu.exe" 0 stage_payload
  ClearErrors
  FileOpen $0 "$INSTDIR\.youshengpu-install" r
  FileRead $0 $Marker
  FileClose $0
  ${If} ${Errors}
  ${OrIf} $Marker != "${APP_KEY}"
    Goto write_failed
  ${EndIf}
stage_payload:
  SetOverwrite try
  ClearErrors
  File /oname=youshengpu.next.exe "${INPUT_EXE}"
  ${If} ${Errors}
    Goto write_failed
  ${EndIf}
  IfFileExists "$INSTDIR\youshengpu.previous.exe" write_failed 0
  IfFileExists "$INSTDIR\youshengpu.exe" 0 publish_new
  ClearErrors
  Rename "$INSTDIR\youshengpu.exe" "$INSTDIR\youshengpu.previous.exe"
  ${If} ${Errors}
    Goto write_failed
  ${EndIf}
publish_new:
  ClearErrors
  Rename "$INSTDIR\youshengpu.next.exe" "$INSTDIR\youshengpu.exe"
  ${If} ${Errors}
    Rename "$INSTDIR\youshengpu.previous.exe" "$INSTDIR\youshengpu.exe"
    Goto write_failed
  ${EndIf}
  Delete "$INSTDIR\youshengpu.previous.exe"
  ClearErrors
  FileOpen $0 "$INSTDIR\.youshengpu-install" w
  FileWrite $0 "${APP_KEY}"
  FileClose $0
  WriteUninstaller "$INSTDIR\uninstall.exe"
  ${If} ${Errors}
    Goto write_failed
  ${EndIf}
  ClearErrors
  CreateShortcut "$SMPROGRAMS\${PRODUCT_NAME}.lnk" "$INSTDIR\youshengpu.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_KEY}" "DisplayName" "${PRODUCT_NAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_KEY}" "UninstallString" '$\"$INSTDIR\uninstall.exe$\"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_KEY}" "QuietUninstallString" '$\"$INSTDIR\uninstall.exe$\" /S'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_KEY}" "NoRepair" 1
  ${If} ${Errors}
    Goto metadata_failed
  ${EndIf}
  Goto installed
write_failed:
  Delete "$INSTDIR\youshengpu.next.exe"
  MessageBox MB_OK|MB_ICONSTOP "无法写入安装目录。请检查 D 盘空间和目录权限，并先关闭有声谱后重试。安装器不会强制结束任何进程。" /SD IDOK
  SetErrorLevel 4
  Abort
metadata_failed:
  MessageBox MB_OK|MB_ICONSTOP "程序文件已写入，但无法完成快捷方式或卸载信息注册。请检查当前用户权限后重新安装。" /SD IDOK
  SetErrorLevel 5
  Abort
installed:
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  SetRegView 32
  StrCpy $R9 $INSTDIR 3
  ${If} $R9 != "D:\"
    Goto uninstall_failed
  ${EndIf}
  ClearErrors
  FileOpen $0 "$INSTDIR\.youshengpu-install" r
  FileRead $0 $Marker
  FileClose $0
  ${If} ${Errors}
  ${OrIf} $Marker != "${APP_KEY}"
    Goto uninstall_failed
  ${EndIf}
  ClearErrors
  Delete "$INSTDIR\youshengpu.exe"
  ${If} ${Errors}
    Goto uninstall_failed
  ${EndIf}
  Delete "$INSTDIR\youshengpu.next.exe"
  Delete "$INSTDIR\youshengpu.previous.exe"
  Delete "$SMPROGRAMS\${PRODUCT_NAME}.lnk"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_KEY}"
  Delete "$INSTDIR\.youshengpu-install"
  Delete "$INSTDIR\uninstall.exe"
  ; Deliberately non-recursive: user files and the separate D-drive library stay intact.
  RMDir "$INSTDIR"
  Goto uninstalled
uninstall_failed:
  MessageBox MB_OK|MB_ICONSTOP "无法卸载：请先关闭有声谱并确认安装目录完整。私人曲库和其他文件不会删除。" /SD IDOK
  SetErrorLevel 4
  Abort
uninstalled:
SectionEnd
