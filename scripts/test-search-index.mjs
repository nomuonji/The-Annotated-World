import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { origin, publicUrls, writeSearchFiles } from './build-search-index.mjs';

test('search files omit private, error, and noindex pages', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'annotated-search-'));
  try {
    const pages = ['', 'books/', 'read/example/', 'words/one/', 'workspace/', '404.html', 'books/'].map(pathname => ({ pathname }));
    assert.deepEqual(publicUrls(pages), [origin + '/', origin + '/books/', origin + '/read/example/', origin + '/words/one/']);
    for (const route of ['', 'books', 'read/example', 'words/one']) {
      const folder = path.join(directory, route);
      await mkdir(folder, { recursive: true });
      await writeFile(path.join(folder, 'index.html'), route === 'words/one' ? '<meta name="robots" content="noindex,follow">' : '<html></html>');
    }
    const dir = pathToFileURL(directory + path.sep);
    await writeSearchFiles(dir, pages);
    const xml = await readFile(new URL('sitemap.xml', dir), 'utf8');
    const robots = await readFile(new URL('robots.txt', dir), 'utf8');
    assert.match(xml, /\/read\/example\//);
    assert.doesNotMatch(xml, /workspace|404|words\/one/);
    assert.match(robots, /Sitemap: https:\/\/the-annotated-world\.pages\.dev\/sitemap\.xml/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
