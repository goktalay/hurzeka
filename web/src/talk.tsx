import { api } from "./api";

export const tr = {
  brand: "© {y} Hürzeka", about: "Hürzeka hakkında", version: "Sürüm", conn: "Canlı bağlantı", on: "bağlı", off: "bağlanıyor…", page: "Sayfa boyutu", pageNote: "Bu sayfa açılırken indirilen veri", code: "Code uygulaması", codeOn: "{n} bilgisayar bağlı", codeOff: "bağlı değil",
  privacy: "Gizlilik", terms: "Şartlar", active: "AKTİF KULLANICI", activeTitle: "Aktif kullanıcılar", activeSub: "{n} kişi çevrimiçi · mesajlaşmak için kişiye tıklayın", activeNone: "Şu an çevrimiçi ekip arkadaşın yok.", you: "(siz)", now: "şimdi",
  messages: "Mesajlar", search: "Kişi, ekip ya da grup ara", none: "Henüz ekip arkadaşın yok. Mesajlaşmak için bir ekip kur ya da bir daveti kabul et.", teamPage: "Ekip sayfası", noHit: "Sonuç yok.", noTalk: "Henüz mesaj yok",
  online: "çevrimiçi", typing: "yazıyor…", typingBy: "{n} yazıyor…", lastSeen: "son görülme {t}", offline: "çevrimdışı", dndNow: "rahatsız etmeyin", members: "{n} üye · {m} çevrimiçi", team: "Ekip", group: "Grup",
  write: "Mesaj yazın…", caption: "Açıklama ekle…", send: "Gönder", emoji: "Emoji", close: "Kapat", back: "Mesajlar", more: "Daha eski mesajlar yükleniyor…",
  today: "Bugün", yesterday: "Dün", deleted: "Bu mesaj silindi", edited: "düzenlendi", me: "Sen", first: "İlk mesajı sen yaz. Karşı taraf çevrimdışıysa mesajın bekler, girdiğinde görür.",
  reply: "Yanıtla", copy: "Kopyala", edit: "Düzenle", delMe: "Benden sil", delAll: "Herkesten sil", delAsk: "Bu mesaj herkesten silinsin mi?", menu: "Mesaj seçenekleri", editing: "Mesajı düzenliyorsun", replying: "{n} adlı kişiye yanıt", cancel: "Vazgeç",
  sent: "Gönderildi", delivered: "İletildi", read: "Okundu", cameOn: "{n} çevrimiçi oldu", recent: "Son kullanılanlar", late: "Bu işlem için süre doldu.", failed: "Gönderilemedi. Yeniden dene.",
  attach: "Dosya ekle", voice: "Sesli mesaj kaydet", recording: "Kaydediliyor", recStop: "Kaydı gönder", recCancel: "Kaydı sil", mic: "Mikrofona erişilemedi. Tarayıcıda mikrofon iznini aç.", tooBig: "Dosya çok büyük (en çok {n} MB).", full: "Sınıra ulaşıldı.",
  drop: "Göndermek için dosyayı buraya bırak", uploading: "Gönderiliyor… %{n}", photo: "📷 Fotoğraf", voiceMsg: "🎤 Sesli mesaj", audio: "🎵 Ses", download: "İndir", play: "Çal", pause: "Duraklat", open: "Büyüt",
  forward: "İlet", forwarded: "İletildi", fwdTitle: "Mesajı ilet", fwdGo: "İlet ({n})", fwdMax: "En çok 30 sohbet seçebilirsin.", fwdDone: "Mesaj iletildi.",
  star: "Yıldızla", unstar: "Yıldızı kaldır", starred: "Yıldızlı mesajlar", noStar: "Yıldızladığın mesaj yok. Bir mesajın menüsünden yıldızlayabilirsin.",
  info: "Mesaj bilgisi", infoSent: "Gönderildi", infoDelivered: "İletildi", infoRead: "Okundu", infoNot: "henüz değil", readBy: "Okuyanlar", notRead: "Henüz okumayanlar", infoHidden: "Okundu bilgisini kapatan kişiler burada okumamış görünür.",
  newGroup: "Yeni grup", groupName: "Grup adı", pick: "Üyeleri seç", create: "Grubu kur", groupInfo: "Sohbet bilgisi", owner: "kurucu", add: "Üye ekle", addGo: "Ekle", remove: "Çıkar", removeAsk: "{n} gruptan çıkarılsın mı?", leave: "Gruptan ayrıl", leaveAsk: "Gruptan ayrılmak istiyor musun?", rename: "Adı kaydet", teamNote: "Ekip üyeleri Ekip sayfasından yönetilir.", noneToAdd: "Eklenebilecek başka ekip arkadaşın yok.",
  prefs: "Mesajlaşma ayarları", pSound: "Bildirim sesi", pSoundNote: "Yeni mesajda ve biri çevrimiçi olunca kısa ses.", pPush: "Site kapalıyken bildirim", pPushNote: "Tarayıcı açıksa Hürzeka sekmesi kapalı olsa da yeni mesajı bildirir.", pPushDenied: "Bildirim izni tarayıcıda engelli; site ayarlarından açabilirsin.", pPushNone: "Bu tarayıcı desteklemiyor.",
  pHide: "Çevrimiçi durumumu gizle", pHideNote: "Başkaları seni çevrimdışı görür; son görülme de gizlenir.", pRead: "Okundu bilgisi gönderme", pReadNote: "Mesajı okuduğunda karşı tarafta mavi tik çıkmaz.", pDelivered: "İletildi bilgisi gönderme", pDeliveredNote: "Mesaj sana ulaştığında karşı tarafta çift tik çıkmaz.", pDnd: "Rahatsız etmeyin", pDndNote: "Mesajlar gelir ama ses, kutu ve bildirim çıkmaz.",
};
export const en: typeof tr = {
  brand: "© {y} Hürzeka", about: "About Hürzeka", version: "Version", conn: "Live connection", on: "connected", off: "connecting…", page: "Page size", pageNote: "Data downloaded to open this page", code: "Code app", codeOn: "{n} computer(s) connected", codeOff: "not connected",
  privacy: "Privacy", terms: "Terms", active: "ACTIVE USERS", activeTitle: "Active users", activeSub: "{n} online · click a person to message them", activeNone: "None of your teammates is online right now.", you: "(you)", now: "now",
  messages: "Messages", search: "Search people, teams or groups", none: "You have no teammates yet. Create a team or accept an invitation to start messaging.", teamPage: "Team page", noHit: "No results.", noTalk: "No messages yet",
  online: "online", typing: "typing…", typingBy: "{n} is typing…", lastSeen: "last seen {t}", offline: "offline", dndNow: "do not disturb", members: "{n} members · {m} online", team: "Team", group: "Group",
  write: "Write a message…", caption: "Add a caption…", send: "Send", emoji: "Emoji", close: "Close", back: "Messages", more: "Loading older messages…",
  today: "Today", yesterday: "Yesterday", deleted: "This message was deleted", edited: "edited", me: "You", first: "Write the first message. If they are offline it waits and they see it when they return.",
  reply: "Reply", copy: "Copy", edit: "Edit", delMe: "Delete for me", delAll: "Delete for everyone", delAsk: "Delete this message for everyone?", menu: "Message options", editing: "Editing message", replying: "Replying to {n}", cancel: "Cancel",
  sent: "Sent", delivered: "Delivered", read: "Read", cameOn: "{n} is online", recent: "Recently used", late: "It is too late for this action.", failed: "Could not send. Try again.",
  attach: "Attach a file", voice: "Record a voice message", recording: "Recording", recStop: "Send recording", recCancel: "Discard recording", mic: "Could not reach the microphone. Allow microphone access in the browser.", tooBig: "The file is too large (max {n} MB).", full: "Limit reached.",
  drop: "Drop the file here to send it", uploading: "Sending… {n}%", photo: "📷 Photo", voiceMsg: "🎤 Voice message", audio: "🎵 Audio", download: "Download", play: "Play", pause: "Pause", open: "Enlarge",
  forward: "Forward", forwarded: "Forwarded", fwdTitle: "Forward message", fwdGo: "Forward ({n})", fwdMax: "You can pick up to 30 chats.", fwdDone: "Message forwarded.",
  star: "Star", unstar: "Remove star", starred: "Starred messages", noStar: "You have no starred messages. Star one from its menu.",
  info: "Message info", infoSent: "Sent", infoDelivered: "Delivered", infoRead: "Read", infoNot: "not yet", readBy: "Read by", notRead: "Not read yet", infoHidden: "People who turned read receipts off show as not read here.",
  newGroup: "New group", groupName: "Group name", pick: "Choose members", create: "Create group", groupInfo: "Chat info", owner: "owner", add: "Add members", addGo: "Add", remove: "Remove", removeAsk: "Remove {n} from the group?", leave: "Leave group", leaveAsk: "Do you want to leave the group?", rename: "Save name", teamNote: "Team members are managed on the Team page.", noneToAdd: "There is no other teammate to add.",
  prefs: "Messaging settings", pSound: "Notification sound", pSoundNote: "A short sound for new messages and when someone comes online.", pPush: "Notify when the site is closed", pPushNote: "While the browser is open, new messages are announced even if the Hürzeka tab is closed.", pPushDenied: "Notifications are blocked in the browser; allow them in the site settings.", pPushNone: "This browser does not support it.",
  pHide: "Hide my online status", pHideNote: "Others see you as offline; last seen is hidden too.", pRead: "Do not send read receipts", pReadNote: "The other side gets no blue ticks when you read.", pDelivered: "Do not send delivery receipts", pDeliveredNote: "The other side gets no double tick when a message reaches you.", pDnd: "Do not disturb", pDndNote: "Messages arrive but there is no sound, box or notification.",
};
export type T = typeof tr;
export type TFile = { name: string; size: number; kind: "image" | "audio" | "voice" | "file"; secs: number | null; w: number | null; h: number | null };
export type Tail = { body: string; at: number; deleted: boolean; me: boolean; name: string; file: string | null };
export type Person = { id: string; name: string; avatar: number | null; online: boolean; dnd: boolean; seen: number | null; teams: string[]; unread: number; last: Tail | null };
export type Room = { kind: "g" | "c"; id: string; name: string; owner: boolean; unread: number; members: number; online: number; last: Tail | null };
export type TalkPrefs = { hide_online: boolean; no_read: boolean; no_delivered: boolean; dnd: boolean };
export type Summary = { me: string; name: string; avatar: number | null; version: string; people: Person[]; teams: Room[]; groups: Room[]; online: number; prefs: TalkPrefs; push_key: string | null; max_mb: number };
export type Msg = { id: number; body: string; at: number; from: string; name: string; deleted: boolean; edited: boolean; forwarded?: boolean; starred?: boolean; file?: TFile | null; reply: { id: number; name: string; text: string; file?: string | null } | null; reactions: { emoji: string; user: string; name: string }[]; to?: string; read?: boolean; delivered?: boolean; room?: string; pending?: boolean; failed?: boolean };
export type Member = { id: string; name: string; avatar: number | null; online: boolean; owner: boolean };
export type Chat = { kind: "d" | "g" | "c"; id: string };
export type Ev = { type: string; kind?: "d" | "g" | "c"; msg?: Msg; id?: string | number; by?: string; upto?: number; from?: string; name?: string; room?: string; user?: string; online?: boolean; seen?: number | null; on?: boolean };

