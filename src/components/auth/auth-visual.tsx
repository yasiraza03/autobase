import { Check } from "lucide-react";
import { AssemblyDrawing } from "@/components/marketing/assembly-drawing";
import { cn } from "@/lib/text";
import { getT } from "@/i18n/server";

/** Right-hand panel on auth screens: the Civic brake drawing and a worked example. Decorative. */
export async function AuthVisual({ className }: { className?: string }) {
  const t = await getT();
  const perks = [t("Find the part that fits, in seconds"), t("Keep selling when the internet drops"), t("Know your stock, udhaar and profit")];
  return (
    <aside aria-hidden className={cn("relative flex-col overflow-hidden border-s border-border bg-surface-2", className)}>
      <div className="bg-drawing-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_50%_45%,black_30%,transparent_80%)]" />
      <div className="relative flex flex-1 flex-col px-12 pb-12 pt-16 xl:px-16">
        <p className="text-[13px] font-semibold text-muted">{t("Honda Civic 2001 · front brake, taken apart")}</p>
        <div className="flex flex-1 items-center py-6" dir="ltr">
          <AssemblyDrawing animate className="w-full max-w-[760px] text-fg/80" />
        </div>

        <div className="grid gap-8 xl:grid-cols-[1.1fr_1fr] xl:items-end">
          <div className="rounded-lg border border-border bg-surface p-5 shadow-card">
            <div className="text-[12.5px] text-subtle">{t("Customer says")}</div>
            <div dir="ltr" className="mt-1 text-start text-[17px] font-semibold rtl:text-end">“{t("2001 civic ke brake pad chahiye")}”</div>
            <div className="mt-4 space-y-2.5 border-t border-border pt-4 text-[14px]">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{t("Genuine Honda pads")}</span>
                <span className="flex items-center gap-1 text-[12.5px] text-success"><Check className="h-3.5 w-3.5" /> {t("Exact match")}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{t("Aftermarket A")}</span>
                <span className="flex items-center gap-1 text-[12.5px] text-success"><Check className="h-3.5 w-3.5" /> {t("Checked fit")}</span>
              </div>
              <div className="flex items-center justify-between gap-3 text-muted">
                <span>{t("On your shelf")}</span>
                <span className="tabular-nums text-fg">10</span>
              </div>
            </div>
            <div className="mt-4 text-[11.5px] text-subtle">{t("Example with sample figures")}</div>
          </div>
          <ul className="space-y-3">
            {perks.map((p) => (
              <li key={p} className="flex items-start gap-2.5 text-[15px]">
                <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-signal" />
                {p}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </aside>
  );
}
