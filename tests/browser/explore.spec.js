import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { choosePlace, stubExplore, stubPlaceServices } from './fixtures.js';
import {
  CHAPTER,
  CHAPTER_BY_ISBN,
  CHAPTER_SIBLINGS,
  DC_REVERSE,
  ORCID_OTHERS,
  ORCID_WORK,
  SPARSE,
} from '../explore-fixtures.js';

// Every test here leaves suggestions on; the other specs run with them switched off.
test.use({ storageState: { cookies: [], origins: [] } });

const lower = (record) => [record.DOI.toLowerCase(), record];
const recordsOf = (...lists) => Object.fromEntries(lists.flat().map(lower));
const open = async (page, record) => {
  await page.goto(`/?q=${encodeURIComponent(record.DOI)}`);
  await expect(page.locator('.detail-title')).toHaveText(record.title[0]);
};
// Pages that are not chapters ("Maps") are not suggested.
const others = CHAPTER_SIBLINGS.filter(
  (record) => record.DOI !== CHAPTER.DOI && record.title[0] !== 'Maps',
);
const chapterWorld = (extra = {}) => ({
  seed: CHAPTER.DOI.toLowerCase(),
  // The record itself goes last: the sibling lists hold a trimmed copy of it.
  records: recordsOf(CHAPTER_SIBLINGS, CHAPTER_BY_ISBN, [CHAPTER]),
  siblings: CHAPTER_SIBLINGS,
  byIsbn: CHAPTER_BY_ISBN,
  ...extra,
});

test('a chapter shows a band of up to three suggestions, each with its reason', async ({
  page,
}) => {
  await stubExplore(page, chapterWorld());
  await open(page, CHAPTER);
  const band = page.locator('.explore-band');
  await expect(band).toBeVisible();
  const cards = band.locator('.explore-card');
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThan(0);
  expect(await cards.count()).toBeLessThanOrEqual(3);
  for (const card of await cards.all()) {
    await expect(card.locator('.explore-reason')).toHaveText(/^Another chapter in /);
    await expect(card.locator('.record-title')).not.toHaveText('');
  }
  await expect(band.getByRole('button', { name: /^See all \d+ suggestions?/ })).toBeVisible();
  await expect(page.getByRole('tab', { name: /^Suggestions/ })).toBeVisible();
});

