import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWork } from '../js/data.js';
import { request } from '../js/crossref.js';
import { runProvider } from '../js/explore-engine.js';
import {
  DEFAULT_PROVIDERS,
  authorData,
  linkedData,
  readTogether,
  sameIssue,
  samePeople,
  sameSources,
  sameVolume,
  similarTerms,
  titleTerms,
  toSuggestion,
} from '../js/explore-providers.js';
import {
  ARTICLE,
  DC_ORCID,
  DC_REVERSE,
  jsonApi,
  ARTICLE_NEIGHBOURS,
  CHAPTER,
  CHAPTER_BY_ISBN,
  CHAPTER_SIBLINGS,
  OC,
  ORCID_ID,
  ORCID_OTHERS,
  ORCID_WORK,
  SOURCES_WORK,
  SPARSE,
} from './explore-fixtures.js';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const crossref = (items, total = items.length) => ({
  message: { items, 'total-results': total },
});
// Answers by the first rule whose test matches the URL; anything else is a 404 that fails loudly.
function router(rules) {
  const log = [];
  const fetcher = async (input) => {
    const url = String(input);
    log.push(url);
    for (const [matches, respond] of rules)
      if (matches(url)) {
        const out = await respond(url);
        return out instanceof Response ? out : json(out);
      }
    return json({}, 404);
  };
  return { fetcher, log };
}
const has = (text) => (url) => decodeURIComponent(url.replaceAll('+', ' ')).includes(text);
const ctxFor = (fetcher, take = () => true) => ({
  signal: new AbortController().signal,
  fetcher,
  fresh: true,
  take,
});
const run = (provider, seed, fetcher, take) => runProvider(provider, seed, ctxFor(fetcher, take));
const ids = (result) => result.suggestions.map((s) => s.doi);
const item = (doi, extra = {}) => ({
  DOI: doi,
  type: 'journal-article',
  title: [`Title of ${doi}`],
  issued: { 'date-parts': [[2010]] },
  ...extra,
});

test('toSuggestion summarizes a work for every provider the same way', () => {
  const work = normalizeWork(ARTICLE);
  const suggestion = toSuggestion(work, { thread: 'same-issue', reason: 'why', strength: 2 });
  assert.equal(suggestion.id, work.doi);
  assert.equal(suggestion.source, 'crossref');
  assert.equal(suggestion.work, work);
  assert.equal(suggestion.summary.title, work.title);
  assert.equal(suggestion.summary.year, String(work.year));
  assert.equal(suggestion.summary.venue, work.container);
  assert.equal(suggestion.reason, 'why');
  assert.deepEqual(suggestion.alsoBecause, []);
});

test('sameVolume uses the relation first and falls back to the ISBN', async () => {
  const seed = normalizeWork(CHAPTER);
  const relation = router([
    [has('relation.object'), () => crossref(CHAPTER_SIBLINGS)],
    [has('isbn:'), () => crossref(CHAPTER_BY_ISBN)],
  ]);
  const first = await run(sameVolume, seed, relation.fetcher);
  assert.equal(first.via, 'relation');
  assert.ok(first.suggestions.length > 0);
  assert.ok(!ids(first).includes(seed.doi));
  assert.match(first.suggestions[0].reason, /^Another chapter in /);
  const broken = router([
    [has('relation.object'), () => json({}, 400)],
    [has('isbn:'), () => crossref(CHAPTER_BY_ISBN)],
  ]);
  const second = await run(sameVolume, seed, broken.fetcher);
  assert.equal(second.status, 'ok');
  assert.equal(second.via, 'isbn');
  assert.ok(broken.log.some((url) => decodeURIComponent(url).includes('isbn:978')));
});

test('sameVolume tries each of the seed ISBNs until one finds siblings', async () => {
  const seed = normalizeWork({
    ...CHAPTER,
    relation: {},
    ISBN: ['9780000000001', '9780000000002'],
  });
  const { fetcher, log } = router([
    [has('isbn:9780000000001'), () => crossref([])],
    [has('isbn:9780000000002'), () => crossref(CHAPTER_BY_ISBN)],
  ]);
  const result = await run(sameVolume, seed, fetcher);
  assert.equal(result.via, 'isbn');
  assert.equal(log.length, 2);
});

test('sameVolume applies only to a chapter with a book link or an ISBN', () => {
  assert.equal(sameVolume.applies(normalizeWork(CHAPTER)), true);
  assert.equal(sameVolume.applies(normalizeWork(ARTICLE)), false);
  assert.equal(sameVolume.applies(normalizeWork(SPARSE)), false);
});

