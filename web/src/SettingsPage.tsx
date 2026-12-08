import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, codeOf, logout } from "./api";
import { usePrefs, type Key } from "./i18n";
import { useSession } from "./main";

type Account = { email: string; name: string; tokens: number | null; storage: number; storage_limit: number; sessions: number; chats: number; used_30d: number; plan: "daily" | "weekly" | "monthly" | null; renews_at: string | null; created_at: string };
type View = "main" | "name" | "password" | "theme" | "language" | "delete";
const P = {
  token: "M12 4v16M8 8h6a2.5 2.5 0 0 1 0 5H9.5a2.5 2.5 0 0 0 0 5H16", chart: "M6 19v-6M12 19V5M18 19v-9", disk: "M5 6h14v5H5zM5 13h14v5H5zM8 8.5h.01M8 15.5h.01",
  theme: "M20 14.5A8.3 8.3 0 0 1 9.5 4a8.3 8.3 0 1 0 10.5 10.5Z", lang: "M4 12h16M12 4c5 5 5 11 0 16M12 4c-5 5-5 11 0 16M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16", think: "M9 18h6M10 21h4M8.5 14.5a6 6 0 1 1 7 0V16h-7z", eye: "M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6ZM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  renew: "M19 12a7 7 0 1 1-2-5l2 2M19 4v5h-5",
  key: "M14 10a4 4 0 1 0-3.2 3.9L13 16h2v2h2v2h3v-3l-6.2-6.2", devices: "M4 6h11v8H4zM2.5 17H13M17 9h4v10h-4z", trash: "M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7", doc: "M7 4h7l4 4v12H7zM14 4v4h4", lock: "M7 11h10v8H7zM9 11V8a3 3 0 0 1 6 0v3",
};
function Row({ icon, color, label, value, onClick, to, danger, children }: { icon?: keyof typeof P; color?: string; label: string; value?: string; onClick?(): void; to?: string; danger?: boolean; children?: ReactNode }) {
  const body = <>{icon && <span className="ico" style={{ background: color }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={P[icon]} /></svg></span>}<span className="cell"><span className="lbl">{label}</span>{value !== undefined && <span className="val">{value}</span>}{children}{(onClick || to) && !danger && <svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>}</span></>;
  const cls = "row-i" + (danger ? " danger" : "");
  return to ? <Link className={cls} to={to}>{body}</Link> : onClick ? <button className={cls} onClick={onClick}>{body}</button> : <div className={cls}>{body}</div>;
}
const Switch = ({ on, set, label }: { on: boolean; set(v: boolean): void; label: string }) => <button className="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)}><i /></button>;
const Group = ({ title, note, children }: { title?: string; note?: string; children: ReactNode }) => <section className="group">{title && <h2>{title}</h2>}<div>{children}</div>{note && <p>{note}</p>}</section>;

export default function SettingsPage() {
  const { t, err, lang, mode, think, thoughts, setLang, setMode, setThink, setThoughts } = usePrefs(), { user, setUser } = useSession();
  const [acc, setAcc] = useState<Account>(), [view, setView] = useState<View>("main"), [error, setError] = useState(""), [done, setDone] = useState(""), [busy, setBusy] = useState(false);
  const fail = (e: unknown) => { const c = codeOf(e); if (c === "unauthorized") setUser(null); else setError(c); };
  const load = () => api<Account>("/account").then(setAcc, fail);
  useEffect(() => { void load(); }, []);
  const go = (v: View) => { setError(""); setDone(""); setView(v); scrollTo(0, 0); };
  const num = (v: number) => v.toLocaleString(lang), mb = (v: number) => (v / 1e6).toLocaleString(lang, { maximumFractionDigits: 1 }) + " MB";
  async function act(f: () => Promise<unknown>, ok: Key) { setBusy(true); setError(""); setDone(""); try { await f(); await load(); setView("main"); setDone(t(ok)); } catch (e) { fail(e); } setBusy(false); }
  const form = (f: (d: FormData) => void) => (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); f(new FormData(e.currentTarget)); };
  const titles: Record<View, Key> = { main: "settings", name: "name", password: "changePassword", theme: "theme", language: "language", delete: "deleteAccount" };
  const pick = (label: string, on: boolean, f: () => void) => <button className="row-i" role="radio" aria-checked={on} onClick={f} key={label}><span className="cell"><span className="lbl">{label}</span>{on && <svg className="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}</span></button>;
  const back = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>;
  return <div className="ios"><header>{view === "main" ? <Link to="/sohbet">{back}{t("chats")}</Link> : <button onClick={() => go("main")}>{back}{t("settings")}</button>}</header>
    <main key={view} className={view === "main" ? "" : "push"}><h1>{t(titles[view])}</h1>
      {error && <p className="error" role="alert">{err(error)}</p>}{done && <p className="okmsg" role="status">{done}</p>}
      {view === "main" && <>
        <Group><button className="row-i who" onClick={() => go("name")}><span className="avatar">{(user?.name ?? "?").slice(0, 1).toLocaleUpperCase(lang)}</span><span className="cell"><span className="lbl"><strong>{user?.name}</strong><small>{user?.email}</small></span><svg className="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></span></button></Group>
        {acc && <Group title={t("usage")} note={t(acc.tokens === null ? "tokenNoteFree" : "tokenNote")}>
          {acc.plan && <Row icon="doc" color="#4b4fc4" label={t("plan")} value={t(`plan_${acc.plan}`)} />}
          <Row icon="token" color="#e5860b" label={t("tokensLeft")} value={acc.tokens === null ? t("unlimited") : num(acc.tokens)} />
          {acc.renews_at && <Row icon="renew" color="#1277d6" label={t("renews")} value={new Date(acc.renews_at).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" })} />}
          <Row icon="chart" color="#2f9e51" label={t("used30")} value={num(acc.used_30d)} />
          <Row icon="disk" color="#6b7480" label={t("storage")} value={`${mb(acc.storage)} / ${mb(acc.storage_limit)}`} /></Group>}
        <Group title={t("appearance")}><Row icon="theme" color="#4b4fc4" label={t("theme")} value={t(("mode_" + mode) as Key)} onClick={() => go("theme")} /><Row icon="lang" color="#1277d6" label={t("language")} value={lang === "tr" ? "Türkçe" : "English"} onClick={() => go("language")} /></Group>
        <Group title={t("chat")} note={t("thinkNote")}><Row icon="think" color="#d9481f" label={t("think")}><Switch on={think} set={setThink} label={t("think")} /></Row><Row icon="eye" color="#0e8a94" label={t("showThoughts")}><Switch on={thoughts} set={setThoughts} label={t("showThoughts")} /></Row></Group>
        <Group title={t("security")}><Row icon="key" color="#6b7480" label={t("changePassword")} onClick={() => go("password")} />{acc && acc.sessions > 1 && <Row icon="devices" color="#1277d6" label={t("logoutOthers")} value={num(acc.sessions - 1)} onClick={() => act(() => api("/account/logout-others", "POST"), "othersOut")} />}</Group>
        <Group title={t("about")}><Row icon="doc" color="#6b7480" label={t("terms")} to="/sartlar" /><Row icon="lock" color="#1277d6" label={t("privacy")} to="/gizlilik" /></Group>
        <Group>{!!acc?.chats && <Row danger label={t("deleteChats")} onClick={() => { if (confirm(t("confirmDeleteChats"))) void act(() => api("/conversations", "DELETE"), "chatsDeleted"); }} />}<Row danger label={t("logout")} onClick={logout} /><Row danger label={t("deleteAccount")} onClick={() => go("delete")} /></Group></>}
      {view === "theme" && <div role="radiogroup" aria-label={t("theme")}><Group note={t("autoNote")}>{(["auto", "light", "dark"] as const).map(m => pick(t(`mode_${m}`), mode === m, () => setMode(m)))}</Group></div>}
      {view === "language" && <div role="radiogroup" aria-label={t("language")}><Group>{pick("Türkçe", lang === "tr", () => setLang("tr"))}{pick("English", lang === "en", () => setLang("en"))}</Group></div>}
      {view === "name" && <form onSubmit={form(f => { const name = String(f.get("name")).trim(); void act(async () => { await api("/account/name", "POST", { name }); setUser({ ...user!, name }); }, "saved"); })}><Group><label className="field"><span>{t("name")}</span><input name="name" defaultValue={user?.name} required maxLength={60} autoComplete="given-name" /></label></Group><button className="btn primary big" disabled={busy}>{t("save")}</button></form>}
      {view === "password" && <form onSubmit={form(f => void act(() => api("/account/password", "POST", { current: f.get("current"), new: f.get("new") }), "passwordChanged"))}><Group note={t("passwordNote")}><label className="field"><span>{t("currentPassword")}</span><input name="current" type="password" required autoComplete="current-password" /></label><label className="field"><span>{t("newPassword")}</span><input name="new" type="password" required minLength={10} autoComplete="new-password" placeholder={t("passwordHint")} /></label></Group><button className="btn primary big" disabled={busy}>{t("save")}</button></form>}
      {view === "delete" && <form onSubmit={form(f => { setBusy(true); api("/account/delete", "POST", { password: f.get("password") }).then(() => location.replace("/"), e => { fail(e); setBusy(false); }); })}><Group note={t("deleteAccountBody")}><label className="field"><span>{t("password")}</span><input name="password" type="password" required autoComplete="current-password" /></label></Group><button className="btn danger big" disabled={busy}>{t("deleteAccount")}</button></form>}
    </main></div>;
}
