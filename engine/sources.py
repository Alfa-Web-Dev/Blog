"""Metadata-first adapters for ten public research sources."""
import os, requests
TIMEOUT=18
HEADERS={"User-Agent":"AutomatedBlogEngine/2.0 (research and attribution)"}
def get_json(url,params=None):
 r=requests.get(url,params=params,headers=HEADERS,timeout=TIMEOUT); r.raise_for_status(); return r.json()
def safe(name,fn,out):
 try: out.extend({"source":name,**x} for x in fn()[:3])
 except Exception as e: print(f"[source skipped] {name}: {type(e).__name__}: {e}")
def wikipedia():
 d=get_json("https://en.wikipedia.org/api/rest_v1/page/random/summary")
 return [{"title":d.get("title"),"summary":d.get("extract","")[:1600],"url":d.get("content_urls",{}).get("desktop",{}).get("page",""),"license_note":"Wikipedia text is generally CC BY-SA; verify attribution/share-alike."}]
def internet_archive():
 d=get_json("https://archive.org/advancedsearch.php",{"q":"mediatype:texts AND year:[2018 TO 2026]","fl[]":["identifier","title","year","creator"],"rows":3,"output":"json"})
 return [{"title":x.get("title"),"summary":f"Archive record ({x.get('year','date unknown')}); creator: {x.get('creator','not listed')}.","url":"https://archive.org/details/"+x.get("identifier",""),"license_note":"Check item-level rights; availability is not a reuse licence."} for x in d.get("response",{}).get("docs",[])]
def wikidata():
 query='SELECT ?item ?itemLabel ?desc WHERE { ?item wdt:P31 wd:Q5; wdt:P569 ?dob. OPTIONAL { ?item schema:description ?desc FILTER(LANG(?desc)="en") } SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } ORDER BY DESC(?dob) LIMIT 3'
 d=get_json("https://query.wikidata.org/sparql",{"query":query,"format":"json"})
 rows=d.get("results",{}).get("bindings",[])
 return [{"title":x.get("itemLabel",{}).get("value","Wikidata item"),"summary":x.get("desc",{}).get("value","Wikidata knowledge graph entity."),"url":x.get("item",{}).get("value","https://www.wikidata.org/"),"license_note":"Wikidata structured data is CC0; linked media may have separate rights."} for x in rows]
def nasa():
 d=get_json("https://api.nasa.gov/planetary/apod",{"api_key":os.getenv("NASA_API_KEY","DEMO_KEY")})
 return [{"title":d.get("title"),"summary":d.get("explanation","")[:1600],"url":d.get("url","https://apod.nasa.gov/"),"license_note":"NASA media rights vary; verify credits and third-party material."}]
def world_bank():
 d=get_json("https://api.worldbank.org/v2/country/IND/indicator/SP.POP.TOTL",{"format":"json","per_page":4})
 rows=d[1] if isinstance(d,list) and len(d)>1 and d[1] else []
 return [{"title":f"India population — World Bank ({x.get('date')})","summary":f"Indicator SP.POP.TOTL reports {x.get('value')} for India in {x.get('date')}.","url":"https://data.worldbank.org/indicator/SP.POP.TOTL?locations=IN","license_note":"Cite indicator and check World Bank terms."} for x in rows[:3]]
def owid():
 import csv,io
 url="https://ourworldindata.org/grapher/life-expectancy.csv"
 response=requests.get(url,params={"tab":"table","time":"latest"},headers=HEADERS,timeout=TIMEOUT)
 response.raise_for_status()
 rows=list(csv.DictReader(io.StringIO(response.text)))
 chosen=[x for x in rows if x.get("Entity") in ("World","India","China","United States")]
 if not chosen: chosen=rows[:3]
 return [{"title":f"Life expectancy — {x.get('Entity','Country')} ({x.get('Year','latest')})","summary":f"Our World in Data's life expectancy dataset reports {x.get('Life expectancy','a value not listed')} years for {x.get('Entity','this location')} in {x.get('Year','the latest year available')}.","url":"https://ourworldindata.org/grapher/life-expectancy","license_note":"Check the chart page for underlying source and CC BY attribution requirements."} for x in chosen[:3]]
def loc():
 d=get_json("https://www.loc.gov/search/",{"fo":"json","q":"science history","c":3})
 return [{"title":x.get("title"),"summary":str(x.get("description",["Library of Congress catalogue record."])[0])[:1100],"url":x.get("id","https://www.loc.gov/"),"license_note":"Rights vary by item; check the rights advisory."} for x in d.get("results",[])[:3]]
def pubmed():
 p={"db":"pubmed","term":"open access review[filter]","retmode":"json","retmax":3,"tool":"AutomatedBlogEngine","email":os.getenv("NCBI_EMAIL","not-provided@example.com")}
 ids=get_json("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi",p).get("esearchresult",{}).get("idlist",[])
 if not ids:return []
 d=get_json("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi",{"db":"pubmed","id":",".join(ids),"retmode":"json","tool":"AutomatedBlogEngine","email":p["email"]}).get("result",{})
 return [{"title":d[i].get("title"),"summary":f"PubMed record. Journal: {d[i].get('fulljournalname','')}; date: {d[i].get('pubdate','')}. Consult abstract and limitations.","url":f"https://pubmed.ncbi.nlm.nih.gov/{i}/","license_note":"PubMed indexing does not make full text public domain."} for i in ids if i in d]
def crossref():
 d=get_json("https://api.crossref.org/works",{"query":"climate change research","rows":3,"mailto":os.getenv("CROSSREF_MAILTO","not-provided@example.com")})
 return [{"title":(x.get("title") or ["Untitled scholarly work"])[0],"summary":f"Scholarly metadata record. DOI: {x.get('DOI','not listed')}.","url":x.get("URL","https://www.crossref.org/"),"license_note":"Metadata is not article text; publisher rights apply."} for x in d.get("message",{}).get("items",[])]
def europeana():
 key=os.getenv("EUROPEANA_API_KEY")
 if not key: raise RuntimeError("EUROPEANA_API_KEY is not configured")
 d=get_json("https://api.europeana.eu/record/v2/search.json",{"wskey":key,"query":"what:history","rows":3,"qf":"LANGUAGE:en"})
 return [{"title":x.get("title",["Europeana item"])[0],"summary":f"Cultural heritage record from {x.get('dataProvider','a contributing institution')}.","url":x.get("guid","https://www.europeana.eu/"),"license_note":"Check item-level rights before reuse."} for x in d.get("items",[])[:3]]
def collect():
 out=[]
 for name,fn in [("Wikipedia",wikipedia),("Internet Archive",internet_archive),("Wikidata",wikidata),("NASA",nasa),("World Bank",world_bank),("Our World in Data",owid),("Library of Congress",loc),("PubMed / NCBI",pubmed),("Crossref",crossref),("Europeana",europeana)]: safe(name,fn,out)
 return out
