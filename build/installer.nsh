!macro customInstall
  ; Auto-relaunch SpendTrace cleanly after a silent (/S) in-app update!
  IfSilent 0 +2
    Exec '"$INSTDIR\SpendTrace.exe"'
!macroend
