import test from 'node:test';
import assert from 'node:assert/strict';
import { getAuthorDatasets, getLinkedDatasets, relationLabel } from '../js/explore-datacite.js';
import { DC_ORCID, DC_REVERSE, jsonApi } from './explore-fixtures.js';

const CHAPTER_DOI = '10.13173/9783447125116.207';
const record = (doi, extra = {}) => ({
  id: doi,
  type: 'dois',
  attributes: {
    doi,
    titles: [{ title: 'Excavation measurements' }],
    creators: [{ name: 'Smith, Ada' }],
    publisher: 'figshare',
    publicationYear: 2024,
    types: { resourceTypeGeneral: 'Dataset' },
    relatedIdentifiers: [
      {
        relationType: 'IsSupplementTo',
        relatedIdentifier: CHAPTER_DOI,
        relatedIdentifierType: 'DOI',
      },
    ],
    updated: '2024-01-01T00:00:00Z',
    registered: '2024-01-01T00:00:00Z',
    ...extra,
  },
});
function dataCite(body, status = 200) {
  const urls = [];
  const fetcher = async (input) => {
    urls.push(new URL(String(input)));
    return new Response(JSON.stringify(body), { status });
  };
  return { fetcher, urls };
}
const queryOf = (url) => decodeURIComponent(url.searchParams.get('query'));

test('relationLabel maps the known relations and falls back', () => {
  assert.equal(relationLabel('IsSupplementTo'), 'Supplements this work');
  assert.equal(relationLabel('IsReferencedBy'), 'Cited by this work');
  assert.equal(relationLabel('IsCitedBy'), 'Cited by this work');
  assert.equal(relationLabel('IsDocumentedBy'), 'Documented in this work');
  assert.equal(relationLabel('IsDescribedBy'), 'Documented in this work');
  assert.equal(relationLabel('Obsoletes'), 'Linked data');
  assert.equal(relationLabel(undefined), 'Linked data');
});

test('one reverse query finds the dataset that names the work', async () => {
  const { fetcher, urls } = dataCite(DC_REVERSE);
  const found = await getLinkedDatasets(CHAPTER_DOI, { fetcher, fresh: true });
  assert.equal(urls.length, 1);
  assert.equal(urls[0].origin, 'https://api.datacite.org');
  assert.equal(urls[0].pathname, '/dois');
  assert.equal(queryOf(urls[0]), `relatedIdentifiers.relatedIdentifier:"${CHAPTER_DOI}"`);
  assert.equal(urls[0].searchParams.get('page[size]'), '100');
  assert.equal(found.length, 1);
  assert.deepEqual(found[0], {
    doi: '10.34616/wbzzci',
    title: DC_REVERSE.data[0].attributes.titles[0].title,
    creators: ['Wojciechowska, Agnieszka'],
    year: '2026',
    publisher: 'Uniwersytet Wrocławski',
    type: 'Dataset',
    relationType: 'IsSupplementTo',
    versions: ['10.34616/wbzzci'],
  });
});

test('the URL form of the DOI can be asked for instead', async () => {
  const { fetcher, urls } = dataCite(jsonApi([]));
  await getLinkedDatasets(CHAPTER_DOI, { form: 'url', fetcher, fresh: true });
  assert.equal(
    queryOf(urls[0]),
    `relatedIdentifiers.relatedIdentifier:"https://doi.org/${CHAPTER_DOI}"`,
  );
});

test('three versions of one dataset collapse to one entry showing the newest', async () => {
  const versions = [
    record('10.6084/m9.figshare.35088388', { updated: '2024-01-01T00:00:00Z' }),
    record('10.6084/m9.figshare.35088388.v1', { updated: '2024-03-01T00:00:00Z' }),
    record('10.6084/m9.figshare.35088388.v2', { updated: '2024-06-01T00:00:00Z' }),
  ];
  const { fetcher } = dataCite(jsonApi(versions));
  const found = await getLinkedDatasets(CHAPTER_DOI, { fetcher, fresh: true });
  assert.equal(found.length, 1);
  assert.equal(found[0].doi, '10.6084/m9.figshare.35088388.v2');
  assert.deepEqual(found[0].versions, [
    '10.6084/m9.figshare.35088388.v2',
    '10.6084/m9.figshare.35088388.v1',
    '10.6084/m9.figshare.35088388',
  ]);
});

