import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSite, postUrl, blogUrl, homeUrl } from "@/lib/sites";
import { getPost, relatedPosts } from "@/lib/posts";
import { articleJsonLd, breadcrumbJsonLd } from "@/lib/seo";

type Props = { params: Promise<{ site: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site: id, slug } = await params;
  const site = getSite(id);
  const post = site && getPost(site.id, slug);
  if (!site || !post) return {};
  const url = postUrl(site, post.slug);
  return {
    title: post.title,
    description: post.description,
    alternates: { canonical: url },
    authors: [{ name: post.author || site.author.name, url: site.author.url }],
    openGraph: {
      type: "article",
      title: post.title,
      description: post.description,
      url,
      siteName: site.name,
      publishedTime: post.date,
      modifiedTime: post.updated,
      images: post.image ? [post.image] : undefined,
    },
    twitter: { card: post.image ? "summary_large_image" : "summary", title: post.title },
  };
}

export default async function PostPage({ params }: Props) {
  const { site: id, slug } = await params;
  const site = getSite(id);
  const post = site && getPost(site.id, slug);
  if (!site || !post) notFound();
  const related = relatedPosts(site.id, post);

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify([articleJsonLd(site, post), breadcrumbJsonLd(site, post)]),
        }}
      />
      <nav aria-label="Breadcrumb">
        <a href={homeUrl(site)}>Home</a> › <a href={blogUrl(site)}>Blog</a>
      </nav>
      <article>
        <h1>{post.title}</h1>
        <p>
          By <a href={site.author.url ?? homeUrl(site)}>{post.author || site.author.name}</a> ·{" "}
          <time dateTime={post.date}>{post.date}</time>
          {post.updated !== post.date && (
            <>
              {" "}
              · Updated <time dateTime={post.updated}>{post.updated}</time>
            </>
          )}
        </p>
        <div dangerouslySetInnerHTML={{ __html: post.html }} />
      </article>
      {related.length > 0 && (
        <aside>
          <h2>Related posts</h2>
          <ul>
            {related.map((r) => (
              <li key={r.slug}>
                <a href={`${site.blogPath}/${r.slug}`}>{r.title}</a>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </main>
  );
}
