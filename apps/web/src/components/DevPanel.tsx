import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Banner } from './ui';
import { getScenario, setScenario, type ListState } from '../mock/scenario';

/** 목업 모드 전용: 빈 상태·오류·작업 실패 시나리오와 시험 반례(R04·S05·R06·T05·S07·S03)를 켠다. */
export default function DevPanel({ bidId }: { bidId?: string }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [sc, setSc] = useState(getScenario());
  const [msg, setMsg] = useState('');
  const upd = (p: Partial<typeof sc>) => { setScenario(p); setSc(getScenario()); void qc.invalidateQueries(); };
  const counter = async (k: string) => {
    const [{ applyCounterexample }, { getDB, save }] = await Promise.all([import('../mock/jobs'), import('../mock/db')]);
    const b = bidId ? getDB().bids[bidId] : Object.values(getDB().bids)[0];
    if (!b) { setMsg('먼저 입찰(예시자료로 시작)을 만드세요'); return; }
    setMsg(applyCounterexample(b, k as never)); save(); void qc.invalidateQueries();
  };
  const reset = async () => { const { resetDB } = await import('../mock/db'); resetDB(); sessionStorage.clear(); localStorage.removeItem('jm-last-route'); nav('/'); location.reload(); };
  return (
    <div className="col">
      <Banner tone="info">목업 모드에서만 보입니다. 화면의 네 가지 상태와 시험 반례를 재현합니다.</Banner>
      <h3>화면 상태 시나리오</h3>
      <div className="row">
        <label className="row">목록 상태 <select aria-label="목록 상태" value={sc.list} onChange={(e) => upd({ list: e.target.value as ListState })} style={{ width: 160 }}>
          <option value="normal">정상</option><option value="empty">빈 상태</option><option value="loading">불러오는 중</option><option value="error">오류</option></select></label>
        <label className="row"><input type="checkbox" className="toggle" checked={sc.jobFail} onChange={(e) => upd({ jobFail: e.target.checked })} /> AI 작업 실패</label>
        <label className="row"><input type="checkbox" className="toggle" checked={sc.partialExtract} onChange={(e) => upd({ partialExtract: e.target.checked })} /> 자료 부분 추출</label>
      </div>
      <h3 className="mt1">시험 반례 {bidId ? '(현재 입찰에 적용)' : '(첫 입찰에 적용)'}</h3>
      <div className="row">
        {[['FILL_ALL', '모든 단계 한 번에 채우기'], ['R04', 'R04 요구 누락'], ['S05', 'S05 테마 누락'], ['R06', 'R06 신규사업 구조'], ['T05', 'T05 인력·정액 경계'], ['S07', 'S07 채점 불안정'], ['S03', 'S03 자격 카드 미확인']].map(([k, l]) => <button key={k} className="btn sm" onClick={() => void counter(k)}>{l}</button>)}
      </div>
      {msg && <div className="ok-text" role="status">{msg}</div>}
      <h3 className="mt1">초기화</h3>
      <div><button className="btn danger sm" onClick={() => void reset()}>목업 데이터 모두 지우기</button></div>
    </div>
  );
}
