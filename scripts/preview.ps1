param(
    [ValidateRange(1, 65535)] [int]$Port = 8791,
    [string]$Database = '',
    [ValidateSet('portal','forecast','dongguan','screen')] [string]$Landing = 'portal',
    [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$useDemoLogins = $false
$landingPath = if ($Landing -eq 'screen') { 'ims/#cockpit/screen' } else { 'ims/#analysis' }
if ($Landing -in 'dongguan','screen') {
    $env:WASTE_SCENARIO = 'dongguan'
    if (!$Database) {
        $Database = Join-Path $root 'data\dongguan.sqlite3'
        $useDemoLogins = $true
    }
}
if (!$Database) {
    $Database = Join-Path $root 'data\preview-dongguan.sqlite3'
    if ($Landing -eq 'portal' -and (!$env:WASTE_SCENARIO -or $env:WASTE_SCENARIO -eq 'dongguan')) {
        $env:WASTE_SCENARIO = 'dongguan'
        $useDemoLogins = $true
    }
}
$db = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Database)
$jar = Join-Path $root 'backend\waste-bootstrap\target\waste-bootstrap.jar'
$portal = Join-Path $root 'frontend\dist'
$ims = Join-Path $root 'ims\dist'
$base = "http://127.0.0.1:$Port/"
$java = (Get-Command java.exe -ErrorAction Stop).Source
$hash = [System.Security.Cryptography.SHA256]::Create()
try {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($root + [char]10 + $db)
    $instance = [BitConverter]::ToString($hash.ComputeHash($bytes)).Replace('-', '').ToLowerInvariant()
} finally { $hash.Dispose() }

function Test-WastePreview {
    try {
        $check = Invoke-RestMethod -Uri ($base+'api/v1/health') -TimeoutSec 2 -Method Get
        if ($check.code -ne '0' -or $check.data.instance -ne $instance) { return $false }
        $page = Invoke-WebRequest -UseBasicParsing -Uri ($base+'ims/') -TimeoutSec 2
        return $page.StatusCode -eq 200
    } catch { return $false }
}
function Show-WastePortal {
    Write-Host "Portal $base"
    if ($Landing -in 'dongguan','screen') {
        Write-Host ("Workspace " + $base + $landingPath)
    } else { Write-Host ("Workspace " + $base + "ims/") }
    $folder = if ($env:WASTE_INITIAL_DIR) { $env:WASTE_INITIAL_DIR } else { Join-Path $env:LOCALAPPDATA 'WasteSupervision' }
    Write-Host ("Local role passwords: " + (Join-Path $folder ("platform-" + $instance.Substring(0,12) + ".txt")))
    $url = if ($Landing -eq 'screen') { $base + $landingPath } elseif ($Landing -eq 'forecast') { $base + 'ims/#cockpit/screen' } else { $base }
    if (!$NoBrowser) { Start-Process -FilePath $url }
}

if (Test-WastePreview) { Show-WastePortal; exit 0 }
if (!(Test-Path -LiteralPath $jar) -or !(Test-Path -LiteralPath "$portal\index.html") -or
    !(Test-Path -LiteralPath "$portal\driver\index.html") -or !(Test-Path -LiteralPath "$ims\index.html")) {
    if (!(Test-Path -LiteralPath '.\scripts\workspace.mjs')) { throw 'Please extract the entire application.' }
    & node scripts/workspace.mjs build
    if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }
}
$runtime = Join-Path $root 'logs'
New-Item -Path $runtime -ItemType Directory -Force | Out-Null
$runtimeJar = Join-Path $runtime "preview-$Port.jar"
Copy-Item -LiteralPath $jar -Destination $runtimeJar -Force
$arguments = @('-jar', ('"' + $runtimeJar + '"'), "--server.port=$Port",
    ('"--waste.db=' + $db + '"'), ('"--waste.portal=' + $portal + '"'), ('"--waste.ims=' + $ims + '"'))
if ($useDemoLogins) { $arguments += '--waste.demo-logins=true' }
$log = $runtime
$process = Start-Process -FilePath $java -ArgumentList $arguments -WorkingDirectory $root -PassThru -WindowStyle Hidden -RedirectStandardOutput "$log\preview-$Port.log" -RedirectStandardError "$log\preview-$Port.err"
try {
    for ($attempt = 0; $attempt -lt 50; $attempt++) {
        if ($process.HasExited) { throw 'Java quit early. Check Java 21 and port availability.' }
        if (Test-WastePreview) {
            Show-WastePortal
            Write-Host 'Keep this window open. Press Ctrl+C to stop.'
            while (!$process.WaitForExit(700)) { }
            exit $process.ExitCode
        }
        Start-Sleep -Milliseconds 450
    }
    throw 'Startup timed out. See logs/preview-*.log.'
} finally {
    if (!$process.HasExited) { Stop-Process -InputObject $process }
}
