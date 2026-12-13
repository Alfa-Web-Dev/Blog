import { getSites } from "@/lib/sites";

export default function Home() {
  const sites = getSites();
  return (
    <main>
      <h1>Blog Engine</h1>
      <p>Connected sites:</p>
      <ul>
        {sites.map((s) => (
          <li key={s.id}>
            <a href={`/${s.id}`}>{s.name}</a> → publishes at {s.domain}
            {s.blogPath}
          </li>
        ))}
      </ul>
    </main>
  );
}
