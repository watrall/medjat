// The providers behind "Keep exploring". Each finds one kind of suggestion about the record the
// reader has open, by an ordered chain of strategies (see explore-engine.js). Every request is
// background priority and first asks the shared budget, so suggestions never crowd out a search.
import { normalizeDOI, plainText } from './data.js';
import {
  getBookChapters,
  cleanISBN,
  getWorks,
  getWorksByFilter,
  getWorksByISBN,
  searchBibliographic,
} from './crossref.js';
import { getCitationCount, getCitingDOIs } from './opencitations.js';
import { getAuthorDatasets, getLinkedDatasets, relationLabel } from './explore-datacite.js';

const ORCID_PREFIX = /^https?:\/\/orcid\.org\//;
const SELECT =
  'DOI,title,author,editor,issued,published,page,type,container-title,volume,issue,ISSN,publisher';
const MOST_CITED = 400;
const TOP = 12;

const requestOptions = (ctx) => ({
  signal: ctx.signal,
  fetcher: ctx.fetcher,
  fresh: ctx.fresh,
  priority: 'background',
});

/**
 * A work as a suggestion card needs it.
 * @param {any} work a normalized work
 * @param {{ thread: import('./explore-engine.js').ThreadId, reason: string, strength?: number, detail?: string[] }} fields
 * @returns {import('./explore-engine.js').Suggestion}
 */
export function toSuggestion(work, { thread, reason, strength = 1, detail = [], weak = false }) {
  const people = work.authors.length ? work.authors : work.editors;
  return {
    id: work.doi,
    doi: work.doi,
    source: 'crossref',
    work,
    summary: {
      title: work.title,
      creators: people.map((person) => person.name),
      year: work.year ? String(work.year) : '',
      venue: work.container || work.publisher || '',
      type: work.typeLabel,
    },
    thread,
    reason,
    detail,
    alsoBecause: [],
    strength,
    via: '',
    ...(weak ? { weak: true } : {}),
  };
}

// The first page number, or null for article numbers such as "e101" and for missing pages.
const startPage = (pages) => {
  const match = /^\s*(\d+)/.exec(String(pages || ''));
  return match ? Number(match[1]) : null;
};
const months = (work) => (work.year ? work.year * 12 + (work.month || 0) : null);
// How far apart two works sit on the shelf: pages when both have them, otherwise dates.
function distance(seed, work) {
  const here = startPage(seed.pages);
  const there = startPage(work.pages);
  if (here !== null && there !== null) return Math.abs(here - there);
  const a = months(seed);
  const b = months(work);
  return a !== null && b !== null ? Math.abs(a - b) : 1000;
}

async function mapLimit(items, limit, work) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await work(items[next++]);
    }),
  );
}

/** @type {import('./explore-engine.js').Provider} */
export const sameVolume = {
  id: 'same-volume',
  group: 'closest',
  label: (count, seed) => `Another chapter in ${seed.container || 'this book'} (${count})`,
  applies: (seed) => seed.type === 'book-chapter' && Boolean(seed.partOfID || seed.isbn.length),
  strategies: [
    {
      id: 'relation',
      async run(seed, ctx) {
        if (!seed.partOfID || !ctx.take()) return [];
        const { works } = await getBookChapters(seed.partOfID, requestOptions(ctx));
        return chapters(seed, works);
      },
    },
    {
      id: 'isbn',
      async run(seed, ctx) {
        // A book can carry its ISBN in several forms; one failing lookup must not hide the rest.
        const isbns = [...new Set(seed.isbn.map(cleanISBN).filter(Boolean))];
        let failures = 0;
        let lastError;
        for (const isbn of isbns) {
          if (!ctx.take()) break;
          try {
            const { works } = await getWorksByISBN(isbn, requestOptions(ctx));
            const found = chapters(seed, works);
            if (found.length) return found;
          } catch (error) {
            failures++;
            lastError = error;
          }
        }
        if (isbns.length && failures === isbns.length) throw lastError;
        return [];
      },
    },
  ],
};
// Pages of a book that are not chapters: a suggestion should lead to something to read.
const BOOK_MATTER =
  /^(?:(?:front|back|end)\s*matters?\b.*|(?:general |author |subject |name )?index|(?:maps|figures|plates|tables|illustrations)|(?:table of )?contents|acknowledge?ments?|list of [a-z ]+|index|bibliography|preface|foreword|abbreviations|(?:notes on )?contributors|title page|half[- ]title|copyright|cover|dedication|series page)$/i;
