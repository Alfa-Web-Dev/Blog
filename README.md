# Auto-updating blog (free sources, no paid AI)

A card-style blog (big image, source, category pill, headline, "Read More") that fills itself
every few hours. **Every card opens a story page on your own website, and every image is saved on
your own website.** No click sends a visitor to another site. No server, no paid API.

## Where the content comes from

Only sources whose text may legally be reused, so full stories can live on your site:

| Source | What | Licence |
| --- | --- | --- |
| Wikipedia | featured + most-read articles, "on this day" | CC BY-SA 4.0 |
| Wikinews | latest published news articles | CC BY 2.5 |
| NASA | news feed, Astronomy Picture of the Day, Image Library | generally public domain |
| Internet Archive | videos, played inside the page with the Archive's embed player | per item (mostly public domain collections) |

Each story page ends with a "Credits and licence" box (author, licence and source address written
as plain text, so nothing links out). Do not remove it: the licences require it.

Not included: commercial news sites (BBC, The Hindu, Times of India ...). Copying their full articles
onto your site is copyright infringement. Their RSS feeds only give headlines, so they cannot
become on-site stories.

Rules the fetcher follows: a story needs real text (200+ characters) and its own image, otherwise
it is skipped; Wikipedia/Wikinews images only from free-licence Commons files; APOD only when the
picture has no photographer copyright; images over the size limit are skipped.

## How it works

1. `scripts/fetch.mjs` reads the sources, saves full text to `data/items.json` (up to `maxItems`,
   default 400) and downloads each image to `data/img/` (old ones are deleted to keep the repo small).
2. `scripts/build.mjs` builds plain HTML into `blog/`: card feed, category tabs, pagination, one
   story page per item, a "Today in History" page per day, `sitemap.xml`, `rss.xml`.
3. `.github/workflows/update-blog.yml` runs both **every 4 hours** and commits to `main`; GitHub
   Pages publishes it.

## First start (one time)

GitHub repo > **Actions** tab > **Update blog** > **Run workflow**. After a minute or two the blog has
its first stories. Pages: Settings > Pages > Deploy from a branch > `main` / root.
Optional free NASA key (https://api.nasa.gov) as repository secret `NASA_API_KEY` avoids rate limits.

## Change sources

Edit `blog.config.json`:

```json
"sources": {
  "wikipedia": { "featured": true, "mostRead": 5 },
  "wikinews": 5,
  "nasaApod": true,
  "nasaImages": ["nebula", "mars", "hubble"],
  "internetArchive": [
    { "query": "collection:nasa AND mediatype:movies", "category": "Space Videos", "rows": 4 }
  ]
}
```
`feeds` takes RSS feeds that publish full text under a reusable licence (set `"republish": true`).
Other settings: `siteName`, `siteUrl`, `basePath` (`/Blog` on a GitHub project site, `""` on a normal
domain), `pageSize`, `maxItems`.

## Your own articles (best for Google trust)

Pages made only of reused text do not rank well, because Google sees the same text elsewhere.
Write your own: create `content/posts/my-post.md`

```md
---
title: How to do X
description: One sentence (about 150 characters) for Google results.
date: 2026-12-14
category: Guides
image: /blog/images/my-post.jpg
---

Your article in Markdown...
```
Put images in `content/images/`. It appears as a card with its own page.

## Run locally

```bash
npm run update      # fetch + build   (Node.js 18 or newer)
```

## Use on another website

Copy the `blog/` folder to the site so it opens at `yoursite.com/blog/` (set `basePath` to `""` and
`siteUrl` to that site first), or show latest links anywhere:

```html
<div id="latest-posts"></div>
<script src="/blog/latest.js" async></script>
```