test('different datasets are not merged, and the seed never lists itself', async () => {
  const { fetcher } = dataCite(
    jsonApi([
      record('10.1234/one'),
      record('10.1234/two', { titles: [{ title: 'A different dataset' }] }),
      record(CHAPTER_DOI),
    ]),
  );
  const found = await getLinkedDatasets(CHAPTER_DOI, { fetcher, fresh: true });
  assert.deepEqual(found.map((d) => d.doi).sort(), ['10.1234/one', '10.1234/two']);
});

test('a DOI with quotes or backslashes asks nothing, so it cannot break the query', async () => {
  const { fetcher, urls } = dataCite(jsonApi([]));
  for (const hostile of ['10.1234/a"b', '10.1234/a\\b', '10.1234/x" OR doi:*'])
    assert.deepEqual(await getLinkedDatasets(hostile, { fetcher, fresh: true }), []);
  assert.equal(urls.length, 0);
});

test('hostile and incomplete records stay plain text', async () => {
  const hostile = record('10.1234/hostile', {
    titles: [{ title: '<img src=x onerror=alert(1)> A dataset' }],
    creators: [{ name: '<b>Eve</b>' }, { givenName: 'Ann', familyName: 'Lee' }, {}],
    publisher: null,
  });
  const untitled = record('10.1234/untitled', { titles: [], creators: [], types: undefined });
  const objectPublisher = record('10.1234/object', {
    titles: [{ title: 'Object publisher' }],
    publisher: { name: 'Zenodo' },
  });
  const { fetcher } = dataCite(jsonApi([hostile, untitled, objectPublisher]));
  const found = Object.fromEntries(
    (await getLinkedDatasets(CHAPTER_DOI, { fetcher, fresh: true })).map((d) => [d.doi, d]),
  );
  assert.doesNotMatch(found['10.1234/hostile'].title, /</);
  assert.deepEqual(found['10.1234/hostile'].creators, ['Eve', 'Ann Lee']);
  assert.equal(found['10.1234/hostile'].publisher, '');
  assert.equal(found['10.1234/untitled'].title, 'Untitled dataset');
  assert.equal(found['10.1234/untitled'].type, 'Dataset');
  assert.equal(found['10.1234/object'].publisher, 'Zenodo');
});

test('the author lookup uses the full orcid.org URL', async () => {
  const { fetcher, urls } = dataCite(DC_ORCID);
  const found = await getAuthorDatasets('https://orcid.org/0000-0001-9844-1231', {
    fetcher,
    fresh: true,
  });
  assert.equal(
    queryOf(urls[0]),
    'creators.nameIdentifiers.nameIdentifier:"https://orcid.org/0000-0001-9844-1231"',
  );
  assert.equal(found[0].doi, '10.34616/wbzzci');
});

test('empty and non-DOI input makes no request', async () => {
  const { fetcher, urls } = dataCite(jsonApi([]));
  for (const bad of ['', '   ', 'not a doi', null, undefined])
    assert.deepEqual(await getLinkedDatasets(bad, { fetcher, fresh: true }), []);
  for (const bad of ['', 'https://example.org/x', '0000-0001-9844-1232', null])
    assert.deepEqual(await getAuthorDatasets(bad, { fetcher, fresh: true }), []);
  assert.equal(urls.length, 0);
});

test('DataCite errors and odd answers propagate', async () => {
  await assert.rejects(
    getLinkedDatasets(CHAPTER_DOI, {
      fetcher: async () => new Response('{}', { status: 400 }),
      fresh: true,
    }),
    /DataCite/,
  );
  await assert.rejects(
    getLinkedDatasets(CHAPTER_DOI, {
      fetcher: async () => new Response('{"data":{}}', { status: 200 }),
      fresh: true,
    }),
    /unexpected response/,
  );
});

const relation = (relationType, id = CHAPTER_DOI, type = 'DOI') => ({
  relationType,
  relatedIdentifier: id,
  relatedIdentifierType: type,
});

test('records that only cite or copy the work are not offered as linked data', async () => {
  const { fetcher } = dataCite(
    jsonApi([
      record('10.1234/cites', { relatedIdentifiers: [relation('References')] }),
      record('10.1234/copy', { relatedIdentifiers: [relation('IsIdenticalTo')] }),
      record('10.1234/paper', {
        types: { resourceTypeGeneral: 'JournalArticle' },
        relatedIdentifiers: [relation('IsSupplementTo')],
      }),
      record('10.1234/data', { relatedIdentifiers: [relation('IsSupplementTo')] }),
    ]),
  );
  const found = await getLinkedDatasets(CHAPTER_DOI, { fetcher, fresh: true });
  assert.deepEqual(
    found.map((d) => d.doi),
    ['10.1234/data'],
  );
});

