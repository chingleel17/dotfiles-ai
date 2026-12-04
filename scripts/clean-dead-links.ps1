<#
.SYNOPSIS
    掃描並清除各 AI 平台目錄中指向已消失來源的符號連結。

.DESCRIPTION
    link.bat 只負責建立連結，不會移除。當倉庫中的 skill 被停用、改名或刪除後，
    目標目錄會殘留指向不存在路徑的死連結。此腳本負責清理這些殘留。

    安全限制：
    - 只處理符號連結（ReparsePoint），實體目錄與實體檔案一律不動
    - 只刪除「連結目標已不存在」者，有效連結保持原狀
    - 刪除符號連結不會影響其來源檔案

.PARAMETER Apply
    實際執行刪除。未指定時僅列出待清除項目（dry-run）。
#>
[CmdletBinding()]
param(
    [switch]$Apply
)

$ErrorActionPreference = 'Stop'

# 內含大量逐一連結的目錄，需列舉其下每個項目（link.bat 以 skills\* 逐一建立）
$linkContainers = @(
    "$env:USERPROFILE\.claude\skills"
    "$env:USERPROFILE\.copilot\skills"
    "$env:USERPROFILE\.codex\skills"
    "$env:USERPROFILE\.agents\skills"
)

# 單獨建立的連結，須檢查連結自身是否失效。
# 不可放入上方列舉清單：那會穿透連結去檢查來源內容，反而漏掉連結本身已死的情形。
$singleLinks = @(
    "$env:USERPROFILE\.claude\CLAUDE.md"
    "$env:USERPROFILE\.claude\agents"
    "$env:USERPROFILE\.claude\commands"
    "$env:USERPROFILE\.copilot\agents"
    "$env:USERPROFILE\.copilot\instructions"
    "$env:USERPROFILE\.copilot\commits"
    "$env:USERPROFILE\.config\opencode\agents"
    "$env:USERPROFILE\.config\opencode\commands"
)

function Get-DeadLink {
    <#
    .SYNOPSIS
        判斷路徑是否為目標已消失的符號連結。
    #>
    param([string]$Path)

    # 一律以父目錄列舉取得項目：Get-Item 對目標已消失的連結會失敗，
    # 而列舉可穩定取得連結本身的屬性，不受目標存在與否影響
    $parent = Split-Path -Parent $Path
    $leaf = Split-Path -Leaf $Path
    if (-not (Test-Path -LiteralPath $parent)) { return $null }

    $item = Get-ChildItem -LiteralPath $parent -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -eq $leaf }
    if (-not $item) { return $null }
    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) { return $null }

    # LinkTarget 為 PowerShell 6+ 專有屬性，Windows PowerShell 5.1 需回退至 Target
    $target = $item.LinkTarget
    if (-not $target) {
        $legacy = $item.Target
        if ($legacy) { $target = @($legacy)[0] }
    }
    if (-not $target) { return $null }
    if (Test-Path -LiteralPath $target -ErrorAction SilentlyContinue) { return $null }

    # 目標消失時 PSIsContainer 不可靠（Windows 無從判定原始類型），
    # 改以 Directory 屬性判斷，該屬性記錄在連結自身
    $isDir = ($item.Attributes -band [IO.FileAttributes]::Directory) -ne 0

    return [PSCustomObject]@{
        Path        = $item.FullName
        Target      = $target
        IsDirectory = $isDir
    }
}

$dead = [System.Collections.Generic.List[object]]::new()

foreach ($dir in $linkContainers) {
    if (-not (Test-Path -LiteralPath $dir)) { continue }
    foreach ($entry in Get-ChildItem -LiteralPath $dir -Force -ErrorAction SilentlyContinue) {
        $result = Get-DeadLink -Path $entry.FullName
        if ($result) { $dead.Add($result) }
    }
}

foreach ($link in $singleLinks) {
    $result = Get-DeadLink -Path $link
    if ($result) { $dead.Add($result) }
}

if ($dead.Count -eq 0) {
    Write-Host "No dead links found." -ForegroundColor Green
    exit 0
}

Write-Host ""
Write-Host "Dead links found: $($dead.Count)" -ForegroundColor Yellow
Write-Host ""
foreach ($d in $dead) {
    $kind = if ($d.IsDirectory) { 'DIR ' } else { 'FILE' }
    Write-Host ("  [{0}] {1}" -f $kind, $d.Path)
    Write-Host ("         -> {0} (missing)" -f $d.Target) -ForegroundColor DarkGray
}
Write-Host ""

if (-not $Apply) {
    # 以 exit code 2 通知呼叫端「有死連結待處理」，供 link.bat 決定是否詢問
    exit 2
}

$removed = 0
$failed = 0
foreach ($d in $dead) {
    try {
        if ($d.IsDirectory) {
            # 對目錄符號連結使用 Directory.Delete，只移除連結本身而不遞迴來源
            [System.IO.Directory]::Delete($d.Path, $false)
        }
        else {
            [System.IO.File]::Delete($d.Path)
        }
        Write-Host ("  [OK]   removed {0}" -f $d.Path) -ForegroundColor Green
        $removed++
    }
    catch {
        Write-Host ("  [FAIL] {0}: {1}" -f $d.Path, $_.Exception.Message) -ForegroundColor Red
        $failed++
    }
}

Write-Host ""
Write-Host ("Removed {0}, failed {1}." -f $removed, $failed)
if ($failed -gt 0) { exit 1 }
