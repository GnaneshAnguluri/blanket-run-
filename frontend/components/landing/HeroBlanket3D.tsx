import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";

function canUseWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (!gl) return false;
    (gl as WebGLRenderingContext).getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function makeFoldedBlanket(
  color: number,
  stripeColor: number,
  width: number,
  depth: number,
  height: number,
): THREE.Group {
  const g = new THREE.Group();
  const fabricMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.88,
    metalness: 0.02,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: stripeColor,
    roughness: 0.82,
    metalness: 0.02,
  });

  // Main folded body
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), fabricMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Soft rounded front fold (cylinder along X)
  const foldGeo = new THREE.CylinderGeometry(height / 2, height / 2, width, 16);
  foldGeo.rotateZ(Math.PI / 2);
  const frontFold = new THREE.Mesh(foldGeo, fabricMat);
  frontFold.position.set(0, 0, depth / 2);
  frontFold.castShadow = true;
  frontFold.receiveShadow = true;
  g.add(frontFold);

  // Subtle woven accent band
  const band = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.99, height * 1.03, depth * 0.16),
    stripeMat,
  );
  band.position.set(0, 0, -depth * 0.14);
  g.add(band);

  // Top stitched fold crease
  const backFold = new THREE.Mesh(foldGeo, fabricMat);
  backFold.position.set(0, 0, -depth / 2);
  backFold.castShadow = true;
  g.add(backFold);

  return g;
}

