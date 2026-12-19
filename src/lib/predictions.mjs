import { nextEditions } from "./recurrence.mjs";
import {
  date,
  deadlineHistory,
  estimates,
  historicalSpread,
  median,
  radiusWeeks,
  recentRun,
  relativeInterval,
  relativeWeeks,
  shift,
} from "./prediction-models.mjs";

const iso = (day) => new Date(day * 86400000).toISOString().slice(0, 10);
const canceled = (e) =>
  e.status === "canceled" || /\bcancell?ed\b/i.test(e.title);
const season = (e) =>
  e.dates.length === 1
    ? Number(e.dates[0].start.slice(5, 7)) > 6
      ? 1
      : 0
    : undefined;
const deadlineCutoff = 30;
const submissions = new Set(["submission", "submission-registration"]);

const tracksOf = (d) => d.tracks ?? (d.track ? [d.track] : []);

function fieldKey(d) {
  return JSON.stringify([
    d.milestone,
    d.deliverable ?? "paper",
    d.label,
    [...tracksOf(d)].sort(),
  ]);
}

// Keep unavailable dates in the map so an announcement, even TBD, wins.
// Ambiguous rounds are never matched by their position in the YAML.
function fields(e) {
  const result = new Map();
  if (e.dates.length) {
    const span = e.dates.length === 1 ? e.dates[0] : undefined;
    result.set("conference", {
      timing: span && {
        at: date(span.start),
        duration: span.end && date(span.end) - date(span.start) + 1,
      },
    });
  }
  for (const d of e.deadlines ?? []) {
    const { milestone, label } = d;
    if (
      !submissions.has(milestone) &&
      !["notification", "camera-ready"].includes(milestone)
    )
      continue;
    if (
      d.deliverable &&
      !["paper", "abstract", "extended abstract"].includes(d.deliverable)
    )
      continue;
    const { deliverable } = d;
    const tracks = [...tracksOf(d)].sort();
    if (
      [label, ...tracks].some((text) =>
        /financial (aid|assistance)|travel grants?/i.test(text),
      )
    )
      continue;
    const key = fieldKey(d);
    result.set(key, {
      deadline: {
        milestone,
        deliverable,
        label,
        ...(tracks.length ? { tracks } : {}),
      },
      timing: result.has(key) ? undefined : deadlineHistory(d),
      revised: !!d.previous?.length,
      instant:
        typeof d.at === "string" && d.at.includes("T")
          ? Date.parse(d.at)
          : undefined,
    });
  }
  return result;
}

// Only actual dates from the target edition can anchor another forecast.
// Match the same deliverable, round and tracks in both halves of each pair.
function relativeForecast(deadline, announced, past) {
  if (submissions.has(deadline.milestone) || !announced.size) return;
  const anchors =
    deadline.milestone === "camera-ready"
      ? ["notification", "submission"]
      : ["submission"];
  const key = fieldKey(deadline);
  for (const milestone of anchors) {
    const anchorKey = fieldKey({ ...deadline, milestone });
    const anchor = announced.get(anchorKey)?.timing;
    if (!anchor) continue;
    const gap = relativeInterval(
      past.slice(0, 3).map((e) => ({
        edition: e.key,
        from: e.fields.get(anchorKey)?.timing?.at,
        to: e.fields.get(key)?.timing?.at,
      })),
    );
    if (!gap) continue;
    return {
      at: anchor.at + gap.days,
      spread: gap.spread,
      radiusWeeks: relativeWeeks(gap.spread, milestone, deadline.milestone),
      relative: { milestone, date: iso(anchor.at), days: gap.days },
      sources: gap.sources.map(({ edition, from, to }) => ({
        edition,
        date: iso(to),
        from: iso(from),
        days: to - from,
      })),
    };
  }
}

