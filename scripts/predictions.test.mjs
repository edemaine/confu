import { relativeTrials, relativeReport } from "./prediction-relative.mjs";
import { predictionActive } from "../src/lib/prediction-expiry.mjs";
import { interval, intervalReport } from "./prediction-intervals.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { nextEditions } from "../src/lib/recurrence.mjs";
import { recentRun } from "../src/lib/prediction-models.mjs";
import { selectModels, trial } from "./prediction-windows.mjs";
import { uncertainty, fallbackTable } from "./prediction-uncertainty.mjs";
import { createPredictionIndex } from "../src/lib/predictions.mjs";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { parse } from "yaml";
import { readFileSync } from "node:fs";
import {
  date,
  shift,
  estimates,
  radiusWeeks,
  extensionDays,
  milestones,
} from "../src/lib/prediction-models.mjs";

function history(years, months = ["04"]) {
  return new Map(
    years.map((y) => [
      y,
      months.map((m) => ({ dates: [{ start: y + "-" + m + "-01" }] })),
    ]),
  );
}
test("infer only the next regular cycle", () => {
  assert.deepEqual(nextEditions(history([2020, 2022, 2024])), [
    { frequency: "every 2 years", year: 2026, slot: 0 },
  ]);
  assert.deepEqual(nextEditions(history([2024, 2022, 2023])), [
    { frequency: "every year", year: 2025, slot: 0 },
  ]);
  for (const years of [
    [],
    [2024],
    [2022, 2024],
    [2023, 2024],
    [2021, 2022, 2024],
  ])
    assert.deepEqual(nextEditions(history(years)), []);
});
test("separate twice-yearly seasons and reject adjacent meetings", () => {
  const years = [2022, 2023, 2024];
  assert.deepEqual(
    nextEditions(history(years, ["09", "03"])),
    [0, 1].map((slot) => ({ frequency: "2 times a year", year: 2025, slot })),
  );
  assert.deepEqual(nextEditions(history(years, ["06", "07"])), []);
});
test("preserve local day, leap day boundary and previous-year submissions", () => {
  assert.equal(shift(date("2024-02-29"), 1), date("2025-02-28"));
  assert.equal(shift(date("2025-12-02T23:59:00-12:00"), 1), date("2026-12-02"));
});
test("move the weighted estimate to a recurring Monday", () => {
  const days = ["2024-06-03", "2023-06-05", "2022-06-06"].map((s, i) => ({
    actual: date(s),
    projected: shift(date(s), i + 1),
  }));
  assert.equal(estimates(days).weekday, date("2025-06-02"));
});
test("score original and cumulative extension separately", () => {
  const d = {
    milestone: "submission",
    at: "2025-05-15",
    previous: ["2025-05-08", "2025-05-01"].map((at) => ({
      at,
      reason: "extended",
    })),
  };
  const read = (...deadlines) =>
    milestones({ dates: [], deadlines }).get("paper");
  assert.deepEqual(read(d, { ...d, tracks: ["other"] }), {
    at: date("2025-05-01"),
    extension: 14,
  });
  assert.equal(read(d, d), undefined);
  assert.equal(
    read({ ...d, previous: [{ at: "2025-05-01", reason: "rescheduled" }] }),
    undefined,
  );
  assert.equal(extensionDays([7, 0, 9]), 8);
  assert.equal(extensionDays([7, 0, 0]), undefined);
});

