"use client";
import { useEffect, useRef, useState } from "react";
import H from "../domain/model";
import { previousMonth } from "../domain/demand";
import { Dialog, Button, won } from "./ui";

export default function MonthlyPlan({
  month,
  state,
  update,
  close,
  applied,
  configure,
}) {
  const worker = useRef(null),
    snapshot = useRef(null),
    revealTimer = useRef(null);
  const [preview, setPreview] = useState(null),
    [progress, setProgress] = useState(""),
    [error, setError] = useState("");
  useEffect(() => () => {
    worker.current?.terminate();
    clearTimeout(revealTimer.current);
  }, []);
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    clearTimeout(revealTimer.current);
    setProgress("");
  }
  function run() {
    stop();
    setError("");
    setPreview(null);
    snapshot.current = state;
    const startedAt = performance.now();
    try {
      const url =
        (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/weekly/solver/worker.mjs";
      const solver = new Worker(url, { type: "module" });
      worker.current = solver;
      setProgress("최적화 엔진을 준비하고 있습니다.");
      solver.onerror = () => {
        stop();
        setError(
          "편성 엔진을 불러오지 못했습니다. 연결 상태를 확인하고 다시 계산하세요.",
        );
      };
      solver.onmessage = ({ data }) => {
        if (data.week) {
          setProgress(data.total + "주 중 " + data.week + "주 계산 중…");
          return;
        }
        if (data.preview) {
          // Give the result reveal enough time to be visible in a live demo.
          setProgress("편성 결과를 화면에 펼치고 있습니다…");
          revealTimer.current = setTimeout(() => {
            stop();
            setPreview(data.preview);
          }, Math.max(0, 1400 - (performance.now() - startedAt)));
        } else {
          stop();
          setError(data.message || "편성 결과를 확인할 수 없습니다.");
        }
      };
      solver.postMessage({ kind: "month", month, state });
    } catch {
      stop();
      setError("브라우저에서 편성 엔진을 시작할 수 없습니다.");
    }
  }
  function apply() {
    if (snapshot.current !== state) {
      setPreview(null);
      setError("계산 후 매장 데이터가 변경되었습니다. 다시 계산하세요.");
      return;
    }
    if (
      update((s) => {
        if (s.schedules[month]?.status === "final")
          throw Error("기존 근무표가 있습니다. 월을 다시 선택하세요.");
        s.schedules[month] = preview.roster;
        for (const shift of preview.roster.shifts) {
          if (
            shift.date < H.today() ||
            state.schedules[month]?.shifts.some((old) => old.id === shift.id)
          )
            continue;
          const errors = H.validation(s, shift, shift.id);
          if (errors.length)
            throw Error(shift.date + " · " + errors.join(" · "));
        }
      }, "월간 편성안 적용")
    )
      applied();
  }
  const reference = previousMonth(month),
    stats = H.salesStats(state, reference);
  const ready = state.employees.some(
    (e) => e.active && e.availabilityConfirmed !== false,
  );
  return (
    <Dialog title="월간 근무표 초안 생성" close={close}>
      <p>
        <strong>{month} 근무표</strong> · OR-Tools CP-SAT
      </p>
      <p>
        {reference} 매출 {stats.count ? won(stats.total) : "미등록"} · 업무별
        최소 인원, 근무 가능 시간, 주간 상한을 반영합니다.
      </p>
      <p>
        전월의 같은 요일·시간에 매출을 기록한 날이 2일 이상이고 업무별 매출
        기준이 있으면 해당 시간의 필요 인원을 조정합니다.
      </p>
      <div className="readiness">
        <span>직원 {state.employees.filter((e) => e.active).length}명</span>
        <span>업무 {state.store.roles.length}종</span>
        <span>
          {stats.count ? "전월 매출 등록" : "매출 미등록 · 운영 기준 사용"}
        </span>
      </div>
      <div className="actions">
        <Button onClick={() => configure("employees")}>직원 조건 확인</Button>
        <Button onClick={() => configure("settings")}>배치 기준 확인</Button>
      </div>
      {progress && (
        <div role="status" className="solver-progress">
          <span className="sparkle">✦</span>
          {progress}
        </div>
      )}
      {error && (
        <div role="alert" className="alert alert-error">
          {error}
        </div>
      )}
      {preview && (
        <section className="empty generated-result" aria-label="편성 결과">
          <h3>
            {preview.roster.optimal
              ? "최적 편성안"
              : "제한 시간 내 실행 가능한 편성안"}
          </h3>
          <p>
            근무 {preview.roster.shifts.length}건 · 예상 기본 인건비{" "}
            {won(H.cost(state, preview.roster.shifts))}
          </p>
          <p>
            필요 인원 미달 {preview.gapCount}구간 · 매출 기준 적용{" "}
            {preview.estimated}/{preview.intervalCount}개 업무·시간 구간
          </p>
          {preview.before != null && (
            <p>
              기존 초안 대비 예상 비용 변화{" "}
              {won(H.cost(state, preview.roster.shifts) - preview.before)} ·
              보존한 근무 {preview.preserved}건
            </p>
          )}
          {preview.gapCount > 0 && (
            <p>적용 후 근무표에서 부족한 시간과 업무를 검토하세요.</p>
          )}
        </section>
      )}
      <footer>
        <Button onClick={close}>{progress ? "계산 취소" : "닫기"}</Button>
        {preview ? (
          <Button variant="primary" onClick={apply}>
            편성안 적용
          </Button>
        ) : (
          <Button
            variant="primary"
            className="generate-button"
            disabled={!!progress || !ready}
            onClick={run}
          >
            초안 계산
          </Button>
        )}
      </footer>
    </Dialog>
  );
}
