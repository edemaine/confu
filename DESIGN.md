# confu design

confu is a conference agenda and historical archive. It should make upcoming deadlines easy to find, preserve the names and details of past editions, and let people propose corrections that a maintainer reviews before publication. The public site should be fast to load and deployable as static files.

## Architecture

- Use a GitHub repository as the source of truth for approved data, with one YAML file per series. Validate changes in CI and publish from the approved data branch. Generate JSON indexes, HTML, and calendar feeds during the build.
- Use Astro and Solid, with application code, components, validation, migration, and build logic written in Civet. Keep `.astro` templates small and use them for route wiring and directives. The existing Astro + Civet + Solid approach is sufficient for the first release.
- Accept data edits through GitHub pull requests and reports through GitHub issues. A hosted submission form could validate common edits and open pull requests while the public site continues to serve static files.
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

Use series IDs that normally match the current acronym, including its capitalization. Use the same capitalization in YAML filenames and top-level URL segments, such as `EuroCG.yaml`, `/EuroCG/`, and `/EuroCG/2026/`. Every series and edition acronym, every entry in `formerIds`, and every top-level event URL segment must contain at least one uppercase letter. That letter can appear anywhere, so `/eConf/` is valid. Reserve all-lowercase top-level segments for site routes such as `/events/`.

Edition keys are unique within a series in a data snapshot. `IPEC` and `2009` identify the historical IWPEC 2009 edition. Use descriptive keys such as `2027-spring` when a year alone is ambiguous. Keep the acronym and title used by each edition, with series defaults where appropriate. An edition key is a URL segment. Store an explicit year where the year is known and the key does not encode it.

Use the edition's historical acronym and year as the usual link text, such as **IWPEC 2009**. Store a relationship as a series ID and edition key, such as `{series: IPEC, edition: 2009}`. Generate its URL from the target record when the edition exists. This also supports one-offs and multiple editions in a year. Derive ordinary previous and next links from the edition history.

Series may change IDs. Update references to that series in the same change and keep `formerIds` for redirects from former series paths. Resolve historical edition paths by the original acronym and edition key. Carry forward the CGI's acronym URLs and year anchors through a migration map. Historical acronyms can also be found in search.

