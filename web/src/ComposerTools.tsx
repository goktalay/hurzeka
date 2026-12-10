import { useEffect, useRef, useState } from "react";
import { transcribe, type Feature } from "./api";
import { usePrefs, type Key } from "./i18n";
import { useSession } from "./main";

const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const DOC = "M7 3.5h7l4 4V20.5H7zM14 3.5v4h4";
const KINDS: { key: Key; accept: string; d: string; camera?: boolean; faces?: boolean; need?: Feature }[] = [
  { key: "pickPhoto", need: "images", accept: "image/*,.heic,.heif", d: "M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9h.01" },
  { key: "pickCamera", need: "images", accept: "image/*", camera: true, d: "M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4" },
  { key: "pickVideo", need: "media", accept: "video/*,.mkv,.avi", d: "M4 6h11v12H4zM15 10.5l5-3v9l-5-3" },
  { key: "pickAudio", need: "media", accept: "audio/*,.m4a,.opus,.amr", d: "M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0" },
  { key: "pickFaces", need: "faces", faces: true, accept: "image/*,.heic,.heif,video/*", d: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 10h.01M15 10h.01M9 14.5c1.8 1.6 4.2 1.6 6 0" },
  { key: "pickPdf", need: "documents", accept: ".pdf,application/pdf", d: DOC + "M9.5 13h5M9.5 16h3" },
  { key: "pickWord", need: "documents", accept: ".docx,.doc,.odt,.rtf", d: DOC + "M9.5 12l1.2 5 1.8-4 1.8 4 1.2-5" },
  { key: "pickExcel", need: "documents", accept: ".xlsx,.xlsm,.xls,.ods,.csv", d: "M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14" },
  { key: "pickSlides", need: "documents", accept: ".pptx,.ppt,.odp", d: "M3.5 5h17M5 5v10.5h14V5M12 15.5V20M9 20h6" },
  { key: "pickText", need: "documents", accept: ".txt,.md,.json,.xml,.html,.css,.js,.ts,.tsx,.py,.java,.c,.cpp,.cs,.go,.rs,.php,.rb,.sql,.sh,.yaml,.yml,.log,.epub,text/*", d: "M8.5 8L4.5 12l4 4M15.5 8l4 4-4 4" },
  { key: "pickArchive", need: "archive", accept: ".zip,.rar,.7z,.tar,.gz,.tgz,.bz2,.tbz2,.xz,.txz,.zst,.cab,.iso", d: "M5 4h14v16H5zM12 4v2M12 8v2M12 12v1M10.5 14h3v3h-3z" },
  { key: "pickModel", need: "model", accept: ".stl,.obj,.ply,.off,.3mf,.glb,.gltf,.step,.stp,.iges,.igs", d: "M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7zM4.5 7.7L12 12l7.5-4.3M12 12v8.5" },
  { key: "pickAny", accept: "", d: "M6 12h.01M12 12h.01M18 12h.01" },
];
const touch = matchMedia("(pointer: coarse)").matches;

/** micOnly: yalnızca sesle yazma düğmesi (dosya eklenmeyen Code mesaj kutusu için). */
export default function ComposerTools({ onFiles, onText, onError, micOnly }: { onFiles?(f: File[], faces: boolean): void; onText(t: string): void; onError(e: unknown): void; micOnly?: boolean }) {
  const { t, lang } = usePrefs(), { user } = useSession(), has = (f?: Feature) => !f || !!user?.features.includes(f), faces = useRef(false);
  const [open, setOpen] = useState(false), [rec, setRec] = useState<"idle" | "on" | "busy">("idle"), [sec, setSec] = useState(0);
  const wrap = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), btn = useRef<HTMLButtonElement>(null), recorder = useRef<MediaRecorder>(null), keep = useRef(true), alive = useRef(true);

  useEffect(() => { alive.current = true; return () => { alive.current = false; keep.current = false; if (recorder.current?.state === "recording") recorder.current.stop(); }; }, []);
  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const out = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", out); return () => document.removeEventListener("pointerdown", out);
  }, [open]);
  useEffect(() => {
    if (rec !== "on") return;
    const start = Date.now(), i = setInterval(() => { const s = Math.floor((Date.now() - start) / 1000); setSec(s); if (s >= 119) finish(true); }, 250);
    return () => clearInterval(i);
  }, [rec]);

  function choose(k: (typeof KINDS)[number]) {
    const i = input.current!; setOpen(false); i.accept = k.accept; faces.current = !!k.faces;
    if (k.camera) i.setAttribute("capture", "environment"); else i.removeAttribute("capture");
    i.click();
  }
  function keys(e: React.KeyboardEvent) {
    const items = [...wrap.current!.querySelectorAll<HTMLElement>("[role=menuitem]")], at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") { setOpen(false); btn.current?.focus(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  }
  async function record() {
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { return onError("mic_denied"); }
    if (!alive.current) return stream.getTracks().forEach(x => x.stop());
    const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(x => MediaRecorder.isTypeSupported(x));
    const r = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 48_000 }), parts: Blob[] = [];
    recorder.current = r; keep.current = true;
    r.ondataavailable = e => parts.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach(x => x.stop());
      if (!keep.current) { if (alive.current) setRec("idle"); return; }
      setRec("busy");
      try { const text = await transcribe(new Blob(parts, { type: r.mimeType }), lang); if (alive.current) onText(text); } catch (e) { if (alive.current) onError(e); }
      if (alive.current) setRec("idle");
    };
    r.start(); setSec(0); setRec("on");
  }
  function finish(use: boolean) { keep.current = use; if (recorder.current?.state === "recording") recorder.current.stop(); }

  if (rec !== "idle") return <div className="recording" role="status">{rec === "on" ? <>
    <button type="button" className="icon-btn" onClick={() => finish(false)} aria-label={t("micCancel")} title={t("micCancel")}><Icon d="M6 6l12 12M18 6 6 18" /></button><i /><span>{t("listening")} {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, "0")}</span>
    <button type="button" className="icon-btn ok" onClick={() => finish(true)} aria-label={t("micStop")} title={t("micStop")}><Icon d="M5 12.5l4.5 4.5L19 7.5" /></button></> : <span>{t("transcribing")}</span>}</div>;
  return <div className="attach" ref={wrap}>
    {!micOnly && <input ref={input} type="file" multiple hidden onChange={e => { onFiles?.([...e.target.files!], faces.current); e.target.value = ""; }} />}
    {!micOnly && <button ref={btn} type="button" className="icon-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={t("attach")} title={t("attach")}><Icon d="M12 5v14M5 12h14" /></button>}
    {open && !micOnly && <div className="menu" role="menu" aria-label={t("attach")} onKeyDown={keys}>{KINDS.filter(k => (!k.camera || touch) && has(k.need) && (!k.faces || has("images") || has("media"))).map(k => <button type="button" role="menuitem" tabIndex={-1} key={k.key} onClick={() => choose(k)}><Icon d={k.d} />{t(k.key)}</button>)}</div>}
    {has("voice") && "mediaDevices" in navigator && "MediaRecorder" in window && <button type="button" className="icon-btn" onClick={record} aria-label={t("mic")} title={t("mic")}><Icon d="M12 14.5a3 3 0 0 0 3-3v-5a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3ZM6 11.5a6 6 0 0 0 12 0M12 17.5V21" /></button>}
  </div>;
}
