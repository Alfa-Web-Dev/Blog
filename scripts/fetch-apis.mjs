// Collects content from free public APIs (no paid AI):
//   - Wikipedia (featured article + "on this day"; text is CC BY-SA 4.0, we credit and link it)
//   - NASA Astronomy Picture of the Day + NASA Image Library
//   - Internet Archive newest uploads
// Cards go into data/items.json (linking to the original page); the day's Wikipedia + NASA facts
// are saved to data/daily/YYYY-MM-DD.json, which build.mjs turns into a "Today in History" page.
// Optional free key: set NASA_API_KEY (get one at https://api.nasa.gov). Defaults to DEMO_KEY.
// Usage: node scripts/fetch-apis.mjs
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = process.cwd();
const cfg = JSON.parse(fs.readFileSync(process.env.BLOG_CONFIG || path.join(root, "blog.config.json"), "utf8"));
const src = cfg.sources || {};
const dbFile = process.env.ITEMS_FILE || path.join(root, "data", "items.json");
const dailyDir = process.env.DAILY_DIR || path.join(root, "data", "daily");
const maxItems = cfg.maxItems || 3000;

const UA = "BlogFeedBot/1.0 (https://github.com/Alfa-Web-Dev/Blog; free educational blog)";
const WIKI = process.env.WIKI_BASE || "https://en.wikipedia.org";
const NASA = process.env.NASA_API_BASE || "https://api.nasa.gov";
const NASA_IMG = process.env.NASA_IMAGES_BASE || "https://images-api.nasa.gov";
const IA = process.env.IA_BASE || "https://archive.org";

const nowIso = new Date().toISOString();
const dayOfYear = Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 86400000);

async function getJson(url) {
  const res = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.split("?")[0]}`);
  return res.json();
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
const plain = (v) => decode(String(Array.isArray(v) ? v[0] ?? "" : v ?? "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
const snippet = (text, n = 200) => {
  if (text.length <= n) return text;
  const cut = text.slice(0, n);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 60)).replace(/[,;:.\-\s]+$/, "") + "…";
};
const https = (u) => {
  u = String(u || "");
  if (u.startsWith("//")) u = "https:" + u;
  u = u.replace(/^http:\/\//i, "https://");
  return /^https:\/\//i.test(u) ? u : "";
};

// ---------- database ----------
const db = fs.existsSync(dbFile) ? JSON.parse(fs.readFileSync(dbFile, "utf8")) : [];
const seen = new Set(db.map((i) => i.id));
const seenTitles = new Set(db.map((i) => i.title.toLowerCase()));
const idOf = (link) => crypto.createHash("sha1").update(link).digest("hex").slice(0, 12);
let added = 0;
function add(it) {
  if (!it.title || !/^https?:\/\//i.test(it.link)) return false;
  const id = idOf(it.link);
  if (seen.has(id) || seenTitles.has(it.title.toLowerCase())) return false;
  seen.add(id);
  seenTitles.add(it.title.toLowerCase());
  db.push({
    id,
    title: it.title,
    link: it.link,
    image: https(it.image),
    summary: snippet(it.summary || ""),
    published: it.published || nowIso,
    source: it.source,
    category: it.category,
    added: nowIso,
  });
  added++;
  return true;
}

// ---------- the day's digest (written to data/daily) ----------
const digest = {};

async function wikipedia() {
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
  const t = data.tfa;
  if (t) {
    digest.featured = {
      title: plain(t.titles?.normalized || t.displaytitle || t.title || ""),
      description: plain(t.description || ""),
      extract: plain(t.extract || ""),
      image: https(t.thumbnail?.source),
      url: https(t.content_urls?.desktop?.page),
    };
    const f = digest.featured;
    add({ title: f.title, link: f.url, image: f.image, summary: f.extract, source: "Wikipedia", category: "Wikipedia", published: `${date}T00:00:00.000Z` });
  }
  const evs = (data.onthisday || [])
    .filter((e) => e.text && e.year && (e.pages || []).length)
    .sort((a, b) => a.year - b.year);
  const step = Math.max(1, Math.floor(evs.length / 10));
  digest.events = evs
    .filter((_, i) => i % step === 0)
    .slice(0, 10)
    .map((e) => ({
      year: e.year,
      text: plain(e.text),
      pages: e.pages
        .slice(0, 2)
        .map((p) => ({ title: plain(p.titles?.normalized || p.title || ""), url: https(p.content_urls?.desktop?.page) }))
        .filter((p) => p.url && p.title),
    }));
}

async function apod() {
  const key = process.env.NASA_API_KEY || "DEMO_KEY";
  const j = await getJson(`${NASA}/planetary/apod?api_key=${encodeURIComponent(key)}&thumbs=true`);
  const image = https(j.media_type === "image" ? j.url : j.thumbnail_url);
  const url = `https://apod.nasa.gov/apod/ap${String(j.date).replace(/-/g, "").slice(2)}.html`;
  digest.apod = {
    title: plain(j.title),
    date: j.date,
    image,
    explanation: plain(j.explanation || ""),
    copyright: plain(j.copyright || ""),
    isVideo: j.media_type !== "image",
    url,
  };
  add({ title: digest.apod.title, link: url, image, summary: digest.apod.explanation, source: "NASA APOD", category: "Space", published: `${j.date}T00:00:00.000Z` });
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
    if (add({ title: plain(d.title), link: `https://images.nasa.gov/details/${encodeURIComponent(d.nasa_id)}`, image: thumb, summary: plain(d.description || ""), source: "NASA Image Library", category: "Space" })) n++;
  }
  console.log(`        NASA Image Library "${q}": ${n} new`);
}

async function archive(entry) {
  const rows = entry.rows || 8;
  const url = `${IA}/advancedsearch.php?q=${encodeURIComponent(entry.query)}&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=description&fl%5B%5D=publicdate&sort%5B%5D=publicdate+desc&rows=${rows}&page=1&output=json`;
  const j = await getJson(url);
  let n = 0;
  for (const d of j.response?.docs || []) {
    if (!d.identifier || !/^[\w.\-]+$/.test(d.identifier)) continue;
    const t = Date.parse(d.publicdate);
    if (add({ title: plain(d.title), link: `https://archive.org/details/${d.identifier}`, image: `https://archive.org/services/img/${d.identifier}`, summary: plain(d.description || ""), source: "Internet Archive", category: entry.category || "Archive", published: Number.isFinite(t) ? new Date(t).toISOString() : nowIso })) n++;
  }
  console.log(`        Internet Archive "${entry.query.slice(0, 40)}": ${n} new`);
}

const jobs = [];
if (src.wikipedia) jobs.push(["Wikipedia", wikipedia]);
if (src.nasaApod) jobs.push(["NASA APOD", apod]);
if (Array.isArray(src.nasaImages)) jobs.push(["NASA Images", nasaImages]);
for (const e of src.internetArchive || []) jobs.push([`Internet Archive`, () => archive(e)]);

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
console.log(`Added ${added} new item(s); database now has ${kept.length}. Sources ok: ${ok}/${jobs.length}`);
if (jobs.length && ok === 0) {
  console.error("Every API source failed.");
  process.exit(1);
}
