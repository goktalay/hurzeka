import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, FEATURES, type Feature } from "./api";
import { usePrefs } from "./i18n";
import type { PlanList } from "./AdminPlans";
import { useAdmin } from "./adminText";
import { Icon, useData } from "./AdminPage";
import { BarChart } from "./Chart";
import { Avatar, Segments } from "./UserMenu";

type Base = { id: string; email: string; name: string; active: boolean; is_admin: boolean; approved: boolean; email_verified: boolean; token_balance: number; plan: string | null; avatar: number | null; renews_at: string | null; created_at: string; last_seen: string | null; running: number };
export type Row = Base & { plan_id: string | null; tokens: number; tokens_24h: number };
const stateOf = (u: Base) => !u.active ? "st_blocked" : !u.approved ? (u.email_verified ? "st_waiting" : "st_unverified") : u.running ? "st_now" : u.is_admin ? "st_admin" : "st_active";
export function State({ u }: { u: Base }) { const { a } = useAdmin(), s = stateOf(u); return <span className={"state " + s}>{a[s]}</span>; }

export function UserList() {
  const { a, err, lang, num, when } = useAdmin(), { data, error, fail, reload } = useData<Row[]>("/users", 15_000), [params, setParams] = useSearchParams(), [q, setQ] = useState("");
  const only = (params.get("durum") ?? "tumu") as "tumu" | "bekleyen" | "engelli", needle = q.trim().toLocaleLowerCase(lang);
  const rows = data?.filter(u => (only === "tumu" || (only === "bekleyen" ? !u.approved : !u.active)) && (u.name + " " + u.email).toLocaleLowerCase(lang).includes(needle));
  const act = async (u: Row, what: string) => { try { await api(`/admin/users/${u.id}/${what}`, "POST"); reload(); } catch (e) { fail(e); } };
  const wait = data?.filter(u => !u.approved).length ?? 0;
  return <><h1>{a.users}</h1>{error && <p className="error" role="alert">{err(error)}</p>}
    <div className="filters"><Segments label={a.users} value={only} options={[["tumu", a.all], ["bekleyen", a.waiting + (wait ? ` (${num(wait)})` : "")], ["engelli", a.blocked]]} onChange={v => setParams(v === "tumu" ? {} : { durum: v }, { replace: true })} /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={a.search} aria-label={a.search} /></div>
    {!rows ? !error && <p className="small">{a.loading}</p> : !rows.length ? <p className="small">{a.noUsers}</p> : <ul className="people">{rows.map(u => <li key={u.id}><Link to={"/yonetim/kullanicilar/" + u.id}>
      <Avatar user={u} small src={`/api/admin/users/${u.id}/avatar`} /><span className="id"><strong>{u.name}</strong><small>{u.email}</small></span><State u={u} />
      <span className="wide"><small>{a.plan}</small>{u.is_admin || !u.plan ? a.unlimited : u.plan}</span><span className="wide"><small>{a.tokens24}</small>{num(u.tokens_24h)}</span><span className="wide"><small>{a.lastSeen}</small>{when(u.last_seen)}</span></Link>
      {!u.approved && <span className="acts"><button className="btn" onClick={() => { if (confirm(`${u.name}: ${a.confirmReject}`)) void act(u, "reject"); }}>{a.reject}</button><button className="btn primary" onClick={() => act(u, "approve")}>{a.approve}</button></span>}</li>)}</ul>}</>;
}

type Log = { id: number; at: string; kind: string; detail: string; ip: string; device: string; actor: string | null };
type Detail = Base & { features: Partial<Record<Feature, boolean>>; lang: string; chats: number; files: number; storage: number; storage_limit: number; answers: number; tokens_in: number; tokens_out: number; seconds: number; daily: { day: string; tokens: number; answers: number }[]; recent: { at: string; prompt_tokens: number; completion_tokens: number; seconds: number }[]; sessions: { created_at: string; ip: string; device: string; expires_at: string }[]; logs: Log[] };
export const Box = ({ title, note, children, wide }: { title: string; note?: string; children: ReactNode; wide?: boolean }) => <section className={"box" + (wide ? " span" : "")}><h2>{title}</h2>{note && <p className="small">{note}</p>}{children}</section>;
export const Pairs = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="pairs">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

