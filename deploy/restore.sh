#!/usr/bin/env bash
# Yedekten döner. Kullanım: sudo deploy/restore.sh /var/backups/hurzeka/2026-12-08
# Şu anki veritabanı silinmez, hurzeka_eski_<zaman> adıyla kalır.
set -euo pipefail
src=${1:?yedek klasörünü yaz}
[[ $EUID == 0 ]] || { echo "sudo ile çalıştır"; exit 1; }
test -f "$src/db.dump" -a -d "$src/uploads"
read -rp "Site $src yedeğine dönecek. Devam için EVET yaz: " a; [[ $a == EVET ]]
pg() { runuser -u postgres -- "$@"; }
pg dropdb --if-exists hurzeka_yeni; pg createdb -O hurzeka hurzeka_yeni
pg pg_restore --exit-on-error -d hurzeka_yeni <"$src/db.dump"
systemctl stop hurzeka-web hurzeka-mail
pg psql -qc "select pg_terminate_backend(pid) from pg_stat_activity where datname='hurzeka'" >/dev/null
if pg psql -tAc "select 1 from pg_database where datname='hurzeka'" | grep -q 1; then pg psql -qc "alter database hurzeka rename to hurzeka_eski_$(date +%Y%m%d_%H%M%S)"; fi
pg psql -qc "alter database hurzeka_yeni rename to hurzeka"
rsync -a "$src/uploads/" /nvme0n1-disk/hurzeka/uploads/
chown -R hurzeka:hurzeka /nvme0n1-disk/hurzeka/uploads
systemctl start hurzeka-web hurzeka-mail
echo "Tamam. Oturumlar yedeklenmediği için herkes yeniden giriş yapacak."
