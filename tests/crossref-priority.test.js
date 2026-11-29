import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from '../js/crossref.js';

const ok = (log) => async (url) => {
  log.push(url);
  return new Response(JSON.stringify({ url }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
};

test('a background request waits for queued normal requests', async () => {
  const log = [];
  const fetcher = ok(log);
  const first = request('https://api.crossref.org/works?a=1', { fetcher, fresh: true });
  const background = request('https://api.crossref.org/works?b=1', {
    fetcher,
    fresh: true,
    priority: 'background',
  });
  const normal = request('https://api.crossref.org/works?c=1', { fetcher, fresh: true });
  await Promise.all([first, background, normal]);
  assert.deepEqual(log, [
    'https://api.crossref.org/works?a=1',
    'https://api.crossref.org/works?c=1',
    'https://api.crossref.org/works?b=1',
  ]);
});

test('background requests keep their order among themselves', async () => {
  const log = [];
  const fetcher = ok(log);
  const urls = [1, 2, 3].map((n) => `https://api.crossref.org/works?bg=${n}`);
  await Promise.all(
    urls.map((url) => request(url, { fetcher, fresh: true, priority: 'background' })),
  );
  assert.deepEqual(log, urls);
});

test('an aborted queued background request is removed and never fetches', async () => {
  const log = [];
  const fetcher = ok(log);
  const controller = new AbortController();
  const first = request('https://api.crossref.org/works?x=1', { fetcher, fresh: true });
  const queued = request('https://api.crossref.org/works?x=2', {
    fetcher,
    fresh: true,
    priority: 'background',
    signal: controller.signal,
  });
  const rejected = assert.rejects(queued);
  controller.abort();
  await rejected;
  await first;
  const after = request('https://api.crossref.org/works?x=3', { fetcher, fresh: true });
  await after;
  assert.deepEqual(log, [
    'https://api.crossref.org/works?x=1',
    'https://api.crossref.org/works?x=3',
  ]);
});

test('the response cache keeps 150 entries', async () => {
  const log = [];
  const fetcher = ok(log);
  const urls = Array.from({ length: 150 }, (_, n) => `https://example.org/cache?n=${n}`);
  for (const url of urls) await request(url, { fetcher, shared: false, service: 'Test' });
  const again = await request(urls[0], { fetcher, shared: false, service: 'Test' });
  assert.equal(again.cached, true);
  await request('https://example.org/cache?n=extra', { fetcher, shared: false, service: 'Test' });
  const evicted = await request(urls[0], { fetcher, shared: false, service: 'Test' });
  assert.equal(evicted.cached, false);
});

test('background requests use one of the two slots, so a search never waits for a free one', async () => {
  const started = [];
  const release = [];
  const fetcher = (url) => {
    started.push(url);
    return new Promise((resolve) =>
      release.push(() => resolve(new Response('{}', { status: 200 }))),
    );
  };
  const one = request('https://api.crossref.org/works?slot=1', {
    fetcher,
    fresh: true,
    priority: 'background',
  });
  const two = request('https://api.crossref.org/works?slot=2', {
    fetcher,
    fresh: true,
    priority: 'background',
  });
  await new Promise((resolve) => setTimeout(resolve, 900));
  assert.deepEqual(started, ['https://api.crossref.org/works?slot=1']);
  const search = request('https://api.crossref.org/works?slot=search', { fetcher, fresh: true });
  await new Promise((resolve) => setTimeout(resolve, 900));
  assert.ok(started.includes('https://api.crossref.org/works?slot=search'));
  release.forEach((done) => done());
  await new Promise((resolve) => setTimeout(resolve, 900));
  release.forEach((done) => done());
  await Promise.all([one, two, search]);
});
