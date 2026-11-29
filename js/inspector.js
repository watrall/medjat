import {
  authorLine,
  displayTitle,
  doiURL,
  normalizeDOI,
  normalizeWork,
  licenseRows,
  openAccess,
  participationReportURL,
  plainText,
} from './data.js';
import {
  BOOK_CHAPTER_LIMIT,
  CITATION_STYLES,
  findCitationMatches,
  getBookChapters,
  getCitation,
  getWork,
  getWorks,
  RELATED_LIMIT,
} from './crossref.js';
import { getCitingDOIs } from './opencitations.js';
import { assemble, selectBand } from './explore-select.js';
import {
  exploreBadge,
  exploreBand,
  exploreCardKey,
  exploreLabel,
  explorePanel,
  FIRST_SHOWN,
} from './explore-view.js';
import { citationLine, nameSeparator } from './citation-line.js';
import { el, icon, externalLink, emptyState, helpLink, notify, nameWithOrcid } from './dom.js';
import { downloadText } from './download.js';
import { createCover } from './covers.js';
import { loadGazetteer, placesForWork } from './place-data.js';
import { createNotesForm } from './notes-form.js';
import {
  noticeLabel,
  reportableUpdates,
  sourceLabel,
  updateLabel,
  updateSeverity,
} from './updates.js';

const CITED_BY_NOTE =
  'Crossref counts only citations from works whose publishers supplied reference lists, so the count is a minimum. It gives only a count, not the citations themselves, so they are looked up in OpenCitations.';
const RELATION_LABELS = {
  'is-part-of': 'Part of',
  'has-part': 'Has part',
  'is-preprint-of': 'Preprint of',
  'has-preprint': 'Has preprint',
  'is-version-of': 'Version of',
  'has-version': 'Has version',
  'is-supplement-to': 'Supplement to',
  'is-supplemented-by': 'Supplemented by',
  'is-review-of': 'Review of',
  'is-reviewed-by': 'Reviewed by',
  'is-same-as': 'Same as',
};
const BASE_TABS = [
  ['overview', 'Overview'],
  ['connections', 'Connections'],
  ['cite', 'Cite'],
];
// Suggestions found for a record, kept for five minutes so stepping back is instant.
const EXPLORE_TTL = 5 * 60 * 1000;
const exploreCache = new Map();
let inspectorInstances = 0;

