import type { Job, JobKind } from '@jm/shared';
import { api } from '../api/client';
import { latestJob, useJobs, useMutate } from '../api/hooks';
import { fmtTime } from './ui';

const KIND_LABEL: Record<JobKind, string> = { analyze: 'RFP 분석', fit: '적합도 판정', strategy: '전략 생성', outline: '목차·분량', draft: '초안 생성', rewrite: 'AI 다시 쓰기', review: '검사 실행', rehearsal: '리허설 원고', 'profile-extract': '카드 후보 추출' };
const STATUS_TEXT: Record<Job['status'], string> = { queued: '대기', running: '실행 중', done: '완료', failed: '실패', canceled: '취소' };

/** 작업 진행 공통 컴포넌트: 대기·실행 중·완료·실패, 실패 시 오류 메시지와 「다시 실행」 (PRD FE-00) */
export function JobStatus({ job, onRetry, onCancel }: { job: Job; onRetry?: () => void; onCancel?: () => void }) {
  const active = job.status === 'queued' || job.status === 'running';
  return (
    <div className={`job ${job.status}`} role="status">
      <strong>{KIND_LABEL[job.kind]}</strong>
      <span className={`chip ${job.status === 'done' ? 'success' : job.status === 'failed' ? 'error' : active ? 'primary' : 'neutral'}`}>{job.status === 'done' ? '✔ ' : job.status === 'failed' ? '✖ ' : ''}{STATUS_TEXT[job.status]}</span>
      {active && <><span className="muted small">{job.message}</span><div className="progress" style={{ flex: 1, minWidth: 80 }}><i style={{ width: `${job.progress ?? 5}%` }} /></div>{onCancel && <button className="btn sm" onClick={onCancel}>취소</button>}</>}
      {job.status === 'failed' && <><span className="err-text">{job.error}</span>{onRetry && <button className="btn sm" onClick={onRetry}>다시 실행</button>}</>}
      {job.status === 'done' && <span className="muted small">{fmtTime(job.finishedAt)}</span>}
    </div>
  );
}

export function JobButton({ bidId, kind, label, pageId, instruction, disabledReason, primary = true, locked }: { bidId: string; kind: JobKind; label: string; pageId?: string; instruction?: string; disabledReason?: string | null; primary?: boolean; locked?: boolean }) {
  const jobs = useJobs(bidId);
  const job = latestJob(jobs.data, kind, pageId);
  const active = job?.status === 'queued' || job?.status === 'running';
  const run = useMutate(() => api.post<Job>(`/bids/${bidId}/jobs`, { kind, ...(pageId ? { pageId } : {}), ...(instruction ? { instruction } : {}) }));
  const cancel = useMutate((id: string) => api.post(`/jobs/${id}/cancel`));
  const reason = locked ? '종료된 입찰은 편집할 수 없습니다' : disabledReason;
  return (
    <div className="col">
      <div className="row">
        <button className={`btn ${primary ? 'primary' : ''}`} disabled={!!reason || active || run.isPending} onClick={() => run.mutate(undefined)}>{label}</button>
        {reason && <span className="muted small">{reason}</span>}
        {run.isError && <span className="err-text">{run.error.message}</span>}
      </div>
      {job && job.status !== 'canceled' && (job.status !== 'done' || true) && <JobStatus job={job} onRetry={() => run.mutate(undefined)} onCancel={() => cancel.mutate(job.id)} />}
    </div>
  );
}
