// Evaluate one milestone at a time. All calibration examples precede
// the target edition year, including when the same series has two slots.
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const share = (rows, test) => rows.filter(test).length / rows.length;
const quantile = (sorted, p) => sorted[Math.ceil(sorted.length * p) - 1];

export function uncertainty(trials, model, first) {
  const history = new Map();
  const results = [];
  const years = Map.groupBy(trials, (t) => t.year);
  for (const year of [...years.keys()].sort((a, b) => a - b)) {
    const reference = results.filter((r) => r.year >= year - 10);
    const distributions = {};
    for (const key of ["spread", "past", "combined"]) {
      distributions[key] = reference.map((r) => r[key]).sort((a, b) => a - b);
    }
    const batch = years.get(year).map((t) => {
      const key = JSON.stringify([t.id, t.slot]);
      const previous = history.get(key) ?? [];
      // Use the pooled average for a series with no previous errors.
      const past = previous.length
        ? mean(previous)
        : reference.length
          ? mean(reference.map((r) => Math.min(60, r.error)))
          : 14;
      const combined = (past + t.spread) / 2;
      const row = {
        key,
        year,
        spread: t.spread,
        past,
        combined,
        error: Math.abs(t.errors[model]),
        signed: t.errors[model],
      };
      if (year >= first && reference.length) {
        row.rank = {};
        for (const [name, sorted] of Object.entries(distributions)) {
          row.rank[name] =
            (sorted.filter((x) => x < row[name]).length +
              0.5 * sorted.filter((x) => x === row[name]).length) /
            sorted.length;
        }
        // Local empirical calibration using similar past scores across series.
        const nearest = reference.toSorted(
          (a, b) =>
            Math.abs(a.combined - combined) - Math.abs(b.combined - combined),
        );
        const limit = Math.abs(
          nearest[Math.min(150, nearest.length) - 1].combined - combined,
        );
        const neighbors = nearest.filter(
          (r) => Math.abs(r.combined - combined) <= limit,
        );
        row.probability = share(neighbors, (r) => r.error <= 14);
        row.radius = quantile(
          neighbors.map((r) => r.error).sort((a, b) => a - b),
          0.8,
        );
      }
      return row;
    });
    for (const row of batch) {
      const previous = history.get(row.key) ?? [];
      history.set(row.key, [Math.min(row.error, 60), ...previous.slice(0, 4)]);
    }
    results.push(...batch);
  }
  return results.filter((r) => r.year >= first);
}

export function reportUncertainty(trials, first) {
  for (const [kind, rows] of Map.groupBy(
    trials.filter((t) => t.year >= first),
    (t) => t.kind,
  )) {
    if (["paper", "conference"].includes(kind)) {
      console.log("Adaptive history", kind);
      console.table(
        adaptiveTable(rows, kind === "paper" ? "weekday3" : "weekday6"),
      );
    }
    console.log("Three-cycle fallback", kind, rows.length);
    console.table(
      fallbackTable(rows, kind === "conference" ? "weekday6" : "weekday3"),
    );
  }
  for (const [kind, model] of [
    ["conference", "weekday6"],
    ["paper", "weekday3"],
  ]) {
    const rows = uncertainty(
      trials.filter((t) => t.kind === kind),
      model,
      first,
    );
    if (!rows.length) continue;
    console.log(
      "Uncertainty",
      kind,
      model,
      "uncalibrated",
      rows.filter((r) => !r.rank).length,
    );
    const table = {};
    function summarize(name, group) {
      if (!group.length) return;
      const pct = (test) => (100 * share(group, test)).toFixed(1);
      table[name] = {
        n: group.length,
        coverage: ((100 * group.length) / rows.length).toFixed(1),
        within7: pct((r) => r.error <= 7),
        within14: pct((r) => r.error <= 14),
        late14: pct((r) => r.signed > 14),
        over30: pct((r) => r.error > 30),
        MAE: mean(group.map((r) => r.error)).toFixed(2),
      };
      if (group.every((r) => r.rank))
        Object.assign(table[name], {
          expected14: (100 * mean(group.map((r) => r.probability))).toFixed(1),
          medianRadius: quantile(
            group.map((r) => r.radius).sort((a, b) => a - b),
            0.5,
          ),
          intervalHits: pct((r) => r.error <= r.radius),
        });
    }
    summarize("all", rows);
    for (const d of [3, 5, 7, 10, 12, 14, 21])
      summarize(
        "spread days <= " + d,
        rows.filter((r) => r.spread <= d),
      );
    for (const key of ["spread", "past", "combined"]) {
      for (const p of [0.25, 0.5, 0.7, 0.9])
        summarize(
          key + " " + p,
          rows.filter((r) => r.rank?.[key] <= p),
        );
    }
    summarize(
      "remaining",
      rows.filter((r) => r.rank?.combined > 0.7),
    );
    for (const p of [0.8, 0.9])
      summarize(
        "probability >= " + p,
        rows.filter((r) => r.probability >= p),
      );
    for (const d of [7, 14, 30])
      summarize(
        "radius <= " + d,
        rows.filter((r) => r.radius <= d),
      );
    console.table(table);
  }
}

