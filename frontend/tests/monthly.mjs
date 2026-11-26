import assert from "node:assert/strict";
import test from "node:test";
import H from "../domain/model.js";
import { validMonthly } from "../../backend/monthly.mjs";
test("월간 초안은 자격과 주간 상한을 지키며 기존 월을 덮어쓰지 않는다", () => {
  const s = H.base(),
    m = "2099-01";
  s.store.roles = [{ id: "hall", name: "홀", min: 1 }];
  s.store.hours = H.DAY.map(() => ({
    open: "11:00",
    close: "16:00",
    closed: false,
  }));
  s.employees = [
    {
      id: "e",
      name: "직원",
      active: true,
      skills: ["hall"],
      maxWeekly: 10,
      wage: 12000,
      availability: H.DAY.map(() => ({
        enabled: true,
        start: "10:00",
        end: "23:00",
      })),
    },
  ];
  const roster = H.generate(s, m);
  assert(roster.shifts.length && roster.unfilled.length);
  assert(roster.shifts.every((x) => !H.validation(s, x, x.id).length));
  assert.throws(() => H.generate(s, m));
  assert(validMonthly(s));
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
