import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, codeOf, FEATURES, logout, type User } from "./api";
import Apps from "./Apps";
import { BarChart } from "./Chart";
import { SKINS, usePrefs, type Key } from "./i18n";
import { useSession } from "./main";
import { Avatar, Segments } from "./UserMenu";

export type Section = "genel" | "kullanim" | "uygulamalar" | "guvenlik" | "hesap";
type Account = User & { storage: number; storage_limit: number; sessions: number; chats: number; used_30d: number; renews_at: string | null; created_at: string };
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const NAV: [Section, Key, string][] = [["genel", "general", "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5"], ["kullanim", "usage", "M6 19v-6M12 19V5M18 19v-9"], ["uygulamalar", "appsTab", "M5 5h6v6H5zM13 5h6v6h-6zM5 13h6v6H5zM13 13h6v6h-6z"], ["guvenlik", "security", "M7 11h10v8H7zM9 11V8a3 3 0 0 1 6 0v3"], ["hesap", "account", "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20c.5-4 3.5-6 7.5-6s7 2 7.5 6"]];
const Row = ({ label, note, children }: { label: string; note?: string; children?: ReactNode }) => <div className="set-row"><div><span>{label}</span>{note && <small>{note}</small>}</div>{children}</div>;
const Switch = ({ on, set, label }: { on: boolean; set(v: boolean): void; label: string }) => <button type="button" className="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)}><i /></button>;

type Mem = { on: boolean; items: { id: number; text: string; at: string }[] };
/** Hafıza: sohbetlerden çıkarılan kalıcı notlar. Üye görür, tek tek ya da toplu siler, kapatabilir. */
function Memory({ fail }: { fail(e: unknown): void }) {
  const { t } = usePrefs(), [m, setM] = useState<Mem>(), load = () => api<Mem>("/memory").then(setM, fail);
  useEffect(() => { void load(); }, []);
  if (!m) return null;
  return <><h3>{t("memTitle")}</h3>
    <Row label={t("memOn")} note={t("memNote")}><Switch on={m.on} set={on => { setM({ ...m, on }); api("/memory", "POST", { on }).catch(fail); }} label={t("memOn")} /></Row>
    {!m.items.length ? <p className="small">{t("memEmpty")}</p> : <><ul className="mem">{m.items.map(i => <li key={i.id}><span>{i.text}</span><button type="button" className="icon-btn" onClick={() => api("/memory/" + i.id, "DELETE").then(load, fail)} aria-label={t("memForget") + ": " + i.text} title={t("memForget")}><Icon d="M7 7l10 10M17 7 7 17" /></button></li>)}</ul>
      <button type="button" className="btn danger" onClick={() => { if (confirm(t("memClearAsk"))) void api("/memory", "DELETE").then(load, fail); }}>{t("memClear")}</button></>}</>;
}

function General({ fail }: { fail(e: unknown): void }) {
  const { t, lang, mode, theme, skin, think, thoughts, setLang, setMode, setSkin, setThink, setThoughts } = usePrefs(), { user, setUser } = useSession();
  const [name, setName] = useState(user!.name), [busy, setBusy] = useState(false), pick = useRef<HTMLInputElement>(null);
  async function run(f: () => Promise<Partial<User>>) { setBusy(true); fail(""); try { setUser({ ...user!, ...(await f()) }); } catch (e) { fail(e); } setBusy(false); }
  return <>
    <h3>{t("profile")}</h3>
    <div className="set-row"><div className="pic"><Avatar user={user!} /><span>{t("picture")}<small>{t("pictureNote")}</small></span></div><div className="acts-s">
      <input ref={pick} type="file" hidden accept="image/*,.heic,.heif" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void run(() => { const d = new FormData(); d.append("file", f); return api<{ avatar: number }>("/account/avatar", "POST", d); }); }} />
      {user!.avatar && <button className="btn" disabled={busy} onClick={() => run(async () => { await api("/account/avatar", "DELETE"); return { avatar: null }; })}>{t("removePicture")}</button>}<button className="btn" disabled={busy} onClick={() => pick.current!.click()}>{t(user!.avatar ? "changePicture" : "uploadPicture")}</button></div></div>
    <form className="set-row" onSubmit={e => { e.preventDefault(); void run(async () => { await api("/account/name", "POST", { name: name.trim() }); return { name: name.trim() }; }); }}><label htmlFor="set-name">{t("name")}</label><div className="acts-s"><input id="set-name" value={name} onChange={e => setName(e.target.value)} required maxLength={60} autoComplete="given-name" />{name.trim() !== user!.name && <button className="btn primary" disabled={busy || !name.trim()}>{t("save")}</button>}</div></form>
    <h3>{t("appearance")}</h3>
    <div className="set-row" style={{ borderBottom: 0, minHeight: 0, paddingBottom: 0 }}><div><span id="skin-label">{t("theme")}</span><small>{t("skinNote")}</small></div></div>
    <div className="skins" role="radiogroup" aria-labelledby="skin-label">{SKINS.map(x => <button key={x} type="button" role="radio" aria-checked={skin === x} data-skin={x} data-theme={theme} onClick={() => setSkin(x)}><i aria-hidden="true" />{t(`skin_${x}`)}</button>)}</div>
    <Row label={t("dayNight")} note={t("autoNote")}><Segments label={t("dayNight")} value={mode} options={[["auto", t("autoShort")], ["light", t("mode_light")], ["dark", t("mode_dark")]]} onChange={setMode} /></Row>
    <Row label={t("language")}><Segments label={t("language")} value={lang} options={[["tr", "Türkçe"], ["en", "English"]]} onChange={setLang} /></Row>
    {user!.features.includes("think") && <><h3>{t("chat")}</h3><Row label={t("think")} note={t("thinkNote")}><Switch on={think} set={setThink} label={t("think")} /></Row><Row label={t("showThoughts")}><Switch on={thoughts} set={setThoughts} label={t("showThoughts")} /></Row></>}
    <Memory fail={fail} />
  </>;
}

