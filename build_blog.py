#!/usr/bin/env python3
"""RK Real Estate blog + landing-page builder.
Reads content/*.md, writes site/blog/... and site/<page>/ (kind: page), and updates site/sitemap.xml.
Posts dated today (India time) or earlier go live; later ones stay queued.
Usage: python build_blog.py [YYYY-MM-DD]"""
import re, os, sys, json, glob, html, shutil, datetime, urllib.parse
D='https://www.rkrealestatespj.com'; SITE=os.environ.get('RK_BUILD_SITE_DIR','site'); PH='917903760419'; E=html.escape
now=datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)+datetime.timedelta(hours=5,minutes=30)
TODAY=sys.argv[1] if len(sys.argv)>1 else now.strftime('%Y-%m-%d')
ICON={'Buying Guide':'🏡','Selling Guide':'💰','Locality Guides':'📍','Why RK Real Estate':'⭐','Legal & Documents':'⚖️','Land Basics':'📐','Building Your Home':'🧱'}
ORDER=list(ICON)
def parse(fn):
    t=open(fn,encoding='utf-8').read(); _,fm,body=t.split('---\n',2)
    d={k.strip():v.strip() for k,v in (l.split(':',1) for l in fm.strip().split('\n') if ':' in l)}
    d['slug']=os.path.basename(fn)[:-3]; d['body']=body.strip(); d['kind']=d.get('kind','post')
    d['points']=[p for p in d.get('points','').split('|') if p]; d['pinned']=d.get('pinned')=='yes'
    d['faq']=[tuple(x.split('||',1)) for x in d.get('faq','').split(' ## ') if '||' in x]
    d['mins']=max(2,round(len(re.sub(r'<[^>]+>',' ',body).split())/200)); return d
allc=[parse(f) for f in sorted(glob.glob('content/*.md'))]
posts=sorted([p for p in allc if p['kind']=='post' and p['date']<=TODAY],key=lambda p:(p['date'],p['slug']),reverse=True)
pages=[p for p in allc if p['kind']=='page']
nice=lambda d:datetime.date.fromisoformat(d).strftime('%d %b %Y').lstrip('0')
shell=open('template/shell.html',encoding='utf-8').read(); track=open('template/tracking.html',encoding='utf-8').read()
pre=shell[:shell.index('<section class="page-banner">')]; post=shell[shell.index('<footer>'):]
pre=re.sub(r'<!-- ── CONTENT\.JSON LOADER.*?</script>','',pre,flags=re.S)
pre=re.sub(r'<script type="application/ld\+json">.*?</script>\s*','',pre,flags=re.S)
CSS=open('template/blog.css',encoding='utf-8').read()
WAJS="""<script>document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href*="wa.me"],a[href^="tel:"]');if(!a)return;var w=a.href.indexOf('wa.me')>-1;try{if(typeof gtag==='function'){gtag('event','conversion',{'send_to':'AW-17742042555/xAUzCLKFsfcbELuriIxC'});gtag('event',w?'whatsapp_blog':'call_blog',{'event_category':'engagement','page':location.pathname})}if(typeof clarity==='function')clarity('event',w?'whatsapp_blog':'call_blog')}catch(_){}});</script>
"""
def wa(msg): return f'https://wa.me/{PH}?text='+urllib.parse.quote(msg)
def crumbs(items): return {"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":i+1,"name":n,"item":u} for i,(n,u) in enumerate(items)]}
def write(path,title,desc,crumb,chip,h1,sub,body,ld):
    url=D+path; h=pre
    for pat,val in [(r'(<title id="page-title">).*?(</title>)',E(title)),(r'(id="page-desc" name="description" content=")[^"]*',E(desc,quote=True)),(r'(id="og-title" property="og:title" content=")[^"]*',E(title,quote=True)),(r'(id="og-desc" property="og:description" content=")[^"]*',E(desc,quote=True)),(r'(id="tw-title" name="twitter:title" content=")[^"]*',E(title,quote=True)),(r'(id="tw-desc" name="twitter:description" content=")[^"]*',E(desc,quote=True)),(r'(rel="canonical" href=")[^"]*',url),(r'(id="og-url" property="og:url" content=")[^"]*',url)]:
        h=re.sub(pat,lambda m:m.group(1)+val+(m.group(2) if m.lastindex>1 else ''),h,1)
    ldj=''.join('<script type="application/ld+json">\n'+json.dumps(x,indent=2,ensure_ascii=False)+'\n</script>\n' for x in ld)
    blk=track+'<style>\n'+CSS+'</style>\n'+ldj
    mk='</head>' if '</head>' in h else '<body>'
    assert mk in h, 'no head/body marker in template'
    h=h.replace(mk,blk+mk,1)
    ban=f'<section class="page-banner">\n  <div class="page-crumb"><a href="/">Home</a> &nbsp;›&nbsp; {crumb}</div>\n  <div style="margin:10px 0 0"><span class="rk-chip">{chip}</span></div>\n  <h1 class="page-banner-title">{h1}</h1>\n  <p class="page-banner-sub">{sub}</p>\n</section>\n'
    p=f'{SITE}{path}index.html'; os.makedirs(os.path.dirname(p),exist_ok=True)
    open(p,'w',encoding='utf-8').write(h+ban+body+'\n'+WAJS+post)
