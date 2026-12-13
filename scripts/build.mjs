// Builds plain HTML blog pages from content/posts/*.md into ./blog/
// No dependencies. Usage: node scripts/build.mjs   (or: npm run build)
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const cfg = JSON.parse(fs.readFileSync(path.join(root, "blog.config.json"), "utf8"));
const siteUrl = cfg.siteUrl.replace(/\/+$/, "");
const trimSlashes = (v) => String(v || "").replace(/^\/+|\/+$/g, "");
// basePath: use when the whole site lives in a sub-folder (e.g. GitHub Pages project site: "/Blog")
const base = trimSlashes(cfg.basePath) ? "/" + trimSlashes(cfg.basePath) : "";
const bp = base + (trimSlashes(cfg.blogPath) ? "/" + trimSlashes(cfg.blogPath) : "");
const lang = cfg.language || "en";
const outDir = path.join(root, "blog");

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// ---------- front matter ----------
function parseFront(raw) {
  raw = raw.replace(/\r\n/g, "\n");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: raw };
  const data = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i < 1) continue;
    data[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
  return { data, body: m[2] };
}

// ---------- tiny markdown ----------
function inline(text) {
  const codes = [];
  let t = esc(text).replace(/`([^`]+)`/g, (_, c) => {
    codes.push(c);
    return `\u0000${codes.length - 1}\u0000`;
  });
  const safe = (u) => (/^\s*javascript:/i.test(u) ? "#" : /^\/(?!\/)/.test(u) && !u.startsWith(base + "/") ? base + u : u);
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
      const n = h[1].length;
      out.push(`<h${n} id="${slugify(h[2])}">${inline(h[2])}</h${n}>`);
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

// ---------- load posts ----------
const postsDir = path.join(root, "content", "posts");
const today = new Date().toISOString().slice(0, 10);
const posts = fs.existsSync(postsDir)
  ? fs
      .readdirSync(postsDir)
      .filter((f) => f.endsWith(".md"))
      .map((f) => {
        const { data, body } = parseFront(fs.readFileSync(path.join(postsDir, f), "utf8"));
        const slug = slugify(f.replace(/\.md$/, ""));
        if (!data.title || !data.description || !data.date) {
          console.warn(`skipped ${f}: needs title, description and date in front matter`);
          return null;
        }
        if (data.date > today) {
          console.log(`scheduled ${f}: hidden until ${data.date}`);
          return null;
        }
        return {
          slug,
          title: data.title,
          description: data.description,
          date: data.date,
          updated: data.updated || data.date,
          author: data.author || cfg.author || cfg.siteName,
          image: data.image || "",
          tags: (data.tags || "").replace(/[\[\]"']/g, "").split(",").map((t) => t.trim()).filter(Boolean),
          html: markdown(body),
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.date.localeCompare(a.date))
  : [];

// ---------- templates ----------
const abs = (p) => `${siteUrl}${p}`;
const blogHome = `${bp}/`;
const nav = (cfg.nav || []).map((n) => `<a href="${esc(/^\/(?!\/)/.test(n.url) ? base + n.url : n.url)}">${esc(n.label)}</a>`).join("");

function page({ title, description, path: p, body, ld, type = "website", image }) {
  const url = abs(p);
  return `<!doctype html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<link rel="alternate" type="application/rss+xml" title="${esc(cfg.siteName)} Blog" href="${esc(abs(bp + "/rss.xml"))}">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:site_name" content="${esc(cfg.siteName)}">
${image ? `<meta property="og:image" content="${esc(image)}">\n` : ""}<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
<link rel="stylesheet" href="${bp}/style.css">
</head>
<body>
<header class="site-header"><a class="brand" href="${base}/">${esc(cfg.siteName)}</a><nav>${nav}</nav></header>
<main>
${body}
</main>
<footer class="site-footer">&copy; ${new Date().getFullYear()} ${esc(cfg.siteName)}</footer>
</body>
</html>
`;
}

const crumbs = (items) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it[0], item: it[1] })),
});
const publisher = {
  "@type": "Organization",
  name: cfg.siteName,
  url: siteUrl,
  ...(cfg.logo ? { logo: { "@type": "ImageObject", url: cfg.logo } } : {}),
};

// ---------- write output ----------
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const write = (rel, content) => {
  const f = path.join(outDir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
};

// index
write(
  "index.html",
  page({
    title: `Blog | ${cfg.siteName}`,
    description: cfg.description,
    path: blogHome,
    ld: [
      { "@context": "https://schema.org", "@type": "Blog", name: `${cfg.siteName} Blog`, description: cfg.description, url: abs(blogHome), inLanguage: lang, publisher },
      crumbs([["Home", abs(base + "/")], ["Blog", abs(blogHome)]]),
    ],
    body: `<h1>${esc(cfg.siteName)} Blog</h1>
