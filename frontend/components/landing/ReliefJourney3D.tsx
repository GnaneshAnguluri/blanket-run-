import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { useI18n } from "../../i18n/context";
import { JOURNEY_STAGES, LANDING_COPY } from "../../i18n/landing";
import { ReliefJourneyFallback } from "./ReliefJourneyFallback";

export type ReliefJourneyProps = { activeStage: number; onSelectStage: (stageId: number) => void; compact?: boolean };

const POS: readonly [number, number][] = [
  [-5.4, 2.7], [-5.6, -0.3], [-3.8, -3.1], [-1.0, -4.1],
  [2.1, -3.8], [4.7, -1.8], [5.3, 1.3], [2.7, 3.6],
];
const DEF_CAM = new THREE.Vector3(0.3, 12.6, 18.6);
const DEF_TGT = new THREE.Vector3(0, 0.35, -0.1);

function canUseWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (!gl) return false;
    (gl as WebGLRenderingContext).getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch { return false; }
}

const mkMat = (color: number, roughness = 0.72, metalness = 0.04, extra?: THREE.MeshStandardMaterialParameters) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

function box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, mat?: THREE.Material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat ?? mkMat(color));
  m.position.set(x, y + h / 2, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}

function buildStation(id: number): { group: THREE.Group; fx?: THREE.Object3D; ring?: THREE.Object3D } {
  const g = new THREE.Group();
  let fx: THREE.Object3D | undefined, ring: THREE.Object3D | undefined;
  if (id === 1) {
    g.add(box(1.35, 0.9, 1.15, 0xf5ede3));
    const r = new THREE.Mesh(new THREE.ConeGeometry(1.18, 0.72, 4), mkMat(0xc2410c, 0.65));
    r.rotation.y = Math.PI / 4; r.position.y = 1.24; r.castShadow = true; g.add(r);
    g.add(box(0.3, 0.5, 0.08, 0x7c2d12, 0, 0, 0.57), box(0.42, 0.14, 0.34, 0xc2410c, 0.88, 0, 0.25),
      box(0.38, 0.13, 0.3, 0x0369a1, 0.88, 0.14, 0.25), box(0.34, 0.12, 0.28, 0xf59e0b, 0.88, 0.27, 0.25));
  } else if (id === 2) {
    g.add(box(1.75, 0.14, 1.35, 0xe2e8f0), box(1.05, 0.48, 0.42, 0xc89f74, 0, 0.14, 0.12),
      box(0.34, 0.22, 0.28, 0xfdba74, -0.22, 0.62, 0.12), box(0.28, 0.16, 0.22, 0xbae6fd, 0.2, 0.62, 0.12));
    [[-0.72, -0.52], [0.72, -0.52], [-0.72, 0.52], [0.72, 0.52]].forEach(([px, pz]) => g.add(box(0.09, 1.12, 0.09, 0x64748b, px, 0.14, pz)));
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.42, 0.5, 4), mkMat(0x0284c7, 0.58));
    canopy.rotation.y = Math.PI / 4; canopy.position.y = 1.48; canopy.castShadow = true; g.add(canopy);
  } else if (id === 3) {
    g.add(box(1.68, 0.13, 0.92, 0xb45309, 0, 0.46, 0), box(0.38, 0.32, 0.42, 0x15803d, -0.5, 0.59, 0),
      box(0.38, 0.26, 0.42, 0xd97706, 0, 0.59, 0), box(0.38, 0.2, 0.42, 0x64748b, 0.5, 0.59, 0),
      box(0.06, 0.62, 0.06, 0x475569, 0, 0.59, -0.36),
      box(1.18, 0.07, 0.12, 0xfef3c7, 0, 1.18, -0.28, mkMat(0xfef3c7, 0.4, 0, { emissive: 0xfde68a, emissiveIntensity: 0.4 })));
    [[-0.72, -0.34], [0.72, -0.34], [-0.72, 0.34], [0.72, 0.34]].forEach(([px, pz]) => g.add(box(0.09, 0.46, 0.09, 0x78350f, px, 0, pz)));
  } else if (id === 4) {
    g.add(box(1.82, 0.12, 1.38, 0xdcfce7));
    [-0.46, 0.46].forEach((rz) => {
      [[-0.72, rz - 0.18], [0.72, rz - 0.18], [-0.72, rz + 0.18], [0.72, rz + 0.18]].forEach(([px, pz]) => g.add(box(0.07, 1.24, 0.07, 0x15803d, px, 0.12, pz)));
      g.add(box(1.54, 0.06, 0.42, 0x16a34a, 0, 0.56, rz), box(1.54, 0.06, 0.42, 0x16a34a, 0, 1.06, rz));
    });
    [0xf59e0b, 0x0369a1, 0xc2410c, 0x15803d, 0x7c3aed, 0x0284c7].forEach((c, i) =>
      g.add(box(0.32, 0.24, 0.28, c, -0.45 + (i % 3) * 0.45, i < 3 ? 0.62 : 1.12, i < 3 ? -0.46 : 0.46)));
  } else if (id === 5) {
    g.add(box(1.48, 0.72, 1.16, 0xe0f2fe));
    const r = new THREE.Mesh(new THREE.ConeGeometry(1.22, 0.62, 4), mkMat(0x0369a1, 0.62));
    r.rotation.y = Math.PI / 4; r.position.y = 1.02; r.castShadow = true; g.add(r);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0),
      mkMat(0x38bdf8, 0.18, 0.1, { emissive: 0x0ea5e9, emissiveIntensity: 0.65, transparent: true, opacity: 0.9 }));
    crystal.position.y = 1.72; g.add(crystal); fx = crystal;
  } else if (id === 6) {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.72, 0.88, 8), mkMat(0xede9fe));
    body.position.y = 0.44; body.castShadow = true; body.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.82, 0.18, 8), mkMat(0x7c3aed, 0.5));
    cap.position.y = 0.96; cap.castShadow = true;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), mkMat(0xa78bfa, 0.2, 0.1, { emissive: 0x7c3aed, emissiveIntensity: 1.1 }));
    beacon.position.y = 1.82; fx = beacon;
    const pulse = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 24), new THREE.MeshBasicMaterial({ color: 0x8b5cf6, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }));
    pulse.rotation.x = -Math.PI / 2; pulse.position.y = 1.82; ring = pulse;
    g.add(body, cap, box(0.06, 0.7, 0.06, 0x5b21b6, 0, 1.04, 0), beacon, pulse);
  } else if (id === 7) {
    g.add(box(1.18, 0.78, 0.72, 0xf8fafc, -0.24, 0.22, 0), box(1.2, 0.16, 0.74, 0xc2410c, -0.24, 0.46, 0),
      box(0.56, 0.56, 0.68, 0xc2410c, 0.6, 0.22, 0), box(0.12, 0.28, 0.56, 0xbae6fd, 0.85, 0.44, 0, mkMat(0xbae6fd, 0.25, 0.2)));
    const wGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.12, 16), wMat = mkMat(0x1f2937, 0.8);
    [[-0.56, 0.37], [0.56, 0.37], [-0.56, -0.37], [0.56, -0.37]].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(wGeo, wMat); w.rotation.x = Math.PI / 2; w.position.set(wx, 0.18, wz); w.castShadow = true; g.add(w);
    });
    g.rotation.y = -2.28;
  } else {
    g.add(box(1.62, 0.96, 1.32, 0xf6ede0));
    const r = new THREE.Mesh(new THREE.ConeGeometry(1.36, 0.78, 4), mkMat(0x15803d, 0.62));
    r.rotation.y = Math.PI / 4; r.position.y = 1.34; r.castShadow = true; g.add(r);
    const winMat = mkMat(0xfde68a, 0.3, 0, { emissive: 0xf59e0b, emissiveIntensity: 1.35 });
    g.add(box(0.32, 0.32, 0.08, 0xfcd34d, -0.44, 0.34, 0.65, winMat), box(0.32, 0.32, 0.08, 0xfcd34d, 0.44, 0.34, 0.65, winMat), box(0.34, 0.56, 0.08, 0x78350f, 0, 0, 0.65));
    const light = new THREE.PointLight(0xfbbf24, 2.2, 5.5, 1.6); light.position.set(0, 0.85, 1.15); g.add(light); fx = light;
  }
  return { group: g, fx, ring };
}

