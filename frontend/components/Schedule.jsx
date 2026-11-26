"use client";
import { useState } from "react";
import { revise, paidMinutes } from "../domain/work";
import { Weekly, Daily } from "./RosterViews";
import H from "../domain/model";
import { Panel, Tabs, Button, Dialog, Field, Badge } from "./ui";
const states = {
  none: "미생성",
  draft: "권장 초안",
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
    [
      "날짜",
      "직원",
      "시작",
      "종료",
      "업무",
      "상태",
      "휴게 시작",
      "휴게 분",
      "유급 휴게",
      "유급 근무시간",
    ],
    ...schedule.shifts.map((s) => [
      s.date,
      state.employees.find((e) => e.id === s.employeeId)?.name,
      s.start,
      s.end,
      state.store.roles.find((r) => r.id === s.roleId)?.name,
      s.status,
      s.breakStart || "",
      s.breakMinutes || 0,
      s.breakPaid ? "예" : "아니오",
      paidMinutes(s) / 60,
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
  reveal,
  view,
  setView,
  openAbsence,
  generate,
  gaps,
}) {
  const schedule = H.schedule(state, month),
    [edit, setEdit] = useState(null),
    [remove, setRemove] = useState(false),
    [checks, setChecks] = useState(null),
    [liveErrors, setLiveErrors] = useState([]);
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
    setLiveErrors([]);
    setEdit(x);
  }
  function change(ev) {
    ev.preventDefault();
    const x = {
      ...edit,
      ...Object.fromEntries(new FormData(ev.currentTarget)),
      breakMinutes: +new FormData(ev.currentTarget).get("breakMinutes"),
      breakPaid: new FormData(ev.currentTarget).has("breakPaid"),
      id: edit.id || H.id(),
      status: "planned",
    };
    if (
      update((s) => {
        x.rate =
          edit.employeeId === x.employeeId && edit.rate != null
            ? edit.rate
            : s.employees.find((e) => e.id === x.employeeId)?.wage;
        const errors = H.validation(s, x, edit.id);
        if (errors.length) throw Error(errors.join(" · "));
        if (s.absences.some((a) => a.status === "open" && a.shiftId === x.id))
          throw Error("등록된 결원을 먼저 처리하세요.");
        if (edit.id) {
          const old = s.schedules[edit.date.slice(0, 7)];
          old.shifts = old.shifts.filter((v) => v.id !== edit.id);
          revise(old);
        }
        const dest = (s.schedules[x.date.slice(0, 7)] ??= {
          status: "draft",
          shifts: [],
          notes: {},
          history: [],
        });
        dest.shifts.push(x);
        revise(dest);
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
        revise(sc);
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
            ["week", "주간"],
            ["month", "월간"],
            ["day", "일간 · 시간대별"],
          ]}
          value={view}
          onChange={setView}
        />
        <div className="actions">
          <Button
            disabled={!schedule.shifts.length}
            onClick={() => exportCSV(schedule, state, month)}
          >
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
      <div
        key={reveal}
        className={"planner-columns " + (reveal ? "plan-revealed" : "")}
      >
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
              <Button onClick={() => generate(month)}>초안 생성</Button>
            ) : schedule.status !== "final" ? (
              <Button
                onClick={() =>
                  setChecks(
                    schedule.shifts
                      .filter((x) => x.date >= H.today())
                      .flatMap((x) =>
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
          {schedule.status === "none" &&
          (view !== "week" ||
            ![0, 1, 2, 3, 4, 5, 6].some(
              (i) => rows(H.add(monday, i)).length,
            )) ? (
            <div className="empty">
              <h3>아직 이번 달 근무표가 없습니다.</h3>
              <p>
                지난달 매출과 등록된 직원 정보를 바탕으로 근무표를 생성할 수
                있습니다.
              </p>
              <Button variant="primary" onClick={() => generate(month)}>
                권장 근무표 생성
              </Button>
            </div>
          ) : view === "month" ? (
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
                  <small>
                    {state.store.hours[H.weekday(d)].closed ? "휴점 · " : ""}
                    {new Set(rows(d).map((x) => x.employeeId)).size}명
                  </small>
                  {gaps.some((g) => g.date === d) && (
                    <small className="warn-text">배치 검토</small>
                  )}
                  {state.absences.some(
                    (a) => a.date === d && a.status === "open",
                  ) && <small>결원</small>}
                </button>
              ))}
            </div>
          ) : view === "week" ? (
            <Weekly
              {...{ state, day, selectDay, openShift }}
              toDaily={(d) => {
                selectDay(d);
                setView("day");
              }}
            />
          ) : (
            <Daily {...{ state, day, selectDay, openShift, gaps }} />
          )}
        </Panel>
        <aside className="review-rail">
          {schedule.shifts.some(
            (x) =>
              x.date >= H.today() && H.validation(state, x, x.id).length > 0,
          ) && (
            <Panel title="직원 조건 변경 검토">
              <div className="gap-list">
                {schedule.shifts
                  .filter((x) => x.date >= H.today())
                  .flatMap((x) => {
                    const issues = H.validation(state, x, x.id);
                    return issues.length
                      ? [
                          <button key={x.id} onClick={() => openShift(x)}>
                            {x.date.slice(5)} ·{" "}
                            {
                              state.employees.find((e) => e.id === x.employeeId)
                                ?.name
                            }{" "}
                            · {issues.join(" · ")}
                          </button>,
                        ]
                      : [];
                  })}
              </div>
            </Panel>
          )}
          <Panel title="근무표 점검">
            <p>
              {schedule.status === "none"
                ? "초안 생성 후 검토할 수 있습니다."
                : month < H.today().slice(0, 7)
                  ? "과거 근무 기록입니다."
                  : !state.store.roles.some(
                        (r) =>
                          r.min ||
                          r.floor ||
                          r.levels?.some(Boolean) ||
                          r.support?.length ||
                          r.salesPerHour,
                      )
                    ? "배치 기준이 없어 판단할 수 없습니다."
                    : gaps.length
                      ? "업무별 필요 인원에 미달한 구간입니다."
                      : "설정된 기준에서 부족 구간이 없습니다."}
            </p>
            <Button
              className="generate-button"
              variant="primary"
              onClick={() =>
                generate(schedule.status === "final" ? undefined : month)
              }
            >
              ✦{" "}
              {schedule.status === "none"
                ? "권장 초안 생성"
                : schedule.status === "final"
                  ? "다음 달 편성"
                  : "근무표 다시 편성"}
            </Button>
          </Panel>
          {state.absences
            .filter((a) => a.status === "open" && a.date.startsWith(month))
            .map((a) => (
              <button
                className="issue-card"
                key={a.id}
                onClick={() => openAbsence(a.id)}
              >
                결원 · {a.date.slice(5)} {a.start}–{a.end} →
              </button>
            ))}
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
        </aside>
      </div>
      {checks && (
        <Dialog title="근무표 확정 검토" close={() => setChecks(null)}>
          <p>
            {month} · 근무 {schedule.shifts.length}건 · 필요 인원 미달{" "}
            {gaps.length}구간 · 근무 조건 위반 {checks.length}건
          </p>
          {gaps.some((g) => g.hardMissing) && (
            <p role="alert">
              필수 운영 인원이 부족합니다. 해당 구간을 보완한 뒤 확정하세요.
            </p>
          )}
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
              disabled={!!checks.length || gaps.some((g) => g.hardMissing)}
              onClick={() => {
                if (
                  update((s) => {
                    s.schedules[month].status = "final";
                    for (const x of s.schedules[month].shifts) x.locked = true;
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
          <form
            onSubmit={change}
            onChange={(ev) => {
              const f = new FormData(ev.currentTarget),
                x = {
                  ...edit,
                  ...Object.fromEntries(f),
                  breakMinutes: +f.get("breakMinutes"),
                  breakPaid: f.has("breakPaid"),
                };
              setLiveErrors(H.validation(state, x, edit.id));
            }}
          >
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
            <div className="field-grid">
              <Field label="휴게 시작">
                <input
                  className="input"
                  type="time"
                  name="breakStart"
                  defaultValue={edit.breakStart || ""}
                />
              </Field>
              <Field label="휴게 (분)">
                <input
                  className="input"
                  type="number"
                  name="breakMinutes"
                  min="0"
                  max="480"
                  defaultValue={edit.breakMinutes || 0}
                />
              </Field>
            </div>
            <label>
              <input
                type="checkbox"
                name="breakPaid"
                defaultChecked={edit.breakPaid}
              />{" "}
              유급 휴게
            </label>
            {liveErrors.length > 0 && (
              <p className="warn-text" role="alert">
                {liveErrors.join(" · ")}
              </p>
            )}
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
