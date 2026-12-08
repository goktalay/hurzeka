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
# Yüz bulma ve gruplama modelleri (OpenCV Zoo, MIT ve Apache 2.0)
FACE=/nvme0n1-disk/hurzeka/models/face
if ! test -f $FACE/sface.onnx; then
  tmp=$(mktemp -d)
  curl -fsSL -o "$tmp/yunet.onnx" https://huggingface.co/opencv/face_detection_yunet/resolve/main/face_detection_yunet_2023mar.onnx
  curl -fsSL -o "$tmp/sface.onnx" https://huggingface.co/opencv/face_recognition_sface/resolve/main/face_recognition_sface_2021dec.onnx
  (cd "$tmp" && printf '%s\n' "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4  yunet.onnx" "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79  sface.onnx" | sha256sum -c --quiet)
  sudo install -d -m 755 $FACE && sudo install -m 644 "$tmp"/*.onnx $FACE/
fi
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
