import Link from "next/link";
import { isAdmin, adminPasswordIsDefault } from "@/lib/auth";
import { adminLogin, adminLogout } from "@/lib/actions";

export default async function AdminHome({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const admin = await isAdmin();
  const { error } = await searchParams;

  if (!admin) {
    return (
      <div className="mx-auto max-w-sm px-4 py-16">
        <h1 className="mb-5 text-center text-xl font-semibold tracking-tight text-slate-900">
          Coordinator sign-in
        </h1>
        <div className="card p-6">
          <form action={adminLogin} className="space-y-4">
            <div>
              <label htmlFor="password" className="label">
                Admin password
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
            {error && (
              <p className="text-sm text-red-600">Incorrect password. Try again.</p>
            )}
            <button type="submit" className="btn-primary w-full">
              Sign in
            </button>
          </form>
          {adminPasswordIsDefault() && (
            <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              No <code>ADMIN_PASSWORD</code> set — the default <code>changeme</code>{" "}
              is in effect.
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Coordinator</p>
          <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Tools
          </h1>
        </div>
        <form action={adminLogout}>
          <button className="btn-ghost py-1.5">Sign out</button>
        </form>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <AdminCard
          href="/admin/schedule"
          title="Build & publish"
          body="Generate a draft, adjust it, publish."
        />
        <AdminCard
          href="/admin/availability"
          title="Availability"
          body="Who has responded, and coverage per shift."
        />
        <AdminCard
          href="/admin/people"
          title="People"
          body="Roles, and who's active."
        />
        <AdminCard
          href="/admin/import"
          title="Import from Excel"
          body="Load a schedule workbook or a request form."
        />
        <AdminCard
          href="/admin/holidays"
          title="Holidays"
          body="Days that run 12-hour shifts."
        />
        <AdminCard
          href="/schedule"
          title="Public view"
          body="What the team sees."
        />
      </div>
    </div>
  );
}

function AdminCard({ href, title, body }: { href: string; title: string; body: string }) {
  return (
    <Link
      href={href}
      className="card block p-4 transition hover:border-slate-300 hover:shadow-md"
    >
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      <p className="mt-0.5 text-[13px] text-slate-500">{body}</p>
    </Link>
  );
}