function chapters(seed, works) {
  return works
    .filter((work) => work.doi !== seed.doi && !BOOK_MATTER.test(work.title.trim()))
    .map((work) =>
      toSuggestion(work, {
        thread: 'same-volume',
        reason: `Another chapter in ${seed.container || 'this book'}`,
        strength: 1 / (1 + distance(seed, work)),
      }),
    );
}

/** @type {import('./explore-engine.js').Provider} */
export const sameIssue = {
  id: 'same-issue',
  group: 'closest',
  label: (count, seed) =>
    `More from ${seed.container || 'this journal'}, volume ${seed.volume} (${count})`,
  applies: (seed) =>
    seed.type === 'journal-article' &&
    Boolean(seed.year && seed.volume && (seed.issn.length || seed.container)),
  strategies: [
    {
      id: 'issn',
      async run(seed, ctx) {
        // An ISSN comes from a depositor, so it must look like one before it goes into a filter.
        const issn = seed.issn.find((value) => /^\d{4}-?\d{3}[\dXx]$/.test(value));
        if (!issn || !ctx.take()) return [];
        const { works } = await getWorksByFilter(
          `issn:${issn},from-pub-date:${seed.year},until-pub-date:${seed.year}`,
          { ...requestOptions(ctx), rows: 100, select: SELECT },
        );
        return neighbours(seed, works);
      },
    },
    {
      id: 'container',
      async run(seed, ctx) {
        if (!seed.container || !ctx.take()) return [];
        const { works } = await getWorksByFilter(
          `from-pub-date:${seed.year},until-pub-date:${seed.year}`,
          {
            ...requestOptions(ctx),
            rows: 100,
            select: SELECT,
            query: { 'query.container-title': seed.container },
          },
        );
        // The query is fuzzy: it also returns other institutions' records.
        const same = (work) =>
          work.container.trim().toLowerCase() === seed.container.trim().toLowerCase();
        return neighbours(seed, works.filter(same));
      },
    },
  ],
};
function neighbours(seed, works) {
  const issueNumber = (issue) => (/^\d+$/.test(issue) ? Number(issue) : null);
  const here = issueNumber(seed.issue);
  const sameVolumeWorks = works.filter(
    (work) => work.doi !== seed.doi && work.volume === seed.volume,
  );
  // Works whose pages can be compared with ours sit closer than works placed only by date, and a
  // neighbouring issue always sits behind the issue itself.
  const rank = (work, reason, base) => {
    const comparable = startPage(seed.pages) !== null && startPage(work.pages) !== null;
    return toSuggestion(work, {
      thread: 'same-issue',
      reason,
      strength: base + (comparable ? 1 : 0) + 1 / (1 + distance(seed, work)),
    });
  };
  const sameIssueWorks = sameVolumeWorks
    .filter((work) => !seed.issue || work.issue === seed.issue)
    .map((work) =>
      rank(
        work,
        `Same ${seed.issue ? 'issue' : 'volume'} of ${seed.container || 'this journal'}`,
        3,
      ),
    )
    .sort((a, b) => b.strength - a.strength);
  if (sameIssueWorks.length >= 3 || here === null) return sameIssueWorks.slice(0, 20);
  const near = sameVolumeWorks
    .filter((work) => {
      const there = issueNumber(work.issue);
      return there !== null && Math.abs(there - here) === 1;
    })
    .map((work) => rank(work, `Neighbouring issue of ${seed.container || 'this journal'}`, 0))
    .sort((a, b) => b.strength - a.strength);
  return [...sameIssueWorks, ...near].slice(0, 20);
}

const peopleOf = (seed) =>
  [
    ...seed.authors.slice(0, 3).map((person) => ({ person, role: 'author' })),
    ...seed.editors.slice(0, 2).map((person) => ({ person, role: 'editor' })),
  ].filter(({ person }) => person.orcid || (person.given && person.family));