test("sameIssue keeps the seed's volume and issue and orders by page distance", async () => {
  const seed = normalizeWork(ARTICLE);
  const otherIssue = item('10.1111/other-issue', { volume: seed.volume, issue: '9', page: '1-2' });
  const otherVolume = item('10.1111/other-volume', { volume: '1', issue: seed.issue });
  const { fetcher } = router([
    [has('issn:'), () => crossref([...ARTICLE_NEIGHBOURS, otherIssue, otherVolume])],
  ]);
  const result = await run(sameIssue, seed, fetcher);
  assert.equal(result.via, 'issn');
  assert.ok(!ids(result).includes(seed.doi));
  assert.ok(!ids(result).includes('10.1111/other-issue'));
  assert.ok(!ids(result).includes('10.1111/other-volume'));
  const here = Number.parseInt(seed.pages, 10);
  const distance = (s) => Math.abs(Number.parseInt(s.work.pages, 10) - here);
  const distances = result.suggestions.map(distance);
  assert.deepEqual(
    distances,
    [...distances].sort((a, b) => a - b),
  );
  assert.match(result.suggestions[0].reason, /^Same issue of /);
});

test('sameIssue adds neighbouring issues only when the issue itself has fewer than three', async () => {
  const seed = normalizeWork({ ...ARTICLE, issue: '4' });
  const same = (n) =>
    item(`10.1111/same${n}`, { volume: seed.volume, issue: '4', page: `${n}0-${n}5` });
  const near = (n, issue) =>
    item(`10.1111/near${n}`, { volume: seed.volume, issue, page: `${n}0-${n}5` });
  const far = item('10.1111/far', { volume: seed.volume, issue: '9', page: '5-6' });
  const few = router([
    [has('issn:'), () => crossref([same(1), same(2), near(1, '3'), near(2, '5'), far])],
  ]);
  const sparse = await run(sameIssue, seed, few.fetcher);
  assert.deepEqual(ids(sparse).sort(), [
    '10.1111/near1',
    '10.1111/near2',
    '10.1111/same1',
    '10.1111/same2',
  ]);
  assert.match(
    sparse.suggestions.find((s) => s.doi === '10.1111/near1').reason,
    /^Neighbouring issue of /,
  );
  const plenty = router([
    [has('issn:'), () => crossref([same(1), same(2), same(3), near(1, '3')])],
  ]);
  const full = await run(sameIssue, seed, plenty.fetcher);
  assert.deepEqual(ids(full).sort(), ['10.1111/same1', '10.1111/same2', '10.1111/same3']);
});

test('sameIssue orders by date when pages are missing or are article numbers', async () => {
  const seed = normalizeWork({
    ...ARTICLE,
    page: 'e101',
    published: undefined,
    issued: { 'date-parts': [[2015, 6]] },
  });
  const at = (doi, month, page) =>
    item(doi, {
      volume: seed.volume,
      issue: seed.issue,
      page,
      issued: { 'date-parts': [[2015, month]] },
    });
  const { fetcher } = router([
    [
      has('issn:'),
      () =>
        crossref([at('10.1111/jan', 1, 'e5'), at('10.1111/jul', 7), at('10.1111/jun', 6, 'e9')]),
    ],
  ]);
  const result = await run(sameIssue, seed, fetcher);
  assert.deepEqual(ids(result), ['10.1111/jun', '10.1111/jul', '10.1111/jan']);
});

test("the container fallback drops other institutions' records returned by the fuzzy query", async () => {
  const seed = normalizeWork(ARTICLE);
  const container = seed.container;
  const { fetcher } = router([
    [has('issn:'), () => json({}, 400)],
    [
      has('query.container-title'),
      () =>
        crossref([
          item('10.1111/right', {
            volume: seed.volume,
            issue: seed.issue,
            'container-title': [container],
          }),
          item('10.1111/petrie', {
            volume: seed.volume,
            issue: seed.issue,
            'container-title': ['Petrie Museum of Egyptian Archaeology'],
          }),
        ]),
    ],
  ]);
  const result = await run(sameIssue, seed, fetcher);
  assert.equal(result.via, 'container');
  assert.deepEqual(ids(result), ['10.1111/right']);
});

test('sameIssue applies to an article with a journal, a volume and a year, with or without an ISSN', () => {
  assert.equal(sameIssue.applies(normalizeWork({ ...ARTICLE, ISSN: undefined })), true);
  assert.equal(sameIssue.applies(normalizeWork(ARTICLE)), true);
  assert.equal(sameIssue.applies(normalizeWork(CHAPTER)), false);
  assert.equal(sameIssue.applies(normalizeWork(SPARSE)), false);
});

