import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { stubExplore } from './fixtures.js';

test.use({ storageState: { cookies: [], origins: [] } });

const record = {
  DOI: '10.1234/linked',
  title: ['Excavations at Abydos'],
  type: 'journal-article',
  'container-title': ['Journal of Tests'],
  'published-online': { 'date-parts': [[2020]] },
  author: [
    {
      family: 'Smith',
      given: 'Ada',
      affiliation: [
        {
          name: 'University of Oxford',
          id: [{ id: 'https://ror.org/052gg0110', 'id-type': 'ROR' }],
        },
        { name: 'British Museum' },
      ],
    },
  ],
  funder: [
    {
      name: 'Arts and Humanities Research Council',
      award: ['AH/L004569/1'],
      id: [{ id: 'https://ror.org/0505m1554', 'id-type': 'ROR' }],
    },
    { name: 'Private Foundation' },
  ],
};
const open = async (page) => {
  await stubExplore(page, { seed: record.DOI, records: { [record.DOI]: record } });
  await page.goto(`/?q=${encodeURIComponent(record.DOI)}`);
  await expect(page.locator('.detail-title')).toBeVisible();
};
const section = (page, name) =>
  page.locator('.detail-section', { has: page.getByRole('heading', { name, exact: true }) });

test('institutions and funders are links that search for them', async ({ page }) => {
  await open(page);
  const funder = section(page, 'Funding supplied').getByRole('link', {
    name: 'Arts and Humanities Research Council',
    exact: true,
  });
  await expect(funder).toHaveAttribute('href', /field=funder/);
  await expect(funder).not.toHaveAttribute('target', '_blank');
  const request = page.waitForRequest((req) => req.url().includes('query.funder-name'));
  await funder.click();
  const asked = new URL((await request).url()).searchParams;
  expect(asked.get('query.funder-name')).toBe('Arts and Humanities Research Council');
  expect(asked.get('query.bibliographic')).toContain('Egypt');
  await expect(page).toHaveURL(/field=funder/);
  await expect(page.locator('#searchField')).toHaveValue('funder');
  await expect(page.locator('#searchInput')).toHaveValue('Arts and Humanities Research Council');
  await page.goBack();
  await expect(page).toHaveURL(/q=10\.1234/);
});

test('an institution search uses the institution field', async ({ page }) => {
  await open(page);
  const request = page.waitForRequest((req) => req.url().includes('query.affiliation'));
  await section(page, 'Author affiliations').getByRole('link', { name: 'British Museum' }).click();
  expect(new URL((await request).url()).searchParams.get('query.affiliation')).toBe(
    'British Museum',
  );
});

test('a modified click keeps the browser default so the search can open in a new tab', async ({
  page,
}) => {
  await open(page);
  const link = section(page, 'Author affiliations').getByRole('link', { name: 'British Museum' });
  const prevented = await link.evaluate((node) => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    node.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(false);
});

test('a verified institution gets an outbound ror.org link, and others do not', async ({
  page,
}) => {
  await open(page);
  const oxford = section(page, 'Author affiliations').locator('li', {
    hasText: 'University of Oxford',
  });
  const ror = oxford.getByRole('link', { name: 'University of Oxford on ror.org' });
  await expect(ror).toHaveAttribute('href', 'https://ror.org/052gg0110');
  await expect(ror).toHaveAttribute('target', '_blank');
  await expect(ror).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(ror.locator('svg')).toHaveCount(1);
  const museum = section(page, 'Author affiliations').locator('li', { hasText: 'British Museum' });
  await expect(museum.getByRole('link')).toHaveCount(1);
});

test('each award is labelled and sits on its own line below the funder', async ({ page }) => {
  await open(page);
  const row = section(page, 'Funding supplied').locator('li', {
    hasText: 'Arts and Humanities Research Council',
  });
  await expect(row.locator('.name-detail')).toHaveText('Award AH/L004569/1');
  await expect(row.getByRole('link', { name: /on ror\.org/ })).toHaveAttribute(
    'href',
    'https://ror.org/0505m1554',
  );
});

test('every outbound link on Overview leaves with the same icon and safe attributes', async ({
  page,
}) => {
  await open(page);
  const links = page.locator('.detail-section a.outbound');
  expect(await links.count()).toBeGreaterThanOrEqual(3);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(link.locator('svg')).toHaveCount(1);
    await expect(link.locator('.outbound-end')).toContainText(/^.$/);
  }
});

test('the linked lists pass the accessibility check', async ({ page }) => {
  await open(page);
  const results = await new AxeBuilder({ page }).include('.detail-section').analyze();
  expect(results.violations).toEqual([]);
});

test('on a phone, choosing an institution brings the new results forward', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubExplore(page, { seed: record.DOI, records: { [record.DOI]: record } });
  await page.goto(`/?q=${encodeURIComponent(record.DOI)}`);
  await page.locator('.result-open').first().click();
  await expect(page.locator('#research')).toHaveClass(/mobile-detail-open/);
  await section(page, 'Author affiliations').getByRole('link', { name: 'British Museum' }).click();
  await expect(page.locator('#research')).not.toHaveClass(/mobile-detail-open/);
  await expect(page.locator('#searchInput')).toHaveValue('British Museum');
});

test('a funder entry with no name or a null entry does not break the record', async ({ page }) => {
  const odd = { ...record, funder: [null, { award: ['X-1'] }, { name: 'Real Funder' }] };
  await stubExplore(page, { seed: odd.DOI, records: { [odd.DOI]: odd } });
  await page.goto(`/?q=${encodeURIComponent(odd.DOI)}`);
  await expect(page.locator('.detail-title')).toBeVisible();
  const rows = section(page, 'Funding supplied').locator('li');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toHaveText('Award X-1');
  await expect(rows.last().getByRole('link', { name: 'Real Funder' })).toBeVisible();
});

