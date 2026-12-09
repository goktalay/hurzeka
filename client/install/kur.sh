#!/bin/sh
# Hürzeka Code kurulumu (Linux). Kullanım: curl -fsSL https://hurzeka.com/indir/kur.sh | sh
set -eu
case "$(uname -s)" in Linux) ;; *) echo "Bu betik Linux içindir." >&2; exit 1 ;; esac
case "$(uname -m)" in
  x86_64|amd64) arch=amd64 ;;
  aarch64|arm64) arch=arm64 ;;
  *) echo "Desteklenmeyen işlemci: $(uname -m)" >&2; exit 1 ;;
esac
base="${HURZEKA_URL:-https://hurzeka.com}/indir"
dir="${HOME}/.local/bin"
mkdir -p "$dir"
tmp="$(mktemp)"
trap 'rm -f "$tmp" "$tmp.sum"' EXIT
curl -fsSL "$base/SHA256SUMS" -o "$tmp.sum"
want="$(grep " hurzeka-linux-$arch\$" "$tmp.sum" | cut -d' ' -f1)"
# Adrese özet eklenir: ara bellekteki eski sürüm yerine özeti yayımlanan dosya iner.
curl -fsSL "$base/hurzeka-linux-$arch?v=$want" -o "$tmp"
have="$(sha256sum "$tmp" | cut -d' ' -f1)"
if [ -z "$want" ] || [ "$want" != "$have" ]; then echo "İndirilen dosya doğrulanamadı." >&2; exit 1; fi
chmod 755 "$tmp"
mv "$tmp" "$dir/hurzeka"
echo "Kuruldu: $dir/hurzeka"
case ":$PATH:" in
  *":$dir:"*) echo "Proje klasöründe 'hurzeka' yazarak başla." ;;
  *) echo "$dir yolun PATH içinde değil. Şunu kabuk ayarına ekle:"; echo "  export PATH=\"\$HOME/.local/bin:\$PATH\"" ;;
esac
