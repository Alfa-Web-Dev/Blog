// Collects FULL stories from free sources whose text may be reused. Runs from scratch every time:
// nothing from the previous day is kept (the daily workflow publishes the result as a brand new site).
//   - Wikipedia: most-viewed articles of the last N days + featured article + "on this day" (CC BY-SA 4.0)
//   - Wikinews (CC BY 2.5), NASA (news feed, Astronomy Picture of the Day, Image Library),
//     Internet Archive videos (played in-page with the Archive's embed player)
// Output: data/items.json (stories), data/daily/ ("Today in History"). Nothing here is committed to git.
// Env: DAILY_TARGET (overrides dailyTarget), NASA_API_KEY (optional free key). Usage: node scripts/fetch.mjs
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = process.cwd();
const cfg = JSON.parse(fs.readFileSync(process.env.BLOG_CONFIG || path.join(root, "blog.config.json"), "utf8"));
const src = cfg.sources || {};
const MAX_TARGET = 30000; // GitHub Pages: 1 GB site limit, 6 h job limit
const target = Math.min(Number(process.env.DAILY_TARGET || cfg.dailyTarget || 2000), MAX_TARGET);
const fresh = cfg.freshEachRun !== false;
const downloadImages = cfg.downloadImages === true;
const dbFile = process.env.ITEMS_FILE || path.join(root, "data", "items.json");
const dailyDir = process.env.DAILY_DIR || path.join(root, "data", "daily");
const imgDir = process.env.IMG_DIR || path.join(root, "data", "img");
const ALLOW_HTTP = process.env.ALLOW_HTTP === "1"; // only for local tests

const UA = "BlogFeedBot/1.0 (https://github.com/Alfa-Web-Dev/Blog; free educational blog)";
const WIKI = process.env.WIKI_BASE || "https://en.wikipedia.org";
const PAGEVIEWS = process.env.PAGEVIEWS_BASE || "https://wikimedia.org";
const WIKINEWS = process.env.WIKINEWS_BASE || "https://en.wikinews.org";
const NASA = process.env.NASA_API_BASE || "https://api.nasa.gov";
const NASA_IMG = process.env.NASA_IMAGES_BASE || "https://images-api.nasa.gov";
const IA = process.env.IA_BASE || "https://archive.org";

