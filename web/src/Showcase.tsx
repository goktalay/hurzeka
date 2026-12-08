import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { usePrefs } from "./i18n";
import TerminalDemo from "./TerminalDemo";

const tr = {
  title: "Tek sohbette, işin tamamı.", lead: "Soru sormaktan fazlası: dosyanı okur, internette arar, kodunu düzeltir, sonucu dosya olarak verir.",
  search: "İnternette arar, kaynağını gösterir", searchB: "Güncel bilgi gerektiğinde web'de arar, sayfaları okur ve her bilginin yanına kaynağını koyar.", q: "bugün hangi maçlar var", srcs: ["resmî fikstür", "spor haberi", "canlı skor"],
  docs: "Belgeyi okur, dosyayı hazırlar", docsB: "PDF, Word, Excel ve PowerPoint'i okur. Yanıtı istersen Word, Excel, sunum, PDF ya da kod dosyası olarak indirirsin.",
  images: "Görseli anlar", imagesB: "Fotoğraf, ekran görüntüsü, el yazısı, tablo. Gösterdiğini okur ve yorumlar.", seen: "fatura · 3 kalem · toplam 1.24 ₺",
  media: "Videoyu ve sesi çözer", mediaB: "Toplantı kaydını, dersi ya da videoyu yazıya döker, özetler. İstersen sen de konuşarak yazarsın.",
  faces: "Yüzleri gruplar", facesB: "Videodaki ya da fotoğraflardaki yüzleri bulur ve aynı kişiye ait olanları bir araya getirir.", person: "Kişi",
  archive: "Arşivi açar", archiveB: "Zip, rar ve 7z dosyalarını hiçbir şeyi çalıştırmadan açar; içindeki dosyaları tek tek inceler.",
  model: "3B modeli gösterir, dönüştürür", modelB: "STL, OBJ, 3MF, GLB ve STEP dosyalarını ekranda döndürür, ölçülerini verir ve başka biçime çevirir.",
  repo: "GitHub deposunu okur", repoB: "Açık bir deponun bağlantısını yapıştır; kodu indirir, yapısını çıkarır ve sorularını koda bakarak yanıtlar.",
  think: "Gerektiğinde düşünür", thinkB: "Zor soruda önce adım adım düşünür, sonra yanıtlar. Düşüncesini görmek senin elinde.", thinking: "düşünüyor",
  code: "Hürzeka Code", codeTag: "Yeni", codeB: "Windows ve Ubuntu'ya kurulan yazılım yardımcısı. Proje klasöründe çalışır: kodu okur, hatayı bulur, değişikliği gösterir, testleri çalıştırır. Dosyana dokunmadan ve komut çalıştırmadan önce sana sorar.", codeCta: "Code'u kur", codeDemo: "Örnek oturum: program testleri çalıştırıyor, hatalı satırı buluyor, onay alıp düzeltiyor ve testleri yeniden çalıştırıyor.",
  c1: "Kodu okur ve arar", c2: "Değişikliği satır satır gösterir", c3: "Her adımda onayını alır",
  p1: "Sunucumuzda kalır", p1B: "Yazışman ve dosyaların kendi sunucumuzda işlenir; reklam için kullanılmaz, başkasına satılmaz.", p2: "Açık metin, açık rıza", p2B: "KVKK aydınlatma metni ve açık rıza kayıt sırasında önüne gelir. Neyi neden işlediğimizi açıkça yazarız.", p3: "Verin senin", p3B: "Bütün verini tek dosya olarak indirebilir, hesabını ve içindekileri istediğin an silebilirsin.",
};
const en: typeof tr = {
  title: "One chat, the whole job.", lead: "More than questions: it reads your file, searches the web, fixes your code and hands the result back as a file.",
  search: "Searches the web, shows its sources", searchB: "When fresh information is needed it searches, reads the pages and puts the source next to every fact.", q: "which matches are on today", srcs: ["official fixtures", "sports news", "live scores"],
  docs: "Reads documents, prepares files", docsB: "Reads PDF, Word, Excel and PowerPoint. Download the answer as a Word, Excel, slide, PDF or code file.",
  images: "Understands images", imagesB: "Photos, screenshots, handwriting, tables. It reads and interprets what you show it.", seen: "invoice · 3 items · total ₺1,240",
  media: "Transcribes video and audio", mediaB: "Turns a meeting recording, lecture or video into text and a summary. You can dictate too.",
  faces: "Groups faces", facesB: "Finds the faces in a video or photos and puts the ones that belong to the same person together.", person: "Person",
  archive: "Opens archives", archiveB: "Unpacks zip, rar and 7z files without running anything and examines the files one by one.",
  model: "Shows and converts 3D models", modelB: "Spins STL, OBJ, 3MF, GLB and STEP files on screen, gives the dimensions and converts between formats.",
  repo: "Reads GitHub repositories", repoB: "Paste the link of a public repository; it downloads the code, maps the structure and answers from the code.",
  think: "Thinks when it matters", thinkB: "On a hard question it reasons step by step before answering. Seeing the reasoning is up to you.", thinking: "thinking",
  code: "Hürzeka Code", codeTag: "New", codeB: "A coding assistant for Windows and Ubuntu. It works in your project folder: reads the code, finds the bug, shows the change, runs the tests. It asks you before touching a file or running a command.", codeCta: "Install Code", codeDemo: "Sample session: the program runs the tests, finds the faulty line, fixes it after approval and runs the tests again.",
  c1: "Reads and searches the code", c2: "Shows every change line by line", c3: "Gets your approval at each step",
  p1: "Stays on our server", p1B: "Your chats and files are processed on our own server; never used for ads, never sold.", p2: "Plain notice, explicit consent", p2B: "The KVKK privacy notice and explicit consent are shown at sign-up. We state plainly what we process and why.", p3: "Your data is yours", p3B: "Download everything as one file, or delete your account and its contents whenever you want.",
};
const I = ({ d }: { d: string }) => <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const ICON = {
  search: "M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M16 16l4 4", docs: "M7 3.5h7l4 4V20.5H7zM14 3.5v4h4M10 12h5M10 15.5h5", images: "M4 5.5h16v13H4zM4 15l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5h.01",
  media: "M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3", faces: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M4 19c0-3 2-4.8 5-4.8s5 1.8 5 4.8M16.5 5.2a3 3 0 0 1 0 5.6M17.5 14.5c1.7.6 2.5 2.1 2.5 4.5",
  archive: "M4 7.5 6 4.5h12l2 3v12H4zM4 7.5h16M12 4.5v3M12 10v1.5M12 13.5V15", model: "M12 3.5 19.5 7.75v8.5L12 20.5l-7.5-4.25v-8.5zM4.5 7.75 12 12l7.5-4.25M12 12v8.5",
  repo: "M7 4.5v15M7 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M7 19.5a2.5 2.5 0 1 0 0-5M17 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M17 9.5c0 3.5-4 3-8 5",
  think: "M9.5 18.5h5M10 21h4M8.5 15.5C6.5 14.3 5.5 12.3 5.5 10.2a6.5 6.5 0 0 1 13 0c0 2.1-1 4.1-3 5.3z", code: "M8.5 8 4.5 12l4 4M15.5 8l4 4-4 4M13.5 5.5l-3 13",
  lock: "M6 10.5h12v9.5H6zM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5", shield: "M12 3l7 3v5.5c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5V6zM9 12l2.2 2.2L15.5 10", down: "M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14",
  check: "M5 12.5 10 17.5 19.5 7",
};

