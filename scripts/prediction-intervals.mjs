import { radiusWeeks } from "../src/lib/prediction-models.mjs";

// Inclusive UTC calendar days. Rounding expands outward to cover all
// early/mid/late buckets touched by the original interval.
function bucket(day, whole = false) {
  const d = new Date(day * 86400000);
  const n = d.getUTCDate();
  const start = whole || n <= 10 ? 1 : n <= 20 ? 11 : 21;
  const end = whole || n > 20 ? 0 : n <= 10 ? 10 : 20;
  const first = d.setUTCDate(start) / 86400000;
  if (!end) d.setUTCMonth(d.getUTCMonth() + 1);
  return [first, d.setUTCDate(end) / 86400000];
}

export function interval(center, radius, round = false) {
  const lo = center - radius;
  const hi = center + radius;
  return round ? [bucket(lo)[0], bucket(hi)[1]] : [lo, hi];
}

function forecast(t) {
  const start = t.kind === "conference";
  if (!start && t.recentCount < 2) return;
  const adaptive = t.spread > 12;
  if (adaptive && !t.run) return;
  const model = adaptive
    ? t.run === 1
      ? "previous"
      : "weekday" + t.run
    : start
      ? "weekday6"
      : "weekday3";
  const tier = adaptive
    ? "adaptive"
    : t.spread <= 3
      ? "day"
      : t.spread <= 7
        ? "part"
        : "month";
  return { ...t, tier, center: t.actual + t.errors[model] };
}

export function intervalReport(trials, first) {
  const rows = trials
    .filter((t) => t.year >= first)
    .map(forecast)
    .filter(Boolean);
  const result = {};
  for (const [kind, subset] of [
    ["deadlines", rows.filter((r) => r.kind !== "conference")],
    ...Map.groupBy(rows, (r) => r.kind),
  ]) {
    result[kind] = {};
    for (const [tier, group] of [
      ["all", subset],
      ...Map.groupBy(subset, (r) => r.tier),
    ]) {
      const scores = {};
      function score(name, range) {
        let days = 0,
          early = 0,
          late = 0;
        for (const r of group) {
          const [lo, hi] = range(r);
          days += hi - lo + 1;
          if (r.actual < lo) early++;
          if (r.actual > hi) late++;
        }
        scores[name] = {
          days: days / group.length,
          hits: group.length - early - late,
          early,
          late,
        };
      }
      // The old ≈ label has no defined endpoints, so don't assign it a hit rate.
      if (["part", "month", "adaptive"].includes(tier))
        score("legacy", (r) => bucket(r.center, tier !== "part"));
      score("by tier", (r) => interval(r.center, 7 * radiusWeeks(r.spread)));
      for (const k of [3, 5, 7, 10, 14, 21, 28, 42, 60])
        score("±" + k, (r) => interval(r.center, k));
      for (const factor of [1, 1.5, 2, 3]) {
        for (const round of [false, true])
          score(factor + "×" + (round ? " rounded" : ""), (r) =>
            interval(
              r.center,
              Math.max(3, Math.ceil(r.spread * factor)),
              round,
            ),
          );
      }
      result[kind][tier] = { n: group.length, scores };
    }
  }
  return result;
}
