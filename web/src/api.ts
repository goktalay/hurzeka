export type User = { email: string; name: string };
export type FileInfo = { id: string; name: string; kind: "image" | "document"; size: number; truncated: boolean };
export type Msg = { role: "user" | "assistant"; content: string; blocked?: boolean; files?: FileInfo[]; note?: "length"; error?: string; thinking?: boolean };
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
export const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : "generic");

export type ChatEvent = { type: "start"; conversation_id: string; title: string | null } | { type: "delta"; text: string } | { type: "thinking" | "blocked" | "length" | "done" } | { type: "error"; code: string };
export async function chat(body: unknown, signal: AbortSignal, on: (e: ChatEvent) => void) {
  const r = await check(await fetch("/api/chat", { method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "", finished = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += value;
    const parts = buf.split("\n\n");
    buf = parts.pop()!;
    for (const p of parts) if (p.startsWith("data: ")) { const e = JSON.parse(p.slice(6)) as ChatEvent; if (e.type === "done") finished = true; on(e); }
  }
  if (!finished) throw new ApiError("generic", 0);
}
