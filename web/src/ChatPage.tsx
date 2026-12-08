import { memo, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import Markdown from "react-markdown";
import { Link, useNavigate, useParams } from "react-router-dom";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import Composer from "./ComposerTools";
import { api, chat, codeOf, download, logout, type FileInfo, type Msg } from "./api";
import { usePrefs } from "./i18n";
import { Logo, PrefButtons, useSession } from "./main";

type Conv = { id: string; title: string };
type Pending = { key: number; name: string; info?: FileInfo };
let seq = 0;
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;

// Modelin yazdığı uzak görseller yüklenmez: adres üzerinden veri sızdırılabilir.
const Answer = memo(({ text }: { text: string }) => <div className="md"><Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeHighlight, { detect: false }]]} components={{
  img: ({ alt }) => <em>{alt}</em>, a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a>,
  table: ({ children }) => <div className="scroll"><table>{children}</table></div>,
}}>{text}</Markdown></div>);

const FILE = /^:::dosya[ \t]+([^\n]+?\.(?:docx|pptx|xlsx|pdf))[ \t]*\n([\s\S]*?)(?:\n:::[ \t]*$|(?![\s\S]))/gim;
function OfficeCard({ name, body, closed, live, id, n }: { name: string; body: string; closed: boolean; live: boolean; id?: number; n: number }) {
  const { t, err } = usePrefs(); const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function get() { setBusy(true); setError(""); try { await download(`/messages/${id}/files/${n}`, name); } catch (e) { setError(codeOf(e)); } setBusy(false); }
  return <div className="office"><div><strong>{name}</strong>{closed && id ? <button className="btn" disabled={busy} onClick={get}>{t(busy ? "building" : "download")}</button> : <span className="small">{t(live || closed ? "preparing" : "unfinished")}</span>}</div>
    {error && <p className="error" role="alert">{err(error)}</p>}<details><summary>{t("preview")}</summary><Answer text={body} /></details></div>;
}
/** Yanıttaki dosya bloklarını indirilebilir kartlara çevirir. */
function Reply({ m, live }: { m: Msg; live: boolean }) {
  const out = []; let at = 0, n = 0;
  for (const f of m.content.matchAll(FILE)) {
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
  const uploading = pending.some(p => !p.info);

  const problem = (e: unknown) => { const c = codeOf(e); if (c === "unauthorized") setUser(null); else setError(c); };
  useEffect(() => { api<Conv[]>("/conversations").then(setConvs, problem); return () => abort.current?.abort(); }, []);
  useEffect(() => {
    if (shown.current === id) return; // akış sırasında açılan yeni sohbet
    abort.current?.abort(); shown.current = id; setMsgs([]); setError(""); stick.current = true;
    if (id) { let live = true; api<Msg[]>("/conversations/" + id).then(m => live && setMsgs(m), e => { if (codeOf(e) === "not_found" || codeOf(e) === "invalid") nav("/sohbet", { replace: true }); else problem(e); }); return () => { live = false; }; }
  }, [id]);
  useEffect(() => { if (stick.current && list.current) list.current.scrollTop = list.current.scrollHeight; }, [msgs]);
  useEffect(() => { const b = box.current!; b.style.height = "auto"; b.style.height = Math.min(b.scrollHeight, 220) + "px"; }, [text]);

  async function add(files: File[]) {
    setError("");
    if (pending.length + files.length > 6) return setError("too_many_files");
    await Promise.all(files.map(async f => {
      const key = ++seq; setPending(p => [...p, { key, name: f.name }]);
      try {
        if (f.size > 25e6) throw Object.assign(new Error(), { big: true });
        const fd = new FormData(); fd.append("file", f);
        const info = await api<FileInfo>("/files", "POST", fd);
        setPending(p => p.map(x => (x.key === key ? { ...x, info } : x)));
      } catch (e) { setPending(p => p.filter(x => x.key !== key)); if ((e as { big?: boolean }).big) setError("file_too_large"); else problem(e); }
    }));
  }
  async function send(e?: FormEvent) {
    e?.preventDefault();
    const body = text.trim(), files = pending.flatMap(p => p.info ?? []);
    if (busy || uploading || (!body && !files.length)) return;
    const ctl = new AbortController(); abort.current = ctl; stick.current = true;
    setBusy(true); setError(""); setText(""); setPending([]);
    setMsgs(m => [...m, { role: "user", content: body, files }, { role: "assistant", content: "", thinking: true }]);
    const last = (f: (m: Msg) => Msg) => { if (!ctl.signal.aborted) setMsgs(m => (m.length ? [...m.slice(0, -1), f(m[m.length - 1])] : m)); };
    let started = false;
    try {
      await chat({ conversation_id: id ?? null, text: body, file_ids: files.map(f => f.id), think }, ctl.signal, ev => {
        if (ctl.signal.aborted) return;
        if (ev.type === "start") {
          started = true;
          setConvs(c => [{ id: ev.conversation_id, title: ev.title ?? c.find(x => x.id === ev.conversation_id)?.title ?? "" }, ...c.filter(x => x.id !== ev.conversation_id)]);
          if (!id) { shown.current = ev.conversation_id; nav("/sohbet/" + ev.conversation_id, { replace: true }); }
        } else if (ev.type === "delta") last(m => ({ ...m, thinking: false, content: m.content + ev.text }));
        else if (ev.type === "blocked") last(m => ({ ...m, thinking: false, content: "", reasoning: "", blocked: true }));
        else if (ev.type === "think") last(m => ({ ...m, reasoning: (m.reasoning ?? "") + ev.text }));
        else if (ev.type === "saved") last(m => ({ ...m, id: ev.id, think_seconds: ev.seconds }));
        else if (ev.type === "balance") setUser({ ...user!, tokens: ev.tokens });
        else if (ev.type === "length") last(m => ({ ...m, note: "length" }));
        else if (ev.type === "error") last(m => ({ ...m, thinking: false, error: ev.code }));
      });
    } catch (x) {
      if (!ctl.signal.aborted) {
        if (started) last(m => ({ ...m, thinking: false, error: codeOf(x) }));
        else { setMsgs(m => m.slice(0, -2)); setText(body); setPending(files.map(info => ({ key: ++seq, name: info.name, info }))); problem(x); }
      }
    } finally { if (abort.current === ctl) { abort.current = null; } setBusy(false); last(m => ({ ...m, thinking: false })); }
  }
  function stop() { abort.current?.abort(); setMsgs(m => { const l = m[m.length - 1]; return l?.content ? [...m.slice(0, -1), { ...l, thinking: false }] : m.slice(0, -1); }); }
  async function remove(c: Conv) {
    if (!confirm(t("confirmDeleteChat"))) return;
    try { await api("/conversations/" + c.id, "DELETE"); setConvs(x => x.filter(y => y.id !== c.id)); if (c.id === id) nav("/sohbet"); } catch (e) { problem(e); }
  }
  const open = (to: string) => { setSide(false); nav(to); };
  const drop = (e: DragEvent) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) void add([...e.dataTransfer.files]); };

  return <div className={"chat" + (side ? " side-open" : "")} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }} onDrop={drop}>
    <aside aria-label={t("chats")}>
      <div className="side-top"><Logo /><button className="icon-btn mobile" onClick={() => setSide(false)} aria-label={t("close")}><Icon d="M6 6l12 12M18 6 6 18" /></button></div>
      <button className="btn new" onClick={() => open("/sohbet")}><Icon d="M12 5v14M5 12h14" />{t("newChat")}</button>
      <div className="convs">{convs.length ? convs.map(c => <div key={c.id} className={"conv" + (c.id === id ? " on" : "")}><button onClick={() => open("/sohbet/" + c.id)} aria-current={c.id === id}>{c.title}</button><button className="del" onClick={() => remove(c)} aria-label={t("deleteChat") + ": " + c.title}><Icon d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7" /></button></div>) : <p className="small">{t("noChats")}</p>}</div>
      <div className="account"><span title={user?.email}>{user?.name}</span><button className="text-btn" onClick={logout}>{t("logout")}</button><Link className="text-btn" to="/ayarlar">{t("settings")}</Link></div>
    </aside>
    <div className="shade" onClick={() => setSide(false)} />
    <main>
      <header><button className="icon-btn mobile" onClick={() => setSide(true)} aria-label={t("menu")}><Icon d="M4 7h16M4 12h16M4 17h16" /></button><nav>{user?.admin && <Link className="text-btn out" to="/yonetim">{t("admin")}</Link>}<PrefButtons /></nav></header>
      <div className="list" ref={list} onScroll={e => { const l = e.currentTarget; stick.current = l.scrollHeight - l.scrollTop - l.clientHeight < 60; }}>
        {!msgs.length && !id ? <div className="empty"><h1>{t("hello").replace("{name}", user?.name ?? "")}</h1><p>{t("emptyHint")}</p></div>
          : <div className="col" aria-live="polite" aria-busy={busy}>{msgs.map((m, i) => <article key={i} className={m.role}>
            {!!m.files?.length && <div className="files">{m.files.map(f => f.kind === "image" ? <img key={f.id} src={"/api/files/" + f.id} alt={f.name} /> : <span className="chip" key={f.id}>{f.name}{f.truncated && ` (${t("fileCut")})`}</span>)}</div>}
            {m.role === "user" ? m.content && <div className="bubble">{m.content}</div> : <>
              {m.reasoning && thoughts && <Thoughts m={m} live={!!m.thinking} />}
              {m.thinking && !(m.reasoning && thoughts) && <p className="wait"><i />{t(m.reasoning ? "thoughtLive" : "thinking")}</p>}
              {m.blocked ? <p className="notice">{t("blocked")}</p> : m.content && <Reply m={m} live={busy && i === msgs.length - 1} />}
              {m.error && <p className="error">{err(m.error)}</p>}{m.note && <p className="notice">{t("cut")}</p>}
              {m.content && !(busy && i === msgs.length - 1) && <Copy text={m.content} />}</>}
          </article>)}</div>}
      </div>
      <form className={"composer" + (drag ? " drag" : "")} onSubmit={send}>
        {error && <p className="error" role="alert">{err(error)}</p>}
        {!!pending.length && <div className="files">{pending.map(p => <span className="chip" key={p.key}>{p.info?.kind === "image" && <img src={"/api/files/" + p.info.id} alt="" />}{p.name}{!p.info ? ` · ${t("reading")}` : p.info.truncated ? ` (${t("fileCut")})` : ""}{p.info && <button type="button" onClick={() => setPending(x => x.filter(y => y !== p))} aria-label={t("removeFile") + ": " + p.name}><Icon d="M7 7l10 10M17 7 7 17" /></button>}</span>)}</div>}
        <textarea ref={box} rows={1} value={text} maxLength={60000} placeholder={t("placeholder")} aria-label={t("placeholder")} autoFocus={matchMedia("(pointer: fine)").matches} onChange={e => setText(e.target.value)}
          onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); void add([...e.clipboardData.files]); } }}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); void send(); } }} />
        <div className="tools">
          <Composer onFiles={f => void add(f)} onError={problem} onText={x => { setText(v => (v.trim() ? v.trimEnd() + " " : "") + x); box.current?.focus(); }} />
          <button type="button" className={"toggle" + (think ? " on" : "")} aria-pressed={think} title={t("thinkHint")} onClick={() => setThink(!think)}>{t("think")}</button>
          {busy ? <button type="button" className="send" onClick={stop} aria-label={t("stop")} title={t("stop")}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7.5" y="7.5" width="9" height="9" rx="1.5" fill="currentColor" /></svg></button>
            : <button className="send" disabled={uploading || (!text.trim() && !pending.length)} aria-label={t("send")} title={t("send")}><Icon d="M12 19V5M6 11l6-6 6 6" /></button>}
        </div>
      </form>
      <p className="disclaimer">{t("disclaimer")}{user?.tokens != null && <> <Link to="/ayarlar">{t("tokensShort").replace("{n}", user.tokens.toLocaleString(lang))}</Link></>}</p>
    </main>
  </div>;
}
