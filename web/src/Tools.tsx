import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKey } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, ApiError, chat, codeOf } from "./api";
import { usePrefs } from "./i18n";

/** Code oturumunun yan panelindeki araçlar: git değişiklikleri, tarayıcı, dosyalar, terminal, yan sohbet, arka plan görevleri.
 *  İstekler sunucu üzerinden o bilgisayardaki uygulamaya gider (0.17 ve sonrası); yalnızca oturumun sahibi kullanır. */
const tr = {
  status: "Durum", st_note: "Yazışmadan çıkarılan özet: proje ne aşamada, ne bitti, ne kaldı. Oturum kapalıyken de çalışır; her çıkarışta token harcar.", st_make: "Durumu çıkar", st_again: "Güncelle", st_working: "Yazışma okunuyor, durum çıkarılıyor…", st_new: "Bu rapordan sonra yeni adımlar oldu.", st_at: "Çıkarıldı:", st_empty: "Bu oturumda henüz yazışma yok.", st_blocked: "Bu yazışma için durum çıkarılamadı.", st_export: "Yazışmayı indir (.md)",
  changes: "Değişiklikler", browser: "Tarayıcı", files: "Dosyalar", term: "Terminal", side: "Yan sohbet", jobs: "Arka plan görevleri", add: "Araç seç",
  e_timeout: "Bilgisayar yanıt vermedi. Uygulama açık mı, sürümü 0.17 ya da daha yeni mi?", e_off: "Oturum bağlı değil.", e_owner: "Bunu yalnızca oturumun sahibi kullanabilir.", e_fail: "İstek tamamlanamadı.",
  needOnline: "Bu araç için oturumun bağlı olması gerekir.", needOwner: "Bu araç yalnızca oturumun sahibine açıktır.", needNew: "Bu araç için o bilgisayardaki uygulamanın 0.17 ya da daha yeni olması gerekir. Sol alttaki \"Güncelle\" düğmesine bas.",
  refresh: "Yenile", back: "Geri", loading: "Yükleniyor…", copy: "Kopyala", copied: "Kopyalandı",
  g_title: "Çalışma ağacı", g_none: "Bu klasör bir git deposu değil; aşağıda yalnızca bu oturumun değişiklikleri görünür.", g_clean: "Commit'lenmemiş değişiklik yok.", g_branch: "Dal", g_dir: "Yeni klasör; içindeki dosyalar ayrı listelenmez.", g_cut: "Fark çok uzun, baş tarafı gösteriliyor.", g_session: "Bu oturumda",
  f_root: "Proje", f_empty: "Klasör boş.", f_more: "Çok fazla öğe var; ilk 2000 gösteriliyor.", f_cut: "Dosya büyük ({n}); baş tarafı gösteriliyor.",
  t_note: "Komutlar o bilgisayarda, proje klasöründe çalışır. Her komut ayrı çalışır: klasör değişikliği (cd) korunur, ortam değişkenleri korunmaz; vim ya da top gibi etkileşimli programlar çalışmaz.", t_ph: "Komut yaz, Enter'a bas", t_run: "Çalıştır", t_stop: "Durdur", t_clear: "Temizle", t_exit: "çıkış kodu", t_stopped: "durduruldu",
  j_none: "Bu oturumda arka planda komut çalıştırılmadı.", j_note: "Hürzeka'nın arka planda başlattığı komutlar (sunucu, izleyici gibi). Oturum kapanınca durur.", j_running: "çalışıyor", j_stop: "Durdur", j_noOut: "Henüz çıktı yok.",
  b_note: "Sayfa o bilgisayardaki tarayıcıda açılır, burada görüntüsü gösterilir. O bilgisayarın yerel adresleri (localhost:3000 gibi) ve proje klasöründeki HTML dosyaları açılabilir.", b_ph: "Adres ya da dosya: localhost:3000, index.html", b_go: "Aç", b_none: "Açık sayfa yok.", b_console: "Konsol", b_shot: "Sayfanın görüntüsü",
  x: { "path is outside the project folder": "Bu yol proje klasörünün dışında.", "file not found": "Dosya bulunamadı.", "binary file": "İkili dosya; içeriği gösterilemez.", "file is larger than 5 MB": "Dosya 5 MB'tan büyük.", "cannot read folder": "Klasör okunamadı.", "cannot read file": "Dosya okunamadı.", "a command is still running": "Bir komut hâlâ çalışıyor.", "not a git repository": "Bu klasör bir git deposu değil.",
    "no Chromium-based browser (Chrome, Edge, Chromium, Brave) is installed on this computer": "O bilgisayarda Chrome, Edge ya da benzeri bir tarayıcı kurulu değil.", "the browser did not start": "Tarayıcı açılamadı.", "the browser window was closed": "Tarayıcı penceresi kapatıldı.", "only http(s) addresses and files in the project folder can be opened": "Yalnızca http(s) adresleri ve proje klasöründeki dosyalar açılabilir.", "no such file in the project": "Projede böyle bir dosya yok.", "the screenshot could not be taken": "Sayfanın görüntüsü alınamadı.", "the address is not valid": "Adres geçerli değil." } as Record<string, string>,
  s_note: "Buradaki sorular oturumu durdurmaz ve yazışmasına karışmaz. Yanıt genel sohbetten gelir: proje dosyalarını görmez. Konuşma sohbet listene kaydedilir.", s_ph: "Kısa bir soru sor", s_send: "Gönder", s_open: "Sohbette aç", s_new: "Yeni yan sohbet", s_blocked: "Bu soru burada yanıtlanamadı; ana sohbette sor.",
};
const en: typeof tr = {
  status: "Status", st_note: "A summary drawn from the conversation: where the project stands, what is done, what is left. Works while the session is closed too; each run spends tokens.", st_make: "Get status", st_again: "Update", st_working: "Reading the conversation…", st_new: "There are new steps since this report.", st_at: "Made:", st_empty: "No conversation in this session yet.", st_blocked: "A status could not be drawn for this conversation.", st_export: "Download conversation (.md)",
  changes: "Changes", browser: "Browser", files: "Files", term: "Terminal", side: "Side chat", jobs: "Background tasks", add: "Pick a tool",
  e_timeout: "The computer did not answer. Is the app open and at version 0.17 or newer?", e_off: "The session is not connected.", e_owner: "Only the session owner can use this.", e_fail: "The request could not be completed.",
  needOnline: "This tool needs a connected session.", needOwner: "This tool is open to the session owner only.", needNew: "This tool needs version 0.17 or newer of the app on that computer. Press \"Update\" at the bottom left.",
  refresh: "Refresh", back: "Back", loading: "Loading…", copy: "Copy", copied: "Copied",
  g_title: "Working tree", g_none: "This folder is not a git repository; only this session's changes are listed below.", g_clean: "No uncommitted changes.", g_branch: "Branch", g_dir: "New folder; its files are not listed separately.", g_cut: "The diff is very long; the beginning is shown.", g_session: "In this session",
  f_root: "Project", f_empty: "The folder is empty.", f_more: "Too many items; the first 2000 are shown.", f_cut: "The file is large ({n}); the beginning is shown.",
  t_note: "Commands run on that computer, in the project folder. Each command runs on its own: folder changes (cd) are kept, environment variables are not; interactive programs such as vim or top do not work.", t_ph: "Type a command, press Enter", t_run: "Run", t_stop: "Stop", t_clear: "Clear", t_exit: "exit code", t_stopped: "stopped",
  j_none: "No background commands have run in this session.", j_note: "Commands Hürzeka started in the background (a server, a watcher). They stop when the session closes.", j_running: "running", j_stop: "Stop", j_noOut: "No output yet.",
  b_note: "The page opens in the browser on that computer; its picture is shown here. Local addresses of that computer (such as localhost:3000) and HTML files in the project folder can be opened.", b_ph: "Address or file: localhost:3000, index.html", b_go: "Open", b_none: "No page is open.", b_console: "Console", b_shot: "Picture of the page",
  x: {},
  s_note: "Questions here do not stop the session or mix into its conversation. The answer comes from the general chat: it does not see project files. The conversation is saved to your chat list.", s_ph: "Ask a short question", s_send: "Send", s_open: "Open in chat", s_new: "New side chat", s_blocked: "This question could not be answered here; ask it in the main chat.",
};
type Texts = typeof tr;
export const useToolTexts = () => (usePrefs().lang === "tr" ? tr : en);

