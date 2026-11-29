// DataCite is the registry for datasets, software and images. Medjat asks it two narrow questions
// about a publication or its authors and shows each answer as a link out. It never searches
// DataCite, opens a DataCite record, or saves one.
import { normalizeDOI, orcidURL, plainText } from './data.js';
import { request } from './crossref.js';

export const DATACITE_API = 'https://api.datacite.org';

const RELATION_LABELS = new Map([
  ['IsSupplementTo', 'Supplements this work'],
  ['IsReferencedBy', 'Cited by this work'],
  ['IsCitedBy', 'Cited by this work'],
  ['IsDocumentedBy', 'Documented in this work'],
  ['IsDescribedBy', 'Documented in this work'],
]);
export const relationLabel = (relationType) => RELATION_LABELS.get(relationType) || 'Linked data';

// Papers and preprints also live in DataCite (a Zenodo copy of an article, say). They are not data.
const PUBLICATION_TYPES = new Set([
  'JournalArticle',
  'Preprint',
  'ConferencePaper',
  'ConferenceProceeding',
  'Book',
  'BookChapter',
  'Dissertation',
  'Journal',
  'DataPaper',
  'Text',
  'Report',
]);

// DataCite's type names, in words a reader would use.
const TYPE_WORDS = new Map([
  ['Audiovisual', 'Audio or video'],
  ['PhysicalObject', 'Physical object'],
  ['InteractiveResource', 'Interactive resource'],
  ['ComputationalNotebook', 'Computational notebook'],
  ['StudyRegistration', 'Study registration'],
]);
const typeWords = (type) => TYPE_WORDS.get(type) || type.replace(/([a-z])([A-Z])/g, '$1 $2');

// DataCite queries are Elasticsearch syntax: a quote or backslash inside a quoted term must be
// escaped, or the answer is HTTP 400.
const quoted = (text) => `"${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;

async function ask(query, options) {
  const params = new URLSearchParams({ query, 'page[size]': '100' });
  const { signal, fetcher, fresh } = options;
  const response = await request(`${DATACITE_API}/dois?${params}`, {
    signal,
    fetcher,
    fresh,
    shared: false,
    service: 'DataCite',
  });
  if (!Array.isArray(response.body?.data))
    throw new Error('DataCite returned an unexpected response.');
  return response.body.data;
}

const name = (creator) =>
  plainText(creator?.name) ||
  [plainText(creator?.givenName), plainText(creator?.familyName)].filter(Boolean).join(' ');

function summarize(record, relationTo) {
  const attributes = record?.attributes || {};
  const doi = normalizeDOI(attributes.doi || record?.id);
  if (!doi) return null;
  const kind = plainText(attributes.types?.resourceTypeGeneral) || 'Dataset';
  if (PUBLICATION_TYPES.has(kind)) return null;
  const type = typeWords(kind);
  const publisher = attributes.publisher;
  const titles = Array.isArray(attributes.titles) ? attributes.titles : [];
  const year = attributes.publicationYear;
  // Only a relation that says the record belongs with the work counts; a record that merely cites
  // the work or is a copy of it does not.
  const related = (
    Array.isArray(attributes.relatedIdentifiers) ? attributes.relatedIdentifiers : []
  ).find(
    (entry) =>
      relationTo &&
      RELATION_LABELS.has(entry?.relationType) &&
      normalizeDOI(String(entry?.relatedIdentifier || '')) === relationTo,
  );
  return {
    doi,
    title:
      plainText((titles.find((entry) => !entry?.titleType) || titles[0])?.title) ||
      'Untitled dataset',
    creators: (Array.isArray(attributes.creators) ? attributes.creators : [])
      .map(name)
      .filter(Boolean)
      .slice(0, 20),
    year: Number.isInteger(year) ? String(year) : /^\d{4}$/.test(year) ? year : '',
    publisher: plainText(typeof publisher === 'string' ? publisher : publisher?.name),
    type,
    relationType: related?.relationType || '',
    versions: [doi],
    updated: String(attributes.updated || ''),
    registered: String(attributes.registered || ''),
  };
}

// One dataset registered as several versions has the same title and first creator. A record with
// no title or no creator is never merged with another.
const newestFirst = (a, b) =>
  b.updated.localeCompare(a.updated) || b.registered.localeCompare(a.registered);
function collapseVersions(summaries) {
  const groups = new Map();
  for (const summary of summaries) {
    const anonymous = summary.title === 'Untitled dataset' || !summary.creators[0];
    const key = anonymous
      ? `doi|${summary.doi}`
      : `${summary.title.toLowerCase().replace(/\s+/g, ' ')}|${summary.creators[0].toLowerCase()}`;
    groups.set(key, [...(groups.get(key) || []), summary]);
  }
  return [...groups.values()].map((group) => {
    const ordered = [...group].sort(newestFirst);
    const { updated, registered, ...newest } = ordered[0];
    void updated;
    void registered;
    return { ...newest, versions: ordered.map((entry) => entry.doi) };
  });
}

/**
 * Datasets whose own record says they belong with this publication.
 * @param {string} doi
 * @param {{ form?: 'bare' | 'url', signal?: AbortSignal, fetcher?: typeof fetch, fresh?: boolean }} [options]
 */
export async function getLinkedDatasets(doi, { form = 'bare', ...options } = {}) {
  const target = typeof doi === 'string' ? normalizeDOI(doi) : '';
  if (!target) return [];
  const term = form === 'url' ? `https://doi.org/${target}` : target;
  const records = await ask(`relatedIdentifiers.relatedIdentifier:${quoted(term)}`, options);
  return collapseVersions(
    records
      .map((record) => summarize(record, target))
      .filter((summary) => summary && summary.doi !== target && summary.relationType),
  );
}

/**
 * Datasets that name this ORCID iD as a creator.
 * @param {string} orcid an orcid.org URL
 * @param {{ signal?: AbortSignal, fetcher?: typeof fetch, fresh?: boolean }} [options]
 */
export async function getAuthorDatasets(orcid, options = {}) {
  const url =
    typeof orcid === 'string' && /^https?:\/\/orcid\.org\//i.test(orcid) ? orcidURL(orcid) : '';
  if (!url) return [];
  const records = await ask(`creators.nameIdentifiers.nameIdentifier:${quoted(url)}`, options);
  return collapseVersions(records.map((record) => summarize(record, '')).filter(Boolean));
}
