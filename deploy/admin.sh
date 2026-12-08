#!/usr/bin/env bash
# Bir üyeye yönetici yetkisi verir ya da alır. Kullanım: admin.sh [remove]
set -euo pipefail
read -rp "Üyenin e-posta adresi: " mail
v=true; [[ ${1:-} == remove ]] && v=false
n=$(sudo -u postgres psql hurzeka -qtA -v ON_ERROR_STOP=1 -v m="$mail" -v v="$v" <<<"update users set is_admin=:'v', approved=true where email=lower(:'m') returning 1")
[[ -n $n ]] && echo "Tamam." || { echo "Bu adresle üye bulunamadı."; exit 1; }
