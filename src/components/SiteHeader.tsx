import Link from "next/link";
import { getPersonSession, isAdmin } from "@/lib/auth";
import { signOut } from "@/lib/actions";
import { SiteNav } from "@/components/SiteNav";

export async function SiteHeader() {
  const [session, admin] = await Promise.all([getPersonSession(), isAdmin()]);

  return (
    <header className="no-print bg-slate-900">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden className="h-5 w-5 shrink-0 rotate-45 rounded-[4px] bg-teal-400" />
          <span className="truncate text-[13px] font-semibold uppercase tracking-[0.16em] text-white">
            <span className="hidden sm:inline">Liver Monitoring</span>
            <span className="sm:hidden">Liver</span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <SiteNav admin={admin} />
          {session && (
            <form
              action={signOut}
              className="flex items-center gap-2 border-l border-white/15 pl-2"
            >
              <span className="hidden text-[13px] text-slate-400 md:inline">{session.name}</span>
              <button
                type="submit"
                className="rounded-md px-2 py-1.5 text-[13px] text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                Sign out
              </button>
            </form>
          )}
        </div>
      </div>
    </header>
  );
}
