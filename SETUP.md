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
4. Get your URL and key:
   - **Project URL** → click the **Connect** button (top of the dashboard), or
     **Settings → Data API**. It looks like `https://YOURPROJECT.supabase.co`.
     This is `NEXT_PUBLIC_SUPABASE_URL`.
   - **Secret key** → **Settings → API Keys** → *Publishable and secret API
     keys* tab → under **Secret keys**, reveal (👁) and copy the `sb_secret_...`
     value. This is `SUPABASE_SERVICE_ROLE_KEY`. Use the **Secret** key, not the
     Publishable one, and not a legacy key. **Keep it secret** — it has full
     database access and is only ever used on the server.

   > Supabase recently changed this screen. The new **Secret key**
   > (`sb_secret_...`) is the replacement for the old `service_role` key and
   > works exactly the same for this app. If you only see legacy `anon` /
   > `service_role` keys, the `service_role` one works too.

### Connect it locally (optional test)

Create a file named `.env.local` in the project root (copy `.env.example`) and
fill in:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://YOURPROJECT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=sb_secret_...
SITE_PASSWORD=one-password-the-whole-team-shares
ADMIN_PASSWORD=a-different-password-just-for-the-coordinator
```

Restart `npm run dev`. The amber "Demo mode" banner disappears — you're now
reading and writing real data. Anything you enter persists.

**`SITE_PASSWORD`** puts the whole site behind one shared password so nothing is
public — everyone on the team enters it once to reach the app. Leave it blank
locally if you want the site open while developing; **set it before deploying.**
`ADMIN_PASSWORD` is separate and only the coordinator needs it.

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
3. Before deploying, expand **Environment Variables** and add all four:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SITE_PASSWORD` — the shared team password (so the deployed site isn't public)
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

- **Access:** when `SITE_PASSWORD` is set, the entire site is gated by that one
  shared password — visitors enter it once, then use the app normally. This is
  what keeps the schedule and availability off the public internet. Share it
  with your team the same way you'd share a Wi-Fi password.
- The app talks to the database only from the server using the secret key, so
  Row Level Security isn't required. If you later add browser-side database
  access, enable RLS in Supabase.
- After the site gate, sign-in is name-only by design (no per-person passwords).
  Names are matched case-insensitively, so "jane doe" and "Jane Doe" are the
  same person.
