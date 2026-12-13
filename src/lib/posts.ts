import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { marked } from "marked";

export type Post = {
  slug: string;
  title: string;
  description: string;
  date: string;
  updated: string;
  tags: string[];
  author: string;
  image?: string;
  html: string;
  words: number;
};

const root = path.join(process.cwd(), "content", "posts");

function readPost(siteId: string, file: string): Post | null {
  const full = path.join(root, siteId, file);
  const raw = fs.readFileSync(full, "utf8");
  const { data, content } = matter(raw);
  if (!data.title || !data.description || !data.date) return null;
  // Posts dated in the future stay hidden until their day (scheduling).
  if (new Date(String(data.date)).getTime() > Date.now()) return null;
  return {
    slug: file.replace(/\.md$/, ""),
    title: String(data.title),
    description: String(data.description),
    date: String(data.date),
    updated: String(data.updated ?? data.date),
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    author: String(data.author ?? ""),
    image: data.image ? String(data.image) : undefined,
    html: marked.parse(content, { async: false }) as string,
    words: content.split(/\s+/).filter(Boolean).length,
  };
}

export function getPosts(siteId: string): Post[] {
  const dir = path.join(root, siteId);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => readPost(siteId, f))
    .filter((p): p is Post => p !== null)
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function getPost(siteId: string, slug: string): Post | undefined {
  if (!/^[a-z0-9-]+$/.test(slug)) return undefined;
  return getPosts(siteId).find((p) => p.slug === slug);
}

/** Related posts by shared tags: gives internal links, which help crawling. */
export function relatedPosts(siteId: string, post: Post, limit = 3): Post[] {
  return getPosts(siteId)
    .filter((p) => p.slug !== post.slug)
    .map((p) => ({ p, score: p.tags.filter((t) => post.tags.includes(t)).length }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.p);
}