test('samePeople matches by iD and by name, and only the name match carries the caution', async () => {
  const seed = normalizeWork({
    ...ORCID_WORK,
    author: [
      ...ORCID_WORK.author.filter((a) => a.ORCID).slice(0, 1),
      { given: 'Ada', family: 'Smith' },
    ],
  });
  const person = seed.authors[1];
  assert.equal(person.orcid, '');
  const { fetcher } = router([
    [has(`orcid:${ORCID_ID}`), () => crossref(ORCID_OTHERS)],
    [
      has('query.author=Ada Smith'),
      () =>
        crossref([
          item('10.1111/ada', { author: [{ given: 'Ada', family: 'Smith' }] }),
          item('10.1111/beatrice', { author: [{ given: 'Beatrice', family: 'Smith' }] }),
          item('10.1111/jones', { author: [{ given: 'Ada', family: 'Jones' }] }),
          item('10.1111/lower', { author: [{ given: 'a.', family: 'SMITH' }] }),
        ]),
    ],
  ]);
  const result = await run(samePeople, seed, fetcher);
  assert.equal(result.status, 'ok');
  const byId = result.suggestions.filter((s) =>
    s.detail.every((d) => !/other people with this name/.test(d)),
  );
  assert.ok(byId.length > 0);
  assert.ok(byId.every((s) => /^Also by /.test(s.reason) && !/name only/.test(s.reason)));
  const byName = result.suggestions.filter((s) =>
    s.detail.some((d) => /other people with this name/.test(d)),
  );
  assert.deepEqual(byName.map((s) => s.doi).sort(), ['10.1111/ada', '10.1111/lower']);
  assert.ok(byName.every((s) => /matched by name only/.test(s.reason)));
  assert.ok(result.suggestions.every((s) => s.doi !== seed.doi));
});

test('samePeople searches editors by the editor field', async () => {
  const seed = normalizeWork({
    DOI: '10.1234/book-chapter',
    type: 'book-chapter',
    title: ['A chapter'],
    editor: [{ given: 'Erik', family: 'Hornung' }],
  });
  const { fetcher, log } = router([
    [
      has('query.editor=Erik Hornung'),
      () => crossref([item('10.1111/h', { editor: [{ given: 'Erik', family: 'Hornung' }] })]),
    ],
  ]);
  const result = await run(samePeople, seed, fetcher);
  assert.deepEqual(ids(result), ['10.1111/h']);
  assert.ok(log.every((url) => !decodeURIComponent(url).includes('query.author')));
});

test('samePeople looks at no more than three authors and two editors', async () => {
  const people = (n) => Array.from({ length: n }, (_, i) => ({ given: `G${i}`, family: `F${i}` }));
  const seed = normalizeWork({
    DOI: '10.1234/many',
    title: ['Many'],
    author: people(6),
    editor: people(5),
  });
  const { fetcher, log } = router([[() => true, () => crossref([])]]);
  await run(samePeople, seed, fetcher);
  assert.equal(log.length, 5);
});

test('samePeople: one person failing does not lose the others, and all failing is a failure', async () => {
  const seed = normalizeWork({
    DOI: '10.1234/two',
    title: ['Two'],
    author: [
      { given: 'Ada', family: 'Smith' },
      { given: 'Bob', family: 'Jones' },
    ],
  });
  const partly = router([
    [has('query.author=Ada Smith'), () => json({}, 400)],
    [
      has('query.author=Bob Jones'),
      () => crossref([item('10.1111/b', { author: [{ given: 'Bob', family: 'Jones' }] })]),
    ],
  ]);
  assert.deepEqual(ids(await run(samePeople, seed, partly.fetcher)), ['10.1111/b']);
  const none = router([[() => true, () => json({}, 400)]]);
  assert.equal((await run(samePeople, seed, none.fetcher)).status, 'failed');
});

test('samePeople applies only when the record names someone', () => {
  assert.equal(samePeople.applies(normalizeWork(ORCID_WORK)), true);
  assert.equal(samePeople.applies(normalizeWork(SPARSE)), false);
});

// A source's citing list, as OpenCitations answers it.
const citing = (...dois) =>
  dois.map((doi) => ({ citing: `omid:br/1 doi:${doi}`, creation: '2022-01-01' }));
const seedWithSources = (refs) =>
  normalizeWork({
    DOI: '10.1234/seed-sources',
    title: ['Seed'],
    reference: refs.map((doi) => ({ DOI: doi, unstructured: `Deposited text for ${doi}` })),
  });
// A routed OpenCitations stand-in: counts and lists per source, plus Crossref hydration.
function citationWorld(sources) {
  return router([
    [
      has('/citation-count/'),
      (url) => {
        const doi = decodeURIComponent(url).split('doi:')[1];
        return [{ count: String(sources[doi]?.count ?? 0) }];
      },
    ],
    [
      has('/citations/'),
      (url) => {
        const doi = decodeURIComponent(url).split('doi:')[1];
        return sources[doi]?.rows ?? [];
      },
    ],
    [
      has('filter=doi:'),
      (url) => {
        const wanted = [...decodeURIComponent(url).matchAll(/doi:([^,&]+)/g)].map((m) => m[1]);
        return crossref(wanted.map((doi) => item(doi)));
      },
    ],
  ]);
}

