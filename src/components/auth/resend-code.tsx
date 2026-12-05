"use client";

import { useEffect, useState } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { useT } from "@/i18n/client";
import type { ActionState } from "@/server/action";

const COOLDOWN = 60;

/** "Send a new code" with a cooldown, so people don't hammer the button while email is on its way. */
export function ResendCode({ action, email, label }: { action: (prev: ActionState, form: FormData) => Promise<ActionState>; email: string; label: string }) {
  const t = useT();
  const [left, setLeft] = useState(COOLDOWN);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  return (
    <ActionForm action={action} onSuccess={() => setLeft(COOLDOWN)} className="space-y-3">
      <input type="hidden" name="email" value={email} />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="secondary" pendingLabel={t("Sending…")} className={left > 0 ? "pointer-events-none opacity-50" : undefined}>
          {label}
        </SubmitButton>
        {left > 0 ? <span className="text-[13px] tabular-nums text-subtle">{t("You can send another in {s} seconds", { s: left })}</span> : null}
      </div>
    </ActionForm>
  );
}
