import { useEffect, useRef, useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import { Thinking } from "./Thinking";
import { Segments } from "./UserMenu";
import { api, codeOf } from "./api";
import { usePrefs } from "./i18n";

const tr = {
  title: "Uzaktan kontrol", lead: "Bilgisayarındaki hurzeka oturumunda /remote yazarak (ya da hurzeka --remote ile başlatarak) açtığın oturumu buradan, telefonundan ya da başka bir bilgisayardan yönet. Dosyalar ve komutlar yine o bilgisayarda çalışır; onayları buradan verirsin.",
  none: "Açık oturum yok. Proje klasöründe hurzeka oturumunda /remote yaz ya da şunu çalıştır:", open: "Aç", back: "Oturumlar", working: "Çalışıyor", ready: "Hazır", since: "{d} tarihinde başladı",
  runsThere: "Dosyalar ve komutlar o bilgisayarda çalışır.", ph: "Ne yapılmasını istiyorsun?", send: "Gönder", stop: "Durdur", thinking: "düşünüyor…", yes: "Evet", no: "Hayır", always: "Bu oturumda hep evet", reason: "Hayır diyorsan yerine ne istediğini yazabilirsin", 
  a_yes: "Onaylandı", a_no: "Reddedildi", a_always: "Bu oturumda hep onaylı", a_auto: "Onaylandı, tamamen otomatiğe geçildi",
  panel: "Oturum", close: "Kapat", p_session: "Bu oturum", p_state: "Durum", p_started: "Başlangıç", p_folder: "Klasör", p_approvals: "Onaylar", m_ask: "Sor", m_auto: "Tamamen otomatik",
  askNote: "Dosya değişiklikleri ve komutlar için onayın istenir. Onay kartında \"Bu oturumda hep evet\" dersen o tür işlem bu oturumda bir daha sorulmaz.", autoNote: "Dosya değişiklikleri ve komutlar onay sorulmadan yapılıyor.",
  autoAsk: "Tamamen otomatik modda program dosyaları değiştirir ve komutları sana sormadan, o bilgisayarda senin yetkinle çalıştırır. Açılsın mı?",
  p_access: "Bilgisayar ve erişim", p_name: "Bilgisayar", p_user: "Kullanıcı", p_os: "İşletim sistemi", p_ip: "İnternet adresi (IP)", p_local: "Yerel adres", p_net: "Ağ", p_version: "Program sürümü", unknown: "Bilinmiyor",
  closeRemote: "Uzaktan kontrolü kapat", closeAsk: "Bu oturum siteden kaldırılsın mı? Bilgisayardaki oturum açık kalır; orada /remote yazarak yeniden açabilirsin.", closed: "Oturum kapandı. Bilgisayardaki program durmuş ya da bağlantısı kaldırılmış.", empty: "Oturum hazır. İlk isteğini yaz.",
  q_files: "Dosya değişikliği onayı", q_run: "Komut onayı", warn: "Onayladığın komut o bilgisayarda senin yetkinle çalışır. Tanımadığın komutu onaylama.",
};
const en: typeof tr = {
  title: "Remote control", lead: "Drive a session you opened by typing /remote in hurzeka on your computer (or started with hurzeka --remote) from here, from your phone or another computer. Files and commands still run on that computer; you approve them here.",
  none: "No open session. Type /remote in a hurzeka session in your project folder, or run:", open: "Open", back: "Sessions", working: "Working", ready: "Ready", since: "Started {d}",
  runsThere: "Files and commands run on that computer.", ph: "What should be done?", send: "Send", stop: "Stop", thinking: "thinking…", yes: "Yes", no: "No", always: "Always in this session", reason: "If you say no, you can write what you want instead",
  a_yes: "Approved", a_no: "Declined", a_always: "Always approved in this session", a_auto: "Approved, switched to fully automatic",
  panel: "Session", close: "Close", p_session: "This session", p_state: "State", p_started: "Started", p_folder: "Folder", p_approvals: "Approvals", m_ask: "Ask", m_auto: "Fully automatic",
  askNote: "You are asked before file changes and commands. If you choose \"Always in this session\" on an approval card, that kind of action is not asked again in this session.", autoNote: "File changes and commands run without asking.",
  autoAsk: "In fully automatic mode the program changes files and runs commands on that computer with your rights, without asking you. Turn it on?",
  p_access: "Computer and access", p_name: "Computer", p_user: "User", p_os: "Operating system", p_ip: "Internet address (IP)", p_local: "Local address", p_net: "Network", p_version: "Program version", unknown: "Unknown",
  closeRemote: "Turn off remote control", closeAsk: "Remove this session from the site? The session on the computer stays open; type /remote there to bring it back.", closed: "The session is closed. The program on the computer has stopped or its connection was removed.", empty: "The session is ready. Write your first request.",
  q_files: "File change approval", q_run: "Command approval", warn: "A command you approve runs on that computer with your rights. Do not approve a command you do not recognise.",
};
export type Session = { id: string; name: string; cwd: string; os: string; since: number; busy: boolean; title?: string; mode?: "ask" | "auto"; ip?: string; user?: string; version?: string; nets?: string[] };
/** Açık Code oturumları; görünür sayfada birkaç saniyede bir yenilenir. on: false iken sorulmaz. */
export function useSessions(on: boolean) {
  const [list, setList] = useState<Session[]>();
  useEffect(() => {
    if (!on) return; let live = true, timer = 0;
    const tick = async () => { if (!document.hidden) try { const r = await api<{ sessions: Session[] }>("/code/remote"); if (live) setList(r.sessions); } catch { /* sayfa hatayı başka yerde gösterir */ } if (live) timer = window.setTimeout(tick, 4000); };
    void tick(); return () => { live = false; clearTimeout(timer); };
  }, [on]);
  return list;
}
export const remoteTexts = (lang: string) => (lang === "tr" ? tr : en);
type Ev = { n: number; type: string; text?: string; id?: string; kind?: string; title?: string; value?: string; always?: boolean };
type Item = { key: number; type: "user" | "text" | "tool" | "ask" | "result" | "notice"; text: string; id?: string; kind?: string; title?: string; always?: boolean; value?: string };

/** Olay akışını ekrandaki satırlara çevirir: art arda gelen metin parçaları tek yanıtta birleşir. */
function fold(items: Item[], evs: Ev[]) {
  const out = [...items];
  for (const e of evs) {
    const last = out[out.length - 1];
    if (e.type === "delta") { if (last?.type === "text") out[out.length - 1] = { ...last, text: last.text + (e.text ?? "") }; else out.push({ key: e.n, type: "text", text: e.text ?? "" }); }
    else if (e.type === "answered") { const i = out.findIndex(x => x.type === "ask" && x.id === e.id); if (i >= 0) out[i] = { ...out[i], value: e.value }; }
    else if (e.type === "user" || e.type === "tool" || e.type === "result" || e.type === "notice") out.push({ key: e.n, type: e.type, text: e.text ?? "" });
    else if (e.type === "ask") out.push({ key: e.n, type: "ask", text: e.text ?? "", id: e.id, kind: e.kind, title: e.title, always: e.always });
  }
  return out;
}
const Diff = ({ text }: { text: string }) => <pre className="diff">{text.split("\n").map((l, i) => <span key={i} className={l.startsWith("+ ") ? "add" : l.startsWith("- ") ? "del" : ""}>{l}{"\n"}</span>)}</pre>;

/** Bir oturumun ekranı. onBack varsa Code sayfasındaki kutu görünümü; yoksa sohbet sayfasının ana alanı: sohbetle aynı düzen, aynı yazı kutusu. */
export function View({ s, c, onBack, onMode }: { s: Session; c: typeof tr; onBack?(): void; onMode?(m: "ask" | "auto"): void }) {
  const { err } = usePrefs(), [items, setItems] = useState<Item[]>([]), [busy, setBusy] = useState(s.busy), [thinking, setThinking] = useState(false), [closed, setClosed] = useState(false), [text, setText] = useState(""), [reason, setReason] = useState(""), [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    let on = true, after = 0, timer = 0;
    const tick = async () => {
      try {
        const r = await api<{ events: Ev[]; busy: boolean; closed: boolean; mode?: "ask" | "auto" }>(`/code/remote/${s.id}/events?after=${after}`); if (!on) return; if (r.mode) onMode?.(r.mode);
        if (r.events.length) { after = r.events[r.events.length - 1].n; setItems(x => fold(x, r.events)); const lastKind = r.events.filter(e => e.type !== "busy" && e.type !== "idle").pop()?.type; if (lastKind) setThinking(lastKind === "think"); }
        setBusy(r.busy); if (r.closed) return setClosed(true); timer = window.setTimeout(tick, 50);
      } catch (e) { if (!on) return; if (codeOf(e) === "not_found") return setClosed(true); timer = window.setTimeout(tick, 3000); }
    };
    void tick(); return () => { on = false; clearTimeout(timer); };
  }, [s.id]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [items, thinking]);
  useEffect(() => { const b = box.current; if (b && !onBack) { b.style.height = "auto"; b.style.height = Math.min(b.scrollHeight, 220) + "px"; } }, [text]);
  const send = async (body: object) => { setError(""); try { await api(`/code/remote/${s.id}/send`, "POST", body); return true; } catch (e) { setError(err(codeOf(e))); return false; } };
  async function submit(e: FormEvent) { e.preventDefault(); const t = text.trim(); if (!t || busy) return; if (await send({ type: "message", text: t })) { setText(""); setBusy(true); } }
  const answer = (ask: string, value: string) => { void send({ type: "answer", ask, value, text: value === "no" ? reason : "" }); setReason(""); };
  const enter = (e: React.KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } };
  const part = (x: Item) => x.type === "text" ? <div key={x.key} className="r-text md"><Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeHighlight, { detect: false }]]}>{x.text}</Markdown></div> : x.type === "tool" ? <p key={x.key} className="r-tool">● {x.text}</p> : x.type === "result" ? <pre key={x.key} className="r-result">{x.text}</pre> : x.type === "notice" ? <p key={x.key} className="small">{x.text}</p>
    : <div key={x.key} className={"r-ask" + (x.value ? " done" : "")}><strong>{x.kind === "run" ? c.q_run : c.q_files}</strong><code>{x.title}</code><Diff text={x.text} />
      {x.value ? <p className={"small " + (x.value === "no" ? "" : "ok-note")}>{c[("a_" + x.value) as "a_yes" | "a_no" | "a_always" | "a_auto"]}</p> : closed ? null : <>{x.kind === "run" && <p className="small">{c.warn}</p>}<input value={reason} onChange={e => setReason(e.target.value)} placeholder={c.reason} aria-label={c.reason} />
        <div className="acts"><button className="btn primary" onClick={() => answer(x.id!, "yes")}>{c.yes}</button><button className="btn" onClick={() => answer(x.id!, "no")}>{c.no}</button>{x.always && <><button className="btn" onClick={() => answer(x.id!, "always")}>{c.always}</button><button className="btn" onClick={() => { if (confirm(c.autoAsk)) answer(x.id!, "auto"); }}>{c.m_auto}</button></>}</div></>}</div>;
  if (!onBack) {
    // Sohbetteki gibi: kullanıcının yazdığı balon, ardından gelen her şey tek yanıt bloğu.
    const turns: { key: number; user?: Item; parts: Item[] }[] = [];
    for (const x of items) { if (x.type === "user") turns.push({ key: x.key, user: x, parts: [] }); else if (turns.length && !turns[turns.length - 1].user) turns[turns.length - 1].parts.push(x); else turns.push({ key: x.key, parts: [x] }); }
    return <>
      <div className="list"><div className="col code-col" aria-live="polite" aria-busy={busy}>
        {!items.length && !closed && <p className="small">{c.empty}</p>}
        {turns.map(g => g.user ? <article key={g.key} className="user"><div className="bubble">{g.user.text}</div></article> : <article key={g.key} className="assistant">{g.parts.map(part)}</article>)}
        {thinking && busy && !closed && <p className="wait"><Thinking label={c.thinking} /></p>}{closed && <p className="notice">{c.closed}</p>}<div ref={end} /></div></div>
      <form className="composer" onSubmit={submit}>{error && <p className="error" role="alert">{error}</p>}
        <textarea ref={box} rows={1} value={text} maxLength={20000} onChange={e => setText(e.target.value)} placeholder={closed ? c.closed : c.ph} aria-label={c.ph} disabled={closed} onKeyDown={enter} />
        <div className="tools"><span className="code-where" title={s.cwd}>{s.name} · {s.cwd}</span>
          {busy && !closed ? <button type="button" className="send stop" onClick={() => void send({ type: "stop" })} aria-label={c.stop} title={c.stop}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7.5" y="7.5" width="9" height="9" rx="1.5" fill="currentColor" /></svg></button>
            : <button className="send" disabled={closed || !text.trim()} aria-label={c.send} title={c.send}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg></button>}</div></form>
      <p className="disclaimer" role="status">{closed ? "" : busy ? c.working : c.ready} · {c.runsThere}</p></>;
  }
  return <div className="remote">
    <div className="remote-top"><button className="btn" onClick={onBack}>← {c.back}</button><span><strong>{s.name}</strong><small>{s.cwd}</small></span><span className={"state" + (busy ? " on" : "")} role="status">{closed ? "" : busy ? c.working : c.ready}</span></div>
    <div className="remote-log" aria-live="polite">{!items.length && !closed && <p className="small">{c.empty}</p>}
      {items.map(x => x.type === "user" ? <p key={x.key} className="r-user">{x.text}</p> : part(x))}
      {thinking && busy && !closed && <p className="small">{c.thinking}</p>}{closed && <p className="error" role="alert">{c.closed}</p>}<div ref={end} /></div>
    {error && <p className="error" role="alert">{error}</p>}
    {!closed && <form className="remote-form" onSubmit={submit}><textarea rows={2} value={text} onChange={e => setText(e.target.value)} placeholder={c.ph} aria-label={c.ph} disabled={busy} onKeyDown={enter} />
      {busy ? <button type="button" className="btn" onClick={() => void send({ type: "stop" })}>{c.stop}</button> : <button className="btn primary" disabled={!text.trim()}>{c.send}</button>}</form>}
  </div>;
}

