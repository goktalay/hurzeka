import ComposerTools from "./ComposerTools";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import { Thinking } from "./Thinking";
import { api, codeOf } from "./api";
import { usePrefs } from "./i18n";
import { Pre } from "./Code";
import { useSession } from "./main";
import { BgJobs, Status, Browser, Files, GitChanges, SideChat, Term, TOOL_KEYS, TOOL_TABS, ToolGate, ToolIcon, useToolTexts, type ToolTab } from "./Tools";

const tr = {
  title: "Uzaktan kontrol", lead: "Bilgisayarındaki hurzeka oturumunda /remote yazarak (ya da hurzeka --remote ile başlatarak) açtığın oturumu buradan, telefonundan ya da başka bir bilgisayardan yönet. Dosyalar ve komutlar yine o bilgisayarda çalışır; onayları buradan verirsin.",
  t_list_dir: "Listelendi", t_read_file: "Okundu", t_search: "Arandı", t_write_file: "Yazıldı", t_edit_file: "Düzenlendi", t_run_command: "Çalıştırıldı", t_ssh: "SSH", t_browser: "Tarayıcı", t_output: "Çıktı", t_web_search: "İnternette arandı", t_web_fetch: "Sayfa okundu", t_memory: "Hafıza", t_command_output: "Arka plan çıktısı", t_delegate: "Yardımcıya verildi",
  img_add: "Görsel ekle", img_remove: "Görseli kaldır", img_big: "Görsel okunamadı ya da çok büyük.", undo: "Son isteği geri al", undoAsk: "Son isteğin dosya değişiklikleri geri alınsın mı? Çalıştırılan komutlar geri alınmaz.", commit: "Commit'le", commitMsg: "Git durumuna bak (git status, git diff). Bu oturumdaki değişiklikleri kısa ve açıklayıcı bir mesajla commit'le. Gönderme (push) yapma. Depo yoksa ya da commit'lenecek değişiklik yoksa bunu söyle.",
  sch_title: "Zamanlanmış işler", sch_note: "Her gün bu saatte, bu klasörde çalışır. İşin çalışması için o bilgisayarda uygulamanın açık olması gerekir; kapalıysa gün içinde açıldığında çalışır.", sch_text: "Ne yapılsın? Örnek: testleri çalıştır, sonucu docs/GUNLUK.md dosyasına yaz", sch_add: "Ekle", sch_del: "Sil", sch_none: "Bu klasör için zamanlanmış iş yok.", sch_time: "Saat", sch_mode: "Onay modu",
  mem_title: "Kalıcı hafıza", mem_note: "Hürzeka Code'un bütün oturumlarda ve bilgisayarlarda hatırladığı notlar. \"Bunu hatırla\" dediğinde buraya yazar; sen de düzenleyebilirsin. Parola ve anahtar yazma.", mem_save: "Kaydet", mem_saved: "Kaydedildi", mem_empty: "Örnek: Yanıtları kısa tut. Python'da tip ipuçları kullan.", planWait: "Onayını bekliyor", planStopped: "Durduruldu",
  none: "Oturum yok. Proje klasöründe hurzeka oturumunda /remote yaz ya da şunu çalıştır:", open: "Aç", back: "Oturumlar", working: "Çalışıyor", ready: "Hazır", s_write: "yazıyor…", s_call: "dosya ya da komut hazırlıyor…", s_run: "çalıştırıyor…", s_work: "çalışıyor…", s_ask: "Onayını bekliyor", q_mcp: "Bu MCP aracı çalıştırılsın mı?", q_mcpFile: "Projedeki .mcp.json dosyasında tanımlı MCP sunucuları o bilgisayarda başlatılsın mı?", since: "{d} tarihinde başladı",
  runsThere: "Dosyalar ve komutlar o bilgisayarda çalışır.", ph: "Ne yapılmasını istiyorsun?", send: "Gönder", stop: "Durdur", thinking: "düşünüyor…", yes: "Evet", no: "Hayır", always: "Bu oturumda hep evet", reason: "Hayır diyorsan yerine ne istediğini yazabilirsin", 
  a_yes: "Onaylandı", a_no: "Reddedildi", a_always: "Bu oturumda hep onaylı", a_auto: "Onaylandı, tamamen otomatiğe geçildi",
  panel: "Oturum", p_title: "Oturum adı", p_seen: "Son bağlantı", p_id: "Oturum kimliği", ctx: "Bağlam doluluğu", ctxNote: "Son adımda modele giden konuşmanın bağlam penceresine oranı. Dolmaya yaklaşınca program eski adımları kısaltır.", noUsage: "Bu oturum için henüz token kaydı yok. Kayıt, programın 0.4.2 ve sonraki sürümlerinde tutulur.", close: "Kapat", p_session: "Bu oturum", p_state: "Durum", p_started: "Başlangıç", p_folder: "Klasör", p_approvals: "Onaylar", m_ask: "Sor", m_auto: "Tamamen otomatik",
  askNote: "Dosya değişiklikleri ve komutlar için onayın istenir. Onay kartında \"Bu oturumda hep evet\" dersen o tür işlem bu oturumda bir daha sorulmaz.", autoNote: "Dosya değişiklikleri ve komutlar onay sorulmadan yapılıyor.",
  autoAsk: "Tamamen otomatik modda program dosyaları değiştirir ve komutları sana sormadan, o bilgisayarda senin yetkinle çalıştırır. Açılsın mı?",
  p_access: "Bilgisayar ve erişim", p_name: "Bilgisayar", p_user: "Kullanıcı", p_os: "İşletim sistemi", p_ip: "İnternet adresi (IP)", p_local: "Yerel adres", p_net: "Ağ", p_version: "Program sürümü", unknown: "Bilinmiyor",
  closeRemote: "Bağlantıyı kes", closeAsk: "Bu oturumun siteyle bağlantısı kesilsin mi? Yazışma burada kalır; bilgisayarda /remote yazarak ya da hurzeka -c ile yeniden bağlayabilirsin.",
  offline: "Bağlantı kesik", offNote: "Bu oturumun bilgisayarla bağlantısı yok; yazışmayı okuyabilirsin. Sürdürmek için o bilgisayarda aynı klasörde şunu çalıştır: hurzeka -c --remote", offHost: "Bu oturumun bilgisayarla bağlantısı yok; yazışmayı okuyabilirsin. Bilgisayarındaki uygulama açık: aynı klasörde sürdürebilirsin.", resume: "Sürdür", noHistory: "Bu oturumda henüz yazışma yok.",
  del: "Oturumu sil", deleteAsk: "Bu oturum ve yazışması siteden kalıcı olarak silinsin mi? Bilgisayarındaki dosyalara dokunulmaz.", deleted: "Bu oturum silindi.", keepNote: "Yazışma ve bu bilgiler, sen silene ya da hesabını kapatana kadar sunucuda saklanır.", s_off: "bağlantı kesik", closed: "Oturum kapandı. Bilgisayardaki program durmuş ya da bağlantısı kaldırılmış.", empty: "Oturum hazır. İlk isteğini yaz.",
  asked: "{n} sordu", ownerAsks: "Onayı oturumun sahibi verir.", readOnly: "Bu oturumu izliyorsun; yazma izni oturumun sahibinde.", sharedBy: "{n} bu oturumu “{t}” ekibiyle paylaştı.",
  p_auto: "Uygulamayla birlikte başlat", p_autoNote: "Hürzeka Code uygulaması açılınca bu oturum aynı klasörde kendiliğinden sürer ve uzaktan kullanıma hazır olur.",
  p_share: "Ekiple paylaş", p_shareNone: "Paylaşılmıyor", p_shareWrite: "Ekip üyeleri mesaj yazabilsin", p_shareNote: "Ekip üyeleri yazışmayı canlı izler. Yazma izni verirsen istek de gönderebilirler; istekler senin bilgisayarında, senin token'larınla çalışır. Onayları yine yalnızca sen verirsin; otomatik onay modunda yazılan istekler onaysız çalışır.", p_noTeam: "Paylaşmak için önce bir ekip kur.", p_teamLink: "Ekip sayfası",
  t_browserRun: "Tarayıcıda denendi", steps: "{n} adım",
  sm_edit: "{n} dosya düzenlendi", sm_new: "{n} dosya oluşturuldu", sm_run: "{n} komut çalıştırıldı", sm_read: "{n} dosya okundu", sm_list: "{n} klasör listelendi", sm_search: "{n} arama yapıldı", sm_web: "{n} web işlemi", sm_browser: "{n} tarayıcı adımı", sm_other: "{n} başka adım", ch_title: "{n} dosya değiştirildi", ch_undo: "Geri al", ch_undone: "Geri alındı", ch_more: "{n} tane daha göster", ch_less: "Daha az göster", ch_total: "Toplam", ch_new: "yeni", ch_wait: "onay bekliyor", bg_run: "{n} arka plan komutu çalışıyor",
  f_initOld: "Proje dosyası görevi için bu bilgisayardaki uygulamanın 0.16 ya da daha yeni olması gerekir. Sol alttaki \"Güncelle\" düğmesine bas, uygulama yeniden açılınca tekrar dene.",
  f_pick: "Çalışma klasörü", f_folder: "Dosya gezgininde aç", f_term: "Terminalde aç", f_editor: "VS Code'da aç", f_copy: "Yolu kopyala", f_here: "Bu klasörde yeni oturum", f_other: "Başka klasörde yeni oturum…", f_init: "Proje dosyasını oluştur ya da güncelle", f_note: "Her oturum tek klasörde çalışır; klasör oturum başlarken seçilir. Klasörün kökündeki HURZEKA.md proje dosyası her istekte okunur: proje kuralları, komutlar ve notlar orada durur.",
  m_edits: "Düzenlemeleri kabul et", m_plan: "Plan modu", d_ask: "Her dosya değişikliği ve komut için onay ister", d_edits: "Dosya değişiklikleri sorulmaz, komutlar sorulur", d_plan: "Yalnızca okur ve plan sunar, hiçbir şeyi değiştirmez", d_auto: "Hiçbir şey sorulmaz (dikkatli kullan)", modePick: "İzin modu", ef_label: "Düşünme", ef_fast: "Hızlı", ef_deep: "Derin", ef_fastNote: "Düşünme kapalı, yanıtlar daha çabuk", ef_deepNote: "Düşünme açık, zor işlerde daha iyi",
  ag_label: "Ajan", ag_none: "Ajansız", ag_note: "Ajan: kuralları, hazır istekleri ve araçları bu bilgisayarda tanımlı bir klasörden gelir",
  planReady: "Plan modundasın: hiçbir şey değiştirilmedi.", planGo: "Planı onayla ve başla", planGoMsg: "Planı onaylıyorum; uygulamaya başla.", tabChanges: "Değişiklikler", tabTerm: "Terminal", noChanges: "Bu oturumda henüz dosya değişikliği yok.", noCmds: "Bu oturumda henüz komut çalıştırılmadı.", termNote: "Hürzeka'nın bu oturumda çalıştırdığı komutlar", c_wait: "onay bekliyor", c_no: "reddedildi", oldClient: "Düzenleme ve plan modları programın 0.11 ve sonraki sürümlerinde çalışır.",
  at_label: "Dosyalar", at_dir: "klasör", at_root: "proje klasörü",
  q_other: "Diğer… kendi yanıtını yaz", q_answered: "Yanıtlandı", q_pick: "(Önerilen)",
  w_commit: "Commit et", w_pr: "PR aç", w_verify: "Doğrula",
  prMsg: "Bu oturumdaki değişiklikler için bir dal aç, commit'le, uzağa gönder ve pull request aç. Depo ya da uzak yoksa bunu söyle.",
  verifyMsg: "Yaptığın değişikliği doğrula: varsa testleri ve derlemeyi çalıştır, sonucu kısaca yaz. Çalışmayan bir şey varsa düzelt.",
  r_delete: "Bu komut dosya ya da kayıt siliyor. Geri alınamaz.", r_force: "Bu komut zorla yazıyor; yapılmış işi geri alınamaz biçimde değiştirebilir.", r_system: "Bu komut bilgisayarın ayarlarını ya da servislerini değiştiriyor.", r_outside: "Bu komut proje klasörünün dışına uzanıyor.",
  cmd_label: "Komutlar", cmd_custom: "Proje komutu", cmd_customNote: "Projenin .hurzeka/commands klasöründeki hazır istek", cmd_undo: "Son isteğin dosya değişikliklerini geri alır", cmd_commit: "Değişiklikleri kısa bir iletiyle işler", cmd_project: "Projeyi inceleyip HURZEKA.md dosyasını yazar ya da günceller",
  q_files: "Dosya değişikliği onayı", q_run: "Komut onayı", q_browser: "Tarayıcı onayı", q_ssh: "Uzak bilgisayarda komut onayı", warn: "Onayladığın komut o bilgisayarda senin yetkinle çalışır. Tanımadığın komutu onaylama.",
};
const en: typeof tr = {
  title: "Remote control", lead: "Drive a session you opened by typing /remote in hurzeka on your computer (or started with hurzeka --remote) from here, from your phone or another computer. Files and commands still run on that computer; you approve them here.",
  t_list_dir: "Listed", t_read_file: "Read", t_search: "Searched", t_write_file: "Wrote", t_edit_file: "Edited", t_run_command: "Ran", t_ssh: "SSH", t_browser: "Browser", t_output: "Output", t_web_search: "Searched the web", t_web_fetch: "Read page", t_memory: "Memory", t_command_output: "Background output", t_delegate: "Delegated",
  img_add: "Add image", img_remove: "Remove image", img_big: "The image could not be read or is too large.", undo: "Undo last request", undoAsk: "Undo the file changes of the last request? Commands that ran are not undone.", commit: "Commit", commitMsg: "Look at the git state (git status, git diff). Commit this session's changes with a short, descriptive message. Do not push. If there is no repository or nothing to commit, say so.",
  sch_title: "Scheduled jobs", sch_note: "Runs every day at this time, in this folder. The app must be open on that computer; if it is closed the job runs when it opens later that day.", sch_text: "What should be done? Example: run the tests and write the result to docs/LOG.md", sch_add: "Add", sch_del: "Delete", sch_none: "No scheduled job for this folder.", sch_time: "Time", sch_mode: "Approval mode",
  mem_title: "Lasting memory", mem_note: "Notes Hürzeka Code remembers in every session and on every computer. It writes here when you say \"remember this\"; you can edit them too. Do not put passwords or keys here.", mem_save: "Save", mem_saved: "Saved", mem_empty: "Example: Keep answers short. Use type hints in Python.", planWait: "Waiting for your approval", planStopped: "Stopped",
  none: "No sessions. Type /remote in a hurzeka session in your project folder, or run:", open: "Open", back: "Sessions", working: "Working", ready: "Ready", s_write: "writing…", s_call: "preparing a file or command…", s_run: "running…", s_work: "working…", s_ask: "Waiting for your approval", q_mcp: "Run this MCP tool?", q_mcpFile: "Start the MCP servers defined in the project's .mcp.json on that computer?", since: "Started {d}",
  runsThere: "Files and commands run on that computer.", ph: "What should be done?", send: "Send", stop: "Stop", thinking: "thinking…", yes: "Yes", no: "No", always: "Always in this session", reason: "If you say no, you can write what you want instead",
  a_yes: "Approved", a_no: "Declined", a_always: "Always approved in this session", a_auto: "Approved, switched to fully automatic",
  panel: "Session", p_title: "Session name", p_seen: "Last connected", p_id: "Session id", ctx: "Context used", ctxNote: "Share of the context window taken by the conversation sent to the model in the last step. Near the limit the program shortens older steps.", noUsage: "No token record for this session yet. Recording starts with program version 0.4.2.", close: "Close", p_session: "This session", p_state: "State", p_started: "Started", p_folder: "Folder", p_approvals: "Approvals", m_ask: "Ask", m_auto: "Fully automatic",
  askNote: "You are asked before file changes and commands. If you choose \"Always in this session\" on an approval card, that kind of action is not asked again in this session.", autoNote: "File changes and commands run without asking.",
  autoAsk: "In fully automatic mode the program changes files and runs commands on that computer with your rights, without asking you. Turn it on?",
  p_access: "Computer and access", p_name: "Computer", p_user: "User", p_os: "Operating system", p_ip: "Internet address (IP)", p_local: "Local address", p_net: "Network", p_version: "Program version", unknown: "Unknown",
  closeRemote: "Disconnect", closeAsk: "Disconnect this session from the site? The conversation stays here; reconnect by typing /remote on the computer or with hurzeka -c.",
  offline: "Disconnected", offNote: "This session is not connected to the computer; you can still read the conversation. To continue, run this in the same folder on that computer: hurzeka -c --remote", offHost: "This session is not connected to the computer; you can still read the conversation. The app on your computer is open: you can continue in the same folder.", resume: "Continue", noHistory: "No conversation in this session yet.",
  del: "Delete session", deleteAsk: "Permanently delete this session and its conversation from the site? Files on your computer are not touched.", deleted: "This session was deleted.", keepNote: "The conversation and these details are kept on the server until you delete them or close your account.", s_off: "disconnected", closed: "The session is closed. The program on the computer has stopped or its connection was removed.", empty: "The session is ready. Write your first request.",
  asked: "{n} asked", ownerAsks: "Only the session owner can approve.", readOnly: "You are watching this session; its owner has not allowed writing.", sharedBy: "{n} shared this session with the “{t}” team.",
  p_auto: "Start with the app", p_autoNote: "When the Hürzeka Code app opens, this session resumes in the same folder by itself and is ready for remote use.",
  p_share: "Share with a team", p_shareNone: "Not shared", p_shareWrite: "Team members can write messages", p_shareNote: "Team members watch the conversation live. If you allow writing they can also send requests; these run on your computer with your tokens. Only you can approve actions; in automatic approval mode their requests run without approval.", p_noTeam: "Create a team first to share.", p_teamLink: "Team page",
  t_browserRun: "Tested in the browser", steps: "{n} steps",
  sm_edit: "Edited {n} files", sm_new: "Created {n} files", sm_run: "Ran {n} commands", sm_read: "Read {n} files", sm_list: "Listed {n} folders", sm_search: "{n} searches", sm_web: "{n} web steps", sm_browser: "{n} browser steps", sm_other: "{n} other steps", ch_title: "{n} files changed", ch_undo: "Undo", ch_undone: "Undone", ch_more: "Show {n} more", ch_less: "Show fewer", ch_total: "Total", ch_new: "new", ch_wait: "waiting for approval", bg_run: "{n} background commands running",
  f_initOld: "The project file task needs version 0.16 or later of the app on this computer. Press \"Update\" at the bottom left and try again once the app has reopened.",
  f_pick: "Working folder", f_folder: "Open in file explorer", f_term: "Open in terminal", f_editor: "Open in VS Code", f_copy: "Copy path", f_here: "New session in this folder", f_other: "New session in another folder…", f_init: "Create or update the project file", f_note: "Each session works in one folder, chosen when the session starts. The HURZEKA.md project file in the folder root is read on every request: project rules, commands and notes live there.",
  m_edits: "Accept edits", m_plan: "Plan mode", d_ask: "Asks before every file change and command", d_edits: "File changes are not asked; commands are", d_plan: "Reads and proposes a plan, changes nothing", d_auto: "Nothing is asked (use with care)", modePick: "Permission mode", ef_label: "Thinking", ef_fast: "Fast", ef_deep: "Deep", ef_fastNote: "Thinking off, quicker replies", ef_deepNote: "Thinking on, better on hard tasks",
  ag_label: "Agent", ag_none: "No agent", ag_note: "Agent: its rules, ready-made requests and tools come from a folder set up on this computer",
  planReady: "You are in plan mode: nothing was changed.", planGo: "Approve the plan and start", planGoMsg: "I approve the plan; start working.", tabChanges: "Changes", tabTerm: "Terminal", noChanges: "No file changes in this session yet.", noCmds: "No commands have run in this session yet.", termNote: "Commands Hürzeka ran in this session", c_wait: "waiting for approval", c_no: "declined", oldClient: "Edit and plan modes need program version 0.11 or later.",
  at_label: "Files", at_dir: "folder", at_root: "project folder",
  q_other: "Other… write your own answer", q_answered: "Answered", q_pick: "(Recommended)",
  w_commit: "Commit", w_pr: "Open PR", w_verify: "Verify",
  prMsg: "Open a branch for this session's changes, commit them, push and open a pull request. If there is no repository or remote, say so.",
  verifyMsg: "Verify the change you made: run the tests and the build if there are any, and say briefly what came out. Fix anything that does not work.",
  r_delete: "This command deletes files or records. It cannot be undone.", r_force: "This command forces a change; it can overwrite work in a way that cannot be undone.", r_system: "This command changes the computer's settings or services.", r_outside: "This command reaches outside the project folder.",
  cmd_label: "Commands", cmd_custom: "Project command", cmd_customNote: "A ready-made request from the project's .hurzeka/commands folder", cmd_undo: "Undoes the file changes of the last request", cmd_commit: "Commits the changes with a short message", cmd_project: "Reads the project and writes or updates HURZEKA.md",
  q_files: "File change approval", q_run: "Command approval", q_browser: "Browser approval", q_ssh: "Remote command approval", warn: "A command you approve runs on that computer with your rights. Do not approve a command you do not recognise.",
};
export type Session = { id: string; name: string; cwd: string; os: string; since: number; busy: boolean; online?: boolean; seen?: number; host?: string | null; title?: string; color?: string; pinned?: boolean; group?: string; unread?: boolean; archived?: boolean; wait?: boolean; mode?: Mode; ip?: string; user?: string; version?: string; nets?: string[]; auto?: boolean; team?: string | null; write?: boolean; shared?: { by: string; team: string; tid: string; write: boolean } };
/** Açık Code oturumları; görünür sayfada birkaç saniyede bir yenilenir. on: false iken sorulmaz. */
export type Host = { headless?: boolean; home?: string; auto?: boolean; error?: string; errn?: number; id: string; name: string; os: string; version: string; autostart?: boolean | null; mcp?: string[]; has?: string[]; latest?: string; update?: boolean; self?: boolean };
/** Bilgisayardaki uygulamanın yeni sürümü çıktıysa haber verir; "Güncelle" uygulamaya indirip kurdurur. Eski sürümler kendini güncelleyemez: kurulum sayfasına yönlendirilir. */
export function UpdateNote({ h }: { h: Host }) {
  const { lang, err } = usePrefs(), [sent, setSent] = useState(false);
  if (!h.update) return null;
  const T = lang === "tr" ? { text: "Yeni sürüm: {v}", go: "Güncelle", sent: "Güncelleniyor…", get: "Yeni sürümü indir" } : { text: "New version: {v}", go: "Update", sent: "Updating…", get: "Get the new version" };
  return <span className="update-note" role="status">{T.text.replace("{v}", h.latest ?? "")} {sent ? <em>{T.sent}</em> : h.self ? <button type="button" className="btn primary" onClick={() => { setSent(true); window.setTimeout(() => setSent(false), 60_000); api(`/code/host/${h.id}/update`, "POST").catch(e => { setSent(false); alert(err(codeOf(e))); }); }}>{T.go}</button> : <a className="btn" href="/code">{T.get}</a>}</span>;
}
/** Kenar çubuğunda, hesap bölümünün üstünde duran güncelleme düğmesi: bağlı bilgisayarlardan birinde uygulamanın yeni sürümü varsa görünür.
 *  Code sekmesi kapalıyken liste elde yoktur; o zaman dakikada bir kendisi sorar. Güncelleme bitince uygulama yeni sürümle bağlanır ve düğme kaybolur. */
