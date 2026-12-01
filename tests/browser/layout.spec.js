import { test, expect } from '@playwright/test';
import { stubExplore } from './fixtures.js';

test.use({ storageState: { cookies: [], origins: [] } });

const record = {
  DOI: '10.1234/layout',
  title: ['Differentiation of Late Bronze Age Nubian- and Egyptian-style ceramics'],
  type: 'journal-article',
  'container-title': ['Journal of Tests'],
  'published-online': { 'date-parts': [[2020]] },
  author: [{ family: 'Smith', given: 'Ada' }],
};
const stub = (page) => stubExplore(page, { seed: record.DOI, records: { [record.DOI]: record } });
const columns = (page) =>
  page.evaluate(() => {
    const box = (selector) => {
      const node = document.querySelector(selector);
      const rect = node.getBoundingClientRect();
      return { left: rect.left, right: rect.right, width: rect.width };
    };
    return {
      refinements: document.querySelector('#refinements').hidden ? null : box('#refinements'),
      results: box('.results-column'),
      inspector: box('#inspector'),
      workspace: box('#research'),
    };
  });

for (const width of [1440, 1920]) {
  test(`a direct record link at ${width}px fills two balanced columns`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await stub(page);
    await page.goto(`/?record=${encodeURIComponent(record.DOI)}`);
    await expect(page.locator('.detail-title')).toBeVisible();
    const found = await columns(page);
    expect(found.refinements).toBeNull();
    expect(found.results.width).toBeGreaterThanOrEqual(352);
    expect(found.inspector.width).toBeGreaterThan(found.results.width * 0.8);
    expect(found.inspector.width).toBeLessThanOrEqual(769);
    expect(found.workspace.right - found.inspector.right).toBeLessThan(2);
    expect(found.inspector.left).toBeGreaterThanOrEqual(found.results.right);
  });
}

test('a normal search keeps filters, results and details as three columns', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await stub(page);
  await page.route('https://api.crossref.org/works?*', (route) =>
    new URL(route.request().url()).searchParams.get('rows') === '25'
      ? route.fulfill({ json: { message: { items: [record], 'total-results': 1, facets: {} } } })
      : route.fallback(),
  );
  await page.goto('/?q=ancient+egypt');
  await expect(page.locator('.result-row').first()).toBeVisible();
  const found = await columns(page);
  expect(found.refinements.width).toBeCloseTo(240, 0);
  expect(found.results.left).toBeGreaterThan(found.refinements.right);
  expect(found.inspector.left).toBeGreaterThan(found.results.left);
});

for (const width of [1000, 1100, 1299]) {
  test(`the record tabs stay whole words when the panel is squeezed at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await stub(page);
    await page.goto(`/?q=${encodeURIComponent(record.DOI)}`);
    await expect(page.locator('.detail-title')).toBeVisible();
    await page.locator('#inspector').evaluate((node) => {
      node.style.inlineSize = '300px';
    });
    const lines = await page.locator('.inspector-tab').evaluateAll((tabs) =>
      tabs.map((tab) => {
        const label = [...tab.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
        const range = document.createRange();
        range.selectNodeContents(label);
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
      }),
    );
    expect(lines).toEqual(lines.map(() => 1));
  });
}

test('a direct record link at 1300px keeps the results column at least 22rem wide', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1300, height: 900 });
  await stub(page);
  await page.goto(`/?record=${encodeURIComponent(record.DOI)}`);
  await expect(page.locator('.detail-title')).toBeVisible();
  const found = await columns(page);
  expect(found.results.width).toBeGreaterThanOrEqual(352);
  expect(found.workspace.right - found.inspector.right).toBeLessThan(2);
});

const withOrcid = {
  ...record,
  DOI: '10.1234/orcid',
  author: [
    { family: 'Smith', given: 'Ada', ORCID: 'https://orcid.org/0000-0002-1825-0097' },
    {
      family: 'Jones',
      given: 'Bea',
      ORCID: 'https://orcid.org/0000-0001-5109-3700',
      'authenticated-orcid': true,
    },
  ],
};

const orcidOffsets = (page, scope = '#inspector') =>
  page.evaluate(
    (root) =>
      [...document.querySelectorAll(`${root} .orcid-badge`)].map((badge) => {
        const icon = badge.querySelector('img').getBoundingClientRect();
        const probe = document.createElement('span');
        probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
        badge.insertBefore(probe, badge.firstChild);
        const baseline = probe.getBoundingClientRect().bottom;
        probe.remove();
        const style = getComputedStyle(badge);
        const context = document.createElement('canvas').getContext('2d');
        context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const capHeight = context.measureText('H').actualBoundingBoxAscent;
        return icon.top + icon.height / 2 - (baseline - capHeight / 2);
      }),
    scope,
  );

test('the ORCID icon sits on the vertical center of the name before it, in both variants', async ({
  page,
}) => {
  await stubExplore(page, { seed: withOrcid.DOI, records: { [withOrcid.DOI]: withOrcid } });
  await page.goto(`/?q=${encodeURIComponent(withOrcid.DOI)}`);
  await expect(page.locator('#inspector .orcid-badge')).toHaveCount(2);
  for (const scope of ['#inspector', '.result-row']) {
    const offsets = await orcidOffsets(page, scope);
    expect(offsets.length).toBeGreaterThan(0);
    for (const offset of offsets) expect(Math.abs(offset), scope).toBeLessThanOrEqual(1);
  }
});
