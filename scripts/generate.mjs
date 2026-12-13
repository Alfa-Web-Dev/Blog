// Usage: ANTHROPIC_API_KEY=... node scripts/generate.mjs [--topic "my topic"] [--count 1]
// Writes AI drafts to content/drafts/. To publish one: review it, fix every [VERIFY: ...]
// marker, then move the file into content/posts/ and run `npm run build`.
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const arg = (n) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error("Set ANTHROPIC_API_KEY first.");
  process.exit(1);
}

const root = process.cwd();
const cfg = JSON.parse(fs.readFileSync(path.join(root, "blog.config.json"), "utf8"));
const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
const count = Number(arg("count") || 1);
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

async function draft(topic, avoid) {
  const prompt = `You are writing a blog post for "${cfg.siteName}" (${cfg.siteUrl}).
About the site: ${cfg.description}
Voice: ${cfg.tone}
Language: ${cfg.language || "en"}
Topic: ${topic}

Write a genuinely useful, original, well-structured post (800-1400 words) in Markdown.
- Answer the reader's real question early; use clear ## and ### headings; short paragraphs.
- Do NOT invent statistics, studies, quotes, prices, laws or personal experiences.
  If a fact needs checking, mark it inline as [VERIFY: what to check].
- No keyword stuffing, no filler, no generic AI-sounding intro.
- Do not repeat these existing titles: ${avoid.slice(0, 40).join(" | ") || "none"}

Output ONLY a Markdown file that starts with this front matter (single-line values):
---
title: <60 characters or fewer, specific>
description: <140-160 character meta description>
tags: tag1, tag2
---
<post body, without repeating the title as an H1>`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: 4000, messages: [{ role: "user", content: prompt }] }),
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  return json.content.map((c) => c.text ?? "").join("").trim();
}

const avoid = existingTitles();
fs.mkdirSync(path.join(root, "content", "drafts"), { recursive: true });
for (let n = 0; n < count; n++) {
  const topics = cfg.topics || [];
  const topic = arg("topic") || topics[Math.floor(Math.random() * topics.length)] || cfg.siteName;
  console.log(`drafting: ${topic}`);
  const text = await draft(topic, avoid);
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const title = m && m[1].match(/^title:\s*(.+)$/m)?.[1].trim().replace(/^["']|["']$/g, "");
  if (!m || !title) {
    console.error("Draft had no valid front matter, skipped.");
    continue;
  }
  const today = new Date().toISOString().slice(0, 10);
  const file = path.join(root, "content", "drafts", `${slugify(title)}.md`);
  fs.writeFileSync(file, `---\n${m[1].trim()}\ndate: ${today}\nauthor: ${cfg.author || cfg.siteName}\n---\n${m[2]}`);
  avoid.push(title);
  console.log(`saved ${path.relative(root, file)}`);
}
