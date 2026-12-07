; iSparta-next — electron-builder NSIS 自定义（一体安装）
; 由 nsis.include 引入；宏在 assistedInstaller / installSection / uninstaller 正确位置展开。
; 安装向导（assisted，electron-builder.yml 里 oneClick:false）：
;  · 「选择安装位置」页：由 allowToChangeInstallationDirectory 打开（MUI_PAGE_DIRECTORY）
;  · 「选择组件」页：本文件的 customPageAfterChangeDir —— 勾选桌面版 / AE 扩展
; 安装范围固定「所有用户」（perMachine:true），组件页只展示落盘位置、不再提问范围。
; 桌面自动更与 CEP 面板热更共用同一个 NSIS 包、系统级 CEP 目录和 UAC。
; CEP 先暂存并验证，再切换；切换失败恢复旧版，成功后清当前用户的旧副本。
; AE 探测：注册表 + 全盘枚举（不只 C 盘）；未命中则跳过本次 CEP。
; 写 version.json；按 CSXS 主版本写 PlayerDebugMode
; 卸载：清理 CEP 落盘（以 version.json/manifest 认领）；保留 PlayerDebugMode（其他未签名扩展可能仍需要）

!define ISPARTA_CEP_ID "io.github.isparta-next"
!define ISPARTA_INSTALLER_DIR "${__FILEDIR__}"
!define ISPARTA_CEP_REL "resources\cep\io.github.isparta-next"
; version.json 里的同一路径：JSON 字符串中反斜杠必须写成 \\，否则 \c 是非法转义，
; 整个 version.json 解析失败 → 面板 updater:meta 把版本读成空（验收手册 C10）。
; NSIS 字符串里的反斜杠是字面量，故这里写双反斜杠即为 JSON 转义。
!define ISPARTA_CEP_REL_JSON "resources\\cep\\io.github.isparta-next"
!include "FileFunc.nsh"
; 组件页要用 nsDialogs 的复选框 / 分组框 / 说明文字。
; MUI2.nsh（installer.nsi:9 无条件引入）自己也 !include nsDialogs.nsh，这里显式引一份
; 只是为了不依赖 include 顺序；nsDialogs.nsh 自带 NSDIALOGS_INCLUDED 守卫，重复引入安全。
; ⚠ 本文件必须保持 UTF-8 无 BOM：NSIS 3.04 对「被 !include 的文件」按 UTF-8 读，
;   而「主脚本」按系统 ACP 读（本机 ACP=936，中文写进主脚本会直接编译失败）。
!include "nsDialogs.nsh"

Var ispartaInstallDesktop
Var ispartaInstallAe
Var ispartaInstalledDir
Var ispartaMaintenanceAction
Var ispartaPreviousDesktop
Var ispartaPreviousAe
Var ispartaChangeRadio
Var ispartaRepairRadio
Var ispartaReinstallRadio
Var ispartaUninstallRadio
Var ispartaRemoveDesktop
Var ispartaRemoveAe
Var ispartaRemovalFailed
Var ispartaUninstallHasAe
; 组件页控件句柄：桌面版 / AE 复选框、安装范围说明、AE 检测结果标签
Var ispartaChkDesktop
Var ispartaChkAe
Var ispartaAeScopeLabel
Var ispartaAeScopeTip
Var ispartaAeLabel
Var ispartaAeScopeText
Var ispartaCepSrc
Var ispartaCepUserParent
Var ispartaCepUserDest
Var ispartaCepCommonParent
Var ispartaCepCommonDest
Var ispartaCepStage
Var ispartaCepBackup
Var ispartaResultPath
; 安装回执目录的根（<ProgramData>\iSparta\update），见 customInit 里的说明
Var ispartaProgramData
Var ispartaResultStatus
Var ispartaResultDetail
Var ispartaResultCep
Var ispartaCopyOk
Var ispartaAeDetectLabel
Var ispartaAeFound
; 静默安装日志文件（$TEMP\isparta-install.log）；静默失败无处弹窗，只能落盘
Var ispartaLogPath
; 日志累积缓冲区：NSIS 3.04 的 FileOpen 'a' 不是真追加，只能读回旧内容整份重写
Var ispartaLogBuf
; 登录用户的 Roaming 目录。提权上下文里 $APPDATA 指向 ProgramData，不是用户目录。
Var ispartaUserAppData
; 静默/升级标记的文本形式（仅用于日志，LogicLib 宏不能直接拼进字符串）
Var ispartaSilentText
Var ispartaIsUpdatedText


; ---------- 文件级辅助函数（customHeader 在页声明之后展开） ----------
!macro customHeader
!include "${ISPARTA_INSTALLER_DIR}\installer-strings.nsh"
; ---------- 安装日志 ----------
; 静默安装（/S）时无人看得到任何报错，MessageBox 还会直接挂住无人值守流程，
; 所以失败一律写 $TEMP\isparta-install.log；弹窗只在交互式安装时出现。
; 用法：Push "文本" + Call ispartaLog（NSIS 的 Call 不能带参数！）
; ⚠ $0~$9 与 $R0~$R9 会被覆写，调用方不要跨行依赖
Function ispartaLog
  Pop $0
  ${If} $ispartaLogPath == ""
    StrCpy $ispartaLogPath "$TEMP\isparta-install.log"
  ${EndIf}
  ; ⚠ ${__DATE__} ${__TIME__} 是【编译期】常量：日志里的时刻是「这个包什么时候构建的」，
  ; 不是「这次安装什么时候跑的」。排查时以日志文件的 mtime 为准。
  ; NSIS 3.04 的 FileOpen 'a' 不是真追加：它把写入位置留在文件开头，后写的行会覆盖
  ; 前面的行。真机证据：一次安装写 3 行，最后只剩最后一行（185 字节），上一轮安装
  ; 留下的 88 字节旧日志也被抹掉——若是真追加至少该有 273 字节。
  ; 诊断日志必须留住全部行，所以改成「读回旧内容 → 拼上新行 → 整份重写」。
  ; 换行符必须写 $\r$\n：NSIS 3 的转义是「$ + 字母」，反引号写法（旧版 NSIS 2）
  ; 在 3.04 里会被当普通字符，真机实测日志里出现过字面量 `r`n，CRLF 计数为 0。
  ClearErrors
  StrCpy $ispartaLogBuf ""
  FileOpen $1 $ispartaLogPath r
  ${IfNot} ${errors}
    ${Do}
      FileRead $1 $2
      ${If} $2 == ""
        ${Break}
      ${EndIf}
      ; FileRead 读出的行自带行尾换行符，这里不要再拼一次 —— 否则每追加一条
      ; 就把旧内容的换行再叠一遍，日志会出现空行并指数膨胀（探针实测：写 4 条
      ; 记录产生 15 个 CRLF、9 个空行；去掉后正好 4 行 4 个 CRLF）。
      StrCpy $ispartaLogBuf "$ispartaLogBuf$2"
    ${Loop}
    FileClose $1
  ${EndIf}
  ClearErrors
  FileOpen $1 $ispartaLogPath w
  ${IfNot} ${errors}
    FileWrite $1 "$ispartaLogBuf[${__DATE__} ${__TIME__}] $0$\r$\n"
    FileClose $1
  ${EndIf}
