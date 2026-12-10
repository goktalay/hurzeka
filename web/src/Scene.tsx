import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Theme } from "./i18n";
import { makeRobot } from "./robot";

/** Hürzeka robotu: imlece bakar, göz kırpar; sayfa kaydıkça metne döner ve sonda bir tur atar. */
export default function Scene({ theme, skin }: { theme: Theme; skin: string }) {
  const host = useRef<HTMLDivElement>(null);
  const apply = useRef<(t: Theme) => void>(undefined);
  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" }); } catch { return; }
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.toneMapping = THREE.NeutralToneMapping;
    el.append(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
    camera.position.z = 11;
    const pm = new THREE.PMREMGenerator(renderer);
    const env = pm.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = env.texture;
    const key = new THREE.DirectionalLight("#fff6ec", 2.1); key.position.set(-3, 5, 6); scene.add(key);
    // Sitenin turuncusu arkadan vurur ve robotu zeminden ayırır.
    const rim = new THREE.DirectionalLight("#ff5b2e", 5); rim.position.set(5, -1.5, -4); scene.add(rim);
    const robot = makeRobot(), world = robot.root; scene.add(world);

    let dirty = true, free = 0, mx = 0, my = 0, rx = 0, ry = 0, visible = true, raf = 0;
    apply.current = t => {
      const dark = t === "dark"; scene.environmentIntensity = dark ? 0.55 : 0.62; key.intensity = dark ? 2.1 : 1.8; rim.intensity = dark ? 6 : 3; dirty = true;
      rim.color.set(getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#ff5b2e"); // arka ışık temanın vurgu rengini izler
    };
    const size = () => {
      const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
      renderer.setSize(w, h); camera.aspect = w / h; camera.position.z = w / h < 0.8 ? 16.5 : 11; camera.updateProjectionMatrix(); dirty = true;
    };
    const ro = new ResizeObserver(size); ro.observe(el); size();
    const move = (e: PointerEvent) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; };
    const scroll = () => { dirty = true; };
    const vis = () => { visible = !document.hidden; };
    addEventListener("pointermove", move, { passive: true }); addEventListener("scroll", scroll, { passive: true }); document.addEventListener("visibilitychange", vis);

    const ease = (x: number) => x * x * (3 - 2 * x);
    const frame = (ms: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || (still && !dirty)) return;
      dirty = false;
      const t = still ? 0 : ms / 1000, p = scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
      const target = ease(Math.min(1, Math.max(0, p * 1.25)));
      free += (target - free) * (still ? 1 : 0.07); rx += (my * 0.5 - rx) * 0.05; ry += (mx * 0.9 - ry) * 0.05;
      const wide = camera.aspect > 1, turn = ease(Math.min(1, Math.max(0, (free - 0.72) / 0.28)));
      world.position.set(wide ? 2.3 : 0, (wide ? -0.1 : 1.7) + Math.sin(t * 1.1) * 0.07, 0);
      // Metin solda: geniş ekranda robot hafifçe metne bakar.
      world.rotation.set(0.06 + rx + Math.sin(free * Math.PI * 3) * 0.1, (wide ? -0.38 : -0.22) + ry + Math.sin(free * Math.PI * 4) * 0.22 + turn * Math.PI * 2, Math.sin(t * 0.7) * 0.025 + Math.sin(free * Math.PI * 3) * 0.09);
      robot.antenna.rotation.set(Math.sin(t * 1.9) * 0.04 - rx * 0.4, 0, Math.sin(t * 1.5) * 0.06 + ry * 0.3);
      const b = t % 4.3; robot.blink(still || b > 0.2 ? 1 : Math.abs(b / 0.1 - 1));
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); removeEventListener("pointermove", move); removeEventListener("scroll", scroll); document.removeEventListener("visibilitychange", vis);
      robot.dispose(); env.dispose(); pm.dispose(); renderer.dispose(); renderer.domElement.remove();
    };
  }, []);
  useEffect(() => apply.current?.(theme), [theme, skin]);
  return <div ref={host} className="scene" aria-hidden="true" />;
}