export const TOOL_TABS = ["status", "changes", "browser", "files", "term", "side", "jobs"] as const;
export type ToolTab = (typeof TOOL_TABS)[number];
export const TOOL_KEYS: Record<ToolTab, string> = { status: "", changes: "Ctrl+Shift+D", browser: "Ctrl+Shift+B", files: "Ctrl+Shift+F", term: 'Ctrl+"', side: "Ctrl+Ş", jobs: "" };
const ICONS: Record<ToolTab, string> = {
  status: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4.500 18h1.500",
  changes: "M4 4h16v16H4zM12 7v5M9.5 9.5h5M9.5 16h5", browser: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  files: "M3 6.5h6l2 2.5h10v10.500H3z", term: "M4 7l5 5-5 5M12 17h8", side: "M4 5h16v11H9l-5 4zM14.500 13.500l3.500 3.500M13 11a2.500 2.500 0 1 0 5 0 2.500 2.500 0 0 0-5 0", jobs: "M12 3l9 9-9 9-9-9zM8 12l4-4 4 4",
};
export const ToolIcon = ({ k }: { k: ToolTab }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[k]} /></svg>;
/** Kısayol tuşu hangi aracı açar. Terminal ve yan sohbet tuşun klavyedeki yerine göre de tanınır (Türkçe Q'da " ve Ş). */
export function toolOfKey(e: KeyboardEvent): ToolTab | undefined {
  if (!e.ctrlKey || e.altKey || e.metaKey) return;
  const k = e.key.toLowerCase();
  if (e.shiftKey && (k === "d" || k === "b" || k === "f")) return k === "d" ? "changes" : k === "b" ? "browser" : "files";
  if (e.key === '"' || (!e.shiftKey && e.code === "Backquote")) return "term";
  if (k === "ş" || (!e.shiftKey && e.code === "Semicolon")) return "side";
}

