// The calendar's colour key. Colour is the only thing telling monitor apart
// from perfusion in a dense cell, so the key has to be on the page — but it's
// three swatches, not a paragraph.

export function RoleLegend({
  showPerfusion = true,
  showOpen = false,
  showToday = false,
}: {
  showPerfusion?: boolean;
  showOpen?: boolean;
  showToday?: boolean;
}) {
  return (
    <div className="ml-auto flex flex-wrap items-center gap-3 text-xs text-slate-500">
      <Swatch color="var(--monitor)" label="Monitor" />
      {showPerfusion && <Swatch color="var(--perfusion)" label="Perfusion" />}
      {showOpen && <Swatch color="var(--danger)" label="Open" />}
      {showToday && (
        <span className="flex items-center gap-1.5">
          <span
            className="inline-block h-3 w-3 rounded-[3px]"
            style={{ background: "var(--today)" }}
          />
          Today
        </span>
      )}
    </div>
  );
}

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="inline-block h-3 w-1 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}
