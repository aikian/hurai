"use client";
import { useState } from "react";
import H from "../domain/model";
import { readSheets } from "../domain/imports";
import { Panel, Field, Button, won } from "./ui";

const sales = {
  date: ["날짜", /날짜|일자|date/i],
  amount: ["매출액", /매출|금액|amount/i],
  time: ["시작 시간", /시작|시각|거래시간|^시간$|^time$/i],
};
const roster = {
  date: sales.date,
  name: ["직원 이름", /직원|성명|이름|name/i],
  start: ["시작 시간", /시작|출근|start/i],
  end: ["종료 시간", /종료|퇴근|end/i],
  role: ["담당 업무", /업무|직무|role/i],
};
const match = (header, schema) =>
  Object.fromEntries(
    Object.entries(schema).map(([k, [, regex]]) => [
      k,
      header.findIndex((h) => regex.test(h)),
    ]),
  );
function sheetLayout(sheet, schema) {
  let best = { index: 0, score: -1, map: {} };
  sheet.rows.slice(0, 25).forEach((header, index) => {
    const map = match(header, schema),
      score = Object.values(map).filter((x) => x >= 0).length;
    if (score > best.score) best = { index, score, map };
  });
  return best;
}
function inspectRoster(rows, map) {
  const records = [],
    errors = [];
  rows.slice(1).forEach((row, i) => {
    const r = Object.fromEntries(
      Object.entries(map).map(([k, v]) => [k, String(row[v] ?? "").trim()]),
    );
    if (
      !r.name ||
      !r.role ||
      !/^\d{4}-\d{2}-\d{2}$/.test(r.date) ||
      !Number.isFinite(Date.parse(r.date)) ||
      new Date(r.date).toISOString().slice(0, 10) !== r.date ||
      ![r.start, r.end].every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x)) ||
      H.duration(r.start, r.end) > 960
    ) {
      errors.push(i + 2);
      return;
    }
    records.push(r);
  });
  return { records, errors };
}
export default function ImportPanel({ kind, state, update, onDone }) {
  const schema = kind === "sales" ? sales : roster;
  const [book, setBook] = useState(null),
    [sheet, setSheet] = useState(0),
    [layout, setLayout] = useState({ index: 0, map: {} }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function open(file) {
    setBook(null);
    setError("");
    if (!file) return;
    setBusy(true);
    try {
      const sheets = await readSheets(file);
      const choices = sheets.map((x) => sheetLayout(x, schema));
      const best = choices.reduce(
        (win, x, i) => (x.score > choices[win].score ? i : win),
        0,
      );
      setSheet(best);
      setLayout(choices[best]);
      setBook({ sheets, name: file.name });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const rows = book?.sheets[sheet].rows.slice(layout.index) || [],
    mapped = Object.entries(schema).every(
      ([k]) => k === "time" || layout.map[k] >= 0,
    );
  const check = mapped
    ? kind === "sales"
      ? H.inspectSales(rows, layout.map)
      : inspectRoster(rows, layout.map)
    : { records: [], errors: [] };
  function apply() {
    if (!check.records.length || check.errors.length) return;
    const ok = update((s) => {
      if (kind === "sales") {
        const slots = new Map();
        for (const row of s.salesImports.flatMap((x) => x.records)) {
          const times = slots.get(row.date) || new Set();
          times.add(row.time || "day");
          slots.set(row.date, times);
        }
        for (const row of check.records) {
          const times = slots.get(row.date) || new Set();
          if (
            times.has("day") ||
            times.has(row.time) ||
            (!row.time && times.size)
          )
            throw Error(
              row.date + " 매출이 중복됩니다. 날짜와 시간을 확인하세요.",
            );
          times.add(row.time || "day");
          slots.set(row.date, times);
        }
        s.salesImports.push({
          id: H.id(),
          name: book.name,
          sheet: book.sheets[sheet].name,
          resolution: check.resolution,
          records: check.records,
          uploadedAt: new Date().toISOString(),
        });
      } else {
        for (const r of check.records) {
          let employee = s.employees.find((e) => e.name === r.name),
            role = s.store.roles.find((x) => x.name === r.role);
          if (!role) {
            role = { id: H.id(), name: r.role, min: 0 };
            s.store.roles.push(role);
          }
          if (!employee) {
            employee = {
              id: H.id(),
              name: r.name,
              employment: "미확인",
              active: true,
              skills: [],
              availabilityConfirmed: false,
              skillLevel: "미확인",
              maxWeekly: 0,
              wage: 0,
              availability: H.DAY.map(() => ({
                enabled: false,
                start: "10:00",
                end: "22:00",
              })),
            };
            s.employees.push(employee);
          }
          if (!employee.skills.includes(role.id)) employee.skills.push(role.id);
          const m = r.date.slice(0, 7),
            schedule = (s.schedules[m] ??= {
              status: "draft",
              shifts: [],
              history: [],
              notes: {},
            });
          if (schedule.status === "final")
            throw Error(m + " 확정 근무표가 포함되어 있습니다.");
          const shift = {
            id: H.id(),
            date: r.date,
            employeeId: employee.id,
            roleId: role.id,
            start: r.start,
            end: r.end,
            status: "imported",
          };
          if (
            Object.values(s.schedules)
              .flatMap((x) => x.shifts)
              .some((x) => x.employeeId === employee.id && H.overlap(x, shift))
          )
            throw Error(r.date + " " + r.name + " 근무가 겹칩니다.");
          schedule.shifts.push(shift);
        }
      }
    }, "파일 가져오기");
    if (ok) {
      onDone(check.records[0].date.slice(0, 7));
      setBook(null);
    }
  }
  return (
    <Panel title={kind === "sales" ? "매출 가져오기" : "기존 근무표 가져오기"}>
      <p>
        {kind === "sales"
          ? "날짜와 매출액을 연결하세요. 시작 시간이 있으면 시간대별 매출을 비교할 수 있습니다."
          : "직원·날짜·시작·종료·업무 열을 연결하세요. 새 직원의 근무 조건은 등록 후 확인합니다."}
      </p>
      <label className="field-label">
        {kind === "sales" ? "매출 파일" : "근무표 파일"}
        <input
          disabled={busy}
          className="file-input"
          type="file"
          accept=".csv,.xlsx"
          onChange={(e) => {
            open(e.target.files[0]);
            e.target.value = "";
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {book && (
        <div className="import-preview">
          <Field label="워크시트">
            <select
              className="select"
              value={sheet}
              onChange={(e) => {
                const n = +e.target.value;
                setSheet(n);
                setLayout(sheetLayout(book.sheets[n], schema));
              }}
            >
              {book.sheets.map((s, i) => (
                <option value={i} key={i}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="field-grid">
            {Object.entries(schema).map(([k, [label]]) => (
              <Field label={label} key={k}>
                <select
                  className="select"
                  value={layout.map[k]}
                  onChange={(e) =>
                    setLayout({
                      ...layout,
                      map: { ...layout.map, [k]: +e.target.value },
                    })
                  }
                >
                  <option value={-1}>선택 안 함</option>
                  {rows[0]?.map((h, i) => (
                    <option key={i} value={i}>
                      {h || "빈 열"}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
          <p>
            {check.records.length}행 확인{" "}
            {kind === "sales" &&
              " · 합계 " + won(check.records.reduce((n, r) => n + r.amount, 0))}
          </p>
          {check.errors.length > 0 && (
            <p role="alert">
              확인할 행{" "}
              {check.errors
                .slice(0, 5)
                .map((i) => i + layout.index)
                .join(", ")}
            </p>
          )}
          <Button
            variant="primary"
            disabled={!mapped || !check.records.length || !!check.errors.length}
            onClick={apply}
          >
            확인 후 가져오기
          </Button>
        </div>
      )}
      {kind === "sales" &&
        state.salesImports.map((x) => (
          <small key={x.id}>
            {x.name} · {x.records.length}행
          </small>
        ))}
    </Panel>
  );
}
