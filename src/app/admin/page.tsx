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
      <div className="max-w-md mx-auto px-4 py-16">
        <h1 className="text-2xl font-bold text-slate-900 mb-2">Coordinator sign-in</h1>
        <p className="text-slate-600 text-sm mb-6">
          The admin area is for building and publishing the master schedule.
        </p>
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
            <p className="mt-4 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              No <code>ADMIN_PASSWORD</code> is set, so the default{" "}
              <code>changeme</code> is in effect. Set one in your environment
              before real use.
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Coordinator tools</h1>
        <form action={adminLogout}>
          <button className="btn-ghost">Sign out of admin</button>
        </form>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <AdminCard
          href="/admin/schedule"
          title="Build & publish schedule"
          body="Auto-generate a draft, move people around, assign backups, and publish."
        />
        <AdminCard
          href="/admin/availability"
          title="Availability overview"
          body="See who wants or is flexible for each shift, and adjust monthly maximums."
        />
        <AdminCard
          href="/admin/people"
          title="People"
          body="Add monitors and perfusionists, set their roles, and switch them active or inactive."
        />
        <AdminCard
          href="/admin/import"
          title="Import from Excel"
          body="Upload a completed schedule workbook, or file someone's request form for them."
        />
        <AdminCard
          href="/admin/holidays"
          title="Holidays"
          body="Mark holiday dates so they use the weekend (2-shift) schedule."
        />
        <AdminCard
          href="/schedule"
          title="Public schedule view"
          body="See what everyone sees once a month is published."
        />
      </div>
    </div>
  );
}

function AdminCard({ href, title, body }: { href: string; title: string; body: string }) {
  return (
    <Link href={href} className="card p-5 hover:border-teal-300 transition-colors block">
      <h2 className="font-semibold text-slate-800">{title}</h2>
      <p className="mt-1 text-sm text-slate-600">{body}</p>
    </Link>
  );
}
