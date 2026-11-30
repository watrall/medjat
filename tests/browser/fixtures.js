const pleiades = {
  description: 'An ancient Egyptian city and the burial place of its first kings.',
  placeTypes: ['settlement', 'cemetery'],
  locations: [
    { start: -4500, end: 1999 },
    { start: -3000, end: 640 },
  ],
  names: [{ romanized: 'Abydos' }, { romanized: 'Ebot' }],
  connections: [{}],
  creators: [{ name: 'M. Drew Bear' }, { name: 'R. Talbert' }],
};
export async function stubPlaceServices(page) {
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
  await page.route('https://pleiades.stoa.org/**', (route) => route.fulfill({ json: pleiades }));
}
export async function openPlaceFinder(page) {
  const open = await page.locator('.place-sheet').evaluate((node) => node.open);
  if (!open) await page.locator('.place-finder-toggle').click();
}
export async function choosePlace(page, id) {
  await openPlaceFinder(page);
  await page.locator(`[data-place-id="${id}"]`).first().click();
}
export async function stubCitations(page) {
  await page.route('https://api.opencitations.net/**', (route) => route.fulfill({ json: [] }));
}

export async function stubExplore(
  page,
  {
    seed = '',
    records = {},
    siblings = [],
    byIsbn = [],
    neighbours = [],
    others = [],
    byName = [],
    similar = [],
    citationCounts = {},
    citations = {},
    dataCite = [],
    authorData = [],
  } = {},
) {
  const control = { failing: [], delay: {}, log: [] };
  const threadOf = (url) => {
    const text = decodeURIComponent(url.href.replaceAll('+', ' '));
    if (url.hostname === 'api.datacite.org')
      return text.includes('relatedIdentifier') ? 'linked-data' : 'author-data';
    if (url.hostname === 'api.opencitations.net')
      return seed && text.includes(`/citations/doi:${seed}`) ? 'read-together' : 'same-sources';
    if (text.includes('relation.object') || text.includes('isbn:')) return 'same-volume';
    if (text.includes('issn:') || text.includes('query.container-title')) return 'same-issue';
    if (text.includes('orcid:') || text.includes('query.author') || text.includes('query.editor'))
      return 'same-people';
    if (url.searchParams.get('rows') === '15') return 'similar-terms';
    return '';
  };
  const json = (body) => ({ json: body });
  const works = (items) => json({ message: { items, 'total-results': items.length } });
  await page.route('https://api.crossref.org/**', async (route) => {
    const url = new URL(route.request().url());
    control.log.push(url.href);
    const thread = threadOf(url);
    if (control.delay[thread]) await new Promise((r) => setTimeout(r, control.delay[thread]));
    if (control.failing.includes(thread)) return route.fulfill({ status: 400, body: '{}' });
    const text = decodeURIComponent(url.search.replaceAll('+', ' '));
    const direct = /^\/works\/(.+)$/.exec(url.pathname);
    if (direct) {
      const record = records[decodeURIComponent(direct[1]).toLowerCase()];
      return record
        ? route.fulfill(json({ message: record }))
        : route.fulfill({ status: 404, body: '{}' });
    }
    if (text.includes('relation.object')) return route.fulfill(works(siblings));
    if (text.includes('isbn:')) return route.fulfill(works(byIsbn));
    if (text.includes('issn:') || text.includes('query.container-title'))
      return route.fulfill(works(neighbours));
    if (text.includes('orcid:')) return route.fulfill(works(others));
    if (text.includes('query.author') || text.includes('query.editor'))
      return route.fulfill(works(byName));
    if (text.includes('filter=doi:')) {
      const wanted = [...text.matchAll(/doi:([^,&]+)/g)].map((m) => m[1].toLowerCase());
      return route.fulfill(works(wanted.map((doi) => records[doi]).filter(Boolean)));
    }
    if (url.searchParams.get('rows') === '15') return route.fulfill(works(similar));
    return route.fulfill(works([]));
  });
  await page.route('https://api.opencitations.net/**', async (route) => {
    const url = new URL(route.request().url());
    control.log.push(url.href);
    const thread = threadOf(url);
    if (control.delay[thread]) await new Promise((r) => setTimeout(r, control.delay[thread]));
    if (control.failing.includes(thread)) return route.fulfill({ status: 400, body: '{}' });
    const doi = decodeURIComponent(url.pathname).split('doi:')[1];
    if (url.pathname.includes('/citation-count/'))
      return route.fulfill(json([{ count: String(citationCounts[doi] ?? 0) }]));
    return route.fulfill(json(citations[doi] ?? []));
  });
  await page.route('https://api.datacite.org/**', async (route) => {
    const url = new URL(route.request().url());
    control.log.push(url.href);
    const thread = threadOf(url);
    if (control.delay[thread]) await new Promise((r) => setTimeout(r, control.delay[thread]));
    if (control.failing.includes(thread)) return route.fulfill({ status: 400, body: '{}' });
    const bare = !decodeURIComponent(url.searchParams.get('query') || '').includes(
      'https://doi.org/',
    );
    const list = thread === 'author-data' ? authorData : bare ? dataCite : [];
    return route.fulfill(json({ data: list, meta: { total: list.length } }));
  });
  return control;
}
