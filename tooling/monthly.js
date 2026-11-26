import {
  CpModel,
  CpSolver,
  CpSolverStatus,
  LinearExpr,
} from "cpsat-js/portable";
import H from "../frontend/domain/model.js";
import {
  monthlyDemand,
  monday,
  shortageIntervals,
} from "../frontend/domain/demand.js";
import {
  availableWindows,
  clock,
  midnight,
  span,
  paidMinutes,
  intersect,
  ranges,
  plannedBreak,
  protectedShift,
} from "../frontend/domain/work.js";
const sum = (xs) => xs.reduce((n, x) => n.plus(x), LinearExpr.fromConstant(0));
function solveWeek(state, startOfWeek, slots, existing, solver, cutoff) {
  const model = new CpModel(),
    choices = [],
    penalties = [],
    shortages = [],
    dates = [...new Set(slots.map((s) => s.date))],
    week = midnight(startOfWeek);
  let bound = 0;
  function penalty(expr, weight, limit = 1) {
    penalties.push(expr.times(weight));
    bound += weight * limit;
  }
  for (const employee of state.employees) {
    if (!employee.active || employee.availabilityConfirmed === false) continue;
    const fixed = existing.filter((s) => s.employeeId === employee.id),
      terms = [],
      employeeChoices = [];
    const booked = fixed.reduce(
        (n, s) => n + paidMinutes(s, [week, week + 10080]),
        0,
      ),
      remaining = Math.floor(employee.maxWeekly * 60) - booked;
    if (remaining < 30) continue;
    for (const date of dates) {
      const today = midnight(date),
        daySlots = slots.filter((s) => s.date === date),
        daily = [],
        priorPaid = fixed.reduce(
          (n, s) => n + paidMinutes(s, [today, today + 1440]),
          0,
        );
      for (const roleId of employee.skills) {
        const needs = daySlots.filter((s) => s.roleId === roleId);
        if (!needs.length) continue;
        const from = Math.min(...needs.map((s) => s.start)),
          to = Math.max(...needs.map((s) => s.end));
        const peak = needs.filter(
          (s) => s.need === Math.max(...needs.map((x) => x.need)),
        );
        for (const [lo, hi] of availableWindows(employee, date)) {
          const a = Math.max(
              from,
              lo,
              Math.ceil((cutoff - today) / state.store.interval) *
                state.store.interval,
            ),
            b = Math.min(to, hi),
            limit = Math.min(
              960,
              (employee.maxDaily || 16) * 60 -
                priorPaid +
                (employee.breakPaid ? 0 : employee.breakMinutes || 0),
            );
          if (b - a < 30 || limit < 30) continue;
          const starts = new Set([
            a,
            Math.max(a, b - limit),
            Math.max(a, Math.min(...peak.map((x) => x.start))),
          ]);
          const pairs = new Set();
          for (const t of starts) {
            const end = Math.min(b, t + limit);
            if (end > t) pairs.add(t + "," + end);
          }
          const demandChanges = needs
            .filter((s, i) => i && s.need !== needs[i - 1].need)
            .map((s) => s.start)
            .filter((t) => t > a && t < b);
          for (const cut of [demandChanges[0], demandChanges.at(-1)].filter(
            Number.isFinite,
          )) {
            pairs.add(a + "," + Math.min(cut, a + limit));
            pairs.add(Math.max(cut, b - limit) + "," + b);
          }
          for (const key of pairs) {
            const [start, end] = key.split(",").map(Number);
            if (end - start < 30) continue;
            const x = {
              date,
              employeeId: employee.id,
              roleId,
              start: clock(start),
              end: clock(end),
              rate: employee.wage,
              status: "planned",
            };
            Object.assign(x, plannedBreak(employee, x));
            const payable = paidMinutes(x);
            if (
              payable <= 0 ||
              payable > remaining ||
              payable + priorPaid > (employee.maxDaily || 24) * 60
            )
              continue;
            const period = span(x);
            if (
              fixed.some((y) => {
                const [c, d] = span(y);
                return (
                  intersect(period, [c, d]) > 0 ||
                  (y.date !== date &&
                    Math.max(c - period[1], period[0] - d) <
                      (employee.minRest || 0) * 60)
                );
              })
            )
              continue;
            const variable = model.newBoolVar("shift" + choices.length),
              c = { x, variable, period, work: ranges(x) };
            choices.push(c);
            employeeChoices.push(c);
            daily.push(variable.toLinearExpr());
            terms.push(variable.times(payable));
            const skill = employee.levels?.[roleId],
              weight =
                Math.ceil((employee.wage * payable) / 6000) +
                1 +
                (skill === "숙련" ? 0 : skill === "교육 중" ? 8 : 2);
            penalty(variable, weight);
          }
        }
      }
      if (daily.length) model.add(sum(daily).le(1));
    }
    if (terms.length) {
      model.add(sum(terms).le(remaining));
      const target = Math.max(0, (employee.minWeekly || 0) * 60 - booked);
      if (target) {
        const under = model.newIntVar(0, target, "minimum" + choices.length);
        model.add(sum(terms).plus(under.toLinearExpr()).ge(target));
        penalty(under, 25, target);
      }
    }
    if (employee.minRest)
      for (let i = 0; i < employeeChoices.length; i++)
        for (const b of employeeChoices.slice(i + 1)) {
          const a = employeeChoices[i];
          if (
            a.x.date !== b.x.date &&
            Math.max(b.period[0] - a.period[1], a.period[0] - b.period[1]) <
              employee.minRest * 60
          )
            model.add(
              a.variable.toLinearExpr().plus(b.variable.toLinearExpr()).le(1),
            );
        }
  }
  for (const slot of slots) {
    const day = midnight(slot.date),
      lo = day + slot.start,
      hi = day + slot.end,
      role = slot.roleId;
    const c = choices.filter(
        (y) =>
          y.x.date === slot.date &&
          y.x.roleId === role &&
          intersect(y.period, [lo, hi]),
      ),
      fixed = existing
        .filter((y) => y.roleId === role && intersect(span(y), [lo, hi]))
        .flatMap((y) => ranges(y));
    const bounds = [
      ...new Set(
        [lo, hi, ...c.flatMap((y) => y.work.flat()), ...fixed.flat()].filter(
          (t) => t >= lo && t <= hi,
        ),
      ),
    ].sort((a, b) => a - b);
    for (let i = 0; i < bounds.length - 1; i++) {
      const at = bounds[i],
        v = c
          .filter((y) => y.work.some(([a, b]) => a <= at && at < b))
          .map((y) => y.variable.toLinearExpr()),
        filled = fixed.filter(([a, b]) => a <= at && at < b).length;
      const floor = Math.max(0, (slot.floor || 0) - filled);
      if (floor > v.length)
        throw Error(
          slot.date +
            " " +
            clock(at - day) +
            " · 필수 운영 인원을 충족할 후보가 부족합니다.",
        );
      if (floor) model.add(sum(v).ge(floor));
      const target = Math.min(Math.max(0, slot.need - filled), v.length);
      if (!target) continue;
      const gap = model.newIntVar(0, target, "gap" + shortages.length);
      model.add(sum(v).plus(gap.toLinearExpr()).ge(target));
      shortages.push(gap.times(bounds[i + 1] - at));
    }
  }
  if (!choices.length) return { shifts: [], optimal: true };
  model.minimize(
    sum(shortages)
      .times(bound + 1)
      .plus(sum(penalties)),
  );
  const result = solver.solve(model, { maxTimeInSeconds: 4 });
  if (
    ![CpSolverStatus.FEASIBLE, CpSolverStatus.OPTIMAL].includes(result.status)
  )
    throw Error(
      "편성 가능한 결과를 찾지 못했습니다. 필수 인원과 직원 조건을 확인하세요.",
    );
  return {
    optimal: result.status === CpSolverStatus.OPTIMAL,
    shifts: choices
      .filter((c) => result.value(c.variable))
      .map((c) => ({ ...c.x, id: H.id() })),
  };
}
export async function solveMonth(state, month, progress) {
  const prior = state.schedules[month],
    today = H.today(),
    cutoff =
      midnight(today) +
      H.mins(
        new Intl.DateTimeFormat("en-GB", {
          timeZone: "Asia/Seoul",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }).format(new Date()),
      );
  if (prior?.status === "final" || month < today.slice(0, 7))
    throw Error("과거 또는 확정된 달은 자동 편성할 수 없습니다.");
  if (
    !state.employees.some((e) => e.active && e.availabilityConfirmed !== false)
  )
    throw Error("근무 조건이 확인된 직원을 먼저 등록하세요.");
  const preserved = (prior?.shifts || []).filter(
    (x) => span(x)[0] < cutoff || protectedShift(state, x) || x.locked,
  );
  const roster = {
    status: "draft",
    shifts: [...preserved],
    notes: prior?.notes || {},
    history: prior?.history || [],
    engine: "CP-SAT",
    optimal: true,
  };
  const next = { ...state, schedules: { ...state.schedules, [month]: roster } };
  for (let i = 1; i <= H.monthDays(month); i++) {
    const date = month + "-" + String(i).padStart(2, "0");
    if (date < today) continue;
    for (const e of state.employees.filter((e) => e.active))
      for (const f of (e.fixed || []).filter(
        (f) => f.weekday === H.weekday(date),
      )) {
        if (midnight(date) + H.mins(f.start) < cutoff) continue;
        if (
          preserved.some(
            (x) =>
              x.date === date &&
              x.employeeId === e.id &&
              x.start === f.start &&
              x.end === f.end,
          )
        )
          continue;
        const x = {
          date,
          employeeId: e.id,
          roleId: f.roleId,
          start: f.start,
          end: f.end,
          id: H.id(),
          rate: e.wage,
          status: "fixed",
        };
        Object.assign(x, plannedBreak(e, x));
        const errors = H.validation(next, x);
        if (errors.length)
          throw Error(
            date + " " + e.name + " 고정 근무 · " + errors.join(" · "),
          );
        roster.shifts.push(x);
      }
  }
  const { reference, intervals } = monthlyDemand(state, month),
    weeks = new Map();
  roster.reference = reference;
  for (const s of intervals) {
    if (midnight(s.date) + s.end <= cutoff) continue;
    const w = monday(s.date);
    if (!weeks.has(w)) weeks.set(w, []);
    weeks.get(w).push(s);
  }
  if (!intervals.length && !roster.shifts.some((s) => s.date >= today))
    throw Error("영업일과 업무별 인원을 설정하세요.");
  const solver = await CpSolver.create({
    locateFile: () => new URL("cpsat.wasm", import.meta.url).href,
  });
  let index = 0;
  for (const [week, slots] of weeks) {
    progress(++index, weeks.size);
    const result = solveWeek(
      next,
      week,
      slots,
      Object.values(next.schedules).flatMap((s) => s.shifts),
      solver,
      cutoff,
    );
    roster.shifts.push(...result.shifts);
    roster.optimal &&= result.optimal;
  }
  const gaps = shortageIntervals(next, intervals);
  return {
    roster,
    gapCount: gaps.length,
    estimated: intervals.filter((x) => x.estimated).length,
    intervalCount: intervals.length,
    preserved: preserved.length,
    before: prior ? H.cost(state, prior.shifts) : null,
  };
}
