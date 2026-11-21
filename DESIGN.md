# confu design

confu is a conference agenda and historical archive. It should make upcoming deadlines easy to find, preserve the names and details of past editions, and let people propose corrections that a maintainer reviews before publication. The public site should be fast to load and deployable as static files.

## Architecture

- Use a GitHub repository as the source of truth for approved data, with one YAML file per series. Validate changes in CI and publish from the approved data branch. Generate JSON indexes, HTML, and calendar feeds during the build.
- Use Astro and Solid, with application code, components, validation, migration, and build logic written in Civet. Keep `.astro` templates small and use them for route wiring and directives. The existing Astro + Civet + Solid approach is sufficient for the first release.
- Build the static site first. Accept direct GitHub PRs initially, then add a hosted submission function that validates a form and opens a PR. The public site can continue to serve static files when the form is added.
- Generate a compact upcoming-date index for the agenda and calendar. Load the archive search index and series plot data on demand. Measure build time, initial download, and browser filtering with the imported corpus and a larger fixture before deciding whether to split the indexes further.

The legacy CGI already caches parsed data. The proposed speed improvement comes from serving prebuilt pages and indexes and doing filtering and plotting in the browser. The local source has about 1,055 records. A managed database could become useful for private moderation, high edit concurrency, or live queries, and static publishing would still be an option.

## Series and editions

Use readable series IDs and edition keys that are unique within a data snapshot. `ipec` and `2009` identify the IWPEC 2009 edition. Use descriptive keys such as `2027-spring` when a year alone is ambiguous. Keep the acronym and title used by each edition, with series defaults where appropriate. An edition key is a URL segment. Store an explicit year where the year is known and the key does not encode it.

Series may change IDs. Keep `formerIds` for generating redirects from former paths, including edition paths where the keys still match. Carry forward the CGI's acronym URLs and year anchors through a migration map. Historical acronyms can also be found in search. Keep explicit relationships for co-location, splits, and other cases where membership in a series does not describe the relationship. Derive ordinary previous and next links from the edition history.

Acronyms can be shared by unrelated series. For a hypothetical collision, `/series/issac-algorithms/` and `/series/issac-algebra/` can both display **ISSAC** normally. `/ISSAC` can show **ISSAC (algorithms)** and **ISSAC (algebra)** with full titles for disambiguation. Use a disambiguation page when an acronym matches several series, and preserve a known historical destination for existing edition links.

Use YAML 1.2 core parsing with string mapping keys. Ordinary year keys and ISO dates can be unquoted. Normalize bare numeric edition references, such as the years in `changelog.editions`, to the same strings used for edition keys. Validate dates, unique keys, references, and canonical paths. Keep the file order and formatting predictable so changing one edition produces a small diff. The example below shows the preferred shape with illustrative values.

