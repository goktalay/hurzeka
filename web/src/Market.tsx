import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, codeOf } from "./api";
import { usePrefs } from "./i18n";
import { Logo, PrefButtons } from "./main";
import { useCode, type Host } from "./Remote";
import { Segments } from "./UserMenu";

const tr = {
  title: "MCP Market", lead: "MCP sunucuları Hürzeka Code'a yeni yetenekler kazandırır: tarayıcı kullanmak, veritabanı sorgulamak, belgelerde aramak gibi. Buradaki sunucuların hepsi yayıncısının resmî MCP kayıt defterinde yayımladığı sürümlerdir. Kur'a basınca sunucu bilgisayarındaki Hürzeka Code'a eklenir ve yeni açtığın oturumlarda kullanılır.",
  back: "Sohbete dön", search: "Sunucu ara", all: "Tümü", dev: "Geliştirme", web: "Web ve arama", data: "Veri", docs: "Belgeler", cloud: "Bulut", other: "Diğer",
  noHost: "Kurmak için bilgisayarında Hürzeka Code uygulaması açık olmalı.", getApp: "Uygulamayı kur", computer: "Bilgisayar",
  install: "Kur", remove: "Kaldır", installed: "Kurulu", sent: "Gönderildi…", cancel: "Vazgeç", site: "Yayıncının sayfası", by: "Yayıncı",
  npx: "Node.js gerekir", uvx: "uv gerekir", http: "Uzak sunucu", tested: "Bağlantı sınandı",
  miss_npx: "Bu bilgisayarda Node.js (npx) bulunamadı. Sunucu kurulur, ama çalışması için nodejs.org adresinden Node.js kurman gerekir.",
  miss_uvx: "Bu bilgisayarda uv (uvx) bulunamadı. Sunucu kurulur, ama çalışması için docs.astral.sh/uv adresinden uv kurman gerekir.",
  secret: "Girdiğin anahtarlar yalnızca bilgisayarına iletilir ve orada saklanır; Hürzeka sunucusunda tutulmaz.",
  required: "zorunlu", empty: "Aramana uyan sunucu yok.", count: "{n} sunucu", removeAsk: "{n} bu bilgisayardan kaldırılsın mı?",
  runs: "Bu sunucular kendi bilgisayarında çalışır ve yayıncılarına aittir; Hürzeka bunları denetlemez. Bir aracı ilk kullanışta oturum senden onay ister.",
};
const en: typeof tr = {
  title: "MCP Market", lead: "MCP servers give Hürzeka Code new abilities such as driving a browser, querying a database or searching documentation. Every server here is a release its publisher listed in the official MCP registry. Press Install and the server is added to Hürzeka Code on your computer and used in sessions you start afterwards.",
  back: "Back to chat", search: "Search servers", all: "All", dev: "Development", web: "Web and search", data: "Data", docs: "Docs", cloud: "Cloud", other: "Other",
  noHost: "To install, the Hürzeka Code app must be open on your computer.", getApp: "Get the app", computer: "Computer",
  install: "Install", remove: "Remove", installed: "Installed", sent: "Sent…", cancel: "Cancel", site: "Publisher's page", by: "Publisher",
  npx: "Needs Node.js", uvx: "Needs uv", http: "Remote server", tested: "Connection tested",
  miss_npx: "Node.js (npx) was not found on this computer. The server will be added, but you need to install Node.js from nodejs.org for it to run.",
  miss_uvx: "uv (uvx) was not found on this computer. The server will be added, but you need to install uv from docs.astral.sh/uv for it to run.",
  secret: "Keys you enter are only passed to your computer and stored there; they are not kept on the Hürzeka server.",
  required: "required", empty: "No server matches your search.", count: "{n} servers", removeAsk: "Remove {n} from this computer?",
  runs: "These servers run on your own computer and belong to their publishers; Hürzeka does not vet them. A session asks for your approval the first time it uses a tool.",
};
type Input = { kind: "env" | "arg" | "header"; key: string; tr: string; en: string; required?: boolean; secret?: boolean; hint?: string };
type Item = { id: string; name: string; by: string; cat: string; tr: string; en: string; site: string; run: "npx" | "uvx" | "http"; inputs: Input[]; tested: boolean };
const CATS = ["all", "dev", "web", "data", "docs", "cloud", "other"] as const;
type Cat = (typeof CATS)[number];
const catOf = (c: string): Cat => (CATS as readonly string[]).includes(c) ? c as Cat : "other";

