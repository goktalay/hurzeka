import ComposerTools from "./ComposerTools";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import { Thinking } from "./Thinking";
import { Segments } from "./UserMenu";
import { api, codeOf } from "./api";
import { usePrefs } from "./i18n";
import { useSession } from "./main";

const tr = {
  title: "Uzaktan kontrol", lead: "Bilgisayarındaki hurzeka oturumunda /remote yazarak (ya da hurzeka --remote ile başlatarak) açtığın oturumu buradan, telefonundan ya da başka bir bilgisayardan yönet. Dosyalar ve komutlar yine o bilgisayarda çalışır; onayları buradan verirsin.",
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
  q_files: "Dosya değişikliği onayı", q_run: "Komut onayı", q_browser: "Tarayıcı onayı", q_ssh: "Uzak bilgisayarda komut onayı", warn: "Onayladığın komut o bilgisayarda senin yetkinle çalışır. Tanımadığın komutu onaylama.",
};
const en: typeof tr = {
  title: "Remote control", lead: "Drive a session you opened by typing /remote in hurzeka on your computer (or started with hurzeka --remote) from here, from your phone or another computer. Files and commands still run on that computer; you approve them here.",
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
  q_files: "File change approval", q_run: "Command approval", q_browser: "Browser approval", q_ssh: "Remote command approval", warn: "A command you approve runs on that computer with your rights. Do not approve a command you do not recognise.",
};
export type Session = { id: string; name: string; cwd: string; os: string; since: number; busy: boolean; online?: boolean; seen?: number; host?: string | null; title?: string; color?: string; mode?: "ask" | "auto"; ip?: string; user?: string; version?: string; nets?: string[]; auto?: boolean; team?: string | null; write?: boolean; shared?: { by: string; team: string; tid: string; write: boolean } };
/** Açık Code oturumları; görünür sayfada birkaç saniyede bir yenilenir. on: false iken sorulmaz. */
export type Host = { id: string; name: string; os: string; version: string; autostart?: boolean | null; mcp?: string[]; has?: string[]; latest?: string; update?: boolean; self?: boolean };
/** Bilgisayardaki uygulamanın yeni sürümü çıktıysa haber verir; "Güncelle" uygulamaya indirip kurdurur. Eski sürümler kendini güncelleyemez: kurulum sayfasına yönlendirilir. */
export function UpdateNote({ h }: { h: Host }) {
  const { lang, err } = usePrefs(), [sent, setSent] = useState(false);
  if (!h.update) return null;
  const T = lang === "tr" ? { text: "Yeni sürüm: {v}", go: "Güncelle", sent: "Güncelleniyor…", get: "Yeni sürümü indir" } : { text: "New version: {v}", go: "Update", sent: "Updating…", get: "Get the new version" };
  return <span className="update-note" role="status">{T.text.replace("{v}", h.latest ?? "")} {sent ? <em>{T.sent}</em> : h.self ? <button type="button" className="btn primary" onClick={() => { setSent(true); window.setTimeout(() => setSent(false), 60_000); api(`/code/host/${h.id}/update`, "POST").catch(e => { setSent(false); alert(err(codeOf(e))); }); }}>{T.go}</button> : <a className="btn" href="/code">{T.get}</a>}</span>;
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
type Ev = { n: number; type: string; in?: number; out?: number; text?: string; id?: string; kind?: string; title?: string; value?: string; always?: boolean; by?: string };
type Item = { by?: string; key: number; type: "user" | "text" | "tool" | "ask" | "result" | "notice"; text: string; id?: string; kind?: string; title?: string; always?: boolean; value?: string };

/** Olay akışını ekrandaki satırlara çevirir: art arda gelen metin parçaları tek yanıtta birleşir. */
function fold(items: Item[], evs: Ev[]) {
  const out = [...items];
  for (const e of evs) {
    const last = out[out.length - 1];
    if (e.type === "delta") { if (last?.type === "text") out[out.length - 1] = { ...last, text: last.text + (e.text ?? "") }; else out.push({ key: e.n, type: "text", text: e.text ?? "" }); }
    else if (e.type === "answered") { const i = out.findIndex(x => x.type === "ask" && x.id === e.id); if (i >= 0) out[i] = { ...out[i], value: e.value }; }
    else if (e.type === "user" || e.type === "tool" || e.type === "result" || e.type === "notice") out.push({ key: e.n, type: e.type, text: e.text ?? "", by: e.by });
    else if (e.type === "ask") out.push({ key: e.n, type: "ask", text: e.text ?? "", id: e.id, kind: e.kind, title: e.title, always: e.always });
  }
  return out;
}
const Diff = ({ text }: { text: string }) => <pre className="diff">{text.split("\n").map((l, i) => <span key={i} className={l.startsWith("+ ") ? "add" : l.startsWith("- ") ? "del" : ""}>{l}{"\n"}</span>)}</pre>;

/** Bir oturumun ekranı. onBack varsa Code sayfasındaki kutu görünümü; yoksa sohbet sayfasının ana alanı: sohbetle aynı düzen, aynı yazı kutusu. */
export function View({ s, c, onBack, onMode, onResume, onUsage }: { s: Session; c: typeof tr; onBack?(): void; onMode?(m: "ask" | "auto"): void; onResume?(): void; onUsage?(u: Usage[]): void }) {
  const used = useRef<Usage[]>([]);
  const { err, t: tt } = usePrefs(), [queue, setQueue] = useState<{ id: number; text: string; by: string }[]>([]), [items, setItems] = useState<Item[]>([]), [busy, setBusy] = useState(s.busy), [thinking, setThinking] = useState(false), [phase, setPhase] = useState(""), [online, setOnline] = useState(s.online !== false), [gone, setGone] = useState(false), [text, setText] = useState(""), [reason, setReason] = useState(""), [error, setError] = useState(""), [role, setRole] = useState<"owner" | "write" | "read">(s.shared ? (s.shared.write ? "write" : "read") : "owner");
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (s.shared) setRole(s.shared.write ? "write" : "read"); }, [s.shared?.write]); // sahibi izni değiştirince liste yenilenir
  const closed = !online, mine = role === "owner", together = !!(s.shared || s.team);
  // Ortak oturumda her isteğin üstünde kimin sorduğu yazar; adı olmayan istek bilgisayarın başındaki oturum sahibinindir.
  const who = (x: Item) => together && (x.by || s.shared?.by) ? <small className="asked">{c.asked.replace("{n}", x.by || s.shared!.by)}</small> : null;
  useEffect(() => {
    let on = true, after = 0, timer = 0;
    const tick = async () => {
      try {
        const r = await api<{ events: Ev[]; busy: boolean; state?: string; online?: boolean; mode?: "ask" | "auto"; role?: "owner" | "write" | "read"; queue?: { id: number; text: string; by: string }[] }>(`/code/remote/${s.id}/events?after=${after}`); if (!on) return; if (r.mode) onMode?.(r.mode); if (r.role) setRole(r.role);
        if (r.events.length) { after = r.events[r.events.length - 1].n; setItems(x => fold(x, r.events));
          if (r.events.some(e => e.type === "user" || e.type === "usage")) { const u = [...used.current]; for (const e of r.events) { if (e.type === "user") u.push({ key: e.n, q: e.text ?? "", a: 0, b: 0, last: 0 }); else if (e.type === "usage" && u.length) { const l = u[u.length - 1]; u[u.length - 1] = { ...l, a: l.a + (e.in ?? 0), b: l.b + (e.out ?? 0), last: (e.in ?? 0) + (e.out ?? 0) }; } } used.current = u; onUsage?.(u.filter(x => x.a + x.b > 0)); } const lastKind = r.events.filter(e => e.type !== "busy" && e.type !== "idle").pop()?.type; if (lastKind) setThinking(lastKind === "think"); }
        setBusy(r.busy); setQueue(r.queue ?? []); setPhase(r.state ?? ""); setOnline(r.online !== false); timer = window.setTimeout(tick, 50);
      } catch (e) { if (!on) return; if (codeOf(e) === "not_found") { setGone(true); return setOnline(false); } timer = window.setTimeout(tick, 3000); }
    };
    void tick(); return () => { on = false; clearTimeout(timer); };
  }, [s.id]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [items, thinking, phase, busy]);
  useEffect(() => { const b = box.current; if (b && !onBack) { b.style.height = "auto"; b.style.height = Math.min(b.scrollHeight, 220) + "px"; } }, [text]);
  const send = async (body: object) => { setError(""); try { await api(`/code/remote/${s.id}/send`, "POST", body); return true; } catch (e) { setError(err(codeOf(e))); return false; } };
  async function submit(e: FormEvent) { e.preventDefault(); const t = text.trim(); if (!t) return; const waits = busy; if (await send({ type: "message", text: t })) { setText(""); if (waits) setQueue(q => [...q, { id: -Date.now(), text: t, by: "" }]); else { setBusy(true); setPhase("think"); } } }
  const queued = !!queue.length && <ul className="queue" aria-label={tt("queued")}>{queue.map(q => <li key={q.id}><span><small>{tt("queued")}{q.by && " · " + q.by}</small>{q.text}</span>{role !== "read" && q.id > 0 && <button type="button" onClick={() => { setQueue(l => l.filter(x => x.id !== q.id)); void api(`/code/remote/${s.id}/queue/${q.id}`, "DELETE").catch(e => setError(err(codeOf(e)))); }} aria-label={tt("unqueue") + ": " + q.text.slice(0, 60)} title={tt("unqueue")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg></button>}</li>)}</ul>;
  const answer = (ask: string, value: string) => { void send({ type: "answer", ask, value, text: value === "no" ? reason : "" }); setReason(""); };
  const enter = (e: React.KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } };
  const part = (x: Item) => x.type === "text" ? <div key={x.key} className="r-text md"><Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeHighlight, { detect: false }]]}>{x.text}</Markdown></div> : x.type === "tool" ? <p key={x.key} className="r-tool">● {x.text}</p> : x.type === "result" ? <pre key={x.key} className="r-result">{x.text}</pre> : x.type === "notice" ? <p key={x.key} className="small">{x.text}</p>
    : <div key={x.key} className={"r-ask" + (x.value ? " done" : "")}><strong>{x.kind === "run" ? c.q_run : x.kind === "browser" ? c.q_browser : x.kind?.startsWith("ssh") ? c.q_ssh : x.kind === "mcp-config" ? c.q_mcpFile : x.kind?.startsWith("mcp") ? c.q_mcp : c.q_files}</strong><code>{x.title}</code><Diff text={x.text} />
      {x.value ? <p className={"small " + (x.value === "no" ? "" : "ok-note")}>{c[("a_" + x.value) as "a_yes" | "a_no" | "a_always" | "a_auto"]}</p> : closed ? null : !mine ? <p className="small">{c.ownerAsks}</p> : <>{(x.kind === "run" || x.kind?.startsWith("ssh")) && <p className="small">{c.warn}</p>}<input value={reason} onChange={e => setReason(e.target.value)} placeholder={c.reason} aria-label={c.reason} />
        <div className="acts"><button className="btn primary" onClick={() => answer(x.id!, "yes")}>{c.yes}</button><button className="btn" onClick={() => answer(x.id!, "no")}>{c.no}</button>{x.always && <><button className="btn" onClick={() => answer(x.id!, "always")}>{c.always}</button><button className="btn" onClick={() => { if (confirm(c.autoAsk)) answer(x.id!, "auto"); }}>{c.m_auto}</button></>}</div></>}</div>;
  // Çalışırken hep bir gösterge durur: ne yaptığı ve kaç saniyedir sürdüğü. Onay beklerken soru kartı yeter.
  const tail = items[items.length - 1], asking = phase === "ask" || (tail?.type === "ask" && !tail.value), live = busy && !closed && !asking;
  const doing = phase === "think" ? c.thinking : phase === "write" ? c.s_write : phase === "call" ? c.s_call : phase === "run" ? c.s_run : thinking ? c.thinking : c.s_work;
  if (!onBack) {
    // Sohbetteki gibi: kullanıcının yazdığı balon, ardından gelen her şey tek yanıt bloğu.
    const turns: { key: number; user?: Item; parts: Item[] }[] = [];
    for (const x of items) { if (x.type === "user") turns.push({ key: x.key, user: x, parts: [] }); else if (turns.length && !turns[turns.length - 1].user) turns[turns.length - 1].parts.push(x); else turns.push({ key: x.key, parts: [x] }); }
    return <>
      <div className="list"><div className="col code-col" aria-live="polite" aria-busy={busy}>
        {!items.length && <p className="small">{closed ? c.noHistory : c.empty}</p>}
        {turns.map(g => g.user ? <article key={g.key} id={"code-turn-" + g.key} className="user">{who(g.user)}<div className="bubble">{g.user.text}</div></article> : <article key={g.key} className="assistant">{g.parts.map(part)}</article>)}
        {live && <p className="wait"><Thinking key={doing} label={doing} /></p>}<div ref={end} /></div></div>
      <form className="composer" onSubmit={submit}>{error && <p className="error" role="alert">{error}</p>}
        {closed && <p className="code-off" role="status"><Offline label={c.offline} /><span>{gone ? c.deleted : s.host ? c.offHost : c.offNote}</span>{!gone && s.host && onResume && <button type="button" className="btn primary" onClick={onResume}>{c.resume}</button>}</p>}
        {s.shared && <p className="small" role="status">{c.sharedBy.replace("{n}", s.shared.by).replace("{t}", s.shared.team)}{role === "read" && " " + c.readOnly}</p>}
        {queued}<textarea ref={box} rows={1} value={text} maxLength={20000} onChange={e => setText(e.target.value)} placeholder={closed ? c.offline : role === "read" ? c.readOnly : c.ph} aria-label={c.ph} disabled={closed || role === "read"} onKeyDown={enter} />
        <div className="tools">{!closed && role !== "read" && <ComposerTools micOnly onError={e => setError(err(codeOf(e)))} onText={x => { setText(v => (v.trim() ? v.trimEnd() + " " : "") + x); box.current?.focus(); }} />}<span className="code-where" title={s.cwd}>{s.name} · {s.cwd}</span>
          {busy && !closed && role !== "read" && <button type="button" className="send stop" onClick={() => void send({ type: "stop" })} aria-label={c.stop} title={c.stop}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7.5" y="7.5" width="9" height="9" rx="1.5" fill="currentColor" /></svg></button>}
          {busy && !closed && role !== "read" && !text.trim() ? null : <button className="send" disabled={closed || role === "read" || !text.trim()} aria-label={busy ? tt("queueSend") : c.send} title={busy ? tt("queueSend") : c.send}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg></button>}</div></form>
      <p className="disclaimer" role="status">{closed ? c.offline : busy ? (asking ? c.s_ask : c.working) : c.ready} · {c.runsThere}</p></>;
  }
  return <div className="remote">
    <div className="remote-top"><button className="btn" onClick={onBack}>← {c.back}</button><span><strong>{s.name}</strong><small>{s.cwd}</small></span><span className={"state" + (busy ? " on" : "")} role="status">{closed ? "" : busy ? c.working : c.ready}</span></div>
    <div className="remote-log" aria-live="polite">{!items.length && !closed && <p className="small">{c.empty}</p>}
      {items.map(x => x.type === "user" ? <p key={x.key} className="r-user">{who(x)}{x.text}</p> : part(x))}
      {live && <p className="small">{doing}</p>}{closed && <p className="error" role="alert">{c.closed}</p>}<div ref={end} /></div>
    {error && <p className="error" role="alert">{error}</p>}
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
export type Usage = { key: number; q: string; a: number; b: number; last: number };
/** Code oturumunun sağ paneli, sohbetteki panelle aynı kabuk: Token sekmesi (kullanım) ve Ayarlar sekmesi (ad, onay modu, bilgisayar ve erişim). */
export function Panel({ s, c, live, usage, context, onClose, onResume, onDeleted }: { s: Session; c: typeof tr; live?: "ask" | "auto"; usage: Usage[]; context: number; onClose(): void; onResume?(): void; onDeleted(): void }) {
  // Mod oturumun olay akışından canlı gelir; tıklanan değer program onaylayana kadar (en çok 4 sn) öne alınır.
  const off = s.online === false;
  const { lang, err, t } = usePrefs(), { user } = useSession(), real = live ?? s.mode ?? "ask", [want, setWant] = useState<"ask" | "auto">(), [error, setError] = useState(""), [copied, setCopied] = useState(false), mode = want ?? real, [tab, setTab] = useState<"tokens" | "conf">("conf"), guest = !!s.shared;
  const [teams, setTeams] = useState<{ id: string; name: string }[]>(), [auto, setAuto] = useState(!!s.auto), [share, setShare] = useState({ team: s.team ?? "", write: !!s.write });
  useEffect(() => { setAuto(!!s.auto); setShare({ team: s.team ?? "", write: !!s.write }); }, [s.id, s.auto, s.team, s.write]);
  useEffect(() => { if (!guest) api<{ teams: { id: string; name: string }[] }>("/teams").then(r => setTeams(r.teams), () => setTeams([])); }, [guest]);
  const putAuto = (on: boolean) => { setAuto(on); setError(""); api(`/code/remote/${s.id}/auto`, "POST", { on }).catch(e => { setAuto(!on); setError(err(codeOf(e))); }); };
  const putShare = (v: { team: string; write: boolean }) => { const old = share; setShare(v); setError(""); api(`/code/remote/${s.id}/share`, "POST", { team: v.team || null, write: v.write }).catch(e => { setShare(old); setError(err(codeOf(e))); }); };
  const shown = s.title || s.cwd.split(/[\\/]/).filter(Boolean).pop() || s.name, [name, setName] = useState(shown);
  useEffect(() => { setName(shown); }, [s.id, shown]);
  useEffect(() => { if (!want) return; if (want === real) return setWant(undefined); const t = window.setTimeout(() => setWant(undefined), 4000); return () => clearTimeout(t); }, [want, real]);
  const send = (body: object) => { setError(""); return api(`/code/remote/${s.id}/send`, "POST", body).then(() => true, e => { setError(err(codeOf(e))); return false; }); };
  const pick = (v: "ask" | "auto") => { if (v === mode || (v === "auto" && !confirm(c.autoAsk))) return; setWant(v); void send({ type: "mode", value: v }).then(ok => { if (!ok) setWant(undefined); }); };
  const rename = () => { const v = name.trim(); if (!v || v === shown) return setName(shown); setError(""); api(`/code/remote/${s.id}/title`, "POST", { title: v }).catch(e => { setError(err(codeOf(e))); setName(shown); }); };
  const Pair = ({ k, v }: { k: string; v?: string }) => <div><dt title={k}>{k}</dt><dd title={v || c.unknown}>{v || c.unknown}</dd></div>;
  const num = (v: number) => v.toLocaleString(lang), a = usage.reduce((x, r) => x + r.a, 0), b = usage.reduce((x, r) => x + r.b, 0), last = usage[usage.length - 1], full = last ? Math.min(1, last.last / context) : 0;
  return <section className="drawer code-panel" aria-label={c.panel} onKeyDown={e => { if (e.key === "Escape") onClose(); }}>
    <header><div role="tablist">{([["tokens", t("tabTokens")], ["conf", t("tabConf")]] as const).map(([k, label]) => <button key={k} role="tab" aria-selected={k === tab} aria-controls="drawer-body" onClick={() => setTab(k)}>{label}</button>)}</div>
      <button className="icon-btn" onClick={onClose} aria-label={c.close} title={c.close}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></header>
    <div id="drawer-body" role="tabpanel">{tab === "tokens" ? <>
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
      {!off && !guest && <div><h3>{c.p_approvals}</h3><Segments<"ask" | "auto"> label={c.p_approvals} value={mode} options={[["ask", c.m_ask], ["auto", c.m_auto]]} onChange={pick} /><p className={"small" + (mode === "auto" ? " warn" : "")}>{mode === "auto" ? c.autoNote : c.askNote}</p></div>}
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
