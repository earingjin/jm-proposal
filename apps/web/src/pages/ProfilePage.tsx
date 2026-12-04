import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { isStale } from '@jm/shared';
import type { BusinessArea, CapabilityCard, CardStatus, CardType, CardUsage, CardUsageRef } from '@jm/shared';
import { api, ApiError } from '../api/client';
import { useGet, useMutate } from '../api/hooks';
import { Async, Banner, CardStatusChip, Chip, Field, Modal, SourceBadge } from '../components/ui';
import { CardView } from '../components/refs';

const TYPES: CardType[] = ['수행실적', '인프라', '인력', '프로그램', '인증', '네트워크', '성과', '연구'];
const USAGES: CardUsage[] = ['적격·계량', '일반 경험', '참고'];
type Detail = CapabilityCard & { usages: CardUsageRef[] };
type ExtraField = { key: keyof CapabilityCard; label: string; required?: boolean; type?: 'select'; options?: string[] };
// 유형마다 필수 필드가 다르다 (PRD FE-04)
const TYPE_FIELDS: Record<CardType, ExtraField[]> = {
  수행실적: [{ key: 'numbers', label: '금액·성과 수치', required: true }],
  인프라: [{ key: 'numbers', label: '지사·센터 수', required: true }],
  인력: [{ key: 'numbers', label: '직무·인원', required: true }],
  프로그램: [{ key: 'programState', label: '운영 상태', required: true, type: 'select', options: ['정식', '시범', '개발 중'] }],
  인증: [{ key: 'numbers', label: '기관·유효기간', required: true }],
  네트워크: [{ key: 'numbers', label: '협력 범위(문서 유무 포함)', required: true }],
  성과: [{ key: 'numbers', label: '지표: 값(산식·기간)', required: true }],
  연구: [{ key: 'numbers', label: '자체 연구·조사 결과 요약' }],
};

