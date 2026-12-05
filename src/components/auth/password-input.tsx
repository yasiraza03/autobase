"use client";

import { useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/field";
import { useT } from "@/i18n/client";

/** Password field with a show/hide toggle. Typing on a phone at the counter is error-prone. */
export function PasswordInput(props: Omit<ComponentProps<"input">, "type">) {
  const t = useT();
  const [shown, setShown] = useState(false);
  return (
    <div className="relative" dir="ltr">
      <Input {...props} type={shown ? "text" : "password"} className="pe-11" />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? t("Hide password") : t("Show password")}
        aria-pressed={shown}
        aria-controls={props.id}
        className="absolute inset-y-0 end-0 flex w-11 items-center justify-center rounded-e-sm text-subtle transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/30"
      >
        {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
