"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import type { ActionState } from "@/server/action";
import { cn } from "@/lib/text";
import { buttonClass, type ButtonSize, type ButtonVariant } from "./button";

type Ctx = { state: ActionState; pending: boolean };
const FormCtx = createContext<Ctx>({ state: { ok: false }, pending: false });

type ServerAction = (prev: ActionState, form: FormData) => Promise<ActionState>;

/**
 * Progressive-enhancement form bound to a server action. Shows the action's
 * message and exposes field errors to <FieldError>. Works without JS.
 *
 * With JS it submits through a transition instead of the form's `action`, so a
 * failed save keeps everything the person typed (React resets forms after an
 * `action` submission). Only `resetOnSuccess` clears the form.
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
  showSuccess = true,
  inlineMessage = false,
  onSuccess,
  id,
}: {
  action: ServerAction;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  showSuccess?: boolean;
  /** Show the result as a short line after the controls instead of a box above them (for buttons inside list rows). */
  inlineMessage?: boolean;
  onSuccess?: (state: ActionState) => void;
  id?: string;
}) {
  const [state, formAction, pending] = useActionState(action, { ok: false });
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
    <FormCtx.Provider value={{ state, pending }}>
      <form
        ref={ref}
        action={formAction}
        onSubmit={(e) => {
          e.preventDefault();
          const submitter = (e.nativeEvent as SubmitEvent).submitter;
          const data = new FormData(e.currentTarget, submitter instanceof HTMLElement ? submitter : null);
          startTransition(() => formAction(data));
        }}
        className={className}
        id={id}
        noValidate
      >
        {inlineMessage ? null : <FormMessage showSuccess={showSuccess} />}
        {children}
        {inlineMessage ? <FormMessage showSuccess={showSuccess} inline /> : null}
      </form>
    </FormCtx.Provider>
  );
}

export function FormMessage({ showSuccess = true, inline = false }: { showSuccess?: boolean; inline?: boolean }) {
  const { state } = useContext(FormCtx);
  if (!state.message || (state.ok && !showSuccess)) return null;
  if (inline) {
    return (
      <p role={state.ok ? "status" : "alert"} className={cn("mt-1 flex max-w-xs items-start gap-1.5 text-xs", state.ok ? "text-success" : "text-danger")}>
        {state.ok ? <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0" /> : <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />}
        <span>{state.message}</span>
      </p>
    );
  }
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
  const { pending: submitting } = useFormStatus();
  const { pending: dispatching } = useContext(FormCtx);
  const pending = submitting || dispatching;
  return (
    <button type="submit" name={name} value={value} disabled={pending} aria-busy={pending} className={buttonClass(variant, size, className)}>
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
