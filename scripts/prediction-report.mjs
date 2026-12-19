import { relativeTrials, relativeReport } from "./prediction-relative.mjs";
import { intervalReport } from "./prediction-intervals.mjs";
import { reportUncertainty } from "./prediction-uncertainty.mjs";
import { trial, compare } from "./prediction-windows.mjs";
import { nextEditions } from "../src/lib/recurrence.mjs";
import {
  estimates,
  extensionDays,
  median,
  milestones,
  shift,
} from "../src/lib/prediction-models.mjs";

const pct = (n, total) => (total ? ((100 * n) / total).toFixed(1) + "%" : "—");
const order = (a, b) =>
  (a.dates[0]?.start ?? "").localeCompare(b.dates[0]?.start ?? "");

export function evaluate(series, end, report) {
  if (!Number.isInteger(end) || end < 1900 || end > 9999)
    throw Error("Expected a final edition year");
  const trials = [];
  const relative = [];
  const afterIncrease = { shorter: 0, same: 0, longer: 0 };
  const errors = new Map();
  const counts = new Map();
  const recurrence = Object.fromEntries(
    ["every year", "every 2 years", "2 times a year"].map((k) => [
      k,
      { predicted: 0, matched: 0 },
    ]),
  );
  let strictFlags = 0,
    strictHits = 0;
  let editions = 0,
    extended = 0,
    flags = 0,
    hits = 0;
  function score(kind, method, error) {
    const key = kind + " / " + method;
    if (!errors.has(key)) errors.set(key, []);
    errors.get(key).push(error);
  }
  for (const item of series) {
    const byYear = new Map();
    for (const e of item.editions) {
      const year = Number(e.year);
      if (
        !year ||
        year > end ||
        /\bcancell?ed\b/i.test(e.title) ||
        e.status === "canceled"
      )
        continue;
      if (!byYear.has(year)) byYear.set(year, []);
      byYear.get(year).push({ ...e, year, values: milestones(e) });
    }
    const history = new Map();
    for (const group of byYear.values()) group.sort(order);
    for (const [year, group] of [...byYear].sort(([a], [b]) => a - b)) {
      const forecasts = nextEditions(history);
      for (const [slot, target] of group.entries()) {
        if (year >= end - 9) editions++;
        const forecast = forecasts.find(
          (f) => f.year === year && f.slot === slot,
        );
        const size = forecasts.length;
        const cycles = [];
        if (forecast && group.length === size) {
          const step = forecast.frequency === "every 2 years" ? 2 : 1;
          for (let y = year - step; y >= year - 10 * step; y -= step) {
            const prior = history.get(y);
            cycles.push(prior?.length === size ? prior[slot] : undefined);
          }
        }
        if (report === "relative") {
          if (year >= end - 9 && cycles.length)
            relative.push(...relativeTrials(target, cycles));
          continue;
        }
        const past = cycles.slice(0, 5).filter(Boolean);
        for (const [kind, value] of target.values) {
          if (
            kind !== "duration" &&
            past.filter((e) => e.values.has(kind)).length >= 2
          )
            trials.push(trial(item.id, slot, year, kind, value.at, cycles));
          if (year < end - 9) continue;
          if (!counts.has(kind)) counts.set(kind, { available: 0, scored: 0 });
          const count = counts.get(kind);
          count.available++;
          const samples = past.filter((e) => e.values.has(kind));
          if (samples.length < 2) continue;
          count.scored++;
          const actual = value.at;
          const values = samples.map((e) => e.values.get(kind).at);
          if (kind === "duration") {
            const last = values[0];
            const typical = Math.round(median(values));
            score(kind, "median", typical - actual);
            score(kind, "previous", last - actual);
            if (
              samples[0] === cycles[0] &&
              samples[1] === cycles[1] &&
              last === values[1] + 1
            ) {
              afterIncrease[
                actual < last ? "shorter" : actual === last ? "same" : "longer"
              ]++;
              score("duration after +1", "previous", last - actual);
              score("duration after +1", "median", typical - actual);
            }
            continue;
          }
          const models = estimates(
            samples.map((e, i) => ({
              actual: values[i],
              projected: shift(values[i], year - e.year),
            })),
          );
          for (const [name, guess] of Object.entries(models))
            score(kind, name, guess - actual);
          if (kind === "conference") continue;
          const start = target.values.get("conference")?.at;
          const paired = samples.filter((e) => e.values.has("conference"));
          if (start != null && paired.length >= 2) {
            const offset = median(
              paired.map(
                (e) => e.values.get(kind).at - e.values.get("conference").at,
              ),
            );
            score(
              kind,
              "paired median",
              Math.round(
                median(
                  paired.map((e) =>
                    shift(e.values.get(kind).at, year - e.year),
                  ),
                ),
              ) - actual,
            );
            score(kind, "known start", start + Math.round(offset) - actual);
          }
          if (
            ![
              "paper",
              "abstract",
              "extended abstract",
              "submission-registration",
            ].includes(kind) ||
            samples.length < 3 ||
            samples[2] !== past[2]
          )
            continue;
          const extra = extensionDays(
            samples.map((e) => e.values.get(kind).extension),
          );
          if (value.extension) extended++;
          if (extra == null) continue;
          flags++;
          if (
            samples.slice(0, 3).every((e) => e.values.get(kind).extension > 0)
          ) {
            strictFlags++;
            if (value.extension) strictHits++;
          }
          if (value.extension) {
            hits++;
            score("extension", "added days", extra - value.extension);
            score(
              "extension",
              "final from weighted",
              models.weighted + extra - actual - value.extension,
            );
          }
        }
      }
      history.set(year, group);
      // Count every forecast at issue, including years missing from the catalog.
      for (const f of nextEditions(history)) {
        if (f.year < end - 9 || f.year > end) continue;
        const r = recurrence[f.frequency];
        r.predicted++;
        if (byYear.get(f.year)?.[f.slot]) r.matched++;
      }
    }
  }
  if (report === "relative") return relativeReport(relative);
  if (report === "intervals") return intervalReport(trials, end - 9);
  console.log(
    "Held-out edition years",
    end - 9,
    "through",
    end,
    "across",
    series.length,
    "series;",
    editions,
    "editions",
  );
  console.table(recurrence);
  console.log("Duration after adding one day", afterIncrease);
  console.table(Object.fromEntries(counts));
  console.log("Errors in days; late = estimate more than 7 days after actual");
  console.table(
    Object.fromEntries(
      [...errors]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, list]) => {
          const abs = list.map(Math.abs);
          const rate = (test) => pct(list.filter(test).length, list.length);
          return [
            key,
            {
              n: list.length,
              median: median(abs),
              mean: (abs.reduce((a, b) => a + b, 0) / list.length).toFixed(3),
              exact: rate((x) => x === 0),
              within7: rate((x) => Math.abs(x) <= 7),
              within14: rate((x) => Math.abs(x) <= 14),
              late: rate((x) => x > 7),
            },
          ];
        }),
    ),
  );
  console.log("Extended in all three:", {
    strictFlags,
    strictHits,
    precision: pct(strictHits, strictFlags),
    recall: pct(strictHits, extended),
  });
  console.log("Extensions:", {
    flags,
    hits,
    extended,
    precision: pct(hits, flags),
    recall: pct(hits, extended),
  });
  compare(trials, end - 9);
  reportUncertainty(trials, end - 9);
}
