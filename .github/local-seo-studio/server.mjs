import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const execFileAsync = promisify(execFile);
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const SITE_ROOT = path.resolve(MODULE_DIR, '..', '..');
export const DRAFTS_DIR = path.join(MODULE_DIR, 'drafts');
const OLLAMA_URL = 'http://127.0.0.1:11434';
const PORT = Number(process.env.RK_SEO_STUDIO_PORT || 3211);
const MAX_BODY_BYTES = 32_000;
const pendingDrafts = new Map();

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const CATEGORIES = [
  'Buying Guide',
  'Selling Guide',
  'Locality Guides',
  'Why RK Real Estate',
  'Legal & Documents',
  'Land Basics',
  'Building Your Home',
];

const LOCATIONS = [
  'Samastipur',
  'Samastipur Main Town',
  'Adarsh Nagar',
  'Paper Mill',
  'Kashipur',
  'Jitwarpur',
  'Garuara',
  'Ganga Pur',
  'Magardahi',
  'Gola Road',
  'Punjabi Colony',
  'Dharampur',
  'Mathurapur',
  'Musapur',
  'Vidyapatinagar',
  'Balbhadarpur',
  'Bypass Road',
  'Ramlila Chowk',
  'Station Road',
  'Gandhi Nagar',
  'Nehru Nagar',
  'Ram Nagar',
  'Sanjay Nagar',
  'Rosera',
  'Bibhutipur',
  'Pusa',
  'Tajpur',
  'Warisnagar',
  'Mohiuddinagar',
  'Singhia',
  'Sarairanjan',
  'Hasanpur',
  'Ujiarpur',
  'Bithan',
  'Dalsinghsarai',
  'Mohanpur',
];

const articleSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'description', 'h1', 'intro', 'sections', 'faqs'],
  properties: {
    title: { type: 'string' },
    description: { type: 'string' },
    h1: { type: 'string' },
    intro: { type: 'string' },
    sections: {
      type: 'array',
      minItems: 6,
      maxItems: 9,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['heading', 'paragraphs'],
        properties: {
          heading: { type: 'string' },
          paragraphs: { type: 'array', minItems: 2, maxItems: 4, items: { type: 'string' } },
        },
      },
    },
    faqs: {
      type: 'array',
      minItems: 3,
      maxItems: 5,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['question', 'answer'],
        properties: { question: { type: 'string' }, answer: { type: 'string' } },
      },
    },
  },
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function readFrontMatter(source, filePath) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) throw new Error(`Invalid article front matter: ${path.basename(filePath)}`);
  const fields = Object.fromEntries(match[1].split(/\r?\n/).flatMap((line) => {
    const splitAt = line.indexOf(':');
    return splitAt > 0 ? [[line.slice(0, splitAt).trim(), line.slice(splitAt + 1).trim()]] : [];
  }));
  return { ...fields, slug: path.basename(filePath, '.md'), body: match[2] };
}

export async function readArticles(root = SITE_ROOT) {
  const contentDir = path.join(root, 'content');
  const files = (await fs.readdir(contentDir)).filter((name) => name.endsWith('.md'));
  const articles = [];
  for (const file of files) {
    const fullPath = path.join(contentDir, file);
    const article = readFrontMatter(await fs.readFile(fullPath, 'utf8'), fullPath);
    if (article.kind !== 'page') articles.push(article);
  }
  return articles;
}

function terms(text) {
  return new Set(String(text).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);
}

export function findOverlaps(idea, articles) {
  const inputTerms = terms(idea);
  if (!inputTerms.size) return [];
  return articles.map((article) => {
    const articleTerms = terms(`${article.title} ${article.desc} ${article.h1} ${article.body}`);
    const shared = [...inputTerms].filter((term) => articleTerms.has(term));
    const score = shared.length / Math.max(1, new Set([...inputTerms, ...articleTerms]).size);
    return { title: article.title, slug: article.slug, category: article.category, score, sharedTerms: shared.slice(0, 8) };
  }).sort((a, b) => b.score - a.score).slice(0, 5);
}

function slugify(text) {
  return text.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 78);
}

