"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n/msg";

/**
 * "Exploded assembly": the front brake corner of a 2001 Honda Civic (7th gen),
 * modelled procedurally. Scroll progress (0 → 1) takes it apart; callouts name
 * each part. The brake pads (the part a shop actually sells and has to get
 * right) are lit in the signal colour.
 *
 * Performance: shared geometries, no post-processing, DPR capped, the loop runs
 * only while visible and the tab is active, everything disposed on unmount.
 */

export type Callout = { id: string; title: string; meta: string; signal?: boolean; at: number };

export const CALLOUTS: Callout[] = [
  { id: "pads", title: msg("Brake pads"), meta: msg("Fits your 2001 Civic · confirmed"), signal: true, at: 0.1 },
  { id: "disc", title: msg("Brake disc"), meta: msg("Genuine or other brands"), at: 0.3 },
  { id: "caliper", title: msg("Caliper"), meta: msg("In stock · main shop"), at: 0.42 },
  { id: "hub", title: msg("Wheel hub"), meta: msg("4 studs"), at: 0.55 },
  { id: "nuts", title: msg("Wheel nuts"), meta: msg("Set of 4"), at: 0.66 },
];

type Props = {
  /** Read on every frame: 0 = assembled, 1 = fully exploded. */
  progress: React.RefObject<number>;
  reducedMotion: boolean;
  onReady?: () => void;
  onFail?: () => void;
};

const TAU = Math.PI * 2;

function ring(outer: number, inner: number, steps: number) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outer, 0, TAU, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, inner, 0, TAU, true);
  shape.holes.push(hole);
  shape.autoClose = true;
  void steps;
  return shape;
}

/** Annular sector (a pad or caliper outline) centred on angle `mid`. */
function sector(r0: number, r1: number, mid: number, span: number) {
  const s = new THREE.Shape();
  const a0 = mid - span / 2;
  const a1 = mid + span / 2;
  s.moveTo(Math.cos(a0) * r1, Math.sin(a0) * r1);
  s.absarc(0, 0, r1, a0, a1, false);
  s.lineTo(Math.cos(a1) * r0, Math.sin(a1) * r0);
  s.absarc(0, 0, r0, a1, a0, true);
  s.closePath();
  return s;
}

function extrude(shape: THREE.Shape, depth: number, bevel = 0.008, curveSegments = 48) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

