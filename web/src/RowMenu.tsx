import { useEffect, useRef, useState } from "react";
import { TINTS } from "./ColorPick";
import { usePrefs } from "./i18n";

const TEXT = {
  tr: { more: "Seçenekler", pin: "Sabitle", unpin: "Sabitlemeyi kaldır", group: "Gruba taşı", newGroup: "Yeni grup…", noGroup: "Gruptan çıkar", ask: "Grubun adı", color: "Renk", none: "Renksiz", del: "Sil" },
  en: { more: "Options", pin: "Pin", unpin: "Unpin", group: "Move to group", newGroup: "New group…", noGroup: "Remove from group", ask: "Group name", color: "Colour", none: "No colour", del: "Delete" },
};
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;

/** Sol listedeki sohbet ya da oturumun menüsü: sabitleme, grup, renk ve silme. */
export default function RowMenu({ name, color, pinned, group, groups, onColor, onPlace, onDelete }: { name: string; color: string; pinned: boolean; group: string; groups: string[]; onColor(c: string): void; onPlace(pinned: boolean, group: string): void; onDelete?(): void }) {
  const { lang } = usePrefs(), c = TEXT[lang === "tr" ? "tr" : "en"], [open, setOpen] = useState(false), ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }, key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("pointerdown", out); addEventListener("keydown", key); return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", key); };
  }, [open]);
  const run = (f: () => void) => () => { setOpen(false); f(); };
  return <span className="row-pick" ref={ref}><button type="button" className="row-more" aria-label={`${c.more}: ${name}`} title={c.more} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Icon d="M6 12h.01M12 12h.01M18 12h.01" /></button>
    {open && <span className="row-menu" role="menu">
      <button type="button" role="menuitem" onClick={run(() => onPlace(!pinned, group))}><Icon d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7" />{pinned ? c.unpin : c.pin}</button>
      <span className="row-cap">{c.group}</span>
      {groups.map(g => <button type="button" key={g} role="menuitemradio" aria-checked={g === group} onClick={run(() => onPlace(pinned, g))}><Icon d={g === group ? "M5 12.5l4.5 4.5L19 7.5" : "M4 7h6l2 2h8v9H4z"} />{g}</button>)}
      <button type="button" role="menuitem" onClick={run(() => { const g = prompt(c.ask)?.trim().slice(0, 40); if (g) onPlace(pinned, g); })}><Icon d="M12 5v14M5 12h14" />{c.newGroup}</button>
      {group && <button type="button" role="menuitem" onClick={run(() => onPlace(pinned, ""))}><Icon d="M7 7l10 10M17 7 7 17" />{c.noGroup}</button>}
      <span className="row-cap">{c.color}</span>
      <span className="row-tints">{["", ...TINTS].map(k => <button type="button" key={k} role="menuitemradio" aria-checked={k === color} aria-label={k || c.none} title={k || c.none} onClick={run(() => onColor(k))}><i className={"tint-dot " + (k || "none")} /></button>)}</span>
      {onDelete && <><hr /><button type="button" role="menuitem" className="danger" onClick={run(onDelete)}><Icon d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7" />{c.del}</button></>}
    </span>}</span>;
}
