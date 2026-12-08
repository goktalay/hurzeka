#!/usr/bin/env bash
# Depodaki sürümü derleyip /opt/hurzeka altına kurar ve web servisini yeniler.
set -euo pipefail
cd "$(dirname "$0")/.."
id hurzeka &>/dev/null || sudo useradd --system --shell /usr/sbin/nologin --home-dir /nonexistent hurzeka
sudo -u postgres psql -tAc "select 1 from pg_roles where rolname='hurzeka'" | grep -q 1 || sudo -u postgres createuser hurzeka
sudo -u postgres psql -tAc "select 1 from pg_database where datname='hurzeka'" | grep -q 1 || sudo -u postgres createdb -O hurzeka hurzeka
id hurzeka-mail &>/dev/null || sudo useradd --system --shell /usr/sbin/nologin --home-dir /nonexistent hurzeka-mail
sudo -u postgres psql -tAc "select 1 from pg_roles where rolname='hurzeka-mail'" | grep -q 1 || sudo -u postgres createuser hurzeka-mail
if ! sudo test -f /etc/hurzeka.env; then
  printf 'HZ_DATABASE_URL=postgresql:///hurzeka?host=/var/run/postgresql\nLLM_PATH=/nvme0n1-disk/hurzeka/models/qwen3.8-27b\n' | sudo tee /etc/hurzeka.env >/dev/null
  sudo chmod 600 /etc/hurzeka.env
fi
sudo install -d -o hurzeka -g hurzeka -m 700 /nvme0n1-disk/hurzeka/uploads /nvme0n1-disk/hurzeka/cache
(cd web && npm ci --silent && npm run build --silent)
sudo install -d /opt/hurzeka
sudo rsync -a --delete --exclude .venv --exclude node_modules --exclude .git --exclude __pycache__ --chown=root:root ./ /opt/hurzeka/
sudo test -x /opt/hurzeka/.venv/bin/python || sudo python3 -m venv /opt/hurzeka/.venv
sudo /opt/hurzeka/.venv/bin/pip install -q -r server/requirements.txt
sudo cp deploy/hurzeka-*.service deploy/hurzeka-*.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable -q hurzeka-web hurzeka-llm hurzeka-stt hurzeka-mail
sudo systemctl enable -q --now hurzeka-backup.timer
sudo systemctl restart hurzeka-web
sudo systemctl start --no-block hurzeka-llm
sudo systemctl restart --no-block hurzeka-stt hurzeka-mail
