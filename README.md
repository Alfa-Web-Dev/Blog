# Auto-updating news blog (free, no paid AI, no API keys)

A card-style blog (big image, source name, category pill, headline, "Read More") that fills and
updates itself from free RSS feeds. No server, no database service, no paid API.

## How it works

1. `scripts/fetch.mjs` reads the RSS feeds listed in `blog.config.json` and adds new stories to
   `data/items.json`. This file is the growing database (up to `maxItems`, default 3000; stories
   older than `maxAgeDays` are not added).
2. `scripts/build.mjs` turns the database into plain HTML in `blog/`: home feed, one page per
   category, pagination, `sitemap.xml`, `rss.xml`.
3. `.github/workflows/update-blog.yml` runs both **every 4 hours** on GitHub, commits the result
   to `main`, and GitHub Pages publishes it. You do nothing.

Each card stores only the headline, a short snippet, the image link and the link back to the
original article. "Read More" opens the original publisher's page, so credit and traffic go to them.

## First start (one time)

GitHub repo > **Actions** tab > **Update blog** > **Run workflow**. After about a minute the blog
has its first stories. If the Actions tab asks you to enable workflows, enable them.
Pages setting: Settings > Pages > Deploy from a branch > `main` / root.

## Change the sources and topics

Edit `feeds` in `blog.config.json`:

```json
{ "name": "BBC Sport", "category": "Sports", "url": "https://feeds.bbci.co.uk/sport/rss.xml" }
```

Any site's RSS or Atom feed works. `category` becomes a tab (chip) on the blog. A feed that fails
is skipped and tried again next run. Check the licence/terms of each source you add.

Other settings: `siteName`, `siteUrl`, `basePath` (`/Blog` on a GitHub project site, `""` on a normal
domain), `pageSize`, `maxItems`, `maxAgeDays`, `itemsPerFeed`.

## Your own articles (optional, helps Google trust)

Pages made only of other sites' headlines are thin content for Google. Add your own writing:
create `content/posts/my-post.md`:

```md
---
title: How to do X
description: One sentence (about 150 characters) for Google results.
date: 2026-12-14
category: Guides
---

Your article in Markdown...
```

It appears as a card, gets its own page with schema markup, and goes in the sitemap.

## Run locally

```bash
npm run update      # fetch + build
```
Needs Node.js 18 or newer. Open `blog/index.html` through any static server.

## Use on another website

Copy the `blog/` folder to the site so it opens at `yoursite.com/blog/` (set `basePath` to `""`
and `siteUrl` to that site first). Or drop in the latest links anywhere:

```html
<div id="latest-posts"></div>
<script src="/blog/latest.js" async></script>
```
