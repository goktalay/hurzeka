import { useEffect, useRef, useState } from "react";
import { usePrefs } from "./i18n";

export const TINTS = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"] as const;
const NAMES = { tr: { "": "Renksiz", red: "Kırmızı", orange: "Turuncu", yellow: "Sarı", green: "Yeşil", teal: "Turkuaz", blue: "Mavi", purple: "Mor", pink: "Pembe", pick: "Renk seç" }, en: { "": "No colour", red: "Red", orange: "Orange", yellow: "Yellow", green: "Green", teal: "Teal", blue: "Blue", purple: "Purple", pink: "Pink", pick: "Choose colour" } };

/** Sol listedeki sohbet ya da oturum için renk seçici: küçük bir düğme ve açılan dokuz renk. */
export default function ColorPick({ value, onPick, name }: { value: string; onPick(color: string): void; name: string }) {
  const { lang } = usePrefs(), n = NAMES[lang === "tr" ? "tr" : "en"] as Record<string, string>, [open, setOpen] = useState(false), ref = useRef<HTMLSpanElement>(null);
  useEffect(() => { if (!open) return; const out = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); }; addEventListener("pointerdown", out); addEventListener("keydown", key); return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", key); }; }, [open]);
  return <span className="tint-pick" ref={ref}><button type="button" className="tint-btn" aria-label={`${n.pick}: ${name}`} title={n.pick} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><i className={"tint-dot " + (value || "none")} /></button>
    {open && <span className="tint-pop" role="menu">{["", ...TINTS].map(k => <button type="button" key={k} role="menuitemradio" aria-checked={k === value} aria-label={n[k]} title={n[k]} onClick={() => { onPick(k); setOpen(false); }}><i className={"tint-dot " + (k || "none")} /></button>)}</span>}</span>;
}
