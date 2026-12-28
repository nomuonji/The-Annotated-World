import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/analytics.js', import.meta.url), 'utf8');
const idFor = {
  'the-annotated-world.pages.dev': 'G-CGV6ENKZBM',
  'zh-cn.chon-mage.com': 'G-054F7TZPKC',
  'zh-tw.chon-mage.com': 'G-12SCR70KLG',
  'zh-hk.chon-mage.com': 'G-9WMQEMMRCN'
};

function browser(host, disabled = false) {
  const scripts = [];
  const storage = new Map(disabled ? [['site-analytics-disabled-v1', 'yes']] : []);
  let onReady;
  const control = {
    checked: false,
    addEventListener(_name, fn) { this.change = fn; }
  };
  const window = {
    location: new URL('https://' + host + '/read/example/?search=private#section'),
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    }
  };
  const document = {
    referrer: 'https://www.google.com/search?q=private',
    head: { appendChild: script => scripts.push(script) },
    createElement: tag => ({ tag }),
    addEventListener: (_name, fn) => { onReady = fn; },
    querySelectorAll: () => [control]
  };
  vm.runInNewContext(source, { window, document, URL, Date, encodeURIComponent });
  if (onReady) onReady();
  return { window, scripts, storage, control };
}

test('only the configured production hosts load their own measurement ID', () => {
  for (const host of ['the-annotated-world.pages.dev']) {
    const id = idFor[host];
    assert.ok(source.includes(host), 'Missing host ' + host);
    const b = browser(host);
    assert.equal(b.scripts.length, 1);
    assert.equal(b.scripts[0].src, 'https://www.googletagmanager.com/gtag/js?id=' + id);
    const config = b.window.dataLayer[1];
    assert.equal(config[0], 'config');
    assert.equal(config[1], id);
    assert.equal(config[2].page_location, 'https://' + host + '/read/example/');
    assert.equal(config[2].page_referrer, 'https://www.google.com/');
    assert.equal(config[2].allow_google_signals, false);
  }
  assert.equal(browser('preview.pages.dev').scripts.length, 0);
});

test('the browser can disable and re-enable measurement', () => {
  const host = Object.keys(idFor).find(name => source.includes(name));
  assert.ok(host);
  const b = browser(host, true);
  assert.equal(b.scripts.length, 0);
  assert.equal(b.control.checked, true);
  b.control.checked = false;
  b.control.change();
  assert.equal(b.scripts.length, 1);
  b.control.checked = true;
  b.control.change();
  assert.equal(b.window['ga-disable-' + idFor[host]], true);
  assert.equal(b.storage.get('site-analytics-disabled-v1'), 'yes');
  b.control.checked = false;
  b.control.change();
  assert.equal(b.scripts.length, 1);
  assert.equal(b.storage.has('site-analytics-disabled-v1'), false);
});