test('sameSources needs two shared sources and ranks rarely cited sources higher', async () => {
  const refs = ['10.5000/a', '10.5000/b', '10.5000/c', '10.5000/d'];
  const many = Array.from({ length: 200 }, (_, i) => `10.6000/filler${i}`);
  const world = citationWorld({
    '10.5000/a': { count: 200, rows: citing('10.6000/x', '10.6000/only-a', ...many.slice(0, 198)) },
    '10.5000/b': { count: 3, rows: citing('10.6000/x', '10.6000/y', '10.1234/seed-sources') },
    '10.5000/c': { count: 5, rows: citing('10.6000/y', '10.6000/z') },
    '10.5000/d': { count: 5, rows: citing('10.6000/y', '10.6000/z') },
  });
  const result = await run(sameSources, seedWithSources(refs), world.fetcher);
  assert.equal(result.status, 'ok');
  assert.deepEqual(ids(result).sort(), ['10.6000/x', '10.6000/y', '10.6000/z']);
  assert.ok(!ids(result).includes('10.6000/only-a'));
  assert.ok(!ids(result).includes('10.1234/seed-sources'));
  const strength = Object.fromEntries(result.suggestions.map((s) => [s.doi, s.strength]));
  assert.ok(strength['10.6000/y'] > strength['10.6000/x']);
  assert.equal(
    result.suggestions.find((s) => s.doi === '10.6000/x').reason,
    'Cites 2 of the same sources',
  );
  assert.equal(
    result.suggestions.find((s) => s.doi === '10.6000/y').reason,
    'Cites 3 of the same sources',
  );
});

test("sameSources lists the shared sources using the seed's own reference text", async () => {
  const world = citationWorld({
    '10.5000/a': { count: 2, rows: citing('10.6000/x') },
    '10.5000/b': { count: 2, rows: citing('10.6000/x') },
    '10.5000/c': { count: 2, rows: citing('10.6000/q') },
  });
  const result = await run(
    sameSources,
    seedWithSources(['10.5000/a', '10.5000/b', '10.5000/c']),
    world.fetcher,
  );
  const detail = result.suggestions[0].detail;
  assert.deepEqual(detail, ['Deposited text for 10.5000/a', 'Deposited text for 10.5000/b']);
});

test('sameSources asks counts first and never fetches the list of a very cited source', async () => {
  const refs = Array.from({ length: 12 }, (_, i) => `10.5000/r${i}`);
  const sources = Object.fromEntries(
    refs.map((doi) => [doi, { count: 3, rows: citing('10.6000/x', '10.6000/y') }]),
  );
  sources['10.5000/r0'] = { count: 73495, rows: citing('10.6000/huge') };
  sources['10.5000/r1'] = { count: 1, rows: citing('10.1234/seed-sources') };
  const world = citationWorld(sources);
  const result = await run(sameSources, seedWithSources(refs), world.fetcher);
  const lists = world.log.filter((url) => url.includes('/citations/'));
  const counts = world.log.filter((url) => url.includes('/citation-count/'));
  assert.ok(counts.length <= 10);
  assert.ok(lists.length <= 10);
  assert.ok(lists.every((url) => !url.includes('r0') && !url.includes('doi:10.5000/r1')));
  assert.ok(!ids(result).includes('10.6000/huge'));
});

test('sameSources stops when the request budget runs out', async () => {
  const refs = Array.from({ length: 10 }, (_, i) => `10.5000/r${i}`);
  const world = citationWorld(
    Object.fromEntries(refs.map((doi) => [doi, { count: 3, rows: citing('10.6000/x') }])),
  );
  let granted = 0;
  const take = () => granted++ < 4;
  const result = await run(sameSources, seedWithSources(refs), world.fetcher, take);
  assert.ok(world.log.length <= 4);
  assert.ok(['ok', 'empty'].includes(result.status));
});

test('sameSources is a failure, not an empty answer, when OpenCitations cannot be reached', async () => {
  const down = router([[has('opencitations'), () => json({}, 400)]]);
  const refs = ['10.5000/a', '10.5000/b', '10.5000/c'];
  assert.equal((await run(sameSources, seedWithSources(refs), down.fetcher)).status, 'failed');
});

test('sameSources applies only with three references that have DOIs', () => {
  assert.equal(sameSources.applies(seedWithSources(['10.5000/a', '10.5000/b', '10.5000/c'])), true);
  assert.equal(sameSources.applies(seedWithSources(['10.5000/a', '10.5000/b'])), false);
  assert.equal(sameSources.applies(normalizeWork(SPARSE)), false);
});

test('sameSources works on the real captured references', async () => {
  const seed = normalizeWork(SOURCES_WORK);
  const world = citationWorld(OC);
  const result = await run(sameSources, seed, world.fetcher);
  assert.ok(['ok', 'empty'].includes(result.status));
});