export function project(samples, year, window) {
  const days = samples.map(
    (s) => s && { actual: s.at, projected: shift(s.at, year - s.year) },
  );
  const usable = days.slice(0, window).filter(Boolean);
  if (usable.length < 2) return;
  const spread = historicalSpread(days);
  // Keep the full spread for extension eligibility and the original history
  // for the popup. Only the point estimate uses the shorter run.
  const recentCount = spread > 12 ? recentRun(days) : undefined;
  if (recentCount === 0) return;
  const at =
    recentCount === 1
      ? days[0].projected
      : recentCount
        ? estimates(days.slice(0, recentCount), recentCount).weekday
        : estimates(usable, window).weekday;
  return {
    at,
    recentCount,
    spread,
    sources: samples
      .slice(0, Math.max(5, window))
      .filter(Boolean)
      .map((s) => ({
        edition: s.key,
        date: iso(s.at),
        extensionDays: s.extension,
      })),
  };
}

function predict(item, target, year, slot, past, first, last, nowMs) {
  if (target && (canceled(target) || target.predictions === false)) return [];
  const exclude = new Set(target?.predictions?.exclude);
  const announced = target?.fields ?? new Map();
  const entries = [];
  const editionKey =
    target?.key ??
    String(year) + (slot == null ? "" : slot ? "-fall" : "-spring");
  // An explicit edition key always owns its URL, even with a year override.
  if (!target && item.editions.some((e) => e.key === editionKey)) return [];
  const shared = {
    seriesName: item.acronym,
    acronym: target?.acronym ?? item.acronym,
    formerIds: item.formerIds,
    title: target?.title ?? item.title,
    topics: target?.topics ?? item.topics ?? [],
    location: target?.location,
    year,
    href: target?.href ?? item.href + editionKey + "/",
    seriesHref: item.href,
    editionKey,
    predictedEdition: !target,
  };
  let start = target?.dates.length
    ? Math.min(...target.dates.map((s) => date(s.start)))
    : undefined;
  function add(key, forecast, deadline, duration, extension) {
    const { at, ...metadata } = forecast;
    if (at < first || at > last || (deadline && start != null && at >= start))
      return;
    const day = iso(at);
    const ends = iso(at + (duration ?? 1) - 1);
    const uid =
      encodeURIComponent(
        JSON.stringify([
          item.id,
          shared.editionKey,
          key,
          extension ? "extension" : "base",
        ]),
      ) + "@predictions.confu.org";
    entries.push({
      ...shared,
      uid,
      date: day,
      ends,
      prediction: {
        ...metadata,
        radiusWeeks: metadata.radiusWeeks ?? radiusWeeks(metadata.spread),
        extensionDays: extension,
        duration,
        cutoff: deadline
          ? iso(
              (extension && !announced.has(key)
                ? date(metadata.baseDate)
                : at) - deadlineCutoff,
            )
          : iso(at + 1),
      },
      ...(deadline
        ? { kind: "deadlines", deadline: { ...deadline, at: day } }
        : {
            kind: "conferences",
            span: { start: day, end: duration ? ends : undefined },
          }),
    });
  }
  const keys = new Set([
    "conference",
    ...past.slice(0, 3).flatMap((e) => [...e.fields.keys()]),
  ]);
  for (const key of keys) {
    const conference = key === "conference";
    const current = announced.get(key);
    const deadline =
      current?.deadline ??
      past.find((e) => e.fields.has(key))?.fields.get(key).deadline;
    if (deadline && exclude.has(deadline.milestone)) continue;
    const samples = past.map((e) => {
      const timing = e.fields.get(key)?.timing;
      return timing && { ...timing, year: e.year, key: e.key };
    });
    if (conference) {
      if (current) continue;
      const forecast = project(samples, year, 6);
      if (!forecast) {
        // A partial history can still rule out an already missed meeting.
        const starts = samples
          .filter(Boolean)
          .map((s) => shift(s.at, year - s.year));
        if (!target && starts.length && median(starts) < first) return [];
        continue;
      }
      start = forecast.at;
      if (exclude.has("conference")) continue;
      add(key, forecast, undefined, samples.find((s) => s?.duration)?.duration);
      continue;
    }
    // A differently scoped announcement may replace a general deadline.
    if (
      !current &&
      [...announced.values()].some(
        ({ deadline: d }) =>
          d &&
          d.milestone === deadline.milestone &&
          (d.deliverable ?? "paper") === (deadline.deliverable ?? "paper") &&
          !(d.label && deadline.label && d.label !== deadline.label) &&
          (!d.tracks ||
            !deadline.tracks ||
            d.tracks.some((t) => deadline.tracks.includes(t))),
      )
    )
      continue;
    const base = current
      ? current.timing
      : (relativeForecast(deadline, announced, past) ??
        project(samples, year, 3));
    // Never show an extension on its own after hiding a predicted base.
    if (
      !base ||
      (current?.instant == null ? base.at < first : current.instant <= nowMs) ||
      (!current && base.at <= first + deadlineCutoff)
    )
      continue;
    if (!current) add(key, base, deadline);
    if (
      !submissions.has(deadline.milestone) ||
      exclude.has("extension") ||
      current?.revised
    )
      continue;
    const recent = samples.slice(0, 3);
    if (recent.length !== 3 || !recent.every((s) => s?.extension > 0)) continue;
    const extra = median(recent.map((s) => s.extension));
    if (base.at + extra <= first + deadlineCutoff) continue;
    const spread = Math.max(
      base.spread ?? 0,
      historicalSpread(recent.map((s) => ({ projected: s.extension }))),
    );
    if (spread > 12) continue;
    const forecast = current
      ? {
          at: base.at,
          sources: recent.map((s) => ({
            edition: s.key,
            date: iso(s.at),
            extensionDays: s.extension,
          })),
        }
      : base;
    add(
      key,
      {
        ...forecast,
        at: base.at + extra,
        baseDate: iso(base.at),
        baseInstant: current?.instant,
        spread,
      },
      deadline,
      undefined,
      extra,
    );
  }
  return orderedPredictions(entries, target?.deadlines ?? []);
}

