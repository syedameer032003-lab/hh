<#
.SYNOPSIS
  Builds OpenUltron Desktop (Tauri + Rust + React) and packages it into a signed Windows x64 APPX package.
  Tailored for Windows 11 x64 (Build 26100) with HVCI and App Control for Business compliance.
#>

param(
  [switch]$EnableNativeWhisper = $false,
  [string]$CertThumbprint = "",
  [string]$OutDir = ".\dist-appx"
)

$ErrorActionPreference = "Stop"

function Invoke-Checked {
  param([string]$StepName, [scriptblock]$Command)
  & $Command
  if ($LASTEXITCODE -ne 0) {
    throw "$StepName failed with exit code $LASTEXITCODE. Review the compiler output above."
  }
}

Write-Host "==> 1. Building React frontend (dist/)" -ForegroundColor Cyan
Invoke-Checked "npm install" { npm install }
Invoke-Checked "npm run build:tauri" { npm run build:tauri }

Write-Host "==> 2. Building Rust Tauri binary (x64 Windows)" -ForegroundColor Cyan
if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
  throw "Rust 'cargo' was not found in PATH. Install Rust from https://rustup.rs and restart PowerShell."
}

$useWhisperFeature = $EnableNativeWhisper
if ($useWhisperFeature) {
  $hasCmake = [bool](Get-Command cmake -ErrorAction SilentlyContinue)
  $hasClang = [bool](Get-Command clang -ErrorAction SilentlyContinue) -or (-not [string]::IsNullOrWhiteSpace($env:LIBCLANG_PATH))
  if (-not ($hasCmake -and $hasClang)) {
    Write-Warning "Skipping '--features offline-whisper' because cmake or LLVM/libclang was not found in PATH. Building standard Windows release (install CMake + LLVM if you want in-process whisper-rs)."
    $useWhisperFeature = $false
  }
}

Push-Location "src-tauri"
try {
  if ($useWhisperFeature) {
    Invoke-Checked "cargo build (offline-whisper)" { cargo build --release --features offline-whisper }
  } else {
    Invoke-Checked "cargo build" { cargo build --release }
  }
} finally {
  Pop-Location
}

# Locate compiled openultron-desktop.exe across default or custom CARGO_TARGET_DIR paths
$candidateBases = @()
if (-not [string]::IsNullOrWhiteSpace($env:CARGO_TARGET_DIR)) {
  $candidateBases += $env:CARGO_TARGET_DIR
}
$candidateBases += (Join-Path (Get-Location) "src-tauri\target")

$exePath = $null
foreach ($base in $candidateBases) {
  foreach ($rel in @("release\openultron-desktop.exe", "x86_64-pc-windows-msvc\release\openultron-desktop.exe")) {
    $probe = Join-Path $base $rel
    if (Test-Path $probe) {
      $exePath = $probe
      break
    }
  }
  if ($exePath) { break }
}

if (-not $exePath) {
  throw "Build succeeded but openultron-desktop.exe was not found in src-tauri\target\release\."
}

Write-Host "==> 3. Staging APPX layout ($OutDir\staging)" -ForegroundColor Cyan
$outDirFull = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutDir)
if (-not (Test-Path $outDirFull)) { [System.IO.Directory]::CreateDirectory($outDirFull) | Out-Null }
$staging = Join-Path $outDirFull "staging"

# Preserve existing Whisper GGML model across staging rebuilds so it is never re-downloaded
$localAppModels = Join-Path $env:LOCALAPPDATA "OpenUltron\models"
[System.IO.Directory]::CreateDirectory($localAppModels) | Out-Null
$cachedWhisper = Join-Path $localAppModels "ggml-base.en-q5_1.bin"
$repoModel = Join-Path (Get-Location) "src-tauri\models\ggml-base.en-q5_1.bin"
$oldStagedModel = Join-Path $staging "models\ggml-base.en-q5_1.bin"
foreach ($cand in @($cachedWhisper, $repoModel, $oldStagedModel)) {
  if ((Test-Path $cand) -and ((Get-Item $cand).Length -gt 50MB)) {
    if ($cand -ne $cachedWhisper) {
      Copy-Item $cand $cachedWhisper -Force
    }
    break
  }
}

if (Test-Path $staging) { Remove-Item -Recurse -Force $staging }
[System.IO.Directory]::CreateDirectory($staging) | Out-Null
[System.IO.Directory]::CreateDirectory((Join-Path $staging "Assets")) | Out-Null
[System.IO.Directory]::CreateDirectory((Join-Path $staging "models")) | Out-Null

Copy-Item $exePath (Join-Path $staging "openultron-desktop.exe")
Copy-Item "packaging\appx\AppxManifest.xml" (Join-Path $staging "AppxManifest.xml")

