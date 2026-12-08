import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const tr = {
  login: "Giriş yap", register: "Üye ol", openChat: "Sohbete git", logout: "Çıkış yap",
  themeToLight: "Gündüz temasına geç", themeToDark: "Gece temasına geç", switchLang: "Switch to English",
  heroTitle: "Düşünce kafese sığmaz.",
  heroBody: "Hürzeka, sorunu yargılamadan dinleyen ve lafı dolandırmadan yanıtlayan yapay zekâ. Belgeni yükle, görselini göster, aklındakini sor.",
  heroCta: "Ücretsiz üye ol",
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
  think: "Derin düşün", thinkHint: "Zor sorularda daha iyi, ama daha yavaş", thinking: "Düşünüyor", reading: "Okunuyor",
  disclaimer: "Hürzeka yanılabilir. Önemli bilgileri doğrula.",
  blocked: "Bu isteğe yardımcı olamıyorum. Çocuk istismarı, kitle imha silahları ve insanlara saldırı konuları hizmet dışıdır.",
  cut: "Yanıt uzunluk sınırına ulaştı. Sürdürmek için \"devam et\" yaz.", fileCut: "kısaltıldı",
  admin: "Yönetim", download: "İndir", preparing: "Hazırlanıyor", building: "Dosya oluşturuluyor", preview: "İçeriği göster", unfinished: "Yarım kaldı", e_file_build: "Dosya oluşturulamadı. Yanıtı yeniden iste.",
  system: "Sistem", members: "Üyeler", gpu: "Ekran kartı", vram: "Ekran kartı belleği", temp: "Sıcaklık", power: "Güç", speed: "Üretim hızı", requests: "Süren / bekleyen istek", cpu: "İşlemci", ram: "Bellek", disk: "Dosya diski", unknown: "Veri yok",
  member: "Üye", load24: "Son 24 saat", total: "Toplam", answers: "yanıt", gen: "üretim", storage: "Depolama", lastSeen: "Son görülme", state: "Durum", now: "Şu an yazıyor", activeState: "Etkin", blockedState: "Engelli", adminState: "Yönetici", block: "Engelle", unblock: "Engeli kaldır", search: "Üye ara", never: "Hiç", noMembers: "Eşleşen üye yok.",
  confirmBlock: "{name} engellensin mi? Açık oturumları hemen kapanır.", adminPrivacy: "Bu panel kullanım miktarını gösterir; üyelerin sohbet içeriği görünmez. Token sayımı bu özellik eklendikten sonraki yanıtları kapsar.", chatsCount: "sohbet", toChat: "Sohbete dön",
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
  heroCta: "Sign up free",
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
  think: "Think deeper", thinkHint: "Better on hard questions, but slower", thinking: "Thinking", reading: "Reading",
  disclaimer: "Hürzeka can be wrong. Verify anything important.",
  blocked: "I can't help with this request. Child abuse, weapons of mass destruction and attacks on people are off limits.",
  cut: "The answer reached the length limit. Type \"continue\" to carry on.", fileCut: "shortened",
  admin: "Admin", download: "Download", preparing: "Preparing", building: "Building file", preview: "Show contents", unfinished: "Incomplete", e_file_build: "The file couldn't be created. Ask for the answer again.",
  system: "System", members: "Members", gpu: "GPU", vram: "GPU memory", temp: "Temperature", power: "Power", speed: "Generation speed", requests: "Running / waiting requests", cpu: "CPU", ram: "Memory", disk: "File disk", unknown: "No data",
  member: "Member", load24: "Last 24 hours", total: "Total", answers: "answers", gen: "generating", storage: "Storage", lastSeen: "Last seen", state: "Status", now: "Generating now", activeState: "Active", blockedState: "Blocked", adminState: "Admin", block: "Block", unblock: "Unblock", search: "Search members", never: "Never", noMembers: "No matching members.",
  confirmBlock: "Block {name}? Their open sessions end immediately.", adminPrivacy: "This panel shows usage only; members' chat contents are not visible. Token counts cover answers given since this feature was added.", chatsCount: "chats", toChat: "Back to chat",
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
const root = document.documentElement;
const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* depolama kapalı */ } };
type Prefs = { lang: Lang; theme: Theme; t: (k: Key) => string; err: (code: string) => string; toggleLang(): void; toggleTheme(): void };
const Ctx = createContext<Prefs>(null!);
export const usePrefs = () => useContext(Ctx);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(root.lang === "en" ? "en" : "tr");
  const [theme, setTheme] = useState<Theme>(root.dataset.theme === "light" ? "light" : "dark");
  useEffect(() => { root.lang = lang; root.dataset.theme = theme; }, [lang, theme]);
  const d = lang === "tr" ? tr : en;
  return <Ctx.Provider value={{
    lang, theme, t: k => d[k], err: c => (d as Record<string, string>)["e_" + c] ?? d.e_generic,
    toggleLang: () => { const v = lang === "tr" ? "en" : "tr"; save("hz-lang", v); setLang(v); },
    toggleTheme: () => { const v = theme === "dark" ? "light" : "dark"; save("hz-theme", v); setTheme(v); },
  }}>{children}</Ctx.Provider>;
}
