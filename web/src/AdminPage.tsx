import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { api, codeOf } from "./api";
import { usePrefs } from "./i18n";
import { Logo, PrefButtons, useSession } from "./main";

type N = number | null;
type Row = { id: string; email: string; name: string; active: boolean; is_admin: boolean; approved: boolean; token_balance: number; created_at: string; last_seen: string | null; answers: number; answers_24h: number; tokens: number; tokens_24h: number; seconds_24h: number; chats: number; storage: number; running: number };
type Data = { users: Row[]; system: { gpu: { util: N; temp: N; power: N; mem_used: N; mem_total: N }; model: { running: N; waiting: N; tokens_per_s: N }; cpu: number; cores: number; ram_used: number; ram_total: number; disk_used: number; disk_total: number } };

export default function AdminPage() {
  const { t, err, lang } = usePrefs(), { user, setUser } = useSession();
  const [data, setData] = useState<Data>(), [error, setError] = useState(""), [q, setQ] = useState("");
  const fail = (e: unknown) => { const c = codeOf(e); if (c === "unauthorized") setUser(null); else setError(c); };
  const load = () => api<Data>("/admin/overview").then(d => { setData(d); setError(""); }, fail);
  useEffect(() => {
    if (!user?.admin) return;
    let live = true, timer = 0;
    const tick = async () => { if (!document.hidden) await load(); if (live) timer = window.setTimeout(tick, 5000); };
    void tick(); return () => { live = false; clearTimeout(timer); };
  }, []);
  if (!user?.admin) return <Navigate to="/sohbet" replace />;
  const num = (v: number, d = 0) => v.toLocaleString(lang, { maximumFractionDigits: d });
  const gb = (v: number) => num(v / 1e9, v < 1e11 ? 1 : 0);
  const pct = (v: number) => (v).toLocaleString(lang, { style: "percent", maximumFractionDigits: 0 });
  const or = (v: N, f: (x: number) => string) => (v === null ? t("unknown") : f(v));
  const size = (b: number) => (b < 1e6 ? num(b / 1e3) + " KB" : num(b / 1e6, 1) + " MB");
  const time = (s: string | null) => (s ? new Date(s).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" }) : t("never"));
  async function toggle(u: Row) {
    if (u.active && !confirm(t("confirmBlock").replace("{name}", u.name))) return;
    try { await api(`/admin/users/${u.id}/active`, "POST", { active: !u.active }); await load(); } catch (e) { fail(e); }
  }
  const post = async (path: string, body?: unknown) => { try { await api("/admin/users/" + path, "POST", body); await load(); } catch (e) { fail(e); } };
  function grant(u: Row) {
    const v = prompt(t("addTokensAsk").replace("{name}", u.name), "100000"); if (v === null) return;
    const n = Number(v.replace(/[\s.,]/g, "")); if (!Number.isInteger(n) || !n || Math.abs(n) > 1e9) return alert(t("badAmount"));
    void post(u.id + "/tokens", { amount: n });
  }
  const waiting = data?.users.filter(u => !u.approved) ?? [];
  const s = data?.system, needle = q.trim().toLocaleLowerCase(lang);
  const rows = data?.users.filter(u => u.approved && (u.name + " " + u.email).toLocaleLowerCase(lang).includes(needle)) ?? [];
  return <div className="page"><header className="top"><Logo /><nav><PrefButtons /><Link className="btn" to="/sohbet">{t("toChat")}</Link></nav></header>
    <main className="admin"><h1>{t("admin")}</h1>{error && <p className="error" role="alert">{err(error)}</p>}
      {!!waiting.length && <section><h2>{t("waitingMembers")} ({num(waiting.length)})</h2><ul className="waiting">{waiting.map(u => <li key={u.id}><span>{u.name}<small>{u.email}</small><small>{time(u.created_at)}</small></span><button className="btn" onClick={() => { if (confirm(t("confirmReject").replace("{name}", u.name))) void post(u.id + "/reject"); }}>{t("reject")}</button><button className="btn primary" onClick={() => post(u.id + "/approve")}>{t("approve")}</button></li>)}</ul></section>}
      {s && <section><h2>{t("system")}</h2><dl className="stats">{([
        ["gpu", or(s.gpu.util, pct)], ["temp", or(s.gpu.temp, v => num(v) + " °C")], ["power", or(s.gpu.power, v => num(v) + " W")],
        ["vram", s.gpu.mem_used === null || s.gpu.mem_total === null ? t("unknown") : `${gb(s.gpu.mem_used)} / ${gb(s.gpu.mem_total)} GB`],
        ["speed", or(s.model.tokens_per_s, v => num(v) + " token/s")], ["requests", s.model.running === null ? t("unknown") : `${num(s.model.running)} / ${num(s.model.waiting ?? 0)}`],
        ["cpu", pct(s.cpu)], ["ram", `${gb(s.ram_used)} / ${gb(s.ram_total)} GB`], ["disk", `${gb(s.disk_used)} / ${gb(s.disk_total)} GB`],
      ] as const).map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}</dl></section>}
      {data && <section><div className="bar"><h2>{t("members")} ({num(data.users.length - waiting.length)})</h2><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} /></div>
        <div className="scroll"><table><thead><tr>{(["member", "balance", "load24", "total", "storage", "lastSeen", "state"] as const).map(k => <th key={k}>{t(k)}</th>)}<th /></tr></thead><tbody>{rows.map(u => <tr key={u.id}>
          <td>{u.name}<small>{u.email}</small></td>
          <td>{u.is_admin ? t("unlimited") : num(u.token_balance)}{!u.is_admin && <small><button className="text-btn" onClick={() => grant(u)}>{t("addTokens")}</button></small>}</td>
          <td>{num(u.tokens_24h)} token<small>{num(u.answers_24h)} {t("answers")}, {num(u.seconds_24h / 60, 1)} {lang === "tr" ? "dk" : "min"} {t("gen")}</small></td>
          <td>{num(u.tokens)} token<small>{num(u.answers)} {t("answers")}, {num(u.chats)} {t("chatsCount")}</small></td>
          <td>{size(u.storage)}</td><td>{time(u.last_seen)}</td>
          <td>{t(u.running ? "now" : u.is_admin ? "adminState" : u.active ? "activeState" : "blockedState")}</td>
          <td>{!u.is_admin && <button className="text-btn" onClick={() => toggle(u)}>{t(u.active ? "block" : "unblock")}</button>}</td>
        </tr>)}</tbody></table>{!rows.length && <p>{t("noMembers")}</p>}</div><p className="small">{t("adminPrivacy")}</p></section>}
    </main></div>;
}
