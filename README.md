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

Model: `OpenUncensored/Qwen4-35B-A3B-Uncensored` (Apache-2.0, temel model Qwen4-35B-A3B), vLLM ile FP8, 262.144 token bağlam. Trafik Cloudflare Tunnel üzerinden gelir; web, model ve veritabanı yalnızca yerel adresi dinler.

## Kurulum

Ubuntu 24.04, NVIDIA sürücüsü, `postgresql nodejs(24) rsync python3-venv python3-dev gcc libreoffice-{writer,calc,impress}` gerekir.

```bash
python3 -m venv /nvme0n1-disk/hurzeka/vllm-env
/nvme0n1-disk/hurzeka/vllm-env/bin/pip install vllm==0.34.0 "nvidia-cuda-nvcc==13.0.*" "nvidia-cuda-crt==13.0.*" "nvidia-nvvm==13.0.*"
# Model ayrı bir ortamda çalışır: Qwen4, vLLM 0.36 öncesi gece derlemesini ister (0.34 çalıştırmaz). vllm-env ses tanıma için kalır.
python3 -m venv /nvme0n1-disk/hurzeka/vllm-q4
/nvme0n1-disk/hurzeka/vllm-q4/bin/pip install -U vllm --pre --extra-index-url https://wheels.vllm.ai/nightly --extra-index-url https://download.pytorch.org/whl/cu130
/nvme0n1-disk/hurzeka/vllm-env/bin/hf download OpenUncensored/Qwen4-35B-A3B-Uncensored --local-dir /nvme0n1-disk/hurzeka/models/qwen4-unc
./deploy/deploy.sh
```

Tünel: `deploy/cloudflared.yml` → `/etc/cloudflared/hurzeka.yml`, servis `hurzeka-tunnel`. Tünel anahtarı depoda tutulmaz.

Güncellemede yalnızca `./deploy/deploy.sh` yeterlidir. Model ayarı değişirse `sudo systemctl restart hurzeka-llm` (yaklaşık 8 dakika; ilk açılışta çekirdek derlemesi daha uzun sürer). pip gece derlemesi yerine 0.35.0 kurarsa tekerleği https://wheels.vllm.ai/nightly/vllm/ sayfasındaki bağlantıdan doğrudan kurun. Model değişince yasak denetimini (`server/guard.py`) yeniden sınayın: sınıflandırmayı model yapar. Ayarlar `/etc/hurzeka.env` içindedir, seçenekler `server/config.py` dosyasında.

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

## Arka planda üretim, sıra, paylaşılan sohbetler ve hafıza

- **Arka planda üretim:** Yanıt sunucuda üretilir ve bağlantıdan bağımsızdır. Üye sayfayı kapatsa, başka sohbete geçse ya da oturumu kapatsa da üretim sürer ve kaydedilir; sohbete dönünce `GET /api/conversations/{id}/live` ile kaldığı yerden izlenir. Üretimi süren sohbetler listede işaretlenir.
- **Sıra:** Yanıt sürerken yazılan istekler `queue` tablosuna girer (`POST /api/conversations/{id}/queue`, sohbet başına en çok `queue_max`). Önceki yanıt bitince sunucu sıradakini kendisi başlatır (`work`, `next_job`); sunucu yeniden başlarsa sıra kaldığı yerden sürer. Durdur yalnızca süren yanıtı keser. Model yanıt veremezse ya da token biterse sıra bekletilir, üye yeni istek yazınca yeniden denenir.
- **Paylaşılan sohbetler:** Bir sohbete üyenin en çok 3 başka sohbeti tanıtılabilir (`conversation_links`). Bu sohbetlerin son mesajları, toplam `SHARE_CHARS` karakteri geçmeyecek biçimde sistem mesajına eklenir. Paylaşılan sohbetlere eklenmiş dosyaların içeriği dahil değildir.
- **Hafıza:** Her yanıttan sonra arka planda bir model çağrısı (`remember`) üyenin kendisi hakkında söylediği kalıcı bilgileri `memories` tablosuna not eder (üye başına en çok `MEMORY_MAX`); notlar sonraki yanıtlarda sistem mesajına eklenir. Özel nitelikli veriler, üye açıkça istemedikçe not edilmez. Üye Ayarlar > Genel > Hafıza'dan notları görür, siler ve hafızayı kapatır; notlar veri dışa aktarımına dahildir. Bu çağrının token'ı üyeden düşülmez.

