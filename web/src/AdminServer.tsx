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
      <Box title={a.limits}><div className="fields">{field("messages_per_hour", a.perHour, 1, 2000)}{field("concurrent_per_user", a.concurrent, 1, 10)}{field("user_storage_mb", a.storageMb, 10, 100000)}{field("max_tokens", a.maxAnswer, 0, 90000)}</div></Box>
    </div><div className={"savebar" + (dirty ? " on" : "")}><button className="btn primary" disabled={busy || !dirty}>{a.save}</button><span role="status">{saved ? a.saved : dirty ? a.unsaved : ""}</span></div></form>
    <div className="boxes"><Box title={a.services}><ul className="services">{data.services.map(s => { const backup = s.name === "hurzeka-backup", good = backup ? s.ok && !!s.ran : s.state === "active", mid = s.state === "activating" || (backup && s.ok && !s.ran);
      return <li key={s.name}><i className={good ? "good" : mid ? "mid" : "bad"} aria-hidden="true" /><span><strong>{a[NAMES[s.name]]}</strong><small>{backup ? (!s.ok ? a.backupBad : s.ran ? a.lastBackup.replace("{d}", when(s.ran)) : a.backupNone) : [good ? a.up : mid ? a.starting : a.down, good && s.since && a.since.replace("{d}", when(s.since))].filter(Boolean).join(", ")}</small></span>{!backup && s.mem !== null && <span>{bytes(s.mem)}</span>}</li>; })}</ul></Box>
      <AppsEditor />
      <Box title={a.hardware}><Pairs rows={[[a.model, data.model], [a.context, num(data.context) + " token"], [a.database, bytes(data.database)]]} />{data.disks.map(d => <Meter key={d.name} label={any("d_" + d.name)} value={d.used / d.total} text={`${bytes(d.used)} / ${bytes(d.total)}`} />)}</Box></div></>}</>;
}

type Proc = { pid: number; name: string; user: string; cpu: number; mem: number; threads: number; since: number; unit: string };
const APPS_SAMPLE = `[
  {
    "id": "ornek",
    "name": "Örnek Uygulama",
    "tr": "Kısa Türkçe açıklama",
    "en": "Short English description",
    "version": "1.0.0",
    "site": "https://ornek.com",
    "windows": { "url": "https://ornek.com/indir/kurulum.exe", "sha256": "64 haneli sha256 özeti", "args": [] },
    "linux": null
  }
]`;
/** Ayarlar > Uygulamalar'da görünen "Diğer uygulamalar" listesi. İndirme adresi https olmalı, özet dosyanın SHA-256 özetidir. */
export function AppsEditor() {
  const { lang } = useAdmin(), [text, setText] = useState<string>(), [note, setNote] = useState("");
  const T = lang === "tr" ? { title: "Diğer uygulamalar", lead: "Üyelerin Ayarlar > Uygulamalar bölümünde gördüğü liste (JSON). Her uygulama için ad, açıklama, sürüm ve sistem başına indirme adresi ile SHA-256 özeti verilir; masaüstü uygulaması dosyayı bu özetle doğrulamadan kurmaz.", save: "Kaydet", saved: "Kaydedildi.", bad: "Liste kaydedilemedi: biçim hatalı.", sample: "Örnek" }
    : { title: "Other apps", lead: "The list members see under Settings > Apps (JSON). Each app has a name, description, version and, per system, a download URL with its SHA-256 checksum; the desktop app refuses to install a file that does not match.", save: "Save", saved: "Saved.", bad: "The list could not be saved: invalid format.", sample: "Example" };
  useEffect(() => { api<{ apps: unknown[] }>("/admin/apps").then(r => setText(JSON.stringify(r.apps, null, 2)), () => setText("[]")); }, []);
  async function save() { setNote(""); try { await api("/admin/apps", "POST", { apps: JSON.parse(text ?? "[]") }); setNote(T.saved); } catch { setNote(T.bad); } }
  return <Box title={T.title}><p className="small">{T.lead}</p>{text !== undefined && <div className="stack"><textarea rows={10} spellCheck={false} value={text} onChange={e => setText(e.target.value)} aria-label={T.title} style={{ fontFamily: "ui-monospace,Menlo,Consolas,monospace", fontSize: ".88rem" }} />
    <details><summary>{T.sample}</summary><pre>{APPS_SAMPLE}</pre></details><div className="row"><span role="status" className="small">{note}</span><button type="button" className="btn primary" onClick={save}>{T.save}</button></div></div>}</Box>;
}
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

