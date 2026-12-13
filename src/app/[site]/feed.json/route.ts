import { getSite, blogUrl, postUrl } from "@/lib/sites";
import { getPosts } from "@/lib/posts";

// Public JSON feed. Other pages of the connected site can fetch this to show
// "latest posts" (this also creates internal links to the blog).
export async function GET(_req: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site: id } = await params;
  const site = getSite(id);
  if (!site) return new Response("Not found", { status: 404 });

  const body = {
    version: "https://jsonfeed.org/version/1.1",
    title: `${site.name} Blog`,
    home_page_url: blogUrl(site),
    items: getPosts(site.id)
      .slice(0, 20)
      .map((p) => ({
        id: postUrl(site, p.slug),
        url: postUrl(site, p.slug),
        title: p.title,
        summary: p.description,
        date_published: p.date,
        date_modified: p.updated,
        tags: p.tags,
      })),
  };
  return Response.json(body, { headers: { "Access-Control-Allow-Origin": "*" } });
}
