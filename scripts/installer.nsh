!define MCS_SCRIPTS_DIR "${__FILEDIR__}"
!include /NONFATAL "${MCS_SCRIPTS_DIR}\_esp32_embed.nsh"

!macro customInstall
  ; Skip online ESP32 download during headless silent install (/S)
  ; unless explicitly requested via MCS_PREINSTALL_ESP32=1.
  ; Offline archives (embedded inside Setup or placed beside Setup.exe)
  ; are ALWAYS extracted cleanly even in silent mode.
  ReadEnvStr $R0 "MCS_PREINSTALL_ESP32"
  StrCpy $R1 "0"
  IfSilent _mcs_silent_flag _mcs_prepare_esp32

_mcs_silent_flag:
  StrCmp $R0 "1" _mcs_prepare_esp32 _mcs_mark_skip_online

_mcs_mark_skip_online:
  StrCpy $R1 "1"

_mcs_prepare_esp32:
  InitPluginsDir
  File /oname=$PLUGINSDIR\installer-esp32.ps1 "${MCS_SCRIPTS_DIR}\installer-esp32.ps1"

!ifdef MCS_EMBED_ESP32
  DetailPrint "Mengekstrak pakej luar talian core & toolchain ESP32 (tanpa internet)..."
  SetCompress off
  File /oname=$PLUGINSDIR\esp32-toolchain-win64.7z "${MCS_ESP32_7Z_PATH}"
  SetCompress auto
  StrCmp $R1 "1" _mcs_run_embedded_no_online _mcs_run_embedded_allow_online

_mcs_run_embedded_no_online:
  nsExec::ExecToLog 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\installer-esp32.ps1" -InstDir "$INSTDIR." -ExeDir "$EXEDIR." -EmbeddedArchive "$PLUGINSDIR\esp32-toolchain-win64.7z" -SkipOnline'
  Pop $0
  Goto _mcs_cleanup_esp32

_mcs_run_embedded_allow_online:
  nsExec::ExecToLog 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\installer-esp32.ps1" -InstDir "$INSTDIR." -ExeDir "$EXEDIR." -EmbeddedArchive "$PLUGINSDIR\esp32-toolchain-win64.7z"'
  Pop $0
  Goto _mcs_cleanup_esp32
!else
  DetailPrint "Menyemak & memprapasang toolchain ESP32 (esp32:esp32)..."
  StrCmp $R1 "1" _mcs_run_ext_no_online _mcs_run_ext_allow_online

_mcs_run_ext_no_online:
  nsExec::ExecToLog 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\installer-esp32.ps1" -InstDir "$INSTDIR." -ExeDir "$EXEDIR." -SkipOnline'
  Pop $0
  Goto _mcs_cleanup_esp32

_mcs_run_ext_allow_online:
  nsExec::ExecToLog 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\installer-esp32.ps1" -InstDir "$INSTDIR." -ExeDir "$EXEDIR."'
  Pop $0
!endif

_mcs_cleanup_esp32:
  Delete "$PLUGINSDIR\esp32-toolchain-win64.7z"
  Delete "$PLUGINSDIR\installer-esp32.ps1"
!macroend
