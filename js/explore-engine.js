// The suggestions engine. A provider finds one kind of suggestion by trying an ordered chain of
// strategies; `explore` runs every provider at once, keeps one failure from touching another, and
// reports each provider as it finishes. Nothing here knows about Crossref, DataCite or the page.

/**
 * @typedef {'linked-data' | 'same-volume' | 'same-issue' | 'same-people' | 'author-data' | 'same-sources' | 'read-together' | 'similar-terms'} ThreadId
 * @typedef {{ id: string, doi: string, source: 'crossref' | 'datacite', work: object | null, summary: { title: string, creators: string[], year: string, venue: string, type: string }, thread: ThreadId, reason: string, detail: string[], alsoBecause: string[], strength: number, via: string, weak?: boolean }} Suggestion
 * @typedef {{ signal: AbortSignal, fetcher?: typeof fetch, fresh?: boolean, take: (n?: number) => boolean }} Context
 * @typedef {{ id: string, run: (seed: any, ctx: Context) => Promise<Suggestion[]> }} Strategy
 * @typedef {{ id: ThreadId, group: 'closest' | 'people' | 'ground' | 'further', label: (count: number, seed: any) => string, mode?: 'first' | 'merge', applies: (seed: any) => boolean, strategies: Strategy[] }} Provider
 * @typedef {{ id: ThreadId, group: string, label: string, relabel: (count: number) => string, status: 'ok' | 'empty' | 'failed' | 'timeout' | 'skipped', suggestions: Suggestion[], via: string | null, error: string }} ThreadResult
 */

// Crossref lookups for suggestions run one at a time behind the reader's own, so a record with
// several authors needs many in a row.
export const DEFAULT_TIMEOUT = 30000;
export const DEFAULT_BUDGET = 50;

// A strategy that returns nothing usable counts as finding nothing.
const usable = (found) => (Array.isArray(found) ? found : []);
const message = (error) => (error instanceof Error && error.message) || String(error);

function result(provider, seed, status, extra = {}) {
  const suggestions = extra.suggestions || [];
  let label = '';
  try {
    if (status !== 'skipped') label = provider.label(suggestions.length, seed);
  } catch {
    label = provider.id;
  }
  return {
    id: provider.id,
    group: provider.group,
    label,
    relabel: (count) => {
      try {
        return provider.label(count, seed);
      } catch {
        return provider.id;
      }
    },
    status,
    suggestions,
    via: extra.via ?? null,
    error: extra.error || '',
  };
}

/**
 * Runs one provider's strategies. `first` stops at the first strategy that finds something and
 * falls through when one throws or finds nothing. `merge` runs them all and keeps whatever worked.
 * @param {Provider} provider
 * @param {any} seed
 * @param {Context} ctx
 * @returns {Promise<ThreadResult>}
 */
export async function runProvider(provider, seed, ctx) {
  let applies;
  try {
    applies = provider.applies(seed);
  } catch {
    applies = false;
  }
  if (!applies) return result(provider, seed, 'skipped');
  let lastError = '';
  if (provider.mode === 'merge') {
    const settled = await Promise.allSettled(
      provider.strategies.map(async (strategy) => usable(await strategy.run(seed, ctx))),
    );
    const found = [];
    const via = [];
    settled.forEach((outcome, index) => {
      if (outcome.status === 'rejected') lastError = message(outcome.reason);
      else if (outcome.value.length) {
        found.push(...outcome.value);
        via.push(provider.strategies[index].id);
      }
    });
    if (found.length)
      return result(provider, seed, 'ok', { suggestions: found, via: via.join('+') });
    // Nothing found and something broke: a failure the reader can retry, not an empty answer.
    return settled.some((outcome) => outcome.status === 'rejected')
      ? result(provider, seed, 'failed', { error: lastError })
      : result(provider, seed, 'empty');
  }
  let threw = 0;
  for (const strategy of provider.strategies) {
    if (ctx.signal.aborted) break;
    try {
      const found = usable(await strategy.run(seed, ctx));
      if (found.length)
        return result(provider, seed, 'ok', { suggestions: found, via: strategy.id });
    } catch (error) {
      threw++;
      lastError = message(error);
    }
  }
  return threw > 0
    ? result(provider, seed, 'failed', { error: lastError })
    : result(provider, seed, 'empty');
}

/**
 * Runs every provider at once under one request budget, giving each its own time limit.
 * `onThread` fires as each provider settles. Aborting `signal` rejects and silences everything.
 * @param {any} seed
 * @param {{ providers?: Provider[], signal?: AbortSignal, timeoutMs?: number, requestBudget?: number, fetcher?: typeof fetch, fresh?: boolean, onThread?: (result: ThreadResult) => void }} [options]
 * @returns {Promise<ThreadResult[]>}
 */
export async function explore(
  seed,
  {
    providers = [],
    signal,
    timeoutMs = DEFAULT_TIMEOUT,
    requestBudget = DEFAULT_BUDGET,
    fetcher,
    fresh,
    onThread,
  } = {},
) {
  signal?.throwIfAborted();
  let spent = 0;
  const take = (n = 1) => {
    if (spent + n > requestBudget) return false;
    spent += n;
    return true;
  };
  const results = new Array(providers.length);
  let cancel;
  const stop = new Promise((_, reject) => {
    cancel = () => reject(signal?.reason);
    signal?.addEventListener('abort', cancel, { once: true });
  });
  stop.catch(() => {});
  const running = providers.map(async (provider, index) => {
    const child = new AbortController();
    let timer;
    const forward = () => {
      clearTimeout(timer);
      child.abort(signal?.reason);
    };
    signal?.addEventListener('abort', forward, { once: true });
    const late = new Promise((resolve) => {
      timer = setTimeout(() => {
        child.abort(new DOMException('This source took too long.', 'TimeoutError'));
        resolve(result(provider, seed, 'timeout'));
      }, timeoutMs);
    });
    let outcome;
    try {
      outcome = await Promise.race([
        runProvider(provider, seed, {
          signal: child.signal,
          fetcher,
          fresh,
          take: (n) => !child.signal.aborted && take(n),
        }),
        late,
      ]);
    } catch (error) {
      outcome = result(provider, seed, 'failed', { error: message(error) });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forward);
    }
    if (signal?.aborted) return;
    results[index] = outcome;
    try {
      onThread?.(outcome);
    } catch {
      // A bug in the screen's callback must not stop the other providers.
    }
  });
  try {
    await Promise.race([Promise.all(running), stop]);
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
  signal?.throwIfAborted();
  return results;
}
