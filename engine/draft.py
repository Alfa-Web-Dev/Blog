"""Generate original, attributed review drafts with the official OpenAI API."""
import os
import re
import json
import requests
from datetime import datetime, timezone
from pathlib import Path

OPENAI_CHAT_COMPLETIONS_URL = "https://api.openai.com/v1/chat/completions"


def _extract_text(payload):
    """Read the assistant message content, including text-part arrays."""
    content = payload["choices"][0]["message"]["content"]
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        return "".join(
            part.get("text", "") for part in content
            if isinstance(part, dict) and part.get("type") in ("text", "output_text")
        ).strip()
    raise ValueError("OpenAI returned an unsupported message-content format.")


def make_draft(records):
    if not records:
        raise RuntimeError("No source records; refusing to invent an article.")

    key = os.getenv("OPENAI_API_KEY") or os.getenv("AI_API_KEY")
    model = os.getenv("OPENAI_MODEL") or os.getenv("AI_MODEL")
    if not key:
        raise RuntimeError("Missing OPENAI_API_KEY. Add it as a GitHub Actions repository secret.")
    if not model:
        raise RuntimeError("Missing OPENAI_MODEL. Add it as a GitHub Actions repository variable.")

    prompt = (
        "Create one original, useful, well-structured article using ONLY factual "
        "information supported by these research records. Do not invent facts, dates, "
        "quotes, statistics, citations, or causal claims. Do not copy source wording. "
        "Explain uncertainty and avoid unsupported conclusions. For biomedical material, "
        "do not give diagnosis or treatment advice and distinguish association from causation. "
        "Return a single valid JSON object with keys: title, excerpt, category, "
        "body_markdown, tags (array of strings). The article must include an introduction, "
        "3-5 informative sections, a concise takeaway, and Sources & further reading using "
        "the supplied URLs. Make it useful rather than padded. "
        "Research records:\\n" + json.dumps(records[:8], ensure_ascii=False)
    )
    payload = {
        "model": model,
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are a careful research editor. Accuracy, attribution, originality, "
                    "clear explanations, and uncertainty disclosure are mandatory. Never "
                    "claim to have verified something that is not in the supplied records."
                ),
            },
            {"role": "user", "content": prompt},
        ],
        "response_format": {"type": "json_object"},
    }

    response = requests.post(
        OPENAI_CHAT_COMPLETIONS_URL,
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        json=payload,
        timeout=120,
    )
    if response.status_code == 401:
        raise RuntimeError("OpenAI rejected OPENAI_API_KEY (401). Check the secret and API project.")
    if response.status_code == 429:
        raise RuntimeError(
            "OpenAI returned 429: check API credits/billing, model access, and rate limits. "
            "ChatGPT app access does not provide API credits."
        )
    try:
        response.raise_for_status()
    except requests.HTTPError as exc:
        raise RuntimeError(f"OpenAI API request failed: {response.text[:1200]}") from exc

    data = response.json()
    article = json.loads(_extract_text(data))
    for field in ("title", "excerpt", "body_markdown"):
        if not isinstance(article.get(field), str) or not article[field].strip():
            raise ValueError("OpenAI response missing " + field)

    article["date"] = datetime.now(timezone.utc).date().isoformat()
    article["slug"] = re.sub(r"[^a-z0-9]+", "-", article["title"].lower()).strip("-")[:70] or "research-note"
    article["sources"] = records[:8]
    return article


def save_draft(article):
    folder = Path("content/pending")
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{article['date']}-{article['slug']}.md"
    sources = "\\n".join(
        f"- [{item.get('title', 'Source')}]({item.get('url', '')}) — "
        f"{item.get('source')}. {item.get('license_note', '')}"
        for item in article["sources"]
    )
    tags = ", ".join(json.dumps(tag, ensure_ascii=False) for tag in article.get("tags", []))
    body = (
        "---\\n"
        f"title: {json.dumps(article['title'], ensure_ascii=False)}\\n"
        f"date: {article['date']}\\n"
        f"category: {json.dumps(article.get('category', 'General'), ensure_ascii=False)}\\n"
        f"excerpt: {json.dumps(article['excerpt'], ensure_ascii=False)}\\n"
        f"tags: [{tags}]\\n"
        "status: review\\n"
        "---\\n\\n"
        f"{article['body_markdown']}\\n\\n"
        "## Sources and rights notes\\n\\n"
        f"{sources}\\n\\n"
        "---\\n\\n"
        "**Editorial status: REVIEW REQUIRED. Do not publish without human fact-checking and rights review.**\\n"
    )
    path.write_text(body, encoding="utf-8")
    return path
