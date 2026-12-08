# Hürzeka Code kurulumu (Windows). Kullanım: irm https://hurzeka.com/indir/kur.ps1 | iex
$ErrorActionPreference = "Stop"
$base = if ($env:HURZEKA_URL) { "$env:HURZEKA_URL/indir" } else { "https://hurzeka.com/indir" }
$dir = Join-Path $env:LOCALAPPDATA "Hurzeka"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$file = Join-Path $dir "hurzeka.exe"
$tmp = "$file.indirilen"
Invoke-WebRequest -UseBasicParsing "$base/hurzeka-windows-amd64.exe" -OutFile $tmp
$sums = (Invoke-WebRequest -UseBasicParsing "$base/SHA256SUMS").Content
$want = ($sums -split "`n" | Where-Object { $_ -match " hurzeka-windows-amd64\.exe\s*$" }) -replace "\s.*$", ""
$have = (Get-FileHash -Algorithm SHA256 $tmp).Hash.ToLower()
if (-not $want -or $want -ne $have) { Remove-Item $tmp; throw "Indirilen dosya dogrulanamadi." }
Move-Item -Force $tmp $file
$path = [Environment]::GetEnvironmentVariable("Path", "User")
if (($path -split ";") -notcontains $dir) {
  [Environment]::SetEnvironmentVariable("Path", ($path.TrimEnd(";") + ";" + $dir), "User")
  Write-Host "PATH guncellendi. Yeni bir terminal ac."
}
Write-Host "Kuruldu: $file"
Write-Host "Proje klasorunde 'hurzeka' yazarak basla."
