import { getSite, blogUrl, postUrl } from "@/lib/sites";
import { getPosts } from "@/lib/posts";
import { esc } from "@/lib/seo";

export async function GET(_req: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site: id } = await params;
  const site = getSite(id);
  if (!site) return new Response("Not found", { status: 404 });
  const posts = getPosts(site.id).slice(0, 30);

  const items = posts
    .map(
      (p) => `<item>
<title>${esc(p.title)}</title>
<link>${esc(postUrl(site, p.slug))}</link>
<guid isPermaLink="true">${esc(postUrl(site, p.slug))}</guid>
<pubDate>${new Date(p.date).toUTCString()}</pubDate>
<description>${esc(p.description)}</description>
</item>`,
    )
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${esc(site.name)} Blog</title>
<link>${esc(blogUrl(site))}</link>
<description>${esc(site.description)}</description>
<language>${esc(site.language)}</language>
${items}
</channel></rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
