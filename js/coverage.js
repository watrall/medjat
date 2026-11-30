import { openAccess } from './data.js';

export const FIELDS = [
  ['authors', 'Authors', 'a named author or authors', (work) => work.authors.length > 0],
  ['abstract', 'Abstract', 'an abstract', (work) => Boolean(work.abstract)],
  ['references', 'References', 'a reference list', (work) => work.references.length > 0],
  ['license', 'License', 'a license', (work) => work.licenses.length > 0],
  ['open', 'Open license', 'an open license', (work) => openAccess(work) !== null],
  [
    'orcid',
    'ORCID iD',
    'an author ORCID iD',
    (work) => work.authors.some((author) => author.orcid),
  ],
  ['funder', 'Funder', 'a funder', (work) => work.funders.length > 0],
];
