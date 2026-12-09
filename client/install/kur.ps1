# Hürzeka Code kurulumu (Windows). Kullanım: irm https://hurzeka.com/indir/kur.ps1 | iex
$ErrorActionPreference = "Stop"
$base = if ($env:HURZEKA_URL) { "$env:HURZEKA_URL/indir" } else { "https://hurzeka.com/indir" }
$dir = Join-Path $env:LOCALAPPDATA "Hurzeka"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$file = Join-Path $dir "hurzeka.exe"
$tmp = "$file.indirilen"
# Sunucu bu dosyayi metin turuyle gondermezse Content bayt dizisi gelir; her iki durumda metne cevrilir.
$sums = (Invoke-WebRequest -UseBasicParsing "$base/SHA256SUMS").Content
if ($sums -is [byte[]]) { $sums = [Text.Encoding]::ASCII.GetString($sums) }
$want = ($sums -split "`n" | Where-Object { $_ -match " hurzeka-windows-amd64\.exe\s*$" }) -replace "\s.*$", ""
# Adrese ozet eklenir: ara bellekteki eski surum yerine ozeti yayimlanan dosya iner.
Invoke-WebRequest -UseBasicParsing "$base/hurzeka-windows-amd64.exe?v=$want" -OutFile $tmp
$have = (Get-FileHash -Algorithm SHA256 $tmp).Hash.ToLower()
if (-not $want -or $want -ne $have) { Remove-Item $tmp; throw "Indirilen dosya dogrulanamadi." }
Move-Item -Force $tmp $file
$path = [Environment]::GetEnvironmentVariable("Path", "User")
if (($path -split ";") -notcontains $dir) {
  [Environment]::SetEnvironmentVariable("Path", ($path.TrimEnd(";") + ";" + $dir), "User")
}
# Acik olan bu pencerede de hemen calissin; yeni pencereler kalici ayari kendisi okur.
if (($env:Path -split ";") -notcontains $dir) { $env:Path = $env:Path.TrimEnd(";") + ";" + $dir }
Write-Host "Kuruldu: $file"
Write-Host "Proje klasorunde 'hurzeka' yazarak basla."
