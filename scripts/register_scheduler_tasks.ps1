param(
	[string]$PremarketTime = '07:00',
	[string]$ConfirmTime = '07:48',
	[string]$PremarketTask = 'SPYBot-Premarket',
	[string]$ConfirmTask = 'SPYBot-Confirm'
)

$ErrorActionPreference = 'Stop'

$repo = Join-Path $PSScriptRoot ".."
$premarketScript = Join-Path $PSScriptRoot "run_premarket_workflow.ps1"
$confirmScript = Join-Path $PSScriptRoot "run_948_workflow.ps1"

$premarketAction = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$premarketScript`""
$confirmAction = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$confirmScript`""

schtasks /Create /TN $PremarketTask /TR $premarketAction /SC WEEKLY /D MON,TUE,WED,THU,FRI /ST $PremarketTime /F | Out-Null
schtasks /Create /TN $ConfirmTask /TR $confirmAction /SC WEEKLY /D MON,TUE,WED,THU,FRI /ST $ConfirmTime /F | Out-Null

$tz = (Get-TimeZone).Id

Write-Output "Created tasks:"
Write-Output "- $PremarketTask at $PremarketTime local machine time"
Write-Output "- $ConfirmTask at $ConfirmTime local machine time"
Write-Output "Local timezone: $tz"
Write-Output "Repo: $repo"
