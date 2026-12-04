// 데이터 접근 계층: 화면은 이 파일의 함수로만 서버(목업/실제)와 대화한다.
import type { ApiErrorBody } from '@jm/shared';
import { config } from '../config';

export class ApiError extends Error {
  constructor(public status: number, public body: ApiErrorBody) { super(body.message); }
  get fields(): Record<string, string> { return ((this.body.details as { fields?: Record<string, string> } | undefined)?.fields) ?? {}; }
}

async function request<T>(method: string, path: string, body?: unknown, form?: FormData): Promise<T> {
  const res = await fetch(config.apiBase + path, {
    method,
    headers: form || body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  if (!res.ok) {
    let eb: ApiErrorBody = { code: 'UNKNOWN', message: `요청에 실패했습니다 (${res.status})` };
    try { eb = await res.json(); } catch { /* 본문 없음 */ }
    throw new ApiError(res.status, eb);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, b?: unknown) => request<T>('POST', p, b ?? {}),
  put: <T>(p: string, b: unknown) => request<T>('PUT', p, b),
  patch: <T>(p: string, b: unknown) => request<T>('PATCH', p, b),
  del: <T>(p: string) => request<T>('DELETE', p),
  upload: <T>(p: string, f: FormData) => request<T>('POST', p, undefined, f),
};
