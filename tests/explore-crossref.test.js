import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EGYPT_CONTEXT,
  request,
  getWorksByFilter,
  getWorksByISBN,
  searchBibliographic,
} from '../js/crossref.js';
import { CHAPTER_BY_ISBN, CHAPTER_BY_ISBN_TOTAL, HOSTILE } from './explore-fixtures.js';

const answer = (items, total = items.length) => {
  const urls = [];
  const fetcher = async (url) => {
    urls.push(new URL(url));
    return new Response(JSON.stringify({ message: { items, 'total-results': total } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { fetcher, urls };
};

test('an ISBN lookup strips hyphens and asks for chapters sharing it', async () => {
  const { fetcher, urls } = answer(CHAPTER_BY_ISBN, CHAPTER_BY_ISBN_TOTAL);
  const { works, total } = await getWorksByISBN('978-1-61797-949-1', { fetcher, fresh: true });
  assert.equal(urls[0].searchParams.get('filter'), 'isbn:9781617979491,type:book-chapter');
  assert.equal(works.length, CHAPTER_BY_ISBN.length);
  assert.equal(total, CHAPTER_BY_ISBN_TOTAL);
});

test('an ISBN lookup with no digits asks nothing', async () => {
  const { fetcher, urls } = answer([]);
  assert.deepEqual(await getWorksByISBN('none', { fetcher, fresh: true }), { works: [], total: 0 });
  assert.equal(urls.length, 0);
});

test('a filter lookup sends rows, select, sort, extra query terms and the polite mailto', async () => {
  const { fetcher, urls } = answer(CHAPTER_BY_ISBN);
  await getWorksByFilter('orcid:0000-0002-8201-3627', {
    rows: 10,
    select: 'DOI,title',
    sort: 'published',
    order: 'desc',
    query: { 'query.author': 'Ada Smith' },
    fetcher,
    fresh: true,
  });
  const params = urls[0].searchParams;
  assert.equal(params.get('filter'), 'orcid:0000-0002-8201-3627');
  assert.equal(params.get('rows'), '10');
  assert.equal(params.get('select'), 'DOI,title');
  assert.equal(params.get('sort'), 'published');
  assert.equal(params.get('order'), 'desc');
  assert.equal(params.get('query.author'), 'Ada Smith');
  assert.ok(params.get('mailto'));
});

test('a filter lookup with no filter leaves the filter parameter out', async () => {
  const { fetcher, urls } = answer([]);
  await getWorksByFilter('', { query: { 'query.editor': 'Hornung' }, fetcher, fresh: true });
  assert.equal(urls[0].searchParams.has('filter'), false);
});

test('a record that cannot be read is skipped, not thrown', async () => {
  const { fetcher } = answer([...CHAPTER_BY_ISBN, { title: ['no DOI'] }, null]);
  const { works } = await getWorksByFilter('x:y', { fetcher, fresh: true });
  assert.equal(works.length, CHAPTER_BY_ISBN.length);
});

test('hostile text in a suggestion record stays plain text', async () => {
  const { fetcher } = answer([HOSTILE]);
  const { works } = await getWorksByFilter('x:y', { fetcher, fresh: true });
  assert.doesNotMatch(works[0].title, /</);
});

test('a bibliographic search adds the same ancient-Egypt context the search box does', async () => {
  const { fetcher, urls } = answer([]);
  await searchBibliographic('funerary offerings tombs', { fetcher, fresh: true });
  assert.equal(
    urls[0].searchParams.get('query.bibliographic'),
    `funerary offerings tombs ${EGYPT_CONTEXT}`,
  );
  assert.equal(urls[0].searchParams.get('rows'), '15');
});

test("suggestion lookups wait behind the reader's own requests by default", async () => {
  const order = [];
  const fetcher = async (url) => {
    order.push(new URL(url).searchParams.get('who') || 'suggestion');
    return new Response(JSON.stringify({ message: { items: [], 'total-results': 0 } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  const first = request('https://api.crossref.org/works?who=first', { fetcher, fresh: true });
  const lookup = getWorksByFilter('x:y', { fetcher, fresh: true });
  await new Promise((resolve) => setTimeout(resolve, 30));
  const second = request('https://api.crossref.org/works?who=second', { fetcher, fresh: true });
  await Promise.all([first, lookup, second]);
  assert.deepEqual(order, ['first', 'second', 'suggestion']);
});

test('an ISBN lookup accepts only well-formed ISBNs', async () => {
  const { fetcher, urls } = answer([]);
  for (const bad of [
    'xxxxxxxxxx',
    '12345',
    ['9781617979491', '161797949X'],
    '978161797949; DROP',
    null,
  ])
    assert.deepEqual(await getWorksByISBN(bad, { fetcher, fresh: true }), { works: [], total: 0 });
  assert.equal(urls.length, 0);
  await getWorksByISBN('161797949x', { fetcher, fresh: true });
  await getWorksByISBN('978 1 61797 949 1', { fetcher, fresh: true });
  assert.deepEqual(
    urls.map((url) => url.searchParams.get('filter')),
    ['isbn:161797949X,type:book-chapter', 'isbn:9781617979491,type:book-chapter'],
  );
});

test('a bibliographic search with no usable terms asks nothing', async () => {
  const { fetcher, urls } = answer([]);
  for (const terms of ['', '   ', undefined, null])
    assert.deepEqual(await searchBibliographic(terms, { fetcher, fresh: true }), {
      works: [],
      total: 0,
    });
  assert.equal(urls.length, 0);
});

test('extra query terms cannot override the rows, filter or mailto', async () => {
  const { fetcher, urls } = answer([]);
  await getWorksByFilter('issn:1234-5678', {
    rows: 10,
    query: { rows: '1000', filter: 'evil', mailto: '', 'query.author': 'Ada Smith' },
    fetcher,
    fresh: true,
  });
  const params = urls[0].searchParams;
  assert.equal(params.get('rows'), '10');
  assert.equal(params.get('filter'), 'issn:1234-5678');
  assert.ok(params.get('mailto'));
  assert.equal(params.get('query.author'), 'Ada Smith');
});

test('HTTP errors from Crossref propagate', async () => {
  const fetcher = async () => new Response('{}', { status: 400 });
  await assert.rejects(getWorksByFilter('x:y', { fetcher, fresh: true }));
});
