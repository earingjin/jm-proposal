import { type ReactNode, useState } from 'react';
import type { Decision, DecisionKind, DecisionRequest, DecisionResult, DecisionState } from '@jm/shared';
import { api, ApiError } from '../api/client';
import { useGet, useMutate } from '../api/hooks';
import { Chip, Field, fmtTime } from './ui';

const RESULT_TONE: Record<DecisionResult, 'success' | 'warning' | 'error'> = { 승인: 'success', 보류: 'warning', 반려: 'error' };
export const KIND_TITLE: Record<DecisionKind, string> = { G1: 'G1 입찰 참여', G2: 'G2 회사 근거 사용', G3: 'G3 승부 테마', G4: 'G4 신규사업·예산', G5: 'G5 제출·발표' };

export function currentOf(s: DecisionState | undefined, kind: DecisionKind, sub?: '제출' | '발표'): Decision | undefined {
  if (!s) return undefined;
  if (kind === 'G5') return sub === '발표' ? s.g5.present : s.g5.submit;
  return s.current[kind];
}

/** G1~G5 결정 입력 공통 컴포넌트 (PRD FE-16): 결과·결정자·이유 필수, 재확인 필요 표시, 이력 보존 */
export function DecisionPanel({ bidId, kind, sub, disabledReason, children, beforeContent, locked }: {
  bidId: string; kind: DecisionKind; sub?: '제출' | '발표'; disabledReason?: string | null; children?: ReactNode; beforeContent?: () => string | undefined; locked?: boolean;
}) {
  const st = useGet<DecisionState>(`/bids/${bidId}/decisions`);
  const cur = currentOf(st.data, kind, sub);
  const recheck = st.data?.recheck.includes(kind);
  const [result, setResult] = useState<DecisionResult>('승인');
  const [decider, setDecider] = useState('');
  const [reason, setReason] = useState('');
  const [cost, setCost] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  const save = useMutate((r: DecisionRequest) => api.post(`/bids/${bidId}/decisions`, r), () => { setReason(''); setErr(null); });
  const submit = () => { setErr(null); save.mutate({ kind, sub, result, decider, reason, costConfirmed: cost, content: beforeContent?.() }, { onError: (e) => setErr(e) }); };
  const f = err?.fields ?? {};
  return (
    <section className="card" aria-label={`${KIND_TITLE[kind]} 결정`}>
      <div className="card-h">
        <h3>{KIND_TITLE[kind]}{sub ? ` — ${sub} 승인` : ''}</h3>
        {cur ? <Chip tone={RESULT_TONE[cur.result]}>{cur.result}</Chip> : <Chip tone="neutral">미결정</Chip>}
        {recheck && <Chip tone="warning">⚠ 재확인 필요</Chip>}
        {cur && <span className="muted small">{cur.decider} · {fmtTime(cur.decidedAt)} · {cur.targetVersion}</span>}
      </div>
      {cur && <div className="small mb1">이유: {cur.reason}</div>}
      {recheck && <div className="banner warning small">결정 이후 관련 내용이 바뀌었습니다. 이 결정만 다시 확인해 주세요. 다른 결정은 그대로 유지됩니다.</div>}
      {children}
      <div className="grid3 mt1">
        <Field label="결과"><select value={result} onChange={(e) => setResult(e.target.value as DecisionResult)}><option>승인</option><option>보류</option><option>반려</option></select></Field>
        <Field label="결정자" error={f.decider}><input type="text" value={decider} onChange={(e) => setDecider(e.target.value)} placeholder="이름·직책" /></Field>
        <Field label="이유" error={f.reason}><input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="결정 이유" /></Field>
      </div>
      {kind === 'G4' && <label className="row mt1"><input type="checkbox" checked={cost} onChange={(e) => setCost(e.target.checked)} /> <span>실제 원가·투입 확약 확인</span>{f.costConfirmed && <span className="err-text">{f.costConfirmed}</span>}</label>}
      <div className="row mt1">
        <button className="btn primary" disabled={!!disabledReason || locked || save.isPending} onClick={submit}>{cur ? '결정 변경(이력에 쌓임)' : '결정 저장'}</button>
        {disabledReason && <span className="muted small">{disabledReason}</span>}
        {err && !Object.keys(f).length && <span className="err-text" role="alert">{err.message}</span>}
      </div>
      <p className="disclaimer mt1 small">사내 공식 결재를 대신하지 않습니다. 이 기록은 제안 작업의 결정 이력입니다.</p>
    </section>
  );
}
