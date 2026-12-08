import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { api, codeOf, type User } from "./api";
import Captcha, { type Solved } from "./Captcha";
import { usePrefs } from "./i18n";
import { Logo, PrefButtons, useSession } from "./main";

export default function Auth({ mode }: { mode: "login" | "register" }) {
  const { t, err, lang } = usePrefs();
  const { user, setUser } = useSession();
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [pending, setPending] = useState<"" | "mail" | "mailAgain" | "admin">("");
  const [captcha, setCaptcha] = useState<Solved | null>(null), [round, setRound] = useState(0);
  const reg = mode === "register", [conf, setConf] = useState({ registration_open: true, approval_required: true });
  useEffect(() => { if (reg) api<typeof conf>("/config").then(setConf, () => {}); }, []);
  if (user) return <Navigate to="/sohbet" replace />;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!captcha) return setError("need_captcha");
    const f = new FormData(e.currentTarget), body = { email: f.get("email"), password: f.get("password"), captcha };
    setBusy(true); setError("");
    try {
      if (reg) { await api("/register", "POST", { ...body, name: f.get("name"), adult_and_terms: f.get("ok") === "on", abroad_consent: f.get("abroad") === "on", lang }); setPending("mail"); }
      else setUser(await api<User>("/login", "POST", body));
    } catch (x) { if (codeOf(x) === "pending") setPending("admin"); else if (codeOf(x) === "unverified") setPending("mailAgain"); else setError(codeOf(x)); setCaptcha(null); setRound(r => r + 1); setBusy(false); }
  }
  const top = <header className="top"><Logo /><nav><PrefButtons /></nav></header>;
  if (pending) return <div className="page">{top}<main className="auth" role="status"><h1>{t(pending === "admin" ? "pendingTitle" : "checkMail")}</h1><p>{t(pending === "admin" ? "pendingLogin" : pending === "mail" ? (conf.approval_required ? "pendingNew" : "pendingOpen") : "pendingMail")}</p><Link className="btn" to="/">{t("back")}</Link></main></div>;
  if (reg && !conf.registration_open) return <div className="page">{top}<main className="auth"><h1>{t("closedTitle")}</h1><p>{t("closedBody")}</p><Link className="btn" to="/giris">{t("login")}</Link></main></div>;
  return <div className="page">{top}
    <main className="auth"><h1>{t(reg ? "registerTitle" : "loginTitle")}</h1>
      <form onSubmit={submit}>
        {reg && <label>{t("name")}<input name="name" required maxLength={60} autoComplete="given-name" /></label>}
        <label>{t("email")}<input name="email" type="email" required autoComplete="email" /></label>
        <label>{t("password")}<input name="password" type="password" required minLength={reg ? 10 : undefined} autoComplete={reg ? "new-password" : "current-password"} aria-describedby={reg ? "ph" : undefined} />{reg && <small id="ph">{t("passwordHint")}</small>}</label>
        {reg && <label className="check"><input type="checkbox" name="ok" required /><span>{t("agreeA")}<Link to="/sartlar" target="_blank">{t("agreeTerms")}</Link>{t("agreeB")}<Link to="/gizlilik" target="_blank">{t("agreePrivacy")}</Link>{t("agreeC")}</span></label>}
        {reg && <label className="check"><input type="checkbox" name="abroad" required /><span>{t("abroadA")}<Link to="/kvkk" target="_blank">{t("abroadLink")}</Link>{t("abroadB")}</span></label>}
        <Captcha key={round} onSolved={s => { setCaptcha(s); if (s) setError(""); }} />
        {error && <p className="error" role="alert">{err(error)}</p>}
        <button className="btn primary big" disabled={busy}>{t(mode)}</button>
        {reg && conf.approval_required && <p className="small">{t("approvalNote")}</p>}
      </form>
      {!reg && <p><Link to="/parolami-unuttum">{t("forgot")}</Link></p>}
      <p>{t(reg ? "haveAccount" : "noAccount")} <Link to={reg ? "/giris" : "/kayit"}>{t(reg ? "login" : "register")}</Link></p>
    </main></div>;
}
