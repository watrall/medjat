// Turns what the providers found into what the screen shows: removes what the reader already has,
// lets a work found for several reasons appear once, and picks a varied short list.

export const GROUP_ORDER = ['closest', 'people', 'ground', 'further'];

const groupRank = (group) => {
  const index = GROUP_ORDER.indexOf(group);
  return index === -1 ? GROUP_ORDER.length : index;
};
const yearOf = (suggestion) => Number.parseInt(suggestion.summary?.year, 10) || 0;
const strengthOf = (suggestion) => (Number.isFinite(suggestion.strength) ? suggestion.strength : 0);
// DOIs are compared without regard to case or stray spaces.
const keyOf = (id) =>
  String(id ?? '')
    .trim()
    .toLowerCase();

/**
 * @param {import('./explore-engine.js').ThreadResult[]} results
 * @param {{ exclude?: Set<string>, relabel?: (result: import('./explore-engine.js').ThreadResult, count: number) => string }} [options] `exclude` holds the DOIs the reader already has; `relabel` rebuilds a thread's heading with the count that is actually shown
 * @returns {{ groups: { group: string, threads: import('./explore-engine.js').ThreadResult[] }[], total: number }}
 */
export function assemble(results, { exclude = new Set(), relabel } = {}) {
  const excluded = new Set([...exclude].map(keyOf));
  // Closest group first, then provider order, so a work keeps its closest reason.
  const ordered = results
    .map((result, index) => ({ result, index }))
    .sort((a, b) => groupRank(a.result.group) - groupRank(b.result.group) || a.index - b.index)
    .map(({ result }) => result);
  const kept = new Map();
  const threads = [];
  for (const result of ordered) {
    const own = [];
    for (const suggestion of result.suggestions || []) {
      const key = keyOf(suggestion.id);
      if (excluded.has(key)) continue;
      const earlier = kept.get(key);
      if (earlier) {
        if (earlier.thread !== suggestion.thread)
          for (const line of [suggestion.reason, ...(suggestion.alsoBecause || [])])
            if (!earlier.alsoBecause.includes(line)) earlier.alsoBecause.push(line);
        continue;
      }
      const copy = {
        ...suggestion,
        detail: [...(suggestion.detail || [])],
        alsoBecause: [...(suggestion.alsoBecause || [])],
      };
      kept.set(key, copy);
      own.push(copy);
    }
    own.sort((a, b) => strengthOf(b) - strengthOf(a) || yearOf(b) - yearOf(a));
    if (own.length)
      threads.push({
        ...result,
        label: relabel
          ? relabel(result, own.length)
          : (result.relabel?.(own.length) ?? result.label),
        suggestions: own,
      });
  }
  const groups = [...new Set(threads.map((thread) => thread.group))]
    .sort((a, b) => groupRank(a) - groupRank(b))
    .map((group) => ({ group, threads: threads.filter((thread) => thread.group === group) }));
  return { groups, total: kept.size };
}

const sameWorkKey = (suggestion) => {
  const author = (suggestion.summary?.creators?.[0] || '').trim().toLowerCase();
  const venue = (suggestion.summary?.venue || '').trim().toLowerCase();
  return author ? `${author}|${venue}` : '';
};

/**
 * Up to `limit` suggestions: works found for several reasons first, then one from each thread,
 * then the strongest left. Never two works by the same first author in the same venue.
 * @param {{ group: string, threads: import('./explore-engine.js').ThreadResult[] }[]} groups
 * @param {number} [limit]
 * @returns {import('./explore-engine.js').Suggestion[]}
 */
export function selectBand(groups, limit = 3) {
  // The loosest group is for the reader to open, never for the strip.
  const threads = groups
    .filter((group) => group.group !== 'further')
    .flatMap((group) => group.threads);
  const everything = threads.flatMap((thread) => thread.suggestions);
  const picked = [];
  const used = new Set();
  const usedThreads = new Set();
  const take = (suggestion) => {
    // A weak guess (a match by name alone) stays in its section and never leads the band.
    if (suggestion.weak || picked.length >= limit || picked.includes(suggestion)) return false;
    const key = sameWorkKey(suggestion);
    if (key && used.has(key)) return false;
    if (key) used.add(key);
    usedThreads.add(suggestion.thread);
    picked.push(suggestion);
    return true;
  };
  everything
    .filter((suggestion) => suggestion.alsoBecause?.length)
    .sort((a, b) => b.alsoBecause.length - a.alsoBecause.length)
    .forEach(take);
  for (const thread of threads) {
    if (usedThreads.has(thread.id)) continue;
    for (const suggestion of thread.suggestions) if (take(suggestion)) break;
  }
  [...everything].sort((a, b) => strengthOf(b) - strengthOf(a)).forEach(take);
  return picked;
}