export function UpdateBar({ hosts, on }: { hosts: Host[]; on: boolean }) {
  const { lang, err } = usePrefs(), [own, setOwn] = useState<Host[]>([]), [sent, setSent] = useState<Record<string, number>>({}), have = hosts.length > 0;
  useEffect(() => {
    if (!on || have) return; let live = true, timer = 0;
    const tick = async () => { if (!document.hidden) try { const r = await api<{ hosts: Host[] }>("/code/remote"); if (live) setOwn(r.hosts); } catch { /* sessiz */ } if (live) timer = window.setTimeout(tick, 60_000); };
    void tick(); return () => { live = false; clearTimeout(timer); };
  }, [on, have]);
  const old = (have ? hosts : own).filter(h => h.update);
  if (!on || !old.length) return null;
  const T = lang === "tr" ? { text: "Yeni sürüm {v} hazır", go: "Güncelle", sent: "Güncelleniyor…", get: "İndir" } : { text: "Version {v} is ready", go: "Update", sent: "Updating…", get: "Download" };
  return <div className="update-bar" role="status">{old.map(h => { const busy = (sent[h.id] ?? 0) > Date.now(); return <div key={h.id}><span><strong>{T.text.replace("{v}", h.latest ?? "")}</strong><small>{h.name} · {h.version}</small></span>
    {h.self ? <button type="button" className="btn primary" disabled={busy} onClick={() => { setSent(x => ({ ...x, [h.id]: Date.now() + 90_000 })); window.setTimeout(() => setSent(x => ({ ...x })), 91_000); api(`/code/host/${h.id}/update`, "POST").catch(e => { setSent(x => ({ ...x, [h.id]: 0 })); alert(err(codeOf(e))); }); }}>{busy ? T.sent : T.go}</button> : <a className="btn" href="/code">{T.get}</a>}</div>; })}</div>;
}
/** Code oturumları (bağlı olsun olmasın) ve pencereli uygulaması açık bilgisayarlar; görünür sayfada birkaç saniyede bir yenilenir. on: false iken sorulmaz. */
export function useCode(on: boolean) {
  const [data, setData] = useState<{ sessions: Session[]; hosts: Host[]; context?: number }>();
  useEffect(() => {
    if (!on) return; let live = true, timer = 0;
    const tick = async () => { if (!document.hidden) try { const r = await api<{ sessions: Session[]; hosts: Host[]; context?: number }>("/code/remote"); if (live) setData(r); } catch { /* sayfa hatayı başka yerde gösterir */ } if (live) timer = window.setTimeout(tick, 3000); };
    void tick(); return () => { live = false; clearTimeout(timer); };
  }, [on]);
  return data;
}
export const useSessions = (on: boolean) => useCode(on)?.sessions;
/** Bağlantı kesik simgesi. */
export const Offline = ({ label }: { label: string }) => <svg className="off-icon" viewBox="0 0 24 24" role="img" aria-label={label}><title>{label}</title><path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 4.2-2.6M19 13a10 10 0 0 0-5-2.8M2 9a15 15 0 0 1 4.3-2.9M22 9a15 15 0 0 0-11.4-3.8M12 20h.01" /></svg>;
export const remoteTexts = (lang: string) => (lang === "tr" ? tr : en);
export type Mode = "ask" | "edits" | "plan" | "auto";
/** Düzenleme ve plan modlarını programın 0.11 ve sonrası bilir. */
const modern = (v?: string) => { const [a, b] = (v ?? "").split(".").map(Number); return a > 0 || b >= 11; };
type Plan = { intro?: string; steps: { text: string; state: "todo" | "doing" | "done" }[] };
type Quiz = { header?: string; question: string; multi?: boolean; options: { label: string; note?: string }[] };
type Wrap = { recap: string; ask?: string; actions?: { label: string; kind?: string }[] };
type Ev = { n: number; type: string; in?: number; out?: number; text?: string; id?: string; kind?: string; title?: string; value?: string; always?: boolean; risk?: string; by?: string };
export type Item = { by?: string; key: number; type: "user" | "text" | "tool" | "ask" | "result" | "notice" | "plan" | "wrap" | "quiz" | "jobs" | "undone"; text: string; id?: string; kind?: string; title?: string; always?: boolean; risk?: string; value?: string; detail?: string; plan?: Plan; wrap?: Wrap; quiz?: Quiz; reply?: string };