// A month or part of a month constrains ordering without supplying an anchor.
function dateBounds(at) {
  if (!at?.month) {
    const day = date(at);
    return [day, day];
  }
  const first = date(at.month + "-01");
  if (at.part === "early") return [first, first + 9];
  if (at.part === "mid") return [first + 10, first + 19];
  const next = new Date(first * 86400000);
  const last = next.setUTCMonth(next.getUTCMonth() + 1, 0) / 86400000;
  return [at.part === "late" ? first + 20 : first, last];
}

// Compare only the same round and overlapping tracks. Published dates take precedence,
// then the original submission, notification, final copy, and optional delay.
function orderedPredictions(entries, published) {
  const rank = (d) => {
    if (d.milestone === "submission-registration") return 0;
    if (d.milestone === "submission")
      return d.deliverable === "abstract" ? 1 : 2;
    if (d.milestone === "notification") return 3;
    if (d.milestone === "camera-ready") return 4;
  };
  function overlaps(a, b) {
    if (a.label !== b.label) return false;
    const left = tracksOf(a),
      right = tracksOf(b);
    return left.length ? left.some((t) => right.includes(t)) : !right.length;
  }
  const accepted = published.filter(
    (d) =>
      rank(d) != null &&
      (d.at?.month || date(d.at) != null) &&
      (!d.deliverable ||
        ["abstract", "paper", "extended abstract"].includes(d.deliverable)),
  );
  const kept = new Set();
  const priority = (e) => (e.prediction.extensionDays ? 5 : rank(e.deadline));
  const candidates = entries
    .filter((e) => e.deadline)
    .sort((a, b) => priority(a) - priority(b));
  for (const entry of candidates) {
    const d = entry.deadline;
    const day = date(d.at);
    if (
      accepted.some((other) => {
        if (!overlaps(d, other)) return false;
        const [first, last] = dateBounds(other.at);
        return (
          (rank(d) > rank(other) && day < first) ||
          (rank(d) < rank(other) && day > last)
        );
      })
    )
      continue;
    if (
      entry.prediction.extensionDays &&
      !accepted.some(
        (other) =>
          fieldKey(other) === fieldKey(d) &&
          date(other.at) === date(entry.prediction.baseDate),
      )
    )
      continue;
    accepted.push(d);
    kept.add(entry);
  }
  return entries.filter((e) => !e.deadline || kept.has(e));
}

