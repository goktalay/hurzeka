export type User = { email: string; name: string; admin: boolean; tokens: number | null; plan: string | null; avatar: number | null; features: Feature[]; consent: boolean; invites?: number; unread?: number };
export const FEATURES = ["think", "search", "documents", "images", "office", "voice", "media", "faces", "archive", "model", "code"] as const;
export type Feature = (typeof FEATURES)[number];
export type Conf = { title: string; instructions: string; length: "short" | "normal" | "long"; creativity: "precise" | "balanced" | "creative"; links: string[] };
/** Sırada bekleyen istek. error: başlatılamadıysa nedeni. started: sohbet boştaydı, sıraya girmeden başladı. */
export type Queued = { id: number; text: string; error: string | null; files: string[]; started?: boolean };
/** Yanıttaki dosya blokları (server/office.py ile aynı biçim). */
export const OFFICE = /^:::dosya[ \t]+([^\n]+?\.(?:docx|pptx|xlsx|pdf|txt|md|csv|tsv|json|xml|html|htm|css|scss|js|mjs|ts|tsx|jsx|vue|svelte|py|java|kt|swift|c|h|cpp|hpp|cs|go|rs|php|rb|pl|lua|r|sql|sh|bat|ps1|yaml|yml|toml|ini|cfg|conf|env|properties|gradle|log|tex|svg|srt|vtt|ino|scad|gcode))[ \t]*\n([\s\S]*?)(?:\n:::[ \t]*$|(?![\s\S]))/gim;
/** Medya stüdyosu bloğu: sunucu işlemleri uygular, sonuç sohbette görünür. */
export const MEDIA_BLOCK = /^:::medya[ \t]+([^\n]+?\.(?:png|jpe?g|webp|gif|mp4|webm|mp3|wav|ogg|m4a))[ \t]*\n([\s\S]*?)(?:\n:::[ \t]*$|(?![\s\S]))/gim;
export type FileInfo = { id: string; name: string; kind: "image" | "document" | "media" | "archive" | "model"; size: number; truncated: boolean; state: string; progress: number; meta: { entries?: number; size?: number[]; faces?: number; parts?: number; solid?: boolean; volume?: number | null; area?: number; cad?: boolean } };
export type Msg = { id?: number; role: "user" | "assistant"; content: string; blocked?: boolean; confirm?: boolean; files?: FileInfo[]; note?: "length"; error?: string; thinking?: boolean; reasoning?: string; think_seconds?: number; tokens_in?: number; tokens_out?: number; sources?: Source[]; steps?: Step[]; rating?: number };
export type Source = { title: string; url: string };
export type Step = { step: "search" | "read" | "repo" | "failed"; items: string[] };
export class ApiError extends Error { constructor(public code: string, public status: number) { super(code); } }

async function check(r: Response) {
  if (r.ok) return r;
  let code = "generic";
  try { const d = (await r.json()).detail; code = typeof d === "string" ? d : "invalid"; } catch { /* gövde JSON değil */ }
  throw new ApiError(r.status === 413 && code === "generic" ? "file_too_large" : code, r.status);
}
export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const r = await fetch("/api" + path, { method, body: form ? body : body === undefined ? undefined : JSON.stringify(body), headers: form || body === undefined ? {} : { "Content-Type": "application/json" } });
  return (await check(r)).json();
}
/** fetch yükleme ilerlemesini bildirmediği için XMLHttpRequest. */
export function upload<T>(path: string, body: FormData, signal: AbortSignal, on: (sent: number) => void) {
  return new Promise<T>((resolve, reject) => {
    const x = new XMLHttpRequest(), stop = () => x.abort();
    x.open("POST", "/api" + path);
    x.upload.onprogress = e => { if (e.lengthComputable) on(e.loaded / e.total); };
    x.upload.onload = () => on(1);
    x.onload = () => { check(new Response(x.responseText, { status: x.status })).then(r => r.json()).then(resolve, reject); };
    x.onerror = x.onabort = () => reject(new ApiError("generic", 0));
    x.onloadend = () => signal.removeEventListener("abort", stop);
    signal.addEventListener("abort", stop); x.send(body);
  });
}
export async function download(path: string, name: string) {
  const url = URL.createObjectURL(await (await check(await fetch("/api" + path))).blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
/** Sunucu yanıt vermese bile ekranı kapatır; tam sayfa geçişi bellekteki sohbetleri de temizler. Diğer sekmeler de çıkar. */
export async function logout() {
  try { // bu tarayıcıya artık bu üyenin mesaj bildirimi gelmesin
    const sub = await (await navigator.serviceWorker?.getRegistration("/"))?.pushManager.getSubscription();
    if (sub) { await fetch("/api/talk/push/off", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }), signal: AbortSignal.timeout(3000) }); await sub.unsubscribe(); }
  } catch { /* bildirim yok ya da kapatılamadı */ }
  try { await fetch("/api/logout", { method: "POST", signal: AbortSignal.timeout(5000) }); } catch { /* aşağıda oturum yeniden denetlenir */ }
  try { localStorage.setItem("hz-logout", String(Date.now())); } catch { /* depolama kapalı */ }
  location.replace("/");
}
export async function transcribe(audio: Blob, lang: string) {
  return ((await (await check(await fetch("/api/speech?lang=" + lang, { method: "POST", body: audio }))).json()) as { text: string }).text;
}
export const codeOf = (e: unknown) => (typeof e === "string" ? e : e instanceof ApiError ? e.code : "generic");

export type ChatEvent = { type: "start"; conversation_id: string; title: string | null; asked?: number | null } | { type: "delta"; text: string } | { type: "blocked" | "confirm" | "length" | "done" | "next" } | { type: "error"; code: string } | { type: "saved"; id: number; seconds: number; tokens_in: number; tokens_out: number } | { type: "think"; text: string } | { type: "balance"; tokens: number } | ({ type: "search" } & Step) | { type: "sources"; sources: Source[] } | { type: "file"; file: FileInfo };
async function events(r: Response, on: (e: ChatEvent) => void) {
  const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "", finished = false;
  for (;;) {
    // Sunucu 15 saniyede bir satır yollar; 45 saniye sessizlik bağlantının öldüğünü gösterir (arka plana alınan sayfa).
    let timer = 0;
    const quiet = new Promise<never>((_, no) => { timer = window.setTimeout(() => { void reader.cancel().catch(() => {}); no(new ApiError("generic", 0)); }, 45_000); });
    const { done, value } = await Promise.race([reader.read(), quiet]).finally(() => clearTimeout(timer));
    if (done) break;
    buf += value;
    const parts = buf.split("\n\n");
    buf = parts.pop()!;
    for (const p of parts) if (p.startsWith("data: ")) { const e = JSON.parse(p.slice(6)) as ChatEvent; if (e.type === "done") finished = true; on(e); }
  }
  if (!finished) throw new ApiError("generic", 0);
}
export async function chat(body: unknown, signal: AbortSignal, on: (e: ChatEvent) => void) {
  await events(await check(await fetch("/api/chat", { method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })), on);
}
/** Sohbette süren üretime bağlanır; olaylar baştan gelir. Süren üretim yoksa false döner. */
export async function follow(cid: string, signal: AbortSignal, on: (e: ChatEvent) => void) {
  const r = await check(await fetch(`/api/conversations/${cid}/live`, { signal }));
  if (r.status === 204) return false;
  await events(r, on); return true;
}
/** Hata sunucudan gelmediyse bağlantı kopmuştur. */
export const lost = (e: unknown) => !(e instanceof ApiError) || !e.status;