const citedSeed = (count = 5) =>
  normalizeWork({ DOI: '10.1234/seed-cited', title: ['Seed'], 'is-referenced-by-count': count });
const withRefs = (doi, ...refs) =>
  item(doi, { reference: refs.map((r) => ({ DOI: r })), title: [`Citer ${doi}`] });

test('readTogether finds works cited by at least two of the citers', async () => {
  const world = router([
    [has('/citations/'), () => citing('10.7000/c1', '10.7000/c2', '10.7000/c3')],
    [
      (url) => has('filter=doi:10.7000/c1')(url),
      () =>
        crossref([
          withRefs('10.7000/c1', '10.8000/d1', '10.8000/d2', '10.7000/c2'),
          withRefs('10.7000/c2', '10.8000/d1', '10.8000/d3', '10.1234/seed-cited'),
          withRefs('10.7000/c3', '10.8000/d1'),
        ]),
    ],
    [has('filter=doi:10.8000/d1'), () => crossref([item('10.8000/d1')])],
  ]);
  const result = await run(readTogether, citedSeed(), world.fetcher);
  assert.equal(result.status, 'ok');
  assert.deepEqual(ids(result), ['10.8000/d1']);
  assert.equal(result.suggestions[0].reason, 'Cited together with this work by 3 papers');
});

test('readTogether is skipped for a record with more than 400 citers, and applies only when cited', async () => {
  const world = router([[() => true, () => []]]);
  const result = await run(readTogether, citedSeed(401), world.fetcher);
  assert.equal(result.status, 'empty');
  assert.equal(world.log.length, 0);
  assert.equal(readTogether.applies(citedSeed(0)), false);
  assert.equal(readTogether.applies(normalizeWork(SPARSE)), false);
  assert.equal(readTogether.applies(citedSeed(3)), true);
});

test('similarTerms asks for the longest distinctive title words and drops the seed', async () => {
  const seed = normalizeWork({
    DOI: '10.1234/seed-title',
    title: ['The Funerary Offerings and Burial Customs of Saqqara'],
  });
  const { fetcher, log } = router([
    [
      has('query.bibliographic'),
      () =>
        crossref([
          item('10.1234/seed-title', { title: [seed.title] }),
          item('10.9000/a', {
            title: ['Secure burial and its offerings'],
            issued: { 'date-parts': [[1995]] },
          }),
          item('10.9000/b', {
            title: ['Funerary customs at the necropolis'],
            issued: { 'date-parts': [[2021]] },
          }),
        ]),
    ],
  ]);
  const result = await run(similarTerms, seed, fetcher);
  assert.deepEqual(ids(result).sort(), ['10.9000/a', '10.9000/b']);
  const query = new URL(log[0]).searchParams.get('query.bibliographic');
  for (const word of ['funerary', 'offerings', 'burial', 'customs', 'saqqara'])
    assert.match(query, new RegExp(word));
  assert.doesNotMatch(query, /\b(the|and|of)\b/i);
  assert.match(
    result.suggestions.find((s) => s.doi === '10.9000/a').reason,
    /^Titles share terms: offerings, burial$/,
  );
  assert.match(
    result.suggestions.find((s) => s.doi === '10.9000/b').reason,
    /^Titles share terms: funerary, customs$/,
  );
});

test('similarTerms applies to any titled record, and not to an untitled one', () => {
  assert.equal(similarTerms.applies(normalizeWork(SPARSE)), true);
  assert.equal(similarTerms.applies(normalizeWork({ DOI: '10.1234/untitled' })), false);
  assert.equal(
    similarTerms.applies(normalizeWork({ DOI: '10.1234/short', title: ['The Nile'] })),
    false,
  );
});

test('a sparse record applies only to the title-terms thread', () => {
  const seed = normalizeWork(SPARSE);
  const applying = [
    sameVolume,
    sameIssue,
    samePeople,
    sameSources,
    readTogether,
    similarTerms,
  ].filter((provider) => provider.applies(seed));
  assert.deepEqual(
    applying.map((p) => p.id),
    ['similar-terms'],
  );
});

test("every suggestion call to Crossref waits behind the reader's own requests", async () => {
  const providers = [
    [sameVolume, normalizeWork(CHAPTER), has('relation.object')],
    [sameIssue, normalizeWork(ARTICLE), has('issn:')],
    [samePeople, normalizeWork({ ...ORCID_WORK }), has('orcid:')],
    [similarTerms, normalizeWork(CHAPTER), has('query.bibliographic')],
  ];
  for (const [provider, seed, isProviderCall] of providers) {
    const order = [];
    const fetcher = async (input) => {
      const url = String(input);
      order.push(isProviderCall(url) ? 'suggestion' : 'reader');
      return json(crossref([]));
    };
    const first = request('https://api.crossref.org/works?reader=first', { fetcher, fresh: true });
    const running = run(provider, seed, fetcher);
    await new Promise((resolve) => setTimeout(resolve, 30));
    const second = request('https://api.crossref.org/works?reader=second', {
      fetcher,
      fresh: true,
    });
    await Promise.all([first, running, second]);
    assert.deepEqual(order.slice(0, 2), ['reader', 'reader'], provider.id);
    assert.equal(order[2], 'suggestion', provider.id);
  }
});

