import { Check } from "lucide-react";
import { AssemblyDrawing } from "@/components/marketing/assembly-drawing";
import { cn } from "@/lib/text";

const PERKS = ["Find the part that fits, in seconds", "Keep selling when the internet drops", "Know your stock, udhaar and profit"];

/** Right-hand panel on auth screens: the Civic brake drawing and a worked example. Decorative. */
export function AuthVisual({ className }: { className?: string }) {
  return (
    <aside aria-hidden className={cn("relative flex-col overflow-hidden border-l border-border bg-surface-2", className)}>
      <div className="bg-drawing-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_50%_45%,black_30%,transparent_80%)]" />
      <div className="relative flex flex-1 flex-col px-12 pb-12 pt-16 xl:px-16">
        <p className="text-[13px] font-semibold text-muted">Honda Civic 2001 · front brake, taken apart</p>
        <div className="flex flex-1 items-center py-6">
          <AssemblyDrawing animate className="w-full max-w-[760px] text-fg/80" />
        </div>

        <div className="grid gap-8 xl:grid-cols-[1.1fr_1fr] xl:items-end">
          <div className="rounded-lg border border-border bg-surface p-5 shadow-card">
            <div className="text-[12.5px] text-subtle">Customer says</div>
            <div className="mt-1 text-[17px] font-semibold">“2001 civic ke brake pad chahiye”</div>
            <div className="mt-4 space-y-2.5 border-t border-border pt-4 text-[14px]">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">Genuine Honda pads</span>
                <span className="flex items-center gap-1 text-[12.5px] text-success"><Check className="h-3.5 w-3.5" /> Exact match</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">Aftermarket A</span>
                <span className="flex items-center gap-1 text-[12.5px] text-success"><Check className="h-3.5 w-3.5" /> Checked fit</span>
              </div>
              <div className="flex items-center justify-between gap-3 text-muted">
                <span>On your shelf</span>
                <span className="tabular-nums text-fg">10</span>
              </div>
            </div>
            <div className="mt-4 text-[11.5px] text-subtle">Example with sample figures</div>
          </div>
          <ul className="space-y-3">
            {PERKS.map((p) => (
              <li key={p} className="flex items-start gap-2.5 text-[15px]">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-signal" />
                {p}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </aside>
  );
}
