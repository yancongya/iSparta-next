/**
 * 「复制文件到系统剪贴板」命令构造 —— 桌面主进程（background.js）与
 * 渲染层 / CEP（host-env.js）共用的单一可编辑源。
 *
 * ⚠ 为什么抽出来：这两处曾各自手抄一份 PowerShell 脚本。2026-11-27 修桌面多文件
 * 复制时只改了 background.js，CEP 那份被漏掉 —— `@(... | ConvertFrom-Json)` 会把
 * JSON 数组收成「含一个内层数组的 1 元素数组」，`foreach` 只走一轮、`[string]$p`
 * 再把内层数组用空格拼成一条路径，SetFileDropList 直接抛 ArgumentException。
 * 症状极具迷惑性：单文件永远正常、≥2 个文件必失败，且错误被调用方兜底吞掉。
 * 守卫：scripts/clipboard-copy-script.l1.js（含把 @($paths) 改回旧写法的负向对照）。
 *
 * 纯函数、零依赖：不读 fs、不碰剪贴板，只把 (files, platform) 变成 { command, args }。
 * 不支持的平台返回 null，由调用方决定文案（保持与旧行为一致）。
 */

/* global window */

/** UTF-8 → base64（Node 与浏览器同形；payload 文件列表走 UTF-8） */
function encodeUtf8Base64 (value) {
  const text = String(value)
  if (typeof Buffer !== 'undefined') { return Buffer.from(text, 'utf8').toString('base64') }
  return window.btoa(unescape(encodeURIComponent(text)))
}

/** UTF-16LE → base64（PowerShell -EncodedCommand 的硬性编码要求） */
function encodeUtf16LeBase64 (text) {
  const s = String(text)
  if (typeof Buffer !== 'undefined') { return Buffer.from(s, 'utf16le').toString('base64') }
  let binary = ''
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i)
    binary += String.fromCharCode(code & 0xff, code >> 8)
  }
  return window.btoa(binary)
}

function appleScriptLiteral (value) {
  return '"' + String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n') + '"'
}

/**
 * @param {string[]} files 绝对路径列表
 * @param {string} platform 'win32' | 'darwin'（其余平台返回 null）
 * @returns {{command: string, args: string[]}|null}
 */
export function buildClipboardCommand (files, platform) {
  const list = Array.from(new Set((files || []).map(function (f) { return String(f || '') }).filter(Boolean)))
  if (!list.length) { return null }

  if (platform === 'win32') {
    const json = encodeUtf8Base64(JSON.stringify(list))
    // ⚠ @() 必须包在「赋值后的 $paths」外面（foreach @($paths)），绝不能包住管道：
    // PS 5.1 的 ConvertFrom-Json 把 JSON 数组整体作为一个 Object[] 输出，
    // `@(... | ConvertFrom-Json)` 得到的是「含一个内层数组的 1 元素数组」，
    // foreach 只迭代一次，[string]$p 把数组空格拼接 → 路径非法 → ArgumentException。
    const script = 'Add-Type -AssemblyName System.Windows.Forms; $paths = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String("' + json + '")) | ConvertFrom-Json; $list = New-Object System.Collections.Specialized.StringCollection; foreach ($p in @($paths)) { [void]$list.Add([string]$p) }; [Windows.Forms.Clipboard]::SetFileDropList($list)'
    return {
      command: 'powershell.exe',
      args: ['-NoProfile', '-STA', '-EncodedCommand', encodeUtf16LeBase64(script)]
    }
  }

  if (platform === 'darwin') {
    return {
      command: '/usr/bin/osascript',
      args: ['-e', 'set the clipboard to {' + list.map(function (file) {
        return '(POSIX file ' + appleScriptLiteral(file) + ' as alias)'
      }).join(', ') + '}']
    }
  }

  return null
}

export default buildClipboardCommand
