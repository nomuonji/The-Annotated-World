import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const xml = await readFile(path.join(root, 'sitemap.xml'), 'utf8');
const robots = await readFile(path.join(root, 'robots.txt'), 'utf8');
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1].replaceAll('&amp;', '&')));
assert.ok(urls.length > 1, 'Sitemap must contain public pages');
assert.ok(urls.some(url => url.pathname === '/'));
for (const url of urls) {
  assert.equal(url.origin, 'https://the-annotated-world.pages.dev');
  assert.doesNotMatch(url.pathname, /^\/(?:workspace|404)(?:\/|\.|$)/);
  const file = path.join(root, decodeURIComponent(url.pathname), 'index.html');
  await access(file);
  const html = await readFile(file, 'utf8');
  assert.doesNotMatch(html, /<meta[^>]+name=["']robots["'][^>]+noindex/i, url.pathname);
}
const home = await readFile(path.join(root, 'index.html'), 'utf8');
assert.match(home, /google-site-verification/);
assert.match(home, /\/analytics\.js/);
assert.match(robots, /Sitemap: https:\/\/the-annotated-world\.pages\.dev\/sitemap\.xml/);
