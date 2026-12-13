// Usage: node scripts/generate.mjs [--site <id>] [--topic "custom topic"] [--count 1]
// Drafts posts with Claude into content/drafts/<site>/ for HUMAN REVIEW.
// Nothing here publishes: run `npm run publish:post -- <site> <slug>` after review.
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error("Set ANTHROPIC_API_KEY first (see .env.example).");
  process.exit(1);
}

const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
const root = process.cwd();
const sites = JSON.parse(fs.readFileSync(path.join(root, "content", "sites.json"), "utf8")).map((s) => {
  const domain = s.domain.replace(/\/+$/, "");
  const name = s.name ?? new URL(domain).hostname.replace(/^www\./, "");
  return {
    ...s,
    domain,
    name,
    description: s.description ?? `Articles and guides from ${name}.`,
    language: s.language ?? "en",
    author: s.author ?? { name },
    topics: s.topics ?? [],
    tone: s.tone ?? "clear, helpful, practical",
  };
});
const only = arg("site");
const count = Number(arg("count") || 1);

const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

function existingTitles(siteId) {
  const out = [];
  for (const dir of ["posts", "drafts"]) {
    const d = path.join(root, "content", dir, siteId);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).filter((x) => x.endsWith(".md"))) {
      out.push(matter(fs.readFileSync(path.join(d, f), "utf8")).data.title);
    }
  }
  return out.filter(Boolean);
}

async function draft(site, topic, avoid) {
  const prompt = `You are writing a blog post for "${site.name}" (${site.domain}).
About the site: ${site.description}
Voice: ${site.tone}
Language: ${site.language}
Topic: ${topic}

Write a genuinely useful, original, well-structured post (800-1400 words) in Markdown.
Rules for quality and trust:
- Answer the reader's real question early; use clear H2/H3 headings; short paragraphs.
- Do NOT invent statistics, studies, quotes, prices, laws or personal experiences.
  If a fact needs checking, mark it inline as [VERIFY: what to check] for the reviewer.
- No keyword stuffing, no filler, no generic AI-sounding intro.
- Add a short FAQ section at the end only if it adds value.
- Do not repeat these existing titles: ${avoid.slice(0, 40).join(" | ") || "none"}

Output ONLY the post as a Markdown file starting with YAML frontmatter:
---
title: "<60 chars or less, specific>"
description: "<140-160 chars meta description>"
tags: ["tag1", "tag2"]
---
<post body, without repeating the title as an H1>`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4000,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  return json.content.map((c) => c.text ?? "").join("");
}

for (const site of sites) {
  if (only && site.id !== only) continue;
  const avoid = existingTitles(site.id);
  for (let n = 0; n < count; n++) {
    const topic =
      arg("topic") || site.topics[Math.floor(Math.random() * site.topics.length)] || site.name;
    console.log(`[${site.id}] drafting: ${topic}`);
    const text = await draft(site, topic, avoid);
    const parsed = matter(text.trim());
    if (!parsed.data.title || !parsed.data.description) {
      console.error(`[${site.id}] draft missing title/description, skipped.`);
      continue;
    }
    const today = new Date().toISOString().slice(0, 10);
    const front = {
      ...parsed.data,
      date: today,
      updated: today,
      author: site.author.name,
    };
    const dir = path.join(root, "content", "drafts", site.id);
    fs.mkdirSync(dir, { recursive: true });
    const slug = slugify(parsed.data.title);
    fs.writeFileSync(path.join(dir, `${slug}.md`), matter.stringify(parsed.content, front));
    avoid.push(parsed.data.title);
    console.log(`[${site.id}] saved content/drafts/${site.id}/${slug}.md`);
  }
}