function articleToMarkdown(article, brief) {
  const faq = article.faqs.map(({ question, answer }) => `${question}||${answer}`).join(' ## ');
  const body = [
    `<p>${escapeHtml(article.intro)}</p>`,
    ...article.sections.flatMap(({ heading, paragraphs }) => [
      `<h2>${escapeHtml(heading)}</h2>`,
      ...paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
    ]),
  ].join('\n');
  const dateParts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  const date = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
  return `---\ntitle: ${article.title.replace(/[\r\n:]/g, ' ')}\ndesc: ${article.description.replace(/[\r\n:]/g, ' ')}\nh1: ${escapeHtml(article.h1.replace(/[\r\n:]/g, ' '))}\ncategory: ${brief.category}\ndate: ${date}\npoints: Share a clear requirement and confirm details before making a decision.|Check property documents with a qualified local professional.|Contact RK Real Estate for current availability and process details.\nfaq: ${faq.replace(/[\r\n]/g, ' ')}\n---\n${body}\n`;
}

async function getGitStatus(root) {
  try {
    const [{ stdout: topLevel }, { stdout: branch }, { stdout: dirty }] = await Promise.all([
      execFileAsync('git', ['-C', root, 'rev-parse', '--show-toplevel']),
      execFileAsync('git', ['-C', root, 'branch', '--show-current']),
      execFileAsync('git', ['-C', root, 'status', '--porcelain', '--untracked-files=normal']),
    ]);
    await execFileAsync('git', ['-C', root, 'remote', 'get-url', 'origin']);
    let upstream = null;
    let behind = null;
    try {
      upstream = (await execFileAsync('git', ['-C', root, 'rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'])).stdout.trim();
      const counts = (await execFileAsync('git', ['-C', root, 'rev-list', '--left-right', '--count', `HEAD...${upstream}`])).stdout.trim().split(/\s+/);
      behind = Number(counts[1] || 0);
    } catch {
      upstream = null;
    }
    return {
      connected: true,
      rootMatches: path.resolve(topLevel.trim()).toLowerCase() === path.resolve(root).toLowerCase(),
      branch: branch.trim(),
      upstream,
      behind,
      clean: dirty.trim().length === 0,
    };
  } catch {
    return { connected: false, rootMatches: false, branch: null, upstream: null, behind: null, clean: false };
  }
}

export function canPublish(git) {
  return git.connected && git.rootMatches && git.branch === 'main' &&
    git.upstream === 'origin/main' && git.behind === 0 && git.clean;
}

async function runGit(args) {
  try {
    return await execFileAsync('git', ['-C', SITE_ROOT, ...args], { timeout: 120_000, maxBuffer: 2_000_000 });
  } catch (error) {
    if (args[0] === 'push') {
      throw new Error('GitHub push failed. Check GitHub sign-in and network access, then push the saved main-branch commit.');
    }
    if (args[0] === 'commit' && /identity|user\.name|user\.email/i.test(`${error.message}\n${error.stderr || ''}`)) {
      throw new Error('Git author name/email is not configured. Set it in Git, then publish again.');
    }
    if (args[0] === 'var') {
      throw new Error('Set your Git author name and email before publishing.');
    }
    throw new Error(`Git ${args[0]} failed. Check the repository setup and try again.`);
  }
}

