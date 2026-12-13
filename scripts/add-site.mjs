// Usage:
//   npm run add-site -- --domain https://www.mysite.com
//   npm run add-site -- --domain https://www.mysite.com --id mysite --name "My Site" \
//        --topics "seo tips,web design" --tone "friendly, practical" --language en
//   Subdomain mode (works with any platform: WordPress, Wix, Shopify, ...):
//   npm run add-site -- --domain https://blog.mysite.com --host blog.mysite.com --path ""
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const get = (n) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const domainArg = get("domain");
if (!domainArg) {
  console.error('Usage: npm run add-site -- --domain https://www.example.com [--id x] [--name "X"] [--path /blog|""] [--host blog.example.com] [--topics "a,b"] [--tone "..."] [--language en]');
  process.exit(1);
}

let domain;
try {
  domain = new URL(domainArg).origin;
} catch {
  console.error("--domain must be a full URL, e.g. https://www.example.com");
  process.exit(1);
}

const host = new URL(domain).hostname;
const id = (get("id") || host.replace(/^www\./, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "")).toLowerCase();
const file = path.join(process.cwd(), "content", "sites.json");
const sites = JSON.parse(fs.readFileSync(file, "utf8"));

if (sites.some((s) => s.id === id)) {
  console.error(`A site with id "${id}" already exists. Pass a different --id.`);
  process.exit(1);
}

const entry = {
  id,
  name: get("name") || host.replace(/^www\./, ""),
  domain,
  blogPath: get("path") ?? "/blog",
  ...(get("host") ? { hosts: get("host").split(",").map((h) => h.trim()) } : {}),
  language: get("language") || "en",
  topics: (get("topics") || "").split(",").map((t) => t.trim()).filter(Boolean),
  tone: get("tone") || "clear, helpful, practical",
};

sites.push(entry);
fs.writeFileSync(file, JSON.stringify(sites, null, 2) + "\n");
fs.mkdirSync(path.join(process.cwd(), "content", "posts", id), { recursive: true });
fs.writeFileSync(path.join(process.cwd(), "content", "posts", id, ".gitkeep"), "");

console.log(`Added "${id}" -> ${domain}${entry.blogPath}`);
console.log(`Next: connect it (see README "Connect any website"), then run:`);
console.log(`  npm run generate -- --site ${id}`);
