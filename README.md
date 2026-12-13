# Automated Blog Engine V2

A Python + GitHub Actions research-to-draft engine with a Glance-inspired mobile-first blog UI. It connects to Wikipedia, Internet Archive, Wikidata, NASA, World Bank, Our World in Data, Library of Congress, PubMed/NCBI, Crossref, and Europeana. It uses an OpenAI-compatible AI endpoint to draft original, attributed articles from collected source metadata.

## Publishing policy: review required

**Nothing is published automatically.** The daily workflow creates a pull request with files in \`content/pending/\`. Review every factual claim, source, licence, health/science statement, and the article's usefulness.

To publish an approved draft:
1. Open the daily draft pull request.
2. Edit the article; move the approved file from \`content/pending/\` to \`content/published/\`.
3. In its front matter, change \`status: review\` to \`status: published\`.
4. Merge the pull request only after review.
5. The publish workflow rebuilds \`site/posts.json\` and deploys the public site.

Do not merge a draft unchanged if it has not been checked.

## Schedule

Daily at **02:30 UTC / 08:00 India Standard Time**, plus manual workflow dispatch.

## One-time GitHub setup

1. In **Settings → Secrets and variables → Actions → Secrets**, add:
   - \`AI_API_KEY\`
   - \`AI_API_URL\` (OpenAI-compatible chat-completions endpoint)
   - \`AI_MODEL\`
   - Optional \`NASA_API_KEY\` (otherwise NASA DEMO_KEY is used)
   - Optional \`EUROPEANA_API_KEY\` (Europeana adapter is skipped without it)
2. In **Settings → Secrets and variables → Actions → Variables**, optionally add \`NCBI_EMAIL\` and \`CROSSREF_MAILTO\`.
3. In **Settings → Actions → General → Workflow permissions**, allow read/write permissions. Also enable **Allow GitHub Actions to create and approve pull requests** so the daily workflow can open review PRs.
4. In **Settings → Pages**, choose **GitHub Actions** as the build and deployment source.
5. Run **Actions → Daily research and draft → Run workflow** once. The workflow should create a review PR if sources and the AI endpoint return usable data.

## Project layout

- \`engine/sources.py\` — ten public source adapters
- \`engine/draft.py\` — AI draft generation and review metadata
- \`engine/run.py\` — daily pipeline entry point
- \`engine/publish.py\` — creates the public JSON feed from approved Markdown only
- \`site/\` — Glance-inspired responsive blog feed and reader
- \`.github/workflows/\` — daily review PR and GitHub Pages deployment
- \`content/pending/\` — drafts awaiting review
- \`content/published/\` — reviewed articles only

## Local test

\`\`\`bash
python -m pip install -r requirements.txt
export AI_API_KEY='...'
export AI_API_URL='https://api.openai.com/v1/chat/completions'
export AI_MODEL='your-model-name'
python -m engine.run
\`\`\`

On Windows PowerShell, use \`$env:AI_API_KEY='...'\`. The runner writes only to \`content/pending/\`; it does not publish.

## Rights, quality, and limitations

- APIs may rate-limit or change. A failed connector is skipped and logged; missing facts must not be invented.
- The connectors gather source metadata and short factual context, not unrestricted full-text copies. Some connectors use fixed starter queries and should be expanded into topic-specific discovery before scaling.
- Wikipedia, Internet Archive, Wikidata, NASA, Europeana, Library of Congress, PubMed and publisher records have different reuse rules. A record being accessible does not grant permission to republish its images or full text. Check item-level rights and cite source records.
- AI output can be wrong. Human fact-checking and editorial review are required, especially for medical, scientific, financial, and current-event topics.
- This software does not guarantee Google ranking gains, traffic, or AdSense approval. Prioritize original value and avoid thin or mass-produced pages.
