import { getSite, blogUrl, postUrl } from "@/lib/sites";
import { getPosts } from "@/lib/posts";

// Drop-in widget:
//   <div id="latest-posts"></div>
//   <script src="https://ENGINE/<site>/embed.js" async></script>
// Renders real <a> links to the blog, which helps crawlers discover posts.
// Posts are baked into the script, so no extra request is made by visitors.
export async function GET(_req: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site: id } = await params;
  const site = getSite(id);
  if (!site) return new Response("Not found", { status: 404 });

  const items = getPosts(site.id)
    .slice(0, 5)
    .map((p) => ({ t: p.title, u: postUrl(site, p.slug) }));
  const all = blogUrl(site);

  const js = `(function(){
var el=document.getElementById("latest-posts");if(!el)return;
var items=${JSON.stringify(items)};
var ul=document.createElement("ul");
items.forEach(function(i){var li=document.createElement("li");var a=document.createElement("a");a.href=i.u;a.textContent=i.t;li.appendChild(a);ul.appendChild(li);});
var more=document.createElement("a");more.href=${JSON.stringify(all)};more.textContent="View all posts";
el.appendChild(ul);el.appendChild(more);
})();`;
  return new Response(js, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