/** Başka bir sayfadan sohbet açar (Ekip sayfasındaki düğmeler). */
export const openTalk = (kind: Chat["kind"], id: string) => dispatchEvent(new CustomEvent("hz-talk", { detail: { kind, id } }));
export const fileUrl = (kind: string, id: number, dl = false) => `/api/talk/file/${kind}/${id}${dl ? "?dl=1" : ""}`;
export const fileLabel = (c: T, kind: string | null | undefined, name = "") => kind === "image" ? c.photo : kind === "voice" ? c.voiceMsg : kind === "audio" ? c.audio : kind ? "📎 " + name : "";
export const bytes = (n: number, lang: string) => n >= 1e6 ? (n / 1e6).toLocaleString(lang, { maximumFractionDigits: 1 }) + " MB" : Math.max(1, Math.round(n / 1000)).toLocaleString(lang) + " KB";
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const HUES = [12, 205, 150, 265, 40, 330, 185, 95];
const hue = (id: string) => HUES[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];
export const Av = ({ id, name, avatar, online, group }: { id: string; name: string; avatar?: number | null; online?: boolean; group?: boolean }) => <span className={"tk-av" + (group ? " g" : "")} style={{ background: `hsl(${hue(id)} 55% 42%)` }} aria-hidden="true">
  {avatar ? <img src={`/api/talk/avatar/${id}?v=${avatar}`} alt="" loading="lazy" /> : group ? "#" : (name.trim()[0] ?? "?").toLocaleUpperCase()}{online && <i />}</span>;
