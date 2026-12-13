from engine.sources import collect
from engine.draft import make_draft,save_draft
def main():
 records=collect()
 print(f"Collected {len(records)} source records.")
 article=make_draft(records)
 print("Review draft created:",save_draft(article))
if __name__=="__main__": main()
