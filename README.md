# Medjat

**Ancient Egyptian Research Explorer**

An independent research workspace for discovering ancient Egyptian scholarship through Crossref metadata. Search the literature, examine whole-search patterns, trace shared references, review ancient-place evidence, and maintain a reusable bibliography.

The explorer covers ancient Egypt from the Predynastic to Roman Egypt. It is built for research, teaching, and bibliography development, with explicit limits on coverage and metadata completeness.

## Research workflow

1. **Discover.** Search a topic, site, author, or DOI. Use the left-hand refinements to add a historical period, publication year, type, or metadata requirement. Historical period adds keywords; the other controls use supported Crossref filters. Publication type and publication decade show Crossref's counts, which cover every record Crossref matched on any of your words and so run higher than the relevant results; an Access filter narrows the records already loaded to open access ones. Discrete refinements apply immediately while unfinished search text stays intact. Apply publication years with Apply range. The main search and the compact search in the sticky header share a draft; either Search action opens Explore.
2. **Evaluate.** Results show how many records Crossref matched (capped at 10,000+, because Crossref counts records matching any query word), a deposited-citation count, and an **Open access** badge when the publisher has declared a Creative Commons or public-domain license to Crossref (see Coverage and interpretation). Each record is listed as a citation, with authors, year, the journal or book, volume, issue and pages; sort by relevance or date, or reorder the loaded results by citation count. Most cited does not ask Crossref to sort by citations, because that would rank every loosely matched record first. Open a publication beside the results. Its authors, citation, Open access status and citation count sit under the title, and below them its deposited abstract, identifiers, affiliations, funding, license of the publication, and source metadata where available.
3. **Follow connections.** Inspect references and deposited relations without losing the original results. Related records are shown as citations with their DOIs. A chapter shows the book it belongs to, with a control that lists the book's other chapters. A reference without a DOI offers **Find in Crossref**, which lists up to three possible records to inspect; candidates are suggestions, not established links. Return to the preceding publication in the inspector. The **Suggestions** tab lists what is close by (other chapters of the same book, other articles of the same journal volume, other work by the same people, works built on the same sources or cited alongside it, and datasets linked to it), each with the reason it appears, grouped by reason. A publication opens in the inspector; a dataset opens on its own site. See [KEEP-EXPLORING.md](KEEP-EXPLORING.md) for how it works.
4. **Collect.** Save publications from either the results or the inspector. The collection is matched by DOI and retained in the current browser. Saved publications can carry a private note and tags; the collection can be sorted by save date, title, year, or citations and filtered by tag, and its search also reads notes and tags. Notes and tags travel in JSON backups, as keywords and notes in RIS and BibTeX, and as columns in CSV.
5. **Reuse.** Copy APA, MLA, or Chicago author-date citations. In Collection, choose all saved, matching, or selected records and export RIS, BibTeX, CSV, or JSON. The controls show the exact scope and count; selection can include records outside the current search. Export takes a snapshot and leaves the list and selection intact. JSON backups can be imported and merged without duplicating DOIs.

The six most recent searches appear on the landing page, and any of them can be kept (up to 12) so it stays pinned above the recent ones. They are stored only in this browser and are not part of collection backups. Below the results, **Search beyond Crossref** opens the same words in Google Scholar, WorldCat, Internet Archive Scholar, or Open Library, because Crossref covers only works with registered DOIs. Citation styles include APA, MLA, Chicago, Harvard, the American Journal of Archaeology, and Antiquity; chapters and edited volumes without authors show their deposited editors.

Books and chapters can display an ISBN-matched cover from Open Library. A chapter's cover represents the containing book. Missing covers leave a text-only record.

## Beyond search