function Card({ x, c, host, lang, fail }: { x: Item; c: typeof tr; host?: Host; lang: string; fail(e: unknown): void }) {
  const has = !!host?.mcp?.includes(x.id), [open, setOpen] = useState(false), [sent, setSent] = useState<"" | "in" | "out">("");
  useEffect(() => { if ((sent === "in" && has) || (sent === "out" && !has)) setSent(""); }, [has, sent]);
  useEffect(() => { if (!sent) return; const t = window.setTimeout(() => setSent(""), 20_000); return () => clearTimeout(t); }, [sent]);
  const post = (body: object, kind: "in" | "out") => api(`/code/host/${host!.id}/mcp`, "POST", { id: x.id, ...body }).then(() => { setSent(kind); setOpen(false); }, fail);
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); void post({ values: Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v)])) }, "in"); };
  const missing = host && x.run !== "http" && !host.has?.includes(x.run);
  return <li className={"card mcp" + (has ? " has" : "")}>
    <header><h3>{x.name}</h3><span className="kind">{c[x.run]}</span></header>
    <p>{lang === "tr" ? x.tr : x.en}</p>
    <p className="small">{c.by}: {x.by}{x.site && <> · <a href={x.site} target="_blank" rel="noreferrer">{c.site}</a></>}{x.tested && <> · {c.tested}</>}</p>
    {open ? <form className="mcp-form" onSubmit={submit}>
      {x.inputs.map(i => <label key={i.key}>{lang === "tr" ? i.tr : i.en}{i.required && <small> ({c.required})</small>}<input name={i.key} type={i.secret ? "password" : "text"} required={i.required} placeholder={i.hint ?? (i.kind === "env" ? i.key : "")} autoComplete="off" spellCheck={false} maxLength={2000} /></label>)}
      {x.inputs.some(i => i.secret) && <p className="small">{c.secret}</p>}{missing && <p className="small warn">{c[("miss_" + x.run) as "miss_npx"]}</p>}
      <div className="acts"><button className="btn primary">{c.install}</button><button type="button" className="btn" onClick={() => setOpen(false)}>{c.cancel}</button></div></form>
      : <div className="acts">{sent ? <span className="small" role="status">{c.sent}</span> : has ? <><span className="ok-note">✓ {c.installed}</span><button className="btn" disabled={!host} onClick={() => { if (confirm(c.removeAsk.replace("{n}", x.name))) void post({ remove: true }, "out"); }}>{c.remove}</button></>
        : <button className="btn primary" disabled={!host} onClick={() => (x.inputs.length || missing ? setOpen(true) : void post({ values: {} }, "in"))}>{c.install}</button>}</div>}
  </li>;
}

export default function Market() {
  const { lang, err } = usePrefs(), c = lang === "tr" ? tr : en, code = useCode(true), hosts = code?.hosts ?? [];
  const [items, setItems] = useState<Item[]>(), [q, setQ] = useState(""), [cat, setCat] = useState<Cat>("all"), [hid, setHid] = useState(""), [error, setError] = useState("");
  const fail = (e: unknown) => setError(err(codeOf(e)));
  useEffect(() => { api<{ items: Item[] }>("/mcp/market").then(r => setItems(r.items), fail); }, []);
  const host = hosts.find(h => h.id === hid) ?? hosts[0];
  const shown = useMemo(() => { const k = q.trim().toLocaleLowerCase(lang); return (items ?? []).filter(x => (cat === "all" || catOf(x.cat) === cat) && (!k || [x.name, x.by, x.tr, x.en, x.id].some(v => v.toLocaleLowerCase(lang).includes(k)))); }, [items, q, cat, lang]);
  return <div className="codepage market">
    <header className="top"><Logo /><nav><PrefButtons /><Link className="btn" to="/sohbet#code">{c.back}</Link></nav></header>
    <main>
      <section><h1>{c.title}</h1><p>{c.lead}</p></section>
      {error && <p className="error" role="alert">{error}</p>}
      {code && !hosts.length && <p className="notice">{c.noHost} <Link to="/code">{c.getApp}</Link></p>}
      {hosts.length > 1 && <label className="mcp-host">{c.computer}<select value={host?.id} onChange={e => setHid(e.target.value)}>{hosts.map(h => <option key={h.id} value={h.id}>{h.name} · {h.os}</option>)}</select></label>}
      <div className="filters"><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={c.search} aria-label={c.search} /><Segments<Cat> label={c.title} value={cat} options={CATS.map(k => [k, c[k]])} onChange={setCat} /></div>
      {items && <p className="small" role="status">{c.count.replace("{n}", shown.length.toLocaleString(lang))}</p>}
      {items && (shown.length ? <ul className="cards mcps">{shown.map(x => <Card key={x.id} x={x} c={c} host={host} lang={lang} fail={fail} />)}</ul> : <p className="small">{c.empty}</p>)}
      <p className="small">{c.runs}</p>
    </main>
  </div>;
}
