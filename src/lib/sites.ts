import fs from "node:fs";
import path from "node:path";

export type Site = {
  id: string;
  name: string;
  domain: string; // e.g. https://www.example.com (no trailing slash)
  blogPath: string; // e.g. /blog
  description: string;
  language: string;
  author: { name: string; url?: string };
  logo?: string;
  topics: string[];
  tone: string;
  sameAs: string[];
};

const file = path.join(process.cwd(), "content", "sites.json");

export function getSites(): Site[] {
  return JSON.parse(fs.readFileSync(file, "utf8")) as Site[];
}

export function getSite(id: string): Site | undefined {
  return getSites().find((s) => s.id === id);
}

/** Public URL of the blog index on the CONNECTED site's own domain. */
export function blogUrl(site: Site): string {
  return `${site.domain}${site.blogPath}`;
}

/** Public URL of a post on the CONNECTED site's own domain (used as canonical). */
export function postUrl(site: Site, slug: string): string {
  return `${blogUrl(site)}/${slug}`;
}
