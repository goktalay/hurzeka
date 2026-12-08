import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

function useWidth() {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(0);
  useEffect(() => { const o = new ResizeObserver(e => setW(Math.round(e[0].contentRect.width))); o.observe(ref.current!); return () => o.disconnect(); }, []);
  return [ref, w] as const;
}
/** Üst sınırı okunur bir sayıya yuvarlar. */
export function nice(v: number) { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 2.5, 5, 10].map(m => m * p).find(x => x >= v)!; }

type Line = { label: string; points: [number, number | null][]; max: number; step: number; from: number; to: number; format(v: number): string; time(t: number): string; tick(t: number): string };
/** Tek serili zaman çizgisi. Fare, dokunma ve ok tuşlarıyla değer okunur; ölçüm olmayan aralık boş kalır. */
export function TimeChart({ label, points, max, step, from, to, format, time, tick }: Line) {
  const [ref, w] = useWidth(), [at, setAt] = useState<number | null>(null), clip = "c" + useId().replace(/\W/g, ""), H = 132, L = 40, B = 20, T = 8, R = 6;
  const good = points.filter((p): p is [number, number] => p[1] !== null && p[0] >= from - step && p[0] <= to + step), x = (t: number) => L + ((t - from) / (to - from)) * (w - L - R), y = (v: number) => T + (1 - Math.min(v, max) / max) * (H - T - B);
  const parts: [number, number][][] = [];
  good.forEach((p, i) => { if (!i || p[0] - good[i - 1][0] > Math.max(step * 3, step > 1 ? 90 : 15)) parts.push([]); parts[parts.length - 1].push(p); });
  const path = (s: [number, number][]) => s.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
  const pick = (e: PointerEvent) => { const box = ref.current!.getBoundingClientRect(), t = from + ((e.clientX - box.left - L) / (w - L - R)) * (to - from); let best = 0; good.forEach((p, i) => { if (Math.abs(p[0] - t) < Math.abs(good[best][0] - t)) best = i; }); setAt(good.length ? best : null); };
  const keys = (e: KeyboardEvent) => { const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (d && good.length) { e.preventDefault(); setAt(i => Math.max(0, Math.min(good.length - 1, (i ?? good.length) + d))); } else if (e.key === "Escape") setAt(null); };
  const hit = at !== null ? good[Math.min(at, good.length - 1)] : undefined, n = w < 340 ? 3 : 4;
  return <div className="plot" ref={ref} tabIndex={0} role="img" aria-label={label + (hit ? `: ${time(hit[0])}, ${format(hit[1])}` : "")} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)} onKeyDown={keys} onBlur={() => setAt(null)}>
    {w > 0 && <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`}>
      {[0, 0.5, 1].map(f => <g key={f}><line className="grid" x1={L} x2={w - R} y1={y(f * max)} y2={y(f * max)} /><text x={L - 6} y={y(f * max) + 4} textAnchor="end">{format(f * max)}</text></g>)}
      {Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1)).map((t, i) => <text key={i} x={x(t)} y={H - 4} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>{tick(t)}</text>)}
      <clipPath id={clip}><rect x={L} y={0} width={Math.max(0, w - L - R + 2)} height={H - B + 2} /></clipPath>
      {parts.map((s, i) => <g key={i} clipPath={`url(#${clip})`}><path className="area" d={`${path(s)}L${x(s[s.length - 1][0]).toFixed(1)},${y(0)}L${x(s[0][0]).toFixed(1)},${y(0)}Z`} /><path className="line" d={s.length > 1 ? path(s) : path(s) + "h1"} /></g>)}
      {hit && <><line className="cross" x1={x(hit[0])} x2={x(hit[0])} y1={T} y2={H - B} /><circle className="dot" cx={x(hit[0])} cy={y(hit[1])} r={4.5} /></>}
    </svg>}
    {hit && <div className="tip" style={{ left: Math.max(60, Math.min(w - 60, x(hit[0]))) }}><strong>{format(hit[1])}</strong><span>{time(hit[0])}</span></div>}
  </div>;
}

/** Günlük çubuklar; her çubuğun tüm sütunu dokunma alanıdır. */
export function BarChart({ label, rows, format }: { label: string; rows: { key: string; name: string; value: number; note: string }[]; format(v: number): string }) {
  const [ref, w] = useWidth(), [at, setAt] = useState<number | null>(null), H = 170, L = 48, B = 20, T = 8;
  const max = nice(Math.max(...rows.map(r => r.value), 0)), slot = (w - L) / rows.length, bar = Math.max(2, Math.min(24, slot - 2)), y = (v: number) => T + (1 - v / max) * (H - T - B), hit = at === null ? undefined : rows[at];
  const pick = (e: PointerEvent) => { const i = Math.floor((e.clientX - ref.current!.getBoundingClientRect().left - L) / slot); setAt(i >= 0 && i < rows.length ? i : null); };
  const keys = (e: KeyboardEvent) => { const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (d) { e.preventDefault(); setAt(i => Math.max(0, Math.min(rows.length - 1, (i ?? rows.length) + d))); } else if (e.key === "Escape") setAt(null); };
  return <div className="plot" ref={ref} tabIndex={0} role="img" aria-label={label + (hit ? `: ${hit.name}, ${hit.note}` : "")} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)} onKeyDown={keys} onBlur={() => setAt(null)}>
    {w > 0 && <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`}>
      {[0, 0.5, 1].map(f => <g key={f}><line className="grid" x1={L} x2={w} y1={y(f * max)} y2={y(f * max)} /><text x={L - 6} y={y(f * max) + 4} textAnchor="end">{format(f * max)}</text></g>)}
      {rows.map((r, i) => { const h = y(0) - y(r.value), x = L + slot * i + (slot - bar) / 2, c = Math.min(4, bar / 2, h); return h > 0 && <path key={r.key} className={"bar" + (i === at ? " on" : "")} d={`M${x},${y(0)}v${-(h - c)}q0,${-c} ${c},${-c}h${bar - 2 * c}q${c},0 ${c},${c}v${h - c}Z`} />; })}
      {[0, Math.floor(rows.length / 2), rows.length - 1].map((i, k) => <text key={i} x={k === 0 ? L : k === 2 ? w : L + slot * (i + 0.5)} y={H - 4} textAnchor={k === 0 ? "start" : k === 2 ? "end" : "middle"}>{rows[i].name}</text>)}
    </svg>}
    {hit && <div className="tip" style={{ left: Math.max(70, Math.min(w - 70, L + slot * (at! + 0.5))) }}><strong>{hit.note}</strong><span>{hit.name}</span></div>}
  </div>;
}
