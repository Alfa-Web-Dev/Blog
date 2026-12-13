// Usage: node scripts/publish.mjs <site> <slug> [YYYY-MM-DD]
// Moves a reviewed draft into content/posts/<site>/. Refuses if [VERIFY] markers remain.
// An optional date schedules the post (it stays hidden until that day).
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

const [siteId, slug, date] = process.argv.slice(2);
if (!siteId || !slug) {
  console.error("Usage: npm run publish:post -- <site> <slug> [YYYY-MM-DD]");
  process.exit(1);
}
if (!/^[a-z0-9-]+$/.test(siteId) || !/^[a-z0-9-]+$/.test(slug)) {
  console.error("Site and slug may only contain a-z, 0-9 and -.");
  process.exit(1);
}

const from = path.join("content", "drafts", siteId, `${slug}.md`);
const toDir = path.join("content", "posts", siteId);
if (!fs.existsSync(from)) {
  console.error(`Draft not found: ${from}`);
  process.exit(1);
}

const parsed = matter(fs.readFileSync(from, "utf8"));
if (/\[VERIFY/i.test(parsed.content)) {
  console.error("Draft still has [VERIFY: ...] markers. Check those facts, remove the markers, retry.");
  process.exit(1);
}

const day = date || new Date().toISOString().slice(0, 10);
parsed.data.date = day;
parsed.data.updated = day;

fs.mkdirSync(toDir, { recursive: true });
fs.writeFileSync(path.join(toDir, `${slug}.md`), matter.stringify(parsed.content, parsed.data));
fs.unlinkSync(from);
console.log(`Published ${siteId}/${slug} (date ${day}). Commit and push to deploy.`);