const funded = {
  ...record,
  DOI: '10.1234/funded',
  funder: [
    {
      name: 'Austrian Science Fund',
      DOI: '10.13039/501100002428',
      award: ['P37291', 'Philip Leverhulme Prize'],
    },
    { name: 'No Identifier Fund', award: ['Q99999'] },
  ],
};
const grantRoute = async (page, item) => {
  const asked = [];
  await stubExplore(page, { seed: funded.DOI, records: { [funded.DOI]: funded } });
  await page.route('https://api.crossref.org/works?*', (route) => {
    const filter = new URL(route.request().url()).searchParams.get('filter') || '';
    if (!filter.includes('type:grant')) return route.fallback();
    asked.push(filter);
    return route.fulfill({ json: { message: { items: item ? [item] : [] } } });
  });
  await page.goto(`/?q=${encodeURIComponent(funded.DOI)}`);
  await expect(page.locator('.detail-title')).toBeVisible();
  return asked;
};

test('an award with a Crossref grant record links to it', async ({ page }) => {
  const asked = await grantRoute(page, {
    DOI: '10.55776/P37291',
    type: 'grant',
    award: 'P37291',
    project: [{ title: 'Parsing metabolic mechanisms' }],
  });
  const link = section(page, 'Funding supplied').getByRole('link', {
    name: 'Grant record for award P37291',
  });
  await expect(link).toHaveAttribute('href', 'https://doi.org/10.55776/p37291');
  await expect(link).toHaveAttribute('title', 'Parsing metabolic mechanisms');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link.locator('svg')).toHaveCount(1);
  expect(asked).toEqual(['award.number:P37291,award.funder:10.13039/501100002428,type:grant']);
});

test('free-text awards and funders without an identifier are never looked up', async ({ page }) => {
  const asked = await grantRoute(page, null);
  await expect(section(page, 'Funding supplied').locator('.name-detail')).toHaveText([
    'Award P37291',
    'Award Philip Leverhulme Prize',
    'Award Q99999',
  ]);
  await expect.poll(() => asked.length).toBe(1);
  await expect(
    section(page, 'Funding supplied').getByRole('link', { name: /Grant record/ }),
  ).toHaveCount(0);
});

test('a result that is not a grant never produces a grant link', async ({ page }) => {
  const asked = await grantRoute(page, { DOI: '10.1234/paper', type: 'journal-article' });
  await expect.poll(() => asked.length).toBe(1);
  await expect(
    section(page, 'Funding supplied').getByRole('link', { name: /Grant record/ }),
  ).toHaveCount(0);
});

test('on a phone the grant record link appears once the lookup returns', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubExplore(page, { seed: funded.DOI, records: { [funded.DOI]: funded } });
  await page.route('https://api.crossref.org/works?*', (route) => {
    const filter = new URL(route.request().url()).searchParams.get('filter') || '';
    if (!filter.includes('type:grant')) return route.fallback();
    return route.fulfill({
      json: { message: { items: [{ DOI: '10.55776/P37291', type: 'grant', award: 'P37291' }] } },
    });
  });
  await page.goto(`/?q=${encodeURIComponent(funded.DOI)}`);
  await page.locator('.result-open').first().click();
  await expect(
    section(page, 'Funding supplied').getByRole('link', { name: 'Grant record for award P37291' }),
  ).toBeVisible();
});

test('a late grant lookup never wipes a note that is being typed', async ({ page }) => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await stubExplore(page, { seed: funded.DOI, records: { [funded.DOI]: funded } });
  await page.route('https://api.crossref.org/works?*', async (route) => {
    const filter = new URL(route.request().url()).searchParams.get('filter') || '';
    if (!filter.includes('type:grant')) return route.fallback();
    await gate;
    return route.fulfill({
      json: { message: { items: [{ DOI: '10.55776/P37291', type: 'grant', award: 'P37291' }] } },
    });
  });
  await page.goto(`/?q=${encodeURIComponent(funded.DOI)}`);
  await page.getByRole('button', { name: 'Save to collection', exact: true }).click();
  const note = page.getByLabel('Note', { exact: true });
  await note.fill('half-written thought');
  await expect(note).toBeFocused();
  release();
  await expect(
    section(page, 'Funding supplied').getByRole('link', { name: 'Grant record for award P37291' }),
  ).toBeVisible();
  await expect(note).toHaveValue('half-written thought');
  await expect(note).toBeFocused();
});

test('funders without an identifier do not use up the grant lookups', async ({ page }) => {
  const mixed = {
    ...funded,
    DOI: '10.1234/mixed-funders',
    funder: [
      { name: 'No Identifier Fund', award: ['A-100', 'A-200', 'A-300'] },
      { name: 'Austrian Science Fund', DOI: '10.13039/501100002428', award: ['P37291'] },
    ],
  };
  await stubExplore(page, { seed: mixed.DOI, records: { [mixed.DOI]: mixed } });
  await page.route('https://api.crossref.org/works?*', (route) => {
    const filter = new URL(route.request().url()).searchParams.get('filter') || '';
    if (!filter.includes('type:grant')) return route.fallback();
    return route.fulfill({
      json: { message: { items: [{ DOI: '10.55776/P37291', type: 'grant', award: 'P37291' }] } },
    });
  });
  await page.goto(`/?q=${encodeURIComponent(mixed.DOI)}`);
  await expect(
    section(page, 'Funding supplied').getByRole('link', { name: 'Grant record for award P37291' }),
  ).toBeVisible();
});