test("select only on earlier years and separate series from milestones", () => {
  const row = (year, kind, previous, alternative) => ({
    year,
    kind,
    slot: 0,
    id: "A",
    errors: { previous, alternative },
  });
  const a = row(2019, "paper", 0, 3);
  const b = row(2019, "conference", 100, 0);
  const c = row(2020, "paper", 100, 0);
  selectModels([c, b, a]);
  assert.equal(a.choices.series, "previous");
  assert.equal(c.choices.series, "alternative");
  assert.equal(c.choices.entry, "previous");
});
test("cap history by cycles and preserve targets across missing years", () => {
  const cycles = Array.from({ length: 10 }, (_, i) =>
    i === 0
      ? undefined
      : {
          year: 2024 - i,
          values: new Map([["paper", { at: date(2024 - i + "-04-10") }]]),
        },
  );
  const t = trial("A", 0, 2025, "paper", date("2025-04-10"), cycles);
  assert.equal(t.complete, false);
  assert.equal(t.errors.previous, 0);
  assert.equal(t.errors.weighted10, 0);
});

test("calibration excludes the entire target year and keeps tied scores together", () => {
  const row = (id, year, error) => ({
    id,
    year,
    slot: 0,
    spread: 4,
    errors: { weekday3: error },
  });
  const [a, b] = uncertainty(
    [
      row("A", 2020, 90),
      row("B", 2020, 0),
      row("A", 2019, -7),
      row("B", 2019, 21),
    ],
    "weekday3",
    2020,
  );
  assert.equal(a.past, 7);
  assert.equal(b.past, 21);
  assert.equal(a.rank.spread, 0.5);
  assert.equal(a.probability, 0.5);
  assert.equal(b.radius, 21);
});
test("spread caps historical outliers and is independent of the held-out date", () => {
  const cycles = [0, 0, 120].map((delta, i) => ({
    year: 2023 - i,
    values: new Map([["paper", { at: date(2023 - i + "-05-01") + delta }]]),
  }));
  for (const actual of [0, 100])
    assert.equal(trial("A", 0, 2024, "paper", actual, cycles).spread, 20);
});

