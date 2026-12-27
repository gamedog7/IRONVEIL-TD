# Synchronized local + GitHub release helper for IRONVEIL-TD.
# Usage: pwsh -File .\source\publish.ps1 [-Version 2.2.0] [-Message "..."] [-SkipTests] [-NoPush] [-Wait]
param(
  [string]$Version = '',
  [string]$Message = '',
  [switch]$SkipTests,
  [switch]$SkipLocalBuild,
  [switch]$NoTag,
  [switch]$NoPush,
  [switch]$Wait
)

$ErrorActionPreference = 'Stop'
$srcRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = Split-Path -Parent $srcRoot
$repoRoot = Join-Path $projectRoot 'github-repo'
$csprojPath = Join-Path $srcRoot 'host\IronveilTD.csproj'
$indexPath = Join-Path $srcRoot 'wwwroot\index.html'

if (-not (Test-Path (Join-Path $repoRoot '.git'))) {
  throw "GitHub mirror repository not found at: $repoRoot"
}

# 1. Optional version bump in local source before syncing
if ($Version) {
  $vClean = $Version.TrimStart('v')
  if ($vClean -notmatch '^\d+\.\d+\.\d+$') {
    throw "Invalid version '$Version'. Expected semantic version like 2.2.0"
  }
  Write-Host "[1/6] Updating version -> $vClean"
  $csprojText = Get-Content $csprojPath -Raw -Encoding UTF8
  $csprojText = [regex]::Replace($csprojText, '<Version>[^<]+</Version>', "<Version>$vClean</Version>")
  $csprojText = [regex]::Replace($csprojText, '<FileVersion>[^<]+</FileVersion>', "<FileVersion>$vClean.0</FileVersion>")
  $csprojText = [regex]::Replace($csprojText, '<InformationalVersion>[^<]+</InformationalVersion>', "<InformationalVersion>$vClean</InformationalVersion>")
  Set-Content $csprojPath $csprojText -NoNewline -Encoding UTF8

  $htmlText = Get-Content $indexPath -Raw -Encoding UTF8
  $htmlText = [regex]::Replace($htmlText, 'BUILD \d+\.\d+\.\d+', "BUILD $vClean")
  Set-Content $indexPath $htmlText -NoNewline -Encoding UTF8
} else {
  [xml]$xml = Get-Content $csprojPath -Raw
  $vClean = ($xml.Project.PropertyGroup.Version | Where-Object { $_ } | Select-Object -First 1).Trim()
  Write-Host "[1/6] Using version from csproj: $vClean"
}
$tag = "v$vClean"

# 2. Sync source -> github-repo/source (excluding build intermediates & payload.zip)
Write-Host "[2/6] Syncing source/ -> github-repo/source/"
$dstSource = Join-Path $repoRoot 'source'
Copy-Item -Path (Join-Path $srcRoot 'build.ps1') -Destination $dstSource -Force
Copy-Item -Path (Join-Path $srcRoot 'publish.ps1') -Destination $dstSource -Force
Copy-Item -Path (Join-Path $srcRoot 'wwwroot\*') -Destination (Join-Path $dstSource 'wwwroot') -Recurse -Force
Get-ChildItem (Join-Path $srcRoot 'host') -File | Where-Object { $_.Name -ne 'payload.zip' } | ForEach-Object {
  Copy-Item $_.FullName -Destination (Join-Path $dstSource 'host') -Force
}
Copy-Item -Path (Join-Path $srcRoot 'tools\*') -Destination (Join-Path $dstSource 'tools') -Recurse -Force

# 3. Automated smoke & regression suite
if (-not $SkipTests) {
  Write-Host "[3/6] Running smoke-tex.mjs and test-new.mjs"
  $srv = Start-Process node -ArgumentList (Join-Path $srcRoot 'tools\serve.mjs'), '8765' -PassThru -NoNewWindow
  Start-Sleep -Milliseconds 700
  try {
    & node (Join-Path $srcRoot 'tools\smoke-tex.mjs')
    if ($LASTEXITCODE -ne 0) { throw "smoke-tex.mjs failed ($LASTEXITCODE)" }
    & node (Join-Path $srcRoot 'tools\test-new.mjs')
    if ($LASTEXITCODE -ne 0) { throw "test-new.mjs failed ($LASTEXITCODE)" }
  } finally {
    if ($srv -and -not $srv.HasExited) { Stop-Process -Id $srv.Id -Force }
  }
} else {
  Write-Host "[3/6] Skipping automated tests (-SkipTests)"
}

# 4. Local single-file EXE build
if (-not $SkipLocalBuild) {
  Write-Host "[4/6] Building local single-file EXE via source/build.ps1"
  & (Join-Path $srcRoot 'build.ps1')
  if ($LASTEXITCODE -ne 0) { throw "Local build failed ($LASTEXITCODE)" }
} else {
  Write-Host "[4/6] Skipping local build (-SkipLocalBuild)"
}

# 5. Commit in github-repo
Write-Host "[5/6] Committing changes in github-repo"
Push-Location $repoRoot
try {
  $commitMsg = if ($Message) { $Message } else { "${tag}: build and release update" }
  git add -A
  $pending = git status --short
  if ($pending) {
    git commit -m $commitMsg
    if ($LASTEXITCODE -ne 0) { throw "git commit failed" }
  } else {
    Write-Host "      No repository changes to commit."
  }
  if (-not $NoTag) {
    git tag -f $tag
  }

  # 6. Push branch & tag to trigger GitHub Actions Build & Release workflow
  if (-not $NoPush) {
    $headSha = (git rev-parse HEAD).Trim()
    Write-Host "[6/6] Pushing origin/main & tag $tag to trigger GitHub workflow ($headSha)"
    if (-not $NoTag) {
      git push origin main "refs/tags/$tag" --force
    } else {
      git push origin main
    }
    if ($LASTEXITCODE -ne 0) { throw "git push failed — check Git/GitHub authentication" }
    if ($Wait -and (Get-Command gh -ErrorAction SilentlyContinue)) {
      $runId = $null
      for ($i = 0; $i -lt 15; $i++) {
        Start-Sleep -Seconds 3
        $runs = gh run list --workflow build.yml --commit $headSha --json databaseId,status,conclusion | ConvertFrom-Json
        $active = $runs | Where-Object { $_.conclusion -ne 'cancelled' } | Select-Object -First 1
        if ($active) { $runId = $active.databaseId; break }
      }
      if ($runId) {
        Write-Host "      Watching GitHub Actions run $runId ..."
        gh run watch $runId --exit-status
        if ($LASTEXITCODE -ne 0) { throw "GitHub Actions run $runId failed" }
        $relUrl = gh release view $tag --json url --jq .url
        Write-Host "      GitHub Release published: $relUrl"
      } else {
        Write-Host "      Warning: no active workflow run found yet for commit $headSha"
      }
    }
  } else {
    Write-Host "[6/6] Skipping remote push (-NoPush)"
  }
} finally {
  Pop-Location
}
