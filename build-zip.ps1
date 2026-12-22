# Builds dist\jedox-rka-table-tools-<version>.zip for download / "Load unpacked".
# Uses forward slashes in entry names (Compress-Archive in PowerShell 5.1 writes backslashes).
$ErrorActionPreference = "Stop"
$src = $PSScriptRoot
$version = (Get-Content -Raw (Join-Path $src "manifest.json") | ConvertFrom-Json).version
$dist = Join-Path $src "dist"
New-Item -ItemType Directory -Force $dist | Out-Null
$zipPath = Join-Path $dist "jedox-rka-table-tools-$version.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath }

$files = @("manifest.json", "background.js", "bridge.js", "README.md", "LICENSE",
           "src\numbers.js", "src\cells.js", "src\model.js", "src\grid.js", "src\main.js",
           "icons\icon16.png", "icons\icon32.png", "icons\icon48.png", "icons\icon128.png",
           "help\table-tools.html")

Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($zipPath, "Create")
try {
    foreach ($f in $files) {
        $entry = "jedox-rka-table-tools/" + ($f -replace '\\', '/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $src $f), $entry, "Optimal") | Out-Null
    }
} finally { $zip.Dispose() }

$z = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
$z.Entries | ForEach-Object { "{0,8}  {1}" -f $_.Length, $_.FullName }
$z.Dispose()
"-> $zipPath ($((Get-Item $zipPath).Length) bytes)"