function meeting(year, extra = {}) {
  return {
    year: String(year),
    key: String(year),
    href: "/X/" + year + "/",
    dates: [{ start: year + "-06-10", end: year + "-06-12" }],
    deadlines: [{ milestone: "submission", at: year - 1 + "-12-10" }],
    ...extra,
  };
}
const regular = () => [meeting(2024), meeting(2025), meeting(2026)];
function predict(editions, predictions, today = "2026-11-01") {
  return createPredictionIndex(
    [{ id: "X", acronym: "X", href: "/X/", editions, predictions }],
    today,
  );
}
test("new editions use real history, last duration and an inclusive 18-month horizon", () => {
  const editions = regular();
  editions[2].dates[0].end = "2026-06-13";
  const snapshot = structuredClone(editions);
  const entries = predict(editions);
  assert.deepEqual(
    entries.map((e) => e.date),
    ["2026-12-10", "2027-06-10"],
  );
  assert.equal(entries[1].ends, "2027-06-13");
  assert.ok(
    entries.every(
      (e) =>
        e.predictedEdition &&
        e.href === "/X/2027/" &&
        e.prediction.sources.every((s) => Number(s.edition) <= 2026),
    ),
  );
  assert.deepEqual(editions, snapshot);
  assert.equal(
    predict([...editions, meeting(2027)], undefined, "2026-12-10").at(-1).date,
    "2028-06-10",
  );
  assert.equal(
    predict([...editions, meeting(2027)], undefined, "2026-12-09").at(-1).date,
    "2027-12-10",
  );
  assert.throws(() => predict(editions, undefined, "2026-02-30"));
});
test("announced editions can have missing dates alongside one new edition", () => {
  const next = meeting(2027, { deadlines: [] });
  assert.deepEqual(
    predict([...regular(), next]).map((e) => [e.year, e.predictedEdition]),
    [
      [2027, false],
      [2028, true],
    ],
  );
});
test("a predicted URL becomes the announced edition URL without changing its history", () => {
  const past = regular();
  const [forecast] = predict(past);
  const announced = meeting(2027, { deadlines: [] });
  const [filled] = predict([...past, announced]);
  assert.equal(forecast.href, announced.href);
  assert.equal(filled.href, forecast.href);
  assert.equal(filled.predictedEdition, false);
  assert.equal(filled.uid, forecast.uid);
  const [prefixed] = createPredictionIndex(
    [{ id: "X", href: "/confu/X/", editions: past }],
    "2026-11-01",
  );
  assert.equal(prefixed.href, "/confu/X/2027/");
  assert.equal(prefixed.seriesHref, "/confu/X/");
});
test("two observations can fill a known edition without inferring another", () => {
  const past = [meeting(2022), meeting(2026)];
  assert.deepEqual(predict(past), []);
  const next = meeting(2027, { deadlines: [], location: "Paris" });
  const [entry] = predict([...past, next]);
  assert.equal(entry.location, "Paris");
  assert.equal(entry.predictedEdition, false);
  assert.equal(entry.href, "/X/2027/");
  assert.equal(entry.deadline.at, "2026-12-10");
  for (const d of [
    { status: "postponed" },
    { status: "tentative", at: "2026-12-20" },
    { at: { month: "2026-12" } },
  ]) {
    next.deadlines = [{ milestone: "submission", ...d }];
    assert.deepEqual(predict([...past, next]), []);
  }
});
test("skip, cancellation, exclusion, frequency and disabled overrides", () => {
  assert.deepEqual(predict(regular(), false), []);
  assert.deepEqual(
    predict(regular().slice(1), { frequency: "every 2 years" }).map(
      (e) => e.year,
    ),
    [2028],
  );
  assert.deepEqual(
    predict([meeting(2021), meeting(2024)], { frequency: "every 3 years" }).map(
      (e) => e.year,
    ),
    [2027, 2027],
  );
  for (const options of [
    { status: "canceled" },
    { predictions: false },
    { predictions: { exclude: ["submission", "conference"] } },
  ]) {
    const next = meeting(2027, { ...options, deadlines: [], dates: [] });
    assert.deepEqual(
      predict([...regular(), next]).map((e) => e.year),
      [2028],
    );
  }
  assert.deepEqual(
    predict(regular(), { skip: [2027] }).map((e) => e.year),
    [2028],
  );
  assert.deepEqual(predict(regular(), undefined, "2030-01-01"), []);
});
test("possible extensions require all three and respect an announced original", () => {
  const past = regular();
  for (const e of past) {
    const d = e.deadlines[0];
    d.previous = [{ at: d.at, reason: "extended" }];
    d.at = e.year - 1 + "-12-17";
  }
  const first = predict(past).filter((e) => e.year === 2027 && e.deadline);
  assert.deepEqual(
    first.map((e) => e.date),
    ["2026-12-10", "2026-12-17"],
  );
  assert.equal(first[1].prediction.extensionDays, 7);
  const target = meeting(2027);
  target.deadlines[0].at = "2026-12-11";
  const forTarget = () =>
    predict([...past, target]).filter((e) => e.year === 2027);
  assert.deepEqual(
    forTarget().map((e) => e.date),
    ["2026-12-18"],
  );
  target.predictions = { exclude: ["extension"] };
  assert.deepEqual(forTarget(), []);
  delete target.predictions;
  delete past[0].deadlines[0].previous;
  assert.deepEqual(forTarget(), []);
});
test("separate two seasons, including a partially announced year", () => {
  const past = regular().flatMap((e) => [
    e,
    meeting(e.year, {
      key: e.key + "-fall",
      dates: [{ start: e.year + "-11-10" }],
      deadlines: [],
    }),
  ]);
  const entries = predict([...past, meeting(2027)], undefined, "2027-05-10");
  assert.deepEqual(
    [...new Set(entries.map((e) => e.href))],
    ["/X/2027-fall/", "/X/2028-spring/"],
  );
  assert.deepEqual(
    [...new Set(entries.map((e) => e.editionKey))],
    ["2027-fall", "2028-spring"],
  );
});
test("track matching preserves a missing track and suppresses duplicate rounds", () => {
  const past = regular();
  for (const e of past) {
    const d = e.deadlines[0];
    e.deadlines = ["A", "B", "C", "C"].map((track) => ({ ...d, track }));
  }
  const target = meeting(2027);
  target.deadlines[0].tracks = ["A"];
  const rows = predict([...past, target]).filter((e) => e.year === 2027);
  assert.deepEqual(
    rows.map((e) => e.deadline.tracks),
    [["B"]],
  );
});
test("planning windows use inclusive spread cutoffs", () => {
  assert.deepEqual(
    [0, 3, 3.1, 7, 7.1, 12, 12.1].map(radiusWeeks),
    [1, 1, 2, 2, 3, 3, 6],
  );
});