A renamed conference shares one series with its earlier editions. For example, ITCS contains the editions held as ICS. A conference that ran independently before merging into another can retain its historical series. WAE keeps its five editions and a series-level `notes` entry explaining the merger. A `merged-into` relationship from WAE 2001 links to ESA 2002, when WAE became the Engineering and Applications track. [ESA 2002 proceedings](https://link.springer.com/book/10.1007/3-540-45749-6)

Acronyms can be shared by unrelated series. For a hypothetical collision, `ISSAC (algorithms)` and `ISSAC (algebra)` can use `/ISSAC-algorithms/` and `/ISSAC-algebra/` while both display **ISSAC** normally. `/ISSAC` can show **ISSAC (algorithms)** and **ISSAC (algebra)** with full titles for disambiguation. Use a disambiguation page when an acronym matches several series, and preserve a known historical destination for existing edition links.

Use YAML 1.2 core parsing with string mapping keys. Write ordinary year keys, numeric edition references, and ISO dates without quotes. Normalize edition references in relationships to the same strings used for edition keys. Validate dates, unique keys, references, and canonical paths. Keep the file order and formatting predictable so changing one edition produces a small diff. The example below shows the preferred shape with illustrative values.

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
- Use stable topic slugs for filters and feeds. Define topic labels, category memberships, descriptions, and related arXiv categories in `data/topics.yaml`. The picker and Topics page share these labels and memberships. Topics describe individual events and appear with their details. A series may store shared topics as a default, with overrides for individual events.
- Audit legacy topics for missing and inconsistent assignments and retire labels with little use for browsing. Keep **General theory** for broadly theoretical events and **Geometry** for discrete and computational geometry. Review migrated tags before assigning a narrow topic to a general theory conference.
- Offer a **Topics** filter with **Theoretical CS**, **Other CS**, and **Math** groups and an **All topics** control. Each group can toggle its members together and shows a partially checked state when only some are selected. A topic can belong to several groups, with one shared selection across them. Keep the selection in the URL and carry it between browse views. A URL without a topic filter shows all topics. Shared filter and subscription URLs store the individual topic slugs so editing a group does not silently change saved selections.
- Support light and dark purple themes. Follow the system preference initially and offer a persistent override.

ConfSearch is a useful reference for its ability to compare dates across conferences. Its live `theory` results mixed 2026 and older listings in the sample checked, and the timeline ran past a 1280-pixel viewport. That supports an agenda-first design with the timeline as an alternate view. The MIT-licensed 2024 ETH rewrite is public. The live site's API looks like the 2022 version, and the license for that particular deployment remains unverified. [Live ConfSearch results](https://confsearch.ethz.ch/?query=theory) · [2022 project report](https://pub.tik.ee.ethz.ch/students/2022-FS/BA-2022-02.pdf) · [2024 source](https://github.com/samuelbohl/confsearch)

## Data history, submissions, and review

GitHub's per-file commit history serves as the public record of changes. **History** links to the series file's commits on `main`, and its tooltip shows the date of the latest commit that touched that file. Because every edition shares the same file, the link and date cover the entire series, including formatting and bulk edits. The build reads the date from Git. **Raw** opens the file in GitHub's YAML viewer.

**Edit** opens the series file in GitHub's editor. Contributors can open a pull request for new editions or corrections. Use a descriptive title, such as `[CCCG] Extend the paper deadline to May 24`, and give a source for new facts when available. CI checks the proposed data and builds the site. Merge is the point of approval.

**Report** opens a GitHub issue draft. The title starts with the series or edition, and the body links back to the Confu page and asks what should change and for a source link if available. The reporter reviews and submits the draft on GitHub.

## Publication and calendar subscriptions

Build on approved changes and on a daily GitHub Actions schedule. Put some extra date coverage in the upcoming index and have the browser apply the actual time cutoff. Scheduled GitHub Actions runs can be delayed, and GitHub can disable schedules for public repositories after 60 days of inactivity. [GitHub Actions scheduling](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

**Download .ics** exports the selected Calendar month or the Timeline results as a one-time import, applying the active filters. **Subscribe** gives a stable URL that a calendar app can fetch repeatedly. The static build publishes three announced-date feeds at `/ical/` for all dates, conferences, and submission deadlines (including submission registration). Each feed includes the last 12 months and all future dates.

The separate `/ical/feeds/predictions.ics` subscription contains only the
next 18 months of estimates. This lets readers color or hide the calendar
independently. Use transparent, tentative all-day events with a [Predicted]
or [Possible extension] prefix. Include the approximate timing and historical
evidence in the description. Keep prediction UIDs separate from announced
UIDs. When the catalog supplies a date, its estimate disappears on refresh
and the announced event appears in the applicable original feeds. One-time
downloads always omit estimates.

Announced calendar UIDs are shared across feeds and downloads. They derive from the series ID, edition key, and a description of the span or milestone. When changing a published series ID or edition key, preserve the original value in `calendarId` on that record. Set an explicit `id` on distinct spans or deadlines with the same description, and keep the calendar identity fields stable when updating dates. [iCalendar UID specification](https://datatracker.ietf.org/doc/html/rfc5545#section-3.8.4.7)

## Migration and first release

1. Use the CGI's current indented `data/events` as the migration source. The older YAML and Meteor exports can cross-check tricky records. Write the importer and validator in Civet. Drop personal tags such as `attended` and apply the reviewed event exclusions in the importer. Preserve dangling links as edition references and list them separately in the import report. Flag ambiguous dates, links, and fields that need a decision.
2. Keep the reviewed series YAML in `data/series/` and make subsequent edits through PRs to those files. Check inferred memberships, especially renames with recurring acronyms or ambiguous successor links. Test IWPEC/IPEC, the JCDCG variants, multiple deadline extensions, incomplete count breakdowns, and old URLs and anchors.
3. Build the static agenda, archive, series and edition pages, topic preferences, and initial feeds. Check that generated data excludes personal tags and that mobile browsing, date filtering, and calendar subscriptions work.
4. Use GitHub to accept edits and reports. Use contributor feedback to decide which tasks would benefit from a submission form.

### Testing the legacy import

```sh
pnpm install --frozen-lockfile
pnpm run import:legacy "/path/to/Events/data/events" "/path/to/new-import-directory"
```

Replace both paths with your source file and a fresh output directory under an existing parent. The standalone Civet script writes one file per series under the output directory's `series/` subdirectory, with a filesystem-safe name that preserves the series ID's capitalization. It also generates an `import-report.json` alongside `series/` with source line numbers, excluded editions, and old labels mapped to edition IDs. The script applies the confirmed acronym changes and preserves unresolved values under `legacy` in the affected edition. The importer carries over legacy topics as slugs for the later taxonomy audit.

The importer treats explicit standard and daylight abbreviations as fixed offsets. Generic US labels such as ET and PT map to regional time zones and use Temporal to resolve the date's offset. An unfamiliar label or an ambiguous clock change keeps the announced local time, with the original wording in the migration notes for review.

## Date predictions

Run `pnpm --silent predictions 2026-12-17` to inspect the JSON index for an
18-month window starting on that date. Omit the date to start today (UTC).
This changes the window only. It uses the current catalog, including facts
entered after the specified date. Use the historical evaluation below to
measure accuracy.

`predictionIndex(today)` generates planning estimates separately from
`dateIndex()`. Timeline and Calendar combine both indexes. Keep estimates
out of YAML, the archive, statistics, downloads and announced-date feeds. Each row carries a stable prediction UID, a
`prediction` object with the source editions and interval radius in weeks, and a
`predictedEdition` flag. Timeline, Calendar and the predictions feed link
directly to the edition page, including for unannounced editions.
An announced edition keeps its own link and known location. Never infer a
location, clock time or time zone.

### Which editions qualify?

- For a new edition, require three distinct edition years with two matching
  gaps of one or two years. For 2 times a year, require three consecutive
  years of pairs, one meeting per half-year, four to eight months apart.
  Treat each half as a separate history. A single announced season can
  follow three complete pairs.
- Predict only the next unannounced edition, one per season for series
  held twice a year. If one season is announced, predict the missing
  season that year and the announced season's next occurrence.
  Continue filling missing dates for announced editions. Expire a meeting
  after its predicted start day, separately for each season. Use the
  median shifted start to detect a missed meeting only when there is no
  start estimate. Do not advance past a missed year. Explicit skips and canceled
  editions bridge gaps. A frequency override alone does not.
  Include dates through the same day 18 months later, clamped to month end.
  Include a submission deadline inside the window even if the next
  meeting itself falls beyond it.
  Never use predictions as observations.
- Suppress predicted deadlines within 30 days, including possible
  extensions. Hide an extension when its base prediction is hidden or
  the published original deadline passes. Recheck cutoffs in the browser
  on Timeline, Calendar, series and edition pages. Include notification and
  camera-ready estimates even when the entire edition is predicted.
- For an announced edition, fill missing dates independently even without
  a regular schedule. Two comparable prior dates suffice. Published dates,
  including approximate, tentative, postponed and undated deadlines, take
  precedence. Skip ambiguous rounds and multiple conference spans.
- Match deadlines by milestone, deliverable, label and sorted track names.
  Treat an omitted deliverable as paper for matching only. Preserve
  generic submission labels. Exclude financial aid and travel grants
  from forecasts and keep published dates visible. Include paper,
  abstract and extended abstract submissions, submission registration,
  notification and camera-ready deadlines. Exclude other deliverables.
  Suppress deadlines on or after a known or predicted conference start.
  Within the same label, compare deadlines that share at least one track
  or both have no tracks. Check registration, abstract, paper, notification
  and camera-ready dates in that order. For approximate announcements,
  reject only definite conflicts with the stated month or part of the month
  (early 1–10, mid 11–20, late 21 through month end). Published dates take
  precedence. Omit a conflicting estimate, preferring earlier stages when
  both are predicted. Check possible extensions last and require a base.

### Dates and precision

For notifications, use the announced original submission deadline plus
the median historical gap. For camera-ready deadlines, prefer an announced
notification date, then the announced original submission deadline. Require
two usable pairs among the latest three comparable editions, matching
deliverable, label and tracks. Ignore negative gaps and round half days up.
Use original dates before extensions for both ends of historical pairs.
Skip ambiguous, approximate or provisional anchors. If no anchor qualifies,
predict the milestone independently from its calendar history. A predicted
submission or notification never anchors a later milestone. Possible
extensions still use the separate delay rule below.

Show the anchor and historical date pairs in the popup and predictions
feed. For relative estimates, apply the spread calculation to the paired
gaps. Use a two-week minimum for submission to camera-ready estimates.
In the 2016–2025 comparison, only 161 of 250 low-spread cases fell within
one week for that pairing. The final windows covered 565 of 718 notifications,
489 of 593 camera-ready dates from submission and 494 of 597 from notification.
These are retrospective calibration results on the same sample.

Shift prior dates by the difference in edition years, preserving the local
calendar day and any previous-year offset. Map February 29 to February 28
in ordinary years. For starts use the last six comparable editions, for
deadlines the last three. Require two usable dates in the window. Take a
weighted median with weights starting at six or three and decreasing by one
per observation, newest first. Round midpoint ties up. If at least 60% of
the dates share a weekday, move to its nearest occurrence. Use the latest
known inclusive duration. Leave the end unspecified if no duration is known.

Use the original deadline before extensions. If each of the last three
editions recorded an extension, add a separate possible extension using
the median total delay, even for a published original deadline. An already
revised or provisional deadline gets no further estimate. Use the larger
of the base date spread and the spread of the three delays for extension
precision, taking a published base date as fixed. Ignore histories
with other kinds of revisions.

For each calendar-based estimate, measure the mean absolute distance from the
ordinary median of the shifted dates in the last five editions. Cap each
distance at 60 days. The planning window follows this spread.

| Spread | Radius | Example |
| --- | --- | --- |
| Up to 3 days | 1 week | May 3 ± 1 week |
| Over 3 through 7 days | 2 weeks | May 3 ± 2 weeks |
| Over 7 through 12 days | 3 weeks | May 3 ± 3 weeks |
| Over 12 days | 6 weeks | May 3 ± 6 weeks |

Show the estimated date and radius on Timeline and detail pages. In the
popup and the predictions feed, also show both endpoints, inclusive.
For a meeting, center the window on the start date and preserve the
estimated duration. The window changes neither calendar placement nor
the deadline cutoff. These are planning estimates, not guaranteed limits.

When spread exceeds 12 days, find the longest complete run ending at the
latest comparable edition with spread at most 12 days. Try five editions
down to one, since spread need not increase with length. A missing latest
date prevents fallback. Keep the usual two-observation eligibility check,
recurrence rules and 30-day deadline cutoff.

For a run of length k, recompute the weighted estimate with weights k
through one and the usual weekday adjustment. For k = 1 simply shift the
latest month and day. Show “Very low confidence” for one, “Low confidence”
for two and “Recent history only” for longer runs. Retain older dates for
comparison in the popup. Include these planning reminders in the predictions
feed. Keep the full spread for the separate extension check.

Keep the internal date for placement. On Timeline, show a dashed prediction
label before the event title in the details column. On Calendar, use a
dashed left bar and pair the question mark with the prediction label.
Show the estimated date in the popup instead of repeating it in the day
cell. In both views, use `?` for known editions and
`??` for predicted editions, independently of date precision. Hover for
a summary or activate the label for source dates and an explanation.
Omit countdowns. Timeline and Calendar share a Predictions checkbox,
enabled by default. Carry `predictions=0` on links between these views
when disabled. Merge estimates back into the announced date index when
loading older entries and omit expired predictions from history.

### Series and edition pages

List wholly predicted editions at the top of Events with a dashed left
bar, prediction label and matching year tab marked `??`. Generate a page
at the normal edition URL with a prominent prediction notice. Use the
meeting estimate on the series row, or a labeled deadline if only a
deadline falls in the window. Keep these generated pages separate from
the historical catalog so they add no map markers or plot data.

An announced edition with the same key takes over its URL. For expired
forecasts, reconstruct predictions as of January 1 of the current and
previous year using the current catalog. Redirect those keys to the
series overview if they have neither an active prediction nor a catalog
entry. Other missing URLs retain normal 404 behavior.

Keep estimates for announced editions on their individual pages.
On each edition page, show an estimated
meeting under When and group predicted deadlines with announced deadlines
by deliverable. Sort groups containing predictions by date. Keep the
catalog records unchanged and apply countdowns only to announced dates.

Include the year in date labels on these pages. Link each estimate to its
Calendar placement and each supporting edition to its historical page.
The Predictions filter applies to Timeline and Calendar only.

### Catalog overrides

Series settings can specify `every year`, `every 2 years`, another integer
interval such as `every 3 years`, or `2 times a year`. An explicit schedule
bypasses only the recurrence test. Use `skip` for whole years without
creating archive records. Record a documented cancellation on its edition.

```yaml
predictions:
  frequency: every 2 years
  skip: [2030]
editions:
  2026:
    predictions:
      exclude: [notification, extension]
  2028:
    status: canceled
```

Use `predictions: false` on a series or edition to disable estimates there.
Edition exclusions accept `conference`, `submission`, `submission-registration`,
`notification`, `camera-ready` and `extension`. Skipped and canceled editions
supply no observations. The checks also recognize legacy cancellation titles.

### Historical prediction evaluation

Run `pnpm evaluate:predictions 2025` to hold out edition years 2016–2025.
Omit the year for the ten most recent complete UTC years. Run
`pnpm test:predictions` for synthetic cases. This experiment leaves the site
and calendar feeds unchanged.

Require three distinct edition years with equal gaps to infer a meeting
every year or every 2 years. With fewer years, do not infer a new edition.
For a series meeting 2 times a year, require separate first-
and second-half meetings roughly six months apart for three years. Forecast
one cycle ahead. Count every forecast against catalog presence, including
those followed by a gap. Missing records can look like cancellations.
Exclude canceled titles and explicitly canceled editions. The catalog lacks
historical snapshots, so this simulates holding out whole editions, without
reconstructing when each announcement became public.

For date scoring, require the latest forecast to match the year and edition
count. Use at least two observations in the previous five cycles. Compare
local calendar dates shifted by edition year, including prior-year deadlines.
Compare the last observation, median, recency-weighted median (weights 5
through 1), and weighted median moved to the nearest weekday observed at
least 60% of the time. Compare offsets from a known conference start against
the median on the same paired sample. Duration is inclusive. The report
counts eligible dates as available and dates with sufficient history as scored.
Errors are absolute days except for the one-sided late rate.

Skip multiple meeting spans, labeled or tracked deadlines, ambiguous rounds,
approximate or provisional deadlines, and revisions other than explicit
extensions. Treat unspecified submissions as papers. Score original deadlines
separately from possible extensions. Test two or three extensions in the last
three comparable editions and report both thresholds. Extension length is
the median total delay among extended examples. Timing errors for extensions
are conditional on a correct prediction that an extension occurred. Missing
extension history can look like an unchanged deadline.

In the initial 2016–2025 run, weekday adjustment improved conference starts
within seven days from 51.4% to 56.0%. For paper submissions the previous
edition did best within seven days (57.2%), while weekday adjustment had
fewer estimates over a week late (17.6% versus 20.9%). Even after three
consecutive extensions, only 51 of 74 had another recorded extension.
Keep the original deadline prominent and label a possible extension separately.
Mark predicted dates and wholly predicted editions explicitly, with color as
a secondary cue. Reserve approximate and tentative labels for organizer data.

For duration, the last observed length matched 76.3% of 1,303 editions
versus 75.9% for the rounded median over up to five cycles. Mean absolute
errors were 0.343 and 0.318 days respectively. After a one-day increase,
73 of 124 kept the new duration, 49 shortened and 2 lengthened. Both
methods were exact 58.9% of the time on that subset.

#### History length and model selection

The final tables compare windows of one to ten cycles on the same eligible
dates as the five-cycle evaluation. Each window uses available observations
inside it, falling back to the latest observation if empty. Weights start
at the window length and decrease by one per observation. The completeMAE
column restricts mean absolute error to targets with ten observed cycles.
Within7 and late are percentages. Differences in days use paired errors
with approximate 95% margins clustered by series. These exploratory margins
do not adjust for comparing multiple models.

Select the model with the smallest accumulated absolute error before each
edition year, including backtests before the reporting period. Update scores
only after predicting the entire year. Compare global scores by milestone
(pooled), all milestones in a series (series), one milestone in a series
(entry), its last five scored examples (recent), and entry scores plus five
observations worth of pooled results (blended). Score each season separately.
Fall back to pooled results for unseen entries and the previous date when
no scores exist. This simulates edition order, not actual publication order.

For 2016–2025, five or six cycles worked well for conference starts and
three for paper deadlines. Per-series and per-entry selection did not
consistently beat fixed windows. Treat these as candidate defaults for
future validation. The experiment covers calendar dates, excluding duration
and extension length, and leaves the recurrence rule unchanged.

#### Predicting uncertainty

The final uncertainty tables use weekday-adjusted forecasts with six cycles
for starts and three for paper submissions. For each date, measure spread
over the previous five cycles by shifting available dates to the forecast
year and averaging their absolute distances from their median. Cap each
distance at 60 days. Compare this with up to five earlier absolute forecast
errors capped at 60 days (pooled mean for new entries, initially 14 days)
and the average of both scores.

Use only the previous ten edition years to rank each score within a date
type. Keep ties together at their midpoint rank. For the combined score,
use the 150 closest historical examples including ties, or all if fewer,
to estimate the chance of landing within 14 days and the 80th percentile
of absolute error. The interval extends that many days on either side.
Coverage measures dates retained among eligible forecasts. Interval hits
measure how often actual dates fall inside the predicted interval.

In 2016–2025, a spread cutoff of 12 days retained 73% of conference starts
and 74% of paper submissions. Of those, 81% and 82% respectively fell
within two weeks. This exploratory cutoff was selected on the evaluation
period. Validate on new editions before interpreting it as a probability.

#### Three-cycle fallback experiment

When five-cycle spread exceeds 12 days, recompute spread over the last
three cycles. The main comparison requires all three observations and
keeps the point estimate unchanged. Score the extra month-only forecasts
separately, counting a hit only in the correct calendar month and year.
The report also includes a variant with two observations and a schedule
change subset where both older dates lie at least 30 days on the same
side of the recent median. These are retrospective comparisons on the
date evaluation cohort, without simulating announcement availability.

For 2016–2025, the strict fallback added 120 starts and 75 paper deadlines.
Only 54% and 56% respectively had the right month. About one in five
additional forecasts missed by over 30 days. The adaptive rule above prioritizes
visibility for planning. The backtest reports the extra forecasts separately
by run length, including how often they missed by more than a month.

#### Date interval backtest

Run `pnpm --silent evaluate:predictions --intervals 2025` for JSON scores
over 2016–2025. Use the same historical trials, requiring two observations
in the latest three cycles for deadlines. Choose the point estimate and
spread tier from prior editions only. Compare alternative labels on the
same forecasts. This tests date accuracy without simulating publication
times or the 30-day cutoff.

Each score reports mean inclusive days, hits, and how often the actual date
fell before or after the window. Treat early, mid and late as days 1–10,
11–20 and 21–end. Spread multiples round up to whole days with a three-day
minimum. Rounded phrases expand both endpoints to whole parts of months.
The trial by tier uses ±7, 14, 21 and 42 days in order of increasing spread.
The legacy ≈ label has no defined width, so it has no coverage score.
In the 2016–2025 backtest these windows covered 2,149 of 2,732 deadlines
and 1,039 of 1,307 conference starts. The widths were chosen on this
sample. Coverage may differ for future dates and individual series.

#### Relative deadline backtest

Run `pnpm --silent evaluate:predictions --relative 2025` for the 2016–2025
comparison. For each eligible edition, take the median nonnegative gap
from at least two paired observations in the three preceding cycles.
Use original deadlines before extensions. Compare the adaptive calendar
estimate with adding the gap to either the actual earlier date or its
independent calendar estimate. Also test averaging each result with the
calendar estimate. All models in a comparison use the same held-out cases.
The known-date scenario assumes that date was available. The catalog
does not record when organizers published it. The experiment scores dates
before display cutoffs and ordering checks, excluding labeled or tracked rounds.

For 718 notifications, mean absolute error was 13.9 days with calendar
dates, 7.9 from known paper deadlines and 14.6 from predicted deadlines.
For 527 camera-ready dates with both comparisons available, error was
14.8 days with calendar dates, 10.7 from known paper deadlines and 7.6
from known notifications. Predicted anchors gave 15.8 and 15.6 days.

For extensions, require three consecutive delays with spread at most
12 days. Of 70 opportunities with a known submission date, 48 recorded
another extension. The median delay was within three days in 33 of those
48. Score timing separately from occurrence. The paired timing comparison
also requires an eligible predicted base date and compares against a
direct calendar estimate of the extended date.

## Open questions

- **Initial topic vocabulary.** Which categories should be top-level, where should Geometry sit, and which legacy labels should be merged or retired? Review representative records before bulk retagging.
- **Calendar scope and compatibility.** Which feeds should launch, and is arbitrary topic selection a launch requirement for subscriptions? Check legacy feed URLs and UIDs and test the handling of unknown-zone deadlines in calendar clients.
- **Schema edge cases.** Test one-offs, multiple editions per year, repeated milestones, mixed-currency fees, and overlapping statistics on a representative import before fixing the schema. The sample gives the intended shape, and the import should identify where extra fields or preserved notes are needed.
