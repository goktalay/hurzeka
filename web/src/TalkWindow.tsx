import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, codeOf, upload } from "./api";
import { usePrefs } from "./i18n";
import { Av, Icon, X, bytes, fileLabel, fileUrl, mmss, type Chat, type Ev, type Member, type Msg, type Summary, type T } from "./talk";

const EMOJI = "😀 😄 😁 😂 🤣 😊 😍 😘 😎 🤔 😐 😴 😢 😭 😡 😮 😱 🤗 🙏 👍 👎 👏 🙌 💪 👋 🤝 ✌️ 👀 ❤️ 💔 🔥 ⭐ 🎉 🎁 ✅ ❌ ⚠️ ❓ 💡 📌 📎 📅 ⏰ ☕ 🍕 🚀 💻 📱 🐞 🔧".split(" ");
const QUICK = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
type Info = { sent: number; delivered?: number | null; read?: number | null; readers?: { id: string; name: string; read: boolean }[] };
type Loaded = { messages: Msg[]; more: boolean; owner: boolean; members: Member[] };

/** Ses ve sesli mesaj oynatıcısı. Tarayıcı kaydında süre bilgisi olmadığından süre sunucudan gelir. */
function Player({ src, secs, c }: { src: string; secs: number | null; c: T }) {
  const a = useRef<HTMLAudioElement>(null), [on, setOn] = useState(false), [pos, setPos] = useState(0), [len, setLen] = useState(secs ?? 0);
  return <div className="tk-voice"><button type="button" onClick={() => { const x = a.current!; if (x.paused) void x.play().catch(() => {}); else x.pause(); }} aria-label={on ? c.pause : c.play} title={on ? c.pause : c.play}><Icon fill d={on ? "M7 5h4v14H7zM13 5h4v14h-4z" : "M8 5v14l11-7z"} /></button>
    <div className="bar"><i style={{ width: `${len ? Math.min(100, pos / len * 100) : 0}%` }} /></div><span>{mmss(on || pos ? pos : len)}</span>
    <audio ref={a} src={src} preload="none" onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { setOn(false); setPos(0); }} onTimeUpdate={e => setPos(e.currentTarget.currentTime)} onLoadedMetadata={e => { const d = e.currentTarget.duration; if (isFinite(d) && d > 0) setLen(d); }} /></div>;
}