const CHAPTER_DOI = '10.13173/9783447125116.207';
const linkedSeed = () =>
  normalizeWork({ DOI: CHAPTER_DOI, type: 'book-chapter', title: ['A chapter about papyri'] });

test('linkedData merges the bare and URL forms and survives one of them failing', async () => {
  const both = router([
    [has(`relatedIdentifier:"${CHAPTER_DOI}"`), () => DC_REVERSE],
    [has(`relatedIdentifier:"https://doi.org/${CHAPTER_DOI}"`), () => jsonApi([])],
  ]);
  const found = await run(linkedData, linkedSeed(), both.fetcher);
  assert.equal(found.status, 'ok');
  assert.equal(found.via, 'bare');
  assert.equal(found.suggestions[0].source, 'datacite');
  assert.equal(found.suggestions[0].work, null);
  assert.equal(found.suggestions[0].doi, '10.34616/wbzzci');
  assert.equal(
    found.suggestions[0].reason,
    'Dataset linked by its depositor: Supplements this work',
  );
  assert.equal(found.suggestions[0].summary.venue, 'Uniwersytet Wrocławski');
  assert.equal(found.suggestions[0].summary.type, 'Dataset');
  const oneDown = router([
    [has(`relatedIdentifier:"https://doi.org/`), () => json({}, 400)],
    [has(`relatedIdentifier:"${CHAPTER_DOI}"`), () => DC_REVERSE],
  ]);
  const partly = await run(linkedData, linkedSeed(), oneDown.fetcher);
  assert.equal(partly.status, 'ok');
  assert.equal(partly.suggestions.length, 1);
  const allDown = router([[() => true, () => json({}, 400)]]);
  assert.equal((await run(linkedData, linkedSeed(), allDown.fetcher)).status, 'failed');
});

test('linkedData shows several versions as one entry that says so', async () => {
  const version = (doi, updated) => ({
    ...DC_REVERSE.data[0],
    id: doi,
    attributes: { ...DC_REVERSE.data[0].attributes, doi, updated },
  });
  const { fetcher } = router([
    [
      has(`relatedIdentifier:"${CHAPTER_DOI}"`),
      () => jsonApi([version('10.1234/d', '2024-01-01'), version('10.1234/d.v2', '2025-01-01')]),
    ],
    [has('https://doi.org/'), () => jsonApi([])],
  ]);
  const result = await run(linkedData, linkedSeed(), fetcher);
  assert.equal(result.suggestions.length, 1);
  assert.equal(result.suggestions[0].doi, '10.1234/d.v2');
  assert.deepEqual(result.suggestions[0].detail, ['2 versions registered']);
});

test('authorData finds datasets by an author with an ORCID iD, and applies only with one', async () => {
  const seed = normalizeWork(ORCID_WORK);
  assert.equal(authorData.applies(seed), true);
  assert.equal(authorData.applies(normalizeWork(SPARSE)), false);
  assert.equal(
    authorData.applies(
      normalizeWork({ DOI: '10.1234/no-iD', author: [{ given: 'A', family: 'B' }] }),
    ),
    false,
  );
  const { fetcher, log } = router([[has('creators.nameIdentifiers'), () => DC_ORCID]]);
  const result = await run(authorData, seed, fetcher);
  assert.equal(result.status, 'ok');
  assert.ok(decodeURIComponent(log[0]).includes(`https://orcid.org/${ORCID_ID}`));
  assert.match(result.suggestions[0].reason, /^Dataset by .+ \(same ORCID iD\)$/);
  assert.equal(result.suggestions[0].source, 'datacite');
});

test('authorData looks at exactly three authors, each by their own iD', async () => {
  const iDs = [
    '0000-0002-1825-0097',
    '0000-0001-5109-3700',
    '0000-0002-1694-233X',
    '0000-0001-9844-1231',
  ];
  const seed = normalizeWork({
    DOI: '10.1234/many-iDs',
    title: ['Many'],
    author: iDs.map((id, n) => ({ given: 'G', family: `F${n}`, ORCID: `https://orcid.org/${id}` })),
  });
  const { fetcher, log } = router([[() => true, () => jsonApi([])]]);
  await run(authorData, seed, fetcher);
  assert.equal(log.length, 3);
  const queried = log.map((url) => decodeURIComponent(url).match(/orcid\.org\/([\dX-]+)/)[1]);
  assert.deepEqual(queried, iDs.slice(0, 3));
});

