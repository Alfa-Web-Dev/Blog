// Builds the whole blog into ./blog/ as plain HTML. Every card opens a page on THIS site.
// No dependencies. Usage: node scripts/build.mjs   (or: npm run build)
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const cfg = JSON.parse(fs.readFileSync(process.env.BLOG_CONFIG || path.join(root, "blog.config.json"), "utf8"));
const siteUrl = cfg.siteUrl.replace(/\/+$/, "");
const trimSlashes = (v) => String(v || "").replace(/^\/+|\/+$/g, "");
// basePath: use when the whole site lives in a sub-folder (e.g. GitHub Pages project site: "/Blog")
const base = trimSlashes(cfg.basePath) ? "/" + trimSlashes(cfg.basePath) : "";
const bp = base + (trimSlashes(cfg.blogPath) ? "/" + trimSlashes(cfg.blogPath) : "");
const lang = cfg.language || "en";
const pageSize = cfg.pageSize || 20;
const distDir = path.join(root, "dist");
const outDir = path.join(distDir, "blog");
const today = new Date().toISOString().slice(0, 10);

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const abs = (p) => `${siteUrl}${p}`;
const rootRel = (u) => /^\/(?!\/)/.test(u);

// ---------- front matter + tiny markdown (for your own articles in content/posts) ----------
function parseFront(src) {
  src = src.replace(/\r\n/g, "\n");
  const m = src.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: src };
  const data = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i < 1) continue;
    data[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
  return { data, body: m[2] };
}

function inline(text) {
  const codes = [];
  let t = esc(text).replace(/`([^`]+)`/g, (_, c) => {
    codes.push(c);
    return `\u0000${codes.length - 1}\u0000`;
  });
  const safe = (u) => (/^\s*javascript:/i.test(u) ? "#" : rootRel(u) && !u.startsWith(base + "/") ? base + u : u);
  t = t
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, a, u) => `<img src="${safe(u)}" alt="${a}" loading="lazy">`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, a, u) => `<a href="${safe(u)}">${a}</a>`)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, "$1<em>$2</em>");
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

function markdown(src) {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;
  const blockStart = (l) => /^(#{1,6}\s|```|>\s?|\s*[-*]\s+|\s*\d+\.\s+|---+\s*$)/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.startsWith("```")) {
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`);
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      out.push(`<h${h[1].length} id="${slugify(h[2])}">${inline(h[2])}</h${h[1].length}>`);
      i++;
      continue;
    }
    if (/^---+\s*$/.test(line)) { out.push("<hr>"); i++; continue; }
    if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote>${markdown(buf.join("\n"))}</blockquote>`);
      continue;
    }
    const ul = /^\s*[-*]\s+/, ol = /^\s*\d+\.\s+/;
    if (ul.test(line) || ol.test(line)) {
      const re = ul.test(line) ? ul : ol;
      const tag = re === ul ? "ul" : "ol";
      const items = [];
      while (i < lines.length && re.test(lines[i])) items.push(`<li>${inline(lines[i++].replace(re, ""))}</li>`);
      out.push(`<${tag}>${items.join("")}</${tag}>`);
      continue;
    }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !(buf.length && blockStart(lines[i]))) buf.push(lines[i++]);
    out.push(`<p>${inline(buf.join(" "))}</p>`);
  }
  return out.join("\n");
}

// Story bodies saved by fetch.mjs: blank-line separated paragraphs, "## " headings, "- " lists.
function renderBody(text) {
  const out = [];
  for (const block of String(text).split(/\n{2,}/)) {
    const b = block.trim();
    if (!b) continue;
    if (b.startsWith("## ")) out.push(`<h2>${esc(b.slice(3))}</h2>`);
    else if (/^- /.test(b)) out.push(`<ul>${b.split("\n").filter(Boolean).map((l) => `<li>${esc(l.replace(/^-\s*/, ""))}</li>`).join("")}</ul>`);
    else out.push(`<p>${esc(b.replace(/\n/g, " "))}</p>`);
  }
  return out.join("\n");
}

// ---------- load content ----------
const imgDir = process.env.IMG_DIR || path.join(root, "data", "img");
const dbFile = process.env.ITEMS_FILE || path.join(root, "data", "items.json");
const imgSrc = (file) => `${bp}/img/${file}`;

