"use client";

import { useEffect, useRef, useState } from "react";
import { useFormState } from "@/components/ui/form-client";
import { cn } from "@/lib/text";
import { useT } from "@/i18n/client";

const LEN = 6;

/**
 * Six boxes for a one-time code. Accepts paste and phone autofill
 * (autocomplete="one-time-code"), moves focus as you type, and submits the
 * form when the last digit is entered. The value is posted as `name`.
 */
export function CodeInput({ name = "code", autoFocus }: { name?: string; autoFocus?: boolean }) {
  const t = useT();
  const state = useFormState();
  const invalid = !!state.fieldErrors?.[name]?.length;
  const [digits, setDigits] = useState<string[]>(Array(LEN).fill(""));
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  // After a wrong code, clear the boxes (during render, on a new result) and refocus the first box.
  const [seen, setSeen] = useState(state.at);
  if (state.at !== seen) {
    setSeen(state.at);
    if (invalid) setDigits(Array(LEN).fill(""));
  }
  useEffect(() => {
    if (invalid) refs.current[0]?.focus();
  }, [invalid, state.at]);

  const setFrom = (start: number, text: string) => {
    const clean = text.replace(/\D/g, "").slice(0, LEN - start);
    if (!clean) return;
    const next = [...digits];
    for (let i = 0; i < clean.length; i++) next[start + i] = clean[i];
    setDigits(next);
    const focusAt = Math.min(LEN - 1, start + clean.length);
    refs.current[focusAt]?.focus();
    if (next.every(Boolean)) {
      // Let React flush the hidden input value, then submit.
      requestAnimationFrame(() => refs.current[0]?.form?.requestSubmit());
    }
  };

  return (
    <div dir="ltr" className="flex justify-between gap-2" role="group" aria-label={t("6-digit code")}>
      <input type="hidden" name={name} value={digits.join("")} />
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={d}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          pattern="[0-9]*"
          maxLength={LEN}
          autoFocus={autoFocus && i === 0}
          aria-label={t("Digit {n} of {total}", { n: i + 1, total: LEN })}
          aria-invalid={invalid || undefined}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const v = e.currentTarget.value;
            if (v.length > 1) return setFrom(i, v);
            const next = [...digits];
            next[i] = v.replace(/\D/g, "");
            setDigits(next);
            if (next[i]) setFrom(i, next[i]);
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !digits[i] && i > 0) {
              const next = [...digits];
              next[i - 1] = "";
              setDigits(next);
              refs.current[i - 1]?.focus();
              e.preventDefault();
            } else if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
            else if (e.key === "ArrowRight" && i < LEN - 1) refs.current[i + 1]?.focus();
          }}
          onPaste={(e) => {
            e.preventDefault();
            setFrom(i, e.clipboardData.getData("text"));
          }}
          className={cn(
            "h-14 w-full min-w-0 rounded-sm border bg-surface text-center font-mono text-[24px] font-semibold text-fg transition-colors focus:border-fg focus:outline-none focus:ring-2 focus:ring-signal/25 sm:h-16",
            invalid ? "border-danger" : d ? "border-fg/60" : "border-border-strong/70",
          )}
        />
      ))}
    </div>
  );
}
