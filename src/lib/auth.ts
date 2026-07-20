import { cookies } from "next/headers";
import { createHash } from "node:crypto";

// Two lightweight identities:
//  - A monitor "session" is just their name + id, stored in a cookie after they
//    type their name. No password (by design).
//  - The admin area is gated by a shared password (env ADMIN_PASSWORD). We store
//    a hash of it in a cookie and compare against the hash of the configured
//    password on each request.

const PERSON_COOKIE = "lm_monitor"; // name kept for existing sessions
const ADMIN_COOKIE = "lm_admin";
const SITE_COOKIE = "lm_site";

export interface PersonSession {
  id: string;
  name: string;
}

export async function getPersonSession(): Promise<PersonSession | null> {
  const raw = (await cookies()).get(PERSON_COOKIE)?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PersonSession;
    if (parsed && typeof parsed.id === "string" && typeof parsed.name === "string") {
      return parsed;
    }
  } catch {
    // fall through
  }
  return null;
}

export async function setPersonSession(session: PersonSession): Promise<void> {
  (await cookies()).set(PERSON_COOKIE, JSON.stringify(session), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 180, // ~6 months
  });
}

export async function clearPersonSession(): Promise<void> {
  (await cookies()).delete(PERSON_COOKIE);
}

function adminPassword(): string {
  return process.env.ADMIN_PASSWORD || "changeme";
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function adminToken(): string {
  return hash(`liver-admin:${adminPassword()}`);
}

export function checkAdminPassword(password: string): boolean {
  return password === adminPassword();
}

export async function isAdmin(): Promise<boolean> {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  return Boolean(token) && token === adminToken();
}

export async function grantAdmin(): Promise<void> {
  (await cookies()).set(ADMIN_COOKIE, adminToken(), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function revokeAdmin(): Promise<void> {
  (await cookies()).delete(ADMIN_COOKIE);
}

/** True when the admin password is still the insecure default. */
export function adminPasswordIsDefault(): boolean {
  return !process.env.ADMIN_PASSWORD;
}

// ---- Site-wide access gate -------------------------------------------
// When SITE_PASSWORD is set, the whole site sits behind one shared password so
// nothing is publicly visible. When it's unset (local/demo) there is no gate.
// The cookie token and the middleware check both derive from this same hash, so
// keep the `liver-site:` prefix in sync with src/middleware.ts.

export function sitePasswordConfigured(): boolean {
  return Boolean(process.env.SITE_PASSWORD);
}

export function siteToken(): string {
  return hash(`liver-site:${process.env.SITE_PASSWORD ?? ""}`);
}

export function checkSitePassword(password: string): boolean {
  return sitePasswordConfigured() && password === process.env.SITE_PASSWORD;
}

export async function grantSite(): Promise<void> {
  (await cookies()).set(SITE_COOKIE, siteToken(), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}
