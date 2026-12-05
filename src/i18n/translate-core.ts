export type Vars = Record<string, string | number | null | undefined>;
export type T = (s: string, vars?: Vars) => string;

export function interpolate(s: string, vars?: Vars): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])));
}
