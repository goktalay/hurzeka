import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { api, codeOf, download, type FileInfo } from "./api";
import { usePrefs } from "./i18n";

const Viewer3D = lazy(() => import("./Viewer3D"));
const TARGETS = ["stl", "obj", "ply", "3mf", "glb", "step"];
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
type Entry = { name: string; size: number };

function Archive({ f, onAttach, onError }: { f: FileInfo; onAttach(n: number, e: Entry): void; onError(c: string): void }) {
  const { t, lang } = usePrefs(), [list, setList] = useState<Entry[]>(), [q, setQ] = useState(""), [added, setAdded] = useState<number[]>([]);
  useEffect(() => { api<Entry[]>(`/files/${f.id}/entries`).then(setList, e => onError(codeOf(e))); }, [f.id]);
  const size = (b: number) => b < 1e3 ? b + " B" : b < 1e6 ? Math.round(b / 1e3).toLocaleString(lang) + " KB" : (b / 1e6).toLocaleString(lang, { maximumFractionDigits: 1 }) + " MB";
  const low = (s: string) => s.toLocaleLowerCase(lang), rows = (list ?? []).map((e, n) => ({ e, n })).filter(x => low(x.e.name).includes(low(q.trim()))).sort((a, b) => a.e.name.localeCompare(b.e.name, lang));
  if (!list) return <p className="small">{t("reading")}</p>;
  return <><p className="small">{t("archiveNote").replace("{n}", list.length.toLocaleString(lang))}</p>
    {list.length > 8 && <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t("findFile")} aria-label={t("findFile")} />}
    <ul className="entries">{rows.slice(0, 300).map(({ e, n }) => <li key={n}><span><strong>{e.name}</strong><small>{size(e.size)}</small></span>
      <button className="btn" disabled={added.includes(n)} onClick={() => { setAdded(a => [...a, n]); onAttach(n, e); }} aria-label={`${t("attachEntry")}: ${e.name}`}>{t(added.includes(n) ? "attached" : "attachEntry")}</button>
      <a className="icon-btn" href={`/api/files/${f.id}/entries/${n}`} download aria-label={`${t("download")}: ${e.name}`} title={t("download")}><Icon d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14" /></a></li>)}</ul>
    {rows.length > 300 && <p className="small">{t("moreFiles").replace("{n}", (rows.length - 300).toLocaleString(lang))}</p>}</>;
}

function Model({ f, onError }: { f: FileInfo; onError(c: string): void }) {
  const { t, lang } = usePrefs(), [busy, setBusy] = useState(""), m = f.meta, num = (v: number) => v.toLocaleString(lang, { maximumFractionDigits: 2 });
  async function get(to: string) { setBusy(to); onError(""); try { await download(`/files/${f.id}/convert?to=${to}`, f.name.replace(/\.[^.]+$/, "") + "." + to); } catch (e) { onError(codeOf(e)); } setBusy(""); }
  return <><Suspense fallback={<div className="viewer"><span>{t("loading3d")}</span></div>}><Viewer3D id={f.id} name={f.name} /></Suspense>
    <dl className="pairs">{m.size && <div><dt>{t("dims")}</dt><dd>{m.size.map(num).join(" × ")} mm</dd></div>}
      <div><dt>{t("volume")}</dt><dd>{m.volume == null ? t("notSolid") : num(m.volume) + " cm³"}</dd></div>
      {m.area != null && <div><dt>{t("area")}</dt><dd>{num(m.area)} cm²</dd></div>}{m.faces != null && <div><dt>{t("triangles")}</dt><dd>{num(m.faces)}</dd></div>}</dl>
    {!m.cad && <p className="small">{t("unitNote")}</p>}
    <h3>{t("convertTo")}</h3><div className="targets">{TARGETS.map(x => <button key={x} className="btn" disabled={!!busy} onClick={() => void get(x)}>{busy === x ? t("converting") : x.toUpperCase()}</button>)}</div>
    {!m.cad && <p className="small">{t("stepNote")}</p>}</>;
}

/** Arşivin içindekiler ya da 3B modelin ön izlemesi. */
export default function FileDialog({ f, onAttach, onClose }: { f: FileInfo; onAttach(n: number, e: Entry): void; onClose(): void }) {
  const { t, err } = usePrefs(), box = useRef<HTMLDialogElement>(null), [error, setError] = useState("");
  useEffect(() => { box.current!.showModal(); }, []);
  return <dialog ref={box} className="filebox" aria-label={f.name} onClose={onClose} onClick={e => { if (e.target === box.current) box.current.close(); }}><div>
    <header><h2>{f.name}</h2><button className="icon-btn" onClick={() => box.current!.close()} aria-label={t("close")} title={t("close")}><Icon d="M6 6l12 12M18 6 6 18" /></button></header>
    {error && <p className="error" role="alert">{err(error)}</p>}
    {f.kind === "archive" ? <Archive f={f} onAttach={onAttach} onError={setError} /> : <Model f={f} onError={setError} />}</div></dialog>;
}
