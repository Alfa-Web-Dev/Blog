# Auto-updating blog (free sources, no paid AI)

A card-style blog (big image, source name, category pill, headline, "Read More") that fills and
updates itself from free RSS feeds and free APIs (Wikipedia, NASA, Internet Archive). No server, no database service, no paid API.

## How it works

Three free kinds of sources, all collected automatically:

1. **RSS news feeds** (`scripts/fetch.mjs`): headlines from The Hindu, BBC, NDTV, The Verge etc.
2. **Free APIs** (`scripts/fetch-apis.mjs`, no paid AI, no key needed):
   - **Wikipedia**: the featured article and "on this day" events.
   - **NASA**: Astronomy Picture of the Day and the NASA Image Library.
   - **Internet Archive**: newest uploads from the collections you choose.
3. **Build** (`scripts/build.mjs`) turns everything into plain HTML in `blog/`: card feed, category
   tabs, pagination, `sitemap.xml`, `rss.xml`, and one **"Today in History" page per day** on your
   own domain (Wikipedia events + featured article + NASA picture, with credits and links).

Cards store only the headline, a short snippet, the image link and a link to the original page.
`data/items.json` is the growing database (up to `maxItems`, default 3000) and `data/daily/` keeps
one file per day.

`.github/workflows/update-blog.yml` runs all of this **every 4 hours**, commits to `main`, and
GitHub Pages publishes it. You do nothing.

**Licences:** Wikipedia text is CC BY-SA 4.0, so daily pages credit and link it. NASA and Internet
Archive items are shown as link-out cards (image credits on the original pages). Check the terms of
any extra source you add.

Optional: a free NASA key (https://api.nasa.gov) avoids rate limits on the shared default key. Add it
as repository secret `NASA_API_KEY`.

## First start (one time)

GitHub repo > **Actions** tab > **Update blog** > **Run workflow**. After about a minute the blog
has its first stories. If the Actions tab asks you to enable workflows, enable them.
Pages setting: Settings > Pages > Deploy from a branch > `main` / root.

## Change the sources and topics

RSS feeds: edit `feeds` in `blog.config.json` (`name`, `category`, `url`). `category` becomes a tab.
APIs: edit `sources` in `blog.config.json`:

```json
"sources": {
  "wikipedia": true,
  "nasaApod": true,
  "nasaImages": ["nebula", "mars", "hubble"],
  "internetArchive": [
    { "query": "collection:nasa AND mediatype:(image OR movies)", "category": "Space", "rows": 6 }
  ]
}
```
`nasaImages` is a list of search topics (one per day in rotation). `internetArchive` takes any
Internet Archive search query. A source that fails is skipped and retried next run.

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
npm run update      # fetch (RSS + APIs) + build
```
Needs Node.js 18 or newer. Open `blog/index.html` through any static server.

## Use on another website

Copy the `blog/` folder to the site so it opens at `yoursite.com/blog/` (set `basePath` to `""`
and `siteUrl` to that site first). Or drop in the latest links anywhere:

```html
<div id="latest-posts"></div>
<script src="/blog/latest.js" async></script>
```
