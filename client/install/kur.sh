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
echo "Ekransız sunucuda hizmet olarak çalıştırmak için: $dir/hurzeka server install"
# Pencereli uygulama: uygulama menüsüne "Hürzeka Code" kısayolu eklenir (hurzeka app). Eklenemezse terminal programı yine kurulmuş olur.
data="${XDG_DATA_HOME:-$HOME/.local/share}"
if mkdir -p "$data/applications" "$data/icons/hicolor/scalable/apps" 2>/dev/null; then
  curl -fsSL "$base/hurzeka.svg" -o "$data/icons/hicolor/scalable/apps/hurzeka-code.svg" 2>/dev/null || true
  url=""; [ -n "${HURZEKA_URL:-}" ] && url=" HURZEKA_URL=$HURZEKA_URL"
  cat > "$data/applications/hurzeka-code.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Hürzeka Code
Comment=Proje klasöründe çalışan yazılım yardımcısı
Exec=env HURZEKA_GUI=1$url "$dir/hurzeka" app
Icon=hurzeka-code
Terminal=false
Categories=Development;
StartupWMClass=hurzeka-code
EOF
  update-desktop-database "$data/applications" 2>/dev/null || true
  echo "Pencereli uygulama: uygulama menüsünde 'Hürzeka Code' (ya da terminalde: hurzeka app)"
  if ! ldconfig -p 2>/dev/null | grep -q "libwebkit2gtk-4\\.[01]"; then
    echo "Uygulamanın kendi penceresi için WebKitGTK gerekir: sudo apt install libwebkit2gtk-4.1-0"
    echo "Kurulu değilse uygulama Chrome penceresinde ya da varsayılan tarayıcıda açılır."
  fi
fi
case ":$PATH:" in
  *":$dir:"*) echo "Proje klasöründe 'hurzeka' yazarak başla." ;;
  *) echo "$dir yolun PATH içinde değil. Şunu kabuk ayarına ekle:"; echo "  export PATH=\"\$HOME/.local/bin:\$PATH\"" ;;
esac
