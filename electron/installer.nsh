; AVHub NSIS installer/uninstaller data-preservation hook.
; Prevents electron-builder's default `RMDir /r $INSTDIR` (both in legacy
; uninstallers during upgrade and in new uninstallers) from deleting the
; user's library directory (`AVHub-data`) or custom data-location pointer
; (`avhub-data-location.json`).

!include "LogicLib.nsh"

!ifndef BUILD_UNINSTALLER
  Var avhubOldInstallDir
  Var avhubPreserveDir
  Var avhubDataPreserved
  Var avhubRetryCount

  !macro avhubRestoreToOldDir
    ${If} $avhubDataPreserved == "1"
    ${AndIf} $avhubOldInstallDir != ""
    ${AndIf} $avhubPreserveDir != ""
      CreateDirectory "$avhubOldInstallDir"
      ${If} ${FileExists} "$avhubPreserveDir\AVHub-data\*.*"
        ${IfNot} ${FileExists} "$avhubOldInstallDir\AVHub-data\*.*"
          ClearErrors
          Rename "$avhubPreserveDir\AVHub-data" "$avhubOldInstallDir\AVHub-data"
        ${EndIf}
      ${EndIf}
      ${If} ${FileExists} "$avhubPreserveDir\avhub-data-location.json"
        ${IfNot} ${FileExists} "$avhubOldInstallDir\avhub-data-location.json"
          ClearErrors
          Rename "$avhubPreserveDir\avhub-data-location.json" "$avhubOldInstallDir\avhub-data-location.json"
        ${EndIf}
      ${EndIf}
      RMDir "$avhubPreserveDir"
      StrCpy $avhubDataPreserved "0"
    ${EndIf}
  !macroend

  !macro customInit
    StrCpy $avhubOldInstallDir ""
    StrCpy $avhubPreserveDir ""
    StrCpy $avhubDataPreserved "0"

    ${If} $perUserInstallationFolder != ""
      StrCpy $avhubOldInstallDir "$perUserInstallationFolder"
    ${ElseIf} $perMachineInstallationFolder != ""
      StrCpy $avhubOldInstallDir "$perMachineInstallationFolder"
    ${ElseIf} $INSTDIR != ""
      StrCpy $avhubOldInstallDir "$INSTDIR"
    ${EndIf}

    ${If} $avhubOldInstallDir != ""
      ; Strip trailing backslash if present
      StrCpy $0 $avhubOldInstallDir 1 -1
      ${If} $0 == "\"
        StrCpy $avhubOldInstallDir $avhubOldInstallDir -1
      ${EndIf}
      StrCpy $avhubPreserveDir "$avhubOldInstallDir.avhub-preserve"

      ; If a previous interrupted run already preserved data, remember it so customInstall restores it
      ${If} ${FileExists} "$avhubPreserveDir\AVHub-data\*.*"
      ${OrIf} ${FileExists} "$avhubPreserveDir\avhub-data-location.json"
        StrCpy $avhubDataPreserved "1"
      ${EndIf}

      ; Move existing user data out of $avhubOldInstallDir BEFORE legacy uninstallOldVersion runs RMDir /r
      ${If} ${FileExists} "$avhubOldInstallDir\AVHub-data\*.*"
      ${OrIf} ${FileExists} "$avhubOldInstallDir\avhub-data-location.json"
        CreateDirectory "$avhubPreserveDir"

        ${If} ${FileExists} "$avhubOldInstallDir\AVHub-data\*.*"
          avhub_retry_move:
          StrCpy $avhubRetryCount 0
          ${Do}
            ClearErrors
            Rename "$avhubOldInstallDir\AVHub-data" "$avhubPreserveDir\AVHub-data"
            ${IfNot} ${Errors}
              ${Break}
            ${EndIf}
            IntOp $avhubRetryCount $avhubRetryCount + 1
            ${If} $avhubRetryCount >= 20
              ${If} ${Silent}
                RMDir "$avhubPreserveDir"
                Quit
              ${EndIf}
              MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "AVHub is still running or its data folder is locked.$\r$\n$\r$\nPlease close AVHub completely and click Retry so your library data can be preserved safely during upgrade." IDRETRY avhub_retry_move
              RMDir "$avhubPreserveDir"
              Quit
            ${EndIf}
            Sleep 250
          ${Loop}
          StrCpy $avhubDataPreserved "1"
        ${EndIf}

        ${If} ${FileExists} "$avhubOldInstallDir\avhub-data-location.json"
          ClearErrors
          Rename "$avhubOldInstallDir\avhub-data-location.json" "$avhubPreserveDir\avhub-data-location.json"
          ${IfNot} ${Errors}
            StrCpy $avhubDataPreserved "1"
          ${EndIf}
        ${EndIf}
      ${EndIf}
    ${EndIf}
  !macroend

  !macro customInstall
    ${If} $avhubPreserveDir != ""
      ${If} ${FileExists} "$avhubPreserveDir\AVHub-data\*.*"
        ${IfNot} ${FileExists} "$INSTDIR\AVHub-data\*.*"
          ClearErrors
          Rename "$avhubPreserveDir\AVHub-data" "$INSTDIR\AVHub-data"
          ${If} ${Errors}
            ; Cross-drive upgrade: copy preserved data into new drive
            ClearErrors
            CopyFiles /SILENT "$avhubPreserveDir\AVHub-data" "$INSTDIR"
            ${IfNot} ${Errors}
              RMDir /r "$avhubPreserveDir\AVHub-data"
            ${EndIf}
          ${EndIf}
        ${EndIf}
      ${EndIf}

      ${If} ${FileExists} "$avhubPreserveDir\avhub-data-location.json"
        ${IfNot} ${FileExists} "$INSTDIR\avhub-data-location.json"
          ClearErrors
          Rename "$avhubPreserveDir\avhub-data-location.json" "$INSTDIR\avhub-data-location.json"
          ${If} ${Errors}
            ClearErrors
            CopyFiles /SILENT "$avhubPreserveDir\avhub-data-location.json" "$INSTDIR\avhub-data-location.json"
            ${IfNot} ${Errors}
              Delete "$avhubPreserveDir\avhub-data-location.json"
            ${EndIf}
          ${EndIf}
        ${EndIf}
      ${EndIf}

      RMDir "$avhubPreserveDir"
      StrCpy $avhubDataPreserved "0"
    ${EndIf}
  !macroend

  !define MUI_CUSTOMFUNCTION_ABORT avhubOnAbort

  Function avhubOnAbort
    !insertmacro avhubRestoreToOldDir
  FunctionEnd

  Function .onInstFailed
    !insertmacro avhubRestoreToOldDir
  FunctionEnd
