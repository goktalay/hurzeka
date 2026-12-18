#!/bin/sh
# Programı derler ve kurulum dosyalarıyla birlikte hedef klasöre koyar. Kullanım: client/build.sh HEDEF
set -eu
out="$(mkdir -p "$1" && cd "$1" && pwd)"
cd "$(dirname "$0")"
v="$(sed -n 's/^var version = "\(.*\)"$/\1/p' main.go)"
for t in linux/amd64 linux/arm64 windows/amd64 windows/arm64; do
  name="hurzeka-${t%/*}-${t#*/}"
  [ "${t%/*}" = windows ] && name="$name.exe"
  CGO_ENABLED=0 GOOS="${t%/*}" GOARCH="${t#*/}" GOFLAGS=-trimpath go build -ldflags "-s -w" -o "$out/$name" .
done
# Windows için konsolsuz, pencereli uygulama: arayüzü programın kendisi çizer (ui etiketi), tarayıcı bileşeni kullanmaz.
for a in amd64 arm64; do
  CGO_ENABLED=0 GOOS=windows GOARCH="$a" GOFLAGS=-trimpath go build -tags ui -ldflags "-s -w -H=windowsgui -X main.gui=1" -o "$out/hurzeka-code-windows-$a.exe" .
done
# Windows kurulum sihirbazı (NSIS). makensis yoksa atlanır; kur.ps1 ile kurulum yine çalışır.
if command -v makensis >/dev/null 2>&1; then
  makensis -V2 -DVERSION="$v" -DSRC="$out" -DOUT="$out/hurzeka-kurulum-windows.exe" install/kurulum.nsi
else
  echo "makensis yok: Windows kurulum dosyası üretilmedi" >&2
fi
cp install/kur.sh install/kur.ps1 hurzeka.ico hurzeka.svg "$out/"
printf '%s\n' "$v" > "$out/surum.txt"
(cd "$out" && sha256sum hurzeka-* > SHA256SUMS)