**Visualize** summarizes the ranked matches for the applied Crossref query, including its period keywords and publication filters. Crossref's keyword total counts every record matching any word, so it cannot describe a discipline; the charts instead describe the first 250 relevance-ranked matches the API returns, or the first 1,000 when you switch the records to analyze above the charts. The larger window is one request of about 6 MB, so it takes a few seconds and shows a spinner while it loads. Everything on the page comes from that window, not from the first 25 loaded results, and the window follows the query and its filters rather than the Explore sort order. The page reads as a short story in three sections, each chart with a sentence computed from the data and a chip saying how many of the 250 records it could use. **What** shows the publication types as one square per record and the largest publishers with the venues inside them. The type grid is paired with a chart of how the mix of types changed from period to period. **When** stacks one dot per record in its publication year, and sets the year a record was published against the year its DOI was registered, which shows how late publishers digitised older work. **How cited** places every record by year and citation count, with uncited records packed into a band below the line. **How complete** shows, for all records and the five largest publishers, the share that carry each metadata field (authors, abstract, references, license, open license, ORCID, funder). Hovering a mark shows its record, and selecting one in a data table opens it in Explore. A venue, a type, or a year chosen from a chart or its table starts a fresh Crossref search with that filter. Each chart has a data table with the same values, and the aggregate CSV includes the query, retrieval times, the window size, counts, and the sampling limit. Unsubmitted topic edits remain in the search field.

Crossref can return different records for two identical requests, so a refreshed window can shift by a few records. Years or venues absent from the window are not asserted to be zero, and the charts use only records that carry the field they draw, which each chip states. Broad keyword results can include irrelevant scholarship; the charts describe ranked matches, not a verified disciplinary corpus. Exact DOI lookup has a single-record summary instead of comparative charts.

**Reference discovery**, inside Collection, compares deposited references from your selected publications, or all saved publications when nothing is selected. It finds sources cited by multiple seed works, DOI references missing from your bibliography, unresolved citations, and deposited relationships. The network is a bounded reading aid with equivalent connection lists: at most 50 seed works, 100 referenced nodes, and 500 displayed edges. It does not reconstruct a complete Cited-by graph. Review lists display the first 100 items in each category; select a narrower seed set to control the analysis.

For a citation without a DOI, request up to three possible Crossref matches, inspect a candidate, and explicitly confirm it. Rebuilding discovery incorporates confirmed links with separate researcher provenance. Matches can be undone. References and unresolved citations support deferred/dismissed review decisions; saving a reference adds its actual Crossref record to Collection.

**Places** connects a real interactive map to Crossref research. Find any of about 1,000 Egyptian places from the Pleiades gazetteer, by name, type or period, and search Crossref by a place name and optional topic, inspect ranked candidates, and save useful publications. Explicit title/abstract mentions are shown with their evidence; other candidates stay available in a disclosure. Place mentions in publication details link directly to Places and retain the originating publication, unfinished search, and return path.

Switch to **Your collection** to inspect place associations in saved Crossref records. Confirm or reject suggestions, assign places using your reading, mark nonspatial scholarship as not place-specific, and export the exact place/evidence subset in RIS, BibTeX, CSV, or JSON. Applied search names, topics, and evidence scope survive refresh and history navigation. Assignment has local search, full publication identity, a preview, and a direct entry above the list. Removal has local Undo; marking a work not place-specific retains its reviews for reversal. On mobile the selected-place map is compact and expandable, with search refinements disclosed on demand. Publications may have multiple places. The interface accounts for unassigned and nonspatial records; it never claims to map the entire Crossref query.

**Living bibliography**, inside Collection, checks saved DOIs against current Crossref metadata on request. Compare changed fields, inspect the current record, and accept or defer each update. Accepted changes preserve the original save time and retain previous metadata in the research backup. Concurrent changes or removals in another tab prevent stale acceptance. Update notices expose their deposited type, source, and DOI; read the notice to establish its meaning. A check finding no notices is not proof that a work has no correction or retraction.

