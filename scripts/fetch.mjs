// Collects FULL stories from free sources whose text may be reused, and saves their images on
// our own site, so every card opens a page on this website and every card has its own image.
//   - Wikipedia (featured + most-read articles, CC BY-SA 4.0)      - Wikinews (CC BY 2.5)
//   - NASA Astronomy Picture of the Day, NASA Image Library        - NASA news feed (RSS)
//   - Internet Archive videos (played in-page with the Archive's embed player)
// Output: data/items.json (database), data/img/ (images), data/daily/ (daily "Today in History").
// Optional free key: NASA_API_KEY (https://api.nasa.gov). Usage: node scripts/fetch.mjs
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = process.cwd();
const cfg = JSON.parse(fs.readFileSync(process.env.BLOG_CONFIG || path.join(root, "blog.config.json"), "utf8"));
const src = cfg.sources || {};
const dbFile = process.env.ITEMS_FILE || path.join(root, "data", "items.json");
const dailyDir = process.env.DAILY_DIR || path.join(root, "data", "daily");
const imgDir = process.env.IMG_DIR || path.join(root, "data", "img");
const maxItems = cfg.maxItems || 400;
const ALLOW_HTTP = process.env.ALLOW_HTTP === "1"; // only for local tests

const UA = "BlogFeedBot/1.0 (https://github.com/Alfa-Web-Dev/Blog; free educational blog)";
const WIKI = process.env.WIKI_BASE || "https://en.wikipedia.org";
const WIKINEWS = process.env.WIKINEWS_BASE || "https://en.wikinews.org";
const NASA = process.env.NASA_API_BASE || "https://api.nasa.gov";
const NASA_IMG = process.env.NASA_IMAGES_BASE || "https://images-api.nasa.gov";
const IA = process.env.IA_BASE || "https://archive.org";

const nowIso = new Date().toISOString();
const dayOfYear = Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 86400000);

// ---------- helpers ----------
const headers = { "user-agent": UA, accept: "*/*" };
async function getJson(url) {
  const res = await fetch(url, { headers: { ...headers, accept: "application/json" }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.split("?")[0]}`);
  return res.json();
}
async function getText(url) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.split("?")[0]}`);
  return res.text();
}
const ent = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s) =>
  String(s).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const c = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(c) && c > 0 ? String.fromCodePoint(c) : m;
    }
    return ent[e.toLowerCase()] ?? m;
  });
const plain = (v) =>
  decode(String(Array.isArray(v) ? v[0] ?? "" : v ?? "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .trim();
const snippet = (text, n = 200) => {
  if (text.length <= n) return text;
  const cut = text.slice(0, n);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 60)).replace(/[,;:.\-\s]+$/, "") + "…";
};
const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const secure = (u) => {
  u = String(u || "");
  if (u.startsWith("//")) u = "https:" + u;
  if (!ALLOW_HTTP) u = u.replace(/^http:\/\//i, "https://");
  return (ALLOW_HTTP ? /^https?:\/\//i : /^https:\/\//i).test(u) ? u : "";
};
const idOf = (link) => crypto.createHash("sha1").update(link).digest("hex").slice(0, 12);
const wikiUrl = (host, title) => `https://${host}/wiki/${encodeURIComponent(String(title).replace(/ /g, "_"))}`;

// Text format used for story bodies: paragraphs separated by a blank line, "## " for headings.
const STOP_SECTIONS = /^(references|external links|see also|further reading|notes|sources|bibliography|citations|related news|related articles|footnotes|gallery)$/i;
function cleanWiki(text, limit = 7000) {
  const out = [];
  let len = 0;
  for (const line of String(text).replace(/\r/g, "").split("\n")) {
    const l = line.trim();
    if (!l) continue;
    const h = l.match(/^=+\s*(.+?)\s*=+$/);
    if (h) {
      if (STOP_SECTIONS.test(h[1].trim())) break;
      out.push("## " + h[1].trim());
      continue;
    }
    if (/^(Have an opinion on this story|Share this|Retrieved from)/i.test(l)) continue;
    if (len + l.length > limit && out.some((x) => !x.startsWith("## "))) break;
    out.push(l);
    len += l.length;
  }
  while (out.length && out[out.length - 1].startsWith("## ")) out.pop();
  return out.join("\n\n");
}

function htmlToText(html, limit = 7000) {
  let t = String(html)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<(script|style|iframe|noscript|form|figure|table|svg)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_, x) => `\n\n## ${x}\n\n`)
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/(p|div|ul|ol|blockquote)>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n");
  t = decode(t.replace(/<[^>]*>/g, " "));
  const blocks = t
    .split(/\n{2,}/)
    .map((b) => b.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n"))
    .filter((b) => b && !/^(The post .* appeared first on|Read more|Share this)/i.test(b));
  const out = [];
  let len = 0;
  for (const b of blocks) {
    if (len + b.length > limit && out.some((x) => !x.startsWith("## "))) break;
    out.push(b);
    len += b.length;
  }
  while (out.length && out[out.length - 1].startsWith("## ")) out.pop();
  return out.join("\n\n");
}

// ---------- images are downloaded and hosted by us ----------
fs.mkdirSync(imgDir, { recursive: true });
async function saveImage(url, id, maxBytes) {
  url = secure(url);
  if (!url) return "";
  const existing = fs.readdirSync(imgDir).find((f) => f.startsWith(id + "."));
  if (existing) return existing;
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
    if (!res.ok) return "";
    const type = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const ext = { "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" }[type];
    if (!ext) return "";
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 500 || buf.length > maxBytes) return "";
    fs.writeFileSync(path.join(imgDir, `${id}.${ext}`), buf);
    return `${id}.${ext}`;
  } catch {
    return "";
  }
}

