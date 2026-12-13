import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSite, blogUrl, homeUrl } from "@/lib/sites";
import { getPosts } from "@/lib/posts";
import { blogJsonLd, breadcrumbJsonLd } from "@/lib/seo";

type Props = { params: Promise<{ site: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site: id } = await params;
  const site = getSite(id);
  if (!site) return {};
  const url = blogUrl(site);
  return {
    title: `Blog | ${site.name}`,
    description: site.description,
    alternates: {
      canonical: url,
      types: { "application/rss+xml": `${url}/rss.xml` },
    },
    openGraph: { title: `${site.name} Blog`, description: site.description, url, type: "website" },
  };
}

export default async function BlogIndex({ params }: Props) {
  const { site: id } = await params;
  const site = getSite(id);
  if (!site) notFound();
  const posts = getPosts(site.id);

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify([blogJsonLd(site), breadcrumbJsonLd(site)]),
        }}
      />
      <nav aria-label="Breadcrumb">
        <a href={homeUrl(site)}>Home</a> › Blog
      </nav>
      <h1>{site.name} Blog</h1>
      <p>{site.description}</p>
      {posts.length === 0 && <p>No posts yet.</p>}
      {posts.map((p) => (
        <article key={p.slug} style={{ margin: "28px 0" }}>
          <h2 style={{ margin: 0 }}>
            <a href={`${site.blogPath}/${p.slug}`}>{p.title}</a>
          </h2>
          <small>
            <time dateTime={p.date}>{p.date}</time>
          </small>
          <p>{p.description}</p>
        </article>
      ))}
    </main>
  );
}
