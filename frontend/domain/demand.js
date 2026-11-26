import { salesPattern } from "./pattern.js";
import { ranges } from "./work.js";
import H from "./model.js";

export const clock = (minute) =>
  String(Math.floor((minute % 1440) / 60)).padStart(2, "0") +
  ":" +
  String(minute % 60).padStart(2, "0");
export const monday = (date) => H.add(date, -((H.weekday(date) + 6) % 7));
export const midnight = (date) => Date.parse(date + "T00:00:00Z") / 60000;
export function shiftSpan(s) {
  const from = midnight(s.date) + H.mins(s.start);
  return [from, from + H.duration(s.start, s.end)];
}
export function previousMonth(month) {
  return H.add(month + "-01", -1).slice(0, 7);
}
// An overnight interval contributes to both calendar days. Merge touching ranges.
export function windowsForDay(date, rows, times, enabled) {
  const w = H.weekday(date),
    ranges = [];
  for (const offset of [-1, 0]) {
    const row = rows[(w + offset + 7) % 7];
    if (!row || !enabled(row)) continue;
    const [start, end] = times(row),
      a = H.mins(start) + 1440 * offset,
      b = a + H.duration(start, end);
    if (b > 0 && a < 1440) ranges.push([Math.max(0, a), Math.min(1440, b)]);
  }
  if (ranges.length === 2 && ranges[0][1] >= ranges[1][0])
    return [[ranges[0][0], Math.max(ranges[0][1], ranges[1][1])]];
  return ranges;
}
export function monthlyDemand(state, month) {
  const reference = previousMonth(month),
    pattern = salesPattern(H.salesStats(state, reference).records);
  const intervals = [],
    today = H.today();
  for (let i = 1; i <= H.monthDays(month); i++) {
    const date = month + "-" + String(i).padStart(2, "0");
    if (date < today) continue;
    const opens = windowsForDay(
      date,
      state.store.hours,
      (h) => [h.open, h.close],
      (h) => !h.closed,
    );
    for (const [open, close] of opens) {
      for (let start = open; start < close;) {
        const end = Math.min(close, (Math.floor(start / 60) + 1) * 60);
        const sample = pattern.hours.get(
          H.weekday(date) + "-" + Math.floor(start / 60),
        );
        for (const r of state.store.roles) {
          const estimated =
            sample?.band != null && (!!r.levels || r.salesPerHour > 0);
          const need = Math.max(
            r.floor || 0,
            r.min,
            estimated
              ? r.levels
                ? r.levels[sample.band]
                : Math.ceil(sample.amount / r.salesPerHour)
              : r.levels
                ? r.levels[1]
                : 0,
          );
          if (need)
            intervals.push({
              date,
              start,
              end,
              roleId: r.id,
              floor: r.floor ?? 0,
              band: sample?.band,
              need,
              estimated: !!estimated,
            });
        }
        start = end;
      }
    }
  }
  for (let i = 1; i <= H.monthDays(month); i++) {
    const date = month + "-" + String(i).padStart(2, "0");
    if (date < today || state.store.hours[H.weekday(date)].closed) continue;
    for (const r of state.store.roles)
      for (const w of r.support || []) {
        const a = H.mins(w.start),
          b = H.mins(w.end);
        if (b > a && w.need > 0)
          intervals.push({
            date,
            start: a,
            end: b,
            roleId: r.id,
            need: w.need,
            floor: w.need,
            estimated: false,
          });
      }
  }
  return { reference, intervals };
}

export function shortageIntervals(state, intervals) {
  const spans = Object.values(state.schedules)
    .flatMap((s) => s.shifts)
    .flatMap((s) => ranges(s).map((span) => ({ role: s.roleId, span })));
  const gaps = [],
    lastByRole = new Map();
  for (const slot of intervals) {
    const base = midnight(slot.date),
      lo = base + slot.start,
      hi = base + slot.end;
    const available = spans.filter(
      (s) => s.role === slot.roleId && s.span[0] < hi && s.span[1] > lo,
    );
    const cuts = [
      ...new Set([
        lo,
        hi,
        ...available.flatMap((s) => s.span).filter((t) => t > lo && t < hi),
      ]),
    ].sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i],
        b = cuts[i + 1],
        missing =
          slot.need -
          available.filter((s) => s.span[0] <= a && s.span[1] > a).length;
      if (missing <= 0) continue;
      const start = clock(a - base),
        end = clock(b - base),
        key = slot.date + slot.roleId,
        previous = lastByRole.get(key);
      if (
        previous &&
        previous.end === start &&
        previous.missing === missing &&
        previous.hardMissing ===
          Math.max(0, (slot.floor || 0) - (slot.need - missing)) &&
        previous.estimated === slot.estimated
      ) {
        previous.end = end;
        continue;
      }
      const gap = {
        date: slot.date,
        start,
        end,
        roleId: slot.roleId,
        missing,
        estimated: slot.estimated,
        hardMissing: Math.max(0, (slot.floor || 0) - (slot.need - missing)),
      };
      gaps.push(gap);
      lastByRole.set(key, gap);
    }
  }
  return gaps;
}
