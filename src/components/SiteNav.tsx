"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// The nav needs the current path to show what you're looking at, and that's a
// client-only read in the App Router — so the links live here while the header
// around them stays a server component.

const LINKS = [
  { href: "/schedule", label: "Schedule" },
  { href: "/availability", label: "Availability" },
  { href: "/admin", label: "Admin" },
];

export function SiteNav({ admin }: { admin: boolean }) {
  const pathname = usePathname();

  return (
    <nav className="flex items-center gap-0.5 rounded-lg bg-white/5 p-0.5">
      {LINKS.map((link) => {
        const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-md px-2.5 py-1.5 text-[13px] font-medium transition sm:px-3 ${
              active ? "bg-white text-slate-900" : "text-slate-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            {link.label}
            {link.href === "/admin" && admin && (
              <span className="ml-1 text-emerald-400" aria-label="signed in">
                •
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