test('the default providers run in the planned order, closest first', () => {
  assert.deepEqual(
    DEFAULT_PROVIDERS.map((p) => p.id),
    [
      'linked-data',
      'same-volume',
      'same-issue',
      'same-people',
      'author-data',
      'same-sources',
      'read-together',
      'similar-terms',
    ],
  );
});

test('a sparse record still runs the linked-data lookup and the title-terms search', () => {
  const seed = normalizeWork(SPARSE);
  assert.deepEqual(
    DEFAULT_PROVIDERS.filter((p) => p.applies(seed)).map((p) => p.id),
    ['linked-data', 'similar-terms'],
  );
});

test('sameVolume keeps trying the other ISBNs when one lookup fails', async () => {
  const seed = normalizeWork({
    ...CHAPTER,
    relation: {},
    ISBN: ['9780000000001', '9780000000002'],
  });
  const { fetcher } = router([
    [has('isbn:9780000000001'), () => json({}, 400)],
    [has('isbn:9780000000002'), () => crossref(CHAPTER_BY_ISBN)],
  ]);
  const result = await run(sameVolume, seed, fetcher);
  assert.equal(result.status, 'ok');
  assert.equal(result.via, 'isbn');
  const down = router([[() => true, () => json({}, 400)]]);
  assert.equal((await run(sameVolume, seed, down.fetcher)).status, 'failed');
});

test('sameVolume spends budget only on distinct, well-formed ISBNs', async () => {
  const seed = normalizeWork({
    ...CHAPTER,
    relation: {},
    ISBN: ['not an isbn', '9781617979491', '978-1-61797-949-1'],
  });
  let spent = 0;
  const { fetcher } = router([[() => true, () => crossref([])]]);
  await run(sameVolume, seed, fetcher, () => ++spent > 0);
  assert.equal(spent, 1);
});

test('sameIssue ignores a malformed ISSN instead of putting it in the filter', async () => {
  const seed = normalizeWork({ ...ARTICLE, ISSN: ['1234-5678,volume:1', 'x'] });
  const { fetcher, log } = router([[() => true, () => crossref([])]]);
  await run(sameIssue, seed, fetcher);
  assert.ok(log.every((url) => !decodeURIComponent(url).includes('issn:')));
});

test('sameIssue calls the whole volume "Same volume" when the record has no issue', async () => {
  const seed = normalizeWork({ ...ARTICLE, issue: undefined });
  const { fetcher } = router([
    [has('issn:'), () => crossref([item('10.1111/v', { volume: seed.volume, page: '10-12' })])],
  ]);
  const result = await run(sameIssue, seed, fetcher);
  assert.match(result.suggestions[0].reason, /^Same volume of /);
});

test('sameIssue puts works with comparable pages before works it can only place by date', async () => {
  const seed = normalizeWork({
    ...ARTICLE,
    issued: { 'date-parts': [[2015, 6]] },
    published: undefined,
  });
  const here = Number.parseInt(seed.pages, 10);
  const { fetcher } = router([
    [
      has('issn:'),
      () =>
        crossref([
          item('10.1111/no-pages', {
            volume: seed.volume,
            issue: seed.issue,
            issued: { 'date-parts': [[2015, 6]] },
          }),
          item('10.1111/far-pages', {
            volume: seed.volume,
            issue: seed.issue,
            page: `${here + 200}-${here + 205}`,
            issued: { 'date-parts': [[2015, 6]] },
          }),
        ]),
    ],
  ]);
  const result = await run(sameIssue, seed, fetcher);
  assert.deepEqual(ids(result), ['10.1111/far-pages', '10.1111/no-pages']);
});

test('sameSources weights each shared source by 1/ln(2 + its citations)', async () => {
  const refs = ['10.5000/r1', '10.5000/r2', '10.5000/r3', '10.5000/r4'];
  const world = citationWorld({
    '10.5000/r1': { count: 3, rows: citing('10.6000/rare') },
    '10.5000/r2': { count: 3, rows: citing('10.6000/rare') },
    '10.5000/r3': { count: 300, rows: citing('10.6000/common') },
    '10.5000/r4': { count: 300, rows: citing('10.6000/common') },
  });
  const result = await run(sameSources, seedWithSources(refs), world.fetcher);
  const strength = Object.fromEntries(result.suggestions.map((s) => [s.doi, s.strength]));
  assert.ok(Math.abs(strength['10.6000/rare'] - 2 / Math.log(5)) < 1e-9);
  assert.ok(Math.abs(strength['10.6000/common'] - 2 / Math.log(302)) < 1e-9);
  assert.ok(strength['10.6000/rare'] > strength['10.6000/common']);
});

