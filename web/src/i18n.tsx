import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const tr = {
  login: "Giriş yap", register: "Üye ol", openChat: "Sohbete git", logout: "Çıkış yap",
  themeToLight: "Gündüz temasına geç", themeToDark: "Gece temasına geç", switchLang: "Switch to English",
  heroTitle: "Düşünce kafese sığmaz.",
  heroBody: "Hürzeka, sorunu yargılamadan dinleyen ve lafı dolandırmadan yanıtlayan yapay zekâ. Belgeni yükle, görselini göster, aklındakini sor.",
  heroCta: "Üyelik başvurusu yap",
  s1Title: "Soruyu değil, cevabı tartar.",
  s1Body: "Siyaset, inanç, cinsellik, sağlık, argo. Yetişkin biri olarak sorduğun soruya vaaz değil, cevap alırsın. Emin olmadığı yerde bunu söyler.",
  s2Title: "Dosyanı bırak, gerisini sor.",
  s2Body: "Sözleşmeyi özetlet, fotoğraftaki yazıyı okut, sonucu Word, PowerPoint, Excel veya PDF olarak indir. Taranmış PDF'lerin ilk sayfalarını da görsel olarak okur.",
  formats: "PDF, Word, Excel, PowerPoint, OpenDocument, EPUB, CSV, kod ve metin dosyaları; JPG, PNG, WebP, HEIC görseller; dosya başına 25 MB. Video ve ses: 95 MB, en fazla 2 saat.",
  s3Title: "Yazışman bizim sunucumuzda kalır.",
  s3Body: "Model kendi sunucumuzda çalışır; soruların başka bir yapay zekâ şirketine gönderilmez. Sohbetlerini ve hesabını istediğin an kalıcı olarak silebilirsin.",
  limitTitle: "Sınırımız kısa ve açık.",
  limitBody: "Dört şeye yardım etmez: çocukların cinsel istismarı, kitle imha silahları, insanlara yönelik saldırılar (silahlı dronlar dahil) ve patlayıcı ya da mühimmat yapımı. Bunların dışında konu seçmez.",
  endTitle: "İlk sorun ne?",
  terms: "Kullanım şartları", privacy: "Gizlilik", adults: "Yalnızca 18 yaş ve üzeri içindir.",
  email: "E-posta", password: "Parola", name: "Adın", passwordHint: "En az 10 karakter",
  abroadA: "Verilerimin yurt dışındaki sunucuda işlenmesine açık rıza veriyorum; ", abroadLink: "KVKK aydınlatma metni", abroadB: "ni okudum.", abroadAsk: "Sunucumuz yurt dışında. Verilerinin orada işlenmesi için KVKK gereği açık rızana ihtiyacımız var.", abroadYes: "Rıza veriyorum", abroadTitle: "Devam etmek için onayın gerekli", abroadMore: "Rıza vermek istemezsen çıkış yapabilir ya da hesap ayarlarından verilerini indirip hesabını silebilirsin. Ayrıntılar:", myData: "Verilerim", myDataBody: "Hesap bilgilerin, sohbetlerin, dosyalarından çıkarılan metinler, kullanım ve güvenlik kayıtların tek bir zip dosyasında iner.", e_consent_required: "Devam etmek için yurt dışına aktarım rızası gerekli.",
  agreeA: "18 yaşından büyüğüm; ", agreeTerms: "kullanım şartlarını", agreeB: " kabul ediyorum ve ", agreePrivacy: "gizlilik metnini", agreeC: " okudum.",
  noAccount: "Hesabın yok mu?", haveAccount: "Zaten üye misin?", loginTitle: "Tekrar hoş geldin", registerTitle: "Hesabını oluştur",
  newChat: "Yeni sohbet", chats: "Sohbetler", noChats: "Sohbetlerin burada listelenecek.", deleteChat: "Sohbeti sil", confirmDeleteChat: "Bu sohbet ve dosyaları kalıcı olarak silinsin mi?",
  menu: "Menü", close: "Kapat", hello: "Merhaba {name}, ne soracaksın?",
  emptyHint: "Yaz, dosya ekle ya da Word, PowerPoint, Excel, PDF hazırlamasını iste.",
  placeholder: "Bir şey sor", send: "Gönder", stop: "Durdur", attach: "Dosya ekle", removeFile: "Dosyayı kaldır",
  search: "İnternette ara", searchShort: "Ara", searchHint: "Yanıttan önce internette arar ve kaynaklarını gösterir. Arama sözcükleri sunucumuz üzerinden arama motorlarına gider. GitHub bağlantısı yazarsan depo indirilip okunur.", searching: "İnternette aranıyor", readingPages: "Sayfalar okunuyor", s_search: "Arandı", s_read: "Okundu", s_failed: "Alınamadı", s_repo: "Depo indirildi", gettingRepo: "Depo indiriliyor", sources: "Kaynaklar", e_search_limit: "Bugünkü internet araması hakkın doldu. Aramayı kapatıp sormaya devam edebilirsin.",
  think: "Düşün", thinkHint: "Yanıttan önce düşünür: daha isabetli, ama daha yavaş", thinking: "Hazırlanıyor", uploading: "Yükleniyor", reading: "Okunuyor",
  disclaimer: "Hürzeka yanılabilir. Önemli bilgileri doğrula.",
  blocked: "Bu isteğe yardımcı olamıyorum, konu bu hizmette yasak. Yanlış anlaşıldıysa sorunu daha açık yazıp yeniden dene.", confirmTitle: "Bu konu için onayın gerekiyor", confirmBody: "Yanıttaki bilgileri kullanmanın tüm sorumluluğu sana aittir. Yasa dışı kullanım hukuki sonuç doğurur ve yetkili makamlara bildirilebilir. Onayın tarihiyle kaydedilir.", confirmYes: "Sorumluluğu kabul ediyorum, yanıtla", e_nothing_to_confirm: "Onay bekleyen bir soru yok. Sayfayı yenile.",
  cut: "Sohbet modelin bağlam sınırına ulaştı. Sürdürmek için \"devam et\" yaz ya da yeni sohbet aç.", fileCut: "kısaltıldı",
  admin: "Yönetim", download: "İndir", preparing: "Hazırlanıyor", building: "Dosya oluşturuluyor", preview: "İçeriği göster", unfinished: "Yarım kaldı", e_file_build: "Dosya oluşturulamadı. Yanıtı yeniden iste.",
  
  storage: "Depolama", adminState: "Yönetici", 
  toChat: "Sohbete dön",
  captcha: "Robot değilim", captchaBusy: "Doğrulanıyor", captchaOk: "Doğrulandı", captchaBad: "Doğrulanamadı, tekrar dene", e_need_captcha: "Önce \"Robot değilim\" kutusunu işaretle.", e_bad_captcha: "Doğrulamanın süresi doldu. Kutuyu yeniden işaretle.",
  pendingTitle: "Onay bekleniyor", pendingNew: "Sana bir doğrulama bağlantısı gönderdik. Tıkladıktan sonra başvurun yönetici onayına düşer. Birkaç dakikada gelmezse spam klasörüne bak.", pendingMail: "Giriş için önce e-postanı doğrulaman gerekiyor. Gelen kutundaki ve spam klasöründeki en son bağlantıyı kullan. Gelmediyse biraz sonra yeniden giriş yapmayı dene; yeni bağlantı gönderilir.", pendingLogin: "Hesabın yönetici onayını bekliyor. Onaylandığında sana mail göndereceğiz.", checkMail: "E-postanı kontrol et", verifyTitle: "E-postanı doğrula", verifyBody: "Üyelik başvurunu tamamlamak için aşağıdaki düğmeye bas.", verifyBtn: "E-postamı doğrula", verified: "E-postan doğrulandı", verifiedPending: "Başvurun yöneticiye iletildi. Onaylandığında sana mail göndereceğiz.", verifiedOpen: "Hesabın açık, giriş yapabilirsin.",
  forgot: "Parolamı unuttum", forgotTitle: "Parolanı yenile", forgotBody: "E-posta adresini yaz, yeni parola belirlemen için bağlantı gönderelim.", sendLink: "Bağlantı gönder", resetSent: "Bu adresle bir hesap varsa yenileme bağlantısı gönderdik. Bağlantı 1 saat geçerli. Gelmezse spam klasörüne bak.", resetTitle: "Yeni parola belirle", resetDone: "Parolan yenilendi", resetDoneBody: "Tüm cihazlardaki oturumların kapatıldı. Yeni parolanla giriş yap.", e_bad_link: "Bağlantı geçersiz, süresi dolmuş ya da daha önce kullanılmış.", approvalNote: "Yeni hesaplar yönetici onayından sonra açılır.",
  settings: "Ayarlar", usage: "Kullanım", tokensLeft: "Kalan token", unlimited: "Sınırsız", used30: "Son 30 günde kullanılan", tokenNote: "Token, metnin yapay zekâ için ölçüsüdür. Soruların, belgelerin ve yanıtların bakiyenden düşer.", tokenNoteFree: "Hesabında token sınırı yok.",
  appearance: "Görünüm", theme: "Tema", language: "Dil", mode_auto: "Otomatik", mode_light: "Gündüz", mode_dark: "Gece", autoNote: "Otomatik seçeneği cihazının temasını izler.", chat: "Sohbet", showThoughts: "Düşünceyi göster", thinkNote: "Düşünme açıkken yanıtlar daha isabetli olur, ama daha uzun sürer ve daha çok token harcar.",
  security: "Güvenlik", changePassword: "Parolayı değiştir", currentPassword: "Şu anki", newPassword: "Yeni", passwordNote: "Parolan değişince diğer cihazlardaki oturumların kapanır.", logoutOthers: "Diğer cihazlardan çık", othersOut: "Diğer oturumlar kapatıldı.", about: "Hakkında", save: "Kaydet", saved: "Kaydedildi.", passwordChanged: "Parolan değiştirildi.",
  deleteChats: "Tüm sohbetleri sil", confirmDeleteChats: "Bütün sohbetlerin ve dosyaların kalıcı olarak silinsin mi?", chatsDeleted: "Tüm sohbetler silindi.", e_wrong_password: "Parola hatalı.",
  thoughtFor: "{n} sn düşündü", thoughtLive: "Düşünüyor", sec: "sn", e_no_tokens: "Bu dönemin token hakkı bitti. Yenilenme tarihini Ayarlar'da görebilirsin.", tokensShort: "{n} token kaldı",
  pickPhoto: "Fotoğraf", pickCamera: "Kamerayla çek", pickPdf: "PDF", pickWord: "Word belgesi", pickExcel: "Excel tablosu", pickSlides: "Sunum", pickText: "Metin veya kod", pickAny: "Diğer dosyalar",
  mic: "Sesle yaz", micStop: "Kaydı bitir", micCancel: "Kaydı iptal et", transcribing: "Yazıya çevriliyor", listening: "Dinliyor", e_mic_denied: "Mikrofona erişilemedi. Tarayıcının site izinlerinden mikrofona izin ver.", e_no_speech: "Ses algılanmadı. Mikrofona yaklaşıp tekrar dene.", e_audio_unreadable: "Kayıt okunamadı. Tekrar dene.", e_audio_too_long: "Kayıt çok uzun. En fazla 2 dakika konuş.", e_speech_unavailable: "Ses tanıma şu anda çalışmıyor. Birazdan tekrar dene.",
  plan: "Paket", renews: "Yenilenme", 
  today: "Bugün", yesterday: "Dün", week: "Son 7 gün", older: "Daha eski", findChat: "Sohbetlerde ara", noMatch: "Eşleşen sohbet yok.", hideSide: "Kenar çubuğunu gizle", autoShort: "Oto", panel: "Sohbet paneli",
  start1: "Şu metni daha akıcı yaz:", start2: "Bana şu konuyu basitçe anlat:", start3: "Şu konuda bir sunum hazırla:", start4: "Şu kararda artıları ve eksileri tart:",
  tabFiles: "Dosyalar", tabTokens: "Token", tabConf: "Ayarlar", noFiles: "Bu sohbette henüz dosya yok. Eklediğin ve Hürzeka'nın hazırladığı dosyalar burada toplanır.", madeFiles: "Hürzeka'nın hazırladıkları", sentFiles: "Senin eklediklerin", showInChat: "Sohbette göster", openImage: "Görseli aç",
  thisChat: "Bu sohbet", tokIn: "Okunan (soru, geçmiş, belge)", tokOut: "Yazılan (düşünce, yanıt)", memory: "Sohbet hafızası", memoryNote: "Hafıza dolunca en eski mesajlar dikkate alınmaz. Uzun sohbetlerde her soru daha çok token harcar; yeni konu için yeni sohbet aç.", perAnswer: "Soru başına", account: "Hesabın",
  confNote: "Yalnızca bu sohbette geçerlidir ve sonraki yanıttan itibaren uygulanır.", confNew: "Başlatacağın yeni sohbette geçerli olur.", chatName: "Sohbetin adı", instructions: "Özel talimat", instructionsHint: "Örneğin: Bana İngilizce öğretmeni gibi davran ve hatalarımı düzelt.", answerLength: "Yanıt uzunluğu", len_short: "Kısa", len_normal: "Normal", len_long: "Ayrıntılı", creativity: "Üslup", cr_precise: "Tutarlı", cr_balanced: "Dengeli", cr_creative: "Yaratıcı", creativityNote: "Bilgi ve kod için Tutarlı, hikâye ve fikir için Yaratıcı uygundur.",
  e_registration_closed: "Yeni üyelik şu anda kapalı.", closedTitle: "Yeni üyelik kapalı", closedBody: "Şu anda yeni üye almıyoruz. Hesabın varsa giriş yapabilirsin.", pendingOpen: "Sana bir doğrulama bağlantısı gönderdik. Tıkladıktan sonra hemen giriş yapabilirsin. Birkaç dakikada gelmezse spam klasörüne bak.", e_email_mismatch: "Yazdığın adres bu kullanıcının adresi değil.",
  copy: "Kopyala", copied: "Kopyalandı", deleteAccount: "Hesabımı sil",
  deleteAccountBody: "Hesabın, tüm sohbetlerin ve dosyaların kalıcı olarak silinir. Onaylamak için parolanı gir.", cancel: "Vazgeç", back: "Ana sayfa",
  e_bad_credentials: "E-posta veya parola hatalı.", e_email_taken: "Bu e-posta ile zaten bir hesap var. Giriş yapmayı dene.",
  e_rate_limited: "Kısa sürede çok fazla istek geldi. Biraz sonra tekrar dene.", e_busy: "Önceki yanıtların bitmesini bekle.", e_offline: "Bilgisayarla bağlantı yok.",
  e_file_too_large: "Dosya 25 MB sınırını aşıyor.", e_storage_full: "Depolama alanın doldu. Eski sohbetleri silerek yer açabilirsin.",
  e_file_unreadable: "Bu dosya okunamadı. Bozuk, şifreli ya da desteklenmeyen bir biçimde olabilir.",
  e_too_many_files: "Bir mesaja en fazla 6 dosya eklenebilir.", e_llm_unavailable: "Model şu anda yanıt veremiyor. Birazdan tekrar dene.",
  e_unauthorized: "Oturumun sona erdi. Tekrar giriş yap.", e_generic: "İşlem tamamlanamadı. Bağlantını kontrol edip tekrar dene.", e_invalid: "Bilgileri kontrol et: geçerli bir e-posta ve en az 10 karakterlik parola gerekli.",
  general: "Genel", profile: "Profil", picture: "Profil resmi", pictureNote: "Sen ve yöneticiler görür.", uploadPicture: "Resim yükle", changePicture: "Değiştir", removePicture: "Kaldır",
  f_code: "Code (bilgisayarında çalışan yazılım yardımcısı)", codeNav: "Code",
  f_think: "Düşünme modu", f_documents: "Belge okuma", f_images: "Görsel okuma", f_office: "Dosya hazırlama (Word, Excel, PowerPoint, PDF, kod, zip)", f_voice: "Sesle yazma", f_media: "Video ve ses çözümleme", f_faces: "Yüz gruplama", notIncluded: "paketinde yok",
  tokenUse: "Token kullanımı", span_day: "24 saat", span_month: "30 gün", span_year: "12 ay", answerCount: "Yanıt", history: "Geçmiş", noHistory: "Henüz kullanım yok.", goneChat: "Silinmiş veya eski sohbet", more: "Daha fazla göster",
  sessionsData: "Oturumlar ve veriler", otherSessions: "Diğer cihazlar", noneOther: "Açık oturum yok", deleteChatsNote: "{n} sohbet ve dosyaları kalıcı olarak silinir.", delete: "Sil", open: "Aç", memberSince: "Üyelik başlangıcı", logoutRow: "Bu cihazdan çık",
  pickVideo: "Video", pickAudio: "Ses dosyası", pickFaces: "Yüzleri bul ve grupla", working: "İşleniyor", getText: "Metni indir",
  pickArchive: "Arşiv (zip, rar, 7z)", pickModel: "3B model", loading3d: "Model yükleniyor…", archiveNote: "{n} dosya. Dosyalar hiç çalıştırılmadan açıldı. İncelenmesini istediğini mesajına ekle.", findFile: "Dosya ara", attachEntry: "Mesaja ekle", attached: "Eklendi", moreFiles: "{n} dosya daha var. Aramayı kullan.", dims: "Ölçüler", volume: "Hacim", area: "Yüzey alanı", triangles: "Üçgen", notSolid: "Hesaplanamadı: yüzey kapalı değil", unitNote: "Bu dosya birim taşımıyorsa ölçüler milimetre sayılır.", convertTo: "Çevir ve indir", converting: "Çevriliyor…", stepNote: "STEP çıktısı CAD programında açılır ama üçgen yüzeylerden oluşur; ölçüleri değiştirilebilen bir parametrik model değildir.", open3d: "Ön izle ve çevir", openArchive: "{n} dosya, içine bak", zipMerged: "{name} güncel hâlini indir (zip)", zipOnly: "Yalnızca bu dosyaları indir (zip)", f_search: "İnternette arama", f_archive: "Arşiv açma (zip, rar, 7z)", f_model: "3B model ön izleme ve çevirme", e_archive_too_big: "Arşiv açılınca sınırı aşıyor: en fazla 3.000 dosya ve 400 MB.", e_archive_unreadable: "Arşiv açılamadı. Bozuk ya da parolalı olabilir; parolasız kaydedip yeniden dene.", e_model_too_big: "Model çok ayrıntılı: en fazla 3 milyon üçgen.", e_model_too_complex: "Bu model STEP için çok ayrıntılı: en fazla 20.000 üçgen. Diğer biçimleri deneyebilirsin.", e_file_blocked: "Bu dosya içerik kurallarına aykırı olduğu için açılmadı.",
  e_feature_off: "Bu özellik hesabında açık değil.", e_media_too_large: "Dosya 95 MB sınırını aşıyor.", e_media_too_long: "Video veya ses en fazla 2 saat olabilir.", e_media_busy: "Aynı anda en fazla 3 büyük dosya işlenir. Birinin bitmesini bekle.", e_plan_in_use: "Bu paketi kullanan üye var ya da yeni üyelere veriliyor. Önce onları değiştir.",
  sideTabs: "Liste", tabChats: "Sohbet", codeSetup: "Kurulum ve bilgisayarlar", codeOpen: "Oturumlar", codeNew: "Yeni oturum", codePick: "Bilgisayarında açılan pencereden proje klasörünü seç; oturum burada açılacak.", codeHost: "{n} bağlı", codeLost: "Bilgisayarındaki Hürzeka Code uygulamasıyla bağlantı kesildi. Uygulamayı kapatıp yeniden aç.", codeNone: "Henüz Code oturumu yok. Windows uygulamasını aç ya da proje klasöründe hurzeka'yı başlatıp /remote yaz; oturum buraya düşer.", codeGone: "Bu oturum kapanmış. Bilgisayardaki program durmuş ya da uzaktan kontrol kapatılmış olabilir.",
  queued: "Sırada", unqueue: "Sıradan çıkar", queueSend: "Sıraya ekle", placeholderBusy: "Yanıt sürerken yaz, sıraya eklensin", answering: "Yanıt hazırlanıyor",
  e_queue_full: "Sırada en fazla 5 istek bekleyebilir. Birinin yanıtlanmasını bekle ya da sıradan çıkar.",
  sharedChats: "Paylaşılan sohbetler", sharedNote: "Seçtiğin sohbetlerin içeriği bu sohbete tanıtılır; Hürzeka orada konuşulanları bilerek yanıt verir. En fazla 3 sohbet.", shareAdd: "Sohbet paylaş…", unshare: "Paylaşımı kaldır",
  memTitle: "Hafıza", memOn: "Hafızayı kullan", memNote: "Hürzeka, sohbetlerinden senin hakkında kalıcı notlar çıkarır ve sonraki yanıtlarında dikkate alır.", memEmpty: "Henüz hatırlanan bir şey yok.", memForget: "Unut", memClear: "Hafızayı temizle", memClearAsk: "Hatırlanan her şey silinsin mi?",
};
type Dict = typeof tr;
export type Key = keyof Dict;
const en: Dict = {
  login: "Log in", register: "Sign up", openChat: "Open chat", logout: "Log out",
  themeToLight: "Switch to day theme", themeToDark: "Switch to night theme", switchLang: "Türkçeye geç",
  heroTitle: "Thought doesn't fit in a cage.",
  heroBody: "Hürzeka is an AI that hears your question without judging it and answers without circling around it. Upload a document, show it an image, ask what's on your mind.",
  heroCta: "Request an account",
  s1Title: "It weighs the answer, not the question.",
  s1Body: "Politics, faith, sex, health, slang. Ask as an adult and you get an answer, not a sermon. When it isn't sure, it says so.",
  s2Title: "Drop the file, then just ask.",
  s2Body: "Summarise a contract, read the text in a photo, and download the result as Word, PowerPoint, Excel or PDF. It also reads the first pages of scanned PDFs as images.",
  formats: "PDF, Word, Excel, PowerPoint, OpenDocument, EPUB, CSV, code and text files; JPG, PNG, WebP and HEIC images; 25 MB per file. Video and audio: 95 MB, up to 2 hours.",
  s3Title: "Your conversations stay on our server.",
  s3Body: "The model runs on our own server, so your questions aren't sent to another AI company. Permanently delete your chats or your account whenever you like.",
  limitTitle: "Our limits are short and plain.",
  limitBody: "It won't help with four things: child sexual abuse, weapons of mass destruction, attacks on people (including armed drones), and making explosives or munitions. Beyond that, it doesn't pick topics.",
  endTitle: "What's your first question?",
  terms: "Terms of use", privacy: "Privacy", adults: "For people aged 18 and over only.",
  email: "Email", password: "Password", name: "Your name", passwordHint: "At least 10 characters",
  abroadA: "I give explicit consent to my data being processed on a server abroad; I have read the ", abroadLink: "KVKK information notice", abroadB: ".", abroadAsk: "Our server is outside Türkiye. Under KVKK we need your explicit consent to process your data there.", abroadYes: "I consent", abroadTitle: "We need your consent to continue", abroadMore: "If you do not want to consent you can log out, or download your data and delete your account in account settings. Details:", myData: "My data", myDataBody: "Your account details, chats, text extracted from your files, and usage and security records download as one zip file.", e_consent_required: "Consent to transfer abroad is required to continue.",
  agreeA: "I am over 18, I accept the ", agreeTerms: "terms of use", agreeB: " and I have read the ", agreePrivacy: "privacy notice", agreeC: ".",
  noAccount: "No account yet?", haveAccount: "Already a member?", loginTitle: "Welcome back", registerTitle: "Create your account",
  newChat: "New chat", chats: "Chats", noChats: "Your chats will be listed here.", deleteChat: "Delete chat", confirmDeleteChat: "Permanently delete this chat and its files?",
  menu: "Menu", close: "Close", hello: "Hi {name}, what's the question?",
  emptyHint: "Type, attach a file, or ask for a Word, PowerPoint, Excel or PDF file.",
  placeholder: "Ask anything", send: "Send", stop: "Stop", attach: "Attach files", removeFile: "Remove file",
  search: "Search the web", searchShort: "Search", searchHint: "Searches the web before answering and shows its sources. Search terms go to search engines through our server. If you paste a GitHub link, the repository is downloaded and read.", searching: "Searching the web", readingPages: "Reading pages", s_search: "Searched", s_read: "Read", s_failed: "Could not fetch", s_repo: "Repository downloaded", gettingRepo: "Downloading repository", sources: "Sources", e_search_limit: "You have used today's web searches. Turn search off to keep asking.",
  think: "Think", thinkHint: "Thinks before answering: more accurate, but slower", thinking: "Preparing", uploading: "Uploading", reading: "Reading",
  disclaimer: "Hürzeka can be wrong. Verify anything important.",
  blocked: "I can't help with this request; the topic is banned on this service. If it was misunderstood, rephrase it more clearly and try again.", confirmTitle: "This topic needs your consent", confirmBody: "You take full responsibility for how you use the answer. Illegal use has legal consequences and may be reported to the authorities. Your consent is recorded with its date.", confirmYes: "I accept responsibility, answer", e_nothing_to_confirm: "No question is waiting for consent. Refresh the page.",
  cut: "The chat reached the model's context limit. Type \"continue\" to carry on, or start a new chat.", fileCut: "shortened",
  admin: "Admin", download: "Download", preparing: "Preparing", building: "Building file", preview: "Show contents", unfinished: "Incomplete", e_file_build: "The file couldn't be created. Ask for the answer again.",
  
  storage: "Storage", adminState: "Admin", 
  toChat: "Back to chat",
  captcha: "I'm not a robot", captchaBusy: "Verifying", captchaOk: "Verified", captchaBad: "Couldn't verify, try again", e_need_captcha: "Tick \"I'm not a robot\" first.", e_bad_captcha: "The verification expired. Tick the box again.",
  pendingTitle: "Waiting for approval", pendingNew: "We sent you a verification link. After you click it, your request goes to the admin. If it doesn't arrive in a few minutes, check your spam folder.", pendingMail: "You need to verify your email before logging in. Use the latest link in your inbox or spam folder. If it hasn't arrived, try logging in again a little later and a new link will be sent.", pendingLogin: "Your account is waiting for admin approval. We'll email you once it's approved.", checkMail: "Check your email", verifyTitle: "Verify your email", verifyBody: "Press the button below to complete your membership request.", verifyBtn: "Verify my email", verified: "Your email is verified", verifiedPending: "Your request was sent to the admin. We'll email you once it's approved.", verifiedOpen: "Your account is open. You can log in.",
  forgot: "Forgot password", forgotTitle: "Reset your password", forgotBody: "Enter your email address and we'll send you a link to choose a new password.", sendLink: "Send link", resetSent: "If an account exists for this address, we sent a reset link. It is valid for 1 hour. If it doesn't arrive, check your spam folder.", resetTitle: "Choose a new password", resetDone: "Your password was reset", resetDoneBody: "You were logged out on all devices. Log in with your new password.", e_bad_link: "The link is invalid, expired or already used.", approvalNote: "New accounts open after admin approval.",
  settings: "Settings", usage: "Usage", tokensLeft: "Tokens left", unlimited: "Unlimited", used30: "Used in the last 30 days", tokenNote: "Tokens measure text for the AI. Your questions, documents and answers are deducted from your balance.", tokenNoteFree: "Your account has no token limit.",
  appearance: "Appearance", theme: "Theme", language: "Language", mode_auto: "Automatic", mode_light: "Day", mode_dark: "Night", autoNote: "Automatic follows your device's theme.", chat: "Chat", showThoughts: "Show thoughts", thinkNote: "With thinking on, answers are more accurate but take longer and use more tokens.",
  security: "Security", changePassword: "Change password", currentPassword: "Current", newPassword: "New", passwordNote: "Changing your password logs you out on other devices.", logoutOthers: "Log out other devices", othersOut: "Other sessions were closed.", about: "About", save: "Save", saved: "Saved.", passwordChanged: "Your password was changed.",
  deleteChats: "Delete all chats", confirmDeleteChats: "Permanently delete all your chats and files?", chatsDeleted: "All chats were deleted.", e_wrong_password: "Wrong password.",
  thoughtFor: "Thought for {n}s", thoughtLive: "Thinking", sec: "s", e_no_tokens: "You've used this period's tokens. See the renewal date in Settings.", tokensShort: "{n} tokens left",
  pickPhoto: "Photo", pickCamera: "Take a photo", pickPdf: "PDF", pickWord: "Word document", pickExcel: "Excel spreadsheet", pickSlides: "Presentation", pickText: "Text or code", pickAny: "Other files",
  mic: "Dictate", micStop: "Finish recording", micCancel: "Cancel recording", transcribing: "Transcribing", listening: "Listening", e_mic_denied: "Couldn't access the microphone. Allow it in your browser's site permissions.", e_no_speech: "No speech detected. Move closer to the microphone and try again.", e_audio_unreadable: "The recording couldn't be read. Try again.", e_audio_too_long: "The recording is too long. Speak for up to 2 minutes.", e_speech_unavailable: "Speech recognition isn't working right now. Try again shortly.",
  plan: "Plan", renews: "Renews", 
  today: "Today", yesterday: "Yesterday", week: "Last 7 days", older: "Older", findChat: "Search chats", noMatch: "No matching chats.", hideSide: "Hide sidebar", autoShort: "Auto", panel: "Chat panel",
  start1: "Make this text flow better:", start2: "Explain this topic simply:", start3: "Prepare a presentation about:", start4: "Weigh the pros and cons of this decision:",
  tabFiles: "Files", tabTokens: "Tokens", tabConf: "Settings", noFiles: "No files in this chat yet. Files you add and files Hürzeka prepares are collected here.", madeFiles: "Prepared by Hürzeka", sentFiles: "Added by you", showInChat: "Show in chat", openImage: "Open image",
  thisChat: "This chat", tokIn: "Read (question, history, documents)", tokOut: "Written (thoughts, answer)", memory: "Chat memory", memoryNote: "When memory is full, the oldest messages are no longer considered. Each question costs more in long chats, so start a new chat for a new topic.", perAnswer: "Per question", account: "Your account",
  confNote: "Applies only to this chat, starting with the next answer.", confNew: "Applies to the new chat you are about to start.", chatName: "Chat name", instructions: "Custom instructions", instructionsHint: "For example: Act as my English teacher and correct my mistakes.", answerLength: "Answer length", len_short: "Short", len_normal: "Normal", len_long: "Detailed", creativity: "Style", cr_precise: "Precise", cr_balanced: "Balanced", cr_creative: "Creative", creativityNote: "Precise suits facts and code, Creative suits stories and ideas.",
  e_registration_closed: "Sign-ups are closed right now.", closedTitle: "Sign-ups are closed", closedBody: "We are not accepting new members right now. If you have an account, you can log in.", pendingOpen: "We sent you a verification link. You can log in right after you click it. If it doesn't arrive in a few minutes, check your spam folder.", e_email_mismatch: "That is not this user's email address.",
  copy: "Copy", copied: "Copied", deleteAccount: "Delete my account",
  deleteAccountBody: "Your account, all chats and files will be permanently deleted. Enter your password to confirm.", cancel: "Cancel", back: "Home",
  e_bad_credentials: "Wrong email or password.", e_email_taken: "An account with this email already exists. Try logging in.",
  e_rate_limited: "Too many requests in a short time. Try again in a while.", e_busy: "Wait for your earlier answers to finish.", e_offline: "No connection to the computer.",
  e_file_too_large: "The file is over the 25 MB limit.", e_storage_full: "Your storage is full. Delete old chats to free up space.",
  e_file_unreadable: "This file couldn't be read. It may be damaged, encrypted or in an unsupported format.",
  e_too_many_files: "You can attach up to 6 files per message.", e_llm_unavailable: "The model can't answer right now. Try again shortly.",
  e_unauthorized: "Your session has ended. Log in again.", e_generic: "That didn't go through. Check your connection and try again.", e_invalid: "Check your details: a valid email and a password of at least 10 characters are required.",
  general: "General", profile: "Profile", picture: "Profile picture", pictureNote: "Visible to you and the admins.", uploadPicture: "Upload picture", changePicture: "Change", removePicture: "Remove",
  f_code: "Code (coding assistant on your computer)", codeNav: "Code",
  f_think: "Thinking mode", f_documents: "Document reading", f_images: "Image reading", f_office: "Creating files (Word, Excel, PowerPoint, PDF, code, zip)", f_voice: "Dictation", f_media: "Video and audio analysis", f_faces: "Face grouping", notIncluded: "not in your plan",
  tokenUse: "Token usage", span_day: "24 hours", span_month: "30 days", span_year: "12 months", answerCount: "Answers", history: "History", noHistory: "No usage yet.", goneChat: "Deleted or older chat", more: "Show more",
  sessionsData: "Sessions and data", otherSessions: "Other devices", noneOther: "No open sessions", deleteChatsNote: "{n} chats and their files are permanently deleted.", delete: "Delete", open: "Open", memberSince: "Member since", logoutRow: "Log out of this device",
  pickVideo: "Video", pickAudio: "Audio file", pickFaces: "Find and group faces", working: "Processing", getText: "Download text",
  pickArchive: "Archive (zip, rar, 7z)", pickModel: "3D model", loading3d: "Loading model…", archiveNote: "{n} files. They were unpacked without running anything. Add the ones you want examined to your message.", findFile: "Find a file", attachEntry: "Add to message", attached: "Added", moreFiles: "{n} more files. Use the search.", dims: "Dimensions", volume: "Volume", area: "Surface area", triangles: "Triangles", notSolid: "Not available: the surface is not closed", unitNote: "If this file has no units, dimensions are read as millimetres.", convertTo: "Convert and download", converting: "Converting…", stepNote: "The STEP file opens in CAD software but is made of triangles; it is not a parametric model with editable dimensions.", open3d: "Preview and convert", openArchive: "{n} files, look inside", zipMerged: "Download updated {name} (zip)", zipOnly: "Download only these files (zip)", f_search: "Internet search", f_archive: "Opening archives (zip, rar, 7z)", f_model: "3D model preview and conversion", e_archive_too_big: "The unpacked archive is over the limit: 3,000 files and 400 MB at most.", e_archive_unreadable: "The archive could not be opened. It may be damaged or password-protected; save it without a password and try again.", e_model_too_big: "The model is too detailed: 3 million triangles at most.", e_model_too_complex: "This model is too detailed for STEP: 20,000 triangles at most. You can try the other formats.", e_file_blocked: "This file was not opened because it is against the content rules.",
  e_feature_off: "This feature is not enabled on your account.", e_media_too_large: "The file is over the 95 MB limit.", e_media_too_long: "Video or audio can be 2 hours at most.", e_media_busy: "Up to 3 large files are processed at once. Wait for one to finish.", e_plan_in_use: "Members use this plan, or it is given to new members. Change them first.",
  sideTabs: "List", tabChats: "Chat", codeSetup: "Setup and computers", codeOpen: "Sessions", codeNew: "New session", codePick: "Choose the project folder in the window that opened on your computer; the session will open here.", codeHost: "{n} connected", codeLost: "The connection to the Hürzeka Code app on your computer was lost. Close the app and open it again.", codeNone: "No Code sessions yet. Open the Windows app, or start hurzeka in your project folder and type /remote; the session shows up here.", codeGone: "This session is closed. The program on the computer may have stopped, or remote control was turned off.",
  queued: "Queued", unqueue: "Remove from queue", queueSend: "Add to queue", placeholderBusy: "Type while it answers to queue a request", answering: "Answer in progress",
  e_queue_full: "Up to 5 requests can wait in the queue. Wait for one to be answered or remove one.",
  sharedChats: "Shared chats", sharedNote: "The chats you pick are made known to this chat; Hürzeka answers knowing what was said there. Up to 3 chats.", shareAdd: "Share a chat…", unshare: "Stop sharing",
  memTitle: "Memory", memOn: "Use memory", memNote: "Hürzeka keeps lasting notes about you from your chats and takes them into account in later answers.", memEmpty: "Nothing remembered yet.", memForget: "Forget", memClear: "Clear memory", memClearAsk: "Delete everything that is remembered?",
};