type CashConf = { monthly_cost_usd: number; profit_multiple: number; expected_monthly_tokens: number };
type CashData = { settings: CashConf; target: number; price: number; tokens: number; members: { id: string; name: string; email: string; plan: string | null; tokens: number; answers: number }[]; days: { day: string; tokens: number }[]; plans: { name: string; price: number; members: number }[]; free: number };
/** Harcanan token ücretli olsaydı ne gelirdi: birim fiyat maliyet ve kâr hedefinden hesaplanır. */
export function Cash() {
  const { a, err, lang, num } = useAdmin(), { data, error, fail, setError, reload } = useData<CashData>("/cash", 30_000);
  const [form, setForm] = useState<CashConf>(), [busy, setBusy] = useState(false), [saved, setSaved] = useState(false), base = useRef("");
  useEffect(() => { if (data && !form) { setForm(data.settings); base.current = JSON.stringify(data.settings); } }, [data]);
  const usd = (v: number, digits = 2) => v.toLocaleString(lang, { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits });
  const dirty = !!form && JSON.stringify(form) !== base.current, set = (p: Partial<CashConf>) => { setSaved(false); setForm(f => ({ ...f!, ...p })); };
  async function save(e: FormEvent) { e.preventDefault(); setBusy(true); setError(""); try { await api("/admin/cash", "POST", form); base.current = JSON.stringify(form); setSaved(true); reload(); } catch (x) { fail(x); } setBusy(false); }
  if (!data || !form) return <><h1>{a.cash}</h1>{error ? <p className="error" role="alert">{err(error)}</p> : <p className="small">{a.loading}</p>}</>;
  const cost = data.settings.monthly_cost_usd, earned = data.tokens / 1e6 * data.price, profit = earned - cost, top = Math.max(1, ...data.days.map(d => d.tokens));
  const need = data.tokens ? data.target / (data.tokens / 1e6) : null, pay = (t: number) => usd(t / 1e6 * data.price);
  return <><h1>{a.cash}</h1>{error && <p className="error" role="alert">{err(error)}</p>}<p className="small">{a.cashIntro}</p>
    <dl className="counts cash">
      <div><dt>{a.wouldEarn}</dt><dd>{usd(earned)}</dd><small>{a.last30}</small></div>
      <div><dt>{a.target}</dt><dd>{usd(data.target, 0)}</dd><small>{a.targetNote.replace("{c}", usd(cost, 0)).replace("{p}", usd(data.target - cost, 0))}</small></div>
      <div className={profit < 0 ? "bad" : "good"}><dt>{profit < 0 ? a.loss : a.profit}</dt><dd>{usd(Math.abs(profit))}</dd><small>{a.afterCost}</small></div>
      <div><dt>{a.unitPrice}</dt><dd>{usd(data.price, data.price < 1 ? 4 : 2)}</dd><small>{a.perMillion}</small></div>
    </dl>
    <Meter label={a.toTarget} value={Math.min(1, earned / (data.target || 1))} text={(earned / (data.target || 1)).toLocaleString(lang, { style: "percent", maximumFractionDigits: 1 })} />
    <div className="boxes">
      <Box title={a.days30} note={`${num(data.tokens)} token`}><div className="bars" role="img" aria-label={a.days30}>{data.days.map(d => <i key={d.day} title={`${new Date(d.day).toLocaleDateString(lang, { day: "numeric", month: "short" })}: ${num(d.tokens)} token, ${pay(d.tokens)}`} style={{ "--v": `${Math.round(d.tokens / top * 100)}%` } as React.CSSProperties} />)}</div>
        <Pairs rows={[[a.usedTokens, num(data.tokens)], [a.needPrice, need === null ? a.none : `${usd(need, need < 1 ? 4 : 2)} / ${a.million}`]]} /><p className="small">{a.needNote}</p></Box>
      <form onSubmit={save}><Box title={a.pricing} note={a.pricingNote}><div className="fields">
        <label>{a.costUsd}<input type="number" inputMode="decimal" required min={0} step="any" value={form.monthly_cost_usd} onChange={e => set({ monthly_cost_usd: Number(e.target.value) })} /></label>
        <label>{a.profitX}<input type="number" inputMode="decimal" required min={0} max={100} step="any" value={form.profit_multiple} onChange={e => set({ profit_multiple: Number(e.target.value) })} /></label>
        <label>{a.expectedM}<input type="number" inputMode="numeric" required min={1} step={1} value={Math.round(form.expected_monthly_tokens / 1e6)} onChange={e => set({ expected_monthly_tokens: Math.round(Number(e.target.value) * 1e6) })} /></label></div>
        <div className={"savebar" + (dirty ? " on" : "")}><button className="btn primary" disabled={busy || !dirty}>{a.save}</button><span role="status">{saved ? a.saved : dirty ? a.unsaved : ""}</span></div></Box></form>
    </div>
    <h2>{a.byMember}</h2>{!data.members.length ? <p className="small">{a.noUsage}</p> : <div className="scroll"><table className="data"><thead><tr><th>{a.members}</th><th className="w">{a.plan}</th><th>{a.answers}</th><th>Token</th><th>{a.wouldPay}</th></tr></thead>
      <tbody>{data.members.map(m => <tr key={m.id}><td className="who"><strong>{m.name}</strong><small>{m.email}</small></td><td className="w">{m.plan ?? a.unlimited}</td><td>{num(m.answers)}</td><td>{num(m.tokens)}</td><td><strong>{pay(m.tokens)}</strong></td></tr>)}</tbody></table></div>}
    <div className="boxes"><Box title={a.planSpread}><Pairs rows={[[a.unlimited, `${num(data.free)} ${a.people}`], ...data.plans.map((p): [string, string] => [p.price ? `${p.name} (${num(p.price, 2)} ₺)` : p.name, `${num(p.members)} ${a.people}`])]} /></Box><Box title={a.cashEmpty}><p>{a.cashBody}</p></Box></div></>;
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