Repository: [watrall/medjat](https://github.com/watrall/medjat).

## Run locally

The application is static HTML, CSS, and ES modules. There is no runtime framework, backend service, API key, or required account.

With Python 3 installed:

```sh
python3 scripts/serve.py
```

Open [the local explorer](http://127.0.0.1:8614). Use an HTTP server rather than opening `index.html` directly, because the browser needs to load ES modules.

Alternatively, after installing the development dependencies:

```sh
npm ci
npm run dev
```

The source runs directly without compilation. For hosting, use `npm run build` to assemble the runtime files in `dist/`. Relative asset paths support deployment under a subpath.

## Coverage and interpretation

The in-app **Search help** dialog (How to search, Limitations) states these limits in plain language. Keep it in step with this section.

Crossref exposes metadata deposited for DOI-bearing research outputs. It is **not a complete bibliography of scholarship on ancient Egypt**. Older scholarship, non-DOI publications, and some books and journals may be absent.

- Queries are relevance ranked; they are not exact-phrase or controlled-vocabulary searches. Crossref keyword totals count records matching any word, so the charts sample the first 250 (or 1,000) ranked matches instead of reporting those totals.
- Periods are discoverability aids, not authoritative historical classifications attached to individual records. Publication dates refer to the modern publication, not the historical period it studies.
- Missing abstracts, ORCID iDs, references, or funding indicate missing deposited metadata. They do not indicate a publication's quality or the absence of relevant scholarship.
- A DOI opens a publication's landing page. Full-text access may be restricted.
- Open access means the record carries a Creative Commons or public-domain license that the publisher declared to Crossref, that is already in force, and that covers the content itself, not only text and data mining. It is the publisher's declaration, which Medjat does not check against the full text. The metadata in a record is Crossref's and is open for reuse; the license shown is that of the publication.
- References and relations are shown when deposited. A Cited-by count does not provide a complete reverse citation graph.
- Formatted citations and format conversions can lose information. Check exports against the publication and your required citation style. Generic RIS types are corrected where the deposited Crossref type provides an unambiguous mapping.
- An ORCID iD icon after an author's or editor's name appears only when the publisher deposited that iD with Crossref, and it links to the author's ORCID record. Its absence says nothing about whether the author has an iD. Crossref also reports whether the author proved ownership by signing in through ORCID. Where it does not say so, the iD shows ORCID's unauthenticated (empty ring) icon instead of the solid one. ORCID's display guidelines also suggest an "(unauthenticated)" suffix after that icon; Medjat leaves it out and describes the difference in the link's accessible name. The authenticated icon is ORCID's own file, and the ring is a reconstruction of ORCID's unauthenticated icon. ORCID™, the ORCID logo, and the iD logo are trademarks of ORCID, Inc. and are used with permission.
- Suggestions come from deposited identifiers and public citation data, so most records get some and none gets all: the same book needs a chapter's ISBN or book link, the same journal volume needs an ISSN, volume and year, shared sources need a deposited reference list with DOIs (about one article in six), and linked datasets need whoever published the data to have recorded the link (rare). A record with nothing to suggest shows nothing. Suggestions are leads, not quality judgments, and a name-only match can include other people with the same name. Suggestions can be switched off by setting `medjat-suggestions` to `off` in the browser's local storage.
- The application does not insert demonstration publications or fabricate ORCID associations.

Approximate historical ranges follow the [Egypt Exploration Society chronology](https://www.ees.ac.uk/static/102ae8e9-31ea-432d-a8d7434e3c65917d/EES-Chronology-of-Egypt.pdf). Chronological conventions differ; this is one consistently attributed reference.

## Wanted, but Crossref cannot support yet

These are things Medjat would add if Crossref's data allowed it. They are listed so the limit is
clear and so they can be revisited as Crossref changes.

- **Contributor roles.** A standard list called CRediT describes what each person did on a work, for
  example "data curation" or "writing, original draft". Crossref has added room for these roles in
  its newest metadata format, but when checked on 2026-11-30 every one of 581 author entries in 200
  recent records carried only the role "author". Medjat would show the roles under each author's
  name as soon as records carry them.
- **Searching by topic.** Crossref does not label most records with a subject, and has no label for
  "ancient Egypt". Medjat searches by keywords and period terms instead, so it can miss relevant
  work and include some that is off-topic.
- **The place a work is about.** Crossref records carry no place information. Medjat looks for
  place names in titles and abstracts and offers a match as a suggestion, never as proof.
- **A count of relevant results.** Crossref counts every record that matches any one search word,
  so the total runs far higher than the number of useful results. Medjat shows "10,000+" and says
  why rather than presenting the total as a count of relevant work.
- **Linking an award number to its grant.** Crossref now holds grant records, but only some awards
  have one, and about a third of the award numbers in a small check were free text such as a prize
  name, which cannot be looked up. Medjat shows the award as written and links to the grant
  record only where Crossref has one for that funder and award.

## Data, storage, and privacy

Searches go directly from the browser to Crossref. Requests identify the application contact through `mailto=admin@wunderkammer.dev`; there are no credentials in the frontend. The client caches recent responses in memory, cancels superseded searches, applies timeouts, and backs off on appropriate transient errors.

Medjat retains the existing browser storage identifiers and accepts collection backups exported under the former Ancient Egypt Research Explorer name. The collection is stored in IndexedDB on the current browser and origin. Read/write transactions protect concurrent saves, removals, and imports; open tabs refresh through change notifications. Existing localStorage collections migrate once without deleting the original backup. The collection is not synchronized between devices or between localhost and a hosted deployment. Private browsing, clearing browser data, and storage limits can remove it. The interface reports storage failures and keeps changes in memory for the visit when persistence is unavailable; export a JSON backup to keep a portable copy. Collections support up to 500 publications.

Research review decisions are stored per item in localStorage, with a session fallback when storage is unavailable. JSON version 2 backups include these decisions and remain compatible with version 1 publication-only imports. Scoped JSON exports include the scoped publications and the current decisions for the single reading list. Research backups preserve review dates; they are not an immutable audit log. Places reads a bundled Pleiades gazetteer. Place-name/topic searches are sent to Crossref. OpenStreetMap supplies map tiles and receives map-area requests, the normal browser Referer, and network information; publication records and review decisions are not sent to the tile provider. Opening a place fetches that place’s public record from Pleiades, which receives the place identifier and the browser’s normal request headers. Local name matching does not send publication text to Pleiades. The map can be used through its place selector and publication list if tiles are unavailable.

The current view and inspected DOI are addressable in the URL. Per-tab session storage retains unfinished query changes, collection search, and the reference reading trail, including expanded references and focus position. This is reading-position convenience, not a backup. Places URLs also retain the applied name, topic, and evidence scope; per-tab state retains draft refinements, map expansion, assignment choices, and an inspected publication. A shared collection-filter URL uses the receiving browser’s local saved list. Search results are retrieved again on refresh and may change; saved publications remain independent of those results.

Publication-date sorts use offset pagination, limited here to the first 10,000 candidates; relevance uses cursor pagination. Narrow the topic or publication years for deeper date-specific research. These controls follow the [current Crossref API contract](https://api.crossref.org/swagger-ui/index.html); publication dates are never replaced with deposit dates.

Open Library cover requests contain the deposited ISBN of the inspected book. Covers are requested only for inspected records and credited to Open Library. When a publication is inspected, its DOI is sent to OpenCitations (api.opencitations.net) to list the works that cite it, and again to Crossref to name them when the Connections tab is opened. The list is credited to OpenCitations in the app. To suggest what is close by, an inspected publication's DOI, its ISBN or ISSN, its references' DOIs, and its authors' and editors' names and ORCID iDs are sent to Crossref, OpenCitations and DataCite (api.datacite.org), always at background priority and never before the publication is opened; setting `medjat-suggestions` to `off` in the browser's local storage stops all of it. Google Fonts supplies Quicksand. Crossref supplies the official “Metadata from Crossref” badge directly from its asset CDN, following its [brand guidance](https://www.crossref.org/brand/). There is no application analytics or account system.

## Application structure

Quicksand typography, Lucide icons, and the supplied papyrus mark define the interface. The layout moves from a refinement/list/inspector workspace on desktop to linked list and detail views on mobile.

| Module                        | Responsibility                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| `js/main.js`                  | Query state, view transitions, result rendering, and collection actions               |
| `js/view-config.js`           | View labels and skip-link targets                                                     |
| `js/breakpoints.js`           | Shared JavaScript media-query values                                                  |
| `js/data.js`                  | Scholarly period presets, normalization, identifiers, and shareable query state       |
| `js/crossref.js`              | API requests, cancellation, caching, retries, pagination, and citation negotiation    |
| `js/result-row.js`            | Result row rendering and row-level actions                                            |
| `js/search-status.js`         | Search notices, retry actions, and pagination footer                                  |
| `js/inspector.js`             | Publication metadata, references, relationships, and citation views                   |
| `js/explore-engine.js`        | Suggestion providers, strategy fallbacks, time limits, and the shared request budget  |
| `js/explore-providers.js`     | The kinds of suggestion and how each is found                                         |
| `js/explore-datacite.js`      | Linked-dataset lookups in DataCite                                                    |
| `js/explore-select.js`        | Removes what the reader has, merges duplicates, and picks the short list              |
| `js/explore-view.js`          | The Suggestions tab and suggestion cards                                              |
| `js/explore-state.js`         | Loading, caching and redrawing a record's suggestions for the inspector               |
| `js/annotations.js`           | Note and tag limits and tag parsing for saved publications                            |
| `js/citation-line.js`         | Author, year and source lines for result rows and plain-text citations                |
| `js/facet-lists.js`           | Type, access and decade rows in the refinement rail                                   |
| `js/facets.js`                | Crossref count requests behind the refinement rows                                    |
| `js/filters.js`               | Reading and writing the refinement controls, and building Crossref filters            |
| `js/help-dialog.js`           | The Search help dialog                                                                |
| `js/history-list.js`          | Recent and kept search lists on the landing page                                      |
| `js/landing-tiles.js`         | Landing page topic tiles and their selection                                          |
| `js/notes-form.js`            | The notes and tags form for a saved publication                                       |
| `js/opencitations.js`         | Citing-work lists and citation counts from OpenCitations                              |
| `js/place-finder.js`          | Place search and selection controls in Places                                         |
| `js/place-record.js`          | The Pleiades record disclosure for a place                                            |
| `js/place-review-list.js`     | Publication list with inspect, assign, reset and classify actions for place review    |
| `js/pleiades-record.js`       | Fetching and summarizing Pleiades place records                                       |
| `js/search-fields.js`         | The search modes: all metadata, title, author, and so on                              |
| `js/search-handoff.js`        | Moves search between the page and the masthead as it scrolls                          |
| `js/search-history.js`        | Storage for recent and kept searches                                                  |
| `js/search-toggle.js`         | The phone button that opens and closes the search tools                               |
| `js/updates.js`               | Update and retraction notice labels and severity                                      |
| `js/collection.js`            | Collection validation, legacy storage input, and import/backup format                 |
| `js/collection-store.js`      | Transactional browser persistence and cross-tab change notifications                  |
| `js/collection-tools.js`      | Collection search, scoped export, selection feedback, and import                      |
| `js/decision-keys.js`         | Persisted review and change key contracts                                             |
| `js/session.js`               | Per-tab reading-position persistence                                                  |
| `js/download.js`              | Shared text/blob download helper                                                      |
| `js/export.js`                | Bibliography conversion, CSV, JSON, and downloads                                     |
| `js/aggregates.js`            | Whole-query Crossref facet and metadata-presence summaries                            |
| `js/visualize.js`             | The Visualize page: sections, section nav, data tables, and aggregate CSV             |
| `js/viz-data.js`              | Pure functions that turn a ranked window into each chart's data                       |
| `js/viz-charts.js`            | Chart definitions, sentences, and tooltips for the Visualize page                     |
| `js/viz-palette.js`           | Reads the chart colour tokens for the chart library                                   |
| `js/references.js`            | Pure reference overlap and provenance analysis                                        |
| `js/research.js`              | Reference review, manual matching, and worker coordination                            |
| `js/research-worker.js`       | Bounded local reference computation                                                   |
| `js/research-store.js`        | Per-item review persistence and portable decisions                                    |
| `js/place-data.js`            | Pleiades index, metadata mention evidence, and Crossref place queries                 |
| `js/place-search.js`          | Name, type and period search over the bundled place index                             |
| `js/place-state.js`           | Applied Places URL parsing and serialization                                          |
| `js/place-publication.js`     | Shared bibliographic identity for place research                                      |
| `js/place-publication-row.js` | Place publication row rendering and collection actions                                |
| `js/place-focus.js`           | Focus continuity for updating place research surfaces                                 |
| `js/place-map.js`             | Lazy-loaded Leaflet map, clustering, and geographic navigation                        |
| `js/places.js`                | Linked place discovery, publication inspector, and return context                     |
| `js/place-collection.js`      | Reviewed saved-place associations and scoped bibliography export                      |
| `js/changes.js`               | Explicit saved-metadata comparison and acceptance                                     |
| `js/coverage.js`              | The fields whose presence in a record is counted, shared by the record row and charts |
| `js/coverage-strip.js`        | The row on Overview showing what the publisher supplied                               |
| `js/covers.js`                | ISBN validation and attributed Open Library covers                                    |
| `js/dom.js`                   | Text-safe DOM construction, shared interface helpers, and the outside-link style      |
| `css/tokens.css`              | Primitive and semantic design tokens                                                  |
| `css/workspace.css`           | Components, layout, responsive behavior, and interaction states                       |

API-supplied text is rendered through DOM text nodes. Data is not embedded in inline event handlers. DOI, ORCID, ISBN, and external URL handling have explicit validation. Raw deposited records remain available for download.

## Development checks

Use Node 24 and Python 3:

```sh
npm ci
npm run format:check
npm run lint
npm run typecheck
npm run check
npm test
npm run test:e2e
```

The application targets current evergreen browsers with ES modules, OKLCH color, `AbortSignal.any`, and `structuredClone` (Safari 17.4+, Chrome/Edge 116+, Firefox 124+ or later).

Local browser tests use installed Google Chrome. In CI they use Playwright Chromium; install it with `npx playwright install --with-deps chromium`. Browser tests isolate synthetic fixtures under `tests/browser`; fixtures are not served as fallback research results. The suite covers the discover/inspect/save/export/import workflow, persistence, keyboard focus, period/filter queries, pagination, history, references, narrow layouts, errors, empty responses, untrusted metadata, and automated accessibility checks.

An optional live integration check makes a small number of real Crossref requests:

```sh
npm run test:live
```

The live check is deliberately separate from CI because service availability and deposited records can change.
The checked-in Lucide sprite contains only the icons used by the interface. Regenerate it after changing the icon list:

```sh
npm run build:icons
```

## Publishing

[Medjat](https://medjat.wunderkammer.dev/) is hosted on Cloudflare Pages. `npm run build` creates `dist/` from an explicit runtime file list. Publish only that directory so tests, development scripts, source data snapshots, package metadata, and repository documentation are excluded from the website. Tests and CI remain in the source repository.

The Cloudflare Pages project uses `main` as the production branch, `npm run build` as the build command, and `dist` as the build output directory. Leave the root directory at the repository root. `.node-version` pins the build to Node 24.

`npm run check:repository` checks tracked paths throughout the reachable commit history against the repository file list. GitHub Actions runs this check, syntax checks, unit tests, browser tests, and the runtime build. The workflow only validates the repository; Cloudflare manages deployment separately. Cloudflare's automatic deployments do not wait for GitHub Actions to finish.

## Maintaining place names

`python3 scripts/build-gazetteer.py` rebuilds `data/places.json` from the Pleiades bulk dumps (downloaded to `.cache/`, which is not committed). It keeps places inside Egypt's present borders that have a site-like feature type, and records the dump hash and date. A name is used to match publication text only if it is at least five letters, Latin script, used by no other Pleiades place, and not on the reviewed exclusion list in `data/place-name-policy.json`; the 25 featured places use their reviewed aliases. Every other name stays searchable but never matches. Use `--refresh` to download the dumps again and `--review` to list the names the rules accept.

The policy retains selected attested and romanized variants with source and language information. It excludes ambiguous short names, fragments, and constituent-location names where treating them as equivalents would mislead. A name match remains candidate evidence. Gazetteer changes recompute suggestions without replacing the researcher’s confirmed, rejected, manual, or nonspatial decisions.

## Sources and licenses

Application code: [MIT](LICENSE). Lucide icons: [ISC](assets/LUCIDE-LICENSE). The GitHub mark in the footer is a Font Awesome Free icon, [CC BY 4.0](https://fontawesome.com/license/free). Leaflet 1.9.4: [BSD-2-Clause](assets/vendor/leaflet/LICENSE), vendored for static hosting. Apache ECharts 6.1.0: [Apache-2.0](assets/vendor/echarts/LICENSE), a custom build of the scatter, bar and treemap charts made by `npm run build:charts` and vendored the same way. Map tiles: [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), with visible attribution and standard browser caching. The map is modern geographic context, not a reconstruction of ancient boundaries or landscapes. The papyrus logo was supplied by the project owner. Publication metadata is retrieved from Crossref; book cover images are provided by Open Library and are not relicensed by this repository. The bundled Pleiades site data is attributed to Pleiades contributors, the Ancient World Mapping Center, and the Institute for the Study of the Ancient World under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/); each site retains its canonical source link.

Service documentation: [Crossref API guidance](https://www.crossref.org/documentation/retrieve-metadata/rest-api/tips-for-using-the-crossref-rest-api/), [content negotiation](https://www.crossref.org/documentation/retrieve-metadata/content-negotiation/), and [Open Library cover service](https://openlibrary.org/dev/docs/api/covers).
