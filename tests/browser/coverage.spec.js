import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { stubExplore } from './fixtures.js';

test.use({ storageState: { cookies: [], origins: [] } });

const record = (doi, extra = {}) => ({
  DOI: doi,
  title: ['Excavations at Abydos'],
  type: 'journal-article',
  'container-title': ['Journal of Tests'],
  'published-online': { 'date-parts': [[2020]] },
  ...extra,
});
const rich = record('10.1234/rich', {
  abstract: 'Archaeology at Abydos, Egypt.',
  reference: [{ key: 'a' }, { key: 'b' }, { key: 'c' }],
  license: [{ URL: 'https://creativecommons.org/licenses/by/4.0/', 'content-version': 'vor' }],
  funder: [{ name: 'A funder' }],
  author: [{ family: 'Smith', given: 'Ada', ORCID: 'https://orcid.org/0000-0002-1825-0097' }],
});
const bare = record('10.1234/bare');
const open = async (page, work) => {
  await stubExplore(page, { seed: work.DOI, records: { [work.DOI]: work } });
  await page.goto(`/?q=${encodeURIComponent(work.DOI)}`);
  await expect(page.locator('.detail-title')).toBeVisible();
};
const items = (page) => page.locator('.coverage-item');

const mixed = record('10.1234/mixed', { abstract: 'Archaeology at Abydos, Egypt.' });

test('Overview lists what the publisher supplied in a fixed order, all marked when present', async ({
  page,
}) => {
  await open(page, rich);
  await expect(items(page)).toHaveText([/Abstract/, /References/, /ORCID iD/, /License/, /Funder/]);
  await expect(page.locator('.coverage-item.is-missing')).toHaveCount(0);
});

test('every missing item is marked as not supplied, visibly and for screen readers', async ({
  page,
}) => {
  await open(page, bare);
  await expect(page.locator('.coverage-item.is-missing')).toHaveCount(5);
  await expect(items(page).first()).toHaveAttribute('title', /not supplied by the publisher/);
  await expect(page.locator('.coverage-strip .sr-only').first()).toHaveText(': not supplied');
});

test('supplied and missing items differ in mark and color, not just shade', async ({ page }) => {
  await open(page, mixed);
  const [supplied, missing] = await items(page).evaluateAll((nodes) =>
    nodes.slice(0, 2).map((node) => ({
      color: getComputedStyle(node).color,
      mark: node.querySelector('use').getAttribute('href'),
    })),
  );
  expect(supplied.mark).toMatch(/#check$/);
  expect(missing.mark).toMatch(/#x$/);
  expect(supplied.color).not.toBe(missing.color);
});

test('the strip is one tidy row that stays out of the other tabs', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, rich);
  const box = await page.locator('.coverage-strip').boundingBox();
  expect(box.height).toBeLessThan(40);
  await page.getByRole('tab', { name: /^Cite/ }).click();
  await expect(page.locator('.coverage-strip')).toHaveCount(0);
});

test('in the narrower two-column layout the strip splits 3 plus 2, never 4 plus 1', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await open(page, rich);
  const rows = await items(page).evaluateAll((nodes) => {
    const tops = nodes.map((node) => Math.round(node.getBoundingClientRect().top));
    return [...new Set(tops)].map((top) => tops.filter((value) => value === top).length);
  });
  expect(rows).toEqual([3, 2]);
});

for (const width of [390, 320]) {
  test(`the strip fits a ${width}px phone without clipping`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await stubExplore(page, { seed: rich.DOI, records: { [rich.DOI]: rich } });
    await page.goto(`/?q=${encodeURIComponent(rich.DOI)}`);
    await page.locator('.result-open').first().click();
    await expect(page.locator('.coverage-strip')).toBeVisible();
    const clipped = await items(page).evaluateAll(
      (nodes) => nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).length,
    );
    expect(clipped).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}

test('the strip reflows at 200% text on a 320px phone without sideways scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await stubExplore(page, { seed: rich.DOI, records: { [rich.DOI]: rich } });
  await page.goto(`/?q=${encodeURIComponent(rich.DOI)}`);
  await page.locator('.result-open').first().click();
  await expect(page.locator('.coverage-strip')).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('the strip passes the accessibility check', async ({ page }) => {
  await open(page, bare);
  const results = await new AxeBuilder({ page }).include('.coverage-strip').analyze();
  expect(results.violations).toEqual([]);
});
