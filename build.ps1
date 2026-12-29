param(
  [string]$OutDir = (Join-Path $PSScriptRoot 'dist'),
  [string]$ZipPath = (Join-Path $PSScriptRoot 'azura217-deploy.zip')
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$OutDir = [System.IO.Path]::GetFullPath($OutDir)
$ZipPath = [System.IO.Path]::GetFullPath($ZipPath)

if ($OutDir -eq $root -or -not $OutDir.StartsWith($root + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "OutDir must be a subdirectory of the project root: $OutDir"
}

$required = @('index.html', 'styles.css', 'sounds.html', 'favicon.svg')
foreach ($file in $required) {
  if (-not (Test-Path -LiteralPath (Join-Path $root $file) -PathType Leaf)) {
    throw "Required deploy file is missing: $file"
  }
}
$srcDir = Join-Path $root 'src'
if (-not (Test-Path -LiteralPath $srcDir -PathType Container)) {
  throw 'Required deploy directory is missing: src'
}

if (Test-Path -LiteralPath $OutDir) {
  Remove-Item -LiteralPath $OutDir -Recurse -Force
}
New-Item -ItemType Directory -Path $OutDir | Out-Null

Copy-Item -LiteralPath (Join-Path $root 'index.html') -Destination (Join-Path $OutDir 'index.html')
Copy-Item -LiteralPath (Join-Path $root 'styles.css') -Destination (Join-Path $OutDir 'styles.css')
Copy-Item -LiteralPath (Join-Path $root 'sounds.html') -Destination (Join-Path $OutDir 'sounds.html')
Copy-Item -LiteralPath (Join-Path $root 'favicon.svg') -Destination (Join-Path $OutDir 'favicon.svg')
Copy-Item -LiteralPath $srcDir -Destination (Join-Path $OutDir 'src') -Recurse
# airport data and the phone controller
foreach ($extra in @('assets', 'controller.html', 'controller.js')) {
  $path = Join-Path $root $extra
  if (Test-Path -LiteralPath $path) { Copy-Item -LiteralPath $path -Destination (Join-Path $OutDir $extra) -Recurse }
}

if (Test-Path -LiteralPath $ZipPath) {
  Remove-Item -LiteralPath $ZipPath -Force
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
  $OutDir,
  $ZipPath,
  [System.IO.Compression.CompressionLevel]::Optimal,
  $false
)

$count = (Get-ChildItem -LiteralPath $OutDir -Recurse -File | Measure-Object).Count
Write-Host "Deploy directory: $OutDir ($count files)"
Write-Host "Deploy archive:   $ZipPath"
