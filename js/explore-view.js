// How suggestions look: the "Keep exploring" band under a record's buttons, and the full Explore
// tab. Every suggestion is drawn as the same card: a title, who and when, and the reason it is here.
// Nothing in this file fetches anything; the inspector owns the state and passes it in.
import { displayTitle, doiURL } from './data.js';
import { el, externalLink, helpLink, icon } from './dom.js';

export const FIRST_SHOWN = 4;
// A card keeps the same focus key wherever it moves, so focus follows the work, not its place.
export const exploreCardKey = (thread, suggestion) => `explore-${thread}-${suggestion.id}`;

// What a kind of suggestion is called in a "could not be loaded" message.
const THREAD_NAMES = {
  'linked-data': 'linked datasets',
  'same-volume': 'other chapters in the book',
  'same-issue': 'the same journal issue',
  'same-people': 'other work by the same people',
  'author-data': 'datasets by the same author',
  'same-sources': 'works built on the same sources',
  'read-together': 'works cited together',
  'similar-terms': 'titles that share terms',
};
export const threadName = (id) => THREAD_NAMES[id] || id;

// "a, b and 2 more": what Medjat is still looking at, in words.
function spoken(ids) {
  const names = ids.map(threadName);
  if (names.length <= 3)
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  return `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
}

/**
 * The line that shows Medjat is reaching out: the page's own spinner and what is still being
 * checked. Null once everything has answered.
 */
export function workingNote(model) {
  if (model?.status !== 'loading') return null;
  const text = model.pending?.length ? `Checking ${spoken(model.pending)}…` : 'Finishing up…';
  return el(
    'p',
    { class: 'explore-working' },
    el('i', { class: 'viz-spinner', 'aria-hidden': 'true' }),
    el('span', {}, text),
  );
}

const shortTitle = (seed) => {
  const title = displayTitle(seed.title);
  return title.length > 70 ? `${title.slice(0, 67).trimEnd()}…` : title;
};
const plural = (count, one, many) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

// "Smith, J.; Lee, K., 2019, Brill": the same shape for a publication and for a dataset.
function summaryLine({ summary }) {
  const creators = summary.creators.slice(0, 3).join('; ');
  return [
    creators && summary.creators.length > 3 ? `${creators}; et al.` : creators,
    summary.year,
    summary.venue,
  ]
    .filter(Boolean)
    .join(', ');
}

function openControl(suggestion, key, { onOpen }) {
  const title = displayTitle(suggestion.summary.title);
  if (suggestion.source === 'datacite')
    return externalLink([title, icon('external-link')], doiURL(suggestion.doi), {
      class: 'record-title explore-open',
      'data-focus-key': key,
    });
  return el(
    'button',
    {
      class: 'record-title explore-open',
      type: 'button',
      'data-focus-key': key,
      onclick: () => onOpen(suggestion),
    },
    title,
  );
}

// `extras` adds what only the Explore tab shows: the evidence and the Save button.
function card(suggestion, key, handlers, extras = false) {
  const dataset = suggestion.source === 'datacite';
  const evidence = [...suggestion.detail, ...suggestion.alsoBecause.map((line) => `Also: ${line}`)];
  const saved = extras && !dataset && handlers.isSaved(suggestion.id);
  const busy = extras && handlers.isBusy?.(suggestion.id);
  return el(
    'li',
    { class: `explore-card${dataset ? ' is-dataset' : ''}` },
    openControl(suggestion, key, handlers),
    el('p', { class: 'record-citation' }, summaryLine(suggestion)),
    el('p', { class: 'explore-reason' }, suggestion.reason),
    dataset &&
      el(
        'p',
        { class: 'explore-kind' },
        `${suggestion.summary.type} · opens on the repository's site`,
      ),
    extras &&
      evidence.length > 0 &&
      el(
        'details',
        { class: 'explore-why' },
        el('summary', {}, 'Why?'),
        el(
          'ul',
          {},
          evidence.map((line) => el('li', {}, line)),
        ),
      ),
    extras &&
      !dataset &&
      handlers.onSave &&
      el(
        'button',
        {
          class: 'text-button explore-save',
          type: 'button',
          'data-focus-key': `${key}-save`,
          'aria-pressed': String(saved),
          // Not `disabled`: a disabled button cannot keep focus while it saves.
          'aria-disabled': busy ? 'true' : null,
          onclick: () => {
            if (!busy) handlers.onSave(suggestion);
          },
        },
        icon(saved ? 'bookmark-check' : 'bookmark'),
        busy ? 'Saving…' : saved ? 'Saved to collection' : 'Save',
      ),
  );
}

/**
 * The strip under the record's buttons: up to three suggestions and a way to see them all.
 * Null when there is nothing to show, so an empty box never appears.
 */
export function exploreBand(model, handlers) {
  const working = workingNote(model);
  // Before the first card arrives the box says only that it is looking; it fades in after a
  // moment so a quick answer never flashes it.
  const waiting = !model?.band.length;
  if (waiting && !working) return null;
  return el(
    'section',
    {
      class: `explore-band${waiting ? ' is-working' : ''}`,
      'aria-labelledby': 'explore-band-title',
    },
    el(
      'div',
      { class: 'explore-band-head' },
      el('h3', { id: 'explore-band-title' }, 'Keep exploring'),
      el('p', { class: 'explore-lead' }, `Because you’re reading “${shortTitle(model.seed)}”`),
    ),
    !waiting &&
      el(
        'ul',
        { class: 'explore-cards' },
        model.band.map((suggestion) =>
          card(suggestion, exploreCardKey('band', suggestion), handlers),
        ),
      ),
    working,
    !waiting &&
      el(
        'button',
        {
          class: 'text-button',
          type: 'button',
          'data-focus-key': 'explore-see-all',
          onclick: handlers.onSeeAll,
        },
        `See all ${plural(model.total, 'suggestion', 'suggestions')}`,
        icon('arrow-right'),
      ),
  );
}

