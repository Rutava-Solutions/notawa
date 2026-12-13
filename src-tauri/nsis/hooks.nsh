!macro _NotawaAddExt ext
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\${ext}\shell\OpenWithNotawa" "" "Open with Notawa"
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\${ext}\shell\OpenWithNotawa" "Icon" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\${ext}\shell\OpenWithNotawa\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
!macroend

!macro _NotawaRemoveExt ext
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\${ext}\shell\OpenWithNotawa"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Register "Open with Notawa" on Windows Explorer right-click for supported file types
  !insertmacro _NotawaAddExt ".txt"
  !insertmacro _NotawaAddExt ".log"
  !insertmacro _NotawaAddExt ".md"
  !insertmacro _NotawaAddExt ".markdown"
  !insertmacro _NotawaAddExt ".csv"
  !insertmacro _NotawaAddExt ".tsv"
  !insertmacro _NotawaAddExt ".json"
  !insertmacro _NotawaAddExt ".svg"
  !insertmacro _NotawaAddExt ".xlsx"
  !insertmacro _NotawaAddExt ".xls"
  !insertmacro _NotawaAddExt ".docx"
  !insertmacro _NotawaAddExt ".doc"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro _NotawaRemoveExt ".txt"
  !insertmacro _NotawaRemoveExt ".log"
  !insertmacro _NotawaRemoveExt ".md"
  !insertmacro _NotawaRemoveExt ".markdown"
  !insertmacro _NotawaRemoveExt ".csv"
  !insertmacro _NotawaRemoveExt ".tsv"
  !insertmacro _NotawaRemoveExt ".json"
  !insertmacro _NotawaRemoveExt ".svg"
  !insertmacro _NotawaRemoveExt ".xlsx"
  !insertmacro _NotawaRemoveExt ".xls"
  !insertmacro _NotawaRemoveExt ".docx"
  !insertmacro _NotawaRemoveExt ".doc"
!macroend
