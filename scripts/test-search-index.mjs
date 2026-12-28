import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { origin, publicUrls, writeSearchFiles } from './build-search-index.mjs';

test('search files include public routes and omit the personal workspace and errors', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'annotated-search-'));
  try {
    const pages = ['', 'books/', 'read/example/', 'workspace/', '404.html', 'books/'].map(pathname => ({ pathname }));
    assert.deepEqual(publicUrls(pages), [origin + '/', origin + '/books/', origin + '/read/example/']);
    const dir = pathToFileURL(directory + path.sep);
    await writeSearchFiles(dir, pages);
    const xml = await readFile(new URL('sitemap.xml', dir), 'utf8');
    const robots = await readFile(new URL('robots.txt', dir), 'utf8');
    assert.match(xml, /\/read\/example\//);
    assert.doesNotMatch(xml, /workspace|404/);
    assert.match(robots, /Sitemap: https:\/\/the-annotated-world\.pages\.dev\/sitemap\.xml/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