export function createInspector(
  root,
  {
    onClose,
    onSave,
    getAnnotation,
    onAnnotate,
    onPlace,
    onChange = () => {},
    onNavigate = () => {},
    isSaved = () => false,
    getUpdates = (record) => record.updates,
    savedLabel = 'Saved to collection',
    suggest = null,
  } = {},
) {
  const citationStyleId = `citationStyle-${++inspectorInstances}`;
  let work = null,
    tab = 'overview',
    style = 'apa',
    generation = 0,
    citation = '',
    citationError = '',
    citationLoading = false;
  const matches = new Map();
  let chapters = null,
    chaptersOpen = false,
    related = null,
    citers = null,
    citersAbort = null;
  let book = null;
  let bookElement = null;
  // Suggestions are opt-in: a viewer without `suggest` (the Places viewer) has no band, no tab
  // and makes no requests.
  let exploreModel = null,
    exploreAbort = null;
  const exploreSaving = new Set();
  const tabList = () =>
    suggest ? [...BASE_TABS.slice(0, 2), ['explore', 'Suggestions'], BASE_TABS[2]] : BASE_TABS;
  let trail = [],
    referenceLimit = 20,
    followError = '',
    following = false;
  let sites = [],
    sitesRequested = false,
    focusAfterSites = null;
  function loadSites() {
    if (!onPlace || sitesRequested) return;
    sitesRequested = true;
    loadGazetteer()
      .then((data) => {
        sites = data.sites;
        if (!work) return;
        render();
        if (focusAfterSites)
          root
            .querySelector(`[data-focus-key="${CSS.escape(focusAfterSites)}"]`)
            ?.focus({ preventScroll: true });
        focusAfterSites = null;
      })
      .catch(() => {});
  }

  function readingPosition() {
    return {
      raw: work?.raw,
      tab,
      style,
      referenceLimit,
      citation,
      scrollTop: root.scrollTop,
      pageScroll: window.scrollY,
      focusKey: root.contains(document.activeElement)
        ? document.activeElement?.dataset.focusKey
        : null,
    };
  }
  function show(
    next,
    { fromReference = false, reading = null, silent = false, restorePage = true } = {},
  ) {
    generation++;
    work = next;
    tab = tabList().some(([id]) => id === reading?.tab) ? reading.tab : 'overview';
    style = CITATION_STYLES.some(([key]) => key === reading?.style) ? reading.style : style;
    referenceLimit = Math.max(
      20,
      Math.min(Number(reading?.referenceLimit) || 20, next?.references.length || 20),
    );
    citation = typeof reading?.citation === 'string' ? reading.citation : '';
    citationError = '';
    citationLoading = false;
    followError = '';
    following = false;
    matches.clear();
    chapters = null;
    chaptersOpen = false;
    related = null;
    citers = null;
    citersAbort?.abort();
    citersAbort = new AbortController();
    exploreAbort?.abort();
    exploreAbort = new AbortController();
    visibilityWatcher?.disconnect();
    visibilityWatcher = null;
    exploreModel = work && suggest ? newExploreModel(work) : null;
    exploreAnnouncement = '';
    book = work?.type === 'book-chapter' && work.partOf ? { loading: true } : null;
    if (!fromReference) trail = [];
    render();
    if (work) loadCiters();
    if (work && suggest) startWhenVisible();
    if (book) loadBook();
    focusAfterSites =
      restorePage && reading?.focusKey?.startsWith('place-') ? reading.focusKey : null;
    if (reading) {
      const target =
        reading.focusKey &&
        root.querySelector(`[data-focus-key="${CSS.escape(reading.focusKey)}"]`);
      if (restorePage)
        (target || root.querySelector('.detail-title'))?.focus({ preventScroll: true });
      root.scrollTop = Number(reading.scrollTop) || 0;
      if (restorePage) window.scrollTo({ top: Number(reading.pageScroll) || 0 });
    } else if (fromReference) {
      root.scrollTop = 0;
      root.querySelector('.detail-title')?.focus({ preventScroll: true });
      notify(`Opened referenced publication: ${next.title}`);
    }
    if (tab === 'cite' && !citation) loadCitation();
    if (fromReference && !silent) onNavigate();
  }
  function actionButton(savedWork) {
    return el(
      'button',
      {
        class: 'button button-primary',
        'data-focus-key': 'save',
        'aria-pressed': String(isSaved(savedWork.id)),
        onclick: () => onSave?.(savedWork),
      },
      icon(isSaved(savedWork.id) ? 'bookmark-check' : 'bookmark'),
      isSaved(savedWork.id) ? savedLabel : 'Save to collection',
    );
  }
  function render() {
    const focusKey = root.contains(document.activeElement)
      ? document.activeElement?.dataset.focusKey
      : null;
    const top = el(
      'div',
      { class: 'inspector-top' },
      el('span', { class: 'inspector-kicker' }, 'Publication details'),
      el(
        'button',
        {
          class: 'inspector-close',
          'aria-label': 'Back to publications',
          onclick: () => {
            // Nothing may keep asking for suggestions behind the results list.
            exploreAbort?.abort();
            if (exploreModel?.status === 'loading') exploreModel.status = 'interrupted';
            onClose?.();
          },
        },
        icon('arrow-left'),
        el('span', {}, 'Back to publications'),
      ),
    );
    root.replaceChildren(top);
    if (!work) {
      root.append(
        emptyState(
          'A closer look.',
          'Choose a publication to see its details, follow references, or save it to your collection.',
          'book-open',
        ),
      );
      return;
    }
    const access = openAccess(work);
    const kind = [work.typeLabel, work.container && work.publisher].filter(Boolean).join(', ');
    if (trail.length)
      root.append(
        el(
          'button',
          {
            class: 'text-button',
            onclick: () => {
              const previous = trail.pop();
              show(normalizeWork(previous.raw), { fromReference: true, reading: previous });
            },
          },
          icon('arrow-left'),
          'Back to previous publication',
        ),
      );
    const tabs = el('div', {
      class: 'inspector-tabs',
      role: 'tablist',
      'aria-label': 'Publication detail views',
    });
    const choose = (id, { focus = false } = {}) => {
      tab = id;
      render();
      if (focus) root.querySelector(`[data-focus-key="tab-${id}"]`)?.focus({ preventScroll: true });
      if (id === 'cite' && !citation) loadCitation();
    };
    const arrow = { ArrowRight: 1, ArrowLeft: -1 };
    for (const [index, [id, label]] of tabList().entries())
      tabs.append(
        el(
          'button',
          {
            class: 'inspector-tab',
            role: 'tab',
            id: `${citationStyleId}-tab-${id}`,
            'aria-controls': `${citationStyleId}-panel`,
            'data-focus-key': `tab-${id}`,
            'aria-label':
              id === 'connections'
                ? connectionLabel()
                : id === 'explore'
                  ? exploreLabel(exploreModel)
                  : label,
            'aria-selected': String(tab === id),
            tabindex: tab === id ? '0' : '-1',
            onclick: () => choose(id),
            onkeydown: (event) => {
              const target =
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? tabList().length - 1
                    : event.key in arrow
                      ? (index + arrow[event.key] + tabList().length) % tabList().length
                      : -1;
              if (target < 0) return;
              event.preventDefault();
              choose(tabList()[target][0], { focus: true });
            },
          },
          label,
          id === 'connections' && connectionBadge(),
          id === 'explore' && exploreBadge(exploreModel),
        ),
      );
    root.append(
      tabs,
      el('h2', { class: 'detail-title', tabindex: '-1' }, displayTitle(work.title)),
    );
    root.append(
      el(
        'div',
        { class: 'detail-authors' },
        work.authors.length
          ? work.authors.flatMap((author, index) => [
              nameSeparator(index, work.authors.length),
              el('span', {}, nameWithOrcid(author)),
            ])
          : work.editors.length
            ? [
                el(
                  'span',
                  { class: 'detail-role' },
                  work.editors.length > 1 ? 'Editors: ' : 'Editor: ',
                ),
                ...work.editors.flatMap((editor, index) => [
                  nameSeparator(index, work.editors.length),
                  el('span', {}, nameWithOrcid(editor)),
                ]),
              ]
            : 'Authors not supplied',
      ),
    );
    root.append(
      ...[
        el('p', { class: 'detail-meta' }, citationLine(work, { skip: ['authors'] })),
        el('p', { class: 'detail-kind' }, kind),
        access &&
          el(
            'p',
            { class: 'detail-open' },
            el(
              'span',
              { class: 'metadata-badge badge-open' },
              icon('book-open-text'),
              'Open access',
            ),
            externalLink(access.label, access.url),
          ),
        work.citedBy !== null &&
          el(
            'details',
            { class: 'detail-cited' },
            el(
              'summary',
              {},
              icon('quote'),
              `Cited by ${work.citedBy.toLocaleString()} in Crossref`,
            ),
            el('p', {}, CITED_BY_NOTE, ' ', helpLink('limits:citations')),
            work.citedBy > 0 &&
              el(
                'button',
                {
                  class: 'text-button',
                  onclick: () => {
                    tab = 'connections';
                    render();
                    root
                      .querySelector('[data-focus-key="tab-connections"]')
                      ?.focus({ preventScroll: true });
                  },
                },
                'See the citations',
              ),
          ),
      ].filter(Boolean),
    );
    const banner = updateBanner();
    if (banner) root.append(banner);
    const content = el('div', {
      id: `${citationStyleId}-panel`,
      role: 'tabpanel',
      'aria-labelledby': `${citationStyleId}-tab-${tab}`,
    });
    if (tab === 'overview') overview(content);
    else if (tab === 'connections') connections(content);
    else if (tab === 'explore' && exploreModel)
      content.append(explorePanel(exploreModel, exploreHandlers()));
    else cite(content);
    const actions = el('div', { class: 'detail-actions' });
    if (onSave) actions.append(actionButton(work));
    actions.append(
      externalLink([icon('external-link'), 'Open publication'], doiURL(work.doi), {
        class: 'button',
      }),
    );
    root.append(
      actions,
      ...(exploreModel ? [exploreBand(exploreModel, exploreHandlers())] : []).filter(Boolean),
      ...(suggest
        ? [
            el(
              'p',
              { class: 'sr-only', role: 'status', 'data-explore-status': '' },
              exploreAnnouncement,
            ),
          ]
        : []),
      content,
      el(
        'p',
        { class: 'detail-provenance' },
        'Metadata from Crossref, supplied by the publisher. Identifiers and relationships appear only when the publisher provided them.',
      ),
    );
    if (focusKey)
      root
        .querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`)
        ?.focus({ preventScroll: true });
    onChange();
  }
  function section(title, ...children) {
    return el('section', { class: 'detail-section' }, el('h3', {}, title), ...children);
  }
  function bookSection() {
    const info = book?.work;
    const others = chapters?.works?.filter((chapter) => chapter.id !== work.id);
    bookElement = section(
      'Part of a book',
      el(
        'p',
        { class: 'book-title' },
        info
          ? displayTitle(info.title)
          : work.container || 'This chapter belongs to a containing book.',
      ),
      info && el('p', { class: 'book-citation' }, citationLine(info)),
      book?.loading &&
        el('p', { role: 'status', class: 'scope-note' }, 'Loading the book’s details…'),
      book?.error && el('p', { class: 'scope-note' }, 'The book’s details could not be loaded.'),
      el(
        'div',
        { class: 'book-actions' },
        el(
          'button',
          {
            class: 'button',
            'data-focus-key': 'book',
            disabled: following,
            onclick: () => follow(work.partOf),
          },
          icon('book-open'),
          'View the book',
        ),
        el(
          'button',
          {
            class: 'button',
            'data-focus-key': 'chapters',
            'aria-expanded': String(chaptersOpen),
            'aria-controls': 'book-chapters',
            disabled: chapters?.loading,
            onclick: toggleChapters,
          },
          others ? `Other chapters (${others.length})` : 'Other chapters',
          icon('chevron-down'),
        ),
      ),
      chapterPanel(others),
    );
    return bookElement;
  }
  function toggleChapters() {
    if (chapters?.works || chapters?.loading) {
      chaptersOpen = !chaptersOpen;
      render();
    } else {
      chaptersOpen = true;
      findChapters();
    }
  }
  // Replaces only the book section, so a note being typed in the same panel is not lost.
  async function loadBook() {
    const id = generation;
    try {
      book = { work: await getWork(work.partOf) };
    } catch {
      book = { error: true };
    }
    if (id !== generation || !bookElement?.isConnected) return;
    const stale = bookElement;
    stale.replaceWith(bookSection());
  }
  async function findChapters() {
    const id = generation;
    chapters = { loading: true };
    render();
    try {
      chapters = await getBookChapters(work.partOfID);
    } catch (error) {
      chapters = { error: error.message };
    }
    if (id === generation) render();
  }
  function chapterPanel(others) {
    return el(
      'div',
      { id: 'book-chapters', class: 'book-chapters', hidden: !chaptersOpen },
      chapters?.loading && el('p', { role: 'status', class: 'scope-note' }, 'Searching Crossref…'),
      chapters?.error && el('p', { role: 'alert', class: 'scope-note' }, chapters.error),
      others?.length === 0 &&
        el(
          'p',
          { class: 'scope-note', role: 'status' },
          'Crossref lists no other chapters of this book.',
        ),
      others?.length > 0 && chapterList(others),
    );
  }
  function chapterList(others) {
    return el(
      'div',
      {},
      chapters.total > BOOK_CHAPTER_LIMIT &&
        el(
          'p',
          { class: 'scope-note', role: 'status' },
          `Showing the first ${BOOK_CHAPTER_LIMIT} of ${chapters.total.toLocaleString()} chapters Crossref lists.`,
        ),
      el(
        'ul',
        { class: 'chapter-list' },
        others.map((chapter, index) =>
          el(
            'li',
            {},
            el(
              'button',
              {
                class: 'record-title',
                'data-focus-key': `chapter-${index}`,
                disabled: following,
                onclick: () => follow(chapter.doi),
              },
              displayTitle(chapter.title),
            ),
            el(
              'p',
              { class: 'record-citation' },
              citationLine(chapter, { skip: ['year', 'source'] }),
            ),
          ),
        ),
      ),
    );
  }
  function overview(container) {
    loadSites();
    const mentions = onPlace ? placesForWork(work, sites) : [];
    if (mentions.length) {
      const links = (matches) =>
        el(
          'ul',
          { class: 'place-mention-links' },
          matches.map(({ place, evidence }) =>
            el(
              'li',
              {},
              el(
                'button',
                {
                  class: 'place-link',
                  'data-focus-key': `place-${place.id}`,
                  'aria-label': `Explore ${place.name} in Places`,
                  onclick: () => onPlace(place, work),
                },
                icon('map-pin'),
                place.name,
                evidence.alias.toLowerCase() !== place.name.toLowerCase() &&
                  el(
                    'span',
                    {
                      class: 'place-mention-field',
                      title: `Matched “${evidence.alias}” in the ${evidence.field}`,
                    },
                    `as “${evidence.alias}”`,
                  ),
              ),
            ),
          ),
        );
      const shared = mentions.filter(({ place }) => place.shared).map(({ place }) => place.name);
      const block = section(
        'Places mentioned',
        links(mentions.slice(0, 5)),
        el(
          'p',
          { class: 'scope-note' },
          'Names in the title or abstract match place records in ',
          externalLink('Pleiades', 'https://pleiades.stoa.org/'),
          '. Open a place to see the context and explore related Crossref publications.',
        ),
        shared.length > 0 &&
          el(
            'p',
            { class: 'scope-note' },
            `${shared.join(', ')}: this name is also used for places outside Egypt, so confirm that the publication concerns the Egyptian site.`,
          ),
      );
      if (mentions.length > 5)
        block.append(
          el(
            'details',
            {},
            el('summary', {}, `More places (${mentions.length - 5})`),
            links(mentions.slice(5)),
          ),
        );
      container.append(block);
    }
    if (work.type === 'book-chapter' && work.partOf) container.append(bookSection());
    if (getAnnotation && isSaved(work.id))
      container.append(
        section(
          'Your notes',
          createNotesForm(`${citationStyleId}-notes`, getAnnotation(work.id), (value) =>
            onAnnotate(work.id, value),
          ),
        ),
      );
    const cover = createCover(work);
    if (cover) container.append(cover);
    container.append(
      section(
        'Abstract',
        el(
          'p',
          { class: 'abstract-text' },
          work.abstract || 'No abstract available. Open the publication for more information.',
        ),
      ),
    );
    const fields = [
      ['DOI', externalLink(`https://doi.org/${work.doi}`, doiURL(work.doi))],
      ['Type', work.typeLabel],
      ['Published', work.year || 'Date not supplied'],
      [
        'Publisher',
        [
          work.publisher || 'Not supplied',
          participationReportURL(work) && [
            ' · ',
            externalLink('Participation Report', participationReportURL(work), {
              'aria-label': `Crossref Participation Report for ${work.publisher || 'this member'}`,
            }),
          ],
        ],
      ],
    ];
    if (work.volume) fields.push(['Volume', work.volume]);
    if (work.issue) fields.push(['Issue', work.issue]);
    if (work.pages) fields.push(['Pages', work.pages]);
    const dl = el('dl', { class: 'metadata-list' });
    for (const [key, value] of fields) dl.append(el('dt', {}, key), el('dd', {}, value));
    container.append(section('Publication record', dl));
    const affiliations = [...new Set(work.authors.flatMap((a) => a.affiliations))];
    if (affiliations.length)
      container.append(section('Author affiliations', el('p', {}, affiliations.join('; '))));
    if (work.funders.length)
      container.append(
        section(
          'Funding supplied',
          el(
            'p',
            {},
            work.funders
              .map((f) =>
                [plainText(f.name), Array.isArray(f.award) ? f.award.map(plainText).join(', ') : '']
                  .filter(Boolean)
                  .join(' · '),
              )
              .filter(Boolean)
              .join('; '),
          ),
        ),
      );
    const access = openAccess(work);
    const licenses = licenseRows(work);
    if (licenses.length)
      container.append(
        section(
          'License of this publication',
          el(
            'ul',
            { class: 'license-list' },
            licenses.map((license) =>
              el(
                'li',
                {},
                externalLink(license.label, license.url),
                license.detail && el('span', { class: 'license-detail' }, `, ${license.detail}`),
              ),
            ),
          ),
          access &&
            el(
              'p',
              { class: 'scope-note' },
              `Open access under ${access.label}. The status comes from the license the publisher declared to Crossref.`,
            ),
          el(
            'p',
            { class: 'scope-note' },
            'This is the license of the publication itself. The metadata in this record comes from Crossref, which makes all its metadata open for reuse without restriction.',
          ),
        ),
      );
    container.append(
      section(
        'Reuse this record',
        el(
          'button',
          {
            class: 'text-button',
            onclick: () =>
              downloadText(JSON.stringify(work.raw, null, 2), {
                type: 'application/json',
                filename: 'crossref-record.json',
              }),
          },
          icon('download'),
          'Download source metadata',
        ),
      ),
    );
  }
  async function follow(doi) {
    const origin = readingPosition();
    following = true;
    followError = '';
    render();
    const id = ++generation;
    try {
      const next = await getWork(doi);
      if (id !== generation) return;
      trail.push(origin);
      show(next, { fromReference: true });
    } catch (error) {
      if (id !== generation) return;
      following = false;
      followError = error.message;
      render();
      root
        .querySelector(`[data-focus-key="${CSS.escape(origin.focusKey || '')}"]`)
        ?.focus({ preventScroll: true });
    }
  }
  function updateBanner() {
    const updates = reportableUpdates(getUpdates(work));
    if (!updates.length && !work.updateTo.length) return null;
    const serious = updates.some((update) => updateSeverity(update.type) === 'serious');
    const when = (date) =>
      Number.isNaN(Date.parse(date))
        ? ''
        : `, ${new Date(date).toLocaleDateString(undefined, { dateStyle: 'long', timeZone: 'UTC' })}`;
    const inspectButton = (doi, label, key) =>
      el(
        'button',
        {
          class: 'text-button',
          'data-focus-key': key,
          disabled: following,
          onclick: () => follow(doi),
        },
        label,
      );
    return el(
      'section',
      {
        class: `update-banner ${serious ? 'is-serious' : 'is-minor'}`,
        'aria-label': 'Update notices',
      },
      el(
        'p',
        { class: 'update-banner-title' },
        icon(serious ? 'circle-alert' : 'info'),
        updates.length ? updateLabel(updates[0]) : noticeLabel(work.updateTo[0]),
      ),
      el(
        'ul',
        {},
        updates.map((update, index) =>
          el(
            'li',
            {},
            `${updateLabel(update)}. Recorded by ${update.sources.map(sourceLabel).join(' and ') || 'a source Crossref does not name'}${when(update.date)}. `,
            inspectButton(update.doi, 'View the notice', `update-${index}`),
          ),
        ),
        work.updateTo.map((update, index) =>
          el(
            'li',
            {},
            `This record is a ${noticeLabel(update).toLowerCase()}. `,
            inspectButton(update.doi, 'View the publication it concerns', `notice-${index}`),
          ),
        ),
      ),
    );
  }
  function relationLabel(type) {
    if (RELATION_LABELS[type]) return RELATION_LABELS[type];
    const text = plainText(type.replaceAll('-', ' '));
    return text ? text[0].toUpperCase() + text.slice(1) : 'Related record';
  }
  // The book a chapter belongs to has its own section, so it is not listed a second time.
  function relationEntries() {
    const entries = [];
    for (const [type, values] of Object.entries(work.relations))
      for (const ref of Array.isArray(values) ? values : []) {
        const doi = normalizeDOI(ref?.id);
        const shownAsBook = type === 'is-part-of' && book && doi === work.partOf;
        if (doi && !shownAsBook) entries.push({ type, doi });
      }
    return entries;
  }
  async function loadRelated(entries) {
    if (related) return;
    const id = generation;
    related = { loading: true };
    try {
      related = { works: await getWorks(entries.map((entry) => entry.doi)) };
    } catch {
      related = { failed: true };
    }
    if (id === generation) render();
  }
  function relatedNote() {
    if (related?.loading) return 'Loading details…';
    return related?.failed
      ? 'Details could not be loaded.'
      : 'Details not available from Crossref.';
  }
  function relatedList(entries) {
    const shown = entries.slice(0, RELATED_LIMIT);
    return el(
      'div',
      {},
      entries.length > shown.length &&
        el(
          'p',
          { class: 'scope-note', role: 'status' },
          `Showing the first ${RELATED_LIMIT} of ${entries.length} related records.`,
        ),
      el(
        'ul',
        { class: 'related-list' },
        shown.map(({ type, doi }, index) => {
          const record = related?.works?.get(doi);
          return el(
            'li',
            {},
            el('p', { class: 'related-kind' }, relationLabel(type)),
            record
              ? [
                  el(
                    'button',
                    {
                      class: 'record-title',
                      'data-focus-key': `relation-${index}`,
                      disabled: following,
                      onclick: () => follow(doi),
                    },
                    displayTitle(record.title),
                  ),
                  el('p', { class: 'record-citation' }, citationLine(record, { doi: true })),
                ]
              : el(
                  'p',
                  { class: 'record-citation' },
                  externalLink(doi, doiURL(doi)),
                  ` ${relatedNote()}`,
                ),
          );
        }),
      ),
    );
  }
  async function findMatches(index, label) {
    const id = generation;
    matches.set(index, { loading: true });
    render();
    try {
      matches.set(index, { works: await findCitationMatches(label) });
    } catch (error) {
      matches.set(index, { error: error.message });
    }
    if (id === generation) render();
  }
  function matchBlock(index, label) {
    const found = matches.get(index);
    return el(
      'div',
      { class: 'reference-matches' },
      el(
        'button',
        {
          'data-focus-key': `reference-${index}`,
          disabled: found?.loading || following,
          onclick: () => findMatches(index, label),
        },
        found?.works ? 'Search Crossref again' : 'Find in Crossref',
      ),
      found?.loading && el('small', { role: 'status' }, 'Searching Crossref…'),
      found?.error && el('small', { role: 'alert' }, found.error),
      found?.works &&
        (found.works.length
          ? el(
              'div',
              {},
              el(
                'small',
                { role: 'status' },
                'Possible matches only. Check the title, authors and year before relying on one.',
              ),
              el(
                'ul',
                { class: 'reference-match-list' },
                found.works.map((candidate, position) =>
                  el(
                    'li',
                    {},
                    el(
                      'span',
                      {},
                      `${displayTitle(candidate.title)} · ${authorLine(candidate, 2)} · ${candidate.year || 'Date not supplied'}`,
                    ),
                    el(
                      'button',
                      {
                        'data-focus-key': `match-${index}-${position}`,
                        disabled: following,
                        onclick: () => follow(candidate.doi),
                      },
                      'View possible match',
                    ),
                  ),
                ),
              ),
            )
          : el('small', { role: 'status' }, 'Crossref returned no candidates for this citation.')),
    );
  }
  // Everything the Connections tab can list. Null until the citations have been looked up.
  // When that lookup failed the number is only what is known without it.
  function connectionCount() {
    if (!citers || citers.loading) return null;
    const known = work.references.length + relationEntries().length;
    if (citers.failed) return { count: known + (work.citedBy ?? 0), partial: true };
    return { count: known + Math.max(work.citedBy ?? 0, citers.dois.length), partial: false };
  }
  function connectionLabel() {
    const found = connectionCount();
    if (!found) return 'Connections, counting';
    const { count, partial } = found;
    if (partial)
      return count ? `Connections, at least ${count.toLocaleString()}` : 'Connections, unknown';
    return `Connections, ${count === 0 ? 'none' : count.toLocaleString()}`;
  }
  function connectionBadge() {
    const found = connectionCount();
    const empty = found && !found.partial && found.count === 0;
    const text = !found
      ? '…'
      : found.partial
        ? found.count
          ? `${found.count.toLocaleString()}+`
          : '?'
        : found.count.toLocaleString();
    return el(
      'span',
      {
        class: `tab-count${empty ? ' tab-count-empty' : ''}${found ? '' : ' is-loading'}`,
        'aria-hidden': 'true',
      },
      text,
    );
  }
  // The citations' DOIs load when a record opens so the tab can show a count. Their titles
  // load later, only if the tab is opened. Each lookup writes only to the state object it
  // started with, so a slow answer for one record can never change another's.
  async function loadCiters() {
    if (citers) return;
    const record = work,
      state = { loading: true };
    citers = state;
    let result;
    try {
      result = await getCitingDOIs(record.doi, { signal: citersAbort?.signal });
    } catch {
      result = { failed: true };
    }
    if (citers !== state) return;
    citers = result;
    if (tab === 'connections') render();
    else refreshConnectionBadge();
  }
  async function loadCiterDetails() {
    const state = citers;
    if (!state?.dois?.length || state.works || state.loadingDetails) return;
    state.loadingDetails = true;
    try {
      state.works = await getWorks(state.dois, { signal: citersAbort?.signal });
    } catch {
      state.works = new Map();
    }
    if (citers === state && tab === 'connections') render();
  }
  // Updates the badge in place, so a lookup finishing never moves focus.
  function refreshConnectionBadge() {
    const button = root.querySelector('[data-focus-key="tab-connections"]');
    if (!button) return;
    button.setAttribute('aria-label', connectionLabel());
    button.querySelector('.tab-count')?.replaceWith(connectionBadge());
  }
  // ---- Suggestions -------------------------------------------------------------------------
  const newExploreModel = (record) => ({
    seed: record,
    status: 'loading',
    byThread: new Map(),
    results: [],
    groups: [],
    band: [],
    total: 0,
    failed: [],
    showFurther: false,
    shown: new Map(),
  });
  // Everything the reader already has in front of them is left out of the suggestions.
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
  // Rebuilds what the screen shows from the results so far. Threads are kept in provider order so
  // headings never reshuffle as answers arrive, and the band keeps the cards it already shows:
  // later answers only fill empty places.
  function settleExplore(model) {
    const order = suggest?.order || [];
    const results = [...model.byThread.values()].sort(
      (a, b) => order.indexOf(a.id) - order.indexOf(b.id),
    );
    const { groups, total } = assemble(results, { exclude: alreadyHave(model.seed) });
    const present = new Map(
      groups
        .flatMap((group) => group.threads.flatMap((thread) => thread.suggestions))
        .map((suggestion) => [suggestion.id, suggestion]),
    );
    const kept = model.band.map((suggestion) => present.get(suggestion.id)).filter(Boolean);
    const fill = selectBand(groups, 3).filter((s) => !kept.some((k) => k.id === s.id));
    model.results = results;
    model.groups = groups;
    model.total = total;
    model.band = [...kept, ...fill].slice(0, 3);
    model.failed = results
      .filter((result) => result.status === 'failed' || result.status === 'timeout')
      .map((result) => result.id);
    // What is still being asked, for the "Checking …" line.
    model.pending =
      model.status === 'loading'
        ? (model.expected || suggest?.order || []).filter((id) => !model.byThread.has(id))
        : [];
  }
  // A search opens its first result without the reader choosing it, and on a phone that record is
  // hidden. Suggestions wait until the record can actually be seen.
  let visibilityWatcher = null;
  function startWhenVisible() {
    const model = exploreModel;
    if (root.getClientRects().length > 0 || typeof ResizeObserver === 'undefined')
      return loadExplore();
    model.status = 'waiting';
    visibilityWatcher = new ResizeObserver(() => {
      if (root.getClientRects().length === 0) return;
      visibilityWatcher.disconnect();
      visibilityWatcher = null;
      if (exploreModel === model) loadExplore();
    });
    visibilityWatcher.observe(root);
  }
  async function loadExplore(only = null) {
    const record = work;
    if (exploreAbort.signal.aborted) exploreAbort = new AbortController();
    if (!exploreModel || exploreModel.seed !== record) exploreModel = newExploreModel(record);
    const model = exploreModel;
    if (!only) {
      const cached = exploreCache.get(record.doi);
      const fresh = cached && Date.now() - cached.time < EXPLORE_TTL;
      if (cached && !fresh) exploreCache.delete(record.doi);
      Object.assign(model, newExploreModel(record));
      if (fresh) {
        model.byThread = new Map(cached.results.map((result) => [result.id, result]));
        model.status = 'done';
        settleExplore(model);
        refreshExplore();
        announceExplore();
        return;
      }
    }
    model.status = 'loading';
    model.expected = only;
    // A retried kind is pending again until it answers.
    for (const id of only || []) model.byThread.delete(id);
    settleExplore(model);
    refreshExplore();
    announceExplore('Looking for suggestions…');
    const signal = exploreAbort.signal;
    try {
      await suggest(record, {
        signal,
        only,
        onThread: (result) => {
          if (exploreModel !== model || model.status !== 'loading') return;
          model.byThread.set(result.id, result);
          settleExplore(model);
          refreshExplore();
        },
      });
    } catch {
      // Aborted when the reader moved on, or every provider failed; the model shows what it has.
    }
    if (exploreModel !== model || signal.aborted) return;
    model.status = 'done';
    settleExplore(model);
    if (!model.failed.length)
      exploreCache.set(record.doi, { time: Date.now(), results: model.results });
    refreshExplore();
    announceExplore();
  }
  // One live region that sits outside everything that is redrawn, so the count is announced once.
  function announceExplore(text = '') {
    if (!exploreModel) return;
    const { total } = exploreModel;
    exploreAnnouncement =
      text ||
      (total
        ? `${total.toLocaleString()} ${total === 1 ? 'suggestion' : 'suggestions'} found`
        : 'No suggestions found');
    const node = root.querySelector('[data-explore-status]');
    if (node) node.textContent = exploreAnnouncement;
  }
  // Where focus goes when the control that had it is replaced (for example after Show more).
  let exploreFocus = null;
  // The last thing the live region said, kept so a full redraw of the record does not blank it.
  let exploreAnnouncement = '';
  // Redraws only the suggestion parts, so typing in a note or reading elsewhere is never disturbed.
  function refreshExplore() {
    if (!exploreModel || !root.isConnected) return;
    const focusKey =
      exploreFocus ||
      (root.contains(document.activeElement) ? document.activeElement?.dataset.focusKey : null);
    exploreFocus = null;
    const handlers = exploreHandlers();
    const band = exploreBand(exploreModel, handlers);
    const old = root.querySelector('.explore-band');
    const oldNote =
      old?.classList.contains('is-working') && old.querySelector('.explore-working span');
    const newNote =
      band?.classList.contains('is-working') && band.querySelector('.explore-working span');
    if (oldNote && newNote) oldNote.textContent = newNote.textContent;
    else if (band) {
      if (old) old.replaceWith(band);
      else root.querySelector('[role="tabpanel"]')?.before(band);
    } else old?.remove();
    const button = root.querySelector('[data-focus-key="tab-explore"]');
    if (button) {
      button.setAttribute('aria-label', exploreLabel(exploreModel));
      button.querySelector('.tab-count')?.replaceWith(exploreBadge(exploreModel));
    }
    const panel = root.querySelector('[data-explore-panel]');
    if (panel && tab === 'explore') panel.replaceWith(explorePanel(exploreModel, handlers));
    if (focusKey)
      root
        .querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`)
        ?.focus({ preventScroll: true });
    onChange();
  }
  function exploreHandlers() {
    return {
      onOpen: (suggestion) => {
        if (!following) follow(suggestion.doi);
      },
      onSeeAll: () => {
        tab = 'explore';
        render();
        root.querySelector('[data-focus-key="tab-explore"]')?.focus({ preventScroll: true });
      },
      onMore: (id) => {
        const thread = exploreModel.groups.flatMap((g) => g.threads).find((t) => t.id === id);
        const next = thread?.suggestions[exploreModel.shown.get(id) ?? FIRST_SHOWN];
        exploreModel.shown.set(id, Infinity);
        if (next) exploreFocus = exploreCardKey(id, next);
        refreshExplore();
      },
      onFurther: () => {
        exploreModel.showFurther = true;
        const further = exploreModel.groups.find((g) => g.group === 'further')?.threads[0];
        if (further?.suggestions[0])
          exploreFocus = exploreCardKey(further.id, further.suggestions[0]);
        refreshExplore();
      },
      onRetry: () => {
        if (exploreModel.status === 'loading') return;
        loadExplore(exploreModel.status === 'interrupted' ? null : [...exploreModel.failed]);
      },
      isSaved: (id) => isSaved(id),
      isBusy: (id) => exploreSaving.has(id),
      onSave: onSave && saveSuggestion,
    };
  }
  // A suggestion arrives with a trimmed record, so saving fetches the complete one first.
  async function saveSuggestion(suggestion) {
    if (exploreSaving.has(suggestion.id)) return;
    if (isSaved(suggestion.id)) return onSave(suggestion.work);
    exploreSaving.add(suggestion.id);
    refreshExplore();
    try {
      onSave(await getWork(suggestion.doi));
    } catch (error) {
      notify(error.message);
    } finally {
      exploreSaving.delete(suggestion.id);
      refreshExplore();
    }
  }
  function citationCredit() {
    return el(
      'p',
      { class: 'source-credit' },
      'Citations provided by ',
      externalLink('OpenCitations', 'https://opencitations.net'),
      '.',
    );
  }
  function citedBySection() {
    const count = work.citedBy ?? 0;
    const title = work.citedBy === null ? 'Cited by' : `Cited by (${count.toLocaleString()})`;
    const note = el(
      'p',
      { class: 'citation-note' },
      CITED_BY_NOTE,
      ' ',
      helpLink('limits:citations'),
    );
    if (!citers || citers.loading)
      return section(title, el('p', { role: 'status' }, 'Looking up the citations…'), note);
    if (citers.failed)
      return section(
        title,
        el(
          'p',
          { role: 'status' },
          `${count ? `Crossref records ${count.toLocaleString()} citations, but the` : 'The'} list of citations could not be loaded. Try again later.`,
        ),
        el(
          'button',
          {
            class: 'text-button',
            onclick: () => {
              citers = null;
              render();
            },
          },
          'Retry',
        ),
        note,
      );
    if (!citers.dois.length)
      return section(
        title,
        el(
          'p',
          {},
          count
            ? `Crossref records ${count.toLocaleString()} citations, but OpenCitations does not list any citations for this record.`
            : 'No citations found.',
        ),
        citationCredit(),
        note,
      );
    const shown = citers.dois.slice(0, RELATED_LIMIT);
    return section(
      title,
      el(
        'p',
        { class: 'scope-note', role: 'status' },
        citers.dois.length > shown.length
          ? `Showing the ${RELATED_LIMIT} most recent of ${citers.dois.length} citations found in OpenCitations.`
          : `${citers.dois.length.toLocaleString()} ${citers.dois.length === 1 ? 'citation' : 'citations'} found in OpenCitations${citers.dois.length < count ? `. Crossref counts ${count.toLocaleString()}, but the rest could not be identified` : ''}.`,
      ),
      el(
        'ul',
        { class: 'related-list' },
        shown.map((doi, index) => {
          const record = citers.works?.get(doi);
          return el(
            'li',
            {},
            record
              ? [
                  el(
                    'button',
                    {
                      class: 'record-title',
                      'data-focus-key': `citer-${index}`,
                      disabled: following,
                      onclick: () => follow(doi),
                    },
                    displayTitle(record.title),
                  ),
                  el('p', { class: 'record-citation' }, citationLine(record, { doi: true })),
                ]
              : el(
                  'p',
                  { class: 'record-citation' },
                  externalLink(doi, doiURL(doi)),
                  citers.works ? ' Details not available from Crossref.' : ' Loading details…',
                ),
          );
        }),
      ),
      citationCredit(),
      note,
    );
  }
  function connections(container) {
    loadCiters().then(loadCiterDetails);
    container.append(citedBySection());
    if (following)
      container.append(
        el(
          'p',
          { class: 'citation-note', role: 'status' },
          'Retrieving the referenced publication…',
        ),
      );
    if (followError)
      container.append(
        el(
          'div',
          { class: 'notice notice-error', role: 'alert' },
          el('p', {}, followError, ' Use the DOI link to open its registration directly.'),
        ),
      );
    const refs = work.references;
    if (!refs.length)
      container.append(
        section(
          'References',
          el(
            'p',
            {},
            `${work.publisher || 'The publisher'} did not supply a reference list to Crossref for this work.`,
          ),
        ),
      );
    else {
      const list = el('ol', { class: 'reference-list' });
      for (const [index, ref] of refs.slice(0, referenceLimit).entries()) {
        const doi = normalizeDOI(ref.DOI);
        const deposited =
          plainText(ref.unstructured) ||
          [
            plainText(ref.author),
            plainText(ref['article-title']),
            plainText(ref['journal-title']),
            plainText(String(ref.year || '')),
          ]
            .filter(Boolean)
            .join('. ') ||
          doi ||
          'Reference details not supplied';
        // Some publishers deposit their own list numbers inside the citation text.
        const label = deposited.replace(new RegExp(`^\\s*\\[?${index + 1}[.)\\]]\\s+(?=\\S)`), '');
        const searchable = !doi && label.length > 15 && label !== 'Reference details not supplied';
        list.append(
          el(
            'li',
            {},
            el('p', {}, label),
            searchable && matchBlock(index, label),
            doi &&
              el(
                'div',
                {},
                el(
                  'button',
                  {
                    'data-focus-key': `reference-${index}`,
                    disabled: following,
                    onclick: () => follow(doi),
                  },
                  'View reference',
                ),
                el('small', {}, externalLink(`https://doi.org/${doi}`, doiURL(doi))),
              ),
          ),
        );
      }
      const block = section(`References (${refs.length})`, list);
      if (refs.length > referenceLimit)
        block.append(
          el(
            'button',
            {
              class: 'text-button',
              'data-focus-key': 'more-references',
              onclick: () => {
                const firstNew = referenceLimit;
                referenceLimit += 20;
                render();
                root
                  .querySelector(`[data-focus-key="reference-${firstNew}"]`)
                  ?.focus({ preventScroll: true });
              },
            },
            'Show 20 more references',
          ),
        );
      container.append(block);
    }
    const entries = relationEntries();
    if (entries.length) {
      loadRelated(entries);
      container.append(section('Related records', relatedList(entries)));
    } else
      container.append(
        section(
          'Related records',
          el(
            'p',
            {},
            `${work.publisher || 'The publisher'} did not supply any related records to Crossref for this work.`,
          ),
        ),
      );
    container.append(
      el(
        'p',
        { class: 'citation-note' },
        'Crossref only knows what publishers send it. Many publishers do not send reference lists or related records, so the connections shown here are often incomplete. That is a gap in the supplied data, not a sign that the work has no connections. ',
        helpLink('limits:citations'),
      ),
    );
  }
  async function loadCitation() {
    const id = ++generation;
    citationLoading = true;
    citationError = '';
    citation = '';
    render();
    try {
      const text = await getCitation(work.doi, style);
      if (id !== generation) return;
      citation = text;
    } catch (error) {
      if (id !== generation) return;
      citationError = error.message;
    } finally {
      if (id === generation) {
        citationLoading = false;
        render();
      }
    }
  }
  function cite(container) {
    const select = el('select', {
      id: citationStyleId,
      'data-focus-key': 'citation-style',
      onchange: (e) => {
        style = e.target.value;
        loadCitation();
      },
    });
    for (const [value, label] of CITATION_STYLES)
      select.append(el('option', { value, selected: value === style }, label));
    const block = section(
      'Formatted citation',
      el(
        'div',
        { class: 'citation-controls' },
        el('label', { for: citationStyleId }, 'Style'),
        select,
      ),
    );
    if (citationLoading)
      block.append(el('p', { role: 'status' }, 'Retrieving a formatted citation from Crossref…'));
    else if (citationError)
      block.append(
        el(
          'div',
          { class: 'notice notice-error' },
          el(
            'div',
            {},
            el('p', {}, citationError),
            el('button', { class: 'button', onclick: loadCitation }, 'Retry citation'),
          ),
        ),
      );
    else if (citation) {
      const text = el('textarea', { readonly: true, 'aria-label': 'Formatted citation' }, citation);
      block.append(
        text,
        el(
          'button',
          {
            class: 'text-button',
            onclick: async () => {
              try {
                if (!navigator.clipboard) throw new Error('Clipboard unavailable');
                await navigator.clipboard.writeText(citation);
                notify('Citation copied.');
              } catch {
                text.focus();
                text.select();
                notify('Citation selected. Use your device’s Copy command.');
              }
            },
          },
          icon('copy'),
          'Copy citation',
        ),
      );
    }
    block.append(
      el(
        'p',
        { class: 'citation-note' },
        'Formatted by Crossref using CSL styles. Check the citation against your required style and the publication itself.',
      ),
    );
    container.append(block);
  }
  return {
    show,
    refresh: render,
    getCurrentWork: () => work,
    capture: () => (work ? { current: readingPosition(), trail } : null),
    restore(snapshot, { restorePage = true } = {}) {
      const next = normalizeWork(snapshot.current.raw);
      trail = Array.isArray(snapshot.trail)
        ? snapshot.trail.filter((entry) => normalizeDOI(entry?.raw?.DOI))
        : [];
      show(next, { fromReference: true, reading: snapshot.current, silent: true, restorePage });
    },
  };
}
