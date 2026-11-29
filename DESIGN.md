# confu design

confu is a conference agenda and historical archive. It should make upcoming deadlines easy to find, preserve the names and details of past editions, and let people propose corrections that a maintainer reviews before publication. The public site should be fast to load and deployable as static files.

## Architecture

- Use a GitHub repository as the source of truth for approved data, with one YAML file per series. Validate changes in CI and publish from the approved data branch. Generate JSON indexes, HTML, and calendar feeds during the build.
- Use Astro and Solid, with application code, components, validation, migration, and build logic written in Civet. Keep `.astro` templates small and use them for route wiring and directives. The existing Astro + Civet + Solid approach is sufficient for the first release.
- Build the static site first. Accept direct GitHub PRs initially, then add a hosted submission function that validates a form and opens a PR. The public site can continue to serve static files when the form is added.
- Use one date index for Timeline, Calendar, and future calendar feeds. Include upcoming and recent dates in the initial pages and fetch the full history when users search the Timeline or browse older dates. Measure build time, initial download, and browser filtering with the imported corpus and a larger fixture before deciding whether to split the indexes further.

The legacy CGI already caches parsed data. The proposed speed improvement comes from serving prebuilt pages and indexes and doing filtering and plotting in the browser. The local source has about 1,055 records. A managed database could become useful for private moderation, high edit concurrency, or live queries, and static publishing would still be an option.

### Repository layout

Keep the catalog and site in this repository. A single commit can update the YAML, schema, and rendering together, and a single checkout can reproduce the site. Keep the catalog in a root-level `data/` directory so the importer, validator, and future submission function can use it directly. Revisit a separate data repository if the catalog needs independent write access, licensing, or releases.

```text
data/
  series/             # One source YAML file per series, e.g. IPEC.yaml
  topics.yaml         # Topic vocabulary and browse groups
  legacy-urls.yaml    # Old paths and anchors that need explicit mappings
src/
  lib/catalog.civet   # Shared loading, validation, and indexing
  pages/              # Astro routes and static endpoints
scripts/
  import-legacy.civet
```

