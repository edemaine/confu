// cutoff is the first local day on which an estimate is no longer shown.
// A known submission time can expire an extension between daily builds.
export function predictionActive(
  { cutoff, baseInstant, baseDate },
  today,
  now,
) {
  return (
    cutoff > today &&
    (baseInstant != null ? baseInstant > now : !baseDate || baseDate >= today)
  );
}
