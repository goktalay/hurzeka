import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Theme } from "./i18n";

/** Çekirdeği saran kafes; sayfa kaydıkça çubuklar ayrılır ve çekirdek serbest kalır. */
export default function Scene({ theme }: { theme: Theme }) {
  const host = useRef<HTMLDivElement>(null);
  const apply = useRef<(t: Theme) => void>(undefined);
  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" }); } catch { return; }
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    el.append(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
    camera.position.z = 11;
    const pm = new THREE.PMREMGenerator(renderer);
    const env = pm.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = env.texture;
    const key = new THREE.DirectionalLight("#fff3e6", 2.2); key.position.set(4, 6, 5); scene.add(key);
    const glow = new THREE.PointLight("#ff5b2e", 30, 9); scene.add(glow);

    const world = new THREE.Group(); scene.add(world);
    const coreGeo = new THREE.IcosahedronGeometry(1.02, 48);
    const uTime = { value: 0 }, uFree = { value: 0 };
    const coreMat = new THREE.MeshPhysicalMaterial({ color: "#ff4f22", roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12, emissive: "#c42a06", emissiveIntensity: 0.35 });
    coreMat.onBeforeCompile = s => {
      s.uniforms.uTime = uTime; s.uniforms.uFree = uFree;
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
        uniform float uTime, uFree;
        float bump(vec3 p){ float a=.035+.11*uFree; return a*(sin(p.x*2.6+uTime)+sin(p.y*3.1-uTime*.8)*sin(p.z*2.4+uTime*.6)); }`)
        .replace("#include <beginnormal_vertex>", `vec3 n0=normalize(position); vec3 tg=normalize(cross(n0,abs(n0.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))); vec3 bt=cross(n0,tg);
        vec3 q0=n0*(1.+bump(n0)); vec3 n1=normalize(n0+tg*.01); vec3 n2=normalize(n0+bt*.01);
        vec3 objectNormal=normalize(cross(n1*(1.+bump(n1))-q0,n2*(1.+bump(n2))-q0)); 
        #ifdef USE_TANGENT
        vec3 objectTangent=vec3(tangent.xyz);
        #endif`)
        .replace("#include <begin_vertex>", "vec3 transformed=position*(1.+bump(normalize(position)));");
    };
    const core = new THREE.Mesh(coreGeo, coreMat); world.add(core);

    const barMat = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.24 });
    const bars: { m: THREE.Group; a: number; s: number }[] = [];
    const N = 14;
    const arc = new THREE.TorusGeometry(2.05, 0.052, 14, 90, Math.PI * 0.94);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, g = new THREE.Group(), mesh = new THREE.Mesh(arc, barMat);
      mesh.rotation.z = -Math.PI * 0.47; g.rotation.y = a; g.add(mesh); world.add(g);
      bars.push({ m: g, a, s: 0.75 + 0.5 * Math.abs(Math.sin(i * 12.9898)) });
    }
    const ringGeo = new THREE.TorusGeometry(0.36, 0.06, 14, 60);
    const rings = [1, -1].map(y => { const r = new THREE.Mesh(ringGeo, barMat); r.rotation.x = Math.PI / 2; r.position.y = y * 2.03; world.add(r); return { r, y }; });

    let dark = true, dirty = true, free = 0, mx = 0, my = 0, rx = 0, ry = 0, visible = true, raf = 0;
    apply.current = t => {
      dark = t === "dark"; barMat.color.set(dark ? "#b9c9bd" : "#2b3a32"); scene.environmentIntensity = dark ? 0.5 : 0.6;
      renderer.toneMappingExposure = dark ? 0.95 : 0.9; glow.intensity = dark ? 34 : 8; dirty = true;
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
      free += (target - free) * (still ? 1 : 0.07); rx += (my * 0.35 - rx) * 0.05; ry += (mx * 0.6 - ry) * 0.05;
      uTime.value = t * 0.9; uFree.value = free;
      const wide = camera.aspect > 1;
      world.position.x = wide ? 2.15 - Math.sin(free * Math.PI) * 0.5 : 0; world.position.y = wide ? 0 : 1.7;
      world.rotation.set(0.28 + rx, t * 0.12 + ry + free * 1.6, 0.2 - free * 0.2);
      for (const b of bars) {
        const d = free * 3.4 * b.s;
        b.m.position.set(Math.cos(b.a) * d, free * Math.sin(b.a * 3) * 1.6, -Math.sin(b.a) * d);
        b.m.rotation.set(free * Math.sin(b.a * 2) * 0.9, b.a, free * Math.cos(b.a) * 0.7);
      }
      for (const { r, y } of rings) { r.position.y = y * (2.03 + free * 4); r.scale.setScalar(1 + free * 2); }
      core.scale.setScalar(0.92 + free * 0.5);
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); removeEventListener("pointermove", move); removeEventListener("scroll", scroll); document.removeEventListener("visibilitychange", vis);
      [coreGeo, arc, ringGeo, coreMat, barMat, env, pm].forEach(x => x.dispose()); renderer.dispose(); renderer.domElement.remove();
    };
  }, []);
  useEffect(() => apply.current?.(theme), [theme]);
  return <div ref={host} className="scene" aria-hidden="true" />;
}
