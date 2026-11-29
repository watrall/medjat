import { PERIODS, normalizeDOI, normalizeWork, parseUpdates } from './data.js';
import { queryFilters } from './filters.js';
import { isFieldSearch, searchField } from './search-fields.js';

export const API = 'https://api.crossref.org';
export const CONTACT = 'admin@wunderkammer.dev';
export const PAGE_SIZE = 25;
export const DATE_BROWSE_LIMIT = 10000;
// The most records Crossref sends in a single request.
export const MAX_ROWS = 1000;
const cache = new Map();
const TTL = 5 * 60 * 1000;
// Suggestions make about thirty requests per record; a small cache would flush the user's search pages.
const CACHE_LIMIT = 150;
const pending = [];
let activeRequests = 0,
  lastStarted = 0,
  dispatchTimer;
// Stay below the polite pool's reported 3 requests/second, including retries.
// All features share this queue so a background check cannot crowd out search.
// Background work (suggestions) is dispatched only when no normal request is waiting.
function reserveRequest(signal, priority = 'normal') {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const entry = { resolve, reject, signal, priority };
    entry.abort = () => {
      const index = pending.indexOf(entry);
      if (index >= 0) pending.splice(index, 1);
      reject(signal.reason);
    };
    signal.addEventListener('abort', entry.abort, { once: true });
    pending.push(entry);
    dispatch();
  });
}
function dispatch() {
  if (dispatchTimer || activeRequests >= 2 || !pending.length) return;
  const normal = pending.findIndex((waiting) => waiting.priority !== 'background');
  // Background work never takes the last free slot, so a search never waits for one.
  if (normal === -1 && activeRequests >= 1) return;
  const delay = Math.max(0, lastStarted + 400 - Date.now());
  if (delay) {
    dispatchTimer = setTimeout(() => {
      dispatchTimer = null;
      dispatch();
    }, delay);
    return;
  }
  const entry = pending.splice(normal === -1 ? 0 : normal, 1)[0];
  entry.signal.removeEventListener('abort', entry.abort);
  if (entry.signal.aborted) {
    entry.reject(entry.signal.reason);
    dispatch();
    return;
  }
  activeRequests++;
  lastStarted = Date.now();
  let released = false;
  entry.resolve(() => {
    if (released) return;
    released = true;
    activeRequests--;
    dispatch();
  });
  dispatch();
}