export const Icon = ({ d, fill }: { d: string; fill?: boolean }) => <svg viewBox="0 0 24 24" aria-hidden="true" className={fill ? "fill" : undefined}><path d={d} /></svg>;
export const X = "M6 6l12 12M18 6 6 18";

let ctx: AudioContext | undefined;
/** Kısa bildirim sesi: dosya gerektirmez. */
export function beep(notes: number[]) {
  try {
    ctx ??= new AudioContext(); const t0 = ctx.currentTime;
    notes.forEach((f, i) => { const o = ctx!.createOscillator(), g = ctx!.createGain(); o.frequency.value = f; o.type = "sine"; g.gain.setValueAtTime(0.0001, t0 + i * 0.12); g.gain.exponentialRampToValueAtTime(0.12, t0 + i * 0.12 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.12 + 0.22); o.connect(g).connect(ctx!.destination); o.start(t0 + i * 0.12); o.stop(t0 + i * 0.12 + 0.25); });
  } catch { /* ses açılamadıysa sessiz kalır */ }
}

// ----- Site kapalıyken bildirim (Web Push)
const sub = async () => (await navigator.serviceWorker?.getRegistration("/"))?.pushManager.getSubscription();
const save = (s: PushSubscription) => { const k = s.toJSON().keys ?? {}; return api("/talk/push", "POST", { endpoint: s.endpoint, p256dh: k.p256dh, auth: k.auth }); };
export async function pushState(): Promise<"on" | "off" | "denied" | "none"> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "none";
  if (Notification.permission === "denied") return "denied";
  try { return (await sub()) ? "on" : "off"; } catch { return "none"; }
}
export async function pushOn(key: string) {
  if ((await Notification.requestPermission()) !== "granted") throw new Error("denied");
  const r = await navigator.serviceWorker.register("/sw.js"); await navigator.serviceWorker.ready;
  const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - key.length % 4) % 4));
  await save(await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) }));
}
export async function pushOff() { const s = await sub(); if (s) { await api("/talk/push/off", "POST", { endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe(); } }
/** Abonelik bu tarayıcıda duruyorsa girişteki üyeye bağlar (aynı tarayıcıda hesap değiştiyse eski üyeye gitmesin). */
export async function pushSync() { try { const s = await sub(); if (s && Notification.permission === "granted") await save(s); } catch { /* bildirim yoksa sorun değil */ } }
