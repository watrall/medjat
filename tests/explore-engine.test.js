import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TIMEOUT, explore, runProvider } from '../js/explore-engine.js';

const seed = { doi: '10.1/seed' };
const suggestion = (id, thread = 'same-volume') => ({
  id,
  doi: id,
  source: 'crossref',
  work: null,
  summary: { title: id, creators: [], year: '', venue: '', type: '' },
  thread,
  reason: `reason ${id}`,
  detail: [],
  alsoBecause: [],
  strength: 1,
  via: '',
});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const strategy = (id, run) => ({ id, run });
const provider = (id, strategies, extra = {}) => ({
  id,
  group: 'closest',
  label: (count) => `${id} (${count})`,
  applies: () => true,
  strategies,
  ...extra,
});
const ctx = () => ({ signal: new AbortController().signal, take: () => true });

test('a strategy chain stops at the first strategy with results', async () => {
  const calls = [];
  const result = await runProvider(
    provider('same-volume', [
      strategy('empty', async () => (calls.push('empty'), [])),
      strategy('found', async () => (calls.push('found'), [suggestion('a')])),
      strategy('never', async () => (calls.push('never'), [suggestion('b')])),
    ]),
    seed,
    ctx(),
  );
  assert.deepEqual(calls, ['empty', 'found']);
  assert.equal(result.status, 'ok');
  assert.equal(result.via, 'found');
  assert.deepEqual(
    result.suggestions.map((s) => s.id),
    ['a'],
  );
  assert.equal(result.label, 'same-volume (1)');
});

test('a throwing strategy falls through to the next', async () => {
  const result = await runProvider(
    provider('same-volume', [
      strategy('broken', async () => {
        throw new Error('Crossref is down');
      }),
      strategy('backup', async () => [suggestion('a')]),
    ]),
    seed,
    ctx(),
  );
  assert.equal(result.status, 'ok');
  assert.equal(result.via, 'backup');
});

test('all strategies throwing gives failed with the message; all empty gives empty', async () => {
  const failed = await runProvider(
    provider('same-volume', [
      strategy('one', async () => {
        throw new Error('first');
      }),
      strategy('two', async () => {
        throw new Error('second');
      }),
    ]),
    seed,
    ctx(),
  );
  assert.equal(failed.status, 'failed');
  assert.equal(failed.error, 'second');
  assert.deepEqual(failed.suggestions, []);
  const empty = await runProvider(
    provider('same-volume', [strategy('one', async () => []), strategy('two', async () => [])]),
    seed,
    ctx(),
  );
  assert.equal(empty.status, 'empty');
  assert.equal(empty.via, null);
});

test('merge mode keeps results when one strategy fails', async () => {
  const result = await runProvider(
    provider(
      'same-people',
      [
        strategy('orcid', async () => [suggestion('a', 'same-people')]),
        strategy('name', async () => {
          throw new Error('name search failed');
        }),
        strategy('extra', async () => [suggestion('b', 'same-people')]),
      ],
      { mode: 'merge' },
    ),
    seed,
    ctx(),
  );
  assert.equal(result.status, 'ok');
  assert.equal(result.via, 'orcid+extra');
  assert.deepEqual(result.suggestions.map((s) => s.id).sort(), ['a', 'b']);
  const allFailed = await runProvider(
    provider(
      'same-people',
      [
        strategy('orcid', async () => {
          throw new Error('x');
        }),
        strategy('name', async () => {
          throw new Error('y');
        }),
      ],
      { mode: 'merge' },
    ),
    seed,
    ctx(),
  );
  assert.equal(allFailed.status, 'failed');
});

test('a provider that does not apply is skipped and runs nothing', async () => {
  let ran = false;
  const result = await runProvider(
    provider(
      'same-volume',
      [
        strategy('one', async () => {
          ran = true;
          return [suggestion('a')];
        }),
      ],
      { applies: () => false },
    ),
    seed,
    ctx(),
  );
  assert.equal(result.status, 'skipped');
  assert.equal(ran, false);
});

test('one provider timing out does not hold the others', async () => {
  const seen = [];
  const results = await explore(seed, {
    timeoutMs: 50,
    onThread: (result) => seen.push(result.id),
    providers: [
      provider('same-volume', [strategy('hang', () => new Promise(() => {}))]),
      provider('same-issue', [strategy('quick', async () => [suggestion('b', 'same-issue')])]),
    ],
  });
  assert.deepEqual(
    results.map((r) => [r.id, r.status]),
    [
      ['same-volume', 'timeout'],
      ['same-issue', 'ok'],
    ],
  );
  assert.deepEqual(seen.sort(), ['same-issue', 'same-volume']);
});

test('onThread streams in settle order', async () => {
  const seen = [];
  await explore(seed, {
    onThread: (result) => seen.push(result.id),
    providers: [
      provider('same-volume', [strategy('slow', async () => (await wait(60), [suggestion('a')]))]),
      provider('same-issue', [strategy('fast', async () => [suggestion('b', 'same-issue')])]),
    ],
  });
  assert.deepEqual(seen, ['same-issue', 'same-volume']);
});

test('aborting the caller rejects explore and stops further onThread calls', async () => {
  const controller = new AbortController();
  const seen = [];
  const running = explore(seed, {
    signal: controller.signal,
    onThread: (result) => seen.push(result.id),
    providers: [
      provider('same-issue', [strategy('fast', async () => [suggestion('b', 'same-issue')])]),
      provider('same-volume', [strategy('slow', async () => (await wait(80), [suggestion('a')]))]),
    ],
  });
  await wait(20);
  controller.abort();
  await assert.rejects(running, { name: 'AbortError' });
  await wait(120);
  assert.deepEqual(seen, ['same-issue']);
});

