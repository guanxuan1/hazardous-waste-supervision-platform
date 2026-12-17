param(
    [ValidateSet('dev', 'build', 'check', 'preview')]
    [string]$Mode = 'dev',
    [switch]$SkipBuild,
    [string]$Database
)
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
$oldDatabase = $env:WASTE_DB
try {
    if ($Database) { $env:WASTE_DB = [System.IO.Path]::GetFullPath($Database) }
    $flags = @()
    if ($SkipBuild) { $flags += '--skip-build' }
    & node scripts/workspace.mjs $Mode @flags
    if ($LASTEXITCODE -ne 0) { throw "Workspace process failed with code $LASTEXITCODE" }
} finally {
    $env:WASTE_DB = $oldDatabase
    Pop-Location
}