function seriesPredictions(item, first, last, nowMs) {
  if (item.predictions === false) return [];
  const { frequency, skip = [] } = item.predictions ?? {};
  const editions = item.editions
    .filter((e) => Number(e.year))
    .map((e) => ({ ...e, year: Number(e.year), fields: fields(e) }))
    .sort((a, b) => b.year - a.year);
  if (!editions.length) return [];
  const groups = Map.groupBy(editions, (e) => e.year);
  const history = new Map(groups);
  // Explicit gaps count toward cadence but never provide observations.
  for (const year of skip)
    if (!history.has(year) && year < editions[0]?.year)
      history.set(year, [{ dates: [] }]);
  let inferred = nextEditions(history)[0];
  // A single announced season need not interrupt three complete pairs.
  const latest = editions[0].year;
  if (
    !inferred &&
    groups.get(latest).length === 1 &&
    season(editions[0]) != null
  ) {
    history.delete(latest);
    const pairs = nextEditions(history);
    if (pairs.length === 2 && pairs[0].year === latest) inferred = pairs[0];
  }
  const cadence = frequency ?? inferred?.frequency;
  const twice = cadence === "2 times a year";
  const step = Number(cadence?.match(/^every (\d+) years$/)?.[1] ?? 1);
  const results = [];
  function visit(year, target, slot) {
    if (skip.includes(year)) return;
    const past = editions
      .filter(
        (e) =>
          e.year < year &&
          !skip.includes(e.year) &&
          !canceled(e) &&
          (slot == null
            ? groups.get(e.year).length === 1
            : season(e) === slot &&
              groups.get(e.year).filter((x) => season(x) === slot).length ===
                1),
      )
      .slice(0, 6);
    if (past.length >= 2)
      results.push(
        ...predict(item, target, year, slot, past, first, last, nowMs),
      );
  }
  const now = Number(iso(first).slice(0, 4));
  for (const e of editions) {
    if (e.year < now - 1) continue;
    if (twice || groups.get(e.year).length > 1) {
      if (season(e) != null) visit(e.year, e, season(e));
    } else visit(e.year, e);
  }
  if (!cadence) return results;
  let next = latest + step;
  while (skip.includes(next)) next += step;
  // Never skip ahead to another year solely because a meeting was missed.
  if (next < now) return results;
  // Forecast one unannounced edition per season. A partially announced
  // year already uses the missing season's slot.
  if (twice) {
    const known =
      groups.get(latest).length === 1 ? season(editions[0]) : undefined;
    for (const slot of [0, 1])
      visit(known != null && slot !== known ? latest : next, undefined, slot);
  } else {
    visit(next);
  }
  return results;
}

export function createPredictionIndex(
  series,
  today,
  nowMs = today == null ? Date.now() : Date.parse(today),
) {
  today ??= new Date(nowMs).toISOString().slice(0, 10);
  const first = date(today);
  if (!Number.isFinite(first) || iso(first) !== today)
    throw Error("Expected a valid YYYY-MM-DD forecast date");
  const end = new Date(today);
  const day = end.getUTCDate();
  end.setUTCMonth(end.getUTCMonth() + 18);
  if (end.getUTCDate() !== day) end.setUTCDate(0);
  const entries = series.flatMap((item) =>
    seriesPredictions(item, first, end.getTime() / 86400000, nowMs),
  );
  if (new Set(entries.map((e) => e.uid)).size !== entries.length)
    throw Error("Duplicate prediction ID");
  return entries.sort(
    (a, b) => a.date.localeCompare(b.date) || a.uid.localeCompare(b.uid),
  );
}