const nowIso = new Date().toISOString();
const dayOfYear = Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 86400000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- helpers ----------
const headers = { "user-agent": UA, accept: "*/*" };
async function getRes(url, tries = 4) {
  for (let a = 1; ; a++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
      if ((res.status === 429 || res.status >= 500) && a < tries) {
        await sleep(Math.min(Number(res.headers.get("retry-after")) || a * 2, 30) * 1000);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url.split("?")[0]}`);
      return res;
    } catch (e) {
      if (a >= tries || /HTTP 4/.test(e.message)) throw e;
      await sleep(a * 1500);
    }
  }
}
const getJson = async (url) => (await getRes(url)).json();
const getText = async (url) => (await getRes(url)).text();

async function pool(list, n, fn) {
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < list.length) {
        const k = i++;
        try {
          await fn(list[k], k);
        } catch {}
      }
    }),
  );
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
// pictures are loaded straight from these reliable hosts (nothing is copied to your repo)
const imageHostOk = (u) => ALLOW_HTTP || /^https:\/\/([\w-]+\.)*(wikimedia\.org|nasa\.gov|archive\.org)\//i.test(u);

// Story body format: paragraphs separated by a blank line, "## " headings, "- " lists.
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

// Titles/descriptions matching this are never published (adult content etc.). Extend in the config.
const BLOCK = new RegExp(
  ["porn", "xxx", "erotic", "hentai", "nudity", "\\bnude\\b", "escort", "onlyfans", "adult film", "sex tape", "fetish", "bdsm", ...(src.wikipedia?.exclude || [])].join("|"),
  "i",
);

function categorize(desc, title) {
  const d = `${desc} ${title}`.toLowerCase();
  if (/film|television|tv series|album|song|singer|actor|actress|rapper|band\b|video game|musician|comedian|novel|anime|manga|album/.test(d)) return "Entertainment";
  if (/footballer|cricketer|basketball|baseball|tennis|athlete|sport|racing driver|wrestler|boxer|olympic|golfer|hockey|league|championship|football club|world cup/.test(d)) return "Sports";
  if (/politician|president|minister|political|election|government|senator|diplomat|activist|parliament/.test(d)) return "Politics";
  if (/city|town|village|country|province|district|capital|island|river|mountain|region|municipality|county|state in/.test(d)) return "Places";
  if (/scientist|physicist|chemist|biologist|species|genus|disease|syndrome|astronom|planet|galaxy|mathemati|technology|software|computer|engineer|inventor|medical|drug|company/.test(d)) return "Science & Tech";
  if (/\bwar\b|battle|empire|dynasty|ancient|medieval|century|historical|king\b|queen\b|emperor|revolution/.test(d)) return "History";
  return "General";
}

// ---------- optional image download (off by default: pictures load from their own hosts) ----------
async function saveImage(url, id, maxBytes) {
  url = secure(url);
  if (!url) return "";
  fs.mkdirSync(imgDir, { recursive: true });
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

// ---------- database (starts empty every run) ----------
const db = !fresh && fs.existsSync(dbFile) ? JSON.parse(fs.readFileSync(dbFile, "utf8")).filter((i) => i.slug && i.image) : [];
const seen = new Set(db.map((i) => i.id));
const seenTitles = new Set(db.map((i) => i.title.toLowerCase()));
let added = 0;

async function add(it) {
  if (!it.title || !/^https?:\/\//i.test(it.link)) return false;
  const id = idOf(it.link);
  if (seen.has(id) || seenTitles.has(it.title.toLowerCase())) return false;
  const body = it.body || "";
  if (!it.embed && body.length < (it.minBody ?? 200)) return false;
  const image = downloadImages ? await saveImage(it.imageUrl, id, it.maxImage || 300000) : imageHostOk(secure(it.imageUrl)) ? secure(it.imageUrl) : "";
  if (!image) return false;
  if (seen.has(id) || seenTitles.has(it.title.toLowerCase())) return false; // another task added it meanwhile
  seen.add(id);
  seenTitles.add(it.title.toLowerCase());
  const firstPara = body.split("\n\n").find((b) => b && !b.startsWith("## ")) || "";
  db.push({
    id,
    slug: `${slugify(it.title).slice(0, 60)}-${id.slice(0, 6)}`, // same article = same address every day
    title: it.title,
    link: it.link,
    summary: snippet(plain(it.summary || firstPara)),
    body,
    image,
    imageCredit: it.imageCredit || "",
    source: it.source,
    category: it.category,
    published: it.published || nowIso,
    dateLabel: it.dateLabel || "Published",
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

// ---------- Wikipedia ----------
async function wikiArticle(title, o = {}) {
  const j = await getJson(
    `${WIKI}/w/api.php?action=query&prop=extracts%7Cpageimages%7Cpageprops%7Crevisions&explaintext=1&exsectionformat=wiki&piprop=thumbnail&pithumbsize=500&ppprop=wikibase-shortdesc&rvprop=timestamp&redirects=1&titles=${encodeURIComponent(title)}&format=json&formatversion=2`,
  );
  const p = j.query?.pages?.[0];
  if (!p || p.missing || !p.extract) return false;
  const name = plain(p.title || title);
  const desc = plain(p.pageprops?.["wikibase-shortdesc"] || "");
  if (BLOCK.test(`${name} ${desc}`)) return false;
  const url = wikiUrl("en.wikipedia.org", name);
  const ts = Date.parse(p.revisions?.[0]?.timestamp);
  return add({
    title: name,
    link: url,
    imageUrl: commonsOnly(p.thumbnail?.source),
    imageCredit: `Image: Wikimedia Commons (free licence). Author and licence details: ${url}`,
    body: cleanWiki(p.extract),
    minBody: o.minChars ?? 600,
    source: "Wikipedia",
    category: o.category || categorize(desc, name),
    published: Number.isFinite(ts) ? new Date(ts).toISOString() : nowIso,
    dateLabel: "Updated",
    license: CC_BY_SA.name,
    credit: `Text: the Wikipedia article "${name}" by Wikipedia contributors, ${url}. Licensed under ${CC_BY_SA.name} (${CC_BY_SA.url}). The text was shortened and reformatted.`,
  });
}

async function wikipedia() {
  const w = typeof src.wikipedia === "object" ? src.wikipedia : {};
  // 1) the day's featured article and "on this day"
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
    .map((e) => ({ year: e.year, text: plain(e.text), pages: e.pages.slice(0, 2).map((p) => plain(p.titles?.normalized || p.title || "")).filter(Boolean) }));
  const t = data.tfa;
  if (t && w.featured !== false) {
    const title = plain(t.titles?.normalized || t.displaytitle || t.title || "");
    digest.featured = { title, description: plain(t.description || ""), url: wikiUrl("en.wikipedia.org", title) };
    try {
      await wikiArticle(title, { category: "Featured", minChars: 300 });
    } catch (e) {
      console.warn(`        featured "${title}": ${e.message}`);
    }
  }

  // 2) most-viewed articles of the last N days
  const days = w.topDays ?? 30;
  const views = new Map();
  for (let back = 1; back <= days; back++) {
    const d = new Date(Date.now() - back * 86400000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    try {
      const j = await getJson(`${PAGEVIEWS}/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${y}/${m}/${dd}`);
      for (const a of j.items?.[0]?.articles || []) views.set(a.article, (views.get(a.article) || 0) + a.views);
    } catch {}
  }
  const skip = /^(Main_Page|Special:|Wikipedia:|Portal:|Help:|File:|Category:|Template:|Talk:|Draft:|User:|-$)/;
  const titles = [...views.entries()]
    .filter(([t]) => !skip.test(t) && !BLOCK.test(t))
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => t.replace(/_/g, " "));
  const limit = w.limit ?? target;
  let n = 0;
  let tried = 0;
  console.log(`        Wikipedia: ${titles.length} candidate articles from ${days} days, aiming for ${limit}`);
  await pool(titles, w.concurrency ?? 4, async (title) => {
    if (n >= limit) return;
    tried++;
    try {
      if (await wikiArticle(title, { minChars: w.minChars })) n++;
    } catch {}
    if (tried % 500 === 0) console.log(`        ... ${tried} checked, ${n} added`);
  });
  console.log(`        Wikipedia: ${n} new stories (${tried} checked)`);
}

// ---------- Wikinews ----------
async function wikinews() {
  const want = typeof src.wikinews === "number" ? src.wikinews : 20;
  const list = await getJson(
    `${WIKINEWS}/w/api.php?action=query&list=categorymembers&cmtitle=Category:Published&cmtype=page&cmsort=timestamp&cmdir=desc&cmprop=title%7Ctimestamp&cmlimit=${Math.min(want * 3, 200)}&format=json&formatversion=2`,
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
      if (
        await add({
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
        })
      )
        n++;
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
  const per = src.nasaImagesPerTopic || 40;
  const page = 1 + (dayOfYear % 5);
  let total = 0;
  for (const q of topics) {
    try {
      const j = await getJson(`${NASA_IMG}/search?q=${encodeURIComponent(q)}&media_type=image&page_size=100&page=${page}`);
      let n = 0;
      for (const item of j.collection?.items || []) {
        if (n >= per) break;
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
            published: Number.isFinite(t) ? new Date(t).toISOString() : nowIso,
            license: "NASA media guidelines",
            credit: `Image and text: ${by} / NASA, NASA Image and Video Library item ${d.nasa_id}, ${link}. NASA content is generally not subject to copyright; see https://www.nasa.gov/nasa-brand-center/images-and-media/.`,
          })
        )
          n++;
      }
      total += n;
    } catch (e) {
      console.warn(`        NASA Image Library "${q}": ${e.message}`);
    }
  }
  console.log(`        NASA Image Library: ${total} new`);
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
    if (!/^https?:\/\//i.test(it.link) || seen.has(idOf(it.link))) continue;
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
  const rows = Math.min(entry.rows || 20, 500);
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
console.log(`Target: about ${target} Wikipedia stories plus other sources (fresh start: ${fresh})`);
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
const kept = db.slice(0, cfg.maxItems || MAX_TARGET + 5000);
fs.mkdirSync(path.dirname(dbFile), { recursive: true });
fs.writeFileSync(dbFile, JSON.stringify(kept) + "\n");
if (downloadImages && fs.existsSync(imgDir)) {
  const used = new Set(kept.map((i) => i.image));
  for (const f of fs.readdirSync(imgDir)) if (!used.has(f)) fs.unlinkSync(path.join(imgDir, f));
}
if (digest.featured || digest.events?.length || digest.apod) {
  const date = digest.date || new Date().toISOString().slice(0, 10);
  fs.mkdirSync(dailyDir, { recursive: true });
  fs.writeFileSync(path.join(dailyDir, `${date}.json`), JSON.stringify({ ...digest, date }, null, 1) + "\n");
  console.log(`Saved daily digest ${date}`);
}
console.log(`Collected ${kept.length} stories. Sources ok: ${ok}/${jobs.length}`);

// Safety: if the sources were down we must not replace yesterday's site with an almost empty one.
const minStories = cfg.minStories ?? Math.min(100, Math.floor(target / 2));
if (kept.length < minStories) {
  console.error(`Only ${kept.length} stories (minimum ${minStories}). Stopping so the current site stays online.`);
  process.exit(1);
}