```yaml
id: ipec
acronym: IPEC
title: International Symposium on Parameterized and Exact Computation
formerIds: [iwpec]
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
        at: {date: 2027-05-24, time: 23:59, zone: AoE}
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
        byTrack:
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

### Dates and deadlines

- Keep conference spans and deadlines separate. Store published all-day dates as calendar dates and use inclusive end dates in the source. Preserve exact instants when the announcement provides an offset, an IANA zone, or AoE (UTC−12).
- Keep deadlines in a list. `milestone` describes what happens, such as `submission`, `notification`, `camera-ready`, or `registration`. `deliverable` is optional and distinguishes abstract, paper, poster, and similar cases. Omit `tracks` for ordinary edition-wide dates. A shared milestone can name several tracks, appear under each on the edition page, and appear once in the agenda.
- Show current deadlines in the agenda and retain superseded dates in `previous`, including multiple extensions. Label tentative dates. A postponed deadline with no date can appear as TBD on the edition page.
- Show a time with an unspecified zone as announced, including on new CFPs. For an exact instant, display the reader's local time and make the announced time and zone easy to see. In calendar feeds, represent a deadline with an unknown zone as an all-day entry with the announced time in its description.
- Put CFP links on the edition. Allow multiple labeled links for separate track CFPs. Use an optional `reference` on a deadline when a separate announcement, such as an extension notice, supports it.

### Richer fields and plots

Support optional sections for proceedings, committees, counts, fees, and notes. Browse cards should prioritize the edition, the relevant date, and the location when known. Show richer sections on the edition page when populated.

Keep reported count totals and breakdowns as separate facts. Plot rates only when the numerator and denominator describe the same cohort. Treat a missing value as a gap and preserve a reported zero. A track may have an accepted count with no submitted count, and registration breakdowns can overlap. Avoid deriving a total from parts unless the source establishes that they are exhaustive and disjoint.

Group fees with their currency and store decimal amounts as strings. Distinguish audience and tier, with room for optional dimensions such as membership, attendance mode, or inclusions. Compare like prices within a currency. Render plots locally in the browser. Start with paper counts, acceptance rates, and registration counts over time. Fees, time from submission to notification, and deadline extensions are candidates when there is enough comparable data.

## Browsing and topics

- Start with a date-grouped agenda with **Submission deadlines** and **Conferences** as primary views. Show the milestone in plain language. Offer a month grid or timeline over the same results and retain the alphabetical series archive. Keep explicit filters shareable in URLs.
- Define the topic vocabulary in `topics.yaml` with stable slugs, names, and short definitions. Generate the Topics page, filter labels, and feed identifiers from it. Allow multiple topics per series and edition overrides when the focus changes.
- Audit legacy topics for missing and inconsistent assignments and retire labels with little use for browsing. Keep **General theory** for broadly theoretical events. The proposed **Theory** group toggles General theory, Algorithms, Complexity, and Computational geometry. Users can uncheck any member and see the group in its partially checked state. Review migrated tags before assigning a narrow topic to a general theory conference.
- Offer a **My topics** popover with checkboxes and an **All topics** control. Save the individual selections in local storage and use them as defaults across browse views. Explicit URL filters take precedence. Save the resolved topic slugs in shared filter and subscription URLs so editing a group does not silently change saved selections.
- Support light and dark purple themes. Follow the system preference initially and offer a persistent override.

ConfSearch is a useful reference for its ability to compare dates across conferences. Its live `theory` results mixed 2026 and older listings in the sample checked, and the timeline ran past a 1280-pixel viewport. That supports an agenda-first design with the timeline as an alternate view. The MIT-licensed 2024 ETH rewrite is public. The live site's API looks like the 2022 version, and the license for that particular deployment remains unverified. [Live ConfSearch results](https://confsearch.ethz.ch/?query=theory) · [2022 project report](https://pub.tik.ee.ethz.ch/students/2022-FS/BA-2022-02.pdf) · [2024 source](https://github.com/samuelbohl/confsearch)

## Submissions, review, and changelog

Use the PR title as the public summary. The suggested title format is `[CCCG] Extend the paper deadline to May 24`. Strip a recognized leading series label for the changelog. Use the GitHub PR author's username for direct contributions. A future form-created PR can carry the submitter's chosen credit when the app opens the PR under a bot account. The review flow is the same for new editions and corrections. Merge is the point of approval.

Keep one **changelog in each series YAML**, with one entry per PR that substantively changes that series. Determine affected editions from the parsed YAML diff, independent of the PR title and formatting changes. Record the list once. A PR touching several series gets one entry in each series file with the same PR number. Omit `editions` for changes confined to shared series metadata. The series page shows the full changelog. Edition pages can link to it or show entries relevant to their edition. CFP references document where a fact comes from. The changelog credits who brought the change to confu.

Let PRs merge normally and run one changelog writer and publisher at a time. Put merge-triggered and scheduled builds in the same GitHub Actions concurrency group with `queue: max`. Each run reads the current data branch, adds any missing changelog entries for merges since the last published revision, and commits them together. Use PR numbers to skip entries already recorded. If another PR merges before the bot pushes, retry from the new branch tip with a normal push. Publish from the resulting commit so the data and its changelog go live together. [GitHub Actions concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency#example-queueing-multiple-pending-runs)

For pending changes, publish a small `pending.json` by reading open PRs and comparing their proposed YAML with their base. A series or edition page can fetch that index and show labeled proposals with PR links. Refresh on PR open, update, and close, and reconcile on a schedule. Keep proposals out of the approved agenda and calendar feeds. A preview per PR is useful when two proposals make different changes to the same deadline.

## Publication and calendar subscriptions

Build on approved changes and on a daily GitHub Actions schedule. Put some extra date coverage in the upcoming index and have the browser apply the actual time cutoff. Scheduled GitHub Actions runs can be delayed, and GitHub can disable schedules for public repositories after 60 days of inactivity. [GitHub Actions scheduling](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

Offer two calendar actions. **Download .ics** exports the current selection as a one-time import. **Subscribe** gives a stable URL that a calendar app can fetch repeatedly. The static build can publish feeds for common views, individual topics, and series. Arbitrary combinations can use a hosted endpoint when needed. Keep iCalendar UIDs stable across date changes and renames. Derive a milestone ID without its date or list position, allow explicit IDs for collisions or corrections, and retain an original UID seed when a published identifier changes. [iCalendar UID specification](https://datatracker.ietf.org/doc/html/rfc5545#section-3.8.4.7)

## Migration and first release

1. Use the CGI's current indented `data/events` as the migration source. The older YAML and Meteor exports can cross-check tricky records. Write the importer and validator in Civet. Drop personal tags such as `attended`. Preserve ambiguous source text for review, and report unresolved links, ambiguous dates, and fields that need a decision.
2. Review inferred series memberships, especially renames with recurring acronyms or confusing successor links. Test IWPEC/IPEC, the JCDCG variants, multiple deadline extensions, incomplete count breakdowns, and old URLs and anchors.
3. Build the static agenda, archive, series and edition pages, topic preferences, and initial feeds. Check that generated data excludes personal tags and that mobile browsing, date filtering, and calendar subscriptions work.
4. Add the hosted form after the core site works. Pending PR summaries can be added independently and can work with direct GitHub PRs.

## Open questions

- **Changelog publishing.** Configure write access for the publishing bot on the protected data branch. Decide how to represent a mixed change to both the series and specific editions. The first automation should test retries and renames.
- **Initial topic vocabulary.** Which categories should be top-level, where should Computational geometry sit, and which legacy labels should be merged or retired? Review representative records before bulk retagging.
- **Calendar scope and compatibility.** Which feeds should launch, and is arbitrary topic selection a launch requirement for subscriptions? Check legacy feed URLs and UIDs and test the handling of unknown-zone deadlines in calendar clients.
- **Pending visibility.** Decide whether all open proposals should be visible on confu.org or whether the public list should include only proposals marked ready for review. Decide whether unapproved new editions should appear in a separate pending list at launch.
- **Schema edge cases.** Test one-offs, multiple editions per year, repeated milestones, mixed-currency fees, and overlapping statistics on a representative import before fixing the schema. The sample gives the intended shape, and the import should identify where extra fields or preserved notes are needed.
