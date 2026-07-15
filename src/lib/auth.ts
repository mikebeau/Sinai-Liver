import { cookies } from "next/headers";
import { createHash } from "node:crypto";

// Two lightweight identities:
//  - A monitor "session" is just their name + id, stored in a cookie after they
//    type their name. No password (by design).
//  - The admin area is gated by a shared password (env ADMIN_PASSWORD). We store
//    a hash of it in a cookie and compare against the hash of the configured
//    password on each request.

const MONITOR_COOKIE = "lm_monitor";
const ADMIN_COOKIE = "lm_admin";

export interface MonitorSession {
  id: string;
  name: string;
}

export async function getMonitorSession(): Promise<MonitorSession | null> {
  const raw = (await cookies()).get(MONITOR_COOKIE)?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as MonitorSession;
    if (parsed && typeof parsed.id === "string" && typeof parsed.name === "string") {
      return parsed;
    }
  } catch {
    // fall through
  }
  return null;
}

export async function setMonitorSession(session: MonitorSession): Promise<void> {
  (await cookies()).set(MONITOR_COOKIE, JSON.stringify(session), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 180, // ~6 months
  });
}

export async function clearMonitorSession(): Promise<void> {
  (await cookies()).delete(MONITOR_COOKIE);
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