async function publishArticle(article) {
  const git = await getGitStatus(SITE_ROOT);
  if (!git.connected || !git.rootMatches) throw new HttpError(409, 'Connect this site folder to its GitHub repository before publishing.');
  if (git.branch !== 'main') throw new HttpError(409, 'Publishing is enabled only from the main branch.');
  if (git.upstream !== 'origin/main') throw new HttpError(409, 'Push the initial main branch to GitHub before publishing articles.');
  if (git.behind > 0) throw new HttpError(409, 'This branch is behind GitHub main. Sync it before publishing.');
  if (!git.clean) throw new HttpError(409, 'Commit or save your other Git changes first; publishing requires a clean working tree.');
  if (article.commitSha) {
    await runGit(['push', 'origin', 'main']);
    pendingDrafts.delete(article.draftId);
    return { commitSha: article.commitSha, title: article.title };
  }
  const slug = article.slug;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new HttpError(400, 'The article slug is invalid.');
  const contentFile = path.join(SITE_ROOT, 'content', `${slug}.md`);
  try {
    await fs.access(contentFile);
    throw new HttpError(409, 'An article with this slug already exists. Change the article title before publishing.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const buildDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rk-seo-build-'));
  let contentCreated = false;
  let gitStaged = false;
  let commitSha = null;
  try {
    await runGit(['var', 'GIT_AUTHOR_IDENT']);
    await runGit(['var', 'GIT_COMMITTER_IDENT']);
    await fs.copyFile(path.join(SITE_ROOT, 'sitemap.xml'), path.join(buildDir, 'sitemap.xml'));
    await fs.writeFile(contentFile, article.markdown, { flag: 'wx' });
    contentCreated = true;
    await execFileAsync(process.env.PYTHON || 'python', ['build_blog.py'], {
      cwd: SITE_ROOT,
      env: { ...process.env, RK_BUILD_SITE_DIR: buildDir },
      timeout: 180_000,
      maxBuffer: 5_000_000,
    });
    await fs.cp(path.join(buildDir, 'blog'), path.join(SITE_ROOT, 'blog'), { recursive: true, force: true });
    await fs.cp(path.join(buildDir, 'sell-land'), path.join(SITE_ROOT, 'sell-land'), { recursive: true, force: true });
    await fs.copyFile(path.join(buildDir, 'sitemap.xml'), path.join(SITE_ROOT, 'sitemap.xml'));
    await runGit(['add', '--', `content/${slug}.md`, 'blog', 'sell-land', 'sitemap.xml']);
    gitStaged = true;
    await runGit([
      'commit',
      '-m',
      `Publish Samastipur article: ${article.title.replace(/[\r\n]/g, ' ').slice(0, 120)}`,
      '-m',
      'Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>',
    ]);
    commitSha = (await runGit(['rev-parse', '--short', 'HEAD'])).stdout.trim();
    article.commitSha = commitSha;
    try {
      await runGit(['push', 'origin', 'main']);
    } catch {
      throw new HttpError(502, `Commit ${commitSha} was created locally, but GitHub push failed. Check GitHub sign-in/network, then click Publish again to retry.`);
    }
    pendingDrafts.delete(article.draftId);
    return { commitSha, title: article.title };
  } catch (error) {
    if (contentCreated && !commitSha && !gitStaged) await fs.rm(contentFile, { force: true });
    if (gitStaged && !commitSha) {
      throw new Error(`The article and generated pages are staged locally, but the commit did not complete. Resolve the Git error and finish the commit before publishing another draft. (${error.message})`);
    }
    throw error;
  } finally {
    await fs.rm(buildDir, { recursive: true, force: true });
  }
}

async function ollamaModels() {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) return [];
    const data = await response.json();
    return (data.models || []).map((model) => model.name).filter((name) => name && !/cloud/i.test(name));
  } catch {
    return [];
  }
}

function htmlMetadata(html) {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, ' ').trim() || '';
  const description = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)?.[1] ||
    html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i)?.[1] || '';
  const canonical = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i)?.[1] || '';
  const h1 = (html.match(/<h1\b/gi) || []).length;
  return { title, description, canonical, h1 };
}