def card(p): return f'<a class="rk-card" href="/blog/{p["slug"]}/"><div class="art">{ICON.get(p["category"],"📝")}</div><div class="in"><span class="rk-chip">{E(p["category"])}</span><h3>{E(p["title"])}</h3><p>{E(p["desc"])}</p><div class="rk-meta"><span>📅 {nice(p["date"])}</span><span>⏱️ {p["mins"]} min</span></div><span class="more">Read article →</span></div></a>'
def faq_html(p):
    if not p['faq']: return '',None
    h='<section class="rk-sec"><h2>❓ FAQ — '+E(p['title'].split('|')[0].split(':')[0])+'</h2>'+''.join(f'<details class="rk-faq"><summary>{E(q)}</summary><p>{E(a)}</p></details>' for q,a in p['faq'])+'</section>'
    return h,{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":q,"acceptedAnswer":{"@type":"Answer","text":a}} for q,a in p['faq']]}
NOTE='<p class="rk-note">General information, not legal advice. Rules, fees and procedures change, so confirm current requirements with the Sub-Registrar office, the Bihar land records portal or a qualified property lawyer before you pay or sign.</p>'
def cta(p):
    sell=p['category']=='Selling Guide' or p['slug']=='sell-land'
    msg=p.get('wa') or ('Hi RK Real Estate, I want to sell my land/plot in Samastipur. Please guide me.' if sell else f'Hi RK Real Estate, I read "{p["title"]}" and need help with land in Samastipur.')
    h='Want to sell your land in Samastipur?' if sell else 'Looking to buy or sell land in Samastipur?'
    return f'<section class="rk-cta"><h2>{h}</h2><p>Tell us your area, plot size and budget or expected price. Our team replies on WhatsApp with clear next steps.</p><a class="rk-btn wa" href="{wa(msg)}" target="_blank" rel="noopener">💬 WhatsApp Us</a><a class="rk-btn" href="tel:+{PH}">📞 Call +91 79037 60419</a><div class="rk-links"><a href="/buy-land/">Buy land</a> · <a href="/sell-land/">Sell land</a> · <a href="/plots/">Available plots</a> · <a href="/locations/">Locations</a></div></section>'
def article(p,rel):
    body=re.sub(r'<a href="/blog/([a-z0-9-]+)/">(.*?)</a>',lambda m:m.group(0) if m.group(1) in LIVE else m.group(2),p['body'])
    for o,n in [('/about.html','/about/'),('/contact.html','/contact/'),('/faq.html','/faq/')]: body=body.replace(o,n)
    heads=re.findall(r'<h2>(.*?)</h2>',body); ids=[]
    for h2 in heads:
        sid=re.sub(r'[^a-z0-9]+','-',re.sub(r'<[^>]+>','',h2).lower()).strip('-')[:40] or 's'; ids.append((sid,re.sub(r'<[^>]+>','',h2))); body=body.replace(f'<h2>{h2}</h2>',f'<h2 id="{sid}">{h2}</h2>',1)
    m=re.match(r'\s*(<p>.*?</p>)(.*)',body,re.S); intro,rest=(m.group(1),m.group(2)) if m else ('',body)
    alert=''
    if p.get('alert') and '||' in p['alert']:
        t,x=p['alert'].split('||',1); alert=f'<div class="rk-alert"><b>🚨 {E(t)}</b><p>{E(x)}</p></div>'
    key='<div class="rk-key"><b>⚡ Quick answer</b><ul>'+''.join(f'<li>{E(x)}</li>' for x in p['points'])+'</ul></div>' if p['points'] else ''
    toc='<nav class="rk-toc" aria-label="In this guide"><b>In this guide</b>'+''.join(f'<a href="#{a}">{E(b)}</a>' for a,b in ids)+'</nav>' if len(ids)>2 else ''
    fh,fld=faq_html(p)
    relh='<section class="rk-sec"><h2>📚 Related articles</h2><div class="rk-rel">'+''.join(f'<a href="/blog/{q["slug"]}/"><span>{ICON.get(q["category"],"📝")}</span>{E(q["title"])}</a>' for q in rel)+'</div></section>' if rel else ''
    return f'<main class="rk"><article class="rk-body">{intro}{alert}{key}{toc}{rest}</article>{cta(p)}{fh}{relh}{NOTE}</main>',fld
LIVE={p['slug'] for p in posts}
shutil.rmtree(f'{SITE}/blog',ignore_errors=True)
for i,p in enumerate(posts):
    rel=[q for q in posts if q is not p]; rel.sort(key=lambda q:(q['category']!=p['category'],-int(q['date'].replace('-','')))); rel=rel[:4]
    main,fld=article(p,rel); url=f'{D}/blog/{p["slug"]}/'
    ld=[{"@context":"https://schema.org","@type":"BlogPosting","headline":p['title'],"description":p['desc'],"datePublished":p['date'],"dateModified":p['date'],"mainEntityOfPage":url,"articleSection":p['category'],"author":{"@type":"Organization","name":"RK Real Estate","url":D+"/"},"publisher":{"@type":"Organization","name":"RK Real Estate","logo":{"@type":"ImageObject","url":D+"/logo.png"}}},crumbs([("Home",D+"/"),("Blog",D+"/blog/"),(p['title'],url)])]+([fld] if fld else [])
    write(f'/blog/{p["slug"]}/',p['title']+' | RK Real Estate',p['desc'],f'<a href="/blog/">Blog</a> &nbsp;›&nbsp; {E(p["category"])}',f'{ICON.get(p["category"],"")} {E(p["category"])}',p['h1'],f'📅 {nice(p["date"])} &nbsp;|&nbsp; ⏱️ {p["mins"]} min read &nbsp;|&nbsp; 📍 Samastipur, Bihar',main,ld)
for p in pages:
    main,fld=article(p,posts[:4]); path=p['path']; url=D+path
    ld=[{"@context":"https://schema.org","@type":"Service","name":p['title'],"description":p['desc'],"url":url,"areaServed":"Samastipur, Bihar","provider":{"@type":"RealEstateAgent","name":"RK Real Estate","url":D+"/","telephone":"+917903760419"}},crumbs([("Home",D+"/"),(p['title'],url)])]+([fld] if fld else [])
    write(path,p['title']+' | RK Real Estate',p['desc'],E(p['crumb']),p.get('chip',''),p['h1'],p.get('sub',''),main,ld)
# blog index
cats=[c for c in ORDER if any(p['category']==c for p in posts)]
slugc=lambda c:re.sub(r'[^a-z0-9]+','-',c.lower()).strip('-')
stats=f'<div class="rk-stats"><div><b>{len(posts)}+</b><span>Articles</span></div><div><b>{len(cats)}</b><span>Topics</span></div><div><b>Buy &amp; Sell</b><span>Land in Samastipur</span></div></div>'
split='<div class="rk-split"><a href="/buy-land/"><b>🏡 I want to buy land</b><span>Plots, land and area guides →</span></a><a href="/sell-land/"><b>💰 I want to sell land</b><span>List your plot with RK →</span></a></div>'
filt='<div class="rk-filters"><span>Filter:</span><a href="/blog/">All</a>'+''.join(f'<a href="#{slugc(c)}">{ICON[c]} {E(c)}</a>' for c in cats)+'</div>'
pins=[p for p in posts if p['pinned']][:2]
feat='<div class="rk-feats">'+''.join(f'<a class="rk-feat" href="/blog/{p["slug"]}/"><span class="rk-chip">⭐ Most read · {E(p["category"])}</span><h2>{E(p["title"])}</h2><p>{E(p["desc"])}</p><div class="rk-meta"><span>📅 {nice(p["date"])}</span><span>⏱️ {p["mins"]} min</span></div></a>' for p in pins)+'</div>' if pins else ''
sec=lambda t,i,items:f'<section id="{i}" class="rk-sec"><h2>{t}</h2><div class="rk-grid">'+''.join(card(q) for q in items)+'</div></section>'
secs=sec(f'🆕 Latest — {nice(posts[0]["date"])}','latest',[p for p in posts if p not in pins][:6])+''.join(sec(f'{ICON[c]} {E(c)}',slugc(c),[p for p in posts if p['category']==c]) for c in cats)
idxmain=f'<main class="rk rk-wide">{stats}{split}{filt}{feat}{secs}{cta({"slug":"blog","category":"","title":"blog"})}</main>'
write('/blog/','Samastipur Land Buying & Selling Blog | RK Real Estate','Guides on how to buy land and sell land in Samastipur: plot prices, documents, registry, localities and why choose RK Real Estate.','Blog','📝 Free guides — Samastipur','RK Real Estate <em>Blog</em>','Buy land, sell land and plot guides for Samastipur, Bihar — new article every 3 days.',idxmain,
 [{"@context":"https://schema.org","@type":"Blog","name":"RK Real Estate Blog","url":D+"/blog/","blogPost":[{"@type":"BlogPosting","headline":p['title'],"url":f'{D}/blog/{p["slug"]}/',"datePublished":p['date']} for p in posts]},crumbs([("Home",D+"/"),("Blog",D+"/blog/")])])
# sitemap
sm=''.join(l for l in open(f'{SITE}/sitemap.xml',encoding='utf-8').read().splitlines(True) if '/blog/' not in l and not any(('<loc>'+D+p['path']+'</loc>') in l for p in pages))
add=f'  <url><loc>{D}/blog/</loc><lastmod>{posts[0]["date"]}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>\n'+''.join(f'  <url><loc>{D}{p["path"]}</loc><lastmod>{TODAY}</lastmod><changefreq>monthly</changefreq><priority>0.9</priority></url>\n' for p in pages)+''.join(f'  <url><loc>{D}/blog/{p["slug"]}/</loc><lastmod>{p["date"]}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>\n' for p in posts)
open(f'{SITE}/sitemap.xml','w',encoding='utf-8').write(sm.replace('</urlset>',add+'</urlset>'))
q=sorted([p for p in allc if p['kind']=='post' and p['date']>TODAY],key=lambda p:p['date'])
print(f'Published {len(posts)} posts + {len(pages)} page(s) as of {TODAY}. Queued: '+(', '.join(f"{x['date']} {x['slug']}" for x in q) or 'none'))
