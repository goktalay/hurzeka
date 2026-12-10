import { useEffect, useRef } from "react";

const LIMIT = { side: [200, 480, 280], panel: [260, 720, 336] } as const; // en az, en çok, varsayılan (px)
const saved = (k: "side" | "panel") => { try { const v = Number(localStorage.getItem(`hz-${k}-w`)); return v >= LIMIT[k][0] && v <= LIMIT[k][1] ? v : 0; } catch { return 0; } };
/** Kayıtlı panel genişlikleri; sohbet ekranının kök öğesine stil olarak verilir. */
export const panelWidths = () => ({ ...(saved("side") ? { "--side-w": saved("side") + "px" } : {}), ...(saved("panel") ? { "--panel-w": saved("panel") + "px" } : {}) }) as React.CSSProperties;

/** Sol ya da sağ panelin kenarındaki tutamak: sürükleyince genişlik değişir ve hatırlanır. Çift tıklama varsayılana döndürür; klavyede ok tuşları. */
export default function Resizer({ which, label }: { which: "side" | "panel"; label: string }) {
  const ref = useRef<HTMLDivElement>(null), [min, max, base] = LIMIT[which], name = `--${which}-w`;
  const root = () => ref.current!.parentElement!, width = (q: string) => root().querySelector(":scope>" + q)?.getBoundingClientRect().width ?? 0, now = () => width(which === "side" ? "aside" : ".drawer") || base;
  const set = (w: number, keep = true) => { const v = Math.round(Math.max(min, Math.min(max, w, root().clientWidth - 360 - width(which === "side" ? ".drawer" : "aside")))); root().style.setProperty(name, v + "px"); ref.current!.setAttribute("aria-valuenow", String(v)); if (keep) try { localStorage.setItem(`hz-${which}-w`, String(v)); } catch { /* depolama kapalı */ } };
  useEffect(() => { ref.current!.setAttribute("aria-valuenow", String(Math.round(now()))); }, []);
  function down(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button) return; e.preventDefault(); const el = e.currentTarget, box = root().getBoundingClientRect(); el.setPointerCapture(e.pointerId); el.classList.add("on"); document.body.classList.add("resizing");
    const move = (m: PointerEvent) => set(which === "side" ? m.clientX - box.left : box.right - m.clientX, false);
    const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); el.classList.remove("on"); document.body.classList.remove("resizing"); set(now()); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  }
  function key(e: React.KeyboardEvent) { const d = e.key === "ArrowLeft" ? -16 : e.key === "ArrowRight" ? 16 : 0; if (d) { e.preventDefault(); set(now() + (which === "side" ? d : -d)); } else if (e.key === "Home") { e.preventDefault(); set(base); } }
  return <div ref={ref} className={"resizer " + which} role="separator" aria-orientation="vertical" aria-label={label} aria-valuemin={min} aria-valuemax={max} tabIndex={0} title={label} onPointerDown={down} onDoubleClick={() => set(base)} onKeyDown={key} />;
}
