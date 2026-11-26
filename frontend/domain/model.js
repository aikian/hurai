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
    return m ? +m[1] * 60 + +m[2] : NaN;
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
      n = monthDays(m),
      shifts = [];
    for (let d = 1; d <= n; d++) {
      const day = m + "-" + String(d).padStart(2, "0"),
        w = weekday(day);
      if (d < +today().slice(8)) continue;
      s.store.roles.forEach((r, j) => {
        for (let k = 0; k < r.min; k++) {
          const options = s.employees.filter(
            (e) => e.skills.includes(r.id) && e.availability[w].enabled,
          );
          const e = options[(d + j + k) % options.length];
          if (e)
            shifts.push({
              id: id(),
              employeeId: e.id,
              date: day,
              start: j === 1 ? "12:00" : "17:00",
              end: j === 1 ? "20:00" : "22:00",
              roleId: r.id,
              status: "planned",
            });
        }
      });
    }
    s.schedules[m] = { status: "draft", shifts, notes: {}, history: [] };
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
    const av = e?.availability?.[weekday(shift.date)];
    if (
      e &&
      (!av?.enabled ||
        mins(shift.start) < mins(av.start) ||
        duration(shift.start, shift.end) > duration(av.start, av.end) ||
        mins(shift.start) - mins(av.start) + len > duration(av.start, av.end))
    )
      errors.push("확인된 근무 가능 시간을 벗어납니다.");
    const all = Object.values(s.schedules)
      .flatMap((x) => x.shifts)
      .filter((x) => x.id !== excludeId && x.employeeId === shift.employeeId);
    if (all.some((x) => overlap(x, shift)))
      errors.push("기존 근무와 시간이 겹칩니다.");
    const monday = add(shift.date, -((weekday(shift.date) + 6) % 7)),
      end = add(monday, 7);
    const total =
      all
        .filter((x) => x.date >= monday && x.date < end)
        .reduce((n, x) => n + duration(x.start, x.end), 0) + len;
    if (e && total > e.maxWeekly * 60)
      errors.push("주간 근무시간 상한을 넘습니다.");
    return [...new Set(errors)];
  }
  function cost(s, shifts) {
    return shifts.reduce(
      (n, x) =>
        n +
        (duration(x.start, x.end) / 60) *
          (s.employees.find((e) => e.id === x.employeeId)?.wage || 0),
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
  function generate(s, m) {
    const todayDate = today(),
      shifts = [],
      unfilled = [];
    const prev = s.schedules[m];
    if (prev && prev.status !== "none")
      throw Error("이미 근무표가 있는 달입니다. 기존 일정을 수정하세요.");
    for (let d = 1; d <= monthDays(m); d++) {
      const day = m + "-" + String(d).padStart(2, "0");
      if (day < todayDate) continue;
      const w = weekday(day),
        hours = s.store.hours[w];
      if (hours.closed) continue;
      for (const role of s.store.roles) {
        for (let slot = 0; slot < role.min; slot++) {
          const startTime = hours.open,
            endTime = hours.close;
          const candidates = s.employees
            .filter(
              (e) =>
                e.active &&
                e.availabilityConfirmed !== false &&
                e.skills.includes(role.id),
            )
            .map((e) => ({
              e,
              errors: validation(
                {
                  ...s,
                  schedules: {
                    ...s.schedules,
                    [m]: {
                      status: "draft",
                      shifts: [...shifts],
                      notes: {},
                      history: [],
                    },
                  },
                },
                {
                  employeeId: e.id,
                  date: day,
                  start: startTime,
                  end: endTime,
                  roleId: role.id,
                },
              ),
            }))
            .filter((x) => !x.errors.length);
          candidates.sort((a, b) => {
            const load = (e) =>
              shifts
                .filter((x) => x.employeeId === e.id)
                .reduce((n, x) => n + duration(x.start, x.end), 0);
            return load(a.e) - load(b.e) || a.e.wage - b.e.wage;
          });
          if (candidates[0])
            shifts.push({
              id: id(),
              employeeId: candidates[0].e.id,
              date: day,
              start: startTime,
              end: endTime,
              roleId: role.id,
              status: "planned",
            });
          else
            unfilled.push({
              date: day,
              roleId: role.id,
              start: startTime,
              end: endTime,
            });
        }
      }
    }
    const next = { status: "draft", shifts, notes: {}, unfilled, history: [] };
    s.schedules[m] = next;
    s.history.push({
      at: new Date().toISOString(),
      action: "generate",
      month: m,
      unfilled: unfilled.length,
    });
    return next;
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
    generate,
    parseCSV,
    inspectSales,
    salesStats,
  };
})();
export default H;
