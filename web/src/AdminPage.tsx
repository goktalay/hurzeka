import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { api, codeOf } from "./api";
import { useAdmin } from "./adminText";
import { nice, TimeChart } from "./Chart";
import { Logo, useSession } from "./main";
import { UserDetail, UserList } from "./AdminUsers";
import { Cash, Processes, Rules, Server } from "./AdminServer";
import { Packages } from "./AdminPlans";
import { Segments } from "./UserMenu";
import { usePrefs } from "./i18n";

export const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
/** Veriyi yükler, istenirse sekme görünürken düzenli yeniler. Yenilemede eski görüntü ekranda kalır. */
export function useData<D>(path: string, every = 0) {
  const { setUser } = useSession(), [data, setData] = useState<D>(), [error, setError] = useState(""), [n, setN] = useState(0);
  const fail = (e: unknown) => { const c = codeOf(e); if (c === "unauthorized") setUser(null); else setError(c); };
  useEffect(() => {
    let live = true, timer = 0;
    const tick = async () => {
      if (!document.hidden || !n) try { const d = await api<D>("/admin" + path); if (live) { setData(d); setError(""); } } catch (e) { if (live) fail(e); }
      if (live && every) timer = window.setTimeout(tick, every);
    };
    void tick(); return () => { live = false; clearTimeout(timer); };
  }, [path, every, n]);
  return { data, error, fail, setError, reload: () => setN(x => x + 1) };
}

type Dash = { step: number; fields: string[]; points: (number | null)[][]; counts: Record<"members" | "waiting" | "online" | "answers" | "tokens", number> };
type Live = { fields: string[]; points: (number | null)[][]; totals: Partial<Record<"vram_used" | "vram_total" | "ram_used" | "ram_total" | "waiting", number | null>> };
type Span = "live" | "hour" | "day" | "week";
const WINDOW = 120;
/** Saniyelik ölçümler: yalnızca yeni noktalar istenir, sekme gizliyken durur. */
function useLive() {
  const { setUser } = useSession(), [s, setS] = useState<Live & { ok: boolean }>();
  useEffect(() => {
    let on = true, timer = 0, last = 0;
    const tick = async () => {
      const began = performance.now();
      if (!document.hidden) try {
        const r = await api<Live>("/admin/live?after=" + last); if (!on) return;
        if (r.points.length) last = r.points[r.points.length - 1][0]!;
        setS(o => ({ ...r, ok: true, points: [...(o?.points ?? []), ...r.points].filter(p => p[0]! > last - WINDOW - 15) }));
      } catch (e) { if (!on) return; if (codeOf(e) === "unauthorized") return setUser(null); setS(o => o && { ...o, ok: false }); }
      timer = window.setTimeout(tick, Math.max(250, 1000 - (performance.now() - began)));
    };
    void tick(); return () => { on = false; clearTimeout(timer); };
  }, []);
  return s;
}
function Dashboard() {
  const { a, err, lang, num, pct, bytes } = useAdmin(), [span, setSpan] = useState<Span>("live"), [table, setTable] = useState(false);
  const { data: base, error } = useData<Dash>("/dashboard?span=" + (span === "live" ? "hour" : span), 10_000), live = useLive(), isLive = span === "live";
  const now = live?.points[live.points.length - 1], totals = live?.totals ?? {}, d = base && (isLive ? { ...base, step: 1, points: live?.points ?? [] } : base);
  const to = now?.[0] ?? Date.now() / 1000, from = to - { live: WINDOW, hour: 3600, day: 86400, week: 604800 }[span];
  const clock = (t: number) => new Date(t * 1000).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit", ...(isLive && { second: "2-digit" }) }), date = (t: number) => new Date(t * 1000).toLocaleDateString(lang, { day: "numeric", month: "short" });
  const full = (t: number) => (isLive || span === "hour" ? clock(t) : `${date(t)} ${clock(t)}`), col = (k: string) => d ? d.fields.indexOf(k) + 1 : 0;
  const pair = (u?: number | null, v?: number | null) => (u && v ? `${bytes(u)} / ${bytes(v)}` : "");
  const top = d ? nice(Math.max(50, ...d.points.map(p => p[col("speed")] ?? 0))) : 100;
  const cards = [
    { k: "gpu", max: 100, f: (v: number) => pct(v), note: now && d ? a.running.replace("{a}", num(now[col("running")] ?? 0)).replace("{b}", num(totals.waiting ?? 0)) : "" },
    { k: "cpu", max: 100, f: (v: number) => pct(v), note: "" }, { k: "ram", max: 100, f: (v: number) => pct(v), note: pair(totals.ram_used, totals.ram_total) },
    { k: "vram", max: 100, f: (v: number) => pct(v), note: pair(totals.vram_used, totals.vram_total), title: a.vramNote }, { k: "temp", max: 100, f: (v: number) => num(v) + " °C", note: "" }, { k: "speed", max: top, f: (v: number) => num(v), unit: " token/s", note: "" },
  ] as { k: "gpu" | "cpu" | "ram" | "vram" | "temp" | "speed"; max: number; f(v: number): string; unit?: string; note: string; title?: string }[];
  const every = d ? Math.max(1, Math.ceil(d.points.length / 60)) : 1;
  return <><h1>{a.dashboard}</h1>{error && <p className="error" role="alert">{err(error)}</p>}
    {d && <dl className="counts">{([["members", d.counts.members], ["waiting", d.counts.waiting], ["online", d.counts.online], ["answers24", d.counts.answers], ["tokens24", d.counts.tokens]] as const).map(([k, v]) => <div key={k}><dt>{a[k]}</dt><dd>{k === "waiting" && v ? <Link to="/yonetim/kullanicilar?durum=bekleyen">{num(v)}</Link> : num(v)}</dd></div>)}</dl>}
    <div className="filters"><Segments<Span> label={a.range} value={span} options={[["live", a.live], ["hour", a.hour], ["day", a.day], ["week", a.week]]} onChange={setSpan} /><button className="btn" aria-pressed={table} onClick={() => setTable(!table)}>{table ? a.asChart : a.asTable}</button>{live && <span className={"pulse" + (live.ok ? "" : " off")} role="status">{live.ok ? a.ticking : a.paused}</span>}</div>
    {!d ? !error && <p className="small">{a.loading}</p> : table ? <div className="scroll"><table className="data"><thead><tr><th>{a.time}</th>{cards.map(c => <th key={c.k}>{a[c.k]}</th>)}</tr></thead><tbody>{d.points.filter((_, i) => (d.points.length - 1 - i) % every === 0).reverse().map(p => <tr key={p[0]}><td>{full(p[0]!)}</td>{cards.map(c => { const v = p[col(c.k)]; return <td key={c.k}>{v === null ? "" : c.f(v) + (c.unit ?? "")}</td>; })}</tr>)}</tbody></table></div>
      : <div className="charts">{cards.map(c => { const v = now?.[col(c.k)]; return <section key={c.k}><header><h2>{a[c.k]}</h2><p className="figure">{v == null ? a.none : c.f(v)}{v != null && c.unit && <span>{c.unit}</span>}</p></header>
        <TimeChart label={a[c.k]} points={d.points.map(p => [p[0]!, p[col(c.k)]])} max={c.max} step={d.step} from={from} to={to} format={c.f} time={full} tick={span === "week" ? date : clock} /><p className="small" title={c.title}>{c.note || " "}</p></section>; })}</div>}</>;
}

