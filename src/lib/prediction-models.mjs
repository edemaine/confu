// Evaluate published calendar days, preserving the author's local date.
const day = 86400000;
export function date(at) {
  const iso = typeof at === "string" ? at.slice(0, 10) : at?.date;
  return iso ? Date.parse(iso) / day : undefined;
}

export function shift(value, years) {
  const d = new Date(value * day);
  const month = d.getUTCMonth();
  d.setUTCFullYear(d.getUTCFullYear() + years);
  if (d.getUTCMonth() !== month) d.setUTCDate(0);
  return d.getTime() / day;
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}

// Most recent first. Default window weights are 5,4,3,2,1.
function weighted(values, window) {
  return Math.round(
    median(values.flatMap((v, i) => Array(window - i).fill(v))),
  );
}

export function estimates(days, window = 5) {
  const center = weighted(
    days.map((d) => d.projected),
    window,
  );
  const weekdays = days.map((d) => new Date(d.actual * day).getUTCDay());
  const mode = weekdays.find(
    (w) => weekdays.filter((v) => v === w).length >= 0.6 * days.length,
  );
  const weekday = new Date(center * day).getUTCDay();
  return {
    previous: days[0].projected,
    median: Math.round(median(days.map((d) => d.projected))),
    weighted: center,
    weekday: mode == null ? center : center + ((mode - weekday + 10) % 7) - 3,
  };
}

export function milestones(edition) {
  const result = new Map();
  if (edition.dates.length === 1) {
    const { start, end } = edition.dates[0];
    result.set("conference", { at: date(start) });
    if (end) result.set("duration", { at: date(end) - date(start) + 1 });
  }
  const seen = new Set();
  for (const d of edition.deadlines ?? []) {
    if (d.track || d.tracks?.length || d.label) continue;
    if (
      ![
        "submission",
        "submission-registration",
        "notification",
        "camera-ready",
      ].includes(d.milestone)
    )
      continue;
    if (
      d.deliverable &&
      !["abstract", "paper", "extended abstract"].includes(d.deliverable)
    )
      continue;
    const key =
      d.milestone === "submission" ? (d.deliverable ?? "paper") : d.milestone;
    // Ambiguous rounds cannot be safely paired across years.
    if (seen.has(key)) {
      result.delete(key);
      continue;
    }
    seen.add(key);
    const timing = deadlineHistory(d);
    if (timing) result.set(key, timing);
  }
  return result;
}

export function extensionDays(history) {
  const recent = history.slice(0, 3);
  const extensions = recent.filter((n) => n > 0);
  if (recent.length === 3 && extensions.length >= 2)
    return Math.round(median(extensions));
}

export function deadlineHistory(d) {
  const final = date(d.at);
  if (d.status || final == null) return;
  const previous = d.previous ?? [];
  if (previous.some((p) => p.reason !== "extended" || date(p.at) == null))
    return;
  const at = Math.min(final, ...previous.map((p) => date(p.at)));
  return { at, extension: final - at };
}
// Planning windows from the historical interval backtest.
export function radiusWeeks(spread) {
  return spread <= 3 ? 1 : spread <= 7 ? 2 : spread <= 12 ? 3 : 6;
}

export function relativeWeeks(spread, from, to) {
  // Submission to final copy spans two stages, even for stable schedules.
  const minimum = from === "submission" && to === "camera-ready" ? 2 : 1;
  return Math.max(minimum, radiusWeeks(spread));
}

export function historicalSpread(days) {
  const projected = days
    .slice(0, 5)
    .filter(Boolean)
    .map((d) => d.projected);
  const center = median(projected);
  const spread =
    projected.reduce((s, x) => s + Math.min(60, Math.abs(x - center)), 0) /
    projected.length;
  return spread;
}

// Newest first. Missing pairs count toward the three-edition limit.
export function relativeInterval(pairs) {
  const sources = pairs
    .slice(0, 3)
    .filter(({ from, to }) => from != null && to != null && to >= from);
  if (sources.length < 2) return;
  const gaps = sources.map(({ from, to }) => to - from);
  return {
    days: Math.round(median(gaps)),
    spread: historicalSpread(gaps.map((projected) => ({ projected }))),
    sources,
  };
}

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