/** @type {import('./explore-engine.js').Provider} */
export const samePeople = {
  id: 'same-people',
  group: 'people',
  mode: 'merge',
  label: (count) => `Also by the same author or editor (${count})`,
  applies: (seed) => peopleOf(seed).length > 0,
  strategies: [
    {
      id: 'orcid',
      async run(seed, ctx) {
        const people = peopleOf(seed).filter(({ person }) => person.orcid);
        return settleAll(people, ctx, async ({ person }) => {
          const iD = person.orcid.replace(ORCID_PREFIX, '');
          const { works } = await getWorksByFilter(`orcid:${iD}`, {
            ...requestOptions(ctx),
            rows: 10,
            sort: 'published',
            order: 'desc',
            select: SELECT,
          });
          return works
            .filter((work) => work.doi !== seed.doi)
            .map((work) =>
              toSuggestion(work, {
                thread: 'same-people',
                reason: `Also by ${person.name}`,
                strength: 2,
                detail: ['Matched by ORCID iD.'],
              }),
            );
        });
      },
    },
    {
      id: 'name',
      async run(seed, ctx) {
        const people = peopleOf(seed).filter(({ person }) => !person.orcid);
        return settleAll(people, ctx, async ({ person, role }) => {
          const { works } = await getWorksByFilter('', {
            ...requestOptions(ctx),
            rows: 10,
            select: SELECT,
            query: {
              [role === 'editor' ? 'query.editor' : 'query.author']:
                `${person.given} ${person.family}`,
            },
          });
          const family = person.family.toLowerCase();
          const initial = person.given[0].toLowerCase();
          const same = (other) =>
            other.family.toLowerCase() === family && other.given.toLowerCase().startsWith(initial);
          return works
            .filter((work) => work.doi !== seed.doi)
            .filter((work) => (role === 'editor' ? work.editors : work.authors).some(same))
            .map((work) =>
              toSuggestion(work, {
                thread: 'same-people',
                reason: `Also by ${person.name}, matched by name only`,
                strength: 1,
                weak: true,
                detail: ['May include other people with this name.'],
              }),
            );
        });
      },
    },
  ],
};
// Runs one lookup per person: one failing does not lose the others; all failing is a failure.
async function settleAll(people, ctx, lookup) {
  const found = [];
  let failures = 0;
  let attempts = 0;
  let lastError;
  for (const entry of people) {
    if (!ctx.take()) break;
    attempts++;
    try {
      found.push(...(await lookup(entry)));
    } catch (error) {
      failures++;
      lastError = error;
    }
  }
  if (attempts && failures === attempts) throw lastError;
  return found;
}

const sourceDOIs = (seed) => [
  ...new Set(seed.references.map((reference) => normalizeDOI(reference?.DOI)).filter(Boolean)),
];
function referenceText(seed, doi) {
  const reference = seed.references.find((entry) => normalizeDOI(entry?.DOI) === doi);
  return (
    plainText(reference?.unstructured) ||
    [
      plainText(reference?.author),
      plainText(reference?.['article-title']),
      plainText(String(reference?.year || '')),
    ]
      .filter(Boolean)
      .join('. ') ||
    doi
  );
}

