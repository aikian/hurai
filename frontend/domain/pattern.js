export function salesPattern(records) {
  const by = new Map();
  for (const r of records) {
    if (!r.time) continue;
    const key =
        new Date(r.date + "T12:00Z").getUTCDay() +
        "-" +
        Number(r.time.slice(0, 2)),
      dates = by.get(key) || new Map();
    dates.set(r.date, (dates.get(r.date) || 0) + r.amount);
    by.set(key, dates);
  }
  const result = new Map();
  for (const [key, dates] of by)
    result.set(key, {
      amount: [...dates.values()].reduce((a, b) => a + b, 0) / dates.size,
      count: dates.size,
    });
  const vals = [...result.values()]
      .filter((x) => x.count >= 2)
      .map((x) => x.amount)
      .sort((a, b) => a - b),
    lo = vals[Math.floor((vals.length - 1) / 3)],
    hi = vals[Math.ceil(((vals.length - 1) * 2) / 3)];
  for (const x of result.values())
    x.band =
      x.count < 2
        ? null
        : lo === hi
          ? 1
          : x.amount <= lo
            ? 0
            : x.amount >= hi
              ? 2
              : 1;
  return { hours: result, lo, hi };
}
export const bandNames = ["한산", "평소", "집중"];
