!macroundef skipPageIfUpdated
!macro skipPageIfUpdated
  !define ispartaPageId ${__LINE__}
  Function ispartaSkipLockedPage_${ispartaPageId}
    ${If} ${isUpdated}
    ${OrIf} $ispartaMaintenanceAction == "repair"
    ${OrIf} $ispartaMaintenanceAction == "reinstall"
      Abort
    ${EndIf}
  FunctionEnd
  !define MUI_PAGE_CUSTOMFUNCTION_PRE ispartaSkipLockedPage_${ispartaPageId}
  !undef ispartaPageId
!macroend
