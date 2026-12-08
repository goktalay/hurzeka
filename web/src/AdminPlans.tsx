import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { api, FEATURES, type Feature } from "./api";
import { useAdmin } from "./adminText";
import { Icon, useData } from "./AdminPage";
import { Box, State, type Row } from "./AdminUsers";
import { usePrefs } from "./i18n";
import { Avatar } from "./UserMenu";

type Period = "day" | "week" | "month" | "year";
type Plan = { id: string; name: string; period: Period; tokens: number; price: number; features: Feature[]; members: number };
export type PlanList = { plans: Plan[]; free: Feature[]; free_members: number };
const PERIODS: Period[] = ["day", "week", "month", "year"];

function Checks({ value, set }: { value: Feature[]; set(v: Feature[]): void }) {
  const { t } = usePrefs(), { a } = useAdmin();
  return <fieldset className="checks"><legend>{a.features}</legend>{FEATURES.map(f => <label key={f}><input type="checkbox" checked={value.includes(f)} onChange={e => set(FEATURES.filter(x => (x === f ? e.target.checked : value.includes(x))))} />{t(`f_${f}`)}</label>)}</fieldset>;
}
function Card({ plan, onDone, fail }: { plan: Plan; onDone(id: string | null): void; fail(e: unknown): void }) {
  const { a, num } = useAdmin(), [p, setP] = useState(plan), [busy, setBusy] = useState(false), [saved, setSaved] = useState(false), isNew = !plan.id;
  const set = (x: Partial<Plan>) => { setSaved(false); setP({ ...p, ...x }); }, form = ({ name, period, tokens, price, features }: Plan) => ({ name, period, tokens, price, features }), dirty = isNew || JSON.stringify(form(p)) !== JSON.stringify(form(plan));
  async function run(f: () => Promise<{ id?: string }>) { setBusy(true); fail(""); try { const r = await f(); setSaved(true); onDone(r.id ?? null); } catch (e) { fail(e); } setBusy(false); }
  return <Box title={plan.name || a.newPackage} note={isNew ? undefined : a.memberCount.replace("{n}", num(plan.members))}><form className="pkg" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(() => api<{ id?: string }>("/admin/plans" + (isNew ? "" : "/" + plan.id), "POST", form(p))); }}>
    <div className="fields"><label>{a.pkgName}<input value={p.name} required maxLength={40} onChange={e => set({ name: e.target.value })} /></label><label>{a.period}<select value={p.period} onChange={e => set({ period: e.target.value as Period })}>{PERIODS.map(x => <option key={x} value={x}>{a[`p_${x}`]}</option>)}</select></label>
      <label>{a.price}<input type="number" inputMode="decimal" required min={0} max={1e6} step={0.01} value={p.price} onChange={e => set({ price: Number(e.target.value) })} /></label><label>{a.tokensPer}<input type="number" inputMode="numeric" required min={1} max={1e10} step={1} value={p.tokens || ""} onChange={e => set({ tokens: Number(e.target.value) })} /></label></div>
    <Checks value={p.features} set={features => set({ features })} />
    <div className="buttons"><button className="btn primary" disabled={busy || !dirty}>{a.save}</button>{!isNew && !plan.members && <button type="button" className="btn danger" disabled={busy} onClick={() => { if (confirm(`${plan.name}: ${a.confirmDelPackage}`)) void run(() => api<{ id?: string }>("/admin/plans/" + plan.id, "DELETE")); }}>{a.delPackage}</button>}{saved && !dirty && <span className="small" role="status">{a.saved}</span>}</div></form></Box>;
}
function Free({ data, reload, fail }: { data: PlanList; reload(): void; fail(e: unknown): void }) {
  const { a, num } = useAdmin(), [free, setFree] = useState(data.free), [saved, setSaved] = useState(false);
  async function save() { fail(""); try { await api("/admin/plans/free", "POST", { features: free }); setSaved(true); reload(); } catch (e) { fail(e); } }
  return <Box title={a.freePackage} note={`${a.freePackageNote} ${a.memberCount.replace("{n}", num(data.free_members))}`}><Checks value={free} set={v => { setSaved(false); setFree(v); }} /><div className="buttons"><button className="btn primary" disabled={free.join() === data.free.join()} onClick={save}>{a.save}</button>{saved && <span className="small" role="status">{a.saved}</span>}</div></Box>;
}
function Members({ rows, title, left }: { rows?: Row[]; title: string; left: boolean }) {
  const { a, num, when } = useAdmin();
  return <Box title={rows ? `${title} (${num(rows.length)})` : title}>{!rows ? <p className="small">{a.loading}</p> : !rows.length ? <p className="small">{a.noPkgMembers}</p> : <ul className="people few">{rows.map(u => <li key={u.id}><Link to={"/yonetim/kullanicilar/" + u.id}>
    <Avatar user={u} small src={`/api/admin/users/${u.id}/avatar`} /><span className="id"><strong>{u.name}</strong><small>{u.email}</small></span><State u={u} />
    <span className="wide"><small>{left ? a.left : a.tokens24}</small>{num(left ? u.token_balance : u.tokens_24h)}</span><span className="wide"><small>{a.lastSeen}</small>{when(u.last_seen)}</span></Link></li>)}</ul>}</Box>;
}
/** Solda paketler, sağda seçilenin ayarları ve üyeleri. Telefonda önce liste, seçince detay görünür. */
export function Packages() {
  const { id } = useParams(), nav = useNavigate(), { a, err, num } = useAdmin(), { data, error, fail, setError, reload } = useData<PlanList>("/plans"), { data: users } = useData<Row[]>("/users", 30_000);
  const bad = (e: unknown) => (e ? fail(e) : setError("")), at = id ?? data?.plans[0]?.id ?? "paketsiz", plan = data?.plans.find(p => p.id === at), [fresh, setFresh] = useState("");
  useEffect(() => setError(""), [id]);
  useEffect(() => { if (plan && fresh === plan.id) setFresh(""); }, [plan, fresh]);
  const item = (key: string, name: string, note: string, n?: number) => <li key={key}><Link to={"/yonetim/paketler/" + key} aria-current={key === at ? "page" : undefined}><span><strong>{name}</strong><small>{note}</small></span>{n !== undefined && <span className="count">{a.memberCount.replace("{n}", num(n))}</span>}</Link></li>;
  if (data && id && !plan && id !== "paketsiz" && id !== "yeni" && id !== fresh) return <Navigate to="/yonetim/paketler" replace />;
  return <><h1>{a.packages}</h1>{error && <p className="error" role="alert">{err(error)}</p>}{!data ? !error && <p className="small">{a.loading}</p> : <div className={"split" + (id ? " picked" : "")}>
    <nav aria-label={a.packages}><Link className="btn primary" to="/yonetim/paketler/yeni">{a.newPackage}</Link><ul>
      {data.plans.map(p => item(p.id, p.name, `${p.price ? num(p.price, 2) + " ₺" : a.free} · ${a[`p_${p.period}`]}`, p.members))}{item("paketsiz", a.freeShort, a.unlimited, data.free_members)}</ul></nav>
    <div className="detail"><Link className="crumb" to="/yonetim/paketler"><Icon d="M15 5l-7 7 7 7" />{a.packages}</Link>
      {at === "yeni" ? <Card key="yeni" plan={{ id: "", name: "", period: "month", tokens: 1_000_000, price: 0, features: [...FEATURES], members: 0 }} onDone={x => { setFresh(x!); reload(); nav("/yonetim/paketler/" + x, { replace: true }); }} fail={bad} />
        : at === "paketsiz" ? <><Free data={data} reload={reload} fail={bad} /><Members title={a.freeMembers} rows={users?.filter(u => !u.plan_id && u.approved)} left={false} /></>
        : plan && <><Card key={plan.id} plan={plan} onDone={x => { reload(); if (!x) nav("/yonetim/paketler", { replace: true }); }} fail={bad} /><Members title={a.pkgMembers} rows={users?.filter(u => u.plan_id === plan.id)} left /></>}
      <p className="small">{a.packagesNote}</p></div></div>}</>;
}
