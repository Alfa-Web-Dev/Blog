import { getSite, blogUrl, postUrl } from "@/lib/sites";
import { getPosts } from "@/lib/posts";
import { esc } from "@/lib/seo";

export async function GET(_req: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site: id } = await params;
  const site = getSite(id);
  if (!site) return new Response("Not found", { status: 404 });
  const posts = getPosts(site.id);
  const latest = posts[0]?.updated ?? new Date().toISOString().slice(0, 10);

  const urls = [
    `<url><loc>${esc(blogUrl(site))}</loc><lastmod>${latest}</lastmod></url>`,
    ...posts.map(
      (p) => `<url><loc>${esc(postUrl(site, p.slug))}</loc><lastmod>${p.updated}</lastmod></url>`,
    ),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