test("predicted starts include a planning window in weeks", () => {
  for (const [delta, weeks] of [
    [0, 1],
    [12, 2],
    [24, 3],
    [50, 6],
  ]) {
    const past = regular();
    past[0].dates[0].start = new Date(
      Date.parse("2024-06-10") - delta * 86400000,
    )
      .toISOString()
      .slice(0, 10);
    assert.equal(
      predict(past).find((e) => e.span)?.prediction.radiusWeeks,
      weeks,
    );
  }
});

test("catalog schema validates schedule, cancellation and exclusion overrides", () => {
  const ajv = new Ajv({ strict: true });
  addFormats(ajv);
  const validate = ajv.compile(
    parse(readFileSync("data/schema/series.yaml", "utf8")),
  );
  const record = {
    id: "X",
    title: "Example",
    acronym: "X",
    editions: {
      2027: { status: "canceled" },
      2028: { predictions: { exclude: ["conference", "extension"] } },
    },
  };
  for (const frequency of [
    "every year",
    "every 2 years",
    "every 10 years",
    "2 times a year",
  ]) {
    assert.ok(
      validate({ ...record, predictions: { frequency, skip: [2030] } }),
      ajv.errorsText(validate.errors),
    );
  }
  for (const predictions of [
    true,
    { frequency: "every 0 years" },
    { skip: [2028, 2028] },
    { skip: ["2028"] },
    { unknown: 1 },
  ]) {
    assert.equal(validate({ ...record, predictions }), false);
  }
  record.editions[2028].predictions.exclude = ["typo"];
  assert.equal(validate(record), false);
});

test("erratic extensions do not inherit the precision of a known deadline", () => {
  const past = regular();
  for (const e of past) {
    const d = e.deadlines[0];
    d.previous = [{ at: d.at, reason: "extended" }];
    d.at = e.year === "2025" ? "2025-02-18" : e.year - 1 + "-12-17";
  }
  const rows = predict([...past, meeting(2027)]);
  assert.ok(!rows.some((e) => e.year === 2027));
});