!else
  ; Uninstaller: preserve AVHub-data and avhub-data-location.json across RMDir /r $INSTDIR
  !macro customRemoveFiles
    StrCpy $R8 "$INSTDIR"
    StrCpy $0 $R8 1 -1
    ${If} $0 == "\"
      StrCpy $R8 $R8 -1
    ${EndIf}
    StrCpy $R9 "$R8.avhub-uninst-preserve"

    ${If} ${FileExists} "$R8\AVHub-data\*.*"
    ${OrIf} ${FileExists} "$R8\avhub-data-location.json"
      CreateDirectory "$R9"
      ${If} ${FileExists} "$R8\AVHub-data\*.*"
        ClearErrors
        Rename "$R8\AVHub-data" "$R9\AVHub-data"
      ${EndIf}
      ${If} ${FileExists} "$R8\avhub-data-location.json"
        ClearErrors
        Rename "$R8\avhub-data-location.json" "$R9\avhub-data-location.json"
      ${EndIf}
    ${EndIf}

    SetOutPath $TEMP
    RMDir /r $INSTDIR

    ${If} ${FileExists} "$R9\AVHub-data\*.*"
    ${OrIf} ${FileExists} "$R9\avhub-data-location.json"
      CreateDirectory "$R8"
      ${If} ${FileExists} "$R9\AVHub-data\*.*"
        ClearErrors
        Rename "$R9\AVHub-data" "$R8\AVHub-data"
      ${EndIf}
      ${If} ${FileExists} "$R9\avhub-data-location.json"
        ClearErrors
        Rename "$R9\avhub-data-location.json" "$R8\avhub-data-location.json"
      ${EndIf}
      RMDir "$R9"
    ${EndIf}
  !macroend
!endif