FunctionEnd

; 失败提示：交互式弹窗，/S 静默时只落日志（不阻塞无人值守流程）
Function ispartaFail
  ;栈：msg detail
  Pop $1
  Pop $0
  Push "FAIL: $0 | $1"
  Call ispartaLog
  SetErrorLevel 1
  ${IfNot} ${Silent}
    MessageBox MB_OK|MB_ICONEXCLAMATION "$0$\r$\n$\r$\n$1"
  ${EndIf}
FunctionEnd
Function ispartaWriteResult
  ; RESULTFILE 由启动更新的进程指定，避开 UAC 切换账户后的 TEMP 差异。
  ; detail 只用固定英文代码，确保 JSON 不受路径和本地化转义影响。
  ${GetParent} "$ispartaResultPath" $2
  CreateDirectory "$2"
  ; NSIS 的 error flag 是粘滞的：前面的指令失败后不会被后面的成功指令清掉。
  ; 这里必须先 ClearErrors，否则 ${If} ${errors} 判到的是「之前某条指令失败过」，
  ; 而不是「本次 FileOpen 失败」——手动双击安装（没有 /RESULTFILE= 参数）时
  ; ${GetOptions} 找不到选项就会置位，于是收据文件被创建成 0 字节且内容写不进去。
  ClearErrors
  FileOpen $0 "$ispartaResultPath" w
  ${If} ${errors}
    ; 错误分支也必须关句柄。error flag 是粘滞的，所以这里的 ${errors} 判到的
    ; 可能是「之前某条指令失败过」而不是「本次 FileOpen 失败」——此时 FileOpen
    ; 其实成功了、句柄是开着的。不关就泄漏：下一次 ispartaWriteResult 再
    ; FileOpen 同一个文件会失败，于是「success」收据永远写不进去，文件停在 0 字节。
    FileClose $0
    Push "无法写入安装结果：$ispartaResultPath"
    Call ispartaLog
    Return
  ${EndIf}
  FileWrite $0 "{$\"status$\":$\"$ispartaResultStatus$\",$\"version$\":$\"${VERSION}$\",$\"cep$\":$\"$ispartaResultCep$\",$\"detail$\":$\"$ispartaResultDetail$\"}"
  FileClose $0