async function collectHtmlFiles(dir, prefix = '') {
  let items;
  try {
    items = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const paths = [];
  for (const item of items) {
    if (item.name.startsWith('.') || ['template', 'site'].includes(item.name.toLowerCase())) continue;
    const rel = path.join(prefix, item.name);
    if (item.isDirectory()) paths.push(...await collectHtmlFiles(path.join(dir, item.name), rel));
    else if (item.isFile() && item.name.toLowerCase().endsWith('.html') && !/^google[\w-]+\.html$/i.test(item.name)) paths.push(rel);
  }
  return paths;
}

export async function auditSite(root = SITE_ROOT) {
  const findings = [];
  const pages = [];
  const htmlFiles = await collectHtmlFiles(root);
  for (const file of htmlFiles) {
    const html = await fs.readFile(path.join(root, file), 'utf8');
    const meta = htmlMetadata(html);
    pages.push({ file, ...meta });
    if (!meta.title) findings.push({ level: 'error', file, message: 'Missing page title.' });
    if (!meta.description) findings.push({ level: 'error', file, message: 'Missing meta description.' });
    if (!meta.canonical) findings.push({ level: 'warning', file, message: 'Missing canonical URL.' });
    if (meta.h1 !== 1) findings.push({ level: 'warning', file, message: `Expected one H1; found ${meta.h1}.` });
  }
  for (const [label, field] of [['title', 'title'], ['description', 'description']]) {
    const duplicates = new Map();
    for (const page of pages) {
      const value = page[field].toLowerCase().trim();
      if (!value) continue;
      duplicates.set(value, [...(duplicates.get(value) || []), page.file]);
    }
    for (const [value, files] of duplicates) {
      if (files.length > 1) findings.push({ level: 'warning', file: files.join(', '), message: `Duplicate ${label}: "${value}".` });
    }
  }
  const sitemapPath = path.join(root, 'sitemap.xml');
  try {
    const sitemap = await fs.readFile(sitemapPath, 'utf8');
    const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]);
    if (!urls.length) findings.push({ level: 'error', file: 'sitemap.xml', message: 'No URLs found in sitemap.' });
    for (const url of urls) {
      const pathname = new URL(url).pathname;
      const diskPath = path.join(root, pathname, 'index.html');
      try {
        await fs.access(diskPath);
      } catch {
        findings.push({ level: 'error', file: 'sitemap.xml', message: `Sitemap URL has no matching index.html: ${pathname}` });
      }
    }
  } catch {
    findings.push({ level: 'error', file: 'sitemap.xml', message: 'Sitemap file is missing or unreadable.' });
  }
  try {
    const robots = await fs.readFile(path.join(root, 'robots.txt'), 'utf8');
    if (!/sitemap\s*:/i.test(robots)) findings.push({ level: 'warning', file: 'robots.txt', message: 'No sitemap declaration found.' });
  } catch {
    findings.push({ level: 'warning', file: 'robots.txt', message: 'robots.txt is missing.' });
  }
  return {
    checkedPages: pages.length,
    errors: findings.filter((finding) => finding.level === 'error').length,
    warnings: findings.filter((finding) => finding.level === 'warning').length,
    findings,
  };
}

