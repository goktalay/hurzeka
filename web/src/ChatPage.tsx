import { memo, useEffect, useRef, useState, type DragEvent, type FormEvent, useMemo } from "react";
import RowMenu, { type MenuAt, type Place } from "./RowMenu";
import Resizer, { panelWidths } from "./Resizer";
import { toolOfKey } from "./Tools";
import Markdown from "react-markdown";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import Composer from "./ComposerTools";
import FileDialog from "./FileDialog";
import Drawer, { type Tab } from "./Drawer";
import SettingsDialog, { type Section } from "./SettingsDialog";
import { atLeast, Offline, Panel as CodePanel, remoteTexts, UpdateBar, useCode, View as CodeView, type Item as CodeItem, type Mode, type Usage } from "./Remote";
import { Segments } from "./UserMenu";
import { Thinking } from "./Thinking";
import UserMenu from "./UserMenu";
import { api, chat, codeOf, download, follow, logout, lost, MEDIA_BLOCK, OFFICE, type ChatEvent, type Conf, type Queued, type FileInfo, type Msg, type Source, upload } from "./api";
import { usePrefs, type Key } from "./i18n";
import { Pre } from "./Code";
import { Logo, useSession } from "./main";
import Logo3D from "./Logo3D";

type Conv = { id: string; title: string; at: string; live?: boolean; color?: string; pinned?: boolean; group?: string; unread?: boolean; archived?: boolean };
const EMPTY: Conf = { title: "", instructions: "", length: "normal", creativity: "balanced", links: [] };
const STARTERS: [Key, Key, string][] = [["pill1", "start1", "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"], ["pill2", "start2", "M3 8.5 12 4l9 4.5-9 4.5zM7 11v4.5c1.5 1.3 3.2 2 5 2s3.5-.7 5-2V11"], ["pill3", "start3", "M4 5h16v10H4zM12 15v4M8.5 19h7"], ["pill4", "start4", "M12 4v16M5 8h14M5 8l-2.5 6a3 3 0 0 0 5 0zM19 8l-2.5 6a3 3 0 0 0 5 0z"]];
const greeting = (): Key => { const h = new Date().getHours(); return h >= 5 && h < 12 ? "hiMorning" : h >= 12 && h < 18 ? "hiDay" : "hiEvening"; };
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
const MEDIA = /\.(mp4|mov|m4v|webm|mkv|avi|3gp|mpe?g|wmv|mp3|m4a|wav|og[ga]|opus|aac|flac|wma|amr|zip|rar|7z|tar|gz|tgz|t?bz2|t?xz|zst|cab|iso|stl|obj|ply|off|3mf|glb|gltf|step|stp|iges|igs)$/i;
let seq = 0;
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;

// Modelin yazdığı uzak görseller yüklenmez: adres üzerinden veri sızdırılabilir.
type Mark = { type: string; value?: string; url?: string; title?: string; children?: Mark[] };
/** Metindeki [1] gibi numaraları kaynağın bağlantısına çevirir; kod içindekilere dokunmaz. */
const cite = (sources: Source[]) => () => (tree: Mark) => {
  const walk = (n: Mark) => { if (n.type === "link" || !n.children) return; n.children = n.children.flatMap(c => {
    if (c.type !== "text") { walk(c); return [c]; }
    return c.value!.split(/(\[\d{1,2}\])/).filter(Boolean).map(v => { const s = /^\[\d+\]$/.test(v) ? sources[+v.slice(1, -1) - 1] : undefined; return s ? { type: "link", url: s.url, title: s.title, children: [{ type: "text", value: v.slice(1, -1) }] } : { type: "text", value: v }; });
  }); }; walk(tree);
};
const NONE: Source[] = [];
const Answer = memo(({ text, sources = NONE }: { text: string; sources?: Source[] }) => <div className={"md" + (sources.length ? " cited" : "")}><Markdown remarkPlugins={sources.length ? [remarkGfm, cite(sources)] : [remarkGfm]} rehypePlugins={[[rehypeHighlight, { detect: false }]]} components={{
  img: ({ alt }) => <em>{alt}</em>, a: ({ href, title, children }) => <a href={href} title={title} className={title && /^\d+$/.test(String(children)) ? "cite" : undefined} target="_blank" rel="noopener noreferrer nofollow">{children}</a>,
  table: ({ children }) => <div className="scroll"><table>{children}</table></div>, pre: Pre,
}}>{text}</Markdown></div>);

function OfficeCard({ name, body, closed, live, id, n }: { name: string; body: string; closed: boolean; live: boolean; id?: number; n: number }) {
  const { t, err } = usePrefs(); const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function get() { setBusy(true); setError(""); try { await download(`/messages/${id}/files/${n}`, name); } catch (e) { setError(codeOf(e)); } setBusy(false); }
  return <div className="office"><div><strong>{name}</strong>{closed && id ? <button className="btn" disabled={busy} onClick={get}>{t(busy ? "building" : "download")}</button> : <span className="small">{t(live || closed ? "preparing" : "unfinished")}</span>}</div>
    {error && <p className="error" role="alert">{err(error)}</p>}<details><summary>{t("preview")}</summary>{/\.(docx|pptx|xlsx|pdf)$/i.test(name) ? <Answer text={body} /> : <pre className="raw">{body}</pre>}</details></div>;
}
/** Medya stüdyosunun sonucu: görsel, video ya da ses sohbette görünür ve indirilir. Uzun işler hazır olana kadar yeniden sorulur. */
function MediaCard({ name, body, closed, live, id, n }: { name: string; body: string; closed: boolean; live: boolean; id?: number; n: number }) {
  const { t, err } = usePrefs(); const [state, setState] = useState("wait");
  const url = `/api/messages/${id}/media/${n}`, kind = /\.(mp4|webm)$/i.test(name) ? "video" : /\.(mp3|wav|ogg|m4a)$/i.test(name) ? "audio" : "image";
  useEffect(() => {
    if (!closed || !id) return; let on = true, timer = 0; setState("wait");
    const ask = () => api(`/messages/${id}/media/${n}?check=1`).then(() => on && setState("ok"), e => { if (!on) return; const c = codeOf(e); if (c === "media_wait") timer = window.setTimeout(ask, 2500); else setState(c); });
    ask(); return () => { on = false; clearTimeout(timer); };
  }, [closed, id, n]);
  return <div className="office media"><div><strong>{name}</strong>{state === "ok" ? <a className="btn" href={url + "?dl=1"} download={name}>{t("download")}</a> : state === "wait" && <span className="small" role="status">{t(closed && id ? "mediaBuilding" : live || closed ? "preparing" : "unfinished")}</span>}</div>
    {state === "ok" && (kind === "image" ? <a className="shot" href={url} target="_blank" rel="noreferrer"><img src={url} alt={name} /></a> : kind === "video" ? <video controls playsInline preload="metadata" src={url} /> : <audio controls preload="metadata" src={url} />)}
    {state !== "ok" && state !== "wait" && <p className="error" role="alert">{err(state)}</p>}<details><summary>{t("mediaSteps")}</summary><pre className="raw">{body}</pre></details></div>;
}

