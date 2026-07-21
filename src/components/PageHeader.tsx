import type { ReactNode } from "react";

// Every page opens the same way: a small eyebrow, a title, and its controls on
// the right. Having it in one place is what keeps the pages terse — there's no
// room for a paragraph of explanation, which is the point.

export function PageHeader({
  eyebrow,
  title,
  status,
  children,
}: {
  eyebrow?: string;
  title: ReactNode;
  /** A badge or short status line rendered under the title. */
  status?: ReactNode;
  /** Controls for the right-hand side (month nav, actions). */
  children?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
          {title}
        </h1>
        {status && <div className="mt-1 flex items-center gap-2 text-sm">{status}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
