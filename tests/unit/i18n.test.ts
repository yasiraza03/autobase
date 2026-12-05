import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { UR } from "@/i18n/ur";

/**
 * Every string shown to people must exist in English and Urdu.
 * - Every t("…") / msg("…") literal needs an Urdu entry.
 * - No raw English in JSX text or in user-facing attributes: wrap it in t().
 */
const ROOT = join(__dirname, "../../src");
// Not user-facing, or deliberately English-only (developer tools, brand marks).
// offline and global-error render without a locale (cached page / no layout), so they print both languages inline.
const SKIP = [/^i18n\//, /^app\/dev\//, /^db\//, /\.test\.tsx?$/, /^components\/brand\//, /^app\/offline\//, /^app\/global-error\.tsx$/];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}
const SOURCES = files(ROOT)
  .map((p) => ({ path: relative(ROOT, p), text: readFileSync(p, "utf8") }))
  .filter((f) => !SKIP.some((r) => r.test(f.path)));

const unescape = (s: string) => JSON.parse(`"${s.replace(/\n/g, "\\n")}"`) as string;

function keys(): Map<string, string> {
  const out = new Map<string, string>();
  const res = [/\b(?:t|msg)\(\s*"((?:[^"\\]|\\.)*)"/g, /<Tr s="((?:[^"\\]|\\.)*)"/g];
  for (const f of SOURCES) for (const re of res) for (const m of f.text.matchAll(re)) out.set(unescape(m[1]), f.path);
  return out;
}

describe("i18n", () => {
  it("every translatable string has an Urdu translation", () => {
    const missing = [...keys()].filter(([k]) => !UR[k]?.trim()).map(([k, f]) => `${f}: ${k}`);
    if (process.env.I18N_MISSING) writeFileSync(process.env.I18N_MISSING, missing.join("\n"));
    expect(missing, `Missing Urdu for ${missing.length} strings:\n${missing.slice(0, 80).join("\n")}`).toEqual([]);
  });

  it("translations keep the same {placeholders}", () => {
    const bad = Object.entries(UR)
      .filter(([en, ur]) => {
        const a = (en.match(/\{\w+\}/g) ?? []).sort().join();
        const b = (ur.match(/\{\w+\}/g) ?? []).sort().join();
        return a !== b;
      })
      .map(([en]) => en);
    expect(bad).toEqual([]);
  });

  it("no hard-coded English in visible JSX text or user-facing attributes", () => {
    const offenders: string[] = [];
    const attr = /\b(?:placeholder|title|aria-label|label|hint|description|pendingLabel|alt)=\"([^"]*[A-Za-z]{2,}[^"]*)\"/g;
    // JSX text between tags: >Some words<  (ignoring {expressions})
    const text = />\s*([^<>{}`]*[A-Za-z]{3,}[^<>{}`]*?)\s*</g;
    for (const f of SOURCES.filter((s) => s.path.endsWith(".tsx"))) {
      for (const m of f.text.matchAll(attr)) {
        if (/^(e\.g\. )?[\w.+-]+@[\w.-]+$|^https?:/.test(m[1])) continue;
        offenders.push(`${f.path}: ${m[0].slice(0, 90)}`);
      }
      for (const m of f.text.matchAll(text)) {
        const s = m[1].trim();
        // Skip code-ish fragments that the regex can catch between generics / comparisons.
        if (!s || /[=;()]|=>|&&|\|\||^\w+$|^[A-Z][A-Za-z]+(\.[A-Za-z]+)+$/.test(s)) continue;
        if (/^(Autobase|PKR|Rs|OEM|SKU|CSV|POS|EN|AM|PM|KB|MB)$/.test(s)) continue;
        offenders.push(`${f.path}: ${s.slice(0, 90)}`);
      }
    }
    if (process.env.I18N_REPORT) writeFileSync(process.env.I18N_REPORT, offenders.join("\n"));
    expect(offenders, `Untranslated UI text (${offenders.length}):\n${offenders.slice(0, 120).join("\n")}`).toEqual([]);
  });
});
