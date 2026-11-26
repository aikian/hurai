import H from "./model";
// Compare staffing at every shift boundary, including the close of overnight service.
export function gapsForMonth(state, month) {
  if (!state.schedules[month]) return [];
  const shifts = Object.values(state.schedules).flatMap((s) => s.shifts),
    gaps = [];
  for (let i = 1; i <= H.monthDays(month); i++) {
    const day = month + "-" + String(i).padStart(2, "0"),
      hours = state.store.hours[H.weekday(day)];
    if (day < H.today() || hours.closed) continue;
    const start = H.mins(hours.open),
      end = start + H.duration(hours.open, hours.close);
    const clock = (n) =>
      String(Math.floor((n % 1440) / 60)).padStart(2, "0") +
      ":" +
      String(n % 60).padStart(2, "0");
    for (const role of state.store.roles) {
      if (!role.min) continue;
      const relevant = shifts
        .filter(
          (s) =>
            s.roleId === role.id &&
            [H.add(day, -1), day, H.add(day, 1)].includes(s.date),
        )
        .map((s) => {
          const a =
            H.mins(s.start) +
            (s.date === day ? 0 : s.date < day ? -1440 : 1440);
          return [a, a + H.duration(s.start, s.end)];
        });
      const bounds = [
        ...new Set([
          start,
          end,
          ...relevant.flat().filter((n) => n > start && n < end),
          ...(start < 1440 && end > 1440 ? [1440] : []),
        ]),
      ].sort((a, b) => a - b);
      for (let j = 0; j < bounds.length - 1; j++) {
        const a = bounds[j],
          b = bounds[j + 1],
          missing =
            role.min - relevant.filter(([lo, hi]) => lo <= a && a < hi).length;
        if (missing > 0)
          gaps.push({
            date: a >= 1440 ? H.add(day, 1) : day,
            start: clock(a),
            end: clock(b),
            roleId: role.id,
            missing,
          });
      }
    }
  }
  return gaps;
}
