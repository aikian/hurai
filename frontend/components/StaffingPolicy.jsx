"use client";
import { useState } from "react";
import H from "../domain/model";
import { previousMonth } from "../domain/demand";
import { salesPattern, bandNames } from "../domain/pattern";
import { onDuty, midnight } from "../domain/work";
import { Button, Field } from "./ui";
export default function StaffingPolicy({ state, roles, setRoles }) {
  const [w, setW] = useState(5),
    [note, setNote] = useState("");
  const month = previousMonth(H.today().slice(0, 7)),
    samples = salesPattern(H.salesStats(state, month).records),
    pattern = Array.from({ length: 24 }, (_, h) => ({
      h,
      ...samples.hours.get(w + "-" + h),
    })).filter((x) => x.amount != null),
    max = Math.max(...pattern.map((x) => x.amount), 1);
  function edit(id, changes) {
    setRoles(roles.map((r) => (r.id === id ? { ...r, ...changes } : r)));
  }
  function propose() {
    const shifts = state.schedules[month]?.shifts;
    if (!shifts?.length) {
      setNote("전월 근무 기록이 없습니다.");
      return;
    }
    let used = false;
    const proposed = roles.map((r) => {
      const grouped = [[], [], []];
      for (let i = 1; i <= H.monthDays(month); i++) {
        const date = month + "-" + String(i).padStart(2, "0");
        for (let h = 0; h < 24; h++) {
          const band = samples.hours.get(H.weekday(date) + "-" + h)?.band;
          if (band != null) {
            grouped[band].push(
              shifts.filter(
                (x) => x.roleId === r.id && onDuty(x, midnight(date) + h * 60),
              ).length,
            );
            used = true;
          }
        }
      }
      const levels = grouped.map((g, i) =>
        g.length
          ? Math.round(g.reduce((a, b) => a + b) / g.length)
          : r.levels[i],
      );
      return {
        ...r,
        levels: levels.map((v, i) => Math.max(...levels.slice(0, i + 1), v)),
      };
    });
    if (used) setRoles(proposed);
    setNote(
      used
        ? "전월 동시간 평균 배치를 불러왔습니다. 확인 후 저장하세요."
        : "분류에 필요한 시간별 매출 자료가 부족합니다.",
    );
  }
  return (
    <>
      <h3>우리 매장의 인력 운영 기준</h3>
      <p>업무별로 한산할 때, 평소, 바쁠 때 필요한 인원을 지정하세요.</p>
      <div className="table-scroll">
        <table className="policy-table">
          <thead>
            <tr>
              <th>업무</th>
              {["한산할 때", "평소", "바쁠 때"].map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.id}>
                <th>{r.name}</th>
                {r.levels.map((v, i) => (
                  <td key={i}>
                    <div className="stepper">
                      {[1, 0, -1].map((dir) =>
                        dir ? (
                          <button
                            type="button"
                            key={dir}
                            aria-label={
                              r.name +
                              " " +
                              bandNames[i] +
                              (dir > 0 ? " 늘리기" : " 줄이기")
                            }
                            disabled={v + dir < 0 || v + dir > 20}
                            onClick={() =>
                              edit(r.id, {
                                levels: r.levels.map((x, j) =>
                                  i === j ? x + dir : x,
                                ),
                              })
                            }
                          >
                            {dir > 0 ? "⌃" : "⌄"}
                          </button>
                        ) : (
                          <strong key="v">{v}</strong>
                        ),
                      )}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>전체 인원</th>
              {[0, 1, 2].map((i) => (
                <td key={i}>{roles.reduce((n, r) => n + r.levels[i], 0)}명</td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="actions">
        <Button
          onClick={() => {
            setRoles(
              roles.map((r) => ({
                ...r,
                levels: r.id === "grill" ? [0, 1, 2] : [1, 2, 3],
              })),
            );
            setNote("예시를 복사했습니다. 확인 후 저장하세요.");
          }}
        >
          예시 기준 복사
        </Button>
        <Button onClick={propose}>전월 배치로 제안</Button>
      </div>
      <p role="status">{note}</p>
      <div className="pattern-head">
        <h3>전월 매출 패턴</h3>
        <select
          className="select"
          aria-label="패턴 요일"
          value={w}
          onChange={(e) => setW(+e.target.value)}
        >
          {H.DAY.map((d, i) => (
            <option key={d} value={i}>
              {d}요일
            </option>
          ))}
        </select>
      </div>
      {pattern.length ? (
        <div className="pattern-bars">
          {pattern.map((x) => (
            <div
              key={x.h}
              title={x.h + "시 · " + (bandNames[x.band] || "자료 부족")}
            >
              <small>{bandNames[x.band] || "—"}</small>
              <i
                style={{
                  height: Math.max(2, (x.amount / max) * 75),
                  background: x.band === 2 ? "#7558c4" : "#b6a5df",
                }}
              />
              <small>{x.h}시</small>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty">해당 요일의 시간별 매출이 없습니다.</div>
      )}
      <p>
        {month} · 2일 이상 관측한 동요일·시간대의 평균 매출을 매장 내
        하위·중간·상위 ⅓로 구분합니다. 매출 집중도는 인력 판단의 참고값입니다.
      </p>
      <details>
        <summary>업무 이름 · 필수 인원 · 준비 및 마감 인력</summary>
        {roles.map((r) => (
          <div key={r.id} className="policy-detail">
            <div className="field-grid">
              <Field label="업무 이름">
                <input
                  className="input"
                  value={r.name}
                  required
                  onChange={(e) => edit(r.id, { name: e.target.value })}
                />
              </Field>
              <Field label="필수 최소 운영 인원">
                <input
                  className="input"
                  type="number"
                  min="0"
                  max="20"
                  value={r.floor || 0}
                  onChange={(e) => edit(r.id, { floor: +e.target.value })}
                />
              </Field>
            </div>
            {(r.support || []).map((x, i) => (
              <div className="rule-row" key={i}>
                {["start", "end", "need"].map((k) => (
                  <input
                    required
                    key={k}
                    className="input"
                    type={k === "need" ? "number" : "time"}
                    min={k === "need" ? 1 : undefined}
                    max={k === "need" ? 20 : undefined}
                    aria-label={
                      r.name +
                      " " +
                      { start: "준비 시작", end: "종료", need: "필요 인원" }[k]
                    }
                    value={x[k]}
                    onChange={(e) =>
                      edit(r.id, {
                        support: r.support.map((y, j) =>
                          j === i
                            ? {
                                ...y,
                                [k]:
                                  k === "need"
                                    ? +e.target.value
                                    : e.target.value,
                              }
                            : y,
                        ),
                      })
                    }
                  />
                ))}
                <Button
                  onClick={() =>
                    edit(r.id, { support: r.support.filter((_, j) => i !== j) })
                  }
                >
                  삭제
                </Button>
              </div>
            ))}
            <Button
              onClick={() =>
                edit(r.id, {
                  support: [
                    ...(r.support || []),
                    { start: "10:00", end: "11:00", need: 1 },
                  ],
                })
              }
            >
              준비·마감 시간 추가
            </Button>
          </div>
        ))}
        <Button
          onClick={() =>
            setRoles([
              ...roles,
              {
                id: H.id(),
                name: "새 업무",
                levels: [0, 0, 0],
                min: 0,
                floor: 0,
              },
            ])
          }
        >
          업무 추가
        </Button>
      </details>
    </>
  );
}