function sendJson(response, status, data) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(JSON.stringify(data));
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('Request is too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function generateArticle({ model, category, location, idea, intent, targetWords }) {
  const articles = await readArticles();
  const existing = articles.map((article) => `${article.title}: ${article.desc}`).join('\n');
  const userPrompt = [
    `Create an original, useful real-estate article for RK Real Estate, a local land and plot business in Samastipur, Bihar.`,
    `Reader intent: ${intent}. Category: ${category}. Location focus: ${location}.`,
    `User's topic/keyword: ${idea}. Target about ${targetWords} words in the introduction and article sections, excluding FAQs; acceptable range is ${Math.round(targetWords * 0.85)}-${Math.round(targetWords * 1.15)} words.`,
    `Write a 70-100 word introduction and 6-8 practical sections. Each section must have 2-3 substantive paragraphs of about 60-100 words each for a 700-word target; scale paragraph detail with the requested length. Add 3-4 concise FAQs after the article.`,
    `Do not stop after a short outline. Cover concrete reader decisions, checks, trade-offs, and next steps without repeating the same advice.`,
    `Write in clear English with occasional natural Hindi search phrases only where useful. Do not keyword-stuff.`,
    `Use only facts in the provided site content or the brief. Do not invent rates, inventory, customer results, guarantees, legal rules, or RK services. Say details must be confirmed if not known.`,
    `Do not claim titles are verified/clear unless confirmed for a specific listing. Do not give legal advice; recommend independent document checks by a qualified professional.`,
    `Do not claim this article will rank or that Google indexing is guaranteed.`,
    `Avoid duplicating these published titles and summaries; choose a genuinely distinct angle:\n${existing}`,
    `Return only JSON matching the requested schema. Include an accurate SEO title, a specific 140-160 character description, a human H1, a useful intro, sections, and FAQs.`,
  ].join('\n\n');
  const requestArticle = async (messages) => {
    const response = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(600_000),
      body: JSON.stringify({
        model,
        stream: false,
        format: articleSchema,
        keep_alive: '20m',
        options: { temperature: 0.35, num_predict: Math.min(12_500, Math.max(4_000, Math.round(targetWords * 4.5))) },
        messages,
      }),
    });
    if (!response.ok) throw new Error(`Local model request failed: ${response.status} ${response.statusText}`);
    const result = await response.json();
    try {
      return JSON.parse(result.message?.content || '');
    } catch {
      throw new Error('The local model returned an invalid article response. Try again with another installed model.');
    }
  };
  const systemMessage = { role: 'system', content: 'You are a careful local SEO editor. Prioritize factual accuracy, reader usefulness, and distinct search intent over keyword repetition.' };
  let article = await requestArticle([systemMessage, { role: 'user', content: userPrompt }]);
  const measureWords = (draft) => `${draft.intro || ''} ${(draft.sections || []).flatMap((section) => [section.heading, ...(section.paragraphs || [])]).join(' ')}`.trim().split(/\s+/).filter(Boolean).length;
  let wordCount = measureWords(article);
  if (wordCount < targetWords * 0.8) {
    article = await requestArticle([
      systemMessage,
      {
        role: 'user',
        content: `Expand this short draft to approximately ${targetWords} words in its introduction and sections, excluding FAQs. It currently has about ${wordCount} words. Add useful, non-repetitive practical details, keep the same factual caution, and return the complete revised article in the required JSON structure:\n${JSON.stringify(article)}`,
      },
    ]);
    wordCount = measureWords(article);
  }
  if (!article.title || !article.description || !article.h1 || !Array.isArray(article.sections) || article.sections.length < 6) {
    throw new Error('The local model response is incomplete. Try again or choose another model.');
  }
  article.wordCount = wordCount;
  article.targetWords = targetWords;
  article.isShort = wordCount < targetWords * 0.8;
  article.slug = slugify(article.title);
  article.overlaps = findOverlaps(`${article.title} ${article.description} ${idea}`, articles);
  article.category = category;
  article.location = location;
  article.markdown = articleToMarkdown(article, { category });
  article.draftId = randomUUID();
  pendingDrafts.set(article.draftId, article);
  while (pendingDrafts.size > 30) pendingDrafts.delete(pendingDrafts.keys().next().value);
  return article;
}

