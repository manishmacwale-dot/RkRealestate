import test from 'node:test';
import assert from 'node:assert/strict';
import { findOverlaps, auditSite, canPublish } from './server.mjs';

test('one-click publishing requires a clean main branch tracking origin/main', () => {
  const ready = { connected: true, rootMatches: true, branch: 'main', upstream: 'origin/main', behind: 0, clean: true };
  assert.equal(canPublish(ready), true);
  assert.equal(canPublish({ ...ready, upstream: null }), false);
  assert.equal(canPublish({ ...ready, behind: 1 }), false);
  assert.equal(canPublish({ ...ready, clean: false }), false);
});

test('findOverlaps ranks relevant existing topics above unrelated guides', () => {
  const articles = [
    { title: 'How to Sell Land in Samastipur', desc: 'Steps to sell your plot and prepare documents', h1: '', body: '' },
    { title: 'Plot Site Visit Checklist', desc: 'Check the road and plot boundaries', h1: '', body: '' },
  ];
  const matches = findOverlaps('sell land in Samastipur documents', articles);
  assert.equal(matches[0].title, 'How to Sell Land in Samastipur');
  assert.ok(matches[0].score > matches[1].score);
});

test('auditSite reports measurable SEO problems from a temporary site', async (t) => {
  const fs = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rk-seo-audit-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'about'));
  await fs.mkdir(path.join(root, 'template'));
  await fs.writeFile(path.join(root, 'about', 'index.html'), '<title>About</title><h1>About RK</h1>');
  await fs.writeFile(path.join(root, 'template', 'shell.html'), '<title>Template</title>');
  await fs.writeFile(path.join(root, 'google-verification.html'), '<title>Verification</title>');
  await fs.writeFile(path.join(root, 'robots.txt'), 'User-agent: *\nAllow: /\n');
  await fs.writeFile(path.join(root, 'sitemap.xml'), '<urlset><url><loc>https://example.com/missing/</loc></url></urlset>');
  const report = await auditSite(root);
  assert.equal(report.checkedPages, 1);
  assert.ok(report.findings.some((item) => item.message === 'Missing meta description.'));
  assert.ok(report.findings.some((item) => item.message === 'Missing canonical URL.'));
  assert.equal(report.findings.find((item) => item.file === 'sitemap.xml')?.level, 'error');
});
