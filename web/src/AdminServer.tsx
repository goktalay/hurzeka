import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "./api";
import { useAdmin } from "./adminText";
import { Icon, useData } from "./AdminPage";
import { Segments } from "./UserMenu";
import { Box, Pairs } from "./AdminUsers";

type Conf = { registration_open: boolean; approval_required: boolean; default_plan: string | null; messages_per_hour: number; concurrent_per_user: number; user_storage_mb: number; max_tokens: number };
type Info = { settings: Conf; plans: { id: string; name: string }[]; services: { name: string; state: string; since: number | null; ok: boolean; ran: number | null; mem: number | null }[]; disks: { name: string; used: number; total: number }[]; database: number; model: string; context: number };
const NAMES: Record<string, "s_web" | "s_llm" | "s_stt" | "s_mail" | "s_tunnel" | "s_db" | "s_backup"> = { "hurzeka-web": "s_web", "hurzeka-llm": "s_llm", "hurzeka-stt": "s_stt", "hurzeka-mail": "s_mail", "hurzeka-tunnel": "s_tunnel", "postgresql@16-main": "s_db", "hurzeka-backup": "s_backup" };
const Meter = ({ label, value, text }: { label: string; value: number; text: string }) => <div className="meter"><span>{label}</span><span>{text}</span><progress value={value} max={1} aria-label={label} /></div>;

