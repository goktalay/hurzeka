#!/usr/bin/env bash
# Depodaki sürümü derleyip /opt/hurzeka altına kurar ve web servisini yeniler.
set -euo pipefail
cd "$(dirname "$0")/.."
id hurzeka &>/dev/null || sudo useradd --system --shell /usr/sbin/nologin --home-dir /nonexistent hurzeka
sudo -u postgres psql -tAc "select 1 from pg_roles where rolname='hurzeka'" | grep -q 1 || sudo -u postgres createuser hurzeka
sudo -u postgres psql -tAc "select 1 from pg_database where datname='hurzeka'" | grep -q 1 || sudo -u postgres createdb -O hurzeka hurzeka
id hurzeka-mail &>/dev/null || sudo useradd --system --shell /usr/sbin/nologin --home-dir /nonexistent hurzeka-mail
sudo -u postgres psql -tAc "select 1 from pg_roles where rolname='hurzeka-mail'" | grep -q 1 || sudo -u postgres createuser hurzeka-mail
# İnternet araması: anahtar yoksa servis çalışır ama arama düğmesi görünmez.
id hurzeka-search &>/dev/null || sudo useradd --system --shell /usr/sbin/nologin --home-dir /nonexistent hurzeka-search
dpkg -s libarchive13t64 &>/dev/null || sudo apt-get install -y -qq libarchive13t64
command -v go >/dev/null || sudo apt-get install -y -qq golang-go  # Hürzeka Code programını derlemek için
# Kendi arama motorumuz: SearXNG, sabit sürüm. Sürümü yükseltmek için SEARXNG_REV değerini değiştir.
SEARXNG_REV=41017942909eb759cf3f0ed820d7b8001582ef0a
if ! sudo test -f /opt/searxng/rev || [ "$(sudo cat /opt/searxng/rev)" != "$SEARXNG_REV" ]; then
  sudo install -d /opt/searxng
  sudo test -d /opt/searxng/src/.git || sudo git clone -q https://github.com/searxng/searxng.git /opt/searxng/src
  sudo git -C /opt/searxng/src fetch -q origin && sudo git -C /opt/searxng/src checkout -q "$SEARXNG_REV"
  sudo test -x /opt/searxng/venv/bin/python || sudo python3 -m venv /opt/searxng/venv
  sudo /opt/searxng/venv/bin/pip install -q -r /opt/searxng/src/requirements.txt
  echo "$SEARXNG_REV" | sudo tee /opt/searxng/rev >/dev/null
fi
if ! sudo test -f /etc/hurzeka-searxng.env; then
  echo "SEARXNG_SECRET=$(openssl rand -hex 32)" | sudo tee /etc/hurzeka-searxng.env >/dev/null
  sudo chmod 600 /etc/hurzeka-searxng.env
fi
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
sh client/build.sh web/dist/indir  # Hürzeka Code: Windows ve Linux programı, kurulum betikleri, sağlama toplamları
sudo install -d /opt/hurzeka
sudo rsync -a --delete --exclude .venv --exclude node_modules --exclude .git --exclude __pycache__ --chown=root:root ./ /opt/hurzeka/
sudo test -x /opt/hurzeka/.venv/bin/python || sudo python3 -m venv /opt/hurzeka/.venv
sudo /opt/hurzeka/.venv/bin/pip install -q -r server/requirements.txt
sudo cp deploy/hurzeka-*.service deploy/hurzeka-*.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable -q hurzeka-web hurzeka-llm hurzeka-stt hurzeka-mail hurzeka-search hurzeka-searxng
sudo systemctl enable -q --now hurzeka-backup.timer
sudo systemctl restart hurzeka-web
sudo systemctl start --no-block hurzeka-llm
sudo systemctl restart --no-block hurzeka-stt hurzeka-mail hurzeka-searxng hurzeka-search
