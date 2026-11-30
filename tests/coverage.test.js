import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS } from '../js/coverage.js';
import { normalizeWork } from '../js/data.js';

const base = {
  DOI: '10.1234/x',
  title: ['A title'],
  'published-online': { 'date-parts': [[2020]] },
};
const has = (work, key) => FIELDS.find(([id]) => id === key)[3](work);

test('a bare record has none of the optional fields', () => {
  const work = normalizeWork(base);
  for (const key of ['abstract', 'references', 'orcid', 'license', 'funder'])
    assert.equal(has(work, key), false, key);
});

test('each field is found when the publisher supplied it', () => {
  const work = normalizeWork({
    ...base,
    abstract: 'Text',
    reference: [{ key: 'r1' }],
    license: [{ URL: 'https://creativecommons.org/licenses/by/4.0/' }],
    funder: [{ name: 'A funder' }],
    author: [{ family: 'Smith', ORCID: 'https://orcid.org/0000-0002-1825-0097' }],
  });
  for (const key of ['abstract', 'references', 'orcid', 'license', 'funder'])
    assert.equal(has(work, key), true, key);
});
