[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$input_data = [Console]::In.ReadToEnd()
if ([string]::IsNullOrWhiteSpace($input_data)) { exit 0 }

# 色彩定義
$reset   = "`e[0m"
$bold    = "`e[1m"
$fgMagenta = "`e[35m"
$fgBrCyan  = "`e[96m"
$fgBrGreen = "`e[92m"
$fgOrange  = "`e[38;5;208m"
$fgGray    = "`e[37m"
$fgGreen   = "`e[32m"
$fgYellow  = "`e[33m"
$fgRed     = "`e[31m"
$fgBrBlue  = "`e[94m"
$fgBrWhite = "`e[97m"

# 進度條函數
function New-ProgressBar {
    param([int]$Pct, [int]$Width = 10, [string]$FillColor, [string]$EmptyColor)
    $filled = [math]::Min([math]::Round($Width * $Pct / 100), $Width)
    $empty  = $Width - $filled

    $bar = ""
    if ($filled -gt 0) {
        $bar += "${FillColor}" + ([string][char]0x2588 * $filled)
    }
    if ($empty -gt 0) {
        $bar += "${EmptyColor}" + ([string][char]0x2591 * $empty)
    }
    $bar += $reset
    return $bar
}

function Get-PctColor {
    param([int]$Pct)
    if ($Pct -lt 50)  { return $fgBrGreen }
    if ($Pct -lt 75)  { return $fgYellow }
    if ($Pct -lt 90)  { return $fgOrange }
    return $fgRed
}

try {
    # 解析 JSON
    $json = $input_data | ConvertFrom-Json -ErrorAction Stop

    # 逐一提取欄位
    $repoName = $json.workspace.repo.name
    $modelName = $json.model.display_name
    $ctxPct = $json.context_window.used_percentage
    $fivePct = $json.rate_limits.five_hour.used_percentage
    $cwd = $json.cwd

    # 取分支
    $branch = ""
    if ($cwd -and (Test-Path $cwd)) {
        try {
            $branch = & git -C $cwd rev-parse --abbrev-ref HEAD 2>$null
            if ($branch) { $branch = $branch.Trim() }
        } catch {}
    }

    # 組合輸出
    $parts = @()

    # 專案
    if ($repoName) {
        $parts += "📁 ${fgBrCyan}${bold}$repoName${reset}"
    }

    # 分支
    if ($branch) {
        $parts += "🌿 ${fgGreen}${bold}$branch${reset}"
    }

    # 模型 + context
    if ($modelName) {
        $mColor = switch -Wildcard ($modelName.ToLower()) {
            "*opus*"   { $fgMagenta }
            "*sonnet*" { $fgBrCyan  }
            "*haiku*"  { $fgBrGreen }
            "*fable*"  { $fgOrange  }
            default    { $fgGray    }
        }
        $modelBadge = "${mColor}${bold}[$modelName]${reset}"

        if ($ctxPct -ge 0) {
            $pct = [int][math]::Round($ctxPct)
            $pctColor = Get-PctColor -Pct $pct
            $bar = New-ProgressBar -Pct $pct -Width 10 -FillColor $pctColor -EmptyColor $fgGray
            $parts += "$modelBadge $bar ${pctColor}${pct}%${reset}"
        } else {
            $parts += $modelBadge
        }
    }

    # 5h 進度條
    if ($fivePct -ge 0) {
        $pct = [int][math]::Round($fivePct)
        $fillColor = if ($pct -lt 70) { $fgBrBlue } elseif ($pct -lt 90) { $fgOrange } else { $fgRed }
        $bar = New-ProgressBar -Pct $pct -Width 10 -FillColor $fillColor -EmptyColor $fgGray
        $parts += "${fgBrWhite}5h${reset} $bar ${fillColor}${pct}%${reset}"
    }

    # 輸出
    $sep = "  ${fgGray}|${reset}  "
    Write-Host ($parts -join $sep)

} catch {
    # 靜默失敗
}
