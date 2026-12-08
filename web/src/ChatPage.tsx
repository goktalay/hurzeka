import { memo, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import Markdown from "react-markdown";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import Composer from "./ComposerTools";
import Drawer, { type Tab } from "./Drawer";
import SettingsDialog, { type Section } from "./SettingsDialog";
import UserMenu from "./UserMenu";
import { api, chat, codeOf, download, OFFICE, type Conf, type FileInfo, type Msg, upload } from "./api";
import { usePrefs, type Key } from "./i18n";
import { Logo, useSession } from "./main";

type Conv = { id: string; title: string; at: string };
const EMPTY: Conf = { title: "", instructions: "", length: "normal", creativity: "balanced" };
const STARTERS: Key[] = ["start1", "start2", "start3", "start4"];
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* depolama kapalı */ } };
/** Sohbetleri güne göre kümeler. */
function grouped(convs: Conv[]) {
  const today = new Date().setHours(0, 0, 0, 0), day = 864e5, out: [Key, Conv[]][] = [["today", []], ["yesterday", []], ["week", []], ["older", []]];
  for (const c of convs) { const d = new Date(c.at).getTime(); out[d >= today ? 0 : d >= today - day ? 1 : d >= today - 7 * day ? 2 : 3][1].push(c); }
  return out.filter(g => g[1].length);
}
type Pending = { key: number; name: string; size: number; sent: number; stop: AbortController; info?: FileInfo; work?: FileInfo };
type Hit = { id: string; title: string; at: string; message: number | null; role: string | null; file: string | null; before: string; match: string; after: string };
const MEDIA = /\.(mp4|mov|m4v|webm|mkv|avi|3gp|mpe?g|wmv|mp3|m4a|wav|og[ga]|opus|aac|flac|wma|amr)$/i;
let seq = 0;
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;

// Modelin yazdığı uzak görseller yüklenmez: adres üzerinden veri sızdırılabilir.
const Answer = memo(({ text }: { text: string }) => <div className="md"><Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeHighlight, { detect: false }]]} components={{
  img: ({ alt }) => <em>{alt}</em>, a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a>,
  table: ({ children }) => <div className="scroll"><table>{children}</table></div>,
}}>{text}</Markdown></div>);

function OfficeCard({ name, body, closed, live, id, n }: { name: string; body: string; closed: boolean; live: boolean; id?: number; n: number }) {
  const { t, err } = usePrefs(); const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function get() { setBusy(true); setError(""); try { await download(`/messages/${id}/files/${n}`, name); } catch (e) { setError(codeOf(e)); } setBusy(false); }
  return <div className="office"><div><strong>{name}</strong>{closed && id ? <button className="btn" disabled={busy} onClick={get}>{t(busy ? "building" : "download")}</button> : <span className="small">{t(live || closed ? "preparing" : "unfinished")}</span>}</div>
    {error && <p className="error" role="alert">{err(error)}</p>}<details><summary>{t("preview")}</summary><Answer text={body} /></details></div>;
}
/** Yanıttaki dosya bloklarını indirilebilir kartlara çevirir. */
function Reply({ m, live }: { m: Msg; live: boolean }) {
  const out = []; let at = 0, n = 0;
  for (const f of m.content.matchAll(OFFICE)) {
    const before = m.content.slice(at, f.index).trim(); if (before) out.push(<Answer key={"t" + at} text={before} />);
    const closed = /\n:::[ \t]*$/.test(f[0]);
    out.push(<OfficeCard key={"f" + n} name={f[1].trim()} body={f[2]} closed={closed} live={live} id={m.id} n={n} />); n++; at = f.index + f[0].length;
  }
  const rest = m.content.slice(at).trim(); if (rest) out.push(<Answer key={"t" + at} text={rest} />);
  return <>{out}</>;
}

