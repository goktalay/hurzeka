import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, codeOf } from "./api";
import { usePrefs } from "./i18n";
import { Logo, PrefButtons } from "./main";
import { useCode } from "./Remote";

const tr = {
  title: "Ekip", lead: "Hürzeka'daki başka üyeleri e-posta adresleriyle ekibine davet et. Ekip üyeleri burada canlı yazışır ve Code oturumlarını ortak kullanır.",
  back: "Sohbete dön", invites: "Davetler", invitedBy: "{n} seni davet etti", accept: "Katıl", decline: "Reddet",
  newTeam: "Yeni ekip", teamName: "Ekip adı", create: "Ekip kur", none: "Henüz bir ekibin yok. Bir ekip kur ya da bir davet bekle.",
  members: "Üyeler", you: "sen", owner: "kurucu", pending: "davet bekliyor", invite: "Davet et", email: "E-posta adresi",
  invited: "Davet gönderildi. Bu adresle kayıtlı bir üye varsa Ekip sayfasında daveti görür.", remove: "Çıkar", removeAsk: "{n} ekipten çıkarılsın mı?",
  leave: "Ekipten ayrıl", leaveAsk: "Bu ekipten ayrılmak istiyor musun? Paylaştığın oturumların paylaşımı da kapanır.", del: "Ekibi sil", delAsk: "Ekip ve yazışması kalıcı olarak silinsin mi?",
  chat: "Yazışma", write: "Ekibe yaz…", send: "Gönder", noMsg: "Henüz mesaj yok. İlk mesajı sen yaz.", gone: "eski üye",
  shared: "Ortak oturumlar", noShared: "Bu ekiple paylaşılan Code oturumu yok. Bir oturumu paylaşmak için oturumun sağ panelindeki Ayarlar sekmesini kullan.", open: "Aç", sharedBy: "{n} paylaştı", mine: "senin oturumun", canWrite: "ekip yazabilir", readOnly: "ekip izler",
  live: "canlı", teams: "Ekipler",
};
const en: typeof tr = {
  title: "Team", lead: "Invite other Hürzeka members to your team by email. Team members chat here live and share Code sessions.",
  back: "Back to chat", invites: "Invitations", invitedBy: "{n} invited you", accept: "Join", decline: "Decline",
  newTeam: "New team", teamName: "Team name", create: "Create team", none: "You have no team yet. Create one or wait for an invitation.",
  members: "Members", you: "you", owner: "owner", pending: "invited", invite: "Invite", email: "Email address",
  invited: "Invitation sent. If a member is registered with this address, they will see it on their Team page.", remove: "Remove", removeAsk: "Remove {n} from the team?",
  leave: "Leave team", leaveAsk: "Leave this team? Sessions you shared with it stop being shared.", del: "Delete team", delAsk: "Permanently delete the team and its conversation?",
  chat: "Conversation", write: "Write to the team…", send: "Send", noMsg: "No messages yet. Write the first one.", gone: "former member",
  shared: "Shared sessions", noShared: "No Code session is shared with this team. To share one, use the Settings tab in the session's side panel.", open: "Open", sharedBy: "shared by {n}", mine: "your session", canWrite: "team can write", readOnly: "team can watch",
  live: "live", teams: "Teams",
};
type Member = { id: string; name: string; state: "invited" | "active"; me: boolean; owner: boolean; email?: string };
type TeamT = { id: string; name: string; owner: boolean; unread: number; members: Member[] };
type Data = { teams: TeamT[]; invites: { id: string; name: string; by: string }[] };
type Msg = { id: number; body: string; at: number; name: string; me: boolean };

/** Ekip yazışması: yeni mesajlar sunucudan bekleyen istekle anında gelir. */
function Chat({ team, c, fail }: { team: TeamT; c: typeof tr; fail(e: unknown): void }) {
  const { lang } = usePrefs(), [msgs, setMsgs] = useState<Msg[]>(), [text, setText] = useState(""), end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let on = true, after = 0, timer = 0, first = true; setMsgs(undefined);
    const tick = async () => {
      try {
        const r = await api<{ messages: Msg[] }>(`/teams/${team.id}/messages?after=${after}${first ? "" : "&wait=1"}`); if (!on) return; first = false;
        if (r.messages.length) after = r.messages[r.messages.length - 1].id;
        setMsgs(m => [...(m ?? []), ...r.messages.filter(x => !(m ?? []).some(y => y.id === x.id))]); timer = window.setTimeout(tick, 50);
      } catch (e) { if (!on) return; if (codeOf(e) === "not_found") return fail(e); timer = window.setTimeout(tick, 3000); }
    };
    void tick(); return () => { on = false; clearTimeout(timer); };
  }, [team.id]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs]);
  async function submit(e: FormEvent) { e.preventDefault(); const t = text.trim(); if (!t) return; setText(""); try { await api(`/teams/${team.id}/messages`, "POST", { body: t }); } catch (x) { setText(t); fail(x); } }
  const time = (at: number) => new Date(at * 1000).toLocaleString(lang, { dateStyle: "short", timeStyle: "short" });
  return <section className="box team-chat"><h2>{c.chat} <span className="live-tag"><i className="live-dot still" />{c.live}</span></h2>
    <div className="team-log" aria-live="polite">{msgs && !msgs.length && <p className="small">{c.noMsg}</p>}
      {msgs?.map(m => <div key={m.id} className={"t-msg" + (m.me ? " me" : "")}><small>{m.me ? c.you : m.name || c.gone} · {time(m.at)}</small><p>{m.body}</p></div>)}<div ref={end} /></div>
    <form className="remote-form" onSubmit={submit}><textarea rows={2} value={text} maxLength={4000} onChange={e => setText(e.target.value)} placeholder={c.write} aria-label={c.write} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} /><button className="btn primary" disabled={!text.trim()}>{c.send}</button></form>
  </section>;
}

