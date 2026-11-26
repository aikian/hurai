"use client";
import { useState } from "react";
import H from "../domain/model";
import { Badge, Button, Panel, Tabs, won, offsetMonth } from "./ui";
function Trends({ state, month }) {
  const [mode, setMode] = useState("day");
  const actual = H.salesStats(state, month).count
      ? month
      : offsetMonth(month, -1),
    records = H.salesStats(state, actual).records,
    allShifts = Object.values(state.schedules).flatMap((s) => s.shifts);
  const days = Array.from(
    { length: H.monthDays(month) },
    (_, i) => month + "-" + String(i + 1).padStart(2, "0"),
  );
  const hours = [
    ...new Set(records.filter((r) => r.time).map((r) => +r.time.slice(0, 2))),
  ].sort((a, b) => a - b);
  const points = (mode === "day" ? [0, 1, 2, 3, 4, 5, 6] : hours).map((x) => {
    const rows = records.filter((r) =>
        mode === "day"
          ? H.weekday(r.date) === x
          : r.time && +r.time.slice(0, 2) === x,
      ),
      count = new Set(rows.map((r) => r.date)).size;
    const dates = days.filter((d) => mode === "hour" || H.weekday(d) === x);
    const staff =
      dates.reduce((total, date) => {
        const midnight = Date.parse(date + "T00:00:00Z") / 60000;
        const at = midnight + x * 60;
        return (
          total +
          allShifts.reduce((sum, s) => {
            const start =
              Date.parse(s.date + "T00:00:00Z") / 60000 + H.mins(s.start);
            const end = start + H.duration(s.start, s.end);
            if (mode === "hour") return sum + Number(start <= at && at < end);
            return (
              sum +
              Math.max(
                0,
                Math.min(end, midnight + 1440) - Math.max(start, midnight),
              ) /
                60
            );
          }, 0)
        );
      }, 0) / Math.max(1, dates.length);
    return {
      label: mode === "day" ? H.DAY[x] : x + "시",
      rev: count ? rows.reduce((n, r) => n + r.amount, 0) / count : null,
      staff,
    };
  });
  const max = Math.max(1, ...points.map((x) => x.rev || 0)),
    staffMax = Math.max(1, ...points.map((x) => x.staff));
  return (
    <Panel
      title="매출과 인력 배치"
      action={
        <Tabs
          label="매출 분석 단위"
          options={[
            ["day", "요일별"],
            ["hour", "시간대별"],
          ]}
          value={mode}
          onChange={setMode}
        />
      }
    >
      <p>
        {records.length ? actual + " 실제 매출 평균" : "매출 파일 미등록"} ·{" "}
        {month} 예정 배치 평균
      </p>
      {points.length ? (
        <>
          <div className="plot">
            {points.map((item) => (
              <div
                key={item.label}
                className="plot-col"
                tabIndex={0}
                aria-label={
                  item.label +
                  " " +
                  (item.rev === null ? "매출 미등록" : won(item.rev)) +
                  " · 배치 " +
                  item.staff.toFixed(1)
                }
              >
                <div className="mark-area">
                  {item.rev !== null && (
                    <i style={{ height: (item.rev / max) * 90 + "%" }} />
                  )}
                  <b style={{ bottom: (item.staff / staffMax) * 90 + "%" }}>
                    <span>{item.staff.toFixed(1)}</span>
                  </b>
                  <em>
                    {item.rev === null ? "미등록" : won(item.rev)}
                    <br />
                    {item.staff.toFixed(1)}
                    {mode === "day" ? "시간" : "명"}
                  </em>
                </div>
                <small>{item.label}</small>
              </div>
            ))}
          </div>
          <div className="legend">
            <span>● 평균 매출 (원)</span>
            <span>
              ━{" "}
              {mode === "day" ? "평균 근무시간 (시간)" : "평균 동시 배치 (명)"}
            </span>
          </div>
        </>
      ) : (
        <div className="empty">
          시간대별 분석에는 시작 시간이 있는 매출 파일이 필요합니다.
        </div>
      )}
    </Panel>
  );
}
export default function Dashboard({
  state,
  month,
  gaps,
  navigate,
  generate,
  openAbsence,
}) {
  const stats = H.salesStats(state, month),
    s = H.schedule(state, month),
    abs = state.absences.filter(
      (a) => a.date.startsWith(month) && a.status !== "cancelled",
    ),
    open = abs.filter((a) => a.status === "open");
  const metrics = [
    [
      "누적 매출",
      stats.count ? won(stats.total) : "미등록",
      stats.count ? stats.count + "행 집계" : "매출 파일 가져오기",
      "settings",
    ],
    [
      "예정 기본 인건비",
      s.shifts.length ? won(H.cost(state, s.shifts)) : "—",
      s.shifts.length + "개 근무 기준",
      "schedule",
    ],
    ["배치 검토", gaps.length + "구간", "업무별 필요 인원 기준", "schedule"],
    ["미처리 결원", open.length + "건", "대체 배치 대기", "absence"],
  ];
  return (
    <>
      <div className="metrics">
        {metrics.map(([title, value, detail, page]) => (
          <button
            key={title}
            onClick={() =>
              page === "absence"
                ? openAbsence(open[0]?.id || "new")
                : navigate(page)
            }
          >
            <span>{title}</span>
            <strong>{value}</strong>
            <small>{detail} ↗</small>
          </button>
        ))}
      </div>
      <Trends state={state} month={month} />
      <div className="dashboard-lower">
        <Panel
          title="결원 대응"
          action={<Button onClick={() => openAbsence("new")}>결원 등록</Button>}
        >
          {abs.length ? (
            abs.map((a) => (
              <button
                className="line-item"
                key={a.id}
                onClick={() => openAbsence(a.id)}
              >
                <span>
                  {a.date} ·{" "}
                  {state.employees.find((e) => e.id === a.employeeId)?.name}
                </span>
                <Badge tone={a.status === "open" ? "warn" : "good"}>
                  {a.status === "open" ? "대체 필요" : "배치 완료"}
                </Badge>
              </button>
            ))
          ) : (
            <p className="empty">이달 등록된 결원이 없습니다.</p>
          )}
        </Panel>
        <Panel title="근무표 편성">
          <p>
            {gaps.length
              ? "필요 인원에 미달한 " + gaps.length + "개 구간을 확인하세요."
              : s.shifts.length
                ? "근무 일정과 직원별 배치를 확인하세요."
                : "직원과 업무별 최소 인원을 설정하고 초안을 생성하세요."}
          </p>
          <div className="actions">
            <Button onClick={() => navigate("schedule")}>근무표 보기</Button>
            <Button variant="primary" onClick={generate}>
              {s.status === "none" ? "이번 달" : "다음 달"} 초안 생성
            </Button>
          </div>
        </Panel>
      </div>
    </>
  );
}
