# Keep exploring: how Medjat suggests what to read next

This guide explains one feature of Medjat, **Keep exploring**. It is written for scholars, not programmers. It tells you what you will see, where the suggestions come from, why a suggestion appears, and what the feature cannot do. When a word sounds technical, it is explained the first time it is used, and again in the glossary at the end.

## What it is

When you open a publication in Medjat, a short strip under its buttons suggests a few other sources that sit close to it. A fuller list is one click away. Each suggestion says **why** it is there, in a sentence, such as "Another chapter in *Securing Eternity*" or "Cites 4 of the same sources".

Think of the shelf in a library. You pulled one book down, and the books beside it are worth a glance even though you did not look for them. Medjat tries to give you the shelf neighbours, and a few other kinds of neighbour, for any record you open.

Medjat does not rate or recommend. It never says a suggestion is good. It says only how the suggestion is close to the record in front of you, and you decide.

## What you see

**The strip.** Under the buttons at the top of a publication (Save, Open publication) there is a box headed **Keep exploring**, with the line "Because you're reading “…”". It shows up to three suggestions. Each card shows the title, who wrote it, when, and where, and then **one line giving the reason**. At the bottom of the box is **See all N suggestions**.

**While Medjat is still looking**, you can see that it is working. A small spinning circle appears with a line saying what is being checked, for example "Checking other chapters in the book and titles that share terms…". Suggestions are added to the strip as they arrive, and the line shrinks as each kind finishes and disappears when all have. If an answer comes back within about half a second, the box does not flash up empty first. The Suggestions tab shows the same line, and its count badge shows the spinning circle until everything has answered. For people using a screen reader, one message says Medjat is looking and one later says how many suggestions it found, so nothing is read out repeatedly.

The strip stays in place on every tab of the record (Overview, Connections, Suggestions, Cite), so you never have to look for it. If Medjat has nothing to suggest, the strip does not appear at all. You will not see an empty box.

