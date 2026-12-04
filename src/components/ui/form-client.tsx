"use client";

import { createContext, useActionState, useContext, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import type { ActionState } from "@/server/action";
import { cn } from "@/lib/text";
import { buttonClass, type ButtonSize, type ButtonVariant } from "./button";

type Ctx = { state: ActionState };
const FormCtx = createContext<Ctx>({ state: { ok: false } });

type ServerAction = (prev: ActionState, form: FormData) => Promise<ActionState>;

/**
 * Progressive-enhancement form bound to a server action. Shows the action's
 * message and exposes field errors to <FieldError>. Works without JS.
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
  showSuccess = true,
  onSuccess,
  id,
}: {
  action: ServerAction;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  showSuccess?: boolean;
  onSuccess?: (state: ActionState) => void;
  id?: string;
}) {
  const [state, formAction] = useActionState(action, { ok: false });
  const ref = useRef<HTMLFormElement>(null);
  const handled = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (state.ok && state.at && handled.current !== state.at) {
      handled.current = state.at;
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.(state);
    }
  }, [state, resetOnSuccess, onSuccess]);
  return (
    <FormCtx.Provider value={{ state }}>
      <form ref={ref} action={formAction} className={className} id={id} noValidate>
        <FormMessage showSuccess={showSuccess} />
        {children}
      </form>
    </FormCtx.Provider>
  );
}

export function FormMessage({ showSuccess = true }: { showSuccess?: boolean }) {
  const { state } = useContext(FormCtx);
  if (!state.message || (state.ok && !showSuccess)) return null;
  return (
    <div
      role={state.ok ? "status" : "alert"}
      className={cn(
        "mb-4 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm",
        state.ok ? "border-success/30 bg-success-soft text-success" : "border-danger/30 bg-danger-soft text-danger",
      )}
    >
      {state.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
      <span>{state.message}</span>
    </div>
  );
}

export function FieldError({ name }: { name: string }) {
  const { state } = useContext(FormCtx);
  const errs = state.fieldErrors?.[name];
  if (!errs?.length) return null;
  return <p className="text-xs text-danger">{errs[0]}</p>;
}

export function useFormState() {
  return useContext(FormCtx).state;
}

export function SubmitButton({ children, variant = "primary", size = "md", className, pendingLabel, name, value }: { children: ReactNode; variant?: ButtonVariant; size?: ButtonSize; className?: string; pendingLabel?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} disabled={pending} aria-busy={pending} className={buttonClass(variant, size, className)}>
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
