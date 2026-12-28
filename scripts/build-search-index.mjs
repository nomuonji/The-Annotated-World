import { readFile, writeFile } from 'node:fs/promises';

export const origin = 'https://the-annotated-world.pages.dev';

export function publicUrls(pages) {
  const urls = new Set();
  for (const page of pages) {
    const pathname = '/' + String(page.pathname || '').replace(/^\/+/, '');
    if (/^\/(?:404(?:\.html)?|workspace)(?:\/|$)/i.test(pathname)) continue;
    const url = new URL(pathname, origin);
    if (url.origin !== origin || url.search || url.hash) continue;
    urls.add(url.href);
  }
  return [...urls].sort();
}

function xmlEscape(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

export async function writeSearchFiles(dir, pages) {
  const urls = [];
  for (const url of publicUrls(pages)) {
    const pathname = new URL(url).pathname;
    const file = new URL('.' + pathname + (pathname.endsWith('/') ? '' : '/') + 'index.html', dir);
    const html = await readFile(file, 'utf8');
    const robots = html.match(/<meta\b[^>]*>/gi) || [];
    if (robots.some(tag => /\bname=["']robots["']/i.test(tag) && /\bnoindex\b/i.test(tag))) continue;
    urls.push(url);
  }
  if (!urls.includes(origin + '/')) throw new Error('Homepage missing from generated routes');
  const entries = urls.map(url => '  <url><loc>' + xmlEscape(url) + '</loc></url>').join('\n');
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + entries + '\n</urlset>\n';
  await Promise.all([
    writeFile(new URL('sitemap.xml', dir), xml),
    writeFile(new URL('robots.txt', dir), 'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n')
  ]);
}
