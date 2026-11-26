// Monthly workspace payload for the existing revisioned snapshot store.
export function validMonthly(s) {
  const obj = (v) => v && Object.getPrototypeOf(v) === Object.prototype;
  const text = (v, max = 200) =>
    typeof v === "string" && v.length > 0 && v.length <= max;
  const list = (v, max, test) =>
    Array.isArray(v) && v.length <= max && v.every(test);
  const integer = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const clock = (v) =>
    typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  const date = (v) =>
    typeof v === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().startsWith(v);
  const days = (v, test) => list(v, 7, test) && v.length === 7;
  const unique = (rows) => new Set(rows.map((x) => x.id)).size === rows.length;
  if (
    !obj(s) ||
    s.version !== 2 ||
    typeof s.demo !== "boolean" ||
    !obj(s.store) ||
    !text(s.store.name) ||
    ![15, 30, 60].includes(s.store.interval)
  )
    return false;
  const optional = (v, test) => v == null || test(v);
  const optionalInt = (v, max) => optional(v, (n) => integer(n, 0, max));
  if (
    !optional(
      s.actualCosts,
      (o) =>
        obj(o) &&
        Object.entries(o).every(
          ([m, n]) =>
            /^\d{4}-(0[1-9]|1[012])$/.test(m) && Number.isFinite(n) && n >= 0,
        ),
    )
  )
    return false;
  if (
    !list(
      s.store.roles,
      100,
      (r) =>
        obj(r) &&
        text(r.id) &&
        text(r.name) &&
        integer(r.min, 0, 20) &&
        optionalInt(r.floor, 20) &&
        optional(
          r.levels,
          (v) =>
            list(v, 3, (n) => integer(n, 0, 20)) &&
            v.length === 3 &&
            v[0] <= v[1] &&
            v[1] <= v[2],
        ) &&
        optional(r.support, (v) =>
          list(
            v,
            48,
            (x) =>
              obj(x) &&
              clock(x.start) &&
              clock(x.end) &&
              x.start < x.end &&
              integer(x.need, 1, 20),
          ),
        ) &&
        (r.salesPerHour == null || integer(r.salesPerHour, 0, 100000000)),
    ) ||
    !unique(s.store.roles) ||
    !days(
      s.store.hours,
      (h) =>
        obj(h) &&
        typeof h.closed === "boolean" &&
        clock(h.open) &&
        clock(h.close),
    )
  )
    return false;
  const roles = new Set(s.store.roles.map((r) => r.id));
  if (
    !list(
      s.employees,
      1000,
      (e) =>
        obj(e) &&
        text(e.id) &&
        text(e.name) &&
        typeof e.active === "boolean" &&
        list(e.skills, 100, (id) => roles.has(id)) &&
        integer(e.maxWeekly, 0, 168) &&
        optionalInt(e.minWeekly, e.maxWeekly) &&
        optionalInt(e.maxDaily, 24) &&
        optionalInt(e.minRest, 48) &&
        optionalInt(e.breakMinutes, 240) &&
        optionalInt(e.breakAfter, 16) &&
        optional(e.daysOff, (v) => list(v, 2000, date)) &&
        optional(e.exceptions, (v) =>
          list(
            v,
            2000,
            (x) =>
              obj(x) &&
              date(x.date) &&
              clock(x.start) &&
              clock(x.end) &&
              typeof x.enabled === "boolean",
          ),
        ) &&
        optional(e.fixed, (v) =>
          list(
            v,
            100,
            (x) =>
              obj(x) &&
              integer(x.weekday, 0, 6) &&
              roles.has(x.roleId) &&
              clock(x.start) &&
              clock(x.end),
          ),
        ) &&
        integer(e.wage, 0, 10000000) &&
        days(
          e.availability,
          (a) =>
            obj(a) &&
            typeof a.enabled === "boolean" &&
            clock(a.start) &&
            clock(a.end),
        ),
    ) ||
    !unique(s.employees)
  )
    return false;
  const people = new Set(s.employees.map((e) => e.id));
  const shift = (v) =>
    obj(v) &&
    text(v.id) &&
    date(v.date) &&
    clock(v.start) &&
    clock(v.end) &&
    roles.has(v.roleId) &&
    people.has(v.employeeId) &&
    optionalInt(v.breakMinutes, 960) &&
    (!v.breakMinutes || clock(v.breakStart)) &&
    optionalInt(v.rate, 10000000);
  if (
    !obj(s.schedules) ||
    !Object.entries(s.schedules).every(
      ([m, v]) =>
        /^\d{4}-(0[1-9]|1[0-2])$/.test(m) &&
        obj(v) &&
        ["draft", "final", "revised"].includes(v.status) &&
        list(v.shifts, 100000, (x) => shift(x) && x.date.startsWith(m)) &&
        unique(v.shifts),
    )
  )
    return false;
  if (
    !list(
      s.salesImports,
      10000,
      (v) =>
        obj(v) &&
        text(v.id) &&
        text(v.name, 512) &&
        ["daily", "hourly"].includes(v.resolution) &&
        list(
          v.records,
          100000,
          (r) =>
            obj(r) &&
            date(r.date) &&
            Number.isFinite(r.amount) &&
            r.amount >= 0 &&
            (r.time === null || clock(r.time)),
        ),
    )
  )
    return false;
  return (
    list(
      s.absences,
      10000,
      (a) =>
        obj(a) &&
        text(a.id) &&
        date(a.date) &&
        clock(a.start) &&
        clock(a.end) &&
        roles.has(a.roleId) &&
        people.has(a.employeeId) &&
        ["open", "filled", "cancelled", "closed"].includes(a.status) &&
        (!a.segments || list(a.segments, 3, shift)),
    ) && Array.isArray(s.history)
  );
}
