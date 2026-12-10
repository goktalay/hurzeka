import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { logout, type User } from "./api";
import { usePrefs } from "./i18n";
import { useSession } from "./main";

const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange(v: T): void }) {
  return <div className="segments" role="radiogroup" aria-label={label}>{options.map(([v, text]) => <button type="button" key={v} role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{text}</button>)}</div>;
}

export function Avatar({ user, small, src }: { user: Pick<User, "name" | "avatar">; small?: boolean; src?: string }) {
  const { lang } = usePrefs(), cls = "avatar" + (small ? " sm" : "");
  return user.avatar ? <img className={cls} src={`${src ?? "/api/account/avatar"}?v=${user.avatar}`} alt="" /> : <span className={cls}>{user.name.slice(0, 1).toLocaleUpperCase(lang)}</span>;
}

/** Kenar çubuğunun altındaki hesap menüsü. */
export default function UserMenu({ onSettings }: { onSettings(s: "genel" | "kullanim"): void }) {
  const { t, lang, mode, setLang, setMode } = usePrefs(), { user } = useSession();
  const [open, setOpen] = useState(false), wrap = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", key); };
  }, [open]);
  if (!user) return null;
  const plan = user.admin ? t("adminState") : user.plan ?? t("unlimited");
  return <div className="account" ref={wrap}>
    {open && <div className="menu user-menu" id="user-menu">
      <p>{user.email}</p>
      <button onClick={() => { setOpen(false); onSettings("genel"); }}><Icon d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5" />{t("settings")}</button>
      <button onClick={() => { setOpen(false); onSettings("kullanim"); }}><Icon d="M6 19v-6M12 19V5M18 19v-9" />{t("usage")}</button>
      {user.features.includes("code") && <Link to="/market"><Icon d="M4 8l1.5-4h13L20 8M4 8v11h16V8M4 8h16M9 19v-6h6v6" />{t("mcpMarket")}</Link>}
      <Link to="/ekip"><Icon d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c.4-3.5 3-5.5 6.5-5.5s6.1 2 6.5 5.5M16 4.2a3.5 3.5 0 0 1 0 6.6M18.5 14.8c1.8.8 2.8 2.5 3 5.2" />{t("team")}{(user.invites || user.unread) ? <b className="badge">{(user.invites ?? 0) + (user.unread ?? 0)}</b> : null}</Link>
      {user.admin && <Link to="/yonetim"><Icon d="M12 3.5l7 2.5v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9 12l2.2 2.2L15.2 10" />{t("admin")}</Link>}
      <hr />
      <div className="pick"><span>{t("language")}</span><Segments label={t("language")} value={lang} options={[["tr", "TR"], ["en", "EN"]]} onChange={setLang} /></div>
      <div className="pick"><span>{t("dayNight")}</span><Segments label={t("dayNight")} value={mode} options={[["auto", t("autoShort")], ["light", t("mode_light")], ["dark", t("mode_dark")]]} onChange={setMode} /></div>
      <hr />
      <Link to="/sartlar"><Icon d="M7 4h7l4 4v12H7zM14 4v4h4" />{t("terms")}</Link>
      <Link to="/gizlilik"><Icon d="M7 11h10v8H7zM9 11V8a3 3 0 0 1 6 0v3" />{t("privacy")}</Link>
      <hr />
      <button onClick={logout}><Icon d="M10 4.5H5v15h5M14 8l4 4-4 4M18 12H9.5" />{t("logout")}</button>
    </div>}
    <button ref={btn} className="me" aria-expanded={open} aria-controls="user-menu" onClick={() => setOpen(!open)}><Avatar user={user} small /><span className="who-am"><strong>{user.name}</strong><small>{plan}</small></span><Icon d="M8 14.5l4-4 4 4" /></button>
  </div>;
}
