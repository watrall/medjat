import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUP_ORDER, assemble, selectBand } from '../js/explore-select.js';

const suggestion = (id, thread, extra = {}) => ({
  id,
  doi: id,
  source: 'crossref',
  work: null,
  summary: {
    title: `Title ${id}`,
    creators: extra.creators || [`Author ${id}`],
    year: extra.year || '2020',
    venue: extra.venue || `Venue ${id}`,
    type: 'Article',
  },
  thread,
  reason: extra.reason || `reason from ${thread}`,
  detail: [],
  alsoBecause: extra.alsoBecause || [],
  strength: extra.strength ?? 1,
  via: '',
});
const thread = (id, group, suggestions, status = 'ok') => ({
  id,
  group,
  label: `${id} (${suggestions.length})`,
  status,
  suggestions,
  via: 'x',
  error: '',
});
const ids = (list) => list.map((s) => s.id);

test('the groups run from closest to furthest', () => {
  assert.deepEqual(GROUP_ORDER, ['closest', 'people', 'ground', 'further']);
});

test('excluded DOIs never appear', () => {
  const { groups, total } = assemble(
    [
      thread('same-volume', 'closest', [
        suggestion('10.1/seed', 'same-volume'),
        suggestion('10.1/ref', 'same-volume'),
        suggestion('10.1/keep', 'same-volume'),
      ]),
    ],
    { exclude: new Set(['10.1/seed', '10.1/ref']) },
  );
  assert.deepEqual(ids(groups[0].threads[0].suggestions), ['10.1/keep']);
  assert.equal(total, 1);
});

test('a work found by two threads appears once in the closest group with alsoBecause', () => {
  const { groups, total } = assemble(
    [
      thread('same-sources', 'ground', [
        suggestion('10.1/a', 'same-sources', { reason: 'Cites 4 of the same sources' }),
      ]),
      thread('same-volume', 'closest', [
        suggestion('10.1/a', 'same-volume', { reason: 'Another chapter in this book' }),
      ]),
    ],
    { exclude: new Set() },
  );
  assert.equal(total, 1);
  assert.deepEqual(
    groups.map((g) => g.group),
    ['closest'],
  );
  const kept = groups[0].threads[0].suggestions[0];
  assert.equal(kept.reason, 'Another chapter in this book');
  assert.deepEqual(kept.alsoBecause, ['Cites 4 of the same sources']);
});

test('a duplicate inside one thread is dropped without an alsoBecause line', () => {
  const { groups } = assemble(
    [
      thread('linked-data', 'closest', [
        suggestion('10.1/d', 'linked-data'),
        suggestion('10.1/d', 'linked-data'),
      ]),
    ],
    { exclude: new Set() },
  );
  assert.equal(groups[0].threads[0].suggestions.length, 1);
  assert.deepEqual(groups[0].threads[0].suggestions[0].alsoBecause, []);
});

test('a thread emptied by dedupe is dropped, and threads that found nothing never appear', () => {
  const { groups } = assemble(
    [
      thread('same-volume', 'closest', [suggestion('10.1/a', 'same-volume')]),
      thread('same-sources', 'ground', [suggestion('10.1/a', 'same-sources')]),
      thread('same-issue', 'closest', [], 'failed'),
    ],
    { exclude: new Set() },
  );
  assert.deepEqual(
    groups.flatMap((g) => g.threads.map((t) => t.id)),
    ['same-volume'],
  );
});

test('inside a thread the strongest comes first, then the newest', () => {
  const { groups } = assemble(
    [
      thread('same-issue', 'closest', [
        suggestion('10.1/old', 'same-issue', { strength: 1, year: '2001' }),
        suggestion('10.1/strong', 'same-issue', { strength: 2, year: '1999' }),
        suggestion('10.1/new', 'same-issue', { strength: 1, year: '2020' }),
      ]),
    ],
    { exclude: new Set() },
  );
  assert.deepEqual(ids(groups[0].threads[0].suggestions), ['10.1/strong', '10.1/new', '10.1/old']);
});

