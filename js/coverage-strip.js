import { el, icon } from './dom.js';
import { FIELDS } from './coverage.js';

const ITEMS = ['abstract', 'references', 'orcid', 'license', 'funder'];
const fields = new Map(FIELDS.map(([key, label, , has]) => [key, { label, has }]));

export function coverageStrip(work) {
  return el(
    'ul',
    { class: 'coverage-strip', 'aria-label': 'What the publisher supplied to Crossref' },
    ITEMS.map((key) => {
      const { label, has } = fields.get(key);
      const supplied = has(work);
      return el(
        'li',
        { class: `coverage-item${supplied ? '' : ' is-missing'}` },
        icon(supplied ? 'check' : 'x'),
        label,
        supplied
          ? el('span', { class: 'sr-only' }, ': supplied')
          : el('span', { class: 'coverage-note' }, 'Not supplied by the publisher'),
      );
    }),
  );
}
