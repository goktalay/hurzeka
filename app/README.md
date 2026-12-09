# Hürzeka uygulaması

Android, iOS, Windows ve Ubuntu için tek kod tabanlı (Flutter) native uygulama. Sitedeki API'yi kullanır; ayrı bir sunucu gerekmez.

## Neler var

- Giriş, kayıt (şartlar ve KVKK açık rızası), parola yenileme
- Sohbet listesi, sohbetlerde arama, sohbet silme
- Canlı yanıt akışı, düşünme, internet araması adımları ve kaynaklar
- Uygulama arka plana alınınca üretim sunucuda sürer; geri dönünce kaldığı yerden bağlanır
- Dosya ekleme, sesle yazma, hazırlanan dosyaları (Word, Excel, PDF…) indirip açma
- Sohbete özel ayarlar (ad, talimat, uzunluk, üslup)
- Ayarlar: tema, dil, kullanım, parola, diğer oturumlar, sohbetleri ve hesabı silme

Henüz yok: Code ve uzaktan kontrol ekranı, yönetim paneli, profil resmi, arşiv içeriği ve 3B model görüntüleme. Bunlar için site kullanılır.

## Yapı

| Dosya | İş |
|---|---|
| `lib/api.dart` | Sunucu istekleri, oturum çerezi, olay akışı |
| `lib/state.dart` | Oturum, tercihler, metinler, renkler |
| `lib/chat.dart` | Sohbet mantığı: gönderme, akış, yeniden bağlanma, durdurma |
| `lib/chat_view.dart` | Sohbet ekranı |
| `lib/home.dart` | Kenar çubuğu ve ana ekran |
| `lib/auth.dart`, `lib/settings.dart` | Giriş ve ayarlar |
| `tool/texts.mjs` | Arayüz metinlerini sitenin `web/src/i18n.tsx` dosyasından üretir |

Uygulama sunucuya `X-Hurzeka-App` başlığıyla ve Origin göndermeden bağlanır; sunucu bu istekleri tarayıcı dışı sayar (`server/main.py`, `security`). Oturum çerezi Android, iOS ve Windows'ta sistemin güvenli deposunda, Linux'ta yalnızca kullanıcının okuyabildiği bir dosyada durur.

## Geliştirme

```sh
node tool/texts.mjs                      # sitedeki metinler değiştiyse
flutter run -d linux                     # canlı siteye bağlanır
flutter run -d linux --dart-define=HURZEKA_URL=http://localhost:8010   # test sunucusu
flutter analyze
```

## Derleme

| Platform | Komut | Nerede |
|---|---|---|
| Android | `flutter build appbundle --release` | Bu sunucu ya da GitHub Actions |
| Ubuntu | `flutter build linux --release`, sonra `snapcraft` | Bu sunucu ya da GitHub Actions |
| Windows | `flutter build windows --release`, sonra `dart run msix:create` | Yalnızca GitHub Actions (Windows gerekir) |
| iOS | `flutter build ipa --release` | Yalnızca GitHub Actions (Mac gerekir) |

Dört platformun derlemesi `.github/workflows/app.yml` içindedir. Markete gönderme adımları: [STORE.md](STORE.md).