function CardForm({ initial, onClose, areas }: { initial?: Detail; onClose: () => void; areas: BusinessArea[] }) {
  const edit = !!initial;
  const [v, setV] = useState<Record<string, string | boolean>>({
    type: initial?.type ?? '수행실적', areaId: initial?.areaId ?? 'AR-6', claim: initial?.claim ?? '', entity: initial?.entity ?? 'JM', entityName: initial?.entityName ?? '', asOf: initial?.asOf ?? '',
    numbers: initial?.numbers ?? '', programState: initial?.programState ?? '', evidenceLoc: initial?.evidenceLoc ?? '', usage: initial?.usage ?? '일반 경험', externalAiAllowed: initial?.externalAiAllowed ?? true,
  });
  const [err, setErr] = useState<ApiError | null>(null);
  const [local, setLocal] = useState<Record<string, string>>({});
  const save = useMutate((b: Record<string, unknown>) => (edit ? api.patch(`/profile/cards/${initial!.id}`, b) : api.post('/profile/cards', b)), onClose);
  const set = (k: string, x: string | boolean) => setV({ ...v, [k]: x });
  const extras = TYPE_FIELDS[v.type as CardType];
  const fe = { ...(err?.fields ?? {}), ...local };
  const submit = () => {
    const miss: Record<string, string> = {};
    for (const f of extras) if (f.required && !String(v[f.key as string] ?? '').trim()) miss[f.key as string] = `${f.label}을(를) 입력하세요`;
    setLocal(miss); if (Object.keys(miss).length) return;
    setErr(null); save.mutate({ ...v, ...(v.entity === 'JM' ? { entityName: undefined } : {}) }, { onError: setErr });
  };
  return (
    <Modal title={edit ? `카드 수정 — ${initial!.id}` : '역량 카드 추가'} onClose={onClose} wide>
      {!edit && <Banner tone="info">새 카드는 상태 선택 없이 항상 <strong>미확인</strong>으로 저장됩니다. 확인됨은 확인자·확인일·증빙을 넣어 사람이 바꿉니다.</Banner>}
      <div className="grid2">
        <Field label="유형"><select value={v.type as string} onChange={(e) => set('type', e.target.value)} disabled={edit}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label="사업영역" error={fe.areaId}><select value={v.areaId as string} onChange={(e) => set('areaId', e.target.value)}>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        <div style={{ gridColumn: '1 / -1' }}><Field label="주장 문장" error={fe.claim}><textarea rows={2} value={v.claim as string} onChange={(e) => set('claim', e.target.value)} /></Field></div>
        <Field label="수행 법인"><select value={v.entity as string} onChange={(e) => set('entity', e.target.value)}><option>JM</option><option>관계사</option></select></Field>
        {v.entity === '관계사' && <Field label="관계사 이름" error={fe.entityName}><input type="text" value={v.entityName as string} onChange={(e) => set('entityName', e.target.value)} /></Field>}
        <Field label="기간·기준일 (YYYY-MM)" error={fe.asOf}><input type="month" value={v.asOf as string} onChange={(e) => set('asOf', e.target.value)} /></Field>
        {extras.map((f) => (
          <Field key={f.key} label={`${f.label}${f.required ? ' (필수)' : ''}`} error={fe[f.key as string]}>
            {f.type === 'select' ? <select value={v[f.key as string] as string} onChange={(e) => set(f.key as string, e.target.value)}><option value="">선택…</option>{f.options!.map((o) => <option key={o}>{o}</option>)}</select>
              : <input type="text" value={v[f.key as string] as string} onChange={(e) => set(f.key as string, e.target.value)} />}
          </Field>
        ))}
        <Field label="증빙 위치"><input type="text" value={v.evidenceLoc as string} onChange={(e) => set('evidenceLoc', e.target.value)} placeholder="파일·쪽·문서명" /></Field>
        <Field label="용도"><select value={v.usage as string} onChange={(e) => set('usage', e.target.value)}>{USAGES.map((u) => <option key={u}>{u}</option>)}</select></Field>
        <label className="row"><input type="checkbox" className="toggle" checked={v.externalAiAllowed as boolean} onChange={(e) => set('externalAiAllowed', e.target.checked)} /> 외부 AI 사용 가능</label>
      </div>
      {err && !Object.keys(err.fields).length && <div className="err-text mt1" role="alert">{err.message}</div>}
      <div className="row mt2"><button className="btn primary" onClick={submit} disabled={save.isPending}>저장</button><button className="btn" onClick={onClose}>취소</button></div>
    </Modal>
  );
}

