import { usePrefs } from "./i18n";
const tr = {
  dashboard: "Dashboard", users: "Kullanıcılar", server: "Sunucu ayarları", processes: "İşlemler", cash: "Kasa", menu: "Menüyü aç", close: "Menüyü kapat", loading: "Yükleniyor", none: "Yok", now: "şu an",
  range: "Zaman aralığı", hour: "1 saat", day: "24 saat", week: "7 gün", asTable: "Tablo", asChart: "Grafik", time: "Saat", noData: "Bu aralıkta henüz ölçüm yok.",
  gpu: "GPU yükü", vram: "GPU belleği", temp: "GPU sıcaklığı", cpu: "CPU yükü", ram: "RAM", speed: "Üretim hızı", running: "{a} yanıt üretiliyor, {b} bekliyor", vramNote: "Model belleği sürekli ayırır, yüksek olması normaldir.",
  members: "Üye", waiting: "Onay bekleyen", online: "Çevrimiçi", answers24: "Yanıt, 24 saat", tokens24: "Token, 24 saat",
  search: "Ad veya e-posta ara", all: "Tümü", blocked: "Engelli", noUsers: "Eşleşen kullanıcı yok.", plan: "Paket", lastSeen: "Son görülme", never: "Hiç", unlimited: "Sınırsız", daily: "Günlük", weekly: "Haftalık", monthly: "Aylık",
  st_admin: "Yönetici", st_active: "Etkin", st_blocked: "Engelli", st_waiting: "Onay bekliyor", st_unverified: "E-posta doğrulanmadı", st_now: "Yanıt alıyor",
  approve: "Onayla", reject: "Reddet", confirmReject: "Bu başvuru silinsin mi?", block: "Engelle", unblock: "Engeli kaldır", confirmBlock: "Kullanıcı engellensin mi? Oturumları hemen kapanır.",
  summary: "Özet", joined: "Kayıt", language: "Dil", chats: "Sohbet", files: "Dosya", storage: "Depolama", answers: "Yanıt", genTime: "Üretim süresi", minutes: "dk",
  membership: "Üyelik", balance: "Kalan token", renews: "Yenilenme", confirmPlan: "Paket değişsin mi? Bakiye hemen yeniden başlar.", addTokens: "Token ekle", addHint: "Azaltmak için eksi sayı yaz", add: "Ekle", freeNote: "Sınırsız üyelikte bakiye tutulmaz.", adminNote: "Yöneticiler her zaman sınırsızdır.",
  usage: "Token kullanımı", usage30: "Son 30 gün", total: "Toplam", read: "Okunan", written: "Yazılan", recent: "Son yanıtlar", seconds: "sn", dayCol: "Gün",
  logs: "Kayıtlar", logsNote: "Son 90 gün. Mesaj içeriği kaydedilmez.", noLogs: "Henüz kayıt yok.", more: "Daha fazla göster", by: "Yapan: {n}",
  sessions: "Açık oturumlar", noSessions: "Açık oturum yok.", closeSessions: "Tüm oturumları kapat", confirmSessions: "Tüm oturumlar kapatılsın mı?", unknownDevice: "Bilinmeyen cihaz", until: "{d} tarihine kadar",
  account: "Hesap işlemleri", sendReset: "Parola yenileme maili gönder", resetSent: "Parola yenileme maili gönderildi.", remove: "Hesabı sil", removeNote: "Sohbetler ve dosyalar dahil her şey kalıcı olarak silinir. Onaylamak için {e} yaz.", removeBtn: "Kalıcı olarak sil",
  l_register: "Kayıt oldu", l_verified: "E-postasını doğruladı", l_login: "Giriş yaptı", l_login_failed: "Hatalı parola denendi", l_logout: "Çıkış yaptı", l_name: "Adını değiştirdi", l_password: "Parolasını değiştirdi", l_reset_request: "Parola yenileme istendi", l_reset: "Parolasını yeniledi", l_sessions_closed: "Oturumlar kapatıldı", l_filtered: "Mesaj yasal filtreye takıldı", l_approved: "Üyeliği onaylandı", l_plan: "Paket değişti", l_tokens: "Token eklendi", l_blocked: "Engellendi", l_unblocked: "Engeli kaldırıldı",
  signup: "Üyelik", regOpen: "Yeni kayıtlar açık", regOpenNote: "Kapalıyken kimse üye olamaz, mevcut üyeler etkilenmez.", needApproval: "Yönetici onayı gerekli", needApprovalNote: "Kapalıyken e-postasını doğrulayan herkes hemen girebilir.", newPlan: "Yeni üyenin paketi",
  plans: "Paket miktarları", plansNote: "Her yenilemede verilen token. Değişiklik, üyelerin bir sonraki yenilemesinde geçerli olur.", limits: "Kullanım sınırları", perHour: "Saatlik mesaj", concurrent: "Aynı anda yanıt", storageMb: "Kişi başı depolama (MB)", maxAnswer: "En uzun yanıt (token)", save: "Kaydet", saved: "Kaydedildi, hemen geçerli.", unsaved: "Kaydedilmemiş değişiklik var.",
  services: "Servisler", s_web: "Site", s_llm: "Yapay zekâ modeli", s_stt: "Ses tanıma", s_mail: "Mail gönderimi", s_tunnel: "Cloudflare bağlantısı", s_db: "Veritabanı", s_backup: "Günlük yedek", up: "Çalışıyor", down: "Durdu", starting: "Başlıyor", since: "{d} tarihinden beri", lastBackup: "Son yedek: {d}", backupBad: "Son yedek başarısız", backupNone: "Bu açılıştan beri yedek alınmadı", hardware: "Donanım ve depolama", model: "Model", context: "Sohbet hafızası", database: "Veritabanı", d_system: "Sistem diski", d_data: "Veri diski",
  cores: "CPU çekirdekleri", coresNote: "{n} iş parçacığı. Koyu kutu boş, parlak kutu yoğun.", coresNoteLight: "{n} iş parçacığı. Açık kutu boş, koyu kutu yoğun.", load: "Ortalama yük", uptime: "Açık kalma", days: "gün", hours: "sa", swap: "Takas", diskIo: "Disk okuma / yazma", netIo: "Ağ gelen / giden", findProc: "İşlem, servis veya kullanıcı ara", program: "Program", owner: "Kullanıcı", threads: "İş parçacığı", memory: "Bellek", procNote: "{n} işlem. CPU yüzdesi tek çekirdeğe göredir: %200, iki çekirdek dolu demektir.", pause: "Duraklat", resume: "Sürdür", noProc: "Eşleşen işlem yok.",
  cashEmpty: "Ödeme sistemi henüz bağlı değil", cashBody: "Paket satışı başladığında gelir, iadeler ve tüm para hareketleri burada görünecek.", planSpread: "Üyelerin paketleri", people: "üye",
};
type T = Record<keyof typeof tr, string>;
const en: T = {
  dashboard: "Dashboard", users: "Users", server: "Server settings", processes: "Processes", cash: "Cash", menu: "Open menu", close: "Close menu", loading: "Loading", none: "None", now: "now",
  range: "Time range", hour: "1 hour", day: "24 hours", week: "7 days", asTable: "Table", asChart: "Chart", time: "Time", noData: "No measurements in this range yet.",
  gpu: "GPU load", vram: "GPU memory", temp: "GPU temperature", cpu: "CPU load", ram: "RAM", speed: "Generation speed", running: "{a} answers in progress, {b} waiting", vramNote: "The model keeps its memory reserved, so a high value is normal.",
  members: "Members", waiting: "Waiting", online: "Online", answers24: "Answers, 24 hours", tokens24: "Tokens, 24 hours",
  search: "Search name or email", all: "All", blocked: "Blocked", noUsers: "No matching users.", plan: "Plan", lastSeen: "Last seen", never: "Never", unlimited: "Unlimited", daily: "Daily", weekly: "Weekly", monthly: "Monthly",
  st_admin: "Admin", st_active: "Active", st_blocked: "Blocked", st_waiting: "Waiting for approval", st_unverified: "Email not verified", st_now: "Getting an answer",
  approve: "Approve", reject: "Reject", confirmReject: "Delete this request?", block: "Block", unblock: "Unblock", confirmBlock: "Block this user? Their sessions close immediately.",
  summary: "Summary", joined: "Joined", language: "Language", chats: "Chats", files: "Files", storage: "Storage", answers: "Answers", genTime: "Generation time", minutes: "min",
  membership: "Membership", balance: "Tokens left", renews: "Renews", confirmPlan: "Change the plan? The balance restarts now.", addTokens: "Add tokens", addHint: "Use a negative number to reduce", add: "Add", freeNote: "Unlimited members have no balance.", adminNote: "Admins are always unlimited.",
  usage: "Token usage", usage30: "Last 30 days", total: "Total", read: "Read", written: "Written", recent: "Recent answers", seconds: "s", dayCol: "Day",
  logs: "Logs", logsNote: "Last 90 days. Message contents are not logged.", noLogs: "No logs yet.", more: "Show more", by: "By: {n}",
  sessions: "Open sessions", noSessions: "No open sessions.", closeSessions: "Close all sessions", confirmSessions: "Close all sessions?", unknownDevice: "Unknown device", until: "until {d}",
  account: "Account actions", sendReset: "Send password reset email", resetSent: "Password reset email sent.", remove: "Delete account", removeNote: "Everything, including chats and files, is permanently deleted. Type {e} to confirm.", removeBtn: "Delete permanently",
  l_register: "Signed up", l_verified: "Verified email", l_login: "Logged in", l_login_failed: "Wrong password attempt", l_logout: "Logged out", l_name: "Changed name", l_password: "Changed password", l_reset_request: "Password reset requested", l_reset: "Reset password", l_sessions_closed: "Sessions closed", l_filtered: "Message stopped by the legal filter", l_approved: "Membership approved", l_plan: "Plan changed", l_tokens: "Tokens added", l_blocked: "Blocked", l_unblocked: "Unblocked",
  signup: "Membership", regOpen: "New sign-ups open", regOpenNote: "When off, nobody can sign up. Existing members are not affected.", needApproval: "Admin approval required", needApprovalNote: "When off, anyone who verifies their email can log in right away.", newPlan: "Plan for new members",
  plans: "Plan amounts", plansNote: "Tokens given at each renewal. A change applies from each member's next renewal.", limits: "Usage limits", perHour: "Messages per hour", concurrent: "Answers at once", storageMb: "Storage per person (MB)", maxAnswer: "Longest answer (tokens)", save: "Save", saved: "Saved, effective now.", unsaved: "You have unsaved changes.",
  services: "Services", s_web: "Site", s_llm: "AI model", s_stt: "Speech recognition", s_mail: "Email sending", s_tunnel: "Cloudflare connection", s_db: "Database", s_backup: "Daily backup", up: "Running", down: "Stopped", starting: "Starting", since: "since {d}", lastBackup: "Last backup: {d}", backupBad: "Last backup failed", backupNone: "No backup since the last boot", hardware: "Hardware and storage", model: "Model", context: "Chat memory", database: "Database", d_system: "System disk", d_data: "Data disk",
  cores: "CPU cores", coresNote: "{n} threads. Dark cells are idle, bright cells are busy.", coresNoteLight: "{n} threads. Light cells are idle, dark cells are busy.", load: "Load average", uptime: "Uptime", days: "d", hours: "h", swap: "Swap", diskIo: "Disk read / write", netIo: "Network in / out", findProc: "Search process, service or user", program: "Program", owner: "User", threads: "Threads", memory: "Memory", procNote: "{n} processes. CPU is relative to one core: 200% means two full cores.", pause: "Pause", resume: "Resume", noProc: "No matching processes.",
  cashEmpty: "Payments are not connected yet", cashBody: "Once plan sales start, revenue, refunds and all money movements will appear here.", planSpread: "Members by plan", people: "members",
};
/** Yönetim panelinin metinleri ve biçimleri; yalnızca panel açılınca yüklenir. */
export function useAdmin() {
  const { lang, theme, err } = usePrefs(), d: T = lang === "tr" ? tr : en;
  const num = (v: number, digits = 0) => v.toLocaleString(lang, { maximumFractionDigits: digits });
  return {
    a: d, lang, theme, err, num,
    any: (k: string) => (d as Record<string, string>)[k] ?? k,
    pct: (v: number, digits = 0) => (v / 100).toLocaleString(lang, { style: "percent", maximumFractionDigits: digits }),
    bytes: (b: number) => b >= 1e12 ? num(b / 1e12, 2) + " TB" : b >= 1e9 ? num(b / 1e9, 1) + " GB" : b >= 1e6 ? num(b / 1e6, 1) + " MB" : num(b / 1e3) + " KB",
    when: (s: string | number | null) => s === null ? d.never : new Date(typeof s === "number" ? s * 1000 : s).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" }),
  };
}
