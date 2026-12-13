# Blog Engine

One engine that runs the blog for all of your websites. Each connected website gets its own
blog at **its own domain** (for example `https://yoursite.com/blog`), so the content and links
count toward that site's authority, not toward a separate domain.

## How it helps search ranking and trust

- **Posts live on your own domain** (`/blog`), connected through a reverse proxy (see below).
  Iframes do not pass SEO value, so this engine does not use them.
- **Canonical URLs** always point to the connected site's domain, so there is no duplicate content.
- **Structured data**: `BlogPosting`, `Blog` and `BreadcrumbList` JSON-LD with author and publisher.
- **Per-site `sitemap.xml`, `rss.xml` and `feed.json`**.
- **Internal links**: related posts, breadcrumbs, and an embeddable "latest posts" widget that
  puts real links to the blog on your other pages.
- **Quality gate**: AI only writes drafts. A human reviews, fact-checks and publishes.

No tool can promise rankings. Google rewards helpful, accurate, original content that shows real
experience. Use the AI draft as a starting point and add your own knowledge, examples and images.

## Setup

```bash
npm install
cp .env.example .env      # add ANTHROPIC_API_KEY for AI drafts
npm run dev               # http://localhost:3000
```

## Add a website

1. Add an entry to `content/sites.json` (`id`, `domain`, `blogPath`, `topics`, `tone`, author, logo).
2. Create `content/posts/<id>/` for its posts (Markdown with frontmatter).
3. Connect the site's `/blog` path to this engine (reverse proxy, below).
4. Submit `https://yoursite.com/blog/sitemap.xml` in Google Search Console.
   (Add `Sitemap: https://yoursite.com/blog/sitemap.xml` to the site's `robots.txt` too.)
5. Add a link to `/blog` in the site's main navigation or footer.

## Connect a site to the engine (reverse proxy)

The engine serves each site at `/<id>/...`. Map the site's `/blog/*` to the engine.

**Vercel (`vercel.json` of the connected site)**
```json
{ "rewrites": [{ "source": "/blog/:path*", "destination": "https://YOUR-ENGINE-URL/example/:path*" }] }
```

**Next.js (`next.config.js` of the connected site)**
```js
async rewrites() {
  return [{ source: "/blog/:path*", destination: "https://YOUR-ENGINE-URL/example/:path*" }];
}
```

**Nginx**
```nginx
location /blog/ {
  proxy_pass https://YOUR-ENGINE-URL/example/;
  proxy_set_header Host YOUR-ENGINE-HOST;
  proxy_ssl_server_name on;
}
location = /blog { proxy_pass https://YOUR-ENGINE-URL/example; proxy_set_header Host YOUR-ENGINE-HOST; proxy_ssl_server_name on; }
```

**Cloudflare**: use a Worker route on `yoursite.com/blog*` that fetches the engine URL.

Replace `example` with the site's `id`. Then `https://yoursite.com/blog/sitemap.xml`,
`/blog/rss.xml`, `/blog/feed.json` and `/blog/embed.js` work on the site's own domain.

### Latest-posts widget (internal links on any page)

```html
<div id="latest-posts"></div>
<script src="https://yoursite.com/blog/embed.js" async></script>
```

## Content workflow

```bash
npm run generate -- --site example --count 2     # AI drafts -> content/drafts/example/
# review + edit the draft, fix every [VERIFY: ...] marker
npm run publish:post -- example my-post-slug     # moves it to content/posts/
npm run publish:post -- example my-post-slug 2026-12-20   # or schedule it
```

The GitHub Action `generate-drafts.yml` does the drafting twice a week and opens a pull request
for review. Add `ANTHROPIC_API_KEY` in the repo's Actions secrets.

## Deploy

Deploy this repo to Vercel (or any Node host). Posts are read from the repo at build time, so
every merge to the main branch redeploys with the new content.

## Project layout

```
content/sites.json          registry of connected websites
content/posts/<site>/*.md   published posts
content/drafts/<site>/*.md  AI drafts waiting for review
src/lib                     sites, posts, SEO (JSON-LD) helpers
src/app/[site]              blog index, post page, sitemap, rss, feed.json, embed.js
scripts                     generate (AI draft) and publish
```