export type Lang = "tr" | "en";
export type Theme = "light" | "dark";
export type Mode = Theme | "auto";
const root = document.documentElement, light = matchMedia("(prefers-color-scheme: light)");
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const save = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* depolama kapalı */ } };
type Prefs = {
  lang: Lang; theme: Theme; mode: Mode; think: boolean; search: boolean; setSearch: (v: boolean) => void; thoughts: boolean; t: (k: Key) => string; err: (code: string) => string;
  setLang(v: Lang): void; setMode(v: Mode): void; setThink(v: boolean): void; setThoughts(v: boolean): void; toggleLang(): void; toggleTheme(): void;
};
const Ctx = createContext<Prefs>(null!);
export const usePrefs = () => useContext(Ctx);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, lang_] = useState<Lang>(root.lang === "en" ? "en" : "tr"), saved = read("hz-theme");
  const [mode, mode_] = useState<Mode>(saved === "light" || saved === "dark" ? saved : "auto"), [deviceLight, setDeviceLight] = useState(light.matches);
  const [think, think_] = useState(read("hz-think") !== "0"), [thoughts, thoughts_] = useState(read("hz-thoughts") !== "0"), [search, search_] = useState(read("hz-search") === "1");
  const theme: Theme = mode === "auto" ? (deviceLight ? "light" : "dark") : mode;
  useEffect(() => { const f = () => setDeviceLight(light.matches); light.addEventListener("change", f); return () => light.removeEventListener("change", f); }, []);
  useEffect(() => { root.lang = lang; root.dataset.theme = theme; }, [lang, theme]);
  const d = lang === "tr" ? tr : en;
  const setLang = (v: Lang) => { save("hz-lang", v); lang_(v); }, setMode = (v: Mode) => { save("hz-theme", v === "auto" ? null : v); mode_(v); };
  return <Ctx.Provider value={{
    lang, theme, mode, think, search, thoughts, setLang, setMode, t: k => d[k], err: c => (d as Record<string, string>)["e_" + c] ?? d.e_generic,
    setSearch: v => { save("hz-search", v ? "1" : "0"); search_(v); },
    setThink: v => { save("hz-think", v ? "1" : "0"); think_(v); }, setThoughts: v => { save("hz-thoughts", v ? "1" : "0"); thoughts_(v); },
    toggleLang: () => setLang(lang === "tr" ? "en" : "tr"), toggleTheme: () => setMode(theme === "dark" ? "light" : "dark"),
  }}>{children}</Ctx.Provider>;
}
