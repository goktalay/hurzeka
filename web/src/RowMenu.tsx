import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { TINTS } from "./ColorPick";
import { usePrefs } from "./i18n";

const TEXT = {
  tr: { more: "Seçenekler", open: "Şununla aç", pin: "Sabitle", unpin: "Sabitlemeyi kaldır", unread: "Okunmamış olarak işaretle", read: "Okundu olarak işaretle", rename: "Yeniden adlandır", fork: "Dallandır", share: "Paylaş", exportMd: "Dışa aktar (.md)", copy: "Kopyala", group: "Bölüme taşı", newGroup: "Yeni bölüm…", noGroup: "Bölümden çıkar", askGroup: "Bölümün adı", askName: "Yeni ad", color: "Renk", none: "Renksiz", archive: "Arşivle", unarchive: "Arşivden çıkar", del: "Sil" },
  en: { more: "Options", open: "Open with", pin: "Pin", unpin: "Unpin", unread: "Mark as unread", read: "Mark as read", rename: "Rename", fork: "Fork", share: "Share", exportMd: "Export (.md)", copy: "Copy", group: "Move to section", newGroup: "New section…", noGroup: "Remove from section", askGroup: "Section name", askName: "New name", color: "Colour", none: "No colour", archive: "Archive", unarchive: "Unarchive", del: "Delete" },
};
export type Place = { pinned: boolean; group: string; unread: boolean; archived: boolean };
export type MenuAt = { id: string; x: number; y: number };
type Act = [label: string, run: () => void];

/** Sol listedeki sohbet ya da oturumun menüsü. Satıra sağ tıklayınca imlecin yanında, "⋯" düğmesiyle düğmenin altında açılır.
 * Menü açıkken kısayollar: P sabitle, U okunmadı, R yeniden adlandır, F dallandır, A arşivle, Backspace sil. */
export default function RowMenu({ id, name, color, place, groups, at, onAt, openWith, copy, exportUrl, onPlace, onColor, onRename, onFork, onShare, onDelete }: {
  id: string; name: string; color: string; place: Place; groups: string[]; at: MenuAt | null; onAt(a: MenuAt | null): void;
  openWith?: Act[]; copy?: Act[]; exportUrl?: string; onPlace(p: Place): void; onColor(c: string): void; onRename?(name: string): void; onFork?(): void; onShare?(): void; onDelete?(): void;
}) {
  const { lang } = usePrefs(), c = TEXT[lang === "tr" ? "tr" : "en"], open = at?.id === id, box = useRef<HTMLDivElement>(null), [sub, setSub] = useState(""), [pos, setPos] = useState({ x: 0, y: 0 });
  const run = (f?: () => void) => () => { onAt(null); f?.(); };
  const rename = () => { const v = prompt(c.askName, name)?.trim().slice(0, 80); if (v && v !== name) onRename?.(v); };
  const keys: Record<string, (() => void) | undefined> = { p: () => onPlace({ ...place, pinned: !place.pinned }), u: () => onPlace({ ...place, unread: !place.unread }), r: onRename && rename, f: onFork, a: () => onPlace({ ...place, archived: !place.archived, pinned: false }), backspace: onDelete, delete: onDelete };
  useEffect(() => {
    if (!open) return; setSub("");
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) onAt(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") return onAt(null); const f = !e.ctrlKey && !e.metaKey && !e.altKey && keys[e.key.toLowerCase()]; if (f) { e.preventDefault(); onAt(null); f(); } };
    addEventListener("pointerdown", out); addEventListener("keydown", key); addEventListener("resize", close); return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", key); removeEventListener("resize", close); };
    function close() { onAt(null); }
  }, [open]);
  // Menü ekranın dışına taşmasın: açıldıktan (ve alt menü genişledikten) sonra ölçülüp içeri çekilir.
  useLayoutEffect(() => { if (!open || !at || !box.current) return; const r = box.current.getBoundingClientRect(); setPos({ x: Math.max(8, Math.min(at.x, innerWidth - r.width - 8)), y: Math.max(8, Math.min(at.y, innerHeight - r.height - 8)) }); }, [open, at?.x, at?.y, sub]);
  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  const Sub = ({ k, label, children }: { k: string; label: string; children: React.ReactNode }) => <>
    <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={sub === k} onClick={() => setSub(sub === k ? "" : k)}>{label}<svg className={"chev" + (sub === k ? " down" : "")} viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></button>
    {sub === k && <div className="row-sub" role="menu">{children}</div>}</>;
  const Item = ({ label, hint, f, danger }: { label: string; hint?: string; f?: () => void; danger?: boolean }) => <button type="button" role="menuitem" className={danger ? "danger" : undefined} onClick={run(f)}>{label}{hint && <kbd>{hint}</kbd>}</button>;
  return <span className="row-pick"><button type="button" className="row-more" aria-label={`${c.more}: ${name}`} title={c.more} aria-haspopup="menu" aria-expanded={open} onPointerDown={e => e.stopPropagation()} onClick={e => { if (open) return onAt(null); const r = e.currentTarget.getBoundingClientRect(); onAt({ id, x: r.left, y: r.bottom + 4 }); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h.01M12 12h.01M18 12h.01" /></svg></button>
    {open && <div className="row-menu" role="menu" ref={box} tabIndex={-1} style={{ left: pos.x, top: pos.y }} onContextMenu={e => e.preventDefault()}>
      {!!openWith?.length && <><Sub k="open" label={c.open}>{openWith.map(([l, f]) => <Item key={l} label={l} f={f} />)}</Sub><hr /></>}
      <Item label={place.pinned ? c.unpin : c.pin} hint="P" f={keys.p} />
      <Item label={place.unread ? c.read : c.unread} hint="U" f={keys.u} />
      {onRename && <Item label={c.rename} hint="R" f={rename} />}
      {onFork && <Item label={c.fork} hint="F" f={onFork} />}
      {onShare && <Item label={c.share} f={onShare} />}
      {exportUrl && <Item label={c.exportMd} f={() => { const a = document.createElement("a"); a.href = exportUrl; a.download = ""; document.body.append(a); a.click(); a.remove(); }} />}
      {!!copy?.length && <Sub k="copy" label={c.copy}>{copy.map(([l, f]) => <Item key={l} label={l} f={f} />)}</Sub>}
      <hr />
      <Sub k="group" label={c.group}>
        {groups.map(g => <button type="button" key={g} role="menuitemradio" aria-checked={g === place.group} onClick={run(() => onPlace({ ...place, group: g }))}>{g}</button>)}
        <Item label={c.newGroup} f={() => { const g = prompt(c.askGroup)?.trim().slice(0, 40); if (g) onPlace({ ...place, group: g }); }} />
        {place.group && <Item label={c.noGroup} f={() => onPlace({ ...place, group: "" })} />}
      </Sub>
      <Sub k="color" label={c.color}><span className="row-tints">{["", ...TINTS].map(k => <button type="button" key={k} role="menuitemradio" aria-checked={k === color} aria-label={k || c.none} title={k || c.none} onClick={run(() => onColor(k))}><i className={"tint-dot " + (k || "none")} /></button>)}</span></Sub>
      <hr />
      <Item label={place.archived ? c.unarchive : c.archive} hint="A" f={keys.a} />
      {onDelete && <Item label={c.del} hint="Backspace" f={onDelete} danger />}
    </div>}</span>;
}