export default function TalkWindow({ chat, sum, c, bus, wsSend, onBack, onClose }: { chat: Chat; sum: Summary; c: T; bus: Set<(e: Ev) => void>; wsSend(x: object): void; onBack(): void; onClose(): void }) {
  const { lang } = usePrefs(), person = chat.kind === "d" ? sum.people.find(p => p.id === chat.id) : undefined, group = chat.kind === "d" ? undefined : [...sum.teams, ...sum.groups].find(g => g.id === chat.id && g.kind === chat.kind);
  const [msgs, setMsgs] = useState<Msg[]>(), [more, setMore] = useState(false), [members, setMembers] = useState<Member[]>([]), [owner, setOwner] = useState(false), [text, setText] = useState(""), [reply, setReply] = useState<Msg>(), [edit, setEdit] = useState<Msg>(), [menu, setMenu] = useState<{ id: number; up: boolean }>(), [pick, setPick] = useState(false), [typing, setTyping] = useState(""), [error, setError] = useState(""), [note, setNote] = useState("");
  const [file, setFile] = useState<File>(), [preview, setPreview] = useState(""), [sending, setSending] = useState<number>(), [drag, setDrag] = useState(false), [recSecs, setRecSecs] = useState<number>(), [light, setLight] = useState<Msg>();
  const [fwd, setFwd] = useState<Msg>(), [sel, setSel] = useState<string[]>([]), [fq, setFq] = useState(""), [info, setInfo] = useState<{ msg: Msg; data?: Info }>(), [room, setRoom] = useState(false), [rename, setRename] = useState(""), [adds, setAdds] = useState<string[]>([]);
  const list = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null), input = useRef<HTMLInputElement>(null), stick = useRef(true), busy = useRef(false), typed = useRef(0), temp = useRef(-1), abort = useRef<AbortController | undefined>(undefined);
  const rec = useRef<{ r: MediaRecorder; chunks: Blob[]; t0: number; send: boolean } | undefined>(undefined);
  const base = `/talk/${chat.kind}/${chat.id}`, mine = (m: Msg) => m.from === sum.me, op = `/talk/msg/${chat.kind}`;
  const recent = () => { try { return JSON.parse(localStorage.getItem("hz-emoji") ?? "[]") as string[]; } catch { return []; } };
  const fresh = (m: Msg) => setMsgs(l => l && !l.some(x => x.id === m.id) ? [...l.filter(x => !(x.pending && x.body === m.body && m.from === sum.me)), m] : l);
  const reload = () => api<Loaded>(base).then(r => { setMembers(r.members); setOwner(r.owner); }, () => onClose());
  useEffect(() => {
    let on = true;
    api<Loaded>(base).then(r => { if (on) { setMsgs(r.messages); setMore(r.more); setMembers(r.members); setOwner(r.owner); } }, e => on && setError(codeOf(e)));
    const hear = (e: Ev) => {
      if (e.type === "msg" && e.msg && e.kind === chat.kind && (chat.kind === "d" ? e.msg.from === chat.id || e.msg.to === chat.id : e.msg.room === chat.id)) {
        fresh(e.msg);
        if (e.msg.from !== sum.me) { setTyping(""); if (!document.hidden) void api(base + "/read", "POST").catch(() => {}); }
      } else if (e.type === "update" && e.msg && e.kind === chat.kind) setMsgs(m => m?.map(x => x.id === e.msg!.id ? { ...e.msg!, starred: x.starred } : x));
      else if (e.type === "star" && e.kind === chat.kind) setMsgs(m => m?.map(x => x.id === e.id ? { ...x, starred: e.on } : x));
      else if (e.type === "hidden" && e.kind === chat.kind) setMsgs(m => m?.filter(x => x.id !== e.id));
      else if ((e.type === "read" || e.type === "delivered") && chat.kind === "d" && e.by === chat.id) setMsgs(m => m?.map(x => x.from === sum.me && x.id > 0 && x.id <= e.upto! ? { ...x, delivered: true, read: e.type === "read" ? true : x.read } : x));
      else if (e.type === "typing" && (chat.kind === "d" ? !e.room && e.from === chat.id : e.room === chat.id && e.kind === chat.kind)) setTyping(e.name ?? "");
      else if (e.type === "rooms" && chat.kind === "c" && e.id === chat.id) void reload();
      else if (e.type === "presence") setMembers(m => m.map(x => x.id === e.user ? { ...x, online: !!e.online } : x));
    };
    bus.add(hear); const seen = () => { if (!document.hidden) void api(base + "/read", "POST").catch(() => {}); }; document.addEventListener("visibilitychange", seen);
    return () => { on = false; bus.delete(hear); document.removeEventListener("visibilitychange", seen); abort.current?.abort(); const x = rec.current; if (x) { x.send = false; x.r.stop(); } };
  }, [chat.kind, chat.id]);
  useEffect(() => { if (!typing) return; const t = window.setTimeout(() => setTyping(""), 4500); return () => clearTimeout(t); }, [typing, msgs]);
  useEffect(() => { if (!note) return; const t = window.setTimeout(() => setNote(""), 3000); return () => clearTimeout(t); }, [note]);
  useEffect(() => { const l = list.current; if (l && stick.current) l.scrollTop = l.scrollHeight; }, [msgs, typing, sending]);
  useEffect(() => { const b = box.current; if (b) { b.style.height = "auto"; b.style.height = Math.min(b.scrollHeight, 120) + "px"; } }, [text, recSecs]);
  useEffect(() => { box.current?.focus(); }, [chat.id, reply, edit, file]);
  useEffect(() => { if (!file || !file.type.startsWith("image/")) { setPreview(""); return; } const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u); }, [file]);
  useEffect(() => { if (recSecs === undefined) return; const t = window.setInterval(() => { const x = rec.current; if (!x) return; const s = (Date.now() - x.t0) / 1000; setRecSecs(s); if (s >= 300) stopRec(true); }, 250); return () => clearInterval(t); }, [recSecs === undefined]);
  async function older() {
    const l = list.current; if (!l || busy.current || !more || !msgs?.length) return; busy.current = true; const h = l.scrollHeight;
    try { const r = await api<Loaded>(`${base}?before=${msgs.find(m => m.id > 0)?.id ?? 0}`); setMsgs(m => [...r.messages, ...(m ?? [])]); setMore(r.more); requestAnimationFrame(() => { l.scrollTop = l.scrollHeight - h; }); } catch { /* yeniden kaydırınca denenir */ }
    busy.current = false;
  }
  function onScroll() { const l = list.current!; stick.current = l.scrollHeight - l.scrollTop - l.clientHeight < 60; if (l.scrollTop < 40) void older(); }
  function change(v: string) { setText(v); if (v && Date.now() - typed.current > 2500) { typed.current = Date.now(); wsSend({ type: "typing", ...(chat.kind === "d" ? { to: chat.id } : { room: chat.id, kind: chat.kind }) }); } }
  function take(f?: File | null) { if (!f || edit) return; if (f.size > sum.max_mb * 2 ** 20) { setError("file_too_large"); return; } setError(""); setFile(f); }
  async function sendFile(f: File, body: string, voice?: number) {
    const form = new FormData(); form.append("file", f); form.append("body", body); if (reply) form.append("reply_to", String(reply.id)); if (voice !== undefined) { form.append("voice", "true"); form.append("secs", voice.toFixed(1)); }
    setReply(undefined); setError(""); const ctl = abort.current = new AbortController(); setSending(0); stick.current = true;
    try { fresh(await upload<Msg>(base + "/file", form, ctl.signal, p => setSending(Math.round(p * 100)))); } catch (x) { if (!ctl.signal.aborted) setError(codeOf(x)); }
    setSending(undefined);
  }
  async function startRec() {
    setError(""); setPick(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find(t => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined), x = { r, chunks: [] as Blob[], t0: Date.now(), send: false };
      r.ondataavailable = e => { if (e.data.size) x.chunks.push(e.data); };
      r.onstop = () => { stream.getTracks().forEach(t => t.stop()); const secs = (Date.now() - x.t0) / 1000; rec.current = undefined; setRecSecs(undefined); if (x.send && secs >= 0.5 && x.chunks.length) void sendFile(new File(x.chunks, r.mimeType.includes("mp4") ? "ses.m4a" : r.mimeType.includes("ogg") ? "ses.ogg" : "ses.webm", { type: r.mimeType }), "", secs); };
      rec.current = x; r.start(); setRecSecs(0);
    } catch { setError("mic"); }
  }
  function stopRec(send: boolean) { const x = rec.current; if (x && x.r.state !== "inactive") { x.send = send; x.r.stop(); } }
  async function submit(e?: FormEvent) {
    e?.preventDefault(); const body = text.trim(); if (sending !== undefined || (!body && !file)) return; setError(""); setText(""); setPick(false);
    if (edit) { const m = edit; setEdit(undefined); try { await api(`${op}/${m.id}`, "PUT", { body }); } catch (x) { setError(codeOf(x)); } return; }
    if (file) { const f = file; setFile(undefined); void sendFile(f, body); return; }
    const id = temp.current--, r = reply; setReply(undefined); stick.current = true;
    setMsgs(m => [...(m ?? []), { id, body, at: Date.now() / 1000, from: sum.me, name: sum.name, deleted: false, edited: false, reply: r ? { id: r.id, name: r.name, text: r.body.slice(0, 140), file: r.file?.kind } : null, reactions: [], pending: true }]);
    try { const sent = await api<Msg>(base, "POST", { body, reply_to: r?.id ?? null }); setMsgs(m => m?.some(x => x.id === sent.id) ? m.filter(x => x.id !== id) : m?.map(x => x.id === id ? sent : x)); }
    catch { setMsgs(m => m?.map(x => x.id === id ? { ...x, pending: false, failed: true } : x)); }
  }
  const act = (f: Promise<unknown>) => { setMenu(undefined); f.catch(x => setError(codeOf(x))); };
  function emoji(x: string) { setText(t => t + x); localStorage.setItem("hz-emoji", JSON.stringify([x, ...recent().filter(y => y !== x)].slice(0, 12))); box.current?.focus(); }
  const clock = (at: number) => new Date(at * 1000).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" }), stamp = (at?: number | null) => at ? new Date(at * 1000).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" }) : c.infoNot;
  const day = (at: number) => { const d = new Date(at * 1000), n = new Date(), y = new Date(Date.now() - 864e5); return d.toDateString() === n.toDateString() ? c.today : d.toDateString() === y.toDateString() ? c.yesterday : d.toLocaleDateString(lang, { day: "numeric", month: "long", year: d.getFullYear() === n.getFullYear() ? undefined : "numeric" }); };
  const status = typing ? (chat.kind === "d" ? c.typing : c.typingBy.replace("{n}", typing)) : person ? (person.online ? (person.dnd ? c.dndNow : c.online) : person.seen ? c.lastSeen.replace("{t}", new Date(person.seen * 1000).toLocaleString(lang, { dateStyle: "short", timeStyle: "short" })) : c.offline) : group ? c.members.replace("{n}", String(members.length || group.members)).replace("{m}", String(members.length ? members.filter(m => m.online).length : group.online + 1)) : "";
  const name = person?.name ?? group?.name ?? "", age = (m: Msg) => Date.now() / 1000 - m.at, by = (id: string) => members.find(m => m.id === id);
  const targets = [...sum.teams, ...sum.groups].map(g => ({ key: `${g.kind}:${g.id}`, id: g.id, name: g.name, group: true, avatar: null as number | null, online: false })).concat(sum.people.map(p => ({ key: `d:${p.id}`, id: p.id, name: p.name, group: false, avatar: p.avatar, online: p.online }))).filter(t => !fq.trim() || t.name.toLocaleLowerCase(lang).includes(fq.trim().toLocaleLowerCase(lang)));
  const addable = sum.people.filter(p => !members.some(m => m.id === p.id)), over = !!(fwd || info || room);
  const closeOver = () => { setFwd(undefined); setInfo(undefined); setRoom(false); setSel([]); setFq(""); setAdds([]); };
  async function forward() { const m = fwd!; try { await api("/talk/forward", "POST", { kind: chat.kind, id: m.id, to: sel.map(k => ({ kind: k[0], id: k.slice(2) })) }); closeOver(); setNote(c.fwdDone); } catch (x) { closeOver(); setError(codeOf(x)); } }
  const toggle = (l: string[], k: string) => l.includes(k) ? l.filter(x => x !== k) : [...l, k];
  const errText = error === "talk_late" ? c.late : error === "mic" ? c.mic : error === "file_too_large" ? c.tooBig.replace("{n}", String(sum.max_mb)) : error === "talk_full" ? c.full : c.failed;
  return <section className={"chat-win" + (drag ? " drag" : "")} role="dialog" aria-label={name}
    onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); if (light) setLight(undefined); else if (over) closeOver(); else if (menu || pick) { setMenu(undefined); setPick(false); } else if (recSecs !== undefined) stopRec(false); else onClose(); } }}
    onDragOver={e => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrag(true); } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }} onDrop={e => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files[0]); }}>
    <header><button className="tk-btn" onClick={onBack} aria-label={c.back} title={c.back}><Icon d="M15 5l-7 7 7 7" /></button><Av id={chat.id} name={name} avatar={person?.avatar} online={person?.online} group={!!group} /><div><strong>{name}</strong><small className={typing ? "typing" : ""}>{status}</small></div>
      {group && <button className="tk-btn" onClick={() => { setRoom(true); setRename(group.name); }} aria-label={c.groupInfo} title={c.groupInfo}><Icon d="M6 12h.01M12 12h.01M18 12h.01" /></button>}<button className="tk-btn" onClick={onClose} aria-label={c.close} title={c.close}><Icon d={X} /></button></header>
    <div className="tk-list" ref={list} onScroll={onScroll} onClick={() => { setMenu(undefined); setPick(false); }}>
      {more && <p className="tk-note">{c.more}</p>}{msgs && !msgs.length && <p className="tk-note">{c.first}</p>}
      {msgs?.map((m, i) => { const own = mine(m), split = !i || new Date(msgs[i - 1].at * 1000).toDateString() !== new Date(m.at * 1000).toDateString(), marks = [...new Set(m.reactions.map(r => r.emoji))], f = m.deleted ? null : m.file, src = fileUrl(chat.kind, m.id);
        return <div key={m.id}>{split && <p className="tk-day"><span>{day(m.at)}</span></p>}
          <div className={"tk-msg" + (own ? " me" : "") + (m.pending ? " pending" : "") + (m.failed ? " failed" : "") + (m.deleted ? " gone" : "")}>
            {!own && chat.kind !== "d" && <Av id={m.from} name={m.name} avatar={by(m.from)?.avatar} />}
            <div className={"tk-bubble" + (f?.kind === "image" ? " has-img" : "")}>{!own && chat.kind !== "d" && <b className="tk-from">{m.name}</b>}{m.forwarded && <em className="tk-fwd">↪ {c.forwarded}</em>}
              {m.reply && <blockquote><b>{m.reply.name}</b>{m.reply.text || (m.reply.file ? fileLabel(c, m.reply.file) : c.deleted)}</blockquote>}
              {f?.kind === "image" && <button type="button" className="tk-img" onClick={() => setLight(m)} aria-label={c.open} title={c.open}><img src={src} alt={f.name} loading="lazy" width={f.w ?? undefined} height={f.h ?? undefined} /></button>}
              {(f?.kind === "voice" || f?.kind === "audio") && <>{f.kind === "audio" && <span className="tk-fname">{f.name}</span>}<Player src={src} secs={f.secs} c={c} /></>}
              {f?.kind === "file" && <a className="tk-file" href={fileUrl(chat.kind, m.id, true)} download={f.name} title={c.download}><Icon d="M7 3h7l5 5v13H7zM14 3v5h5M12 11v6M9.500 14.500 12 17l2.500-2.500" /><span><b>{f.name}</b><small>{bytes(f.size, lang)}</small></span></a>}
              {(m.deleted || m.body) && <p>{m.deleted ? c.deleted : m.body}</p>}
              <small>{m.starred && <span className="tk-star" title={c.starred}>★ </span>}{m.edited && c.edited + " · "}{m.failed ? c.failed : clock(m.at)}{own && chat.kind === "d" && !m.deleted && !m.pending && !m.failed && <span className={"tick" + (m.read ? " read" : "")} title={m.read ? c.read : m.delivered ? c.delivered : c.sent}>{m.delivered || m.read ? "✓✓" : "✓"}</span>}</small>
              {!!marks.length && <div className="tk-marks">{marks.map(x => <button key={x} title={m.reactions.filter(r => r.emoji === x).map(r => r.name).join(", ")} className={m.reactions.some(r => r.emoji === x && r.user === sum.me) ? "mine" : ""} onClick={() => act(api(`${op}/${m.id}/react`, "POST", { emoji: x }))}>{x}{m.reactions.filter(r => r.emoji === x).length > 1 && <i>{m.reactions.filter(r => r.emoji === x).length}</i>}</button>)}</div>}
            </div>
            {!m.deleted && m.id > 0 && <button className="tk-more" aria-label={c.menu} title={c.menu} aria-expanded={menu?.id === m.id} onClick={e => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(), l = list.current!.getBoundingClientRect(); setMenu(menu?.id === m.id ? undefined : { id: m.id, up: r.top - l.top > l.height * 0.45 }); }}><Icon d="M6 12h.01M12 12h.01M18 12h.01" /></button>}
            {menu?.id === m.id && <div className={"tk-menu" + (menu.up ? " up" : "")} role="menu" onClick={e => e.stopPropagation()}><div className="quick">{QUICK.map(x => <button key={x} onClick={() => act(api(`${op}/${m.id}/react`, "POST", { emoji: x }))}>{x}</button>)}</div>
              <button role="menuitem" onClick={() => { setReply(m); setEdit(undefined); setMenu(undefined); }}>{c.reply}</button><button role="menuitem" onClick={() => { setFwd(m); setMenu(undefined); }}>{c.forward}</button>
              <button role="menuitem" onClick={() => act(api(`${op}/${m.id}/star`, "POST"))}>{m.starred ? c.unstar : c.star}</button>
              {!!m.body && <button role="menuitem" onClick={() => { void navigator.clipboard?.writeText(m.body); setMenu(undefined); }}>{c.copy}</button>}
              {own && age(m) < 900 && !!m.body && <button role="menuitem" onClick={() => { setEdit(m); setReply(undefined); setFile(undefined); setText(m.body); setMenu(undefined); }}>{c.edit}</button>}
              {own && <button role="menuitem" onClick={() => { setMenu(undefined); setInfo({ msg: m }); api<Info>(`${op}/${m.id}/info`).then(data => setInfo(x => x && x.msg.id === m.id ? { msg: m, data } : x), x => { setInfo(undefined); setError(codeOf(x)); }); }}>{c.info}</button>}
              <button role="menuitem" onClick={() => act(api(`${op}/${m.id}?scope=me`, "DELETE"))}>{c.delMe}</button>
              {own && age(m) < 172800 && <button role="menuitem" className="bad" onClick={() => { if (confirm(c.delAsk)) act(api(`${op}/${m.id}?scope=all`, "DELETE")); }}>{c.delAll}</button>}</div>}
          </div></div>; })}
      {sending !== undefined && <div className="tk-msg me pending"><div className="tk-bubble"><p>{c.uploading.replace("{n}", String(sending))}</p><div className="tk-progress"><i style={{ width: sending + "%" }} /></div></div><button className="tk-more show" onClick={() => abort.current?.abort()} aria-label={c.cancel} title={c.cancel}><Icon d={X} /></button></div>}
      {typing && <div className="tk-msg"><div className="tk-bubble dots" aria-label={c.typing}><i /><i /><i /></div></div>}
    </div>
    {drag && <div className="tk-drop">{c.drop}</div>}
    {error && <p className="tk-error" role="alert">{errText}</p>}{note && <p className="tk-ok" role="status">{note}</p>}
    {(reply || edit) && <div className="tk-context"><div><b>{edit ? c.editing : c.replying.replace("{n}", reply!.name)}</b><span>{(edit ?? reply)!.body || fileLabel(c, (edit ?? reply)!.file?.kind, (edit ?? reply)!.file?.name)}</span></div><button className="tk-btn" onClick={() => { setReply(undefined); if (edit) { setEdit(undefined); setText(""); } }} aria-label={c.cancel} title={c.cancel}><Icon d={X} /></button></div>}
    {file && <div className="tk-context tk-attach">{preview ? <img src={preview} alt="" /> : <Icon d="M7 3h7l5 5v13H7zM14 3v5h5" />}<div><b>{file.name}</b><span>{bytes(file.size, lang)}</span></div><button className="tk-btn" onClick={() => setFile(undefined)} aria-label={c.cancel} title={c.cancel}><Icon d={X} /></button></div>}
    {pick && <div className="tk-emoji">{!!recent().length && <><small>{c.recent}</small><div>{recent().map(x => <button key={"r" + x} onClick={() => emoji(x)}>{x}</button>)}</div></>}<div>{EMOJI.map(x => <button key={x} onClick={() => emoji(x)}>{x}</button>)}</div></div>}
    {recSecs !== undefined ? <div className="tk-form tk-rec"><button type="button" className="tk-btn" onClick={() => stopRec(false)} aria-label={c.recCancel} title={c.recCancel}><Icon d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></button><span role="status"><i />{c.recording} {mmss(recSecs)}</span><button type="button" className="tk-send" onClick={() => stopRec(true)} aria-label={c.recStop} title={c.recStop}><Icon d="M4 12l16-7-6 16-3-7z" /></button></div>
      : <form className="tk-form" onSubmit={submit}><input ref={input} type="file" hidden onChange={e => { take(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" className="tk-btn" disabled={!!edit} onClick={() => input.current?.click()} aria-label={c.attach} title={c.attach}><Icon d="M19 11.500 12 18.500a4.500 4.500 0 0 1-6.400-6.400l7.500-7.500a3 3 0 0 1 4.300 4.300l-7.500 7.500a1.500 1.500 0 0 1-2.200-2.200l6.800-6.700" /></button>
        <button type="button" className="tk-btn" onClick={() => setPick(!pick)} aria-label={c.emoji} title={c.emoji} aria-expanded={pick}><Icon d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M8.500 14.500c1 1.300 2.100 2 3.500 2s2.500-.700 3.500-2M9 10h.01M15 10h.01" /></button>
        <textarea ref={box} rows={1} value={text} maxLength={5000} placeholder={file ? c.caption : c.write} aria-label={file ? c.caption : c.write} onChange={e => change(e.target.value)} onPaste={e => { const f = e.clipboardData.files[0]; if (f) { e.preventDefault(); take(f); } }} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); } }} />
        {text.trim() || file || edit || !navigator.mediaDevices || typeof MediaRecorder === "undefined" ? <button className="tk-send" disabled={sending !== undefined || (!text.trim() && !file)} aria-label={c.send} title={c.send}><Icon d="M4 12l16-7-6 16-3-7z" /></button>
          : <button type="button" className="tk-send" disabled={sending !== undefined} onClick={() => void startRec()} aria-label={c.voice} title={c.voice}><Icon d="M12 4a2.500 2.500 0 0 1 2.500 2.500v5a2.500 2.500 0 0 1-5 0v-5A2.500 2.500 0 0 1 12 4M6.500 11.500a5.500 5.500 0 0 0 11 0M12 17v3" /></button>}</form>}
    {fwd && <div className="tk-over"><header><strong>{c.fwdTitle}</strong><button className="tk-btn" onClick={closeOver} aria-label={c.close} title={c.close}><Icon d={X} /></button></header>
      <p className="tk-quote">{fwd.body || fileLabel(c, fwd.file?.kind, fwd.file?.name)}</p><input type="search" value={fq} onChange={e => setFq(e.target.value)} placeholder={c.search} aria-label={c.search} />
      <ul>{targets.map(t => <li key={t.key}><label className="row"><input type="checkbox" checked={sel.includes(t.key)} disabled={!sel.includes(t.key) && sel.length >= 30} onChange={() => setSel(toggle(sel, t.key))} /><Av id={t.id} name={t.name} avatar={t.avatar} online={t.online} group={t.group} /><span><strong>{t.name}</strong></span></label></li>)}</ul>
      <footer>{sel.length >= 30 && <small>{c.fwdMax}</small>}<button className="btn primary" disabled={!sel.length} onClick={() => void forward()}>{c.fwdGo.replace("{n}", String(sel.length))}</button></footer></div>}
    {info && <div className="tk-over"><header><strong>{c.info}</strong><button className="tk-btn" onClick={closeOver} aria-label={c.close} title={c.close}><Icon d={X} /></button></header>
      <p className="tk-quote">{info.msg.body || fileLabel(c, info.msg.file?.kind, info.msg.file?.name)}</p>
      {info.data && <dl><div><dt>✓ {c.infoSent}</dt><dd>{stamp(info.data.sent)}</dd></div>{!info.data.readers && <><div><dt>✓✓ {c.infoDelivered}</dt><dd>{stamp(info.data.delivered)}</dd></div><div><dt><span className="tick read">✓✓</span> {c.infoRead}</dt><dd>{stamp(info.data.read)}</dd></div></>}</dl>}
      {info.data?.readers && <ul>{[true, false].map(r => info.data!.readers!.some(x => x.read === r) && <li key={String(r)}><h4>{r ? c.readBy : c.notRead}</h4>{info.data!.readers!.filter(x => x.read === r).map(x => <span className="row" key={x.id}><Av id={x.id} name={x.name} avatar={by(x.id)?.avatar} /><span><strong>{x.name}</strong></span></span>)}</li>)}<li><small className="tk-note">{c.infoHidden}</small></li></ul>}</div>}
    {room && group && <div className="tk-over"><header><strong>{c.groupInfo}</strong><button className="tk-btn" onClick={closeOver} aria-label={c.close} title={c.close}><Icon d={X} /></button></header>
      {chat.kind === "c" && owner ? <form className="tk-inline" onSubmit={e => { e.preventDefault(); if (rename.trim()) act(api(`/talk/groups/${chat.id}`, "PUT", { name: rename.trim() })); }}><input value={rename} maxLength={60} onChange={e => setRename(e.target.value)} aria-label={c.groupName} /><button className="btn" disabled={!rename.trim() || rename.trim() === group.name}>{c.rename}</button></form> : <p className="tk-quote">{group.name} · {chat.kind === "g" ? c.team : c.group}</p>}
      <ul>{members.map(m => <li key={m.id}><span className="row"><Av id={m.id} name={m.name} avatar={m.avatar} online={m.online} /><span><strong>{m.name}{m.id === sum.me && <em> {c.you}</em>}</strong>{m.owner && <small>{c.owner}</small>}</span>
        {chat.kind === "c" && owner && m.id !== sum.me && <button className="btn" onClick={() => { if (confirm(c.removeAsk.replace("{n}", m.name))) act(api(`/talk/groups/${chat.id}/members/${m.id}`, "DELETE").then(reload)); }}>{c.remove}</button>}</span></li>)}
        {chat.kind === "c" && owner && <li><h4>{c.add}</h4>{addable.length ? addable.map(p => <label className="row" key={p.id}><input type="checkbox" checked={adds.includes(p.id)} onChange={() => setAdds(toggle(adds, p.id))} /><Av id={p.id} name={p.name} avatar={p.avatar} online={p.online} /><span><strong>{p.name}</strong></span></label>) : <small className="tk-note">{c.noneToAdd}</small>}</li>}</ul>
      <footer>{chat.kind === "g" ? <small>{c.teamNote} <Link to="/ekip">{c.teamPage}</Link></small> : <><button className="btn bad" onClick={() => { if (confirm(c.leaveAsk)) { void api(`/talk/groups/${chat.id}/members/${sum.me}`, "DELETE").then(onClose, x => setError(codeOf(x))); } }}>{c.leave}</button>{owner && !!adds.length && <button className="btn primary" onClick={() => { const ids = adds; setAdds([]); act(api(`/talk/groups/${chat.id}/members`, "POST", { members: ids }).then(reload)); }}>{c.addGo} ({adds.length})</button>}</>}</footer></div>}
    {light?.file && <div className="tk-light" role="dialog" aria-label={light.file.name} onClick={() => setLight(undefined)}><img src={fileUrl(chat.kind, light.id)} alt={light.file.name} /><div onClick={e => e.stopPropagation()}><a className="btn" href={fileUrl(chat.kind, light.id, true)} download={light.file.name}>{c.download}</a><button className="btn" onClick={() => setLight(undefined)}>{c.close}</button></div></div>}
  </section>;
}