const MENU = [["", "dashboard", "M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z"], ["kullanicilar", "users", "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M3 19.5c0-3.5 2.5-5.5 6-5.5s6 2 6 5.5M16 4.5a3.5 3.5 0 0 1 0 6.2M17.5 14.3c2.2.7 3.5 2.5 3.5 5.2"], ["paketler", "packages", "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"], ["sunucu", "server", "M4 5h16v6H4zM4 13h16v6H4zM7.5 8h.01M7.5 16h.01M11 8h5M11 16h5"], ["islemler", "processes", "M3 12h4l3-7 4 14 3-7h4"], ["kasa", "cash", "M4 7h16v12H4zM4 7l11-3v3M15.5 13h.01M4 10.5h16"], ["kurallar", "rules", "M12 3l7 3v5.5c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5V6zM9 12l2.2 2.2L15.5 10"]] as const;
export default function AdminPage() {
  const { user } = useSession(), { a } = useAdmin(), { t } = usePrefs(), { pathname } = useLocation(), [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, []);
  if (!user?.admin) return <Navigate to="/sohbet" replace />;
  return <div className={"panel-page" + (open ? " open" : "")}>
    <div className="bar-top"><button className="icon-btn" onClick={() => setOpen(true)} aria-label={a.menu} aria-expanded={open}><Icon d="M4 7h16M4 12h16M4 17h16" /></button><Logo /></div>
    <div className="shade-n" onClick={() => setOpen(false)} />
    <nav aria-label={t("admin")}><div className="side-top"><Logo /><button className="icon-btn close" onClick={() => setOpen(false)} aria-label={a.close}><Icon d="M6 6l12 12M18 6 6 18" /></button></div>
      {MENU.map(([to, key, d]) => <NavLink key={key} to={"/yonetim" + (to && "/" + to)} end={!to}><Icon d={d} />{a[key]}</NavLink>)}
      <Link className="back" to="/sohbet"><Icon d="M15 5l-7 7 7 7" />{t("toChat")}</Link></nav>
    <main><Routes><Route index element={<Dashboard />} /><Route path="kullanicilar" element={<UserList />} /><Route path="kullanicilar/:id" element={<UserDetail />} /><Route path="paketler/:id?" element={<Packages />} /><Route path="sunucu" element={<Server />} /><Route path="islemler" element={<Processes />} /><Route path="kurallar" element={<Rules />} /><Route path="kasa" element={<Cash />} /><Route path="*" element={<Navigate to="/yonetim" replace />} /></Routes></main>
  </div>;
}