export function HeroBlanket3D() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const host = mountRef.current;
    if (!host || !canUseWebGL()) {
      setFallback(true);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      setFallback(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    const w0 = Math.max(host.clientWidth, 1);
    const h0 = Math.max(host.clientHeight, 1);
    renderer.setSize(w0, h0);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.cursor = "grab";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, w0 / h0, 0.1, 40);
    camera.position.set(3.2, 2.55, 4.6);
    camera.lookAt(0, 0.35, 0);

    const hemi = new THREE.HemisphereLight(0xfffaf0, 0xd8cfc4, 1.05);
    const keyLight = new THREE.DirectionalLight(0xfff6e5, 1.5);
    keyLight.position.set(4.5, 6.5, 4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    rimLight.position.set(-4.5, 3, -3.5);
    scene.add(hemi, keyLight, rimLight);

    const heroGroup = new THREE.Group();
    scene.add(heroGroup);

    // Subtle circular pedestal
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0xeae4da, roughness: 0.78, metalness: 0.04 });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.78, 1.9, 0.16, 48), plinthMat);
    plinth.position.y = -0.08;
    plinth.receiveShadow = true;
    heroGroup.add(plinth);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0xc2410c, transparent: true, opacity: 0.28, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.94, 2.02, 56), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.06;
    heroGroup.add(ring);

    // Stack of 3 warmly woven folded blankets
    const b1 = makeFoldedBlanket(0x0369a1, 0xe0f2fe, 2.25, 1.52, 0.34);
    b1.position.set(0, 0.17, 0);
    b1.rotation.y = -0.14;

    const b2 = makeFoldedBlanket(0xc2410c, 0xffedd5, 2.02, 1.38, 0.33);
    b2.position.set(0.06, 0.51, -0.02);
    b2.rotation.y = 0.1;

    const b3 = makeFoldedBlanket(0xd97706, 0xfef3c7, 1.78, 1.22, 0.3);
    b3.position.set(-0.04, 0.83, 0.03);
    b3.rotation.y = -0.06;

    const stackGroup = new THREE.Group();
    stackGroup.add(b1, b2, b3);
    heroGroup.add(stackGroup);

    // Orbiting warmth & winter snowflakes (subtle, refined)
    const moteGeo = new THREE.OctahedronGeometry(0.075, 0);
    const motes: Array<{ mesh: THREE.Mesh; radius: number; speed: number; yBase: number; phase: number }> = [];
    const moteColors = [0xfdba74, 0x7dd3fc, 0xfde68a, 0xc2410c, 0x38bdf8, 0x86efac];
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(
        moteGeo,
        new THREE.MeshStandardMaterial({
          color: moteColors[i % moteColors.length],
          roughness: 0.3,
          emissive: moteColors[i % moteColors.length],
          emissiveIntensity: 0.25,
        }),
      );
      const radius = 1.65 + (i % 3) * 0.28;
      const yBase = 0.45 + (i % 4) * 0.32;
      const phase = (i / 10) * Math.PI * 2;
      motes.push({ mesh: m, radius, speed: 0.35 + (i % 3) * 0.12, yBase, phase });
      heroGroup.add(m);
    }

    const applyTheme = () => {
      const dark = document.documentElement.dataset.theme === "dark";
      plinthMat.color.setHex(dark ? 0x2a241f : 0xeae4da);
      hemi.intensity = dark ? 0.8 : 1.05;
      keyLight.intensity = dark ? 1.35 : 1.5;
      ringMat.opacity = dark ? 0.45 : 0.28;
    };
    applyTheme();
    const mo = new MutationObserver(applyTheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    // Smooth pointer parallax + drag rotate
    let targetRotY = -0.35;
    let targetRotX = 0;
    let dragging = false;
    let prevX = 0;
    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      prevX = e.clientX;
      renderer.domElement.style.cursor = "grabbing";
    };
    const onPointerMove = (e: PointerEvent) => {
      if (dragging) {
        targetRotY += (e.clientX - prevX) * 0.01;
        prevX = e.clientX;
      } else {
        const rect = renderer.domElement.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 0.5;
        const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * 0.22;
        targetRotX = ny;
        targetRotY += (nx - targetRotY) * 0.025;
      }
    };
    const onPointerUp = () => {
      dragging = false;
      renderer.domElement.style.cursor = "grab";
    };
    const onLost = (e: Event) => {
      e.preventDefault();
      setFallback(true);
    };
    const el = renderer.domElement;
    el.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    el.addEventListener("webglcontextlost", onLost);

    const ro = new ResizeObserver(() => {
      const w = Math.max(host.clientWidth, 1);
      const h = Math.max(host.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(host);

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = mq.matches;
    const onMq = () => { reduced = mq.matches; };
    mq.addEventListener("change", onMq);

    let raf = 0;
    let t = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
      last = now;
      if (!reduced) {
        t += dt;
        if (!dragging) targetRotY += dt * 0.22;
        stackGroup.position.y = Math.sin(t * 1.4) * 0.05;
      }
      heroGroup.rotation.y += (targetRotY - heroGroup.rotation.y) * 0.08;
      heroGroup.rotation.x += (targetRotX - heroGroup.rotation.x) * 0.06;
      motes.forEach((m) => {
        const a = m.phase + t * m.speed;
        m.mesh.position.set(Math.cos(a) * m.radius, m.yBase + Math.sin(a * 1.6) * 0.14, Math.sin(a) * m.radius);
        m.mesh.rotation.y = a;
        m.mesh.rotation.x = a * 0.6;
      });
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      mq.removeEventListener("change", onMq);
      el.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      el.removeEventListener("webglcontextlost", onLost);
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) geos.add(mesh.geometry);
        if (Array.isArray(mesh.material)) mesh.material.forEach((mt) => mats.add(mt));
        else if (mesh.material) mats.add(mesh.material);
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      renderer.dispose();
      if (el.parentNode === host) host.removeChild(el);
    };
  }, []);

  if (fallback) {
    return (
      <svg className="lp-weave-svg" viewBox="0 0 360 300" fill="none" aria-hidden="true">
        <path d="M98 112L180 68L262 112V194L180 238L98 194Z" fill="var(--surface)" stroke="var(--primary)" strokeWidth="1.5" strokeOpacity="0.4" />
        <path d="M126 144L180 114L234 144L180 174Z" fill="var(--primary)" fillOpacity="0.24" stroke="var(--primary)" strokeWidth="1.5" />
        <path d="M142 166L180 187L218 166M142 184L180 205L218 184" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }

  return <div ref={mountRef} style={{ width: "100%", height: 290 }} aria-hidden="true" />;
}

export default HeroBlanket3D;
