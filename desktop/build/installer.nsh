; Avant de désinstaller, l'appli demande le code d'un parent (maquette 18).
; Pas pendant une mise à jour : le nouvel installeur passe alors « --updated ».
!macro customUnInit
  ${ifNot} ${isUpdated}
    ${if} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --uninstall' $R0
      ${if} $R0 != 0
        SetErrorLevel 1
        Quit
      ${endIf}
    ${endIf}
  ${endIf}
!macroend
