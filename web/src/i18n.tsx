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
  formats: "PDF, Word, Excel, PowerPoint, OpenDocument, EPUB, CSV, kod ve metin dosyaları; JPG, PNG, WebP, HEIC görseller. Dosya başına 25 MB.",
  s3Title: "Yazışman bizim sunucumuzda kalır.",
  s3Body: "Model kendi sunucumuzda çalışır; soruların başka bir yapay zekâ şirketine gönderilmez. Sohbetlerini ve hesabını istediğin an kalıcı olarak silebilirsin.",
  limitTitle: "Sınırımız kısa ve açık.",
  limitBody: "Üç şeye yardım etmez: çocukların cinsel istismarı, kitle imha silahları ve insanlara yönelik saldırılar. Bunun dışında konu seçmez.",
  endTitle: "İlk sorun ne?",
  terms: "Kullanım şartları", privacy: "Gizlilik", adults: "Yalnızca 18 yaş ve üzeri içindir.",
  email: "E-posta", password: "Parola", name: "Adın", passwordHint: "En az 10 karakter",
  agreeA: "18 yaşından büyüğüm; ", agreeTerms: "kullanım şartlarını", agreeB: " kabul ediyorum ve ", agreePrivacy: "gizlilik metnini", agreeC: " okudum.",
  noAccount: "Hesabın yok mu?", haveAccount: "Zaten üye misin?", loginTitle: "Tekrar hoş geldin", registerTitle: "Hesabını oluştur",
  newChat: "Yeni sohbet", chats: "Sohbetler", noChats: "Sohbetlerin burada listelenecek.", deleteChat: "Sohbeti sil", confirmDeleteChat: "Bu sohbet ve dosyaları kalıcı olarak silinsin mi?",
  menu: "Menü", close: "Kapat", hello: "Merhaba {name}, ne soracaksın?",
  emptyHint: "Yaz, dosya ekle ya da Word, PowerPoint, Excel, PDF hazırlamasını iste.",
  placeholder: "Bir şey sor", send: "Gönder", stop: "Durdur", attach: "Dosya ekle", removeFile: "Dosyayı kaldır",
  think: "Düşün", thinkHint: "Yanıttan önce düşünür: daha isabetli, ama daha yavaş", thinking: "Hazırlanıyor", reading: "Okunuyor",
  disclaimer: "Hürzeka yanılabilir. Önemli bilgileri doğrula.",
  blocked: "Bu isteğe yardımcı olamıyorum. Çocuk istismarı, kitle imha silahları ve insanlara saldırı konuları hizmet dışıdır.",
  cut: "Yanıt uzunluk sınırına ulaştı. Sürdürmek için \"devam et\" yaz.", fileCut: "kısaltıldı",
  admin: "Yönetim", download: "İndir", preparing: "Hazırlanıyor", building: "Dosya oluşturuluyor", preview: "İçeriği göster", unfinished: "Yarım kaldı", e_file_build: "Dosya oluşturulamadı. Yanıtı yeniden iste.",
  system: "Sistem", members: "Üyeler", gpu: "Ekran kartı", vram: "Ekran kartı belleği", temp: "Sıcaklık", power: "Güç", speed: "Üretim hızı", requests: "Süren / bekleyen istek", cpu: "İşlemci", ram: "Bellek", disk: "Dosya diski", unknown: "Veri yok",
  member: "Üye", load24: "Son 24 saat", total: "Toplam", answers: "yanıt", gen: "üretim", storage: "Depolama", lastSeen: "Son görülme", state: "Durum", now: "Şu an yazıyor", activeState: "Etkin", blockedState: "Engelli", adminState: "Yönetici", block: "Engelle", unblock: "Engeli kaldır", search: "Üye ara", never: "Hiç", noMembers: "Eşleşen üye yok.",
  confirmBlock: "{name} engellensin mi? Açık oturumları hemen kapanır.", adminPrivacy: "Bu panel kullanım miktarını gösterir; üyelerin sohbet içeriği görünmez. Token sayımı bu özellik eklendikten sonraki yanıtları kapsar.", chatsCount: "sohbet", toChat: "Sohbete dön",
  captcha: "Robot değilim", captchaBusy: "Doğrulanıyor", captchaOk: "Doğrulandı", captchaBad: "Doğrulanamadı, tekrar dene", e_need_captcha: "Önce \"Robot değilim\" kutusunu işaretle.", e_bad_captcha: "Doğrulamanın süresi doldu. Kutuyu yeniden işaretle.",
  pendingTitle: "Onay bekleniyor", pendingNew: "Sana bir doğrulama bağlantısı gönderdik. Tıkladıktan sonra başvurun yönetici onayına düşer. Birkaç dakikada gelmezse spam klasörüne bak.", pendingMail: "Giriş için önce e-postanı doğrulaman gerekiyor. Gelen kutundaki ve spam klasöründeki en son bağlantıyı kullan. Gelmediyse biraz sonra yeniden giriş yapmayı dene; yeni bağlantı gönderilir.", pendingLogin: "Hesabın yönetici onayını bekliyor. Onaylandığında sana mail göndereceğiz.", checkMail: "E-postanı kontrol et", verifyTitle: "E-postanı doğrula", verifyBody: "Üyelik başvurunu tamamlamak için aşağıdaki düğmeye bas.", verifyBtn: "E-postamı doğrula", verified: "E-postan doğrulandı", verifiedPending: "Başvurun yöneticiye iletildi. Onaylandığında sana mail göndereceğiz.", verifiedOpen: "Hesabın açık, giriş yapabilirsin.",
  forgot: "Parolamı unuttum", forgotTitle: "Parolanı yenile", forgotBody: "E-posta adresini yaz, yeni parola belirlemen için bağlantı gönderelim.", sendLink: "Bağlantı gönder", resetSent: "Bu adresle bir hesap varsa yenileme bağlantısı gönderdik. Bağlantı 1 saat geçerli. Gelmezse spam klasörüne bak.", resetTitle: "Yeni parola belirle", resetDone: "Parolan yenilendi", resetDoneBody: "Tüm cihazlardaki oturumların kapatıldı. Yeni parolanla giriş yap.", e_bad_link: "Bağlantı geçersiz, süresi dolmuş ya da daha önce kullanılmış.", notVerified: "E-postası doğrulanmadı", approvalNote: "Yeni hesaplar yönetici onayından sonra açılır.",
  settings: "Ayarlar", usage: "Kullanım", tokensLeft: "Kalan token", unlimited: "Sınırsız", used30: "Son 30 günde kullanılan", tokenNote: "Token, metnin yapay zekâ için ölçüsüdür. Soruların, belgelerin ve yanıtların bakiyenden düşer.", tokenNoteFree: "Hesabında token sınırı yok.",
  appearance: "Görünüm", theme: "Tema", language: "Dil", mode_auto: "Otomatik", mode_light: "Gündüz", mode_dark: "Gece", autoNote: "Otomatik seçeneği cihazının temasını izler.", chat: "Sohbet", showThoughts: "Düşünceyi göster", thinkNote: "Düşünme açıkken yanıtlar daha isabetli olur, ama daha uzun sürer ve daha çok token harcar.",
  security: "Güvenlik", changePassword: "Parolayı değiştir", currentPassword: "Şu anki", newPassword: "Yeni", passwordNote: "Parolan değişince diğer cihazlardaki oturumların kapanır.", logoutOthers: "Diğer cihazlardan çık", othersOut: "Diğer oturumlar kapatıldı.", about: "Hakkında", save: "Kaydet", saved: "Kaydedildi.", passwordChanged: "Parolan değiştirildi.",
  deleteChats: "Tüm sohbetleri sil", confirmDeleteChats: "Bütün sohbetlerin ve dosyaların kalıcı olarak silinsin mi?", chatsDeleted: "Tüm sohbetler silindi.", e_wrong_password: "Parola hatalı.",
  thoughtFor: "{n} sn düşündü", thoughtLive: "Düşünüyor", e_no_tokens: "Bu dönemin token hakkı bitti. Yenilenme tarihini Ayarlar'da görebilirsin.", tokensShort: "{n} token kaldı",
  pickPhoto: "Fotoğraf", pickCamera: "Kamerayla çek", pickPdf: "PDF", pickWord: "Word belgesi", pickExcel: "Excel tablosu", pickSlides: "Sunum", pickText: "Metin veya kod", pickAny: "Diğer dosyalar",
  mic: "Sesle yaz", micStop: "Kaydı bitir", micCancel: "Kaydı iptal et", transcribing: "Yazıya çevriliyor", listening: "Dinliyor", e_mic_denied: "Mikrofona erişilemedi. Tarayıcının site izinlerinden mikrofona izin ver.", e_no_speech: "Ses algılanmadı. Mikrofona yaklaşıp tekrar dene.", e_audio_unreadable: "Kayıt okunamadı. Tekrar dene.", e_audio_too_long: "Kayıt çok uzun. En fazla 2 dakika konuş.", e_speech_unavailable: "Ses tanıma şu anda çalışmıyor. Birazdan tekrar dene.",
  waitingMembers: "Onay bekleyenler", approve: "Onayla", reject: "Reddet", confirmReject: "{name} adlı başvuru silinsin mi?", balance: "Bakiye", plan: "Paket", plans: "Paketler", plan_daily: "Günlük", plan_weekly: "Haftalık", plan_monthly: "Aylık", renews: "Yenilenme", change: "Değiştir", planTokensAsk: "{name} paketin her yenilemede vereceği token:", confirmPlan: "{name} şu pakete geçsin mi: {plan}? Bakiyesi hemen yeniden başlar.", plansNote: "Miktar değişikliği, üyelerin bir sonraki yenilemesinde geçerli olur. Yeni üyeler sınırsız başlar.", addTokens: "Token ekle", addTokensAsk: "{name} için eklenecek token (azaltmak için eksi sayı yaz):", badAmount: "Geçerli bir sayı yaz.",
  today: "Bugün", yesterday: "Dün", week: "Son 7 gün", older: "Daha eski", findChat: "Sohbetlerde ara", noMatch: "Eşleşen sohbet yok.", hideSide: "Kenar çubuğunu gizle", autoShort: "Oto", panel: "Sohbet paneli",
  start1: "Şu metni daha akıcı yaz:", start2: "Bana şu konuyu basitçe anlat:", start3: "Şu konuda bir sunum hazırla:", start4: "Şu kararda artıları ve eksileri tart:",
  tabFiles: "Dosyalar", tabTokens: "Token", tabConf: "Ayarlar", noFiles: "Bu sohbette henüz dosya yok. Eklediğin ve Hürzeka'nın hazırladığı dosyalar burada toplanır.", madeFiles: "Hürzeka'nın hazırladıkları", sentFiles: "Senin eklediklerin", showInChat: "Sohbette göster", openImage: "Görseli aç",
  thisChat: "Bu sohbet", tokIn: "Okunan (soru, geçmiş, belge)", tokOut: "Yazılan (düşünce, yanıt)", memory: "Sohbet hafızası", memoryNote: "Hafıza dolunca en eski mesajlar dikkate alınmaz. Uzun sohbetlerde her soru daha çok token harcar; yeni konu için yeni sohbet aç.", perAnswer: "Soru başına", account: "Hesabın",
  confNote: "Yalnızca bu sohbette geçerlidir ve sonraki yanıttan itibaren uygulanır.", confNew: "Başlatacağın yeni sohbette geçerli olur.", chatName: "Sohbetin adı", instructions: "Özel talimat", instructionsHint: "Örneğin: Bana İngilizce öğretmeni gibi davran ve hatalarımı düzelt.", answerLength: "Yanıt uzunluğu", len_short: "Kısa", len_normal: "Normal", len_long: "Ayrıntılı", creativity: "Üslup", cr_precise: "Tutarlı", cr_balanced: "Dengeli", cr_creative: "Yaratıcı", creativityNote: "Bilgi ve kod için Tutarlı, hikâye ve fikir için Yaratıcı uygundur.",
  copy: "Kopyala", copied: "Kopyalandı", deleteAccount: "Hesabımı sil",
  deleteAccountBody: "Hesabın, tüm sohbetlerin ve dosyaların kalıcı olarak silinir. Onaylamak için parolanı gir.", cancel: "Vazgeç", back: "Ana sayfa",
  e_bad_credentials: "E-posta veya parola hatalı.", e_email_taken: "Bu e-posta ile zaten bir hesap var. Giriş yapmayı dene.",
  e_rate_limited: "Kısa sürede çok fazla istek geldi. Biraz sonra tekrar dene.", e_busy: "Önceki yanıtların bitmesini bekle.",
  e_file_too_large: "Dosya 25 MB sınırını aşıyor.", e_storage_full: "Depolama alanın doldu. Eski sohbetleri silerek yer açabilirsin.",
  e_file_unreadable: "Bu dosya okunamadı. Bozuk, şifreli ya da desteklenmeyen bir biçimde olabilir.",
  e_too_many_files: "Bir mesaja en fazla 6 dosya eklenebilir.", e_llm_unavailable: "Model şu anda yanıt veremiyor. Birazdan tekrar dene.",
  e_unauthorized: "Oturumun sona erdi. Tekrar giriş yap.", e_generic: "İşlem tamamlanamadı. Bağlantını kontrol edip tekrar dene.", e_invalid: "Bilgileri kontrol et: geçerli bir e-posta ve en az 10 karakterlik parola gerekli.",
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
  formats: "PDF, Word, Excel, PowerPoint, OpenDocument, EPUB, CSV, code and text files; JPG, PNG, WebP and HEIC images. 25 MB per file.",
  s3Title: "Your conversations stay on our server.",
  s3Body: "The model runs on our own server, so your questions aren't sent to another AI company. Permanently delete your chats or your account whenever you like.",
  limitTitle: "Our limits are short and plain.",
  limitBody: "It won't help with three things: child sexual abuse, weapons of mass destruction, and attacks on people. Beyond that, it doesn't pick topics.",
  endTitle: "What's your first question?",
  terms: "Terms of use", privacy: "Privacy", adults: "For people aged 18 and over only.",
  email: "Email", password: "Password", name: "Your name", passwordHint: "At least 10 characters",
  agreeA: "I am over 18, I accept the ", agreeTerms: "terms of use", agreeB: " and I have read the ", agreePrivacy: "privacy notice", agreeC: ".",
  noAccount: "No account yet?", haveAccount: "Already a member?", loginTitle: "Welcome back", registerTitle: "Create your account",
  newChat: "New chat", chats: "Chats", noChats: "Your chats will be listed here.", deleteChat: "Delete chat", confirmDeleteChat: "Permanently delete this chat and its files?",
  menu: "Menu", close: "Close", hello: "Hi {name}, what's the question?",
  emptyHint: "Type, attach a file, or ask for a Word, PowerPoint, Excel or PDF file.",
  placeholder: "Ask anything", send: "Send", stop: "Stop", attach: "Attach files", removeFile: "Remove file",
  think: "Think", thinkHint: "Thinks before answering: more accurate, but slower", thinking: "Preparing", reading: "Reading",
  disclaimer: "Hürzeka can be wrong. Verify anything important.",
  blocked: "I can't help with this request. Child abuse, weapons of mass destruction and attacks on people are off limits.",
  cut: "The answer reached the length limit. Type \"continue\" to carry on.", fileCut: "shortened",
  admin: "Admin", download: "Download", preparing: "Preparing", building: "Building file", preview: "Show contents", unfinished: "Incomplete", e_file_build: "The file couldn't be created. Ask for the answer again.",
  system: "System", members: "Members", gpu: "GPU", vram: "GPU memory", temp: "Temperature", power: "Power", speed: "Generation speed", requests: "Running / waiting requests", cpu: "CPU", ram: "Memory", disk: "File disk", unknown: "No data",
  member: "Member", load24: "Last 24 hours", total: "Total", answers: "answers", gen: "generating", storage: "Storage", lastSeen: "Last seen", state: "Status", now: "Generating now", activeState: "Active", blockedState: "Blocked", adminState: "Admin", block: "Block", unblock: "Unblock", search: "Search members", never: "Never", noMembers: "No matching members.",
  confirmBlock: "Block {name}? Their open sessions end immediately.", adminPrivacy: "This panel shows usage only; members' chat contents are not visible. Token counts cover answers given since this feature was added.", chatsCount: "chats", toChat: "Back to chat",
  captcha: "I'm not a robot", captchaBusy: "Verifying", captchaOk: "Verified", captchaBad: "Couldn't verify, try again", e_need_captcha: "Tick \"I'm not a robot\" first.", e_bad_captcha: "The verification expired. Tick the box again.",
  pendingTitle: "Waiting for approval", pendingNew: "We sent you a verification link. After you click it, your request goes to the admin. If it doesn't arrive in a few minutes, check your spam folder.", pendingMail: "You need to verify your email before logging in. Use the latest link in your inbox or spam folder. If it hasn't arrived, try logging in again a little later and a new link will be sent.", pendingLogin: "Your account is waiting for admin approval. We'll email you once it's approved.", checkMail: "Check your email", verifyTitle: "Verify your email", verifyBody: "Press the button below to complete your membership request.", verifyBtn: "Verify my email", verified: "Your email is verified", verifiedPending: "Your request was sent to the admin. We'll email you once it's approved.", verifiedOpen: "Your account is open. You can log in.",
  forgot: "Forgot password", forgotTitle: "Reset your password", forgotBody: "Enter your email address and we'll send you a link to choose a new password.", sendLink: "Send link", resetSent: "If an account exists for this address, we sent a reset link. It is valid for 1 hour. If it doesn't arrive, check your spam folder.", resetTitle: "Choose a new password", resetDone: "Your password was reset", resetDoneBody: "You were logged out on all devices. Log in with your new password.", e_bad_link: "The link is invalid, expired or already used.", notVerified: "Email not verified", approvalNote: "New accounts open after admin approval.",
  settings: "Settings", usage: "Usage", tokensLeft: "Tokens left", unlimited: "Unlimited", used30: "Used in the last 30 days", tokenNote: "Tokens measure text for the AI. Your questions, documents and answers are deducted from your balance.", tokenNoteFree: "Your account has no token limit.",
  appearance: "Appearance", theme: "Theme", language: "Language", mode_auto: "Automatic", mode_light: "Day", mode_dark: "Night", autoNote: "Automatic follows your device's theme.", chat: "Chat", showThoughts: "Show thoughts", thinkNote: "With thinking on, answers are more accurate but take longer and use more tokens.",
  security: "Security", changePassword: "Change password", currentPassword: "Current", newPassword: "New", passwordNote: "Changing your password logs you out on other devices.", logoutOthers: "Log out other devices", othersOut: "Other sessions were closed.", about: "About", save: "Save", saved: "Saved.", passwordChanged: "Your password was changed.",
  deleteChats: "Delete all chats", confirmDeleteChats: "Permanently delete all your chats and files?", chatsDeleted: "All chats were deleted.", e_wrong_password: "Wrong password.",
  thoughtFor: "Thought for {n}s", thoughtLive: "Thinking", e_no_tokens: "You've used this period's tokens. See the renewal date in Settings.", tokensShort: "{n} tokens left",
  pickPhoto: "Photo", pickCamera: "Take a photo", pickPdf: "PDF", pickWord: "Word document", pickExcel: "Excel spreadsheet", pickSlides: "Presentation", pickText: "Text or code", pickAny: "Other files",
  mic: "Dictate", micStop: "Finish recording", micCancel: "Cancel recording", transcribing: "Transcribing", listening: "Listening", e_mic_denied: "Couldn't access the microphone. Allow it in your browser's site permissions.", e_no_speech: "No speech detected. Move closer to the microphone and try again.", e_audio_unreadable: "The recording couldn't be read. Try again.", e_audio_too_long: "The recording is too long. Speak for up to 2 minutes.", e_speech_unavailable: "Speech recognition isn't working right now. Try again shortly.",
  waitingMembers: "Waiting for approval", approve: "Approve", reject: "Reject", confirmReject: "Delete the request from {name}?", balance: "Balance", plan: "Plan", plans: "Plans", plan_daily: "Daily", plan_weekly: "Weekly", plan_monthly: "Monthly", renews: "Renews", change: "Change", planTokensAsk: "Tokens the {name} plan gives at each renewal:", confirmPlan: "Move {name} to this plan: {plan}? Their balance restarts now.", plansNote: "A new amount applies from each member's next renewal. New members start unlimited.", addTokens: "Add tokens", addTokensAsk: "Tokens to add for {name} (use a negative number to reduce):", badAmount: "Enter a valid number.",
  today: "Today", yesterday: "Yesterday", week: "Last 7 days", older: "Older", findChat: "Search chats", noMatch: "No matching chats.", hideSide: "Hide sidebar", autoShort: "Auto", panel: "Chat panel",
  start1: "Make this text flow better:", start2: "Explain this topic simply:", start3: "Prepare a presentation about:", start4: "Weigh the pros and cons of this decision:",
  tabFiles: "Files", tabTokens: "Tokens", tabConf: "Settings", noFiles: "No files in this chat yet. Files you add and files Hürzeka prepares are collected here.", madeFiles: "Prepared by Hürzeka", sentFiles: "Added by you", showInChat: "Show in chat", openImage: "Open image",
  thisChat: "This chat", tokIn: "Read (question, history, documents)", tokOut: "Written (thoughts, answer)", memory: "Chat memory", memoryNote: "When memory is full, the oldest messages are no longer considered. Each question costs more in long chats, so start a new chat for a new topic.", perAnswer: "Per question", account: "Your account",
  confNote: "Applies only to this chat, starting with the next answer.", confNew: "Applies to the new chat you are about to start.", chatName: "Chat name", instructions: "Custom instructions", instructionsHint: "For example: Act as my English teacher and correct my mistakes.", answerLength: "Answer length", len_short: "Short", len_normal: "Normal", len_long: "Detailed", creativity: "Style", cr_precise: "Precise", cr_balanced: "Balanced", cr_creative: "Creative", creativityNote: "Precise suits facts and code, Creative suits stories and ideas.",
  copy: "Copy", copied: "Copied", deleteAccount: "Delete my account",
  deleteAccountBody: "Your account, all chats and files will be permanently deleted. Enter your password to confirm.", cancel: "Cancel", back: "Home",
  e_bad_credentials: "Wrong email or password.", e_email_taken: "An account with this email already exists. Try logging in.",
  e_rate_limited: "Too many requests in a short time. Try again in a while.", e_busy: "Wait for your earlier answers to finish.",
  e_file_too_large: "The file is over the 25 MB limit.", e_storage_full: "Your storage is full. Delete old chats to free up space.",
  e_file_unreadable: "This file couldn't be read. It may be damaged, encrypted or in an unsupported format.",
  e_too_many_files: "You can attach up to 6 files per message.", e_llm_unavailable: "The model can't answer right now. Try again shortly.",
  e_unauthorized: "Your session has ended. Log in again.", e_generic: "That didn't go through. Check your connection and try again.", e_invalid: "Check your details: a valid email and a password of at least 10 characters are required.",
};