FunctionEnd
; ---------- 函数定义（顶层：NSIS 才能解析 Call 引用，避免 6010 清零代码） ----------
  Function ispartaCopyCepToParent
    StrCpy $ispartaCopyOk "0"
    ${ifNot} ${FileExists} "$ispartaCepSrc\CSXS\manifest.xml"
      Push "payload 缺失：$ispartaCepSrc\CSXS\manifest.xml"
      Call ispartaLog
      Return
    ${endIf}

    CreateDirectory "$1"
    StrCpy $ispartaCepStage "$1\${ISPARTA_CEP_ID}.isparta-new"
    StrCpy $ispartaCepBackup "$1\${ISPARTA_CEP_ID}.isparta-old"
    RMDir /r "$ispartaCepStage"
    ${If} ${FileExists} "$ispartaCepStage"
      Push "无法清理 CEP 暂存目录：$ispartaCepStage"
      Call ispartaLog
      Return
    ${EndIf}
    CreateDirectory "$ispartaCepStage"
    ClearErrors
    CopyFiles /SILENT "$ispartaCepSrc\*.*" "$ispartaCepStage"
    ${if} ${errors}
      Push "CEP 暂存复制失败：$ispartaCepSrc → $ispartaCepStage"
      Call ispartaLog
      RMDir /r "$ispartaCepStage"
      Return
    ${endIf}
    ${ifNot} ${FileExists} "$ispartaCepStage\CSXS\manifest.xml"
      Push "CEP 暂存清单缺失：$ispartaCepStage"
      Call ispartaLog
      RMDir /r "$ispartaCepStage"
      Return
    ${endIf}

    ; 版本清单（覆盖 payload 自带，补充安装时间；字段与 cep-payload-common / prepare-cep 对齐）
    ClearErrors
    FileOpen $0 "$ispartaCepStage\version.json" w
    ${if} ${errors}
      Push "CEP 暂存版本文件写入失败：$ispartaCepStage"
      Call ispartaLog
      RMDir /r "$ispartaCepStage"
      Return
    ${endIf}
    FileWrite $0 "{$\"id$\":$\"${ISPARTA_CEP_ID}$\",$\"name$\":$\"iSparta$\",$\"displayName$\":$\"iSparta-next AE$\",$\"version$\":$\"${VERSION}$\",$\"installedAt$\":$\"${__DATE__} ${__TIME__}$\",$\"payload$\":$\"${ISPARTA_CEP_REL_JSON}$\",$\"source$\":$\"nsis$\"}"
    FileClose $0
    ${If} ${FileExists} "$ispartaCepBackup"
      ${IfNot} ${FileExists} "$ispartaCepCommonDest"
        Rename "$ispartaCepBackup" "$ispartaCepCommonDest"
      ${EndIf}
    ${EndIf}
    ${If} ${FileExists} "$ispartaCepBackup"
      StrCpy $1 "$ispartaCepBackup"
      Call ispartaRemoveCepDir
      ${If} ${FileExists} "$ispartaCepBackup"
        RMDir /r "$ispartaCepStage"
        Return
      ${EndIf}
    ${EndIf}
    ${If} ${FileExists} "$ispartaCepCommonDest"
      ${IfNot} ${FileExists} "$ispartaCepCommonDest\CSXS\manifest.xml"
      ${AndIfNot} ${FileExists} "$ispartaCepCommonDest\version.json"
        Push "目标目录归属无法确认，保留原目录：$ispartaCepCommonDest"
        Call ispartaLog
        RMDir /r "$ispartaCepStage"
        Return
      ${EndIf}
      ClearErrors
      Rename "$ispartaCepCommonDest" "$ispartaCepBackup"
      ${If} ${errors}
        Push "CEP 旧版移至备份失败：$ispartaCepCommonDest"
        Call ispartaLog
        RMDir /r "$ispartaCepStage"
        Return
      ${EndIf}
    ${EndIf}
    ClearErrors
    Rename "$ispartaCepStage" "$ispartaCepCommonDest"
    ${If} ${errors}
      Push "CEP 新版切换失败，正在恢复旧版：$ispartaCepCommonDest"
      Call ispartaLog
      Rename "$ispartaCepBackup" "$ispartaCepCommonDest"
      RMDir /r "$ispartaCepStage"
      Return
    ${EndIf}
    StrCpy $ispartaCopyOk "1"
    StrCpy $1 "$ispartaCepBackup"
    Call ispartaRemoveCepDir
  FunctionEnd

  Function ispartaRemoveCepDir
    ${if} ${FileExists} "$1\CSXS\manifest.xml"
    ${orIf} ${FileExists} "$1\version.json"
      ClearErrors
      RMDir /r "$1"
      ${if} ${errors}
        ; 多为运行中的 AE 占用文件删不掉；静默安装无处弹窗，只能落日志供排查
        Push "清理另一作用域副本失败（AE 运行中占用？）：$1"
        Call ispartaLog
      ${endIf}
    ${endIf}
  FunctionEnd

  Function un.ispartaRemoveCepDir
    ${if} ${FileExists} "$1\CSXS\manifest.xml"
    ${orIf} ${FileExists} "$1\version.json"
      RMDir /r "$1"
    ${endIf}
  FunctionEnd

  ; 取登录用户的 Roaming 目录，结果放进 $0。
  ; 为什么不能直接用 $APPDATA：per-machine 安装会把 shell 变量上下文切到 all，
  ; 提权后 $APPDATA 指向 ProgramData，不是用户目录 —— 算出来的「用户级 CEP 副本」
  ; 路径全错，旧副本永远清不掉（真机日志实证 user=C:\ProgramData\Adobe\CEP\extensions\…）。
  ; 为什么不能读 User Shell Folders 的 AppData：那是 REG_EXPAND_SZ，原始值是
  ; %USERPROFILE%\AppData\Roaming，而 NSIS 的 ReadRegStr 不展开环境变量 ——
  ; 真机日志实测拿到的是字面量 %USERPROFILE%\…，路径依旧无效。
  ; Volatile Environment 是 Explorer 写入的「已展开」路径（REG_SZ），直接可用。
  Function ispartaGetUserAppData
    ClearErrors
    ReadRegStr $0 HKCU "Volatile Environment" "APPDATA"
    ${If} $0 == ""
      ReadRegStr $0 HKCU "Volatile Environment" "USERPROFILE"
      ${If} $0 != ""
        StrCpy $0 "$0\AppData\Roaming"
      ${EndIf}
    ${EndIf}
    ${If} $0 == ""
      ReadRegStr $0 HKCU "Environment" "USERPROFILE"
      ${If} $0 != ""
        StrCpy $0 "$0\AppData\Roaming"
      ${EndIf}
    ${EndIf}
    ${If} $0 == ""
      StrCpy $0 "$APPDATA"
    ${EndIf}
    ; ReadRegStr 在键不存在时会置位 error flag，别把它带给调用方
    ClearErrors
  FunctionEnd

  ; 卸载器不经过 customInit，$ispartaUserAppData 没有值，这里自己再算一次
  Function un.ispartaGetUserAppData
    ClearErrors
    ReadRegStr $0 HKCU "Volatile Environment" "APPDATA"
    ${If} $0 == ""
      ReadRegStr $0 HKCU "Volatile Environment" "USERPROFILE"
      ${If} $0 != ""
        StrCpy $0 "$0\AppData\Roaming"
      ${EndIf}
    ${EndIf}
    ${If} $0 == ""
      ReadRegStr $0 HKCU "Environment" "USERPROFILE"
      ${If} $0 != ""
        StrCpy $0 "$0\AppData\Roaming"
      ${EndIf}
    ${EndIf}
    ${If} $0 == ""
      StrCpy $0 "$APPDATA"
    ${EndIf}
    ClearErrors
  FunctionEnd

  Function ispartaScanAeDir
    FindFirst $0 $1 "$R6\After Effects *"
    ${DoWhile} $1 != ""
      ${If} ${FileExists} "$R6\$1\Support Files"
        ${If} $ispartaAeFound != "1"
          StrCpy $ispartaAeDetectLabel "$(IsPartaAeFound)"
        ${EndIf}
        StrCpy $ispartaAeFound "1"
      ${EndIf}
      FindNext $0 $1
    ${Loop}
    FindClose $0
  FunctionEnd

  Function ispartaDetectAe
    StrCpy $ispartaAeFound "0"
    StrCpy $ispartaAeDetectLabel ""

    ; 1) 注册表（与盘符无关，安装器必写）
    StrCpy $R9 "0"
    ${Do}
      EnumRegKey $R8 HKLM "SOFTWARE\Adobe\After Effects" $R9
      ${If} $R8 == ""
        ${Break}
      ${EndIf}
      StrCpy $ispartaAeFound "1"
      ${If} $ispartaAeDetectLabel == ""
        StrCpy $ispartaAeDetectLabel "AE $R8"
      ${Else}
        StrCpy $ispartaAeDetectLabel "$ispartaAeDetectLabel / AE $R8"
      ${EndIf}
      IntOp $R9 $R9 + 1
    ${Loop}

    StrCpy $R9 "0"
    ${Do}
      EnumRegKey $R8 HKLM "SOFTWARE\WOW6432Node\Adobe\After Effects" $R9
      ${If} $R8 == ""
        ${Break}
      ${EndIf}
      StrCpy $ispartaAeFound "1"
      ${If} $ispartaAeDetectLabel == ""
        StrCpy $ispartaAeDetectLabel "AE $R8"
      ${Else}
        StrCpy $ispartaAeDetectLabel "$ispartaAeDetectLabel / AE $R8"
      ${EndIf}
      IntOp $R9 $R9 + 1
    ${Loop}

    ; 2) 全盘固定盘枚举兜底（D/E/F…，覆盖手动挪盘/绿色安装）
    ; DriveGet 部分 makensis 不认；FileExists 不支持通配符 → 用 FindFirst 扫目录
    StrCpy $R7 "CDEFGHIJKLMNOPQRSTUVWXYZ"
    ${DoWhile} $R7 != ""
      StrCpy $R8 $R7 1
      StrCpy $R7 $R7 "" 1
      StrCpy $R6 "$R8:\Program Files\Adobe"
      Call ispartaScanAeDir
      StrCpy $R6 "$R8:\Program Files (x86)\Adobe"
      Call ispartaScanAeDir
    ${Loop}

    ${If} $ispartaAeFound == "0"
      StrCpy $ispartaAeDetectLabel "$(IsPartaAeMissing)"
    ${EndIf}
  FunctionEnd



  ; $ispartaCepSrc = payload 源目录；$ispartaCepUserParent/$1 = 目标父目录
  ; 成功 $ispartaCopyOk=1，并在 $1\<EXT_ID> 落盘 + 写 version.json

  ; $1 = 要删除的扩展目录；仅当含本扩展 manifest/version.json 时删除

  ; 卸载段只能调 un. 前缀函数

  ; $R6 = Adobe 父目录；找 After Effects * 子目录

  ; ---------- AE 多盘探测（注册表优先 + 全盘枚举，不只 C 盘） ----------
  ; 结果：$ispartaAeFound="1" 且 $ispartaAeDetectLabel 含检测到的版本列表