test("stop after a missed meeting, but allow explicit gaps", () => {
  const past = regular();
  assert.deepEqual(predict(past, undefined, "2027-06-11"), []);
  assert.deepEqual(
    predict(past, { frequency: "every year" }, "2027-06-11"),
    [],
  );
  assert.ok(
    predict(past, { skip: [2027] }, "2027-06-11").some((e) => e.year === 2028),
  );
  assert.ok(
    predict(
      [...past, meeting(2027, { status: "canceled" })],
      undefined,
      "2027-06-11",
    ).some((e) => e.year === 2028),
  );
});
test("predict later milestones independently even after a predicted submission expires", () => {
  const past = regular();
  for (const e of past) {
    e.deadlines.push(
      { milestone: "notification", at: e.year + "-02-01" },
      { milestone: "camera-ready", at: e.year + "-04-01" },
    );
  }
  const milestonesFor = (editions, today) =>
    predict(editions, undefined, today)
      .filter((e) => e.year === 2027 && e.deadline)
      .map((e) => e.deadline.milestone);
  assert.deepEqual(milestonesFor(past, "2026-11-09"), [
    "submission",
    "notification",
    "camera-ready",
  ]);
  assert.deepEqual(milestonesFor(past, "2026-11-10"), [
    "notification",
    "camera-ready",
  ]);
  assert.ok(
    predict(past).every((e) => e.predictedEdition && !e.prediction.relative),
  );
  assert.deepEqual(milestonesFor(past, "2027-01-02"), ["camera-ready"]);
  assert.deepEqual(
    milestonesFor([...past, meeting(2027, { deadlines: [] })], "2026-11-10"),
    ["notification", "camera-ready"],
  );
});
test("even a long possible extension expires at the original instant", () => {
  const past = regular();
  for (const e of past) {
    const d = e.deadlines[0];
    d.previous = [{ at: d.at, reason: "extended" }];
    d.at = e.year + "-01-20";
  }
  const target = meeting(2027);
  const at = "2026-12-10T23:59:00-12:00";
  target.deadlines[0].at = at;
  const hasExtension = (ms) =>
    createPredictionIndex(
      [{ id: "X", editions: [...past, target] }],
      "2026-12-11",
      ms,
    ).some((e) => e.year === 2027 && e.prediction.extensionDays);
  assert.ok(hasExtension(Date.parse(at) - 1));
  assert.ok(!hasExtension(Date.parse(at)));
  assert.ok(
    !predict(past, undefined, "2026-11-10").some(
      (e) => e.year === 2027 && e.prediction.extensionDays,
    ),
  );
});

test("three-cycle fallback detects a shift and scores the actual month boundary", () => {
  const cycles = ["02-27", "03-05", "04-01", "06-30", "06-30"].map((md, i) => ({
    year: 2026 - i,
    values: new Map([["paper", { at: date(2026 - i + "-" + md) }]]),
  }));
  const row = trial("X", 0, 2027, "paper", date("2027-02-28"), cycles);
  assert.ok(row.spread > 12);
  assert.equal(row.recentSpread, 11);
  assert.equal(row.shifted, true);
  const table = fallbackTable([row], "weekday3");
  assert.equal(table["three observations"].within14, "100.0");
  assert.equal(table["three observations"].rightMonth, "0.0");
  cycles[2] = undefined;
  const sparse = trial("X", 0, 2027, "paper", date("2027-02-28"), cycles);
  assert.equal(sparse.shifted, false);
  assert.equal(
    fallbackTable([sparse], "weekday3")["three observations"],
    undefined,
  );
});

test("select the longest complete recent run before seeing the target", () => {
  const run = (...days) =>
    recentRun(
      days.map((projected) => (projected == null ? undefined : { projected })),
    );
  assert.equal(run(0, 24, 80, 80, 80), 2);
  assert.equal(run(0, 25, 0, 80, 80), 3);
  assert.equal(run(0, 90, 90, 90, 90), 5);
  assert.equal(run(0, 90, 90, 90, 120), 1);
  assert.equal(run(0, 1, null, 2, 3), 2);
  assert.equal(run(null, 1, 2, 3), 0);
});

test("one recent deadline repeats the calendar date without relaxing cadence or cutoff", () => {
  const past = regular();
  past[2].deadlines[0].at = "2026-03-05";
  const deadline = (today) =>
    predict(past, undefined, today).find((e) => e.deadline && e.year === 2027);
  const entry = deadline("2027-02-02");
  assert.equal(entry.date, "2027-03-05");
  assert.equal(entry.prediction.recentCount, 1);
  assert.equal(entry.prediction.radiusWeeks, 6);
  assert.equal(entry.prediction.sources.length, 3);
  assert.equal(deadline("2027-02-03"), undefined);
  assert.deepEqual(predict(past.slice(1)), []);
  past[2].deadlines = [];
  past[1].deadlines[0].at = "2025-03-05";
  assert.equal(deadline("2027-02-02"), undefined);
});

