import { useEffect, useState, type FormEvent } from "react";
import { api, FEATURES, type Feature } from "./api";
import { useAdmin } from "./adminText";
import { useData } from "./AdminPage";
import { Box } from "./AdminUsers";
import { usePrefs } from "./i18n";

type Period = "day" | "week" | "month" | "year";
type Plan = { id: string; name: string; period: Period; tokens: number; price: number; features: Feature[]; members: number };
export type PlanList = { plans: Plan[]; free: Feature[]; free_members: number };
const PERIODS: Period[] = ["day", "week", "month", "year"];

function Checks({ value, set }: { value: Feature[]; set(v: Feature[]): void }) {
  const { t } = usePrefs(), { a } = useAdmin();
  return <fieldset className="checks"><legend>{a.features}</legend>{FEATURES.map(f => <label key={f}><input type="checkbox" checked={value.includes(f)} onChange={e => set(FEATURES.filter(x => (x === f ? e.target.checked : value.includes(x))))} />{t(`f_${f}`)}</label>)}</fieldset>;
}
function Card({ plan, onDone, fail }: { plan: Plan; onDone(): void; fail(e: unknown): void }) {
  const { a, num } = useAdmin(), [p, setP] = useState(plan), [busy, setBusy] = useState(false), [saved, setSaved] = useState(false), isNew = !plan.id;
  const set = (x: Partial<Plan>) => { setSaved(false); setP({ ...p, ...x }); }, form = ({ name, period, tokens, price, features }: Plan) => ({ name, period, tokens, price, features }), dirty = isNew || JSON.stringify(form(p)) !== JSON.stringify(form(plan));
  async function run(f: () => Promise<unknown>) { setBusy(true); fail(""); try { await f(); setSaved(true); onDone(); } catch (e) { fail(e); } setBusy(false); }
  return <Box title={plan.name || a.newPackage} note={isNew ? undefined : a.memberCount.replace("{n}", num(plan.members))}><form className="pkg" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(() => api("/admin/plans" + (isNew ? "" : "/" + plan.id), "POST", form(p))); }}>
    <div className="fields"><label>{a.pkgName}<input value={p.name} required maxLength={40} onChange={e => set({ name: e.target.value })} /></label><label>{a.period}<select value={p.period} onChange={e => set({ period: e.target.value as Period })}>{PERIODS.map(x => <option key={x} value={x}>{a[`p_${x}`]}</option>)}</select></label>
      <label>{a.price}<input type="number" inputMode="decimal" required min={0} max={1e6} step={0.01} value={p.price} onChange={e => set({ price: Number(e.target.value) })} /></label><label>{a.tokensPer}<input type="number" inputMode="numeric" required min={1} max={1e10} step={1} value={p.tokens || ""} onChange={e => set({ tokens: Number(e.target.value) })} /></label></div>
    <Checks value={p.features} set={features => set({ features })} />
    <div className="buttons"><button className="btn primary" disabled={busy || !dirty}>{a.save}</button>{!isNew && !plan.members && <button type="button" className="btn danger" disabled={busy} onClick={() => { if (confirm(`${plan.name}: ${a.confirmDelPackage}`)) void run(() => api("/admin/plans/" + plan.id, "DELETE")); }}>{a.delPackage}</button>}{saved && !dirty && <span className="small" role="status">{a.saved}</span>}</div></form></Box>;
}
export function Packages() {
  const { a, err, num } = useAdmin(), { data, error, fail, setError, reload } = useData<PlanList>("/plans"), [add, setAdd] = useState(false), [free, setFree] = useState<Feature[]>(), [saved, setSaved] = useState(false);
  useEffect(() => { if (data && !free) setFree(data.free); }, [data]);
  const bad = (e: unknown) => (e ? fail(e) : setError(""));
  async function saveFree() { bad(""); try { await api("/admin/plans/free", "POST", { features: free }); setSaved(true); reload(); } catch (e) { fail(e); } }
  return <><h1>{a.packages}</h1>{error && <p className="error" role="alert">{err(error)}</p>}<p className="small lead">{a.packagesNote}</p>{!data || !free ? !error && <p className="small">{a.loading}</p> : <>
    <div className="filters"><button className="btn primary" disabled={add} onClick={() => setAdd(true)}>{a.newPackage}</button></div>
    <div className="boxes">{add && <Card plan={{ id: "", name: "", period: "month", tokens: 1_000_000, price: 0, features: [...FEATURES], members: 0 }} onDone={() => { setAdd(false); reload(); }} fail={bad} />}{data.plans.map(p => <Card key={p.id} plan={p} onDone={reload} fail={bad} />)}
      <Box title={a.freePackage} note={`${a.freePackageNote} ${a.memberCount.replace("{n}", num(data.free_members))}`}><Checks value={free} set={v => { setSaved(false); setFree(v); }} /><div className="buttons"><button className="btn primary" disabled={free.join() === data.free.join()} onClick={saveFree}>{a.save}</button>{saved && <span className="small" role="status">{a.saved}</span>}</div></Box></div></>}</>;
}