!macroend

; ---------- 组件页（在「选择安装位置」之后、「正在安装」之前） ----------
; 版式：左右两张等宽卡片（桌面版 / After Effects 扩展）。
; **安装范围不再提问**：perMachine:true 固定「所有用户」（安装器 manifest 已负责 UAC 提权），
; 组件页不再放 radio 重复提问，只把落盘结果只读展示出来。
; 整页高度控制在 ~102u（MUI 页面区约 300u × 140u）。
!macro customWelcomePage
  ; electron-builder 的默认目录页只识别 --updated；维护操作也要能保留原目录。
  !include "${ISPARTA_INSTALLER_DIR}\installer-maintenance-directory.nsh"

  PageEx custom
    PageCallbacks ispartaMaintenancePage ispartaMaintenanceLeave
  PageExEnd
  PageEx custom
    PageCallbacks ispartaUninstallSelectPage ispartaUninstallSelectLeave
  PageExEnd

  Function ispartaMaintenancePage
    ${If} ${Silent}
    ${OrIf} ${isUpdated}
    ${OrIf} $ispartaInstalledDir == ""
      Abort
    ${EndIf}
    ${IfNot} ${FileExists} "$ispartaInstalledDir\${UNINSTALL_FILENAME}"
      Abort
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "$(IsPartaMaintenance)" "$(IsPartaChooseAction)"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == "error"
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0 0 100% 22u "$(IsPartaCurrentPath)"
    Pop $0
    ${NSD_CreateRadioButton} 0 25u 100% 12u "$(IsPartaChange)"
    Pop $ispartaChangeRadio
    ${NSD_CreateLabel} 13u 38u 95% 10u "$(IsPartaChangeHint)"
    Pop $0
    ${NSD_CreateRadioButton} 0 51u 100% 12u "$(IsPartaRepair)"
    Pop $ispartaRepairRadio
    ${NSD_CreateLabel} 13u 64u 95% 10u "$(IsPartaRepairHint)"
    Pop $0
    ${NSD_CreateRadioButton} 0 77u 100% 12u "$(IsPartaReinstall)"
    Pop $ispartaReinstallRadio
    ${NSD_CreateLabel} 13u 90u 95% 10u "$(IsPartaReinstallHint)"
    Pop $0
    ${NSD_CreateRadioButton} 0 103u 100% 12u "$(IsPartaUninstall)"
    Pop $ispartaUninstallRadio
    ${NSD_CreateLabel} 13u 116u 95% 10u "$(IsPartaUninstallHint)"
    Pop $0
    ${If} $ispartaMaintenanceAction == "repair"
      ${NSD_Check} $ispartaRepairRadio
    ${ElseIf} $ispartaMaintenanceAction == "reinstall"
      ${NSD_Check} $ispartaReinstallRadio
    ${ElseIf} $ispartaMaintenanceAction == "uninstall"
      ${NSD_Check} $ispartaUninstallRadio
    ${Else}
      ${NSD_Check} $ispartaChangeRadio
    ${EndIf}
    nsDialogs::Show
  FunctionEnd

  Function ispartaMaintenanceLeave
    ${NSD_GetState} $ispartaUninstallRadio $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $ispartaMaintenanceAction "uninstall"
      Return
    ${EndIf}

    StrCpy $ispartaMaintenanceAction "change"
    ${NSD_GetState} $ispartaRepairRadio $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $ispartaMaintenanceAction "repair"
      StrCpy $INSTDIR $ispartaInstalledDir
      ; 用户可能从组件页返回改选修复，此时恢复打开向导时保存的选择。
      StrCpy $ispartaInstallDesktop $ispartaPreviousDesktop
      StrCpy $ispartaInstallAe $ispartaPreviousAe
    ${Else}
      ${NSD_GetState} $ispartaReinstallRadio $0
      ${If} $0 == ${BST_CHECKED}
        StrCpy $ispartaMaintenanceAction "reinstall"
        StrCpy $INSTDIR $ispartaInstalledDir
      ${EndIf}
    ${EndIf}
  FunctionEnd

  Function ispartaUninstallSelectPage
    ${If} $ispartaMaintenanceAction != "uninstall"
      Abort
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "$(IsPartaRemoveTitle)" "$(IsPartaRemoveSubtitle)"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == "error"
      Abort
    ${EndIf}
    ${NSD_CreateCheckbox} 0 8u 100% 13u "$(IsPartaDesktop)"
    Pop $ispartaChkDesktop
    ${NSD_CreateCheckbox} 0 30u 100% 13u "$(IsPartaCep)"
    Pop $ispartaChkAe
    StrCpy $ispartaUninstallHasAe $ispartaPreviousAe
    ${If} ${FileExists} "$COMMONFILES64\Adobe\CEP\extensions\${ISPARTA_CEP_ID}\CSXS\manifest.xml"
    ${OrIf} ${FileExists} "$COMMONFILES32\Adobe\CEP\extensions\${ISPARTA_CEP_ID}\CSXS\manifest.xml"
      StrCpy $ispartaUninstallHasAe "1"
    ${EndIf}
    ${If} $ispartaUserAppData != ""
    ${AndIf} ${FileExists} "$ispartaUserAppData\Adobe\CEP\extensions\${ISPARTA_CEP_ID}\CSXS\manifest.xml"
      StrCpy $ispartaUninstallHasAe "1"
    ${EndIf}
    ${If} $ispartaPreviousDesktop != "1"
      EnableWindow $ispartaChkDesktop 0
    ${EndIf}
    ${If} $ispartaUninstallHasAe != "1"
      EnableWindow $ispartaChkAe 0
    ${EndIf}
    ${NSD_CreateLabel} 0 54u 100% 42u "$(IsPartaRemoveKeep)"
    Pop $0
    nsDialogs::Show
  FunctionEnd

  Function ispartaRemoveExactCepCopy
    ${If} ${FileExists} "$1\CSXS\manifest.xml"
    ${OrIf} ${FileExists} "$1\version.json"
      ClearErrors
      RMDir /r "$1"
      ${If} ${Errors}
        StrCpy $ispartaRemovalFailed "1"
      ${EndIf}
    ${EndIf}
  FunctionEnd

  Function ispartaUninstallSelectLeave
    ${NSD_GetState} $ispartaChkDesktop $ispartaRemoveDesktop
    ${NSD_GetState} $ispartaChkAe $ispartaRemoveAe
    ${If} $ispartaRemoveDesktop != ${BST_CHECKED}
    ${AndIf} $ispartaRemoveAe != ${BST_CHECKED}
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(IsPartaRequireRemoval)"
      Abort
    ${EndIf}

    ; Removing all installed contents delegates product registration and cleanup to the full uninstaller.
    ${If} $ispartaRemoveDesktop == $ispartaPreviousDesktop
    ${AndIf} $ispartaRemoveAe == $ispartaUninstallHasAe
      ClearErrors
      Exec '"$ispartaInstalledDir\${UNINSTALL_FILENAME}"'
      ${If} ${Errors}
        MessageBox MB_OK|MB_ICONEXCLAMATION "$(IsPartaUninstallFailed)"
        Abort
      ${EndIf}
      Quit
    ${EndIf}

    StrCpy $ispartaRemovalFailed "0"
    ${If} $ispartaRemoveDesktop == ${BST_CHECKED}
      MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$(IsPartaRemoveDesktopConfirm)" IDYES +2
      Abort
      ClearErrors
      Delete "$ispartaInstalledDir\${APP_EXECUTABLE_FILENAME}"
      ${If} ${FileExists} "$ispartaInstalledDir\${APP_EXECUTABLE_FILENAME}"
        MessageBox MB_OK|MB_ICONEXCLAMATION "$(IsPartaRemoveDesktopFailed)"
        Abort
      ${EndIf}
      !insertmacro setLinkVars
      Delete "$oldDesktopLink"
      Delete "$oldStartMenuLink"
      WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepOnly "1"
    ${Else}
      MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$(IsPartaRemoveAeConfirm)" IDYES +2
      Abort
      StrCpy $1 "$COMMONFILES64\Adobe\CEP\extensions\${ISPARTA_CEP_ID}"
      Call ispartaRemoveExactCepCopy
      StrCpy $1 "$COMMONFILES32\Adobe\CEP\extensions\${ISPARTA_CEP_ID}"
      Call ispartaRemoveExactCepCopy
      ${If} $ispartaUserAppData != ""
        StrCpy $1 "$ispartaUserAppData\Adobe\CEP\extensions\${ISPARTA_CEP_ID}"
        Call ispartaRemoveExactCepCopy
      ${EndIf}
      ${If} $ispartaRemovalFailed == "1"
        MessageBox MB_OK|MB_ICONEXCLAMATION "$(IsPartaRemoveAeFailed)"
        Abort
      ${EndIf}
      WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" AeSelected "0"
      WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepInstalled "0"
      DeleteRegValue SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepScope
      DeleteRegValue SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepCommonPath
      DeleteRegValue SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepUserPath
    ${EndIf}
    MessageBox MB_OK|MB_ICONINFORMATION "$(IsPartaRemoveDone)"
    Quit
  FunctionEnd
