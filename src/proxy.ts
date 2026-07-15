import { NextResponse, type NextRequest } from "next/server";

// Site-wide access gate (Next 16 "proxy" convention — formerly middleware).
// When SITE_PASSWORD is set, every route requires the shared team password (a
// cookie set by the /gate page). When it's unset (local/demo), the site is
// open. The token here must match auth.ts:siteToken() — both are
// sha256("liver-site:" + SITE_PASSWORD).

async function expectedToken(password: string): Promise<string> {
  const bytes = new TextEncoder().encode(`liver-site:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function proxy(req: NextRequest) {
  const sitePassword = process.env.SITE_PASSWORD;
  if (!sitePassword) return NextResponse.next(); // no gate when unset

  const { pathname } = req.nextUrl;
  // The gate page itself (and its server action, which POSTs to /gate) must stay
  // reachable so people can log in.
  if (pathname === "/gate" || pathname.startsWith("/gate/")) {
    return NextResponse.next();
  }

  const token = req.cookies.get("lm_site")?.value;
  if (token && token === (await expectedToken(sitePassword))) {
    return NextResponse.next();
  }

  const url = req.nextUrl.clone();
  url.pathname = "/gate";
  url.search = `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Run on everything except Next internals and static files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