test("adaptive dates use the longest qualifying run for each field", () => {
  const past = [meeting(2022), meeting(2023), ...regular()];
  for (const e of past.slice(-3)) e.deadlines[0].at = e.year + "-03-05";
  for (const e of past.slice(-2)) e.dates = [{ start: e.year + "-08-01" }];
  const entries = predict(past).filter((e) => e.year === 2027);
  assert.deepEqual(
    entries.map((e) => [
      e.date,
      e.prediction.recentCount,
      e.prediction.radiusWeeks,
    ]),
    [
      ["2027-03-05", 3, 6],
      ["2027-08-01", 2, 6],
    ],
  );
});

test("centered and rounded intervals cross calendar boundaries", () => {
  assert.deepEqual(interval(date("2027-05-03"), 5), [
    date("2027-04-28"),
    date("2027-05-08"),
  ]);
  assert.deepEqual(interval(date("2027-05-03"), 5, true), [
    date("2027-04-21"),
    date("2027-05-10"),
  ]);
  assert.deepEqual(interval(date("2024-02-28"), 3, true), [
    date("2024-02-21"),
    date("2024-03-10"),
  ]);
  assert.deepEqual(interval(date("2026-12-31"), 1, true), [
    date("2026-12-21"),
    date("2027-01-10"),
  ]);
});

test("interval scores include endpoints and count earlier deadlines separately", () => {
  const rows = [5, -5, 6].map((error) => ({
    year: 2027,
    kind: "paper",
    recentCount: 3,
    spread: 4.6,
    actual: date("2027-05-03") - error,
    errors: { weekday3: error },
  }));
  const { scores } = intervalReport(rows, 2027).paper.part;
  assert.deepEqual(scores["±5"], { days: 11, hits: 2, early: 1, late: 0 });
  assert.equal(scores.legacy.hits, 1);
  assert.equal(scores["by tier"].days, 29);
  assert.equal(scores["1× rounded"].hits, 3);
});

test("expire shifted meetings by their prediction and each season separately", () => {
  const past = regular();
  past[2].dates = [{ start: "2026-11-07" }];
  assert.equal(predict(past, undefined, "2027-10-24")[0].date, "2027-11-07");
  assert.deepEqual(predict(past, undefined, "2027-11-08"), []);
  const pairs = regular().flatMap((e) => [
    e,
    meeting(e.year, {
      key: e.key + "-fall",
      dates: [{ start: e.year + "-11-10" }],
      deadlines: [],
    }),
  ]);
  assert.deepEqual(
    predict(pairs, undefined, "2027-06-11").map((e) => e.date),
    ["2027-11-10"],
  );
});

test("omit aid forecasts without relabeling generic submissions or changing published data", () => {
  const past = regular();
  for (const e of past) {
    for (const milestone of ["submission", "notification"])
      e.deadlines.push({
        milestone,
        label: "Financial aid applications",
        at: e.year + "-03-01",
      });
    e.deadlines.push({
      milestone: "submission",
      tracks: ["Financial aid"],
      at: e.year + "-03-01",
    });
  }
  const snapshot = structuredClone(past);
  const rows = predict([...past, meeting(2027, { deadlines: [] })]).filter(
    (e) => e.year === 2027,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].deadline.deliverable, undefined);
  assert.deepEqual(past, snapshot);
});

test("respect announced dates, prefer earlier stages and keep independent tracks", () => {
  const past = regular();
  for (const e of past) {
    e.deadlines.push(
      { milestone: "notification", at: e.year + "-03-21" },
      { milestone: "camera-ready", at: e.year + "-03-03" },
      { milestone: "camera-ready", tracks: ["B"], at: e.year + "-03-03" },
    );
  }
  const forecasts = (deadlines) =>
    predict([...past, meeting(2027, { deadlines })])
      .filter((e) => e.year === 2027)
      .map((e) => e.deadline.milestone + (e.deadline.tracks ?? ""))
      .sort();
  assert.deepEqual(forecasts([]), [
    "camera-readyB",
    "notification",
    "submission",
  ]);
  assert.deepEqual(
    forecasts([{ milestone: "camera-ready", at: "2027-03-02" }]),
    ["submission"],
  );
  assert.deepEqual(
    forecasts([{ milestone: "notification", at: "2026-12-01" }]),
    ["camera-ready", "camera-readyB"],
  );
});