!macroend

!macro customPageAfterChangeDir
  ; AE 复选框 ↔ 范围说明联动：没勾 AE 就把位置说明灰掉
  Function ispartaSyncAeScope
    ${NSD_GetState} $ispartaChkAe $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $1 "1"
    ${Else}
      StrCpy $1 "0"
    ${EndIf}
    EnableWindow $ispartaAeScopeLabel $1
    EnableWindow $ispartaAeScopeTip $1
  FunctionEnd

  Function ispartaAeToggle
    ; nsDialogs 回调会压控件 HWND（有的版本再压一个通知码）；栈空时 Pop 返回空串，多弹一次是安全的
    Pop $0
    Pop $0
    Call ispartaSyncAeScope
  FunctionEnd

  Function ispartaComponentsPre
    ; ⚠ 静默（/S）绝不能弹页：electron-updater 的 `--updated /S` 与 CEP 面板起的 /S
    ;   都走这条无人值守路径，弹页会把更新卡死（探针实测静默下自定义页 pre 回调不会被调用，
    ;   但这里仍显式 Abort 兜底，避免将来 NSIS 行为变化）。
    ${if} ${Silent}
      Abort
    ${EndIf}
    ; 升级（--updated）沿用上次组件选择，不打断无人值守更新。
    ${if} ${isUpdated}
      Abort
    ${EndIf}
    ${If} $ispartaMaintenanceAction == "repair"
      Abort
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "$(IsPartaComponents)" "$(IsPartaChooseComponents)"

    nsDialogs::Create 1018
    Pop $0
    ${if} $0 == "error"
      Abort
    ${EndIf}

    ; ---- 左卡：桌面版 ----
    ${NSD_CreateGroupBox} 0% 2u 48% 68u "$(IsPartaDesktop)"
    Pop $0

    ${NSD_CreateCheckbox} 3% 14u 42% 10u "$(IsPartaDesktopCheck)"
    Pop $ispartaChkDesktop
    ${if} $ispartaInstallDesktop == "1"
      ${NSD_Check} $ispartaChkDesktop
    ${EndIf}

    ${NSD_CreateLabel} 6% 26u 39% 9u "$(IsPartaShortcuts)"
    Pop $0

    ${NSD_CreateLabel} 6% 36u 39% 9u "$(IsPartaFormats)"
    Pop $0

    ${NSD_CreateLabel} 6% 46u 39% 9u "$(IsPartaSeparate)"
    Pop $0

    ; ---- 右卡：AE 扩展 ----
    ${NSD_CreateGroupBox} 52% 2u 48% 68u "$(IsPartaCep)"
    Pop $0

    ${NSD_CreateCheckbox} 55% 14u 42% 10u "$(IsPartaCepCheck)"
    Pop $ispartaChkAe
    ${if} $ispartaInstallAe == "1"
      ${NSD_Check} $ispartaChkAe
    ${EndIf}

    ; 安装范围不再重复提问：perMachine:true 固定「所有用户」，这里只做只读展示。
    StrCpy $ispartaAeScopeText "$(IsPartaScope)"

    ${NSD_CreateLabel} 58% 26u 39% 9u "$(IsPartaScopeTitle)"
    Pop $ispartaAeScopeLabel

    ${NSD_CreateLabel} 58% 37u 39% 10u "$ispartaAeScopeText"
    Pop $ispartaAeScopeTip

    ${NSD_CreateLabel} 58% 49u 39% 14u "$(IsPartaScopeHint)"
    Pop $0

    ; ---- 状态行：AE 探测结果（只读展示，不占用卡片宽度） ----
    ; customInit 已经探测过；只有标签为空（探测失败）才重扫一次。
    ${if} $ispartaAeDetectLabel == ""
      Call ispartaDetectAe
    ${EndIf}
    ${NSD_CreateLabel} 0% 74u 100% 20u "$(IsPartaAeStatus)"
    Pop $ispartaAeLabel

    ${NSD_CreateLabel} 0% 98u 100% 24u "$(IsPartaAeRestart)"
    Pop $0

    ; 勾选联动（先按当前状态同步一次，覆盖「继承上次选择」的情况）
    GetFunctionAddress $0 ispartaAeToggle
    nsDialogs::OnClick $ispartaChkAe $0
    Call ispartaSyncAeScope

    nsDialogs::Show
  FunctionEnd

  Function ispartaComponentsLeave
    StrCpy $ispartaInstallDesktop "0"
    StrCpy $ispartaInstallAe "0"
    ${NSD_GetState} $ispartaChkDesktop $0
    ${if} $0 == ${BST_CHECKED}
      StrCpy $ispartaInstallDesktop "1"
    ${EndIf}
    ${NSD_GetState} $ispartaChkAe $0
    ${if} $0 == ${BST_CHECKED}
      StrCpy $ispartaInstallAe "1"
    ${EndIf}

    ; 安装范围由 perMachine:true 固定（安装器启动时已 UAC 提权），
    ; 组件页只负责勾选组件，不再重复提问，也不在这里申请提权。
    ; 「桌面版未勾选」≠ 不装应用文件：桌面版 exe 与 CEP payload 同在 $INSTDIR，
    ; 扩展要从 $INSTDIR\resources\cep\… 复制出去，所以文件始终安装，
    ; 未勾选时只删掉开始菜单 / 桌面快捷方式（见 customInstall）。

    ${if} $ispartaInstallDesktop == "0"
    ${andIf} $ispartaInstallAe == "0"
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(IsPartaRequireComponent)"
      Abort
    ${EndIf}
  FunctionEnd

  PageEx custom
    PageCallbacks ispartaComponentsPre ispartaComponentsLeave
    Caption " "
  PageExEnd

  PageEx custom
    PageCallbacks ispartaRepairConfirm
  PageExEnd

  Function ispartaRepairConfirm
    ${If} $ispartaMaintenanceAction != "repair"
      Abort
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "$(IsPartaRepairConfirm)" "$(IsPartaRepairDescription)"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == "error"
      Abort
    ${EndIf}
    ${NSD_CreateLabel} 0 0 100% 23u "$(IsPartaRepairPath)"
    Pop $0
    StrCpy $1 "$(IsPartaRepairDesktop)"
    ${If} $ispartaPreviousDesktop != "1"
      StrCpy $1 "$(IsPartaCep)"
    ${ElseIf} $ispartaPreviousAe == "1"
      StrCpy $1 "$(IsPartaRepairBoth)"
    ${EndIf}
    ${NSD_CreateLabel} 0 30u 100% 16u "$(IsPartaRepairSelection)"
    Pop $0
    ${NSD_CreateLabel} 0 52u 100% 22u "$(IsPartaRepairKeep)"
    Pop $0
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:$(IsPartaRepair)"
    nsDialogs::Show
  FunctionEnd

  !ifdef allowToChangeInstallationDirectory
    ; The stock callback appends the product name to existing folders.
    ; Keep a registered custom directory verbatim when it is reused.
    Function ispartaInstallFilesPre
      ${If} $ispartaMaintenanceAction == "repair"
      ${OrIf} $ispartaMaintenanceAction == "reinstall"
        StrCpy $INSTDIR $ispartaInstalledDir
      ${ElseIf} $INSTDIR != $ispartaInstalledDir
        Call instFilesPre
      ${EndIf}
    FunctionEnd
    !undef MUI_PAGE_CUSTOMFUNCTION_PRE
    !define MUI_PAGE_CUSTOMFUNCTION_PRE ispartaInstallFilesPre
  !endif