## Uygulamalar (Android, iOS, Windows, Ubuntu)

`app/` klasöründe dört platform için tek kod tabanlı Flutter uygulaması var. Sitedeki API'yi kullanır; sunucu, `X-Hurzeka-App` başlığıyla ve Origin göndermeden gelen istekleri tarayıcı dışı sayar. Ayrıntı: [app/README.md](app/README.md), markete gönderme: [app/STORE.md](app/STORE.md). Dört platformun derlemesi `.github/workflows/app.yml` içindedir.

## Hürzeka Code

`client/` klasöründeki program (Go; tek dış bağımlılık Windows penceresi için `go-webview2`) üyenin bilgisayarında, proje klasöründe çalışır. Model sunucuda kalır; dosya okuma, yazma ve komutlar üyenin bilgisayarında yapılır.

- Kurulum: Linux'ta `curl -fsSL https://hurzeka.com/indir/kur.sh | sh`, Windows'ta `irm https://hurzeka.com/indir/kur.ps1 | iex`. `deploy.sh` programı `client/build.sh` ile derler ve `web/dist/indir/` altına koyar; kurulum betikleri `SHA256SUMS` ile doğrular.
- Giriş: program `/api/code/device` ile bağlanma isteği açar, üye sitedeki `/code` sayfasında kodu onaylar, program `hzc_` ile başlayan anahtarını alır. Sunucu anahtarın yalnızca özetini saklar; üye `/code` sayfasından bağlantıyı kaldırabilir.
- Her adım `/api/code/chat` üzerinden geçer: araçları (`server/codeagent.py`) sunucu tanımlar, program çalıştırır. İstek ve modelin önerdiği komutlar içerik filtresinden geçer. Kullanım `usage.code` ile işaretlenir ve bakiyeden düşer.
- Dosya araçları başlatılan klasörün dışına çıkmaz. Dosya değişiklikleri ve komutlar onay ister; üye türüne göre oturum boyunca izin verebilir ya da tamamen otomatik moda geçebilir (`/otomatik`, onay kartı ya da sitedeki oturum paneli). Sitedeki panel ayrıca bilgisayarın adını, kullanıcısını, internet ve yerel ağ adreslerini gösterir; bunlar yalnızca bellekte durur.
- Uzaktan kontrol: üye terminaldeki oturumda `/remote` yazar (ya da `hurzeka --remote` ile başlatır; terminalsiz kullanım için `hurzeka remote`). Oturum sitede sohbet listesinin **Code** sekmesine düşer (`/code/{oturum}`), sohbetle aynı görünümde açılır; mesaj ve onay hem terminalden hem siteden verilebilir, hangisi önce yanıtlarsa o geçerlidir. Açıldığı ana kadarki konuşma da siteye gönderilir. Sunucu yeniden başlarsa program oturumu kendisi yeniden açar ve ekran akışını baştan gönderir. Program `/api/code/agent/*`, site `/api/code/remote/*` uçlarını kullanır; sunucu olayları yalnızca bellekte aktarır (`REMOTE`), veritabanına yazmaz. Bu yüzden web servisi tek süreç çalışmalıdır; yeniden başlatılınca açık uzaktan oturumlar kapanır.
- Oturumlar saklanır: uzaktan kontrolü açık oturumun yazışması `code_sessions` / `code_events` tablolarına yazılır (oturum başına en çok 3000 olay, üye başına 50 oturum). Program kapanınca oturum listede "bağlantı kesik" simgesiyle kalır ve okunabilir; üye sağ panelden siler. Program konuşmayı ve oturum kimliğini kendi ayar klasöründe klasör başına saklar; `hurzeka -c` (ya da siteden "Sürdür") aynı oturumu aynı klasörde sürdürür. Bağlı oturumlar bellekte (`REMOTE`) durur; sunucu yeniden başlarsa program ilk isteğinde oturum veritabanından geri yüklenir.
- MCP: program üyenin tanımladığı MCP sunucularına bağlanır (`client/mcp.go`; yerel komut ya da HTTP adresi). Tanımlar `<ayar klasörü>/hurzeka/mcp.json` ve proje klasöründeki `.mcp.json` dosyalarından okunur (`{"mcpServers": {...}}`, Claude'un biçimi); proje dosyası ilk kullanımda onay ister. Araçlar modele `mcp__sunucu__araç` adıyla `/api/code/chat` isteğinin `tools` alanında gider (en çok 40), her çağrı onaylanır. Yönetim: `hurzeka mcp list|add|remove`, oturumda `/mcp`.
- Pencereli uygulama: `hurzeka app`, Windows'ta konsolsuz derlenen `hurzeka-code-windows-amd64.exe` (`-H=windowsgui -X main.gui=1`). Siteyi kendi penceresinde açar (WebView2, `os_windows.go: nativeWindow`; bileşen yoksa Edge/Chrome'un uygulama penceresi) ve bilgisayarı `/api/code/agent/host` ile siteye bağlar (`HOSTS`, bellekte). Sitedeki "Yeni oturum" düğmesi `/api/code/host/{id}/start` ile istek gönderir; klasör o bilgisayarda Windows'un klasör penceresiyle seçilir ve oturum orada başlar. İlk açılışta bağlanma onayı uygulamanın kendi penceresinde verilir.
- Windows program dosyasının simgesi `rsrc_windows_amd64.syso` ile gömülür (Gezgin, kısayol ve görev çubuğu bunu kullanır). Dosya `python3 client/mkicon.py` ile `hurzeka.ico`'dan üretilir; simge değişince yeniden üretip depoya ekleyin.
- Linux'ta pencere sistemdeki GTK 3 ve WebKitGTK ile çizilir (`os_linux.go`); kitaplıklar çalışırken yüklenir (purego), bu yüzden program cgo'suz tek dosya kalır. WebKitGTK yoksa Chrome/Edge/Brave/Chromium penceresine, o da yoksa varsayılan tarayıcıya düşer. `kur.sh` uygulama menüsüne `hurzeka-code.desktop` kısayolunu ekler (`HURZEKA_GUI=1 hurzeka app`: terminalsiz açılış, kayıt `~/.config/hurzeka/uygulama.log`).
- Yanıt uzunluğu: `max_tokens` ayarı 0 ise (varsayılan) sınır gönderilmez; yanıt modelin bağlam penceresi dolana kadar sürebilir. Yönetici panelinden yeniden sınır konabilir.
- Windows programı imzalı değildir ve bu sunucuda yalnızca derlenmiştir; Windows üzerinde elle denenmelidir.