export function BrakeScene({ progress, reducedMotion, onReady, onFail }: Props) {
  const t = useT();
  const mount = useRef<HTMLDivElement>(null);
  const labels = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    const host = mount.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      onFail?.();
      return;
    }
    const small = window.matchMedia("(max-width: 768px)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    host.appendChild(renderer.domElement);
    renderer.domElement.setAttribute("aria-hidden", "true");

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(4, 6, 5);
    scene.add(key, new THREE.AmbientLight(0xffffff, 0.25));

    const signal = new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue("--signal").trim() || "#ff5a1f");
    const dark = document.documentElement.getAttribute("data-theme") === "dark";

    // ---------- materials ----------
    const machined = new THREE.MeshStandardMaterial({ color: dark ? 0xbfc3c8 : 0xaeb3b9, metalness: 0.95, roughness: 0.28 });
    const castIron = new THREE.MeshStandardMaterial({ color: 0x6f7479, metalness: 0.7, roughness: 0.6 });
    const painted = new THREE.MeshStandardMaterial({ color: 0x24272b, metalness: 0.35, roughness: 0.42 });
    const blackened = new THREE.MeshStandardMaterial({ color: 0x34383d, metalness: 0.6, roughness: 0.55 });
    const backing = new THREE.MeshStandardMaterial({ color: signal, metalness: 0.55, roughness: 0.38, emissive: signal, emissiveIntensity: 0.12 });
    const padHot = new THREE.MeshStandardMaterial({ color: signal, metalness: 0.1, roughness: 0.62, emissive: signal, emissiveIntensity: 0.25 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd4d7da, metalness: 1, roughness: 0.16 });
    const materials = [machined, castIron, painted, blackened, backing, padHot, chrome];

    // ---------- geometry (1 unit ≈ 100 mm) ----------
    const seg = small ? 48 : 72;
    const gDiscFace = extrude(ring(1.31, 0.8, seg), 0.07, 0.006, seg);
    const gVane = new THREE.BoxGeometry(0.46, 0.035, 0.1);
    const gHatFace = extrude(ring(0.8, 0.33, seg), 0.06, 0.006, seg);
    const gHatWall = new THREE.CylinderGeometry(0.79, 0.79, 0.3, seg, 1, true).rotateX(Math.PI / 2);
    const gHubFlange = extrude(ring(0.74, 0.3, seg), 0.12, 0.01, seg);
    const gHubBoss = new THREE.CylinderGeometry(0.3, 0.34, 0.7, seg).rotateX(Math.PI / 2);
    const gStud = new THREE.CylinderGeometry(0.05, 0.05, 0.62, 12).rotateX(Math.PI / 2);
    const gNut = new THREE.CylinderGeometry(0.1, 0.1, 0.16, 6).rotateX(Math.PI / 2);
    const gNutCone = new THREE.CylinderGeometry(0.075, 0.1, 0.07, 18).rotateX(Math.PI / 2);
    const gPadBack = extrude(sector(0.82, 1.33, Math.PI / 2, 1.05), 0.04, 0.004, 24);
    const gPadFriction = extrude(sector(0.86, 1.29, Math.PI / 2, 0.95), 0.1, 0.01, 24);
    const gCaliper = extrude(sector(0.92, 1.5, Math.PI / 2, 1.2), 0.2, 0.03, 24);
    const gBridge = extrude(sector(1.36, 1.5, Math.PI / 2, 1.0), 0.6, 0.02, 24);
    const gPiston = new THREE.CylinderGeometry(0.22, 0.22, 0.18, 32).rotateX(Math.PI / 2);
    const gBracket = extrude(sector(1.0, 1.58, Math.PI / 2, 1.5), 0.08, 0.01, 24);
    const geometries = [gDiscFace, gVane, gHatFace, gHatWall, gHubFlange, gHubBoss, gStud, gNut, gNutCone, gPadBack, gPadFriction, gCaliper, gBridge, gPiston, gBracket];

    // ---------- assembly ----------
    // Each part moves from an assembled offset to an exploded one. Rotating
    // parts (hub, disc, nuts) spin with the wheel; the caliper side does not.
    type Part = { obj: THREE.Object3D; p0: THREE.Vector3; p1: THREE.Vector3; spins: boolean; id?: string; anchor?: THREE.Vector3 };
    const parts: Part[] = [];
    const assembly = new THREE.Group();
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const add = (obj: THREE.Object3D, p0: THREE.Vector3, p1: THREE.Vector3, spins: boolean, id?: string, anchor?: THREE.Vector3) => {
      obj.position.copy(p0);
      assembly.add(obj);
      parts.push({ obj, p0, p1, spins, id, anchor });
    };

    // Hub with 4 studs (4 × 100 mm PCD).
    const hub = new THREE.Group();
    hub.add(new THREE.Mesh(gHubFlange, machined));
    const boss = new THREE.Mesh(gHubBoss, castIron);
    boss.position.z = -0.38;
    hub.add(boss);
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(gStud, chrome);
      const a = (i / 4) * TAU + Math.PI / 4;
      s.position.set(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.3);
      hub.add(s);
    }
    add(hub, v(0, 0, 0.2), v(0, 0, -2.4), true, "hub", v(-0.5, -0.5, 0));

    // Bracket (behind the disc, fixed).
    add(new THREE.Mesh(gBracket, blackened), v(0, 0, -0.45), v(0, 0.35, -1.55), false);

    // Ventilated disc: two faces, radial vanes, and the hat.
    const disc = new THREE.Group();
    const faceA = new THREE.Mesh(gDiscFace, castIron);
    faceA.position.z = -0.085;
    const faceB = new THREE.Mesh(gDiscFace, machined);
    faceB.position.z = 0.085;
    disc.add(faceA, faceB);
    const vanes = small ? 24 : 36;
    for (let i = 0; i < vanes; i++) {
      const a = (i / vanes) * TAU;
      const m = new THREE.Mesh(gVane, castIron);
      m.position.set(Math.cos(a) * 1.05, Math.sin(a) * 1.05, 0);
      m.rotation.z = a + 0.25;
      disc.add(m);
    }
    const hatWall = new THREE.Mesh(gHatWall, castIron);
    hatWall.position.z = 0.25;
    const hatFace = new THREE.Mesh(gHatFace, machined);
    hatFace.position.z = 0.4;
    disc.add(hatWall, hatFace);
    add(disc, v(0, 0, -0.1), v(0, 0, 0), true, "disc", v(-0.95, -0.85, 0.12));

    // Pads either side of the disc.
    const pad = (side: -1 | 1) => {
      const g = new THREE.Group();
      const b = new THREE.Mesh(gPadBack, backing);
      const f = new THREE.Mesh(gPadFriction, padHot);
      b.position.z = side * 0.07;
      g.add(b, f);
      return g;
    };
    add(pad(-1), v(0, 0, -0.27), v(0, 0.55, -0.85), false);
    add(pad(1), v(0, 0, 0.07), v(0, 0.55, 0.8), false, "pads", v(-0.55, 1.2, 0));

    // Caliper: two halves of the body and a bridge, lifted off on explode.
    const caliper = new THREE.Group();
    const inner = new THREE.Mesh(gCaliper, painted);
    inner.position.z = -0.5;
    const outer = new THREE.Mesh(gCaliper, painted);
    outer.position.z = 0.28;
    const bridge = new THREE.Mesh(gBridge, painted);
    bridge.position.z = -0.11;
    const piston = new THREE.Mesh(gPiston, machined);
    piston.position.set(0, 1.2, -0.66);
    caliper.add(inner, outer, bridge, piston);
    add(caliper, v(0, 0, 0), v(0, 0.75, 1.5), false, "caliper", v(-0.6, 1.45, 0.3));

    // Wheel nuts on the studs.
    const nuts = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const n = new THREE.Group();
      const hex = new THREE.Mesh(gNut, chrome);
      const cone = new THREE.Mesh(gNutCone, chrome);
      cone.position.z = -0.1;
      n.add(hex, cone);
      n.position.set(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0);
      nuts.add(n);
    }
    add(nuts, v(0, 0, 0.6), v(0, 0, 2.9), true, "nuts", v(-0.35, -0.35, 0.1));

    // The axle runs diagonally through the frame.
    const rig = new THREE.Group();
    rig.add(assembly);
    rig.rotation.set(-0.3, 0.9, 0);
    scene.add(rig);

    // ---------- sizing ----------
    let width = 1;
    let height = 1;
    const resize = () => {
      width = host.clientWidth || 1;
      height = host.clientHeight || 1;
      renderer.setSize(width, height, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = width / height;
      const dist = camera.aspect < 0.8 ? 17 : camera.aspect < 1.2 ? 14 : 11.5;
      camera.position.set(0, 0.5, dist);
      camera.lookAt(0, 0.2, 0);
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    // ---------- interaction ----------
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointer = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    if (!reducedMotion) window.addEventListener("pointermove", onPointer, { passive: true });

    // ---------- loop ----------
    const tmp = new THREE.Vector3();
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    let spin = 0;
    let eased = 0;
    let last = performance.now();
    let visible = true;
    let raf = 0;
    let ready = false;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const target = Math.min(1, Math.max(0, progress.current ?? 0));
      eased = reducedMotion ? target : eased + (target - eased) * Math.min(1, dt * 6);
      const e = ease(eased);

      if (!reducedMotion) spin += dt * (0.35 - e * 0.25);
      pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3);
      pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3);
      rig.rotation.y = 0.9 - e * 0.2 + pointer.x * 0.08;
      rig.rotation.x = -0.3 + e * 0.05 + pointer.y * 0.05;

      for (const p of parts) {
        p.obj.position.lerpVectors(p.p0, p.p1, e);
        if (p.spins) p.obj.rotation.z = spin;
      }

      renderer.render(scene, camera);

      // Callouts sit at fixed points in the assembly's frame (they don't orbit with the spin).
      for (const p of parts) {
        if (!p.id || !p.anchor) continue;
        const el = labels.current[p.id];
        if (!el) continue;
        const c = CALLOUTS.find((x) => x.id === p.id)!;
        tmp.copy(p.anchor).add(p.obj.position).applyMatrix4(assembly.matrixWorld).project(camera);
        const x = (tmp.x * 0.5 + 0.5) * width;
        const y = (-tmp.y * 0.5 + 0.5) * height;
        const show = Math.min(1, Math.max(0, (eased - c.at) / 0.12));
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        el.dataset.side = x > width - 250 ? "l" : "r";
        el.style.opacity = String(show);
        el.style.visibility = show > 0.01 ? "visible" : "hidden";
      }

      if (!ready) {
        ready = true;
        onReady?.();
      }
      if (visible && !document.hidden && !reducedMotion) raf = requestAnimationFrame(frame);
    };

    const kick = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    kick();

    // Pause when off-screen or hidden; with reduced motion, render only on scroll.
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) kick();
    });
    io.observe(host);
    const onVis = () => !document.hidden && visible && kick();
    document.addEventListener("visibilitychange", onVis);
    const onScroll = () => reducedMotion && visible && kick();
    if (reducedMotion) window.addEventListener("scroll", onScroll, { passive: true });

    const onLost = (e: Event) => {
      e.preventDefault();
      onFail?.();
    };
    renderer.domElement.addEventListener("webglcontextlost", onLost);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVis);
      renderer.domElement.removeEventListener("webglcontextlost", onLost);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [progress, reducedMotion, onReady, onFail]);

  return (
    <div ref={mount} className="absolute inset-0">
      <div className="pointer-events-none absolute inset-0 z-10" aria-hidden>
        {CALLOUTS.map((c) => (
          <div key={c.id} ref={(el) => { labels.current[c.id] = el; }} data-side="r" className="group absolute left-0 top-0" style={{ opacity: 0, visibility: "hidden", willChange: "transform, opacity" }}>
            <span className={`absolute -left-[3px] -top-[3px] h-[7px] w-[7px] rounded-full border ${c.signal ? "border-signal bg-signal" : "border-fg bg-bg"}`} />
            <span className={`absolute left-0 top-0 h-px w-14 origin-left -rotate-[28deg] group-data-[side=l]:rotate-[208deg] ${c.signal ? "bg-signal" : "bg-fg/50"}`} />
            <div className="absolute left-[50px] top-[-42px] whitespace-nowrap rounded-sm bg-bg/80 px-2 py-1 backdrop-blur-[2px] group-data-[side=l]:left-auto group-data-[side=l]:right-[50px] group-data-[side=l]:text-right">
              <div dir="auto" className={`text-[13px] font-semibold tracking-[-0.01em] ${c.signal ? "text-accent" : "text-fg"}`}>{t(c.title)}</div>
              <div dir="auto" className="hidden text-[11.5px] text-muted sm:block">{t(c.meta)}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