function CardDetail({ id, areas, onClose }: { id: string; areas: BusinessArea[]; onClose: () => void }) {
  const q = useGet<Detail>(`/profile/cards/${id}`);
  const [status, setStatus] = useState<CardStatus | ''>('');
  const [by, setBy] = useState(''); const [at, setAt] = useState(''); const [ev, setEv] = useState('');
  const [err, setErr] = useState<ApiError | null>(null);
  const [editing, setEditing] = useState(false);
  const [delMsg, setDelMsg] = useState('');
  const chg = useMutate((b: { status: CardStatus; confirmedBy?: string; confirmedAt?: string; evidenceLoc?: string }) => api.post(`/profile/cards/${id}/status`, b), () => { setErr(null); setStatus(''); });
  const del = useMutate(() => api.del(`/profile/cards/${id}`), onClose);
  const c = q.data;
  const fe = err?.fields ?? {};
  return (
    <Modal title="역량 카드 상세" onClose={onClose} wide>
      {!c ? <div className="state-box">불러오는 중…</div> : (
        <>
          <CardView c={c} />
          <section className="card mt2">
            <h3 className="mb1">상태 변경</h3>
            <div className="grid3">
              <Field label="상태"><select aria-label="상태 선택" value={status} onChange={(e) => setStatus(e.target.value as CardStatus)}><option value="">선택…</option><option value="confirmed">확인됨</option><option value="unconfirmed">미확인</option><option value="banned">사용 금지</option></select></Field>
              {status === 'confirmed' && <>
                <Field label="확인자" error={fe.confirmedBy}><input type="text" value={by} onChange={(e) => setBy(e.target.value)} /></Field>
                <Field label="확인일" error={fe.confirmedAt}><input type="date" value={at} onChange={(e) => setAt(e.target.value)} /></Field>
                <Field label="증빙 위치" error={fe.evidenceLoc}><input type="text" value={ev} onChange={(e) => setEv(e.target.value)} placeholder={c.evidenceLoc || '파일·쪽'} /></Field>
              </>}
            </div>
            {err && !Object.keys(fe).length && <div className="err-text" role="alert">{err.message}</div>}
            {err && Object.keys(fe).length > 0 && <div className="err-text" role="alert">{err.message}</div>}
            <div className="row mt1"><button className="btn primary" disabled={!status} onClick={() => { setErr(null); chg.mutate({ status: status as CardStatus, confirmedBy: by, confirmedAt: at, evidenceLoc: ev || undefined }, { onError: setErr }); }}>상태 저장</button><span className="muted small">AI는 상태를 바꿀 수 없고 사람만 바꿉니다.</span></div>
          </section>
          <div className="row mt2">
            <button className="btn" onClick={() => setEditing(true)}>수정</button>
            <button className="btn danger" onClick={() => del.mutate(undefined, { onError: (e) => setDelMsg(e.message) })}>삭제</button>
            {delMsg && <span className="err-text" role="alert">{delMsg}</span>}
          </div>
          {editing && <CardForm initial={c} areas={areas} onClose={() => setEditing(false)} />}
        </>
      )}
    </Modal>
  );
}