async function rpc<T>(sid: string, method: string, args: object = {}): Promise<T> {
  const r = await api<{ data: T & { error?: string } }>(`/code/remote/${sid}/rpc`, "POST", { method, args });
  if (r.data.error) throw new Error(r.data.error);
  return r.data;
}
const why = (e: unknown, c: Texts) => (e instanceof ApiError ? (e.status === 504 ? c.e_timeout : e.status === 409 ? c.e_off : e.status === 403 ? c.e_owner : c.e_fail) : c.x[(e as Error).message] ?? ((e as Error).message || c.e_fail));
const size = (n: number) => (n < 1024 ? n + " B" : n < 1 << 20 ? (n / 1024).toFixed(1) + " KB" : (n / (1 << 20)).toFixed(1) + " MB");
const Reload = ({ onClick, label, spin }: { onClick(): void; label: string; spin?: boolean }) => <button type="button" className={"mini-btn" + (spin ? " spin" : "")} onClick={onClick} aria-label={label} title={label}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.500 12a7.500 7.500 0 1 1-2.200-5.300M19.500 4.500v4h-4" /></svg></button>;

/** Araç kullanılamıyorsa nedenini söyler. */
export function ToolGate({ online, owner, fresh, children }: { online: boolean; owner: boolean; fresh: boolean; children: React.ReactNode }) {
  const c = useToolTexts();
  return !owner ? <p className="small">{c.needOwner}</p> : !online ? <p className="small">{c.needOnline}</p> : !fresh ? <p className="small warn">{c.needNew}</p> : <>{children}</>;
}

