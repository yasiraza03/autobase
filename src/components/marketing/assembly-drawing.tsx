"use client";

import { useLocale, useT } from "@/i18n/client";
import { msg } from "@/i18n/msg";

/**
 * Static line drawing of the exploded front brake corner (2001 Civic): the
 * fallback when WebGL is unavailable, and the artwork on auth screens.
 * Pure SVG, theme-aware (currentColor + signal/accent tokens).
 */
type Kind = "hub" | "bracket" | "pad" | "disc" | "caliper" | "nuts";
const PARTS: { x: number; r: number; kind: Kind; hot?: boolean; label?: string; lift?: number; below?: boolean }[] = [
  { x: 70, r: 58, kind: "hub", label: msg("Wheel hub"), below: true },
  { x: 165, r: 112, kind: "bracket" },
  { x: 228, r: 104, kind: "pad", hot: true },
  { x: 300, r: 104, kind: "disc", label: msg("Brake disc"), lift: 18 },
  { x: 372, r: 104, kind: "pad", hot: true, label: msg("Brake pads · fits your Civic") },
  { x: 450, r: 118, kind: "caliper", label: msg("Caliper"), below: true },
  { x: 552, r: 46, kind: "nuts", label: msg("Wheel nuts"), lift: 8 },
];
const K = 0.42; // ellipse squash: how side-on the parts are seen
const yAt = (x: number) => 215 - (x - 20) * (36 / 600);
const pt = (cx: number, cy: number, rx: number, ry: number, deg: number) => {
  const t = (deg * Math.PI) / 180;
  return `${(cx + rx * Math.cos(t)).toFixed(1)} ${(cy - ry * Math.sin(t)).toFixed(1)}`;
};

/** A sector across the top of the disc: pads, caliper, bracket. */
function sectorPath(cx: number, cy: number, r: number, inner: number, from: number, to: number) {
  const rx = r * K;
  const irx = r * inner * K;
  const ir = r * inner;
  return `M ${pt(cx, cy, rx, r, from)} A ${rx} ${r} 0 0 0 ${pt(cx, cy, rx, r, to)} L ${pt(cx, cy, irx, ir, to)} A ${irx} ${ir} 0 0 1 ${pt(cx, cy, irx, ir, from)} Z`;
}

