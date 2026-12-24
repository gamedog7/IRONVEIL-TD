# IRONVEIL-TD build script: zips wwwroot into the embedded payload and publishes a single self-contained EXE.
$ErrorActionPreference = 'Stop'
$srcRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Split-Path -Parent $srcRoot
$www = Join-Path $srcRoot 'wwwroot'
$hostDir = Join-Path $srcRoot 'host'
$payload = Join-Path $hostDir 'payload.zip'
$publishDir = Join-Path $srcRoot 'release\publish'
$finalExe = Join-Path $projectRoot 'IRONVEIL-TD.exe'

Write-Host '[1/4] Packing wwwroot -> host/payload.zip'
Add-Type -AssemblyName System.IO.Compression.FileSystem
if (Test-Path $payload) { Remove-Item $payload -Force }
[System.IO.Compression.ZipFile]::CreateFromDirectory($www, $payload, [System.IO.Compression.CompressionLevel]::Optimal, $false)
Write-Host ("      payload.zip: {0:N0} bytes" -f (Get-Item $payload).Length)

Write-Host '[2/4] dotnet publish (self-contained, single-file, compressed)'
if (Test-Path $publishDir) { Remove-Item $publishDir -Recurse -Force }
$publishArgs = @(
  'publish', (Join-Path $hostDir 'IronveilTD.csproj'),
  '-c', 'Release', '-r', 'win-x64', '--self-contained', 'true',
  '-p:PublishSingleFile=true', '-p:IncludeNativeLibrariesForSelfExtract=true',
  '-p:EnableCompressionInSingleFile=true', '-p:PublishReadyToRun=false',
  '-p:DebugType=none', '-p:DebugSymbols=false',
  '-o', $publishDir
)
& dotnet @publishArgs
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed with exit code $LASTEXITCODE" }

Write-Host '[3/4] Copying final executable to the project root'
$built = Join-Path $publishDir 'IRONVEIL-TD.exe'
if (-not (Test-Path $built)) { throw "Publish output missing: $built" }
Copy-Item $built $finalExe -Force
$files = Get-ChildItem $publishDir -File | Select-Object Name, Length
$files | Format-Table -AutoSize | Out-String | Write-Host

Write-Host '[4/4] Result'
$item = Get-Item $finalExe
$hash = (Get-FileHash $finalExe -Algorithm SHA256).Hash
Write-Host ("      EXE: {0}" -f $item.FullName)
Write-Host ("      Size: {0:N2} MB" -f ($item.Length / 1MB))
Write-Host ("      SHA256: {0}" -f $hash)