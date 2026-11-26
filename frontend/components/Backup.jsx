"use client";
import { useEffect, useState } from "react";
import { createApiClient } from "../lib/api";
import { Button } from "./ui";
export default function Backup({ state, update }) {
  const [client, setClient] = useState(null),
    [revision, setRevision] = useState(null),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const url =
      process.env.NEXT_PUBLIC_API_BASE_URL ||
      (location.port === "8080" ? "http://127.0.0.1:8080/api/" : "");
    if (!url || new URL(url, location.origin).origin !== location.origin)
      return;
    const c = createApiClient({ baseUrl: new URL(url, location.origin).href });
    c.get("workspace-v2")
      .then((r) => {
        if (typeof r?.revision === "number") {
          setClient(c);
          setRevision(r.revision);
        }
      })
      .catch(() => {});
  }, []);
  async function work(restore) {
    setBusy(true);
    try {
      if (restore) {
        const r = await client.get("workspace-v2");
        if (!r.state) throw Error("서버에 백업이 없습니다.");
        if (
          !update((s) => {
            for (const key of Object.keys(s)) delete s[key];
            Object.assign(s, r.state);
          }, "서버 백업 복원")
        )
          return;
        setRevision(r.revision);
      } else {
        const r = await client.request("workspace-v2", {
          method: revision ? "PUT" : "POST",
          headers: { "X-Hurai-Client": "workspace" },
          body: { revision, state },
        });
        setRevision(r.revision);
      }
      setMsg(
        restore ? "서버 백업을 복원했습니다." : "서버 백업을 저장했습니다.",
      );
    } catch (e) {
      setMsg(
        e.status === 409
          ? "백업 버전이 변경되었습니다. 최신 백업을 확인하세요."
          : "백업 작업을 완료하지 못했습니다.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    client && (
      <div className="backup">
        <div className="actions">
          <Button disabled={busy} onClick={() => work(false)}>
            서버에 백업
          </Button>
          <Button
            disabled={busy || !revision}
            onClick={() => {
              if (confirm("현재 데이터를 서버 백업으로 교체할까요?"))
                work(true);
            }}
          >
            백업 복원
          </Button>
        </div>
        <p role="status">{msg}</p>
      </div>
    )
  );
}
