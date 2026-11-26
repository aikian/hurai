import {
  CpModel,
  CpSolver,
  CpSolverStatus,
  LinearExpr,
} from "cpsat-js/portable";
import H from "../frontend/domain/model.js";
import {
  monthlyDemand,
  clock,
  monday,
  midnight,
  shiftSpan,
  windowsForDay,
  shortageIntervals,
} from "../frontend/domain/demand.js";

const sum = (xs) => xs.reduce((a, b) => a.plus(b), LinearExpr.fromConstant(0));
const overlap = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));
function solveWeek(state, week, slots, existing, solver) {
  const model = new CpModel(),
    choices = [],
    costs = [],
    gaps = [];
  const base = midnight(week),
    dates = [...new Set(slots.map((s) => s.date))];
  let maxCost = 0;
  for (const e of state.employees) {
    if (!e.active || e.availabilityConfirmed === false) continue;
    const fixed = existing.filter((s) => s.employeeId === e.id),
      weekTerms = [];
    const remaining =
      Math.floor(e.maxWeekly * 60) -
      fixed.reduce((n, s) => n + overlap(base, base + 10080, ...s.span), 0);
    if (remaining < 30) continue;
    for (const date of dates) {
      const day = midnight(date);
      const opens = windowsForDay(
        date,
        state.store.hours,
        (h) => [h.open, h.close],
        (h) => !h.closed,
      );
      const available = windowsForDay(
        date,
        e.availability,
        (h) => [h.start, h.end],
        (h) => h.enabled,
      );
      for (const [open, close] of opens) {
        const step = state.store.interval;
        const cut = open + Math.ceil((close - open) / 2 / step) * step;
        const bounds =
          close - open >= 240 && cut < close
            ? [open, cut, close]
            : [open, close];
        for (let i = 0; i < bounds.length - 1; i++)
          for (const [a, b] of available) {
            const start = Math.max(bounds[i], a),
              end = Math.min(bounds[i + 1], b),
              len = end - start;
            if (
              len < 30 ||
              len > 960 ||
              len > remaining ||
              fixed.some((s) => overlap(day + start, day + end, ...s.span))
            )
              continue;
            const sameTime = [];
            for (const roleId of e.skills) {
              if (
                !slots.some(
                  (s) =>
                    s.date === date &&
                    s.roleId === roleId &&
                    s.start < end &&
                    start < s.end,
                )
              )
                continue;
              const variable = model.newBoolVar("shift" + choices.length),
                cost = Math.ceil((e.wage * len) / 60 / 100) + 1;
              choices.push({
                employeeId: e.id,
                roleId,
                date,
                start,
                end,
                variable,
              });
              costs.push(variable.times(cost));
              maxCost += cost;
              sameTime.push(variable.toLinearExpr());
              weekTerms.push(variable.times(len));
            }
            if (sameTime.length > 1) model.add(sum(sameTime).le(1));
          }
      }
    }
    if (weekTerms.length) model.add(sum(weekTerms).le(remaining));
  }
  for (const slot of slots) {
    const day = midnight(slot.date),
      candidates = choices.filter(
        (x) =>
          x.date === slot.date &&
          x.roleId === slot.roleId &&
          x.start < slot.end &&
          x.end > slot.start,
      );
    const fixed = existing.filter(
      (s) =>
        s.roleId === slot.roleId &&
        overlap(day + slot.start, day + slot.end, ...s.span),
    );
    const bounds = [
      ...new Set(
        [
          slot.start,
          slot.end,
          ...candidates.flatMap((x) => [x.start, x.end]),
          ...fixed.flatMap((s) => s.span.map((n) => n - day)),
        ].filter((n) => n >= slot.start && n <= slot.end),
      ),
    ].sort((a, b) => a - b);
    for (let b = 0; b < bounds.length - 1; b++) {
      const at = bounds[b],
        required = Math.max(
          0,
          slot.need -
            fixed.filter((s) => s.span[0] <= day + at && day + at < s.span[1])
              .length,
        );
      const coverage = candidates
        .filter((x) => x.start <= at && at < x.end)
        .map((x) => x.variable.toLinearExpr());
      if (!required || !coverage.length) continue;
      // Reducing an unavoidable constant shortage does not change the solution.
      const target = Math.min(required, coverage.length);
      const gap = model.newIntVar(0, target, "gap" + gaps.length);
      model.add(sum(coverage).plus(gap.toLinearExpr()).ge(target));
      gaps.push(gap.times(bounds[b + 1] - at));
    }
  }
  if (!choices.length) return { shifts: [], optimal: true };
  model.minimize(
    sum(gaps)
      .times(maxCost + 1)
      .plus(sum(costs)),
  );
  const solution = solver.solve(model, { maxTimeInSeconds: 3 });
  if (
    ![CpSolverStatus.OPTIMAL, CpSolverStatus.FEASIBLE].includes(solution.status)
  )
    throw Error(
      "시간 안에 편성안을 찾지 못했습니다. 직원 조건을 확인하고 다시 계산하세요.",
    );
  const shifts = choices
    .filter((c) => solution.value(c.variable))
    .map((c) => ({
      id: H.id(),
      date: c.date,
      start: clock(c.start),
      end: clock(c.end),
      roleId: c.roleId,
      employeeId: c.employeeId,
      status: "planned",
    }));
  return { shifts, optimal: solution.status === CpSolverStatus.OPTIMAL };
}
export async function solveMonth(state, month, progress) {
  if (state.schedules[month]) throw Error("이미 근무표가 있는 달입니다.");
  if (
    !state.employees.some((e) => e.active && e.availabilityConfirmed !== false)
  )
    throw Error("근무 조건이 확인된 직원을 등록하세요.");
  const { reference, intervals } = monthlyDemand(state, month),
    weeks = new Map();
  for (const slot of intervals) {
    const week = monday(slot.date);
    if (!weeks.has(week)) weeks.set(week, []);
    weeks.get(week).push(slot);
  }
  if (!intervals.length) throw Error("편성할 영업일과 필요 인원을 확인하세요.");
  const solver = await CpSolver.create({
    locateFile: () => new URL("cpsat.wasm", import.meta.url).href,
  });
  const existing = Object.values(state.schedules)
    .flatMap((s) => s.shifts)
    .map((s) => ({ ...s, span: shiftSpan(s) }));
  const shifts = [];
  let optimal = true,
    index = 0;
  for (const [week, slots] of weeks) {
    progress(++index, weeks.size);
    const result = solveWeek(state, week, slots, existing, solver);
    shifts.push(...result.shifts);
    optimal &&= result.optimal;
  }
  const roster = {
    status: "draft",
    shifts,
    notes: {},
    history: [],
    engine: "CP-SAT",
    optimal,
    reference,
  };
  const next = { ...state, schedules: { ...state.schedules, [month]: roster } };
  const gaps = shortageIntervals(next, intervals);
  return {
    roster,
    gapCount: gaps.length,
    estimated: intervals.filter((x) => x.estimated).length,
    intervalCount: intervals.length,
  };
}
