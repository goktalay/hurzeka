import { useEffect, useState } from "react";
import { api, codeOf, download, OFFICE, type Conf, type Msg } from "./api";
import { usePrefs, type Key } from "./i18n";
import { useSession } from "./main";
import { Segments } from "./UserMenu";

export type Tab = "files" | "tokens" | "conf";
const TABS: [Tab, Key][] = [["files", "tabFiles"], ["tokens", "tabTokens"], ["conf", "tabConf"]];
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
type Props = { msgs: Msg[]; busy: boolean; conf: Conf; others: { id: string; title: string }[]; context: number; isNew: boolean; saved: boolean; tab: Tab; setTab(t: Tab): void; onConf(c: Conf, now?: boolean): void; onFlush(): void; onJump(i: number): void; onClose(): void; onDelete(): void };

function Files({ msgs, busy, onJump }: Props) {
  const { t, err, lang } = usePrefs(), [work, setWork] = useState(""), [error, setError] = useState("");
  const size = (b: number) => b < 1e6 ? Math.max(1, Math.round(b / 1e3)).toLocaleString(lang) + " KB" : (b / 1e6).toLocaleString(lang, { maximumFractionDigits: 1 }) + " MB";
  const ext = (n: string) => (n.includes(".") ? n.split(".").pop()! : "").slice(0, 4).toUpperCase();
  const sent = msgs.flatMap((m, i) => (m.files ?? []).map(f => ({ f, i })));
  const made = msgs.flatMap((m, i) => m.role === "assistant" && m.id && !(busy && i === msgs.length - 1) ? [...m.content.matchAll(OFFICE)].map((x, n) => ({ name: x[1].trim(), id: m.id, n, i, closed: /\n:::[ \t]*$/.test(x[0]) })).filter(x => x.closed) : []);
  async function get(x: (typeof made)[number]) { setWork(x.id + "-" + x.n); setError(""); try { await download(`/messages/${x.id}/files/${x.n}`, x.name); } catch (e) { setError(codeOf(e)); } setWork(""); }
  if (!sent.length && !made.length) return <p className="none">{t("noFiles")}</p>;
  return <>{error && <p className="error" role="alert">{err(error)}</p>}
    {!!made.length && <section><h3>{t("madeFiles")}</h3><ul className="filelist">{made.map(x => <li key={x.id + "-" + x.n}><button onClick={() => onJump(x.i)} title={t("showInChat")}><span className="ext">{ext(x.name)}</span><span><strong>{x.name}</strong></span></button><button className="icon-btn" disabled={work === x.id + "-" + x.n} onClick={() => get(x)} aria-label={`${t("download")}: ${x.name}`} title={t("download")}><Icon d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14" /></button></li>)}</ul></section>}
    {!!sent.length && <section><h3>{t("sentFiles")}</h3><ul className="filelist">{sent.map(({ f, i }) => <li key={f.id}><button onClick={() => onJump(i)} title={t("showInChat")}>{f.kind === "image" ? <img src={"/api/files/" + f.id} alt="" loading="lazy" /> : <span className="ext">{ext(f.name)}</span>}<span><strong>{f.name}</strong><small>{size(f.size)}{f.truncated && ` · ${t("fileCut")}`}</small></span></button>{f.kind === "media" && <a className="icon-btn" href={`/api/files/${f.id}/text`} download aria-label={`${t("getText")}: ${f.name}`} title={t("getText")}><Icon d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14" /></a>}{f.kind === "image" && <a className="icon-btn" href={"/api/files/" + f.id} target="_blank" rel="noopener" aria-label={`${t("openImage")}: ${f.name}`} title={t("openImage")}><Icon d="M13 5h6v6M19 5l-8 8M10 6H5v13h13v-5" /></a>}</li>)}</ul></section>}</>;
}

function Tokens({ msgs, busy, context, onJump }: Props) {
  const { t, lang } = usePrefs(), { user } = useSession(), [acc, setAcc] = useState<{ used_30d: number; renews_at: string | null }>();
  useEffect(() => { if (!busy) api<{ used_30d: number; renews_at: string | null }>("/account").then(setAcc, () => {}); }, [busy]);
  const num = (v: number) => v.toLocaleString(lang);
  const rows = msgs.flatMap((m, i) => m.role === "assistant" && m.tokens_in ? [{ i, q: msgs[i - 1]?.content || msgs[i - 1]?.files?.[0]?.name || "", a: m.tokens_in, b: m.tokens_out ?? 0 }] : []);
  const a = rows.reduce((s, r) => s + r.a, 0), b = rows.reduce((s, r) => s + r.b, 0), last = rows[rows.length - 1], full = last ? Math.min(1, (last.a + last.b) / context) : 0;
  return <><section><h3>{t("thisChat")}</h3>
    <p className="big-num">{num(a + b)} <span>token</span></p>
    <dl className="pairs"><div><dt>{t("tokIn")}</dt><dd>{num(a)}</dd></div><div><dt>{t("tokOut")}</dt><dd>{num(b)}</dd></div></dl>
    <div className="meter"><span>{t("memory")}</span><span>{full.toLocaleString(lang, { style: "percent", maximumFractionDigits: full < 0.1 ? 1 : 0 })}</span><progress value={full} max={1} aria-label={t("memory")} /></div><p className="small">{t("memoryNote")}</p></section>
    {!!rows.length && <section><h3>{t("perAnswer")}</h3><ul className="answers">{[...rows].reverse().map(r => <li key={r.i}><button onClick={() => onJump(r.i - 1)} title={t("showInChat")}><span>{r.q}</span><strong>{num(r.a + r.b)}</strong></button></li>)}</ul></section>}
    <section><h3>{t("account")}</h3><dl className="pairs"><div><dt>{t("tokensLeft")}</dt><dd>{user?.tokens == null ? t("unlimited") : num(user.tokens)}</dd></div>
      {acc?.renews_at && <div><dt>{t("renews")}</dt><dd>{new Date(acc.renews_at).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" })}</dd></div>}
      {acc && <div><dt>{t("used30")}</dt><dd>{num(acc.used_30d)}</dd></div>}</dl></section></>;
}

function Settings({ conf, others, isNew, saved, onConf, onFlush, onDelete }: Props) {
  const { t } = usePrefs(), free = others.filter(c => !conf.links.includes(c.id));
  return <div className="conf"><p className="small">{t(isNew ? "confNew" : "confNote")}</p>
    {!isNew && <label>{t("chatName")}<input value={conf.title} maxLength={80} onChange={e => onConf({ ...conf, title: e.target.value })} onBlur={onFlush} /></label>}
    <label>{t("instructions")}<textarea rows={5} value={conf.instructions} maxLength={2000} placeholder={t("instructionsHint")} onChange={e => onConf({ ...conf, instructions: e.target.value })} onBlur={onFlush} /></label>
    <div><h3>{t("answerLength")}</h3><Segments label={t("answerLength")} value={conf.length} options={[["short", t("len_short")], ["normal", t("len_normal")], ["long", t("len_long")]]} onChange={length => onConf({ ...conf, length }, true)} /></div>
    <div><h3>{t("creativity")}</h3><Segments label={t("creativity")} value={conf.creativity} options={[["precise", t("cr_precise")], ["balanced", t("cr_balanced")], ["creative", t("cr_creative")]]} onChange={creativity => onConf({ ...conf, creativity }, true)} /><p className="small">{t("creativityNote")}</p></div>
    <div><h3>{t("sharedChats")}</h3><p className="small">{t("sharedNote")}</p>
      {!!conf.links.length && <ul className="links">{conf.links.map(l => { const name = others.find(c => c.id === l)?.title ?? t("goneChat"); return <li key={l}><span>{name}</span><button type="button" className="icon-btn" onClick={() => onConf({ ...conf, links: conf.links.filter(x => x !== l) }, true)} aria-label={t("unshare") + ": " + name} title={t("unshare")}><Icon d="M7 7l10 10M17 7 7 17" /></button></li>; })}</ul>}
      {conf.links.length < 3 && !!free.length && <select value="" aria-label={t("shareAdd")} onChange={e => { if (e.target.value) onConf({ ...conf, links: [...conf.links, e.target.value] }, true); }}><option value="">{t("shareAdd")}</option>{free.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select>}</div>
    {!isNew && <><p className="small" role="status">{saved ? t("saved") : " "}</p><button className="btn danger" onClick={onDelete}>{t("deleteChat")}</button></>}</div>;
}

/** Sağdaki açılır kapanır panel: bu sohbetin dosyaları, token kullanımı ve ayarları. */
export default function Drawer(p: Props) {
  const { t } = usePrefs();
  const keys = (e: React.KeyboardEvent) => {
    const at = TABS.findIndex(x => x[0] === p.tab), to = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? at - 1 : -9;
    if (to === -9) return;
    const next = TABS[(to + TABS.length) % TABS.length][0]; p.setTab(next); document.getElementById("tab-" + next)?.focus();
  };
  return <section className="drawer" aria-label={t("panel")} onKeyDown={e => { if (e.key === "Escape") p.onClose(); }}>
    <header><div role="tablist" onKeyDown={keys}>{TABS.map(([k, label]) => <button key={k} id={"tab-" + k} role="tab" aria-selected={k === p.tab} aria-controls="drawer-body" tabIndex={k === p.tab ? 0 : -1} onClick={() => p.setTab(k)}>{t(label)}</button>)}</div><button className="icon-btn" onClick={p.onClose} aria-label={t("close")} title={t("close")}><Icon d="M6 6l12 12M18 6 6 18" /></button></header>
    <div id="drawer-body" role="tabpanel" aria-labelledby={"tab-" + p.tab}>{p.tab === "files" ? <Files {...p} /> : p.tab === "tokens" ? <Tokens {...p} /> : <Settings {...p} />}</div>
  </section>;
}
