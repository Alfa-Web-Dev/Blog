# Daily-regenerated blog (free sources, no paid AI)

Every day the whole blog is **deleted and rebuilt from scratch** with fresh stories: thousands of
card-style pages (image, source, category, headline, "Read More"). Every card opens a story page
on your own website, and no click sends a visitor to another site. Nothing is committed to the
repository, so it never grows.

## How a day works

`.github/workflows/update-blog.yml` runs every day at 02:00 IST:

1. `scripts/fetch.mjs` starts with an empty database and collects stories (full text) from free
   sources. Wikipedia's most-viewed articles of the last 90 days make up most of it.
2. `scripts/build.mjs` writes the complete site into `dist/`: card feed, category tabs, pagination,
   one page per story, a "Today in History" page, `sitemap.xml`, `rss.xml`.
3. The site is published to GitHub Pages as one package. Yesterday's version is replaced.

If the sources are down and too few stories arrive (`minStories`), the run stops with an error and
yesterday's site stays online. A story's web address is built from its title, so an article that
appears again tomorrow keeps the same address.

## One-time setup

1. GitHub repo > **Settings > Pages > Build and deployment > Source: GitHub Actions**.
2. **Actions** tab > **Update blog** > **Run workflow**. For a first test type `200` in the
   `target` box, then run it again empty for the full size.

Optional: a free NASA key from https://api.nasa.gov as repository secret `NASA_API_KEY`.

## Size settings (`blog.config.json`)

- `dailyTarget`: stories per day from Wikipedia (default 10000, maximum 30000).
- `sources.wikipedia.topDays`: how many past days of "most viewed" lists to draw from. Raise it if
  the log of a run says fewer stories than `dailyTarget`.
- `sources.nasaImagesPerTopic`, `sources.internetArchive[].rows`, `sources.wikinews`: other sources.

Limits that cannot be raised on GitHub Pages: the published site may be 1 GB, a job may run 6 hours,
and only so many articles exist: 100,000 stories a day is not possible here.

## Content rules

Only text that may be reused: Wikipedia (CC BY-SA 4.0), Wikinews (CC BY 2.5), NASA (generally not
copyrighted), Internet Archive videos (played with the Archive's embed player). Each story ends with
a "Credits and licence" box; do not remove it. A story needs 600+ characters of text and a free-licence
image (pictures load from Wikimedia/NASA/Archive servers; nothing is copied to your repo). Adult topics
are filtered out (extend with `sources.wikipedia.exclude`, a list of words).

## Google and trust: read this

Google's spam policy on **scaled content abuse** targets mass-produced pages that add little value.
Thousands of pages made from Wikipedia text, wiped and recreated every day, are the textbook case, and
Google already has that text. Expect little or no search ranking, and possibly a penalty for the whole
domain. So:

- Do not run this on your main websites' domains. Keep it on its own address.
- To build trust for your real sites, write your own articles (below) and link them from your sites.

## Your own articles

Create `content/posts/my-post.md`; it is kept (not wiped) and appears as a card with its own page:

```md
---
title: How to do X
description: One sentence (about 150 characters) for Google results.
date: 2026-12-15
category: Guides
image: /blog/images/my-post.jpg
---

Your article in Markdown...
```
Put images in `content/images/`.

## Run locally

```bash
DAILY_TARGET=200 npm run update   # fetch + build into dist/   (Node.js 18 or newer)
```
Serve `dist/` with any static server (`/Blog/` is the base path; set `basePath` to `""` to change it).

## Old files

`blog/`, `index.html` and `.nojekyll` in the repository root are the last version published the old
way. They are not used once Pages is set to GitHub Actions; you can delete them then.
