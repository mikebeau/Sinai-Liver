"use client";

import { useState } from "react";
import { signIn } from "@/lib/actions";
import { ROLES, ROLE_LABELS } from "@/lib/types";

// Pick your name from the roster, or say you're new. Returning people are the
// common case by far, and typing a name that has to match an existing record
// exactly is how you end up with two of everyone.

export function SignInForm({ people }: { people: { id: string; name: string }[] }) {
  const [choice, setChoice] = useState("");
  const isNew = choice === "__new__";

  return (
    <form action={signIn} className="space-y-4">
      <div>
        <label htmlFor="who" className="label">
          Who are you?
        </label>
        <select
          id="who"
          name="personId"
          required
          value={choice}
          onChange={(e) => setChoice(e.target.value)}
          className="select"
        >
          <option value="" disabled>
            Select your name…
          </option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          <option value="__new__">+ I&apos;m new to the team</option>
        </select>
      </div>

      {isNew && (
        <>
          <div>
            <label htmlFor="name" className="label">
              Your name
            </label>
            <input id="name" name="name" required autoFocus autoComplete="name" className="input" />
          </div>
          <fieldset>
            <legend className="label">I work as</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {ROLES.map((role) => (
                <label
                  key={role}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border
                    border-slate-200 px-3 py-2 text-sm transition hover:bg-slate-50"
                >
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
        </>
      )}

      <button type="submit" disabled={!choice} className="btn-primary w-full">
        Continue
      </button>
    </form>
  );
}
