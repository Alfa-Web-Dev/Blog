// Writes blog posts with Claude.
//   node scripts/generate.mjs                  -> saves DRAFTS to content/drafts/ (you review them)
//   node scripts/generate.mjs --publish        -> saves finished posts straight to content/posts/ (fully automatic)
// Options: --topic "my topic"   --count 2
// Needs ANTHROPIC_API_KEY. Run `npm run build` afterwards (the daily GitHub Action does all of this).
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const arg = (n) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const publish = args.includes("--publish");

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error("ANTHROPIC_API_KEY is missing. Add it as a repository secret (Settings > Secrets and variables > Actions).");
  process.exit(1);
}

const root = process.cwd();
const cfg = JSON.parse(fs.readFileSync(path.join(root, "blog.config.json"), "utf8"));
if (publish && cfg.autoPublish === false) {
  console.log("autoPublish is false in blog.config.json: nothing published.");
  process.exit(0);
}

const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
const API_URL = process.env.ANTHROPIC_API_URL || "https://api.anthropic.com/v1/messages";
const count = Number(arg("count") || (publish ? cfg.postsPerDay : 1) || 1);
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

function existingTitles() {
  const titles = [];
  for (const dir of ["posts", "drafts"]) {
    const d = path.join(root, "content", dir);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).filter((x) => x.endsWith(".md"))) {
      const m = fs.readFileSync(path.join(d, f), "utf8").match(/^title:\s*(.+)$/m);
      if (m) titles.push(m[1].replace(/^["']|["']$/g, ""));
    }
  }
  return titles;
}

async function ask(prompt, maxTokens) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, messages: [{ role: "user", content: prompt }] }),
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  return json.content.map((c) => c.text ?? "").join("").trim();
}

// Picks a fresh topic so the blog never runs out of ideas.
async function pickTopic(avoid) {
  const themes = (cfg.topics || []).join(", ") || cfg.siteName;
  const t = await ask(
    `Site: ${cfg.siteName} - ${cfg.description}
Themes: ${themes}
Existing posts: ${avoid.slice(-60).join(" | ") || "none"}

Suggest ONE new blog post topic that a real person would search for (a question or how-to), specific, not a duplicate of the existing posts.
Reply with only the topic, 12 words or fewer, no quotes.`,
    60,
  );
  return t.split("\n")[0].replace(/^["'\s]+|["'\s]+$/g, "");
}

function writePrompt(topic, avoid) {
  const rules = publish
    ? `- This post is published automatically with NO human review, so it must be safe to publish as written.
- Write only evergreen, widely-known, practical content (concepts, how-tos, checklists, comparisons of approaches).
- Do NOT include statistics, dates, prices, version numbers, legal claims, named studies, quotes, case studies, or first-person experiences. If you are not sure something is true, leave it out.`
    : `- Do NOT invent statistics, studies, quotes, prices, laws or personal experiences. If a fact needs checking, mark it inline as [VERIFY: what to check].`;
  return `You are writing a blog post for "${cfg.siteName}" (${cfg.siteUrl}).
About the site: ${cfg.description}
Voice: ${cfg.tone}
Language: ${cfg.language || "en"}
Topic: ${topic}

Write a genuinely useful, original, well-structured post (800-1300 words) in Markdown.
- Answer the reader's real question early; use clear ## and ### headings; short paragraphs; lists where helpful.
${rules}
- No keyword stuffing, no filler, no generic AI-sounding intro, never mention being an AI.
- Do not repeat these existing titles: ${avoid.slice(-40).join(" | ") || "none"}

Output ONLY a Markdown file that starts with this front matter (single-line values):
---
title: <60 characters or fewer, specific>
description: <140-160 character meta description>
tags: tag1, tag2
---
<post body, without repeating the title as an H1>`;
}

// Returns an error string when the post is not good enough to publish.
function problem(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return "no front matter";
  if (!/^title:\s*\S/m.test(m[1]) || !/^description:\s*\S/m.test(m[1])) return "missing title/description";
  if (publish && /\[VERIFY/i.test(m[2])) return "contains [VERIFY] marker";
  if (publish && m[2].split(/\s+/).filter(Boolean).length < 600) return "too short";
  if (/^#\s/m.test(m[2])) return "body repeats an H1";
  return "";
}

const avoid = existingTitles();
const outDir = path.join(root, "content", publish ? "posts" : "drafts");
fs.mkdirSync(outDir, { recursive: true });
let saved = 0;

for (let n = 0; n < count; n++) {
  let done = false;
  for (let attempt = 1; attempt <= 3 && !done; attempt++) {
    try {
      const topic = arg("topic") || (await pickTopic(avoid));
      console.log(`topic: ${topic} (attempt ${attempt})`);
      const text = await ask(writePrompt(topic, avoid), 4000);
      const why = problem(text);
      if (why) {
        console.warn(`rejected: ${why}`);
        continue;
      }
      const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
      const title = m[1].match(/^title:\s*(.+)$/m)[1].trim().replace(/^["']|["']$/g, "");
      const file = path.join(outDir, `${slugify(title)}.md`);
      if (fs.existsSync(file)) {
        console.warn("rejected: same title already exists");
        continue;
      }
      const today = new Date().toISOString().slice(0, 10);
      fs.writeFileSync(file, `---\n${m[1].trim()}\ndate: ${today}\nauthor: ${cfg.author || cfg.siteName}\n---\n${m[2]}`);
      avoid.push(title);
      saved++;
      done = true;
      console.log(`saved ${path.relative(root, file)}`);
    } catch (e) {
      console.error(`attempt ${attempt} failed: ${e.message}`);
    }
  }
}

if (publish && saved === 0) {
  console.error("No post could be published this run.");
  process.exit(1);
}
