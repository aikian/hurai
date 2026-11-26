"use client";
import { useState } from "react";
import H from "../domain/model";
import { Panel, Tabs, Button, Dialog, Field, Badge } from "./ui";
const states = {
  none: "미생성",
  draft: "초안",
  final: "확정",
  revised: "수정본",
};
function exportCSV(schedule, state, month) {
  const cell = (v) =>
    '"' +
    String(v ?? "")
      .replace(/^[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  const rows = [
    ["날짜", "직원", "시작", "종료", "업무", "상태"],
    ...schedule.shifts.map((s) => [
      s.date,
      state.employees.find((e) => e.id === s.employeeId)?.name,
      s.start,
      s.end,
      state.store.roles.find((r) => r.id === s.roleId)?.name,
      s.status,
    ]),
  ];
  const a = document.createElement("a"),
    url = URL.createObjectURL(
      new Blob(
        ["\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n")],
        { type: "text/csv;charset=utf-8" },
      ),
    );
  a.href = url;
  a.download = "HURAI-" + month + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function Schedule({
  state,
  update,
  month,
  day,
  selectDay,
  view,
  setView,
  openAbsence,
  generate,
  gaps,
}) {
  const schedule = H.schedule(state, month),
    [edit, setEdit] = useState(null),
    [remove, setRemove] = useState(false),
    [checks, setChecks] = useState(null);
  const days = Array.from(
      { length: H.monthDays(month) },
      (_, i) => month + "-" + String(i + 1).padStart(2, "0"),
    ),
    monday = H.add(day, -((H.weekday(day) + 6) % 7));
  const rows = (d) =>
    H.schedule(state, d.slice(0, 7))
      .shifts.filter((s) => s.date === d)
      .sort((a, b) => a.start.localeCompare(b.start));
  function openShift(x) {
    setRemove(false);
    setEdit(x);
  }
  function change(ev) {
    ev.preventDefault();
    const x = {
      ...edit,
      ...Object.fromEntries(new FormData(ev.currentTarget)),
      id: edit.id || H.id(),
      status: "planned",
    };
    if (
      update((s) => {
        const errors = H.validation(s, x, edit.id);
        if (errors.length) throw Error(errors.join(" · "));
        if (s.absences.some((a) => a.status === "open" && a.shiftId === x.id))
          throw Error("등록된 결원을 먼저 처리하세요.");
        if (edit.id) {
          const old = s.schedules[edit.date.slice(0, 7)];
          old.shifts = old.shifts.filter((v) => v.id !== edit.id);
          if (old.status === "final") old.status = "revised";
        }
        const dest = (s.schedules[x.date.slice(0, 7)] ??= {
          status: "draft",
          shifts: [],
          notes: {},
          history: [],
        });
        dest.shifts.push(x);
        if (dest.status === "final") dest.status = "revised";
      }, "근무 저장")
    ) {
      selectDay(x.date);
      setEdit(null);
    }
  }
  function erase() {
    if (
      update((s) => {
        if (
          s.absences.some((a) => a.status === "open" && a.shiftId === edit.id)
        )
          throw Error("등록된 결원을 먼저 처리하세요.");
        const sc = s.schedules[edit.date.slice(0, 7)];
        sc.shifts = sc.shifts.filter((x) => x.id !== edit.id);
        if (sc.status === "final") sc.status = "revised";
      }, "근무 삭제")
    )
      setEdit(null);
  }
  return (
    <>
      <div className="toolbar">
        <Tabs
          label="근무표 보기"
          options={[
            ["month", "월간"],
            ["week", "주간"],
            ["day", "일간"],
          ]}
          value={view}
          onChange={setView}
        />
        <div className="actions">
          <Button onClick={() => exportCSV(schedule, state, month)}>
            CSV 다운로드
          </Button>
          <Button onClick={() => openAbsence("new")}>결원 등록</Button>
          <Button
            variant="primary"
            onClick={() =>
              openShift({ date: day, start: "11:00", end: "16:00" })
            }
          >
            근무 추가
          </Button>
        </div>
      </div>
      <Panel
        title={
          <>
            근무 일정{" "}
            <Badge tone={schedule.status === "final" ? "good" : "brand"}>
              {states[schedule.status]}
            </Badge>
          </>
        }
        action={
          schedule.status === "none" ? (
            <Button onClick={generate}>초안 생성</Button>
          ) : schedule.status !== "final" ? (
            <Button
              onClick={() =>
                setChecks(
                  schedule.shifts.flatMap((x) =>
                    H.validation(state, x, x.id).map(
                      (issue) =>
                        x.date +
                        " · " +
                        (state.employees.find((e) => e.id === x.employeeId)
                          ?.name || "직원") +
                        " · " +
                        issue,
                    ),
                  ),
                )
              }
            >
              근무표 확정
            </Button>
          ) : null
        }
      >
        {view === "month" ? (
          <div className="calendar">
            {H.DAY.map((s) => (
              <b className="week-label" key={s}>
                {s}
              </b>
            ))}
            {Array.from({ length: H.weekday(days[0]) }, (_, i) => (
              <i key={"blank" + i} />
            ))}
            {days.map((d) => (
              <button
                key={d}
                className={"day " + (d === H.today() ? "today" : "")}
                onClick={() => {
                  selectDay(d);
                  setView("day");
                }}
              >
                <b>{+d.slice(8)}</b>
                <small>{rows(d).length}개 근무</small>
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className="date-tools">
              <Button
                aria-label="이전 기간"
                onClick={() => selectDay(H.add(day, view === "week" ? -7 : -1))}
              >
                ‹
              </Button>
              <input
                type="date"
                className="input"
                aria-label="조회 날짜"
                value={day}
                onChange={(e) => e.target.value && selectDay(e.target.value)}
              />
              <Button
                aria-label="다음 기간"
                onClick={() => selectDay(H.add(day, view === "week" ? 7 : 1))}
              >
                ›
              </Button>
            </div>
            {(view === "week"
              ? Array.from({ length: 7 }, (_, i) => H.add(monday, i))
              : [day]
            ).map((d) => (
              <div className="agenda" key={d}>
                <h3>
                  {d} · {H.DAY[H.weekday(d)]}요일
                </h3>
                {rows(d).map((x) => (
                  <button onClick={() => openShift(x)} key={x.id}>
                    <strong>
                      {x.start}–{x.end}
                    </strong>
                    <span>
                      {state.employees.find((e) => e.id === x.employeeId)?.name}
                    </span>
                    <Badge>
                      {state.store.roles.find((r) => r.id === x.roleId)?.name}
                    </Badge>
                  </button>
                ))}
                {!rows(d).length && <p>예정된 근무가 없습니다.</p>}
              </div>
            ))}
          </>
        )}
      </Panel>
      {gaps.length > 0 && (
        <Panel title={"필요 인원 미달 · " + gaps.length + "구간"}>
          <div className="gap-list">
            {gaps.map((g) => (
              <button
                key={g.date + g.roleId + g.start}
                onClick={() => openShift({ ...g })}
              >
                {g.date} · {g.start}–{g.end} ·{" "}
                {state.store.roles.find((r) => r.id === g.roleId)?.name} ·{" "}
                {g.missing}명 부족
              </button>
            ))}
          </div>
        </Panel>
      )}
      {checks && (
        <Dialog title="근무표 확정 검토" close={() => setChecks(null)}>
          <p>
            {month} · 근무 {schedule.shifts.length}건 · 필요 인원 미달{" "}
            {gaps.length}구간 · 근무 조건 위반 {checks.length}건
          </p>
          {checks.length > 0 ? (
            <div role="alert" className="gap-list">
              {checks.map((text, i) => (
                <p key={i}>{text}</p>
              ))}
            </div>
          ) : (
            <p>
              {gaps.length
                ? "부족 구간이 남아 있습니다. 운영 가능 여부를 확인한 뒤 확정하세요."
                : "근무시간과 배치 내용을 확인한 뒤 확정하세요."}
            </p>
          )}
          <footer>
            <Button onClick={() => setChecks(null)}>편집으로 돌아가기</Button>
            <Button
              variant="primary"
              disabled={!!checks.length}
              onClick={() => {
                if (
                  update((s) => {
                    s.schedules[month].status = "final";
                  }, "근무표 확정")
                )
                  setChecks(null);
              }}
            >
              검토 후 확정
            </Button>
          </footer>
        </Dialog>
      )}
      {edit && (
        <Dialog
          title={edit.id ? "근무 수정" : "근무 추가"}
          close={() => setEdit(null)}
        >
          <form onSubmit={change}>
            <Field label="근무 날짜">
              <input
                className="input"
                type="date"
                required
                name="date"
                defaultValue={edit.date}
              />
            </Field>
            <div className="field-grid">
              {["start", "end"].map((k, i) => (
                <Field label={i ? "종료" : "시작"} key={k}>
                  <input
                    className="input"
                    type="time"
                    step={state.store.interval * 60}
                    required
                    name={k}
                    defaultValue={edit[k]}
                  />
                </Field>
              ))}
            </div>
            <Field label="직원">
              <select
                required
                className="select"
                name="employeeId"
                defaultValue={edit.employeeId || ""}
              >
                <option value="">선택</option>
                {state.employees
                  .filter((e) => e.active)
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="담당 업무">
              <select
                required
                className="select"
                name="roleId"
                defaultValue={edit.roleId}
              >
                {state.store.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </Field>
            <footer>
              {edit.id && (
                <Button
                  variant="danger"
                  onClick={() => (remove ? erase() : setRemove(true))}
                >
                  {remove ? "삭제 확인" : "근무 삭제"}
                </Button>
              )}
              <Button type="submit" variant="primary">
                근무 저장
              </Button>
            </footer>
          </form>
        </Dialog>
      )}
    </>
  );
}
