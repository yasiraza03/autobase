import { getT } from "@/i18n/server";
import { msg } from "@/i18n/msg";
import type { T } from "@/i18n/translate-core";

/**
 * "One OS" schematic: every module writes to the same ledgers. Drawn as a
 * wiring diagram: modules on two rails, one bus in the middle.
 */
const TOP = [
  { code: "01", name: msg("Find parts"), sub: msg("by car, bike, name or number") },
  { code: "02", name: msg("Sell at the counter"), sub: msg("fast, with or without internet") },
  { code: "03", name: msg("Stock"), sub: msg("every shop and godown") },
  { code: "04", name: msg("Buying"), sub: msg("orders and deliveries from suppliers") },
];
const BOTTOM = [
  { code: "05", name: msg("Customers & udhaar"), sub: msg("who owes what, since when") },
  { code: "06", name: msg("Suppliers"), sub: msg("what you owe, price changes") },
  { code: "07", name: msg("Reports"), sub: msg("profit, slow stock, what to reorder") },
  { code: "08", name: msg("Assistant"), sub: msg("ask in plain words") },
];

function Module({ m, signal, t }: { m: { code: string; name: string; sub: string }; signal?: boolean; t: T }) {
  return (
    <div className="relative rounded-md border border-border bg-surface px-4 py-3.5">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] tracking-[0.08em] text-subtle">{m.code}</span>
        <span aria-hidden className={signal ? "h-1.5 w-1.5 bg-signal" : "h-1.5 w-1.5 border border-border-strong"} />
      </div>
      <div className="mt-2 font-semibold leading-tight">{t(m.name)}</div>
      <div className="mt-1 text-[12px] text-subtle">{t(m.sub)}</div>
    </div>
  );
}

export async function OsSchematic() {
  const t = await getT();
  return (
    <div className="relative">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {TOP.map((m, i) => <Module key={m.code} m={m} signal={i === 0} t={t} />)}
      </div>
      {/* the bus */}
      <div className="relative my-3 lg:my-0 lg:h-28" aria-hidden>
        <div className="absolute inset-x-0 top-1/2 hidden h-px bg-fg/70 lg:block" />
        {[12.5, 37.5, 62.5, 87.5].map((x) => (
          <span key={x} className="absolute top-0 hidden h-full w-px bg-border-strong lg:block" style={{ left: `${x}%` }}>
            <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 bg-fg" />
          </span>
        ))}
      </div>
      <div className="relative z-10 mx-auto -my-1 w-fit rounded-sm border border-fg bg-bg px-4 py-2 text-center lg:absolute lg:left-1/2 lg:top-1/2 lg:my-0 lg:-translate-x-1/2 lg:-translate-y-1/2">
        <div className="text-[13px] font-semibold">{t("One record")}</div>
        <div className="text-[12px] text-muted">{t("every sale, rupee and part")}</div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:mt-0 lg:grid-cols-4">
        {BOTTOM.map((m) => <Module key={m.code} m={m} t={t} />)}
      </div>
    </div>
  );
}
