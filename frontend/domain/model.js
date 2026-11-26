import {
  span as absoluteSpan,
  breakSpan,
  paidMinutes,
  availableWindows,
  midnight,
  dayAt,
  intersect,
} from "./work.js";
/* HURAI v2: dates and clock times are retained at their source precision. */
const H = (() => {
  const KEY = "hurai-workspace-v2";
  const DAY = ["일", "월", "화", "수", "목", "금", "토"];
  const date = (d) => new Date(d + "T12:00:00Z");
  const add = (d, n) => {
    const x = date(d);
    x.setUTCDate(x.getUTCDate() + n);
    return x.toISOString().slice(0, 10);
  };
  const weekday = (d) => date(d).getUTCDay();
  const monthDays = (m) => new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();
  const mins = (t) => {
    const m = /^(\d\d):(\d\d)$/.exec(t || "");
    return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : NaN;
  };
  const duration = (start, end) => {
    const a = mins(start),
      b = mins(end);
    return Number.isFinite(a) && Number.isFinite(b)
      ? (b <= a ? b + 1440 : b) - a
      : NaN;
  };
  const span = (s) => {
    const a = date(s.date).getTime() / 60000 + mins(s.start);
    return [a, a + duration(s.start, s.end)];
  };
  const overlap = (a, b) => {
    const x = span(a),
      y = span(b);
    return x[0] < y[1] && y[0] < x[1];
  };
  const id = () =>
    crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random();
  const today = () =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  const base = (demo = false) => ({
    version: 2,
    demo,
    store: {
      name: demo ? "후라이 예시 매장" : "우리 매장",
      interval: 30,
      hours: DAY.map((_, d) => ({
        open: d === 0 ? "12:00" : "11:00",
        close: d === 0 ? "21:00" : "22:00",
        closed: false,
      })),
      roles: [
        { id: "hall", name: "홀 서빙", min: 1 },
        { id: "kitchen", name: "주방", min: 1 },
        { id: "grill", name: "그릴", min: 0 },
      ],
    },
    employees: [],
    salesImports: [],
    schedules: {},
    absences: [],
    history: [],
    legacyBackup: null,
  });
  const demo = () => {
    const s = base(true);
    s.demoEdition = 4;
    "김지훈 박서연 이민수 최예린 정현우 윤하진 강도윤 한소희 오지수 서준호 임유진 신태민 장하늘"
      .split(" ")
      .forEach((name, i) => {
        s.employees.push({
          id: id(),
          name,
          employment: i % 4 ? "아르바이트" : "정직원",
          active: true,
          skills: [["hall"], ["kitchen"], ["grill"], ["hall", "grill"]][i % 4],
          maxWeekly: i % 4 ? 30 : 40,
          wage: 12000 + (i % 4) * 500,
          availability: DAY.map((_, d) => ({
            enabled: d !== (i + 2) % 7,
            start: "10:00",
            end: "23:00",
          })),
          skillLevel: "일반",
        });
      });
    const m = today().slice(0, 7),
      prev = add(m + "-01", -1).slice(0, 7);
    s.store.roles.forEach((r, i) => {
      r.levels = i === 2 ? [0, 1, 2] : [1, 2, 3];
    });
    s.employees.forEach((e, i) => {
      e.skills =
        i % 4 === 0
          ? ["hall", "grill"]
          : i % 3 === 1
            ? ["kitchen"]
            : i % 3 === 2
              ? ["grill"]
              : ["hall"];
      e.levels = Object.fromEntries(
        e.skills.map((k) => [k, i % 3 === 0 ? "숙련" : "일반"]),
      );
      e.maxWeekly = 40;
      e.maxDaily = 9;
      e.minRest = 8;
    });
    for (const mo of [prev, m]) {
      const shifts = [],
        records = [];
      for (let i = 1; i <= monthDays(mo); i++) {
        const date = mo + "-" + String(i).padStart(2, "0"),
          w = weekday(date);
        for (let h = 11; h < 22; h++)
          if (mo === prev || date <= today())
            records.push({
              date,
              time: String(h) + ":00",
              amount:
                Math.round(
                  ((35000 +
                    (h >= 18 && h <= 20
                      ? 175000
                      : h >= 12 && h <= 14
                        ? 86000
                        : 12000)) *
                    (w === 5 || w === 6 ? 1.38 : 1) *
                    (0.92 + ((i * 7 + h) % 13) / 75)) /
                    100,
                ) * 100,
            });
        for (const [j, e] of s.employees.entries()) {
          if (!e.availability[w].enabled || (i + j * 3) % 7 > 3) continue;
          const roleId = e.skills[(i + j) % e.skills.length],
            start = j % 3 === 0 ? 11 : j % 3 === 1 ? 14 : 16,
            end = Math.min(start + (mo === prev ? 7 : 6), w === 0 ? 21 : 22);
          shifts.push({
            id: id(),
            date,
            employeeId: e.id,
            roleId,
            start: start + ":00",
            end: end + ":00",
            rate: e.wage,
            status: mo === prev ? "recorded" : "planned",
          });
        }
      }
      s.schedules[mo] = {
        status: mo === prev ? "final" : "draft",
        shifts,
        notes: {},
        history: [],
      };
      s.salesImports.push({
        id: id(),
        name: mo + " 예시 시간별 매출",
        records,
        resolution: "hourly",
        uploadedAt: new Date().toISOString(),
      });
      if (mo === prev) s.schedules[mo].recordedBasicCost = cost(s, shifts);
    }
    const sample = s.schedules[m].shifts.find(
      (x) => x.date >= today() && x.roleId === "hall",
    );
    if (sample)
      s.absences.push({
        id: id(),
        shiftId: sample.id,
        sourceMonth: m,
        date: sample.date,
        employeeId: sample.employeeId,
        roleId: sample.roleId,
        start: sample.start,
        end: sample.end,
        status: "open",
        responses: {},
      });
    // A completed replacement lets a presenter show both the pending and
    // resolved states without changing the open absence used in the demo.
    const resolved = s.schedules[m].shifts
      .filter(
        (x) =>
          x.date > today() &&
          x.id !== sample?.id &&
          x.roleId === "kitchen",
      )
      .map((shift) => ({
        shift,
        candidate: s.employees.find(
          (e) =>
            e.id !== shift.employeeId &&
            !validation(s, {
              ...shift,
              id: id(),
              employeeId: e.id,
              rate: e.wage,
            }).length,
        ),
      }))
      .find((entry) => entry.candidate);
    if (resolved) {
      const { shift: resolvedShift, candidate } = resolved;
      const replacement = {
        ...resolvedShift,
        id: id(),
        employeeId: candidate.id,
        rate: candidate.wage,
        status: "replacement",
      };
      s.schedules[m].shifts = s.schedules[m].shifts.filter(
        (x) => x.id !== resolvedShift.id,
      );
      s.schedules[m].shifts.push(replacement);
      s.absences.push({
        id: id(),
        shiftId: resolvedShift.id,
        sourceMonth: m,
        date: resolvedShift.date,
        employeeId: resolvedShift.employeeId,
        roleId: resolvedShift.roleId,
        start: resolvedShift.start,
        end: resolvedShift.end,
        status: "filled",
        responses: { [candidate.id]: "수락" },
        replacementId: candidate.id,
        originalShift: resolvedShift,
        segments: [replacement],
      });
    }
    return s;
  };
  function migrate(old) {
    const s = base(!!old.demo);
    s.legacyBackup = old;
    s.store.name = old.store?.name || "기존 매장";
    s.employees = (old.staff || []).map((e, i) => ({
      id: "legacy-" + i,
      name: e.name,
      employment: "미확인",
      active: true,
      skills: (e.skill || []).map((n) => s.store.roles[n]?.id).filter(Boolean),
      maxWeekly: e.max,
      wage: e.wage,
      availability: DAY.map((_, w) => ({
        enabled: e.off !== (w + 6) % 7,
        start: e.available === 1 ? "17:00" : "11:00",
        end: e.available === 0 ? "16:00" : "22:00",
      })),
      skillLevel: "미확인",
      availabilityConfirmed: false,
    }));
    Object.entries(old.weeks || {}).forEach(([start, w]) => {
      (w.grid || []).forEach((row, i) =>
        row.forEach((v, d) => {
          if (!v) return;
          const day = add(start, d),
            m = day.slice(0, 7);
          s.schedules[m] ||= {
            status: "draft",
            shifts: [],
            notes: {},
            history: [],
          };
          s.schedules[m].shifts.push({
            id: id(),
            employeeId: s.employees[i]?.id,
            date: day,
            start: v.p === 0 ? "11:00" : "17:00",
            end: v.p === 0 ? "16:00" : "22:00",
            roleId: s.store.roles[v.r]?.id,
            status: "planned",
            source: "legacy",
          });
        }),
      );
      (w.absences || []).forEach((a) =>
        s.absences.push({
          id: id(),
          date: add(start, a.d),
          employeeId: s.employees[a.i]?.id,
          start: a.p === 0 ? "11:00" : "17:00",
          end: a.p === 0 ? "16:00" : "22:00",
          roleId: s.store.roles[a.r]?.id,
          status:
            a.replacement != null ? "filled" : a.closed ? "closed" : "open",
          replacementId:
            a.replacement != null ? s.employees[a.replacement]?.id : null,
          source: "legacy",
        }),
      );
    });
    return s;
  }
  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      if (v?.version === 2) return v;
    } catch {}
    try {
      const old = JSON.parse(localStorage.getItem("hurai-workspace-v1"));
      if (old) {
        const s = migrate(old);
        save(s);
        return s;
      }
    } catch {}
    const s = demo();
    save(s);
    return s;
  }
  function save(s) {
    localStorage.setItem(KEY, JSON.stringify(s));
  }
  function schedule(s, m) {
    return (
      s.schedules[m] || { status: "none", shifts: [], notes: {}, history: [] }
    );
  }
  function validation(s, shift, excludeId) {
    const errors = [],
      e = s.employees.find((x) => x.id === shift.employeeId),
      role = s.store.roles.find((x) => x.id === shift.roleId);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(shift.date) ||
      !Number.isFinite(date(shift.date).getTime()) ||
      date(shift.date).toISOString().slice(0, 10) !== shift.date
    )
      return ["올바른 근무 날짜를 입력하세요."];
    const len = duration(shift.start, shift.end);
    if (!e || !e.active) errors.push("재직 중인 직원을 선택하세요.");
    if (!role) errors.push("업무를 선택하세요.");
    if (
      !/^\d{4}-\d\d-\d\d$/.test(shift.date) ||
      !Number.isFinite(len) ||
      len < 30 ||
      len > 960
    )
      errors.push("근무시간은 30분 이상 16시간 이하로 입력하세요.");
    if (e && role && !e.skills.includes(role.id))
      errors.push("수행 가능 업무가 아닙니다.");
    if (!Number.isFinite(len) || !Number.isFinite(mins(shift.start)))
      return errors;
    const [a, b] = absoluteSpan(shift),
      rest = breakSpan(shift);
    if (
      shift.breakMinutes &&
      (!rest ||
        !Number.isFinite(rest[0]) ||
        rest[0] < a ||
        rest[1] > b ||
        rest[1] <= rest[0])
    )
      errors.push("휴게 시간을 근무 구간 안으로 설정하세요.");
    if (
      e?.breakMinutes &&
      len >= (e.breakAfter || 4) * 60 &&
      Number(shift.breakMinutes || 0) < e.breakMinutes
    )
      errors.push("직원의 최소 휴게시간을 확인하세요.");
    const all = Object.values(s.schedules)
      .flatMap((x) => x.shifts)
      .filter((x) => x.id !== excludeId && x.employeeId === shift.employeeId);
    if (e) {
      for (let d = midnight(shift.date); d < b; d += 1440) {
        const required = intersect([a, b], [d, d + 1440]);
        if (
          availableWindows(e, dayAt(d)).reduce(
            (n, [lo, hi]) => n + intersect([a, b], [d + lo, d + hi]),
            0,
          ) < required
        )
          errors.push("확인된 근무 가능 시간을 벗어납니다.");
        if (
          e.maxDaily &&
          [shift, ...all].reduce(
            (n, x) => n + paidMinutes(x, [d, d + 1440]),
            0,
          ) >
            e.maxDaily * 60
        )
          errors.push("일일 유급 근무시간 상한을 넘습니다.");
      }
      for (const offset of [-1, 0, 1]) {
        const d = add(shift.date, offset);
        for (const f of e.fixed || []) {
          if (f.weekday !== weekday(d)) continue;
          const slot = { ...f, date: d };
          if (
            intersect([a, b], absoluteSpan(slot)) &&
            !(
              f.roleId === shift.roleId &&
              d === shift.date &&
              f.start === shift.start &&
              f.end === shift.end
            )
          )
            errors.push("고정 근무 일정과 겹칩니다.");
        }
      }
      if (
        all.some((x) => {
          const [c, d] = absoluteSpan(x);
          return a < d && c < b;
        })
      )
        errors.push("기존 근무와 시간이 겹칩니다.");
      if (
        e.minRest &&
        all.some((x) => {
          const [c, d] = absoluteSpan(x);
          return (
            x.date !== shift.date &&
            Math.max(a - d, c - b) >= 0 &&
            Math.max(a - d, c - b) < e.minRest * 60
          );
        })
      )
        errors.push("근무 사이 최소 휴식시간이 부족합니다.");
      const base = midnight(add(shift.date, -((weekday(shift.date) + 6) % 7)));
      for (const w of [base, base + 10080])
        if (
          paidMinutes(shift, [w, w + 10080]) &&
          [shift, ...all].reduce(
            (n, x) => n + paidMinutes(x, [w, w + 10080]),
            0,
          ) >
            e.maxWeekly * 60
        )
          errors.push("주간 근무시간 상한을 넘습니다.");
    }
    return [...new Set(errors)];
  }
  function cost(s, shifts) {
    return shifts.reduce(
      (n, x) =>
        n +
        (paidMinutes(x) / 60) *
          (x.rate ?? s.employees.find((e) => e.id === x.employeeId)?.wage ?? 0),
      0,
    );
  }
  function countAt(shifts, day, minute, roleId) {
    return shifts.filter(
      (x) =>
        x.roleId === roleId &&
        span(x)[0] <= date(day).getTime() / 60000 + minute &&
        span(x)[1] > date(day).getTime() / 60000 + minute,
    ).length;
  }
  function parseCSV(text) {
    const rows = [];
    let row = [],
      cell = "",
      q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') {
        if (q && text[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = !q;
      } else if (c === "," && !q) {
        row.push(cell);
        cell = "";
      } else if ((c === "\n" || c === "\r") && !q) {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell);
        if (row.some(Boolean)) rows.push(row);
        row = [];
        cell = "";
      } else cell += c;
    }
    row.push(cell);
    if (row.some(Boolean)) rows.push(row);
    return rows;
  }
  const number = (v) => {
    if (v == null || !String(v).trim()) return NaN;
    const n = Number(String(v).replace(/[₩원,\s]/g, ""));
    return Number.isFinite(n) ? n : NaN;
  };
  function inspectSales(rows, map) {
    const records = [],
      errors = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i],
        day = String(r[map.date] || "")
          .trim()
          .replace(/[./]/g, "-"),
        amount = number(r[map.amount]),
        time = map.time >= 0 ? String(r[map.time] || "").trim() : "";
      if (
        !/^\d{4}-\d\d-\d\d$/.test(day) ||
        isNaN(date(day).getTime()) ||
        date(day).toISOString().slice(0, 10) !== day ||
        !Number.isFinite(amount) ||
        amount < 0 ||
        (time && !/^([01]\d|2[0-3]):[0-5]\d(:\d\d)?$/.test(time))
      ) {
        errors.push(i + 1);
        continue;
      }
      records.push({ date: day, amount, time: time.slice(0, 5) || null });
    }
    return {
      records,
      errors,
      resolution: records.some((x) => x.time) ? "hourly" : "daily",
    };
  }
  function salesStats(s, m) {
    const records = s.salesImports
      .flatMap((x) => x.records)
      .filter((x) => x.date.startsWith(m));
    return {
      total: records.reduce((n, x) => n + x.amount, 0),
      count: records.length,
      records,
    };
  }
  return {
    KEY,
    DAY,
    id,
    today,
    add,
    weekday,
    monthDays,
    mins,
    duration,
    overlap,
    base,
    demo,
    load,
    save,
    schedule,
    validation,
    cost,
    countAt,
    parseCSV,
    inspectSales,
    salesStats,
  };
})();
export default H;