/** Modelin düşüncesi: yanıttan ayrı stilde, tek tek açılıp kapanabilir. */
function Thoughts({ m, live }: { m: Msg; live: boolean }) {
  const { t, lang } = usePrefs(); const [open, setOpen] = useState<boolean | null>(null), box = useRef<HTMLDivElement>(null);
  const on = open ?? live; // düşünürken açık, yanıt başlayınca kendiliğinden kapanır; kullanıcının seçimi önceliklidir
  useEffect(() => { if (live && box.current) box.current.scrollTop = box.current.scrollHeight; }, [m.reasoning, live]);
  return <div className={"thoughts" + (live ? " live" : "")}><button aria-expanded={on} onClick={() => setOpen(!on)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M8.5 14.5a6 6 0 1 1 7 0V16h-7z" /></svg>{live ? t("thoughtLive") : t("thoughtFor").replace("{n}", Math.max(1, Math.round(m.think_seconds ?? 0)).toLocaleString(lang))}<svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
    {on && <div ref={box}>{m.reasoning}</div>}</div>;
}

function Copy({ text }: { text: string }) {
  const { t } = usePrefs(); const [ok, setOk] = useState(false);
  return <button className="text-btn" onClick={() => navigator.clipboard.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); }, () => {})}>{t(ok ? "copied" : "copy")}</button>;
}

