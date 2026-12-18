# 本地 CLI 触发 GitHub CI/CD 发版（打包在云端，不在本机）
# 用法:
#   .\scripts\release.ps1                 # patch
#   .\scripts\release.ps1 -Bump minor
#   .\scripts\release.ps1 -Bump major -Prerelease
#   .\scripts\release.ps1 -DryRun
param(
  [ValidateSet('patch','minor','major')]
  [string]$Bump = 'patch',
  [switch]$Prerelease,
  [switch]$DryRun
)

# 注意：PS 5.1 会把原生命令写到 stderr 的内容（如 git 的进度行
# `From https://...`）当成错误记录；在 Stop 偏好下会立刻终止脚本 —— 本脚本曾因此在
# git pull 那一行静默死掉，一个字都没执行、也没触发发版。故改 Continue，失败一律由
# 下面的显式 LASTEXITCODE 检查判定。
$ErrorActionPreference = 'Continue'
$repo = 'yancongya/iSparta-next'

Write-Host "==> 检查 git / gh ..." -ForegroundColor Cyan
git status --porcelain | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'git status 失败' }

$dirty = git status --porcelain
if ($dirty) {
  Write-Host "工作区有未提交改动，请先 commit/push 后再发版：" -ForegroundColor Yellow
  Write-Host $dirty
  exit 1
}

$branch = (git rev-parse --abbrev-ref HEAD).Trim()
if ($branch -ne 'master') {
  Write-Host "当前分支是 $branch，请先切到 master 并 pull" -ForegroundColor Yellow
  exit 1
}

git pull origin master
if ($LASTEXITCODE -ne 0) { throw 'git pull 失败' }
# 防止本地 ahead 却触发远端旧代码；dry-run 同样必须使用核对过的 commit。
$localSha = (git rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0) { throw '无法读取本地 HEAD' }
$remoteSha = (git rev-parse origin/master).Trim()
if ($LASTEXITCODE -ne 0 -or $localSha -ne $remoteSha) {
  throw '本地 HEAD 与 origin/master 不一致，请先确认并推送待发布提交'
}

# 本地预检下一版文案；CI 仍独立检查双语结构和 scope。
$version = [version]((Get-Content -Raw -Encoding UTF8 package.json | ConvertFrom-Json).version)
switch ($Bump) {
  'major' { $next = '{0}.0.0' -f ($version.Major + 1) }
  'minor' { $next = '{0}.{1}.0' -f $version.Major, ($version.Minor + 1) }
  'patch' { $next = '{0}.{1}.{2}' -f $version.Major, $version.Minor, ($version.Build + 1) }
}
node scripts/release-notes-scope.js "v$next" --check
if ($LASTEXITCODE -ne 0) { throw "v$next Release 文案范围不完整" }


$pre = if ($Prerelease) { 'true' } else { 'false' }
$dry = if ($DryRun) { 'true' } else { 'false' }

Write-Host "==> 触发 GitHub Actions Release (bump=$Bump, prerelease=$pre, dry_run=$dry)" -ForegroundColor Cyan
Write-Host "    打包由 GitHub 云端 Win/Linux runner 完成，本地不构建安装包。"

gh workflow run release.yml -R $repo --ref master `
  -f "bump=$Bump" `
  -f "prerelease=$pre" `
  -f "dry_run=$dry"
if ($LASTEXITCODE -ne 0) { throw 'gh workflow run 失败（检查 gh auth status）' }

Start-Sleep -Seconds 3
gh run list -R $repo --workflow=release.yml --limit 1
Write-Host ""
Write-Host "已触发。可监视进度:" -ForegroundColor Green
Write-Host "  gh run watch --repo $repo (选最新 Release run)"
Write-Host "  或打开 https://github.com/$repo/actions/workflows/release.yml"
Write-Host "成功后查看: https://github.com/$repo/releases"
