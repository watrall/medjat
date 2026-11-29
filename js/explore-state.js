import { getWork } from './crossref.js';
import { normalizeDOI } from './data.js';
import { notify } from './dom.js';
import { assemble } from './explore-select.js';
import {
  FIRST_SHOWN,
  exploreBadge,
  exploreCardKey,
  exploreLabel,
  explorePanel,
} from './explore-view.js';

const TTL = 5 * 60 * 1000;
const cache = new Map();

const newModel = (record) => ({
  seed: record,
  status: 'loading',
  byThread: new Map(),
  results: [],
  groups: [],
  total: 0,
  failed: [],
  pending: [],
  shown: new Map(),
});

function alreadyHave(record) {
  const have = new Set([record.doi]);
  for (const reference of record.references) {
    const doi = normalizeDOI(reference?.DOI);
    if (doi) have.add(doi);
  }
  for (const entries of Object.values(record.relations))
    for (const entry of Array.isArray(entries) ? entries : []) {
      const doi = normalizeDOI(entry?.id);
      if (doi) have.add(doi);
    }
  return have;
}

export function createExplore({
  root,
  suggest,
  getTab,
  showTab,
  follow,
  isFollowing,
  isSaved,
  onSave,
  onChange,
}) {
  let model = null;
  let abort = null;
  let watcher = null;
  let focus = null;
  let announcement = '';
  const saving = new Set();

  function settle() {
    const order = suggest.order || [];
    const results = [...model.byThread.values()].sort(
      (a, b) => order.indexOf(a.id) - order.indexOf(b.id),
    );
    const { groups, total } = assemble(results, { exclude: alreadyHave(model.seed) });
    model.results = results;
    model.groups = groups;
    model.total = total;
    model.failed = results
      .filter((result) => result.status === 'failed' || result.status === 'timeout')
      .map((result) => result.id);
    model.pending =
      model.status === 'loading'
        ? (model.expected || order).filter((id) => !model.byThread.has(id))
        : [];
  }

  function announce(text = '') {
    if (!model) return;
    const { total } = model;
    announcement =
      text ||
      (total
        ? `${total.toLocaleString()} ${total === 1 ? 'suggestion' : 'suggestions'} found`
        : 'No suggestions found');
    const node = root.querySelector('[data-explore-status]');
    if (node) node.textContent = announcement;
  }

  function refresh() {
    if (!model || !root.isConnected) return;
    const focusKey =
      focus ||
      (root.contains(document.activeElement) ? document.activeElement?.dataset.focusKey : null);
    focus = null;
    const button = root.querySelector('[data-focus-key="tab-explore"]');
    if (button) {
      button.setAttribute('aria-label', exploreLabel(model));
      button.querySelector('.tab-count')?.replaceWith(exploreBadge(model));
    }
    const panel = root.querySelector('[data-explore-panel]');
    if (panel && getTab() === 'explore') panel.replaceWith(explorePanel(model, handlers()));
    if (focusKey)
      root
        .querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`)
        ?.focus({ preventScroll: true });
    onChange();
  }

  async function load(only = null) {
    if (abort.signal.aborted) abort = new AbortController();
    const current = model;
    const record = current.seed;
    if (!only) {
      const cached = cache.get(record.doi);
      const fresh = cached && Date.now() - cached.time < TTL;
      if (cached && !fresh) cache.delete(record.doi);
      Object.assign(current, newModel(record));
      if (fresh) {
        current.byThread = new Map(cached.results.map((result) => [result.id, result]));
        current.status = 'done';
        settle();
        refresh();
        announce();
        return;
      }
    }
    current.status = 'loading';
    current.expected = only;
    for (const id of only || []) current.byThread.delete(id);
    settle();
    refresh();
    announce('Looking for suggestions…');
    const { signal } = abort;
    try {
      await suggest(record, {
        signal,
        only,
        onThread: (result) => {
          if (model !== current || current.status !== 'loading') return;
          current.byThread.set(result.id, result);
          settle();
          refresh();
        },
      });
    } catch {}
    if (model !== current || signal.aborted) return;
    current.status = 'done';
    settle();
    if (!current.failed.length)
      cache.set(record.doi, { time: Date.now(), results: current.results });
    refresh();
    announce();
  }

  function start() {
    const current = model;
    if (root.getClientRects().length > 0 || typeof ResizeObserver === 'undefined') return load();
    current.status = 'waiting';
    watcher = new ResizeObserver(() => {
      if (root.getClientRects().length === 0) return;
      watcher.disconnect();
      watcher = null;
      if (model === current) load();
    });
    watcher.observe(root);
  }

  async function saveSuggestion(suggestion) {
    if (saving.has(suggestion.id)) return;
    if (isSaved(suggestion.id)) return onSave(suggestion.work);
    saving.add(suggestion.id);
    refresh();
    try {
      onSave(await getWork(suggestion.doi));
    } catch (error) {
      notify(error.message);
    } finally {
      saving.delete(suggestion.id);
      refresh();
    }
  }

  function handlers() {
    return {
      onOpen: (suggestion) => {
        if (!isFollowing()) follow(suggestion.doi);
      },
      onSeeAll: () => {
        showTab('explore');
        root.querySelector('[data-focus-key="tab-explore"]')?.focus({ preventScroll: true });
      },
      onMore: (id) => {
        const thread = model.groups.flatMap((g) => g.threads).find((t) => t.id === id);
        const next = thread?.suggestions[model.shown.get(id) ?? FIRST_SHOWN];
        model.shown.set(id, Infinity);
        if (next) focus = exploreCardKey(id, next);
        refresh();
      },
      onRetry: () => {
        if (model.status === 'loading') return;
        load(model.status === 'interrupted' ? null : [...model.failed]);
      },
      isSaved: (id) => isSaved(id),
      isBusy: (id) => saving.has(id),
      onSave: onSave && saveSuggestion,
    };
  }

  return {
    get model() {
      return model;
    },
    get announcement() {
      return announcement;
    },
    reset(record) {
      abort?.abort();
      abort = new AbortController();
      watcher?.disconnect();
      watcher = null;
      model = record ? newModel(record) : null;
      announcement = '';
    },
    start,
    stop() {
      abort?.abort();
      if (model?.status === 'loading') model.status = 'interrupted';
    },
    panel: () => (model ? explorePanel(model, handlers()) : null),
    badge: () => exploreBadge(model),
    label: () => exploreLabel(model),
  };
}
