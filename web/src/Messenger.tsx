import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, codeOf } from "./api";
import { usePrefs } from "./i18n";
import { useCode } from "./Remote";
import TalkWindow from "./TalkWindow";
import { Av, Icon, X, beep, bytes, en, fileLabel, pushOff, pushOn, pushState, pushSync, tr, type Chat, type Ev, type Msg, type Summary, type TalkPrefs } from "./talk";

export { openTalk } from "./talk";
type Starred = { kind: Chat["kind"]; chat: string; msg: Msg };
const toChat = (s: unknown): Chat | undefined => { const m = /^([dgc]):([0-9a-f-]{36})$/.exec(typeof s === "string" ? s : ""); return m ? { kind: m[1] as Chat["kind"], id: m[2] } : undefined; };

/** Alt çubuk ve mesajlaşma: yazılım bilgileri, çevrimiçi ekip arkadaşları, Mesajlar paneli ve sağ altta açılan sohbet penceresi. */
export default function Messenger() {
  const { lang } = usePrefs(), c = lang === "tr" ? tr : en;
  const [sum, setSum] = useState<Summary>(), [live, setLive] = useState(false), [panel, setPanel] = useState<"" | "list" | "new" | "starred" | "prefs">(""), [chat, setChat] = useState<Chat>(), [pop, setPop] = useState<"" | "hover" | "pin">(""), [about, setAbout] = useState(false), [q, setQ] = useState(""), [flash, setFlash] = useState<{ text: string; chat?: Chat }>(), [mute, setMute] = useState(() => localStorage.getItem("hz-talk-mute") === "1"), [size, setSize] = useState(0);
  const [gname, setGname] = useState(""), [gsel, setGsel] = useState<string[]>([]), [stars, setStars] = useState<Starred[]>(), [push, setPush] = useState<"on" | "off" | "denied" | "none">("none"), [error, setError] = useState("");
  const ws = useRef<WebSocket | undefined>(undefined), bus = useRef(new Set<(e: Ev) => void>()).current, open = useRef<Chat | undefined>(undefined), quiet = useRef(false), names = useRef(new Map<string, string>()), meId = useRef(""), code = useCode(about);
  open.current = chat; quiet.current = mute || !!sum?.prefs.dnd;
  const load = () => api<Summary>("/talk").then(s => { setSum(s); meId.current = s.me; s.people.forEach(p => names.current.set(p.id, p.name)); }, () => {});
  useEffect(() => {
    let on = true, timer = 0, ping = 0, wait = 1500, reload = 0;
    const later = () => { clearTimeout(reload); reload = window.setTimeout(load, 200); }, words = () => document.documentElement.lang === "en" ? en : tr;
    const connect = () => {
      const s = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/ws`); ws.current = s;
      s.onopen = () => { wait = 1500; setLive(true); void load(); ping = window.setInterval(() => s.readyState === 1 && s.send('{"type":"ping"}'), 30_000); };
      s.onclose = () => { clearInterval(ping); setLive(false); if (on) { timer = window.setTimeout(connect, wait); wait = Math.min(wait * 2, 15_000); } };
      s.onmessage = m => {
        let e: Ev; try { e = JSON.parse(m.data); } catch { return; }
        bus.forEach(f => f(e));
        if (e.type === "presence") {
          setSum(x => x && { ...x, people: x.people.map(p => p.id === e.user ? { ...p, online: !!e.online, seen: e.seen === undefined ? p.seen : e.seen } : p), online: x.people.filter(p => p.id === e.user ? e.online : p.online).length }); later();
          if (names.current.has(e.user!) && !quiet.current) { beep(e.online ? [660, 880] : [520, 390]); if (e.online) setFlash({ text: words().cameOn.replace("{n}", names.current.get(e.user!)!), chat: { kind: "d", id: e.user! } }); }
        } else if (e.type === "msg" && e.msg && e.kind) {
          later(); const at: Chat = e.kind === "d" ? { kind: "d", id: e.msg.from } : { kind: e.kind, id: e.msg.room! }, here = open.current && open.current.kind === at.kind && open.current.id === at.id && !document.hidden;
          if (e.msg.from !== meId.current && !here && !quiet.current) {
            const text = e.msg.body || fileLabel(words(), e.msg.file?.kind, e.msg.file?.name); beep([880, 1175]); setFlash({ text: `${e.msg.name}: ${text.slice(0, 80)}`, chat: at });
            if (document.hidden && "Notification" in window && Notification.permission === "granted") try { new Notification(e.msg.name, { body: text.slice(0, 140), tag: "hz-" + at.id }); } catch { /* bildirim gösterilemedi */ }
          }
        } else if (["update", "seen", "hidden", "rooms"].includes(e.type)) later();
      };
    };
    connect(); const seen = () => { if (!document.hidden) void load(); }; document.addEventListener("visibilitychange", seen);
    const show = (d?: Chat) => { if (d) { setChat(d); setPanel(""); } }, ask = (e: Event) => show((e as CustomEvent<Chat>).detail), sw = (e: MessageEvent) => show(toChat(e.data?.talk)); addEventListener("hz-talk", ask); navigator.serviceWorker?.addEventListener("message", sw);
    const url = new URL(location.href), first = toChat(url.searchParams.get("talk")); if (first) { show(first); url.searchParams.delete("talk"); history.replaceState(history.state, "", url); } // bildirime tıklanarak gelindi
    void pushSync().then(pushState).then(setPush);
    return () => { on = false; clearTimeout(timer); clearTimeout(reload); clearInterval(ping); ws.current?.close(); document.removeEventListener("visibilitychange", seen); removeEventListener("hz-talk", ask); navigator.serviceWorker?.removeEventListener("message", sw); };
  }, []);
  useEffect(() => { document.documentElement.classList.add("has-foot"); return () => document.documentElement.classList.remove("has-foot"); }, []);
  useEffect(() => { const t = window.setTimeout(() => { try { setSize((performance.getEntriesByType("navigation") as PerformanceResourceTiming[]).concat(performance.getEntriesByType("resource") as PerformanceResourceTiming[]).reduce((a, e) => a + (e.transferSize || 0), 0)); } catch { /* ölçülemedi */ } }, 2500); return () => clearTimeout(t); }, []);
  useEffect(() => { if (!flash) return; const t = window.setTimeout(() => setFlash(undefined), 5000); return () => clearTimeout(t); }, [flash]);
  useEffect(() => { if (!pop && !about) return; const out = (e: MouseEvent) => { if (!(e.target as Element).closest(".sb-pop,.statusbar,.foot-about,.foot-brand")) { setPop(""); setAbout(false); } }, key = (e: KeyboardEvent) => { if (e.key === "Escape") { setPop(""); setAbout(false); } }; addEventListener("pointerdown", out); addEventListener("keydown", key); return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", key); }; }, [pop, about]);
  useEffect(() => { setError(""); if (panel === "starred") { setStars(undefined); api<{ messages: Starred[] }>("/talk/starred").then(r => setStars(r.messages), () => setStars([])); } if (panel === "prefs") void pushState().then(setPush); if (panel === "new") { setGname(""); setGsel([]); } }, [panel]);
  const rows = useMemo(() => {
    if (!sum) return []; const k = q.trim().toLocaleLowerCase(lang);
    return [...[...sum.teams, ...sum.groups].map(g => ({ kind: g.kind as Chat["kind"], id: g.id, name: g.name, avatar: null as number | null, online: false, unread: g.unread, last: g.last, note: g.kind === "g" ? c.team : c.group })), ...sum.people.map(p => ({ kind: "d" as Chat["kind"], id: p.id, name: p.name, avatar: p.avatar, online: p.online, unread: p.unread, last: p.last, note: p.teams.join(", ") }))]
      .filter(r => !k || r.name.toLocaleLowerCase(lang).includes(k)).sort((a, b) => Number(!!b.unread) - Number(!!a.unread) || (b.last?.at ?? 0) - (a.last?.at ?? 0) || Number(b.online) - Number(a.online) || a.name.localeCompare(b.name, lang));
  }, [sum, q, lang]);
  const unread = rows.filter(r => r.unread).length, start = (x: Chat) => { setChat(x); setPanel(""); setPop(""); setFlash(undefined); if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission().catch(() => {}); };
  const when = (at: number) => { const d = new Date(at * 1000); return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString(lang, { day: "numeric", month: "short" }); };
  const kb = size ? bytes(size, lang) : "", onlineList = sum?.people.filter(p => p.online) ?? [], title = (s: Starred) => s.kind === "d" ? sum?.people.find(p => p.id === s.chat)?.name ?? "" : [...(sum?.teams ?? []), ...(sum?.groups ?? [])].find(g => g.id === s.chat)?.name ?? "";
  const setPref = (k: keyof TalkPrefs, v: boolean) => { if (!sum) return; const prefs = { ...sum.prefs, [k]: v }; setSum({ ...sum, prefs }); api("/talk/prefs", "PUT", prefs).then(load, x => { setError(codeOf(x)); void load(); }); };
  const setPushOn = (v: boolean) => { setError(""); void (v ? pushOn(sum!.push_key!) : pushOff()).catch(() => {}).then(pushState).then(setPush); };
  async function create() { try { const r = await api<{ id: string }>("/talk/groups", "POST", { name: gname.trim(), members: gsel }); await load(); start({ kind: "c", id: r.id }); } catch (x) { setError(codeOf(x)); } }
  const flip = (on: boolean, set: (v: boolean) => void, label: string, note: string, off = false) => <li key={label}><label className="tk-switch"><span><strong>{label}</strong><small>{note}</small></span><input type="checkbox" role="switch" checked={on} disabled={off} onChange={e => set(e.target.checked)} /></label></li>;
  const head = (text: string) => <header><button className="tk-btn" onClick={() => setPanel("list")} aria-label={c.back} title={c.back}><Icon d="M15 5l-7 7 7 7" /></button><strong>{text}</strong><button className="tk-btn" onClick={() => setPanel("")} aria-label={c.close} title={c.close}><Icon d={X} /></button></header>;
  return <>
    {flash && <button className="tk-flash" onClick={() => flash.chat && start(flash.chat)}>{flash.text}</button>}
    {about && <div className="foot-about" role="dialog" aria-label={c.about}><h3>{c.about}</h3><dl><div><dt>{c.version}</dt><dd>{sum?.version || "—"}</dd></div><div><dt>{c.conn}</dt><dd>{live ? c.on : c.off}</dd></div><div><dt>{c.page}</dt><dd title={c.pageNote}>{kb || "—"}</dd></div><div><dt>{c.code}</dt><dd>{code?.hosts.length ? c.codeOn.replace("{n}", String(code.hosts.length)) : c.codeOff}</dd></div></dl><p><Link to="/gizlilik">{c.privacy}</Link> · <Link to="/sartlar">{c.terms}</Link> · <Link to="/kvkk">KVKK</Link></p></div>}
    {pop && <div className="sb-pop" role="dialog" aria-label={c.activeTitle} onMouseLeave={() => pop === "hover" && setPop("")}><header><strong>{c.activeTitle}</strong><button className="tk-btn" onClick={() => setPop("")} aria-label={c.close}><Icon d={X} /></button></header>
      <p>{onlineList.length ? c.activeSub.replace("{n}", String(onlineList.length + (sum?.prefs.hide_online ? 0 : 1))) : c.activeNone}</p>
      <ul>{sum && <li><span className="row"><Av id={sum.me} name={sum.name} avatar={sum.avatar} online={!sum.prefs.hide_online} /><span><strong>{sum.name} <em>{c.you}</em></strong><small>{sum.prefs.hide_online ? c.pHide : c.now}</small></span></span></li>}{onlineList.map(p => <li key={p.id}><button className="row" onClick={() => start({ kind: "d", id: p.id })}><Av id={p.id} name={p.name} avatar={p.avatar} online /><span><strong>{p.name}</strong><small>{p.teams.join(", ")} · {p.dnd ? c.dndNow : c.now}</small></span><i aria-hidden="true">💬</i></button></li>)}</ul></div>}
    {panel && !chat && sum && <section className="chat-panel" role="dialog" aria-label={c.messages} onKeyDown={e => { if (e.key === "Escape") setPanel(panel === "list" ? "" : "list"); }}>
      {panel === "list" && <><header><strong>{c.messages}</strong>
        {!!sum.people.length && <button className="tk-btn" onClick={() => setPanel("new")} aria-label={c.newGroup} title={c.newGroup}><Icon d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M3.500 19a5.500 5.500 0 0 1 11 0M18 8v6M15 11h6" /></button>}
        <button className="tk-btn" onClick={() => setPanel("starred")} aria-label={c.starred} title={c.starred}><Icon d="M12 4l2.400 5 5.600.700-4.100 3.800 1.100 5.500-5-2.800-5 2.800 1.100-5.500L4 9.700 9.600 9z" /></button>
        <button className="tk-btn" onClick={() => setPanel("prefs")} aria-label={c.prefs} title={c.prefs}><Icon d="M5 7h9M18 7h1M5 12h2M11 12h8M5 17h9M18 17h1M16 5v4M9 10v4M16 15v4" /></button>
        <button className="tk-btn" onClick={() => setPanel("")} aria-label={c.close} title={c.close}><Icon d={X} /></button></header>
        {!!(sum.people.length + sum.teams.length + sum.groups.length) && <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={c.search} aria-label={c.search} />}
        <ul>{!(sum.people.length + sum.teams.length + sum.groups.length) ? <li className="tk-note">{c.none} <Link to="/ekip" onClick={() => setPanel("")}>{c.teamPage}</Link></li> : !rows.length ? <li className="tk-note">{c.noHit}</li> : rows.map(r => <li key={r.kind + r.id}><button className="row" onClick={() => start({ kind: r.kind, id: r.id })}><Av id={r.id} name={r.name} avatar={r.avatar} online={r.online} group={r.kind !== "d"} />
          <span><strong>{r.name}</strong><small>{r.last ? (r.last.me ? c.me + ": " : r.kind !== "d" && r.last.name ? r.last.name + ": " : "") + (r.last.deleted ? c.deleted : r.last.body || fileLabel(c, r.last.file, "")) : r.note || c.noTalk}</small></span>
          <span className="side">{r.last && <time>{when(r.last.at)}</time>}{r.unread > 0 && <b className="badge">{r.unread > 99 ? "99+" : r.unread}</b>}</span></button></li>)}</ul></>}
      {panel === "new" && <>{head(c.newGroup)}<input value={gname} maxLength={60} onChange={e => setGname(e.target.value)} placeholder={c.groupName} aria-label={c.groupName} autoFocus />
        <ul><li><h4>{c.pick}</h4></li>{sum.people.map(p => <li key={p.id}><label className="row"><input type="checkbox" checked={gsel.includes(p.id)} onChange={() => setGsel(gsel.includes(p.id) ? gsel.filter(x => x !== p.id) : [...gsel, p.id])} /><Av id={p.id} name={p.name} avatar={p.avatar} online={p.online} /><span><strong>{p.name}</strong><small>{p.teams.join(", ")}</small></span></label></li>)}</ul>
        {error && <p className="tk-error" role="alert">{error === "talk_full" ? c.full : c.failed}</p>}<footer><button className="btn primary" disabled={!gname.trim() || !gsel.length} onClick={() => void create()}>{c.create}</button></footer></>}
      {panel === "starred" && <>{head(c.starred)}<ul>{stars && !stars.length && <li className="tk-note">{c.noStar}</li>}{stars?.map(s => <li key={s.kind + s.msg.id}><button className="row" onClick={() => start({ kind: s.kind, id: s.chat })}><span className="tk-staricon" aria-hidden="true">★</span>
        <span><strong>{s.msg.from === sum.me ? c.me : s.msg.name}{s.kind !== "d" || s.msg.from === sum.me ? " · " + title(s) : ""}</strong><small>{s.msg.body || fileLabel(c, s.msg.file?.kind, s.msg.file?.name)}</small></span><span className="side"><time>{when(s.msg.at)}</time></span></button></li>)}</ul></>}
      {panel === "prefs" && <>{head(c.prefs)}<ul className="tk-prefs">
        {flip(!mute, v => { setMute(!v); localStorage.setItem("hz-talk-mute", v ? "0" : "1"); if (v) beep([880, 1175]); }, c.pSound, c.pSoundNote)}
        {flip(push === "on", setPushOn, c.pPush, push === "denied" ? c.pPushDenied : push === "none" || !sum.push_key ? c.pPushNone : c.pPushNote, push === "none" || push === "denied" || !sum.push_key)}
        {flip(sum.prefs.dnd, v => setPref("dnd", v), c.pDnd, c.pDndNote)}
        {flip(sum.prefs.hide_online, v => setPref("hide_online", v), c.pHide, c.pHideNote)}
        {flip(sum.prefs.no_read, v => setPref("no_read", v), c.pRead, c.pReadNote)}
        {flip(sum.prefs.no_delivered, v => setPref("no_delivered", v), c.pDelivered, c.pDeliveredNote)}</ul>{error && <p className="tk-error" role="alert">{c.failed}</p>}</>}
    </section>}
    {chat && sum && <TalkWindow key={chat.kind + chat.id} chat={chat} sum={sum} c={c} bus={bus} wsSend={x => ws.current?.readyState === 1 && ws.current.send(JSON.stringify(x))} onBack={() => { setChat(undefined); setPanel("list"); void load(); }} onClose={() => { setChat(undefined); void load(); }} />}
    <footer className="app-footer">
      <button className="foot-brand" onClick={() => { setAbout(!about); setPop(""); }} aria-expanded={about} title={c.about}><img src="/hurzeka.svg" alt="" /><em>{c.brand.replace("{y}", String(new Date().getFullYear()))}</em>{sum?.version && <span>v{sum.version}</span>}</button>
      <span className="foot-info">{kb && <span title={c.pageNote}>{kb}</span>}<span className={"foot-conn" + (live ? " on" : "")}><i />{live ? c.on : c.off}</span></span>
      <div className="statusbar">
        <button className={"foot-msgs" + (panel || chat ? " on" : "")} onClick={() => { if (chat) setChat(undefined); else setPanel(panel ? "" : "list"); setPop(""); setAbout(false); void load(); }} aria-expanded={!!panel || !!chat}><Icon d="M5 6h14v10H10l-4 3.500V16H5z" />{c.messages}{unread > 0 && <b className="badge">{unread}</b>}</button>
        <button className="foot-active" onMouseEnter={() => !pop && matchMedia("(hover:hover)").matches && setPop("hover")} onClick={() => { setPop(pop === "pin" ? "" : "pin"); setAbout(false); }} aria-expanded={!!pop}><i className={live && !sum?.prefs.hide_online ? "on" : ""} /><em>{c.active}</em><strong>{sum ? sum.online + (live && !sum.prefs.hide_online ? 1 : 0) : "–"}</strong></button>
      </div>
    </footer>
  </>;
}
