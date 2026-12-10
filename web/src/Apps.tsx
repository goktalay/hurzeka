import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./api";
import { usePrefs } from "./i18n";
import { UpdateNote, useCode } from "./Remote";

const tr = {
  desktop: "Masaüstü uygulaması", noHost: "Hürzeka Code uygulaması şu an hiçbir bilgisayarında açık değil.", get: "Uygulamayı kur",
  auto: "Bilgisayar açılınca başlat", autoNote: "Uygulama oturum açılışında bildirim alanında başlar; \"uygulamayla birlikte başlat\" seçili oturumların da kendiliğinden sürer.", version: "sürüm {v}",
  others: "Diğer uygulamalar", othersLead: "Aynı altyapıdaki diğer uygulamalarımız. Masaüstü uygulaması açıksa tek tıkla indirip kurabilirsin; kurulumdan önce o bilgisayarda onayın istenir ve dosya yayımlanan özetle doğrulanır.",
  none: "Henüz yayımlanmış başka uygulama yok.", install: "İndir ve kur", sent: "İstek bilgisayarına gönderildi; oradaki onay penceresine bak.", download: "İndir", site: "Sayfası", on: "{n} üzerine",
};
const en: typeof tr = {
  desktop: "Desktop app", noHost: "The Hürzeka Code app is not open on any of your computers right now.", get: "Get the app",
  auto: "Start when the computer starts", autoNote: "The app starts in the notification area when you sign in; sessions set to \"start with the app\" resume by themselves.", version: "version {v}",
  others: "Other apps", othersLead: "Our other apps on the same platform. With the desktop app open you can download and install them in one click; you are asked to confirm on that computer first and the file is verified against its published checksum.",
  none: "No other apps have been published yet.", install: "Download and install", sent: "The request was sent to your computer; check the confirmation window there.", download: "Download", site: "Page", on: "on {n}",
};
type App = { id: string; name: string; tr: string; en: string; version: string; site: string; windows: string; linux: string };

/** Ayarlar > Uygulamalar: masaüstü uygulamasının ayarı ve aynı altyapıdaki diğer uygulamalar. */
export default function Apps({ fail }: { fail(e: unknown): void }) {
  const { lang, t } = usePrefs(), c = lang === "tr" ? tr : en, code = useCode(true), hosts = code?.hosts ?? [];
  const [apps, setApps] = useState<App[]>(), [sent, setSent] = useState(""), [want, setWant] = useState<Record<string, boolean>>({});
  useEffect(() => { api<{ apps: App[] }>("/apps").then(r => setApps(r.apps), fail); }, []);
  const auto = (id: string, on: boolean) => { setWant(w => ({ ...w, [id]: on })); api(`/code/host/${id}/config`, "POST", { autostart: on }).then(() => window.setTimeout(() => setWant(w => { const { [id]: _, ...rest } = w; return rest; }), 8000), e => { setWant(w => { const { [id]: _, ...rest } = w; return rest; }); fail(e); }); };
  const here = navigator.userAgent.includes("Windows") ? "windows" : navigator.userAgent.includes("Linux") && !navigator.userAgent.includes("Android") ? "linux" : "";
  return <>
    <h3>{c.desktop}</h3>
    {code && !hosts.length && <div className="set-row"><div><span>{c.noHost}</span></div><Link className="btn" to="/code">{c.get}</Link></div>}
    {hosts.map(h => <div className="set-row" key={h.id}><div><span>{h.name} · {h.os}</span><small>{c.version.replace("{v}", h.version)}{h.autostart != null && <> · {c.auto}. {c.autoNote}</>}</small><UpdateNote h={h} /></div>
      {h.autostart != null && <button type="button" className="switch" role="switch" aria-checked={want[h.id] ?? h.autostart} aria-label={c.auto} onClick={() => auto(h.id, !(want[h.id] ?? h.autostart))}><i /></button>}</div>)}
    <h3>{c.others}</h3><p className="small">{c.othersLead}</p>
    {sent && <p className="okmsg" role="status">{sent}</p>}
    {apps && !apps.length && <p className="small">{c.none}</p>}
    {apps?.map(a => <div className="set-row" key={a.id}><div><span>{a.name}{a.version && <small className="inline-note"> {a.version}</small>}</span><small>{lang === "tr" ? a.tr : a.en}{a.site && <> · <a href={a.site} target="_blank" rel="noreferrer">{c.site}</a></>}</small></div>
      <div className="acts-s">{hosts.filter(h => a[h.os === "Windows" ? "windows" : "linux"]).map(h => <button key={h.id} className="btn primary" title={c.on.replace("{n}", h.name)} onClick={() => { setSent(""); api(`/code/host/${h.id}/app`, "POST", { id: a.id }).then(() => setSent(c.sent), fail); }}>{c.install}{hosts.length > 1 && " · " + h.name}</button>)}
        {here && a[here] && <a className="btn" href={a[here]} download>{c.download}</a>}{!here && !hosts.length && <span className="val">{t("unknownShort")}</span>}</div></div>)}
  </>;
}