// Crossref matches words, not stems: "Egypt" does not find works that only say "Egyptian".
export const EGYPT_CONTEXT = 'ancient Egypt Egyptian';
export function addedSearchTerms(query) {
  const period = PERIODS.find((p) => p.id === query.period);
  if (period) return period.query;
  return query.context !== false && !/\begypt(?:ian)?\b/i.test(query.q) ? EGYPT_CONTEXT : '';
}
export function bibliographicTerms(query) {
  return [query.q.trim(), addedSearchTerms(query)].filter(Boolean).join(' ');
}
const byDate = (query) => query.sort === 'newest' || query.sort === 'oldest';
export function buildSearchURL(query, cursor = '*') {
  if (!query.q.trim()) throw new Error('Enter a publication search.');
  const params = new URLSearchParams({
    'query.bibliographic': bibliographicTerms(query),
    rows: String(PAGE_SIZE),
    mailto: CONTACT,
  });
  if (isFieldSearch(query.field)) {
    params.set(searchField(query.field).param, query.q.trim());
    const context = addedSearchTerms(query);
    if (context) params.set('query.bibliographic', context);
    else params.delete('query.bibliographic');
  }
  if (!byDate(query)) params.set('cursor', cursor);
  else {
    const offset = cursor === '*' ? 0 : Number(cursor);
    if (!Number.isInteger(offset) || offset < 0 || offset >= DATE_BROWSE_LIMIT)
      throw new Error('Narrow your search to continue browsing by publication date.');
    params.set('offset', String(offset));
  }
  const filters = queryFilters(query);
  if (filters.length) params.set('filter', filters.join(','));
  params.set('sort', byDate(query) ? 'published' : 'score');
  params.set('order', query.sort === 'oldest' ? 'asc' : 'desc');
  return `${API}/works?${params}`;
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

/**
 * @param {string} url
 * @param {{signal?: AbortSignal, format?: 'json' | 'text', headers?: Record<string, string>, fetcher?: typeof fetch, fresh?: boolean, shared?: boolean, service?: string, priority?: 'normal' | 'background'}} [options]
 */
export async function request(
  url,
  {
    signal,
    format = 'json',
    headers = {},
    fetcher = fetch,
    fresh = false,
    shared = true,
    service = 'Crossref',
    priority = 'normal',
  } = {},
) {
  const key = `${format}:${url}:${JSON.stringify(headers)}`;
  const found = cache.get(key);
  if (!fresh && found && Date.now() - found.time < TTL) return { ...found.result, cached: true };
  const timeout = AbortSignal.timeout(25000);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  for (let attempt = 0; attempt < 3; attempt++) {
    let response, body;
    // Only Crossref requests share the polite-pool queue; another host must not slow search.
    const release = shared ? await reserveRequest(combined, priority) : () => {};
    try {
      response = await fetcher(url, {
        signal: combined,
        headers: { Accept: format === 'json' ? 'application/json' : 'text/plain', ...headers },
      });
      if (response.ok) body = format === 'json' ? await response.json() : await response.text();
    } catch (error) {
      release();
      if (error instanceof TypeError && !combined.aborted && attempt < 2) {
        await wait(700 * 2 ** attempt, combined);
        continue;
      }
      throw error;
    } finally {
      release();
    }
    if (!response.ok) {
      const retryAfter = Number(response.headers.get('retry-after')) || 0;
      if ([429, 502, 503, 504].includes(response.status) && attempt < 2 && retryAfter <= 8) {
        await wait(Math.max(retryAfter * 1000, 700 * 2 ** attempt), combined);
        continue;
      }
      const message =
        response.status === 429
          ? `${service} is receiving too many requests. Wait a moment, then retry.`
          : response.status === 404
            ? `${service} has no record for this DOI.`
            : response.status >= 400 && response.status < 500
              ? service === 'Crossref'
                ? 'Crossref could not run this search. Change your search terms or refinements and try again.'
                : `${service} could not answer this request.`
              : `${service} is temporarily unavailable. Please try again shortly.`;
      throw Object.assign(new Error(message), {
        status: response.status,
        retryable: response.status === 429 || response.status >= 500,
      });
    }
    const result = { body, retrievedAt: new Date().toISOString(), cached: false };
    cache.set(key, { time: Date.now(), result });
    if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
    return result;
  }
}

export async function searchWorks(query, { cursor = '*', signal, fetcher } = {}) {
  const doi = normalizeDOI(query.q);
  if (query.field === 'doi' && !doi)
    throw Object.assign(
      new Error('Enter a complete DOI, such as 10.1234/example, or choose All metadata.'),
      { retryable: false },
    );
  if (doi) {
    const response = await request(
      `${API}/works/${encodeURIComponent(doi)}?mailto=${encodeURIComponent(CONTACT)}`,
      { signal, fetcher },
    );
    return {
      ...response,
      items: [normalizeWork(response.body.message)],
      total: 1,
      nextCursor: null,
      doiLookup: true,
    };
  }
  const response = await request(buildSearchURL(query, cursor), { signal, fetcher });
  const message = response.body?.message;
  if (!Array.isArray(message?.items) || !Number.isFinite(message['total-results']))
    throw new Error('Crossref returned an unexpected response. Please retry.');
  const items = message.items.flatMap((raw) => {
    try {
      return [normalizeWork(raw)];
    } catch {
      return [];
    }
  });
  const next = message['next-cursor'];
  const dateSorted = byDate(query);
  const nextOffset = (cursor === '*' ? 0 : Number(cursor)) + message.items.length;
  const moreByDate =
    dateSorted && message.items.length === PAGE_SIZE && nextOffset < message['total-results'];
  return {
    ...response,
    items,
    total: message['total-results'],
    nextCursor: dateSorted
      ? moreByDate && nextOffset < DATE_BROWSE_LIMIT
        ? String(nextOffset)
        : null
      : message.items.length === PAGE_SIZE && typeof next === 'string' && next !== cursor
        ? next
        : null,
    browseLimited: moreByDate && nextOffset >= DATE_BROWSE_LIMIT,
    doiLookup: false,
  };
}

export async function findCitationMatches(label, options = {}) {
  const url = new URL(`${API}/works`);
  url.searchParams.set('query.bibliographic', label.slice(0, 500));
  url.searchParams.set('rows', '3');
  url.searchParams.set('mailto', CONTACT);
  const response = await request(url.toString(), options);
  return (response.body?.message?.items || []).flatMap((raw) => {
    try {
      return [normalizeWork(raw)];
    } catch {
      return [];
    }
  });
}

export const UPDATE_BATCH = 40;

// Looks up update notices for many DOIs at once. Only DOIs Crossref returns appear in each
// batch's map, and an empty list means Crossref knows the work and lists no notices.
export async function checkUpdates(dois, { signal, fetcher, onBatch } = {}) {
  for (let start = 0; start < dois.length; start += UPDATE_BATCH) {
    const batch = dois.slice(start, start + UPDATE_BATCH);
    const params = new URLSearchParams({
      filter: batch.map((doi) => `doi:${doi}`).join(','),
      select: 'DOI,updated-by',
      rows: String(batch.length),
      mailto: CONTACT,
    });
    const response = await request(`${API}/works?${params}`, { signal, fetcher });
    const items = response.body?.message?.items;
    if (!Array.isArray(items)) throw new Error('Crossref returned an unexpected response.');
    const found = new Map();
    for (const item of items) {
      const doi = normalizeDOI(item?.DOI);
      if (doi) found.set(doi, parseUpdates(item['updated-by']));
    }
    onBatch?.(found);
  }
}

export const RELATED_LIMIT = 20;

// One request for several records by DOI. DOIs Crossref does not hold are simply absent.
export async function getWorks(dois, options = {}) {
  const wanted = [...new Set(dois.map(normalizeDOI).filter(Boolean))].slice(0, RELATED_LIMIT);
  if (!wanted.length) return new Map();
  const params = new URLSearchParams({
    filter: wanted.map((doi) => `doi:${doi}`).join(','),
    rows: String(wanted.length),
    mailto: CONTACT,
  });
  const response = await request(`${API}/works?${params}`, options);
  const items = response.body?.message?.items;
  if (!Array.isArray(items)) throw new Error('Crossref returned an unexpected response.');
  const works = new Map();
  for (const raw of items)
    try {
      const work = normalizeWork(raw);
      works.set(work.doi, work);
    } catch {
      // A record that cannot be normalized is shown by its DOI alone.
    }
  return works;
}

export const BOOK_CHAPTER_LIMIT = 100;

// Crossref matches relation.object against the identifier exactly as the member deposited it.
export async function getBookChapters(bookID, options = {}) {
  const params = new URLSearchParams({
    filter: `relation.type:is-part-of,relation.object:${bookID}`,
    select: 'DOI,title,author,issued,published,page,type,container-title',
    rows: String(BOOK_CHAPTER_LIMIT),
    mailto: CONTACT,
  });
  const response = await request(`${API}/works?${params}`, options);
  const message = response.body?.message;
  if (!Array.isArray(message?.items)) throw new Error('Crossref returned an unexpected response.');
  const works = message.items.flatMap((raw) => {
    try {
      return [normalizeWork(raw)];
    } catch {
      return [];
    }
  });
  const start = (work) => Number.parseInt(work.pages, 10);
  works.sort(
    (a, b) => (start(a) || Infinity) - (start(b) || Infinity) || a.title.localeCompare(b.title),
  );
  return { works, total: message['total-results'] };
}

// One /works request for suggestions. A record that cannot be read is skipped, not thrown, and
// the answer may be a trimmed record, so it is for listing and following, never for saving.
export async function getWorksByFilter(
  filter,
  {
    rows = 100,
    select,
    sort,
    order,
    query = {},
    priority = 'background',
    signal,
    fetcher,
    fresh,
  } = {},
) {
  const params = new URLSearchParams({ rows: String(rows), mailto: CONTACT });
  if (filter) params.set('filter', filter);
  if (select) params.set('select', select);
  if (sort) params.set('sort', sort);
  if (order) params.set('order', order);
  // Only `query.*` terms may be added; nothing here can replace rows, filter or mailto.
  for (const [key, value] of Object.entries(query))
    if (key.startsWith('query.')) params.set(key, value);
  const response = await request(`${API}/works?${params}`, { signal, fetcher, fresh, priority });
  const message = response.body?.message;
  if (!Array.isArray(message?.items)) throw new Error('Crossref returned an unexpected response.');
  const works = message.items.flatMap((raw) => {
    try {
      return [normalizeWork(raw)];
    } catch {
      return [];
    }
  });
  return {
    works,
    total: Number.isFinite(message['total-results']) ? message['total-results'] : works.length,
  };
}

// The other chapters of a book, found through the book's ISBN. Anything that is not a
// well-formed ISBN-10 or ISBN-13 asks nothing.
export function cleanISBN(isbn) {
  const digits = typeof isbn === 'string' ? isbn.replace(/[\s-]/g, '').toUpperCase() : '';
  return /^(?:\d{9}[\dX]|\d{13})$/.test(digits) ? digits : '';
}
export async function getWorksByISBN(isbn, options = {}) {
  const digits = cleanISBN(isbn);
  if (!digits) return { works: [], total: 0 };
  return getWorksByFilter(`isbn:${digits},type:book-chapter`, options);
}

// Looser matches: publications whose titles share terms, kept to ancient Egypt like the search box.
export function searchBibliographic(terms, { rows = 15, ...options } = {}) {
  const words = typeof terms === 'string' ? terms.trim() : '';
  if (!words) return Promise.resolve({ works: [], total: 0 });
  return getWorksByFilter('', {
    ...options,
    rows,
    query: { 'query.bibliographic': `${words} ${EGYPT_CONTEXT}` },
  });
}

export async function getWork(doi, options = {}) {
  const normalized = normalizeDOI(doi);
  if (!normalized) throw new Error('This reference does not have a valid DOI.');
  const response = await request(
    `${API}/works/${encodeURIComponent(normalized)}?mailto=${encodeURIComponent(CONTACT)}`,
    options,
  );
  return normalizeWork(response.body.message);
}

export const CITATION_STYLES = [
  ['apa', 'APA', 'apa'],
  ['mla', 'MLA', 'modern-language-association'],
  ['chicago', 'Chicago author-date', 'chicago-author-date'],
  ['harvard', 'Harvard (Cite Them Right)', 'harvard-cite-them-right'],
  ['aja', 'American Journal of Archaeology', 'american-journal-of-archaeology'],
  ['antiquity', 'Antiquity', 'antiquity'],
];

export async function getCitation(doi, style = 'apa', options = {}) {
  const normalized = normalizeDOI(doi);
  const styles = Object.fromEntries(CITATION_STYLES.map(([key, , name]) => [key, name]));
  if (!normalized || !styles[style]) throw new Error('Choose a supported citation style.');
  const url = `${API}/works/${encodeURIComponent(normalized)}/transform?mailto=${encodeURIComponent(CONTACT)}`;
  const result = await request(url, {
    ...options,
    format: 'text',
    headers: { Accept: `text/x-bibliography; style=${styles[style]}; locale=en-US` },
  });
  if (!result.body.trim())
    throw new Error('A formatted citation was not returned. You can still export the metadata.');
  return result.body.trim();
}
