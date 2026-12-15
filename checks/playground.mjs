import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';

const docs = fileURLToPath(new URL('../docs/', import.meta.url));
const { name } = JSON.parse(await readFile(new URL('../package.json', import.meta.url)));
const origin = 'https://sonnypyo.github.io/' + name + '/';
const live = process.argv.includes('--live');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const types = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', html: 'text/html' };
try {
  for (const width of [1280, 768, 390, 320]) {
    const page = await browser.newPage({ viewport: { width, height: width >= 1000 ? 950 : 860 } });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text().slice(0, 150));
    });
    await page.route('**/*', async (route) => {
      const url = route.request().url();
      if (!url.startsWith(origin) || route.request().method() !== 'GET') {
        errors.push('Unexpected external request');
        return route.abort();
      }
      const path = resolve(docs, url.slice(origin.length) || 'index.html');
      const contentType = types[path.split('.').pop()];
      if (!contentType || !path.startsWith(resolve(docs) + sep)) {
        errors.push('Unexpected asset');
        return route.abort();
      }
      if (live) return route.continue();
      await route.fulfill({ contentType, body: await readFile(path) });
    });
    assert.equal((await page.goto(origin)).status(), 200);
    const overflow = async () =>
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'Horizontal overflow at ' + width,
      );
    const screenshot = async () => {
      await overflow();
      if (process.env.SCREENSHOTS)
        await page.screenshot({
          path: resolve(process.env.SCREENSHOTS, name + '-' + width + (live ? '-live' : '') + '.png'),
          fullPage: true,
        });
    };
    const downloadJSON = async (sel) => {
      const [download] = await Promise.all([page.waitForEvent('download'), page.click(sel)]);
      return JSON.parse(await readFile(await download.path(), 'utf8'));
    };

    await page.locator('.case').first().waitFor();
    assert.equal(await page.innerText('#score'), '3 / 3 cases passed');
    assert.equal(await page.locator('.check').count(), 10);
    await screenshot();
    const original = await downloadJSON('#save');
    await page.click('[data-mode=missing]');
    assert.equal(await page.innerText('#score'), '2 / 3 cases passed');
    assert.match(await page.innerText('.check.bad'), /exact/);
    await page.click('[data-mode=error]');
    assert.match(await page.innerText('.check.bad'), /isError/);
    assert.equal((await downloadJSON('#report')).counts.fail, 1);
    await page.fill('#code', '{');
    assert.equal(await page.isDisabled('#report'), true);
    await page.click('#run');
    assert.match(await page.innerText('.problem'), /responses.json/);
    const invalid = structuredClone(original);
    invalid.duplicate.content = [{ type: 'image' }];
    await page.fill('#code', JSON.stringify(invalid));
    await page.click('#run');
    assert.match(await page.innerText('#results'), /invalid-response/);
    assert.equal((await downloadJSON('#report')).counts.error, 1);
    await page.fill('#code', '\uFEFF' + JSON.stringify(original));
    await page.click('[data-file=suite]');
    assert.equal((await downloadJSON('#save')).cases.length, 3);
    await page.focus('#code');
    await page.keyboard.press('Control+Enter');
    assert.equal((await downloadJSON('#report')).ok, true);
    await page.fill('#code', '{"version":1,"cases":[]}');
    await page.click('#run');
    assert.match(await page.innerText('.problem'), /1–64/);
    await page.click('[data-mode=ok]');
    assert.equal(await page.innerText('#score'), '3 / 3 cases passed');
    await overflow();
    assert.deepEqual(errors, []);
    console.log('PASS', name, width, live ? 'live' : 'local');
    await page.close();
  }
} finally {
  await browser.close();
}
