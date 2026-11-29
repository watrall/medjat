export const DEFAULT_TIMEOUT = 30000;
const DEFAULT_BUDGET = 50;

const usable = (found) => (Array.isArray(found) ? found : []);
const message = (error) => (error instanceof Error && error.message) || String(error);

function result(provider, seed, status, extra = {}) {
  const suggestions = extra.suggestions || [];
  let label = '';
  try {
    if (status !== 'skipped') label = provider.label(seed);
  } catch {
    label = provider.id;
  }
  return {
    id: provider.id,
    group: provider.group,
    label,
    status,
    suggestions,
    via: extra.via ?? null,
    error: extra.error || '',
  };
}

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
    } catch {}
  });
  try {
    await Promise.race([Promise.all(running), stop]);
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
  signal?.throwIfAborted();
  return results;
}
