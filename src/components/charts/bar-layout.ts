const BAR_SLOT_FILL = 0.72;

export function fitBarThickness(width: number, count: number, perGroup: number, max: number) {
  return Math.max(4, Math.min(max, Math.floor(width / Math.max(count, 1) * BAR_SLOT_FILL / perGroup)));
}

// Axis ranges for two series on different scales (USD and COP) with zero at the same height:
// both axes reserve the same fraction `below` for negatives, the larger one either asks for.
export function alignedRanges(series: number[][], grace = 0.15) {
  const extents = series.map(values => ({ pos: Math.max(0, ...values), neg: Math.max(0, ...values.map(value => -value)) }));
  const below = Math.min(0.9, Math.max(0, ...extents.map(({ pos, neg }) => pos + neg > 0 ? neg / (pos + neg) : 0)));
  return extents.map(({ pos, neg }) => {
    const span = Math.max(pos / (1 - below), below > 0 ? neg / below : 0, 1) * (1 + grace);
    return { min: -below * span, max: (1 - below) * span };
  });
}
