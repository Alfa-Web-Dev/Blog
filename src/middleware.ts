import { NextResponse, type NextRequest } from "next/server";
import sites from "../content/sites.json";

// Custom-domain mode: if a request arrives on a hostname listed in a site's
// `hosts` (for example blog.example.com pointing at this engine by CNAME),
// serve that site's blog at the root of that hostname.
//   blog.example.com/my-post  ->  /<id>/my-post
export function middleware(req: NextRequest) {
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "")
    .split(":")[0]
    .toLowerCase();
  const site = (sites as { id: string; hosts?: string[] }[]).find((s) =>
    (s.hosts ?? []).some((h) => h.toLowerCase() === host),
  );
  if (!site) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = `/${site.id}${url.pathname === "/" ? "" : url.pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico).*)"],
};
