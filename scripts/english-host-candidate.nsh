; Local candidates require a separate, default-cancel confirmation even when
; an existing installation or an updater would otherwise skip wizard pages.
!macro customInit
  !ifndef BUILD_UNINSTALLER
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Install AI Education Manager (English candidate)?$\r$\n$\r$\nThis updates the Windows host program. Student materials will be retained." /SD IDNO IDYES +2
    Quit
  !endif
!macroend
