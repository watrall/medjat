import { displayTitle } from './data.js';
import { el, nameWithOrcid } from './dom.js';

const MAX_NAMES = 3;

// What goes before the name at this position: nothing, ", ", or " and " before the last.
export const nameSeparator = (index, count) =>
  index === 0 ? '' : index === count - 1 ? ' and ' : ', ';

// The people a citation names, each with what goes before them, plus the "et al." that follows.
function namedPeople(people) {
  const shown = people.length > MAX_NAMES ? people.slice(0, MAX_NAMES) : people;
  return {
    entries: shown.map((person, index) => ({
      person,
      before: people.length > MAX_NAMES ? (index ? ', ' : '') : nameSeparator(index, shown.length),
    })),
    tail: people.length > MAX_NAMES ? ' et al.' : '',
  };
}

export function citationNames(people) {
  const { entries, tail } = namedPeople(people);
  return entries.map(({ person, before }) => before + person.name).join('') + tail;
}

function creators(work) {
  if (work.authors.length)
    return [
      {
        role: 'authors',
        text: citationNames(work.authors),
        // Lets a rendered citation put an ORCID iD badge after each name that has one.
        names: namedPeople(work.authors),
      },
    ];
  if (work.editors.length) {
    const label = work.editors.length > 1 ? 'eds' : 'ed';
    const suffix = ` (${label}.)`;
    return [
      {
        role: 'authors',
        text: citationNames(work.editors) + suffix,
        names: namedPeople(work.editors),
        suffix,
      },
    ];
  }
  return [{ role: 'missing', text: 'Authors not supplied' }];
}

function source(work) {
  if (!work.container) return work.publisher ? [{ role: 'publisher', text: work.publisher }] : [];
  const volume = work.volume ? `${work.volume}${work.issue ? `(${work.issue})` : ''}` : '';
  return [
    ...(work.type === 'book-chapter' ? [{ role: 'connector', text: 'in ' }] : []),
    { role: 'container', text: displayTitle(work.container) },
    ...(volume ? [{ role: 'detail', text: ` ${volume}` }] : []),
  ];
}

// Comma-separated groups, each a run of styled pieces, in the order a citation gives them.
export function citationGroups(work, { doi = false } = {}) {
  const pages = work.pages.replace(/(\d)\s*-\s*(\d)/g, '$1–$2');
  return [
    { key: 'authors', runs: creators(work) },
    {
      key: 'year',
      runs: work.year
        ? [{ role: 'year', text: String(work.year) }]
        : [{ role: 'missing', text: 'Date not supplied' }],
    },
    { key: 'source', runs: source(work) },
    { key: 'pages', runs: pages ? [{ role: 'detail', text: pages }] : [] },
    { key: 'doi', runs: doi ? [{ role: 'doi', text: work.doi }] : [] },
  ].filter((group) => group.runs.length);
}

export function citationText(work, options) {
  return citationGroups(work, options)
    .map((group) => group.runs.map((run) => run.text).join(''))
    .join(', ');
}

// A run is its text, except authors whose ORCID iD is deposited, who carry a badge after the name.
function runContent(run, orcid) {
  if (!orcid || !run.names?.entries.some(({ person }) => person.orcid)) return run.text;
  return [
    ...run.names.entries.flatMap(({ person, before }) => [
      before,
      nameWithOrcid(person, { compact: true }),
    ]),
    run.names.tail,
    run.suffix,
  ];
}

// With orcid, authors whose ORCID iD is deposited carry ORCID's icon after their name.
export function citationLine(work, { skip = [], orcid = false, ...options } = {}) {
  return citationGroups(work, options)
    .filter((group) => !skip.includes(group.key))
    .flatMap((group, index) => [
      index > 0 && el('span', { class: 'cite-sep' }, ', '),
      ...group.runs.map((run) => el('span', { class: `cite-${run.role}` }, runContent(run, orcid))),
    ])
    .filter(Boolean);
}