# Ensure required APPX tile & store PNGs exist without GDI+ file-lock/path errors
function New-SolidPngBytes([int]$Width, [int]$Height) {
  try {
    Add-Type -AssemblyName System.Drawing -ErrorAction Stop
    $bmp = New-Object System.Drawing.Bitmap($Width, $Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    try {
      $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
      $g.Clear([System.Drawing.Color]::FromArgb(255, 11, 15, 23))
      $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 220, 38, 38))
      try {
        $r = [float]([Math]::Min($Width, $Height) * 0.45)
        $g.FillEllipse($brush, [float](($Width - $r) / 2), [float](($Height - $r) / 2), $r, $r)
      } finally {
        $brush.Dispose()
      }
    } finally {
      $g.Dispose()
    }
    $ms = New-Object System.IO.MemoryStream
    try {
      $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
      return $ms.ToArray()
    } finally {
      $ms.Dispose()
      $bmp.Dispose()
    }
  } catch {
    # Pure fallback: copy existing PNG icon from src-tauri/icons/icon.png if available
    $fallbackPng = Join-Path (Get-Location) "src-tauri\icons\icon.png"
    if (Test-Path $fallbackPng) {
      return [System.IO.File]::ReadAllBytes($fallbackPng)
    }
    throw
  }
}

$assetSpecs = @(
  @{ Name = "StoreLogo.png"; W = 50; H = 50 },
  @{ Name = "Square44x44Logo.png"; W = 44; H = 44 },
  @{ Name = "Square150x150Logo.png"; W = 150; H = 150 },
  @{ Name = "Wide310x150Logo.png"; W = 310; H = 150 }
)
foreach ($spec in $assetSpecs) {
  $dest = Join-Path $staging "Assets\$($spec.Name)"
  $custom = Join-Path "packaging\appx\Assets" $spec.Name
  if (Test-Path $custom) {
    Copy-Item $custom $dest
  } else {
    $bytes = New-SolidPngBytes -Width $spec.W -Height $spec.H
    [System.IO.File]::WriteAllBytes($dest, $bytes)
  }
}

# Bundle quantized offline Whisper model (57 MB) from local cache, downloading once only if missing
$whisperModel = Join-Path $staging "models\ggml-base.en-q5_1.bin"
if ((Test-Path $cachedWhisper) -and ((Get-Item $cachedWhisper).Length -gt 50MB)) {
  Write-Host "    Bundling cached ggml-base.en-q5_1.bin from local cache (no download needed)." -ForegroundColor Green
  Copy-Item $cachedWhisper $whisperModel -Force
} else {
  Write-Host "    Downloading ggml-base.en-q5_1.bin (~57 MB) once and caching in $localAppModels..." -ForegroundColor Yellow
  Invoke-WebRequest -Uri "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en-q5_1.bin" -OutFile $cachedWhisper
  Copy-Item $cachedWhisper $whisperModel -Force
}

# Locate Windows 10/11 SDK folder that actually contains makeappx.exe and signtool.exe
$sdkBin = Get-ChildItem "C:\Program Files (x86)\Windows Kits\10\bin\10.*\x64" -ErrorAction SilentlyContinue |
  Where-Object { (Test-Path (Join-Path $_.FullName "makeappx.exe")) -and (Test-Path (Join-Path $_.FullName "signtool.exe")) } |
  Sort-Object { [version]($_.Parent.Name) } -Descending |
  Select-Object -First 1

if (-not $sdkBin) {
  throw "makeappx.exe and signtool.exe were not found under C:\Program Files (x86)\Windows Kits\10\bin\. Install the Windows 11 SDK by running: winget install Microsoft.WindowsSDK.10.0.26100"
}

$makeappx = Join-Path $sdkBin.FullName "makeappx.exe"
$signtool = Join-Path $sdkBin.FullName "signtool.exe"
$appxPath = Join-Path $OutDir "OpenUltronDesktop_1.2.0.0_x64.appx"

Write-Host "==> 4. Packing APPX archive: $appxPath" -ForegroundColor Cyan
Invoke-Checked "makeappx" { & $makeappx pack /d $staging /p $appxPath /o }

Write-Host "==> 5. Signing APPX for Windows 11 HVCI / App Control compliance" -ForegroundColor Cyan
if ([string]::IsNullOrWhiteSpace($CertThumbprint)) {
  $existing = Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Subject -eq "CN=OpenUltron Local Publisher" } | Select-Object -First 1
  if ($existing) {
    $CertThumbprint = $existing.Thumbprint
  } else {
    $cert = New-SelfSignedCertificate `
      -Type Custom `
      -Subject "CN=OpenUltron Local Publisher" `
      -KeyUsage DigitalSignature `
      -FriendlyName "OpenUltron Local Dev Cert" `
      -CertStoreLocation "Cert:\CurrentUser\My" `
      -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3", "2.5.29.19={text}")
    $CertThumbprint = $cert.Thumbprint
    Write-Host "    Created self-signed cert ($CertThumbprint). Trust it in LocalMachine\TrustedPeople before sideloading." -ForegroundColor Yellow
  }
}

Invoke-Checked "signtool" { & $signtool sign /fd SHA256 /sha1 $CertThumbprint $appxPath }
Write-Host "Done! Install with: Add-AppxPackage -Path $appxPath" -ForegroundColor Green