export default function Team() {
  const { lang, err } = usePrefs(), c = lang === "tr" ? tr : en, [data, setData] = useState<Data>(), [sel, setSel] = useState(""), [error, setError] = useState(""), [done, setDone] = useState("");
  const code = useCode(true);
  const fail = (e: unknown) => { setDone(""); setError(err(codeOf(e))); void load(); };
  const load = () => api<Data>("/teams").then(setData, e => setError(err(codeOf(e))));
  useEffect(() => { void load(); const t = window.setInterval(() => { if (!document.hidden) void load(); }, 10_000); return () => clearInterval(t); }, []);
  const run = (f: Promise<unknown>, ok = "") => { setError(""); setDone(""); return f.then(() => { setDone(ok); return load(); }, fail); };
  const team = data?.teams.find(t => t.id === sel) ?? data?.teams[0];
  const sessions = (code?.sessions ?? []).filter(s => team && (s.team === team.id || s.shared?.tid === team.id));
  return <div className="codepage teampage">
    <header className="top"><Logo /><nav><PrefButtons /><Link className="btn" to="/sohbet">{c.back}</Link></nav></header>
    <main>
      <section><h1>{c.title}</h1><p>{c.lead}</p></section>
      {error && <p className="error" role="alert">{error}</p>}{done && <p className="okmsg" role="status">{done}</p>}
      {!!data?.invites.length && <section className="box"><h2>{c.invites}</h2><ul className="devices">{data.invites.map(i => <li key={i.id}><span><strong>{i.name}</strong><small>{c.invitedBy.replace("{n}", i.by)}</small></span><span className="acts"><button className="btn primary" onClick={() => run(api(`/teams/${i.id}/accept`, "POST")).then(() => setSel(i.id))}>{c.accept}</button><button className="btn" onClick={() => run(api(`/teams/${i.id}/members/me`, "DELETE"))}>{c.decline}</button></span></li>)}</ul></section>}
      {data && !data.teams.length && <p className="small">{c.none}</p>}
      {data && data.teams.length > 1 && <div className="segments team-tabs" role="tablist" aria-label={c.teams}>{data.teams.map(t => <button key={t.id} role="tab" aria-selected={t.id === team?.id} aria-checked={t.id === team?.id} onClick={() => setSel(t.id)}>{t.name}{t.unread > 0 && t.id !== team?.id && <b className="badge">{t.unread}</b>}</button>)}</div>}
      {team && <div className="team-grid" key={team.id}>
        <Chat team={team} c={c} fail={fail} />
        <div className="stack">
          <section className="box"><h2>{team.name}</h2><h3>{c.members}</h3>
            <ul className="devices">{team.members.map(m => <li key={m.id}><span><strong>{m.name}{m.me && <small className="inline-note"> ({c.you})</small>}</strong><small>{[m.owner && c.owner, m.state === "invited" && c.pending, m.email].filter(Boolean).join(" · ")}</small></span>
              {team.owner && !m.owner && <button className="btn" onClick={() => { if (confirm(c.removeAsk.replace("{n}", m.name))) void run(api(`/teams/${team.id}/members/${m.id}`, "DELETE")); }}>{c.remove}</button>}</li>)}</ul>
            {team.owner && <form className="link-form" onSubmit={e => { e.preventDefault(); const f = e.currentTarget, email = String(new FormData(f).get("email")); void run(api(`/teams/${team.id}/invite`, "POST", { email }), c.invited).then(() => f.reset()); }}><label>{c.email}<input name="email" type="email" required autoComplete="off" maxLength={200} /></label><button className="btn primary">{c.invite}</button></form>}
            {team.owner ? <button className="btn danger" onClick={() => { if (confirm(c.delAsk)) void run(api(`/teams/${team.id}`, "DELETE")); }}>{c.del}</button> : <button className="btn" onClick={() => { if (confirm(c.leaveAsk)) void run(api(`/teams/${team.id}/members/me`, "DELETE")); }}>{c.leave}</button>}
          </section>
          <section className="box"><h2>{c.shared}</h2>{!sessions.length ? <p className="small">{c.noShared}</p> : <ul className="devices">{sessions.map(s => <li key={s.id}><span><strong>{s.title || s.cwd.split(/[\\/]/).filter(Boolean).pop() || s.name}</strong><small>{s.shared ? c.sharedBy.replace("{n}", s.shared.by) : c.mine} · {(s.shared?.write ?? s.write) ? c.canWrite : c.readOnly}</small></span><Link className="btn" to={"/code/" + s.id}>{c.open}</Link></li>)}</ul>}</section>
        </div>
      </div>}
      <section className="box"><h2>{c.newTeam}</h2><form className="link-form" onSubmit={e => { e.preventDefault(); const f = e.currentTarget, name = String(new FormData(f).get("name")); setError(""); api<{ id: string }>("/teams", "POST", { name }).then(r => { f.reset(); setSel(r.id); return load(); }, fail); }}><label>{c.teamName}<input name="name" required maxLength={60} autoComplete="off" /></label><button className="btn primary">{c.create}</button></form></section>
    </main>
  </div>;
}
