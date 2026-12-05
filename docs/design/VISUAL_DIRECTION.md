# Autobase visual direction — "Tolerance"

Status: adopted. This document explains the visual language and the reasons behind it.
Read it before changing tokens, typography or layouts. Values live in `src/app/globals.css`.

## 1. The idea

Spare parts are a game of tolerances. A clutch plate either fits or it doesn't, and the
difference is a tenth of a millimetre and a part number. The product's job is to remove
uncertainty from that decision.

So the visual language borrows from the **engineering drawing**, not from SaaS dashboards:

- **Hairlines, not boxes.** Structure comes from 1px rules and alignment, the way a drawing
  is ruled. Shadows are almost absent. Corners are tight (2–6px): machined, not inflated.
- **Callouts and leaders.** Important facts are labelled the way a technical drawing labels a
  component: a mono caption, a leader line, a value. We use this for fitment status, KPIs and
  the landing hero's annotations.
- **The title block.** Every drawing has a small block with sheet number, scale and
  revision. Page headers carry a mono "sheet code" (e.g. `PRT-01`) and metadata. It costs
  little and makes every screen feel part of one documented system.
- **One signal colour.** Engineering drawings are monochrome with one mark colour. We use
  *International Orange*, the aerospace and safety colour, sparingly, for the thing that
  matters on the screen.

We considered and rejected three other directions:

| Direction | Why not |
|---|---|
| Dark neon "cyber garage" | Reads as gaming. Tiring for an eight-hour counter shift. It's the AI-slop default. |
| Glass/gradient SaaS | Indistinguishable from any CRM, and it hurts table legibility. |
| Heritage/workshop (leather, serif, rust) | Charming, but it signals small and local. We want international and precise. |

## 2. Surfaces and intensity

All surfaces share one DNA but turn the intensity up or down:

| Surface | Intensity | Character |
|---|---|---|
| Marketing site | Loud, friendly | Big expanded headlines, a 3D brake corner from a 2001 Honda Civic that the visitor takes apart by scrolling, and perks explained in plain words with small visuals. Engineering vocabulary (sheet codes, mono captions) is kept out of the marketing copy |
| Auth | Medium | Split screen: the form on paper with large, comfortable fields (show/hide on passwords), and a panel with the Civic brake line drawing, which draws itself in, a worked "customer says…" example and three perks. Plain-language copy |
| Onboarding | Medium | "Shop setup": a progress gauge in the header, a numbered step rail (compact bar on phones), one question per step with large choice cards, switches for payment methods and a self-ticking first-day checklist |
| Customer app | Quiet | Instrument panel: dense, hairline-ruled, mono labels, the signal colour only for state and the primary action |
| Platform console | Quiet, dark | A control room: always dark graphite, denser mono data, clearly not the customer app |

## 3. Colour

The light theme uses warm "engineered paper" with graphite ink. The dark theme is graphite
with warm-white ink, never pure black on pure white.

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#F2F0EB` | `#0E1012` | page |
| `surface` | `#FBFAF7` | `#15181B` | panels |
| `surface-2/3` | `#ECE9E2` / `#E2DED5` | `#1B1F23` / `#23282D` | wells, hover, header rows |
| `border` | `#DAD6CC` | `#262B30` | hairlines |
| `fg` | `#121416` | `#E9E7E2` | ink |
| `accent` | `#BF3D08` | `#FF6A2B` | interactive and AA-safe text |
| `signal` | `#FF5A1F` | `#FF6A2B` | graphic marks only: 3D highlight, dots, chart series 1 |
| status | green / amber / red / steel-blue | lifted equivalents | state, always with a label or icon |

`accent` and `signal` are split on purpose. Pure International Orange fails text contrast on
paper, so text and buttons use the deeper `accent`, which passes WCAG AA at 4.7:1 on paper
and 5.4:1 against white button text. `signal` is reserved for non-text marks, where a 3:1
ratio is enough.

The chart palette is validated with the dataviz validator for light and dark surfaces.
Series 1 is always the signal colour.

## 4. Type

| Role | Face | Notes |
|---|---|---|
| Display | **Archivo**, expanded (`font-stretch: 125%`), 600–800 | Wide and mechanical, like stencilled plates. Headlines, section intros, hero metrics |
| UI | **Archivo**, normal width, 400–600 | One variable family covers both roles: one download, a coherent voice |
| Technical | **IBM Plex Mono** 400/500 | Part numbers, SKUs, sheet codes, captions, keyboard hints, tabular data labels |

The scale is set in rem. Display sizes use `clamp()`. Tracking is tight on display (−0.03em)
and wide on mono captions (+0.08em, uppercase). Money and quantities always use
`tabular-nums`.

## 5. Shape, depth and motion

- Radius: 2px for inputs, buttons and badges; 6px for panels; no larger radius anywhere in the app.
- Depth: hairline borders; one soft shadow, only for floating layers (menus, dialogs, the palette).
- Motion: short (120–220ms) and purposeful: reveal, confirm, relate. The landing page is the
  only place with choreography. Every animation respects `prefers-reduced-motion`.
  Scrolling is never hijacked.

## 6. The 3D hero: "Exploded assembly"

The object is the **front brake corner of a 2001 Honda Civic (7th generation)**: wheel hub
with four studs, ventilated disc, brake pads, caliper and wheel nuts. The Civic and the
CG125 are among the most familiar vehicles at a Pakistani parts counter, and brake pads
are a part a shop sells every day and has to get right. It is built procedurally in
Three.js: no downloaded model, no licensing questions, no brand logos.

- At rest it is assembled and the wheel side turns slowly; the caliper side stays still,
  as on a real car.
- Scrolling separates the parts along the axle. Plain-language callouts name them
  ("Brake pads · fits your 2001 Civic · verified").
- The brake pads are lit in signal orange. They are the "fitment" the product verifies,
  and the next section continues the story: customer says it → vehicle → parts that fit →
  stock on the shelf, with Civic 2001, City and CG125 examples.
- Performance: shared geometry per part type, no post-processing, device pixel ratio
  capped at 1.75 (1.5 on small screens), rendering paused when off-screen or when the tab
  is hidden, everything disposed on unmount. three.js loads only on the client, after
  the headline has painted.
- With reduced motion, nothing moves by itself: no spin, no easing, and the parts move
  only as the visitor scrolls. Without WebGL, or if the context is lost, a static SVG line
  drawing of the same assembly is shown.
- Vehicle names are used only to name vehicles; the footer says so.

## 7. Rules of thumb (quality gate)

1. If a screen could belong to any CRM, it isn't done.
2. One signal mark per view. If everything is orange, nothing is.
3. Never show unverified compatibility in the same visual weight as verified.
4. No decorative charts and no fake data. Marketing visuals use real component names and
   plausible part numbers, labelled as illustrative where needed.
5. Function first: the POS stays keyboard-fast, and tables stay dense and scannable.
