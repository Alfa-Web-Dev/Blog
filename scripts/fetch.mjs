// Collects fresh stories from free RSS/Atom feeds (no API keys, no paid services) and adds them
// to the growing database in data/items.json. Only the headline, a short snippet, the image link
// and the link back to the original article are stored, never the full article.
// Usage: node scripts/fetch.mjs
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = process.cwd();
const cfg = JSON.parse(fs.readFileSync(process.env.BLOG_CONFIG || path.join(root, "blog.config.json"), "utf8"));
const dbFile = process.env.ITEMS_FILE || path.join(root, "data", "items.json");
const maxItems = cfg.maxItems || 3000;
const maxAgeDays = cfg.maxAgeDays || 30;
const perFeed = cfg.itemsPerFeed || 15;

// ---------- tiny RSS / Atom parser ----------
const ent = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s) =>
  s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const c = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(c) && c > 0 ? String.fromCodePoint(c) : m;
    }
    return ent[e.toLowerCase()] ?? m;
  });

const raw = (block, name) => {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? m[1] : "";
};
// HTML of a tag: CDATA is already literal HTML, otherwise it is entity-encoded.
const htmlOf = (block, name) => {
  const r = raw(block, name);
  return /<!\[CDATA\[/.test(r) ? r.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1") : decode(r);
};
const plain = (html) => decode(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)["']`, "i"));
  return m ? decode(m[1]) : "";
};

function findImage(block, html) {
  for (const t of block.match(/<media:content\b[^>]*>/gi) || []) {
    const u = attr(t, "url");
    if (u && !/video|audio/i.test(t)) return u;
  }
  for (const t of block.match(/<media:thumbnail\b[^>]*>/gi) || []) {
    const u = attr(t, "url");
    if (u) return u;
  }
  for (const t of block.match(/<enclosure\b[^>]*>/gi) || []) {
    if (/type\s*=\s*["']image/i.test(t)) {
      const u = attr(t, "url");
      if (u) return u;
    }
  }
  const img = html.match(/<img\b[^>]*?\ssrc\s*=\s*["']([^"']+)["']/i);
  return img ? decode(img[1]) : "";
}

function snippet(text, n = 200) {
  if (text.length <= n) return text;
  const cut = text.slice(0, n);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 60)).replace(/[,;:.\-\s]+$/, "") + "…";
}

function parseFeed(xml) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks.map((b) => {
    const title = plain(htmlOf(b, "title"));
    let link = plain(htmlOf(b, "link"));
    if (!link) {
      const tags = b.match(/<link\b[^>]*>/gi) || [];
      const alt = tags.find((t) => /rel\s*=\s*["']alternate["']/i.test(t)) || tags.find((t) => !/rel\s*=/i.test(t)) || tags[0];
      link = alt ? attr(alt, "href") : "";
    }
    const html = htmlOf(b, "content:encoded") || htmlOf(b, "description") || htmlOf(b, "summary") || htmlOf(b, "content");
    const dateStr = plain(htmlOf(b, "pubDate") || htmlOf(b, "published") || htmlOf(b, "updated") || htmlOf(b, "dc:date"));
    let image = findImage(b, html);
    if (image.startsWith("//")) image = "https:" + image;
    image = image.replace(/^http:\/\//i, "https://");
    if (!/^https:\/\//i.test(image)) image = "";
    const t = Date.parse(dateStr);
    return {
      title,
      link,
      image,
      summary: snippet(plain(html)),
      published: new Date(Number.isFinite(t) ? t : Date.now()).toISOString(),
    };
  });
}

// ---------- main ----------
const db = fs.existsSync(dbFile) ? JSON.parse(fs.readFileSync(dbFile, "utf8")) : [];
const seen = new Set(db.map((i) => i.id));
const seenTitles = new Set(db.map((i) => i.title.toLowerCase()));
const idOf = (link) => crypto.createHash("sha1").update(link).digest("hex").slice(0, 12);
const cutoff = Date.now() - maxAgeDays * 86400000;

const results = await Promise.allSettled(
  (cfg.feeds || []).map(async (f) => {
    const res = await fetch(f.url, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; BlogFeedBot/1.0)", accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { f, items: parseFeed(await res.text()).slice(0, perFeed) };
  }),
);

let added = 0;
let okFeeds = 0;
results.forEach((r, i) => {
  const feed = cfg.feeds[i];
  if (r.status === "rejected") {
    console.warn(`FAILED  ${feed.name}: ${r.reason.message}`);
    return;
  }
  okFeeds++;
  let n = 0;
  for (const it of r.value.items) {
    if (!it.title || !/^https?:\/\//i.test(it.link)) continue;
    if (Date.parse(it.published) < cutoff) continue;
    const id = idOf(it.link);
    if (seen.has(id) || seenTitles.has(it.title.toLowerCase())) continue;
    seen.add(id);
    seenTitles.add(it.title.toLowerCase());
    db.push({ id, ...it, source: feed.name, category: feed.category || "News", added: new Date().toISOString() });
    n++;
  }
  added += n;
  console.log(`ok      ${feed.name}: ${r.value.items.length} read, ${n} new`);
});

db.sort((a, b) => b.published.localeCompare(a.published));
const kept = db.slice(0, maxItems);
fs.mkdirSync(path.dirname(dbFile), { recursive: true });
fs.writeFileSync(dbFile, JSON.stringify(kept, null, 1) + "\n");
console.log(`Added ${added} new item(s); database now has ${kept.length}. Feeds ok: ${okFeeds}/${(cfg.feeds || []).length}`);
if ((cfg.feeds || []).length && okFeeds === 0) {
  console.error("Every feed failed.");
  process.exit(1);
}
