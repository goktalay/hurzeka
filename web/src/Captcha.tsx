import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { usePrefs } from "./i18n";
export type Solved = { salt: string; n: number; sig: string };
/** "Robot değilim" kutusu. Her deneme yeni bulmaca ister; `key` değiştirilerek sıfırlanır. */
export default function Captcha({ onSolved }: { onSolved(s: Solved | null): void }) {
  const { t } = usePrefs();
  const [state, setState] = useState<"idle" | "busy" | "ok" | "bad">("idle"), worker = useRef<Worker>(null), timer = useRef(0);
  useEffect(() => () => { worker.current?.terminate(); clearTimeout(timer.current); }, []);
  async function solve() {
    if (state === "busy" || state === "ok") return;
    setState("busy");
    try {
      const p = await api<{ salt: string; challenge: string; max: number; sig: string }>("/captcha");
      const w = new Worker(new URL("./pow.worker.ts", import.meta.url), { type: "module" }); worker.current = w;
      w.onerror = () => setState("bad");
      w.onmessage = (e: MessageEvent<number>) => {
        w.terminate(); if (e.data < 0) return setState("bad");
        setState("ok"); onSolved({ salt: p.salt, n: e.data, sig: p.sig });
        timer.current = window.setTimeout(() => { setState("idle"); onSolved(null); }, 9 * 60_000);
      };
      w.postMessage(p);
    } catch { setState("bad"); }
  }
  return <button type="button" className={"captcha " + state} role="checkbox" aria-checked={state === "ok"} aria-busy={state === "busy"} onClick={solve}>
    <span className="box"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>{t(state === "busy" ? "captchaBusy" : state === "ok" ? "captchaOk" : state === "bad" ? "captchaBad" : "captcha")}</button>;
}