const GitDiff = ({ text }: { text: string }) => <pre className="diff">{text.split("\n").filter(l => !/^(diff --git|index |--- |\+\+\+ |new file mode|deleted file mode|similarity index|rename (from|to) )/.test(l)).map((l, i) => <span key={i} className={l.startsWith("@@") ? "hunk" : l.startsWith("+") ? "add" : l.startsWith("-") ? "del" : ""}>{l}{"\n"}</span>)}</pre>;
type Git = { git: boolean; branch?: string; files?: { path: string; st: string; add?: string; del?: string }[] };
type DiffText = { text: string; cut?: boolean; dir?: boolean };
/** Deponun commit'lenmemiş değişiklikleri; dosyaya tıklayınca farkı gelir. İş bitince kendiliğinden yenilenir. */
export function GitChanges({ sid, busy }: { sid: string; busy: boolean }) {
  const c = useToolTexts(), [d, setD] = useState<Git>(), [error, setError] = useState(""), [diffs, setDiffs] = useState<Record<string, DiffText | string>>({}), [wait, setWait] = useState(false);
  const load = () => { setWait(true); rpc<Git>(sid, "changes").then(x => { setD(x); setError(""); setDiffs({}); }, e => setError(why(e, c))).finally(() => setWait(false)); };
  useEffect(() => { setD(undefined); }, [sid]);
  useEffect(() => { if (!busy) load(); }, [sid, busy]);
  const open = (p: string) => { if (diffs[p] === undefined) rpc<DiffText>(sid, "diff", { path: p }).then(x => setDiffs(v => ({ ...v, [p]: x })), e => setDiffs(v => ({ ...v, [p]: why(e, c) }))); };
  return <div className="git">
    <div className="tool-head"><h3>{c.g_title}{d?.branch && <small> · {c.g_branch}: {d.branch}</small>}</h3><Reload onClick={load} label={c.refresh} spin={wait} /></div>
    {error ? <p className="error" role="alert">{error}</p> : !d ? <p className="small">{c.loading}</p> : !d.git ? <p className="small">{c.g_none}</p> : !d.files?.length ? <p className="small">{c.g_clean}</p>
      : d.files.map(f => { const x = diffs[f.path]; return <details key={f.path} onToggle={e => { if (e.currentTarget.open) open(f.path); }}><summary><i className={"st" + (f.st === "??" || f.st.includes("A") ? " new" : f.st.includes("D") ? " gone" : "")}>{f.st === "??" ? "U" : f.st}</i><code title={f.path}>{f.path}</code><span className="counts">{f.add && f.add !== "0" && f.add !== "-" && <b className="inc">+{f.add}</b>}{f.del && f.del !== "0" && f.del !== "-" && <b className="dec">−{f.del}</b>}</span></summary>
        {x === undefined ? <p className="small">{c.loading}</p> : typeof x === "string" ? <p className="error">{x}</p> : x.dir ? <p className="small">{c.g_dir}</p> : <>{x.cut && <p className="small">{c.g_cut}</p>}<GitDiff text={x.text} /></>}</details>; })}
    <h3 className="after">{c.g_session}</h3></div>;
}