test("shared notifications constrain overlapping tracks in the same round only", () => {
  const past = regular();
  for (const e of past) {
    e.deadlines = [
      { track: "A" },
      { tracks: ["B", "C"] },
      { tracks: ["D"] },
      { tracks: ["A"], label: "Second round" },
    ].map((scope) => ({
      ...scope,
      milestone: "camera-ready",
      at: e.year + "-03-10",
    }));
  }
  const target = meeting(2027, {
    deadlines: [
      { milestone: "notification", tracks: ["A", "B"], at: "2027-04-10" },
    ],
  });
  assert.deepEqual(
    predict([...past, target])
      .filter((e) => e.year === 2027)
      .map(({ deadline: d }) => d.label ?? d.tracks.join(","))
      .sort(),
    ["D", "Second round"],
  );
});

test("approximate announcements rule out only definite ordering conflicts", () => {
  function kept(milestone, day, at) {
    const past = regular();
    for (const e of past) e.deadlines = [{ milestone, at: e.year + "-" + day }];
    const target = meeting(2027, {
      deadlines: [{ milestone: "notification", at }],
    });
    return predict([...past, target]).some((e) => e.year === 2027);
  }
  const april = { month: "2027-04" };
  assert.equal(kept("camera-ready", "03-10", april), false);
  assert.equal(kept("camera-ready", "04-01", april), true);
  assert.equal(kept("submission", "04-30", april), true);
  assert.equal(kept("submission", "05-01", april), false);
  assert.equal(kept("submission", "04-11", { ...april, part: "early" }), false);
  assert.equal(kept("camera-ready", "04-11", { ...april, part: "mid" }), true);
  assert.equal(kept("submission", "04-21", { ...april, part: "mid" }), false);
  assert.equal(
    kept("camera-ready", "04-20", { ...april, part: "late" }),
    false,
  );
});

test("the browser honors cutoff days and exact extension expiration", () => {
  const instant = Date.parse("2027-01-25T06:00:00Z");
  const p = {
    cutoff: "2027-02-01",
    baseInstant: instant,
    baseDate: "2027-01-24",
  };
  assert.ok(predictionActive(p, "2027-01-25", instant - 1));
  assert.ok(!predictionActive(p, "2027-01-25", instant));
  assert.ok(!predictionActive({ cutoff: "2027-02-01" }, "2027-02-01", instant));
  assert.ok(
    !predictionActive({ ...p, baseInstant: undefined }, "2027-01-25", instant),
  );
});

test("relative forecasts use only prior gaps, and separate known and estimated dates", () => {
  function edition(year, shift, extra = 7) {
    const start = date(year + "-02-01") + shift;
    return {
      year,
      values: new Map([
        ["paper", { at: start, extension: extra }],
        ["notification", { at: start + 30, extension: 0 }],
        ["camera-ready", { at: start + 40, extension: 0 }],
      ]),
    };
  }
  const cycles = [2025, 2024, 2023].map((y) => edition(y, 0));
  const target = edition(2026, 20);
  const report = relativeReport(relativeTrials(target, cycles));
  const notice = report["paper → notification"].models;
  assert.equal(notice.known.mae, 0);
  assert.equal(notice.predicted.mae, 20);
  assert.equal(report["camera-ready shared"].models.knownNotice.mae, 0);
  assert.equal(report["submission → extended"].models.known.mae, 0);
  target.values.get("notification").at += 12;
  assert.equal(
    relativeReport(relativeTrials(target, cycles))["paper → notification"]
      .models.known.mae,
    12,
  );
  const noExtension = relativeReport(
    relativeTrials(edition(2026, 0, 0), cycles),
  );
  assert.equal(noExtension.extension.extended, 0);
  assert.equal(noExtension["submission → extended"], undefined);
  cycles[1].values.delete("paper");
  cycles[2].values.delete("paper");
  assert.equal(
    relativeReport(relativeTrials(target, cycles))["paper → notification"],
    undefined,
  );
});

