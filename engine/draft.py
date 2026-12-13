"""Generate original, attributed review drafts through an OpenAI-compatible API."""
import os,re,json,requests
from datetime import datetime,timezone
from pathlib import Path
def make_draft(records):
 if not records: raise RuntimeError("No source records; refusing to invent an article.")
 key,url,model=os.getenv("AI_API_KEY"),os.getenv("AI_API_URL"),os.getenv("AI_MODEL")
 if not all([key,url,model]): raise RuntimeError("Set AI_API_KEY, AI_API_URL, AI_MODEL secrets.")
 prompt=("Write one original, useful article using ONLY factual information in these records. Never invent facts, dates, quotes, statistics or causal claims. Do not copy source wording. For biomedical material, avoid medical advice and distinguish association from causation. Return valid JSON keys title, excerpt, category, body_markdown, tags (array). Include introduction, 3-5 sections, takeaway, and Sources & further reading with supplied URLs. State that the article is informational and sources should be checked. Records:\n"+json.dumps(records[:8],ensure_ascii=False))
 r=requests.post(url,headers={"Authorization":f"Bearer {key}","Content-Type":"application/json"},json={"model":model,"messages":[{"role":"system","content":"You are a careful research editor. Accuracy, attribution, originality and uncertainty disclosure are mandatory."},{"role":"user","content":prompt}],"temperature":0.35},timeout=90)
 r.raise_for_status()
 raw=r.json()["choices"][0]["message"]["content"].strip()
 a=json.loads(raw)
 for k in ("title","excerpt","body_markdown"):
  if not isinstance(a.get(k),str) or not a[k].strip(): raise ValueError("AI response missing "+k)
 a["date"]=datetime.now(timezone.utc).date().isoformat()
 a["slug"]=re.sub(r"[^a-z0-9]+","-",a["title"].lower()).strip("-")[:70] or "research-note"
 a["sources"]=records[:8]
 return a
def save_draft(a):
 p=Path("content/pending"); p.mkdir(parents=True,exist_ok=True)
 path=p/f"{a['date']}-{a['slug']}.md"
 sources="\n".join(f"- [{s.get('title','Source')}]({s.get('url','')}) — {s.get('source')}. {s.get('license_note','')}" for s in a["sources"])
 tags=", ".join(a.get("tags",[]))
 body=f"---\ntitle: {json.dumps(a['title'],ensure_ascii=False)}\ndate: {a['date']}\ncategory: {json.dumps(a.get('category','General'))}\nexcerpt: {json.dumps(a['excerpt'],ensure_ascii=False)}\ntags: [{tags}]\nstatus: review\n---\n\n{a['body_markdown']}\n\n## Sources and rights notes\n\n{sources}\n\n---\n\n**Editorial status: REVIEW REQUIRED. Do not publish without human fact-checking and rights review.**\n"
 path.write_text(body,encoding="utf-8")
 return path
