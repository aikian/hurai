"use client";
import H from "../domain/model";
import { monday, previousMonth } from "../domain/demand";
import {
  clock,
  midnight,
  span,
  breakSpan,
  ranges,
  intersect,
  paidMinutes,
  onDuty,
} from "../domain/work";
import { salesPattern } from "../domain/pattern";
import { Button } from "./ui";
export const tone = (roles, id) =>
  "role-" +
  (Math.max(
    0,
    roles.findIndex((r) => r.id === id),
  ) %
    5);
const allRows = (s) => Object.values(s.schedules).flatMap((x) => x.shifts);
const name = (s, id) => s.store.roles.find((x) => x.id === id)?.name || "업무";
const fmt = (n) => Number((n / 60).toFixed(1)) + "h";
function Period({ day, selectDay, weekly }) {
  const start = monday(day);
  return (
    <div className="roster-period">
      <Button
        aria-label="이전 기간"
        onClick={() => selectDay(H.add(day, weekly ? -7 : -1))}
      >
        ‹
      </Button>
      <strong>
        {weekly
          ? start.slice(5).replace("-", ".") +
            " — " +
            H.add(start, 6).slice(5).replace("-", ".")
          : day + " " + H.DAY[H.weekday(day)] + "요일"}
      </strong>
      <Button
        aria-label="다음 기간"
        onClick={() => selectDay(H.add(day, weekly ? 7 : 1))}
      >
        ›
      </Button>
      <input
        className="input"
        type="date"
        aria-label="조회 날짜"
        value={day}
        onChange={(e) => e.target.value && selectDay(e.target.value)}
      />
    </div>
  );
}
export function Weekly({ state, day, selectDay, openShift, toDaily }) {
  const dates = Array.from({ length: 7 }, (_, i) => H.add(monday(day), i)),
    shifts = allRows(state),
    lo = midnight(dates[0]),
    window = [lo, lo + 10080];
  const rows = shifts.filter((s) => intersect(span(s), window)),
    people = state.employees.filter(
      (e) => e.active || rows.some((s) => s.employeeId === e.id),
    );
  return (
    <>
      <Period day={day} selectDay={selectDay} weekly />
      <div className="sheet-scroll">
        <table className="roster-sheet">
          <thead>
            <tr>
              <th>직원 · 업무</th>
              {dates.map((d) => (
                <th key={d}>
                  <button
                    className={d === H.today() ? "date-current" : ""}
                    onClick={() => toDaily(d)}
                  >
                    {H.DAY[H.weekday(d)]} {+d.slice(8)}
                  </button>
                </th>
              ))}
              <th>유급 합계</th>
            </tr>
          </thead>
          <tbody>
            {people.map((e) => (
              <tr key={e.id}>
                <th>
                  {e.name}
                  <small>
                    {e.skills.map((id) => name(state, id)).join(" · ")}
                  </small>
                </th>
                {dates.map((d) => {
                  const assigned = rows.filter(
                    (s) => s.employeeId === e.id && s.date === d,
                  );
                  return (
                    <td key={d}>
                      {assigned.length ? (
                        assigned.map((s) => (
                          <button
                            className={
                              "duty " + tone(state.store.roles, s.roleId)
                            }
                            key={s.id}
                            onClick={() => openShift(s)}
                          >
                            <b>
                              {s.start}–{s.end}
                            </b>
                            <small>{name(state, s.roleId)}</small>
                          </button>
                        ))
                      ) : (
                        <button
                          className="off-cell"
                          onClick={() =>
                            openShift({
                              date: d,
                              employeeId: e.id,
                              roleId: e.skills[0],
                              start: "11:00",
                              end: "16:00",
                            })
                          }
                        >
                          {state.schedules[d.slice(0, 7)] ? "휴무" : "미생성"}
                        </button>
                      )}
                    </td>
                  );
                })}
                <td>
                  <strong>
                    {fmt(
                      rows
                        .filter((s) => s.employeeId === e.id)
                        .reduce((n, s) => n + paidMinutes(s, window), 0),
                    )}
                  </strong>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>근무 인원</th>
              {dates.map((d) => (
                <td key={d}>
                  {state.schedules[d.slice(0, 7)]
                    ? new Set(
                        rows
                          .filter((s) =>
                            intersect(span(s), [
                              midnight(d),
                              midnight(d) + 1440,
                            ]),
                          )
                          .map((s) => s.employeeId),
                      ).size + "명"
                    : "—"}
                </td>
              ))}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="role-legend">
        {state.store.roles.map((r) => (
          <span key={r.id} className={tone(state.store.roles, r.id)}>
            {r.name}
          </span>
        ))}
      </div>
    </>
  );
}
export function Daily({ state, day, selectDay, openShift, gaps }) {
  const base = midnight(day),
    window = [base, base + 1440],
    all = allRows(state).filter((s) => intersect(span(s), window)),
    people = state.employees.filter((e) =>
      all.some((s) => s.employeeId === e.id),
    ),
    hours = state.store.hours[H.weekday(day)];
  const bounds = all.flatMap((s) =>
      span(s).map((x) => Math.min(1440, Math.max(0, x - base))),
    ),
    opens = H.mins(hours.open),
    closes = H.mins(hours.close);
  const first = Math.floor(Math.min(...bounds, opens) / 60) * 60,
    last = Math.min(
      1440,
      Math.ceil(
        Math.max(...bounds, closes <= opens ? 1440 : closes, first + 60) / 60,
      ) * 60,
    ),
    length = last - first,
    at = (n) => ((n - first) * 100) / length + "%";
  const ticks = Array.from({ length: length / 60 }, (_, i) => first + i * 60),
    pattern = salesPattern(
      H.salesStats(state, previousMonth(day.slice(0, 7))).records,
    ).hours;
  const band = (t) =>
    pattern.get(H.weekday(day) + "-" + Math.floor(t / 60))?.band;
  const flagged = (t) =>
    gaps.some(
      (g) =>
        g.date === day &&
        H.mins(g.start) < t + 60 &&
        (H.mins(g.end) || 1440) > t,
    );
  const cuts = [
    ...new Set(
      [
        first,
        last,
        ...ticks,
        ...all.flatMap((s) =>
          ranges(s)
            .flat()
            .map((x) => x - base),
        ),
      ].filter((n) => n >= first && n <= last),
    ),
  ].sort((a, b) => a - b);
  const bg = (
    <div className="track-grid">
      {ticks.map((t) => (
        <i
          key={t}
          className={
            flagged(t) ? "review-hour" : band(t) === 2 ? "peak-hour" : ""
          }
        />
      ))}
    </div>
  );
  return (
    <>
      <Period day={day} selectDay={selectDay} />
      <div className="timeline-scroll">
        <div className="roster-timeline">
          <div className="time-row">
            <b>직원 · 업무</b>
            <div className="time-axis">
              {ticks.map((t) => (
                <small key={t}>{t / 60}시</small>
              ))}
            </div>
          </div>
          {people.map((e) => (
            <div className="time-row" key={e.id}>
              <strong>
                {e.name}
                <small>
                  {e.skills.map((id) => name(state, id)).join(" · ")}
                </small>
              </strong>
              <div className="track">
                {bg}
                {all
                  .filter((s) => s.employeeId === e.id)
                  .map((s) => {
                    const [a, b] = span(s).map((x) =>
                      Math.max(first, Math.min(last, x - base)),
                    );
                    return (
                      <button
                        key={s.id}
                        className={
                          "time-bar " + tone(state.store.roles, s.roleId)
                        }
                        style={{
                          left: at(a),
                          width: ((b - a) * 100) / length + "%",
                        }}
                        onClick={() => openShift(s)}
                        title={
                          name(state, s.roleId) + " " + s.start + "–" + s.end
                        }
                      >
                        <b>
                          {s.start}–{s.end}
                        </b>
                        {s.breakMinutes > 0 && (
                          <i
                            style={{
                              left:
                                (Math.max(0, breakSpan(s)[0] - base - a) *
                                  100) /
                                  (b - a) +
                                "%",
                              width:
                                (intersect(breakSpan(s), [base + a, base + b]) *
                                  100) /
                                  (b - a) +
                                "%",
                            }}
                          />
                        )}
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
          {!people.length && (
            <p className="empty">이 날짜에 배정된 직원이 없습니다.</p>
          )}
          <div className="time-row">
            <b>동시 근무</b>
            <div className="track">
              {cuts.slice(0, -1).map((t, i) => (
                <span
                  className="headcount"
                  style={{
                    left: at(t),
                    width: ((cuts[i + 1] - t) * 100) / length + "%",
                  }}
                  title={clock(t) + " 기준"}
                  key={t}
                >
                  {all.filter((s) => onDuty(s, base + t)).length}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="role-legend">
        <span className="peak-hour">매출 집중</span>
        <span className="review-hour">배치 검토</span>
        <small>빗금은 휴게시간 · 동시 인원에서 제외</small>
      </div>
    </>
  );
}
