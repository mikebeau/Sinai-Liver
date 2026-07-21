import Link from "next/link";
import { getPersonSession } from "@/lib/auth";
import { getRepo, isSupabaseConfigured } from "@/lib/db";
import { SignInForm } from "@/components/SignInForm";

export default async function HomePage() {
  const session = await getPersonSession();
  const demoMode = !isSupabaseConfigured();
  const people = session ? [] : (await getRepo().listPeople()).filter((p) => p.active);

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      {demoMode && (
        <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Demo mode — no database connected, data resets on restart.
        </p>
      )}

      <div className="mb-6 text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Liver Monitoring Scheduler
        </h1>
        <p className="mt-1 text-sm text-slate-500">Mark your shifts. Get a fair schedule.</p>
      </div>

      <div className="card p-6">
        {session ? (
          <>
            <p className="text-sm text-slate-600">
              Signed in as <strong className="text-slate-900">{session.name}</strong>
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <Link href="/availability" className="btn-primary">
                My availability
              </Link>
              <Link href="/schedule" className="btn-ghost">
                View schedule
              </Link>
            </div>
          </>
        ) : (
          <SignInForm people={people.map((p) => ({ id: p.id, name: p.name }))} />
        )}
      </div>
    </div>
  );
}
