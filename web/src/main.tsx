import { createContext, lazy, Suspense, useContext, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Logo3D from "./Logo3D";
import "@fontsource-variable/source-serif-4";
import "@fontsource-variable/source-serif-4/wght-italic.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./style.css";
import { api, type User } from "./api";
import { PrefsProvider, usePrefs } from "./i18n";
import Auth from "./Auth";
import { Forgot, Reset, Verify } from "./Recover";
import Landing from "./Landing";
import Legal from "./Legal";
const ChatPage = lazy(() => import("./ChatPage"));
const AdminPage = lazy(() => import("./AdminPage"));
const CodePage = lazy(() => import("./CodePage"));
const Market = lazy(() => import("./Market"));
const Messenger = lazy(() => import("./Messenger"));
const Team = lazy(() => import("./Team"));

type Session = { user: User | null | undefined; setUser(u: User | null): void };
const Ctx = createContext<Session>(null!);
export const useSession = () => useContext(Ctx);

export function Logo() {
  return <Link to="/" className="logo"><Logo3D />Hürzeka</Link>;
}
export function PrefButtons() {
  const { lang, theme, t, toggleLang, toggleTheme } = usePrefs();
  return <>
    <button className="icon-btn" onClick={toggleLang} aria-label={t("switchLang")} title={t("switchLang")}>{lang === "tr" ? "EN" : "TR"}</button>
    <button className="icon-btn" onClick={toggleTheme} aria-label={t(theme === "dark" ? "themeToLight" : "themeToDark")} title={t(theme === "dark" ? "themeToLight" : "themeToDark")}>
      <svg viewBox="0 0 24 24" aria-hidden="true">{theme === "dark"
        ? <><circle cx="12" cy="12" r="4.2" /><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M18.5 5.5l-1.4 1.4M6.9 17.1l-1.4 1.4" /></>
        : <path d="M20 14.5A8.3 8.3 0 0 1 9.5 4a8.3 8.3 0 1 0 10.5 10.5Z" />}</svg>
    </button></>;
}
function Guarded({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const { pathname, search } = useLocation();
  // Bağlantı kodu girişten sonra kaybolmasın.
  if (user === null && pathname === "/code") sessionStorage.setItem("hz-next", pathname + search);
  return user === undefined ? <div className="blank" /> : user ? children : <Navigate to="/giris" replace />;
}
function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const { pathname } = useLocation();
  useEffect(() => { api<User>("/me").then(setUser, () => setUser(null)); }, []);
  useEffect(() => {
    const other = (e: StorageEvent) => { if (e.key === "hz-logout") location.replace("/"); };
    const back = (e: PageTransitionEvent) => { if (e.persisted) location.reload(); }; // geri tuşuyla eski ekran açılmasın
    addEventListener("storage", other); addEventListener("pageshow", back);
    return () => { removeEventListener("storage", other); removeEventListener("pageshow", back); };
  }, []);
  useEffect(() => { scrollTo(0, 0); }, [pathname]);
  const go = useNavigate();
  useEffect(() => { const next = sessionStorage.getItem("hz-next"); if (user && next && pathname.startsWith("/sohbet")) { sessionStorage.removeItem("hz-next"); go(next, { replace: true }); } }, [user, pathname]);
  return <Ctx.Provider value={{ user, setUser }}><Suspense fallback={<div className="blank" />}><Routes>
    <Route path="/" element={<Landing />} />
    <Route path="/giris" element={<Auth mode="login" key="l" />} />
    <Route path="/kayit" element={<Auth mode="register" key="r" />} />
    <Route path="/dogrula" element={<Verify />} />
    <Route path="/parolami-unuttum" element={<Forgot />} />
    <Route path="/parola-yenile" element={<Reset />} />
    <Route path="/sohbet/:id?" element={<Guarded><ChatPage /></Guarded>} />
    <Route path="/code" element={<Guarded><CodePage /></Guarded>} />
    <Route path="/market" element={<Guarded><Market /></Guarded>} />
    <Route path="/ekip" element={<Guarded><Team /></Guarded>} />
    <Route path="/code/:sid" element={<Guarded><ChatPage /></Guarded>} />
    <Route path="/ayarlar" element={<Navigate to="/sohbet?ayar=genel" replace />} />
    <Route path="/yonetim/*" element={<Guarded><AdminPage /></Guarded>} />
    <Route path="/sartlar" element={<Legal doc="terms" />} />
    <Route path="/gizlilik" element={<Legal doc="privacy" />} />
    <Route path="/kvkk" element={<Legal doc="kvkk" />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>{user && /^\/(sohbet|code|market|ekip|yonetim)(\/|$)/.test(pathname) && <Messenger />}</Suspense></Ctx.Provider>;
}
createRoot(document.getElementById("root")!).render(<PrefsProvider><BrowserRouter><App /></BrowserRouter></PrefsProvider>);
