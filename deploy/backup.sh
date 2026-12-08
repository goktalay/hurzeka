#!/usr/bin/env bash
# Günlük yedek: veritabanı ve yüklenen görseller, iki ayrı diske. 14 gün saklanır (gizlilik metni de bu süreyi söyler).
set -Eeuo pipefail
umask 077
DAYS=14 UPLOADS=${UPLOADS:-/nvme0n1-disk/hurzeka/uploads} DB=${DB:-hurzeka}
read -ra TARGETS <<<"${TARGETS:-/var/backups/hurzeka /nvme0n1-disk/hurzeka-backup}"
day=$(date +%F) tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fail() {
  echo "YEDEK ALINAMADI: $1" >&2
  runuser -u postgres -- psql "$DB" -qc "insert into mails(rcpt,subject,body,html) values('register@hurzeka.com','Hürzeka yedeği alınamadı','$day yedeği alınamadı. Ayrıntı: journalctl -u hurzeka-backup','<p>$day yedeği alınamadı. Ayrıntı: <code>journalctl -u hurzeka-backup</code></p>')" || true
  exit 1
}
trap 'fail "satır $LINENO"' ERR

# Oturumlar, tek kullanımlık bağlantılar ve mail kuyruğu yedeklenmez.
runuser -u postgres -- pg_dump -Fc --exclude-table-data={sessions,links,mails,events} "$DB" >"$tmp/db.dump"
pg_restore -l "$tmp/db.dump" | grep -q "TABLE DATA public users"

for t in "${TARGETS[@]}"; do
  [[ $t != /nvme0n1-disk/* ]] || mountpoint -q /nvme0n1-disk
  install -d -m 700 "$t"
  (( $(df --output=avail -BG "$t" | tail -1 | tr -dc 0-9) >= 15 )) || fail "$t diskinde 15 GB'den az yer var"
  new="$t/.$day.partial"; rm -rf "$new"; mkdir "$new"
  last=$(find "$t" -maxdepth 1 -type d -name '20??-??-??' | sort | tail -1)
  # Değişmeyen görseller önceki yedekle aynı yeri paylaşır.
  rsync -a --exclude "work-*" ${last:+--link-dest="$last/uploads"} "$UPLOADS/" "$new/uploads/" || [[ $? == 24 ]]  # 24: kopyalarken silinen dosya
  cp "$tmp/db.dump" "$new/db.dump"; cmp "$tmp/db.dump" "$new/db.dump"; sync -f "$new"
  rm -rf "${t:?}/$day"; mv "$new" "$t/$day"
  for old in $(find "$t" -maxdepth 1 -type d -name '20??-??-??' -printf '%f\n'); do
    [[ $old > $(date -d "-$DAYS days" +%F) ]] || rm -rf "${t:?}/$old"
  done
  echo "$t/$day: $(du -sh "$t/$day" | cut -f1), toplam $(find "$t" -maxdepth 1 -name '20??-??-??' | wc -l) yedek"
done