Use one Civet loader for CI and Astro's build. It reads and validates the YAML, resolves references, and produces the data used by the routes. Astro content collections are available for YAML, but a shared loader gives the validator and site the same parsing rules and cross-series checks. Astro's static endpoints can write the browser indexes and calendar feeds into the build output from that same catalog. Keep build output and import reports out of Git. Keep raw YAML outside `public/`, which Astro copies directly into the deployment. [Astro content collections](https://docs.astro.build/en/guides/content-collections/) · [Astro static endpoints](https://docs.astro.build/en/guides/endpoints/#static-file-endpoints) · [Astro project structure](https://docs.astro.build/en/basics/project-structure/)

## Series and editions

Use series IDs that normally match the current acronym, including its capitalization. Use the same capitalization in YAML filenames and top-level URL segments, such as `EuroCG.yaml`, `/EuroCG/`, and `/EuroCG/2026/`. Reserve top-level segments starting with an uppercase letter for series and segments starting with a lowercase letter for site routes such as `/events/`. Edition keys are unique within a series in a data snapshot. `IPEC` and `2009` identify the historical IWPEC 2009 edition. Use descriptive keys such as `2027-spring` when a year alone is ambiguous. Keep the acronym and title used by each edition, with series defaults where appropriate. An edition key is a URL segment. Store an explicit year where the year is known and the key does not encode it.

Use the edition's historical acronym and year as the usual link text, such as **IWPEC 2009**. Store a relationship as a series ID and edition key, such as `{series: IPEC, edition: 2009}`. Generate its URL from the target record when the edition exists. This also supports one-offs and multiple editions in a year. Derive ordinary previous and next links from the edition history.

Series may change IDs. Update references to that series in the same change and keep `formerIds` for redirects from former series paths. Resolve historical edition paths by the original acronym and edition key. Carry forward the CGI's acronym URLs and year anchors through a migration map. Historical acronyms can also be found in search.

A renamed conference shares one series with its earlier editions. For example, ITCS contains the editions held as ICS. A conference that ran independently before merging into another can retain its historical series. WAE keeps its five editions and a series-level `notes` entry explaining the merger. A `merged-into` relationship from WAE 2001 links to ESA 2002, when WAE became the Engineering and Applications track. [ESA 2002 proceedings](https://link.springer.com/book/10.1007/3-540-45749-6)

Acronyms can be shared by unrelated series. For a hypothetical collision, `ISSAC (ALGORITHMS)` and `ISSAC (ALGEBRA)` can use `/ISSAC-ALGORITHMS/` and `/ISSAC-ALGEBRA/` while both display **ISSAC** normally. `/ISSAC` can show **ISSAC (algorithms)** and **ISSAC (algebra)** with full titles for disambiguation. Use a disambiguation page when an acronym matches several series, and preserve a known historical destination for existing edition links.

Use YAML 1.2 core parsing with string mapping keys. Write ordinary year keys, numeric edition references, and ISO dates without quotes. Normalize edition references in relationships and changelogs to the same strings used for edition keys. Validate dates, unique keys, references, and canonical paths. Keep the file order and formatting predictable so changing one edition produces a small diff. The example below shows the preferred shape with illustrative values.

```yaml
id: IPEC
acronym: IPEC
title: International Symposium on Parameterized and Exact Computation
formerIds: [IWPEC]
topics: [algorithms]

editions:
  2027:
    when: {start: 2027-09-13, end: 2027-09-15}
    links:
      - {type: cfp, url: 'https://example.org/2027/cfp'}
    deadlines:
      - milestone: submission
        deliverable: abstract
        at: 2027-05-10
      - milestone: submission
        deliverable: paper
        tracks: [theory]
        at: 2027-05-24T23:59:00-12:00
        previous:
          - {at: 2027-05-17, reason: extended}
        reference: https://example.org/2027/extension
      - milestone: submission
        deliverable: paper
        tracks: [applied]
        at: {date: 2027-05-31, time: 17:00}
      - milestone: notification
        tracks: [theory, applied]
        at: 2027-07-09
        status: tentative
    counts:
      submissions:
        overall: {submitted: 58, accepted: 24}
        by-track:
          theory: {submitted: 42, accepted: 18}
          applied: {submitted: 16, accepted: 6}
      registrations:
        total: 85
        byAudience: {student: 32}
    fees:
      registration:
        currency: EUR
        rates:
          - {audience: student, tier: early, amount: '90.00'}
          - {audience: regular, tier: early, amount: '180.00'}

changelog:
  - pr: 58
    by: alice
    summary: Extend the theory paper deadline to May 24
    editions: [2027]
```

### Umbrella events and other relationships

Keep ALGO and its member conferences in their own series files. Umbrella membership connects specific editions, since the lineup can change from year to year. For example, the ESA 2004 edition can say it was part of ALGO 2004.

```yaml
relationships:
  - {type: part-of, series: ALGO, edition: 2004}
```

Store `part-of` once, on the member edition when it exists. Build a reverse index so that the ALGO page can list its members and every member can link back to ALGO. The same relation can represent a workshop within a member conference. Validate the reference fields and check that resolved membership is acyclic.

Use the same list for other relationships between editions. Reserve machine-readable types for behavior the site understands, with an optional human-readable `label` for explanations or unusual links. Import legacy `during` as an explicit, symmetric `concurrent-with` link. It records a relationship called out in the catalog. Date or location overlap can suggest other events in a separate view. Use a co-location relation only where the source establishes co-location. The importer combines matching `parent` and `child` entries into one membership link.

Keep references to missing editions in the same format. If the missing edition is a member, record the link on the umbrella with its direction reversed.

```yaml
relationships:
  - {type: part-of, series: ATMOS, edition: 2003, direction: incoming}
```

During the build, look up the exact series ID and edition key. If the edition is missing, show a Wikipedia-style red link with the ID and edition key as its default label. Use `undated` for undated editions and omit that key from the default label. An explicit `label` can preserve historic spelling or supply a description. Once submissions are available, a red link can open the new-edition form with the series and edition prefilled. Adding the matching edition makes the existing reference a normal link automatically. List missing targets for editorial review without blocking the build.

### Dates and deadlines

- Keep conference spans and deadlines separate. Store published all-day dates as calendar dates and use inclusive end dates in the source. Store exact deadlines as ISO timestamps with the announced local date, time, and offset. Derive UTC from that value for sorting, calendar feeds, and conversion to the reader's time zone. A named zone is useful at entry time to resolve daylight saving. The stored offset is enough for a one-off deadline.
- Keep deadlines in a list. `milestone` describes what happens, such as `submission`, `notification`, `camera-ready`, or `registration`. Use `submission-registration` when authors must register a paper before submitting it. Both paper registration and submission appear in the Timeline's submission view. `deliverable` is optional and distinguishes abstract, paper, poster, and similar cases. Omit `tracks` for ordinary edition-wide dates. A shared milestone can name several tracks, appear under each on the edition page, and appear once in the agenda.
- Show current deadlines in the agenda and retain superseded dates in `previous`, including multiple extensions. Label tentative dates. A postponed deadline with no date can appear as TBD on the edition page.
- Show a time with an unspecified zone as announced, including on new CFPs. For an exact instant, display the reader's local time and make the announced time and zone easy to see. In calendar feeds, represent a deadline with an unknown zone as an all-day entry with the announced time in its description.
- For an approximate deadline, use `at: {month: 2027-08, part: mid}` for “Mid-August 2027.” The optional `part` is `early`, `mid`, or `late`. Omit it if the organizer gives only the month. Use the first day for `early`, the midpoint for `mid` (rounded toward the start of the month), and the last day for `late` or an omitted `part`. Preserve the announced wording in the interface and in calendar exports. Use the derived date for sorting and placement, mark approximate calendar entries with **≈**, and omit the countdown. Timeline keeps approximate dates upcoming through the end of the stated month. The same shape works in `previous`.
- Put CFP links on the edition. Allow multiple labeled links for separate track CFPs. Use an optional `reference` on a deadline when a separate announcement, such as an extension notice, supports it.
- Label event links by their destination, such as “Submissions”, “Proceedings preface”, or “Program committee”.

### Richer fields and plots

Support optional sections for proceedings, committees, counts, fees, and notes. Store the edition's venue as a single `location` description. For committee members and speakers, record a person's `role`, `track`, and `affiliation` separately where available. A person with multiple affiliations can use a list in `affiliation`. Show richer sections on the edition page when populated.

`pnpm check:data` and `pnpm build` report all unmapped physical locations together and fail validation. Add a verified place or alias to `data/location-coordinates.yaml`. If the available sources are ambiguous, add an `unmappedLocations` mapping to the edition with the exact place text as the key and a brief reason as the value. For an edition with multiple locations, list only the places that need an exception. Remove an exception once the place is mapped.

Keep reported count totals and breakdowns as separate facts. Plot rates only when the numerator and denominator describe the same cohort. Treat a missing value as a gap and preserve a reported zero. A track may have an accepted count with no submitted count, and registration breakdowns can overlap. Avoid deriving a total from parts unless the source establishes that they are exhaustive and disjoint.

Use `submissions.by-track` for counts explicitly scoped to a track or submission stream. Use `submissions.acceptedAs` for post-review outcomes such as papers accepted as full or short. Keep these outcome categories separate from the tracks papers were submitted to. Use `submissions.notes` for context such as how many papers remained after accepted submissions were merged. Use `submissions.breakdown` for other reported counts, keeping the original label and number. Exclude these from rate calculations unless their meaning is established.

Group fees with their currency and store decimal amounts as strings. Currency can be omitted when all rates in the group are zero. Distinguish audience and tier, with room for optional dimensions such as membership, attendance mode, or inclusions. Compare like prices within a currency. Render plots locally in the browser. Start with paper counts, acceptance rates, and registration counts over time. Fees, time from submission to notification, and deadline extensions are candidates when there is enough comparable data.

## Browsing and topics

- **Timeline** starts with upcoming conferences and dated milestones when available. Show earlier dates prepends one month with matching past dates, keeping the current date in view. Timeline search includes all years. **Calendar** shows one month at a time and shares Timeline's date-type filters. Date links open the corresponding month. **Events** lists series alphabetically. All three use the header search and topic controls, with shareable URL filters. Show the milestone in plain language. An event has an overview and an edition tab for each year, each with its own URL. Keep plots for the series available across tabs and highlight the selected edition where the plot includes it.
- Define the topic vocabulary in `topics.yaml` with stable slugs, names, and short definitions. Generate the Topics page, filter labels, and feed identifiers from it. Topics describe individual events and appear with their details. A series may store shared topics as a default, with overrides for individual events.
- Audit legacy topics for missing and inconsistent assignments and retire labels with little use for browsing. Keep **General theory** for broadly theoretical events and **Geometry** for discrete and computational geometry. The **Theory** group toggles General theory, Algorithms, Complexity, and Geometry. Users can uncheck any member and see the group in its partially checked state. Review migrated tags before assigning a narrow topic to a general theory conference.
- Offer a **My topics** popover with checkboxes and an **All topics** control. Save the individual selections in local storage and use them as defaults across browse views. Explicit URL filters take precedence. Save the resolved topic slugs in shared filter and subscription URLs so editing a group does not silently change saved selections.
- Support light and dark purple themes. Follow the system preference initially and offer a persistent override.

ConfSearch is a useful reference for its ability to compare dates across conferences. Its live `theory` results mixed 2026 and older listings in the sample checked, and the timeline ran past a 1280-pixel viewport. That supports an agenda-first design with the timeline as an alternate view. The MIT-licensed 2024 ETH rewrite is public. The live site's API looks like the 2022 version, and the license for that particular deployment remains unverified. [Live ConfSearch results](https://confsearch.ethz.ch/?query=theory) · [2022 project report](https://pub.tik.ee.ethz.ch/students/2022-FS/BA-2022-02.pdf) · [2024 source](https://github.com/samuelbohl/confsearch)

## Submissions, review, and changelog

Use the PR title as the public summary. The suggested title format is `[CCCG] Extend the paper deadline to May 24`. Strip a recognized leading series label for the changelog. Use the GitHub PR author's username for direct contributions. A future form-created PR can carry the submitter's chosen credit when the app opens the PR under a bot account. The review flow is the same for new editions and corrections. Merge is the point of approval.

Keep one **changelog in each series YAML**, with one entry per PR that substantively changes that series. Determine affected editions from the parsed YAML diff, independent of the PR title and formatting changes. Record the list once. A PR touching several series gets one entry in each series file with the same PR number. Omit `editions` for changes confined to shared series metadata. The series page shows the full changelog. Edition pages can link to it or show entries relevant to their edition. CFP references document where a fact comes from. The changelog credits who brought the change to confu.

Include an unchecked `- [ ] Skip series changelogs for this PR` checkbox in the PR template. For bulk reviews, migrations, or mechanical edits, check it to skip changelog entries for every series touched by that PR. The PR still goes through normal validation and review, and its data publishes normally. The publisher applies the checkbox during merge processing and scheduled catch-up so an intentional omission stays out of later changelogs.

Let PRs merge normally and run one changelog writer and publisher at a time. Put merge-triggered and scheduled builds in the same GitHub Actions concurrency group with `queue: max`. Each run reads the current data branch, adds any missing changelog entries for merges since the last published revision, and commits them together. Use PR numbers to skip entries already recorded. If another PR merges before the bot pushes, retry from the new branch tip with a normal push. Publish from the resulting commit so the data and its changelog go live together. [GitHub Actions concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency#example-queueing-multiple-pending-runs)

For pending changes, publish a small `pending.json` by reading open PRs and comparing their proposed YAML with their base. A series or edition page can fetch that index and show labeled proposals with PR links. Refresh on PR open, update, and close, and reconcile on a schedule. Keep proposals out of the approved agenda and calendar feeds. A preview per PR is useful when two proposals make different changes to the same deadline.

## Publication and calendar subscriptions

Build on approved changes and on a daily GitHub Actions schedule. Put some extra date coverage in the upcoming index and have the browser apply the actual time cutoff. Scheduled GitHub Actions runs can be delayed, and GitHub can disable schedules for public repositories after 60 days of inactivity. [GitHub Actions scheduling](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

**Download .ics** exports the selected Calendar month or the Timeline results as a one-time import, applying the active filters. **Subscribe** gives a stable URL that a calendar app can fetch repeatedly. The static build publishes three feeds at `/ical/` for all dates, conferences, and submission deadlines (including submission registration). Each feed includes the last 12 months and all future dates.

Calendar UIDs are shared across feeds and downloads. They derive from the series ID, edition key, and a description of the span or milestone. When changing a published series ID or edition key, preserve the original value in `calendarId` on that record. Set an explicit `id` on distinct spans or deadlines with the same description, and keep the calendar identity fields stable when updating dates. [iCalendar UID specification](https://datatracker.ietf.org/doc/html/rfc5545#section-3.8.4.7)

## Migration and first release

1. Use the CGI's current indented `data/events` as the migration source. The older YAML and Meteor exports can cross-check tricky records. Write the importer and validator in Civet. Drop personal tags such as `attended` and apply the reviewed event exclusions in the importer. Preserve dangling links as edition references and list them separately in the import report. Flag ambiguous dates, links, and fields that need a decision.
2. Keep the reviewed series YAML in `data/series/` and make subsequent edits through PRs to those files. Check inferred memberships, especially renames with recurring acronyms or ambiguous successor links. Test IWPEC/IPEC, the JCDCG variants, multiple deadline extensions, incomplete count breakdowns, and old URLs and anchors.
3. Build the static agenda, archive, series and edition pages, topic preferences, and initial feeds. Check that generated data excludes personal tags and that mobile browsing, date filtering, and calendar subscriptions work.
4. Add the hosted form after the core site works. Pending PR summaries can be added independently and can work with direct GitHub PRs.

### Testing the legacy import

```sh
pnpm install --frozen-lockfile
pnpm run import:legacy "/path/to/Events/data/events" "/path/to/new-import-directory"
```

Replace both paths with your source file and a fresh output directory under an existing parent. The standalone Civet script writes one file per series under the output directory's `series/` subdirectory, with a filesystem-safe name that preserves the series ID's capitalization. It also generates an `import-report.json` alongside `series/` with source line numbers, excluded editions, and old labels mapped to edition IDs. The script applies the confirmed acronym changes and preserves unresolved values under `legacy` in the affected edition. The importer carries over legacy topics as slugs for the later taxonomy audit.

The importer treats explicit standard and daylight abbreviations as fixed offsets. Generic US labels such as ET and PT map to regional time zones and use Temporal to resolve the date's offset. An unfamiliar label or an ambiguous clock change keeps the announced local time, with the original wording in the migration notes for review.

## Open questions

- **Changelog publishing.** Configure write access for the publishing bot on the protected data branch. Decide how to represent a mixed change to both the series and specific editions. The first automation should test retries and renames.
- **Initial topic vocabulary.** Which categories should be top-level, where should Geometry sit, and which legacy labels should be merged or retired? Review representative records before bulk retagging.
- **Calendar scope and compatibility.** Which feeds should launch, and is arbitrary topic selection a launch requirement for subscriptions? Check legacy feed URLs and UIDs and test the handling of unknown-zone deadlines in calendar clients.
- **Pending visibility.** Decide whether all open proposals should be visible on confu.org or whether the public list should include only proposals marked ready for review. Decide whether unapproved new editions should appear in a separate pending list at launch.
- **Schema edge cases.** Test one-offs, multiple editions per year, repeated milestones, mixed-currency fees, and overlapping statistics on a representative import before fixing the schema. The sample gives the intended shape, and the import should identify where extra fields or preserved notes are needed.
