"use client";

/** Replaces the whole document when the root layout itself fails, so no translations are loaded: English and Urdu together. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = typeof error === "object" && error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, background: "#f6f7f9", color: "#0f1720" }}>
        <div style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 20 }}>Autobase hit an unexpected error</h1>
          <p style={{ color: "#4f5b6b", fontSize: 14 }}>Please try again. If it keeps happening, share the reference below with support.</p>
          <div lang="ur" dir="rtl">
            <h2 style={{ fontSize: 20 }}>Autobase میں غیر متوقع خرابی آ گئی</h2>
            <p style={{ color: "#4f5b6b", fontSize: 14 }}>دوبارہ کوشش کریں۔ اگر بار بار ہو تو نیچے دیا گیا حوالہ سپورٹ کو بھیجیں۔</p>
          </div>
          {digest ? <p style={{ fontFamily: "monospace", fontSize: 12, color: "#7b8696" }}>Reference / حوالہ: {digest}</p> : null}
          <button onClick={() => retry()} style={{ marginTop: 12, padding: "8px 16px", borderRadius: 8, border: 0, background: "#111827", color: "#fff", cursor: "pointer" }}>Try again · دوبارہ کوشش کریں</button>
        </div>
      </body>
    </html>
  );
}