## Kasa

Yönetim panelindeki Kasa sayfası, üyelerin son 30 günde harcadığı token'lar ücretli olsaydı ne gelir getireceğini gösterir. Birim fiyat = aylık maliyet × (1 + kâr katı) ÷ beklenen aylık token; üç değer de sayfadan değişir (varsayılan 1.000 USD, 2 kat, 1 milyar token). Yöneticilerin kullanımı sayılmaz.

## Yedek

`hurzeka-backup.timer` her gece 04.00'te (Türkiye) veritabanını ve görselleri iki diske yazar: `/var/backups/hurzeka` ve `/nvme0n1-disk/hurzeka-backup`. 14 gün saklanır, hata olursa register@hurzeka.com'a mail gider. Elle almak için `sudo systemctl start hurzeka-backup`, dönmek için `sudo deploy/restore.sh <yedek klasörü>`. Sunucunun tamamen kaybına karşı dış kopya yoktur.

## Test ve günlükler

```bash
.venv/bin/python tests/e2e.py    # uçtan uca
.venv/bin/python tests/stop.py   # yanıtı durdurma
journalctl -u hurzeka-web -u hurzeka-llm -u hurzeka-mail -u hurzeka-search -f
```

## Medya stüdyosu, Ekip, MCP Market (0.8)