/** Olay akışını ekrandaki satırlara çevirir: art arda gelen metin parçaları tek yanıtta birleşir. */
function fold(items: Item[], evs: Ev[]) {
  const out = [...items];
  for (const e of evs) {
    const last = out[out.length - 1];
    if (e.type === "delta") { if (last?.type === "text") out[out.length - 1] = { ...last, text: last.text + (e.text ?? "") }; else out.push({ key: e.n, type: "text", text: e.text ?? "" }); }
    else if (e.type === "answered") { const i = out.findIndex(x => (x.type === "ask" || x.type === "quiz") && x.id === e.id); if (i >= 0) out[i] = { ...out[i], value: e.value, reply: e.text }; }
    // Çıktı, kendisini üreten araç satırına bağlanır; onayla çalışan işlerde (satır yok) ayrı bir satır olur.
    else if (e.type === "result") { if (last?.type === "tool" && last.detail === undefined) out[out.length - 1] = { ...last, detail: e.text ?? "" }; else out.push({ key: e.n, type: "result", text: e.text ?? "" }); }
    // Görev listesi yazışmada satır değildir; yazı kutusunun üstündeki kutuda en son hâli gösterilir.
    else if (e.type === "plan") { try { const p = JSON.parse(e.text ?? "") as Plan; if (Array.isArray(p.steps)) out.push({ key: e.n, type: "plan", text: "", plan: p }); } catch { /* bozuk liste gösterilmez */ } }
    // Çalışan arka plan komutlarının listesi ve geri alma işareti yazışmada satır değildir; kartlarda kullanılır.
    // İş sonu kutusu da yazışmada satır değildir; son hâli yazı kutusunun üstünde durur.
    // Soru kartı: yanıt gelene kadar bekleyen karar. Yanıt "answered" ile kartın üstüne yazılır.
    else if (e.type === "quiz") { try { const q = JSON.parse(e.text ?? "") as Quiz; if (q.question && q.options?.length) out.push({ key: e.n, type: "quiz", text: "", id: e.id, quiz: q }); } catch { /* bozuk soru gösterilmez */ } }
    else if (e.type === "wrap") { try { const w = JSON.parse(e.text ?? "") as Wrap; if (w.recap) out.push({ key: e.n, type: "wrap", text: "", wrap: w }); } catch { /* bozuk özet gösterilmez */ } }
    else if (e.type === "jobs" || e.type === "undone") out.push({ key: e.n, type: e.type, text: e.text ?? "" });
    else if (e.type === "user" || e.type === "tool" || e.type === "notice") out.push({ key: e.n, type: e.type, text: e.text ?? "", by: e.by });
    else if (e.type === "ask") out.push({ key: e.n, type: "ask", text: e.text ?? "", id: e.id, kind: e.kind, title: e.title, always: e.always, risk: e.risk });
  }
  return out;
}
/** Riskli onayın uyarı şeridi; programın bildirmediği bir tür gelirse şerit çıkmaz. */
const risky = (x: Item, c: typeof tr) => (x.risk ? (c as Record<string, string>)["r_" + x.risk] : "") ?? "";
const Diff = ({ text }: { text: string }) => <pre className="diff">{text.split("\n").map((l, i) => <span key={i} className={l.startsWith("+ ") ? "add" : l.startsWith("- ") ? "del" : ""}>{l}{"\n"}</span>)}</pre>;

/** Bir oturumun ekranı. onBack varsa Code sayfasındaki kutu görünümü; yoksa sohbet sayfasının ana alanı: sohbetle aynı düzen, aynı yazı kutusu. */

const Tick = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" /></svg>;
/** Araç satırı: tek satır, daraltılmış. Solda durum (dönen halka, bitince onay), çıktısı varsa tıklayınca açılır. */
function ToolRow({ text, detail, running, c }: { text: string; detail?: string; running: boolean; c: typeof tr }) {
  const [open, setOpen] = useState(false), cut = text.indexOf(" "), name = cut < 0 ? text : text.slice(0, cut), rest = cut < 0 ? "" : text.slice(cut + 1);
  const verb = (c as Record<string, string>)["t_" + name], diff = !!detail && (name === "edit_file" || name === "write_file"), lines = diff ? detail.split("\n") : [];
  return <div className={"tool-row" + (running ? " running" : "")}><button type="button" disabled={!detail} aria-expanded={detail ? open : undefined} onClick={() => setOpen(!open)}>
    {running ? <span className="spinner" aria-hidden="true" /> : <span className="done-mark"><Tick /></span>}{verb ? <><span>{verb}</span>{rest && <code>{rest}</code>}</> : <code>{text}</code>}{diff && <span className="counts"><b className="inc">+{lines.filter(l => l.startsWith("+ ")).length}</b>{lines.some(l => l.startsWith("- ")) && <b className="dec">−{lines.filter(l => l.startsWith("- ")).length}</b>}</span>}{detail && <svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>}</button>
    {open && detail && (diff ? <Diff text={detail} /> : <pre className="tool-detail">{detail}</pre>)}</div>;
}

/** Programın sürümü en az verilen sürüm mü? Yeni özellikler eski programda gösterilmez. */
export const atLeast = (v: string | undefined, major: number, minor: number) => { const [a, b] = (v ?? "").split(".").map(Number); return a > major || (a === major && b >= minor); };

/** Görseli en çok 1600 piksele küçültüp JPEG veri adresine çevirir; model için yeterli, gönderim için küçük. */
async function shrink(f: Blob): Promise<string> {
  const img = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(img.width, img.height)), cv = document.createElement("canvas");
  cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
  const g = cv.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
  const url = cv.toDataURL("image/jpeg", 0.85); if (url.length > 2_900_000) throw new Error("big"); return url;
}

/** Zamanlanmış işler: bu oturumun klasöründe her gün belirlenen saatte çalışır. */
type Job = { id: number; cwd: string; text: string; at: string; mode: string; last: string | null };
function Schedules({ s, c }: { s: Session; c: typeof tr }) {
  const [jobs, setJobs] = useState<Job[]>(), [at, setAt] = useState("09:00"), [text, setText] = useState(""), [mode, setMode] = useState("edits"), [error, setError] = useState(""), { err } = usePrefs();
  const load = () => void api<Job[]>("/code/schedules").then(setJobs, () => setJobs([]));
  useEffect(load, []);
  if (!jobs) return null;
  const here = jobs.filter(j => j.cwd === s.cwd);
  return <div className="schedules"><h3>{c.sch_title}</h3>{here.length ? <ul>{here.map(j => <li key={j.id}><span><strong>{j.at}</strong> {j.text}<small>{c[("m_" + j.mode) as "m_auto"]}{j.last ? " · " + j.last : ""}</small></span><button type="button" className="btn" onClick={() => void api("/code/schedules/" + j.id, "DELETE").then(load)}>{c.sch_del}</button></li>)}</ul> : <p className="small">{c.sch_none}</p>}
    <form onSubmit={e => { e.preventDefault(); setError(""); void api("/code/schedules", "POST", { sid: s.id, at, text, mode }).then(() => { setText(""); load(); }, x => setError(err(codeOf(x)))); }}>
      <textarea rows={2} value={text} maxLength={4000} placeholder={c.sch_text} aria-label={c.sch_text} onChange={e => setText(e.target.value)} required />
      <div className="cap"><input type="time" value={at} aria-label={c.sch_time} onChange={e => setAt(e.target.value)} required /><select value={mode} aria-label={c.sch_mode} onChange={e => setMode(e.target.value)}><option value="edits">{c.m_edits}</option><option value="auto">{c.m_auto}</option><option value="plan">{c.m_plan}</option></select><button className="btn" disabled={!text.trim()}>{c.sch_add}</button></div></form>
    {error && <p className="error" role="alert">{error}</p>}<p className="small">{c.sch_note}</p></div>;
}

/** Kalıcı hafıza: modelin oturumlar arasında taşıdığı notlar; üye görür ve düzenler. */
function Memory({ c }: { c: typeof tr }) {
  const [text, setText] = useState<string>(), [was, setWas] = useState(""), [max, setMax] = useState(6000), [note, setNote] = useState("");
  useEffect(() => { void api<{ text: string; max: number }>("/code/memory").then(r => { setText(r.text); setWas(r.text); setMax(r.max); }, () => setText("")); }, []);
  if (text === undefined) return null;
  return <div className="memory"><h3>{c.mem_title}</h3><textarea value={text} rows={6} maxLength={max} placeholder={c.mem_empty} aria-label={c.mem_title} onChange={e => { setText(e.target.value); setNote(""); }} />
    <div className="cap"><p className="small">{note || c.mem_note}</p><button type="button" className="btn" disabled={text === was} onClick={() => void api("/code/memory", "PUT", { text }).then(() => { setWas(text); setNote(c.mem_saved); }, () => setNote("!"))}>{c.mem_save}</button></div></div>;
}

