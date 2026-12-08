import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { api, codeOf, type User } from "./api";
import { usePrefs } from "./i18n";
import { Logo, PrefButtons, useSession } from "./main";

export default function Auth({ mode }: { mode: "login" | "register" }) {
  const { t, err } = usePrefs();
  const { user, setUser } = useSession();
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const reg = mode === "register";
  if (user) return <Navigate to="/sohbet" replace />;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError("");
    try { setUser(await api<User>(reg ? "/register" : "/login", "POST", { email: f.get("email"), password: f.get("password"), ...(reg && { name: f.get("name"), adult_and_terms: f.get("ok") === "on" }) })); }
    catch (x) { setError(codeOf(x)); setBusy(false); }
  }
  return <div className="page"><header className="top"><Logo /><nav><PrefButtons /></nav></header>
    <main className="auth"><h1>{t(reg ? "registerTitle" : "loginTitle")}</h1>
      <form onSubmit={submit}>
        {reg && <label>{t("name")}<input name="name" required maxLength={60} autoComplete="given-name" /></label>}
        <label>{t("email")}<input name="email" type="email" required autoComplete="email" /></label>
        <label>{t("password")}<input name="password" type="password" required minLength={reg ? 10 : undefined} autoComplete={reg ? "new-password" : "current-password"} aria-describedby={reg ? "ph" : undefined} />{reg && <small id="ph">{t("passwordHint")}</small>}</label>
        {reg && <label className="check"><input type="checkbox" name="ok" required /><span>{t("agreeA")}<Link to="/sartlar" target="_blank">{t("agreeTerms")}</Link>{t("agreeB")}<Link to="/gizlilik" target="_blank">{t("agreePrivacy")}</Link>{t("agreeC")}</span></label>}
        {error && <p className="error" role="alert">{err(error)}</p>}
        <button className="btn primary big" disabled={busy}>{t(mode)}</button>
      </form>
      <p>{t(reg ? "haveAccount" : "noAccount")} <Link to={reg ? "/giris" : "/kayit"}>{t(reg ? "login" : "register")}</Link></p>
    </main></div>;
}
