"use client";
import { useState } from "react";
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
                  <tr key={x.id}>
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
                </label>
              ))}
            </div>
            <h3>요일별 근무 가능 시간</h3>
            <Availability days={edit.availability} />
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
  function save(ev) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    update((s) => {
      s.store.name = f.get("name").trim();
      if (!s.store.name) throw Error("매장 이름을 입력하세요.");
      s.store.interval = +f.get("interval");
      s.store.roles.forEach((r) => {
        r.min = +f.get("min-" + r.id);
        r.salesPerHour = +f.get("sales-" + r.id);
        r.name = f.get("role-" + r.id).trim();
        if (!r.name) throw Error("업무 이름을 입력하세요.");
      });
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
        <h3>업무별 배치 기준</h3>
        <p>
          직원 1명이 한 시간에 담당할 수 있는 매장 매출액을 입력하세요. 비워
          두면 최소 인원을 적용합니다.
        </p>
        {state.store.roles.map((r) => (
          <div className="field-grid" key={r.id}>
            <Field label="업무">
              <input
                className="input"
                required
                name={"role-" + r.id}
                defaultValue={r.name}
              />
            </Field>
            <Field label="최소 인원">
              <input
                className="input"
                type="number"
                required
                name={"min-" + r.id}
                min="0"
                max="20"
                defaultValue={r.min}
              />
            </Field>
            <Field label={r.name + " 1명당 시간 매출 기준 (원)"}>
              <input
                className="input"
                name={"sales-" + r.id}
                type="number"
                min="1"
                max="100000000"
                placeholder="선택 입력"
                defaultValue={r.salesPerHour || ""}
              />
            </Field>
          </div>
        ))}
        <footer>
          <Button type="submit" variant="primary">
            운영 조건 저장
          </Button>
        </footer>
      </form>
    </Panel>
  );
}
