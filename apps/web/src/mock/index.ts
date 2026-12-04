// 목업 설치: window.fetch를 가로채 /api 요청을 목업 라우터로 보낸다 (Mock Service Worker 방식과 같은 효과).
import { match, HttpError } from './handlers';
import { getScenario } from './scenario';
import { tickJobs } from './jobs';
import { save } from './db';

const LIST_PATHS = [/^\/bids$/, /^\/profile\/cards$/, /^\/bids\/[^/]+\/comments$/];

export function installMock() {
  const real = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.origin);
    if (!url.pathname.startsWith('/api/')) return real(input, init);
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = url.pathname.slice(4);
    const sc = getScenario();
    const isList = method === 'GET' && LIST_PATHS.some((re) => re.test(path));
    await new Promise((r) => setTimeout(r, isList && sc.list === 'loading' ? 60000 : sc.latency));
    const m = match(method, path);
    if (!m) return json(404, { code: 'NOT_FOUND', message: `알 수 없는 API: ${method} ${path}` });
    try {
      let body: unknown = {}; let form: FormData | undefined;
      if (init?.body instanceof FormData) form = init.body;
      else if (typeof init?.body === 'string' && init.body) body = JSON.parse(init.body);
      const data = await m.h({ params: m.params, body, query: url.searchParams, form });
      if (method !== 'GET') save();
      return json(200, data ?? null);
    } catch (e) {
      if (e instanceof HttpError) return json(e.status, { code: e.code, message: e.message, details: e.details });
      console.error('[mock] 내부 오류', e);
      return json(500, { code: 'INTERNAL', message: '목업 내부 오류가 발생했습니다' });
    }
  };
  setInterval(tickJobs, 500);
}
const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