test('sameSources counts exactly ten sources first, then lists only the small ones', async () => {
  const refs = Array.from({ length: 12 }, (_, i) => `10.5000/r${i}`);
  const sources = Object.fromEntries(
    refs.map((doi) => [doi, { count: 3, rows: citing('10.6000/x', '10.6000/y') }]),
  );
  sources['10.5000/r0'] = { count: 73495, rows: citing('10.6000/huge') };
  sources['10.5000/r1'] = { count: 1, rows: citing('10.1234/seed-sources') };
  const world = citationWorld(sources);
  await run(sameSources, seedWithSources(refs), world.fetcher);
  const counted = world.log.filter((url) => url.includes('/citation-count/'));
  const listed = world.log.filter((url) => url.includes('/citations/'));
  assert.equal(counted.length, 10);
  assert.ok(counted.some((url) => url.includes('r0')));
  assert.equal(listed.length, 8);
  for (const url of listed) {
    const source = url.split('doi:')[1];
    const countAt = world.log.findIndex(
      (entry) => entry.includes('/citation-count/') && entry.endsWith(source),
    );
    assert.ok(
      countAt >= 0 && countAt < world.log.indexOf(url),
      `${source} was counted before it was listed`,
    );
  }
});

test('sameSources actually asks something within a small budget', async () => {
  const refs = Array.from({ length: 10 }, (_, i) => `10.5000/r${i}`);
  const world = citationWorld(
    Object.fromEntries(refs.map((doi) => [doi, { count: 3, rows: citing('10.6000/x') }])),
  );
  let granted = 0;
  await run(sameSources, seedWithSources(refs), world.fetcher, () => granted++ < 4);
  assert.equal(world.log.length, 4);
});

test('sameVolume leaves out front and back matter', async () => {
  const seed = normalizeWork(CHAPTER);
  const page = (doi, title) =>
    item(doi, { type: 'book-chapter', title: [title], 'container-title': [seed.container] });
  const { fetcher } = router([
    [
      has('relation.object'),
      () =>
        crossref([
          page('10.1111/c1', 'Front Matter'),
          page('10.1111/c2', 'Contents'),
          page('10.1111/c3', 'Acknowledgements'),
          page('10.1111/c4', 'List of Illustrations'),
          page('10.1111/c5', 'Index'),
          page('10.1111/c6', 'Bibliography'),
          page('10.1111/c9', 'Front Matters'),
          page('10.1111/c10', 'Maps'),
          page('10.1111/c7', 'Introduction: burial in context'),
          page('10.1111/c8', 'The priests of Karnak'),
          page('10.1111/c11', 'General Index'),
          page('10.1111/c12', 'Front Matter: preliminary pages'),
        ]),
    ],
  ]);
  const result = await run(sameVolume, seed, fetcher);
  assert.deepEqual(ids(result).sort(), ['10.1111/c7', '10.1111/c8']);
});

test('a name-only match is marked weak, and an iD match is not', async () => {
  const seed = normalizeWork({
    ...ORCID_WORK,
    author: [
      ...ORCID_WORK.author.filter((a) => a.ORCID).slice(0, 1),
      { given: 'Ada', family: 'Smith' },
    ],
  });
  const { fetcher } = router([
    [has(`orcid:${ORCID_ID}`), () => crossref(ORCID_OTHERS)],
    [
      has('query.author=Ada Smith'),
      () => crossref([item('10.1111/ada', { author: [{ given: 'Ada', family: 'Smith' }] })]),
    ],
  ]);
  const result = await run(samePeople, seed, fetcher);
  const named = result.suggestions.find((s) => s.doi === '10.1111/ada');
  assert.equal(named.weak, true);
  assert.ok(result.suggestions.filter((s) => s.doi !== '10.1111/ada').every((s) => !s.weak));
});

test('a title match needs two shared terms when the title offers two', async () => {
  const seed = normalizeWork({
    DOI: '10.1234/seed-title',
    title: ['Funerary offerings and burial customs at Saqqara'],
  });
  const { fetcher } = router([
    [
      has('query.bibliographic'),
      () =>
        crossref([
          item('10.9000/one', { title: ['Burial in Nubia'] }),
          item('10.9000/two', { title: ['Funerary customs and burial rites'] }),
        ]),
    ],
  ]);
  const result = await run(similarTerms, seed, fetcher);
  assert.deepEqual(ids(result), ['10.9000/two']);
});

test('very general words never make a title match', () => {
  assert.deepEqual(
    titleTerms('The purpose and context of an analysis of perspectives and aspects'),
    [],
  );
});

test('the title-terms search asks for trimmed records', async () => {
  const seed = normalizeWork({
    DOI: '10.1234/t',
    title: ['Funerary offerings and burial customs'],
  });
  const { fetcher, log } = router([[has('query.bibliographic'), () => crossref([])]]);
  await run(similarTerms, seed, fetcher);
  assert.ok(new URL(log[0]).searchParams.get('select'));
});