type Ls = { path: string; items: { name: string; dir: boolean; size?: number }[]; more?: boolean };
type FileText = { path: string; text: string; cut?: boolean; size: number };
/** Proje klasöründe gezinme ve dosya okuma (yalnızca okuma). */
export function Files({ sid }: { sid: string }) {
  const c = useToolTexts(), [path, setPath] = useState(""), [list, setList] = useState<Ls>(), [file, setFile] = useState<FileText>(), [error, setError] = useState(""), [tick, setTick] = useState(0), [wait, setWait] = useState(false), [copied, setCopied] = useState(false);
  useEffect(() => { setPath(""); setFile(undefined); }, [sid]);
  useEffect(() => { let on = true; setWait(true); rpc<Ls>(sid, "ls", { path }).then(x => { if (on) { setList(x); setError(""); } }, e => { if (on) setError(why(e, c)); }).finally(() => { if (on) setWait(false); }); return () => { on = false; }; }, [sid, path, tick]);
  const read = (p: string) => { setWait(true); rpc<FileText>(sid, "read", { path: p }).then(x => { setFile(x); setError(""); }, e => setError(why(e, c))).finally(() => setWait(false)); };
  const parts = path ? path.split("/") : [];
  if (file) return <div className="files"><div className="tool-head"><button type="button" className="mini-btn" onClick={() => setFile(undefined)} aria-label={c.back} title={c.back}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.500 6l-6 6 6 6" /></svg></button><code className="crumbs" title={file.path}>{file.path}</code><small>{size(file.size)}</small>
    <button type="button" className="mini-btn" aria-label={copied ? c.copied : c.copy} title={copied ? c.copied : c.copy} onClick={() => { void navigator.clipboard?.writeText(file.text).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); }); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={copied ? "M5 12.500l4.500 4.500L19 7.500" : "M9 9h10v11H9zM15 9V4H5v11h4"} /></svg></button></div>
    {file.cut && <p className="small">{c.f_cut.replace("{n}", size(file.size))}</p>}<pre className="file-view">{file.text}</pre></div>;
  return <div className="files"><div className="tool-head"><nav className="crumbs"><button type="button" onClick={() => setPath("")}>{c.f_root}</button>{parts.map((p, i) => <span key={i}> / <button type="button" onClick={() => setPath(parts.slice(0, i + 1).join("/"))}>{p}</button></span>)}</nav><Reload onClick={() => setTick(x => x + 1)} label={c.refresh} spin={wait} /></div>
    {error && <p className="error" role="alert">{error}</p>}
    {!list ? !error && <p className="small">{c.loading}</p> : !list.items.length ? <p className="small">{c.f_empty}</p> : <ul className="file-list">{list.items.map(x => <li key={x.name}><button type="button" onClick={() => (x.dir ? setPath((path ? path + "/" : "") + x.name) : read((path ? path + "/" : "") + x.name))}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={x.dir ? "M3 6.500h6l2 2.500h10v10.500H3z" : "M6 3h8l4 4v14H6zM14 3v4h4"} /></svg><span>{x.name}</span>{!x.dir && x.size !== undefined && <small>{size(x.size)}</small>}</button></li>)}</ul>}
    {list?.more && <p className="small">{c.f_more}</p>}</div>;
}