test('the band prefers convergence, then one per thread', () => {
  const { groups } = assemble(
    [
      thread('same-volume', 'closest', [
        suggestion('10.1/v1', 'same-volume', { strength: 3 }),
        suggestion('10.1/v2', 'same-volume', { strength: 2 }),
      ]),
      thread('same-people', 'people', [suggestion('10.1/p1', 'same-people')]),
      thread('same-sources', 'ground', [
        suggestion('10.1/s1', 'same-sources', { strength: 1 }),
        suggestion('10.1/c1', 'same-sources', { strength: 0.1 }),
      ]),
      thread('read-together', 'ground', [
        suggestion('10.1/c1', 'read-together', { reason: 'Cited together by 6 papers' }),
      ]),
    ],
    { exclude: new Set() },
  );
  const band = selectBand(groups, 3);
  assert.equal(band[0].id, '10.1/c1');
  assert.deepEqual(band[0].alsoBecause, ['Cited together by 6 papers']);
  assert.equal(new Set(band.map((s) => s.thread)).size, 3);
  assert.deepEqual(ids(band).slice(1), ['10.1/v1', '10.1/p1']);
});

test('the band never shows two works by the same author in the same venue', () => {
  const { groups } = assemble(
    [
      thread('same-volume', 'closest', [
        suggestion('10.1/a', 'same-volume', { creators: ['Smith, J.'], venue: 'JEA', strength: 3 }),
        suggestion('10.1/b', 'same-volume', {
          creators: ['smith, j.'],
          venue: 'jea ',
          strength: 2,
        }),
        suggestion('10.1/c', 'same-volume', { creators: ['Lee, K.'], venue: 'JEA', strength: 1 }),
      ]),
    ],
    { exclude: new Set() },
  );
  assert.deepEqual(ids(selectBand(groups, 3)), ['10.1/a', '10.1/c']);
});

test('works without a named author are not treated as the same author', () => {
  const { groups } = assemble(
    [
      thread('same-volume', 'closest', [
        suggestion('10.1/a', 'same-volume', { creators: [], venue: 'JEA', strength: 3 }),
        suggestion('10.1/b', 'same-volume', { creators: [], venue: 'JEA', strength: 2 }),
      ]),
    ],
    { exclude: new Set() },
  );
  assert.equal(selectBand(groups, 3).length, 2);
});

test('limit is respected', () => {
  const many = Array.from({ length: 8 }, (_, n) =>
    suggestion(`10.1/${n}`, 'same-issue', { creators: [`A${n}`] }),
  );
  const { groups } = assemble([thread('same-issue', 'closest', many)], { exclude: new Set() });
  assert.equal(selectBand(groups, 3).length, 3);
  assert.equal(selectBand(groups, 1).length, 1);
});

test('an empty input gives an empty band and total 0', () => {
  const result = assemble([], { exclude: new Set() });
  assert.deepEqual(result, { groups: [], total: 0 });
  assert.deepEqual(selectBand(result.groups), []);
});

test('assemble does not change the results it was given', () => {
  const input = [
    thread('same-sources', 'ground', [suggestion('10.1/a', 'same-sources')]),
    thread('same-volume', 'closest', [suggestion('10.1/a', 'same-volume')]),
  ];
  const before = JSON.stringify(input);
  assemble(input, { exclude: new Set() });
  assert.equal(JSON.stringify(input), before);
});

test('a thread heading is relabelled with the count that is actually shown', () => {
  const { groups } = assemble(
    [
      thread('same-volume', 'closest', [
        suggestion('10.1/a', 'same-volume'),
        suggestion('10.1/b', 'same-volume'),
        suggestion('10.1/c', 'same-volume'),
      ]),
    ],
    {
      exclude: new Set(['10.1/a']),
      relabel: (result, count) => `${result.id} now (${count})`,
    },
  );
  assert.equal(groups[0].threads[0].label, 'same-volume now (2)');
});

test('DOIs match whatever their case or surrounding spaces', () => {
  const { groups, total } = assemble(
    [
      thread('same-volume', 'closest', [
        suggestion('10.1/A', 'same-volume'),
        suggestion(' 10.1/REF ', 'same-volume'),
      ]),
      thread('same-sources', 'ground', [suggestion('10.1/a', 'same-sources')]),
    ],
    { exclude: new Set(['10.1/ref']) },
  );
  assert.equal(total, 1);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].threads[0].suggestions[0].alsoBecause.length, 1);
});

