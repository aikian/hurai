"use client";
import { useState } from "react";
import StaffRules, { readRules } from "./StaffRules";
import StaffingPolicy from "./StaffingPolicy";
import H from "../domain/model";
import { Button, Field, Panel, Dialog, Badge, won } from "./ui";
export function Availability({ days, hours = false }) {
  return (
    <div>
      {H.DAY.map((day, i) => (
        <div className="hours-row" key={day}>
          <label>
            <input
              type="checkbox"
              className="checkbox checkbox-sm"
              name={"on" + i}
              defaultChecked={hours ? !days[i].closed : days[i].enabled}
            />{" "}
            {day}
          </label>
          {["start", "end"].map((key, j) => (
            <input
              aria-label={day + "요일 " + (j ? "종료" : "시작")}
              className="input"
              key={key}
              name={key + i}
              type="time"
              required
              defaultValue={
                hours ? days[i][j ? "close" : "open"] : days[i][key]
              }
            />
          ))}
        </div>
      ))}
    </div>
  );
}
export function People({ state, update }) {
  const [edit, setEdit] = useState(null),
    [search, setSearch] = useState("");
  function save(ev) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const employee = {
      ...edit,
      ...readRules(f, state.store.roles),
      id: edit.id || H.id(),
      name: f.get("name").trim(),
      employment: f.get("employment"),
      active: f.has("active"),
      skills: f.getAll("skill"),
      maxWeekly: +f.get("max"),
      wage: +f.get("wage"),
      availabilityConfirmed: true,
      availability: H.DAY.map((_, i) => ({
        enabled: f.has("on" + i),
        start: f.get("start" + i),
        end: f.get("end" + i),
      })),
    };
    if (
      update((s) => {
        if (!employee.name || !employee.skills.length)
          throw Error("이름과 담당 가능한 업무를 입력하세요.");
        if (
          employee.minWeekly > employee.maxWeekly ||
          employee.daysOff.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d)) ||
          new Set(employee.exceptions.map((x) => x.date)).size !==
            employee.exceptions.length ||
          employee.fixed.some((x) => !employee.skills.includes(x.roleId))
        )
          throw Error("주간 상한, 날짜 및 고정 업무 조건을 확인하세요.");
        for (const sc of Object.values(s.schedules))
          for (const x of sc.shifts)
            if (x.employeeId === employee.id && x.rate == null)
              x.rate = edit.wage;
        const index = s.employees.findIndex((x) => x.id === employee.id);
        if (index < 0) s.employees.push(employee);
        else s.employees[index] = employee;
      }, "직원 저장")
    )
      setEdit(null);
  }
  return (
    <>
      <div className="toolbar">
        <input
          className="input"
          aria-label="직원 이름 검색"
          placeholder="직원 이름 검색"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button
          variant="primary"
          onClick={() =>
            setEdit({
              active: true,
              skills: [],
              maxWeekly: 40,
              wage: 12000,
              availability: H.DAY.map(() => ({
                enabled: true,
                start: "10:00",
                end: "22:00",
              })),
            })
          }
        >
          직원 추가
        </Button>
      </div>
      <Panel title={"직원 명단 · " + state.employees.length + "명"}>
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>이름</th>
                <th>담당 업무</th>
                <th>주간 상한</th>
                <th>시급</th>
                <th>상태</th>
              </tr>
            </thead>
            <tbody>
              {state.employees
                .filter((x) => x.name.includes(search))
                .map((x) => (
                  <tr
                    key={x.id}
                    className="employee-row"
                    onClick={() => setEdit(x)}
                  >
                    <td>
                      <button className="person" onClick={() => setEdit(x)}>
                        {x.name}
                      </button>
                    </td>
                    <td>
                      {state.store.roles
                        .filter((r) => x.skills.includes(r.id))
                        .map((r) => r.name)
                        .join(" · ")}
                    </td>
                    <td>{x.maxWeekly}시간</td>
                    <td>{won(x.wage)}</td>
                    <td>
                      <Badge
                        tone={
                          x.availabilityConfirmed === false ? "warn" : "neutral"
                        }
                      >
                        {x.availabilityConfirmed === false
                          ? "조건 확인"
                          : x.active
                            ? "재직"
                            : "비활성"}
                      </Badge>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Panel>
      {edit && (
        <Dialog
          title={edit.id ? "직원 수정" : "직원 추가"}
          close={() => setEdit(null)}
        >
          <form onSubmit={save}>
            <div className="field-grid">
              <Field label="이름">
                <input
                  required
                  className="input"
                  name="name"
                  defaultValue={edit.name}
                />
              </Field>
              <Field label="고용 형태">
                <select
                  name="employment"
                  className="select"
                  defaultValue={edit.employment || "정직원"}
                >
                  {["정직원", "아르바이트", "미확인"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </Field>
              <Field label="주간 상한 (시간)">
                <input
                  className="input"
                  type="number"
                  min="0"
                  max="168"
                  required
                  name="max"
                  defaultValue={edit.maxWeekly}
                />
              </Field>
              <Field label="시급 (원)">
                <input
                  className="input"
                  type="number"
                  min="1"
                  required
                  name="wage"
                  defaultValue={edit.wage}
                />
              </Field>
            </div>
            <h3>담당 가능 업무</h3>
            <div className="checks">
              {state.store.roles.map((r) => (
                <label key={r.id}>
                  <input
                    className="checkbox checkbox-sm"
                    type="checkbox"
                    name="skill"
                    value={r.id}
                    defaultChecked={edit.skills.includes(r.id)}
                  />{" "}
                  {r.name}
                  <select
                    className="select"
                    aria-label={r.name + " 숙련도"}
                    name={"level-" + r.id}
                    defaultValue={edit.levels?.[r.id] || "일반"}
                  >
                    {["교육 중", "일반", "숙련"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <h3>요일별 근무 가능 시간</h3>
            <Availability days={edit.availability} />
            <StaffRules employee={edit} state={state} />
            <label>
              <input
                className="checkbox checkbox-sm"
                type="checkbox"
                name="active"
                defaultChecked={edit.active}
              />{" "}
              재직 중
            </label>
            <footer>
              <Button type="submit" variant="primary">
                직원 저장
              </Button>
            </footer>
          </form>
        </Dialog>
      )}
    </>
  );
}
export function StoreForm({ state, update }) {
  const [roles, setRoles] = useState(() =>
    state.store.roles.map((r) => ({
      ...r,
      levels: r.levels || [r.min, r.min, r.min],
    })),
  );
  function save(ev) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    update((s) => {
      s.store.name = f.get("name").trim();
      if (!s.store.name) throw Error("매장 이름을 입력하세요.");
      s.store.interval = +f.get("interval");
      if (
        roles.some(
          (r) =>
            !r.name.trim() ||
            r.levels[0] > r.levels[1] ||
            r.levels[1] > r.levels[2] ||
            (r.support || []).some((w) => w.start >= w.end),
        )
      )
        throw Error(
          "업무 이름, 단계별 인원 순서, 준비·마감 시간을 확인하세요.",
        );
      s.store.roles = roles.map((r) => ({
        ...r,
        name: r.name.trim(),
        min: r.floor || 0,
        salesPerHour: 0,
      }));
      s.store.hours = H.DAY.map((_, i) => ({
        closed: !f.has("on" + i),
        open: f.get("start" + i),
        close: f.get("end" + i),
      }));
    }, "운영 조건 저장");
  }
  return (
    <Panel title="매장 운영 조건">
      <form onSubmit={save}>
        <Field label="매장 이름">
          <input
            className="input"
            name="name"
            required
            defaultValue={state.store.name}
          />
        </Field>
        <Field label="편성 단위">
          <select
            className="select"
            name="interval"
            defaultValue={state.store.interval}
          >
            {[15, 30, 60].map((x) => (
              <option key={x} value={x}>
                {x}분
              </option>
            ))}
          </select>
        </Field>
        <h3>영업일과 운영 시간</h3>
        <Availability days={state.store.hours} hours />
        <StaffingPolicy {...{ state, roles, setRoles }} />
        <footer>
          <Button type="submit" variant="primary">
            운영 조건 저장
          </Button>
        </footer>
      </form>
    </Panel>
  );
}
