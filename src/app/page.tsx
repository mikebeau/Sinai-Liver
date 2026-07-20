import Link from "next/link";
import { getPersonSession } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/db";
import { signIn } from "@/lib/actions";

export default async function HomePage() {
  const session = await getPersonSession();
  const demoMode = !isSupabaseConfigured();

  return (
    <div className="max-w-3xl mx-auto px-4 py-10 sm:py-16">
      {demoMode && (
        <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <strong>Demo mode.</strong> No database is connected, so data is kept in
          memory and resets when the server restarts. See <code>SETUP.md</code> to
          connect Supabase for real use.
        </div>
      )}

      <div className="text-center mb-8">
        <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
          Liver Monitoring Scheduler
        </h1>
        <p className="mt-3 text-slate-600 max-w-xl mx-auto">
          Mark the shifts you can work by highlighting boxes — like when2meet.
          We build a fair monthly schedule that tries to give everyone the
          shifts they want.
        </p>
      </div>

      {session ? (
        <div className="card p-6 text-center">
          <p className="text-slate-700">
            Signed in as <strong>{session.name}</strong>
          </p>
          <div className="mt-4 flex flex-wrap gap-3 justify-center">
            <Link href="/availability" className="btn-primary">
              Enter my availability
            </Link>
            <Link href="/schedule" className="btn-ghost">
              View the schedule
            </Link>
          </div>
        </div>
      ) : (
        <div className="card p-6 max-w-md mx-auto">
          <form action={signIn} className="space-y-4">
            <div>
              <label htmlFor="name" className="label">
                Your name
              </label>
              <input
                id="name"
                name="name"
                required
                autoFocus
                autoComplete="name"
                placeholder="e.g. Jordan Rivera"
                className="input"
              />
              <p className="mt-1 text-xs text-slate-500">
                No password needed — just your name so we can save your shifts.
              </p>
            </div>
            <fieldset>
              <legend className="label">What do you sign up for?</legend>
              <div className="space-y-2">
                <label className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
                  <input
                    type="checkbox"
                    name="roles"
                    value="monitor"
                    defaultChecked
                    className="mt-0.5 h-4 w-4"
                  />
                  <span>
                    <span className="font-medium text-slate-800">Monitor</span>
                    <span className="block text-xs text-slate-500">
                      Three 8-hour shifts on weekdays, two 12-hour shifts at weekends.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
                  <input type="checkbox" name="roles" value="perfusionist" className="mt-0.5 h-4 w-4" />
                  <span>
                    <span className="font-medium text-slate-800">Perfusionist</span>
                    <span className="block text-xs text-slate-500">
                      Day and night 12-hour shifts, every day of the week.
                    </span>
                  </span>
                </label>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Tick both if you cover both. If you&apos;ve signed up before, your
                existing roles are kept.
              </p>
            </fieldset>
            <button type="submit" className="btn-primary w-full">
              Continue
            </button>
          </form>
        </div>
      )}

      <div className="mt-10 grid sm:grid-cols-3 gap-4 text-sm">
        <Feature title="Highlight & go" body="Drag across shift boxes to mark what you want, what you're flexible on, and what you can't do." />
        <Feature title="Fair schedules" body="One click builds a draft that respects your max shifts and one-shift-a-day." />
        <Feature title="Easy swaps" body="Give away or trade a shift with a teammate in a couple of taps." />
      </div>
    </div>
  );
}

function Feature({ title, body }: { title: string; body: string }) {
  return (
    <div className="card p-4">
      <h3 className="font-semibold text-slate-800">{title}</h3>
      <p className="mt-1 text-slate-600">{body}</p>
    </div>
  );
}
