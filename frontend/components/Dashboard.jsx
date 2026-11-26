"use client";
import H from "../domain/model";
import { Badge, Button, Panel, won } from "./ui";
import { CostReport, TrendReport } from "./Reports";
export default function Dashboard({
  state,
  update,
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
    [
      "배치 검토",
      s.status === "none"
        ? "미생성"
        : month < H.today().slice(0, 7)
          ? "과거 기록"
          : !state.store.roles.some(
                (r) =>
                  r.min ||
                  r.floor ||
                  r.levels?.some(Boolean) ||
                  r.support?.length ||
                  r.salesPerHour,
              )
            ? "기준 미설정"
            : gaps.length + "구간",
      "업무별 필요 인원 기준",
      "schedule",
    ],
    ["미처리 결원", open.length + "건", "대체 배치 대기", "absence"],
  ];
  return (
    <>
      <div className="dashboard-command">
        <div>
          <b>근무 운영</b>
          <span>
            {s.shifts.length
              ? month + " 근무표 검토 및 조정"
              : "매장 조건으로 새 근무표를 편성하세요."}
          </span>
        </div>
        <div className="actions">
          <Button onClick={() => openAbsence("new")}>결원 대응</Button>
          <Button
            className="generate-button"
            variant="primary"
            onClick={() => generate(s.status === "final" ? undefined : month)}
          >
            ✦ 권장 근무표 {s.status === "draft" ? "다시 편성" : "생성"}
          </Button>
        </div>
      </div>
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
      <div className="report-columns">
        <CostReport {...{ state, month, update }} />
        <TrendReport {...{ state, month }} />
      </div>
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
