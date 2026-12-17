import {
  historicalSpread,
  estimates,
  shift,
  median,
} from "../src/lib/prediction-models.mjs";

// Newest first. A missing observation breaks a run. Check every length
// because adding another date can bring the average back below the cutoff.
export function recentRun(days) {
  for (let k = 5; k >= 1; k--) {
    const window = days.slice(0, k);
    if (
      window.length === k &&
      window.every(Boolean) &&
      historicalSpread(window) <= 12
    )
      return k;
  }
  return 0;
}

// Require the two observations immediately before the run to lie at
// least 30 days on the same side of its median.
function scheduleChange(days, k) {
  const window = days.slice(0, k + 2);
  if (window.length !== k + 2 || !window.every(Boolean)) return false;
  const center = median(window.slice(0, k).map((d) => d.projected));
  return [1, -1].some((sign) =>
    window.slice(k).every((d) => sign * (d.projected - center) >= 30),
  );
}

// A first shift may still pass the five-cycle test due to capped deviations.
function beforeShift(days) {
  const old = days.slice(1, 4);
  if (
    !days[0] ||
    old.length !== 3 ||
    !old.every(Boolean) ||
    historicalSpread(old) > 12
  )
    return;
  const center = median(old.map((d) => d.projected));
  if (Math.abs(days[0].projected - center) >= 30) return center;
}

// Keep the Phase 1 cohort fixed. If a short window is empty, fall back
// to the most recent observation available in the five-cycle baseline.
export function trial(id, slot, year, kind, actual, cycles) {
  const days = cycles.map((e) => {
    const value = e?.values.get(kind)?.at;
    if (value != null)
      return { actual: value, projected: shift(value, year - e.year) };
  });
  const latest = days.find(Boolean);
  const errors = { previous: latest.projected - actual };
  for (let n = 1; n <= 10; n++) {
    const sample = days.slice(0, n).filter(Boolean);
    const models = estimates(sample.length ? sample : [latest], n);
    for (const method of ["median", "weighted", "weekday"]) {
      if (n > 1 || method === "weekday")
        errors[method + n] = models[method] - actual;
    }
  }
  const spread = historicalSpread(days);
  const recent = days.slice(0, 3).filter(Boolean);
  const run = recentRun(days);
  return {
    id,
    slot,
    year,
    kind,
    spread,
    run,
    runShift: run > 0 && scheduleChange(days, run),
    priorSchedule: beforeShift(days),
    actual,
    shifted: scheduleChange(days, 3),
    recentCount: recent.length,
    recentSpread: recent.length >= 2 ? historicalSpread(recent) : undefined,
    complete: days.every(Boolean),
    errors,
  };
}

// Choose by past mean absolute error. The pooled prior contributes the
// equivalent of five observations of the same type across all series.
export function selectModels(trials) {
  const stats = new Map();
  function record(key) {
    if (!stats.has(key)) stats.set(key, { count: 0, total: {} });
    return stats.get(key);
  }
  const years = Map.groupBy(trials, (t) => t.year);
  for (const year of [...years.keys()].sort((a, b) => a - b)) {
    const pending = [];
    for (const t of years.get(year)) {
      const { id, slot, kind, errors } = t;
      const pool = record(JSON.stringify([kind]));
      const series = record(JSON.stringify([id, slot]));
      const entry = record(JSON.stringify([id, slot, kind]));
      const recent = record(JSON.stringify(["recent", id, slot, kind]));
      const candidates = Object.entries(errors);
      function best(local, prior = 0) {
        if (!local.count && !prior) return "previous";
        function loss(name) {
          return (
            (local.total[name] ?? 0) +
            (prior * (pool.total[name] ?? 0)) / Math.max(1, pool.count)
          );
        }
        return candidates.reduce(
          (winner, [name]) => (loss(name) < loss(winner) ? name : winner),
          "previous",
        );
      }
      const pooled = best(pool);
      t.choices = {
        pooled,
        series: series.count ? best(series) : pooled,
        entry: entry.count ? best(entry) : pooled,
        blended: best(entry, 5),
        recent: recent.count ? best(recent) : pooled,
      };
      for (const [key, name] of Object.entries(t.choices))
        errors[key] = errors[name];
      pending.push(() => {
        for (const group of [pool, series, entry, recent]) {
          group.count++;
          for (const [name, error] of candidates)
            group.total[name] = (group.total[name] ?? 0) + Math.abs(error);
        }
        recent.queue ??= [];
        recent.queue.push(candidates);
        if (recent.queue.length > 5) {
          recent.count--;
          for (const [name, error] of recent.queue.shift())
            recent.total[name] -= Math.abs(error);
        }
      });
    }
    // Never let another target in the same year influence model selection.
    for (const update of pending) update();
  }
}

// Paired difference in absolute error with series-clustered standard error.
function difference(rows, name, base) {
  const totals = new Map();
  let sum = 0;
  for (const { id, errors } of rows) {
    const delta = Math.abs(errors[name]) - Math.abs(errors[base]);
    const group = totals.get(id) ?? { n: 0, sum: 0 };
    group.n++;
    group.sum += delta;
    totals.set(id, group);
    sum += delta;
  }
  const avg = sum / rows.length;
  const k = totals.size;
  if (k < 2) return "-";
  const variance =
    ([...totals.values()].reduce((v, g) => v + (g.sum - g.n * avg) ** 2, 0) *
      k) /
    (k - 1);
  return (
    avg.toFixed(2) +
    " +/- " +
    ((1.96 * Math.sqrt(variance)) / rows.length).toFixed(2)
  );
}

export function compare(trials, first) {
  selectModels(trials);
  const held = trials.filter((t) => t.year >= first);
  for (const [kind, rows] of Map.groupBy(held, (t) => t.kind)) {
    const full = rows.filter((t) => t.complete);
    console.log(
      kind,
      rows.length,
      "targets;",
      full.length,
      "with ten complete cycles",
    );
    const base = kind === "conference" ? "weekday5" : "weekday3";
    console.log(
      "MAE difference vs",
      base,
      "with approximate 95% margin, clustered by series",
    );
    const metrics = {};
    for (const name of Object.keys(rows[0].errors)) {
      const errors = rows.map((t) => t.errors[name]);
      const abs = errors.map(Math.abs);
      const rate = (fn) =>
        ((100 * errors.filter(fn).length) / errors.length).toFixed(1);
      const mean = (group) =>
        group.length
          ? (
              group.reduce((s, t) => s + Math.abs(t.errors[name]), 0) /
              group.length
            ).toFixed(2)
          : "-";
      metrics[name] = {
        MAE: mean(rows),
        median: median(abs),
        within7: rate((x) => Math.abs(x) <= 7),
        late: rate((x) => x > 7),
        completeMAE: mean(full),
        difference: difference(rows, name, base),
      };
    }
    console.table(metrics);
  }
}
