import fs from "node:fs";
import path from "node:path";

export type Site = {
  id: string;
  name: string;
  /** Public origin where the blog is visible, e.g. https://www.example.com or https://blog.example.com */
  domain: string;
  /** "/blog" when mounted on the main site, "" when the blog has its own (sub)domain */
  blogPath: string;
  /** Main website URL for breadcrumbs. Defaults to `domain`. */
  home?: string;
  /** Hostnames that should serve this site directly (e.g. blog.example.com via CNAME) */
  hosts: string[];
  description: string;
  language: string;
  author: { name: string; url?: string };
  logo?: string;
  topics: string[];
  tone: string;
  sameAs: string[];
};

type RawSite = Partial<Site> & { id: string; domain: string };

const file = path.join(process.cwd(), "content", "sites.json");

/** Only `id` and `domain` are required; everything else has a sensible default. */
export function getSites(): Site[] {
  const raw = JSON.parse(fs.readFileSync(file, "utf8")) as RawSite[];
  return raw.map((s) => {
    const domain = s.domain.replace(/\/+$/, "");
    const name = s.name ?? new URL(domain).hostname.replace(/^www\./, "");
    return {
      id: s.id,
      name,
      domain,
      blogPath: s.blogPath ?? "/blog",
      home: s.home,
      hosts: s.hosts ?? [],
      description: s.description ?? `Articles and guides from ${name}.`,
      language: s.language ?? "en",
      author: s.author ?? { name },
      logo: s.logo,
      topics: s.topics ?? [],
      tone: s.tone ?? "clear, helpful, practical",
      sameAs: s.sameAs ?? [],
    };
  });
}

export function getSite(id: string): Site | undefined {
  return getSites().find((s) => s.id === id);
}

export function homeUrl(site: Site): string {
  return site.home ?? site.domain;
}

/** Public URL of the blog index on the CONNECTED site's own domain. */
export function blogUrl(site: Site): string {
  return `${site.domain}${site.blogPath}`;
}

/** Public URL of a post on the CONNECTED site's own domain (used as canonical). */
export function postUrl(site: Site, slug: string): string {
  return `${blogUrl(site)}/${slug}`;
}
