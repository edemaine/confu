import {
  historicalSpread,
  median,
  relativeInterval,
  relativeWeeks,
} from "../src/lib/prediction-models.mjs";
import { project } from "../src/lib/predictions.mjs";

// Use the same original (pre-extension) dates and adaptive calendar estimates
// as production. Never inspect the held-out year when choosing the delay.
export function relativeTrials(target, cycles) {
  const rows = [];
  function calendar(kind, final = false) {
    const samples = cycles.slice(0, 5).map((e) => {
      const value = e?.values.get(kind);
      if (value)
        return {
          year: e.year,
          key: e.key,
          at: value.at + (final ? value.extension : 0),
        };
    });
    return project(samples, target.year, 3);
  }
  function compare(name, actual, baseline, anchor, predicted, gap, weeks) {
    const known = anchor + gap;
    const forecast = predicted + gap;
    rows.push({
      year: target.year,
      name,
      weeks,
      errors: {
        calendar: baseline - actual,
        known: known - actual,
        predicted: forecast - actual,
        blendKnown: Math.round((known + baseline) / 2) - actual,
        blendPredicted: Math.round((forecast + baseline) / 2) - actual,
      },
    });
  }
  for (const [from, to] of [
    ["paper", "notification"],
    ["paper", "camera-ready"],
    ["notification", "camera-ready"],
  ]) {
    const anchor = target.values.get(from);
    const outcome = target.values.get(to);
    if (!anchor || !outcome) continue;
    const gap = relativeInterval(
      cycles.map((e) => ({
        from: e?.values.get(from)?.at,
        to: e?.values.get(to)?.at,
      })),
    );
    if (!gap) continue;
    const predicted = calendar(from),
      baseline = calendar(to);
    if (!predicted || !baseline) continue;
    compare(
      from + " → " + to,
      outcome.at,
      baseline.at,
      anchor.at,
      predicted.at,
      gap.days,
      relativeWeeks(gap.spread, from === "paper" ? "submission" : from, to),
    );
  }
  // Matched subset for deciding between the two camera-ready anchors.
  const paper = rows.find((r) => r.name === "paper → camera-ready");
  const notice = rows.find((r) => r.name === "notification → camera-ready");
  if (paper && notice) {
    rows.push({
      year: target.year,
      name: "camera-ready shared",
      errors: {
        calendar: paper.errors.calendar,
        knownPaper: paper.errors.known,
        knownNotice: notice.errors.known,
        predictedPaper: paper.errors.predicted,
        predictedNotice: notice.errors.predicted,
      },
    });
  }
  // Separate the likelihood of extension from the timing conditional on one.
  for (const kind of [
    "paper",
    "abstract",
    "extended abstract",
    "submission-registration",
  ]) {
    const submission = target.values.get(kind);
    if (!submission) continue;
    const delays = cycles
      .slice(0, 3)
      .map((e) => e?.values.get(kind)?.extension);
    if (delays.length !== 3 || !delays.every((d) => d > 0)) continue;
    const spread = historicalSpread(delays.map((projected) => ({ projected })));
    if (spread > 12) continue;
    const extra = median(delays);
    const predicted = calendar(kind);
    const direct = calendar(kind, true);
    rows.push({
      year: target.year,
      name: "extension",
      kind,
      actual: submission.extension,
      extra,
      predictedEligible: !!predicted && predicted.spread <= 12,
    });
    if (submission.extension && direct && predicted && predicted.spread <= 12)
      compare(
        "submission → extended",
        submission.at + submission.extension,
        direct.at,
        submission.at,
        predicted.at,
        extra,
      );
  }
  return rows;
}

export function relativeReport(trials) {
  const output = {};
  for (const [name, rows] of Map.groupBy(trials, (r) => r.name)) {
    if (name === "extension") {
      const extended = rows.filter((r) => r.actual > 0);
      output[name] = {
        n: rows.length,
        extended: extended.length,
        within3: extended.filter((r) => Math.abs(r.actual - r.extra) <= 3)
          .length,
        predictedEligible: rows.filter((r) => r.predictedEligible).length,
        predictedExtended: extended.filter((r) => r.predictedEligible).length,
      };
      continue;
    }
    const models = {};
    for (const key of Object.keys(rows[0].errors)) {
      const errors = rows.map((r) => r.errors[key]);
      const abs = errors.map(Math.abs);
      models[key] = {
        mae: abs.reduce((a, b) => a + b, 0) / rows.length,
        median: median(abs),
        within7: abs.filter((d) => d <= 7).length,
        within14: abs.filter((d) => d <= 14).length,
        late14: errors.filter((d) => d > 14).length,
        over30: abs.filter((d) => d > 30).length,
      };
    }
    output[name] = { n: rows.length, models };
    if (rows[0].weeks != null) {
      output[name].windows = [...Map.groupBy(rows, (r) => r.weeks)].map(
        ([weeks, group]) => {
          const errors = group
            .map((r) => Math.abs(r.errors.known))
            .sort((a, b) => a - b);
          return {
            weeks,
            n: group.length,
            within: errors.filter((d) => d <= 7 * weeks).length,
            p80: errors[Math.ceil(errors.length * 0.8) - 1],
          };
        },
      );
    }
  }
  return output;
}
