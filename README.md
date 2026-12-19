# Confu

[Confu](https://confu.org/) helps researchers track upcoming conference and workshop deadlines and explore how these events have evolved over time. It currently focuses on theoretical computer science. The catalog is public on GitHub, where anyone can propose edits for review.

Confu is a rewrite of Erik Demaine’s List of Events. Read more [about Confu](https://confu.org/about/) or browse the archived [Perl and Python implementations and original catalog](https://github.com/edemaine/confu-old).

## Using Confu

- **[Timeline](https://confu.org/)** lists upcoming conferences and deadlines. Use **Show** to select date types and **Show earlier dates** to browse the past.
- **[Calendar](https://confu.org/calendar/)** shows the same dates one month at a time. Clicking a date in Timeline or on an event page opens it in Calendar.
- **[Events](https://confu.org/events/)** lists series alphabetically. Open a series and choose a year for dates, venues, calls for papers, proceedings, committees, and plenary speakers where available. Series pages also show venue maps and plots of paper counts, acceptance rates, and registration counts when the data supports them.
- The **[Topics guide](https://confu.org/topics/)** explains the topics in the **Topics** filter, with links to matching events and related arXiv categories.

Timeline and Calendar show predictions by default. Dashed labels distinguish a **Predicted date** for a known event, a **Predicted edition** with no announcement in the catalog, and a **Possible extension**. On Timeline, a **?** after the date marks a prediction for a known edition and **??** marks a predicted edition. Select the question mark or the dashed label to see the dates behind the estimate. Uncheck **Predictions** to hide estimates. Predictions have no countdowns.

Series pages mark predicted editions with **??** in the year tabs and **Events** list. Select the year or event name to open its edition page. Look under **When** and **Deadlines** for estimates. Select a dashed label to see the previous editions used for the estimate. Dates include the year because submissions can fall in the preceding year.

The header on each series and edition page links to GitHub. **History** shows changes to the series data file, and hovering over it gives the date of the latest change. **Raw** opens the YAML file. **Edit** opens GitHub’s editor so you can propose a change in a pull request. **Report** opens an issue draft with the series or edition and a link to the page already filled in.

The search box matches event acronyms (including former ones), titles, years, locations, and topics. Check **People** beneath the search box while typing to also search committee members and plenary speakers. This loads a separate index on demand. **Topics** filters events by subject. Search and filter settings can be shared by copying the URL.

In Timeline or Calendar, open **iCalendar** to download the filtered dates as an `.ics` file. Use the [iCalendar subscriptions page](https://confu.org/ical/) to subscribe to all announced dates, conferences, or submission deadlines in your calendar app. Add [Predictions only](https://confu.org/ical/feeds/predictions.ics) as a separate calendar to give estimates their own color. One-time downloads exclude predictions.

## Related sites

Confu is not alone in tracking research conferences. Here are a few other sites and what each does well.

- **[Conferences in Theoretical Computer Science](https://tcs-conf.github.io/)** puts page limits and formatting rules right next to submission deadlines. Organizers can also share tentative dates to avoid scheduling conflicts.
- **[ConfSearch](https://confsearch.ethz.ch/)** shows on a timeline whether you’ll hear back from one conference before the next submission deadline. Some listings are years out of date. [Samuel Bohl’s 2024 rewrite](https://github.com/samuelbohl/confsearch) is open source.
- **[Research Conference Deadlines](https://conference-deadlines.github.io/)** shows deadlines in your time zone and offers iCalendar feeds by research area across computer science. Select **Only announced deadlines** to hide conferences whose next deadline is still unknown.
- **[The Paper Clock](https://trybibby.com/conference-deadlines)** from Bibby is especially useful for AI and machine learning. Its countdowns cover several stages of peer review, including rebuttals and final decisions.
- **[CSConferences](https://csconferences.org/)** lets you plot submission counts and acceptance rates for several conferences on the same chart. You can follow each figure back to its source.
- **[dblp](https://dblp.org/db/conf/)** is handy for finding papers from a particular conference. Series pages such as [STOC](https://dblp.org/db/conf/stoc/index.html) link to tables of contents for past editions.

## Roadmap

- [x] Timeline, monthly calendar, and searchable archive with edition pages.
- [x] Calendar downloads and subscriptions, venue maps, and historical plots.
- [ ] Backfill missing historical dates and review topic assignments.
- [x] Build and deploy to GitHub Pages on pushes to `main` and on a daily schedule.
- [x] Validate proposed data edits in CI before merge.
- [x] Link to series data, history, editing, and reporting on GitHub.
- [ ] Add a submission form that opens pull requests for new events and corrections.

## Development

Use **Node.js 22.12 or later** and **pnpm 10.34.3**, the version pinned in [package.json](package.json).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:4321 for the development site. Use these commands to generate and preview the production site.

```sh
pnpm build
pnpm preview
```

The build writes static pages, indexes, maps, and calendar feeds to `dist/`.

### Deployment

The [Pages workflow](.github/workflows/pages.yml) publishes the site on pushes to `main`, daily, or when run manually from the Actions tab. The build uses the domain and path reported by GitHub Pages, so it can run at [the project’s Pages URL](https://edemaine.github.io/confu/) or at the root of a custom domain. After configuring a custom domain in Pages and updating DNS, rerun the workflow to build for the new address.

### Contributing event data

To propose a change, update the relevant file in [data/series/](data/series/) and open a pull request. Each file holds shared information about a series and an `editions` mapping keyed by year or edition ID. Link to the source for new facts when available, such as a call for papers or proceedings preface.

Preserve acronym capitalization, as in `EuroCG`. Every series acronym, edition acronym, and entry in `formerIds` must contain at least one uppercase letter.

Run `pnpm format:data` to format the YAML with Prettier and `pnpm check:data` to validate it against the [schemas](data/schema/), check topic slugs against [data/topics.yaml](data/topics.yaml), check calendar IDs, and verify that physical locations can be mapped. If a venue fails location validation, update [data/location-coordinates.yaml](data/location-coordinates.yaml) or record an explicit exception as described in [DESIGN.md](DESIGN.md).

The [CI workflow](.github/workflows/check.yml) checks data and formatting on pull requests and pushes to `main`. Pull requests also build the site. Publishing runs separately and depends on the Pages build.

### Date predictions

Run `pnpm --silent predictions` to inspect the next 18 months of estimates
as JSON.
Confu uses three regular edition years to infer a new meeting and two
comparable observations to fill a missing date. It predicts one unannounced
edition per series, or one per season for meetings held twice a year.
Notification and camera-ready estimates use historical gaps from an
announced submission or notification date when available. Otherwise,
Confu predicts each milestone independently. It favors recent dates,
accounts for recurring weekdays and uses a shorter recent history when
dates vary widely. Predictions show a planning window of ±1, 2, 3 or 6
weeks. Open the question mark for the date range and prior editions.
Estimates based on just one or two recent editions flag low confidence.
See [Date predictions](DESIGN.md#date-predictions) for precision, recurring
extensions, schedule overrides and cancellations. Run `pnpm test:predictions`
for tests and `pnpm evaluate:predictions 2025` for the 2016–2025 backtest.
Use `pnpm --silent evaluate:predictions --relative 2025` to compare
calendar estimates with historical gaps between deadlines.

## Technology and layout

Astro builds the YAML catalog into a static site that can be hosted without a database or application server. Interactive components use Solid, most application logic is written in Civet, and styles use Sass. The browser handles filtering and plots.

| Path | Contents |
| --- | --- |
| [`data/series/`](data/series/) | One YAML file per event series |
| [`data/location-coordinates.yaml`](data/location-coordinates.yaml) | Coordinates and aliases for venue maps |
| [`data/schema/`](data/schema/) | JSON Schemas written in YAML for the catalog and coordinates |
| [`src/pages/`](src/pages/) and [`src/layouts/`](src/layouts/) | Astro routes, layouts, and static endpoints |
| [`src/components/`](src/components/) and [`src/styles/`](src/styles/) | Solid components written in Civet and Sass styles |
| [`src/lib/`](src/lib/) | Catalog loading, indexing, search, calendar logic, and formatting |
| [`scripts/import-legacy.civet`](scripts/import-legacy.civet) | Migration from the original catalog to YAML |

[DESIGN.md](DESIGN.md) describes the data model, legacy import, and review and publishing workflow. The project is available under the [MIT License](LICENSE).