function roundedShape(w: number, d: number, r: number) {
  const s = new THREE.Shape(), hw = w / 2, hd = d / 2;
  s.moveTo(-hw + r, -hd); s.lineTo(hw - r, -hd); s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r); s.quadraticCurveTo(hw, hd, hw - r, hd);
  s.lineTo(-hw + r, hd); s.quadraticCurveTo(-hw, hd, -hw, hd - r);
  s.lineTo(-hw, -hd + r); s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return s;
}

const btnStyle: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 4, padding: "7px 11px", borderRadius: "var(--radius-md)", border: "1px solid var(--border-strong)", background: "var(--surface)", color: "var(--text)", fontSize: "var(--text-xs)", fontWeight: 600, cursor: "pointer" };

export function ReliefJourney3D({ activeStage, onSelectStage, compact = false }: ReliefJourneyProps) {
  const { t } = useI18n();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fallback, setFallback] = useState(false), [showHint, setShowHint] = useState(false);
  const activeRef = useRef(activeStage), cbRef = useRef(onSelectStage), hintTimer = useRef<number | undefined>(undefined);
  const flyRef = useRef<{ pos: THREE.Vector3; tgt: THREE.Vector3 } | null>(null);
  const reducedRef = useRef(false), mountedRef = useRef(false);
  activeRef.current = activeStage; cbRef.current = onSelectStage;
  const clearHint = () => { window.clearTimeout(hintTimer.current); setShowHint(false); };
  const triggerHint = () => { window.clearTimeout(hintTimer.current); setShowHint(true); hintTimer.current = window.setTimeout(() => setShowHint(false), 5000); };
  useEffect(() => () => window.clearTimeout(hintTimer.current), []);

  useEffect(() => {
    if (!canUseWebGL()) { setFallback(true); return; }
    const host = mountRef.current; if (!host) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedRef.current = mq.matches;
    const onMq = (e: MediaQueryListEvent) => { reducedRef.current = e.matches; };
    mq.addEventListener("change", onMq);

    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }); }
    catch { mq.removeEventListener("change", onMq); setFallback(true); return; }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.06;
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block;touch-action:none;";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, Math.max(host.clientWidth, 1) / Math.max(host.clientHeight, 1), 0.1, 100);
    camera.position.copy(DEF_CAM);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(DEF_TGT); controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.minDistance = 6.5; controls.maxDistance = 26;
    controls.minPolarAngle = Math.PI * 0.14; controls.maxPolarAngle = Math.PI * 0.45;
    controls.addEventListener("start", () => { flyRef.current = null; });

    const hemi = new THREE.HemisphereLight(0xfffbf4, 0xd6cec2, 0.95);
    const sun = new THREE.DirectionalLight(0xfff3de, 1.55);
    sun.position.set(10, 18, 12); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { near: 2, far: 42, left: -9, right: 9, top: 8, bottom: -8 });
    const fill = new THREE.DirectionalLight(0xbad8f5, 0.45); fill.position.set(-12, 8, -8);
    scene.add(hemi, sun, fill);

    const deckMat = mkMat(0xe8e2d8, 0.9, 0.02), skirtMat = mkMat(0xc9bfb1, 0.92, 0.02);
    const deckGeo = new THREE.ExtrudeGeometry(roundedShape(15.2, 11.4, 1.6), { depth: 0.45, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
    deckGeo.rotateX(Math.PI / 2);
    const deck = new THREE.Mesh(deckGeo, deckMat); deck.position.y = -0.02; deck.receiveShadow = true; deck.castShadow = true;
    const skirtGeo = new THREE.ExtrudeGeometry(roundedShape(14.7, 10.9, 1.45), { depth: 0.55, bevelEnabled: false });
    skirtGeo.rotateX(Math.PI / 2);
    const skirt = new THREE.Mesh(skirtGeo, skirtMat); skirt.position.y = -0.45;
    const plazaMat = mkMat(0xd1c7b8, 0.85);
    const plazaRing = new THREE.Mesh(new THREE.RingGeometry(1.75, 1.92, 48), plazaMat);
    plazaRing.rotation.x = -Math.PI / 2; plazaRing.position.set(0, 0.015, 0.35); plazaRing.receiveShadow = true;
    scene.add(deck, skirt, plazaRing);

    const curve = new THREE.CatmullRomCurve3(POS.map(([x, z]) => new THREE.Vector3(x, 0.1, z)), false, "catmullrom", 0.5);
    const roadMat = mkMat(0xd6ccbe, 0.85);
    const roadMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.36, 8, false), roadMat);
    roadMesh.scale.y = 0.18; roadMesh.position.y = 0.05; roadMesh.receiveShadow = true;
    const accentMat = mkMat(0xc2410c, 0.45, 0.05, { emissive: 0xc2410c, emissiveIntensity: 0.18 });
    const accentTrack = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.045, 6, false), accentMat);
    accentTrack.position.y = 0.03; scene.add(roadMesh, accentTrack);

    [[-6.5, 4.1, 0.9], [-2.5, 2.2, 0.85], [0.2, -1.6, 0.78], [2.4, -1.2, 0.76], [6.4, -3.5, 0.95], [6.6, 3.6, 0.82], [-5.8, -4.1, 0.88]].forEach(([tx, tz, s]) => {
      const tr = new THREE.Group(); tr.position.set(tx, 0, tz); tr.scale.setScalar(s);
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.72, 6), mkMat(0x166534, 0.85)); c1.position.y = 0.62; c1.castShadow = true;
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.55, 6), mkMat(0x15803d, 0.85)); c2.position.y = 0.98; c2.castShadow = true;
      tr.add(box(0.14, 0.32, 0.14, 0x78350f), c1, c2); scene.add(tr);
    });

    const pickables: THREE.Object3D[] = [];
    const stations = JOURNEY_STAGES.map((stage, idx) => {
      const [x, z] = POS[idx], accent = parseInt(stage.accent.slice(1), 16);
      const wrap = new THREE.Group(); wrap.position.set(x, 0, z);
      const padMat = mkMat(0xfaf9f6, 0.8);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.18, 0.1, 28), padMat);
      pad.position.y = 0.05; pad.receiveShadow = true; pad.castShadow = true;
      const haloMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.16, side: THREE.DoubleSide });
      const halo = new THREE.Mesh(new THREE.RingGeometry(1.16, 1.42, 32), haloMat);
      halo.rotation.x = -Math.PI / 2; halo.position.y = 0.03;
      const built = buildStation(stage.id); built.group.position.y = 0.1;
      wrap.add(pad, halo, built.group);
      wrap.traverse((obj) => { obj.userData.stageId = stage.id; });
      scene.add(wrap); pickables.push(wrap);
      return { id: stage.id, group: wrap, haloMat, padMat, fx: built.fx, ring: built.ring };
    });

    const pColors = [0xc2410c, 0x0369a1, 0xb45309, 0x15803d, 0x7c3aed];
    const parcels = pColors.map((col, i) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.24), mkMat(col, 0.55));
      mesh.castShadow = true; scene.add(mesh);
      return { mesh, offset: i / pColors.length };
    });

    const applyTheme = () => {
      const dark = document.documentElement.dataset.theme === "dark";
      scene.background = new THREE.Color(dark ? 0x191512 : 0xf1eee8);
      hemi.color.setHex(dark ? 0xdbeafe : 0xfffbf4); hemi.groundColor.setHex(dark ? 0x1f1a16 : 0xd6cec2);
      hemi.intensity = dark ? 0.65 : 0.95; sun.intensity = dark ? 1.25 : 1.55;
      deckMat.color.setHex(dark ? 0x2b2520 : 0xe8e2d8); skirtMat.color.setHex(dark ? 0x1c1714 : 0xc9bfb1);
      roadMat.color.setHex(dark ? 0x3f3730 : 0xd6ccbe); plazaMat.color.setHex(dark ? 0x4b4139 : 0xd1c7b8);
      accentMat.emissiveIntensity = dark ? 0.48 : 0.18;
      stations.forEach((s) => s.padMat.color.setHex(dark ? 0x352e28 : 0xfaf9f6));
    };
    applyTheme();
    const mo = new MutationObserver(applyTheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
    let hoveredId: number | null = null, downX = 0, downY = 0;
    const hitStage = (cx: number, cy: number): number | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickables, true);
      return hits.length ? (hits[0].object.userData.stageId as number) ?? null : null;
    };
    const onDown = (e: PointerEvent) => { downX = e.clientX; downY = e.clientY; };
    const onMove = (e: PointerEvent) => { hoveredId = hitStage(e.clientX, e.clientY); renderer.domElement.style.cursor = hoveredId ? "pointer" : "grab"; };
    const onLeave = () => { hoveredId = null; renderer.domElement.style.cursor = "grab"; };
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const id = hitStage(e.clientX, e.clientY);
      if (id != null) cbRef.current(id);
    };
    const onLost = (e: Event) => { e.preventDefault(); setFallback(true); };
    const el = renderer.domElement;
    el.addEventListener("pointerdown", onDown); el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave); el.addEventListener("pointerup", onUp); el.addEventListener("webglcontextlost", onLost);

    const ro = new ResizeObserver(() => {
      const w = Math.max(host.clientWidth, 1), h = Math.max(host.clientHeight, 1);
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
    });
    ro.observe(host);

    const pt = new THREE.Vector3(), tan = new THREE.Vector3();
    let raf = 0, tSec = 0, last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.max(0, Math.min((now - last) / 1000, 0.05)); last = now;
      if (!reducedRef.current) tSec += dt;
      parcels.forEach((p) => {
        const u = ((p.offset + tSec * 0.055) % 1 + 1) % 1;
        curve.getPointAt(u, pt);
        curve.getTangentAt(u, tan);
        p.mesh.position.set(pt.x, pt.y + 0.16, pt.z); p.mesh.rotation.y = Math.atan2(tan.x, tan.z);
      });
      stations.forEach((s) => {
        const isActive = s.id === activeRef.current, isHover = s.id === hoveredId;
        s.group.position.y += ((isActive ? 0.2 : isHover ? 0.11 : 0) - s.group.position.y) * (reducedRef.current ? 1 : 0.12);
        s.haloMat.opacity = isActive ? 0.72 : isHover ? 0.42 : 0.14;
        if (s.id === 5 && s.fx) { s.fx.rotation.y = tSec * 0.9; s.fx.position.y = 1.72 + Math.sin(tSec * 2) * 0.08; }
        if (s.id === 6 && s.ring) {
          const ph = (tSec * 0.7) % 1; s.ring.scale.setScalar(0.8 + ph * 1.4);
          ((s.ring as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = reducedRef.current ? 0.35 : (1 - ph) * 0.6;
        }
        if (s.id === 8 && s.fx instanceof THREE.PointLight) s.fx.intensity = 2.0 + Math.sin(tSec * 2.2) * 0.25;
      });
      if (flyRef.current) {
        const f = reducedRef.current ? 1 : 0.08;
        camera.position.lerp(flyRef.current.pos, f); controls.target.lerp(flyRef.current.tgt, f);
        if (camera.position.distanceTo(flyRef.current.pos) < 0.06 && controls.target.distanceTo(flyRef.current.tgt) < 0.04) flyRef.current = null;
      }
      controls.update(); renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); mq.removeEventListener("change", onMq);
      el.removeEventListener("pointerdown", onDown); el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave); el.removeEventListener("pointerup", onUp); el.removeEventListener("webglcontextlost", onLost);
      controls.dispose();
      const geos = new Set<THREE.BufferGeometry>(), mats = new Set<THREE.Material>();
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh; if (m.geometry) geos.add(m.geometry);
        if (Array.isArray(m.material)) m.material.forEach((mt) => mats.add(mt)); else if (m.material) mats.add(m.material);
      });
      geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose());
      try { renderer.dispose(); renderer.forceContextLoss?.(); } catch { /* ignore */ }
      if (el.parentNode === host) host.removeChild(el);
    };
  }, []);

  useEffect(() => {
    if (!mountedRef.current) { mountedRef.current = true; return; }
    const [x, z] = POS[Math.max(0, Math.min(POS.length - 1, activeStage - 1))];
    flyRef.current = { pos: new THREE.Vector3(x * 0.52 + 0.5, 9.2, z * 0.48 + 12.2), tgt: new THREE.Vector3(x * 0.52, 0.45, z * 0.48) };
  }, [activeStage]);

  if (fallback) return <ReliefJourneyFallback activeStage={activeStage} onSelectStage={onSelectStage} />;

  const current = JOURNEY_STAGES.find((s) => s.id === activeStage) ?? JOURNEY_STAGES[0];
  const step = (delta: number) => onSelectStage(((activeStage - 1 + delta + JOURNEY_STAGES.length) % JOURNEY_STAGES.length) + 1);
  const resetView = () => { flyRef.current = { pos: DEF_CAM.clone(), tgt: DEF_TGT.clone() }; };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? 8 : 12, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: compact ? "var(--radius-lg)" : "var(--radius-xl)", padding: compact ? 8 : 14, boxShadow: compact ? "none" : "var(--shadow-sm)" }}>
      <div onMouseEnter={triggerHint} onMouseLeave={clearHint} style={{ position: "relative", height: compact ? 320 : 420, borderRadius: "var(--radius-lg)", overflow: "hidden", border: "1px solid var(--border)" }}>
        <div ref={mountRef} style={{ width: "100%", height: "100%" }} aria-label={t(LANDING_COPY.journey.sceneTitle[0], LANDING_COPY.journey.sceneTitle[1])} />
        <div style={{ position: "absolute", top: 10, left: 10, right: 10, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, pointerEvents: "none" }}>
          <span aria-hidden={!showHint} style={{ maxWidth: 340, padding: "5px 10px", borderRadius: "var(--radius-md)", background: "var(--tooltip-bg)", border: "1px solid var(--border)", color: "var(--text-secondary)", fontSize: "var(--text-xs)", lineHeight: 1.35, boxShadow: "var(--shadow-xs)", opacity: showHint ? 1 : 0, transition: "opacity 240ms ease" }}>
            {t(LANDING_COPY.journey.sceneHint[0], LANDING_COPY.journey.sceneHint[1])}
          </span>
          <button type="button" onClick={resetView} style={{ ...btnStyle, pointerEvents: "auto", boxShadow: "var(--shadow-xs)" }} aria-label={t(LANDING_COPY.journey.resetView[0], LANDING_COPY.journey.resetView[1])}>
            <RotateCcw size={13} aria-hidden="true" /><span>{t(LANDING_COPY.journey.resetView[0], LANDING_COPY.journey.resetView[1])}</span>
          </button>
        </div>
      </div>
      <div aria-live="off" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "11px 14px", borderRadius: "var(--radius-lg)", background: "var(--surface-subtle)", border: "1px solid var(--border)", borderLeft: `4px solid ${current.accent}` }}>
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3, flexWrap: "wrap" }}>
            <span style={{ padding: "2px 8px", borderRadius: "var(--radius-full)", background: current.accent, color: "#FFFFFF", fontSize: "var(--text-xs)", fontWeight: 700 }}>
              {`${t(LANDING_COPY.journey.stagePrefix[0], LANDING_COPY.journey.stagePrefix[1])} ${current.code}`}
            </span>
            <strong style={{ color: "var(--text)", fontSize: "var(--text-md)" }}>{t(current.title[0], current.title[1])}</strong>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", lineHeight: 1.4 }}>{t(current.summary[0], current.summary[1])}</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button type="button" onClick={() => step(-1)} style={btnStyle} aria-label={t(LANDING_COPY.journey.prev[0], LANDING_COPY.journey.prev[1])}>
            <ChevronLeft size={14} aria-hidden="true" /><span>{t("Prev", "पिछला")}</span>
          </button>
          <button type="button" onClick={() => step(1)} style={btnStyle} aria-label={t(LANDING_COPY.journey.next[0], LANDING_COPY.journey.next[1])}>
            <span>{t("Next", "अगला")}</span><ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default ReliefJourney3D;
