# Hürzeka

[hurzeka.com](https://hurzeka.com): kendi sunucusunda çalışan, iki dilli (TR/EN), belge ve görsel destekli sohbet servisi.

| Parça | Yer |
|---|---|
| Arayüz (React, Three.js) | `web/` |
| API (FastAPI, PostgreSQL) | `server/` |
| Yasal filtre | `server/guard.py` |
| Belge ve görsel işleme | `server/extract.py` |
| Arşiv açma (zip, rar, 7z) | `server/archive.py` |
| 3B ön izleme ve çevirme | `server/model3d.py` |
| İnternet araması | `server/websearch.py`, servis `server/searcher.py` |
| systemd servisleri, kurulum | `deploy/` |

Model: `huihui-ai/Huihui-Qwen3.8-27B-abliterated` (Apache-2.0), vLLM ile FP8. Trafik Cloudflare Tunnel üzerinden gelir; web, model ve veritabanı yalnızca yerel adresi dinler.

## Kurulum

Ubuntu 24.04, NVIDIA sürücüsü, `postgresql nodejs(24) rsync python3-venv python3-dev gcc libreoffice-{writer,calc,impress}` gerekir.

```bash
python3 -m venv /nvme0n1-disk/hurzeka/vllm-env
/nvme0n1-disk/hurzeka/vllm-env/bin/pip install vllm==0.34.0 "nvidia-cuda-nvcc==13.0.*" "nvidia-cuda-crt==13.0.*" "nvidia-nvvm==13.0.*"
/nvme0n1-disk/hurzeka/vllm-env/bin/hf download huihui-ai/Huihui-Qwen3.8-27B-abliterated --local-dir /nvme0n1-disk/hurzeka/models/qwen3.8-27b
./deploy/deploy.sh
```

Tünel: `deploy/cloudflared.yml` → `/etc/cloudflared/hurzeka.yml`, servis `hurzeka-tunnel`. Tünel anahtarı depoda tutulmaz.

Güncellemede yalnızca `./deploy/deploy.sh` yeterlidir. Model ayarı değişirse `sudo systemctl restart hurzeka-llm` (yaklaşık 5 dakika). Ayarlar `/etc/hurzeka.env` içindedir, seçenekler `server/config.py` dosyasında.

## Yönetim paneli

`https://hurzeka.com/yonetim`: sistem yükü, üye başına kullanım, engelleme. Yetki vermek için `./deploy/admin.sh` (geri almak için `./deploy/admin.sh remove`).

## Mail

Metinler `server/mail.py`, gönderim `hurzeka-mail` servisi (`server/mailer.py`). Google Workspace SMTP geçişi sunucunun IP adresine izin verir, parola yoktur: **sunucu bırakılırsa Google Yönetici konsolundaki IP izni silinmelidir.** IP değişirse orada da güncellenmelidir.

Word, PowerPoint, Excel ve PDF üretimi `server/office.py` içindedir: model Markdown yazar, sunucu dosyaya çevirir.

## Arşiv, 3B model ve internet araması

Arşivler ayrı süreçte açılır: dosyalar `a/0`, `a/1` diye, arşivdeki yollar diske uygulanmadan yazılır; bağlantılar atlanır, hiçbir şey çalıştırılmaz. Sınır 3.000 dosya ve açılmış 400 MB. Parolalı arşiv açılmaz.

3B dosyalarda (STL, OBJ, PLY, 3MF, GLB, STEP, IGES) birim taşımayan biçimler milimetre sayılır. Ağdan STEP'e çevirme en çok 20.000 üçgende çalışır ve parametrik model üretmez. Yüklenen her model `guard.file_allowed` ile denetlenir.

İnternete yalnızca `hurzeka-search` servisi çıkar; veritabanına ve yüklemelere erişemez, özel ve yerel adreslere bağlanmaz. Arama kendi SearXNG servisimizle (`hurzeka-searxng`, yalnızca yerel 8004) yapılır; kurulumu `deploy/deploy.sh` yapar, ayarı `deploy/searxng/settings.yml`. Arama motorları sunucunun IP adresini sınırlarsa Brave Search API'ye geçilebilir:

```bash
echo 'BRAVE_KEY=...' | sudo tee /etc/hurzeka-search.env >/dev/null && sudo chmod 600 /etc/hurzeka-search.env
sudo systemctl restart hurzeka-search
```

Arama servisi yanıt vermezken "İnternette ara" düğmesi üyelere görünmez. Sınırlar `server/config.py` içindedir: üye başına günde 50 aramalı soru, tüm site için ayda 30.000 sorgu (`HZ_SEARCHES_PER_MONTH`).

Mesajdaki herkese açık GitHub depo bağlantısı (`github.com/kullanıcı/depo`) arama servisi üzerinden zip olarak indirilir ve arşiv gibi açılır: en fazla 95 MB, mesaj başına bir depo.

## Yedek

`hurzeka-backup.timer` her gece 04.00'te (Türkiye) veritabanını ve görselleri iki diske yazar: `/var/backups/hurzeka` ve `/nvme0n1-disk/hurzeka-backup`. 14 gün saklanır, hata olursa register@hurzeka.com'a mail gider. Elle almak için `sudo systemctl start hurzeka-backup`, dönmek için `sudo deploy/restore.sh <yedek klasörü>`. Sunucunun tamamen kaybına karşı dış kopya yoktur.

## Test ve günlükler

```bash
.venv/bin/python tests/e2e.py    # uçtan uca
.venv/bin/python tests/stop.py   # yanıtı durdurma
journalctl -u hurzeka-web -u hurzeka-llm -u hurzeka-mail -u hurzeka-search -f
```
