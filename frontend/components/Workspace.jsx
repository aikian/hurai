"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import H from "../domain/model";
import { gapsForMonth } from "../domain/coverage";
import { Button, Badge, Panel, Dialog, offsetMonth } from "./ui";
import Schedule from "./Schedule";
import MonthlyPlan from "./MonthlyPlan";
import Dashboard from "./Dashboard";
import Absence from "./Absence";
import { People, StoreForm } from "./People";
import ImportPanel from "./ImportPanel";
import Backup from "./Backup";

const menu = [
  [
    "home",
    "운영 현황",
    "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  ],
  ["schedule", "근무표", "M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4"],
  [
    "employees",
    "직원",
    "M15 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M13 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0 M16 4a4 4 0 0 1 0 7 M17 15a4 4 0 0 1 4 4v2",
  ],
  ["settings", "매장 설정", "M3 7h6m4 0h8 M3 17h10m4 0h4 M9 4v6 M15 14v6"],
];
const getPage = () =>
  menu.find(([key]) => key === location.hash.slice(1))?.[0] || "home";
export default function Workspace() {
  const [state, setState] = useState(null),
    [page, setPage] = useState("home"),
    [notice, setNotice] = useState(null),
    [day, setDay] = useState(""),
    [view, setView] = useState("week"),
    [absence, setAbsence] = useState(null),
    [target, setTarget] = useState(null),
    [reveal, setReveal] = useState(0),
    [reset, setReset] = useState(false);
  const month = day.slice(0, 7);
  useEffect(() => {
    function read() {
      try {
        setState(H.load());
      } catch {
        setNotice({
          error: true,
          text: "이 브라우저에서 저장 공간을 열 수 없습니다.",
        });
      }
    }
    function sync(ev) {
      if (ev.key === H.KEY) read();
    }
    function route() {
      setPage(getPage());
    }
    const frame = requestAnimationFrame(() => {
      read();
      setDay(H.today());
      route();
    });
    window.addEventListener("hashchange", route);
    window.addEventListener("storage", sync);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", route);
      window.removeEventListener("storage", sync);
    };
  }, []);
  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  function navigate(to) {
    location.hash = to;
    setPage(to);
    window.scrollTo(0, 0);
  }
  function update(edit, action) {
    try {
      const stored = localStorage.getItem(H.KEY);
      if (stored && stored !== JSON.stringify(state)) {
        setState(H.load());
        throw Error(
          "다른 탭의 변경 사항을 불러왔습니다. 확인 후 다시 저장하세요.",
        );
      }
      const next = structuredClone(state);
      edit(next);
      next.history.push({ at: new Date().toISOString(), action });
      H.save(next);
      setState(next);
      setNotice({ text: action + " 완료" });
      return true;
    } catch (err) {
      setNotice({
        text:
          err.name === "QuotaExceededError"
            ? "브라우저의 저장 공간이 부족합니다."
            : err.message,
        error: true,
      });
      return false;
    }
  }
  const gaps = useMemo(
    () => (state && month ? gapsForMonth(state, month) : []),
    [state, month],
  );
  const selectMonth = (m) => setDay(m + "-01");
  function generate(requested) {
    if (typeof requested === "string") {
      setTarget(requested);
      return;
    }
    setTarget(
      H.schedule(state, month).status === "none"
        ? month
        : offsetMonth(month, 1),
    );
  }
  function startReal() {
    if (
      update((s) => {
        localStorage.setItem(
          H.KEY + "-backup-" + Date.now(),
          JSON.stringify(s),
        );
        for (const key of Object.keys(s)) delete s[key];
        Object.assign(s, H.base(false));
      }, "실제 매장 전환")
    )
      setReset(false);
  }
  const title = menu.find((x) => x[0] === page)?.[1],
    section = page === "home" || page === "schedule";
  return (
    <div className="workbench">
      <aside className="rail">
        <Link className="brand" href="/">
          <i>h</i>HURAI
        </Link>
        <div className="store">
          <small>운영 매장</small>
          <strong>{state?.store.name || "불러오는 중"}</strong>
        </div>
        <nav aria-label="주 메뉴">
          {menu.map(([key, label, icon]) => (
            <a
              aria-current={page === key ? "page" : undefined}
              key={key}
              href={"#" + key}
            >
              <span aria-hidden>
                <svg
                  viewBox="0 0 24 24"
                  width="19"
                  height="19"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                >
                  <path d={icon} />
                </svg>
              </span>
              {label}
            </a>
          ))}
        </nav>
        <div className="rail-end">
          <a href={(process.env.NEXT_PUBLIC_BASE_PATH || "") + "/weekly/"}>
            주간 최적화 ↗
          </a>
          <Link href="/design-system">디자인 시스템 ↗</Link>
        </div>
      </aside>
      <div className="desk">
        <header className="topbar">
          <span>
            매장 운영 <b>/</b> <strong>{title}</strong>
          </span>
          {state && (
            <Badge tone={state.demo ? "brand" : "good"}>
              {state.demo ? "예시 매장" : "실제 매장"}
            </Badge>
          )}
        </header>
        <main className="content">
          <div className="page-title">
            <div>
              <h1>
                {page === "home" && day
                  ? +month.slice(5) + "월 운영 현황"
                  : title}
              </h1>
              <p>
                {
                  {
                    home: "매출과 근무 배치를 함께 확인하세요.",
                    schedule: "직원별 근무 일정과 배치 공백을 관리합니다.",
                    employees: "업무 역량과 근무 가능한 시간을 관리합니다.",
                    settings: "운영 조건과 분석에 사용할 데이터를 관리합니다.",
                  }[page]
                }
              </p>
            </div>
            {state && section && (
              <div className="month-switch">
                <Button
                  aria-label="이전 달"
                  variant="quiet"
                  onClick={() => selectMonth(offsetMonth(month, -1))}
                >
                  ‹
                </Button>
                <b>{month.replace("-", "년 ")}월</b>
                <Button
                  aria-label="다음 달"
                  variant="quiet"
                  onClick={() => selectMonth(offsetMonth(month, 1))}
                >
                  ›
                </Button>
              </div>
            )}
          </div>
          {state && day ? (
            <>
              {page === "home" && state.demo && (state.demoEdition || 0) < 4 && (
                <div className="dashboard-command">
                  <span>
                    시간별 매출, 직원 13명, 결원 대응 사례가 담긴 새 예시 매장을 체험할 수
                    있습니다.
                  </span>
                  <Button
                    onClick={() =>
                      update((s) => {
                        localStorage.setItem(
                          H.KEY + "-before-demo",
                          JSON.stringify(s),
                        );
                        for (const k of Object.keys(s)) delete s[k];
                        Object.assign(s, H.demo(), { demoRestore: true });
                      }, "새 예시 열기")
                    }
                  >
                    새 예시 체험
                  </Button>
                </div>
              )}
              {page === "home" && (
                <Dashboard
                  {...{
                    state,
                    update,
                    month,
                    gaps,
                    navigate,
                    generate,
                    openAbsence: setAbsence,
                  }}
                />
              )}
              {page === "schedule" && (
                <Schedule
                  {...{
                    state,
                    update,
                    month,
                    day,
                    view,
                    setView,
                    selectDay: setDay,
                    reveal,
                    openAbsence: setAbsence,
                    generate,
                    gaps,
                  }}
                />
              )}
              {page === "employees" && <People {...{ state, update }} />}
              {page === "settings" && (
                <div className="settings-layout">
                  <StoreForm
                    key={JSON.stringify(state.store)}
                    {...{ state, update }}
                  />
                  <div>
                    <ImportPanel
                      kind="sales"
                      {...{ state, update }}
                      onDone={(m) => {
                        selectMonth(m);
                        navigate("home");
                      }}
                    />
                    <ImportPanel
                      kind="roster"
                      {...{ state, update }}
                      onDone={(m) => {
                        selectMonth(m);
                        navigate("schedule");
                      }}
                    />
                    <Panel title="데이터 보관">
                      <p>
                        현재 브라우저에 저장합니다. 예시 매장의 입력값은 실제
                        매장으로 전환할 때 별도로 백업합니다.
                      </p>
                      {state.demo && (
                        <div className="actions">
                          <Button
                            onClick={() =>
                              update((s) => {
                                localStorage.setItem(
                                  H.KEY + "-before-demo",
                                  JSON.stringify(s),
                                );
                                for (const k of Object.keys(s)) delete s[k];
                                Object.assign(s, H.demo(), {
                                  demoRestore: true,
                                });
                              }, "예시 데이터 다시 채우기")
                            }
                          >
                            예시 데이터 다시 채우기
                          </Button>
                          <Button onClick={() => setReset(true)}>
                            빈 매장으로 시작
                          </Button>
                        </div>
                      )}
                      {state.demoRestore && (
                        <Button
                          onClick={() =>
                            update((s) => {
                              const saved = localStorage.getItem(
                                H.KEY + "-before-demo",
                              );
                              if (!saved)
                                throw Error("보관된 예시를 찾지 못했습니다.");
                              for (const k of Object.keys(s)) delete s[k];
                              Object.assign(s, JSON.parse(saved));
                            }, "이전 예시 복원")
                          }
                        >
                          이전 예시 복원
                        </Button>
                      )}
                      <Backup {...{ state, update }} />
                    </Panel>
                  </div>
                </div>
              )}
            </>
          ) : (
            <p role="status">매장 데이터를 불러오는 중입니다.</p>
          )}
        </main>
      </div>
      {absence && (
        <Absence
          {...{ state, update }}
          initial={absence === "new" ? null : absence}
          close={() => setAbsence(null)}
        />
      )}
      {target && (
        <MonthlyPlan
          month={target}
          configure={(page) => {
            setTarget(null);
            navigate(page);
          }}
          {...{ state, update }}
          close={() => setTarget(null)}
          applied={() => {
            setDay(
              target === H.today().slice(0, 7) ? H.today() : target + "-01",
            );
            setView("week");
            setReveal((n) => n + 1);
            setTarget(null);
            navigate("schedule");
          }}
        />
      )}
      {reset && (
        <Dialog title="빈 매장으로 시작" close={() => setReset(false)}>
          <p>현재 예시 매장을 브라우저에 백업한 뒤 새 매장을 엽니다.</p>
          <footer>
            <Button variant="primary" onClick={startReal}>
              실제 매장으로 전환
            </Button>
          </footer>
        </Dialog>
      )}
      {notice && <Notice notice={notice} dismiss={() => setNotice(null)} />}
    </div>
  );
}
// Native dialogs occupy the browser top layer. Announcements must remain visible inside them.
function Notice({ notice, dismiss }) {
  const host = document.querySelector("dialog[open] .modal-box");
  const node = (
    <div
      className={
        "notice alert " + (notice.error ? "alert-error" : "alert-success")
      }
      role={notice.error ? "alert" : "status"}
    >
      {notice.text}
      <button aria-label="알림 닫기" onClick={dismiss}>
        ×
      </button>
    </div>
  );
  return host?.isConnected ? createPortal(node, host) : node;
}
import { createPortal } from "react-dom";
