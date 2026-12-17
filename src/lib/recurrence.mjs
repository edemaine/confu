// One step only. Never feed forecasts back into the history.
// Input: Map of edition year to editions, strictly before the forecast year.
export function nextEditions(history) {
  const years = [...history.keys()].sort((a, b) => b - a);
  const [last, prior, third] = years;
  const gap = last - prior;
  if (![1, 2].includes(gap) || prior - third !== gap) return [];
  const recent = years.slice(0, 3);
  if (recent.every((year) => history.get(year).length === 1)) {
    return [
      {
        frequency: gap === 1 ? "every year" : "every 2 years",
        year: last + gap,
        slot: 0,
      },
    ];
  }
  // Require two distinct, stable seasons, not just two edition IDs.
  if (gap !== 1) return [];
  for (const year of recent) {
    const pair = history.get(year);
    if (pair.length !== 2 || pair.some((e) => e.dates.length !== 1)) return [];
    const months = pair
      .map((e) => Number(e.dates[0].start.slice(5, 7)))
      .sort((a, b) => a - b);
    if (
      months[0] > 6 ||
      months[1] <= 6 ||
      Math.abs(months[1] - months[0] - 6) > 2
    )
      return [];
  }
  return [0, 1].map((slot) => ({
    frequency: "2 times a year",
    year: last + 1,
    slot,
  }));
}
