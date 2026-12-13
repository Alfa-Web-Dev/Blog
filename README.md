# Universal Blog Engine

One engine that runs automated, SEO-ready blogs for **any website**, whatever it is built with
(WordPress, Wix, Shopify, Webflow, React, plain HTML, ...). Each website keeps its own domain, so
the blog's content and links build **that website's** authority.

## What it does for each connected site

- Blog lives on the site's own domain: `yoursite.com/blog` or `blog.yoursite.com`.
- Canonical URLs always point to that domain (no duplicate content).
- JSON-LD structured data: `BlogPosting`, `Blog`, `BreadcrumbList` (author + publisher signals).
- Per-site `sitemap.xml`, `rss.xml`, `feed.json`.
- Related posts and breadcrumbs for internal linking, plus a drop-in "latest posts" widget.
- AI drafts with human review: Claude writes, you fact-check and publish.

No tool can guarantee rankings. Google rewards helpful, accurate, original content with real
experience behind it. Treat AI output as a first draft and add your own knowledge and examples.

## Quick start

```bash
npm install
cp .env.example .env                 # add ANTHROPIC_API_KEY for AI drafts
npm run dev                          # http://localhost:3000
```

## Add any website (one command)

```bash
# Blog at yoursite.com/blog
npm run add-site -- --domain https://www.yoursite.com --topics "topic one,topic two" --tone "friendly, practical"

# Blog at blog.yoursite.com (works on every platform)
npm run add-site -- --domain https://blog.yoursite.com --host blog.yoursite.com --path ""
```

Only `--domain` is required. Optional: `--id`, `--name`, `--language`, `--topics`, `--tone`.
More fields (author, logo, sameAs, description) can be edited in `content/sites.json`.

## Connect any website (pick one)

### Option A: Subdomain, `blog.yoursite.com` (works everywhere, easiest)
1. Add the site with `--host blog.yoursite.com --path ""` (command above).
2. In the site's DNS, add a `CNAME` record: `blog` -> your engine's host (for example `cname.vercel-dns.com`).
3. Add `blog.yoursite.com` as a domain in your hosting project (Vercel etc.).
4. Link to the blog from your main site's menu/footer.

Works with WordPress, Wix, Shopify, Squarespace, Webflow or any host, because only DNS changes.

### Option B: Folder, `yoursite.com/blog` (strongest for the main domain's authority)
Use a reverse proxy so the engine's pages appear under your own domain. Replace `demo` with the site `id`.

**Vercel / Next.js site**
```js
// next.config.js (or "rewrites" in vercel.json)
async rewrites() {
  return [{ source: "/blog/:path*", destination: "https://YOUR-ENGINE-URL/demo/:path*" }];
}
```

**Nginx**
```nginx
location /blog/ {
  proxy_pass https://YOUR-ENGINE-URL/demo/;
  proxy_set_header Host YOUR-ENGINE-HOST;
  proxy_ssl_server_name on;
}
```

**Cloudflare**: a Worker route on `yoursite.com/blog*` that fetches the engine URL.
**Apache**: `ProxyPass /blog/ https://YOUR-ENGINE-URL/demo/`.

Platforms that cannot proxy (hosted Wix, etc.) should use Option A.

### Option C: Links only (any site, no setup)
```html
<div id="latest-posts"></div>
<script src="https://YOUR-BLOG-URL/embed.js" async></script>
```
Shows the 5 latest posts as normal links to the blog. Use together with A or B.

## After connecting

1. Open Google Search Console for the site and submit `<blog URL>/sitemap.xml`.
2. Add `Sitemap: <blog URL>/sitemap.xml` to the site's `robots.txt`.
3. Link to the blog from the site's main navigation or footer.

## Content workflow

```bash
npm run generate -- --site yoursite-com --count 2     # AI drafts -> content/drafts/<id>/
# review and edit; fix every [VERIFY: ...] marker
npm run publish:post -- yoursite-com my-post-slug
npm run publish:post -- yoursite-com my-post-slug 2026-12-20   # schedule for a date
```

`.github/workflows/generate-drafts.yml` drafts posts twice a week and opens a pull request for
review. Add `ANTHROPIC_API_KEY` in the repo's Actions secrets. Merging a post to `main` redeploys
the engine, which publishes it on every connected site.

## Layout

```
content/sites.json          connected websites (only id + domain required)
content/posts/<id>/*.md     published posts
content/drafts/<id>/*.md    AI drafts waiting for review
src/middleware.ts           serves a site on its own hostname (Option A)
src/lib                     site config, posts, SEO helpers
src/app/[site]              blog index, post page, sitemap, rss, feed.json, embed.js
scripts                     add-site, generate, publish
```
