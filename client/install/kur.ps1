# Hürzeka Code kurulumu (Windows). Kullanım: irm https://hurzeka.com/indir/kur.ps1 | iex
$ErrorActionPreference = "Stop"
$base = if ($env:HURZEKA_URL) { "$env:HURZEKA_URL/indir" } else { "https://hurzeka.com/indir" }
$dir = Join-Path $env:LOCALAPPDATA "Hurzeka"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64" -or $env:PROCESSOR_ARCHITEW6432 -eq "ARM64") { "arm64" } else { "amd64" }
$file = Join-Path $dir "hurzeka.exe"
$tmp = "$file.indirilen"
# Sunucu bu dosyayi metin turuyle gondermezse Content bayt dizisi gelir; her iki durumda metne cevrilir.
$sums = (Invoke-WebRequest -UseBasicParsing "$base/SHA256SUMS").Content
if ($sums -is [byte[]]) { $sums = [Text.Encoding]::ASCII.GetString($sums) }
$want = ($sums -split "`n" | Where-Object { $_ -match " hurzeka-windows-$arch\.exe\s*$" }) -replace "\s.*$", ""
# Adrese ozet eklenir: ara bellekteki eski surum yerine ozeti yayimlanan dosya iner.
Invoke-WebRequest -UseBasicParsing "$base/hurzeka-windows-$arch.exe?v=$want" -OutFile $tmp
$have = (Get-FileHash -Algorithm SHA256 $tmp).Hash.ToLower()
if (-not $want -or $want -ne $have) { Remove-Item $tmp; throw "Indirilen dosya dogrulanamadi." }
Move-Item -Force $tmp $file
$path = [Environment]::GetEnvironmentVariable("Path", "User")
if (($path -split ";") -notcontains $dir) {
  [Environment]::SetEnvironmentVariable("Path", ($path.TrimEnd(";") + ";" + $dir), "User")
}
# Acik olan bu pencerede de hemen calissin; yeni pencereler kalici ayari kendisi okur.
if (($env:Path -split ";") -notcontains $dir) { $env:Path = $env:Path.TrimEnd(";") + ";" + $dir }
# Pencereli uygulama: ayni klasore iner, Baslat menusune kisayolu eklenir. Indirilemezse terminal programi yine kurulmus olur.
try {
  $app = Join-Path $dir "Hurzeka-Code.exe"
  $wantApp = ($sums -split "`n" | Where-Object { $_ -match " hurzeka-code-windows-$arch\.exe\s*$" }) -replace "\s.*$", ""
  if ($wantApp) {
    Invoke-WebRequest -UseBasicParsing "$base/hurzeka-code-windows-$arch.exe?v=$wantApp" -OutFile "$app.indirilen"
    if ((Get-FileHash -Algorithm SHA256 "$app.indirilen").Hash.ToLower() -ne $wantApp) { Remove-Item "$app.indirilen"; throw "dogrulanamadi" }
    Move-Item -Force "$app.indirilen" $app
    $lnk = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath("Programs")) "Hurzeka Code.lnk"))
    $lnk.TargetPath = $app
    # Kisayol simgesi: indirilemezse kisayol simgesiz kalir.
    try { $ico = Join-Path $dir "hurzeka.ico"; Invoke-WebRequest -UseBasicParsing "$base/hurzeka.ico" -OutFile $ico; $lnk.IconLocation = "$ico,0" } catch {}
    $lnk.Save()
    Write-Host "Pencereli uygulama: Baslat menusunde 'Hurzeka Code'"
  }
} catch { Write-Host "Pencereli uygulama kurulamadi: $_" }
Write-Host "Kuruldu: $file"
Write-Host "Proje klasorunde 'hurzeka' yazarak basla."
