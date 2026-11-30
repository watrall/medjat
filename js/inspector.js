import {
  authorLine,
  displayTitle,
  doiURL,
  fieldSearchURL,
  institutionsOf,
  normalizeDOI,
  normalizeWork,
  licenseRows,
  openAccess,
  participationReportURL,
  plainText,
  rorURL,
} from './data.js';
import {
  BOOK_CHAPTER_LIMIT,
  CITATION_STYLES,
  findCitationMatches,
  findGrant,
  getBookChapters,
  getCitation,
  getWork,
  getWorks,
  RELATED_LIMIT,
} from './crossref.js';
import { getCitingDOIs } from './opencitations.js';
import { createExplore } from './explore-state.js';
import { citationLine, nameSeparator } from './citation-line.js';
import {
  el,
  icon,
  externalLink,
  isPlainClick,
  outboundLink,
  emptyState,
  helpLink,
  notify,
  nameWithOrcid,
} from './dom.js';
import { downloadText } from './download.js';
import { createCover } from './covers.js';
import { coverageStrip } from './coverage-strip.js';
import { loadGazetteer, placesForWork } from './place-data.js';
import { createNotesForm } from './notes-form.js';
import {
  noticeLabel,
  reportableUpdates,
  sourceLabel,
  updateLabel,
  updateSeverity,
} from './updates.js';

const GRANT_LOOKUPS = 3;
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
let inspectorInstances = 0;

