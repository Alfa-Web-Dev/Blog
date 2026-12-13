import type { Site } from "./sites";
import { blogUrl, postUrl, homeUrl } from "./sites";
import type { Post } from "./posts";

export function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Article structured data (JSON-LD) with author + publisher for E-E-A-T signals. */
export function articleJsonLd(site: Site, post: Post) {
  const url = postUrl(site, post.slug);
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.description,
    datePublished: post.date,
    dateModified: post.updated,
    mainEntityOfPage: url,
    url,
    image: post.image ? [post.image] : undefined,
    inLanguage: site.language,
    wordCount: post.words,
    keywords: post.tags.join(", "),
    author: {
      "@type": "Person",
      name: post.author || site.author.name,
      url: site.author.url,
    },
    publisher: {
      "@type": "Organization",
      name: site.name,
      url: site.domain,
      logo: site.logo ? { "@type": "ImageObject", url: site.logo } : undefined,
      sameAs: site.sameAs.length ? site.sameAs : undefined,
    },
  };
}

export function breadcrumbJsonLd(site: Site, post?: Post) {
  const items = [
    { name: "Home", url: homeUrl(site) },
    { name: "Blog", url: blogUrl(site) },
  ];
  if (post) items.push({ name: post.title, url: postUrl(site, post.slug) });
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

export function blogJsonLd(site: Site) {
  return {
    "@context": "https://schema.org",
    "@type": "Blog",
    name: `${site.name} Blog`,
    description: site.description,
    url: blogUrl(site),
    inLanguage: site.language,
    publisher: { "@type": "Organization", name: site.name, url: site.domain },
  };
}
