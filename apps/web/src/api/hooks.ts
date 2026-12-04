import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Job, JobKind } from '@jm/shared';
import { api, ApiError } from './client';

export function useGet<T>(path: string | null, opts: { refetchInterval?: number } = {}) {
  return useQuery<T, ApiError>({ queryKey: [path], queryFn: () => api.get<T>(path as string), enabled: !!path, retry: false, refetchInterval: opts.refetchInterval, staleTime: 0 });
}

/** 저장·결정 같은 변경 요청. 성공하면 모든 조회를 새로 불러온다(데이터가 작아 가장 단순하고 안전하다). */
export function useMutate<I, O = unknown>(fn: (input: I) => Promise<O>, onOk?: (out: O) => void) {
  const qc = useQueryClient();
  return useMutation<O, ApiError, I>({ mutationFn: fn, onSuccess: (o) => { void qc.invalidateQueries(); onOk?.(o); } });
}

/** 입찰의 AI 작업 목록을 조회하고(진행 중이면 0.7초마다), 끝난 작업이 생기면 화면 데이터를 새로 불러온다. */
export function useJobs(bidId: string | undefined) {
  const qc = useQueryClient();
  const q = useQuery<Job[], ApiError>({
    queryKey: [bidId ? `/bids/${bidId}/jobs` : null], queryFn: () => api.get<Job[]>(`/bids/${bidId}/jobs`), enabled: !!bidId, retry: false,
    refetchInterval: (query) => ((query.state.data ?? []).some((j) => j.status === 'queued' || j.status === 'running') ? 700 : false),
  });
  const seen = useRef<Record<string, string>>({});
  useEffect(() => {
    let changed = false;
    for (const j of q.data ?? []) { if (seen.current[j.id] && seen.current[j.id] !== j.status && (j.status === 'done' || j.status === 'failed')) changed = true; seen.current[j.id] = j.status; }
    if (changed) void qc.invalidateQueries();
  }, [q.data, qc]);
  return q;
}
export const latestJob = (jobs: Job[] | undefined, kind: JobKind, pageId?: string) =>
  (jobs ?? []).find((j) => j.kind === kind && (!pageId || j.params?.pageId === pageId));
