import Link from "next/link";
import { getMonitorSession, isAdmin } from "@/lib/auth";
import { signOut } from "@/lib/actions";

export async function SiteHeader() {
  const [session, admin] = await Promise.all([getMonitorSession(), isAdmin()]);

  return (
    <header className="no-print bg-white border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2 font-semibold text-slate-900">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-teal-600 text-white text-sm">
            LM
          </span>
          <span className="hidden sm:inline">Liver Monitoring Scheduler</span>
          <span className="sm:hidden">Scheduler</span>
        </Link>

        <nav className="flex items-center gap-1 text-sm">
          <Link href="/availability" className="px-3 py-1.5 rounded-md text-slate-600 hover:bg-slate-100">
            My availability
          </Link>
          <Link href="/schedule" className="px-3 py-1.5 rounded-md text-slate-600 hover:bg-slate-100">
            Schedule
          </Link>
          <Link
            href="/admin"
            className="px-3 py-1.5 rounded-md text-slate-600 hover:bg-slate-100"
          >
            {admin ? "Admin ✓" : "Admin"}
          </Link>

          {session ? (
            <form action={signOut} className="flex items-center gap-2 ml-2 pl-2 border-l border-slate-200">
              <span className="hidden md:inline text-slate-500">
                {session.name}
              </span>
              <button type="submit" className="px-2 py-1 rounded-md text-slate-500 hover:bg-slate-100">
                Sign out
              </button>
            </form>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