// 1) Stories collected by scripts/fetch.mjs (full text + our own copy of the image)
const isUrl = (v) => /^https?:\/\//.test(v);
const stories = (fs.existsSync(dbFile) ? JSON.parse(fs.readFileSync(dbFile, "utf8")) : [])
  .filter((i) => i.slug && i.image && (isUrl(i.image) || fs.existsSync(path.join(imgDir, i.image))))
  .map((i) => ({ ...i, url: `${bp}/story/${i.slug}/`, imageSrc: isUrl(i.image) ? i.image : imgSrc(i.image) }));
const storyByLink = new Map(stories.map((s) => [s.link, s]));

// 2) Your own articles in content/posts/*.md
const postsDir = path.join(root, "content", "posts");
const posts = fs.existsSync(postsDir)
  ? fs
      .readdirSync(postsDir)
      .filter((f) => f.endsWith(".md"))
      .map((f) => {
        const { data, body } = parseFront(fs.readFileSync(path.join(postsDir, f), "utf8"));
        if (!data.title || !data.description || !data.date) {
          console.warn(`skipped ${f}: needs title, description and date in front matter`);
          return null;
        }
        if (data.date > today) return null; // scheduled for later
        return {
          slug: slugify(f.replace(/\.md$/, "")),
          title: data.title,
          description: data.description,
          date: data.date,
          updated: data.updated || data.date,
          author: data.author || cfg.author || cfg.siteName,
          category: data.category || "Articles",
          image: data.image ? (rootRel(data.image) && !data.image.startsWith(base + "/") ? base + data.image : data.image) : "",
          html: markdown(body),
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.date.localeCompare(a.date))
  : [];

// 3) Daily "Today in History" pages
const dailyDir = process.env.DAILY_DIR || path.join(root, "data", "daily");
const digests = (fs.existsSync(dailyDir) ? fs.readdirSync(dailyDir) : [])
  .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
  .map((f) => JSON.parse(fs.readFileSync(path.join(dailyDir, f), "utf8")))
  .filter((d) => d.featured || (d.events || []).length || d.apod)
  .sort((a, b) => b.date.localeCompare(a.date));
const longDate = (d, withYear = false) =>
  new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
for (const d of digests) {
  d.featuredStory = d.featured && storyByLink.get(d.featured.url);
  d.apodStory = d.apod && storyByLink.get(d.apod.url);
}

// everything that becomes a card (all links are on this site)
const items = [
  ...stories.map((s) => ({ id: s.id, title: s.title, summary: s.summary, link: s.url, imageSrc: s.imageSrc, source: s.source, category: s.category, published: s.published })),
  ...posts.map((p) => ({ id: "post-" + p.slug, title: p.title, summary: p.description, link: `${bp}/${p.slug}/`, imageSrc: p.image, source: cfg.siteName, category: p.category, published: `${p.date}T00:00:00.000Z` })),
  ...digests
    .filter((d) => d.featuredStory || d.apodStory)
    .map((d) => {
      const ev = (d.events || [])[Math.floor((d.events || []).length / 2)];
      return {
        id: "daily-" + d.date,
        title: `Today in History: ${longDate(d.date, true)}`,
        summary: ev ? `${ev.year}: ${ev.text}` : d.featuredStory?.summary || "",
        link: `${bp}/daily/${d.date}/`,
        imageSrc: (d.featuredStory || d.apodStory).imageSrc,
        source: cfg.siteName,
        category: "Today in History",
        published: `${d.date}T00:00:00.000Z`,
      };
    }),
].sort((a, b) => b.published.localeCompare(a.published));

const categories = [...new Set(items.map((i) => i.category))]
  .map((c) => ({ name: c, slug: slugify(c), count: items.filter((i) => i.category === c).length }))
  .sort((a, b) => b.count - a.count);

const byCat = new Map();
for (const it of items) {
  if (!byCat.has(it.category)) byCat.set(it.category, []);
  byCat.get(it.category).push(it);
}
const catPos = new Map();
for (const list of byCat.values()) list.forEach((it, i) => catPos.set(it.link, i));
function relatedFor(link, category) {
  const list = byCat.get(category) || [];
  const i = catPos.get(link) ?? 0;
  const out = [];
  for (let k = 1; k < list.length && out.length < 4; k++) out.push(list[(i + k) % list.length]);
  for (const it of items) {
    if (out.length >= 4) break;
    if (it.link !== link && !out.includes(it)) out.push(it);
  }
  return out;
}

// ---------- HTML ----------
const nav = (cfg.nav || [])
  .map((n) => `<a href="${esc(rootRel(n.url) ? base + n.url : n.url)}">${esc(n.label)}</a>`)
  .join("");
const fmtDate = (iso) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const hueOf = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

const HEART = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.5-9.2C1.2 8.6 3 5 6.4 5c2 0 3.7 1.1 4.6 2.7h2C13.900 6.100 15.600 5 17.600 5 21 5 22.800 8.600 21.500 11.800 19.500 16.400 12 21 12 21z"/></svg>`;

function card(it) {
  const hue = hueOf(it.category);
  const media = it.imageSrc
    ? `<img src="${esc(it.imageSrc)}" alt="${esc(it.title)}" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">`
    : `<div class="ph" style="background:linear-gradient(135deg,hsl(${hue} 65% 48%),hsl(${(hue + 55) % 360} 65% 28%))"></div>`;
  return `<article class="card" data-id="${esc(it.id)}">
<div class="media"><a class="imglink" href="${esc(it.link)}" aria-label="${esc(it.title)}">${media}</a>
<span class="src"><i>${esc((it.source || "?").trim().charAt(0).toUpperCase())}</i>${esc(it.source)}</span>
<a class="pill" href="${bp}/category/${slugify(it.category)}/">${esc(it.category)} »</a></div>
<h2><a href="${esc(it.link)}">${esc(it.title)}</a></h2>
${it.summary ? `<p class="snip">${esc(it.summary)}</p>` : ""}
<p class="meta"><time datetime="${it.published}">${fmtDate(it.published)}</time></p>
<div class="actions"><a class="btn" href="${esc(it.link)}">Read More</a><button class="fav" type="button" aria-label="Save">${HEART}</button></div>
</article>`;
}

const favScript = `<script>(function(){try{var K="blog-favs",f=JSON.parse(localStorage.getItem(K)||"[]");document.querySelectorAll(".fav").forEach(function(b){var id=b.closest(".card").getAttribute("data-id");if(f.indexOf(id)>-1)b.classList.add("on");b.addEventListener("click",function(){var i=f.indexOf(id);if(i>-1){f.splice(i,1);b.classList.remove("on")}else{f.push(id);b.classList.add("on")}try{localStorage.setItem(K,JSON.stringify(f))}catch(e){}})})}catch(e){}})();</script>`;

function page({ title, description, path: p, body, ld, type = "website", image, chips = "", head = "", scripts = "" }) {
  const url = abs(p);
  const ogImage = image ? (image.startsWith("http") ? image : abs(image)) : "";
  return `<!doctype html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
${head}<link rel="alternate" type="application/rss+xml" title="${esc(cfg.siteName)} Blog" href="${esc(abs(bp + "/rss.xml"))}">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:site_name" content="${esc(cfg.siteName)}">
${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">\n` : ""}<meta name="twitter:card" content="${ogImage ? "summary_large_image" : "summary"}">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
<link rel="stylesheet" href="${bp}/style.css">
</head>
<body>
<header class="top"><div class="top-in"><a class="brand" href="${bp}/">${esc(cfg.siteName)}</a><nav>${nav}</nav></div>${chips}</header>
<main>
${body}
</main>
<footer class="site-footer">&copy; ${new Date().getFullYear()} ${esc(cfg.siteName)}</footer>
${scripts}
</body>
</html>
`;
}

const crumbs = (list) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: list.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it[0], item: it[1] })),
});
const publisher = { "@type": "Organization", name: cfg.siteName, url: siteUrl, ...(cfg.logo ? { logo: { "@type": "ImageObject", url: cfg.logo } } : {}) };

// ---------- write output ----------
fs.rmSync(distDir, { recursive: true, force: true }); // every build starts from nothing
fs.mkdirSync(outDir, { recursive: true });
const write = (rel, content) => {
  const f = path.join(outDir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
};

// copy only the images that are used
for (const s of stories) {
  if (isUrl(s.image)) continue;
  fs.mkdirSync(path.join(outDir, "img"), { recursive: true });
  fs.copyFileSync(path.join(imgDir, s.image), path.join(outDir, "img", s.image));
}

const chipsFor = (active) =>
  `<div class="chips"><a class="chip${active === "" ? " on" : ""}" href="${bp}/">All</a>${categories
    .map((c) => `<a class="chip${active === c.slug ? " on" : ""}" href="${bp}/category/${c.slug}/">${esc(c.name)}</a>`)
    .join("")}</div>`;

// A paginated list of cards: <dir>/index.html, <dir>/page/2/index.html, ...
function listing({ dir, heading, description, list, active }) {
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  const url = (n) => `${bp}${dir}/${n === 1 ? "" : `page/${n}/`}`.replace(/\/{2,}/g, "/");
  for (let n = 1; n <= pages; n++) {
    const slice = list.slice((n - 1) * pageSize, n * pageSize);
    const rel = url(n).slice(bp.length).replace(/^\//, "");
    const head =
      (n > 1 ? `<link rel="prev" href="${esc(abs(url(n - 1)))}">\n` : "") +
      (n < pages ? `<link rel="next" href="${esc(abs(url(n + 1)))}">\n` : "");
    const pager =
      pages > 1
        ? `<nav class="pager" aria-label="Pages">${n > 1 ? `<a href="${url(n - 1)}">‹ Newer</a>` : "<span></span>"}<span class="pg">Page ${n} of ${pages}</span>${n < pages ? `<a href="${url(n + 1)}">Older ›</a>` : "<span></span>"}</nav>`
        : "";
    write(
      rel + "index.html",
      page({
        title: `${heading}${n > 1 ? ` - Page ${n}` : ""} | ${cfg.siteName}`,
        description,
        path: url(n),
        head,
        chips: chipsFor(active),
        scripts: favScript,
        image: slice[0]?.imageSrc,
        ld: [
          { "@context": "https://schema.org", "@type": dir ? "CollectionPage" : "Blog", name: heading, description, url: abs(url(n)), inLanguage: lang, publisher },
          crumbs([["Home", abs(base + "/")], ["Blog", abs(`${bp}/`)], ...(dir ? [[heading, abs(url(1))]] : [])]),
        ],
        body: `<h1 class="visually-hidden">${esc(heading)}</h1>
${slice.length ? slice.map(card).join("\n") : `<p class="empty">No stories yet. The first update runs automatically soon.</p>`}
${pager}`,
      }),
    );
  }
  return url(1);
}

const listUrls = [];
listUrls.push(listing({ dir: "", heading: `${cfg.siteName} Blog`, description: cfg.description, list: items, active: "" }));
for (const c of categories) {
  listUrls.push(
    listing({
      dir: `/category/${c.slug}`,
      heading: `${c.name} stories`,
      description: `Latest ${c.name} stories from ${cfg.siteName}.`,
      list: items.filter((i) => i.category === c.name),
      active: c.slug,
    }),
  );
}

// story pages: full text + our own copy of the image; no link leaves this website
for (const s of stories) {
  const related = relatedFor(s.url, s.category);
  const media = s.embed
    ? `<div class="embed"><iframe src="https://archive.org/embed/${esc(s.embed)}" title="${esc(s.title)}" loading="lazy" allowfullscreen sandbox="allow-scripts allow-same-origin allow-presentation"></iframe></div>`
    : `<figure><img src="${esc(s.imageSrc)}" alt="${esc(s.title)}"><figcaption>${esc(s.imageCredit)}</figcaption></figure>`;
  write(
    `story/${s.slug}/index.html`,
    page({
      title: `${s.title} | ${cfg.siteName}`,
      description: s.summary || s.title,
      path: s.url,
      type: "article",
      image: s.imageSrc,
      chips: chipsFor(slugify(s.category)),
      ld: [
        {
          "@context": "https://schema.org",
          "@type": "Article",
          headline: s.title,
          description: s.summary,
          datePublished: s.published,
          dateModified: s.published,
          mainEntityOfPage: abs(s.url),
          url: abs(s.url),
          image: [abs(s.imageSrc)],
          inLanguage: lang,
          author: { "@type": "Organization", name: s.source },
          publisher,
        },
        crumbs([["Home", abs(base + "/")], ["Blog", abs(`${bp}/`)], [s.category, abs(`${bp}/category/${slugify(s.category)}/`)], [s.title, abs(s.url)]]),
      ],
      body: `<article class="article">
<nav class="crumbs" aria-label="Breadcrumb"><a href="${base}/">Home</a> › <a href="${bp}/">Blog</a> › <a href="${bp}/category/${slugify(s.category)}/">${esc(s.category)}</a></nav>
<h1>${esc(s.title)}</h1>
<p class="meta">${esc(s.source)} · ${s.dateLabel === "Updated" ? "Updated " : ""}<time datetime="${s.published}">${fmtDate(s.published)}</time></p>
${media}
${renderBody(s.body)}
<section class="credit"><h2>Credits and licence</h2><p>${esc(s.credit)}</p>${s.embed ? `<p>${esc(s.imageCredit)}</p>` : ""}</section>
</article>
<section class="related"><h2>More stories</h2>
${related.map(card).join("\n")}
</section>`,
      scripts: favScript,
    }),
  );
}

// own articles
for (const p of posts) {
  const url = `${bp}/${p.slug}/`;
  write(
    `${p.slug}/index.html`,
    page({
      title: `${p.title} | ${cfg.siteName}`,
      description: p.description,
      path: url,
      type: "article",
      image: p.image,
      chips: chipsFor(slugify(p.category)),
      ld: [
        {
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: p.title,
          description: p.description,
          datePublished: p.date,
          dateModified: p.updated,
          mainEntityOfPage: abs(url),
          url: abs(url),
          inLanguage: lang,
          ...(p.image ? { image: [p.image.startsWith("http") ? p.image : abs(p.image)] } : {}),
          author: { "@type": "Person", name: p.author },
          publisher,
        },
        crumbs([["Home", abs(base + "/")], ["Blog", abs(`${bp}/`)], [p.title, abs(url)]]),
      ],
      body: `<article class="article">
<nav class="crumbs" aria-label="Breadcrumb"><a href="${base}/">Home</a> › <a href="${bp}/">Blog</a></nav>
<h1>${esc(p.title)}</h1>
<p class="meta">By ${esc(p.author)} · <time datetime="${p.date}">${fmtDate(p.date)}</time></p>
${p.html}
</article>`,
    }),
  );
}

// daily "Today in History" pages (Wikipedia text is CC BY-SA 4.0: credited as text, no outside links)
for (const d of digests) {
  const url = `${bp}/daily/${d.date}/`;
  const parts = [];
  if ((d.events || []).length) {
    parts.push(`<h2>On this day, ${esc(longDate(d.date))}</h2>\n<ul class="events">${d.events
      .map((e) => `<li><strong>${esc(e.year)}</strong> – ${esc(e.text)}${e.pages?.length ? ` <span class="rel">(${esc(e.pages.join(", "))})</span>` : ""}</li>`)
      .join("")}</ul>`);
  }
  if (d.featuredStory) {
    const f = d.featuredStory;
    parts.push(`<h2>Featured article of the day</h2>
<h3><a href="${f.url}">${esc(f.title)}</a></h3>
<a href="${f.url}"><img src="${esc(f.imageSrc)}" alt="${esc(f.title)}" loading="lazy"></a>
<p>${esc(f.summary)}</p><p><a class="btn-inline" href="${f.url}">Read the full story</a></p>`);
  }
  if (d.apodStory) {
    const a = d.apodStory;
    parts.push(`<h2>Space picture of the day</h2>
<h3><a href="${a.url}">${esc(a.title)}</a></h3>
<a href="${a.url}"><img src="${esc(a.imageSrc)}" alt="${esc(a.title)}" loading="lazy"></a>
<p>${esc(a.summary)}</p><p><a class="btn-inline" href="${a.url}">Read the full story</a></p>`);
  }
  const lead = d.featuredStory || d.apodStory;
  write(
    `daily/${d.date}/index.html`,
    page({
      title: `Today in History: ${longDate(d.date, true)} | ${cfg.siteName}`,
      description: `What happened on ${longDate(d.date)}: events from history, the featured article and the space picture of the day.`,
      path: url,
      type: "article",
      image: lead?.imageSrc,
      chips: chipsFor("today-in-history"),
      ld: [
        {
          "@context": "https://schema.org",
          "@type": "Article",
          headline: `Today in History: ${longDate(d.date, true)}`,
          datePublished: d.date,
          dateModified: d.date,
          mainEntityOfPage: abs(url),
          url: abs(url),
          inLanguage: lang,
          author: { "@type": "Organization", name: cfg.siteName },
          publisher,
        },
        crumbs([["Home", abs(base + "/")], ["Blog", abs(`${bp}/`)], [`Today in History: ${longDate(d.date, true)}`, abs(url)]]),
      ],
      body: `<article class="article">
<nav class="crumbs" aria-label="Breadcrumb"><a href="${base}/">Home</a> › <a href="${bp}/">Blog</a></nav>
<h1>Today in History: ${esc(longDate(d.date, true))}</h1>
<p class="meta">Compiled automatically.</p>
${parts.join("\n")}
<section class="credit"><h2>Credits and licence</h2><p>The "On this day" list is from Wikipedia, by Wikipedia contributors, https://en.wikipedia.org. Licensed under CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). The text was shortened and reformatted.</p></section>
</article>`,
    }),
  );
}

// sitemap
write(
  "sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${listUrls.map((u) => `<url><loc>${esc(abs(u))}</loc><lastmod>${today}</lastmod></url>`).join("\n")}
${stories.map((s) => `<url><loc>${esc(abs(s.url))}</loc><lastmod>${s.published.slice(0, 10)}</lastmod></url>`).join("\n")}
${posts.map((p) => `<url><loc>${esc(abs(`${bp}/${p.slug}/`))}</loc><lastmod>${p.updated}</lastmod></url>`).join("\n")}
${digests.map((d) => `<url><loc>${esc(abs(`${bp}/daily/${d.date}/`))}</loc><lastmod>${d.date}</lastmod></url>`).join("\n")}
</urlset>
`,
);

// rss
write(
  "rss.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${esc(cfg.siteName)} Blog</title>
<link>${esc(abs(`${bp}/`))}</link>
<description>${esc(cfg.description)}</description>
<language>${esc(lang)}</language>
${items
  .slice(0, 40)
  .map((i) => `<item><title>${esc(i.title)}</title><link>${esc(abs(i.link))}</link><guid isPermaLink="true">${esc(abs(i.link))}</guid><pubDate>${new Date(i.published).toUTCString()}</pubDate><description>${esc(i.summary)}</description></item>`)
  .join("\n")}
</channel></rss>
`,
);

// latest.js: drop-in "latest" links for other pages of a website
write(
  "latest.js",
  `(function(){var el=document.getElementById("latest-posts");if(!el)return;var items=${JSON.stringify(
    items.slice(0, 5).map((i) => ({ t: i.title, u: i.link })),
  )};var ul=document.createElement("ul");items.forEach(function(i){var li=document.createElement("li"),a=document.createElement("a");a.href=i.u;a.textContent=i.t;li.appendChild(a);ul.appendChild(li);});el.appendChild(ul);var m=document.createElement("a");m.href=${JSON.stringify(`${bp}/`)};m.textContent="More stories";el.appendChild(m);})();\n`,
);

// styles (replace by creating content/style.css)
const customCss = path.join(root, "content", "style.css");
write(
  "style.css",
  fs.existsSync(customCss)
    ? fs.readFileSync(customCss, "utf8")
    : `*{box-sizing:border-box}
body{margin:0;background:#f0f0f0;color:#111;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}
a{color:inherit;text-decoration:none}
.visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.top{position:sticky;top:0;z-index:10;background:#fff;border-bottom:1px solid #e6e6e6}
.top-in{max-width:560px;margin:0 auto;padding:12px 16px;display:flex;justify-content:space-between;align-items:center}
.brand{font-weight:800;font-size:19px}.top nav a{margin-left:14px;font-weight:600;font-size:14px}
.chips{max-width:560px;margin:0 auto;display:flex;gap:8px;overflow-x:auto;padding:0 16px 12px;scrollbar-width:none}
.chips::-webkit-scrollbar{display:none}
.chip{flex:none;padding:8px 15px;border-radius:999px;background:#ececec;font-weight:600;font-size:14px}
.chip.on{background:#000;color:#fff}
main{max-width:560px;margin:0 auto;padding:16px}
.card{background:#fff;border-radius:36px;padding:12px 12px 20px;margin:0 0 24px}
.media{position:relative;border-radius:28px;overflow:hidden;aspect-ratio:5/4;background:#ddd}
.imglink{display:block;width:100%;height:100%}
.media img,.ph{width:100%;height:100%;object-fit:cover;display:block}
.media:after{content:"";position:absolute;inset:0;background:linear-gradient(to bottom,rgba(0,0,0,.45),transparent 38%,transparent 62%,rgba(0,0,0,.4));pointer-events:none}
.src{position:absolute;top:14px;left:14px;right:14px;z-index:2;display:flex;align-items:center;gap:8px;color:#fff;font-weight:600;text-shadow:0 1px 3px rgba(0,0,0,.6);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.src i{flex:none;width:28px;height:28px;border-radius:50%;background:#fff;color:#d11;display:grid;place-items:center;font-style:normal;font-weight:800;font-size:14px;text-shadow:none}
.pill{position:absolute;left:14px;bottom:14px;z-index:2;max-width:70%;background:rgba(55,55,55,.7);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);color:#fff;border-radius:999px;padding:10px 16px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.card h2{font-size:24px;line-height:1.25;margin:16px 8px 8px;font-weight:800}
.snip{margin:0 8px 6px;color:#555;font-size:15px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.meta{margin:0 8px 14px;color:#888;font-size:13px}
.actions{display:flex;justify-content:space-between;align-items:center;margin:6px 8px 0}
.btn{background:#000;color:#fff;font-weight:700;font-size:18px;padding:14px 28px;border-radius:999px}
.btn-inline{display:inline-block;background:#000;color:#fff!important;font-weight:700;padding:10px 20px;border-radius:999px;text-decoration:none!important}
.fav{width:48px;height:48px;border-radius:50%;border:0;background:#eee;display:grid;place-items:center;cursor:pointer;padding:0}
.fav svg{width:26px;height:26px;fill:none;stroke:#777;stroke-width:1.8}
.fav.on svg{fill:#e0245e;stroke:#e0245e}
.pager{display:flex;justify-content:space-between;align-items:center;margin:8px 0 32px}
.pager a{background:#000;color:#fff;border-radius:999px;padding:12px 22px;font-weight:700}.pg{color:#777;font-size:14px}
.empty{text-align:center;color:#777;padding:48px 0}
.article{background:#fff;border-radius:28px;padding:22px 20px;margin-bottom:24px}
.article h1{line-height:1.25;margin:.4em 0}.article h2,.article h3{margin-top:1.5em}
.article .meta{margin:0 0 14px}
.article figure{margin:0 0 18px}.article figure img,.article>img,.article a>img{width:100%;height:auto;border-radius:16px;display:block}
.article figcaption{color:#777;font-size:13px;margin-top:6px}
.article p a,.article li a{color:#0b5fff;text-decoration:underline}
.embed{aspect-ratio:16/9;margin:0 0 18px}.embed iframe{width:100%;height:100%;border:0;border-radius:16px;background:#000}
.article pre{background:#f5f5f5;padding:12px;overflow:auto;border-radius:8px}.article code{background:#f5f5f5;padding:2px 4px;border-radius:4px}
.article blockquote{margin:1em 0;padding-left:1em;border-left:4px solid #ddd;color:#555}
.credit{border-top:1px solid #eee;margin-top:28px;padding-top:6px;color:#777;font-size:13px;overflow-wrap:anywhere}.credit h2{font-size:15px;margin:12px 0 4px}
.related h2{margin:8px 8px 14px}
.crumbs{color:#777;font-size:14px}
.events{padding-left:1.1em}.events li{margin:.7em 0}.rel{color:#777;font-size:.9em}
.site-footer{max-width:560px;margin:0 auto;padding:8px 16px 32px;color:#888;font-size:13px;text-align:center}
`,
);

// images used by your own articles: anything in content/images is copied to blog/images
const imgs = path.join(root, "content", "images");
if (fs.existsSync(imgs)) fs.cpSync(imgs, path.join(outDir, "images"), { recursive: true });

// optional: root index.html that sends visitors to the blog (useful for GitHub Pages)
if (cfg.rootRedirect) {
  fs.writeFileSync(
    path.join(distDir, "index.html"),
    `<!doctype html>\n<html lang="${esc(lang)}"><head><meta charset="utf-8"><title>${esc(cfg.siteName)} Blog</title>\n<meta http-equiv="refresh" content="0; url=${esc(bp)}/">\n<link rel="canonical" href="${esc(abs(`${bp}/`))}"></head>\n<body><p><a href="${esc(bp)}/">Open the ${esc(cfg.siteName)} blog</a></p></body></html>\n`,
  );
  fs.writeFileSync(path.join(distDir, ".nojekyll"), "");
}

console.log(`Built ${items.length} card(s): ${stories.length} stories, ${posts.length} own articles, ${digests.length} daily pages, ${categories.length} categories (live at ${abs(`${bp}/`)})`);
