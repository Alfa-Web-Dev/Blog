# Automated Blog Engine V2

A Python + GitHub Actions research-to-draft engine with a Glance-inspired mobile-first blog UI. It connects to Wikipedia, Internet Archive, Wikidata, NASA, World Bank, Our World in Data, Library of Congress, PubMed/NCBI, Crossref, and Europeana. It uses the **official OpenAI API** to draft original, attributed articles from collected source metadata.

## Publishing policy: review required

**Nothing is published automatically.** The daily workflow creates a pull request with files in `content/pending/`. Review every factual claim, source, licence, health/science statement, and the article's usefulness.

To publish an approved draft:
1. Open the daily draft pull request.
2. Edit the article; move the approved file from `content/pending/` to `content/published/`.
3. In its front matter, change `status: review` to `status: published`.
4. Merge the pull request only after review.
5. The publish workflow rebuilds `site/posts.json` and deploys the public site.

Do not merge a draft unchanged if it has not been checked.

## Schedule

Daily at **02:30 UTC / 08:00 India Standard Time**, plus manual workflow dispatch.

## OpenAI API setup (one-time)

The ChatGPT app and OpenAI API are separate products. A ChatGPT Free account does **not** automatically include API credits. API calls require available API credits or billing on the API Platform. Check the API Platform billing page before expecting scheduled generation to work.

1. Create an OpenAI API key in your API Platform project.
2. In GitHub **Settings → Secrets and variables → Actions → Secrets**, add:
   - `OPENAI_API_KEY` — your private API key. Never put it in source code, website JavaScript, or a public commit.
   - Optional `NASA_API_KEY` (otherwise NASA DEMO_KEY is used).
   - Optional `EUROPEANA_API_KEY` (Europeana adapter is skipped without it).
3. In **Settings → Secrets and variables → Actions → Variables**, add:
   - `OPENAI_MODEL` — a model ID enabled for your API project.
   - Optional `NCBI_EMAIL` and `CROSSREF_MAILTO`.
4. In **Settings → Actions → General → Workflow permissions**, allow read/write permissions. Also enable **Allow GitHub Actions to create and approve pull requests** so the daily workflow can open review PRs.
5. In **Settings → Pages**, choose **GitHub Actions** as the build and deployment source.
6. Run **Actions → Daily research and draft → Run workflow** once. If API credits, model access and source APIs are available, the workflow should create a review PR.

The engine calls the official endpoint `https://api.openai.com/v1/chat/completions`. It reads `OPENAI_API_KEY` and `OPENAI_MODEL`; it does not need a custom API URL.

## Project layout

- `engine/sources.py` — ten public source adapters
- `engine/draft.py` — official OpenAI API integration, draft generation and review metadata
- `engine/run.py` — daily pipeline entry point
- `engine/publish.py` — creates the public JSON feed from approved Markdown only
- `site/` — Glance-inspired responsive blog feed and reader
- `.github/workflows/` — daily review PR and GitHub Pages deployment
- `content/pending/` — drafts awaiting review
- `content/published/` — reviewed articles only

## Local test

```bash
python -m pip install -r requirements.txt
export OPENAI_API_KEY='...'
export OPENAI_MODEL='your-enabled-model-id'
python -m engine.run
```

On Windows PowerShell, use `$env:OPENAI_API_KEY='...'` and `$env:OPENAI_MODEL='your-enabled-model-id'`. The runner writes only to `content/pending/`; it does not publish.

## Rights, quality, and limitations

- APIs may rate-limit or change. A failed connector is skipped and logged; missing facts must not be invented.
- The connectors gather source metadata and short factual context, not unrestricted full-text copies. Some connectors use fixed starter queries and should be expanded into topic-specific discovery before scaling.
- Wikipedia, Internet Archive, Wikidata, NASA, Europeana, Library of Congress, PubMed and publisher records have different reuse rules. A record being accessible does not grant permission to republish its images or full text. Check item-level rights and cite source records.
- AI output can be wrong. Human fact-checking and editorial review are required, especially for medical, scientific, financial, and current-event topics.
- This software does not guarantee Google ranking gains, traffic, or AdSense approval. Prioritize original value and avoid thin or mass-produced pages.