type TermOut = { text: string; next: number; running: boolean; code: number; cwd: string };
const termSkip = new Map<string, number>(), termHist = new Map<string, string[]>();
// Renk ve imleç kodları ayıklanır; satır başına dönüş (ilerleme çubukları) yeni satır sayılır.
const plain = (t: string) => t.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07|\x1b[=>()][0-9A-Za-z]?/g, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
/** O bilgisayarda komut çalıştıran terminal. Çıktı uygulamada tutulur: panel kapanıp açılınca kaldığı yerden görünür. */
export function Term({ sid }: { sid: string }) {
  const c = useToolTexts(), [text, setText] = useState(""), [running, setRunning] = useState(false), [cwd, setCwd] = useState(""), [cmd, setCmd] = useState(""), [error, setError] = useState("");
  const next = useRef(termSkip.get(sid) ?? 0), flying = useRef(false), box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), at = useRef(-1), hist = termHist.get(sid) ?? [];
  const take = (r: TermOut) => {
    const add = plain(r.text).replace(/^\[stopped\]$/gm, `[${c.t_stopped}]`).replace(/^\[exit (\d+)\]$/gm, `[${c.t_exit} $1]`);
    next.current = r.next;
    if (add) setText(t => (t + add).slice(-250_000));
    setRunning(r.running); setCwd(r.cwd); setError("");
  };
  const call = (args: object) => { if (flying.current) return Promise.resolve(); flying.current = true; return rpc<TermOut>(sid, "term", { from: next.current, ...args }).then(take, e => setError(why(e, c))).finally(() => { flying.current = false; }); };
  useEffect(() => { setText(""); next.current = termSkip.get(sid) ?? 0; void call({ op: "read" }); }, [sid]);
  useEffect(() => { if (!running) return; const t = window.setInterval(() => void call({ op: "read" }), 600); return () => clearInterval(t); }, [running, sid]);
  useEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; }, [text, running, cmd]);
  useEffect(() => { input.current?.focus({ preventScroll: true }); }, [sid]);
  const clear = () => { termSkip.set(sid, next.current); setText(""); };
  function run(e: FormEvent) {
    e.preventDefault(); const v = cmd.trim(); if (!v || running) return;
    if (v === "clear" || v === "cls") { clear(); setCmd(""); return; }
    termHist.set(sid, [...hist.filter(x => x !== v), v].slice(-100)); at.current = -1; setCmd(""); flying.current = false;
    void call({ op: "run", cmd: v });
  }
  function key(e: ReactKey<HTMLInputElement>) {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      if (!hist.length) return; e.preventDefault();
      at.current = e.key === "ArrowUp" ? (at.current < 0 ? hist.length - 1 : Math.max(0, at.current - 1)) : at.current < 0 || at.current >= hist.length - 1 ? -1 : at.current + 1;
      setCmd(at.current < 0 ? "" : hist[at.current]);
    } else if (e.ctrlKey && e.key.toLowerCase() === "c" && running && !window.getSelection()?.toString()) { e.preventDefault(); flying.current = false; void call({ op: "stop" }); }
    else if (e.ctrlKey && e.key.toLowerCase() === "l") { e.preventDefault(); clear(); }
  }
  // Windows klasöründe PowerShell istemi, ötekilerde kabuk istemi; komut istemin yanına, çıktının içine yazılır.
  const win = /^[A-Za-z]:[\\/]/.test(cwd), prompt = win ? `PS ${cwd}>` : `${cwd.split("/").filter(Boolean).pop() ?? "/"} $`, stop = () => { flying.current = false; void call({ op: "stop" }); };
  return <div className="shell" onClick={() => { if (!window.getSelection()?.toString()) input.current?.focus(); }}>
    <div ref={box} className="term-out">
      {!text && !running && <p className="term-note">{c.t_note}</p>}
      <pre aria-live="off">{win ? text.replace(/^\$ /gm, "PS> ") : text}</pre>
      <form onSubmit={run} className={running ? "busy" : undefined}>{!running && <span title={cwd}>{prompt}</span>}<input ref={input} value={cmd} onChange={e => setCmd(e.target.value)} onKeyDown={key} aria-label={c.t_ph} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={4000} /></form>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {running && <button type="button" className="btn term-stop" onClick={stop}>{c.t_stop} <kbd>Ctrl+C</kbd></button>}</div>;
}

