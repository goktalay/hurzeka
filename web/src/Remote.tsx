import { useEffect, useRef, useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import { api, codeOf } from "./api";
import { usePrefs } from "./i18n";

const tr = {
  title: "Uzaktan kontrol", lead: "Bilgisayarında hurzeka remote yazarak başlattığın oturumu buradan, telefonundan ya da başka bir bilgisayardan yönet. Dosyalar ve komutlar yine o bilgisayarda çalışır; onayları buradan verirsin.",
  none: "Açık oturum yok. Proje klasöründe şunu çalıştır:", open: "Aç", back: "Oturumlar", working: "Çalışıyor", ready: "Hazır", since: "{d} tarihinde başladı",
  ph: "Ne yapılmasını istiyorsun?", send: "Gönder", stop: "Durdur", thinking: "düşünüyor…", yes: "Evet", no: "Hayır", always: "Bu oturumda hep evet", reason: "Hayır diyorsan yerine ne istediğini yazabilirsin", 
  a_yes: "Onaylandı", a_no: "Reddedildi", a_always: "Bu oturumda hep onaylı", closed: "Oturum kapandı. Bilgisayardaki program durmuş ya da bağlantısı kaldırılmış.", empty: "Oturum hazır. İlk isteğini yaz.",
  q_files: "Dosya değişikliği onayı", q_run: "Komut onayı", warn: "Onayladığın komut o bilgisayarda senin yetkinle çalışır. Tanımadığın komutu onaylama.",
};
const en: typeof tr = {
  title: "Remote control", lead: "Drive a session you started with hurzeka remote on your computer from here, from your phone or another computer. Files and commands still run on that computer; you approve them here.",
  none: "No open session. Run this in your project folder:", open: "Open", back: "Sessions", working: "Working", ready: "Ready", since: "Started {d}",
  ph: "What should be done?", send: "Send", stop: "Stop", thinking: "thinking…", yes: "Yes", no: "No", always: "Always in this session", reason: "If you say no, you can write what you want instead",
  a_yes: "Approved", a_no: "Declined", a_always: "Always approved in this session", closed: "The session is closed. The program on the computer has stopped or its connection was removed.", empty: "The session is ready. Write your first request.",
  q_files: "File change approval", q_run: "Command approval", warn: "A command you approve runs on that computer with your rights. Do not approve a command you do not recognise.",
};
type Session = { id: string; name: string; cwd: string; os: string; since: number; busy: boolean };
type Ev = { n: number; type: string; text?: string; id?: string; kind?: string; title?: string; value?: string; always?: boolean };
type Item = { key: number; type: "user" | "text" | "tool" | "ask" | "result" | "notice"; text: string; id?: string; kind?: string; title?: string; always?: boolean; value?: string };

/** Olay akışını ekrandaki satırlara çevirir: art arda gelen metin parçaları tek yanıtta birleşir. */
function fold(items: Item[], evs: Ev[]) {
  const out = [...items];
  for (const e of evs) {
    const last = out[out.length - 1];
    if (e.type === "delta") { if (last?.type === "text") out[out.length - 1] = { ...last, text: last.text + (e.text ?? "") }; else out.push({ key: e.n, type: "text", text: e.text ?? "" }); }
    else if (e.type === "answered") { const i = out.findIndex(x => x.type === "ask" && x.id === e.id); if (i >= 0) out[i] = { ...out[i], value: e.value }; }
    else if (e.type === "user" || e.type === "tool" || e.type === "result" || e.type === "notice") out.push({ key: e.n, type: e.type, text: e.text ?? "" });
    else if (e.type === "ask") out.push({ key: e.n, type: "ask", text: e.text ?? "", id: e.id, kind: e.kind, title: e.title, always: e.always });
  }
  return out;
}
const Diff = ({ text }: { text: string }) => <pre className="diff">{text.split("\n").map((l, i) => <span key={i} className={l.startsWith("+ ") ? "add" : l.startsWith("- ") ? "del" : ""}>{l}{"\n"}</span>)}</pre>;

function View({ s, c, onBack }: { s: Session; c: typeof tr; onBack(): void }) {
  const { err } = usePrefs(), [items, setItems] = useState<Item[]>([]), [busy, setBusy] = useState(s.busy), [thinking, setThinking] = useState(false), [closed, setClosed] = useState(false), [text, setText] = useState(""), [reason, setReason] = useState(""), [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let on = true, after = 0, timer = 0;
    const tick = async () => {
      try {
        const r = await api<{ events: Ev[]; busy: boolean; closed: boolean }>(`/code/remote/${s.id}/events?after=${after}`); if (!on) return;
        if (r.events.length) { after = r.events[r.events.length - 1].n; setItems(x => fold(x, r.events)); const lastKind = r.events.filter(e => e.type !== "busy" && e.type !== "idle").pop()?.type; if (lastKind) setThinking(lastKind === "think"); }
        setBusy(r.busy); if (r.closed) return setClosed(true); timer = window.setTimeout(tick, 50);
      } catch (e) { if (!on) return; if (codeOf(e) === "not_found") return setClosed(true); timer = window.setTimeout(tick, 3000); }
    };
    void tick(); return () => { on = false; clearTimeout(timer); };
  }, [s.id]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [items, thinking]);
  const send = async (body: object) => { setError(""); try { await api(`/code/remote/${s.id}/send`, "POST", body); return true; } catch (e) { setError(err(codeOf(e))); return false; } };
  async function submit(e: FormEvent) { e.preventDefault(); const t = text.trim(); if (!t) return; if (await send({ type: "message", text: t })) { setText(""); setBusy(true); } }
  const answer = (ask: string, value: string) => { void send({ type: "answer", ask, value, text: value === "no" ? reason : "" }); setReason(""); };
  return <div className="remote">
    <div className="remote-top"><button className="btn" onClick={onBack}>← {c.back}</button><span><strong>{s.name}</strong><small>{s.cwd}</small></span><span className={"state" + (busy ? " on" : "")} role="status">{closed ? "" : busy ? c.working : c.ready}</span></div>
    <div className="remote-log" aria-live="polite">{!items.length && !closed && <p className="small">{c.empty}</p>}
      {items.map(x => x.type === "user" ? <p key={x.key} className="r-user">{x.text}</p> : x.type === "text" ? <div key={x.key} className="r-text md"><Markdown>{x.text}</Markdown></div> : x.type === "tool" ? <p key={x.key} className="r-tool">● {x.text}</p> : x.type === "result" ? <pre key={x.key} className="r-result">{x.text}</pre> : x.type === "notice" ? <p key={x.key} className="small">{x.text}</p>
        : <div key={x.key} className={"r-ask" + (x.value ? " done" : "")}><strong>{x.kind === "run" ? c.q_run : c.q_files}</strong><code>{x.title}</code><Diff text={x.text} />
          {x.value ? <p className={"small " + (x.value === "no" ? "" : "ok-note")}>{c[("a_" + x.value) as "a_yes" | "a_no" | "a_always"]}</p> : closed ? null : <>{x.kind === "run" && <p className="small">{c.warn}</p>}<input value={reason} onChange={e => setReason(e.target.value)} placeholder={c.reason} aria-label={c.reason} />
            <div className="acts"><button className="btn primary" onClick={() => answer(x.id!, "yes")}>{c.yes}</button><button className="btn" onClick={() => answer(x.id!, "no")}>{c.no}</button>{x.always && <button className="btn" onClick={() => answer(x.id!, "always")}>{c.always}</button>}</div></>}</div>)}
      {thinking && busy && !closed && <p className="small">{c.thinking}</p>}{closed && <p className="error" role="alert">{c.closed}</p>}<div ref={end} /></div>
    {error && <p className="error" role="alert">{error}</p>}
    {!closed && <form className="remote-form" onSubmit={submit}><textarea rows={2} value={text} onChange={e => setText(e.target.value)} placeholder={c.ph} aria-label={c.ph} disabled={busy} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
      {busy ? <button type="button" className="btn" onClick={() => void send({ type: "stop" })}>{c.stop}</button> : <button className="btn primary" disabled={!text.trim()}>{c.send}</button>}</form>}
  </div>;
}

