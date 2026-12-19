param(
  [string]$InstDir = "",
  [string]$ExeDir = "",
  [string]$EmbeddedArchive = "",
  [switch]$SkipOnline
)

$ErrorActionPreference = "Continue"

# Strip sentinel dot added by NSIS so drive roots like "D:\" never escape closing quotes
if ($InstDir) { $InstDir = ($InstDir -replace '\.$', '').TrimEnd('\') }
if ($ExeDir)  { $ExeDir  = ($ExeDir  -replace '\.$', '').TrimEnd('\') }
if ($EmbeddedArchive) { $EmbeddedArchive = $EmbeddedArchive.Trim() }

function Has-Esp32Core([string]$DataDir) {
  if ([string]::IsNullOrWhiteSpace($DataDir)) { return $false }
  $archDir = Join-Path $DataDir "packages\esp32\hardware\esp32"
  if (-not (Test-Path $archDir)) { return $false }
  $vers = Get-ChildItem -Path $archDir -Directory -ErrorAction SilentlyContinue
  if (-not $vers) { return $false }
  foreach ($v in $vers) {
    if (Test-Path (Join-Path $v.FullName "platform.txt")) { return $true }
  }
  return $false
}

function Remove-PartialEsp32Artifacts([string]$DataDir) {
  if ([string]::IsNullOrWhiteSpace($DataDir)) { return }
  $espArchDir = Join-Path $DataDir "packages\esp32\hardware\esp32"
  if (Test-Path $espArchDir) {
    Get-ChildItem -Path $espArchDir -Directory -ErrorAction SilentlyContinue | ForEach-Object {
      if (-not (Test-Path (Join-Path $_.FullName "platform.txt"))) {
        Remove-Item -Path $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
      }
    }
  }
  Remove-Item -Path (Join-Path $DataDir "tmp") -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -Path (Join-Path $DataDir "staging") -Recurse -Force -ErrorAction SilentlyContinue
}

function Find-SevenZipExe([string]$AppInstDir) {
  $candidates = @()
  if ($AppInstDir) {
    $candidates += (Join-Path $AppInstDir "resources\bin\7z\7z.exe")
    $candidates += (Join-Path $AppInstDir "resources\bin\7z\7za.exe")
  }
  $candidates += "C:\Program Files\7-Zip\7z.exe"
  $candidates += "C:\Program Files (x86)\7-Zip\7z.exe"
  foreach ($c in $candidates) {
    if ($c -and (Test-Path $c)) { return $c }
  }
  $cmd = Get-Command "7z.exe" -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source) { return $cmd.Source }
  $cmd2 = Get-Command "7z" -ErrorAction SilentlyContinue
  if ($cmd2 -and $cmd2.Source) { return $cmd2.Source }
  return ""
}

function Expand-Esp32Archive([string]$ArchivePath, [string]$DestDir, [string]$AppInstDir) {
  if (-not $ArchivePath -or -not (Test-Path $ArchivePath)) { return $false }
  Remove-PartialEsp32Artifacts $DestDir
  New-Item -ItemType Directory -Force -Path $DestDir | Out-Null

  $ext = [System.IO.Path]::GetExtension($ArchivePath).ToLowerInvariant()
  $sevenZip = Find-SevenZipExe $AppInstDir

  if ($ext -eq ".7z") {
    if (-not $sevenZip) {
      Write-Output "Amaran: 7z.exe tidak ditemui untuk mengekstrak $ArchivePath."
      return $false
    }
    Write-Output "Mengekstrak arkib luar talian ESP32 (.7z) ke $DestDir ..."
    & $sevenZip x -y "-o$DestDir" "$ArchivePath" | Out-Null
    $rc = $LASTEXITCODE
    if ($rc -ne 0) {
      Write-Output "Amaran: 7z gagal mengekstrak $ArchivePath (kod $rc)."
      return $false
    }
    return (Has-Esp32Core $DestDir)
  }

  if ($sevenZip -and $ext -eq ".zip") {
    Write-Output "Mengekstrak arkib luar talian ESP32 (.zip melalui 7z) ke $DestDir ..."
    & $sevenZip x -y "-o$DestDir" "$ArchivePath" | Out-Null
    if ($LASTEXITCODE -eq 0 -and (Has-Esp32Core $DestDir)) {
      return $true
    }
  }

  Write-Output "Mengekstrak arkib luar talian ESP32 (.zip) ke $DestDir ..."
  try {
    Expand-Archive -LiteralPath $ArchivePath -DestinationPath $DestDir -Force
    return (Has-Esp32Core $DestDir)
  } catch {
    Write-Output "Amaran: Gagal mengekstrak $ArchivePath ($($_.Exception.Message))."
    return $false
  }
}

function Test-HostDns([string]$HostName) {
  try {
    $null = [System.Net.Dns]::GetHostAddresses($HostName)
    return $true
  } catch {
    return $false
  }
}

$localApp = $env:LOCALAPPDATA
if ([string]::IsNullOrWhiteSpace($localApp)) {
  Write-Output "LOCALAPPDATA tidak ditemui; langkah prapasang ESP32 dilangkau."
  exit 0
}

$managedRoot = Join-Path $localApp "MicroControlSim"
$managedData = Join-Path $managedRoot "arduino-data"
$managedDownloads = Join-Path $managedRoot "arduino-downloads"
$managedUser = Join-Path $managedRoot "arduino-user"
$systemArduino15 = Join-Path $localApp "Arduino15"
$bundledData = if ($InstDir) { Join-Path $InstDir "resources\bin\arduino-data" } else { "" }
$cliExe = if ($InstDir) { Join-Path $InstDir "resources\bin\arduino-cli.exe" } else { "" }
$esp32IndexUrl = "https://espressif.github.io/arduino-esp32/package_esp32_index.json"

New-Item -ItemType Directory -Force -Path $managedData, $managedDownloads, $managedUser | Out-Null

# 1. Pre-seed ESP32 board index JSON from installer bundle if present
if ($bundledData) {
  $bundledIdx = Join-Path $bundledData "package_esp32_index.json"
  $targetIdx = Join-Path $managedData "package_esp32_index.json"
  if ((Test-Path $bundledIdx) -and -not (Test-Path $targetIdx)) {
    try {
      Copy-Item -Path $bundledIdx -Destination $targetIdx -Force
    } catch {
      # ignore copy error
    }
  }
}

# 2. Skip if esp32:esp32 toolchain is already present in managed dir or Arduino IDE
if (Has-Esp32Core $managedData) {
  Write-Output "Toolchain esp32:esp32 sudah sedia dipasang dalam MicroControlSim."
  exit 0
}
if (Has-Esp32Core $systemArduino15) {
  Write-Output "Toolchain esp32:esp32 ditemui dalam Arduino15 (akan dipautkan automatik oleh aplikasi)."
  exit 0
}

# 3. Embedded offline archive bundled inside Setup.exe (100% offline, zero internet)
if ($EmbeddedArchive -and (Test-Path $EmbeddedArchive)) {
  Write-Output "Memasang core & toolchain ESP32 secara luar talian daripada pakej terbina dalam Setup..."
  if (Expand-Esp32Archive $EmbeddedArchive $managedData $InstDir) {
    Write-Output "Core & toolchain esp32:esp32 berjaya dipasang secara luar talian (tanpa internet)!"
    exit 0
  }
  Write-Output "Amaran: Pakej ESP32 terbina tidak lengkap; mencuba arkib bersebelahan..."
}

# 4. Companion offline archive placed next to Setup.exe
if (-not [string]::IsNullOrWhiteSpace($ExeDir)) {
  $offlineCandidates = @(
    (Join-Path $ExeDir "esp32-toolchain-win64.7z"),
    (Join-Path $ExeDir "esp32-esp32.7z"),
    (Join-Path $ExeDir "esp32-toolchain-win64.zip"),
    (Join-Path $ExeDir "esp32-esp32.zip")
  )
  foreach ($archivePath in $offlineCandidates) {
    if (Test-Path $archivePath) {
      Write-Output "Mengekstrak pakej luar talian toolchain ESP32 daripada $archivePath..."
      if (Expand-Esp32Archive $archivePath $managedData $InstDir) {
        Write-Output "Core & toolchain esp32:esp32 berjaya dipasang secara luar talian (tanpa internet)!"
        exit 0
      }
    }
  }
}

# 5. Do not attempt online downloads in silent mode unless explicitly requested
if ($SkipOnline) {
  Write-Output "Mod senyap aktif tanpa pakej luar talian — muat turun dalam talian ESP32 dilangkau."
  exit 0
}

if (-not $cliExe -or -not (Test-Path $cliExe)) {
  Write-Output "arduino-cli.exe tidak ditemui; prapasang esp32:esp32 dilangkau."
  exit 0
}

# 6. Fast DNS check so offline Setup completes cleanly without hanging
$dnsOk = (Test-HostDns "espressif.github.io") -and (Test-HostDns "github.com")
if (-not $dnsOk) {
  Write-Output "Tiada sambungan internet/DNS semasa Setup — prapasang dalam talian toolchain USB esp32:esp32 dilangkau."
  Write-Output "Simulator luar talian tetap sedia untuk semua 9 board ESP32."
  Write-Output "Letakkan esp32-toolchain-win64.7z bersebelahan Setup.exe atau sambung internet untuk memasang toolchain USB esp32:esp32."
  exit 0
}

# 7. Online fallback: pre-install esp32:esp32 toolchain using bundled arduino-cli.exe
$env:ARDUINO_DIRECTORIES_DATA = $managedData
$env:ARDUINO_DIRECTORIES_DOWNLOADS = $managedDownloads
$env:ARDUINO_DIRECTORIES_USER = $managedUser

Remove-PartialEsp32Artifacts $managedData

Write-Output "Prapasang indeks & toolchain rasmi esp32:esp32 (mungkin mengambil masa beberapa minit)..."
& $cliExe core update-index --additional-urls $esp32IndexUrl
& $cliExe core install esp32:esp32 --additional-urls $esp32IndexUrl

if (Has-Esp32Core $managedData) {
  Write-Output "Toolchain esp32:esp32 berjaya diprapasang ke MicroControlSim!"
} else {
  Write-Output "Amaran: Prapasang esp32:esp32 belum selesai. Aplikasi masih boleh dipasang dan digunakan."
}

# Clean up temporary download archives to save disk space
Remove-Item -Path (Join-Path $managedData "tmp") -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path (Join-Path $managedData "staging") -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path $managedDownloads -Recurse -Force -ErrorAction SilentlyContinue
exit 0