function threadSection(thread, handlers, shown) {
  const limit = shown.get(thread.id) ?? FIRST_SHOWN;
  const visible = thread.suggestions.slice(0, limit);
  return el(
    'section',
    { class: 'explore-thread' },
    el('h3', {}, thread.label),
    el(
      'ul',
      { class: 'explore-cards' },
      visible.map((suggestion) =>
        card(suggestion, exploreCardKey(thread.id, suggestion), handlers, true),
      ),
    ),
    thread.suggestions.length > limit &&
      el(
        'button',
        {
          class: 'text-button',
          type: 'button',
          'data-focus-key': `explore-more-${thread.id}`,
          onclick: () => handlers.onMore(thread.id),
        },
        `Show ${thread.suggestions.length - limit} more`,
      ),
  );
}

/** The whole Explore tab. */
export function explorePanel(model, handlers) {
  const further = model.groups.find((group) => group.group === 'further');
  // When the loose matches are all there is, they are shown rather than hidden behind a button.
  const furtherShown =
    model.showFurther || model.groups.every((group) => group.group === 'further');
  const shownGroups = model.groups.filter((group) => group.group !== 'further' || furtherShown);
  const loading = model.status === 'loading' || model.status === 'waiting';
  const interrupted = model.status === 'interrupted';
  return el(
    'div',
    { class: 'explore-panel', 'data-explore-panel': '' },
    el(
      'p',
      { class: 'explore-lead' },
      `Because you’re reading “${shortTitle(model.seed)}”, here is what is close by.`,
    ),
    el(
      'p',
      { class: 'scope-note' },
      'Medjat suggests these from public citation and publication data. A suggestion is a lead, not a quality judgment.',
    ),
    workingNote(model),
    interrupted &&
      el(
        'div',
        { class: 'notice' },
        el('p', {}, 'Suggestions stopped before they finished. Try again to look for them.'),
        el(
          'button',
          {
            class: 'button',
            type: 'button',
            'data-focus-key': 'explore-retry',
            onclick: handlers.onRetry,
          },
          'Try again',
        ),
      ),
    model.failed.length > 0 &&
      el(
        'div',
        { class: 'notice', role: 'status' },
        el(
          'p',
          {},
          `Some suggestions could not be loaded: ${model.failed.map(threadName).join(', ')}.`,
        ),
        el(
          'button',
          {
            class: 'button',
            type: 'button',
            'data-focus-key': 'explore-retry',
            'aria-disabled': loading ? 'true' : null,
            onclick: handlers.onRetry,
          },
          'Try again',
        ),
      ),
    !loading &&
      !interrupted &&
      model.total === 0 &&
      model.failed.length === 0 &&
      el(
        'p',
        { class: 'scope-note', role: 'status' },
        'Nothing close by could be found for this record. Crossref may not hold the references, volume or author links these suggestions need.',
      ),
    shownGroups.flatMap((group) =>
      group.threads.map((thread) => threadSection(thread, handlers, model.shown)),
    ),
    further &&
      !furtherShown &&
      el(
        'div',
        { class: 'explore-further' },
        el(
          'button',
          {
            class: 'button',
            type: 'button',
            'data-focus-key': 'explore-further',
            onclick: handlers.onFurther,
          },
          'Look further out',
        ),
        el('p', { class: 'scope-note' }, 'Looser matches: shared title terms.'),
      ),
    el(
      'p',
      { class: 'citation-note' },
      'Suggestions come from Crossref, OpenCitations and DataCite. Many records lack the data these links need, so a quiet section is not a verdict. ',
      helpLink('limits:explore'),
    ),
  );
}

// The Explore tab's count: "…" while looking, the total when done, a trailing "+" when some
// kinds of suggestion could not be loaded.
export function exploreBadge(model) {
  const looking = !model || model.status === 'loading' || model.status === 'waiting';
  const stopped = model?.status === 'interrupted';
  const text = stopped
    ? '?'
    : looking
      ? '…'
      : `${model.total.toLocaleString()}${model.failed.length ? '+' : ''}`;
  const empty = !looking && !stopped && model.total === 0 && model.failed.length === 0;
  return el(
    'span',
    {
      class: `tab-count${empty ? ' tab-count-empty' : ''}${looking && !stopped ? ' is-loading' : ''}`,
      'aria-hidden': 'true',
    },
    text,
  );
}
export function exploreLabel(model) {
  if (model?.status === 'interrupted') return 'Suggestions, stopped';
  if (!model || model.status === 'loading' || model.status === 'waiting')
    return 'Suggestions, still looking';
  if (model.failed.length)
    return model.total
      ? `Suggestions, at least ${plural(model.total, 'suggestion', 'suggestions')}`
      : 'Suggestions, unknown';
  return model.total
    ? `Suggestions, ${plural(model.total, 'suggestion', 'suggestions')}`
    : 'Suggestions, none found';
}