// ---------- database ----------
const db = (fs.existsSync(dbFile) ? JSON.parse(fs.readFileSync(dbFile, "utf8")) : []).filter((i) => i.slug && i.image);
const seen = new Set(db.map((i) => i.id));
const seenTitles = new Set(db.map((i) => i.title.toLowerCase()));
let added = 0;

async function add(it) {
  if (!it.title || !/^https?:\/\//i.test(it.link)) return false;
  const id = idOf(it.link);
  if (seen.has(id) || seenTitles.has(it.title.toLowerCase())) return false;
  const body = it.body || "";
  if (!it.embed && body.length < (it.minBody ?? 200)) return false;
  const image = await saveImage(it.imageUrl, id, it.maxImage || 300000);
  if (!image) return false;
  seen.add(id);
  seenTitles.add(it.title.toLowerCase());
  const firstPara = body.split("\n\n").find((b) => b && !b.startsWith("## ")) || "";
  db.push({
    id,
    slug: `${slugify(it.title).slice(0, 60)}-${id.slice(0, 6)}`,
    title: it.title,
    link: it.link,
    summary: snippet(plain(it.summary || firstPara)),
    body,
    image,
    imageCredit: it.imageCredit || "",
    source: it.source,
    category: it.category,
    published: it.published || nowIso,
    credit: it.credit || "",
    license: it.license || "",
    embed: it.embed || "",
    added: nowIso,
  });
  added++;
  return true;
}

const digest = {};
const CC_BY_SA = { name: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/" };
const commonsOnly = (u) => (/\/wikipedia\/commons\//.test(u || "") ? u : ""); // free-licensed files only

async function wikiText(base, title) {
  const j = await getJson(
    `${base}/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=wiki&redirects=1&titles=${encodeURIComponent(title)}&format=json&formatversion=2`,
  );
  return cleanWiki(j.query?.pages?.[0]?.extract || "");
}

// ---------- Wikipedia ----------
async function wikipedia() {
  const w = typeof src.wikipedia === "object" ? src.wikipedia : {};
  let data, date;
  for (const back of [0, 1]) {
    const d = new Date(Date.now() - back * 86400000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    try {
      data = await getJson(`${WIKI}/api/rest_v1/feed/featured/${y}/${m}/${dd}`);
      date = `${y}-${m}-${dd}`;
      break;
    } catch (e) {
      if (back === 1) throw e;
    }
  }
  digest.date = date;

  const evs = (data.onthisday || []).filter((e) => e.text && e.year && (e.pages || []).length).sort((a, b) => a.year - b.year);
  const step = Math.max(1, Math.floor(evs.length / 10));
  digest.events = evs
    .filter((_, i) => i % step === 0)
    .slice(0, 10)
    .map((e) => ({
      year: e.year,
      text: plain(e.text),
      pages: e.pages.slice(0, 2).map((p) => plain(p.titles?.normalized || p.title || "")).filter(Boolean),
    }));

  const jobs = [];
  if (data.tfa && w.featured !== false) jobs.push({ a: data.tfa, category: "Wikipedia", featured: true });
  const skip = /^(Main_Page|Special:|Wikipedia:|Portal:|Help:|File:|Category:|Template:|Talk:)/;
  for (const a of (data.mostread?.articles || []).filter((x) => x.title && !skip.test(x.title)).slice(0, w.mostRead ?? 5)) {
    jobs.push({ a, category: "Trending" });
  }
  let n = 0;
  for (const { a, category, featured } of jobs) {
    const title = plain(a.titles?.normalized || a.normalizedtitle || String(a.title).replace(/_/g, " "));
    const url = secure(a.content_urls?.desktop?.page) || wikiUrl("en.wikipedia.org", title);
    if (featured) digest.featured = { title, description: plain(a.description || ""), url };
    try {
      const body = await wikiText(WIKI, title);
      const ok = await add({
        title,
        link: url,
        imageUrl: commonsOnly(a.thumbnail?.source),
        imageCredit: `Image: Wikimedia Commons (free licence). Author and licence details: ${url}`,
        body,
        source: "Wikipedia",
        category,
        published: `${date}T00:00:00.000Z`,
        license: CC_BY_SA.name,
        credit: `Text: the Wikipedia article "${title}" by Wikipedia contributors, ${url}. Licensed under ${CC_BY_SA.name} (${CC_BY_SA.url}). The text was shortened and reformatted.`,
      });
      if (ok) n++;
    } catch (e) {
      console.warn(`        Wikipedia "${title}": ${e.message}`);
    }
  }
  console.log(`        Wikipedia: ${n} new`);
}

// ---------- Wikinews ----------
async function wikinews() {
  const want = typeof src.wikinews === "number" ? src.wikinews : 5;
  const list = await getJson(
    `${WIKINEWS}/w/api.php?action=query&list=categorymembers&cmtitle=Category:Published&cmtype=page&cmsort=timestamp&cmdir=desc&cmprop=title%7Ctimestamp&cmlimit=${want * 3}&format=json&formatversion=2`,
  );
  let n = 0;
  for (const m of list.query?.categorymembers || []) {
    if (n >= want) break;
    const link = wikiUrl("en.wikinews.org", m.title);
    if (seen.has(idOf(link))) continue;
    try {
      const j = await getJson(
        `${WIKINEWS}/w/api.php?action=query&prop=extracts%7Cpageimages&explaintext=1&exsectionformat=wiki&piprop=thumbnail&pithumbsize=500&redirects=1&titles=${encodeURIComponent(m.title)}&format=json&formatversion=2`,
      );
      const p = j.query?.pages?.[0];
      if (!p?.extract) continue;
      const ok = await add({
        title: plain(m.title),
        link,
        imageUrl: commonsOnly(p.thumbnail?.source),
        imageCredit: `Image: Wikimedia Commons (free licence). Author and licence details: ${link}`,
        body: cleanWiki(p.extract),
        source: "Wikinews",
        category: "News",
        published: m.timestamp,
        license: "CC BY 2.5",
        credit: `Text: the Wikinews article "${plain(m.title)}" by Wikinews contributors, ${link}. Licensed under CC BY 2.5 (https://creativecommons.org/licenses/by/2.5/). The text was reformatted.`,
      });
      if (ok) n++;
    } catch (e) {
      console.warn(`        Wikinews "${m.title}": ${e.message}`);
    }
  }
  console.log(`        Wikinews: ${n} new`);
}

// ---------- NASA ----------
async function apod() {
  const key = process.env.NASA_API_KEY || "DEMO_KEY";
  const j = await getJson(`${NASA}/planetary/apod?api_key=${encodeURIComponent(key)}&thumbs=true`);
  const url = `https://apod.nasa.gov/apod/ap${String(j.date).replace(/-/g, "").slice(2)}.html`;
  if (j.copyright || j.media_type !== "image") {
    console.log("        APOD skipped (copyrighted by a photographer, or a video)");
    return;
  }
  digest.apod = { title: plain(j.title), date: j.date, url };
  const ok = await add({
    title: plain(j.title),
    link: url,
    imageUrl: j.url,
    imageCredit: "Image: NASA",
    body: plain(j.explanation || ""),
    maxImage: 700000,
    source: "NASA",
    category: "Space",
    published: `${j.date}T00:00:00.000Z`,
    license: "NASA media guidelines",
    credit: `Image and text: NASA Astronomy Picture of the Day, ${url}. NASA content is generally not subject to copyright; see https://www.nasa.gov/nasa-brand-center/images-and-media/.`,
  });
  console.log(`        NASA APOD: ${ok ? 1 : 0} new`);
}

async function nasaImages() {
  const topics = Array.isArray(src.nasaImages) && src.nasaImages.length ? src.nasaImages : ["nebula"];
  const q = topics[dayOfYear % topics.length];
  const page = 1 + (Math.floor(dayOfYear / topics.length) % 5);
  const limit = src.nasaImagesPerRun || 4;
  const j = await getJson(`${NASA_IMG}/search?q=${encodeURIComponent(q)}&media_type=image&page_size=30&page=${page}`);
  let n = 0;
  for (const item of j.collection?.items || []) {
    if (n >= limit) break;
    const d = item.data?.[0];
    if (!d?.nasa_id) continue;
    const thumb = (item.links || []).find((l) => l.render === "image")?.href || item.links?.[0]?.href;
    const link = `https://images.nasa.gov/details/${encodeURIComponent(d.nasa_id)}`;
    const by = plain(d.photographer || d.secondary_creator || d.center || "NASA");
    const t = Date.parse(d.date_created);
    if (
      await add({
        title: plain(d.title),
        link,
        imageUrl: thumb,
        imageCredit: `Image: ${by}, NASA`,
        body: plain(d.description || ""),
        minBody: 150,
        source: "NASA",
        category: "Space",
        published: Number.isFinite(t) && t > Date.now() - 400 * 86400000 ? new Date(t).toISOString() : nowIso,
        license: "NASA media guidelines",
        credit: `Image and text: ${by} / NASA, NASA Image and Video Library item ${d.nasa_id}, ${link}. NASA content is generally not subject to copyright; see https://www.nasa.gov/nasa-brand-center/images-and-media/.`,
      })
    )
      n++;
  }
  console.log(`        NASA Image Library "${q}": ${n} new`);
}

// ---------- NASA news (RSS with full text) ----------
function parseFeed(xml) {
  const raw = (b, name) => (b.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i")) || [])[1] || "";
  const html = (b, name) => {
    const r = raw(b, name);
    return /<!\[CDATA\[/.test(r) ? r.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1") : decode(r);
  };
  const attr = (tag, name) => decode((tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)["']`, "i")) || [])[1] || "");
  return (xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || []).map((b) => {
    const content = html(b, "content:encoded") || html(b, "content") || html(b, "description") || html(b, "summary");
    let image = "";
    for (const t of b.match(/<(media:content|media:thumbnail|enclosure)\b[^>]*>/gi) || []) {
      if (/video|audio/i.test(t)) continue;
      const u = attr(t, "url");
      if (u) { image = u; break; }
    }
    if (!image) image = decode((content.match(/<img\b[^>]*?\ssrc\s*=\s*["']([^"']+)["']/i) || [])[1] || "");
    const dateStr = plain(html(b, "pubDate") || html(b, "published") || html(b, "updated"));
    const t = Date.parse(dateStr);
    return {
      title: plain(html(b, "title")),
      link: plain(html(b, "link")) || attr((b.match(/<link\b[^>]*>/i) || [""])[0], "href"),
      content,
      image,
      published: new Date(Number.isFinite(t) ? t : Date.now()).toISOString(),
    };
  });
}

async function feed(f) {
  const items = parseFeed(await getText(f.url)).slice(0, f.limit || 8);
  let n = 0;
  for (const it of items) {
    if (!/^https?:\/\//i.test(it.link)) continue;
    if (seen.has(idOf(it.link))) continue;
    if (
      await add({
        title: it.title,
        link: it.link,
        imageUrl: it.image,
        imageCredit: `Image: ${f.name}`,
        body: htmlToText(it.content),
        source: f.name,
        category: f.category || "News",
        published: it.published,
        license: f.license?.name || "",
        credit: `Text and image: ${f.name}, ${it.link}. ${f.license?.text || ""}`.trim(),
      })
    )
      n++;
  }
  console.log(`        ${f.name} feed: ${n} new`);
}

// ---------- Internet Archive (played in-page with the Archive's embed player) ----------
async function archive(entry) {
  const rows = entry.rows || 6;
  const j = await getJson(
    `${IA}/advancedsearch.php?q=${encodeURIComponent(entry.query)}&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=description&fl%5B%5D=publicdate&sort%5B%5D=publicdate+desc&rows=${rows}&page=1&output=json`,
  );
  let n = 0;
  for (const d of j.response?.docs || []) {
    if (!d.identifier || !/^[\w.\-]+$/.test(d.identifier)) continue;
    const link = `https://archive.org/details/${d.identifier}`;
    const t = Date.parse(d.publicdate);
    if (
      await add({
        title: plain(d.title),
        link,
        imageUrl: `${IA}/services/img/${d.identifier}`,
        imageCredit: "Thumbnail: Internet Archive",
        body: plain(d.description || ""),
        embed: d.identifier,
        source: "Internet Archive",
        category: entry.category || "Archive",
        published: Number.isFinite(t) ? new Date(t).toISOString() : nowIso,
        license: "Internet Archive item",
        credit: `Video: Internet Archive item "${d.identifier}", ${link}. Rights and licence details are listed on the item page. This collection is mostly public-domain material.`,
      })
    )
      n++;
  }
  console.log(`        Internet Archive "${entry.query.slice(0, 40)}": ${n} new`);
}

// ---------- run ----------
const jobs = [];
if (src.wikipedia) jobs.push(["Wikipedia", wikipedia]);
if (src.wikinews) jobs.push(["Wikinews", wikinews]);
if (src.nasaApod) jobs.push(["NASA APOD", apod]);
if (Array.isArray(src.nasaImages)) jobs.push(["NASA Images", nasaImages]);
for (const f of cfg.feeds || []) if (f.republish) jobs.push([f.name, () => feed(f)]);
for (const e of src.internetArchive || []) jobs.push(["Internet Archive", () => archive(e)]);

let ok = 0;
for (const [name, fn] of jobs) {
  try {
    await fn();
    ok++;
    console.log(`ok      ${name}`);
  } catch (e) {
    console.warn(`FAILED  ${name}: ${e.message}`);
  }
}

// ---------- save ----------
db.sort((a, b) => b.published.localeCompare(a.published));
const kept = db.slice(0, maxItems);
fs.mkdirSync(path.dirname(dbFile), { recursive: true });
fs.writeFileSync(dbFile, JSON.stringify(kept, null, 1) + "\n");
const used = new Set(kept.map((i) => i.image));
for (const f of fs.readdirSync(imgDir)) if (!used.has(f)) fs.unlinkSync(path.join(imgDir, f)); // keep the repo small

if (digest.featured || digest.events?.length || digest.apod) {
  const date = digest.date || new Date().toISOString().slice(0, 10);
  fs.mkdirSync(dailyDir, { recursive: true });
  const file = path.join(dailyDir, `${date}.json`);
  let old = {};
  try {
    old = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {}
  fs.writeFileSync(file, JSON.stringify({ ...old, ...digest, date }, null, 1) + "\n");
  console.log(`Saved daily digest ${date}`);
}
console.log(`Added ${added} new story(ies); database now has ${kept.length}. Sources ok: ${ok}/${jobs.length}`);
if (jobs.length && ok === 0) {
  console.error("Every source failed.");
  process.exit(1);
}