async function handleApi(request, response, pathname) {
  const origin = request.headers.origin;
  if (origin && origin !== `http://127.0.0.1:${PORT}` && origin !== `http://localhost:${PORT}`) {
    sendJson(response, 403, { error: 'Requests must come from the local SEO Studio.' });
    return;
  }
  if (request.method === 'GET' && pathname === '/api/status') {
    const [models, articles, git] = await Promise.all([ollamaModels(), readArticles(), getGitStatus(SITE_ROOT)]);
    sendJson(response, 200, {
      models,
      articleCount: articles.length,
      locations: LOCATIONS,
      categories: CATEGORIES,
      gitConnected: git.connected,
      publishEnabled: canPublish(git),
      publishMessage: !git.connected
        ? 'Connect this site folder to GitHub.'
        : !git.rootMatches
          ? 'Open the SEO Studio from the GitHub checkout.'
          : git.branch !== 'main'
            ? 'Switch to the main branch to publish.'
            : git.upstream !== 'origin/main'
              ? 'Push the initial main branch to GitHub first.'
              : git.behind > 0
                ? 'Sync with GitHub main before publishing.'
                : !git.clean
              ? 'Commit other changes before publishing.'
              : 'Ready to push approved articles to main.',
    });
    return;
  }
  if (request.method === 'GET' && pathname === '/api/audit') {
    sendJson(response, 200, await auditSite());
    return;
  }
  if (request.method === 'POST' && pathname === '/api/overlap') {
    const body = await readJson(request);
    if (typeof body.idea !== 'string' || body.idea.trim().length < 4) {
      sendJson(response, 400, { error: 'Enter a topic or keyword of at least four characters.' });
      return;
    }
    sendJson(response, 200, { matches: findOverlaps(body.idea, await readArticles()) });
    return;
  }
  if (request.method === 'POST' && pathname === '/api/generate') {
    const body = await readJson(request);
    if (!CATEGORIES.includes(body.category) || !LOCATIONS.includes(body.location) ||
        typeof body.idea !== 'string' || body.idea.trim().length < 4 ||
        !['Buying', 'Selling', 'Local information'].includes(body.intent) ||
        !Number.isInteger(Number(body.targetWords)) || Number(body.targetWords) < 400 || Number(body.targetWords) > 2500 ||
        typeof body.model !== 'string' || !(await ollamaModels()).includes(body.model)) {
      sendJson(response, 400, { error: 'Choose a valid model, category, location, search intent, length, and topic.' });
      return;
    }
    sendJson(response, 200, await generateArticle({ ...body, idea: body.idea.trim() }));
    return;
  }
  if (request.method === 'POST' && pathname === '/api/save-draft') {
    const body = await readJson(request);
    if (typeof body.markdown !== 'string' || body.markdown.length < 500 || body.markdown.length > 32_000 ||
        typeof body.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug)) {
      sendJson(response, 400, { error: 'The draft is incomplete or has an invalid filename.' });
      return;
    }
    await fs.mkdir(DRAFTS_DIR, { recursive: true });
    const filename = `${body.slug}.md`;
    const destination = path.join(DRAFTS_DIR, filename);
    try {
      await fs.writeFile(destination, body.markdown, { flag: 'wx' });
    } catch (error) {
      if (error.code === 'EEXIST') {
        sendJson(response, 409, { error: 'A draft with this name already exists. Change the article title or save your copy locally.' });
        return;
      }
      throw error;
    }
    sendJson(response, 201, { saved: true, filename });
    return;
  }
  if (request.method === 'POST' && pathname === '/api/publish') {
    const body = await readJson(request);
    if (body.approved !== true || typeof body.draftId !== 'string') {
      sendJson(response, 400, { error: 'Review the article and approve publishing before continuing.' });
      return;
    }
    const article = pendingDrafts.get(body.draftId);
    if (!article) {
      sendJson(response, 404, { error: 'This draft is no longer available. Generate it again before publishing.' });
      return;
    }
    const result = await publishArticle(article);
    sendJson(response, 200, {
      ...result,
      message: 'Pushed to GitHub main. Netlify will deploy automatically if this repository is connected to its production branch.',
    });
    return;
  }
  sendJson(response, 404, { error: 'API route not found.' });
}

function createServer() {
  return http.createServer(async (request, response) => {
    try {
      const pathname = new URL(request.url, `http://127.0.0.1:${PORT}`).pathname;
      if (pathname.startsWith('/api/')) {
        await handleApi(request, response, pathname);
        return;
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        sendJson(response, 405, { error: 'Only GET and HEAD are supported for static files.' });
        return;
      }
      const requestedPath = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
      const target = path.resolve(MODULE_DIR, requestedPath.slice(1));
      const base = MODULE_DIR;
      if (!target.startsWith(`${base}${path.sep}`)) {
        response.writeHead(403);
        response.end('Forbidden');
        return;
      }
      const stat = await fs.stat(target);
      if (!stat.isFile()) throw new Error('Not found');
      const contentType = target.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8';
      response.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(request.method === 'HEAD' ? undefined : await fs.readFile(target));
    } catch (error) {
      if (!response.headersSent) sendJson(response, error.status || (error instanceof SyntaxError ? 400 : 500), { error: error.message || 'Request failed.' });
      else response.end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const server = createServer();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`RK Real Estate SEO Studio: http://127.0.0.1:${PORT}`);
    console.log('Local-only preview and draft saving enabled; GitHub/Netlify publishing is not connected.');
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => server.close(() => process.exit(0)));
  }
}