!macroend

; ---------- 安装初始化：所有安装路径统一探测 AE ----------
!macro customInit
  ReadRegStr $ispartaInstalledDir SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" InstallLocation
  ClearErrors
  ; ---------- 自更新静默保证（对齐 ZCode：静默由安装器自身保证，不依赖调用方参数） ----------
  ; 面板起安装包前会在 exe 同目录写一个 `<exe>.self-update` 哨兵（见 cep-bridge.js 的
  ; runInstaller）。旧面板若漏传 /S，在当前实例切换静默，避免与安装器互斥锁竞争。
  ${If} ${FileExists} "$EXEPATH.self-update"
    ${IfNot} ${Silent}
      SetSilent silent
    ${EndIf}
    ; 静默实例：清掉哨兵（必须早于真实安装逻辑，避免手动重跑也静默）
    Delete "$EXEPATH.self-update"
  ${EndIf}

  ; 每次安装一份干净日志：清掉上一次安装留下的内容，排查时不会混叠。
  ; 必须在第一次 Call ispartaLog 之前。
  StrCpy $ispartaLogPath "$TEMP\isparta-install.log"
  Delete "$ispartaLogPath"

  ; 登录用户的 Roaming 目录。NSIS 的 $APPDATA 在提权上下文里指向 ProgramData
  ; （per-machine 安装会把 shell 变量上下文切到 all），不是用户目录 —— 用它算出来的
  ; 「用户级 CEP 副本」路径是错的，旧副本永远清不掉（真机日志实证：
  ; user=C:\ProgramData\Adobe\CEP\extensions\…）。
  ; HKCU 不随 UAC 提权改变（提权只换 HKLM 与 shell 上下文），所以从 HKCU 读真实用户目录。
  Call ispartaGetUserAppData
  StrCpy $ispartaUserAppData $0

  StrCpy $ispartaInstallDesktop "1"
  StrCpy $ispartaInstallAe "1"
  StrCpy $ispartaSilentText "0"
  StrCpy $ispartaIsUpdatedText "0"
  ${if} ${Silent}
    StrCpy $ispartaSilentText "1"
  ${endIf}
  ${if} ${isUpdated}
    StrCpy $ispartaIsUpdatedText "1"
  ${endIf}
  ; 手动覆盖安装预填上次选择，静默安装直接沿用。
  ReadRegStr $1 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepOnly
  ClearErrors
  ${if} $1 == "1"
    StrCpy $ispartaInstallDesktop "0"
  ${EndIf}

  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/RESULTFILE=" $ispartaResultPath
  ; 源头断 flag：GetOptions 在「选项找不到」分支会显式 SetErrors（FileFunc.nsh 的
  ; FileFunc_GetOptions_notfound），而 error flag 是粘滞的 —— 手动双击安装没有
  ; /RESULTFILE= 参数，这个 flag 会一路带进后面的收据写入与日志写入。
  ; 这里清一次，各判据点再各自 ClearErrors 兜底。
  ClearErrors
  ; 回执目录的根取 ProgramData。注意 NSIS 3.04 没有 $COMMONAPPDATA 常量：写了只会得到
  ; 编译告警 6000「unknown variable/constant」并被忽略，路径会落到盘根 \iSparta\…。
  ; 这里与 CEP 桥同源（process.env.ProgramData）读环境变量，缺失才回退系统默认位置。
  ReadEnvStr $ispartaProgramData "ProgramData"
  ${If} $ispartaProgramData == ""
    StrCpy $ispartaProgramData "$SYSDIR\..\ProgramData"
  ${EndIf}
  ${If} $ispartaResultPath == ""
    StrCpy $ispartaResultPath "$ispartaProgramData\iSparta\update\install-result.json"
  ${EndIf}
  ; AE 探测决定新安装的默认项。已有安装优先使用保存的选择；
  ; 旧包没有选择记录时，以已有安装记录或实际扩展副本迁移。
  Call ispartaDetectAe
  StrCpy $ispartaInstallAe $ispartaAeFound
  ReadRegStr $1 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" AeSelected
  ClearErrors
  ${If} $1 == "0"
  ${OrIf} $1 == "1"
    StrCpy $ispartaInstallAe $1
  ${Else}
    ReadRegStr $1 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" InstallLocation
    ClearErrors
    ${If} $1 != ""
      StrCpy $ispartaInstallAe "0"
      ${If} ${FileExists} "$COMMONFILES\Adobe\CEP\extensions\${ISPARTA_CEP_ID}\CSXS\manifest.xml"
      ${OrIf} ${FileExists} "$COMMONFILES64\Adobe\CEP\extensions\${ISPARTA_CEP_ID}\CSXS\manifest.xml"
      ${OrIf} ${FileExists} "$COMMONFILES32\Adobe\CEP\extensions\${ISPARTA_CEP_ID}\CSXS\manifest.xml"
      ${OrIf} ${FileExists} "$ispartaUserAppData\Adobe\CEP\extensions\${ISPARTA_CEP_ID}\CSXS\manifest.xml"
        StrCpy $ispartaInstallAe "1"
      ${EndIf}
    ${EndIf}
  ${EndIf}
  Push "AE detection: $ispartaAeDetectLabel"
  Call ispartaLog
  StrCpy $ispartaPreviousDesktop $ispartaInstallDesktop
  StrCpy $ispartaPreviousAe $ispartaInstallAe

  StrCpy $ispartaCepSrc "$INSTDIR\${ISPARTA_CEP_REL}"
  StrCpy $ispartaCepUserParent "$ispartaUserAppData\Adobe\CEP\extensions"
  StrCpy $ispartaCepUserDest "$ispartaCepUserParent\${ISPARTA_CEP_ID}"
  StrCpy $ispartaCepCommonParent "$COMMONFILES\Adobe\CEP\extensions"
  StrCpy $ispartaCepCommonDest "$ispartaCepCommonParent\${ISPARTA_CEP_ID}"
