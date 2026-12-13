"""Build the public JSON feed only from human-approved content/published Markdown."""
import json,re
from pathlib import Path
def parse(path):
 text=path.read_text(encoding="utf-8")
 if not text.startswith("---\n"): return None
 _,front,body=text.split("---",2)
 def field(name,default=""):
  m=re.search(r"^"+re.escape(name)+r":\s*(.*)$",front,re.M)
  if not m:return default
  value=m.group(1).strip()
  try:return json.loads(value)
  except Exception:return value.strip('"')
 if field("status","published") not in ("published","approved"): return None
 sources=[]
 for title,url in re.findall(r"^- \[([^\]]+)\]\((https?://[^)]+)\)",body,re.M):
  sources.append({"title":title,"url":url})
 slug=path.stem.split("-",3)[-1] if len(path.stem.split("-",3))>3 else path.stem
 article=body.split("## Sources and rights notes")[0].strip()
 return {"slug":slug,"title":field("title",path.stem),"date":field("date"),"category":field("category","General"),"excerpt":field("excerpt"),"body":article,"sources":sources}
def main():
 items=[]
 for path in sorted(Path("content/published").glob("*.md"),reverse=True):
  item=parse(path)
  if item:items.append(item)
 Path("site").mkdir(exist_ok=True)
 Path("site/posts.json").write_text(json.dumps(items,ensure_ascii=False,indent=2),encoding="utf-8")
 print(f"Built site/posts.json with {len(items)} approved articles.")
if __name__=="__main__":main()
