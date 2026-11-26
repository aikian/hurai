"use client";
import { useState } from "react";
import {
  revise,
  midnight,
  paidMinutes,
  span,
  breakSpan,
  clock,
  intersect,
  plannedBreak,
} from "../domain/work";
import { monday } from "../domain/demand";
import H from "../domain/model";
import { Dialog, Field, Button, Badge } from "./ui";

export default function Absence({ state, update, initial, close }) {
  const all = Object.values(state.schedules).flatMap((s) => s.shifts),
    options = all
      .filter(
        (s) =>
          s.date >= H.today() &&
          !state.absences.some(
            (a) => a.shiftId === s.id && a.status === "open",
          ),
      )
      .sort((a, b) => a.date.localeCompare(b.date));
  const [aid, setAid] = useState(initial || ""),
    [sid, setSid] = useState(options[0]?.id || "");
  const a = state.absences.find((a) => a.id === aid),
    shift = options.find((x) => x.id === sid);
  const person = (id) =>
    state.employees.find((x) => x.id === id)?.name || "미확인";
  function register(ev) {
    ev.preventDefault();
    const data = new FormData(ev.currentTarget),
      start = data.get("start"),
      end = data.get("end"),
      id = H.id();
    const delta = (H.mins(start) - H.mins(shift.start) + 1440) % 1440;
    if (
      update((s) => {
        if (delta + H.duration(start, end) > H.duration(shift.start, shift.end))
          throw Error("결원 구간을 원래 근무 시간 안으로 지정하세요.");
        s.absences.push({
          id,
          shiftId: sid,
          date:
            delta + H.mins(shift.start) >= 1440
              ? H.add(shift.date, 1)
              : shift.date,
          sourceMonth: shift.date.slice(0, 7),
          employeeId: shift.employeeId,
          roleId: shift.roleId,
          start,
          end,
          status: "open",
          responses: {},
        });
      }, "결원 등록")
    )
      setAid(id);
  }
  function assign(id) {
    update((s) => {
      const entry = s.absences.find((x) => x.id === aid),
        month = s.schedules[entry.sourceMonth || entry.date.slice(0, 7)],
        orig = month.shifts.find((x) => x.id === entry.shiftId);
      if (!orig || entry.status !== "open" || entry.responses?.[id] !== "수락")
        throw Error("근무와 수락 상태를 다시 확인하세요.");
      const replacement = {
        id: H.id(),
        employeeId: id,
        date: entry.date,
        start: entry.start,
        end: entry.end,
        roleId: entry.roleId,
        status: "replacement",
      };
      const employee = s.employees.find((e) => e.id === id);
      Object.assign(replacement, plannedBreak(employee, replacement), {
        rate: employee.wage,
      });
      const errors = H.validation(s, replacement);
      if (errors.length) throw Error(errors.join(" · "));
      const segments = [];
      if (orig.start !== entry.start)
        segments.push({ ...orig, id: H.id(), end: entry.start });
      if (orig.end !== entry.end)
        segments.push({
          ...orig,
          id: H.id(),
          date:
            H.mins(entry.start) + H.duration(entry.start, entry.end) >= 1440
              ? H.add(entry.date, 1)
              : entry.date,
          start: entry.end,
        });
      for (const seg of segments) {
        const rest = breakSpan(orig),
          [start, end] = span(seg);
        seg.breakMinutes = rest ? intersect(rest, [start, end]) : 0;
        seg.breakStart = seg.breakMinutes
          ? clock(Math.max(rest[0], start))
          : "";
      }
      month.shifts = month.shifts.filter((x) => x.id !== orig.id);
      for (const row of [...segments, replacement]) {
        const roster = (s.schedules[row.date.slice(0, 7)] ??= {
          status: "draft",
          history: [],
          shifts: [],
          notes: {},
        });
        roster.shifts.push(row);
        revise(roster);
      }
      Object.assign(entry, {
        originalShift: orig,
        segments: [...segments, replacement],
        status: "filled",
        replacementId: id,
      });
      revise(month);
    }, "대체 배치");
  }
  function cancel() {
    if (
      update((s) => {
        const entry = s.absences.find((x) => x.id === aid);
        if (entry.status === "filled") {
          if (!entry.segments || !entry.originalShift)
            throw Error(
              "이전 버전의 배치입니다. 근무표에서 원래 일정을 확인하세요.",
            );
          const pieces = new Map(entry.segments.map((x) => [x.id, x])),
            all = Object.values(s.schedules).flatMap((x) => x.shifts);
          if (
            entry.segments.some(
              (v) => !all.some((x) => JSON.stringify(x) === JSON.stringify(v)),
            ) ||
            all.some(
              (x) =>
                !pieces.has(x.id) &&
                x.employeeId === entry.employeeId &&
                H.overlap(x, entry.originalShift),
            )
          )
            throw Error(
              "변경된 근무와 충돌합니다. 관리자가 일정을 확인하세요.",
            );
          for (const m of Object.values(s.schedules))
            m.shifts = m.shifts.filter((x) => !pieces.has(x.id));
          s.schedules[entry.originalShift.date.slice(0, 7)].shifts.push(
            entry.originalShift,
          );
        }
        entry.status = "cancelled";
      }, "결원 취소")
    )
      close();
  }
  const date = a?.date || H.today(),
    week = midnight(monday(date));
  const burden = (e) => ({
    recent: state.absences.filter(
      (x) =>
        x.replacementId === e.id &&
        x.status === "filled" &&
        x.date >= H.add(date, -28) &&
        x.date <= date,
    ).length,
    hours:
      all
        .filter((x) => x.employeeId === e.id)
        .reduce((n, x) => n + paidMinutes(x, [week, week + 10080]), 0) / 60,
  });
  const candidates =
    a?.status === "open"
      ? state.employees
          .filter(
            (e) =>
              e.id !== a.employeeId &&
              e.availabilityConfirmed !== false &&
              !H.validation(state, {
                ...a,
                employeeId: e.id,
                ...plannedBreak(e, a),
              }).length,
          )
          .sort(
            (l, r) =>
              burden(l).recent - burden(r).recent ||
              burden(l).hours - burden(r).hours ||
              Number(r.levels?.[a.roleId] === "숙련") -
                Number(l.levels?.[a.roleId] === "숙련"),
          )
      : [];
  return (
    <Dialog title={a ? "결원 대응" : "결원 등록"} close={close}>
      {!a ? (
        shift ? (
          <form onSubmit={register}>
            <Field label="예정 근무">
              <select
                className="select"
                value={sid}
                onChange={(e) => setSid(e.target.value)}
              >
                {options.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.date} · {person(x.employeeId)} · {x.start}–{x.end}
                  </option>
                ))}
              </select>
            </Field>
            <div className="field-grid" key={sid}>
              {["start", "end"].map((k, i) => (
                <Field key={k} label={i ? "결원 종료" : "결원 시작"}>
                  <input
                    className="input"
                    type="time"
                    required
                    name={k}
                    defaultValue={shift[k]}
                  />
                </Field>
              ))}
            </div>
            <footer>
              <Button variant="primary" type="submit">
                결원 등록
              </Button>
            </footer>
          </form>
        ) : (
          <p>등록 가능한 예정 근무가 없습니다.</p>
        )
      ) : (
        <>
          <p>
            {a.date} · {person(a.employeeId)} · {a.start}–{a.end}
          </p>
          {a.status === "open" ? (
            <>
              <p>
                직원에게 직접 연락한 뒤 응답을 기록하세요. 수락한 직원에게만
                배치할 수 있습니다.
              </p>
              {candidates.length === 0 && (
                <p>근무 조건에 맞는 후보가 없습니다.</p>
              )}
              {candidates.map((e) => (
                <div className="candidate" key={e.id}>
                  <strong>
                    {e.name}
                    <small style={{ display: "block" }}>
                      최근 대체 {burden(e).recent}회 · 주{" "}
                      {Number(burden(e).hours.toFixed(1))}h
                    </small>
                  </strong>
                  <select
                    className="select"
                    aria-label={e.name + " 응답"}
                    value={a.responses?.[e.id] || "미연락"}
                    onChange={(ev) =>
                      update((s) => {
                        const entry = s.absences.find((x) => x.id === a.id);
                        entry.responses ??= {};
                        entry.responses[e.id] = ev.target.value;
                      }, "응답 기록")
                    }
                  >
                    {["미연락", "응답 대기", "수락", "거절"].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                  <Button
                    disabled={a.responses?.[e.id] !== "수락"}
                    onClick={() => assign(e.id)}
                  >
                    대체 배치
                  </Button>
                </div>
              ))}
            </>
          ) : (
            <Badge tone="good">
              {a.status === "filled"
                ? person(a.replacementId) + " 대체 배치 완료"
                : "취소됨"}
            </Badge>
          )}
          {a.status !== "cancelled" && (
            <footer>
              <Button onClick={cancel}>결원 취소 및 복구</Button>
            </footer>
          )}
        </>
      )}
    </Dialog>
  );
}