**The Suggestions tab.** Records have tabs. A fourth tab, **Suggestions**, sits after Connections and before Cite. (It is not the same thing as the **Explore** button at the very top of the page, which is Medjat's main search.) It carries a small count badge, like the one on Connections: a tiny spinning circle while Medjat is still looking, the count of suggestions when it has finished, a "+" after the number if some kinds of suggestion could not be loaded, and "?" if the search was stopped.

The tab lists everything, in sections. Each section has a heading that says what kind of closeness it shows, with a count, for example "Another chapter in *Serving the Gods* (18)". Four cards show at first; **Show N more** reveals the rest. A kind of suggestion that found nothing does not appear.

Under each card in this tab there is a **Why?** line you can open. It shows the evidence: which earlier works two publications both cite, whether an author was matched by ORCID iD (a personal ID number some researchers register, explained below) or by name, and so on. Publications also have a **Save** button, which saves the full record to your collection, exactly as if you had saved it from its own page.

At the bottom, **Look further out** reveals a last group of looser matches. They stay hidden until you ask, unless they are all Medjat has found, in which case they are shown. They are never on the strip.

**What a click does.**
- A publication opens inside Medjat, in the same panel, and the **Back to previous publication** button always returns you to where you were. You can follow a chain of suggestions and retrace it.
- A dataset opens on the website of the repository where it is stored (the archive that holds it), in a new browser tab. Its card says "opens on the repository's site". Medjat does not keep datasets, cite them, or export them.

## Where the information comes from

Medjat has no database of its own. Every suggestion comes from a free public service, and every one of them depends on what depositors and publishers chose to record.

- **Crossref** is the registry of scholarly publications: journal articles, books, book chapters. When a publisher releases something, it registers the item with Crossref, with details such as the title, the authors, the journal or book, and the list of works it cites. Medjat is built on Crossref, and that has not changed.
- **OpenCitations** records which publications cite which. Crossref can say *how many* works cite a publication but not *which ones*; OpenCitations can.
- **DataCite** is the equivalent of Crossref for **datasets** (collections of research data, such as excavation measurements or a catalogue of papyri), software, images and similar research material. A great deal of archaeological data is registered there, not with Crossref.

Each publication or dataset has a **DOI**, a permanent identifier like a barcode. Medjat uses DOIs to know that two records are the same thing.

## The kinds of suggestion

There are eight kinds. For each, here is what it means, how Medjat finds it, and when it stays quiet. They run side by side: if one fails or finds nothing, the others are unaffected.

### The closest: things that sit right next to the record

**Datasets linked by their depositors.** The person who deposits a dataset can record that it belongs with a particular publication, for example "this dataset supplements that chapter". Medjat asks DataCite which records name the publication you are reading. A card reads, for instance, "Dataset linked by its depositor: Supplements this work". Only three kinds of link count: the dataset **supplements** the publication, is **cited by** it, or is **documented in** it. A paper that merely cites your publication, or a second copy of the same article, is not shown, and neither are papers, reports or preprints (early versions of papers posted before publication). Some depositors file a paper as if it were data; Medjat leaves out the records filed as papers, reports and similar text.
*When it is quiet:* almost always. In a test on 399 ancient-Egypt journal articles, only 1 had any DataCite record naming it, and that one was not about Egypt. Treat a hit here as a happy accident.

**Another chapter in the same book.** If you are reading a chapter in an edited volume, Medjat lists the book's other chapters. They need not share your topic: this is the contents page of the book, not a topic search. Pages that are not chapters (front matter, contents, acknowledgements, maps, indexes, bibliographies) are left out.
*How it is found:* Medjat first uses the link Crossref stores between a chapter and its book. If that fails, it falls back to the book's **ISBN**, the number printed on the back of a book, and asks Crossref for other chapters with the same ISBN. If the book has several ISBNs (print and electronic), it tries each.
*When it is quiet:* if the publisher did not record the book link or the ISBN. Where they did, it worked every time in the test: all 158 chapters tested found their neighbours.

**More from the same journal volume.** If you are reading a journal article, Medjat lists other articles from the same issue and volume. The cards say "Same issue of *Journal*". If the issue is small, articles from the neighbouring issues in the same volume are added and marked "Neighbouring issue of *Journal*". If the record names a volume but no issue, the cards say "Same volume of *Journal*". Articles closest to yours in the printed pages come first; where page numbers are missing or are article numbers, Medjat orders by date instead.
*How it is found:* Crossref records the journal's **ISSN** (the number that identifies a journal), the volume, the issue and the year. Medjat asks for that journal's articles for that year and keeps the matching ones. If that fails, it asks by journal name instead, keeping only exact name matches.
*When it is quiet:* when the journal, volume or year is missing. In the test it worked for 68 of the 74 articles that had them. Remember that neighbours are not chosen for topic: a broad archaeology or science journal can put an unrelated article beside yours, and the card says only that it is in the same issue.

### Same people: other work by the same hands

**Also by the same author or editor.** Medjat looks at up to three authors and two editors of the record and lists other publications under their names.
*Two ways of matching, and the card says which:*
1. **By ORCID iD.** An **ORCID iD** is a personal ID number researchers can register so that their work is attributed to the right person, even if two people share a name. When an author has one on the record, Medjat finds other publications under the same iD. The card says "Also by *Name*". This is reliable.
2. **By name only.** When there is no iD, Medjat searches the name and keeps works whose author has the same family name and the same first initial. The card says "Also by *Name*, matched by name only", and the **Why?** line adds "May include other people with this name." This is a guess, because two scholars can share a name. These guesses stay in the Suggestions tab and **never appear on the strip**.
*When most matches are by name:* only about one article in ten had an author with an ORCID iD in the test, so most matches are by name. A name is searched only if the record gives both a first and a family name.

**Datasets (or other material) by the same author.** For authors who have an ORCID iD, Medjat asks DataCite for datasets, software, images and similar material deposited under that iD. The card says, for example, "Dataset by *Name* (same ORCID iD)". Name matching is never used here, because it is too unreliable for data. Papers and preprints the author also deposited are left out.
*When it is quiet:* nearly always: about 1 article in 70 in the test.

### Same ground: works built on the same foundations

These two kinds use what is sometimes called the **citation graph**. Imagine drawing a line from every publication to each earlier work it cites, so that the whole of scholarship becomes a web. Works that sit in the same part of the web are usually about related things, even if their titles share no words. Medjat reads that web, but only the small corner around the record you opened.

**Built on the same sources.** Two publications that cite many of the same earlier works are probably working in the same area. Researchers call this *bibliographic coupling*; it just means "they cite the same things". Medjat takes up to ten of the sources your record cites, finds the other works that cite them, and offers those that share at least two. The card says "Cites *N* of the same sources", and **Why?** lists the shared sources, using the reference text the publisher deposited.
*How it is found:* OpenCitations is asked how many works cite each source, and then, only for the modest ones, which works they are. Sources cited only by your record connect to nothing and are skipped. Very famous sources, cited more than 400 times, are skipped too, because nearly anything in the field might cite them, so sharing one tells you little. Rarely cited shared sources count for more than commonly cited ones.
*When it is quiet:* when the record has fewer than three references with DOIs. In the test only about 1 article in 6 did. Where they did, nearly all had at least one work sharing two sources, and about two in three had one sharing three or more.

**Often cited together with this work.** Sometimes two works are cited side by side in many later papers, which suggests people treat them as belonging together. Researchers call this *co-citation*. Medjat looks at the newest few papers that cite your record, sees what else those papers cite, and offers works that appear in at least two of them. The card says "Cited together with this work by *N* papers", and **Why?** names some of those papers.
*When it is quiet:* if nobody has cited the record yet, or if it has been cited very often (over 400 times), in which case Medjat leaves it out rather than fetch an enormous list.

### Further out: looser matches

**Titles that share terms.** Medjat takes the most distinctive words of the record's title (ignoring very general words such as "context" or "analysis", and the words "ancient" and "Egypt", which the search adds anyway) and asks Crossref for other publications whose titles share at least two of them (one, if the title has only one such word). The card says "Titles share terms: *a*, *b*". It is the loosest suggestion, so it never appears on the strip, and it is hidden behind **Look further out** unless it is all there is. Results are chosen to spread across different decades.

## How Medjat decides what to show

1. **It removes what you already have.** The record itself, the works it cites, and its deposited related records are left out, because you can already see them. Works you have saved still appear, marked "Saved to collection".
2. **It merges duplicates.** If the same work turns up for two reasons (say, it is in the same book and also by the same author), it appears once, under the closer reason, and the other reasons are listed under **Why?**. A work found for several reasons is often the strongest lead, and goes first on the strip.
3. **The strip aims for variety.** It shows different kinds of suggestion where it can, never two works by the same first author in the same journal or book, and it never shows a name-only author match.
4. **The strip does not shuffle.** Once a card is on the strip, later answers do not push it out or move it, so the card you were about to click stays put as slower answers arrive. Later answers only fill empty places.
5. **There are no scores.** You will never see "87% match". You see the reason in words.

## When something goes wrong

Medjat depends on outside services, which can be slow, busy or down. The feature is built so that does not spoil your session.

- **Each kind of suggestion works on its own.** If one service fails, the rest still appear.
- **Where possible there is a back-up way.** The same-book suggestion tries the book link, then each ISBN. The same-journal suggestion tries the ISSN, then the journal name. A name-only author search runs only for authors without an iD.
- **Nothing waits forever.** Each kind gets about thirty seconds and then Medjat shows the rest. (Lookups in Crossref are made one at a time, behind your own, so a record with several authors can take a little while.)
- **It stays polite to the services.** At most about fifty lookups are made for one record, and they are always made after, and never in front of, your own searches. If you press **Back to publications**, they stop.
- **You are told when something is missing.** A notice says "Some suggestions could not be loaded:" followed by what is missing (for example "other chapters in the book"), with a **Try again** button that re-runs only those. The count on the tab gets a "+" to show it may be incomplete. If you closed the record while Medjat was still looking, it says "Suggestions stopped when this record was closed", again with **Try again**.
- **Switching records is safe.** If you move on while suggestions are still arriving, the old record's results are discarded. They never appear on the new record.
- **A record with little information is fine.** Many records have no reference list, no ORCID iD and no book number. For these Medjat does not ask for what cannot be there, and the Suggestions tab says "Nothing close by could be found for this record. Crossref has no reference, volume or author-link data for it." This is not an error.

## What it can and cannot do

Before building this, I measured coverage on 399 ancient-Egypt journal articles from Crossref. The numbers are rough, and some were taken before the final tuning, so treat them as a guide to the order of magnitude:

| Kind of suggestion | How often it applies (journal articles unless stated) |
|---|---|
| Another chapter in the same book (for chapters) | Almost always: all 158 chapters tested |
| Same journal volume (for articles) | Most of the time: 68 of the 74 articles tested |
| Also by the same person, matched by ORCID iD | About 9% of articles |
| Datasets or other material by the same author | About 1 article in 70 |
| Built on the same sources | About 1 article in 6 gets any (only that many list their sources with DOIs) |
| Datasets linked by their depositors | About 1 article in 300, and that one was not about Egypt |

What that means for you:

- **No single kind covers most records.** That is why there are eight, each with back-ups, and why Medjat stays quiet when it has nothing to say.
- **A quiet record is not a verdict.** It usually means the publisher did not record the details these links need. It does not mean the work is isolated, or that no related data exists.
- **A suggestion is a lead, not a judgment.** Medjat does not know whether a suggestion is any good, only how it is close.
- **Some neighbours will be off topic, and that is intended.** Another chapter in an edited volume, or another article in the same issue, may be about something else. That is how shelves work. The reason line tells you exactly why you are seeing it.
- **Name-only matches can be the wrong person.** They are labelled, and kept off the strip.
- **Datasets and other material are links out.** Medjat does not search for datasets, cannot find one you do not already have a connection to, and does not save, cite or export them.

Some things have not been judged yet. I have not measured how well the "cited together" and "titles share terms" suggestions fit a record's topic.

## What it deliberately does not do

- **Medjat is still built around Crossref.** Search, results, your collection, citations and exports work exactly as before.
- **You cannot search for datasets in Medjat, or paste a dataset's DOI to open it.** They appear only as suggestions beside a publication, and they open on their own site.
- **It does not guess topics from keywords across the dataset registry.** A broad search there returns tens of thousands of records, much of it geology and ecology, so it is not used.
- **It does not suggest from your whole collection yet.** A later version could say "works that connect to several things you have saved".
- **It does not suggest by archaeological site yet.** Medjat's Places feature knows about sites, but nothing links the two yet.

## A worked example

You open the chapter **"Egyptian priests: cultic agents, managers or civic servants"**, in the volume *Serving the Gods. Artists, Craftsmen, Ritual Specialists in the Ancient World*. (This is a real record, and what follows is what Medjat found when it was checked; real data changes over time, so what you see later may differ.)

The strip shows three suggestions, each with its reason:

- A dataset, **"Numbers of Papyri and ostraca with the word μητρόπολις or μητροπόλιτης from the ancient Egypt"** (Wojciechowska, Agnieszka, 2026, Uniwersytet Wrocławski): "Dataset linked by its depositor: Supplements this work". Opens on the repository's site. Nothing in the chapter's own record points to this dataset: the dataset's depositor recorded the link on the dataset's side, which is how Medjat found it.
- **Another chapter in the same book**: "Another chapter in *Serving the Gods. Artists, Craftsmen, Ritual Specialists in the Ancient World*". The Suggestions tab lists 18 of these.
- **A second chapter of the same book**, with the same reason line.

Behind **Look further out**, the Suggestions tab also offers works whose titles share terms with the chapter's, for example "Titles share terms: servants, priests" for an article on the servants of Khonsu in Thebes. The chapter's author has no ORCID iD on the record, so the Suggestions tab's section "Also by the same author or editor" lists works by people called Agnieszka Wojciechowska, each marked "matched by name only". Some of them may be a different person with the same name, which is why they are kept off the strip. The chapter lists no references and has not been cited, so the "same sources" and "cited together" kinds have nothing to work with and do not appear.

For a second record, the chapter **"The Purpose and Context of the Egyptian Tomb and the Need for It to Be Secure"** (in *Securing Eternity*), the strip is all other chapters of the same book, because that record has no ORCID iD, no references with DOIs, and no journal. A sparse record gets fewer kinds of suggestion, and Medjat says nothing about the ones it could not make.

## Turning suggestions off

There is no on-screen setting, but suggestions can be switched off for a browser by someone comfortable with its developer tools (the built-in panel most browsers offer for inspecting a web page; the change takes effect when the page is reloaded): in the browser's stored data for Medjat (its "local storage", a small notebook the browser keeps for each website), add an entry named `medjat-suggestions` with the value `off`. With it off, there is no strip and no Suggestions tab, and Medjat asks for no suggestions.

## Privacy

To make suggestions for a record you have opened, Medjat sends that record's DOI, its ISBN or ISSN, the DOIs of the works it cites, and its authors' and editors' names and ORCID iDs to Crossref, OpenCitations and DataCite. Which words of the title, which journal name and which year are used is part of that: a title search sends the record's most distinctive title words, and a journal search sends the journal name and year. Nothing is sent for a record you have not opened or cannot see: a search opens its first result automatically, and on a small screen Medjat waits until you actually look at the record. Medjat has no accounts and no analytics.

## Glossary

- **Citation:** a mention of an earlier work in a publication's reference list.
- **Citation graph:** the web you would get by drawing a line from every publication to each work it cites. Related works cluster together on it.
- **Co-citation:** two works being cited together by later papers. It suggests they belong together.
- **Bibliographic coupling:** two works citing many of the same earlier sources. It suggests they are about related things.
- **Crossref:** the free registry of scholarly publications that Medjat is built on.
- **DataCite:** the registry for datasets, software, images and similar research material.
- **OpenCitations:** a free service that records which publications cite which.
- **DOI:** a permanent identifier for a publication or dataset, like a barcode.
- **ORCID iD:** a personal ID number a researcher can register so their work is attributed to the right person. Only some authors have one.
- **ISBN:** the number that identifies a book. Chapters of the same book share it.
- **ISSN:** the number that identifies a journal.
- **Dataset:** a collection of research data, such as excavation measurements, a catalogue of papyri, or 3D scans.
- **Deposit:** to register a publication or dataset, with its details, with Crossref or DataCite. A depositor is whoever does this.
- **Back-up way:** a second method of finding the same thing, tried when the first fails or finds nothing.
- **Kind of suggestion:** one of the eight ways a record can be close to another, such as "same book" or "also by this author".
