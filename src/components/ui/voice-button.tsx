"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { Mic, Square } from "lucide-react";
import { cn } from "@/lib/text";
import { useLocale, useT } from "@/i18n/client";

/**
 * Speak instead of typing. Uses the browser's own speech recognition (Chrome on
 * Android and desktop, Edge, Safari), so there is nothing to install or pay for.
 * Hidden where the browser can't do it. Listens in the app's language.
 */
type Recognition = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}
const noop = () => () => {};

export function VoiceButton({
  onText,
  onFinal,
  className,
  size = "md",
  showLabel = false,
}: {
  /** Called as words are recognised (the text so far). */
  onText: (text: string) => void;
  /** Called once with the final text, e.g. to submit a question. */
  onFinal?: (text: string) => void;
  className?: string;
  size?: "md" | "lg";
  showLabel?: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const supported = useSyncExternalStore(noop, () => Boolean(recognitionCtor()), () => false);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);

  if (!supported) return null;

  const stop = () => rec.current?.stop();
  const start = () => {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = locale === "ur" ? "ur-PK" : "en-PK";
    r.interimResults = true;
    r.maxAlternatives = 1;
    let finalText = "";
    r.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText = text;
      }
      onText(text.trim());
    };
    r.onerror = (e) => {
      setProblem(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? t("Allow the microphone for this site to speak.")
          : e.error === "no-speech"
            ? t("We didn't hear anything. Tap the microphone and speak.")
            : e.error === "network"
              ? t("Speaking needs an internet connection.")
              : t("Couldn't hear that. Please try again or type."),
      );
    };
    r.onend = () => {
      setListening(false);
      rec.current = null;
      if (finalText.trim()) onFinal?.(finalText.trim());
    };
    setProblem(null);
    rec.current = r;
    setListening(true);
    r.start();
  };

  const label = listening ? t("Listening… tap to stop") : t("Speak");
  return (
    <span className={cn("relative inline-flex shrink-0", className)}>
      <button
        type="button"
        onClick={listening ? stop : start}
        aria-label={label}
        aria-pressed={listening}
        title={label}
        className={cn(
          "ab-btn inline-flex items-center justify-center gap-2 rounded-sm border font-medium transition-colors",
          size === "lg" ? "h-12 px-4 text-[15px]" : "h-9 px-2.5 text-sm",
          listening ? "animate-pulse border-danger bg-danger text-[var(--bg)]" : "border-border-strong/70 bg-surface text-fg hover:bg-surface-2",
        )}
      >
        {listening ? <Square className="h-4 w-4 fill-current" /> : <Mic className={size === "lg" ? "h-5 w-5" : "h-4 w-4"} />}
        {showLabel ? <span>{listening ? t("Listening…") : t("Speak")}</span> : null}
      </button>
      {problem ? (
        <span role="alert" className="absolute end-0 top-full z-10 mt-1 w-56 rounded-sm border border-border bg-surface p-2 text-xs text-danger shadow-pop">
          {problem}
        </span>
      ) : null}
    </span>
  );
}
