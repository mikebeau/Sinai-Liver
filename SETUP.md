# Setup guide

This walks you from zero to a live, shared scheduler your team can use from
their own phones and computers. Everything here uses **free** service tiers.

There are three phases:

1. [Run it locally](#1-run-it-locally) (5 min, no accounts)
2. [Create the database (Supabase)](#2-create-the-database-supabase) (10 min)
3. [Put it online (Vercel)](#3-put-it-online-vercel) (10 min)

---

## 1. Run it locally

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. With no database configured, the app runs in
**demo mode** — data is kept in memory and resets when you stop the server. This
is perfect for clicking around and seeing how it works.

To try the coordinator tools, go to **Admin** and use the password `changeme`
(the default until you set one).

---

## 2. Create the database (Supabase)

Supabase gives you a free hosted Postgres database.

1. Go to <https://supabase.com>, sign up, and click **New project**.
   - Give it a name (e.g. `liver-scheduler`) and a database password (save it
     somewhere; you won't need it for this app, but Supabase wants one).
   - Pick the region closest to your team.
2. Wait ~2 minutes for it to provision.
3. In the left sidebar open **SQL Editor** → **New query**. Paste the entire
   contents of [`supabase/schema.sql`](./supabase/schema.sql) and click **Run**.
   You should see "Success. No rows returned." This creates all the tables.
4. Get your keys: **Project Settings** (gear icon) → **API keys**.
   - Copy the **Project URL** → this is `NEXT_PUBLIC_SUPABASE_URL`.
   - Reveal and copy the **`service_role`** key → this is
     `SUPABASE_SERVICE_ROLE_KEY`. **Keep this secret** — it has full database
     access and is only ever used on the server.

### Connect it locally (optional test)

Create a file named `.env.local` in the project root (copy `.env.example`) and
fill in:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://YOURPROJECT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
ADMIN_PASSWORD=pick-a-strong-password
```

Restart `npm run dev`. The amber "Demo mode" banner disappears — you're now
reading and writing real data. Anything you enter persists.

---

## 3. Put it online (Vercel)

Vercel hosts the Next.js app for free and gives you a shareable URL.

1. Push this project to a GitHub repository (the `git init` is already done):
   ```bash
   git add -A
   git commit -m "Liver monitoring scheduler"
   # create an empty repo on github.com, then:
   git remote add origin https://github.com/YOU/liver-scheduler.git
   git push -u origin main
   ```
2. Go to <https://vercel.com>, sign up with GitHub, and click **Add New… →
   Project**. Import the `liver-scheduler` repo.
3. Before deploying, expand **Environment Variables** and add the same three:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `ADMIN_PASSWORD`
4. Click **Deploy**. In ~1 minute you'll get a URL like
   `https://liver-scheduler.vercel.app`.

Share that URL with the team. Done.

> **Updating later:** every `git push` to `main` auto-deploys. Change env vars in
> Vercel → Project → Settings → Environment Variables (redeploy to apply).

---

## How the team uses it

- **Monitors**: open the URL, type their name, and paint the shifts they can
  work (green = want, amber = flexible). They set a monthly max and hit save.
- **Coordinator**: signs into **Admin**, reviews availability, clicks
  **Generate draft**, tweaks assignments and backups by hand, then **Publish**.
- **Everyone**: sees the published schedule, can download/print it, and can
  give away or pick up shifts under "Swap or give away a shift".

## Notes

- The app talks to the database only from the server using the service-role
  key, so Row Level Security isn't required. If you later add browser-side
  database access, enable RLS in Supabase.
- Sign-in is name-only by design (no passwords for monitors). Names are matched
  case-insensitively, so "jane doe" and "Jane Doe" are the same person.