export function createInspector(
  root,
  {
    onClose,
    onSave,
    getAnnotation,
    onAnnotate,
    onPlace,
    onSearchField,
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
  let noResults = false;
  let bookElement = null;
  const tabList = () =>
    suggest ? [...BASE_TABS.slice(0, 2), ['explore', 'Suggestions'], BASE_TABS[2]] : BASE_TABS;
  let trail = [],
    referenceLimit = 20,
    followError = '',
    following = false;
  const explore =
    suggest &&
    createExplore({
      root,
      suggest,
      getTab: () => tab,
      showTab: (id) => {
        tab = id;
        render();
      },
      follow: (doi) => follow(doi),
      isFollowing: () => following,
      isSaved,
      onSave,
      onChange,
    });
  const grants = new Map();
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
    {
      fromReference = false,
      reading = null,
      silent = false,
      restorePage = true,
      empty = false,
    } = {},
  ) {
    generation++;
    work = next;
    noResults = empty;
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
    explore?.reset(work);
    book = work?.type === 'book-chapter' && work.partOf ? { loading: true } : null;
    if (!fromReference) trail = [];
    render();
    if (work) loadCiters();
    if (work) explore?.start();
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
            explore?.stop();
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
        noResults
          ? emptyState(
              'Nothing to show yet.',
              'Publication details appear here once a search finds results.',
              'book-open',
            )
          : emptyState(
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
              id === 'connections' ? connectionLabel() : id === 'explore' ? explore.label() : label,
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
          id === 'explore' && explore.badge(),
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
            outboundLink(access.label, access.url),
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
      class: 'detail-panel',
      id: `${citationStyleId}-panel`,
      role: 'tabpanel',
      'aria-labelledby': `${citationStyleId}-tab-${tab}`,
    });
    if (tab === 'overview') overview(content);
    else if (tab === 'connections') connections(content);
    else if (tab === 'explore' && explore?.model) content.append(explore.panel());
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
      ...(explore
        ? [
            el(
              'p',
              { class: 'sr-only', role: 'status', 'data-explore-status': '' },
              explore.announcement,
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
        !explore &&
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
      !explore && chapterPanel(others),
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
  const grantKey = (doi, award) => `${doi}|${award}`;
  const grantLink = (grant, award) =>
    outboundLink('Grant record', grant.url, {
      title: grant.title,
      'aria-label': `Grant record for award ${award}`,
    });
  function loadGrants(funders) {
    const target = work.id;
    const pairs = funders
      .flatMap(({ doi, awards }) => awards.map((award) => [doi, award]))
      .filter(([doi]) => doi)
      .slice(0, GRANT_LOOKUPS);
    for (const [doi, award] of pairs) {
      const key = grantKey(doi, award);
      if (grants.has(key)) continue;
      grants.set(key, null);
      findGrant(doi, award)
        .then((grant) => {
          if (!grant) return;
          grants.set(key, grant);
          if (work?.id !== target) return;
          const slot = root.querySelector(`[data-grant="${CSS.escape(key)}"]`);
          if (slot && !slot.querySelector('.outbound')) slot.append(grantLink(grant, award));
        })
        .catch(() => {});
    }
  }
  function searchLink(field, text, what) {
    if (!onSearchField) return text;
    return el(
      'a',
      {
        class: 'search-link',
        href: fieldSearchURL(field, text),
        title: `Search Crossref for ${what}`,
        onclick: (event) => {
          if (!isPlainClick(event)) return;
          event.preventDefault();
          onSearchField(field, text);
        },
      },
      icon('search'),
      text,
    );
  }
  function overview(container) {
    loadSites();
    container.append(coverageStrip(work));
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
          outboundLink('Pleiades', 'https://pleiades.stoa.org/'),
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
      ['DOI', outboundLink(`https://doi.org/${work.doi}`, doiURL(work.doi))],
      ['Type', work.typeLabel],
      ['Published', work.year || 'Date not supplied'],
      [
        'Publisher',
        [
          work.publisher || 'Not supplied',
          participationReportURL(work) && [
            ' · ',
            outboundLink('Participation Report', participationReportURL(work), {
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
    const institutions = institutionsOf(work);
    if (institutions.length)
      container.append(
        section(
          'Author affiliations',
          el(
            'ul',
            { class: 'name-list' },
            institutions.map(({ name, ror }) =>
              el(
                'li',
                {},
                searchLink('affiliation', name, `work by authors at ${name}`),
                ror && outboundLink('ror.org', ror, { 'aria-label': `${name} on ror.org` }),
              ),
            ),
          ),
        ),
      );
    const funders = work.funders
      .map((funder) => ({
        name: plainText(funder?.name),
        doi: normalizeDOI(funder?.DOI),
        awards: Array.isArray(funder?.award) ? funder.award.map(plainText).filter(Boolean) : [],
        ror: rorURL(funder?.id),
      }))
      .filter((funder) => funder.name || funder.awards.length);
    loadGrants(funders);
    if (funders.length)
      container.append(
        section(
          'Funding supplied',
          el(
            'ul',
            { class: 'name-list' },
            funders.map(({ name, doi, awards, ror }) =>
              el(
                'li',
                {},
                name && searchLink('funder', name, `work funded by ${name}`),
                name && ror && outboundLink('ror.org', ror, { 'aria-label': `${name} on ror.org` }),
                awards.map((award) => {
                  const key = grantKey(doi, award);
                  const grant = grants.get(key);
                  return el(
                    'span',
                    { class: 'name-detail', 'data-grant': key },
                    `Award ${award}`,
                    grant && grantLink(grant, award),
                  );
                }),
              ),
            ),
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
                outboundLink(license.label, license.url),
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
                  outboundLink(doi, doiURL(doi)),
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
  function refreshConnectionBadge() {
    const button = root.querySelector('[data-focus-key="tab-connections"]');
    if (!button) return;
    button.setAttribute('aria-label', connectionLabel());
    button.querySelector('.tab-count')?.replaceWith(connectionBadge());
  }
  function citationCredit() {
    return el(
      'p',
      { class: 'source-credit' },
      'Citations provided by ',
      outboundLink('OpenCitations', 'https://opencitations.net'),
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
                  outboundLink(doi, doiURL(doi)),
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
                el('small', {}, outboundLink(`https://doi.org/${doi}`, doiURL(doi))),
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