export function Server() {
  const { a, any, err, num, bytes, when } = useAdmin(), { data, error, fail, setError } = useData<Info>("/server", 20_000);
  const [form, setForm] = useState<Conf>(), [saved, setSaved] = useState(false), [busy, setBusy] = useState(false), base = useRef("");
  useEffect(() => { if (data && !form) { setForm(data.settings); base.current = JSON.stringify(data.settings); } }, [data]);
  const set = (p: Partial<Conf>) => { setSaved(false); setForm(f => ({ ...f!, ...p })); }, dirty = !!form && JSON.stringify(form) !== base.current;
  async function save(e: FormEvent) { e.preventDefault(); setBusy(true); setError(""); try { await api("/admin/server", "POST", form); base.current = JSON.stringify(form); setSaved(true); } catch (x) { fail(x); } setBusy(false); }
  const field = (k: "messages_per_hour" | "concurrent_per_user" | "user_storage_mb" | "max_tokens", label: string, min: number, max: number) => <label key={k}>{label}<input type="number" inputMode="numeric" required min={min} max={max} step={1} value={form![k] || ""} onChange={e => set({ [k]: Number(e.target.value) })} /></label>;
  const flip = (k: "registration_open" | "approval_required", label: string, note: string) => <div className="flip"><span>{label}<small>{note}</small></span><button type="button" className="switch" role="switch" aria-checked={form![k]} aria-label={label} onClick={() => set({ [k]: !form![k] })}><i /></button></div>;
  return <><h1>{a.server}</h1>{error && <p className="error" role="alert">{err(error)}</p>}{!form || !data ? !error && <p className="small">{a.loading}</p> : <>
    <form onSubmit={save}><div className="boxes">
      <Box title={a.signup}>{flip("registration_open", a.regOpen, a.regOpenNote)}{flip("approval_required", a.needApproval, a.needApprovalNote)}<label>{a.newPlan}<select value={form.default_plan ?? ""} onChange={e => set({ default_plan: e.target.value || null })}><option value="">{a.unlimited}</option>{data.plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></Box>
      <Box title={a.limits}><div className="fields">{field("messages_per_hour", a.perHour, 1, 2000)}{field("concurrent_per_user", a.concurrent, 1, 10)}{field("user_storage_mb", a.storageMb, 10, 100000)}{field("max_tokens", a.maxAnswer, 500, 20000)}</div></Box>
    </div><div className={"savebar" + (dirty ? " on" : "")}><button className="btn primary" disabled={busy || !dirty}>{a.save}</button><span role="status">{saved ? a.saved : dirty ? a.unsaved : ""}</span></div></form>
    <div className="boxes"><Box title={a.services}><ul className="services">{data.services.map(s => { const backup = s.name === "hurzeka-backup", good = backup ? s.ok && !!s.ran : s.state === "active", mid = s.state === "activating" || (backup && s.ok && !s.ran);
      return <li key={s.name}><i className={good ? "good" : mid ? "mid" : "bad"} aria-hidden="true" /><span><strong>{a[NAMES[s.name]]}</strong><small>{backup ? (!s.ok ? a.backupBad : s.ran ? a.lastBackup.replace("{d}", when(s.ran)) : a.backupNone) : [good ? a.up : mid ? a.starting : a.down, good && s.since && a.since.replace("{d}", when(s.since))].filter(Boolean).join(", ")}</small></span>{!backup && s.mem !== null && <span>{bytes(s.mem)}</span>}</li>; })}</ul></Box>
      <Box title={a.hardware}><Pairs rows={[[a.model, data.model], [a.context, num(data.context) + " token"], [a.database, bytes(data.database)]]} />{data.disks.map(d => <Meter key={d.name} label={any("d_" + d.name)} value={d.used / d.total} text={`${bytes(d.used)} / ${bytes(d.total)}`} />)}</Box></div></>}</>;
}

type Proc = { pid: number; name: string; user: string; cpu: number; mem: number; threads: number; since: number; unit: string };
type Procs = { cores: number[]; load: number[]; uptime: number; count: number; ram_used: number; ram_total: number; swap_used: number; swap_total: number; disk_read: number; disk_write: number; net_in: number; net_out: number; processes: Proc[] };
type Sort = "cpu" | "mem" | "threads" | "pid" | "name";
export function Processes() {
  const { a, err, lang, theme, num, pct, bytes } = useAdmin(), [stop, setStop] = useState(false), [q, setQ] = useState(""), [sort, setSort] = useState<Sort>("cpu");
  const { data: d, error } = useData<Procs>("/processes", stop ? 0 : 2500), [held, setHeld] = useState<Procs>();
  const v = stop ? held ?? d : d, needle = q.trim().toLocaleLowerCase(lang);
  const rows = v?.processes.filter(p => `${p.pid} ${p.name} ${p.user} ${p.unit}`.toLocaleLowerCase(lang).includes(needle)).sort((x, y) => sort === "name" ? x.name.localeCompare(y.name) : sort === "pid" ? x.pid - y.pid : y[sort] - x[sort]).slice(0, 100);
  const head = (k: Sort, label: string) => <th aria-sort={sort === k ? (k === "name" || k === "pid" ? "ascending" : "descending") : undefined}><button onClick={() => setSort(k)}>{label}{sort === k && <span aria-hidden="true">{k === "name" || k === "pid" ? " ↑" : " ↓"}</span>}</button></th>;
  const rate = (b: number) => bytes(b) + "/" + a.seconds;
  return <><h1>{a.processes}</h1>{error && <p className="error" role="alert">{err(error)}</p>}{!v || !rows ? !error && <p className="small">{a.loading}</p> : <>
    <div className="boxes"><Box title={a.cores} note={(theme === "dark" ? a.coresNote : a.coresNoteLight).replace("{n}", num(v.cores.length))}><div className="cores">{v.cores.map((c, i) => <i key={i} title={`CPU ${i}: ${pct(c)}`} style={{ "--v": `${Math.round(c)}%` } as React.CSSProperties} />)}</div></Box>
      <Box title={a.summary}><Meter label="CPU" value={v.cores.reduce((s, c) => s + c, 0) / v.cores.length / 100} text={pct(v.cores.reduce((s, c) => s + c, 0) / v.cores.length, 1)} /><Meter label={a.ram} value={v.ram_used / v.ram_total} text={`${bytes(v.ram_used)} / ${bytes(v.ram_total)}`} />{v.swap_total > 0 && <Meter label={a.swap} value={v.swap_used / v.swap_total} text={`${bytes(v.swap_used)} / ${bytes(v.swap_total)}`} />}
        <Pairs rows={[[a.load, v.load.map(x => num(x, 2)).join("  ")], [a.uptime, `${num(Math.floor(v.uptime / 86400))} ${a.days} ${num(Math.floor((v.uptime % 86400) / 3600))} ${a.hours}`], [a.diskIo, `${rate(v.disk_read)} / ${rate(v.disk_write)}`], [a.netIo, `${rate(v.net_in)} / ${rate(v.net_out)}`]]} /></Box></div>
    <div className="filters"><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={a.findProc} aria-label={a.findProc} /><button className="btn" aria-pressed={stop} onClick={() => { setHeld(d); setStop(!stop); }}>{stop ? a.resume : a.pause}</button></div>
    {!rows.length ? <p className="small">{a.noProc}</p> : <table className="data procs"><thead><tr>{head("pid", "PID")}{head("name", a.program)}<th className="w">{a.owner}</th>{head("threads", a.threads)}{head("mem", a.memory)}{head("cpu", "CPU")}</tr></thead><tbody>{rows.map(p => <tr key={p.pid}><td>{p.pid}</td><td><strong>{p.name}</strong>{p.unit && <small>{p.unit}</small>}</td><td className="w">{p.user}</td><td>{num(p.threads)}</td><td>{bytes(p.mem)}</td><td><span className="load" style={{ "--v": `${Math.min(100, p.cpu)}%` } as React.CSSProperties}>{pct(p.cpu, 1)}</span></td></tr>)}</tbody></table>}
    <p className="small">{a.procNote.replace("{n}", num(v.count))}</p></>}</>;
}

export function Cash() {
  const { a, err, num } = useAdmin(), { data, error } = useData<{ plans: { name: string; price: number; members: number }[]; free: number }>("/cash");
  return <><h1>{a.cash}</h1>{error && <p className="error" role="alert">{err(error)}</p>}<div className="boxes"><Box title={a.cashEmpty}><p>{a.cashBody}</p></Box>{data && <Box title={a.planSpread}><Pairs rows={[[a.unlimited, `${num(data.free)} ${a.people}`], ...data.plans.map((p): [string, string] => [p.price ? `${p.name} (${num(p.price, 2)} ₺)` : p.name, `${num(p.members)} ${a.people}`])]} /></Box>}</div></>;
}

type Topic = { name: string; level: "allow" | "confirm" | "block" };
export function Rules() {
  const { a, err } = useAdmin(), { data, error, fail, setError } = useData<{ topics: Topic[] }>("/rules");
  const [list, setList] = useState<Topic[]>(), [base, setBase] = useState(""), [saved, setSaved] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { if (data && !list) { setList(data.topics); setBase(JSON.stringify(data.topics)); } }, [data]);
  const put = (l: Topic[]) => { setSaved(false); setList(l); }, dirty = !!list && JSON.stringify(list) !== base;
  async function save(e: FormEvent) { e.preventDefault(); setBusy(true); setError(""); try { await api("/admin/rules", "POST", { topics: list }); setBase(JSON.stringify(list)); setSaved(true); } catch (x) { fail(x); } setBusy(false); }
  return <><h1>{a.rules}</h1>{error && <p className="error" role="alert">{err(error)}</p>}
    <Box title={a.rulesLocked} note={a.rulesLockedNote}><ul className="locked">{[a.lock1, a.lock2, a.lock3, a.lock4].map(x => <li key={x}>{x}</li>)}</ul></Box>
    {!list ? !error && <p className="small">{a.loading}</p> : <form onSubmit={save}><Box title={a.topics} note={a.topicsNote}>
      <ul className="topics">{list.map((x, i) => <li key={i}><input value={x.name} required minLength={3} maxLength={200} placeholder={a.topicHint} aria-label={a.topic} onChange={e => put(list.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
        <Segments<Topic["level"]> label={x.name || a.topic} value={x.level} options={[["allow", a.lv_allow], ["confirm", a.lv_confirm], ["block", a.lv_block]]} onChange={level => put(list.map((y, j) => (j === i ? { ...y, level } : y)))} />
        <button type="button" className="icon-btn" aria-label={`${a.delTopic}: ${x.name}`} title={a.delTopic} onClick={() => put(list.filter((_, j) => j !== i))}><Icon d="M6 6l12 12M18 6 6 18" /></button></li>)}</ul>
      {list.length < 40 && <button type="button" className="btn" onClick={() => put([...list, { name: "", level: "confirm" }])}>{a.addTopic}</button>}</Box>
      <div className={"savebar" + (dirty ? " on" : "")}><button className="btn primary" disabled={busy || !dirty}>{a.save}</button><span role="status">{saved ? a.saved : dirty ? a.unsaved : ""}</span></div></form>}</>;
}
