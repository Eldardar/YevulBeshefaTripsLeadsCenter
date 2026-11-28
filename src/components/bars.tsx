// Single-series magnitude bar used inside report tables (one hue, value always printed as text).
export function Bar({ value, max, title }: { value: number; max: number; title?: string }) {
  const pct = max > 0 ? Math.max(value > 0 ? 3 : 0, (value / max) * 100) : 0;
  return (
    <div className="flex items-center gap-2" title={title ?? String(value)}>
      <div className="h-2.5 w-32 rounded-full bg-zinc-100">
        <div className="h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
      </div>
      <span className="tabular-nums text-zinc-700">{value.toLocaleString("he-IL")}</span>
    </div>
  );
}

// Vertical monthly columns (single series) with value labels and hover titles
export function Columns({ data }: { data: { label: string; value: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex h-44 items-end gap-3 border-b border-zinc-200 px-2">
      {data.map((d) => (
        <div key={d.label} className="group flex flex-1 flex-col items-center justify-end gap-1" title={`${d.label}: ${d.value}`}>
          <span className="text-xs tabular-nums text-zinc-600">{d.value}</span>
          <div className="w-full max-w-10 rounded-t-[4px] bg-brand-500 transition group-hover:bg-brand-700" style={{ height: `${(d.value / max) * 130}px`, minHeight: d.value ? 3 : 0 }} />
          <span className="text-[11px] text-zinc-500">{d.label}</span>
        </div>
      ))}
    </div>
  );
}
