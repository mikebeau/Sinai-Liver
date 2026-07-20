import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { addPerson, setPersonActive, updatePersonAction } from "@/lib/actions";
import { ROLE_LABELS, ROLES, type Person } from "@/lib/types";

export default async function AdminPeoplePage() {
  if (!(await isAdmin())) redirect("/admin");

  const people = await getRepo().listPeople();
  const active = people.filter((p) => p.active);
  const inactive = people.filter((p) => !p.active);

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <div className="mb-6">
        <Link href="/admin" className="text-sm text-teal-700 hover:underline">
          ← Coordinator tools
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">People</h1>
        <p className="mt-1 text-sm text-slate-600">
          Everyone on the rota, and what they cover. Inactive people keep their
          history but drop out of scheduling and the availability chase-up list —
          use it when someone rotates off for a while.
        </p>
      </div>

      {/* Add someone */}
      <section className="card p-5 mb-6">
        <h2 className="font-semibold text-slate-800">Add someone</h2>
        <form action={addPerson} className="mt-3 space-y-3">
          <div>
            <label htmlFor="new-person-name" className="label">
              Name
            </label>
            <input
              id="new-person-name"
              name="name"
              required
              placeholder="e.g. Jordan Rivera"
              className="input"
            />
          </div>
          <fieldset>
            <legend className="label">Roles</legend>
            <div className="flex flex-wrap gap-4">
              {ROLES.map((role) => (
                <label key={role} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    name="roles"
                    value={role}
                    defaultChecked={role === "monitor"}
                    className="h-4 w-4"
                  />
                  {ROLE_LABELS[role]}
                </label>
              ))}
            </div>
          </fieldset>
          <button type="submit" className="btn-primary">
            Add person
          </button>
        </form>
        <p className="mt-3 text-xs text-slate-500">
          People also appear here automatically the first time they sign in or when
          a schedule is imported — adding them up front just means they show on the
          waiting list before they&apos;ve responded.
        </p>
      </section>

      <section className="mb-6">
        <h2 className="mb-3 font-semibold text-slate-800">
          Active <span className="font-normal text-slate-400">({active.length})</span>
        </h2>
        {active.length === 0 ? (
          <p className="card p-5 text-sm text-slate-500">Nobody active yet.</p>
        ) : (
          <ul className="space-y-2">
            {active.map((p) => (
              <PersonRow key={p.id} person={p} />
            ))}
          </ul>
        )}
      </section>

      {inactive.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold text-slate-800">
            Inactive <span className="font-normal text-slate-400">({inactive.length})</span>
          </h2>
          <ul className="space-y-2">
            {inactive.map((p) => (
              <PersonRow key={p.id} person={p} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function PersonRow({ person }: { person: Person }) {
  return (
    <li className={`card p-4 ${person.active ? "" : "bg-slate-50"}`}>
      <form
        action={updatePersonAction}
        className="flex flex-wrap items-end justify-between gap-4"
      >
        <input type="hidden" name="personId" value={person.id} />
        <input type="hidden" name="active" value={person.active ? "on" : "off"} />

        <div className="min-w-[12rem] flex-1">
          <label htmlFor={`name-${person.id}`} className="label">
            Name
          </label>
          <input
            id={`name-${person.id}`}
            name="name"
            defaultValue={person.name}
            className="input"
          />
        </div>

        <fieldset>
          <legend className="label">Roles</legend>
          <div className="flex gap-4 py-2">
            {ROLES.map((role) => (
              <label key={role} className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  name="roles"
                  value={role}
                  defaultChecked={person.roles.includes(role)}
                  className="h-4 w-4"
                />
                {ROLE_LABELS[role]}
              </label>
            ))}
          </div>
        </fieldset>

        <button type="submit" className="btn-ghost">
          Save
        </button>
      </form>

      <form action={setPersonActive} className="mt-3 border-t border-slate-100 pt-3">
        <input type="hidden" name="personId" value={person.id} />
        <input type="hidden" name="active" value={person.active ? "false" : "true"} />
        <button
          type="submit"
          className={`text-sm ${
            person.active ? "text-slate-500 hover:text-amber-700" : "text-teal-700 hover:underline"
          }`}
        >
          {person.active
            ? "Mark inactive — stop scheduling them next month"
            : "Mark active — put them back on the rota"}
        </button>
      </form>
    </li>
  );
}