// Score only after selecting on historical observations. Month precision
// requires matching the calendar year too, including prior-year deadlines.
const month = (day) => new Date(day * 86400000).toISOString().slice(0, 7);
export function fallbackTable(rows, model) {
  const baseline = rows.filter((r) => r.spread <= 12);
  const added = rows.filter(
    (r) => r.spread > 12 && r.recentCount >= 2 && r.recentSpread <= 12,
  );
  const table = {};
  function score(name, group, method = model) {
    if (!group.length) return;
    const rate = (test) =>
      (100 * share(group, (r) => test(r.errors[method], r.actual))).toFixed(1);
    table[name] = {
      n: group.length,
      series: new Set(group.map((r) => r.id)).size,
      coverage: ((100 * group.length) / rows.length).toFixed(1),
      rightMonth: rate(
        (error, actual) => month(actual + error) === month(actual),
      ),
      within14: rate((error) => Math.abs(error) <= 14),
      late14: rate((error) => error > 14),
      over30: rate((error) => Math.abs(error) > 30),
      MAE: mean(group.map((r) => Math.abs(r.errors[method]))).toFixed(1),
    };
  }
  score("baseline", baseline);
  score(
    "baseline month precision",
    baseline.filter((r) => r.spread > 7),
  );
  const complete = added.filter((r) => r.recentCount === 3);
  score("combined, require three", [...baseline, ...complete]);
  score(
    "schedule change",
    complete.filter((r) => r.shifted),
  );
  score("fallback only", added);
  score("combined", [...baseline, ...added]);
  score(
    "three observations",
    added.filter((r) => r.recentCount === 3),
  );
  score(
    "two observations",
    added.filter((r) => r.recentCount === 2),
  );
  score(
    "recent spread <= 7",
    added.filter((r) => r.recentSpread <= 7),
  );
  if (model !== "weekday3")
    score("fallback with three-cycle estimate", added, "weekday3");
  return table;
}

// Disjoint additions to the five-cycle rule, then paired comparisons
// for the first forecast following a large change in a stable schedule.
export function adaptiveTable(rows, model) {
  const table = {};
  function score(name, group, predict) {
    if (!group.length) return;
    const errors = group.map(predict);
    const hits = errors.filter((x) => Math.abs(x) <= 14).length;
    table[name] = {
      n: group.length,
      series: new Set(group.map((r) => r.id)).size,
      hits,
      within14: ((100 * hits) / group.length).toFixed(1),
      month: errors.filter(
        (x, i) => month(group[i].actual + x) === month(group[i].actual),
      ).length,
      early: errors.filter((x) => x < -14).length,
      late: errors.filter((x) => x > 14).length,
      over30: errors.filter((x) => Math.abs(x) > 30).length,
      MAE: mean(errors.map(Math.abs)).toFixed(1),
    };
  }
  const standard = (r) => r.errors[model];
  const adaptive = (r) =>
    r.run === 1 ? r.errors.previous : r.errors["weekday" + r.run];
  score(
    "baseline",
    rows.filter((r) => r.spread <= 12),
    standard,
  );
  const suppressed = rows.filter((r) => r.spread > 12);
  for (let k = 4; k >= 1; k--) {
    const group = suppressed.filter((r) => r.run === k);
    score("k=" + k, group, adaptive);
    score(
      "k=" + k + " schedule change",
      group.filter((r) => r.runShift),
      adaptive,
    );
    score("k=" + k + " original model", group, standard);
  }
  console.log(
    "No immediately preceding date among suppressed",
    suppressed.filter((r) => !r.run).length,
  );
  const shifted = rows.filter((r) => r.priorSchedule != null);
  for (const [label, group] of [
    ["all shifts", shifted],
    ["hidden shifts", shifted.filter((r) => r.spread > 12)],
  ]) {
    score(label + " / new", group, (r) => r.errors.previous);
    score(label + " / old", group, (r) => r.priorSchedule - r.actual);
    score(label + " / original model", group, standard);
  }
  return table;
}