!macroend

; ---------- 安装：复制扩展 / 快捷方式按需 ----------
!macro customFinishPage
  Function ispartaStartDesktop
    ${If} $ispartaInstallDesktop == "1"
      StrCpy $1 ""
      ${If} ${isUpdated}
        StrCpy $1 "--updated"
      ${EndIf}
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
    ${EndIf}
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_SHOW ispartaShowFinishPage
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION ispartaStartDesktop
  !insertmacro MUI_PAGE_FINISH

  Function ispartaShowFinishPage
    ${If} $ispartaInstallDesktop != "1"
      ShowWindow $mui.FinishPage.Run ${SW_HIDE}
    ${EndIf}
  FunctionEnd
!macroend

!macro customInstall
  ; 有些调用方轮询此回执。只有真正开始安装才替换旧回执，取消向导时保留旧结果。
  Delete "$ispartaProgramData\iSparta\update\install-result*.json"
  StrCpy $ispartaResultStatus "installing"
  StrCpy $ispartaResultDetail "started"
  StrCpy $ispartaResultCep "skipped"
  Call ispartaWriteResult

  ; 开场留一行：静默/交互 + 是否升级 + 组件选择，排查静默失败时第一行就能定位
  Push "install start: updated=$ispartaIsUpdatedText silent=$ispartaSilentText desktop=$ispartaInstallDesktop ae=$ispartaInstallAe action=$ispartaMaintenanceAction"
  Call ispartaLog
  StrCpy $ispartaResultStatus "success"
  StrCpy $ispartaResultDetail "complete"

  ; 安装范围由 perMachine:true 固定。

  StrCpy $ispartaCepSrc "$INSTDIR\${ISPARTA_CEP_REL}"
  StrCpy $ispartaCepUserParent "$ispartaUserAppData\Adobe\CEP\extensions"
  StrCpy $ispartaCepUserDest "$ispartaCepUserParent\${ISPARTA_CEP_ID}"
  StrCpy $ispartaCepCommonParent "$COMMONFILES\Adobe\CEP\extensions"
  StrCpy $ispartaCepCommonDest "$ispartaCepCommonParent\${ISPARTA_CEP_ID}"

  ; 落盘目标写进日志：双副本 / 作用域排查时一眼看到最终装了哪、清了哪
  Push "cep scope=all user=$ispartaCepUserDest common=$ispartaCepCommonDest"
  Call ispartaLog

  ${IfNot} ${UAC_IsAdmin}
    StrCpy $ispartaResultStatus "failed"
    StrCpy $ispartaResultDetail "admin-required"
    Push "$(IsPartaAdmin)"
    Push "isparta: admin required"
    Call ispartaFail
  ${ElseIf} $ispartaInstallAe == "1"
    StrCpy $1 $ispartaCepCommonParent
    Call ispartaCopyCepToParent
    ${If} $ispartaCopyOk != "1"
      StrCpy $ispartaResultStatus "failed"
      StrCpy $ispartaResultDetail "cep-replace-failed"
      Push "$(IsPartaCepFailed)"
      Push "isparta: CEP system-scope replacement failed"
      Call ispartaFail
    ${Else}
      StrCpy $ispartaResultCep "installed"
      WriteRegStr HKCU "Software\Adobe\CSXS.6" "PlayerDebugMode" "1"
      WriteRegStr HKCU "Software\Adobe\CSXS.7" "PlayerDebugMode" "1"
      WriteRegStr HKCU "Software\Adobe\CSXS.8" "PlayerDebugMode" "1"
      WriteRegStr HKCU "Software\Adobe\CSXS.9" "PlayerDebugMode" "1"
      WriteRegStr HKCU "Software\Adobe\CSXS.10" "PlayerDebugMode" "1"
      WriteRegStr HKCU "Software\Adobe\CSXS.11" "PlayerDebugMode" "1"
      WriteRegStr HKCU "Software\Adobe\CSXS.12" "PlayerDebugMode" "1"
      WriteRegStr HKCU "Software\Adobe\CSXS.13" "PlayerDebugMode" "1"
      WriteRegStr HKCU "Software\Adobe\CSXS.14" "PlayerDebugMode" "1"
      WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepInstalled "1"
      WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepScope "all"
      WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepCommonPath "$ispartaCepCommonDest"
      ; 新版落盘后，才清理当前账户过去的用户级副本。
      StrCpy $1 $ispartaCepUserDest
      Call ispartaRemoveCepDir
    ${EndIf}
  ${Else}
    ; 没有 AE（或用户没勾扩展）时不触碰现有扩展，避免误删日后仍要使用的版本。
    WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepInstalled "0"
  ${EndIf}

  ; 组件页没勾「桌面版」→ 只装扩展：去掉开始菜单与桌面快捷方式。
  ; 应用文件本身仍然安装（桌面版 exe 与 CEP payload 同在 $INSTDIR，
  ; 扩展要从 $INSTDIR\resources\cep\… 复制出去），所以只删快捷方式。
  ; CepOnly 标记：1 = 仅扩展。customInit 的静默分支靠它回填组件选择，
  ; 少了这个回填会把「仅扩展」的用户静默塞上桌面版。
  ${If} $ispartaInstallDesktop != "1"
    Delete "$appExe"
    Delete "$newDesktopLink"
    Delete "$newStartMenuLink"
    Delete "$oldDesktopLink"
    Delete "$oldStartMenuLink"
    WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepOnly "1"
  ${Else}
    WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepOnly "0"
  ${EndIf}
  ${If} $ispartaResultStatus == "success"
    WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" AeSelected "$ispartaInstallAe"
    ; 保留本次安装包，供离线打开维护向导。主程序启动前会复制到安装目录之外。
    System::Call 'kernel32::CopyFileW(w "$EXEPATH", w "$INSTDIR\maintenance-setup.exe", i 0) i .r0'
    ${If} $0 == 0
      Push "maintenance installer cache failed"
      Call ispartaLog
    ${EndIf}
  ${EndIf}
  Call ispartaWriteResult
!macroend

; ---------- 卸载：清理 CEP 落盘（替换默认 RMDir /r $INSTDIR） ----------
!macro customRemoveFiles
  ; 卸载器不经过 customInit，$ispartaUserAppData 没有值，这里自己算一次。
  ; 提权上下文的 $APPDATA 指向 ProgramData，不是用户目录。
  Call un.ispartaGetUserAppData
  StrCpy $1 "$0\Adobe\CEP\extensions\${ISPARTA_CEP_ID}"
  Call un.ispartaRemoveCepDir

  StrCpy $1 "$COMMONFILES\Adobe\CEP\extensions\${ISPARTA_CEP_ID}"
  Call un.ispartaRemoveCepDir

  ReadRegStr $1 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepUserPath
  ${if} $1 != ""
    Call un.ispartaRemoveCepDir
  ${endIf}
  ReadRegStr $1 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" CepCommonPath
  ${if} $1 != ""
    Call un.ispartaRemoveCepDir
  ${endIf}

  RMDir /r $INSTDIR
!macroend

; PlayerDebugMode 故意不回滚：其他未签名 Adobe 扩展可能仍依赖该开关。
