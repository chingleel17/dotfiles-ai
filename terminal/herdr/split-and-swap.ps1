param(
    [Parameter(Mandatory = $true)]
    [string]$PaneId,

    [Parameter(Mandatory = $true)]
    [string]$HerdrBin,

    [Parameter(Mandatory = $true)]
    [ValidateSet("left", "up")]
    [string]$TargetDirection
)

if ([string]::IsNullOrWhiteSpace($HerdrBin)) {
    $HerdrBin = "herdr.exe"
}

$splitDirection = if ($TargetDirection -eq "left") { "right" } else { "down" }
$splitOutput = & $HerdrBin pane split $PaneId --direction $splitDirection --focus 2>&1

if ($LASTEXITCODE -ne 0) {
    throw "Herdr pane split failed: $($splitOutput -join [Environment]::NewLine)"
}

try {
    $splitResult = ($splitOutput -join [Environment]::NewLine) | ConvertFrom-Json
} catch {
    throw "Unable to read Herdr split response: $($splitOutput -join [Environment]::NewLine)"
}

$newPaneId = $splitResult.result.pane.pane_id
if ([string]::IsNullOrWhiteSpace($newPaneId)) {
    throw "Herdr did not return the new pane ID."
}

$swapOutput = & $HerdrBin pane swap --direction $TargetDirection --pane $newPaneId 2>&1
if ($LASTEXITCODE -ne 0) {
    throw "Herdr pane swap failed: $($swapOutput -join [Environment]::NewLine)"
}
