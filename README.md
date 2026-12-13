# Blog pages for any website

Plain HTML blog pages (index, posts, sitemap, RSS) made from Markdown files.
The `blog/` folder is ready to use: copy it into any website as its `/blog` sub-pages.
No framework, no dependencies, only Node.js to build.

## Use it on a website

1. Edit `blog.config.json` (site name, `siteUrl`, author, menu links, topics).
2. Write posts as `.md` files in `content/posts/` (see the sample there).
3. Run `npm run build`. This creates the `blog/` folder.
4. Upload/copy the `blog/` folder to your website, so it opens at `yoursite.com/blog/`.
5. In Google Search Console, submit `https://yoursite.com/blog/sitemap.xml`.
   Also add the line `Sitemap: https://yoursite.com/blog/sitemap.xml` to your `robots.txt`.
6. Link to `/blog/` from your site's menu or footer.

Use it for another website by copying this repo, changing `blog.config.json`, and building again.

## Post format

```md
---
title: How to do X
description: One sentence (about 150 characters) shown in Google results.
date: 2026-12-13
tags: tag1, tag2
---

Your post in Markdown...
```

A future `date` hides the post until that day (rebuild on or after it).
Optional fields: `author`, `updated`, `image`. Put images in `content/images/` and use `/blog/images/name.jpg`.

## Fully automatic daily posts

A GitHub Action (`.github/workflows/daily-blog.yml`) runs every day at 09:00 IST:
Claude picks a new topic, writes the post, the pages are rebuilt, and everything is committed to
`main`, so GitHub Pages updates by itself. You do nothing after the one-time setup.

One-time setup:
1. Get an API key from the Anthropic Console (API usage is billed by Anthropic).
2. GitHub repo > Settings > Secrets and variables > Actions > New repository secret:
   name `ANTHROPIC_API_KEY`, value = your key.
3. Actions tab > "Daily blog post" > Run workflow (to test it once). After that it runs daily.

Controls in `blog.config.json`: `autoPublish` (set `false` to pause), `postsPerDay`, `topics`
(themes Claude should write about), `tone`.

Safety checks before a post goes live: valid title/description, at least 600 words, no leftover
[VERIFY] notes, no duplicate title. The prompt tells Claude to avoid statistics, dates, prices
and made-up claims. Nobody reviews these posts, so check the blog now and then. Google can
rank low-value mass-produced content badly, so keep `topics` specific and pause if quality drops.

To review posts yourself instead, run `npm run generate` (without `--publish`): drafts go to
`content/drafts/`; move good ones to `content/posts/` and run `npm run build`.

## What each page includes for SEO

Canonical URL, meta description, Open Graph tags, structured data (BlogPosting, Blog,
BreadcrumbList), related-post links, `sitemap.xml`, `rss.xml`.

## Show latest posts on other pages

```html
<div id="latest-posts"></div>
<script src="/blog/latest.js" async></script>
```

## Change the look

Put your own CSS in `content/style.css` (it replaces the default) and rebuild.

## GitHub Pages (this repo)

This repo is set up to show the blog directly on GitHub Pages:
`https://alfa-web-dev.github.io/Blog/` opens the blog (root `index.html` redirects to `/Blog/blog/`).
In `blog.config.json`, `basePath` is the folder the site lives in (`/Blog` on a GitHub project site;
use `""` on a normal website) and `rootRedirect` creates that root `index.html`.
After changing posts or config, run `npm run build` and commit the generated files.
