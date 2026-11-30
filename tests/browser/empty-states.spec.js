import { test, expect } from '@playwright/test';
import { stubExplore } from './fixtures.js';

test.use({ storageState: { cookies: [], origins: [] } });

const missing = '10.9999/not-a-real-record';

test('an unknown DOI says so once and the right panel does not ask for a choice', async ({
  page,
}) => {
  await stubExplore(page, { seed: '10.1234/other', records: {} });
  await page.goto(`/?q=${encodeURIComponent(missing)}`);
  await expect(
    page.getByRole('heading', { name: 'No Crossref record for this DOI.', exact: true }),
  ).toBeVisible();
  await expect(page.locator('#resultList')).toContainText(missing);
  await expect(page.getByText('Search is unavailable')).toHaveCount(0);
  await expect(page.getByText('Crossref has no record for this DOI.')).toHaveCount(0);
  await expect(page.locator('#requestNotice')).toBeHidden();
  await expect(page.getByRole('alert').filter({ hasText: missing })).toBeVisible();
  await expect(page.getByText('Choose a publication to see its details')).toHaveCount(0);
  await expect(page.locator('#resultList').getByRole('link', { name: /doi\.org/ })).toHaveAttribute(
    'href',
    `https://doi.org/${missing}`,
  );
  const mark = await page
    .locator('#resultList .outbound svg')
    .evaluate((node) => node.getBoundingClientRect().width);
  expect(mark).toBeLessThanOrEqual(16);
  await page.locator('#resultList').getByRole('button', { name: 'Edit search' }).click();
  await expect(page.locator('#searchInput')).toBeFocused();
});

test('an empty search names the search, offers to clear filters, and leaves the panel neutral', async ({
  page,
}) => {
  await stubExplore(page, { seed: '10.1234/x', records: {} });
  await page.goto('/?q=zzqxv&type=journal-article');
  await expect(
    page.getByRole('heading', { name: 'No publications found.', exact: true }),
  ).toBeVisible();
  await expect(page.locator('#resultList')).toContainText('zzqxv');
  await expect(page.getByText('Choose a publication to see its details')).toHaveCount(0);
  await expect(page.locator('.detail-panel, #inspector').first()).toContainText(
    'Publication details appear here',
  );
  await page.locator('#resultList').getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).not.toHaveURL(/type=/);
});

test('a search that cannot run does not claim the service is unavailable', async ({ page }) => {
  await stubExplore(page, { seed: '10.1234/x', records: {} });
  await page.route('https://api.crossref.org/works?*', (route) =>
    route.fulfill({ status: 400, body: '{}' }),
  );
  await page.goto('/?q=ancient+egypt');
  await expect(
    page.getByRole('heading', { name: 'This search could not run.', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Search is unavailable')).toHaveCount(0);
});

test('a failed search says it did not finish and keeps the retry', async ({ page }) => {
  await stubExplore(page, { seed: '10.1234/x', records: {} });
  await page.route('https://api.crossref.org/works?*', (route) =>
    route.fulfill({ status: 503, body: '{}' }),
  );
  await page.goto('/?q=ancient+egypt');
  await expect(
    page.getByRole('heading', { name: 'Search did not finish.', exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole('button', { name: 'Retry search' })).toBeVisible();
  await expect(page.getByText('Choose a publication to see its details')).toHaveCount(0);
});