export default function ChatPage() {
  const { t, err, lang, think, thoughts, setThink } = usePrefs(), { user, setUser } = useSession(), nav = useNavigate(), { id } = useParams();
  const [convs, setConvs] = useState<Conv[]>([]), [msgs, setMsgs] = useState<Msg[]>([]), [text, setText] = useState("");
  const [pending, setPending] = useState<Pending[]>([]), [busy, setBusy] = useState(false);
  const [error, setError] = useState(""), [side, setSide] = useState(false), [drag, setDrag] = useState(false);
  const abort = useRef<AbortController>(null), shown = useRef<string | undefined>(undefined), list = useRef<HTMLDivElement>(null), stick = useRef(true);
  const box = useRef<HTMLTextAreaElement>(null);
  const [wide, setWide] = useState(read("hz-side") !== "0"), [panel, setPanel] = useState(read("hz-panel") === "1" && innerWidth >= 1100), [tab, setTab] = useState<Tab>("files"), [find, setFind] = useState(""), [hits, setHits] = useState<Hit[] | null>(null);
  const [params, setParams] = useSearchParams(), ayar = params.get("ayar") as Section | null, goal = params.get("m"), jumped = useRef(""), dropped = useRef(new Set<number>());
  const settings = (s: Section | null) => { setSide(false); setParams(p => { if (s) p.set("ayar", s); else p.delete("ayar"); return p; }, { replace: !s || !!ayar }); };
  const [conf, setConf] = useState<Conf>(EMPTY), [context, setContext] = useState(98304), [saved, setSaved] = useState(false);
  const confNow = useRef(conf), unsaved = useRef<{ id: string; conf: Conf }>(null), timer = useRef(0);
  const uploading = pending.some(p => !p.info);

  const problem = (e: unknown) => { const c = codeOf(e); if (c === "unauthorized") setUser(null); else setError(c); };
  const putConf = (c: Conf) => { confNow.current = c; setConf(c); };
  async function flush() {
    clearTimeout(timer.current); const u = unsaved.current; if (!u) return; unsaved.current = null;
    try { await api(`/conversations/${u.id}/settings`, "POST", u.conf); if (shown.current === u.id) setSaved(true); } catch (e) { if (codeOf(e) !== "not_found") problem(e); }
  }
  function changeConf(c: Conf, now = false) {
    putConf(c); setSaved(false); if (!id) return; // yeni sohbetin ayarı ilk mesajla gider
    unsaved.current = { id, conf: c }; if (c.title.trim()) setConvs(x => x.map(y => (y.id === id ? { ...y, title: c.title } : y)));
    clearTimeout(timer.current); if (now) void flush(); else timer.current = window.setTimeout(flush, 800);
  }
  const showPanel = (on: boolean, to?: Tab) => { if (to) setTab(to); setPanel(on); keep("hz-panel", on ? "1" : "0"); if (on) setSide(false); };
  function jump(i: number) {
    stick.current = false; if (innerWidth < 1100) showPanel(false);
    const a = list.current?.querySelectorAll("article")[i]; a?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    a?.animate([{ opacity: 0.35 }, { opacity: 1 }], 900);
  }
  useEffect(() => { api<Conv[]>("/conversations").then(setConvs, problem); return () => { abort.current?.abort(); void flush(); }; }, []);
  useEffect(() => {
    if (shown.current === id) return; // akış sırasında açılan yeni sohbet
    void flush(); abort.current?.abort(); shown.current = id; putConf(EMPTY); setSaved(false); setMsgs([]); setError(""); stick.current = true;
    if (id) { let live = true; api<Conf & { context: number }>(`/conversations/${id}/settings`).then(({ context, ...c }) => { if (live) { putConf(c); setContext(context); } }, () => {}); api<Msg[]>("/conversations/" + id).then(m => live && setMsgs(m), e => { if (codeOf(e) === "not_found" || codeOf(e) === "invalid") nav("/sohbet", { replace: true }); else problem(e); }); return () => { live = false; }; }
  }, [id]);
  useEffect(() => { if (stick.current && list.current) list.current.scrollTop = list.current.scrollHeight; }, [msgs]);
  useEffect(() => { const b = box.current!; b.style.height = "auto"; b.style.height = Math.min(b.scrollHeight, 220) + "px"; }, [text]);

  // Aramadan gelinen mesaja git
  useEffect(() => {
    const key = id + ":" + goal, i = goal ? msgs.findIndex(m => String(m.id) === goal) : -1;
    if (!goal) jumped.current = ""; else if (i >= 0 && jumped.current !== key) { jumped.current = key; requestAnimationFrame(() => jump(i)); }
  }, [msgs, goal, id]);
  useEffect(() => {
    const q = find.trim(); if (q.length < 2) return setHits(null);
    let live = true; const w = setTimeout(() => api<Hit[]>("/search?q=" + encodeURIComponent(q)).then(h => live && setHits(h), e => live && problem(e)), 250);
    return () => { live = false; clearTimeout(w); };
  }, [find]);

  async function add(files: File[], faces = false) {
    setError("");
    if (pending.length + files.length > 6) return setError("too_many_files");
    await Promise.all(files.map(async f => {
      const key = ++seq, stop = new AbortController(); setPending(p => [...p, { key, name: f.name, size: f.size, sent: 0, stop }]);
      try {
        const media = MEDIA.test(f.name); if (f.size > (media ? 95e6 : 25e6)) throw media ? "media_too_large" : "file_too_large";
        const fd = new FormData(); fd.append("file", f); if (faces) fd.append("faces", "true");
        let info = await upload<FileInfo>("/files", fd, stop.signal, sent => setPending(p => p.map(x => (x.key === key ? { ...x, sent } : x))));
        while (info.state === "working") { // video ve ses arka planda işlenir
          const now = info; setPending(p => p.map(x => (x.key === key ? { ...x, work: now } : x)));
          await new Promise(r => setTimeout(r, 1500));
          if (dropped.current.has(key)) return;
          info = await api<FileInfo>(`/files/${info.id}/state`);
        }
        if (info.state !== "ready") { void api("/files/" + info.id, "DELETE").catch(() => {}); throw info.state; }
        if (dropped.current.has(key)) { void api("/files/" + info.id, "DELETE").catch(() => {}); return; }
        setPending(p => p.map(x => (x.key === key ? { ...x, info } : x)));
      } catch (e) { setPending(p => p.filter(x => x.key !== key)); if (!dropped.current.has(key)) problem(e); }
    }));
  }
  /** accept: onay bekleyen son soruyu, üye sorumluluğu kabul edince yanıtlatır. */
  async function send(e?: FormEvent, accept = false) {
    e?.preventDefault();
    const body = accept ? "" : text.trim(), files = accept ? [] : pending.flatMap(p => p.info ?? []);
    if (busy || (!accept && (uploading || (!body && !files.length)))) return;
    const ctl = new AbortController(); abort.current = ctl; stick.current = true;
    setBusy(true); setError(""); if (!accept) { setText(""); setPending([]); }
    setMsgs(m => [...(accept ? m.slice(0, -1) : [...m, { role: "user" as const, content: body, files }]), { role: "assistant", content: "", thinking: true }]);
    const last = (f: (m: Msg) => Msg) => { if (!ctl.signal.aborted) setMsgs(m => (m.length ? [...m.slice(0, -1), f(m[m.length - 1])] : m)); };
    let started = false; const first = confNow.current;
    try {
      await flush();
      await chat({ conversation_id: id ?? null, text: body, file_ids: files.map(f => f.id), think, accept, ...(!id && { settings: { ...first, title: null } }) }, ctl.signal, ev => {
        if (ctl.signal.aborted) return;
        if (ev.type === "start") {
          started = true;
          setConvs(c => [{ id: ev.conversation_id, title: ev.title ?? c.find(x => x.id === ev.conversation_id)?.title ?? "", at: new Date().toISOString() }, ...c.filter(x => x.id !== ev.conversation_id)]);
          if (!id) {
            const c = { ...confNow.current, title: ev.title ?? "" }; if (confNow.current !== first) { unsaved.current = { id: ev.conversation_id, conf: c }; void flush(); }
            putConf(c); shown.current = ev.conversation_id; nav("/sohbet/" + ev.conversation_id, { replace: true });
          }
        } else if (ev.type === "delta") last(m => ({ ...m, thinking: false, content: m.content + ev.text }));
        else if (ev.type === "blocked") last(m => ({ ...m, thinking: false, content: "", reasoning: "", blocked: true }));
        else if (ev.type === "confirm") last(m => ({ ...m, thinking: false, confirm: true }));
        else if (ev.type === "think") last(m => ({ ...m, reasoning: (m.reasoning ?? "") + ev.text }));
        else if (ev.type === "saved") last(m => ({ ...m, id: ev.id, think_seconds: ev.seconds, tokens_in: ev.tokens_in, tokens_out: ev.tokens_out }));
        else if (ev.type === "balance") setUser({ ...user!, tokens: ev.tokens });
        else if (ev.type === "length") last(m => ({ ...m, note: "length" }));
        else if (ev.type === "error") last(m => ({ ...m, thinking: false, error: ev.code }));
      });
    } catch (x) {
      if (!ctl.signal.aborted) {
        if (started) last(m => ({ ...m, thinking: false, error: codeOf(x) }));
        else if (accept) { last(m => ({ ...m, confirm: true })); problem(x); }
        else { setMsgs(m => m.slice(0, -2)); setText(body); setPending(files.map(info => ({ key: ++seq, name: info.name, size: 0, sent: 1, stop: new AbortController(), info }))); problem(x); }
      }
    } finally { if (abort.current === ctl) { abort.current = null; } setBusy(false); last(m => ({ ...m, thinking: false })); }
  }
  function stop() { abort.current?.abort(); setMsgs(m => { const l = m[m.length - 1]; return l?.content ? [...m.slice(0, -1), { ...l, thinking: false }] : m.slice(0, -1); }); }
  /** Yükleme, ardından video ve seste işleme ilerlemesi. */
  function status(p: Pending) {
    const pct = (v: number) => (Math.floor(v * 100) / 100).toLocaleString(lang, { style: "percent" }), mb = (v: number) => (v / 1e6).toLocaleString(lang, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
    if (p.sent < 1) return { text: `${t("uploading")} ${pct(p.sent)}` + (p.size > 1e6 ? ` (${mb(p.sent * p.size)} / ${mb(p.size)} MB)` : ""), value: p.sent };
    return p.work ? { text: `${t("working")} ${pct(p.work.progress)}`, value: p.work.progress } : { text: t("reading"), value: undefined };
  }
  function unpick(p: Pending) { dropped.current.add(p.key); p.stop.abort(); const f = p.info ?? p.work; if (f) void api("/files/" + f.id, "DELETE").catch(() => {}); setPending(x => x.filter(y => y !== p && y.key !== p.key)); }
  async function remove(c: Conv) {
    if (!confirm(t("confirmDeleteChat"))) return;
    try { if (unsaved.current?.id === c.id) unsaved.current = null; await api("/conversations/" + c.id, "DELETE"); setConvs(x => x.filter(y => y.id !== c.id)); if (c.id === id) nav("/sohbet"); } catch (e) { problem(e); }
  }
  const open = (to: string) => { setSide(false); nav(to); };
  const drop = (e: DragEvent) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) void add([...e.dataTransfer.files]); };

  const current = convs.find(c => c.id === id);
  return <div className={"chat" + (side ? " side-open" : "") + (wide ? "" : " no-side") + (panel ? " panel-open" : "")} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }} onDrop={drop}>
    <aside aria-label={t("chats")}>
      <div className="side-top"><Logo /><button className="icon-btn" onClick={() => { if (side) setSide(false); else { setWide(false); keep("hz-side", "0"); } }} aria-label={t("hideSide")} title={t("hideSide")}><Icon d="M4 5h16v14H4zM9.5 5v14M16 9.5 13.5 12l2.5 2.5" /></button></div>
      <button className="side-btn" onClick={() => open("/sohbet")}><span className="plus"><Icon d="M12 5v14M5 12h14" /></span>{t("newChat")}</button>
      {!!convs.length && <div className="find"><Icon d="M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12M15.5 15.5 20 20" /><input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder={t("findChat")} aria-label={t("findChat")} /></div>}
      <div className="convs">{!convs.length ? <p className="small">{t("noChats")}</p> : hits ? (!hits.length ? <p className="small">{t("noMatch")}</p> : <ul className="hits" aria-live="polite">{hits.map(h => <li key={h.id + h.message}><button onClick={() => open(`/sohbet/${h.id}${h.message ? "?m=" + h.message : ""}`)}><strong>{h.title}</strong><small>{h.match ? <>{h.before}<mark>{h.match}</mark>{h.after}</> : h.file ?? new Date(h.at).toLocaleDateString(lang, { dateStyle: "medium" })}</small></button></li>)}</ul>) : grouped(convs).map(([k, g]) => <section key={k}><h2>{t(k)}</h2>{g.map(c => <div key={c.id} className={"conv" + (c.id === id ? " on" : "")}><button onClick={() => open("/sohbet/" + c.id)} aria-current={c.id === id}>{c.title}</button><button className="del" onClick={() => remove(c)} aria-label={t("deleteChat") + ": " + c.title}><Icon d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7" /></button></div>)}</section>)}</div>
      <UserMenu onSettings={settings} />
    </aside>
    <div className="shade" onClick={() => setSide(false)} />
    <main>
      <header><button className="icon-btn show-side" onClick={() => { if (innerWidth <= 760) setSide(true); else { setWide(true); keep("hz-side", "1"); } }} aria-label={t("menu")} title={t("menu")}><Icon d="M4 5h16v14H4zM9.5 5v14" /></button>
        {current && <button className="title" onClick={() => showPanel(true, "conf")} title={t("tabConf")}>{current.title}</button>}
        <button className={"icon-btn panel-btn" + (panel ? " on" : "")} aria-expanded={panel} onClick={() => showPanel(!panel)} aria-label={t("panel")} title={t("panel")}><Icon d="M4 5h16v14H4zM14.5 5v14" /></button></header>
      <div className="list" ref={list} onScroll={e => { const l = e.currentTarget; stick.current = l.scrollHeight - l.scrollTop - l.clientHeight < 60; }}>
        {!msgs.length && !id ? <div className="empty"><img src="/hurzeka.svg" alt="" width="84" height="84" /><h1>{t("hello").replace("{name}", user?.name ?? "")}</h1><p>{t("emptyHint")}</p><div className="starters">{STARTERS.map(k => <button key={k} onClick={() => { setText(t(k) + " "); box.current?.focus(); }}>{t(k)}</button>)}</div></div>
          : <div className="col" aria-live="polite" aria-busy={busy}>{msgs.map((m, i) => <article key={i} className={m.role}>
            {!!m.files?.length && <div className="files">{m.files.map(f => f.kind === "image" ? <img key={f.id} src={"/api/files/" + f.id} alt={f.name} /> : <span className="chip" key={f.id}>{f.name}{f.truncated && ` (${t("fileCut")})`}</span>)}</div>}
            {m.role === "user" ? m.content && <div className="bubble">{m.content}</div> : <>
              {m.reasoning && thoughts && <Thoughts m={m} live={!!m.thinking} />}
              {m.thinking && !(m.reasoning && thoughts) && <p className="wait"><i />{t(m.reasoning ? "thoughtLive" : "thinking")}</p>}
              {m.blocked ? <p className="notice">{t("blocked")}</p> : m.confirm ? <div className="notice consent"><strong>{t("confirmTitle")}</strong><p>{t("confirmBody")}</p>{i === msgs.length - 1 && <button type="button" className="btn primary" disabled={busy} onClick={() => void send(undefined, true)}>{t("confirmYes")}</button>}</div> : m.content && <Reply m={m} live={busy && i === msgs.length - 1} />}
              {m.error && <p className="error">{err(m.error)}</p>}{m.note && <p className="notice">{t("cut")}</p>}
              {m.content && !(busy && i === msgs.length - 1) && <Copy text={m.content} />}</>}
          </article>)}</div>}
      </div>
      <form className={"composer" + (drag ? " drag" : "")} onSubmit={send}>
        {error && <p className="error" role="alert">{err(error)}</p>}
        {!!pending.length && <div className="files">{pending.map(p => <span className="chip" key={p.key}>{p.info?.kind === "image" && <img src={"/api/files/" + p.info.id} alt="" />}{p.info ? p.name + (p.info.truncated ? ` (${t("fileCut")})` : "") : <span className="load"><span>{p.name}</span><small>{status(p).text}</small><progress value={status(p).value} aria-label={`${p.name}: ${status(p).text}`} /></span>}{<button type="button" onClick={() => unpick(p)} aria-label={t("removeFile") + ": " + p.name}><Icon d="M7 7l10 10M17 7 7 17" /></button>}</span>)}</div>}
        <textarea ref={box} rows={1} value={text} maxLength={60000} placeholder={t("placeholder")} aria-label={t("placeholder")} autoFocus={matchMedia("(pointer: fine)").matches} onChange={e => setText(e.target.value)}
          onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); void add([...e.clipboardData.files]); } }}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); void send(); } }} />
        <div className="tools">
          <Composer onFiles={(f, faces) => void add(f, faces)} onError={problem} onText={x => { setText(v => (v.trim() ? v.trimEnd() + " " : "") + x); box.current?.focus(); }} />
          {user?.features.includes("think") && <button type="button" className={"toggle" + (think ? " on" : "")} aria-pressed={think} title={t("thinkHint")} onClick={() => setThink(!think)}>{t("think")}</button>}
          {busy ? <button type="button" className="send" onClick={stop} aria-label={t("stop")} title={t("stop")}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7.5" y="7.5" width="9" height="9" rx="1.5" fill="currentColor" /></svg></button>
            : <button className="send" disabled={uploading || (!text.trim() && !pending.length)} aria-label={t("send")} title={t("send")}><Icon d="M12 19V5M6 11l6-6 6 6" /></button>}
        </div>
      </form>
      <p className="disclaimer">{t("disclaimer")}{user?.tokens != null && <> <button onClick={() => showPanel(true, "tokens")}>{t("tokensShort").replace("{n}", user.tokens.toLocaleString(lang))}</button></>}</p>
    </main>
    {panel && <><div className="shade-r" onClick={() => showPanel(false)} /><Drawer msgs={msgs} busy={busy} conf={conf} context={context} isNew={!id} saved={saved} tab={tab} setTab={setTab} onConf={changeConf} onFlush={() => void flush()} onJump={jump} onClose={() => showPanel(false)} onDelete={() => current && void remove(current)} /></>}
    {ayar && <SettingsDialog section={["genel", "kullanim", "guvenlik", "hesap"].includes(ayar) ? ayar : "genel"} onSection={settings} onClose={() => settings(null)} />}
  </div>;
}