function pairedHistory() {
  return regular().map((e) =>
    meeting(e.year, {
      deadlines: [
        {
          milestone: "submission",
          deliverable: "paper",
          at: e.year + "-03-08",
          previous: [{ at: e.year + "-03-01", reason: "extended" }],
        },
        { milestone: "notification", at: e.year + "-04-01" },
        { milestone: "camera-ready", at: e.year + "-04-15" },
      ],
    }),
  );
}

test("use the original submission without chaining a predicted notification", () => {
  const past = pairedHistory();
  const target = meeting(2027, {
    deadlines: [
      {
        milestone: "submission",
        at: "2027-03-20",
        previous: [{ reason: "extended", at: "2027-03-10" }],
      },
    ],
  });
  const entries = predict([...past, target]).filter((e) => e.year === 2027);
  assert.deepEqual(
    entries.map((e) => [
      e.date,
      e.prediction.relative.milestone,
      e.prediction.relative.days,
      e.prediction.radiusWeeks,
    ]),
    [
      ["2027-04-10", "submission", 31, 1],
      ["2027-04-24", "submission", 45, 2],
    ],
  );
  assert.equal(entries[0].prediction.sources[0].from, "2026-03-01");
  assert.equal(entries[0].prediction.relative.date, "2027-03-10");
  target.deadlines.push({ milestone: "notification", at: "2027-04-20" });
  const camera = predict([...past, target]).find((e) => e.year === 2027);
  assert.equal(camera.date, "2027-05-04");
  assert.equal(camera.prediction.relative.milestone, "notification");
  assert.equal(camera.prediction.radiusWeeks, 1);
  assert.equal(camera.uid, entries[1].uid);
});

test("require two recent matched pairs and fall back from notification to submission to calendar", () => {
  const past = pairedHistory();
  const target = meeting(2027, {
    deadlines: [
      { milestone: "submission", at: "2027-03-10" },
      { milestone: "notification", at: "2027-04-02" },
    ],
  });
  const camera = () =>
    predict([...past, target]).find(
      (e) => e.year === 2027 && e.deadline?.milestone === "camera-ready",
    );
  past[0].deadlines[1].tracks = ["other"];
  assert.equal(camera().prediction.sources.length, 2);
  past[1].deadlines[1].label = "different round";
  assert.equal(camera().prediction.relative.milestone, "submission");
  target.deadlines[0].status = "tentative";
  assert.equal(camera().prediction.relative, undefined);
  delete target.deadlines[0].status;
  target.deadlines[0].at = { month: "2027-03" };
  assert.equal(camera().prediction.relative, undefined);
  target.deadlines[0].at = "2027-03-10";
  target.deadlines.push({ ...target.deadlines[0] });
  assert.equal(camera().prediction.relative, undefined);
});

test("relative forecasts respect the cutoff, conference start and announced placeholders", () => {
  const past = pairedHistory();
  const target = meeting(2027, {
    deadlines: [{ milestone: "submission", at: "2027-03-10" }],
  });
  const rows = (today) =>
    predict([...past, target], undefined, today).filter((e) => e.year === 2027);
  assert.deepEqual(
    rows("2027-03-10").map((e) => e.date),
    ["2027-04-10", "2027-04-24"],
  );
  assert.deepEqual(
    rows("2027-03-11").map((e) => e.date),
    ["2027-04-24"],
  );
  target.dates = [{ start: "2027-04-24" }];
  target.deadlines.push({ milestone: "notification", status: "postponed" });
  assert.deepEqual(rows("2027-03-10"), []);
});
