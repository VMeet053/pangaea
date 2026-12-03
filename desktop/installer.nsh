!macro customInstall
  IfSilent silent_install
  FileOpen $0 "$INSTDIR\screen-capture-consent.txt" w
  FileWrite $0 "pangaea-screen-capture-v1"
  FileClose $0
  Goto install_done
silent_install:
  MessageBox MB_ICONSTOP "Please run the installer interactively so you can review and accept the screen-capture notice."
  Abort
install_done:
!macroend
