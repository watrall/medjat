export const GROUP_ORDER = ['closest', 'people', 'ground', 'further'];

const groupRank = (group) => {
  const index = GROUP_ORDER.indexOf(group);
  return index === -1 ? GROUP_ORDER.length : index;
};
const yearOf = (suggestion) => Number.parseInt(suggestion.summary?.year, 10) || 0;
const strengthOf = (suggestion) => (Number.isFinite(suggestion.strength) ? suggestion.strength : 0);
const keyOf = (id) =>
  String(id ?? '')
    .trim()
    .toLowerCase();

export function assemble(results, { exclude = new Set() } = {}) {
  const excluded = new Set([...exclude].map(keyOf));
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
        suggestions: own,
      });
  }
  const groups = [...new Set(threads.map((thread) => thread.group))]
    .sort((a, b) => groupRank(a) - groupRank(b))
    .map((group) => ({ group, threads: threads.filter((thread) => thread.group === group) }));
  return { groups, total: kept.size };
}