/** Yanıttaki dosya ve medya bloklarını karta çevirir. Her türün sırası sunucudaki sırayla aynıdır. */
function Reply({ m, live, arc }: { m: Msg; live: boolean; arc?: FileInfo }) {
  const out = []; let at = 0, n = 0, k = 0, whole = 0;
  const blocks = [...[...m.content.matchAll(OFFICE)].map(f => ({ f, media: false })), ...[...m.content.matchAll(MEDIA_BLOCK)].map(f => ({ f, media: true }))].sort((a, b) => a.f.index - b.f.index);
  for (const { f, media } of blocks) {
    if (f.index < at) continue;
    const before = m.content.slice(at, f.index).trim(); if (before) out.push(<Answer key={"t" + at} text={before} sources={m.sources} />);
    const closed = /\n:::[ \t]*$/.test(f[0]); if (closed && !media) whole++;
    if (media) { out.push(<MediaCard key={"m" + k} name={f[1].trim()} body={f[2]} closed={closed} live={live} id={m.id} n={k} />); k++; }
    else { out.push(<OfficeCard key={"f" + n} name={f[1].trim()} body={f[2]} closed={closed} live={live} id={m.id} n={n} />); n++; }
    at = f.index + f[0].length;
  }
  const rest = m.content.slice(at).trim(); if (rest) out.push(<Answer key={"t" + at} text={rest} sources={m.sources} />);
  return <>{out}{!live && m.id && (whole > 1 || (!!whole && arc)) && <Zip id={m.id} arc={arc} />}</>;
}
/** Yanıttaki dosyalar tek zip; sohbette arşiv varsa onun değişmeyen dosyalarıyla birlikte. */
function Zip({ id, arc }: { id: number; arc?: FileInfo }) {
  const { t, err } = usePrefs(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function get(a?: FileInfo) { setBusy(true); setError(""); try { await download(`/messages/${id}/zip${a ? "?archive_id=" + a.id : ""}`, a ? a.name.replace(/\.[^.]+$/, "") + "-yeni.zip" : "dosyalar.zip"); } catch (e) { setError(codeOf(e)); } setBusy(false); }
  return <div className="zip">{arc && <button className="btn primary" disabled={busy} onClick={() => void get(arc)}>{t("zipMerged").replace("{name}", arc.name)}</button>}<button className="btn" disabled={busy} onClick={() => void get()}>{t("zipOnly")}</button>{error && <p className="error" role="alert">{err(error)}</p>}</div>;
}

/** Arama adımları: yanıt hazırlanırken ne arandığı ve hangi sitelerin okunduğu. */
function Steps({ m }: { m: Msg }) {
  const { t } = usePrefs();
  return <ul className="steps" aria-live="polite">{m.steps!.map((s, i) => <li key={i} className={s.step}><Icon d={s.step === "search" ? "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12M15.5 15.5 20 20" : s.step === "read" ? "M5 5h6l1 1 1-1h6v13h-6l-1 1-1-1H5zM12 6v13" : s.step === "repo" ? "M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14" : "M12 7v6M12 16.5h.01M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17"} /><span>{t(`s_${s.step}`)}{!!s.items.length && ": " + s.items.join(", ")}</span></li>)}</ul>;
}

function Sources({ list }: { list: Source[] }) {
  const { t } = usePrefs(), host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
  return <details className="sources"><summary>{t("sources")} ({list.length})</summary><ol>{list.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.title}</a> <small>{host(s.url)}</small></li>)}</ol></details>;
}

/** Modelin düşüncesi: yanıttan ayrı stilde, tek tek açılıp kapanabilir. */
function Thoughts({ m, live }: { m: Msg; live: boolean }) {
  const { t, lang } = usePrefs(); const [open, setOpen] = useState<boolean | null>(null), box = useRef<HTMLDivElement>(null);
  const on = open ?? false; // varsayılan kapalı: tek satır; tıklanınca açılır
  useEffect(() => { if (live && box.current) box.current.scrollTop = box.current.scrollHeight; }, [m.reasoning, live]);
  return <div className={"thoughts" + (live ? " live" : "")}><button aria-expanded={on} onClick={() => setOpen(!on)}>{live ? <Thinking label={t("thoughtLive")} /> : <><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M8.5 14.5a6 6 0 1 1 7 0V16h-7z" /></svg>{t("thoughtFor").replace("{n}", Math.max(1, Math.round(m.think_seconds ?? 0)).toLocaleString(lang))}</>}<svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></button>
    {on && <div ref={box}>{m.reasoning}</div>}</div>;
}

function Copy({ text }: { text: string }) {
  const { t } = usePrefs(); const [ok, setOk] = useState(false);
  return <button type="button" className="act" aria-label={t(ok ? "copied" : "copy")} title={t(ok ? "copied" : "copy")} onClick={() => navigator.clipboard.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 2000); }, () => {})}><Icon d={ok ? "M5 12.5l4.5 4.5L19 7.5" : "M9 9h10v11H9zM5 15V4h10"} /></button>;
}

/** Rıza verilmeden site kullanılamaz; pencere kapatılamaz, yalnızca onaylanır ya da çıkılır. */
function Consent({ onYes, onAccount }: { onYes(): void; onAccount(): void }) {
  const { t } = usePrefs(), box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current!.showModal(); }, []);
  return <dialog ref={box} className="consent-box" aria-labelledby="cb-h" onCancel={e => e.preventDefault()}><h2 id="cb-h">{t("abroadTitle")}</h2><p>{t("abroadAsk")}</p><p>{t("abroadMore")} <a href="/kvkk" target="_blank">{t("abroadLink")}</a></p>
    <div className="row"><button type="button" className="btn" onClick={onAccount}>{t("account")}</button><button type="button" className="btn" onClick={() => void logout()}>{t("logout")}</button><button type="button" className="btn primary" autoFocus onClick={onYes}>{t("abroadYes")}</button></div></dialog>;
}

/** Yeni oturumun açılacağı bilgisayarı seçtirir; ekransız sunucuda klasör yolu da yazılır. */
function HostPick({ hosts, t, onClose, onStart }: { hosts: { id: string; name: string; os: string; headless?: boolean; home?: string; dir?: string; auto?: boolean }[]; t: (k: Key) => string; onClose(): void; onStart(host: string, cwd: string, pick: boolean): void }) {
  const box = useRef<HTMLDialogElement>(null), [pick, setPick] = useState(hosts[0]?.id ?? ""), host = hosts.find(h => h.id === pick), [path, setPath] = useState(hosts[0]?.home ?? ""), [other, setOther] = useState(false);
  useEffect(() => { box.current?.showModal(); }, []);
  return <dialog ref={box} className="host-pick" aria-labelledby="hp-h" onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === box.current) onClose(); }}>
    <form onSubmit={e => { e.preventDefault(); if (host && (!host.headless || path.trim())) onStart(host.id, host.headless ? path.trim() : "", other); }}>
      <h2 id="hp-h">{t("pickHostTitle")}</h2>
      <div className="host-list" role="radiogroup" aria-labelledby="hp-h">{hosts.map(h => <button type="button" key={h.id} role="radio" aria-checked={h.id === pick} onClick={() => { setPick(h.id); setPath(h.home ?? ""); setOther(false); }}><strong>{h.name}</strong><small>{h.os}{h.headless ? " · " + t("serverTag") : ""}{h.auto ? " · " + t("serverAutoTag") : ""}</small></button>)}</div>
      {host?.headless ? <><label>{t("pickPathLabel")}<input value={path} onChange={e => setPath(e.target.value)} placeholder="/home/kullanici/proje" spellCheck={false} autoComplete="off" autoFocus required /></label>{host.auto && <p className="small warn">{t("serverAutoNote")}</p>}</> : host?.dir && !other ? <p className="small">{t("pickDirNote").replace("{d}", host.dir)} <button type="button" className="link" onClick={() => setOther(true)}>{t("pickDirChange")}</button></p> : <p className="small">{t("pickFolderNote")}</p>}
      <div className="acts"><button type="button" className="btn" onClick={onClose}>{t("cancel")}</button><button className="btn primary">{t("codeNew")}</button></div></form></dialog>;
}