/** @type {import('./explore-engine.js').Provider} */
export const sameSources = {
  id: 'same-sources',
  group: 'ground',
  label: (count) => `Built on the same sources (${count})`,
  applies: (seed) => sourceDOIs(seed).length >= 3,
  strategies: [
    {
      id: 'coupling',
      async run(seed, ctx) {
        const options = requestOptions(ctx);
        const refs = sourceDOIs(seed).slice(0, 10);
        const counts = new Map();
        const failed = { counts: 0, lists: 0 };
        let asked = 0;
        let lastError;
        await mapLimit(refs, 3, async (doi) => {
          if (!ctx.take()) return;
          asked++;
          try {
            counts.set(doi, await getCitationCount(doi, options));
          } catch (error) {
            failed.counts++;
            lastError = error;
          }
        });
        if (asked && failed.counts === asked) throw lastError;
        // A source cited only by this record connects to nothing; a very famous one says nothing.
        const usable = refs.filter((doi) => counts.get(doi) >= 2 && counts.get(doi) <= MOST_CITED);
        const citedBy = new Map();
        let listsAsked = 0;
        await mapLimit(usable, 3, async (doi) => {
          if (!ctx.take()) return;
          listsAsked++;
          try {
            const { dois } = await getCitingDOIs(doi, options);
            for (const citer of dois)
              if (citer !== seed.doi) citedBy.set(citer, [...(citedBy.get(citer) || []), doi]);
          } catch (error) {
            failed.lists++;
            lastError = error;
          }
        });
        if (listsAsked && failed.lists === listsAsked) throw lastError;
        const scored = [...citedBy.entries()]
          .filter(([, shared]) => shared.length >= 2)
          .map(([doi, shared]) => ({
            doi,
            shared,
            score: shared.reduce((sum, source) => sum + 1 / Math.log(2 + counts.get(source)), 0),
          }))
          .sort((a, b) => b.score - a.score)
          .slice(0, TOP);
        // Without the budget to fetch the records there is nothing a card could show.
        if (!scored.length || !ctx.take()) return [];
        const works = await getWorks(
          scored.map((entry) => entry.doi),
          options,
        );
        return scored
          .filter((entry) => works.has(entry.doi))
          .map((entry) =>
            toSuggestion(works.get(entry.doi), {
              thread: 'same-sources',
              reason: `Cites ${entry.shared.length} of the same sources`,
              strength: entry.score,
              detail: refs
                .filter((source) => entry.shared.includes(source))
                .map((source) => referenceText(seed, source)),
            }),
          );
      },
    },
  ],
};

/** @type {import('./explore-engine.js').Provider} */
export const readTogether = {
  id: 'read-together',
  group: 'ground',
  label: (count) => `Often cited together with this work (${count})`,
  applies: (seed) => typeof seed.citedBy === 'number' && seed.citedBy > 0,
  strategies: [
    {
      id: 'cocitation',
      async run(seed, ctx) {
        if (seed.citedBy > MOST_CITED || !ctx.take()) return [];
        const options = requestOptions(ctx);
        const { dois } = await getCitingDOIs(seed.doi, options);
        const citerDOIs = dois.slice(0, 8);
        if (!citerDOIs.length || !ctx.take()) return [];
        const citers = await getWorks(citerDOIs, options);
        const skip = new Set([seed.doi, ...citerDOIs]);
        const cited = new Map();
        for (const citer of citers.values())
          for (const doi of new Set(
            citer.references.map((reference) => normalizeDOI(reference?.DOI)),
          ))
            if (doi && !skip.has(doi)) cited.set(doi, [...(cited.get(doi) || []), citer]);
        const top = [...cited.entries()]
          .filter(([, by]) => by.length >= 2)
          .sort((a, b) => b[1].length - a[1].length)
          .slice(0, TOP);
        if (!top.length || !ctx.take()) return [];
        const works = await getWorks(
          top.map(([doi]) => doi),
          options,
        );
        return top
          .filter(([doi]) => works.has(doi))
          .map(([doi, by]) =>
            toSuggestion(works.get(doi), {
              thread: 'read-together',
              reason: `Cited together with this work by ${by.length} papers`,
              strength: by.length,
              detail: by.slice(0, 3).map((citer) => `Cited alongside this work in: ${citer.title}`),
            }),
          );
      },
    },
  ],
};

// Words that carry no topic, plus the ones the search already adds.
const STOPWORDS = new Set(
  'about their there these those which where while would could should between during through within toward towards under after before other another around among because being study studies egypt egyptian egyptians ancient context purpose analysis perspective perspectives aspect aspects approach approaches overview introduction review'.split(
    ' ',
  ),
);
export function titleTerms(title) {
  const words = [
    ...new Set(
      String(title)
        .toLowerCase()
        .match(/\p{L}{5,}/gu) || [],
    ),
  ].filter((word) => !STOPWORDS.has(word));
  return words.sort((a, b) => b.length - a.length).slice(0, 6);
}
const decade = (suggestion) => Math.floor((Number(suggestion.summary.year) || 0) / 10);
// Prefers a spread of decades over ten works from the same few years.
function spread(suggestions, limit = 10) {
  const picked = [];
  const seen = new Set();
  for (const suggestion of suggestions)
    if (!seen.has(decade(suggestion))) {
      seen.add(decade(suggestion));
      picked.push(suggestion);
    }
  for (const suggestion of suggestions) if (!picked.includes(suggestion)) picked.push(suggestion);
  return picked.slice(0, limit);
}

