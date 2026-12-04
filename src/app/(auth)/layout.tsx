import Link from "next/link";
import { Boxes, ScanLine, ShieldCheck, Wrench } from "lucide-react";
import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_520px]">
      <aside className="relative hidden overflow-hidden bg-[#0d1117] p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)", backgroundSize: "36px 36px" }} />
        <div className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full bg-[#fb7a3c] opacity-20 blur-3xl" />
        <Link href="/" className="relative flex items-center gap-2 text-white">
          <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
            <rect width="32" height="32" rx="8" fill="#fff" />
            <path d="M8 22 14.5 9h3L24 22h-3.4l-1.3-2.9h-6.6L11.4 22H8Zm5.9-5.8h4.2L16 11.6l-2.1 4.6Z" fill="#0d1117" />
            <circle cx="24" cy="9" r="2.4" fill="#fb7a3c" />
          </svg>
          <span className="text-[15px] font-semibold tracking-tight">Autobase</span>
        </Link>
        <div className="relative mt-auto max-w-lg">
          <p className="text-[13px] font-medium uppercase tracking-[0.18em] text-[#fb9a66]">For spare-parts businesses</p>
          <h2 className="mt-3 text-[34px] font-semibold leading-tight tracking-tight">Know what fits, what&apos;s in stock and what you earn — at the counter.</h2>
          <ul className="mt-8 space-y-4 text-[15px] text-white/80">
            <li className="flex gap-3"><Wrench className="mt-0.5 h-5 w-5 shrink-0 text-[#fb9a66]" />Search &ldquo;CD 70 clutch plate&rdquo; or a part number and see compatible stock with honest fitment status.</li>
            <li className="flex gap-3"><ScanLine className="mt-0.5 h-5 w-5 shrink-0 text-[#fb9a66]" />Keyboard-first POS that keeps selling when the internet drops.</li>
            <li className="flex gap-3"><Boxes className="mt-0.5 h-5 w-5 shrink-0 text-[#fb9a66]" />Ledger-based stock across branches and warehouses, with landed cost.</li>
            <li className="flex gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#fb9a66]" />Customer and supplier balances, roles and a full audit trail.</li>
          </ul>
        </div>
      </aside>
      <main className="flex flex-col bg-surface px-6 py-10 sm:px-12">
        <Link href="/" className="lg:hidden"><Logo /></Link>
        <div className="my-auto w-full max-w-sm self-center py-10">{children}</div>
        <p className="text-center text-xs text-subtle">PKR · Asia/Karachi · Your data stays in your business account.</p>
      </main>
    </div>
  );
}