- **Medya stüdyosu** (`server/media.py`): model `:::medya ad.png` bloğuyla işlem listesi yazar; sunucu yalnızca sabit işlemleri uygular (Pillow, OpenCV, ffmpeg), kod çalıştırmaz. Sonuç `uploads/uret/` önbelleğinde durur; mesajı silinen ya da 7 gün açılmayan çıktı saatlik temizlikte silinir. Arka plan kaldırma için `models/matte/isnet.onnx` gerekir (IS-Net genel kullanım, rembg sürüm dosyası; sha256 `60920e99…0d964a`). Yüklenen görselin düzenleme kopyası (`src.png|jpg`) ve videonun özgün dosyası (`source`) üyenin alanında saklanır.
- **Ekip**: `teams`, `team_members`, `team_messages` tabloları; canlı yazışma bekleyen istekle (`/api/teams/{id}/messages?wait=1`). Code oturumu ekiple paylaşılır; üye yalnızca mesaj yazar ve durdurur, onaylar sahibinde kalır.
- **MCP Market**: katalog `server/mcp_market.json`; kurulum bağlı masaüstü uygulamasına iletilir, girilen anahtarlar sunucuda saklanmaz.
- **Masaüstü uygulaması**: Windows kurulum sihirbazı (`client/install/kurulum.nsi`, derleme için `makensis`), bildirim alanı, açılışta başlama, kayıtlı giriş, kendini güncelleme (`indir/surum.txt` + `SHA256SUMS`). "Diğer uygulamalar" listesi Yönetim > Sunucu ayarları'ndan girilir.
- **Mesajlaşma ve alt çubuk** (`web/src/Messenger.tsx`, `TalkWindow.tsx`, `talk.tsx`; sunucuda `/api/talk/*` ve `/api/ws`): ekip arkadaşlarıyla birebir (`d`), ekip (`g`) ve serbest grup (`c`) sohbeti; çevrimdışıyken yazılan mesaj bekler. Anlık olaylar tek WebSocket bağlantısından gelir (mesaj, yazıyor, okundu/iletildi, çevrimiçi durumu).
  - Mesaj: yanıtla, tepki, düzenle (15 dk), benden/herkesten sil (48 saat), ilet (en çok 30 sohbet), yıldızla, mesaj bilgisi.
  - Ek: dosya, resim ve sesli mesaj `uploads/talk/` altında durur. Tür, dosyanın adına değil içeriğine bakılarak belirlenir; yalnızca gerçek resim ve ses sayfada açılır, diğerleri indirilir. Mesajı kalmayan dosyayı saatlik temizlik siler.
  - Gizlilik (`users.talk_prefs`): çevrimiçi durumunu gizle, okundu ve iletildi bilgisini kapat, rahatsız etmeyin.
  - Site kapalıyken bildirim: Web Push (`web/public/sw.js`). İmza anahtarı ilk açılışta üretilir ve yalnızca `talk_vapid` tablosunda durur; sunucu yalnızca bilinen tarayıcı itme hizmetlerine istek atar. `cryptography` paketi yoksa bildirim kapalı kalır.
  - Tablolar: `direct_messages`, `team_messages`, `talk_groups`, `talk_group_members`, `talk_group_messages`, `talk_reactions`, `talk_hidden`, `talk_stars`, `talk_push_subs`, `talk_vapid`.
