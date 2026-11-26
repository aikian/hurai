"use client";
import { useState } from "react";
import H from "../domain/model";
import { paidMinutes, midnight } from "../domain/work";
import { monday } from "../domain/demand";
import { Button, Field } from "./ui";
export function readRules(f, roles) {
  const readList = (key, fields) =>
    f
      .getAll(key + "-key")
      .map((_, i) =>
        Object.fromEntries(fields.map((k) => [k, f.getAll(key + "-" + k)[i]])),
      );
  return {
    payType: f.get("payType"),
    levels: Object.fromEntries(
      roles.map((r) => [r.id, f.get("level-" + r.id) || "일반"]),
    ),
    minWeekly: +f.get("minWeekly"),
    maxDaily: +f.get("maxDaily"),
    minRest: +f.get("minRest"),
    breakAfter: +f.get("breakAfter"),
    breakMinutes: +f.get("breakMinutes"),
    breakPaid: f.has("breakPaid"),
    daysOff: (f.get("daysOff") || "").split(/[\s,]+/).filter(Boolean),
    exceptions: readList("exception", ["date", "mode", "start", "end"]).map(
      (x) => ({ ...x, enabled: x.mode === "working" }),
    ),
    fixed: readList("fixed", ["weekday", "roleId", "start", "end"]).map(
      (x) => ({ ...x, weekday: +x.weekday }),
    ),
  };
}
function RuleRows({ kind, employee, roles }) {
  const fixed = kind === "fixed",
    [rows, setRows] = useState(
      () =>
        (fixed ? employee.fixed : employee.exceptions)?.map((r, i) => ({
          ...r,
          key: i,
        })) || [],
    );
  return (
    <fieldset>
      <legend>{fixed ? "요일별 고정 근무" : "날짜별 예외"}</legend>
      {rows.map((r) => (
        <div className="rule-row" key={r.key}>
          <input name={kind + "-key"} type="hidden" value={r.key} />
          {fixed ? (
            <>
              <select
                className="select"
                name="fixed-weekday"
                aria-label="고정 요일"
                defaultValue={r.weekday}
              >
                {H.DAY.map((v, i) => (
                  <option key={v} value={i}>
                    {v}요일
                  </option>
                ))}
              </select>
              <select
                className="select"
                name="fixed-roleId"
                aria-label="고정 업무"
                defaultValue={r.roleId}
              >
                {roles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <input
                className="input"
                type="date"
                required
                name="exception-date"
                aria-label="예외 날짜"
                defaultValue={r.date}
              />
              <select
                className="select"
                name="exception-mode"
                defaultValue={r.enabled ? "working" : "off"}
                aria-label="예외 유형"
              >
                <option value="off">휴무</option>
                <option value="working">가능 시간</option>
              </select>
            </>
          )}
          {["start", "end"].map((k, i) => (
            <input
              className="input"
              key={k}
              aria-label={
                (fixed ? "고정 근무" : "예외") + " " + (i ? "종료" : "시작")
              }
              name={kind + "-" + k}
              type="time"
              required
              defaultValue={r[k] || (i ? "17:00" : "11:00")}
            />
          ))}
          <Button onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
            삭제
          </Button>
        </div>
      ))}
      <Button onClick={() => setRows([...rows, { key: H.id() }])}>
        {fixed ? "고정 근무 추가" : "예외 일정 추가"}
      </Button>
    </fieldset>
  );
}
export default function StaffRules({ employee: e, state }) {
  const week = midnight(monday(H.today())),
    rows = Object.values(state.schedules)
      .flatMap((s) => s.shifts)
      .filter((x) => x.employeeId === e.id),
    replacements = state.absences.filter(
      (a) =>
        a.replacementId === e.id &&
        a.status === "filled" &&
        a.date >= H.add(H.today(), -28) &&
        a.date <= H.today(),
    ).length;
  return (
    <div className="staff-rules">
      <p>
        이번 주 유급 배정{" "}
        {Number(
          (
            rows.reduce((n, s) => n + paidMinutes(s, [week, week + 10080]), 0) /
            60
          ).toFixed(1),
        )}
        시간 · 최근 28일 대체 {replacements}회
      </p>
      <div className="field-grid">
        <Field label="급여 형태">
          <select
            className="select"
            name="payType"
            defaultValue={e.payType || "시급제"}
          >
            <option>시급제</option>
            <option>월급제 (기본 환산 시급)</option>
          </select>
        </Field>
        {[
          ["minWeekly", "주간 최소 목표 (시간)", 0, 168],
          ["maxDaily", "일일 최대 유급시간", 16, 24],
          ["minRest", "근무일 간 최소 휴식 (시간)", 0, 48],
          ["breakAfter", "휴게 적용 근무 길이 (시간)", 4, 16],
          ["breakMinutes", "근무당 휴게 (분)", 0, 240],
        ].map(([k, label, v, max]) => (
          <Field key={k} label={label}>
            <input
              className="input"
              name={k}
              required
              min={k === "maxDaily" || k === "breakAfter" ? 1 : 0}
              max={max}
              type="number"
              defaultValue={e[k] ?? v}
            />
          </Field>
        ))}
      </div>
      <label>
        <input type="checkbox" name="breakPaid" defaultChecked={e.breakPaid} />{" "}
        유급 휴게
      </label>
      <Field label="희망 휴무 날짜 (쉼표로 구분)">
        <input
          className="input"
          name="daysOff"
          placeholder="YYYY-MM-DD, YYYY-MM-DD"
          defaultValue={(e.daysOff || []).join(", ")}
        />
      </Field>
      <RuleRows kind="exception" employee={e} roles={state.store.roles} />
      <RuleRows kind="fixed" employee={e} roles={state.store.roles} />
    </div>
  );
}
