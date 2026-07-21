import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { addPerson, setPersonActive, updatePersonAction } from "@/lib/actions";
import { HelpTip } from "@/components/HelpTip";
import { PageHeader } from "@/components/PageHeader";
import { ROLE_LABELS, ROLES, type Person } from "@/lib/types";

export default async function AdminPeoplePage() {
  if (!(await isAdmin())) redirect("/admin");

  const people = await getRepo().listPeople();
  const active = people.filter((p) => p.active);
  const inactive = people.filter((p) => !p.active);

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <Link href="/admin" className="text-sm text-slate-500 hover:text-slate-800">
        ← Tools
      </Link>
      <div className="mt-2">
        <PageHeader
          eyebrow="Coordinator"
          title={
            <span className="flex items-center gap-1">
              People
              <HelpTip label="About this page">
                Everyone on the rota. People also appear here on their first sign-in
                or when a schedule is imported — adding them early just means they
                show up on the waiting list before they&apos;ve responded.
              </HelpTip>
            </span>
          }
        />
      </div>

      {/* Add someone */}
      <section className="card mb-6 p-4">
        <form action={addPerson} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[12rem] flex-1">
            <label htmlFor="new-person-name" className="label">
              Add someone
            </label>
            <input id="new-person-name" name="name" required placeholder="Name" className="input" />
          </div>
          <fieldset className="pb-1.5">
            <div className="flex gap-3">
              {ROLES.map((role) => (
                <label key={role} className="flex items-center gap-1.5 text-sm text-slate-700">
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
            Add
          </button>
        </form>
      </section>

      <section className="mb-6">
        <h2 className="eyebrow mb-2 flex items-center gap-1">
          Active · {active.length}
          <HelpTip label="What active means">
            Active people are scheduled and chased for availability. Switching
            someone inactive keeps all their history but takes them off the rota
            until you switch them back.
          </HelpTip>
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
          <h2 className="eyebrow mb-2">Inactive · {inactive.length}</h2>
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
    <li className={`card p-3 ${person.active ? "" : "bg-slate-50/60"}`}>
      <form
        action={updatePersonAction}
        className="flex flex-wrap items-end justify-between gap-4"
      >
        <input type="hidden" name="personId" value={person.id} />
        <input type="hidden" name="active" value={person.active ? "on" : "off"} />

        <div className="min-w-[10rem] flex-1">
          <label htmlFor={`name-${person.id}`} className="sr-only">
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
          <div className="flex gap-3 py-2">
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

        <button type="submit" className="btn-ghost py-1.5">
          Save
        </button>
      </form>

      <form action={setPersonActive} className="mt-2 border-t border-slate-100 pt-2">
        <input type="hidden" name="personId" value={person.id} />
        <input type="hidden" name="active" value={person.active ? "false" : "true"} />
        <button
          type="submit"
          className={`text-sm ${
            person.active ? "text-slate-500 hover:text-amber-700" : "text-teal-700 hover:underline"
          }`}
        >
          {person.active ? "Mark inactive" : "Mark active"}
        </button>
      </form>
    </li>
  );
}