type BgJob = { id: string; command: string; state: string; secs: number; out: string };
/** Hürzeka'nın arka planda başlattığı komutlar: durumları, çıktılarının sonu ve durdurma. */
export function BgJobs({ sid }: { sid: string }) {
  const c = useToolTexts(), [list, setList] = useState<BgJob[]>(), [error, setError] = useState(""), flying = useRef(false);
  const load = (args: object = {}) => { if (flying.current) return; flying.current = true; rpc<{ jobs: BgJob[] }>(sid, "jobs", args).then(r => { setList(r.jobs); setError(""); }, e => setError(why(e, c))).finally(() => { flying.current = false; }); };
  useEffect(() => { setList(undefined); load(); const t = window.setInterval(() => load(), 2500); return () => clearInterval(t); }, [sid]);
  return <div className="bg-jobs"><p className="small">{c.j_note}</p>{error && <p className="error" role="alert">{error}</p>}
    {!list ? !error && <p className="small">{c.loading}</p> : !list.length ? <p className="small">{c.j_none}</p> : list.map(j => <details key={j.id} open={!j.state}><summary><i className={"dot" + (j.state ? "" : " on")} /><code title={j.command}>{j.command}</code><em>{j.state ? j.state.replace(/^exit code/, c.t_exit).replace(/^stopped$/, c.t_stopped) : c.j_running + " · " + j.secs + " s"}</em></summary>
      <pre className="term-out">{plain(j.out) || c.j_noOut}</pre>{!j.state && <button type="button" className="btn" onClick={() => { flying.current = false; load({ stop: j.id }); }}>{c.j_stop}</button>}</details>)}</div>;
}

type Shot = { none?: boolean; image?: string; url?: string; title?: string; console?: string };
/** O bilgisayardaki tarayıcıda sayfa açar ve görüntüsünü gösterir; Hürzeka'nın tarayıcı aracıyla aynı penceredir. */
export function Browser({ sid }: { sid: string }) {
  const c = useToolTexts(), [url, setUrl] = useState(""), [shot, setShot] = useState<Shot>(), [error, setError] = useState(""), [wait, setWait] = useState(false);
  const load = (target = "") => { if (wait) return; setWait(true); rpc<Shot>(sid, "shot", { url: target }).then(x => { setShot(x); setError(""); if (x.url && !x.url.startsWith("about:")) setUrl(x.url); }, e => setError(why(e, c))).finally(() => setWait(false)); };
  useEffect(() => { setShot(undefined); setUrl(""); load(); }, [sid]);
  return <div className="browser-tool"><form onSubmit={e => { e.preventDefault(); if (url.trim()) load(url.trim()); }}><input value={url} onChange={e => setUrl(e.target.value)} placeholder={c.b_ph} aria-label={c.b_ph} autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={2000} /><button type="submit" className="btn" disabled={wait || !url.trim()}>{c.b_go}</button><Reload onClick={() => load()} label={c.refresh} spin={wait} /></form>
    {error && <p className="error" role="alert">{error}</p>}
    {shot?.image ? <><figure><img src={shot.image} alt={c.b_shot} /><figcaption title={shot.url}>{shot.title || shot.url}</figcaption></figure>{shot.console && <details><summary>{c.b_console}</summary><pre className="term-out">{shot.console}</pre></details>}</> : !error && <p className="small">{wait ? c.loading : c.b_none}</p>}
    <p className="small">{c.b_note}</p></div>;
}

type SideMsg = { role: "user" | "assistant"; text: string };
type StatusView = { text: string; at: string | null; n: number; latest: number };
/** Proje ne aşamada: sunucu, oturumun kayıtlı yazışmasından bir durum raporu çıkarır ve saklar. İş bitince eskiyen rapor işaretlenir. */
export function Status({ sid, busy }: { sid: string; busy: boolean }) {
  const c = useToolTexts(), { err, lang } = usePrefs(), [v, setV] = useState<StatusView>(), [work, setWork] = useState(false), [error, setError] = useState("");
  const fail = (e: unknown) => { const code = e instanceof ApiError ? codeOf(e) : ""; setError(code === "empty" ? c.st_empty : code === "blocked" ? c.st_blocked : err(code)); };
  const make = () => { setWork(true); setError(""); api<StatusView>(`/code/remote/${sid}/status`, "POST").then(setV).catch(fail).finally(() => setWork(false)); };
  useEffect(() => { setV(undefined); setError(""); }, [sid]);
  useEffect(() => { if (busy) return; let live = true; api<StatusView>(`/code/remote/${sid}/status`).then(r => { if (live) setV(r); }).catch(e => { if (live) fail(e); }); return () => { live = false; }; }, [sid, busy]); // eslint-disable-line react-hooks/exhaustive-deps
  const stale = !!v?.text && v.latest > v.n;
  return <div className="status-tool"><p className="small">{c.st_note}</p>
    {error && <p className="small warn" role="alert">{error}</p>}
    {work ? <p className="small status-work" role="status"><span className="spinner" />{c.st_working}</p> : v && <div className="status-acts"><button type="button" className={"btn" + (!v.text || stale ? " primary" : "")} onClick={make}>{v.text ? c.st_again : c.st_make}</button><a className="btn" href={`/api/code/remote/${sid}/export`} download>{c.st_export}</a>{v.at && <small>{c.st_at} {new Date(v.at).toLocaleString(lang, { dateStyle: "short", timeStyle: "short" })}</small>}</div>}
    {stale && !work && <p className="small warn">{c.st_new}</p>}
    {v?.text ? <div className="md status-text"><Markdown remarkPlugins={[remarkGfm]}>{v.text}</Markdown></div> : !v && !error ? <p className="small">{c.loading}</p> : null}</div>;
}