<p class="lead">${esc(cfg.description)}</p>
${posts.length ? "" : "<p>No posts yet.</p>"}
${posts
  .map(
    (p) => `<article class="card"><h2><a href="${bp}/${p.slug}/">${esc(p.title)}</a></h2><p class="meta"><time datetime="${p.date}">${p.date}</time></p><p>${esc(p.description)}</p></article>`,
  )
  .join("\n")}`,
  }),
);

// posts
for (const p of posts) {
  const url = `${bp}/${p.slug}/`;
  const related = posts
    .filter((o) => o.slug !== p.slug)
    .map((o) => ({ o, s: o.tags.filter((t) => p.tags.includes(t)).length }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 3)
    .map((x) => x.o);
  write(
    `${p.slug}/index.html`,
    page({
      title: `${p.title} | ${cfg.siteName}`,
      description: p.description,
      path: url,
      type: "article",
      image: p.image,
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
          ...(p.image ? { image: [p.image] } : {}),
          keywords: p.tags.join(", "),
          author: { "@type": "Person", name: p.author },
          publisher,
        },
        crumbs([["Home", abs(base + "/")], ["Blog", abs(blogHome)], [p.title, abs(url)]]),
      ],
      body: `<nav class="crumbs" aria-label="Breadcrumb"><a href="${base}/">Home</a> › <a href="${blogHome}">Blog</a></nav>
<article>
<h1>${esc(p.title)}</h1>
<p class="meta">By ${esc(p.author)} · <time datetime="${p.date}">${p.date}</time>${p.updated !== p.date ? ` · Updated <time datetime="${p.updated}">${p.updated}</time>` : ""}</p>
${p.html}
</article>
${related.length ? `<aside class="related"><h2>Related posts</h2><ul>${related.map((r) => `<li><a href="${bp}/${r.slug}/">${esc(r.title)}</a></li>`).join("")}</ul></aside>` : ""}`,
    }),
  );
}

// sitemap
const latest = posts[0]?.updated || today;
write(
  "sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${esc(abs(blogHome))}</loc><lastmod>${latest}</lastmod></url>
${posts.map((p) => `<url><loc>${esc(abs(`${bp}/${p.slug}/`))}</loc><lastmod>${p.updated}</lastmod></url>`).join("\n")}
</urlset>
`,
);

// rss
write(
  "rss.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${esc(cfg.siteName)} Blog</title>
<link>${esc(abs(blogHome))}</link>
<description>${esc(cfg.description)}</description>
<language>${esc(lang)}</language>
${posts
  .slice(0, 30)
  .map(
    (p) => `<item><title>${esc(p.title)}</title><link>${esc(abs(`${bp}/${p.slug}/`))}</link><guid isPermaLink="true">${esc(abs(`${bp}/${p.slug}/`))}</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate><description>${esc(p.description)}</description></item>`,
  )
  .join("\n")}
</channel></rss>
`,
);

// latest-posts widget for other pages of the website
write(
  "latest.js",
  `(function(){var el=document.getElementById("latest-posts");if(!el)return;var items=${JSON.stringify(
    posts.slice(0, 5).map((p) => ({ t: p.title, u: `${bp}/${p.slug}/` })),
  )};var ul=document.createElement("ul");items.forEach(function(i){var li=document.createElement("li"),a=document.createElement("a");a.href=i.u;a.textContent=i.t;li.appendChild(a);ul.appendChild(li);});el.appendChild(ul);})();\n`,
);

// styles (edit blog/style.css after build, or content/style.css to override the default)
const customCss = path.join(root, "content", "style.css");
write(
  "style.css",
  fs.existsSync(customCss)
    ? fs.readFileSync(customCss, "utf8")
    : `*{box-sizing:border-box}body{margin:0;font:17px/1.7 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1a1a1a;background:#fff}
.site-header,.site-footer{max-width:760px;margin:0 auto;padding:16px}
.site-header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #eee}
.site-header nav a{margin-left:16px}.brand{font-weight:700;text-decoration:none;color:inherit}
main{max-width:760px;margin:0 auto;padding:16px}
a{color:#0b5fff}h1{line-height:1.25}h2,h3{margin-top:1.6em}
img{max-width:100%;height:auto}pre{background:#f5f5f5;padding:12px;overflow:auto;border-radius:6px}
code{background:#f5f5f5;padding:2px 4px;border-radius:4px}pre code{padding:0;background:none}
blockquote{margin:1em 0;padding-left:1em;border-left:4px solid #ddd;color:#555}
.meta,.crumbs,.site-footer{color:#666;font-size:.9em}.lead{font-size:1.1em;color:#444}
.card{padding:16px 0;border-bottom:1px solid #eee}.card h2{margin:0 0 4px}.card h2 a{text-decoration:none}
`,
);

// images: anything in content/images is copied to blog/images
const imgs = path.join(root, "content", "images");
if (fs.existsSync(imgs)) fs.cpSync(imgs, path.join(outDir, "images"), { recursive: true });

// optional: root index.html that sends visitors to the blog (useful for GitHub Pages)
if (cfg.rootRedirect) {
  fs.writeFileSync(
    path.join(root, "index.html"),
    `<!doctype html>\n<html lang="${esc(lang)}"><head><meta charset="utf-8"><title>${esc(cfg.siteName)} Blog</title>\n<meta http-equiv="refresh" content="0; url=${esc(blogHome)}">\n<link rel="canonical" href="${esc(abs(blogHome))}"></head>\n<body><p><a href="${esc(blogHome)}">Open the ${esc(cfg.siteName)} blog</a></p></body></html>\n`,
  );
  fs.writeFileSync(path.join(root, ".nojekyll"), "");
}

console.log(`Built ${posts.length} post(s) into ./blog  (live at ${abs(blogHome)})`);