export default function Remote() {
  const { lang } = usePrefs(), c = lang === "tr" ? tr : en, [list, setList] = useState<Session[]>(), [open, setOpen] = useState<Session>();
  useEffect(() => {
    if (open) return; let on = true, timer = 0;
    const tick = async () => { if (!document.hidden) try { const r = await api<{ sessions: Session[] }>("/code/remote"); if (on) setList(r.sessions); } catch { /* sayfa hatayı başka yerde gösterir */ } if (on) timer = window.setTimeout(tick, 4000); };
    void tick(); return () => { on = false; clearTimeout(timer); };
  }, [open]);
  return <section className="box" id="uzaktan"><h2>{c.title}</h2>{open ? <View s={open} c={c} onBack={() => setOpen(undefined)} /> : <><p>{c.lead}</p>
    {!list ? null : !list.length ? <><p className="small">{c.none}</p><div className="cmd"><code>hurzeka remote</code></div></> : <ul className="devices">{list.map(s => <li key={s.id}><span><strong>{s.name}</strong><small>{s.cwd} · {c.since.replace("{d}", new Date(s.since * 1000).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" }))} · {s.busy ? c.working : c.ready}</small></span><button className="btn primary" onClick={() => setOpen(s)}>{c.open}</button></li>)}</ul>}</>}</section>;
}
