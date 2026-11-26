import assert from "node:assert/strict";
import test from "node:test";
import H from "../domain/model.js";
import { validMonthly } from "../../backend/monthly.mjs";
import { monthlyDemand, shortageIntervals } from "../domain/demand.js";
test("같은 요일·시간의 두 날짜에 실적이 있을 때 업무별 수요를 계산한다", () => {
  const s = H.base();
  s.store.roles = [{ id: "hall", name: "홀", min: 1, salesPerHour: 100000 }];
  s.store.hours = H.DAY.map(() => ({
    open: "11:00",
    close: "13:00",
    closed: false,
  }));
  const month = "2099-01",
    w = H.weekday(month + "-01");
  const samples = Array.from(
    { length: 31 },
    (_, i) => "2098-12-" + String(i + 1).padStart(2, "0"),
  ).filter((d) => H.weekday(d) === w);
  const records = [
    { date: samples[0], time: "11:00", amount: 230000 },
    { date: samples[0], time: "11:30", amount: 70000 },
    { date: samples[1], time: "11:00", amount: 300000 },
    { date: samples[0], time: "12:00", amount: 900000 },
  ];
  s.salesImports = [
    { id: "upload", name: "테스트", resolution: "hourly", records },
  ];
  const { intervals } = monthlyDemand(s, month);
  const slots = intervals.filter((x) => x.date === month + "-01");
  assert.deepEqual(
    slots.map((x) => [x.need, x.estimated]),
    [
      [3, true],
      [1, false],
    ],
  );
  assert.deepEqual(
    shortageIntervals(s, slots).map((x) => x.missing),
    [3, 1],
  );
  assert(validMonthly(s));
});
test("일요일 자정 뒤의 근무시간을 다음 주 상한에 포함한다", () => {
  const s = H.base(),
    m = "2099-01",
    sun = Array.from({ length: 7 }, (_, i) => m + "-0" + (i + 1)).find(
      (d) => H.weekday(d) === 0,
    );
  s.employees = [
    {
      id: "e",
      name: "직원",
      active: true,
      skills: ["hall"],
      maxWeekly: 3,
      wage: 1,
      availability: H.DAY.map(() => ({
        enabled: true,
        start: "00:00",
        end: "00:00",
      })),
    },
  ];
  s.schedules[m] = {
    shifts: [
      {
        id: "old",
        employeeId: "e",
        roleId: "hall",
        date: sun,
        start: "23:00",
        end: "02:00",
      },
    ],
  };
  const x = {
    employeeId: "e",
    roleId: "hall",
    date: H.add(sun, 1),
    start: "03:00",
    end: "05:00",
  };
  assert(H.validation(s, x).some((x) => x.includes("주간")));
  x.end = "04:00";
  assert.deepEqual(H.validation(s, x), []);
});
test("자정 경계의 겹침과 잘못된 매출 날짜를 검출한다", () => {
  assert(
    H.overlap(
      { date: "2026-10-31", start: "22:00", end: "02:00" },
      { date: "2026-11-01", start: "01:00", end: "03:00" },
    ),
  );
  const sales = H.inspectSales(
    H.parseCSV(
      '날짜,매출액,시작 시간\n2026-10-01,"1,200",11:00\n2026-02-31,100,12:00\n2026-10-02,,12:00',
    ),
    { date: 0, amount: 1, time: 2 },
  );
  assert.equal(sales.records[0].amount, 1200);
  assert.deepEqual(sales.errors, [3, 4]);
});

import { onDuty, paidMinutes, midnight } from "../domain/work.js";
import { salesPattern } from "../domain/pattern.js";
test("유급 휴게와 무급 휴게 모두 배치 인원에서 빠지고 지급액만 달라진다", () => {
  const s = H.base(),
    x = {
      employeeId: "x",
      date: "2099-06-01",
      start: "22:00",
      end: "02:00",
      breakStart: "00:00",
      breakMinutes: 30,
      rate: 10000,
    };
  assert.equal(paidMinutes(x), 210);
  assert.equal(H.cost(s, [x]), 35000);
  assert(!onDuty(x, midnight("2099-06-02") + 5));
  x.breakPaid = true;
  assert.equal(paidMinutes(x), 240);
  assert.equal(H.cost(s, [x]), 40000);
  assert(!onDuty(x, midnight("2099-06-02") + 5));
});
test("예시 매장 기록에서 전월 비용을 계산하고 일별 매출에 시간 패턴을 생성하지 않는다", () => {
  const s = H.demo(),
    m = H.add(H.today().slice(0, 7) + "-01", -1).slice(0, 7);
  assert.equal(s.employees.length, 13);
  assert.equal(
    s.schedules[m].recordedBasicCost,
    H.cost(s, s.schedules[m].shifts),
  );
  assert(validMonthly(s));
  assert.equal(
    salesPattern([{ date: "2026-11-01", amount: 333333, time: null }]).hours
      .size,
    0,
  );
});
