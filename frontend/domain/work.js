// All numeric intervals use UTC minutes as a store-local civil time axis.
export const minute = (t) => {
  const m = /^(\d\d):(\d\d)$/.exec(t || "");
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : NaN;
};
export const midnight = (d) => Date.parse(d + "T00:00:00Z") / 60000;
export const clock = (n) =>
  String(Math.floor((((n % 1440) + 1440) % 1440) / 60)).padStart(2, "0") +
  ":" +
  String(((n % 60) + 60) % 60).padStart(2, "0");
export const dayAt = (n) => new Date(n * 60000).toISOString().slice(0, 10);
export function span(s) {
  const a = midnight(s.date) + minute(s.start),
    d = minute(s.end) - minute(s.start);
  return [a, a + (d <= 0 ? d + 1440 : d)];
}
export function breakSpan(s) {
  if (!s.breakMinutes || !s.breakStart) return null;
  const [a] = span(s),
    b = a + ((minute(s.breakStart) - minute(s.start) + 1440) % 1440);
  return [b, b + Number(s.breakMinutes)];
}
export const intersect = ([a, b], [c, d]) =>
  Math.max(0, Math.min(b, d) - Math.max(a, c));
export function ranges(s, paid = false) {
  const [a, b] = span(s),
    rest = breakSpan(s);
  return rest && !(paid && s.breakPaid)
    ? [
        [a, Math.min(b, rest[0])],
        [Math.max(a, rest[1]), b],
      ].filter(([x, y]) => y > x)
    : [[a, b]];
}
export const paidMinutes = (s, within = [-Infinity, Infinity]) =>
  ranges(s, true).reduce((n, x) => n + intersect(x, within), 0);
export const onDuty = (s, at) => ranges(s).some(([a, b]) => a <= at && at < b);
export function availability(e, date) {
  if ((e.daysOff || []).includes(date)) return null;
  return (
    e.exceptions?.find((x) => x.date === date) ||
    e.availability?.[new Date(date + "T12:00:00Z").getUTCDay()]
  );
}
export function availableWindows(e, date) {
  const day = midnight(date);
  if (
    (e.daysOff || []).includes(date) ||
    e.exceptions?.some((x) => x.date === date && !x.enabled)
  )
    return [];
  const spans = [];
  for (const off of [-1, 0]) {
    if (off === -1 && e.exceptions?.some((x) => x.date === date)) continue;
    const d = dayAt(day + off * 1440),
      av = availability(e, d);
    if (!av?.enabled) continue;
    const [a, b] = span({ ...av, date: d });
    if (b > day && a < day + 1440)
      spans.push([Math.max(0, a - day), Math.min(1440, b - day)]);
  }
  if (spans.length === 2 && spans[0][1] >= spans[1][0])
    return [[spans[0][0], Math.max(spans[0][1], spans[1][1])]];
  return spans;
}
export function plannedBreak(e, x) {
  const [a, b] = span(x);
  if (e.breakMinutes > 0 && b - a >= 60 * (e.breakAfter || 4))
    return {
      breakStart: clock(
        Math.floor((minute(x.start) + (b - a - e.breakMinutes) / 2) / 5) * 5,
      ),
      breakMinutes: e.breakMinutes,
      breakPaid: !!e.breakPaid,
    };
  return {};
}
export function protectedShift(state, x) {
  return (
    x.status === "replacement" ||
    x.locked ||
    state.absences.some(
      (a) =>
        a.status !== "cancelled" &&
        (a.shiftId === x.id || a.segments?.some((s) => s.id === x.id)),
    )
  );
}

// Remember individual confirmations when a manager reopens a monthly roster.
export function revise(roster) {
  if (roster.status !== "final") return;
  for (const shift of roster.shifts) shift.locked = true;
  roster.status = "revised";
}
