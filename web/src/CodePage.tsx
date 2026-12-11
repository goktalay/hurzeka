import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, codeOf } from "./api";
import { usePrefs } from "./i18n";
import { Logo, PrefButtons, useSession } from "./main";
import { Segments } from "./UserMenu";
import TerminalDemo from "./TerminalDemo";
import Remote from "./Remote";

const tr = {
  title: "Hürzeka Code", lead: "Kendi bilgisayarında, proje klasöründe çalışan yazılım yardımcısı. Kodu okur, hatayı bulur, değişikliği önerir ve testleri çalıştırır. Dosya yazmadan ve komut çalıştırmadan önce sana sorar.",
  demo: "Örnek oturum: program testleri çalıştırıyor, hatalı satırı buluyor, onay alıp düzeltiyor ve testleri yeniden çalıştırıyor.",
  appTitle: "Windows uygulaması", appLead: "Terminal kullanmadan: uygulamayı indir ve aç. Kendi penceresinde bu siteyi açar; Code sekmesindeki \"Yeni oturum\" düğmesiyle bilgisayarından bir klasör seçip oturum başlatırsın. Dosyalar ve komutlar yine senin bilgisayarında çalışır.", appGet: "Kurulumu indir", appPlain: "Kurulumsuz tek dosya:", appSetupNote: "Kurulum tek tıkla biter: soru sormaz, Başlat menüsüne ve masaüstüne \"Hürzeka Code\" kısayolunu koyar ve uygulamayı açar. Başlat menüsündeki simgeye sağ tıklayıp \"Başlangıca sabitle\" ya da \"Görev çubuğuna sabitle\" diyebilirsin. Yönetici izni gerekmez; bir kez kurman yeter, yeni sürümler uygulamanın içinden tek tıkla kurulur.",
  appNote: "Program henüz imzalı değil; Windows ilk açılışta uyarı gösterebilir (\"Ek bilgi\" > \"Yine de çalıştır\"). Uygulama kendi penceresinde açılır; bunun için Windows'la gelen WebView2 bileşenini kullanır, bileşen yoksa Edge ya da Chrome penceresine düşer. Pencereyi kapatınca uygulama bildirim alanında çalışmaya devam eder, oturumların açık kalır; tamamen kapatmak için bildirim alanındaki simgeye sağ tıklayıp Çıkış'ı seç.", goCode: "Code oturumlarına git",
  linAppTitle: "Ubuntu uygulaması", linAppLead: "Terminal kullanmadan: aşağıdaki kurulum komutu uygulama menüsüne \"Hürzeka Code\" kısayolunu da ekler. Uygulama kendi penceresinde bu siteyi açar; Code sekmesindeki \"Yeni oturum\" düğmesiyle bilgisayarından bir klasör seçip oturum başlatırsın. Dosyalar ve komutlar yine senin bilgisayarında çalışır.",
  linAppNote: "Menüde görünmezse terminalde \"hurzeka app\" yaz. Pencere, sistemdeki WebKitGTK bileşeniyle çizilir (Ubuntu masaüstünde çoğunlukla kuruludur; yoksa: sudo apt install libwebkit2gtk-4.1-0). Bileşen yoksa uygulama Chrome penceresinde ya da varsayılan tarayıcıda açılır. Pencereyi kapatınca açık oturumların bağlantısı kesilir; yazışmalar burada kalır.",
  s1: "1. Kur", s2: "2. Bilgisayarı bağla", s3: "3. Kullan", os: "İşletim sistemi", copy: "Kopyala", copied: "Kopyalandı", direct: "Kurulum betiği yerine dosyayı doğrudan indir:",
  winNote: "PowerShell'e yapıştır. Program henüz imzalı değil; Windows ilk çalıştırmada uyarı gösterebilir.", linNote: "Terminale yapıştır. Program ~/.local/bin klasörüne kurulur, yönetici yetkisi gerekmez.",
  connect: "Terminalde hurzeka yazınca bir bağlantı ve 8 karakterli kod görürsün. Kodu buraya yaz.", code: "Bağlantı kodu", check: "Devam", approve: "Bu bilgisayarı bağla", cancel: "Vazgeç",
  ask: "Bu bilgisayar hesabına bağlanmak istiyor:", warn: "Yalnızca az önce kendi terminalinde başlattığın bağlantıyı onayla. Kodu sana başka biri gönderdiyse onaylama.", linked: "Bağlandı. Terminale dönebilirsin.",
  use: "Proje klasörüne geç ve programı başlat. Ne istediğini kendi cümlelerinle yaz.", devices: "Bağlı bilgisayarlar", none: "Henüz bağlı bilgisayar yok.", added: "Bağlandı: {d}", last: "Son kullanım: {d}", never: "Hiç kullanılmadı", remove: "Bağlantıyı kaldır", confirmRemove: "Bu bilgisayarın bağlantısı kaldırılsın mı?",
  usage: "Son 30 gün: {a} yanıt, {t} token", how: "Nasıl çalışır", h1: "Model Hürzeka sunucusunda çalışır; dosya okuma, yazma ve komutlar senin bilgisayarında yapılır.", h2: "Programın dosya araçları yalnızca başlattığın klasörün içinde çalışır. Dosya değişiklikleri ve komutlar onayını ister; oturum boyunca izin verebilir ya da tamamen otomatik moda geçebilirsin. Onayladığın ya da otomatik modda çalışan komut bilgisayarında senin yetkinle çalışır.",
  h3: "Modelin okuduğu dosya içerikleri ve komut çıktıları yanıt üretilebilsin diye sunucuya gönderilir. Uzaktan kontrol kapalıyken bunlar veritabanına yazılmaz; konuşma senin bilgisayarında durur. Uzaktan kontrol açıkken (Windows uygulamasında hep açıktır) oturumun yazışması, komut çıktıları ve onay kartlarındaki dosya değişiklikleriyle birlikte, ayrıca bilgisayarın adı, kullanıcı adı, internet ve yerel ağ adresleri, program kapansa da okuyabilmen için sunucuda saklanır. Bir oturumu sağ panelden silebilirsin; hesabını silince hepsi silinir.", h4: "Harcanan token'lar paket bakiyenden düşer. Çok adımlı işlerde sohbete göre daha fazla token harcanır.", h5: "MCP sunucuları bağlanabilir: \"hurzeka mcp add <ad> <komut ya da adres>\" ile ekle ya da proje klasörüne .mcp.json koy. Araçları bilgisayarında çalışır, her çağrı için onayın istenir.",
  off: "Paketinde Code özelliği yok.", back: "Sohbete dön", e_code_unknown: "Kod bulunamadı ya da süresi doldu. Terminalde yeniden başlat.", e_consent_required: "Önce sohbet sayfasında yurt dışına aktarım rızasını vermen gerekiyor.",
};
const en: typeof tr = {
  title: "Hürzeka Code", lead: "A coding assistant that works on your own computer, in your project folder. It reads the code, finds the bug, proposes the change and runs the tests. It asks you before writing a file or running a command.",
  demo: "Sample session: the program runs the tests, finds the faulty line, fixes it after approval and runs the tests again.",
  appTitle: "Windows app", appLead: "No terminal needed: download the app and open it. It opens this site in its own window; with \"New session\" in the Code tab you pick a folder on your computer and start a session. Files and commands still run on your computer.", appGet: "Download the installer", appPlain: "Single file, no install:", appSetupNote: "Setup finishes in one click: it asks nothing, adds a \"Hürzeka Code\" shortcut to the Start menu and the desktop, and opens the app. Right-click the Start menu icon to pin it to Start or the taskbar. No administrator rights needed; install once, new versions are installed from inside the app in one click.",
  appNote: "The program is not signed yet; Windows may warn on first run (\"More info\" > \"Run anyway\"). The app opens in its own window using the WebView2 component that ships with Windows; without it, it falls back to an Edge or Chrome window. Closing the window keeps the app running in the notification area with your sessions open; to quit, right-click the icon there and choose Quit.", goCode: "Go to Code sessions",
  linAppTitle: "Ubuntu app", linAppLead: "No terminal needed: the install command below also adds a \"Hürzeka Code\" entry to your application menu. The app opens this site in its own window; use \"New session\" on the Code tab to pick a folder on your computer and start. Files and commands still run on your computer.",
  linAppNote: "If it does not show in the menu, type \"hurzeka app\" in a terminal. The window is drawn with the system's WebKitGTK component (usually present on Ubuntu desktop; if not: sudo apt install libwebkit2gtk-4.1-0). Without it the app opens in a Chrome window or your default browser. Closing the window disconnects open sessions; conversations stay here.",
  s1: "1. Install", s2: "2. Connect the computer", s3: "3. Use it", os: "Operating system", copy: "Copy", copied: "Copied", direct: "Or download the file directly instead of the install script:",
  winNote: "Paste into PowerShell. The program is not signed yet; Windows may show a warning on first run.", linNote: "Paste into a terminal. It installs to ~/.local/bin and needs no administrator rights.",
  connect: "When you type hurzeka in a terminal you get a link and an 8-character code. Enter the code here.", code: "Connection code", check: "Continue", approve: "Connect this computer", cancel: "Cancel",
  ask: "This computer wants to connect to your account:", warn: "Only approve a connection you just started in your own terminal. If someone else sent you the code, do not approve it.", linked: "Connected. You can go back to the terminal.",
  use: "Go to your project folder and start the program. Say what you want in your own words.", devices: "Connected computers", none: "No computer is connected yet.", added: "Connected: {d}", last: "Last used: {d}", never: "Never used", remove: "Remove connection", confirmRemove: "Remove this computer's connection?",
  usage: "Last 30 days: {a} answers, {t} tokens", how: "How it works", h1: "The model runs on the Hürzeka server; reading and writing files and running commands happen on your computer.", h2: "The program's file tools work only inside the folder you start it in. File changes and commands need your approval; you can allow them for the session or switch to fully automatic mode. A command you approve, or one run in automatic mode, runs on your computer with your rights.",
  h3: "File contents the model reads and command output are sent to the server so an answer can be produced. While remote control is off they are not written to the database; the conversation lives on your computer. While remote control is on (always, in the Windows app) the session's conversation, including command output and the file changes shown on approval cards, and the computer's name, user name, internet and local network addresses are stored on the server so you can read them after the program closes. You can delete a session from its side panel; deleting your account deletes them all.", h4: "Tokens used are taken from your plan balance. Multi-step work uses more tokens than chat.", h5: "You can connect MCP servers: add one with \"hurzeka mcp add <name> <command or url>\" or put a .mcp.json in the project folder. Their tools run on your computer and each call asks for your approval.",
  off: "Your plan does not include Code.", back: "Back to chat", e_code_unknown: "Code not found or expired. Start again in the terminal.", e_consent_required: "First give the transfer consent on the chat page.",
};
type Device = { id: string; name: string; created_at: string; last_used: string | null };
type Info = { devices: Device[]; usage: { answers: number; tokens: number }; enabled: boolean };
const CMD = { linux: "curl -fsSL https://hurzeka.com/indir/kur.sh | sh", windows: "irm https://hurzeka.com/indir/kur.ps1 | iex" };