const kind = (x: Item) => x.text.split(" ")[0];
const unseen = (x: Item) => x.type === "plan" || x.type === "jobs" || x.type === "undone" || (x.type === "notice" && /^[\d.,\s]+token$/.test(x.text));
const plus = (t: string) => t.split("\n").filter(l => l.startsWith("+ ")).length, minus = (t: string) => t.split("\n").filter(l => l.startsWith("- ")).length;
/** Yanıttaki metinler arasında kalan araç adımları (iki ve daha çok) tek özet satırında toplanır; tıklayınca adımlar açılır. */
function bundle(all: Item[]) {
  const parts = all.filter(x => !unseen(x)), out: (Item | Item[])[] = [];
  for (let i = 0; i < parts.length;) {
    let j = i, n = 0;
    while (j < parts.length && (parts[j].type === "tool" || (parts[j].type === "result" && j > i))) { if (parts[j].type === "tool") n++; j++; }
    if (n >= 2) { out.push(parts.slice(i, j)); i = j; } else out.push(parts[i++]);
  }
  return out;
}
/** "4 dosya düzenlendi, 3 komut çalıştırıldı +106 −3": adımların türlerine göre sayımı ve eklenen/silinen satırlar. */
function stepSummary(rows: Item[], c: typeof tr) {
  const edited = new Set<string>(), made = new Set<string>(), n: Record<string, number> = {}; let inc = 0, dec = 0;
  for (const x of rows) {
    if (x.type !== "tool") continue;
    const name = kind(x), rest = x.text.slice(name.length + 1).replace(/:\d+$/, "");
    if (name === "edit_file" || name === "write_file") { const d = x.detail ?? ""; inc += plus(d); dec += minus(d); if (name === "write_file" && d.split("\n").every(l => l.startsWith("+ ")) && !edited.has(rest)) made.add(rest); else { edited.add(rest); made.delete(rest); } }
    else { const k = name === "run_command" || name === "ssh" || name === "command_output" ? "run" : name === "read_file" ? "read" : name === "list_dir" ? "list" : name === "search" ? "search" : name === "web_search" || name === "web_fetch" ? "web" : name === "browser" ? "browser" : "other"; n[k] = (n[k] ?? 0) + 1; }
  }
  const say = (k: string, v: number) => v ? [(c as Record<string, string>)["sm_" + k].replace("{n}", String(v))] : [];
  return { text: [...say("edit", edited.size), ...say("new", made.size), ...say("run", n.run ?? 0), ...say("read", n.read ?? 0), ...say("list", n.list ?? 0), ...say("search", n.search ?? 0), ...say("web", n.web ?? 0), ...say("browser", n.browser ?? 0), ...say("other", n.other ?? 0)].join(", "), inc, dec };
}
function ToolGroup({ rows, running, c }: { rows: Item[]; running: boolean; c: typeof tr }) {
  const [open, setOpen] = useState(false), sum = stepSummary(rows, c), tools = rows.filter(x => x.type === "tool"), now = tools[tools.length - 1];
  const row = (x: Item, live: boolean) => x.type === "result" ? <ToolRow key={x.key} text="output" detail={x.text} running={false} c={c} /> : <ToolRow key={x.key} text={x.text} detail={x.detail} running={live} c={c} />;
  return <div className={"tool-row group" + (running ? " running" : "")}><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{running ? <span className="spinner" aria-hidden="true" /> : <span className="done-mark"><Tick /></span>}<span className="sum">{sum.text}</span>{(!!sum.inc || !!sum.dec) && <span className="counts"><b className="inc">+{sum.inc}</b>{!!sum.dec && <b className="dec">−{sum.dec}</b>}</span>}<svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></button>
    {open ? <div className="tool-group">{rows.map(x => row(x, running && x === now))}</div> : running && now ? <div className="tool-group now">{row(now, true)}</div> : null}</div>;
}

type Change = { file: string; inc: number; dec: number; fresh: boolean; wait: boolean; text: string };
/** Bir istekte değişen dosyalar: araç satırlarından ve onaylanan (ya da bekleyen) onay kartlarından derlenir. */
function changesOf(parts: Item[]) {
  const by = new Map<string, Change>();
  for (const x of parts) {
    const head = x.type === "ask" ? x.title ?? "" : x.type === "tool" ? x.text : "", name = head.split(" ")[0];
    if (name !== "edit_file" && name !== "write_file") continue;
    if (x.type === "ask" && x.value === "no") continue;
    const text = x.type === "ask" ? x.text : x.detail ?? "", file = head.slice(name.length + 1).replace(/:\d+$/, ""), old = by.get(file);
    if (!file) continue;
    by.set(file, { file, inc: (old?.inc ?? 0) + plus(text), dec: (old?.dec ?? 0) + minus(text), fresh: old ? old.fresh : name === "write_file" && !!text && text.split("\n").every(l => l.startsWith("+ ")), wait: x.type === "ask" && !x.value, text: (old ? old.text + "\n" : "") + text });
  }
  return [...by.values()];
}
/** İsteğin sonunda duran kart: değişen dosyalar, dosya başına eklenen/silinen satır, toplam ve (son istekte) geri alma. */
function ChangeCard({ files, undone, onUndo, c }: { files: Change[]; undone: boolean; onUndo?(): void; c: typeof tr }) {
  const [all, setAll] = useState(false), [open, setOpen] = useState(""), shown = all ? files : files.slice(0, 3), inc = files.reduce((n, f) => n + f.inc, 0), dec = files.reduce((n, f) => n + f.dec, 0);
  return <section className={"change-card" + (undone ? " undone" : "")} aria-label={c.ch_title.replace("{n}", String(files.length))}>
    <header><strong>{c.ch_title.replace("{n}", String(files.length))}</strong>{undone ? <em>{c.ch_undone}</em> : onUndo && <button type="button" onClick={onUndo}>{c.ch_undo}</button>}</header>
    <ul>{shown.map(f => <li key={f.file}><button type="button" aria-expanded={open === f.file} onClick={() => setOpen(open === f.file ? "" : f.file)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 8l-4 4 4 4M15 8l4 4-4 4" /></svg><code title={f.file}>{f.file.split(/[\\/]/).pop()}</code>{f.fresh && <em>{c.ch_new}</em>}{f.wait && <em>{c.ch_wait}</em>}<span className="counts"><b className="inc">+{f.inc}</b>{!!f.dec && <b className="dec">−{f.dec}</b>}</span></button>{open === f.file && <Diff text={f.text} />}</li>)}</ul>
    {files.length > 3 && <button type="button" className="more" onClick={() => setAll(!all)}>{all ? c.ch_less : c.ch_more.replace("{n}", String(files.length - 3))}</button>}
    <footer><span>{c.ch_total}</span><span className="counts"><b className="inc">+{inc}</b>{!!dec && <b className="dec">−{dec}</b>}</span></footer></section>;
}
/** Yazı kutusunun üstünde: çalışan arka plan komutları; tıklayınca komutlar görünür. */
function Jobs({ list, c }: { list: { id: string; command: string }[]; c: typeof tr }) {
  const [open, setOpen] = useState(false);
  return <div className="bg-jobs" role="status"><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><span className="spinner" aria-hidden="true" />{c.bg_run.replace("{n}", String(list.length))}<svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></button>{open && <ul>{list.map(j => <li key={j.id}><code>$ {j.command}</code></li>)}</ul>}</div>;
}

/** Görev listesi: yazı kutusunun üstünde sabit durur; daraltılınca süren adım tek satırda görünür. */
function PlanBox({ plan, state, c }: { plan: Plan; state: "run" | "ask" | "stop"; c: typeof tr }) {
  const [open, setOpen] = useState(true), done = plan.steps.filter(x => x.state === "done").length, now = plan.steps.find(x => x.state === "doing");
  const mark = (st: string) => st === "done" ? <span className="done-mark"><Tick /></span> : st !== "doing" ? <span className="ring" aria-hidden="true" /> : state === "run" ? <span className="spinner" aria-hidden="true" /> : <span className={"ring " + (state === "ask" ? "hold" : "cut")} aria-hidden="true" />;
  return <div className={"plan-box" + (open ? "" : " shut")} aria-live="polite"><button type="button" className="plan-head" aria-expanded={open} onClick={() => setOpen(!open)}>
    {open ? <span className="plan-intro">{state === "ask" ? c.planWait : state === "stop" && now ? c.planStopped : plan.intro || now?.text || c.working}</span> : <span className="plan-intro now">{now ? mark("doing") : null}{now?.text ?? plan.intro}</span>}
    <span className="plan-count">{done} / {plan.steps.length}</span><svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
    {open && <ul>{plan.steps.map((x, i) => <li key={i + x.text} className={x.state}>{mark(x.state)}<span>{x.text}</span></li>)}</ul>}</div>;
}

/** Soru kartı: modelin sorduğu karar. Önerilen seçenek başta, çoklu seçimde onay kutuları, en altta her zaman serbest metin. */
function QuizCard({ q, x, can, c, onAnswer }: { q: Quiz; x: Item; can: boolean; c: typeof tr; onAnswer(ask: string, value: string, text?: string): void }) {
  const [sel, setSel] = useState<number[]>([]), [own, setOwn] = useState(""), opts = q.options.slice(0, 4), multi = !!q.multi;
  // Serbest metin ve çoklu seçim aynı yoldan gider: seçilenlerin yazısı kullanıcının yanıtı olur.
  const sendOwn = () => { const t = own.trim() || sel.map(i => opts[i].label).join(", "); if (t) onAnswer(x.id!, "other", t); };
  return <div className={"r-quiz" + (x.value ? " done" : "")}>
    {q.header && <span className="q-chip">{q.header}</span>}
    <p className="q-ask">{q.question}</p>
    {x.value ? <p className="small ok-note">{x.reply || c.q_answered}</p> : !can ? <p className="small">{c.ownerAsks}</p> : <>
      <ul className="q-opts">{opts.map((o, i) => <li key={i + o.label}>
        {multi ? <label><input type="checkbox" checked={sel.includes(i)} onChange={e => setSel(s => e.target.checked ? [...s, i] : s.filter(v => v !== i))} /><span><strong>{o.label}</strong>{o.note && <small>{o.note}</small>}</span></label>
          : <button type="button" className="q-opt" onClick={() => onAnswer(x.id!, String(i + 1))}><strong>{o.label}{i === 0 ? " " + c.q_pick : ""}</strong>{o.note && <small>{o.note}</small>}</button>}</li>)}</ul>
      <div className="q-own"><input value={own} onChange={e => setOwn(e.target.value)} placeholder={c.q_other} aria-label={c.q_other} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); sendOwn(); } }} />
        <button type="button" className="btn primary" onClick={sendOwn}>{c.send}</button></div></>}</div>;
}

/** İş sonu kutusu: iş bitince görev listesinin yerini alır. Özet, varsa tek soru ve yanıt düğmeleri. */
function WrapBox({ w, mine, c, onPick }: { w: Wrap; mine: boolean; c: typeof tr; onPick(a: { label: string; kind?: string }): void }) {
  const acts = (w.actions ?? []).filter(a => a.label?.trim()).slice(0, 3);
  return <div className="wrap-box" aria-live="polite"><p className="wrap-recap">{w.recap}</p>
    {w.ask && <p className="wrap-ask">{w.ask}</p>}
    {mine && !!acts.length && <div className="acts">{acts.map((a, i) => <button type="button" key={i + a.label} className={"btn" + (i ? "" : " primary")} onClick={() => onPick(a)}>{a.label}</button>)}</div>}</div>;
}

/** Yazı kutusundaki izin modu seçici: hap düğme, her seçeneğin altında tek satır açıklama. */
function ModePick({ mode, all, c, onPick }: { mode: Mode; all: boolean; c: typeof tr; onPick(m: Mode): void }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLSpanElement>(null);
  useEffect(() => { if (!open) return; const out = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); }; addEventListener("pointerdown", out); addEventListener("keydown", key); return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", key); }; }, [open]);
  return <span className="mode-pick" ref={ref}><button type="button" className={"toggle mode-" + mode} aria-haspopup="menu" aria-expanded={open} aria-label={c.modePick + ": " + c[("m_" + mode) as "m_ask"]} title={c.modePick + " (Shift+Tab)"} onClick={() => setOpen(!open)}>{c[("m_" + mode) as "m_ask"]}<svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
    {open && <span className="mode-menu" role="menu">{(["ask", "edits", "plan", "auto"] as const).map(m => <button type="button" key={m} role="menuitemradio" aria-checked={m === mode} disabled={!all && (m === "edits" || m === "plan")} className={"mode-" + m} onClick={() => { setOpen(false); onPick(m); }}><strong>{c[("m_" + m) as "m_ask"]}</strong><small>{c[("d_" + m) as "d_ask"]}</small></button>)}{!all && <small className="mode-old">{c.oldClient}</small>}</span>}</span>;
}

