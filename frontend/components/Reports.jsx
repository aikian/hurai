"use client";
import { useState } from "react";
import H from "../domain/model";
import { midnight, span, onDuty, paidMinutes, ranges } from "../domain/work";
import { previousMonth } from "../domain/demand";
import { salesPattern, bandNames } from "../domain/pattern";
import { Panel, Field, Tabs, won, Button } from "./ui";
const days = (m) =>
  Array.from(
    { length: H.monthDays(m) },
    (_, i) => m + "-" + String(i + 1).padStart(2, "0"),
  );
const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 + "%" : "산정 불가");
export function CostReport({ state, month, update }) {
  const prev = previousMonth(month),
    a = state.schedules[prev],
    b = state.schedules[month],
    paid = state.actualCosts?.[prev] ?? a?.recordedBasicCost,
    prior = paid ?? (a?.shifts.length ? H.cost(state, a.shifts) : null),
    current = b?.shifts.length ? H.cost(state, b.shifts) : null,
    diff = prior != null && current != null ? current - prior : null,
    max = Math.max(1, prior || 0, current || 0);
  const sales = H.salesStats(state, month),
    daysCount = (s) => new Set(s?.shifts.map((x) => x.date)).size,
    hours = (s) =>
      Math.round(
        (s?.shifts || []).reduce((n, x) => n + paidMinutes(x), 0) / 6,
      ) / 10;
  return (
    <Panel title="전월 대비 기본 인건비">
      <div className="cost-rows">
        {[
          [prev, paid != null ? "기록 기본 인건비" : "예정 기본 인건비", prior],
          [month, "예정 기본 인건비", current],
        ].map(([m, label, value]) => (
          <div key={m}>
            <header>
              <span>
                {m} · {label}
              </span>
              <b>{value == null ? "자료 없음" : won(value)}</b>
            </header>
            <div className="cost-track">
              <i style={{ width: (100 * (value || 0)) / max + "%" }} />
            </div>
          </div>
        ))}
      </div>
      <div className="cost-summary">
        <span>
          전월 대비{" "}
          <b>
            {diff == null
              ? "비교 자료 부족"
              : (diff > 0 ? "+" : "") +
                won(diff) +
                " (" +
                pct(diff, prior) +
                ")"}
          </b>
        </span>
        <span>
          등록 매출 대비 예정 인건비{" "}
          <b>
            {current != null && sales.total
              ? pct(current, sales.total)
              : "산정 불가"}
          </b>
        </span>
      </div>
      <details>
        <summary>비교 기준 및 전월 실제 금액</summary>
        <p>
          전월 {daysCount(a)}일 · 유급 {hours(a)}시간 / 대상 월 {daysCount(b)}일
          · 유급 {hours(b)}시간. 예정 금액은 기본 시급 × 유급시간으로
          계산합니다. 수당과 보험료는 제외합니다. 매출은 {month} 등록분{" "}
          {new Set(sales.records.map((x) => x.date)).size}일 합계입니다.
        </p>
        <form
          className="actions"
          onSubmit={(ev) => {
            ev.preventDefault();
            const f = new FormData(ev.currentTarget),
              v = f.get("actual");
            update((s) => {
              s.actualCosts ||= {};
              if (v === "") delete s.actualCosts[prev];
              else s.actualCosts[prev] = Number(v);
            }, "실제 기본 인건비 저장");
          }}
        >
          <Field label={prev + " 실제 지급 기본 인건비 (원)"}>
            <input
              key={prev}
              name="actual"
              type="number"
              min="0"
              className="input"
              defaultValue={paid ?? ""}
            />
          </Field>
          <Button type="submit">금액 저장</Button>
        </form>
      </details>
    </Panel>
  );
}
export function TrendReport({ state, month }) {
  const [mode, setMode] = useState("hour"),
    [weekday, setWeekday] = useState(5),
    [chosen, setChosen] = useState("");
  const reference = previousMonth(month),
    records = H.salesStats(state, reference).records,
    pattern = salesPattern(records),
    roster = state.schedules[month],
    all = Object.values(state.schedules).flatMap((s) => s.shifts);
  const selected = chosen.startsWith(month) ? chosen : "",
    w = selected ? H.weekday(selected) : weekday,
    dates = selected
      ? [selected]
      : days(month).filter((d) => H.weekday(d) === w),
    hourly = mode === "hour";
  const isOpen = state.store.hours[w],
    marks = Array.from(pattern.hours.keys())
      .filter((k) => k.startsWith(w + "-"))
      .map((k) => +k.split("-")[1]);
  const shiftTimes = all
    .filter((x) => dates.includes(x.date))
    .flatMap((x) => [
      Math.floor(H.mins(x.start) / 60),
      Math.ceil(H.mins(x.end) / 60) - 1,
    ]);
  const first = Math.min(
      ...marks,
      ...shiftTimes,
      Math.floor(H.mins(isOpen.open) / 60),
    ),
    last = Math.max(
      first,
      ...marks,
      ...shiftTimes,
      Math.ceil(H.mins(isOpen.close) / 60) - 1,
    );
  const labels = hourly
    ? Array.from({ length: last - first + 1 }, (_, i) => first + i)
    : [0, 1, 2, 3, 4, 5, 6];
  function meanSales(d) {
    const list = records.filter((r) => H.weekday(r.date) === d);
    return list.length
      ? list.reduce((n, r) => n + r.amount, 0) /
          new Set(list.map((r) => r.date)).size
      : null;
  }
  const values = labels.map((k) =>
    hourly ? (pattern.hours.get(w + "-" + k)?.amount ?? null) : meanSales(k),
  );
  const relevant = dates.flatMap((d) => {
    const t = midnight(d);
    return all
      .filter((s) => span(s)[0] < t + 1440 && span(s)[1] > t)
      .map((s) => ({ t, s }));
  });
  const changes = hourly
    ? [
        ...new Set(
          [
            first * 60,
            (last + 1) * 60,
            ...labels.map((h) => h * 60),
            ...relevant.flatMap(({ t, s }) =>
              ranges(s)
                .flat()
                .map((n) => n - t),
            ),
          ].filter((n) => n >= first * 60 && n <= (last + 1) * 60),
        ),
      ].sort((a, b) => a - b)
    : labels;
  const staff = changes.map((k) =>
    hourly
      ? relevant.reduce((n, { s, t }) => n + Number(onDuty(s, t + k)), 0) /
        Math.max(1, dates.length)
      : days(month)
          .filter((d) => H.weekday(d) === k)
          .reduce(
            (n, d) =>
              n +
              all.reduce(
                (v, s) => v + paidMinutes(s, [midnight(d), midnight(d) + 1440]),
                0,
              ) /
                60,
            0,
          ) / days(month).filter((d) => H.weekday(d) === k).length,
  );
  const L = 62,
    R = 678,
    T = 22,
    B = 164,
    n = labels.length,
    sw = (R - L) / n,
    maxSale = Math.max(1, ...values.map((x) => x || 0)),
    maxStaff = Math.max(1, Math.ceil(Math.max(...staff))),
    y = (v, max) => B - ((B - T) * v) / max;
  const path = changes
    .map((k, i) => {
      const x = hourly ? L + ((k - first * 60) / 60) * sw : L + (i + 0.5) * sw,
        yy = y(staff[i], maxStaff);
      return i === 0
        ? "M" + x + " " + yy
        : hourly
          ? "H" + x + "V" + yy
          : "L" + x + " " + yy;
    })
    .join(" ");
  return (
    <Panel
      title="매출과 인력 배치"
      action={
        <Tabs
          label="매출 분석 단위"
          value={mode}
          onChange={setMode}
          options={[
            ["hour", "시간대별"],
            ["day", "요일별"],
          ]}
        />
      }
    >
      <div className="report-tools">
        <p>
          {reference} 매출 평균 · {month} 예정 배치
        </p>
        {hourly && (
          <div className="actions">
            <select
              className="select"
              aria-label="분석 요일"
              value={w}
              onChange={(e) => {
                setChosen("");
                setWeekday(+e.target.value);
              }}
            >
              {H.DAY.map((v, i) => (
                <option key={v} value={i}>
                  {v}요일 평균
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="분석 날짜"
              className="input"
              value={selected}
              min={month + "-01"}
              max={month + "-" + H.monthDays(month)}
              onChange={(e) => setChosen(e.target.value)}
            />
          </div>
        )}
      </div>
      <div className="chart-units">
        <b>평균 매출 (원)</b>
        <b>{hourly ? "동시 근무 (명)" : "평균 유급 근무 (시간)"}</b>
      </div>
      <svg
        className="analysis-chart"
        viewBox="0 0 730 198"
        role="img"
        aria-label="매출 막대와 예정 배치 선 그래프"
      >
        {[0, 0.5, 1].map((r) => (
          <g key={r}>
            <line x1={L} x2={R} y1={y(r, 1)} y2={y(r, 1)} stroke="#e6e5ef" />
            <text x={L - 5} y={y(r, 1) + 4} textAnchor="end">
              {Math.round(maxSale * r).toLocaleString()}
            </text>
            <text x={R + 7} y={y(r, 1) + 4}>
              {Math.round(maxStaff * r * 10) / 10}
            </text>
          </g>
        ))}
        {labels.map((k, i) => {
          const v = values[i],
            band = hourly ? pattern.hours.get(w + "-" + k)?.band : null;
          return (
            <g key={k}>
              <title>
                {hourly ? k + "시" : H.DAY[k] + "요일"} ·{" "}
                {v == null ? "매출 자료 없음" : won(v)}{" "}
                {band != null ? bandNames[band] : ""}
              </title>
              {v != null && (
                <rect
                  x={L + (i + 0.19) * sw}
                  y={y(v, maxSale)}
                  width={sw * 0.62}
                  height={B - y(v, maxSale)}
                  rx="4"
                  fill={band === 2 ? "#7962c9" : "#c6b8ec"}
                />
              )}
              <text x={L + (i + 0.5) * sw} y="184" textAnchor="middle">
                {hourly ? k + "시" : H.DAY[k]}
              </text>
            </g>
          );
        })}
        {roster && (
          <path d={path} fill="none" stroke="#198576" strokeWidth="3" />
        )}
      </svg>
      <div className="legend">
        <span>● {reference} 매출</span>
        <span>
          ━ {roster ? selected || month : "근무표 미생성"}{" "}
          {hourly ? "동시 인원" : "유급 시간"}
        </span>
      </div>
      {values.every((x) => x == null) && (
        <p>선택한 기준의 매출 자료가 없습니다.</p>
      )}
    </Panel>
  );
}
