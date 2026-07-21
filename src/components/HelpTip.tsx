"use client";

import { useEffect, useId, useRef, useState } from "react";

// A superscript ? that explains something on hover, focus, or tap. Everything
// the interface would otherwise have to say in a paragraph lives in one of
// these, so the page itself stays quiet.

export function HelpTip({ children, label }: { children: React.ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);

  // Tapping elsewhere (or pressing Escape) closes it — the tap-to-open path on
  // touch devices has no hover-out to rely on.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span ref={wrap} className="relative inline-block align-super leading-none">
      <button
        type="button"
        aria-label={label ?? "What's this?"}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        // These tips often sit next to a label or a checkbox. Without this, a
        // click would fall through and toggle the control it's explaining.
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="inline-flex h-[13px] w-[13px] items-center justify-center rounded-full
          border border-slate-300 text-[9px] font-bold text-slate-400 transition
          hover:border-slate-400 hover:text-slate-600 focus-visible:outline-none
          focus-visible:ring-2 focus-visible:ring-slate-300"
      >
        ?
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="absolute left-1/2 top-[calc(100%+6px)] z-50 w-56 -translate-x-1/2
            rounded-lg bg-slate-900 px-2.5 py-2 text-left text-xs font-normal
            leading-snug tracking-normal text-slate-100 shadow-lg"
        >
          {children}
        </span>
      )}
    </span>
  );
}