/** "eth0 192.168.1.23/24" satırından arayüz, adres ve ağ kimliği (IPv4'te adres ile maskenin kesişimi). */
function net(line: string) {
  const [name, cidr = ""] = line.split(" "), [ip, bits = ""] = cidr.split("/"), p = ip.split(".").map(Number), n = Number(bits);
  if (p.length !== 4 || p.some(x => !(x >= 0 && x <= 255)) || !(n >= 0 && n <= 32)) return { name, ip, id: cidr };
  const v = ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0, m = n ? (~0 << (32 - n)) >>> 0 : 0, id = (v & m) >>> 0;
  return { name, ip, id: [id >>> 24, (id >>> 16) & 255, (id >>> 8) & 255, id & 255].join(".") + "/" + n };
}
/** Code oturumunun sağ paneli: oturum bilgisi, onay modu, bilgisayarın erişim bilgileri. Sohbetteki panelle aynı kabuk. */
export function Panel({ s, c, live, onClose }: { s: Session; c: typeof tr; live?: "ask" | "auto"; onClose(): void }) {
  // Mod oturumun olay akışından canlı gelir; tıklanan değer program onaylayana kadar (en çok 4 sn) öne alınır.
  const { lang, err } = usePrefs(), real = live ?? s.mode ?? "ask", [want, setWant] = useState<"ask" | "auto">(), [error, setError] = useState(""), mode = want ?? real;
  useEffect(() => { if (!want) return; if (want === real) return setWant(undefined); const t = window.setTimeout(() => setWant(undefined), 4000); return () => clearTimeout(t); }, [want, real]);
  const send = (body: object) => { setError(""); return api(`/code/remote/${s.id}/send`, "POST", body).then(() => true, e => { setError(err(codeOf(e))); return false; }); };
  const pick = (v: "ask" | "auto") => { if (v === mode || (v === "auto" && !confirm(c.autoAsk))) return; setWant(v); void send({ type: "mode", value: v }).then(ok => { if (!ok) setWant(undefined); }); };
  const Pair = ({ k, v }: { k: string; v?: string }) => <div><dt>{k}</dt><dd>{v || c.unknown}</dd></div>;
  return <section className="drawer code-panel" aria-label={c.panel} onKeyDown={e => { if (e.key === "Escape") onClose(); }}>
    <header><strong>{c.panel}</strong><button className="icon-btn" onClick={onClose} aria-label={c.close} title={c.close}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></header>
    <div id="drawer-body"><div className="conf">
      {error && <p className="error" role="alert">{error}</p>}
      <section><h3>{c.p_session}</h3><dl className="pairs"><Pair k={c.p_state} v={s.busy ? c.working : c.ready} /><Pair k={c.p_started} v={new Date(s.since * 1000).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" })} /><Pair k={c.p_folder} v={s.cwd} /></dl></section>
      <div><h3>{c.p_approvals}</h3><Segments<"ask" | "auto"> label={c.p_approvals} value={mode} options={[["ask", c.m_ask], ["auto", c.m_auto]]} onChange={pick} /><p className={"small" + (mode === "auto" ? " warn" : "")}>{mode === "auto" ? c.autoNote : c.askNote}</p></div>
      <section><h3>{c.p_access}</h3><dl className="pairs"><Pair k={c.p_name} v={s.name} /><Pair k={c.p_user} v={s.user} /><Pair k={c.p_os} v={s.os} /><Pair k={c.p_ip} v={s.ip} />
        {(s.nets ?? []).map(net).map(n => <div key={n.name + n.ip} className="net"><dt>{c.p_local} <small>{n.name}</small></dt><dd>{n.ip}<small>{c.p_net}: {n.id}</small></dd></div>)}
        <Pair k={c.p_version} v={s.version} /></dl></section>
      <button type="button" className="btn danger" onClick={() => { if (confirm(c.closeAsk)) void send({ type: "close" }); }}>{c.closeRemote}</button>
    </div></div></section>;
}

export default function Remote() {
  const { lang } = usePrefs(), c = lang === "tr" ? tr : en, [open, setOpen] = useState<Session>(), list = useSessions(!open);
  return <section className="box" id="uzaktan"><h2>{c.title}</h2>{open ? <View s={open} c={c} onBack={() => setOpen(undefined)} /> : <><p>{c.lead}</p>
    {!list ? null : !list.length ? <><p className="small">{c.none}</p><div className="cmd"><code>hurzeka --remote</code></div></> : <ul className="devices">{list.map(s => <li key={s.id}><span><strong>{s.name}</strong><small>{s.cwd} · {c.since.replace("{d}", new Date(s.since * 1000).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" }))} · {s.busy ? c.working : c.ready}</small></span><button className="btn primary" onClick={() => setOpen(s)}>{c.open}</button></li>)}</ul>}</>}</section>;
}