const sideMem = new Map<string, { cid?: string; msgs: SideMsg[] }>();
/** Oturumu durdurmadan sorulan kısa sorular: sitenin genel sohbetiyle yanıtlanır, sohbet listesine kaydedilir. */
export function SideChat({ sid }: { sid: string }) {
  const c = useToolTexts(), { err } = usePrefs(), [msgs, setMsgs] = useState<SideMsg[]>(sideMem.get(sid)?.msgs ?? []), [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [cid, setCid] = useState(sideMem.get(sid)?.cid), end = useRef<HTMLDivElement>(null);
  useEffect(() => { const m = sideMem.get(sid); setMsgs(m?.msgs ?? []); setCid(m?.cid); setError(""); }, [sid]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs]);
  const put = (f: (m: SideMsg[]) => SideMsg[], id?: string) => setMsgs(m => { const v = f(m); sideMem.set(sid, { cid: id ?? sideMem.get(sid)?.cid, msgs: v }); return v; });
  function send(e: FormEvent) {
    e.preventDefault(); const q = text.trim(); if (!q || busy) return;
    setText(""); setError(""); setBusy(true); put(m => [...m, { role: "user", text: q }, { role: "assistant", text: "" }]);
    chat({ text: q, conversation_id: sideMem.get(sid)?.cid }, new AbortController().signal, ev => {
      if (ev.type === "start") { setCid(ev.conversation_id); put(m => m, ev.conversation_id); }
      else if (ev.type === "delta") put(m => [...m.slice(0, -1), { role: "assistant", text: m[m.length - 1].text + ev.text }]);
      else if (ev.type === "error") setError(err(ev.code));
      else if (ev.type === "blocked" || ev.type === "confirm") setError(c.s_blocked);
    }).catch(x => setError(err(codeOf(x)))).finally(() => setBusy(false));
  }
  return <div className="side-chat"><p className="small">{c.s_note}</p>
    {msgs.map((m, i) => m.role === "user" ? <p key={i} className="q">{m.text}</p> : <div key={i} className="a md">{m.text ? <Markdown remarkPlugins={[remarkGfm]}>{m.text}</Markdown> : busy && i === msgs.length - 1 ? <span className="small">…</span> : null}</div>)}
    {error && <p className="error" role="alert">{error}</p>}
    <form onSubmit={send}><textarea value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} placeholder={c.s_ph} aria-label={c.s_ph} rows={2} maxLength={8000} /><button type="submit" className="btn primary" disabled={busy || !text.trim()}>{c.s_send}</button></form>
    {!!msgs.length && <div className="change-acts">{cid && <a className="btn" href={"/sohbet/" + cid}>{c.s_open}</a>}<button type="button" className="btn" disabled={busy} onClick={() => { sideMem.delete(sid); setMsgs([]); setCid(undefined); setError(""); }}>{c.s_new}</button></div>}
    <div ref={end} /></div>;
}