test('an already aborted signal never starts a provider', async () => {
  const controller = new AbortController();
  controller.abort();
  let ran = false;
  await assert.rejects(
    explore(seed, {
      signal: controller.signal,
      providers: [
        provider('same-volume', [
          strategy('one', async () => {
            ran = true;
            return [];
          }),
        ]),
      ],
    }),
    { name: 'AbortError' },
  );
  assert.equal(ran, false);
});

test('the request budget is shared', async () => {
  let granted = 0;
  const spender = async (_seed, { take }) => {
    for (let i = 0; i < 4; i++) if (take()) granted++;
    return [];
  };
  await explore(seed, {
    requestBudget: 5,
    providers: [
      provider('same-volume', [strategy('spend', spender)]),
      provider('same-issue', [strategy('spend', spender)]),
    ],
  });
  assert.equal(granted, 5);
});

test('a sparse seed runs nothing', async () => {
  let ran = 0;
  const never = strategy('never', async () => {
    ran++;
    return [suggestion('a')];
  });
  const results = await explore(seed, {
    providers: ['same-volume', 'same-issue', 'same-people'].map((id) =>
      provider(id, [never], { applies: () => false }),
    ),
  });
  assert.equal(ran, 0);
  assert.deepEqual(
    results.map((r) => r.status),
    ['skipped', 'skipped', 'skipped'],
  );
});

test('merge mode survives a strategy that throws at once or returns nothing usable', async () => {
  const result = await runProvider(
    provider(
      'same-people',
      [
        strategy('good', async () => [suggestion('a', 'same-people')]),
        strategy('sync', () => {
          throw new Error('thrown before any promise');
        }),
        strategy('nothing', async () => null),
      ],
      { mode: 'merge' },
    ),
    seed,
    ctx(),
  );
  assert.equal(result.status, 'ok');
  assert.equal(result.via, 'good');
  assert.deepEqual(
    result.suggestions.map((s) => s.id),
    ['a'],
  );
});

test('a merge provider with no strategies is empty, not failed', async () => {
  const result = await runProvider(provider('same-people', [], { mode: 'merge' }), seed, ctx());
  assert.equal(result.status, 'empty');
});

test('a callback that throws does not break explore', async () => {
  const results = await explore(seed, {
    onThread: () => {
      throw new Error('a screen bug');
    },
    providers: [provider('same-volume', [strategy('one', async () => [suggestion('a')])])],
  });
  assert.equal(results[0].status, 'ok');
});

test('a timed-out provider stops spending the budget and starts no further strategy', async () => {
  let afterTimeout = 0;
  let secondRan = false;
  await explore(seed, {
    timeoutMs: 30,
    requestBudget: 10,
    providers: [
      provider('same-volume', [
        strategy('stubborn', async (_seed, { take }) => {
          await wait(80);
          if (take()) afterTimeout++;
          throw new Error('late failure');
        }),
        strategy('second', async () => {
          secondRan = true;
          return [];
        }),
      ]),
    ],
  });
  await wait(120);
  assert.equal(afterTimeout, 0);
  assert.equal(secondRan, false);
});

test('a timeout aborts that provider only, and a caller abort aborts every provider', async () => {
  const signals = {};
  const capture = (name, run) =>
    strategy(name, async (_seed, { signal }) => {
      signals[name] = signal;
      return run();
    });
  await explore(seed, {
    timeoutMs: 30,
    providers: [
      provider('same-volume', [capture('slow', () => new Promise(() => {}))]),
      provider('same-issue', [capture('quick', async () => [suggestion('b', 'same-issue')])]),
    ],
  });
  assert.equal(signals.slow.aborted, true);
  assert.equal(signals.quick.aborted, false);
  const controller = new AbortController();
  const running = explore(seed, {
    signal: controller.signal,
    providers: [provider('same-people', [capture('wait', () => new Promise(() => {}))])],
  });
  await wait(10);
  controller.abort();
  await assert.rejects(running, { name: 'AbortError' });
  assert.equal(signals.wait.aborted, true);
});

test('a merge provider is failed when something threw and nothing was found', async () => {
  const result = await runProvider(
    provider(
      'same-people',
      [
        strategy('nothing to do', async () => []),
        strategy('broken', async () => {
          throw new Error('Crossref is down');
        }),
      ],
      { mode: 'merge' },
    ),
    seed,
    ctx(),
  );
  assert.equal(result.status, 'failed');
  assert.equal(result.error, 'Crossref is down');
});

test('a first-mode provider is failed when one strategy threw and none found anything', async () => {
  const result = await runProvider(
    provider('same-volume', [
      strategy('not applicable', async () => []),
      strategy('broken', async () => {
        throw new Error('ISBN lookup failed');
      }),
    ]),
    seed,
    ctx(),
  );
  assert.equal(result.status, 'failed');
  assert.equal(result.error, 'ISBN lookup failed');
});

test('a result can rebuild its heading for a different count', async () => {
  const result = await runProvider(
    provider('same-volume', [strategy('one', async () => [suggestion('a'), suggestion('b')])]),
    seed,
    ctx(),
  );
  assert.equal(result.label, 'same-volume (2)');
  assert.equal(result.relabel(1), 'same-volume (1)');
});

test('each kind of suggestion is given thirty seconds, since Crossref lookups run one at a time', () => {
  assert.equal(DEFAULT_TIMEOUT, 30000);
});