export default function ChatPage() {
  const { t, err, lang, think, search, thoughts, setThink, setSearch } = usePrefs(), { user, setUser } = useSession(), nav = useNavigate(), { id, sid } = useParams();
  // Kenar çubuğu iki sekmelidir: sohbetler ve bilgisayarda açılıp uzaktan kontrole alınan Code oturumları.
  const [codeMode, setCodeMode] = useState<Mode>(), [codeItems, setCodeItems] = useState<CodeItem[]>([]), [places, setPlaces] = useState<Record<string, Place>>({}), [menu, setMenu] = useState<MenuAt | null>(null), [titles, setTitles] = useState<Record<string, string>>({}), [editing, setEditing] = useState<{ i: number; text: string } | null>(null), [gone, setGone] = useState<string[]>([]);
  const [codeUsage, setCodeUsage] = useState<Usage[]>([]);
  useEffect(() => { setCodeMode(undefined); setCodeUsage([]); setCodeItems([]); }, [sid]);
  const canCode = !!user?.features.includes("code"), [sideTab, setSideTab] = useState<"chat" | "code">(sid || location.hash === "#code" ? "code" : "chat"), codeData = useCode(canCode && (sideTab === "code" || !!sid)), codes = codeData?.sessions, hosts = codeData?.hosts ?? [], code = codes?.find(s => s.id === sid);
  // Bağlı bilgisayarda oturum başlatma: klasör orada seçilir; yeni oturum listeye düşünce açılır.
  const [starting, setStarting] = useState<{ known: Set<string>; until: number; host: string; errn: number; dir: string; ask: boolean }>(), ct = remoteTexts(lang);
  const [picking, setPicking] = useState(false);
  const begin = (h: string, body: { resume?: string; cwd?: string; pick?: boolean }) => { const hh = hosts.find(x => x.id === h); void api(`/code/host/${h}/start`, "POST", { resume: "", cwd: "", pick: false, ...body }).then(() => { if (!body.resume) setStarting({ known: new Set(codes?.map(s => s.id)), until: Date.now() + 180_000, host: h, errn: hh?.errn ?? 0, dir: body.cwd || hh?.dir || "", ask: !!body.pick || (!hh?.headless && !hh?.dir) }); }, e => alert(err(codeOf(e)))); };
  // Tek bir pencereli bilgisayar varsa doğrudan klasör seçtirilir; birden çok bilgisayar ya da ekransız sunucu varsa seçim penceresi açılır.
  const startCode = (resume?: string, pick?: boolean) => { const h = (resume && codes?.find(s => s.id === resume)?.host) || hosts[0]?.id; if (!h) return; if (resume) return begin(h, { resume }); if (hosts.length > 1 || hosts[0].headless) setPicking(true); else begin(h, { pick }); };
  useEffect(() => { if (!starting) return; const fresh = codes?.find(s => s.online && !starting.known.has(s.id)), bad = hosts.find(x => x.id === starting.host); if (fresh) { setStarting(undefined); nav("/code/" + fresh.id); } else if (bad && (bad.errn ?? 0) > starting.errn) { setStarting(undefined); alert(bad.error || t("codeLost")); } else if (Date.now() > starting.until || (codeData && !hosts.length)) { setStarting(undefined); if (codeData && !hosts.length) alert(t("codeLost")); } }, [codes, starting, hosts.length]);
  const hostPick = picking && <HostPick hosts={hosts} t={t} onClose={() => setPicking(false)} onStart={(h, cwd, pick) => { setPicking(false); begin(h, { cwd, pick }); }} />;
  const codeName = (s: { title?: string; cwd: string; name: string }) => s.title || s.cwd.split(/[\\/]/).filter(Boolean).pop() || s.name;
  useEffect(() => { if (sid) setSideTab("code"); }, [sid]);
  const [convs, setConvs] = useState<Conv[]>([]), [msgs, setMsgs] = useState<Msg[]>([]), [text, setText] = useState("");
  const [pending, setPending] = useState<Pending[]>([]), [busy, setBusy] = useState(false), [queue, setQueue] = useState<Queued[]>([]), more = useRef(false);
  const [error, setError] = useState(""), [side, setSide] = useState(false), [drag, setDrag] = useState(false);
  const abort = useRef<AbortController>(null), liveId = useRef(""), halt = useRef(false), shown = useRef<string | undefined>(undefined), list = useRef<HTMLDivElement>(null), stick = useRef(true);
  const box = useRef<HTMLTextAreaElement>(null);
  const widths = useMemo(panelWidths, []), [tints, setTints] = useState<Record<string, string>>({});
  const [wide, setWide] = useState(read("hz-side") !== "0"), [panel, setPanel] = useState(read("hz-panel") === "1" && innerWidth >= 1100), [tab, setTab] = useState<Tab>("files"), [find, setFind] = useState(""), [hits, setHits] = useState<Hit[] | null>(null);
  const [params, setParams] = useSearchParams(), ayar = params.get("ayar") as Section | null, goal = params.get("m"), jumped = useRef(""), dropped = useRef(new Set<number>());
  const settings = (s: Section | null) => { setSide(false); setParams(p => { if (s) p.set("ayar", s); else p.delete("ayar"); return p; }, { replace: !s || !!ayar }); };
  const [conf, setConf] = useState<Conf>(EMPTY), [context, setContext] = useState(262144), [saved, setSaved] = useState(false);
  const confNow = useRef(conf), unsaved = useRef<{ id: string; conf: Conf }>(null), timer = useRef(0);
  const [opened, setOpened] = useState<FileInfo | null>(null);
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
  // Code oturumunda yan panel araçlarının kısayolları (Ctrl+Shift+D/B/F, Ctrl+", Ctrl+Ş).
  useEffect(() => { if (!sid) return; const on = (e: KeyboardEvent) => { const k = toolOfKey(e); if (!k) return; e.preventDefault(); keep("hz-code-tab", k); setPanel(true); keep("hz-panel", "1"); window.dispatchEvent(new CustomEvent("hz-code-tab", { detail: k })); }; window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on); }, [sid]);
  function jump(i: number) {
    stick.current = false; if (innerWidth < 1100) showPanel(false);
    const a = list.current?.querySelectorAll("article")[i]; a?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    a?.animate([{ opacity: 0.35 }, { opacity: 1 }], 900);
  }
  useEffect(() => { api<Conv[]>("/conversations").then(setConvs, problem); return () => { abort.current?.abort(); void flush(); }; }, []);
  useEffect(() => {
    if (shown.current === id) return; // akış sırasında açılan yeni sohbet
    void flush(); abort.current?.abort(); shown.current = id; putConf(EMPTY); setSaved(false); setEditing(null); setMsgs([]); setQueue([]); setError(""); setBusy(false); stick.current = true; liveId.current = "";
    if (id) { const ctl = new AbortController(); abort.current = ctl; api<Conf & { context: number }>(`/conversations/${id}/settings`).then(({ context, ...c }) => { if (!ctl.signal.aborted) { putConf(c); setContext(context); } }, () => {}); void openConv(id, ctl); return () => ctl.abort(); }
  }, [id]);
  useEffect(() => { if (stick.current && list.current) list.current.scrollTop = list.current.scrollHeight; }, [msgs]);
  // Başka sohbette süren üretim bitince kenardaki işaret kalksın
  const anyLive = convs.some(c => c.live);
  useEffect(() => { if (!anyLive) return; const w = setInterval(() => api<Conv[]>("/conversations").then(setConvs, () => {}), 8000); return () => clearInterval(w); }, [anyLive]);
  const mark = (cid: string, live: boolean) => setConvs(c => c.map(x => (x.id === cid && !!x.live !== live ? { ...x, live } : x)));
  const loadQueue = (cid: string) => api<Queued[]>(`/conversations/${cid}/queue`).then(q => { if (shown.current === cid) setQueue(q); }, () => {});
  useEffect(() => { const b = box.current; if (!b) return; b.style.height = "auto"; b.style.height = Math.min(b.scrollHeight, 220) + "px"; }, [text, sid]);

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
    await Promise.all(files.map(f => track(f.name, f.size, 0, (signal, on) => {
      const big = MEDIA.test(f.name); if (f.size > (big ? 95e6 : 25e6)) throw big ? "media_too_large" : "file_too_large";
      const fd = new FormData(); fd.append("file", f); if (faces) fd.append("faces", "true");
      return upload<FileInfo>("/files", fd, signal, on);
    })));
  }
  /** Arşivdeki bir dosyayı ayrı ek olarak ekler. */
  function attach(f: FileInfo, n: number, e: { name: string; size: number }) {
    setError(""); if (pending.length >= 6) return setError("too_many_files");
    void track(e.name.split("/").pop()!, e.size, 1, () => api<FileInfo>(`/files/${f.id}/entries/${n}`, "POST"));
  }
  async function track(name: string, size: number, sent: number, start: (signal: AbortSignal, on: (sent: number) => void) => Promise<FileInfo>) {
      const key = ++seq, stop = new AbortController(); setPending(p => [...p, { key, name, size, sent, stop }]);
      try {
        let info = await start(stop.signal, sent => setPending(p => p.map(x => (x.key === key ? { ...x, sent } : x))));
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
  }
  /** accept: onay bekleyen son soruyu, üye sorumluluğu kabul edince yanıtlatır. */
  /** Üretim olaylarını son mesaja işler. */
  function reader(ctl: AbortController, started?: (ev: ChatEvent & { type: "start" }) => void) {
    const last = (f: (m: Msg) => Msg) => { if (!ctl.signal.aborted) setMsgs(m => (m.length ? [...m.slice(0, -1), f(m[m.length - 1])] : m)); };
    const on = (ev: ChatEvent) => {
      if (ctl.signal.aborted) return;
      if (ev.type === "start") { liveId.current = ev.conversation_id; if (halt.current) stop(); else started?.(ev); }
      else if (ev.type === "delta") last(m => ({ ...m, thinking: false, content: m.content + ev.text }));
      else if (ev.type === "blocked") last(m => ({ ...m, thinking: false, content: "", reasoning: "", blocked: true }));
      else if (ev.type === "confirm") last(m => ({ ...m, thinking: false, confirm: true }));
      else if (ev.type === "think") last(m => ({ ...m, reasoning: (m.reasoning ?? "") + ev.text }));
      else if (ev.type === "search") last(m => ({ ...m, steps: [...(m.steps ?? []), { step: ev.step, items: ev.items }] }));
      else if (ev.type === "file") setMsgs(m => m.map((x, i) => (i === m.length - 2 && !x.files?.some(f => f.id === ev.file.id) ? { ...x, files: [...(x.files ?? []), ev.file] } : x)));
      else if (ev.type === "sources") last(m => ({ ...m, sources: ev.sources }));
      // Yeniden bağlanırken yanıt sunucudan da yüklenmiş olabilir; aynı mesaj iki kez görünmesin.
      else if (ev.type === "saved") void api(`/conversations/${liveId.current}/seen`, "POST").catch(() => {}), setMsgs(m => (m.slice(0, -1).some(x => x.id === ev.id) ? m.slice(0, -1) : m.length ? [...m.slice(0, -1), { ...m[m.length - 1], id: ev.id, think_seconds: ev.seconds, tokens_in: ev.tokens_in, tokens_out: ev.tokens_out }] : m));
      else if (ev.type === "balance") setUser({ ...user!, tokens: ev.tokens });
      else if (ev.type === "length") last(m => ({ ...m, note: "length" }));
      else if (ev.type === "error") last(m => ({ ...m, thinking: false, error: ev.code }));
      else if (ev.type === "next") more.current = true; // sıradaki istek başladı: bu akış bitince ona bağlanılır
    };
    return { last, on };
  }
  /** Sohbeti yükler; üretim sürüyorsa ona bağlanıp olayları baştan işler. Bağlantı yoksa geri gelene dek dener. */
  async function resume(cid: string, ctl: AbortController) {
    const load = async () => { const m = await api<Msg[]>("/conversations/" + cid); if (!ctl.signal.aborted) setMsgs(m); return m; };
    for (let n = 0; ; n++) {
      try {
        more.current = false;
        const base = await load(), { on } = reader(ctl); let begun = false;
        if (ctl.signal.aborted) return;
        void loadQueue(cid);
        const live = await follow(cid, ctl.signal, ev => {
          if (!begun && !ctl.signal.aborted) { begun = true; liveId.current = cid; setBusy(true); mark(cid, true); setMsgs([...base, { role: "assistant", content: "", thinking: true }]); }
          on(ev);
        });
        if (more.current) { n = -1; continue; }
        if (!live && base[base.length - 1]?.role === "user") await load(); // üretim iki istek arasında bitmiş olabilir
        void loadQueue(cid);
        return;
      } catch (x) {
        if (ctl.signal.aborted) return;
        if (!lost(x) || n >= 40) throw x;
        await new Promise(r => setTimeout(r, 1500));
      }
    }
  }
  async function openConv(cid: string, ctl: AbortController) {
    try { await resume(cid, ctl); } catch (e) {
      if (ctl.signal.aborted) return;
      if (codeOf(e) === "not_found" || codeOf(e) === "invalid") nav("/sohbet", { replace: true }); else problem(e);
    } finally { mark(cid, false); if (abort.current === ctl) { abort.current = null; liveId.current = ""; setBusy(false); setMsgs(m => m.map(x => (x.thinking ? { ...x, thinking: false } : x))); } }
  }
  /** Üretim sürerken yazılan istek sunucuda sıraya girer; öncekiler bitince kendiliğinden yanıtlanır. */
  async function enqueue(cid: string, body: string, files: FileInfo[]) {
    setText(""); setPending([]); setError("");
    try {
      const q = await api<Queued>(`/conversations/${cid}/queue`, "POST", { text: body, file_ids: files.map(f => f.id), think, search });
      if (shown.current !== cid) return;
      if (!q.started) return void loadQueue(cid);
      // Üretim tam o anda bitmişti, istek hemen başladı.
      if (abort.current) more.current = true; else { const ctl = new AbortController(); abort.current = ctl; setBusy(true); void openConv(cid, ctl); }
    } catch (x) { setText(body); setPending(files.map(info => ({ key: ++seq, name: info.name, size: 0, sent: 1, stop: new AbortController(), info }))); problem(x); }
  }
  async function unqueue(q: Queued) { try { await api("/queue/" + q.id, "DELETE"); setQueue(x => x.filter(y => y.id !== q.id)); } catch (e) { problem(e); } }
  /** over.regen: son yanıtı silip yeniden üretir. over.text: düzenlenen mesajı gönderir (yazı kutusuna dokunmaz). */
  async function send(e?: FormEvent, accept = false, over?: { text?: string; regen?: boolean }) {
    e?.preventDefault();
    const regen = !!over?.regen, again = accept || regen, typed = !again && over?.text === undefined;
    const body = again ? "" : (over?.text ?? text).trim(), files = typed ? pending.flatMap(p => p.info ?? []) : [];
    if (!again && ((typed && uploading) || (!body && !files.length))) return;
    if (busy) { const cid = liveId.current || id; if (typed && cid) void enqueue(cid, body, files); return; }
    const ctl = new AbortController(); abort.current = ctl; stick.current = true; liveId.current = ""; halt.current = false;
    setBusy(true); setError(""); if (typed) { setText(""); setPending([]); }
    setMsgs(m => [...(accept ? m.slice(0, -1) : regen ? m.slice(0, m.map(x => x.role).lastIndexOf("user") + 1) : [...m, { role: "user" as const, content: body, files }]), { role: "assistant", content: "", thinking: true }]);
    let cid = ""; const first = confNow.current;
    const { last, on } = reader(ctl, ev => {
      cid = ev.conversation_id;
      if (ev.asked) setMsgs(m => m.map((x, i) => (i === m.length - 2 && x.role === "user" && !x.id ? { ...x, id: ev.asked! } : x)));
      setConvs(c => [{ id: cid, title: ev.title ?? c.find(x => x.id === cid)?.title ?? "", at: new Date().toISOString(), live: true }, ...c.filter(x => x.id !== cid)]);
      if (!id) {
        const c = { ...confNow.current, title: ev.title ?? "" }; if (confNow.current !== first) { unsaved.current = { id: cid, conf: c }; void flush(); }
        putConf(c); shown.current = cid; nav("/sohbet/" + cid, { replace: true });
      }
    });
    try {
      await flush();
      let again = false; more.current = false;
      try {
        await chat({ conversation_id: id ?? null, text: body, file_ids: files.map(f => f.id), think, search, accept, regen, ...(!id && { settings: { ...first, title: null } }) }, ctl.signal, on);
        again = more.current;
      } catch (x) {
        // Sayfa arka plana alınınca bağlantı kopar; üretim sunucuda sürer, kaldığı yerden bağlanılır.
        if (ctl.signal.aborted || !cid || !lost(x)) throw x;
        again = true;
      }
      if (again) await resume(cid, ctl);
    } catch (x) {
      if (!ctl.signal.aborted) {
        if (cid) last(m => ({ ...m, thinking: false, error: codeOf(x) }));
        else if (accept) { last(m => ({ ...m, confirm: true })); problem(x); }
        else if (regen) { problem(x); if (id) void api<Msg[]>("/conversations/" + id).then(m => { if (shown.current === id) setMsgs(m); }, () => {}); }
        else { setMsgs(m => m.slice(0, -2)); setText(body); setPending(files.map(info => ({ key: ++seq, name: info.name, size: 0, sent: 1, stop: new AbortController(), info }))); problem(x); }
      }
    } finally { if (cid) mark(cid, false); if (abort.current === ctl) { abort.current = null; liveId.current = ""; setBusy(false); } halt.current = false; last(m => ({ ...m, thinking: false })); }
  }
  /** Düzenlenen mesajı ve sonrasını siler, yeni metni gönderir. */
  async function saveEdit() {
    const e = editing, m = e && msgs[e.i], body = e?.text.trim(); if (!e || !m?.id || !body || busy || !id) return;
    try { await api(`/conversations/${id}/truncate?mid=${m.id}`, "POST"); } catch (x) { return problem(x); }
    setEditing(null); setQueue([]); setMsgs(l => l.slice(0, e.i)); void send(undefined, false, { text: body });
  }
  function rate(m: Msg, value: number) { setMsgs(l => l.map(x => (x.id === m.id ? { ...x, rating: value } : x))); api(`/messages/${m.id}/rate`, "POST", { value }).catch(problem); }
  /** Üretimi sunucuda da durdurur. Sohbet numarası henüz gelmediyse gelince durdurulur. */
  function stop() {
    if (!liveId.current) { halt.current = true; return; }
    const cid = liveId.current, done = api(`/conversations/${cid}/stop`, "POST").catch(() => {}); abort.current?.abort(); abort.current = null; liveId.current = ""; setBusy(false);
    setMsgs(m => { const l = m[m.length - 1]; return l?.content ? [...m.slice(0, -1), { ...l, thinking: false }] : m.slice(0, -1); });
    // Durdurma yalnızca süren yanıtı keser; sırada istek varsa sunucu ona geçer, ona bağlanılır.
    if (queue.length) void done.then(() => { if (shown.current !== cid || abort.current) return; const ctl = new AbortController(); abort.current = ctl; setBusy(true); void openConv(cid, ctl); });
  }
  /** Yükleme, ardından video ve seste işleme ilerlemesi. */
  function status(p: Pending) {
    const pct = (v: number) => (Math.floor(v * 100) / 100).toLocaleString(lang, { style: "percent" }), mb = (v: number) => (v / 1e6).toLocaleString(lang, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
    if (p.sent < 1) return { text: `${t("uploading")} ${pct(p.sent)}` + (p.size > 1e6 ? ` (${mb(p.sent * p.size)} / ${mb(p.size)} MB)` : ""), value: p.sent };
    return p.work?.kind === "media" ? { text: `${t("working")} ${pct(p.work.progress)}`, value: p.work.progress } : { text: t("reading"), value: undefined };
  }
  function unpick(p: Pending) { dropped.current.add(p.key); p.stop.abort(); const f = p.info ?? p.work; if (f) void api("/files/" + f.id, "DELETE").catch(() => {}); setPending(x => x.filter(y => y !== p && y.key !== p.key)); }
  async function remove(c: Conv) {
    if (!confirm(t("confirmDeleteChat"))) return;
    try { if (unsaved.current?.id === c.id) unsaved.current = null; await api("/conversations/" + c.id, "DELETE"); setConvs(x => x.filter(y => y.id !== c.id)); if (c.id === id) nav("/sohbet"); } catch (e) { problem(e); }
  }
  const open = (to: string) => { setSide(false); nav(to); };
  const drop = (e: DragEvent) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) void add([...e.dataTransfer.files]); };

  const [away, setAway] = useState(false);
  const archive = <T extends { archived?: boolean },>(l: T[], row: (x: T) => React.ReactNode) => l.some(x => x.archived) && <details className="grp arch"><summary>{t("archived")}<small>{l.filter(x => x.archived).length}</small></summary>{l.filter(x => x.archived).map(row)}</details>;
  // Sol liste: önce sabitlenenler, sonra kullanıcının grupları, kalanlar güne göre.
  const place = (c: Conv, p: Place) => { setConvs(l => l.map(x => (x.id === c.id ? { ...x, ...p } : x))); api(`/conversations/${c.id}/place`, "POST", p).catch(problem); };
  const placeOf = (x: { pinned?: boolean; group?: string; unread?: boolean; archived?: boolean }): Place => ({ pinned: !!x.pinned, group: x.group ?? "", unread: !!x.unread, archived: !!x.archived });
  const names = (l: { group?: string; archived?: boolean }[]) => [...new Set(l.filter(x => !x.archived).map(x => x.group ?? "").filter(Boolean))].sort((a, b) => a.localeCompare(b, lang));
  const clip = (v: string) => void navigator.clipboard?.writeText(v).catch(() => setError("generic"));
  const convGroups = names(convs);
  // Dokunmatik ekranda sağ tık yok (iPhone uzun basışta menü açmaz): satıra yarım saniye basılı tutunca menü açılır.
  const hold = useRef(0);
  const press = (rid: string) => ({ onTouchStart: (e: React.TouchEvent) => { const p = e.touches[0], x = p.clientX, y = p.clientY; window.clearTimeout(hold.current); hold.current = window.setTimeout(() => setMenu({ id: rid, x, y }), 550); }, onTouchEnd: () => window.clearTimeout(hold.current), onTouchMove: () => window.clearTimeout(hold.current) });
  const rightClick = (rid: string) => (e: React.MouseEvent) => { e.preventDefault(); setMenu({ id: rid, x: e.clientX, y: e.clientY }); };
  /** Yazışmayı düz metin olarak panoya koyar. */
  const copyChat = (c: Conv) => void api<Msg[]>("/conversations/" + c.id).then(m => clip("# " + c.title + "\n\n" + m.filter(x => x.content).map(x => (x.role === "user" ? "**" + t("you") + ":** " : "**Hürzeka:** ") + x.content).join("\n\n")), problem);
  const convRow = (c: Conv) => <div key={c.id} className={"conv" + (c.id === id ? " on" : "") + (c.color ? " tint " + c.color : "") + (c.unread && c.id !== id ? " unread" : "")} onContextMenu={rightClick(c.id)} {...press(c.id)}><button onClick={() => { if (c.unread) place(c, { ...placeOf(c), unread: false }); open("/sohbet/" + c.id); }} aria-current={c.id === id}>{c.live ? <span className="live-dot" role="img" aria-label={t("answering")} title={t("answering")} /> : c.unread && c.id !== id && <span className="unread-dot" role="img" aria-label={t("unreadMark")} />}{c.title}</button>
    <RowMenu id={c.id} name={c.title} color={c.color ?? ""} place={placeOf(c)} groups={convGroups} at={menu} onAt={setMenu} exportUrl={`/api/conversations/${c.id}/export`} openWith={[[t("openTab"), () => window.open("/sohbet/" + c.id, "_blank", "noopener")]]} copy={[[t("copyLink"), () => clip(location.origin + "/sohbet/" + c.id)], [t("copyChat"), () => copyChat(c)], [t("copyTitle"), () => clip(c.title)]]}
      onColor={color => { setConvs(l => l.map(x => (x.id === c.id ? { ...x, color } : x))); api(`/conversations/${c.id}/color`, "POST", { color }).catch(problem); }} onPlace={p => place(c, p)} onDelete={() => void remove(c)}
      onRename={title => { setConvs(l => l.map(x => (x.id === c.id ? { ...x, title } : x))); if (c.id === id) putConf({ ...confNow.current, title }); api(`/conversations/${c.id}/title`, "POST", { title }).catch(problem); }}
      onFork={() => void api<{ id: string }>(`/conversations/${c.id}/fork`, "POST").then(r => { void api<Conv[]>("/conversations").then(setConvs, () => {}); open("/sohbet/" + r.id); }, problem)} /></div>;
  const codeList = (codes ?? []).filter(s => !gone.includes(s.id)).map(s => ({ ...s, title: titles[s.id] ?? s.title, color: tints[s.id] ?? s.color ?? "", ...(places[s.id] ?? placeOf(s)), ...(s.id === sid ? { unread: false } : {}) })), codeGroups = names(codeList.filter(s => !s.shared));
  const hostOpen = (s: { id: string; host?: string | null }, name: string) => void api(`/code/host/${s.host}/open`, "POST", { sid: s.id, name }).catch(e => alert(err(codeOf(e))));
  const codePlace = (s: { id: string }, p: Place) => { setPlaces(x => ({ ...x, [s.id]: p })); api(`/code/remote/${s.id}/place`, "POST", p).catch(problem); };
  const codeRow = (s: typeof codeList[number]) => <div key={s.id} className={"conv code" + (s.id === sid ? " on" : "") + (s.color ? " tint " + s.color : "") + (s.wait || s.unread ? " wait" : "")} onContextMenu={s.shared ? undefined : rightClick(s.id)} {...(s.shared ? {} : press(s.id))}><button onClick={() => { if (s.unread) codePlace(s, { ...placeOf(s), unread: false }); open("/code/" + s.id); }} aria-current={s.id === sid}>{s.online === false ? <Offline label={ct.offline} /> : s.wait ? <span className="live-dot ask" role="img" aria-label={ct.s_ask} title={ct.s_ask} /> : s.busy ? <span className="live-dot" role="img" aria-label={t("answering")} title={t("answering")} /> : s.unread && <span className="unread-dot" role="img" aria-label={t("unreadMark")} />}<span className="code-title">{codeName(s)}</span><small>{s.shared ? s.shared.by + " · " + s.shared.team : s.name + " · " + s.cwd}</small></button>
    {!s.shared && <RowMenu id={s.id} name={codeName(s)} color={s.color} place={placeOf(s)} groups={codeGroups} at={menu} onAt={setMenu} exportUrl={`/api/code/remote/${s.id}/export`}
      openWith={[...(s.host && atLeast(s.version, 0, 12) ? [[t("openFolder"), () => hostOpen(s, "folder")], [t("openTerminal"), () => hostOpen(s, "terminal")], [t("openEditor"), () => hostOpen(s, "editor")]] as [string, () => void][] : []), [t("openTab"), () => window.open("/code/" + s.id, "_blank", "noopener")]]}
      copy={[[t("copyPath"), () => clip(s.cwd)], [t("copyId"), () => clip(s.id)], [t("copyLink"), () => clip(location.origin + "/code/" + s.id)]]}
      onColor={color => { setTints(x => ({ ...x, [s.id]: color })); api(`/code/remote/${s.id}/color`, "POST", { color }).catch(problem); }} onPlace={p => codePlace(s, p)}
      onRename={title => { setTitles(x => ({ ...x, [s.id]: title })); api(`/code/remote/${s.id}/title`, "POST", { title }).catch(problem); }} onShare={() => { open("/code/" + s.id); showPanel(true); }}
      onDelete={() => { if (confirm(ct.deleteAsk)) api(`/code/remote/${s.id}`, "DELETE").then(() => { setGone(g => [...g, s.id]); if (s.id === sid) nav("/sohbet#code"); }, problem); }} />}</div>;
  /** Sabitlenenler ve gruplar; kalanları çağıran dizer. */
  const shelves = <T extends { pinned?: boolean; group?: string; archived?: boolean },>(l: T[], groups: string[], row: (x: T) => React.ReactNode) => <>
    {l.some(x => x.pinned && !x.archived) && <section><h2>{t("pinned")}</h2>{l.filter(x => x.pinned && !x.archived).map(row)}</section>}
    {groups.map(g => { const in_ = l.filter(x => !x.pinned && !x.archived && x.group === g); return !!in_.length && <details key={g} className="grp" open><summary>{g}<small>{in_.length}</small></summary>{in_.map(row)}</details>; })}</>;
  const current = convs.find(c => c.id === id), fresh = !sid && !id && !msgs.length;
  return <div className={"chat" + (side ? " side-open" : "") + (wide ? "" : " no-side") + (panel && (!sid || code) ? " panel-open" : "")} style={widths} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }} onDrop={drop}><Resizer which="side" label={t("resizeSide")} /><Resizer which="panel" label={t("resizePanel")} />
    {hostPick}<aside aria-label={t("chats")}>
      <div className="side-top"><Logo /><button className="icon-btn" onClick={() => { if (side) setSide(false); else { setWide(false); keep("hz-side", "0"); } }} aria-label={t("hideSide")} title={t("hideSide")}><Icon d="M4 5h16v14H4zM9.5 5v14M16 9.5 13.5 12l2.5 2.5" /></button></div>
      {canCode && <div className="side-tabs"><Segments<"chat" | "code"> label={t("sideTabs")} value={sideTab} options={[["chat", t("tabChats")], ["code", "Code"]]} onChange={setSideTab} /></div>}
      {sideTab === "code" ? <>
        {hosts.length ? <button type="button" className="side-btn" onClick={() => startCode()} title={t("codeNew") + " · " + (hosts[0].dir || hosts[0].name)}><span className="plus"><Icon d="M12 5v14M5 12h14" /></span>{t("codeNew")}</button> : <button type="button" className="side-btn" onClick={() => open("/code")}><span className="plus quiet"><Icon d="M8.5 8 4.5 12l4 4M15.5 8l4 4-4 4M13.5 5.5l-3 13" /></span>{t("codeSetup")}</button>}
        <div className="convs">{starting && <p className="notice code-pick">{starting.ask ? t("codePick") : t("codeOpening").replace("{d}", starting.dir)}</p>}{hosts.map(h => <p key={h.id} className="small code-host"><span className="live-dot still" />{t("codeHost").replace("{n}", h.name)}</p>)}{!codes ? null : !codes.length ? <p className="small">{t("codeNone")}</p> : <>{shelves(codeList, codeGroups, codeRow)}{codeList.some(s => !s.pinned && !s.group && !s.archived) && <section><h2>{t("codeOpen")}</h2>{codeList.filter(s => !s.pinned && !s.group && !s.archived).map(codeRow)}</section>}{archive(codeList, codeRow)}</>}</div>
      </> : <>
      <button type="button" className="side-btn" onClick={() => { open("/sohbet"); box.current?.focus(); }}><span className="plus"><Icon d="M12 5v14M5 12h14" /></span>{t("newChat")}</button>
      {!!convs.length && <div className="find"><Icon d="M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12M15.5 15.5 20 20" /><input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder={t("findChat")} aria-label={t("findChat")} /></div>}
      <div className="convs">{!convs.length ? <p className="small">{t("noChats")}</p> : hits ? (!hits.length ? <p className="small">{t("noMatch")}</p> : <ul className="hits" aria-live="polite">{hits.map(h => <li key={h.id + h.message}><button onClick={() => open(`/sohbet/${h.id}${h.message ? "?m=" + h.message : ""}`)}><strong>{h.title}</strong><small>{h.match ? <>{h.before}<mark>{h.match}</mark>{h.after}</> : h.file ?? new Date(h.at).toLocaleDateString(lang, { dateStyle: "medium" })}</small></button></li>)}</ul>) : <>{shelves(convs, convGroups, convRow)}{grouped(convs.filter(c => !c.pinned && !c.group && !c.archived)).map(([k, g]) => <section key={k}><h2>{t(k)}</h2>{g.map(convRow)}</section>)}{archive(convs, convRow)}</>}</div>
      </>}
      <UpdateBar hosts={hosts} on={canCode} />
      <UserMenu onSettings={settings} />
    </aside>
    <div className="shade" onClick={() => setSide(false)} />
    <main className={fresh ? "fresh" : undefined}>
      <header><button className="icon-btn show-side" onClick={() => { if (innerWidth <= 760) setSide(true); else { setWide(true); keep("hz-side", "1"); } }} aria-label={t("menu")} title={t("menu")}><Icon d="M4 5h16v14H4zM9.5 5v14" /></button>
        {sid ? code && <button className="title" onClick={() => showPanel(true)} title={t("tabConf")}>{codeName(code)}</button> : current && <button className="title" onClick={() => showPanel(true, "conf")} title={t("tabConf")}>{current.title}</button>}
        <span className="grow" />
        {sid || sideTab === "code" ? (hosts.length ? <><button className="head-btn" onClick={() => startCode()} title={t("codeNew") + " · " + (hosts[0].dir || hosts[0].name)}><Icon d="M12 5v14M5 12h14" /><span>{t("codeNew")}</span></button>{hosts.length === 1 && !hosts[0].headless && <button className="icon-btn head-more" onClick={() => startCode(undefined, true)} aria-label={t("codeNewPick")} title={t("codeNewPick") + (hosts[0].dir ? " · " + hosts[0].dir : "")}><Icon d="M3 7h6l2 2h10v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" /></button>}<button className="icon-btn head-more" onClick={() => open("/code")} aria-label={t("codeSetup")} title={t("codeSetup")}><Icon d="M8.5 8 4.5 12l4 4M15.5 8l4 4-4 4M13.5 5.5l-3 13" /></button></>
          : <button className="head-btn" onClick={() => open("/code")} title={t("codeSetup")}><Icon d="M8.5 8 4.5 12l4 4M15.5 8l4 4-4 4M13.5 5.5l-3 13" /><span>{t("codeSetup")}</span></button>)
          : <button className="head-btn" onClick={() => { open("/sohbet"); box.current?.focus(); }} title={t("newChat")}><Icon d="M12 5v14M5 12h14" /><span>{t("newChat")}</span></button>}
        {(!sid || code) && <button className={"icon-btn panel-btn" + (panel ? " on" : "")} aria-expanded={panel} onClick={() => showPanel(!panel)} aria-label={t("panel")} title={t("panel")}><Icon d="M4 5h16v14H4zM14.5 5v14" /></button>}</header>
      {sid ? (code ? <CodeView key={code.id} s={code} c={ct} onMode={setCodeMode} onUsage={setCodeUsage} onItems={setCodeItems} onOpenWith={code.host && atLeast(code.version, 0, 12) ? name => hostOpen(code, name) : undefined} onNewHere={hosts.length && atLeast(code.version, 0, 12) ? () => void api(`/code/host/${hosts[0].id}/start`, "POST", { like: code.id }).catch(e => alert(err(codeOf(e)))) : undefined} onNew={hosts.length ? () => startCode() : undefined} onResume={() => startCode(code.id)} /> : <div className="list">{codes && <div className="empty"><p>{t("codeGone")}</p></div>}</div>) : <>
      <div className="list" ref={list} onScroll={e => { const l = e.currentTarget, gap = l.scrollHeight - l.scrollTop - l.clientHeight; stick.current = gap < 60; setAway(gap > 240); }}>
        {!msgs.length && !id ? <div className="empty"><Logo3D big /><h1>{t(greeting()).replace("{name}", (user?.name ?? "").trim().split(/\s+/)[0]).replace(/, $/, "")}</h1></div>
          : <div className="col" aria-live="polite" aria-busy={busy}>{msgs.map((m, i) => <article key={i} className={m.role}>
            {!!m.files?.length && <div className="files">{m.files.map(f => f.kind === "image" ? <img key={f.id} src={"/api/files/" + f.id} alt={f.name} /> : f.kind === "archive" || f.kind === "model" ? <button type="button" className={"chip open " + f.kind} key={f.id} onClick={() => setOpened(f)}>{f.kind === "model" && <img src={"/api/files/" + f.id} alt="" />}<span>{f.name}<small>{f.kind === "model" ? t("open3d") : t("openArchive").replace("{n}", String(f.meta.entries ?? 0))}</small></span></button> : <span className="chip" key={f.id}>{f.name}{f.truncated && ` (${t("fileCut")})`}</span>)}</div>}
            {m.role === "user" ? m.content && (editing?.i === i ? <div className="edit-msg"><textarea autoFocus value={editing.text} maxLength={60000} aria-label={t("editMsg")} onChange={e => setEditing({ i, text: e.target.value })} onKeyDown={e => { if (e.key === "Escape") setEditing(null); else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void saveEdit(); }} /><div><button type="button" className="btn" onClick={() => setEditing(null)}>{t("cancelEdit")}</button><button type="button" className="btn primary" disabled={!editing.text.trim() || busy} onClick={() => void saveEdit()}>{t("saveSend")}</button></div></div>
              : <><div className="bubble">{m.content}</div><div className="acts-row"><Copy text={m.content} />{!!m.id && !m.files?.length && !busy && <button type="button" className="act" aria-label={t("editMsg")} title={t("editMsg")} onClick={() => setEditing({ i, text: m.content })}><Icon d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></button>}</div></>) : <>
              {!!m.steps?.length && <Steps m={m} />}
              {m.reasoning && thoughts && <Thoughts m={m} live={!!m.thinking} />}
              {m.thinking && !(m.reasoning && thoughts) && <p className="wait"><Thinking label={t(m.reasoning ? "thoughtLive" : m.steps?.length && !m.sources && !m.content && m.steps[m.steps.length - 1].step !== "failed" ? (m.steps[m.steps.length - 1].step === "search" ? "searching" : m.steps[m.steps.length - 1].step === "repo" ? "gettingRepo" : "readingPages") : "thinking")} /></p>}
              {m.blocked ? <p className="notice">{t("blocked")}</p> : m.confirm ? <div className="notice consent"><strong>{t("confirmTitle")}</strong><p>{t("confirmBody")}</p>{i === msgs.length - 1 && <button type="button" className="btn primary" disabled={busy} onClick={() => void send(undefined, true)}>{t("confirmYes")}</button>}</div> : m.content && <Reply m={m} live={busy && i === msgs.length - 1} arc={msgs.slice(0, i).flatMap(x => x.files ?? []).filter(f => f.kind === "archive").pop()} />}
              {!!m.sources?.length && !!m.content && !m.blocked && <Sources list={m.sources} />}
              {m.error && <p className="error">{err(m.error)}</p>}{m.note && <p className="notice">{t("cut")}</p>}
              {m.content && !(busy && i === msgs.length - 1) && <div className={"acts-row" + (i === msgs.length - 1 ? " last" : "")}><Copy text={m.content} />
                {!!m.id && <><button type="button" className={"act" + (m.rating === 1 ? " on" : "")} aria-pressed={m.rating === 1} aria-label={t("like")} title={t("like")} onClick={() => rate(m, m.rating === 1 ? 0 : 1)}><Icon d="M7 11v9H4v-9zM7 11l4-7c1.500 0 2.500 1 2.500 2.500V10h5a1.500 1.500 0 0 1 1.500 1.800l-1.300 6.700A2 2 0 0 1 16.700 20H7" /></button>
                <button type="button" className={"act" + (m.rating === -1 ? " on" : "")} aria-pressed={m.rating === -1} aria-label={t("dislike")} title={t("dislike")} onClick={() => rate(m, m.rating === -1 ? 0 : -1)}><Icon d="M17 13V4h3v9zM17 13l-4 7c-1.500 0-2.500-1-2.500-2.500V14h-5A1.500 1.500 0 0 1 4 12.200l1.300-6.700A2 2 0 0 1 7.300 4H17" /></button></>}
                {i === msgs.length - 1 && !!id && !m.confirm && !m.blocked && <button type="button" className="act" aria-label={t("regen")} title={t("regen")} onClick={() => void send(undefined, false, { regen: true })}><Icon d="M19.500 12a7.500 7.500 0 1 1-2.200-5.300M19.500 4.500v4h-4" /></button>}</div>}</>}
          </article>)}</div>}
      </div>
      {away && !fresh && <button type="button" className="to-bottom" aria-label={t("toBottom")} title={t("toBottom")} onClick={() => { stick.current = true; setAway(false); list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }); }}><Icon d="M12 5v14M6 13l6 6 6-6" /></button>}
      <form className={"composer" + (drag ? " drag" : "")} onSubmit={send}>
        {error && <p className="error" role="alert">{err(error)}</p>}
        {!!pending.length && <div className="files">{pending.map(p => <span className="chip" key={p.key}>{p.info?.kind === "image" && <img src={"/api/files/" + p.info.id} alt="" />}{p.info && (p.info.kind === "archive" || p.info.kind === "model") ? <button type="button" className="name" onClick={() => setOpened(p.info!)}>{p.name}</button> : p.info ? p.name + (p.info.truncated ? ` (${t("fileCut")})` : "") : <span className="load"><span>{p.name}</span><small>{status(p).text}</small><progress value={status(p).value} aria-label={`${p.name}: ${status(p).text}`} /></span>}{<button type="button" onClick={() => unpick(p)} aria-label={t("removeFile") + ": " + p.name}><Icon d="M7 7l10 10M17 7 7 17" /></button>}</span>)}</div>}
        {!!queue.length && <ul className="queue" aria-label={t("queued")}>{queue.map(q => <li key={q.id} className={q.error ? "bad" : ""}><span><small>{q.error ? err(q.error) : t("queued")}</small>{q.text || q.files.join(", ")}</span><button type="button" onClick={() => void unqueue(q)} aria-label={t("unqueue") + ": " + (q.text || q.files.join(", ")).slice(0, 60)} title={t("unqueue")}><Icon d="M7 7l10 10M17 7 7 17" /></button></li>)}</ul>}
        <textarea ref={box} rows={1} value={text} maxLength={60000} placeholder={t(busy && id ? "placeholderBusy" : "placeholder")} aria-label={t(busy && id ? "placeholderBusy" : "placeholder")} autoFocus={matchMedia("(pointer: fine)").matches} onChange={e => setText(e.target.value)}
          onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); void add([...e.clipboardData.files]); } }}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); void send(); } }} />
        <div className="tools">
          <Composer onFiles={(f, faces) => void add(f, faces)} onError={problem} onText={x => { setText(v => (v.trim() ? v.trimEnd() + " " : "") + x); box.current?.focus(); }} />
          {user?.features.includes("think") && <button type="button" className={"toggle" + (think ? " on" : "")} aria-pressed={think} title={t("thinkHint")} onClick={() => setThink(!think)}>{t("think")}</button>}
          {user?.features.includes("search") && <button type="button" className={"toggle" + (search ? " on" : "")} aria-pressed={search} title={t("searchHint")} onClick={() => setSearch(!search)} aria-label={t("search")}><span className="long">{t("search")}</span><span className="short">{t("searchShort")}</span></button>}
          {busy && <button type="button" className="send stop" onClick={stop} aria-label={t("stop")} title={t("stop")}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7.5" y="7.5" width="9" height="9" rx="1.5" fill="currentColor" /></svg></button>}
          {(!busy || ((!!id || !!liveId.current) && (!!text.trim() || !!pending.length))) && <button className="send" disabled={uploading || (!text.trim() && !pending.length)} aria-label={t(busy ? "queueSend" : "send")} title={t(busy ? "queueSend" : "send")}><Icon d="M12 19V5M6 11l6-6 6 6" /></button>}
        </div>
      </form>
      {fresh && <div className="starters">{STARTERS.map(([k, full, d]) => <button type="button" key={k} onClick={() => { setText(t(full) + " "); box.current?.focus(); }}><Icon d={d} />{t(k)}</button>)}</div>}
      <p className="disclaimer">{t("disclaimer")}{user?.tokens != null && <> <button onClick={() => showPanel(true, "tokens")}>{t("tokensShort").replace("{n}", user.tokens.toLocaleString(lang))}</button></>}</p>
      </>}
    </main>
    {panel && sid && code && <><div className="shade-r" onClick={() => showPanel(false)} /><CodePanel s={code} c={ct} live={codeMode} usage={codeUsage} items={codeItems} context={codeData?.context ?? 262144} onClose={() => showPanel(false)} onResume={() => startCode(code.id)} onDeleted={() => { showPanel(false); nav("/sohbet#code"); }} /></>}
    {panel && !sid && <><div className="shade-r" onClick={() => showPanel(false)} /><Drawer msgs={msgs} busy={busy} conf={conf} others={convs.filter(c => c.id !== id)} context={context} isNew={!id} saved={saved} tab={tab} setTab={setTab} onConf={changeConf} onFlush={() => void flush()} onJump={jump} onClose={() => showPanel(false)} onDelete={() => current && void remove(current)} /></>}
    {user && !user.consent && !ayar && <Consent onAccount={() => settings("hesap")} onYes={() => api("/account/consent", "POST").then(() => setUser({ ...user, consent: true }), problem)} />}
    {opened && <FileDialog key={opened.id} f={opened} onAttach={(n, e) => attach(opened, n, e)} onClose={() => setOpened(null)} />}
    {ayar && <SettingsDialog section={["genel", "kullanim", "uygulamalar", "guvenlik", "hesap"].includes(ayar) ? ayar : "genel"} onSection={settings} onClose={() => settings(null)} />}
  </div>;
}
