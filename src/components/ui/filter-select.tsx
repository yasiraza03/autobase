"use client";

import { useMemo, useState } from "react";
import { Input, Select } from "./field";

export type FilterOption = { value: string; label: string; group?: string };

/** A native <select> with a type-to-filter box above it. Works without JS (shows every option). */
export function FilterSelect({ name, options, defaultValue, placeholder = "Type to filter…", required, id }: { name: string; options: FilterOption[]; defaultValue?: string; placeholder?: string; required?: boolean; id?: string }) {
  const [q, setQ] = useState("");
  const [value, setValue] = useState(defaultValue ?? "");
  const shown = useMemo(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = terms.length ? options.filter((o) => terms.every((t) => `${o.group ?? ""} ${o.label}`.toLowerCase().includes(t))) : options;
    const selected = options.find((o) => o.value === value);
    return selected && !list.includes(selected) ? [selected, ...list] : list;
  }, [q, options, value]);
  const groups = useMemo(() => {
    const m = new Map<string, FilterOption[]>();
    for (const o of shown.slice(0, 500)) m.set(o.group ?? "", [...(m.get(o.group ?? "") ?? []), o]);
    return [...m.entries()];
  }, [shown]);
  return (
    <div className="space-y-1.5">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={`Filter ${name}`} />
      <Select id={id ?? name} name={name} value={value} onChange={(e) => setValue(e.target.value)} required={required}>
        <option value="">{shown.length ? `Choose… (${shown.length} match${shown.length === 1 ? "" : "es"})` : "No matches"}</option>
        {groups.map(([g, opts]) =>
          g ? <optgroup key={g} label={g}>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup> : opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>),
        )}
      </Select>
    </div>
  );
}