export function UserDetail() {
  const { id } = useParams(), nav = useNavigate(), { a, any, err, lang, num, bytes, when } = useAdmin(), { data: u, error, fail, setError, reload } = useData<Detail>("/users/" + id, 20_000), { data: pk } = useData<PlanList>("/plans"), { t } = usePrefs();
  const [done, setDone] = useState(""), [busy, setBusy] = useState(false), [shown, setShown] = useState(15), [table, setTable] = useState(false);
  async function act(what: string, body?: unknown, ok = "", ask = "") {
    if (ask && !confirm(`${u!.name}: ${ask}`)) return false;
    setBusy(true); setDone(""); setError(""); let good = true;
    try { await api(`/admin/users/${id}/${what}`, "POST", body); setDone(ok); if (what === "delete" || what === "reject") nav("/yonetim/kullanicilar", { replace: true }); else reload(); } catch (e) { fail(e); good = false; }
    setBusy(false); return good;
  }
  async function add(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const f = e.currentTarget, n = Number(new FormData(f).get("n")); if (n && await act("tokens", { amount: n })) f.reset(); }
  const back = <Link className="crumb" to="/yonetim/kullanicilar"><Icon d="M15 5l-7 7 7 7" />{a.users}</Link>;
  if (!u) return <>{back}{error ? <p className="error" role="alert">{err(error)}</p> : <p className="small">{a.loading}</p>}</>;
  const free = u.is_admin || !u.plan, day = (d: string) => new Date(d + "T12:00:00").toLocaleDateString(lang, { day: "numeric", month: "short" });
  const short = (v: number) => v.toLocaleString(lang, { notation: "compact", maximumFractionDigits: 1 });
  const detail = (l: Log) => l.kind === "plan" ? any(l.detail) : l.kind === "tokens" ? num(Number(l.detail)) : l.detail;
  return <>{back}<header className="person"><Avatar user={u} src={`/api/admin/users/${u.id}/avatar`} /><div><h1>{u.name}</h1><p>{u.email}</p></div><State u={u} />
    {!u.approved && <span className="acts"><button className="btn" disabled={busy} onClick={() => act("reject", undefined, "", a.confirmReject)}>{a.reject}</button><button className="btn primary" disabled={busy} onClick={() => act("approve")}>{a.approve}</button></span>}</header>
    {error && <p className="error" role="alert">{err(error)}</p>}{done && <p className="okmsg" role="status">{done}</p>}
    <div className="boxes">
      <Box title={a.summary}><Pairs rows={[[a.joined, when(u.created_at)], [a.lastSeen, when(u.last_seen)], [a.language, u.lang === "en" ? "English" : "Türkçe"], [a.chats, num(u.chats)], [a.files, num(u.files)], [a.storage, `${bytes(u.storage)} / ${bytes(u.storage_limit)}`]]} /></Box>
      <Box title={a.membership}>{u.is_admin ? <p className="small">{a.adminNote}</p> : <>
        <label>{a.plan}<select value={u.plan ?? ""} disabled={busy} onChange={e => void act("plan", { plan: e.target.value || null }, "", a.confirmPlan)}><option value="">{a.unlimited}</option>{pk?.plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        {free ? <p className="small">{a.freeNote}</p> : <><Pairs rows={[[a.balance, num(u.token_balance)], [a.renews, when(u.renews_at)]]} /><form className="inline" onSubmit={add}><label>{a.addTokens}<input name="n" type="number" step={1} min={-1e9} max={1e9} required inputMode="numeric" placeholder={a.addHint} /></label><button className="btn" disabled={busy}>{a.add}</button></form></>}</>}</Box>
      {!u.is_admin && pk && <Box title={a.features} note={a.featuresNote} wide><ul className="toggles">{FEATURES.map(f => { const own = u.features[f], base = (u.plan ? pk.plans.find(p => p.id === u.plan)?.features : pk.free)?.includes(f); return <li key={f}><span>{t(`f_${f}`)}</span><Segments<"plan" | "on" | "off"> label={t(`f_${f}`)} value={own === undefined ? "plan" : own ? "on" : "off"} options={[["plan", `${a.fromPlan}: ${(base ? a.on : a.off).toLocaleLowerCase(lang)}`], ["on", a.on], ["off", a.off]]} onChange={v => { const { [f]: _, ...rest } = u.features; void act("features", { features: v === "plan" ? rest : { ...rest, [f]: v === "on" } }); }} /></li>; })}</ul></Box>}
      <Box title={a.usage} wide><div className="sub"><Pairs rows={[[a.total, num(u.tokens_in + u.tokens_out)], [a.read, num(u.tokens_in)], [a.written, num(u.tokens_out)], [a.answers, num(u.answers)], [a.genTime, `${num(u.seconds / 60, 1)} ${a.minutes}`]]} />
        <div><div className="cap"><h3>{a.usage30}</h3><button className="text-btn" onClick={() => setTable(!table)}>{table ? a.asChart : a.asTable}</button></div>{table ? <div className="scroll short"><table className="data"><thead><tr><th>{a.dayCol}</th><th>Token</th><th>{a.answers}</th></tr></thead><tbody>{[...u.daily].reverse().map(d => <tr key={d.day}><td>{day(d.day)}</td><td>{num(d.tokens)}</td><td>{num(d.answers)}</td></tr>)}</tbody></table></div>
          : <BarChart label={`${a.usage}, ${a.usage30}`} rows={u.daily.map(d => ({ key: d.day, name: day(d.day), value: d.tokens, note: `${num(d.tokens)} token` }))} format={short} />}</div></div>
        {!!u.recent.length && <details><summary>{a.recent}</summary><div className="scroll short"><table className="data"><thead><tr><th>{a.time}</th><th>{a.read}</th><th>{a.written}</th><th>{a.genTime}</th></tr></thead><tbody>{u.recent.map(r => <tr key={r.at}><td>{when(r.at)}</td><td>{num(r.prompt_tokens)}</td><td>{num(r.completion_tokens)}</td><td>{num(r.seconds, 1)} {a.seconds}</td></tr>)}</tbody></table></div></details>}</Box>
      <Box title={a.logs} note={a.logsNote}>{!u.logs.length ? <p className="small">{a.noLogs}</p> : <><ol className="logs">{u.logs.slice(0, shown).map(l => <li key={l.id} className={l.kind === "login_failed" || l.kind === "filtered" || l.kind === "blocked" ? "warn" : ""}><strong>{any("l_" + l.kind)}{l.detail && `: ${detail(l)}`}</strong><small>{[when(l.at), l.device, l.ip, l.actor && a.by.replace("{n}", l.actor)].filter(Boolean).join(" · ")}</small></li>)}</ol>{u.logs.length > shown && <button className="btn" onClick={() => setShown(shown + 50)}>{a.more}</button>}</>}</Box>
      <div className="stack"><Box title={a.sessions}>{!u.sessions.length ? <p className="small">{a.noSessions}</p> : <><ul className="logs">{u.sessions.map(s => <li key={s.created_at}><strong>{s.device || a.unknownDevice}</strong><small>{[when(s.created_at), s.ip, a.until.replace("{d}", new Date(s.expires_at).toLocaleDateString(lang, { dateStyle: "medium" }))].filter(Boolean).join(" · ")}</small></li>)}</ul><button className="btn" disabled={busy} onClick={() => act("logout", undefined, "", a.confirmSessions)}>{a.closeSessions}</button></>}</Box>
        <Box title={a.account}><div className="buttons">{u.active && u.approved && <button className="btn" disabled={busy} onClick={() => act("reset-link", undefined, a.resetSent)}>{a.sendReset}</button>}
          {!u.is_admin && <button className="btn" disabled={busy} onClick={() => act("active", { active: !u.active }, "", u.active ? a.confirmBlock : "")}>{u.active ? a.block : a.unblock}</button>}</div>
          {!u.is_admin && <details><summary>{a.remove}</summary><form className="gone" onSubmit={e => { e.preventDefault(); void act("delete", { email: new FormData(e.currentTarget).get("email") }); }}><label>{a.removeNote.replace("{e}", u.email)}<input name="email" required autoComplete="off" autoCapitalize="none" /></label><button className="btn danger" disabled={busy}>{a.removeBtn}</button></form></details>}</Box></div>
    </div></>;
}
