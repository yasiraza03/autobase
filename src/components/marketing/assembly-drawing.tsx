/**
 * Static line drawing of the exploded front brake corner (2001 Civic): the
 * fallback when WebGL is unavailable or the user prefers reduced motion, and
 * reusable artwork for auth screens. Pure SVG, theme-aware.
 */
export function AssemblyDrawing({ className, animate = false }: { className?: string; animate?: boolean }) {
  // Parts along a diagonal axle, drawn as ellipses (a simple oblique projection).
  const parts = [
    { x: 80, r: 62, kind: "hub", label: "Wheel hub" },
    { x: 170, r: 112, kind: "bracket" },
    { x: 230, r: 104, kind: "pad" },
    { x: 300, r: 104, kind: "disc", label: "Brake disc" },
    { x: 370, r: 104, kind: "pad", hot: true, label: "Brake pads · fits your Civic" },
    { x: 450, r: 118, kind: "caliper", label: "Caliper" },
    { x: 560, r: 40, kind: "nuts", label: "Wheel nuts" },
  ];
  const yAt = (x: number) => 210 - (x - 20) * (40 / 600);
  return (
    <svg viewBox="0 0 640 380" className={className} fill="none" role="img" aria-label="Line drawing of a car's front brake, taken apart: hub, disc, brake pads, caliper and wheel nuts">
      <defs>
        <pattern id="ab-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" strokeOpacity="0.18" strokeWidth="1" />
        </pattern>
      </defs>
      <line x1="20" y1="210" x2="620" y2="170" stroke="currentColor" strokeOpacity="0.35" strokeDasharray="18 5 3 5" />
      {parts.map((p, i) => {
        const y = yAt(p.x);
        const stroke = p.hot ? "var(--signal)" : "currentColor";
        const rx = p.r * 0.3;
        return (
          <g key={i} style={animate ? { strokeDasharray: 700, strokeDashoffset: 700, animation: `ab-draw 1.6s ${0.1 + i * 0.08}s var(--ease-precise) forwards` } : undefined}>
            {p.kind === "disc" ? (
              <>
                <ellipse cx={p.x} cy={y} rx={rx} ry={p.r} stroke={stroke} />
                <ellipse cx={p.x + 6} cy={y} rx={rx} ry={p.r} stroke={stroke} strokeOpacity="0.6" />
                <ellipse cx={p.x} cy={y} rx={rx * 0.6} ry={p.r * 0.6} stroke={stroke} strokeWidth="0.8" />
                {Array.from({ length: 4 }).map((_, k) => {
                  const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
                  return <circle key={k} cx={p.x + Math.cos(a) * rx * 0.38} cy={y + Math.sin(a) * p.r * 0.38} r="3" stroke={stroke} strokeWidth="0.8" />;
                })}
              </>
            ) : null}
            {p.kind === "hub" ? (
              <>
                <ellipse cx={p.x} cy={y} rx={rx} ry={p.r} stroke={stroke} />
                <ellipse cx={p.x} cy={y} rx={rx * 0.4} ry={p.r * 0.4} stroke={stroke} strokeWidth="0.8" />
              </>
            ) : null}
            {p.kind === "pad" || p.kind === "bracket" || p.kind === "caliper" ? (
              // a sector at the top of the disc
              <path
                d={`M ${p.x - rx * 0.45} ${y - p.r * 0.92} A ${rx} ${p.r} 0 0 1 ${p.x + rx * 0.45} ${y - p.r * 0.92} L ${p.x + rx * 0.3} ${y - p.r * 0.62} A ${rx * 0.66} ${p.r * 0.66} 0 0 0 ${p.x - rx * 0.3} ${y - p.r * 0.62} Z`}
                stroke={stroke}
                strokeWidth={p.hot ? 1.6 : 1}
                fill={p.kind === "pad" ? "url(#ab-hatch)" : "none"}
              />
            ) : null}
            {p.kind === "nuts"
              ? Array.from({ length: 4 }).map((_, k) => {
                  const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
                  return <polygon key={k} points={hexPoints(p.x + Math.cos(a) * 10, y + Math.sin(a) * 30, 7)} stroke={stroke} strokeWidth="0.9" />;
                })
              : null}
            {p.label ? (
              <g>
                <line x1={p.x} y1={y - p.r} x2={p.x + 18} y2={y - p.r - 24} stroke={stroke} strokeWidth="0.8" />
                <circle cx={p.x} cy={y - p.r} r="2" fill={p.hot ? "var(--signal)" : "currentColor"} />
                <text x={p.x + 22} y={y - p.r - 27} fill={p.hot ? "var(--accent)" : "currentColor"} fontFamily="var(--font-sans)" fontSize="11" fontWeight="600">{p.label}</text>
              </g>
            ) : null}
          </g>
        );
      })}
      <text x="20" y="366" fill="currentColor" fillOpacity="0.55" fontFamily="var(--font-mono)" fontSize="9" letterSpacing="0.8">HONDA CIVIC 2001 · FRONT BRAKE, TAKEN APART · ILLUSTRATION</text>
    </svg>
  );
}

function hexPoints(cx: number, cy: number, r: number) {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2;
    return `${(cx + Math.cos(a) * r * 0.45).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`;
  }).join(" ");
}
