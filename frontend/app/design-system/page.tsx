import Link from "next/link";
import { Panel, Button, Badge, Field } from "../../components/ui";
export default function Page() {
  return (
    <main className="content system">
      <Link href="/">← 운영 현황</Link>
      <h1>HURAI 디자인 시스템</h1>
      <p>운영 화면에서 사용하는 DaisyUI 컴포넌트와 표시 기준입니다.</p>
      <Panel title="버튼">
        <div className="actions">
          <Button variant="primary">근무 저장</Button>
          <Button>CSV 다운로드</Button>
          <Button variant="quiet">닫기</Button>
          <Button disabled>대체 배치</Button>
        </div>
        <p>
          주요 작업에는 강조 버튼을 쓰고, 직원의 수락이 필요한 작업은 확인
          전까지 비활성화합니다.
        </p>
      </Panel>
      <Panel title="상태 표시">
        <div className="actions">
          <Badge tone="brand">초안</Badge>
          <Badge tone="good">확정</Badge>
          <Badge tone="warn">대체 필요</Badge>
          <Badge>조건 확인</Badge>
        </div>
      </Panel>
      <Panel title="입력">
        <div className="field-grid">
          <Field label="근무 시작">
            <input className="input" type="time" defaultValue="11:00" />
          </Field>
          <Field label="담당 업무">
            <select className="select">
              <option>홀 서빙</option>
              <option>주방</option>
            </select>
          </Field>
        </div>
      </Panel>
      <Panel title="검증 안내">
        <div role="status" className="alert alert-warning">
          기존 근무와 시간이 겹칩니다. 시작·종료 시간을 확인하세요.
        </div>
      </Panel>
    </main>
  );
}