type Bar = { at: string; tokens_in: number; tokens_out: number; answers: number };
type Item = { at: string; tokens_in: number; tokens_out: number; seconds: number; conversation_id: string | null; title: string | null };
type Span = "day" | "month" | "year";
function Usage({ acc, fail }: { acc?: Account; fail(e: unknown): void }) {
  const { t, lang } = usePrefs(), { user } = useSession(), [span, setSpan] = useState<Span>("month"), [bars, setBars] = useState<Bar[]>(), [items, setItems] = useState<Item[]>(), [more, setMore] = useState(false);
  const num = (v: number) => v.toLocaleString(lang), short = (v: number) => v.toLocaleString(lang, { notation: "compact", maximumFractionDigits: 1 });
  const load = (before?: string) => api<Item[]>("/account/history" + (before ? "?before=" + encodeURIComponent(before) : "")).then(x => { setItems(i => [...(before ? i ?? [] : []), ...x]); setMore(x.length === 30); }, fail);
  useEffect(() => { let live = true; api<Bar[]>("/account/usage?span=" + span).then(x => live && setBars(x), fail); return () => { live = false; }; }, [span]);
  useEffect(() => { void load(); }, []);
  const name = (at: string) => { const d = new Date(at.length > 10 ? at : at + "T12:00"); return at.length > 10 ? d.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString(lang, at.length && span === "year" ? { month: "short", year: "numeric" } : { day: "numeric", month: "short" }); };
  const sum = (bars ?? []).reduce((s, b) => ({ a: s.a + b.tokens_in, b: s.b + b.tokens_out, n: s.n + b.answers }), { a: 0, b: 0, n: 0 });
  return <>
    <h3>{t("plan")}</h3>
    <Row label={user!.plan ?? t("unlimited")} note={acc?.renews_at ? `${t("renews")}: ${new Date(acc.renews_at).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" })}` : t("tokenNoteFree")}>{user!.tokens !== null && <span className="val">{num(user!.tokens)} token</span>}</Row>
    <ul className="feats">{FEATURES.map(f => <li key={f} className={user!.features.includes(f) ? "" : "off"}><Icon d={user!.features.includes(f) ? "M5 12.5l4.5 4.5L19 7.5" : "M7 7l10 10M17 7L7 17"} />{t(`f_${f}`)}{!user!.features.includes(f) && <small>{t("notIncluded")}</small>}</li>)}</ul>
    <div className="cap"><h3>{t("tokenUse")}</h3><Segments<Span> label={t("tokenUse")} value={span} options={[["day", t("span_day")], ["month", t("span_month")], ["year", t("span_year")]]} onChange={setSpan} /></div>
    {bars && <><p className="big-num">{num(sum.a + sum.b)} <span>token</span></p><BarChart label={t("tokenUse")} rows={bars.map(b => ({ key: b.at, name: name(b.at), value: b.tokens_in + b.tokens_out, note: `${num(b.tokens_in + b.tokens_out)} token` }))} format={short} />
      <dl className="pairs"><div><dt>{t("tokIn")}</dt><dd>{num(sum.a)}</dd></div><div><dt>{t("tokOut")}</dt><dd>{num(sum.b)}</dd></div><div><dt>{t("answerCount")}</dt><dd>{num(sum.n)}</dd></div></dl></>}
    <h3>{t("history")}</h3>
    {items && (!items.length ? <p className="small">{t("noHistory")}</p> : <ul className="hist">{items.map(i => { const body = <><span><strong>{i.title ?? t("goneChat")}</strong><small>{new Date(i.at).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" })}</small></span><span className="val">{num(i.tokens_in + i.tokens_out)}</span></>; return <li key={i.at}>{i.conversation_id ? <Link to={"/sohbet/" + i.conversation_id}>{body}</Link> : <div>{body}</div>}</li>; })}</ul>)}
    {more && <button className="btn" onClick={() => load(items![items!.length - 1].at)}>{t("more")}</button>}
  </>;
}

function Security({ acc, act }: { acc?: Account; act: Act }) {
  const { t, lang } = usePrefs(), num = (v: number) => v.toLocaleString(lang), mb = (v: number) => (v / 1e6).toLocaleString(lang, { maximumFractionDigits: 1 }) + " MB";
  async function save(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const f = e.currentTarget, d = new FormData(f); if (await act(() => api("/account/password", "POST", { current: d.get("current"), new: d.get("new") }), "passwordChanged")) f.reset(); }
  return <><h3>{t("changePassword")}</h3>
    <form className="set-form" onSubmit={save}><label>{t("currentPassword")}<input name="current" type="password" required autoComplete="current-password" /></label><label>{t("newPassword")}<input name="new" type="password" required minLength={10} autoComplete="new-password" placeholder={t("passwordHint")} /></label><p className="small">{t("passwordNote")}</p><button className="btn primary">{t("save")}</button></form>
    <h3>{t("sessionsData")}</h3>
    {acc && <><Row label={t("otherSessions")}>{acc.sessions > 1 ? <button className="btn" onClick={() => act(() => api("/account/logout-others", "POST"), "othersOut")}>{t("logoutOthers")} ({num(acc.sessions - 1)})</button> : <span className="val">{t("noneOther")}</span>}</Row>
      <Row label={t("storage")}><span className="val">{mb(acc.storage)} / {mb(acc.storage_limit)}</span></Row>
      {!!acc.chats && <Row label={t("deleteChats")} note={t("deleteChatsNote").replace("{n}", num(acc.chats))}><button className="btn danger" onClick={() => { if (confirm(t("confirmDeleteChats"))) void act(() => api("/conversations", "DELETE"), "chatsDeleted").then(ok => { if (ok) location.assign("/sohbet"); }); }}>{t("delete")}</button></Row>}</>}
    <Row label={t("privacy")}><Link className="btn" to="/gizlilik">{t("open")}</Link></Row><Row label={t("terms")}><Link className="btn" to="/sartlar">{t("open")}</Link></Row><Row label="KVKK"><Link className="btn" to="/kvkk">{t("open")}</Link></Row></>;
}

type Act = (f: () => Promise<unknown>, ok: Key) => Promise<boolean>;
/** Claude ayarlarına benzer pencere: solda bölümler, sağda içerik. Telefonda tam ekran. */
export default function SettingsDialog({ section, onSection, onClose }: { section: Section; onSection(s: Section): void; onClose(): void }) {
  const { t, err, lang } = usePrefs(), { user, setUser } = useSession(), box = useRef<HTMLDialogElement>(null), body = useRef<HTMLDivElement>(null);
  const [acc, setAcc] = useState<Account>(), [error, setError] = useState(""), [done, setDone] = useState("");
  const fail = (e: unknown) => { const c = codeOf(e); if (c === "unauthorized") setUser(null); else setError(c); };
  const load = () => api<Account>("/account").then(setAcc, fail);
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal(); d.focus(); void load(); return () => d.close(); }, []);
  useEffect(() => { setError(""); setDone(""); body.current?.scrollTo(0, 0); }, [section]);
  const act: Act = async (f, ok) => { setError(""); setDone(""); try { await f(); await load(); setDone(t(ok)); return true; } catch (e) { fail(e); return false; } };
  return <dialog ref={box} tabIndex={-1} className="settings" aria-label={t("settings")} onCancel={e => { e.preventDefault(); onClose(); }} onPointerDown={e => { if (e.target === box.current) onClose(); }}><div>
    <nav aria-label={t("settings")}><h2>{t("settings")}</h2>{NAV.map(([k, label, d]) => <button key={k} aria-current={k === section ? "page" : undefined} onClick={() => onSection(k)}><Icon d={d} />{t(label)}</button>)}</nav>
    <button className="icon-btn shut" onClick={onClose} aria-label={t("close")} title={t("close")}><Icon d="M6 6l12 12M18 6 6 18" /></button>
    <div className="set-body" ref={body}>{error && <p className="error" role="alert">{err(error)}</p>}{done && <p className="okmsg" role="status">{done}</p>}
      {section === "genel" && <General fail={fail} />}{section === "kullanim" && <Usage acc={acc} fail={fail} />}{section === "uygulamalar" && <Apps fail={fail} />}{section === "guvenlik" && <Security acc={acc} act={act} />}
      {section === "hesap" && <><h3>{t("account")}</h3><Row label={t("email")}><span className="val">{user!.email}</span></Row>{acc && <Row label={t("memberSince")}><span className="val">{new Date(acc.created_at).toLocaleDateString(lang, { dateStyle: "long" })}</span></Row>}<Row label={t("logoutRow")}><button className="btn" onClick={logout}>{t("logout")}</button></Row>
        <h3>{t("myData")}</h3><p className="small">{t("myDataBody")}</p><Row label={t("myData")}><a className="btn" href="/api/account/export" download>{t("download")}</a></Row>
        <h3>{t("deleteAccount")}</h3><form className="set-form" onSubmit={e => { e.preventDefault(); setError(""); api("/account/delete", "POST", { password: new FormData(e.currentTarget).get("password") }).then(() => location.replace("/"), fail); }}><p className="small">{t("deleteAccountBody")}</p><label>{t("password")}<input name="password" type="password" required autoComplete="current-password" /></label><button className="btn danger">{t("deleteAccount")}</button></form></>}
    </div></div></dialog>;
}