test('a missing or odd strength sorts last instead of breaking the order', () => {
  const odd = suggestion('10.1/odd', 'same-issue');
  odd.strength = Number.NaN;
  const { groups } = assemble(
    [
      thread('same-issue', 'closest', [
        odd,
        suggestion('10.1/good', 'same-issue', { strength: 3 }),
      ]),
    ],
    { exclude: new Set() },
  );
  assert.deepEqual(ids(groups[0].threads[0].suggestions), ['10.1/good', '10.1/odd']);
  assert.equal(selectBand(groups, 1)[0].id, '10.1/good');
});

test('a suggestion with no summary details does not crash selection', () => {
  const bare = { ...suggestion('10.1/bare', 'same-issue'), summary: {} };
  const { groups } = assemble([thread('same-issue', 'closest', [bare])], { exclude: new Set() });
  assert.deepEqual(ids(selectBand(groups, 3)), ['10.1/bare']);
});

test('reasons a provider already attached survive when a duplicate is merged', () => {
  const { groups } = assemble(
    [
      thread('same-volume', 'closest', [suggestion('10.1/a', 'same-volume')]),
      thread('same-sources', 'ground', [
        suggestion('10.1/a', 'same-sources', {
          reason: 'Cites 3 of the same sources',
          alsoBecause: ['Cited together by 2 papers'],
        }),
      ]),
    ],
    { exclude: new Set() },
  );
  assert.deepEqual(groups[0].threads[0].suggestions[0].alsoBecause, [
    'Cites 3 of the same sources',
    'Cited together by 2 papers',
  ]);
});

test('the band fills from the strongest left across several threads', () => {
  const { groups } = assemble(
    [
      thread('same-volume', 'closest', [
        suggestion('10.1/v1', 'same-volume', { strength: 5 }),
        suggestion('10.1/v2', 'same-volume', { strength: 4 }),
      ]),
      thread('same-issue', 'closest', [
        suggestion('10.1/i1', 'same-issue', { strength: 1 }),
        suggestion('10.1/i2', 'same-issue', { strength: 3 }),
      ]),
    ],
    { exclude: new Set() },
  );
  assert.deepEqual(ids(selectBand(groups, 3)), ['10.1/v1', '10.1/i2', '10.1/v2']);
});

test('a thread heading is rebuilt through the result itself when no relabel is given', () => {
  const result = thread('same-volume', 'closest', [
    suggestion('10.1/a', 'same-volume'),
    suggestion('10.1/b', 'same-volume'),
  ]);
  result.relabel = (count) => `rebuilt (${count})`;
  const { groups } = assemble([result], { exclude: new Set(['10.1/a']) });
  assert.equal(groups[0].threads[0].label, 'rebuilt (1)');
});

test('a weak suggestion never reaches the band but still appears in its section', () => {
  const weak = suggestion('10.1/weak', 'same-people', { strength: 5 });
  weak.weak = true;
  const { groups } = assemble(
    [
      thread('same-people', 'people', [
        weak,
        suggestion('10.1/solid', 'same-people', { strength: 1 }),
      ]),
      thread('same-issue', 'closest', [suggestion('10.1/near', 'same-issue', { strength: 1 })]),
    ],
    { exclude: new Set() },
  );
  assert.deepEqual(ids(selectBand(groups, 3)), ['10.1/near', '10.1/solid']);
  assert.ok(
    ids(groups.flatMap((g) => g.threads.flatMap((t) => t.suggestions))).includes('10.1/weak'),
  );
});

test('the loosest group never fills the band', () => {
  const { groups } = assemble(
    [
      thread('similar-terms', 'further', [
        suggestion('10.1/t1', 'similar-terms', { strength: 9 }),
        suggestion('10.1/t2', 'similar-terms', { strength: 8 }),
      ]),
      thread('same-volume', 'closest', [suggestion('10.1/v', 'same-volume', { strength: 1 })]),
    ],
    { exclude: new Set() },
  );
  assert.deepEqual(ids(selectBand(groups, 3)), ['10.1/v']);
  const onlyLoose = assemble(
    [thread('similar-terms', 'further', [suggestion('10.1/t1', 'similar-terms')])],
    { exclude: new Set() },
  );
  assert.deepEqual(selectBand(onlyLoose.groups, 3), []);
});