export type Lang = "tr" | "en";
export type Theme = "light" | "dark";
export type Mode = Theme | "auto";
const root = document.documentElement, light = matchMedia("(prefers-color-scheme: light)");
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const save = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* depolama kapalı */ } };
type Prefs = {
  lang: Lang; theme: Theme; mode: Mode; think: boolean; thoughts: boolean; t: (k: Key) => string; err: (code: string) => string;
  setLang(v: Lang): void; setMode(v: Mode): void; setThink(v: boolean): void; setThoughts(v: boolean): void; toggleLang(): void; toggleTheme(): void;
};
const Ctx = createContext<Prefs>(null!);
export const usePrefs = () => useContext(Ctx);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, lang_] = useState<Lang>(root.lang === "en" ? "en" : "tr"), saved = read("hz-theme");
  const [mode, mode_] = useState<Mode>(saved === "light" || saved === "dark" ? saved : "auto"), [deviceLight, setDeviceLight] = useState(light.matches);
  const [think, think_] = useState(read("hz-think") !== "0"), [thoughts, thoughts_] = useState(read("hz-thoughts") !== "0");
  const theme: Theme = mode === "auto" ? (deviceLight ? "light" : "dark") : mode;
  useEffect(() => { const f = () => setDeviceLight(light.matches); light.addEventListener("change", f); return () => light.removeEventListener("change", f); }, []);
  useEffect(() => { root.lang = lang; root.dataset.theme = theme; }, [lang, theme]);
  const d = lang === "tr" ? tr : en;
  const setLang = (v: Lang) => { save("hz-lang", v); lang_(v); }, setMode = (v: Mode) => { save("hz-theme", v === "auto" ? null : v); mode_(v); };
  return <Ctx.Provider value={{
    lang, theme, mode, think, thoughts, setLang, setMode, t: k => d[k], err: c => (d as Record<string, string>)["e_" + c] ?? d.e_generic,
    setThink: v => { save("hz-think", v ? "1" : "0"); think_(v); }, setThoughts: v => { save("hz-thoughts", v ? "1" : "0"); thoughts_(v); },
    toggleLang: () => setLang(lang === "tr" ? "en" : "tr"), toggleTheme: () => setMode(theme === "dark" ? "light" : "dark"),
  }}>{children}</Ctx.Provider>;
}