export default function ProfilePage() {
  const [sp] = useSearchParams();
  const focus = (sp.get('focus') ?? '').split(',').filter(Boolean); const from = sp.get('from');
  const [f, setF] = useState({ type: '', area: '', status: '', usage: '', entity: '' });
  const qs = Object.entries(f).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const areasQ = useGet<BusinessArea[]>('/profile/areas');
  const cardsQ = useGet<CapabilityCard[]>(`/profile/cards${qs ? `?${qs}` : ''}`);
  const conflicts = useGet<{ key: string; cardIds: string[]; values: string[] }[]>('/profile/conflicts');
  const [tab, setTab] = useState<'cards' | 'areas'>('cards');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const areas = areasQ.data ?? [];
  const conflictIds = new Set((conflicts.data ?? []).flatMap((c) => c.cardIds));
  const sel = (k: keyof typeof f, label: string, opts: [string, string][]) => <label className="row small">{label}<select aria-label={`${label} 필터`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} style={{ width: 130 }}><option value="">전체</option>{opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;
  return (
    <>
      <div className="page-title"><h1>역량 프로파일</h1><span className="muted small">입찰과 무관하게 상시 관리하는 회사 지식 · 사업영역 6개 아래에 역량 카드를 붙입니다</span><button className="btn primary right" onClick={() => setAdding(true)}>카드 추가</button></div>
      <div className="tabs" role="tablist"><button role="tab" className={tab === 'cards' ? 'active' : ''} onClick={() => setTab('cards')}>역량 카드</button><button role="tab" className={tab === 'areas' ? 'active' : ''} onClick={() => setTab('areas')}>사업영역 체계</button></div>

      {tab === 'areas' && <Async q={areasQ}>{(list) => (
        <div className="grid2">{list.map((a) => <section key={a.id} className="card"><div className="card-h"><h3>{a.name}</h3><SourceBadge source="sample" /></div><ul className="small" style={{ margin: 0 }}>{a.details.map((d) => <li key={d}>{d}</li>)}</ul><div className="small muted mt1">대응 RFP: {a.rfpTypes}</div><div className="small mt1">카드 {(cardsQ.data ?? []).filter((c) => c.areaId === a.id).length}건(현재 필터 기준)</div></section>)}</div>
      )}</Async>}

      {tab === 'cards' && <>
        {(focus.length > 0 || from) && (
          <Banner tone="info">
            <div className="row">
              {from && <Link className="btn sm" to={`/bids/${from}/fit`}>← 입찰로 돌아가기</Link>}
              {focus.length > 0 && <strong>이 입찰의 자격 판단에 쓰인 미확인 카드 {focus.length}건</strong>}
            </div>
            {focus.map((id) => { const c = (cardsQ.data ?? []).find((x) => x.id === id); return <div key={id} className="row mt1"><strong>{id}</strong><span>{c ? c.claim : '(필터에 가려져 목록에 없습니다)'}</span><button className="btn sm primary" onClick={() => setOpen(id)}>열어서 확인하기</button></div>; })}
            {focus.length > 0 && <div className="small mt1">카드 상세에서 상태를 「확인됨」으로 바꾸고 확인자·확인일·증빙 위치를 입력하면 자격 판단에 반영됩니다. AI는 상태를 바꾸지 못하고 사람만 바꿀 수 있습니다.</div>}
          </Banner>
        )}
        {(conflicts.data ?? []).map((c) => <Banner key={c.key} tone="warning"><strong>수치 충돌</strong>: 「{c.key}」 값이 카드마다 다릅니다 — {c.cardIds.join(', ')} ({c.values.join(' ↔ ')})</Banner>)}
        <div className="row mb1">
          {sel('type', '유형', TYPES.map((t) => [t, t]))}{sel('area', '사업영역', areas.map((a) => [a.id, a.name]))}
          {sel('status', '상태', [['confirmed', '확인됨'], ['unconfirmed', '미확인'], ['banned', '사용 금지']])}{sel('usage', '용도', USAGES.map((u) => [u, u]))}
          {sel('entity', '수행 법인', [['JM', 'JM 직접 실적만'], ['관계사', '관계사만']])}
          <span className="muted small" data-testid="card-count">{cardsQ.data?.length ?? 0}건</span>
        </div>
        <Async q={cardsQ} empty="조건에 맞는 카드가 없습니다.">{(list) => (
          <div className="table-wrap"><table><thead><tr><th>id</th><th>유형</th><th>주장 문장</th><th>상태</th><th>용도</th><th>기준일</th><th>출처</th><th /></tr></thead>
            <tbody>{list.map((c) => (
              <tr key={c.id} data-card={c.id} style={focus.includes(c.id) ? { background: 'var(--mark)' } : undefined}>
                <td className="nowrap">{c.id}</td><td>{c.type}</td>
                <td>{c.claim}<div className="row mt1">
                  {c.entity === '관계사' && <Chip tone="secondary">관계사 · {c.entityName}</Chip>}
                  {!c.externalAiAllowed && <Chip tone="neutral" title="외부 AI에 보내지 않습니다">🔒 외부 AI 사용 불가</Chip>}
                  {isStale(c.asOf) && <Chip tone="warning">현행 확인 필요</Chip>}
                  {conflictIds.has(c.id) && <Chip tone="warning">수치 충돌</Chip>}
                  {c.programState && <Chip tone="info">운영 {c.programState}</Chip>}
                </div></td>
                <td><CardStatusChip status={c.status} /></td><td>{c.usage}</td><td className="nowrap">{c.asOf}</td><td><SourceBadge source={c.source} /></td>
                <td><button className="btn sm" onClick={() => setOpen(c.id)}>상세</button></td></tr>))}</tbody></table></div>
        )}</Async>
      </>}
      {adding && <CardForm areas={areas} onClose={() => setAdding(false)} />}
      {open && <CardDetail id={open} areas={areas} onClose={() => setOpen(null)} />}
    </>
  );
}
