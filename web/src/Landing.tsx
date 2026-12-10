import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { logout } from "./api";
import { usePrefs } from "./i18n";
import { Logo, PrefButtons, useSession } from "./main";
import Showcase from "./Showcase";
const Scene = lazy(() => import("./Scene"));

export default function Landing() {
  const { t, theme, skin } = usePrefs();
  const { user } = useSession();
  const cta = <Link className="btn primary big" to={user ? "/sohbet" : "/kayit"}>{t(user ? "openChat" : "heroCta")}</Link>;
  return <div className="landing">
    <Suspense fallback={null}><Scene theme={theme} skin={skin} /></Suspense>
    <header className="top"><Logo /><nav><PrefButtons />{user && <button className="text-btn out" onClick={logout}>{t("logout")}</button>}<Link className="btn" to={user ? "/sohbet" : "/giris"}>{t(user ? "openChat" : "login")}</Link></nav></header>
    <main>
      <section className="hero"><h1>{t("heroTitle")}</h1><p>{t("heroBody")}</p>{cta}</section>
      <section className="panel"><h2>{t("s1Title")}</h2><p>{t("s1Body")}</p></section>
      <section className="panel"><h2>{t("s2Title")}</h2><p>{t("s2Body")}</p><p className="small">{t("formats")}</p></section>
      <section className="panel"><h2>{t("s3Title")}</h2><p>{t("s3Body")}</p></section>
      <section className="panel"><h2>{t("mdTitle")}</h2><p>{t("mdBody")}</p><ul className="examples">{(["md1", "md2", "md3", "md4", "md5", "md6"] as const).map(k => <li key={k}>{t(k)}</li>)}</ul><p className="small">{t("mdNote")}</p></section>
      <section className="panel"><h2>{t("twTitle")}</h2><p>{t("twBody")}</p><ul className="examples">{(["tw1", "tw2", "tw3", "tw4"] as const).map(k => <li key={k}>{t(k)}</li>)}</ul></section>
      <Showcase />
      <section className="panel"><h2>{t("limitTitle")}</h2><p>{t("limitBody")}</p></section>
      <section className="hero end"><h2>{t("endTitle")}</h2>{cta}</section>
    </main>
    <footer><span>{t("adults")}</span><Link to="/sartlar">{t("terms")}</Link><Link to="/gizlilik">{t("privacy")}</Link><Link to="/kvkk">KVKK</Link></footer>
  </div>;
}
