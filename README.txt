RK REAL ESTATE - BLOG + SELL-LAND KIT (v3)

WHAT TO DEPLOY (copy these 3 things into your LIVE site folder, keep everything else as it is)
  site/blog/          -> replaces your current /blog/ folder
  site/sell-land/     -> new page: /sell-land/
  site/sitemap.xml    -> built from the sitemap you sent; includes the new URLs
Your other pages (home, about, contact, plots, locations...) are NOT touched.

PUBLISHING A NEW POST EVERY 3 DAYS
  Posts are in content/*.md, each with a date. Run:   python build_blog.py
  Only posts dated today (India time) or earlier go live; the rest stay queued.
  Then copy site/blog/ and site/sitemap.xml to your live folder and deploy.
  If your live sitemap has changed, copy it to site/sitemap.xml first, then run the script.

ADD A POST: copy any file in content/, edit the header (title, desc, h1, category, date, points, alert, faq) and the body.
  faq format:  Question||Answer ## Question||Answer     alert format: Heading||Text
Categories: Buying Guide, Selling Guide, Locality Guides, Why RK Real Estate, Legal & Documents, Land Basics, Building Your Home.

ADD SELL LAND TO YOUR MENU: in your live pages' nav add
  <div class="nav-item"><a href="/sell-land/" class="nav-link">Sell Land</a></div>
and in the footer  <li><a href="/sell-land/">Sell Land</a></li>

LOCAL SEO STUDIO
  Run .github/local-seo-studio/Start Local SEO Studio.bat
  Open http://127.0.0.1:3211. Ollama must be running with a local model installed.
  The Studio checks the existing article catalog for overlap, creates local review drafts,
  and audits the site's HTML metadata and sitemap. Drafts are stored under
  .github/local-seo-studio/drafts/ and are not part of the published site.
  From a clean checkout on the main branch with an origin remote and Git author configured,
  review an article and click Publish once. The Studio adds the article, rebuilds /blog/ and
  sitemap.xml, commits, and pushes to GitHub. Netlify deploys only if its production site
  is linked to that repository and branch. No ranking or Google indexing is guaranteed.
  Run the Studio from the site's clean Git checkout on main. A standalone static export
  without Git metadata cannot publish.

NETLIFY DEPLOYMENT
  netlify.toml runs scripts/build_site.py and publishes public/.
  The build includes the static website, generated blog pages, sell-land page and sitemap;
  source articles, templates and the local SEO Studio are excluded from the deploy.
  Link the existing Netlify site to this GitHub repository with production branch main.
