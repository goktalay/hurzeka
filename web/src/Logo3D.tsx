import { useEffect, useId, useRef } from "react";

// Çizim public/hurzeka.svg ile aynıdır; parçalar derinlikte ayrı katmanlara konur.
const ANT = "M287.08,46.37c.04,10.48-4.24,19.95-11.16,26.74-5.37,5.28-8.56,12.38-8.56,19.91v27.65h-35.08v-27.19c0-7.69-3.13-15.02-8.6-20.41-6.87-6.76-11.12-16.15-11.12-26.55,0-20.57,16.69-37.25,37.26-37.25C270.46,9.27,287,25.73,287.08,46.37Z";
const EAR_L = "M67.59,266.44c0,44.12-7.26,91.72-7.26,91.72-14.61-5.28-46.75-24.53-46.75-91.73s32.13-86.43,46.75-91.71C60.33,174.72,67.59,222.32,67.59,266.44Z";
const EAR_R = "M432.05,266.44c0,44.12,7.26,91.72,7.26,91.72,14.61-5.28,46.75-24.53,46.75-91.73,0-67.18-32.13-86.43-46.75-91.71C439.31,174.72,432.05,222.32,432.05,266.44Z";
const HEAD = "M449.96,266.44c0,28.24-3.36,58.02-5.42,73.63-3.12,23.62-14.46,45.52-32.45,61.14-17.23,14.95-39.72,23.99-64.32,23.99h-75.25l-63.66,54.26c-9.37,7.99-23.88,3.08-26.48-8.95l-9.79-45.31h-20.72c-24.6,0-47.09-9.04-64.32-23.99-17.99-15.62-29.34-37.53-32.45-61.15-2.06-15.61-5.41-45.39-5.41-73.62s3.35-58.02,5.41-73.63c3.11-23.62,14.46-45.53,32.45-61.15,17.23-14.95,39.71-24,64.32-24h195.9c24.6,0,47.09,9.05,64.32,24,18,15.62,29.34,37.53,32.46,61.16C446.6,208.43,449.96,238.21,449.96,266.44Z";
const MOUTH = "M249.82,344.76c-48.51,0-71.93-16.15-72.9-16.84-3.31-2.34-4.1-6.92-1.76-10.23,2.34-3.32,6.92-4.1,10.23-1.76.02,0,5.22,3.55,15.7,7.04,9.7,3.24,26.03,7.1,48.73,7.1s39.03-3.86,48.73-7.1c10.48-3.49,15.68-7.03,15.73-7.07,3.32-2.34,7.88-1.54,10.22,1.78,2.34,3.31,1.53,7.9-1.78,10.24C321.75,328.61,298.33,344.76,249.82,344.76Z";
const DEPTH = [-4, -3, -2, -1]; // başın kalınlığı: arkaya doğru dizilen koyu kopyalar

type Spot = { el: HTMLElement; x: number; y: number };
const spots = new Set<Spot>();
let frame = 0, px = 0, py = 0;
function place() {
  frame = 0;
  for (const s of spots) {
    const r = s.el.getBoundingClientRect(), dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 260);
    s.el.style.setProperty("--ry", ((dx / d) * k * 32).toFixed(1) + "deg");
    s.el.style.setProperty("--rx", ((-dy / d) * k * 26).toFixed(1) + "deg");
    s.el.style.setProperty("--ex", ((dx / d) * k * 24).toFixed(1) + "px");
    s.el.style.setProperty("--ey", ((dy / d) * k * 18).toFixed(1) + "px");
  }
}
function move(e: PointerEvent) { px = e.clientX; py = e.clientY; if (!frame) frame = requestAnimationFrame(place); }

/** Logodaki robot: derinliği olan katmanlardan oluşur, başını ve gözlerini imlece çevirir. Hareket azaltma açıksa durur. */
export default function Logo3D({ big = false }: { big?: boolean }) {
  const host = useRef<HTMLSpanElement>(null), id = useId().replace(/:/g, "");
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const s: Spot = { el: host.current!, x: 0, y: 0 };
    if (!spots.size) addEventListener("pointermove", move, { passive: true });
    spots.add(s);
    return () => { spots.delete(s); if (!spots.size) removeEventListener("pointermove", move); };
  }, []);
  const layer = (z: number, body: React.ReactNode, key?: number) => <svg key={key} viewBox="0 0 500 500" style={{ transform: `translateZ(${z}em)` }}>{body}</svg>;
  return <span className={"logo3d" + (big ? " big" : "")} ref={host} aria-hidden="true"><span>
    {layer(-0.16, <g fill="#34569c"><path d={EAR_L} /><path d={EAR_R} /><path d={ANT} /></g>)}
    {DEPTH.map(n => layer(n * 0.035, <path d={HEAD} fill="#2f4f93" />, n))}
    {layer(0, <><defs><radialGradient id={id} cx="34%" cy="26%" r="85%"><stop offset="0" stopColor="#6b97dc" /><stop offset=".55" stopColor="#4873b9" /><stop offset="1" stopColor="#365da7" /></radialGradient></defs><path d={HEAD} fill={`url(#${id})`} /></>)}
    {layer(0.09, <g fill="#fff"><g className="eyes"><ellipse cx="156.4" cy="251.6" rx="36.7" ry="39.6" /><ellipse cx="343.2" cy="251.6" rx="36.7" ry="39.6" /></g><path d={MOUTH} /></g>)}
  </span></span>;
}
