"use client";

import { startTransition, useActionState, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
import type { ActionState } from "@/server/action";
import { cn } from "@/lib/text";
import { useT } from "@/i18n/client";
import { VoiceButton } from "./voice-button";

/**
 * One box to ask anything, by typing or speaking. After speaking, the question
 * is sent straight away (one less tap). `goTo` opens the answer page afterwards.
 */
export function AskBox({
  action,
  goTo,
  placeholder,
  autoFocus,
  big = false,
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  goTo?: string;
  placeholder: string;
  autoFocus?: boolean;
  big?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [text, setText] = useState("");
  const [state, formAction, pending] = useActionState(async (previous: ActionState, form: FormData): Promise<ActionState> => {
    try {
      const result = await action(previous, form);
      if (result.ok) setText("");
      return result;
    } catch {
      return { ok: false, message: t("We couldn't send your question. Your words are still here. Please try again."), at: Date.now() };
    }
  }, { ok: false });
  const handled = useRef<number | undefined>(undefined);
  const errorId = useId();

  useEffect(() => {
    if (state.ok && state.at && handled.current !== state.at) {
      handled.current = state.at;
      if (goTo) router.push(goTo);
    }
  }, [state, goTo, router]);

  const send = (question: string) => {
    const q = question.trim();
    if (q.length < 2 || pending) return;
    const fd = new FormData();
    fd.set("question", q);
    startTransition(() => formAction(fd));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send(text);
      }}
      className="w-full"
    >
      <div className="flex items-center gap-2">
        <input
          name="question"
          value={text}
          onChange={(e) => setText(e.target.value)}
          required
          minLength={2}
          maxLength={500}
          autoFocus={autoFocus}
          autoComplete="off"
          enterKeyHint="send"
          placeholder={placeholder}
          aria-label={t("Ask a question")}
          aria-describedby={!state.ok && state.message ? errorId : undefined}
          disabled={pending}
          dir="auto"
          className={cn(
            "ab-control min-w-0 flex-1 rounded-sm border border-border-strong/70 bg-surface px-3 text-fg placeholder:text-subtle focus:border-fg focus:outline-none focus:ring-2 focus:ring-signal/25",
            big ? "h-12 text-[16px]" : "h-10 text-[15px]",
          )}
        />
        <VoiceButton onText={setText} onFinal={send} size={big ? "lg" : "md"} disabled={pending} showLabel />
        <button
          type="submit"
          disabled={pending || text.trim().length < 2}
          aria-label={pending ? t("Thinking…") : t("Ask")}
          aria-busy={pending}
          className={cn("ab-btn inline-flex items-center justify-center gap-2 rounded-sm bg-accent font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-60", big ? "h-12 px-4 text-[15px]" : "h-10 px-3.5 text-sm")}
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 rtl:-scale-x-100" />}
          <span className="hidden sm:inline">{pending ? t("Thinking…") : t("Ask")}</span>
        </button>
      </div>
      {!state.ok && state.message ? <p id={errorId} role="alert" className="mt-2 text-sm text-danger">{state.message}</p> : null}
    </form>
  );
}
