# Marketlere gönderme

Derlemeyi depo yapar; hesap açmak, uygulamayı kaydetmek ve incelemeye göndermek hesap sahibinin işidir. Parola, anahtar ve sertifika depoya, günlüğe ya da sohbete yazılmaz; GitHub'da **Settings > Secrets and variables > Actions** altına girilir.

Buradaki ücret ve market şartları yazıldığı günkü bilgidir; hesap açarken marketin kendi sayfasındaki güncel değere bak.

Uygulama kimliği dört platformda da `com.hurzeka.app`. Sürüm `pubspec.yaml` içindeki `version` satırıdır; her market yüklemesinde derleme numarası artmalıdır (GitHub Actions bunu kendisi artırır).

## Hepsi için gerekenler

- Gizlilik metni adresi: `https://hurzeka.com/gizlilik`
- Destek e-postası ve iletişim adresi
- İnceleme ekibi için hazır bir deneme hesabı (yeni hesaplar yönetici onayı beklediği için şart)
- Ekran görüntüleri (telefon, tablet, masaüstü)
- Yaş sınırı: 18+. İçerik beyanında "kullanıcı ile yapay zekâ arasında serbest metin" işaretlenir
- Uygulama içinde hesap silme var (Ayarlar > Hesabımı sil); Apple ve Google bunu şart koşar
- Ücretli paket satışı uygulamaya eklenirse Apple ve Google kendi ödeme sistemlerini şart koşar. Şu an uygulamada satış yok

## Android (Google Play)

1. Google Play geliştirici hesabı (bir kerelik 25 $).
2. Play Console'da uygulama oluştur; paket adı `com.hurzeka.app`.
3. Yükleme anahtarı bu sunucuda `~/hurzeka-keys/` içinde üretildi (`upload.jks`, `key.properties`). **Bu klasörü güvenli bir yere yedekle**; kaybolursa Google'dan anahtar sıfırlaması istemek gerekir. Play App Signing açık kalsın.
4. `flutter build appbundle --release` çıktısı: `build/app/outputs/bundle/release/app-release.aab`. Önce "Internal testing" kanalına yükle.
5. Mağaza kaydı, içerik derecelendirme, veri güvenliği formu (toplanan veri: e-posta, ad, sohbet içeriği, yüklenen dosyalar, ses kaydı yalnızca yazıya çevirmek için), hedef kitle 18+.
6. İzinler: internet ve mikrofon. Mikrofon için özel beyan gerekmez.
7. Yeni kişisel hesaplarda Google, yayından önce 12 test kullanıcısıyla 14 gün kapalı test ister.

GitHub Actions ile imzalı derleme için gizli değerler: `ANDROID_KEYSTORE_BASE64` (`base64 -w0 upload.jks`), `ANDROID_KEYSTORE_PASSWORD`.

## iOS (App Store)

Mac olmadığı için derleme GitHub Actions'ın macOS makinesinde yapılır.

1. Apple Developer üyeliği (yıllık 99 $).
2. developer.apple.com'da `com.hurzeka.app` kimliği, bir "Apple Distribution" sertifikası ve bir "App Store" provisioning profili oluştur.
3. App Store Connect'te uygulamayı kaydet; **Users and Access > Integrations** altında bir API anahtarı üret.
4. GitHub'a gir:
   - Gizli değerler: `IOS_CERTIFICATE_P12_BASE64`, `IOS_CERTIFICATE_PASSWORD`, `IOS_PROFILE_BASE64`, `APPSTORE_KEY_ID`, `APPSTORE_ISSUER_ID`, `APPSTORE_KEY_P8`
   - Değişkenler: `IOS_TEAM_ID`, `IOS_PROFILE_NAME`
5. Actions > Uygulama > Run workflow. İmzalı IPA TestFlight'a yüklenir; oradan incelemeye gönderilir.

Gizli değerler girilmeden çalıştırılırsa yalnızca imzasız derleme yapılır; bu, kodun iOS'ta derlendiğini doğrular.

Apple incelemesinde dikkat: deneme hesabı ver, 18+ işaretle, yapay zekâ içeriği için uygunsuz içerik bildirme yolu sorulabilir (destek e-postası).

## Windows (Microsoft Store)

1. Partner Center geliştirici hesabı (bireysel için bir kerelik yaklaşık 19 $).
2. Uygulama adını ayır ("Hürzeka"). **Product identity** sayfasındaki üç değeri GitHub değişkeni olarak gir: `MSIX_IDENTITY_NAME`, `MSIX_PUBLISHER` (`CN=…`), `MSIX_PUBLISHER_NAME`.
3. Actions > Uygulama > Run workflow. Çıkan `.msix` dosyasını Partner Center'a yükle. Mağaza paketi Microsoft tarafından imzalanır; ayrıca sertifika gerekmez.

## Ubuntu (Snap Store)

1. snapcraft.io hesabı (ücretsiz); `snapcraft register hurzeka` ile adı ayır.
2. Actions > Uygulama > Run workflow çıktısındaki `.snap` dosyasını `snapcraft upload --release=stable hurzeka_*.snap` ile yükle.
3. Mikrofon (`audio-record`) ve ev klasörü (`home`) bağlantıları kullanıcı tarafından açılır; otomatik bağlantı için Snap Store'dan istek yapılabilir.
