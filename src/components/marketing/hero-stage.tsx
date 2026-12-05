"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useT } from "@/i18n/client";
import { AssemblyDrawing } from "./assembly-drawing";

// The 3D scene (and three.js) loads only on the client, after the headline has painted.
const BrakeScene = dynamic(() => import("./brake-scene").then((m) => m.BrakeScene), { ssr: false });

let webgl: boolean | undefined;
function webglAvailable() {
  if (webgl === undefined) {
    try {
      const c = document.createElement("canvas");
      webgl = !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch {
      webgl = false;
    }
  }
  return webgl;
}

const RM = "(prefers-reduced-motion: reduce)";
function subscribeReduced(cb: () => void) {
  const mq = window.matchMedia(RM);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const noSubscribe = () => () => {};

/**
 * The hero is taller than the viewport; its inner stage is sticky. Scrolling
 * through it drives the explode progress. Scrolling stays native: no hijacking.
 */
export function HeroStage({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  const t = useT();
  const section = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const reduced = useSyncExternalStore(subscribeReduced, () => window.matchMedia(RM).matches, () => false);
  const canWebgl = useSyncExternalStore(noSubscribe, webglAvailable, () => null);
  const [failed, setFailed] = useState(false);
  const mode: "pending" | "3d" | "static" = canWebgl === null ? "pending" : canWebgl && !failed ? "3d" : "static";
  const [ready, setReady] = useState(false);
  const [pct, setPct] = useState(0);

  useEffect(() => {
    const update = () => {
      const el = section.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const span = Math.max(1, r.height - window.innerHeight);
      const p = Math.min(1, Math.max(0, -r.top / span));
      progress.current = p;
      setPct(Math.round(p * 100));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const onReady = useCallback(() => setReady(true), []);
  const onFail = useCallback(() => setFailed(true), []);

  return (
    <section ref={section} className="relative h-[230vh] md:h-[260vh]" aria-label={t("Introduction")}>
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        <div className="bg-drawing-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_65%_50%,black_20%,transparent_75%)]" aria-hidden />
        <div className="absolute inset-x-0 bottom-0 top-[60%] md:inset-0 md:start-[38%]" aria-hidden={mode !== "static"}>
          {mode === "3d" ? (
            <div dir="ltr" className={`absolute inset-0 transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}>
              <BrakeScene progress={progress} reducedMotion={reduced} onReady={onReady} onFail={onFail} />
            </div>
          ) : null}
          {mode === "static" ? <AssemblyDrawing className="absolute inset-0 m-auto h-full max-h-[70vh] w-full max-w-[900px] p-6 text-fg/80" /> : null}
          {mode === "3d" && !ready ? <div className="absolute inset-0 flex items-center justify-center"><span className="label-tech animate-pulse">{t("Loading…")}</span></div> : null}
        </div>
        <div className="relative z-10 mx-auto flex h-full max-w-[1440px] flex-col px-5 pb-6 pt-24 md:px-10">
          <div className="flex-1">{children}</div>
          <div className="flex items-end justify-between gap-6">
            {footer}
            <div className="hidden min-w-[220px] text-end md:block">
              <div className="label-tech">{t("Civic 2001 · front brake · {pct}%", { pct: String(pct).padStart(3, "0") })}</div>
              <div className="mt-2 h-px w-full bg-border">
                <div className="h-px bg-signal" style={{ width: `${pct}%` }} />
              </div>
              <div className="label-tech mt-2">{pct < 100 ? t("Scroll to take it apart ↓") : t("Every part, in the right place")}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
