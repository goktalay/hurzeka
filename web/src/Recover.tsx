import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, codeOf } from "./api";
import Captcha, { type Solved } from "./Captcha";
import { usePrefs } from "./i18n";
import { Logo, PrefButtons } from "./main";

export const Shell = ({ title, children }: { title: string; children: ReactNode }) => <div className="page"><header className="top"><Logo /><nav><PrefButtons /></nav></header><main className="auth"><h1>{title}</h1>{children}</main></div>;
/** Maildeki tek kullanımlık anahtarı okur ve adres çubuğundan siler. */
function useToken() {
  const [token] = useState(() => location.hash.slice(1));
  useEffect(() => history.replaceState(history.state, "", location.pathname), []);
  return token;
}

export function Verify() {
  const { t, err } = usePrefs(), token = useToken();
  const [state, setState] = useState<"ask" | "busy" | "pending" | "open">("ask"), [error, setError] = useState(token ? "" : "bad_link");
  async function go() {
    setState("busy"); setError("");
    try { setState((await api<{ approved: boolean }>("/verify", "POST", { token })).approved ? "open" : "pending"); } catch (e) { setError(codeOf(e)); setState("ask"); }
  }
  if (state === "pending" || state === "open") return <Shell title={t("verified")}><p role="status">{t(state === "open" ? "verifiedOpen" : "verifiedPending")}</p><Link className="btn" to={state === "open" ? "/giris" : "/"}>{t(state === "open" ? "login" : "back")}</Link></Shell>;
  return <Shell title={t("verifyTitle")}>{error ? <><p className="error" role="alert">{err(error)}</p><Link className="btn" to="/giris">{t("login")}</Link></> : <><p>{t("verifyBody")}</p><button className="btn primary big" disabled={state === "busy"} onClick={go}>{t("verifyBtn")}</button></>}</Shell>;
}

export function Forgot() {
  const { t, err, lang } = usePrefs();
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [captcha, setCaptcha] = useState<Solved | null>(null), [round, setRound] = useState(0);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!captcha) return setError("need_captcha");
    const email = new FormData(e.currentTarget).get("email"); setBusy(true); setError("");
    try { await api("/forgot", "POST", { email, captcha, lang }); setSent(true); } catch (x) { setError(codeOf(x)); setCaptcha(null); setRound(r => r + 1); setBusy(false); }
  }
  if (sent) return <Shell title={t("checkMail")}><p role="status">{t("resetSent")}</p><Link className="btn" to="/giris">{t("login")}</Link></Shell>;
  return <Shell title={t("forgotTitle")}><p>{t("forgotBody")}</p><form onSubmit={submit}><label>{t("email")}<input name="email" type="email" required autoComplete="email" /></label><Captcha key={round} onSolved={s => { setCaptcha(s); if (s) setError(""); }} />{error && <p className="error" role="alert">{err(error)}</p>}<button className="btn primary big" disabled={busy}>{t("sendLink")}</button></form><p><Link to="/giris">{t("login")}</Link></p></Shell>;
}

export function Reset() {
  const { t, err } = usePrefs(), token = useToken();
  const [error, setError] = useState(token ? "" : "bad_link"), [busy, setBusy] = useState(false), [done, setDone] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const password = new FormData(e.currentTarget).get("password"); setBusy(true); setError("");
    try { await api("/reset", "POST", { token, password }); setDone(true); } catch (x) { setError(codeOf(x)); setBusy(false); }
  }
  if (done) return <Shell title={t("resetDone")}><p role="status">{t("resetDoneBody")}</p><Link className="btn primary" to="/giris">{t("login")}</Link></Shell>;
  if (error === "bad_link") return <Shell title={t("resetTitle")}><p className="error" role="alert">{err(error)}</p><Link className="btn" to="/parolami-unuttum">{t("sendLink")}</Link></Shell>;
  return <Shell title={t("resetTitle")}><form onSubmit={submit}><label>{t("password")}<input name="password" type="password" required minLength={10} autoComplete="new-password" aria-describedby="rh" /><small id="rh">{t("passwordHint")}</small></label>{error && <p className="error" role="alert">{err(error)}</p>}<button className="btn primary big" disabled={busy}>{t("save")}</button></form></Shell>;
}