function Command({ text, c }: { text: string; c: typeof tr }) {
  const [done, setDone] = useState(false);
  return <div className="cmd"><code>{text}</code><button className="btn" onClick={() => { void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }); }}><span role="status">{done ? c.copied : c.copy}</span></button></div>;
}

export default function CodePage() {
  const { lang, err } = usePrefs(), c = lang === "tr" ? tr : en, { setUser } = useSession(), [params, setParams] = useSearchParams();
  const [os, setOs] = useState<"windows" | "linux">(navigator.userAgent.includes("Windows") ? "windows" : "linux");
  const [info, setInfo] = useState<Info>(), [code, setCode] = useState(params.get("kod") ?? ""), [device, setDevice] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false), [linked, setLinked] = useState(false);
  const say = (e: unknown) => { const k = codeOf(e); if (k === "unauthorized") return setUser(null); setError((c as Record<string, string>)["e_" + k] ?? err(k)); };
  const load = () => api<Info>("/code/devices").then(setInfo, say);
  const look = async (value: string) => { setBusy(true); setError(""); setLinked(false); try { setDevice((await api<{ name: string }>("/code/pending?code=" + encodeURIComponent(value))).name); } catch (e) { setDevice(""); say(e); } setBusy(false); };
  const [sum, setSum] = useState(""), [setup, setSetup] = useState("");
  useEffect(() => { void fetch("/indir/SHA256SUMS").then(r => r.ok ? r.text() : "").then(x => { setSum(/^(\w+)\s+hurzeka-code-windows-amd64\.exe$/m.exec(x)?.[1] ?? ""); setSetup(/^(\w+)\s+hurzeka-kurulum-windows\.exe$/m.exec(x)?.[1] ?? ""); }, () => {}); }, []);
  useEffect(() => { void load(); if (params.get("kod")) { void look(params.get("kod")!); setParams({}, { replace: true }); } }, []);
  const when = (d: string) => new Date(d).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" });
  async function approve() { setBusy(true); setError(""); try { await api("/code/approve", "POST", { code }); setLinked(true); setDevice(""); setCode(""); [4000, 9000].forEach(ms => setTimeout(load, ms)); } catch (e) { say(e); } setBusy(false); }
  async function remove(d: Device) { if (!confirm(c.confirmRemove)) return; try { await api("/code/devices/" + d.id, "DELETE"); void load(); } catch (e) { say(e); } }
  return <div className="codepage">
    <header className="top"><Logo /><nav><PrefButtons /><Link className="btn" to="/sohbet">{c.back}</Link></nav></header>
    <main>
      <section className="code-hero"><div><h1>{c.title}</h1><p>{c.lead}</p></div><TerminalDemo label={c.demo} /></section>
      {info && !info.enabled && <p className="error" role="alert">{c.off}</p>}
      {os === "windows" && <section className="box"><h2>{c.appTitle}</h2><p>{c.appLead}</p><p><a className="btn primary" href={"/indir/hurzeka-kurulum-windows.exe" + (setup ? "?v=" + setup : "")} download="Hurzeka-Code-Kurulum.exe">{c.appGet}</a></p><p className="small">{c.appSetupNote}</p><p className="small">{c.appNote}</p><p className="small">{c.appPlain} <a href={"/indir/hurzeka-code-windows-amd64.exe" + (sum ? "?v=" + sum : "")} download="Hurzeka-Code.exe">Hurzeka-Code.exe</a></p></section>}
      {os === "linux" && <section className="box"><h2>{c.linAppTitle}</h2><p>{c.linAppLead}</p><p className="small">{c.linAppNote}</p></section>}
      <section className="box"><h2>{c.s1}</h2><Segments<"windows" | "linux"> label={c.os} value={os} options={[["windows", "Windows"], ["linux", "Ubuntu / Linux"]]} onChange={setOs} />
        <Command text={CMD[os]} c={c} /><p className="small">{os === "windows" ? c.winNote : c.linNote}</p>
        <p className="small">{c.direct} {os === "windows" ? <a href="/indir/hurzeka-windows-amd64.exe" download>hurzeka-windows-amd64.exe</a> : <><a href="/indir/hurzeka-linux-amd64" download>hurzeka-linux-amd64</a>, <a href="/indir/hurzeka-linux-arm64" download>hurzeka-linux-arm64</a></>}</p></section>
      <section className="box"><h2>{c.s2}</h2><p>{c.connect}</p>
        {device ? <div className="link-ask"><p>{c.ask}</p><p className="device">{device}</p><p className="small">{c.warn}</p><div className="acts"><button className="btn primary" disabled={busy} onClick={approve}>{c.approve}</button><button className="btn" onClick={() => { setDevice(""); setCode(""); }}>{c.cancel}</button></div></div>
          : <form className="link-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void look(code); }}><label>{c.code}<input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="ABCD-2345" autoComplete="off" spellCheck={false} maxLength={12} required /></label><button className="btn primary" disabled={busy || code.replace(/[^A-Za-z0-9]/g, "").length !== 8}>{c.check}</button></form>}
        <p role="status" className={linked ? "ok-note" : ""}>{linked ? <>{c.linked} <Link to="/sohbet#code">{c.goCode}</Link></> : ""}</p>{error && <p className="error" role="alert">{error}</p>}</section>
      <section className="box"><h2>{c.s3}</h2><p>{c.use}</p><Command text={os === "windows" ? "cd C:\\projelerim\\sitem; hurzeka" : "cd ~/projelerim/sitem && hurzeka"} c={c} /></section>
      {info?.enabled && <Remote />}
      <section className="box"><h2>{c.devices}</h2>{!info ? null : !info.devices.length ? <p className="small">{c.none}</p> : <ul className="devices">{info.devices.map(d => <li key={d.id}><span><strong>{d.name}</strong><small>{c.added.replace("{d}", when(d.created_at))} · {d.last_used ? c.last.replace("{d}", when(d.last_used)) : c.never}</small></span><button className="btn" onClick={() => remove(d)}>{c.remove}</button></li>)}</ul>}
        {info && <p className="small">{c.usage.replace("{a}", info.usage.answers.toLocaleString(lang)).replace("{t}", info.usage.tokens.toLocaleString(lang))}</p>}</section>
      <section className="box"><h2>{c.how}</h2><ul className="plain">{[c.h1, c.h2, c.h3, c.h4, c.h5].map(x => <li key={x}>{x}</li>)}</ul></section>
    </main>
  </div>;
}
