import { enterSite } from "@/lib/actions";
import { sitePasswordConfigured } from "@/lib/auth";
import { redirect } from "next/navigation";

// Shared-password gate. Shown by middleware for any route when SITE_PASSWORD is
// set. If no site password is configured, there's nothing to gate.
export default async function GatePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  if (!sitePasswordConfigured()) redirect("/");
  const { next, error } = await searchParams;
  const nextPath = next && next.startsWith("/") ? next : "/";

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <h1 className="text-2xl font-bold text-slate-900 mb-2">Liver Monitoring Scheduler</h1>
      <p className="text-slate-600 text-sm mb-6">
        This site is private. Enter the team password to continue.
      </p>
      <div className="card p-6">
        <form action={enterSite} className="space-y-4">
          <input type="hidden" name="next" value={nextPath} />
          <div>
            <label htmlFor="password" className="label">
              Team password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              autoFocus
              className="input"
            />
          </div>
          {error && <p className="text-sm text-red-600">Incorrect password. Try again.</p>}
          <button type="submit" className="btn-primary w-full">
            Enter
          </button>
        </form>
      </div>
      <p className="mt-4 text-xs text-slate-500">
        The coordinator has a separate admin password for building schedules.
      </p>
    </div>
  );
}