/** Görünür olunca kartları sırayla ortaya çıkarır; hareketi kısıtlayan ayarda hepsi baştan görünür. */
function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>(".rv") ?? [])];
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) { items.forEach(x => x.classList.add("in")); return; }
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px", threshold: .12 });
    items.forEach(x => io.observe(x)); return () => io.disconnect();
  }, []);
  return ref;
}
const Card = ({ icon, title, body, children, n }: { icon: keyof typeof ICON; title: string; body: string; children: ReactNode; n: number }) =>
  <article className="card rv" style={{ "--n": n % 3 } as React.CSSProperties}><div className="vis" aria-hidden="true">{children}</div><h3><I d={ICON[icon]} />{title}</h3><p>{body}</p></article>;

export default function Showcase() {
  const { lang } = usePrefs(), c = lang === "tr" ? tr : en, ref = useReveal();
  return <div className="showcase" ref={ref}>
    <header className="rv"><h2>{c.title}</h2><p>{c.lead}</p></header>
    <div className="code-card rv"><div><span className="tag">{c.codeTag}</span><h3><I d={ICON.code} />{c.code}</h3><p>{c.codeB}</p>
      <ul>{[c.c1, c.c2, c.c3].map(x => <li key={x}><I d={ICON.check} />{x}</li>)}</ul><Link className="btn primary" to="/code">{c.codeCta}</Link></div><TerminalDemo label={c.codeDemo} /></div>
    <div className="cards">
      <Card n={0} icon="search" title={c.search} body={c.searchB}><div className="v-search"><span className="bar"><I d={ICON.search} /><b>{c.q}</b></span>{c.srcs.map((x, i) => <span className="src" key={x}><i>{i + 1}</i>{x}</span>)}</div></Card>
      <Card n={1} icon="docs" title={c.docs} body={c.docsB}><div className="v-docs">{["PDF", "DOCX", "XLSX", "PPTX"].map((x, i) => <span key={x} style={{ "--i": i } as React.CSSProperties}>{x}</span>)}</div></Card>
      <Card n={2} icon="images" title={c.images} body={c.imagesB}><div className="v-image"><svg viewBox="0 0 120 70"><rect x="14" y="10" width="46" height="5" rx="2.5" /><rect x="14" y="24" width="92" height="3" rx="1.5" /><rect x="14" y="33" width="92" height="3" rx="1.5" /><rect x="14" y="42" width="92" height="3" rx="1.5" /><rect x="70" y="54" width="36" height="6" rx="3" className="hot" /></svg><i className="scan" /><span className="chip">{c.seen}</span></div></Card>
      <Card n={3} icon="media" title={c.media} body={c.mediaB}><div className="v-wave">{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ "--i": i, "--h": `${30 + ((i * 37) % 60)}%` } as React.CSSProperties} />)}<span className="chip">00:42</span></div></Card>
      <Card n={4} icon="faces" title={c.faces} body={c.facesB}><div className="v-faces">{[0, 1].map(g => <div key={g}><span>{c.person} {g + 1}</span><p>{Array.from({ length: 3 - g }, (_, i) => <i key={i} className={"f" + g} style={{ "--i": i + g * 3 } as React.CSSProperties}><svg viewBox="0 0 24 24"><circle cx="12" cy="9.5" r="3.6" /><path d="M5 20c.6-3.6 3.2-5.4 7-5.4s6.4 1.8 7 5.4" /></svg></i>)}</p></div>)}</div></Card>
      <Card n={5} icon="archive" title={c.archive} body={c.archiveB}><div className="v-zip"><span className="zip">proje.zip</span>{["src/main.py", "README.md", "veri/2026.csv"].map((x, i) => <span key={x} className="row" style={{ "--i": i } as React.CSSProperties}><I d={ICON.docs} />{x}</span>)}</div></Card>
      <Card n={6} icon="model" title={c.model} body={c.modelB}><div className="v-cube"><div className="cube">{["f", "b", "l", "r", "t", "d"].map(x => <i key={x} className={x} />)}</div><span className="chip">40 × 40 × 40 mm</span></div></Card>
      <Card n={7} icon="repo" title={c.repo} body={c.repoB}><div className="v-repo"><svg viewBox="0 0 200 80"><path className="line" d="M10 60H190" /><path className="line b" d="M50 60C70 60 70 24 92 24H130C150 24 150 60 168 60" />{[[10, 60], [50, 60], [92, 24], [130, 24], [110, 60], [168, 60], [190, 60]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4.5" style={{ "--i": i } as React.CSSProperties} />)}</svg><span className="chip">github.com/…</span></div></Card>
      <Card n={8} icon="think" title={c.think} body={c.thinkB}><div className="v-think"><span className="dots"><i /><i /><i /></span><b>{c.thinking}</b><span className="ln" /><span className="ln s" /><span className="ln" /></div></Card>
    </div>
    <div className="trust">{([["lock", c.p1, c.p1B], ["shield", c.p2, c.p2B], ["down", c.p3, c.p3B]] as const).map(([k, h, b], i) => <div key={k} className="rv" style={{ "--n": i } as React.CSSProperties}><I d={ICON[k]} /><h3>{h}</h3><p>{b}</p></div>)}</div>
  </div>;
}
