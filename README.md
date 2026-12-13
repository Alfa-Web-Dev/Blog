# Automated Blog Engine V2

A Python + GitHub Actions research-to-draft engine. It gathers metadata and short factual context from Wikipedia, Internet Archive, Wikidata, NASA, World Bank, Our World in Data, Library of Congress, PubMed/NCBI, Crossref, and Europeana. An AI API rewrites selected research into original, attributed draft articles.

## Publishing policy

**Review required.** The daily workflow creates a pull request containing draft articles. Nothing is published automatically. Review the article, sources, image rights, claims, and originality; merge the PR only after approval. Merging to `main` publishes the approved post to the static site.

## Schedule

Daily at 02:30 UTC (08:00 India Standard Time), plus manual workflow dispatch.

## Setup

1. In repository Settings → Secrets and variables → Actions, add `AI_API_KEY`, `AI_API_URL`, and `AI_MODEL` for an OpenAI-compatible chat-completions endpoint.
2. Optional source settings: `NASA_API_KEY` (otherwise NASA DEMO_KEY is used), `EUROPEANA_API_KEY`, `NCBI_EMAIL`, `CROSSREF_MAILTO`.
3. Enable GitHub Actions and GitHub Pages. Configure Pages to deploy from the `main` branch, `/site` folder.
4. Run **Daily research and draft** manually once to test. The workflow opens a pull request; inspect it before merging.

## Important

- Public APIs can rate-limit or change. Failed sources are skipped and logged; the engine does not invent data to fill gaps.
- AI-generated drafts are untrusted until reviewed. Check facts, citations, image reuse rights, privacy, and health/science claims before publication.
- Wikipedia, Wikidata, Internet Archive, Europeana, and Library of Congress records have differing licences and rights. Metadata availability does not mean an image or full text is free to republish. This starter links to source records and avoids copying full source text.
- This project does not promise Google ranking improvements or AdSense approval. Publish genuinely useful, original, human-reviewed material.

## Project layout

- `engine/` API adapters, drafting, and article pipeline
- `site/` Glance-inspired mobile-first public blog
- `.github/workflows/` scheduled draft generation and Pages deployment
- `content/published/` approved Markdown articles
- `content/pending/` local draft output (daily workflow opens a PR)

## Local test

```bash
python -m pip install -r requirements.txt
export AI_API_KEY='...'
export AI_API_URL='https://api.openai.com/v1/chat/completions'
export AI_MODEL='your-model-name'
python -m engine.run
```

On Windows PowerShell use `$env:AI_API_KEY='...'` syntax. The script writes review drafts under `content/pending/` and never publishes them.