/** @type {import('./explore-engine.js').Provider} */
export const similarTerms = {
  id: 'similar-terms',
  group: 'further',
  label: (count) => `Titles that share terms (${count})`,
  applies: (seed) => seed.title !== 'Untitled publication' && titleTerms(seed.title).length > 0,
  strategies: [
    {
      id: 'terms',
      async run(seed, ctx) {
        const terms = titleTerms(seed.title);
        if (!ctx.take()) return [];
        const { works } = await searchBibliographic(terms.join(' '), {
          ...requestOptions(ctx),
          select: SELECT,
        });
        const scored = works
          .filter((work) => work.doi !== seed.doi)
          .map((work) => {
            const shared = terms.filter((term) => work.title.toLowerCase().includes(term));
            return toSuggestion(work, {
              thread: 'similar-terms',
              reason: `Titles share terms: ${shared.slice(0, 2).join(', ')}`,
              strength: shared.length,
            });
          })
          .filter((suggestion) => suggestion.strength >= Math.min(2, terms.length))
          .sort((a, b) => b.strength - a.strength);
        return spread(scored);
      },
    },
  ],
};

// A dataset is shown as a link out, never as a record Medjat holds, so it carries no work.
function datasetSuggestion(dataset, { thread, reason, strength }) {
  return {
    id: dataset.doi,
    doi: dataset.doi,
    source: 'datacite',
    work: null,
    summary: {
      title: dataset.title,
      creators: dataset.creators,
      year: dataset.year,
      venue: dataset.publisher,
      type: dataset.type,
    },
    thread,
    reason,
    detail: dataset.versions.length > 1 ? [`${dataset.versions.length} versions registered`] : [],
    alsoBecause: [],
    strength,
    via: '',
  };
}
const dataOptions = (ctx) => ({ signal: ctx.signal, fetcher: ctx.fetcher, fresh: ctx.fresh });

/** @type {import('./explore-engine.js').Provider} */
export const linkedData = {
  id: 'linked-data',
  group: 'closest',
  mode: 'merge',
  label: (count) => `Datasets linked by their depositors (${count})`,
  applies: (seed) => Boolean(seed.doi),
  strategies: ['bare', 'url'].map((form) => ({
    id: form,
    async run(seed, ctx) {
      if (!ctx.take()) return [];
      const found = await getLinkedDatasets(seed.doi, { ...dataOptions(ctx), form });
      return found.map((dataset) =>
        datasetSuggestion(dataset, {
          thread: 'linked-data',
          reason: `${dataset.type} linked by its depositor: ${relationLabel(dataset.relationType)}`,
          strength: 3,
        }),
      );
    },
  })),
};

/** @type {import('./explore-engine.js').Provider} */
export const authorData = {
  id: 'author-data',
  group: 'people',
  label: (count) => `Datasets by the same author (${count})`,
  applies: (seed) => seed.authors.some((person) => person.orcid),
  strategies: [
    {
      id: 'orcid',
      async run(seed, ctx) {
        const people = seed.authors
          .filter((person) => person.orcid)
          .slice(0, 3)
          .map((person) => ({ person }));
        return settleAll(people, ctx, async ({ person }) =>
          (await getAuthorDatasets(person.orcid, dataOptions(ctx)))
            .filter((dataset) => dataset.doi !== seed.doi)
            .map((dataset) =>
              datasetSuggestion(dataset, {
                thread: 'author-data',
                reason: `${dataset.type} by ${person.name} (same ORCID iD)`,
                strength: 1,
              }),
            ),
        );
      },
    },
  ],
};

/** Every provider, closest first. */
export const DEFAULT_PROVIDERS = [
  linkedData,
  sameVolume,
  sameIssue,
  samePeople,
  authorData,
  sameSources,
  readTogether,
  similarTerms,
];