/** Yazı kutusundaki çalışma klasörü: klasör adı görünür; menüsünden klasör bilgisayarda açılır, yeni oturum başlatılır, proje dosyası yazdırılır. */
function FolderPick({ s, c, onOpenWith, onNewHere, onNew, onInit }: { s: Session; c: typeof tr; onOpenWith?(name: "folder" | "terminal" | "editor"): void; onNewHere?(): void; onNew?(): void; onInit?(): void }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLSpanElement>(null), name = s.cwd.split(/[\\/]/).filter(Boolean).pop() || s.cwd;
  useEffect(() => { if (!open) return; const out = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); }; addEventListener("pointerdown", out); addEventListener("keydown", key); return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", key); }; }, [open]);
  const item = (label: string, f?: () => void) => f && <button type="button" role="menuitem" onClick={() => { setOpen(false); f(); }}>{label}</button>;
  return <span className="folder-pick" ref={ref}><button type="button" className="toggle" aria-haspopup="menu" aria-expanded={open} aria-label={c.f_pick + ": " + s.cwd} title={s.name + " · " + s.cwd} onClick={() => setOpen(!open)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h6l2 2h8v9H4z" /></svg><span>{name}</span><svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
    {open && <span className="folder-menu" role="menu"><span className="folder-path"><strong>{s.name}</strong>{s.cwd}</span>
      {item(c.f_folder, onOpenWith && (() => onOpenWith("folder")))}{item(c.f_term, onOpenWith && (() => onOpenWith("terminal")))}{item(c.f_editor, onOpenWith && (() => onOpenWith("editor")))}
      {item(c.f_copy, () => void navigator.clipboard?.writeText(s.cwd))}
      {(onNewHere || onNew) && <hr />}{item(c.f_here, onNewHere)}{item(c.f_other, onNew)}
      {onInit && <hr />}{item(c.f_init, onInit)}<small>{c.f_note}</small></span>}</span>;
}

export function View({ s, c, onBack, onMode, onResume, onUsage, onItems, onOpenWith, onNewHere, onNew }: { s: Session; c: typeof tr; onBack?(): void; onMode?(m: Mode): void; onResume?(): void; onUsage?(u: Usage[]): void; onItems?(x: Item[]): void; onOpenWith?(name: "folder" | "terminal" | "editor"): void; onNewHere?(): void; onNew?(): void }) {
  const used = useRef<Usage[]>([]);
  const { err, t: tt } = usePrefs(), [queue, setQueue] = useState<{ id: number; text: string; by: string }[]>([]), [items, setItems] = useState<Item[]>([]), [busy, setBusy] = useState(s.busy), [thinking, setThinking] = useState(false), [phase, setPhase] = useState(""), [online, setOnline] = useState(s.online !== false), [gone, setGone] = useState(false), [text, setText] = useState(""), [reason, setReason] = useState(""), [error, setError] = useState(""), [role, setRole] = useState<"owner" | "write" | "read">(s.shared ? (s.shared.write ? "write" : "read") : "owner"), [mode, setMode] = useState<Mode>(s.mode ?? "ask");
  // Düğme programın bildirdiği modu gösterir; 0.19.0 bildirmediği için orada bu tarayıcıdaki son seçim kullanılır.
  const [fast, setFast] = useState(() => localStorage.getItem("hz-fast-" + s.id) === "1");
  const [agent, setAgent] = useState(""), [agents, setAgents] = useState<string[]>([]), [agentCmds, setAgentCmds] = useState<string[]>([]);  // programın bildirdiği seçili ajan ve kurulu ajanlar
  useEffect(() => { onItems?.(items); }, [items]);
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (s.shared) setRole(s.shared.write ? "write" : "read"); }, [s.shared?.write]); // sahibi izni değiştirince liste yenilenir
  const closed = !online, mine = role === "owner", together = !!(s.shared || s.team);
  // Ortak oturumda her isteğin üstünde kimin sorduğu yazar; adı olmayan istek bilgisayarın başındaki oturum sahibinindir.
  const who = (x: Item) => together && (x.by || s.shared?.by) ? <small className="asked">{c.asked.replace("{n}", x.by || s.shared!.by)}</small> : null;
  useEffect(() => {
    let on = true, after = 0, timer = 0;
    const tick = async () => {
      try {
        const r = await api<{ events: Ev[]; busy: boolean; state?: string; online?: boolean; mode?: Mode; fast?: boolean | null; agent?: string; agents?: string[]; cmds?: string[]; role?: "owner" | "write" | "read"; queue?: { id: number; text: string; by: string }[] }>(`/code/remote/${s.id}/events?after=${after}`); if (!on) return; if (r.mode) { setMode(r.mode); onMode?.(r.mode); } if (typeof r.fast === "boolean") setFast(r.fast); if (typeof r.agent === "string") setAgent(r.agent); if (r.agents) setAgents(r.agents); if (r.cmds) setAgentCmds(r.cmds); if (r.role) setRole(r.role);
        if (r.events.length) { after = r.events[r.events.length - 1].n; setItems(x => fold(x, r.events));
          if (r.events.some(e => e.type === "user" || e.type === "usage")) { const u = [...used.current]; for (const e of r.events) { if (e.type === "user") u.push({ key: e.n, q: e.text ?? "", a: 0, b: 0, last: 0 }); else if (e.type === "usage" && u.length) { const l = u[u.length - 1]; u[u.length - 1] = { ...l, a: l.a + (e.in ?? 0), b: l.b + (e.out ?? 0), last: (e.in ?? 0) + (e.out ?? 0) }; } } used.current = u; onUsage?.(u.filter(x => x.a + x.b > 0)); } const lastKind = r.events.filter(e => e.type !== "busy" && e.type !== "idle").pop()?.type; if (lastKind) setThinking(lastKind === "think"); }
        setBusy(r.busy); setQueue(r.queue ?? []); setPhase(r.state ?? ""); setOnline(r.online !== false); timer = window.setTimeout(tick, 50);
      } catch (e) { if (!on) return; if (codeOf(e) === "not_found") { setGone(true); return setOnline(false); } timer = window.setTimeout(tick, 3000); }
    };
    void tick(); return () => { on = false; clearTimeout(timer); };
  }, [s.id]);
  // Yeni içerik gelince yalnızca zaten en alttaysa izlenir; yukarıyı okuyan kullanıcı yerinde kalır, düğmeyle iner.
  const list = useRef<HTMLDivElement>(null), stick = useRef(true), [away, setAway] = useState(false);
  useEffect(() => { if (stick.current) end.current?.scrollIntoView({ block: "end" }); }, [items, thinking, phase, busy]);
  useEffect(() => { const b = box.current; if (b && !onBack) { b.style.height = "auto"; b.style.height = Math.min(b.scrollHeight, 220) + "px"; } }, [text]);
  const send = async (body: object) => { setError(""); try { await api(`/code/remote/${s.id}/send`, "POST", body); return true; } catch (e) { setError(err(codeOf(e))); return false; } };
  const [pics, setPics] = useState<string[]>([]), pickPic = useRef<HTMLInputElement>(null);
  const addPics = (files: Iterable<File>) => { for (const f of files) if (f.type.startsWith("image/")) void shrink(f).then(u => setPics(p => (p.length < 4 ? [...p, u] : p)), () => setError(c.img_big)); };
  async function submit(e: FormEvent) { e.preventDefault(); const t = text.trim(); if (!t && !pics.length) return; stick.current = true; const waits = busy; if (await send({ type: "message", text: t, images: pics })) { setText(""); setPics([]); if (waits) setQueue(q => [...q, { id: -Date.now(), text: t, by: "" }]); else { setBusy(true); setPhase("think"); } } }
  const queued = !!queue.length && <ul className="queue" aria-label={tt("queued")}>{queue.map(q => <li key={q.id}><span><small>{tt("queued")}{q.by && " · " + q.by}</small>{q.text}</span>{role !== "read" && q.id > 0 && <button type="button" onClick={() => { setQueue(l => l.filter(x => x.id !== q.id)); void api(`/code/remote/${s.id}/queue/${q.id}`, "DELETE").catch(e => setError(err(codeOf(e)))); }} aria-label={tt("unqueue") + ": " + q.text.slice(0, 60)} title={tt("unqueue")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg></button>}</li>)}</ul>;
  const answer = (ask: string, value: string, text?: string) => { void send({ type: "answer", ask, value, text: text ?? (value === "no" ? reason : "") }); setReason(""); };
  const pickMode = (m: Mode) => { if (m === mode || (m === "auto" && !confirm(c.autoAsk))) return; setMode(m); void send({ type: "mode", value: m }); };
  const pickEffort = (f: boolean) => { if (f === fast) return; setFast(f); void send({ type: "effort", value: f ? "fast" : "deep" }).then(ok => { if (!ok) return setFast(!f); try { localStorage.setItem("hz-fast-" + s.id, f ? "1" : "0"); } catch { /* ignore */ } }); };
  const pickAgent = (a: string) => { if (a === agent) return; const was = agent; setAgent(a); void send({ type: "agent", text: a }).then(ok => { if (!ok) setAgent(was); }); };
  // Yazı kutusuna "/" yazılınca komut menüsü açılır: ok tuşlarıyla gezilir, Enter ya da Tab ile seçilir, Esc ile kapanır.
  const [cmdList, setCmdList] = useState<string[]>([]), [cmdAt, setCmdAt] = useState(0), [cmdHide, setCmdHide] = useState(false), cmdAsked = useRef(false);
  const typed = /^\/[^\s/\\.]*$/.test(text) ? text.slice(1).toLowerCase() : null;
  const cmdOpen = typed !== null && mine && !closed && !onBack && !cmdHide;
  useEffect(() => { setCmdHide(false); setCmdAt(0); }, [text]);
  useEffect(() => {  // projenin hazır komutları; klasör yoksa liste boş kalır
    if (!cmdOpen || cmdAsked.current) return;
    cmdAsked.current = true;
    void api<{ data: { items?: { name: string; dir: boolean }[] } }>(`/code/remote/${s.id}/rpc`, "POST", { method: "ls", args: { path: ".hurzeka/commands" } })
      .then(r => setCmdList((r.data.items ?? []).filter(x => !x.dir && x.name.endsWith(".md")).map(x => x.name.slice(0, -3)).slice(0, 40)), () => undefined);
  }, [cmdOpen, s.id]);
  const say = (t: string) => { const waits = busy; stick.current = true; void send({ type: "message", text: t }).then(ok => { if (ok && !waits) { setBusy(true); setPhase("think"); } }); };
  const cmds: { name: string; title: string; note: string; go(): void }[] = (!cmdOpen ? [] : [
    { name: "/sor", title: c.m_ask, note: c.d_ask, go: () => pickMode("ask") },
    ...(modern(s.version) ? [{ name: "/duzenle", title: c.m_edits, note: c.d_edits, go: () => pickMode("edits") },
      { name: "/plan", title: c.m_plan, note: c.d_plan, go: () => pickMode("plan") }] : []),
    { name: "/otomatik", title: c.m_auto, note: c.d_auto, go: () => pickMode("auto") },
    ...(atLeast(s.version, 0, 19) ? [{ name: "/hizli", title: c.ef_fast, note: c.ef_fastNote, go: () => pickEffort(true) },
      { name: "/derin", title: c.ef_deep, note: c.ef_deepNote, go: () => pickEffort(false) }] : []),
    ...(atLeast(s.version, 0, 14) && !busy ? [{ name: "/geri", title: c.undo, note: c.cmd_undo, go: () => { if (confirm(c.undoAsk)) void send({ type: "undo" }); } }] : []),
    { name: "/commit", title: c.commit, note: c.cmd_commit, go: () => say(c.commitMsg) },
    ...(atLeast(s.version, 0, 16) ? [{ name: "/proje", title: c.f_init, note: c.cmd_project, go: () => say("/proje") }] : []),
    // Hazır komut yalnızca kutuya yazılır: kullanıcı ardına kendi isteğini ekleyebilsin.
    ...cmdList.map(n => ({ name: "/" + n, title: c.cmd_custom, note: c.cmd_customNote, go: () => setText("/" + n + " ") })),
    // Seçili ajanın hazır istekleri; projede aynı adlı komut varsa o kullanılır.
    ...agentCmds.filter(n => !cmdList.includes(n)).map(n => ({ name: "/" + n, title: agent, note: c.ag_note, go: () => setText("/" + n + " ") })),
  ]).filter(x => x.name.slice(1).toLowerCase().startsWith(typed ?? ""));
  // "@" ile dosya seçme: yazılan yolun klasörü listelenir, klasör seçilince içine inilir, dosya seçilince yol kutuya yazılır.
  const [atList, setAtList] = useState<{ path: string; items: { name: string; dir: boolean }[] }>();
  const [atAt, setAtAt] = useState(0), [atHide, setAtHide] = useState(false), atBox = useRef<HTMLDivElement>(null);
  const atRaw = (() => { const i = text.lastIndexOf("@"); if (i < 0 || (i > 0 && !/\s/.test(text[i - 1]))) return null; const w = text.slice(i + 1); return /\s/.test(w) ? null : { i, w }; })();
  const atOpen = atRaw !== null && mine && !closed && !onBack && !atHide;
  const atPath = atRaw ? atRaw.w.slice(0, atRaw.w.lastIndexOf("/") + 1) : "";
  const atFrag = atRaw ? atRaw.w.slice(atPath.length).toLowerCase() : "";
  useEffect(() => { setAtHide(false); setAtAt(0); }, [text]);
  useEffect(() => {
    if (!atOpen || atList?.path === atPath) return;
    let off = false;
    const done = (items: { name: string; dir: boolean }[]) => { if (!off) setAtList({ path: atPath, items }); };
    void api<{ data: { items?: { name: string; dir: boolean }[] } }>(`/code/remote/${s.id}/rpc`, "POST", { method: "ls", args: { path: atPath || "." } })
      .then(r => done(r.data.items ?? []), () => done([]));  // klasör yoksa liste boş kalır
    return () => { off = true; };
  }, [atOpen, atPath, atList?.path, s.id]);
  const files = !atOpen || atList?.path !== atPath ? [] : atList.items
    .filter(f => f.name.toLowerCase().startsWith(atFrag))
    .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)).slice(0, 50);
  const atNow = Math.min(atAt, files.length - 1);
  useEffect(() => { atBox.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" }); }, [atNow, files.length]);
  // Klasör seçilince yol "/" ile biter ve içi listelenir; dosya seçilince ardına boşluk konur.
  const pickFile = (f: { name: string; dir: boolean }) => { setText(text.slice(0, atRaw?.i ?? 0) + "@" + atPath + f.name + (f.dir ? "/" : " ")); setAtAt(0); box.current?.focus(); };
  const cmdNow = Math.min(cmdAt, cmds.length - 1);
  const cmdBox = useRef<HTMLDivElement>(null);
  useEffect(() => { cmdBox.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" }); }, [cmdNow, cmds.length]);
  const runCmd = (x: { go(): void }) => { setText(""); setCmdAt(0); x.go(); box.current?.focus(); };
  const enter = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (files.length) {  // dosya menüsü açıkken ok tuşları ve Enter menüye aittir
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); return setAtAt(i => (Math.min(i, files.length - 1) + (e.key === "ArrowDown" ? 1 : files.length - 1)) % files.length); }
      if (e.key === "Escape") { e.preventDefault(); return setAtHide(true); }
      if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); return pickFile(files[atNow]); }
    }
    if (cmds.length) {  // menü açıkken ok tuşları ve Enter menüye aittir
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); return setCmdAt(i => (Math.min(i, cmds.length - 1) + (e.key === "ArrowDown" ? 1 : cmds.length - 1)) % cmds.length); }
      if (e.key === "Escape") { e.preventDefault(); return setCmdHide(true); }
      if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); return runCmd(cmds[cmdNow]); }
    }
    if (e.key === "Tab" && e.shiftKey && mine && !closed && !onBack) { e.preventDefault(); const l: Mode[] = modern(s.version) ? ["ask", "edits", "plan"] : ["ask"]; pickMode(l[(l.indexOf(mode) + 1) % l.length]); } if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } 
  };
  const part = (x: Item) => unseen(x) ? null : x.type === "text" ? <div key={x.key} className="r-text md"><Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeHighlight, { detect: false }]]} components={{ pre: Pre }}>{x.text}</Markdown></div>
    : x.type === "tool" ? <ToolRow key={x.key} text={x.text} detail={x.detail} running={busy && !closed && x === items[items.length - 1]} c={c} /> : x.type === "result" ? <ToolRow key={x.key} text="output" detail={x.text} running={false} c={c} /> : x.type === "quiz" ? <QuizCard key={x.key} q={x.quiz!} x={x} can={mine && !closed} c={c} onAnswer={answer} />
    : x.type === "notice" ? (/^[\d.,\s]+token$/.test(x.text) ? null : <p key={x.key} className="small">{x.text}</p>)
    : <div key={x.key} className={"r-ask" + (x.value ? " done" : "")}><strong>{x.kind === "run" ? c.q_run : x.kind === "browser" ? c.q_browser : x.kind?.startsWith("ssh") ? c.q_ssh : x.kind === "mcp-config" ? c.q_mcpFile : x.kind?.startsWith("mcp") ? c.q_mcp : c.q_files}</strong><code>{x.title}</code><Diff text={x.text} />{risky(x, c) && <p className="risk-strip">{risky(x, c)}</p>}
      {x.value ? <p className={"small " + (x.value === "no" ? "" : "ok-note")}>{c[("a_" + x.value) as "a_yes" | "a_no" | "a_always" | "a_auto"]}</p> : closed ? null : !mine ? <p className="small">{c.ownerAsks}</p> : <>{(x.kind === "run" || x.kind?.startsWith("ssh")) && <p className="small">{c.warn}</p>}<input value={reason} onChange={e => setReason(e.target.value)} placeholder={c.reason} aria-label={c.reason} />
        <div className="acts"><button className="btn primary" onClick={() => answer(x.id!, "yes")}>{c.yes}</button><button className="btn" onClick={() => answer(x.id!, "no")}>{c.no}</button>{x.always && !x.risk && <><button className="btn" onClick={() => answer(x.id!, "always")}>{c.always}</button><button className="btn" onClick={() => { if (confirm(c.autoAsk)) answer(x.id!, "auto"); }}>{c.m_auto}</button></>}</div></>}</div>;
  // Çalışırken hep bir gösterge durur: ne yaptığı ve kaç saniyedir sürdüğü. Onay beklerken soru kartı yeter.
  const said = items.filter(x => x.type !== "notice" && x.type !== "plan").pop();
  const tail = items[items.length - 1], asking = phase === "ask" || ((tail?.type === "ask" || tail?.type === "quiz") && !tail.value), live = busy && !closed && !asking;
  // Görev listesi yalnızca son istekten sonra geldiyse ve bitmediyse (ya da iş sürüyorsa) gösterilir.
  const wrapAt = items.map(x => x.type).lastIndexOf("wrap"), wrap = wrapAt > items.map(x => x.type).lastIndexOf("user") ? items[wrapAt].wrap : undefined;
  // Kutudaki düğme: hazır eylemler işi başlatır, düz yanıt ise düğmenin yazısını kullanıcının yanıtı olarak gönderir.
  const wrapPick = (a: { label: string; kind?: string }) => say(a.kind === "commit" ? c.commitMsg : a.kind === "pr" ? c.prMsg : a.kind === "verify" ? c.verifyMsg : a.label);
  const planAt = items.map(x => x.type).lastIndexOf("plan"), plan = planAt > items.map(x => x.type).lastIndexOf("user") ? items[planAt].plan : undefined, planOn = plan && (busy || plan.steps.some(x => x.state !== "done"));
  const doing = phase === "think" ? c.thinking : phase === "write" ? c.s_write : phase === "call" ? c.s_call : phase === "run" ? c.s_run : thinking ? c.thinking : c.s_work;
  if (!onBack) {
    // Sohbetteki gibi: kullanıcının yazdığı balon, ardından gelen her şey tek yanıt bloğu.
    const turns: { key: number; user?: Item; parts: Item[] }[] = [];
    for (const x of items) { if (x.type === "user") turns.push({ key: x.key, user: x, parts: [] }); else if (turns.length && !turns[turns.length - 1].user) turns[turns.length - 1].parts.push(x); else turns.push({ key: x.key, parts: [x] }); }
    // İstek başına değişiklik kartı; "undone" işareti kendinden önceki, geri alınmamış son kartı kapatır. Geri alma düğmesi yalnızca son açık kartta durur.
    const lastSeen = [...items].reverse().find(x => !unseen(x)), cards: ({ files: Change[]; undone: boolean } | undefined)[] = turns.map(() => undefined);
    turns.forEach((g, gi) => {
      if (g.user) return; let seg: Item[] = [];
      for (const x of g.parts) {
        if (x.type !== "undone") { seg.push(x); continue; }
        const files = changesOf(seg); seg = [];
        if (files.length) cards[gi] = { files, undone: true };
        else for (let k = gi - 1; k >= 0; k--) { const cd = cards[k]; if (cd && !cd.undone) { cd.undone = true; break; } }
      }
      const files = changesOf(seg); if (files.length && !cards[gi]) cards[gi] = { files, undone: false };
    });
    let undoAt = -1; cards.forEach((cd, k) => { if (cd && !cd.undone) undoAt = k; });
    const jobsAt = items.map(x => x.type).lastIndexOf("jobs"); let jobs: { id: string; command: string }[] = [];
    if (jobsAt >= 0 && !closed) try { const j = JSON.parse(items[jobsAt].text) as unknown; if (Array.isArray(j)) jobs = j as typeof jobs; } catch { /* bozuk liste gösterilmez */ }
    return <>
      <div className="list" ref={list} onScroll={e => { const l = e.currentTarget, gap = l.scrollHeight - l.scrollTop - l.clientHeight; stick.current = gap < 60; setAway(gap > 240); }}><div className="col code-col" aria-live="polite" aria-busy={busy}>
        {!items.length && <p className="small">{closed ? c.noHistory : c.empty}</p>}
        {turns.map((g, gi) => g.user ? <article key={g.key} id={"code-turn-" + g.key} className="user">{who(g.user)}<div className="bubble">{g.user.text}</div></article> : <article key={g.key} className="assistant">{bundle(g.parts).map(x => Array.isArray(x) ? <ToolGroup key={x[0].key} rows={x} running={busy && !closed && x[x.length - 1] === lastSeen} c={c} /> : part(x))}{cards[gi] && (gi < turns.length - 1 || !busy || closed) && <ChangeCard files={cards[gi].files} undone={cards[gi].undone} onUndo={gi === undoAt && mine && !closed && !busy && atLeast(s.version, 0, 14) ? () => { if (confirm(c.undoAsk)) void send({ type: "undo" }); } : undefined} c={c} />}</article>)}
        {live && <p className="wait"><Thinking key={doing} label={doing} /></p>}<div ref={end} /></div></div>
      {away && <div className="to-end"><button type="button" className="to-bottom" aria-label={tt("toBottom")} title={tt("toBottom")} onClick={() => { stick.current = true; setAway(false); list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" /></svg></button></div>}
      <form className={"composer mode-" + mode} onSubmit={submit}>{error && <p className="error" role="alert">{error}</p>}
        {closed && <p className="code-off" role="status"><Offline label={c.offline} /><span>{gone ? c.deleted : s.host ? c.offHost : c.offNote}</span>{!gone && s.host && onResume && <button type="button" className="btn primary" onClick={onResume}>{c.resume}</button>}</p>}
        {s.shared && <p className="small" role="status">{c.sharedBy.replace("{n}", s.shared.by).replace("{t}", s.shared.team)}{role === "read" && " " + c.readOnly}</p>}
        {planOn ? <PlanBox plan={plan} state={asking ? "ask" : busy && !closed ? "run" : "stop"} c={c} /> : wrap && !busy && !closed ? <WrapBox w={wrap} mine={mine} c={c} onPick={wrapPick} /> : null}
        {mode === "plan" && mine && !busy && !closed && said?.type === "text" && <div className="plan-ok" role="status"><span>{c.planReady}</span><button type="button" className="btn primary" onClick={() => { setMode("ask"); void send({ type: "mode", value: "ask" }).then(ok => { if (ok) { setBusy(true); setPhase("think"); void send({ type: "message", text: c.planGoMsg }); } }); }}>{c.planGo}</button></div>}
        {!!jobs.length && <Jobs list={jobs} c={c} />}{queued}{!!pics.length && <div className="pics">{pics.map((u, i) => <span key={i}><img src={u} alt="" /><button type="button" aria-label={c.img_remove} title={c.img_remove} onClick={() => setPics(p => p.filter((_, k) => k !== i))}>×</button></span>)}</div>}
        {!!files.length && <div className="cmd-menu" ref={atBox} role="listbox" aria-label={c.at_label}>{files.map((f, i) => <button type="button" key={f.name} role="option" aria-selected={i === atNow} className={i === atNow ? "on" : undefined} onMouseEnter={() => setAtAt(i)} onClick={() => pickFile(f)}><code>{f.name}{f.dir ? "/" : ""}</code><small>{atPath || c.at_root}{f.dir ? " · " + c.at_dir : ""}</small></button>)}</div>}
        {!!cmds.length && <div className="cmd-menu" ref={cmdBox} role="listbox" aria-label={c.cmd_label}>{cmds.map((x, i) => <button type="button" key={x.name} role="option" aria-selected={i === cmdNow} className={i === cmdNow ? "on" : undefined} onMouseEnter={() => setCmdAt(i)} onClick={() => runCmd(x)}><code>{x.name}</code><span>{x.title}</span><small>{x.note}</small></button>)}</div>}
        <textarea ref={box} rows={1} value={text} maxLength={20000} onPaste={e => { const f = [...e.clipboardData.files]; if (f.some(x => x.type.startsWith("image/")) && atLeast(s.version, 0, 14)) { e.preventDefault(); addPics(f); } }} onChange={e => setText(e.target.value)} placeholder={closed ? c.offline : role === "read" ? c.readOnly : c.ph} aria-label={c.ph} disabled={closed || role === "read"} onKeyDown={enter} />
        <div className="tools">{!closed && role !== "read" && atLeast(s.version, 0, 14) && <><input ref={pickPic} type="file" accept="image/*" multiple hidden onChange={e => { addPics(e.target.files ?? []); e.target.value = ""; }} /><button type="button" className="toggle icon" aria-label={c.img_add} title={c.img_add} onClick={() => pickPic.current?.click()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM4 16l4.500-4.500 4 4 2.500-2.500 5 5M15.500 9h.01" /></svg></button></>}{!closed && role !== "read" && <ComposerTools micOnly onError={e => setError(err(codeOf(e)))} onText={x => { setText(v => (v.trim() ? v.trimEnd() + " " : "") + x); box.current?.focus(); }} />}{mine && !closed && <ModePick mode={mode} all={modern(s.version)} c={c} onPick={pickMode} />}{mine && !closed && atLeast(s.version, 0, 19) && <button type="button" className={"toggle" + (fast ? " on" : "")} onClick={() => pickEffort(!fast)} title={c.ef_label + ": " + (fast ? c.ef_fastNote : c.ef_deepNote)} aria-label={c.ef_label + ": " + (fast ? c.ef_fast : c.ef_deep)}>{fast ? c.ef_fast : c.ef_deep}</button>}{mine && !closed && agents.length > 0 && <select className="toggle" value={agent} onChange={e => pickAgent(e.target.value)} title={c.ag_note} aria-label={c.ag_label}><option value="">{c.ag_none}</option>{agents.map(a => <option key={a} value={a}>{a}</option>)}</select>}<FolderPick s={s} c={c} onOpenWith={mine ? onOpenWith : undefined} onNewHere={mine ? onNewHere : undefined} onNew={mine ? onNew : undefined} onInit={mine && !closed ? () => { if (!atLeast(s.version, 0, 16)) return alert(c.f_initOld); const waits = busy; void send({ type: "message", text: "/proje" }).then(ok => { if (ok && !waits) { setBusy(true); setPhase("think"); } }); } : undefined} /><span className="grow" />
          {busy && !closed && role !== "read" && <button type="button" className="send stop" onClick={() => void send({ type: "stop" })} aria-label={c.stop} title={c.stop}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7.5" y="7.5" width="9" height="9" rx="1.5" fill="currentColor" /></svg></button>}
          {busy && !closed && role !== "read" && !text.trim() && !pics.length ? null : <button className="send" disabled={closed || role === "read" || (!text.trim() && !pics.length)} aria-label={busy ? tt("queueSend") : c.send} title={busy ? tt("queueSend") : c.send}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg></button>}</div></form>
      <p className="disclaimer" role="status">{closed ? c.offline : busy ? (asking ? c.s_ask : c.working) : c.ready} · {c.runsThere}</p></>;
  }
  return <div className="remote">
    <div className="remote-top"><button className="btn" onClick={onBack}>← {c.back}</button><span><strong>{s.name}</strong><small>{s.cwd}</small></span><span className={"state" + (busy ? " on" : "")} role="status">{closed ? "" : busy ? c.working : c.ready}</span></div>
    <div className="remote-log" aria-live="polite">{!items.length && !closed && <p className="small">{c.empty}</p>}
      {items.map(x => x.type === "user" ? <p key={x.key} className="r-user">{who(x)}{x.text}</p> : part(x))}
      {live && <p className="small">{doing}</p>}{closed && <p className="error" role="alert">{c.closed}</p>}<div ref={end} /></div>
    {error && <p className="error" role="alert">{error}</p>}
    {planOn ? <PlanBox plan={plan} state={asking ? "ask" : busy && !closed ? "run" : "stop"} c={c} /> : wrap && !busy && !closed ? <WrapBox w={wrap} mine={mine} c={c} onPick={wrapPick} /> : null}
    {queued}{!closed && role !== "read" && <form className="remote-form" onSubmit={submit}><textarea rows={2} value={text} onChange={e => setText(e.target.value)} placeholder={c.ph} aria-label={c.ph} onKeyDown={enter} />
      {busy && <button type="button" className="btn" onClick={() => void send({ type: "stop" })}>{c.stop}</button>}{(!busy || !!text.trim()) && <button className="btn primary" disabled={!text.trim()}>{busy ? tt("queueSend") : c.send}</button>}</form>}
  </div>;
}

/** "eth0 192.168.1.23/24" satırından arayüz, adres ve ağ kimliği (IPv4'te adres ile maskenin kesişimi). */
function net(line: string) {
  const cut = line.lastIndexOf(" "), name = line.slice(0, Math.max(cut, 0)) || line, cidr = cut < 0 ? "" : line.slice(cut + 1), [ip, bits = ""] = cidr.split("/"), p = ip.split(".").map(Number), n = Number(bits);
  if (p.length !== 4 || p.some(x => !(x >= 0 && x <= 255)) || !(n >= 0 && n <= 32)) return { name, ip, id: cidr };
  const v = ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0, m = n ? (~0 << (32 - n)) >>> 0 : 0, id = (v & m) >>> 0;
  return { name, ip, id: [id >>> 24, (id >>> 16) & 255, (id >>> 8) & 255, id & 255].join(".") + "/" + n };
}
/** Code oturumunun sağ paneli: oturum bilgisi, onay modu, bilgisayarın erişim bilgileri. Sohbetteki panelle aynı kabuk. */
type PanelTab = ToolTab | "tokens" | "conf";
const PANEL_TABS = [...TOOL_TABS, "tokens", "conf"] as string[];
/** Panelde açık duran sekmeler; "+" ile eklenir, × ile kapanır. */
const savedTabs = (): PanelTab[] => { try { const v = JSON.parse(localStorage.getItem("hz-code-tabs") ?? "[]") as PanelTab[]; return Array.isArray(v) ? v.filter(x => PANEL_TABS.includes(x)) : []; } catch { return []; } };
const savedTab = (): PanelTab => { try { const v = localStorage.getItem("hz-code-tab") as PanelTab | null; return v && ([...TOOL_TABS, "tokens", "conf"] as string[]).includes(v) ? v : "status"; } catch { return "status"; } };
export type Usage = { key: number; q: string; a: number; b: number; last: number };
/** Code oturumunun sağ paneli, sohbetteki panelle aynı kabuk: Token sekmesi (kullanım) ve Ayarlar sekmesi (ad, onay modu, bilgisayar ve erişim). */
export function Panel({ s, c, live, usage, items, context, onClose, onResume, onDeleted }: { s: Session; c: typeof tr; live?: Mode; usage: Usage[]; items: Item[]; context: number; onClose(): void; onResume?(): void; onDeleted(): void }) {
  // Mod oturumun olay akışından canlı gelir; tıklanan değer program onaylayana kadar (en çok 4 sn) öne alınır.
  const off = s.online === false;
  const { lang, err, t } = usePrefs(), { user } = useSession(), real = live ?? s.mode ?? "ask", [want, setWant] = useState<Mode>(), [error, setError] = useState(""), [copied, setCopied] = useState(false), mode = want ?? real, [tab, setTabState] = useState<PanelTab>(savedTab), [tabs, setTabs] = useState<PanelTab[]>(() => { const l = savedTabs(), v = savedTab(); return l.includes(v) ? l : [...l, v]; }), guest = !!s.shared, k = useToolTexts(), [menu, setMenu] = useState(false), pick0 = useRef<HTMLDivElement>(null);
  const keepTabs = (l: PanelTab[]) => { try { localStorage.setItem("hz-code-tabs", JSON.stringify(l)); } catch { /* depolama kapalı */ } return l; };
  const setTab = (v: PanelTab) => { setTabState(v); setTabs(l => (l.includes(v) ? l : keepTabs([...l, v]))); setMenu(false); try { localStorage.setItem("hz-code-tab", v); } catch { /* depolama kapalı */ } };
  // Son sekme de kapanınca panel kapanır; yeniden açıldığında Durum sekmesiyle gelir.
  const shut = (v: PanelTab) => { const i = tabs.indexOf(v), l = tabs.filter(x => x !== v); if (!l.length) { keepTabs(["status"]); setTabs(["status"]); setTab("status"); return onClose(); } setTabs(keepTabs(l)); if (v === tab) setTab(l[Math.min(i, l.length - 1)]); };
  useEffect(() => { document.querySelector(".tool-tab.on")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [tab, tabs.length]);
  const tabIcon = (v: PanelTab) => v === "tokens" || v === "conf" ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d={v === "tokens" ? "M5 19V10M12 19V5M19 19v-6" : "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4"} /></svg> : <ToolIcon k={v} />;
  useEffect(() => { const on = (e: Event) => setTab((e as CustomEvent<PanelTab>).detail); window.addEventListener("hz-code-tab", on); return () => window.removeEventListener("hz-code-tab", on); }, []);
  useEffect(() => { if (!menu) return; const out = (e: PointerEvent) => { if (!pick0.current?.contains(e.target as Node)) setMenu(false); }; document.addEventListener("pointerdown", out); return () => document.removeEventListener("pointerdown", out); }, [menu]);
  const usable = { online: !off, owner: !guest, fresh: atLeast(s.version, 0, 17) }, live17 = usable.online && usable.owner && usable.fresh, label = (v: PanelTab) => v === "tokens" ? t("tabTokens") : v === "conf" ? t("tabConf") : k[v];
  // Değişiklikler ve komutlar yazışmadaki onay kartlarından ve araç satırlarından derlenir.
  const changes: { key: number; file: string; text: string; state: string }[] = [], cmds: { key: number; cmd: string; out?: string; state: string }[] = [];
  items.forEach((x, i) => {
    const next = items[i + 1], name = (x.type === "ask" ? x.title ?? "" : x.text).split(" ")[0], rest = (x.type === "ask" ? x.title ?? "" : x.text).slice(name.length + 1), state = x.type === "ask" ? (!x.value ? "wait" : x.value === "no" ? "no" : "ok") : "ok";
    if (x.type !== "ask" && x.type !== "tool") return;
    if (name === "edit_file" || name === "write_file") { const text = x.type === "ask" ? x.text : x.detail ?? ""; if (text) changes.push({ key: x.key, file: rest.replace(/:\d+$/, ""), text, state }); }
    else if (name === "run_command" || name === "ssh") cmds.push({ key: x.key, cmd: x.type === "ask" ? x.text.replace(/^\$ /, "") : rest, out: x.type === "ask" ? (next?.type === "result" ? next.text : undefined) : x.detail, state });
  });
  const count = (text: string, sign: string) => text.split("\n").filter(l => l.startsWith(sign + " ")).length;
  const [teams, setTeams] = useState<{ id: string; name: string }[]>(), [auto, setAuto] = useState(!!s.auto), [share, setShare] = useState({ team: s.team ?? "", write: !!s.write });
  useEffect(() => { setAuto(!!s.auto); setShare({ team: s.team ?? "", write: !!s.write }); }, [s.id, s.auto, s.team, s.write]);
  useEffect(() => { if (!guest) api<{ teams: { id: string; name: string }[] }>("/teams").then(r => setTeams(r.teams), () => setTeams([])); }, [guest]);
  const putAuto = (on: boolean) => { setAuto(on); setError(""); api(`/code/remote/${s.id}/auto`, "POST", { on }).catch(e => { setAuto(!on); setError(err(codeOf(e))); }); };
  const putShare = (v: { team: string; write: boolean }) => { const old = share; setShare(v); setError(""); api(`/code/remote/${s.id}/share`, "POST", { team: v.team || null, write: v.write }).catch(e => { setShare(old); setError(err(codeOf(e))); }); };
  const shown = s.title || s.cwd.split(/[\\/]/).filter(Boolean).pop() || s.name, [name, setName] = useState(shown);
  useEffect(() => { setName(shown); }, [s.id, shown]);
  useEffect(() => { if (!want) return; if (want === real) return setWant(undefined); const t = window.setTimeout(() => setWant(undefined), 4000); return () => clearTimeout(t); }, [want, real]);
  const send = (body: object) => { setError(""); return api(`/code/remote/${s.id}/send`, "POST", body).then(() => true, e => { setError(err(codeOf(e))); return false; }); };
  const pick = (v: Mode) => { if (v === mode || (v === "auto" && !confirm(c.autoAsk))) return; setWant(v); void send({ type: "mode", value: v }).then(ok => { if (!ok) setWant(undefined); }); };
  const rename = () => { const v = name.trim(); if (!v || v === shown) return setName(shown); setError(""); api(`/code/remote/${s.id}/title`, "POST", { title: v }).catch(e => { setError(err(codeOf(e))); setName(shown); }); };
  const Pair = ({ k, v }: { k: string; v?: string }) => <div><dt title={k}>{k}</dt><dd title={v || c.unknown}>{v || c.unknown}</dd></div>;
  const num = (v: number) => v.toLocaleString(lang), a = usage.reduce((x, r) => x + r.a, 0), b = usage.reduce((x, r) => x + r.b, 0), last = usage[usage.length - 1], full = last ? Math.min(1, last.last / context) : 0;
  return <section className="drawer code-panel" aria-label={c.panel} onKeyDown={e => { if (e.key === "Escape") onClose(); }}>
    <header><div className="tool-tabs" role="tablist" aria-label={c.panel}>{tabs.map(v => <span key={v} className={"tool-tab" + (v === tab ? " on" : "")}><button type="button" role="tab" aria-selected={v === tab} aria-controls="drawer-body" onClick={() => setTab(v)} onAuxClick={e => { if (e.button === 1) shut(v); }}>{tabIcon(v)}<span>{label(v)}</span></button><button type="button" className="tab-x" aria-label={`${c.close}: ${label(v)}`} title={c.close} onClick={() => shut(v)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg></button></span>)}</div>
      <div className="tool-pick" ref={pick0} onKeyDown={e => { if (e.key === "Escape" && menu) { e.stopPropagation(); setMenu(false); } }}><button type="button" className="mini-btn" aria-haspopup="menu" aria-expanded={menu} aria-label={k.add} title={k.add} onClick={() => setMenu(!menu)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button>
        {menu && <div className="menu tool-menu" role="menu">{TOOL_TABS.map(v => <button key={v} type="button" role="menuitemradio" aria-checked={v === tab} onClick={() => setTab(v)}><ToolIcon k={v} /><span>{k[v]}</span>{TOOL_KEYS[v] && <kbd>{TOOL_KEYS[v]}</kbd>}</button>)}<hr />
          {(["tokens", "conf"] as const).map(v => <button key={v} type="button" role="menuitemradio" aria-checked={v === tab} onClick={() => setTab(v)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={v === "tokens" ? "M5 19V10M12 19V5M19 19v-6" : "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4"} /></svg><span>{label(v)}</span></button>)}</div>}</div>
      <button className="icon-btn" onClick={onClose} aria-label={c.close} title={c.close}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></header>
    <div id="drawer-body" role="tabpanel" className={tab === "term" ? "term-full" : undefined}>{tab === "changes" ? <div className="changes">{live17 && <GitChanges sid={s.id} busy={!!s.busy} />}{!off && !guest && atLeast(s.version, 0, 14) && <div className="change-acts"><button type="button" className="btn" disabled={s.busy} onClick={() => { if (confirm(c.undoAsk)) void send({ type: "undo" }); }}>{c.undo}</button><button type="button" className="btn" disabled={!changes.length} onClick={() => void send({ type: "message", text: c.commitMsg })}>{c.commit}</button></div>}{!changes.length ? <p className="small">{c.noChanges}</p> : changes.map(x => <details key={x.key} className={x.state}><summary><code title={x.file}>{x.file}</code>{x.state !== "ok" && <em>{x.state === "wait" ? c.c_wait : c.c_no}</em>}<span className="counts"><b className="inc">+{count(x.text, "+")}</b>{!!count(x.text, "-") && <b className="dec">−{count(x.text, "-")}</b>}</span></summary><Diff text={x.text} /></details>)}</div>
      : tab === "term" ? <><ToolGate {...usable}><Term sid={s.id} /></ToolGate><details className="term-log" open={!live17}><summary>{c.termNote}</summary>{!cmds.length ? <p className="small">{c.noCmds}</p> : cmds.map(x => <pre key={x.key} className={x.state}><b>$ {x.cmd}</b>{x.state !== "ok" ? "\n[" + (x.state === "wait" ? c.c_wait : c.c_no) + "]" : x.out ? "\n" + x.out : ""}</pre>)}</details></>
      : tab === "files" ? <ToolGate {...usable}><Files sid={s.id} /></ToolGate>
      : tab === "browser" ? <ToolGate {...usable}><Browser sid={s.id} /></ToolGate>
      : tab === "jobs" ? <ToolGate {...usable}><BgJobs sid={s.id} /></ToolGate>
      : tab === "side" ? <SideChat sid={s.id} />
      : tab === "status" ? <Status sid={s.id} busy={!!s.busy} />
      : tab === "tokens" ? <>
      <section><h3>{c.p_session}</h3><p className="big-num">{num(a + b)} <span>token</span></p>
        <dl className="pairs tight"><div><dt>{t("tokIn")}</dt><dd>{num(a)}</dd></div><div><dt>{t("tokOut")}</dt><dd>{num(b)}</dd></div></dl>
        <div className="meter"><span>{c.ctx}</span><span>{full.toLocaleString(lang, { style: "percent", maximumFractionDigits: full < 0.1 ? 1 : 0 })}</span><progress value={full} max={1} aria-label={c.ctx} /></div><p className="small">{usage.length ? c.ctxNote : c.noUsage}</p></section>
      {!!usage.length && <section><h3>{t("perAnswer")}</h3><ul className="answers">{[...usage].reverse().map(r => <li key={r.key}><button onClick={() => document.getElementById("code-turn-" + r.key)?.scrollIntoView({ block: "start", behavior: "smooth" })} title={t("showInChat")}><span>{r.q}</span><strong>{num(r.a + r.b)}</strong></button></li>)}</ul></section>}
      <section><h3>{t("account")}</h3><dl className="pairs tight"><div><dt>{t("tokensLeft")}</dt><dd>{user?.tokens == null ? t("unlimited") : num(user.tokens)}</dd></div></dl></section>
    </> : <div className="conf">
      {error && <p className="error" role="alert">{error}</p>}
      {guest ? <p className="small">{c.sharedBy.replace("{n}", s.shared!.by).replace("{t}", s.shared!.team)}{!s.shared!.write && " " + c.readOnly}</p> : <label>{c.p_title}<input value={name} maxLength={80} onChange={e => setName(e.target.value)} onBlur={rename} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>}
      <section><h3>{c.p_session}</h3><dl className="pairs tight"><Pair k={c.p_state} v={off ? c.offline : s.busy ? c.working : c.ready} /><Pair k={c.p_started} v={new Date(s.since * 1000).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" })} />{s.seen && off && <Pair k={c.p_seen} v={new Date(s.seen * 1000).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" })} />}<Pair k={c.p_folder} v={s.cwd} /><div className="copy-row"><dt>{c.p_id}</dt><dd><code>{s.id}</code><button type="button" className="copy-btn" aria-label={copied ? t("copied") : t("copy")} title={copied ? t("copied") : t("copy")} onClick={() => { void navigator.clipboard?.writeText(s.id).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); }, () => setError(err("generic"))); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={copied ? "M5 12.500l4.500 4.500L19 7.500" : "M9 9h10v11H9zM15 9V4H5v11h4"} /></svg></button></dd></div></dl></section>
      {!guest && <div><div className="cap"><h3>{c.p_auto}</h3><button type="button" className="switch" role="switch" aria-checked={auto} aria-label={c.p_auto} onClick={() => putAuto(!auto)}><i /></button></div><p className="small">{c.p_autoNote}</p></div>}
      {!guest && <div><h3>{c.p_share}</h3>{teams && !teams.length ? <p className="small">{c.p_noTeam} <a href="/ekip">{c.p_teamLink}</a></p> : <>
        <select value={share.team} aria-label={c.p_share} onChange={e => putShare({ team: e.target.value, write: e.target.value ? share.write : false })}><option value="">{c.p_shareNone}</option>{teams?.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        {share.team && <div className="cap"><span>{c.p_shareWrite}</span><button type="button" className="switch" role="switch" aria-checked={share.write} aria-label={c.p_shareWrite} onClick={() => putShare({ ...share, write: !share.write })}><i /></button></div>}
        <p className={"small" + (share.team && share.write ? " warn" : "")}>{c.p_shareNote}</p></>}</div>}
      {!off && !guest && <div><h3>{c.p_approvals}</h3><div className="mode-list" role="radiogroup" aria-label={c.p_approvals}>{(["ask", "edits", "plan", "auto"] as const).map(m => <button type="button" key={m} role="radio" aria-checked={m === mode} disabled={!modern(s.version) && (m === "edits" || m === "plan")} onClick={() => pick(m)}><strong>{c[("m_" + m) as "m_ask"]}</strong><small>{c[("d_" + m) as "d_ask"]}</small></button>)}</div><p className={"small" + (mode === "auto" ? " warn" : "")}>{mode === "auto" ? c.autoNote : mode === "ask" ? c.askNote : !modern(s.version) ? c.oldClient : ""}</p></div>}
      {!guest && atLeast(s.version, 0, 14) && s.host && <Schedules s={s} c={c} />}
      {!guest && <Memory c={c} />}
      {!guest && <section><h3>{c.p_access}</h3><dl className="pairs tight"><Pair k={c.p_name} v={s.name} /><Pair k={c.p_user} v={s.user} /><Pair k={c.p_os} v={s.os} /><Pair k={c.p_ip} v={s.ip} />
        {(s.nets ?? []).map(net).map(n => <div key={n.name + n.ip} className="net"><dt title={c.p_local + " " + n.name}>{c.p_local} <small>{n.name}</small></dt><dd title={n.ip + "\n" + c.p_net + ": " + n.id}><span>{n.ip}</span><small>{c.p_net}: {n.id}</small></dd></div>)}
        <Pair k={c.p_version} v={s.version} /></dl></section>}
      {!guest && <>{off ? s.host && onResume && <button type="button" className="btn primary" onClick={onResume}>{c.resume}</button> : <button type="button" className="btn" onClick={() => { if (confirm(c.closeAsk)) void send({ type: "close" }); }}>{c.closeRemote}</button>}
      <button type="button" className="btn danger" onClick={() => { if (confirm(c.deleteAsk)) api(`/code/remote/${s.id}`, "DELETE").then(onDeleted, e => setError(err(codeOf(e)))); }}>{c.del}</button>
      <p className="small">{c.keepNote}</p></>}
    </div>}</div></section>;
}

export default function Remote() {
  const { lang } = usePrefs(), c = lang === "tr" ? tr : en, [open, setOpen] = useState<Session>(), list = useSessions(!open);
  return <section className="box" id="uzaktan"><h2>{c.title}</h2>{open ? <View s={open} c={c} onBack={() => setOpen(undefined)} /> : <><p>{c.lead}</p>
    {!list ? null : !list.length ? <><p className="small">{c.none}</p><div className="cmd"><code>hurzeka --remote</code></div></> : <ul className="devices">{list.map(s => <li key={s.id}><span><strong>{s.name}</strong><small>{s.cwd} · {c.since.replace("{d}", new Date(s.since * 1000).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" }))} · {s.online === false ? c.s_off : s.busy ? c.working : c.ready}</small></span><button className="btn primary" onClick={() => setOpen(s)}>{c.open}</button></li>)}</ul>}</>}</section>;
}
