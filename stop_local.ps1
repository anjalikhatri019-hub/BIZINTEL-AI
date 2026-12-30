$ErrorActionPreference = 'Stop'
$launchers = @((Join-Path $PSScriptRoot 'run.py'), (Join-Path $PSScriptRoot 'launch_local.py'))
$targets = Get-CimInstance Win32_Process | Where-Object {
    if ($_.Name -notmatch '^python(?:w|[0-9.]*)?\.exe$' -or -not $_.CommandLine) { return $false }
    foreach ($launcher in $launchers) {
        $pattern = '(?i)(?:^|[\s"])' + [regex]::Escape($launcher) + '(?:"|\s|$)'
        if ($_.CommandLine -match $pattern) { return $true }
    }
    return $false
}
foreach ($target in $targets) {
    Stop-Process -Id $target.ProcessId -ErrorAction SilentlyContinue
}
if (@($targets).Count) { Write-Output 'Stopped the BIZINTEL AI server launched from this folder.' }
else { Write-Output 'No launcher from this folder was running. For a development server, press Ctrl+C in its terminal.' }