export function AssemblyDrawing({ className, animate = false }: { className?: string; animate?: boolean }) {
  const t = useT();
  // The drawing is laid out left-to-right; Urdu labels still need right-to-left word order.
  const rtl = useLocale() === "ur";
  return (
    <svg viewBox="0 0 640 380" direction="ltr" className={className} fill="none" role="img" aria-label={t("Line drawing of a car's front brake, taken apart: wheel hub, brake disc, brake pads, caliper and wheel nuts")}>
      <defs>
        <pattern id="ab-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="5" stroke="var(--signal)" strokeOpacity="0.45" strokeWidth="1" />
        </pattern>
      </defs>
      <line x1="16" y1={yAt(16)} x2="624" y2={yAt(624)} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="18 5 3 5" />
      {PARTS.map((p, i) => {
        const y = yAt(p.x);
        const stroke = p.hot ? "var(--signal)" : "currentColor";
        const rx = p.r * K;
        const sw = p.hot ? 1.6 : 1.15;
        const drawStyle = animate ? { strokeDasharray: 900, strokeDashoffset: 900, animation: `ab-draw 1.8s ${0.1 + i * 0.09}s var(--ease-precise) forwards` } : undefined;
        let top = y - p.r;
        return (
          <g key={i} stroke={stroke} strokeWidth={sw} strokeLinejoin="round">
            <g style={drawStyle}>
              {p.kind === "disc" ? (
                <>
                  <ellipse cx={p.x + 7} cy={y} rx={rx} ry={p.r} strokeOpacity="0.45" />
                  <ellipse cx={p.x} cy={y} rx={rx} ry={p.r} fill="var(--bg)" fillOpacity="0.6" />
                  <ellipse cx={p.x} cy={y} rx={rx * 0.62} ry={p.r * 0.62} strokeWidth="0.9" />
                  <ellipse cx={p.x} cy={y} rx={rx * 0.22} ry={p.r * 0.22} strokeWidth="0.9" />
                  {[45, 135, 225, 315].map((d) => {
                    const [cx, cy] = pt(p.x, y, rx * 0.42, p.r * 0.42, d).split(" ").map(Number);
                    return <ellipse key={d} cx={cx} cy={cy} rx="2.6" ry="5" strokeWidth="0.9" />;
                  })}
                </>
              ) : null}
              {p.kind === "hub" ? (
                <>
                  <ellipse cx={p.x - 10} cy={y} rx={rx * 0.6} ry={p.r * 0.55} strokeOpacity="0.5" />
                  <ellipse cx={p.x} cy={y} rx={rx} ry={p.r} fill="var(--bg)" fillOpacity="0.6" />
                  <ellipse cx={p.x} cy={y} rx={rx * 0.45} ry={p.r * 0.45} strokeWidth="0.9" />
                  {[45, 135, 225, 315].map((d) => {
                    const [cx, cy] = pt(p.x, y, rx * 0.72, p.r * 0.72, d).split(" ").map(Number);
                    return <line key={d} x1={cx} y1={cy} x2={cx + 22} y2={cy - 1.3} strokeWidth="1.6" strokeLinecap="round" />;
                  })}
                </>
              ) : null}
              {p.kind === "pad" ? <path d={sectorPath(p.x, y, p.r * 1.02, 0.66, 52, 128)} fill="url(#ab-hatch)" /> : null}
              {p.kind === "bracket" ? <path d={sectorPath(p.x, y, p.r, 0.78, 38, 142)} strokeOpacity="0.7" /> : null}
              {p.kind === "caliper" ? (
                <>
                  <path d={sectorPath(p.x, y, p.r, 0.74, 46, 134)} fill="var(--bg)" fillOpacity="0.6" />
                  <path d={sectorPath(p.x + 10, y, p.r, 0.74, 46, 134)} strokeOpacity="0.45" />
                </>
              ) : null}
              {p.kind === "nuts"
                ? [45, 135, 225, 315].map((d) => {
                    const [cx, cy] = pt(p.x, y, 16, p.r, d).split(" ").map(Number);
                    return <polygon key={d} points={hex(cx, cy, 10)} strokeWidth="1" fill="var(--bg)" fillOpacity="0.6" />;
                  })
                : null}
            </g>
            {p.label ? (
              (() => {
                const dir = p.below ? -1 : 1;
                if (p.below) top = p.kind === "caliper" ? y - p.r * 0.74 : y + p.r;
                const lift = (24 + (p.lift ?? 0)) * dir;
                return (
                  <g strokeWidth="0.9" style={animate ? { opacity: 0, animation: `ab-reveal 500ms ${0.9 + i * 0.09}s var(--ease-precise) forwards` } : undefined}>
                    <line x1={p.x} y1={top} x2={p.x + 16} y2={top - lift} />
                    <circle cx={p.x} cy={top} r="2.4" fill={p.hot ? "var(--signal)" : "currentColor"} stroke="none" />
                    <text x={p.x + 20} y={top - lift + (p.below ? 12 : -4)} stroke="none" fill={p.hot ? "var(--accent)" : "currentColor"} fontFamily="var(--font-sans)" fontSize="12.5" fontWeight="600" direction={rtl ? "rtl" : undefined} textAnchor={rtl ? "end" : undefined}>{t(p.label)}</text>
                  </g>
                );
              })()
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

function hex(cx: number, cy: number, r: number) {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2;
    return `${(cx + Math.cos(a) * r * 0.55).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`;
  }).join(" ");
}
