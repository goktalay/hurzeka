import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, codeOf } from "./api";
import { usePrefs } from "./i18n";
import { Logo, PrefButtons } from "./main";
import { openTalk } from "./talk";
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
  live: "canlı", teams: "Ekipler", message: "Mesaj yaz", openChat: "Ekip sohbetini aç", chatLead: "Ekip sohbeti ve birebir mesajlar ekranın altındaki Mesajlar bölümünde. Üyeler çevrimdışıyken de yazabilirsin; girdiklerinde görürler.",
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
  live: "live", teams: "Teams", message: "Message", openChat: "Open team chat", chatLead: "Team chat and direct messages live in Messages at the bottom of the screen. You can write to members while they are offline; they see it when they return.",
};
type Member = { id: string; name: string; state: "invited" | "active"; me: boolean; owner: boolean; email?: string };
type TeamT = { id: string; name: string; owner: boolean; unread: number; members: Member[] };
type Data = { teams: TeamT[]; invites: { id: string; name: string; by: string }[] };
type Msg = { id: number; body: string; at: number; name: string; me: boolean };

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
        <section className="box team-chat"><h2>{c.chat} <span className="live-tag"><i className="live-dot still" />{c.live}</span></h2><p>{c.chatLead}</p><div><button className="btn primary" onClick={() => openTalk("g", team.id)}>{c.openChat}{team.unread > 0 && <b className="badge">{team.unread}</b>}</button></div></section>
        <div className="stack">
          <section className="box"><h2>{team.name}</h2><h3>{c.members}</h3>
            <ul className="devices">{team.members.map(m => <li key={m.id}><span><strong>{m.name}{m.me && <small className="inline-note"> ({c.you})</small>}</strong><small>{[m.owner && c.owner, m.state === "invited" && c.pending, m.email].filter(Boolean).join(" · ")}</small></span>
              <span className="acts">{!m.me && m.state === "active" && <button className="btn" onClick={() => openTalk("d", m.id)}>{c.message}</button>}{team.owner && !m.owner && <button className="btn" onClick={() => { if (confirm(c.removeAsk.replace("{n}", m.name))) void run(api(`/teams/${team.id}/members/${m.id}`, "DELETE")); }}>{c.remove}</button>}</span></li>)}</ul>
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