test('the relation shown is the one that links the record to this work', async () => {
  const { fetcher } = dataCite(
    jsonApi([
      record('10.1234/many', {
        relatedIdentifiers: [
          relation('Cites', '10.9999/other'),
          relation('IsDocumentedBy', `https://doi.org/${CHAPTER_DOI}`, 'URL'),
        ],
      }),
    ]),
  );
  const found = await getLinkedDatasets(CHAPTER_DOI, { fetcher, fresh: true });
  assert.equal(found[0].relationType, 'IsDocumentedBy');
});

test('an author lookup leaves out papers and preprints the author also deposited', async () => {
  const { fetcher } = dataCite(
    jsonApi([
      record('10.1234/preprint', { types: { resourceTypeGeneral: 'Preprint' } }),
      record('10.1234/software', {
        titles: [{ title: 'A tool' }],
        types: { resourceTypeGeneral: 'Software' },
      }),
    ]),
  );
  const found = await getAuthorDatasets('https://orcid.org/0000-0002-1825-0097', {
    fetcher,
    fresh: true,
  });
  assert.deepEqual(
    found.map((d) => d.doi),
    ['10.1234/software'],
  );
});

test('untitled records without creators are not merged into one', async () => {
  const bare = { titles: [], creators: [] };
  const { fetcher } = dataCite(jsonApi([record('10.1234/u1', bare), record('10.1234/u2', bare)]));
  const found = await getLinkedDatasets(CHAPTER_DOI, { fetcher, fresh: true });
  assert.equal(found.length, 2);
});

test('the newest version is chosen by updated, then registered', async () => {
  const same = '2024-01-01T00:00:00Z';
  const { fetcher } = dataCite(
    jsonApi([
      record('10.1234/v1', { updated: same, registered: '2023-01-01T00:00:00Z' }),
      record('10.1234/v2', { updated: same, registered: '2024-02-01T00:00:00Z' }),
      record('10.1234/v0', { updated: undefined, registered: '2022-01-01T00:00:00Z' }),
    ]),
  );
  const found = await getLinkedDatasets(CHAPTER_DOI, { fetcher, fresh: true });
  assert.equal(found[0].doi, '10.1234/v2');
  assert.deepEqual(found[0].versions, ['10.1234/v2', '10.1234/v1', '10.1234/v0']);
});

test('a year given as text and a subtitle listed first are handled', async () => {
  const { fetcher } = dataCite(
    jsonApi([
      record('10.1234/odd', {
        publicationYear: '2021',
        titles: [{ title: 'A subtitle', titleType: 'Subtitle' }, { title: 'The main title' }],
      }),
    ]),
  );
  const found = await getLinkedDatasets(CHAPTER_DOI, { fetcher, fresh: true });
  assert.equal(found[0].year, '2021');
  assert.equal(found[0].title, 'The main title');
});

test('papers deposited as text or reports are not offered as data', async () => {
  const { fetcher } = dataCite(
    jsonApi([
      record('10.1234/text', { types: { resourceTypeGeneral: 'Text' } }),
      record('10.1234/report', { types: { resourceTypeGeneral: 'Report' } }),
      record('10.1234/datapaper', { types: { resourceTypeGeneral: 'DataPaper' } }),
      record('10.1234/image', {
        titles: [{ title: 'A scan' }],
        types: { resourceTypeGeneral: 'PhysicalObject' },
      }),
    ]),
  );
  const found = await getLinkedDatasets(CHAPTER_DOI, { fetcher, fresh: true });
  assert.deepEqual(
    found.map((d) => d.doi),
    ['10.1234/image'],
  );
  assert.equal(found[0].type, 'Physical object');
});

test('type names reach the screen as plain words', async () => {
  const types = {
    InteractiveResource: 'Interactive resource',
    Audiovisual: 'Audio or video',
    ComputationalNotebook: 'Computational notebook',
    Software: 'Software',
  };
  const { fetcher } = dataCite(
    jsonApi(
      Object.keys(types).map((type) =>
        record(`10.1234/${type.toLowerCase()}`, {
          titles: [{ title: type }],
          types: { resourceTypeGeneral: type },
        }),
      ),
    ),
  );
  const found = await getLinkedDatasets(CHAPTER_DOI, { fetcher, fresh: true });
  assert.deepEqual(
    Object.fromEntries(found.map((d) => [d.title, d.type])),
    Object.fromEntries(Object.entries(types)),
  );
});