test('See all opens the Explore tab with its sections and counts', async ({ page }) => {
  await stubExplore(page, chapterWorld());
  await open(page, CHAPTER);
  await page
    .locator('.explore-band')
    .getByRole('button', { name: /^See all/ })
    .click();
  await expect(page.getByRole('tab', { name: /^Suggestions/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.locator('.explore-thread h3').first()).toHaveText(
    new RegExp(`^Another chapter in .+ \\(${others.length}\\)$`),
  );
  await expect(page.locator('.explore-panel .explore-card')).toHaveCount(
    Math.min(4, others.length),
  );
  await expect(page.locator('.explore-panel')).toContainText(
    'A suggestion is a lead, not a quality judgment.',
  );
});

test('following a suggestion opens it, and Back returns to the original', async ({ page }) => {
  await stubExplore(page, chapterWorld());
  await open(page, CHAPTER);
  await page.locator('.explore-band .explore-open').first().click();
  await expect(page.locator('.detail-title')).not.toHaveText(CHAPTER.title[0]);
  await page.getByRole('button', { name: 'Back to previous publication' }).click();
  await expect(page.locator('.detail-title')).toHaveText(CHAPTER.title[0]);
});

test('a record with no linked data, identifiers or citations says so without an error', async ({
  page,
}) => {
  await stubExplore(page, { seed: SPARSE.DOI.toLowerCase(), records: recordsOf([SPARSE]) });
  await open(page, SPARSE);
  await expect(page.locator('.explore-band')).toHaveCount(0);
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  await expect(page.locator('.explore-panel')).toContainText(
    'Nothing close by could be found for this record.',
  );
  await expect(page.locator('.explore-panel [role="alert"]')).toHaveCount(0);
  await expect(page.locator('.notice')).toHaveCount(0);
});

const dataset = DC_REVERSE.data;
const papyri = {
  DOI: '10.13173/9783447125116.207',
  type: 'book-chapter',
  title: ['A chapter about papyri'],
  'container-title': ['A volume'],
  issued: { 'date-parts': [[2021]] },
};

test('a dataset suggestion is a link out to the repository, not something Medjat opens', async ({
  page,
}) => {
  await stubExplore(page, { seed: papyri.DOI, records: recordsOf([papyri]), dataCite: dataset });
  await open(page, papyri);
  const link = page.locator('.explore-band a.explore-open');
  await expect(link).toHaveAttribute('href', 'https://doi.org/10.34616/wbzzci');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
  await expect(page.locator('.explore-band .explore-reason')).toHaveText(
    'Dataset linked by its depositor: Supplements this work',
  );
  await expect(page.locator('.explore-band .explore-kind')).toContainText(
    "opens on the repository's site",
  );
  await expect(page.locator('.detail-title')).toHaveText(papyri.title[0]);
});

// A chapter that has both linked data and sibling chapters, so one provider can be slow while
// another is fast.
const papyriChapter = { ...papyri, relation: CHAPTER.relation, ISBN: CHAPTER.ISBN };
const papyriWorld = (extra = {}) => ({
  seed: papyri.DOI,
  records: recordsOf(CHAPTER_SIBLINGS, CHAPTER_BY_ISBN, [papyriChapter]),
  siblings: CHAPTER_SIBLINGS,
  byIsbn: CHAPTER_BY_ISBN,
  dataCite: dataset,
  ...extra,
});

const withOrcid = ORCID_WORK.author.find((a) => a.ORCID);
const peopleSeed = {
  ...ORCID_WORK,
  author: [withOrcid, { given: 'Ada', family: 'Smith' }],
};
test('a name-only match carries the collision caution and an iD match does not', async ({
  page,
}) => {
  const named = {
    DOI: '10.9999/ada',
    type: 'journal-article',
    title: ['By a name match'],
    author: [{ given: 'Ada', family: 'Smith' }],
    issued: { 'date-parts': [[2012]] },
  };
  await stubExplore(page, {
    seed: peopleSeed.DOI.toLowerCase(),
    records: recordsOf(ORCID_OTHERS, [named, peopleSeed]),
    others: ORCID_OTHERS,
    byName: [named],
  });
  await open(page, peopleSeed);
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  const cards = page.locator('.explore-panel .explore-card');
  const byName = cards.filter({ hasText: 'matched by name only' });
  await expect(byName).toHaveCount(1);
  await byName.locator('summary').click();
  await expect(byName).toContainText('May include other people with this name.');
  const byIdentifier = cards.filter({ hasNotText: 'matched by name only' }).first();
  await byIdentifier.locator('summary').click();
  await expect(byIdentifier).toContainText('Matched by ORCID iD.');
  await expect(byIdentifier).not.toContainText('other people with this name');
});

test('a slow provider does not hold the others', async ({ page }) => {
  const control = await stubExplore(page, papyriWorld());
  control.delay['same-volume'] = 3000;
  await open(page, papyri);
  await expect(page.locator('.explore-band')).toBeVisible();
  const badge = page.locator('[data-focus-key="tab-explore"] .tab-count');
  await expect(badge).toHaveText('…');
  await expect(badge).toHaveText(/^\d+$/, { timeout: 12000 });
});

test('a failed provider offers Try again, and the rest stay', async ({ page }) => {
  const control = await stubExplore(page, papyriWorld());
  control.failing = ['same-volume'];
  await open(page, papyri);
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  const notice = page.locator('.explore-panel .notice');
  await expect(notice).toContainText(
    'Some suggestions could not be loaded: other chapters in the book.',
  );
  await expect(page.locator('[data-focus-key="tab-explore"] .tab-count')).toHaveText(/\+$/);
  await expect(page.locator('.explore-thread h3', { hasText: 'Datasets linked' })).toBeVisible();
  control.failing = [];
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.explore-thread h3', { hasText: 'Another chapter in' })).toBeVisible();
  await expect(page.locator('.explore-thread h3', { hasText: 'Datasets linked' })).toBeVisible();
  await expect(page.locator('.explore-panel .notice')).toHaveCount(0);
  await expect(page.locator('[data-focus-key="tab-explore"] .tab-count')).not.toHaveText(/\+$/);
});

test("switching records quickly never shows the old record's suggestions", async ({ page }) => {
  const control = await stubExplore(page, {
    ...chapterWorld(),
    records: { ...chapterWorld().records, ...recordsOf([SPARSE]) },
  });
  control.delay['same-volume'] = 2500;
  await open(page, CHAPTER);
  await page.locator('#searchInput').fill(SPARSE.DOI);
  await page.locator('#searchInput').press('Enter');
  await expect(page.locator('.detail-title')).toHaveText(SPARSE.title[0]);
  await page.waitForTimeout(4000);
  await expect(page.locator('.detail-title')).toHaveText(SPARSE.title[0]);
  await expect(page.locator('.explore-band')).toHaveCount(0);
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  await expect(page.locator('.explore-panel')).not.toContainText('Another chapter in');
});

test('hostile text in a suggestion stays plain', async ({ page }) => {
  const hostile = {
    ...CHAPTER_SIBLINGS[0],
    DOI: '10.9999/hostile',
    title: ['<img src=x onerror="window.__pwned=1"> Hostile chapter'],
  };
  await stubExplore(page, {
    ...chapterWorld(),
    siblings: [hostile],
    records: { ...chapterWorld().records, ...recordsOf([hostile]) },
  });
  await open(page, CHAPTER);
  await expect(page.locator('.explore-band .explore-open')).toContainText('Hostile chapter');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
  await expect(page.locator('.explore-band img')).toHaveCount(0);
});

test('Look further out reveals the loose matches, collapsed by default', async ({ page }) => {
  const similar = {
    DOI: '10.9999/similar',
    type: 'journal-article',
    title: ['Secure context and purpose'],
    issued: { 'date-parts': [[1999]] },
  };
  await stubExplore(page, {
    ...chapterWorld(),
    similar: [similar],
    records: { ...chapterWorld().records, ...recordsOf([similar]) },
  });
  await open(page, CHAPTER);
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  await expect(page.locator('.explore-thread h3', { hasText: 'Another chapter in' })).toBeVisible();
  await expect(page.locator('.explore-thread h3', { hasText: 'share terms' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Look further out' }).click();
  await expect(page.locator('.explore-thread h3', { hasText: 'share terms' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Look further out' })).toHaveCount(0);
});

test('saving a suggestion fetches and stores the complete record', async ({ page }) => {
  const control = await stubExplore(page, chapterWorld());
  await open(page, CHAPTER);
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  const first = page.locator('.explore-panel .explore-card').first();
  const doi = await first.locator('.explore-open').textContent();
  expect(doi).toBeTruthy();
  const before = control.log.length;
  await first.getByRole('button', { name: 'Save' }).click();
  await expect(first.getByRole('button', { name: 'Saved to collection' })).toBeVisible();
  await expect(page.locator('#collectionCount')).toHaveText('1');
  expect(control.log.slice(before).some((url) => /\/works\/10\.2307%2F/.test(url))).toBe(true);
});

test('closing the viewer stops the suggestion requests that were still waiting', async ({
  page,
}) => {
  const control = await stubExplore(page, papyriWorld());
  control.delay['same-volume'] = 3000;
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/?q=${encodeURIComponent(papyri.DOI)}`);
  await page.locator('.result-open').first().click();
  await expect(page.locator('.explore-band')).toBeVisible();
  await page.getByRole('button', { name: 'Back to publications' }).click();
  await page.waitForTimeout(4500);
  expect(control.log.some((url) => url.includes('rows=15'))).toBe(false);
});

test('the band keeps the page readable at 320px and passes the accessibility check', async ({
  page,
}) => {
  await stubExplore(page, papyriWorld());
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(`/?q=${encodeURIComponent(papyri.DOI)}`);
  await page.locator('.result-open').first().click();
  await expect(page.locator('.explore-band')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const zoomed = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(zoomed).toBeLessThanOrEqual(0);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(result.violations).toEqual([]);
  await expect(page.getByRole('tab')).toHaveCount(4);
  await page.getByRole('tab', { name: 'Overview' }).focus();
  const seen = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('ArrowRight');
    seen.push(
      await page.evaluate(() => document.activeElement.textContent.replace(/[\d…+]/g, '').trim()),
    );
  }
  expect(seen).toEqual(['Connections', 'Suggestions', 'Cite', 'Overview']);
});

test('the Places viewer has no Explore tab or band', async ({ page }) => {
  const abydos = {
    DOI: '10.1234/abydos',
    title: ['Excavations at Abydos'],
    type: 'journal-article',
    abstract: 'Archaeology at Abydos, Egypt.',
  };
  await stubExplore(page, { records: recordsOf([abydos]) });
  await stubPlaceServices(page);
  await page.route('https://api.crossref.org/works?**', (route) =>
    route.fulfill({ json: { message: { items: [abydos], 'total-results': 1 } } }),
  );
  await page.goto('/?q=ancient+egypt');
  await expect(page.locator('.result-row')).toHaveCount(1);
  await page.locator('#placesNav').click();
  await choosePlace(page, '756512');
  await page.locator('.place-publication-title').first().click();
  await expect(page.locator('.places-inspector .detail-title')).toHaveText(abydos.title[0]);
  await expect(
    page.locator('.places-inspector').getByRole('tab', { name: /^Suggestions/ }),
  ).toHaveCount(0);
  await expect(page.locator('.places-inspector .explore-band')).toHaveCount(0);
});

const manySiblings = Array.from({ length: 7 }, (_, n) => ({
  ...CHAPTER_SIBLINGS[1],
  DOI: `10.9999/sibling-${n}`,
  title: [`Sibling chapter ${n}`],
  page: `${10 + n}-${12 + n}`,
}));
const manyWorld = (extra = {}) => ({
  seed: CHAPTER.DOI.toLowerCase(),
  records: recordsOf(manySiblings, [CHAPTER]),
  siblings: manySiblings,
  ...extra,
});

test('Back from a followed suggestion returns to the Explore tab with its suggestions', async ({
  page,
}) => {
  await stubExplore(page, chapterWorld());
  await open(page, CHAPTER);
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  await page.locator('.explore-panel .explore-open').first().click();
  await expect(page.locator('.detail-title')).not.toHaveText(CHAPTER.title[0]);
  await page.getByRole('button', { name: 'Back to previous publication' }).click();
  await expect(page.locator('.detail-title')).toHaveText(CHAPTER.title[0]);
  await expect(page.getByRole('tab', { name: /^Suggestions/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.locator('.explore-panel')).toBeVisible();
  await expect(page.locator('#inspector [role="tabpanel"]')).not.toContainText(
    'Formatted citation',
  );
});

test('the band does not reshuffle or move focus as slower suggestions arrive', async ({ page }) => {
  const control = await stubExplore(page, papyriWorld());
  control.delay['same-volume'] = 1500;
  await open(page, papyri);
  const first = page.locator('.explore-band .explore-open').first();
  await expect(first).toBeVisible();
  const title = await first.textContent();
  await first.focus();
  await expect(page.locator('[data-focus-key="tab-explore"] .tab-count')).toHaveText(/^\d+$/, {
    timeout: 8000,
  });
  await expect(page.locator('.explore-band .explore-open').first()).toHaveText(title);
  expect(await page.evaluate(() => document.activeElement.textContent)).toBe(title);
});

test('focus stays with the reader after Show more, Look further out and Save', async ({ page }) => {
  const similar = {
    DOI: '10.9999/similar',
    type: 'journal-article',
    title: ['Secure context and purpose'],
    issued: { 'date-parts': [[1999]] },
  };
  await stubExplore(
    page,
    manyWorld({ similar: [similar], records: { ...manyWorld().records, ...recordsOf([similar]) } }),
  );
  await open(page, CHAPTER);
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  const cards = page.locator('.explore-thread').first().locator('.explore-card');
  await expect(cards).toHaveCount(4);
  await page.getByRole('button', { name: /^Show \d+ more/ }).click();
  await expect(cards).toHaveCount(7);
  expect(await page.evaluate(() => document.activeElement.closest('.explore-card') !== null)).toBe(
    true,
  );
  await page.getByRole('button', { name: 'Look further out' }).click();
  expect(await page.evaluate(() => document.activeElement.closest('.explore-card') !== null)).toBe(
    true,
  );
  const save = cards.first().getByRole('button', { name: 'Save' });
  await save.focus();
  await save.press('Enter');
  await expect(cards.first().getByRole('button', { name: 'Saved to collection' })).toBeFocused();
});

test('the number of suggestions found is announced once, from one live region', async ({
  page,
}) => {
  await stubExplore(page, chapterWorld());
  await open(page, CHAPTER);
  const status = page.locator('[data-explore-status]');
  await expect(status).toHaveAttribute('role', 'status');
  await expect(status).toHaveText(/^\d+ suggestions? found$/);
});

test('closing a record mid-search leaves a way to try again, not a search that never ends', async ({
  page,
}) => {
  const control = await stubExplore(page, papyriWorld());
  control.delay['same-volume'] = 3000;
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/?q=${encodeURIComponent(papyri.DOI)}`);
  await page.locator('.result-open').first().click();
  await expect(page.locator('.explore-band')).toBeVisible();
  await page.getByRole('button', { name: 'Back to publications' }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(page.locator('.detail-title')).toHaveText(papyri.title[0]);
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  await expect(page.locator('.explore-panel')).toContainText('stopped before they finished');
  await expect(page.locator('.explore-panel')).not.toContainText('Looking for nearby sources');
  control.delay = {};
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.explore-thread h3', { hasText: 'Another chapter in' })).toBeVisible();
});

test('a saved suggestion keeps the complete record, including its references', async ({ page }) => {
  const full = {
    ...manySiblings[0],
    reference: [{ key: 'r1', unstructured: 'A deposited reference' }],
  };
  await stubExplore(page, {
    ...manyWorld(),
    records: { ...manyWorld().records, ...recordsOf([full]) },
  });
  await open(page, CHAPTER);
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  const card = page.locator('.explore-card', { hasText: full.title[0] });
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card.getByRole('button', { name: 'Saved to collection' })).toBeVisible();
  await page.getByRole('tab', { name: /^Connections/ }).click();
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  await expect(card.getByRole('button', { name: 'Saved to collection' })).toBeVisible();
  await page.getByRole('button', { name: /^Collection/ }).click();
  await page.locator('.result-open').first().click();
  await page.getByRole('tab', { name: /^Connections/ }).click();
  await expect(page.locator('#inspector [role="tabpanel"]')).toContainText('References (1)');
});

test('the Explore tab, with a failure notice and open evidence, passes the accessibility check', async ({
  page,
}) => {
  const control = await stubExplore(page, papyriWorld());
  control.failing = ['same-volume'];
  await open(page, papyri);
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  await expect(page.locator('.explore-panel .notice')).toBeVisible();
  const why = page.locator('.explore-panel summary').first();
  if (await why.count()) await why.click();
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(result.violations).toEqual([]);
});

test('a search does not ask for suggestions for a record hidden on a phone', async ({ page }) => {
  const control = await stubExplore(page, papyriWorld());
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/?q=${encodeURIComponent(papyri.DOI)}`);
  await expect(page.locator('.result-open').first()).toBeVisible();
  await page.waitForTimeout(1500);
  expect(
    control.log.some((url) =>
      /datacite|relation\.object|isbn:|rows=15/.test(decodeURIComponent(url)),
    ),
  ).toBe(false);
  await page.locator('.result-open').first().click();
  await expect(page.locator('.explore-band')).toBeVisible();
  expect(control.log.some((url) => /datacite/.test(url))).toBe(true);
});

test('when the loose matches are all there is, they are shown, not hidden and not on the strip', async ({
  page,
}) => {
  const similar = {
    DOI: '10.9999/almost',
    type: 'journal-article',
    title: ['Almost nothing record of note'],
    issued: { 'date-parts': [[1999]] },
  };
  await stubExplore(page, {
    seed: SPARSE.DOI.toLowerCase(),
    records: recordsOf([SPARSE, similar]),
    similar: [similar],
  });
  await open(page, SPARSE);
  await expect(page.locator('.explore-band')).toHaveCount(0);
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  await expect(page.locator('.explore-thread h3', { hasText: 'share terms' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Look further out' })).toHaveCount(0);
});

test('while suggestions are still arriving, the strip says what it is still checking', async ({
  page,
}) => {
  const control = await stubExplore(page, papyriWorld());
  control.delay['same-volume'] = 2500;
  await open(page, papyri);
  await expect(page.locator('.explore-band .explore-card').first()).toBeVisible();
  const working = page.locator('.explore-band .explore-working');
  await expect(working).toContainText('other chapters in the book');
  await expect(working.locator('.viz-spinner')).toBeVisible();
  await expect(page.locator('.explore-band .explore-working')).toHaveCount(0, { timeout: 8000 });
  await expect(page.locator('.explore-band .explore-card').first()).toBeVisible();
});

test('before anything has arrived, a Keep exploring box already says it is looking', async ({
  page,
}) => {
  const control = await stubExplore(page, papyriWorld());
  control.delay['same-volume'] = 2500;
  control.delay['linked-data'] = 2500;
  await open(page, papyri);
  const box = page.locator('.explore-band.is-working');
  await expect(box).toBeVisible();
  await expect(box.locator('.explore-working')).toContainText('Checking');
  await expect(box).not.toContainText('See all');
  await expect(page.locator('.explore-band .explore-card').first()).toBeVisible({ timeout: 8000 });
  await expect(page.locator('.explore-band.is-working')).toHaveCount(0);
});

test('the Suggestions tab shows the same working line while it looks', async ({ page }) => {
  const control = await stubExplore(page, papyriWorld());
  control.delay['same-volume'] = 2500;
  await open(page, papyri);
  await page.getByRole('tab', { name: /^Suggestions/ }).click();
  await expect(page.locator('.explore-panel .explore-working')).toContainText(
    'other chapters in the book',
  );
  await expect(page.locator('.explore-panel .explore-working')).toHaveCount(0, { timeout: 8000 });
});

test('the live region says it is looking, then how many it found', async ({ page }) => {
  const control = await stubExplore(page, papyriWorld());
  control.delay['same-volume'] = 1500;
  await open(page, papyri);
  await expect(page.locator('[data-explore-status]')).toHaveText('Looking for suggestions…');
  await expect(page.locator('[data-explore-status]')).toHaveText(/^\d+ suggestions? found$/, {
    timeout: 8000,
  });
});

test('a tab badge that is still counting shows a spinner, not a stray mark', async ({ page }) => {
  const control = await stubExplore(page, papyriWorld());
  control.delay['same-volume'] = 2500;
  await open(page, papyri);
  const badge = page.locator('[data-focus-key="tab-explore"] .tab-count');
  await expect(badge).toHaveClass(/is-loading/);
  // The dots stay in the page for assistive technology and tests, but are not drawn.
  expect(await badge.evaluate((node) => getComputedStyle(node).fontSize)).toBe('0px');
  await expect(badge).not.toHaveClass(/is-loading/, { timeout: 8000 });
  expect(await badge.evaluate((node) => getComputedStyle(node).fontSize)).not.toBe('0px');
});

test.describe('with suggestions switched off', () => {
  test.use({
    storageState: {
      cookies: [],
      origins: [
        {
          origin: 'http://127.0.0.1:8617',
          localStorage: [{ name: 'medjat-suggestions', value: 'off' }],
        },
      ],
    },
  });
  test('the off switch shows no band and no Explore tab and makes no suggestion requests', async ({
    page,
  }) => {
    const control = await stubExplore(page, { ...chapterWorld(), dataCite: dataset });
    await open(page, CHAPTER);
    await page.waitForTimeout(1500);
    await expect(page.locator('.explore-band')).toHaveCount(0);
    await expect(page.getByRole('tab')).toHaveCount(3);
    await expect(page.getByRole('tab', { name: /^Suggestions/ })).toHaveCount(0);
    expect(
      control.log.some((url) =>
        /datacite|isbn|rows=15|relation\.object/.test(decodeURIComponent(url)),
      ),
    ).toBe(false);
  });
});
