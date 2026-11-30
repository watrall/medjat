import { BREAKPOINTS } from './breakpoints.js';
import { el, icon } from './dom.js';
import { searchPlaces } from './place-search.js';

const STEP = 20;

function selectFilter(id, label, options, onchange) {
  return el(
    'label',
    { for: id },
    label,
    el(
      'select',
      { id, onchange: (event) => onchange(event.target.value) },
      ...Object.entries(options).map(([value, text]) => el('option', { value }, text)),
    ),
  );
}

export function createPlaceFinder({
  sites,
  types,
  periods,
  getSelected,
  getMode,
  getSavedCount,
  onChoose,
}) {
  const state = { query: '', type: '', period: '', limit: STEP };
  const input = el('input', {
    id: 'placeSearch',
    type: 'search',
    autocomplete: 'off',
    spellcheck: 'false',
    maxlength: 80,
    placeholder: 'Abydos or Medinet Habu',
    oninput: (event) => {
      state.query = event.target.value;
      state.limit = STEP;
      update();
    },
  });
  const status = el('p', { class: 'place-finder-status', role: 'status' });
  const list = el('ul', { class: 'place-finder-results' });
  const more = el('button', {
    class: 'text-button',
    type: 'button',
    onclick: () => {
      state.limit += STEP;
      update();
    },
  });
  const reset = (key) => (value) => {
    state[key] = value;
    state.limit = STEP;
    update();
  };
  const compactQuery = matchMedia(BREAKPOINTS.placesMobile);
  const compact = () => compactQuery.matches;
  const filterCount = el('span', { class: 'tab-count', hidden: true });
  const filterToggle = el(
    'button',
    {
      class: 'text-button place-filters-toggle',
      type: 'button',
      'aria-expanded': 'false',
      'aria-controls': 'placeFilters',
      onclick: () => {
        const opening = filters.dataset.open !== 'true';
        filters.dataset.open = String(opening);
        filterToggle.setAttribute('aria-expanded', String(opening));
      },
    },
    icon('chevron-down'),
    'Filters',
    filterCount,
  );
  const filters = el(
    'div',
    { class: 'place-finder-filters', id: 'placeFilters', 'data-open': 'false' },
    selectFilter('placeType', 'Type', { '': 'Any type', ...types }, reset('type')),
    selectFilter('placePeriod', 'Period', { '': 'Any period', ...periods }, reset('period')),
  );
  const body = el(
    'div',
    { class: 'place-finder-body' },
    el(
      'form',
      {
        class: 'place-finder-form',
        role: 'search',
        'aria-label': 'Find a place',
        onsubmit: (event) => event.preventDefault(),
      },
      el('label', { class: 'place-finder-query', for: 'placeSearch' }, 'Find a place', input),
      filterToggle,
      filters,
    ),
    status,
    list,
    more,
  );
  const sheet = el(
    'dialog',
    { class: 'place-sheet', 'aria-labelledby': 'placeSheetTitle' },
    el(
      'div',
      { class: 'place-sheet-frame' },
      el(
        'div',
        { class: 'place-sheet-header' },
        el('h2', { id: 'placeSheetTitle' }, 'Choose a place'),
        el(
          'button',
          { class: 'text-button', type: 'button', onclick: () => sheet.close() },
          'Close',
        ),
      ),
    ),
  );
  const frame = sheet.firstChild;
  sheet.addEventListener('click', (event) => {
    if (event.target === sheet) sheet.close();
  });
  const toggle = el('button', {
    class: 'place-finder-toggle',
    type: 'button',
    'aria-haspopup': 'dialog',
    onclick: () => {
      sheet.showModal();
      input.focus();
    },
  });
  const element = el('div', { class: 'place-finder' }, toggle, sheet);
  const mount = () => (compact() ? frame : element).append(body);
  mount();
  const choose = (id) => {
    if (sheet.open) sheet.close();
    onChoose(id);
  };
  compactQuery.addEventListener('change', () => {
    if (sheet.open) sheet.close();
    mount();
    update();
  });
  function present() {
    const place = sites.find((site) => site.id === getSelected());
    toggle.replaceChildren(
      icon('search'),
      el('span', { class: 'place-finder-label' }, 'Place'),
      el('span', { class: 'place-finder-value' }, place ? place.name : 'Choose a place'),
    );
  }

  function choice(id, name, meta) {
    return el(
      'li',
      {},
      el(
        'button',
        {
          class: 'place-choice',
          type: 'button',
          'data-place-id': id,
          'aria-pressed': String(id === getSelected()),
          onclick: () => choose(id),
        },
        el('span', { class: 'place-choice-name' }, name),
        meta && el('span', { class: 'place-choice-meta' }, meta),
      ),
    );
  }

  function describe(place) {
    if (getMode() === 'collection') return `${getSavedCount(place.id)} saved`;
    const named = (period) => periods[period];
    const [first, last] = [place.periods?.[0], place.periods?.at(-1)];
    const span =
      place.periods?.length > 2
        ? `${named(first)} to ${named(last)}`
        : place.periods?.map(named).join(' and ');
    return [types[place.types[0]], span].filter(Boolean).join(' · ');
  }

  function statusText({ collection, searching, found, shown, saved }) {
    const count = (n, one, many) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
    if (collection && !searching)
      return saved.length
        ? `${count(saved.length, 'place has', 'places have')} saved publications. Search to choose another place.`
        : 'None of your saved publications mentions a recognised place yet. Search to choose a place.';
    if (!searching)
      return `Featured places. Search to find any of ${sites.length.toLocaleString()} places in Egypt.`;
    if (!found.length) return 'No place matches. Try another spelling or remove a filter.';
    const tail = found.length > shown.length ? `; showing ${shown.length}` : '';
    return `${count(found.length, 'place matches', 'places match')}${tail}.`;
  }

  function update() {
    const collection = getMode() === 'collection';
    const searching = Boolean(state.query.trim() || state.type || state.period);
    const saved = collection ? sites.filter((place) => getSavedCount(place.id) > 0) : [];
    const found = searching
      ? searchPlaces(sites, state)
      : searchPlaces(collection ? saved : sites.filter((place) => place.featured));
    const paged = searching || collection;
    const shown = paged ? found.slice(0, state.limit) : found;
    const focused = list.contains(document.activeElement)
      ? document.activeElement.dataset.placeId
      : null;
    const rows = paged || compact();
    list.dataset.layout = rows ? 'rows' : 'chips';
    const active = [state.type, state.period].filter(Boolean).length;
    filterCount.hidden = !active;
    filterCount.textContent = active;
    list.replaceChildren(
      ...(collection ? [choice('', 'All places')] : []),
      ...shown.map((place) => choice(place.id, place.name, rows ? describe(place) : '')),
    );
    if (focused !== null) list.querySelector(`[data-place-id="${CSS.escape(focused)}"]`)?.focus();
    status.textContent = statusText({ collection, searching, found, shown, saved });
    const hadFocus = document.activeElement === more;
    more.hidden = found.length <= shown.length;
    more.textContent = `Show ${Math.min(STEP, found.length - shown.length)} more places`;
    if (hadFocus && more.hidden) list.querySelector('li:last-child .place-choice')?.focus();
  }

  return {
    element,
    sync() {
      present();
      update();
    },
    select() {
      present();
      for (const button of list.querySelectorAll('.place-choice'))
        button.setAttribute('aria-pressed', String(button.dataset.placeId === getSelected()));
    },
  };
}
