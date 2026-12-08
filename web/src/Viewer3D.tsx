import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { usePrefs } from "./i18n";

/** Döndürülebilir 3B ön izleme. Model Z yukarı gelir; kamera buna göre kurulur. */
export default function Viewer3D({ id, name }: { id: string; name: string }) {
  const { t } = usePrefs(), box = useRef<HTMLDivElement>(null), [state, setState] = useState<"load" | "ok" | "fail">("load");
  useEffect(() => {
    const el = box.current!; let live = true, gl: THREE.WebGLRenderer;
    try { gl = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { setState("fail"); return; }
    gl.setPixelRatio(Math.min(devicePixelRatio, 2)); el.append(gl.domElement);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
    cam.up.set(0, 0, 1); cam.position.set(1, -1.3, 0.85);
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(0.4, 0.5, 1); cam.add(sun);
    scene.add(cam, new THREE.HemisphereLight(0xffffff, 0x556070, 1.6));
    const mat = new THREE.MeshStandardMaterial({ color: 0x7ba3e0, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide, flatShading: true });
    const draw = () => gl.render(scene, cam);
    const fit = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; gl.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); draw(); });
    const ctl = new OrbitControls(cam, gl.domElement); ctl.addEventListener("change", draw); fit.observe(el);
    new GLTFLoader().load(`/api/files/${id}/model.glb`, g => {
      if (!live) return;
      const b = new THREE.Box3().setFromObject(g.scene), k = 1 / (b.getSize(new THREE.Vector3()).length() || 1), c = b.getCenter(new THREE.Vector3());
      g.scene.traverse(o => { if (o instanceof THREE.Mesh) o.material = mat; });
      g.scene.scale.setScalar(k); g.scene.position.copy(c.multiplyScalar(-k)); scene.add(g.scene); ctl.update(); setState("ok"); draw();
    }, undefined, () => live && setState("fail"));
    return () => { live = false; fit.disconnect(); ctl.dispose(); scene.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); mat.dispose(); gl.dispose(); gl.domElement.remove(); };
  }, [id]);
  return <div className="viewer" ref={box} role="img" aria-label={`${t("preview")}: ${name}`}>{state === "load" && <span>{t("loading3d")}</span>}{state === "fail" && <img src={"/api/files/" + id} alt={name} />}</div>;
}
